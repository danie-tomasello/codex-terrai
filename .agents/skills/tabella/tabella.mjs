#!/usr/bin/env node
// tabella.mjs
//
// Gestione OTTIMIZZATA di dati TABELLARI (prezzari, elenchi, indici): invece di appiattirli in
// Markdown come fa tool nativo `pdf` (blob enorme, niente query né grafici), li carica in un
// database **SQLite** interrogabile. Così le consultazioni sono lookup mirati e deterministici
// (niente letture intere → niente loop), e si possono produrre **grafici Mermaid** dai dati.
//
// Motore: `node:sqlite` (integrato in Node ≥ 22, ZERO dipendenze). Ingest: CSV (anche `;` e
// virgola decimale all'italiana) e XLSX (lettura pure-Node: unzip via zlib + parse XML, zero dep).
//
// Sottocomandi:
//   ingest  <file.csv|file.xlsx> [--db <out.sqlite>] [--tabella nome] [--foglio N] [--intestazione N] [--salta N]
//   info    <db>
//   cerca   <db> <testo> [--colonna nome] [--limite N]
//   sql     <db> "SELECT ..."
//   grafico <db> --tipo pie|bar [--titolo "..."] "SELECT etichetta, valore FROM ..."
//
// stdout = risultato (JSON per dati, blocco ```mermaid``` per i grafici); stderr = diagnostica.

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { DatabaseSync } from "node:sqlite";

function fail(msg, code = 1) { const e = new Error(msg); e.code = code; throw e; }
function log(m) { process.stderr.write(`[tabella] ${m}\n`); }

// ───────────────────────── util numerica e nomi colonne ─────────────────────────

// Converte un valore in numero gestendo il formato italiano (1.234,56 → 1234.56). null se non numerico.
function toNum(s) {
  if (s == null) return null;
  let t = String(s).trim();
  if (!t) return null;
  t = t.replace(/%$/, "").trim(); // percentuali testuali: 33,18% → 33.18, stessa scala dei CSV regionali
  if (/,/.test(t)) t = t.replace(/\./g, "").replace(",", "."); // virgola = decimale → punto
  return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : null;
}
function colonnaNumerica(values) {
  const nonVuoti = values.filter((v) => String(v ?? "").trim() !== "");
  if (!nonVuoti.length) return false;
  const numerici = nonVuoti.filter((v) => toNum(v) !== null).length;
  return numerici === nonVuoti.length || (nonVuoti.length >= 20 && numerici / nonVuoti.length >= 0.95);
}
function nomeColonnaCodice(raw, sane) {
  const n = String(`${raw ?? ""} ${sane ?? ""}`).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /(^|_)(codice|cod|id|cup|cig|cpv)(_|$)/.test(n) || /(^|_)c_[a-z0-9_]*codice/.test(n);
}
function sanezzaNome(raw, usati) {
  let n = String(raw ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!n) n = "col";
  if (/^\d/.test(n)) n = "c_" + n;
  let f = n, i = 2;
  while (usati.has(f)) f = `${n}_${i++}`;
  usati.add(f);
  return f;
}

// ───────────────────────── CSV ─────────────────────────

function sniffDelimitatore(linea) {
  const cand = [";", ",", "\t", "|"];
  let best = ",", n = -1;
  for (const d of cand) {
    const c = linea.split(d).length - 1;
    if (c > n) { n = c; best = d; }
  }
  return best;
}
function decodificaCsv(buf) {
  const utf8 = buf.toString("utf8");
  const replacement = (utf8.match(/�/g) || []).length;
  if (replacement > 0) {
    log(`CSV: rilevati ${replacement} caratteri non UTF-8, riprovo con latin1`);
    return buf.toString("latin1");
  }
  return utf8;
}
function parseCSV(testo) {
  testo = testo.replace(/^﻿/, ""); // BOM
  const delim = sniffDelimitatore(testo.slice(0, testo.indexOf("\n") >= 0 ? testo.indexOf("\n") : testo.length));
  const righe = [];
  let campo = "", riga = [], inQuote = false;
  for (let i = 0; i < testo.length; i++) {
    const ch = testo[i];
    if (inQuote) {
      if (ch === '"') { if (testo[i + 1] === '"') { campo += '"'; i++; } else inQuote = false; }
      else campo += ch;
    } else if (ch === '"') inQuote = true;
    else if (ch === delim) { riga.push(campo); campo = ""; }
    else if (ch === "\n") { riga.push(campo); righe.push(riga); riga = []; campo = ""; }
    else if (ch === "\r") { /* skip */ }
    else campo += ch;
  }
  if (campo !== "" || riga.length) { riga.push(campo); righe.push(riga); }
  return righe.filter((r) => r.some((c) => c.trim() !== ""));
}

