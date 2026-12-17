#!/usr/bin/env node
// acquisisci-prezzario.mjs
//
// Flusso unico e prudente per acquisire un **prezzario regionale** e renderlo interrogabile.
// L'agente fornisce regione (+ anno consigliato); lo script scopre i dataset su dati.gov.it,
// filtra/ranka i candidati per evitare falsi positivi, scarica la risorsa tabellare ufficiale e la
// carica in SQLite tramite `tabella ingest`.
//
// stdout = JSON (dataset, file tabellare, database, righe, colonne); stderr = diagnostica.
// Exit: 0 ok · 2 uso · 3 non trovato · 5 output illeggibile · 6 nessun file · 7 WAF/troppo grande
//       (propagati dai due sotto-comandi).
//
// Uso:
//   node acquisisci-prezzario.mjs <regione> [anno] [--formato csv] [--dest <dir>] [--elenca] [--no-ingest]
//   es:  node acquisisci-prezzario.mjs puglia 2025

import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILLS = path.resolve(HERE, "..");
const SCARICA = path.join(HERE, "scarica-opendata.mjs");   // interno alla skill
const TABELLA = path.join(SKILLS, "tabella", "tabella.mjs"); // skill separata
const FORMATI_TABELLARI = ["csv", "xlsx"];
const PAROLE_RUMORE = ["pagamenti", "pagamento", "spesa", "bilancio", "rendiconto"];

function fail(msg, code = 1) { const e = new Error(msg); e.code = code; throw e; }
function log(m) { process.stderr.write(`[acquisisci-prezzario] ${m}\n`); }

function parseArgs(argv) {
  const a = { formato: "csv", elenca: false, ingest: true, dest: undefined };
  const pos = [];
  for (let i = 2; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--formato") a.formato = String(argv[++i] || "").toLowerCase();
    else if (t === "--dest") a.dest = argv[++i];
    else if (t === "--elenca") a.elenca = true;
    else if (t === "--no-ingest") a.ingest = false;
    else pos.push(t);
  }
  a.regione = pos[0];
  a.anno = pos[1];
  if (!a.formato) a.formato = "csv";
  return a;
}

function runNode(script, args) {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error) fail(`impossibile eseguire ${path.basename(script)}: ${r.error.message}`, 1);
  return r; // { status, stdout, stderr }
}

