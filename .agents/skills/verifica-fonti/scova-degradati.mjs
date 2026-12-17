#!/usr/bin/env node
// scova-degradati.mjs
//
// Rilevatore DETERMINISTICO di companion `.testo.md` degradati (estrazione rovinata: font
// sfasato tipo `DUWFRPPD…`, OCR senza spazi tipo `territoriocomunalesiintende`, mojibake).
// Pensato per l'operazione VERIFICA: invece di far "leggere" al modello file da centinaia di KB
// (inaffidabile e costoso), questo script li scansiona e ne elenca i degradati con le prove.
//
// Contratto CLI: argomento opzionale = cartella o file (default `storage/testi`) → stdout = JSON
// con l'elenco; stderr = sommario leggibile; exit 0 a scansione riuscita (i risultati stanno nel
// JSON, non nell'exit code).
//
// COME RILEVA (nessuna dipendenza, nessun costo per token):
//   • Segnale primario — `run_lunghi`: numero di sequenze di ≥25 lettere consecutive senza spazi.
//     Le parole italiane arrivano a ~20-22 lettere; oltre 25 quasi sempre = parole concatenate o
//     glyph cifrati. Il testo pulito ne ha ~0; le estrazioni degradate decine/migliaia. Soglia di
//     default: 5 (file sani sotto, degradati molto sopra). Configurabile con --soglia.
//   • Segnale informativo — `frazione_senza_stopword`: quota di righe prive di stopword italiane
//     comuni (di, della, che, per, …). Da solo è debole (un file solo in parte corrotto resta a
//     metà), quindi non fa scattare il flag: serve come contesto nel report.
//
// Cosa farne (VERIFICA, vedi storage-schema §4/§7): per ogni file elencato, **ri-estrai una volta** con
// tool nativo `pdf` (il motore file-extract fa OCR server-side, che di norma supera font sfasati e
// scansioni); se resta corrotto è un limite della fonte → segnalalo (serve un PDF/edizione migliore),
// non insistere.
//
// Uso:
//   node scova-degradati.mjs [percorso] [--soglia N] [--campioni N]
//   stdout = JSON; stderr = sommario; exit 0 a scansione riuscita.

import fs from "node:fs";
import path from "node:path";

const DEFAULT_RADICE = "storage/testi";
const DEFAULT_SOGLIA = 5;        // run_lunghi minimo per marcare "degradato"
const DEFAULT_CAMPIONI = 3;      // righe-prova per file degradato
const LUNGHEZZA_RUN = 25;        // lettere consecutive: oltre = quasi sempre testo concatenato/cifrato
const RUN_LUNGO = new RegExp(`[A-Za-zÀ-ÿ]{${LUNGHEZZA_RUN},}`, "g");
const STOP = /\b(di|della|del|dei|degli|delle|che|per|con|non|il|la|le|gli|una|un|alla|art|comma|sono|come)\b/i;

function parseArgs(argv) {
  const a = { radice: undefined, soglia: DEFAULT_SOGLIA, campioni: DEFAULT_CAMPIONI };
  const pos = [];
  for (let i = 2; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--soglia") a.soglia = Number(argv[++i]);
    else if (t === "--campioni") a.campioni = Number(argv[++i]);
    else pos.push(t);
  }
  a.radice = pos[0] || DEFAULT_RADICE;
  return a;
}

function elencaTestoMd(target) {
  const st = fs.statSync(target);
  if (st.isFile()) return target.endsWith(".testo.md") ? [target] : [target]; // file singolo: analizzalo comunque
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".testo.md")) out.push(p);
    }
  })(target);
  return out;
}

// Lunghezza del run di lettere più lungo in una riga (0 se nessuno).
function runMassimo(riga) {
  const m = riga.match(RUN_LUNGO);
  if (!m) return 0;
  return Math.max(...m.map((s) => s.length));
}

function analizza(file, soglia, nCampioni) {
  const t = fs.readFileSync(file, "utf8");
  const righe = t.split(/\r?\n/);
  const nonVuote = righe.filter((l) => l.trim().length > 0);
  const runLunghi = (t.match(RUN_LUNGO) || []).length;
  let senzaStop = 0;
  for (const l of nonVuote) if (!STOP.test(l)) senzaStop++;
  const fracNoStop = nonVuote.length ? senzaStop / nonVuote.length : 0;

  const degradato = runLunghi >= soglia;
  let campione = [];
  if (degradato) {
    // mostra le righe peggiori: quelle col run di lettere più lungo (prove di corruzione)
    campione = righe
      .map((testo, i) => ({ riga: i + 1, testo: testo.trim(), run: runMassimo(testo) }))
      .filter((r) => r.run >= LUNGHEZZA_RUN)
      .sort((a, b) => b.run - a.run)
      .slice(0, nCampioni)
      .map((r) => ({ riga: r.riga, run_max: r.run, testo: r.testo.slice(0, 100) }));
  }
  return { runLunghi, fracNoStop, degradato, campione };
}

function main() {
  const args = parseArgs(process.argv);
  if (!fs.existsSync(args.radice)) {
    process.stderr.write(`[scova-degradati] percorso inesistente: ${args.radice}\n`);
    process.exitCode = 2;
    return;
  }

  const files = elencaTestoMd(args.radice);
  const degradati = [];
  const ok = [];
  for (const f of files) {
    const rel = path.relative(process.cwd(), f).split(path.sep).join("/");
    const r = analizza(f, args.soglia, args.campioni);
    if (r.degradato) {
      degradati.push({
        file: rel,
        run_lunghi: r.runLunghi,
        frazione_senza_stopword: Number(r.fracNoStop.toFixed(2)),
        sospetto: "testo illeggibile/senza spazi (possibile font sfasato o OCR degradato)",
        campione: r.campione,
      });
    } else {
      ok.push(rel);
    }
  }

  const risultato = {
    radice: args.radice,
    soglia_long_no_space: args.soglia,
    totale_scansionati: files.length,
    n_degradati: degradati.length,
    degradati,
    ok,
  };

  process.stderr.write(
    `[scova-degradati] scansionati ${files.length} file .testo.md — degradati: ${degradati.length}` +
      (degradati.length ? " (" + degradati.map((d) => d.file.split("/").pop()).join(", ") + ")" : "") +
      "\n"
  );
  process.stdout.write(JSON.stringify(risultato, null, 2) + "\n");
}

try {
  main();
} catch (e) {
  process.stderr.write(`[scova-degradati] ${e.message}\n`);
  process.exitCode = 1;
}