// ───────────────────────── XLSX (pure-Node: zip + xml) ─────────────────────────

function leggiZip(buf) {
  let i = buf.length - 22;
  while (i >= 0 && buf.readUInt32LE(i) !== 0x06054b50) i--;
  if (i < 0) fail("XLSX non valido: End Of Central Directory non trovato", 5);
  const count = buf.readUInt16LE(i + 10);
  let p = buf.readUInt32LE(i + 16);
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    entries[name] = { method, compSize, localOff };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { buf, entries };
}
function estrai(zip, name) {
  const e = zip.entries[name];
  if (!e) return null;
  let p = e.localOff;
  if (zip.buf.readUInt32LE(p) !== 0x04034b50) return null;
  const nameLen = zip.buf.readUInt16LE(p + 26);
  const extraLen = zip.buf.readUInt16LE(p + 28);
  const start = p + 30 + nameLen + extraLen;
  const comp = zip.buf.subarray(start, start + e.compSize);
  if (e.method === 0) return comp;
  if (e.method === 8) return zlib.inflateRawSync(comp);
  fail(`metodo di compressione zip non supportato: ${e.method}`, 5);
}
function decodeXml(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10))).replace(/&amp;/g, "&");
}
function colToIndex(letters) {
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}
function leggiXlsx(buf, foglio = 1) {
  const zip = leggiZip(buf);
  // shared strings
  const strings = [];
  const ss = estrai(zip, "xl/sharedStrings.xml");
  if (ss) {
    for (const m of ss.toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      let s = "";
      for (const t of m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) s += t[1];
      strings.push(decodeXml(s));
    }
  }
  const sheetXml = estrai(zip, `xl/worksheets/sheet${foglio}.xml`);
  if (!sheetXml) fail(`foglio ${foglio} non trovato nell'XLSX`, 3);
  const xml = sheetXml.toString("utf8");
  const righe = [];
  for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cellule = [];
    let maxCol = -1;
    for (const cm of rm[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g)) {
      const col = colToIndex(cm[1]);
      const type = (cm[2].match(/t="([^"]+)"/) || [, "n"])[1];
      const inner = cm[3];
      const v = inner.match(/<v>([\s\S]*?)<\/v>/);
      let val = "";
      if (type === "s") val = strings[parseInt(v[1], 10)] ?? "";
      else if (type === "inlineStr") { const is = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/); val = is ? decodeXml(is[1]) : ""; }
      else if (v) val = decodeXml(v[1]);
      cellule[col] = val;
      if (col > maxCol) maxCol = col;
    }
    const arr = [];
    for (let c = 0; c <= maxCol; c++) arr.push(cellule[c] ?? "");
    righe.push(arr);
  }
  return righe.filter((r) => r.some((c) => String(c).trim() !== ""));
}

// ───────────────────────── rilevazione intestazione ─────────────────────────

// I prezzari (e molte tabelle ufficiali) NON hanno l'header alla prima riga: in cima ci sono
// righe-titolo ("Regione Puglia", "Prezzario 2026", spesso celle unite → una sola cella piena).
// Assumere `righe[0]` come intestazione le fa collassare in un'unica colonna-spazzatura.
// Qui si individua la PRIMA riga "larga e testuale" (l'header vero), saltando il preambolo.
function rilevaIntestazione(righe) {
  const pieni = righe.map((r) => r.filter((c) => String(c ?? "").trim() !== "").length);
  const larghezza = Math.max(...pieni);            // larghezza piena della tabella
  const soglia = Math.max(2, Math.ceil(larghezza * 0.6));
  const scan = Math.min(righe.length - 1, 25);     // cerca solo nel preambolo, non in tutto il file
  for (let i = 0; i < scan; i++) {
    if (pieni[i] < soglia) continue;               // riga-titolo/sezione: troppe poche celle piene
    const celle = righe[i].map((c) => String(c ?? "").trim()).filter(Boolean);
    const fraNum = celle.filter((c) => toNum(c) !== null).length / celle.length;
    if (fraNum > 0.5) continue;                     // riga in prevalenza numerica → sono dati, non header
    return i;
  }
  return 0;                                          // fallback: comportamento storico
}