function norm(s) {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function contieneParola(haystack, needle) {
  const h = ` ${norm(haystack)} `;
  const n = norm(needle);
  return Boolean(n) && h.includes(` ${n} `);
}

function formatoRisorsa(res) {
  const f = norm(res?.formato).replace(/ /g, "");
  const u = norm(res?.url).replace(/ /g, "");
  for (const formato of FORMATI_TABELLARI) {
    if (f === formato || f.includes(formato) || u.endsWith(`.${formato}`)) return formato;
  }
  return f || "";
}

function formatiPreferiti(formato) {
  const preferito = norm(formato).replace(/ /g, "") || "csv";
  if (preferito === "csv") return ["csv", "xlsx"];
  if (preferito === "xlsx") return ["xlsx", "csv"];
  return [preferito, ...FORMATI_TABELLARI.filter((f) => f !== preferito)];
}

function scoreDataset(ds, { regione, anno }) {
  const risorse = ds.risorse || [];
  const haystack = norm([
    ds.titolo,
    ds.name,
    ds.org,
    ...risorse.flatMap((r) => [r.nome, r.url]),
  ].join(" "));
  const titoloName = norm([ds.titolo, ds.name].join(" "));
  const org = norm(ds.org);
  const regioneNorm = norm(regione);
  const annoStr = anno ? String(anno) : "";

  if (!contieneParola(titoloName, "prezzario")) return null;
  if (regioneNorm && !haystack.includes(regioneNorm)) return null;
  if (annoStr && !haystack.includes(annoStr)) return null;

  let score = 0;
  if (contieneParola(titoloName, "prezzario")) score += 40;
  if (regioneNorm && titoloName.includes(regioneNorm)) score += 30;
  if (regioneNorm && org.includes(regioneNorm)) score += 20;
  if (annoStr && titoloName.includes(annoStr)) score += 25;
  if (annoStr && risorse.some((r) => norm([r.nome, r.url].join(" ")).includes(annoStr))) score += 10;
  if (/regione|regionale/.test(org)) score += 5;
  if (PAROLE_RUMORE.some((p) => contieneParola(titoloName, p))) score -= 100;

  return { score, haystack };
}

function scegliRisorsa(ds, formati) {
  const risorse = ds.risorse || [];
  for (const formato of formati) {
    const r = risorse.find((res) => formatoRisorsa(res) === formato);
    if (r) return { risorsa: r, formatoEffettivo: formato };
  }
  return null;
}

function ordinaCandidati(datasets, opts) {
  const formati = formatiPreferiti(opts.formato);
  return datasets
    .map((ds) => {
      const s = scoreDataset(ds, opts);
      if (!s) return null;
      const scelta = scegliRisorsa(ds, formati);
      if (!scelta) return null;
      return { ...ds, score: s.score, formato_scelto: scelta.formatoEffettivo, risorsa_scelta: scelta.risorsa };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || String(a.titolo).localeCompare(String(b.titolo)));
}

function parseJsonOutput(nome, stdout) {
  try { return JSON.parse(stdout); }
  catch { fail(`output di ${nome} non interpretabile`, 5); }
}

function scopriDataset(a, query) {
  const sdArgs = [query, "--formato", a.formato, "--elenca"];
  const sd = runNode(SCARICA, sdArgs);
  process.stderr.write(sd.stderr || "");
  if (sd.status !== 0) fail(`ricerca fallita (scarica-opendata, exit ${sd.status})`, sd.status || 1);
  const out = parseJsonOutput("scarica-opendata", sd.stdout);
  const datasets = out?.datasets || [];
  return { out, candidati: ordinaCandidati(datasets, a) };
}

function main() {
  const a = parseArgs(process.argv);
  if (!a.regione) fail("uso: node acquisisci-prezzario.mjs <regione> [anno] [--formato csv] [--dest <dir>] [--elenca] [--no-ingest]\n"
    + "  es: node acquisisci-prezzario.mjs puglia 2025", 2);

  const query = `prezzario regione ${a.regione}${a.anno ? ` ${a.anno}` : ""}`;
  const { out: esplorazione, candidati } = scopriDataset(a, query);

  if (a.elenca) {
    process.stdout.write(JSON.stringify({
      sorgente: query,
      catalogo: esplorazione.catalogo,
      esplorazione: true,
      criteri: { regione: a.regione, anno: a.anno, formato_preferito: a.formato, fallback_formati: formatiPreferiti(a.formato) },
      datasets: candidati,
      scartati: Math.max(0, (esplorazione.datasets || []).length - candidati.length),
    }, null, 2) + "\n");
    return;
  }

  const scelto = candidati[0];
  if (!scelto) {
    fail(`nessun prezzario tabellare trovato per regione="${a.regione}"${a.anno ? ` anno="${a.anno}"` : ""}. `
      + `Usa --elenca per ispezionare i risultati grezzi o prova --formato xlsx.`, 3);
  }

  log(`scelto: "${scelto.titolo}" [${scelto.org || "?"}] → ${scelto.formato_scelto.toUpperCase()} "${scelto.risorsa_scelta.nome || scelto.risorsa_scelta.url}"`);

  const downloadArgs = [scelto.risorsa_scelta.url];
  if (a.dest) downloadArgs.push(a.dest);
  const sd = runNode(SCARICA, downloadArgs);
  process.stderr.write(sd.stderr || "");
  if (sd.status !== 0) fail(`acquisizione fallita (scarica-opendata, exit ${sd.status})`, sd.status || 1);

  const out = parseJsonOutput("scarica-opendata", sd.stdout);
  const file = out?.scaricati?.[0]?.path;
  if (!file) fail("nessun file scaricato", 6);
  log(`prezzario scaricato: ${file}`);

  const manifest = {
    regione: a.regione,
    anno: a.anno ? Number(a.anno) : undefined,
    dataset: { titolo: scelto.titolo, name: scelto.name, org: scelto.org, score: scelto.score },
    formato: scelto.formato_scelto,
    fonte_url: out.scaricati[0].url,
    file,
  };

  if (!a.ingest) { process.stdout.write(JSON.stringify(manifest, null, 2) + "\n"); return; }

  const db = file.replace(/\.[^.]+$/, "") + ".sqlite";
  const tb = runNode(TABELLA, ["ingest", file, "--db", db, "--tabella", "prezzario"]);
  process.stderr.write(tb.stderr || "");
  if (tb.status !== 0) fail(`ingest fallito (tabella, exit ${tb.status})`, tb.status || 1);
  const ing = parseJsonOutput("tabella", tb.stdout);
  Object.assign(manifest, {
    database: db,
    tabella: ing.tabella,
    righe: ing.righe,
    intestazione_riga: ing.intestazione_riga,
    colonne: (ing.colonne || []).map((c) => c.nome),
  });

  process.stdout.write(JSON.stringify(manifest, null, 2) + "\n");
}

try { main(); } catch (e) { process.stderr.write(`[acquisisci-prezzario] ${e.message}\n`); process.exitCode = Number.isInteger(e.code) ? e.code : 1; }
