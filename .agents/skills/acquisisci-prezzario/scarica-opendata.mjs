#!/usr/bin/env node
// scarica-opendata.mjs
//
// Scarica una risorsa di un **portale Open Data** (CSV/XLSX/JSON/…) in locale (default
// `storage/sorgenti/_inbox/`), pronta per ACQUISISCI / `tabella ingest`. Risolve il caso — frequente con i
// **prezzari regionali** — in cui il file è dietro a un portale che, ai download programmatici, serve
// una pagina di blocco (WAF) invece del file.
//
// PERCHÉ ESISTE (deterministico, niente scelte per l'agente):
//   • Gli URL "belli" dei portali (Liferay/landing) spesso passano da un WAF che risponde con HTML
//     ("URL Access Violation"). Gli URL CANONICI delle risorse CKAN (…/ckan/.../download/<file>),
//     invece, scaricati con header da browser, passano.
//   • Il **catalogo nazionale dati.gov.it** (API CKAN, armonizza i metadati di tutte le Regioni) dà
//     gli URL canonici delle risorse a partire da una semplice query → li usiamo come grimaldello.
//
// COSA FA, in ordine:
//   1. Se l'argomento è un URL → lo scarica direttamente (header browser).
//   2. Se è una query → la cerca su dati.gov.it (`package_search`), sceglie in modo DETERMINISTICO
//      il primo dataset (per rilevanza) che ha una risorsa del `--formato` richiesto, e la scarica.
//   In entrambi i casi, se il server risponde con una **pagina HTML/WAF** invece del file binario,
//   NON salva nulla e fallisce con un messaggio chiaro (così non si acquisisce spazzatura).
//
// Contratto CLI: stdout = JSON; stderr = diagnostica; exit 0 a download riuscito.
//
// Uso:
//   node scarica-opendata.mjs <query|url> [destDir] [--formato csv] [--elenca]
//                             [--catalogo <base>] [--righe N] [--nome <file>] [--max-mb N]

import fs from "node:fs";
import path from "node:path";

const DEFAULT_DEST = "storage/sorgenti/_inbox";
const DEFAULT_CATALOGO = "https://dati.gov.it/opendata"; // CKAN nazionale (DCAT-AP_IT)
const DEFAULT_FORMATO = "csv";   // i dati tabellari (prezzari) si gestiscono meglio in CSV (skill `tabella`)
const DEFAULT_RIGHE = 10;        // quanti risultati di ricerca esaminare
const DEFAULT_MAX_MB = 200;      // tetto di sicurezza sui byte scaricati
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function fail(msg, code = 1) { const e = new Error(msg); e.code = code; throw e; }
function log(m) { process.stderr.write(`[scarica-opendata] ${m}\n`); }

function parseArgs(argv) {
  const a = { dest: DEFAULT_DEST, formato: DEFAULT_FORMATO, catalogo: DEFAULT_CATALOGO,
    righe: DEFAULT_RIGHE, maxMb: DEFAULT_MAX_MB, elenca: false, nome: undefined };
  const pos = [];
  for (let i = 2; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--formato") a.formato = String(argv[++i]).toLowerCase();
    else if (t === "--catalogo") a.catalogo = argv[++i].replace(/\/+$/, "");
    else if (t === "--righe") a.righe = Number(argv[++i]);
    else if (t === "--nome") a.nome = argv[++i];
    else if (t === "--max-mb") a.maxMb = Number(argv[++i]);
    else if (t === "--elenca") a.elenca = true;
    else pos.push(t);
  }
  a.src = pos[0];
  if (pos[1]) a.dest = pos[1];
  return a;
}

// Scarica un URL con header da browser (Referer = origine del sito → aiuta a passare i WAF).
async function get(url) {
  const origin = new URL(url).origin + "/";
  const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "*/*", "Referer": origin }, redirect: "follow" });
  return { ok: r.ok, status: r.status, type: r.headers.get("content-type") || "", headers: r.headers, buf: Buffer.from(await r.arrayBuffer()) };
}

// È una pagina HTML / blocco WAF invece del file vero? (il baco da intercettare)
function sembraPaginaWeb(buf, type) {
  const head = buf.slice(0, 600).toString("latin1").replace(/^\s+/, "").toLowerCase();
  if (head.startsWith("<!doctype") || head.startsWith("<html") || head.startsWith("<?xml") && head.includes("<html")) return true;
  if (/\b(url access violation|_event_attackname|access\s*control)\b/i.test(head)) return true; // pagina-WAF tipica
  if (/text\/html/i.test(type) && buf.length < 300000) return true; // HTML "piccolo" dove ci aspettiamo un dataset
  return false;
}

function nomeDaUrl(url, headers, fallback) {
  const cd = headers?.get?.("content-disposition") || "";
  let m = cd.match(/filename\*=UTF-8''([^;]+)/i) || cd.match(/filename="?([^";]+)"?/i);
  if (m) return decodeURIComponent(m[1]);
  const base = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || "");
  return base || fallback || "risorsa.bin";
}