// ───────────────────────── ingest → SQLite ─────────────────────────

function ingest(file, { db: dbPath, tabella, foglio, intestazione, salta }) {
  const data = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  let righe;
  if (ext === ".xlsx") righe = leggiXlsx(data, foglio ? Number(foglio) : 1);
  else righe = parseCSV(decodificaCsv(data));
  if (salta) righe = righe.slice(Number(salta));    // --salta N: scarta N righe in cima
  if (righe.length < 2) fail("servono almeno un'intestazione e una riga di dati", 3);

  // intestazione: forzata da --intestazione N (1-based), altrimenti rilevata automaticamente
  const idxHeader = intestazione ? Number(intestazione) - 1 : rilevaIntestazione(righe);
  if (!Number.isInteger(idxHeader) || idxHeader < 0 || idxHeader >= righe.length - 1)
    fail(`riga di intestazione non valida: ${idxHeader + 1} (la tabella ha ${righe.length} righe non vuote)`, 3);
  const header = righe[idxHeader];
  const body = righe.slice(idxHeader + 1);
  const usati = new Set();
  const cols = header.map((h) => sanezzaNome(h, usati));
  // detezione tipo per colonna: i codici restano testo anche quando sembrano numerici
  const numerica = cols.map((c, ci) => !nomeColonnaCodice(header[ci], c) && colonnaNumerica(body.map((r) => r[ci] ?? "")));
  let tnome = (tabella || path.basename(file, ext)).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "dati";
  if (/^\d/.test(tnome)) tnome = "t_" + tnome; // un identificatore SQL non può iniziare con una cifra
  const out = dbPath || file.replace(ext, "") + ".sqlite";

  const temporanei = fs.mkdtempSync(path.join(path.dirname(path.resolve(out)), ".tabella-"));
  const temporaneo = path.join(temporanei, "import.sqlite");
  let n;
  try {
    const db = new DatabaseSync(temporaneo);
    try {
      db.exec(`CREATE TABLE "${tnome}" (${cols.map((c, i) => `"${c}" ${numerica[i] ? "REAL" : "TEXT"}`).join(", ")})`);
      const ins = db.prepare(`INSERT INTO "${tnome}" VALUES (${cols.map(() => "?").join(", ")})`);
      db.exec("BEGIN");
      for (const r of body) ins.run(...cols.map((_, i) => (numerica[i] ? toNum(r[i] ?? "") : (r[i] ?? "").toString())));
      db.exec("COMMIT");
      n = db.prepare(`SELECT COUNT(*) AS n FROM "${tnome}"`).get().n;
      if (n !== body.length || db.prepare("PRAGMA quick_check").get().quick_check !== "ok") {
        throw new Error("verifica del database importato fallita");
      }
    } finally {
      db.close();
    }
    fs.renameSync(temporaneo, out);
  } finally {
    for (const file of fs.readdirSync(temporanei)) fs.unlinkSync(path.join(temporanei, file));
    fs.rmdirSync(temporanei);
  }

  log(`ingest OK: ${out} — tabella "${tnome}", ${cols.length} colonne, ${n} righe `
    + `(intestazione: riga ${idxHeader + 1}${intestazione ? ", forzata" : ", auto"})`);
  return {
    db: out, tabella: tnome, righe: n, intestazione_riga: idxHeader + 1,
    colonne: cols.map((c, i) => ({ nome: c, tipo: numerica[i] ? "REAL" : "TEXT", originale: header[i] })),
  };
}

// ───────────────────────── query / info / grafico ─────────────────────────

function apri(dbPath) {
  if (!fs.existsSync(dbPath)) fail(`database inesistente: ${dbPath}`, 4);
  return new DatabaseSync(dbPath, { readOnly: true });
}
function nomeTabella(db) {
  const r = db.prepare("SELECT name FROM sqlite_master WHERE type='table' LIMIT 1").get();
  if (!r) fail("nessuna tabella nel database", 3);
  return r.name;
}
function info(dbPath) {
  const db = apri(dbPath);
  const t = nomeTabella(db);
  const cols = db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => ({ nome: c.name, tipo: c.type }));
  const n = db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n;
  db.close();
  return { db: dbPath, tabella: t, righe: n, colonne: cols };
}
function cerca(dbPath, testo, { colonna, limite }) {
  const db = apri(dbPath);
  const t = nomeTabella(db);
  const cols = db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
  const target = colonna ? [colonna] : cols;
  const where = target.map((c) => `"${c}" LIKE ?`).join(" OR ");
  const rows = db.prepare(`SELECT * FROM "${t}" WHERE ${where} LIMIT ${Number(limite) || 50}`).all(...target.map(() => `%${testo}%`));
  db.close();
  return rows;
}
function sql(dbPath, query) {
  if (!/^\s*select/i.test(query)) fail("solo query SELECT sono ammesse", 2);
  const db = apri(dbPath);
  const rows = db.prepare(query).all();
  db.close();
  return rows;
}
function grafico(dbPath, query, { tipo, titolo }) {
  const rows = sql(dbPath, query);
  if (!rows.length) fail("la query non ha restituito righe per il grafico", 3);
  const keys = Object.keys(rows[0]);
  const [k1, k2] = keys;
  const etich = rows.map((r) => String(r[k1]));
  const vals = rows.map((r) => Number(r[k2]) || 0);
  const tit = titolo || `${k2} per ${k1}`;
  let m;
  if (tipo === "pie") {
    m = `pie showData\n    title ${tit}\n` + rows.map((r) => `    "${String(r[k1]).replace(/"/g, "'")}" : ${Number(r[k2]) || 0}`).join("\n");
  } else { // bar
    m = `xychart-beta\n    title "${tit}"\n    x-axis [${etich.map((e) => `"${e.replace(/"/g, "'")}"`).join(", ")}]\n    y-axis "${k2}"\n    bar [${vals.join(", ")}]`;
  }
  return "```mermaid\n" + m + "\n```\n";
}

// ───────────────────────── CLI ─────────────────────────

function parseFlags(argv, from) {
  const a = {}; const pos = [];
  for (let i = from; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith("--")) a[t.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    else pos.push(t);
  }
  return { a, pos };
}

function main() {
  const [, , cmd, ...rest] = process.argv;
  const { a, pos } = parseFlags(process.argv, 3);
  let res;
  switch (cmd) {
    case "ingest": {
      if (!pos[0]) fail("uso: tabella.mjs ingest <file.csv|file.xlsx> [--db out] [--tabella nome] [--foglio N] [--intestazione N] [--salta N]", 2);
      res = ingest(pos[0], a); break;
    }
    case "info": { if (!pos[0]) fail("uso: tabella.mjs info <db>", 2); res = info(pos[0]); break; }
    case "cerca": {
      if (!pos[0] || !pos[1]) fail("uso: tabella.mjs cerca <db> <testo> [--colonna nome] [--limite N]", 2);
      res = cerca(pos[0], pos.slice(1).join(" "), a); break;
    }
    case "sql": { if (!pos[0] || !pos[1]) fail('uso: tabella.mjs sql <db> "SELECT ..."', 2); res = sql(pos[0], pos.slice(1).join(" ")); break; }
    case "grafico": {
      if (!pos[0] || !pos[1]) fail('uso: tabella.mjs grafico <db> --tipo pie|bar "SELECT etichetta, valore FROM ..."', 2);
      process.stdout.write(grafico(pos[0], pos.slice(1).join(" "), a)); return;
    }
    default:
      fail("sottocomandi: ingest | info | cerca | sql | grafico", 2);
  }
  process.stdout.write(JSON.stringify(res, null, 2) + "\n");
}

try { main(); } catch (e) { process.stderr.write(`[tabella] ${e.message}\n`); process.exitCode = Number.isInteger(e.code) ? e.code : 1; }