async function scaricaRisorsa(url, destDir, { nome, maxMb }) {
  log(`scarico ${url}`);
  const r = await get(url);
  if (!r.ok) fail(`risorsa non raggiungibile (HTTP ${r.status}): ${url}`, 4);
  if (sembraPaginaWeb(r.buf, r.type)) {
    fail(`il server ha risposto con una PAGINA HTML (probabile blocco WAF), non con il file: ${url}\n`
      + `  Non salvo nulla. Prova l'URL canonico CKAN (…/ckan/.../download/<file>), oppure scarica TU il file dal browser e mettilo in ${destDir}.`, 7);
  }
  const maxBytes = maxMb * 1024 * 1024;
  if (r.buf.length > maxBytes) fail(`file troppo grande: ${(r.buf.length / 1048576).toFixed(0)} MB (> ${maxMb} MB). Alza --max-mb se sei sicuro.`, 7);
  const finalName = (nome || nomeDaUrl(url, r.headers)).replace(/[\\/:*?"<>|]+/g, "_");
  fs.mkdirSync(destDir, { recursive: true });
  const out = path.join(destDir, finalName);
  fs.writeFileSync(out, r.buf);
  log(`OK ${(r.buf.length / 1048576).toFixed(2)} MB -> ${out}`);
  return { nome: finalName, bytes: r.buf.length, path: out, content_type: r.type, url };
}

// Ricerca CKAN sul catalogo nazionale. Ritorna i dataset con le loro risorse (formato/nome/url).
async function cerca(catalogo, query, righe) {
  const u = `${catalogo}/api/3/action/package_search?q=${encodeURIComponent(query)}&rows=${righe}`;
  const r = await get(u);
  if (!r.ok) fail(`catalogo non raggiungibile (HTTP ${r.status}): ${u}`, 4);
  let d;
  try { d = JSON.parse(r.buf.toString("utf8")); } catch { fail(`risposta del catalogo non è JSON (forse WAF): ${u}`, 5); }
  if (!d.success) fail(`ricerca fallita sul catalogo: ${JSON.stringify(d.error || {})}`, 5);
  return (d.result?.results || []).map((p) => ({
    titolo: p.title, name: p.name, org: p.organization?.title,
    risorse: (p.resources || []).map((res) => ({ formato: (res.format || "").toLowerCase(), nome: res.name, url: res.url })),
  }));
}

// Scelta DETERMINISTICA: primo dataset (per rilevanza) con una risorsa del formato richiesto.
function scegliRisorsa(datasets, formato) {
  for (const ds of datasets) {
    const res = ds.risorse.find((x) => x.formato === formato || (x.url || "").toLowerCase().endsWith("." + formato));
    if (res) return { ds, res };
  }
  return null;
}

async function main() {
  const a = parseArgs(process.argv);
  if (!a.src) fail("uso: node scarica-opendata.mjs <query|url> [destDir] [--formato csv] [--elenca] [--catalogo <base>] [--righe N] [--nome <file>]", 2);

  // 1) URL diretto → scarica e basta (con guardia anti-WAF).
  if (/^https?:\/\//i.test(a.src)) {
    const r = await scaricaRisorsa(a.src, a.dest, { nome: a.nome, maxMb: a.maxMb });
    process.stdout.write(JSON.stringify({ sorgente: a.src, dest: a.dest, scaricati: [r] }, null, 2) + "\n");
    return;
  }

  // 2) Query → cerca sul catalogo nazionale.
  log(`cerco "${a.src}" su ${a.catalogo} (formato ${a.formato})`);
  const datasets = await cerca(a.catalogo, a.src, a.righe);
  if (!datasets.length) fail(`nessun dataset per "${a.src}" su ${a.catalogo}`, 3);

  // 2a) --elenca: mostra i candidati e NON scarica (così l'agente vede cosa c'è).
  if (a.elenca) {
    process.stdout.write(JSON.stringify({ sorgente: a.src, catalogo: a.catalogo, esplorazione: true, datasets }, null, 2) + "\n");
    return;
  }

  // 2b) scelta deterministica + download.
  const scelta = scegliRisorsa(datasets, a.formato);
  if (!scelta) {
    const formati = [...new Set(datasets.flatMap((d) => d.risorse.map((r) => r.formato)).filter(Boolean))];
    fail(`nessuna risorsa "${a.formato}" tra i ${datasets.length} dataset trovati (formati disponibili: ${formati.join(", ") || "nessuno"}). `
      + `Usa --elenca per vedere i candidati, oppure cambia --formato.`, 3);
  }
  log(`scelto: "${scelta.ds.titolo}" [${scelta.ds.org || "?"}] → risorsa ${a.formato.toUpperCase()} "${scelta.res.nome}"`);
  const r = await scaricaRisorsa(scelta.res.url, a.dest, { nome: a.nome, maxMb: a.maxMb });
  process.stdout.write(JSON.stringify({
    sorgente: a.src, catalogo: a.catalogo, dest: a.dest,
    dataset: { titolo: scelta.ds.titolo, name: scelta.ds.name, org: scelta.ds.org },
    scaricati: [r],
    altri_candidati: datasets.filter((d) => d.name !== scelta.ds.name).slice(0, 5).map((d) => d.titolo),
  }, null, 2) + "\n");
}

main().catch((e) => { process.stderr.write(`[scarica-opendata] ${e.message}\n`); process.exitCode = Number.isInteger(e.code) ? e.code : 1; });
