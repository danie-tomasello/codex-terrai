#!/usr/bin/env node
// rimuovi-documento.mjs
//
// Rimozione deterministica di un documento dallo storage.
//
// Il meta è il manifest completo dei file di un documento (`risorse.fonti/testi/dati/
// nodi_grafo`), quindi "cosa cancellare" è calcolabile senza euristiche. Questo script
// calcola anche "cosa si rompe": riferimenti entranti dagli altri nodi, righe di
// index.md, meta che dichiarano il documento in `relazioni.derivato_da`.
//
// Contratto CLI:
//   node rimuovi-documento.mjs <slug> [--esegui]
//   default = dry-run: stampa il piano, non tocca nulla.
//   stdout = JSON del piano; stderr = sommario.
//   exit 0 = ok, 1 = errore in applicazione, 2 = errore CLI, 3 = slug inesistente.
//
// NIENTE process.exit(): si usa process.exitCode (vedi interroga-sit.mjs).

import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

import {
  INTERNAL_LINK,
  STORAGE_PLACEHOLDER,
  ignoredCodeRanges,
  isIgnored,
  localMarkdownLinks,
  markdownFiles,
  parseWikiInner,
  positionAt,
  posix,
  relativeToWorkspace,
  resolveWorkspacePath,
  stripMarkdownExtension,
} from "../verifica-fonti/riferimenti-lib.mjs";
import { parseMetaYaml, spostaFonteRimossa } from "./meta-yaml.mjs";

const REGISTRY_META = "storage/meta";
const RADICE_GRAFO = "storage/grafo";
const INDEX = "index.md";

function log(messaggio) {
  process.stderr.write(`[rimuovi-documento] ${messaggio}\n`);
}

function errore(messaggio, codice) {
  const e = new Error(messaggio);
  e.code = codice;
  return e;
}

function parseArgs(argv) {
  const args = { slug: undefined, esegui: false };
  const posizionali = [];
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--esegui") args.esegui = true;
    else if (token === "--piano-id") {
      args.pianoId = argv[++i];
      if (!/^[a-f0-9]{64}$/u.test(args.pianoId ?? "")) throw errore("piano-id non valido", 2);
    }
    else if (token === "--json") continue; // stdout è già JSON: accettato per simmetria
    else if (token.startsWith("--")) throw errore(`argomento sconosciuto: ${token}`, 2);
    else posizionali.push(token);
  }
  [args.slug] = posizionali;
  return args;
}

// Insieme dei file dichiarati dal meta, in path relativi al workspace.
function fileDelMeta(meta) {
  const file = [];
  for (const fonte of meta.risorse?.fonti ?? []) {
    if (fonte.file) file.push(`storage/sorgenti/${fonte.file}`);
  }
  for (const testo of meta.risorse?.testi ?? []) {
    if (testo.file) file.push(`storage/testi/${testo.file}`);
  }
  for (const dato of meta.risorse?.dati ?? []) {
    if (dato.file) file.push(`storage/dati/${dato.file}`);
  }
  for (const nodo of meta.risorse?.nodi_grafo ?? []) {
    if (nodo.path) file.push(posix(nodo.path));
  }
  return file;
}

// Un riferimento bersaglia il documento se risolve a uno dei suoi file.
function bersaglia(destinazione, bersagli, workspace) {
  const risolto = resolveWorkspacePath(destinazione, workspace);
  if (!risolto.safe) return false;
  const relativo = posix(path.relative(workspace, risolto.absolute));
  return bersagli.has(relativo);
}

function leggiMeta(workspace, nomeFile) {
  return parseMetaYaml(
    fs.readFileSync(path.join(workspace, REGISTRY_META, nomeFile), "utf8"),
  );
}

function calcolaPiano(workspace, slug) {
  const nomeMeta = `${slug}.meta.yml`;
  if (!fs.existsSync(path.join(workspace, REGISTRY_META, nomeMeta))) {
    throw errore(`nessun meta per lo slug "${slug}" in ${REGISTRY_META}/`, 3);
  }
  const meta = leggiMeta(workspace, nomeMeta);

  // L'etichetta va catturata ORA: dopo la cancellazione non resta nulla da cui ricavarla,
  // e serve a sostituire i wikilink che non hanno un alias da riusare.
  const etichetta = meta.identita?.riferimento || meta.identita?.titolo || slug;
  const avvertenze = [];

  const fileDocumento = fileDelMeta(meta);
  for (const relativo of fileDocumento) {
    if (!fs.existsSync(path.join(workspace, relativo))) {
      avvertenze.push(`dichiarato dal meta ma assente dal disco: ${relativo}`);
    }
  }
  const fileDaEliminare = [...fileDocumento, `${REGISTRY_META}/${nomeMeta}`];
  const bersagli = new Set(fileDocumento);
  const nodiRimossi = new Set((meta.risorse?.nodi_grafo ?? []).map((n) => posix(n.path)));

  const riferimenti = [];
  const righeIndex = [];
  const daScandire = [
    ...markdownFiles(path.join(workspace, RADICE_GRAFO)),
    ...(fs.existsSync(path.join(workspace, INDEX)) ? [path.join(workspace, INDEX)] : []),
  ];

  for (const assoluto of daScandire) {
    const relativo = relativeToWorkspace(assoluto, workspace);
    if (nodiRimossi.has(relativo)) continue; // sparisce comunque
    const testo = fs.readFileSync(assoluto, "utf8");
    const ignorati = ignoredCodeRanges(testo);

    // Wikilink: [[target]], [[target|alias]], [[target#ancora]].
    INTERNAL_LINK.lastIndex = 0;
    let match;
    while ((match = INTERNAL_LINK.exec(testo)) !== null) {
      if (isIgnored(match.index, ignorati)) continue;
      const { target, alias } = parseWikiInner(match[1]);
      if (!bersaglia(`${stripMarkdownExtension(target)}.md`, bersagli, workspace)) continue;
      const posizione = positionAt(testo, match.index);
      riferimenti.push({
        file: relativo,
        riga: posizione.line,
        colonna: posizione.column,
        offset: match.index,
        forma: "wikilink",
        testo_originale: match[0],
        sostituzione: alias ? alias.slice(1).trim() : etichetta,
      });
    }

    // Link markdown locali: [testo](path).
    for (const link of localMarkdownLinks(testo, ignorati)) {
      if (!bersaglia(link.destination, bersagli, workspace)) continue;
      const inizio = testo.lastIndexOf("[", link.index);
      const chiusura = testo.indexOf("]", inizio);
      const fine = testo.indexOf(")", link.index) + 1;
      const etichettaLink = testo.slice(inizio + 1, chiusura);
      const posizione = positionAt(testo, inizio);
      // Se il testo del link è il path stesso, degradarlo metterebbe un path nella prosa.
      const testoUtile = etichettaLink && !etichettaLink.startsWith("storage/");
      riferimenti.push({
        file: relativo,
        riga: posizione.line,
        colonna: posizione.column,
        offset: inizio,
        forma: "markdown",
        testo_originale: testo.slice(inizio, fine),
        sostituzione: testoUtile ? etichettaLink : etichetta,
      });

      if (relativo === INDEX) {
        const inizioRiga = testo.lastIndexOf("\n", inizio) + 1;
        const fineRiga = testo.indexOf("\n", inizio);
        const riga = testo.slice(inizioRiga, fineRiga === -1 ? testo.length : fineRiga);
        if (riga.trimStart().startsWith("|")) {
          righeIndex.push({ file: relativo, riga: posizione.line, contenuto: riga });
        }
      }
    }

    // Placeholder temporanei: storage:<filename>.
    STORAGE_PLACEHOLDER.lastIndex = 0;
    while ((match = STORAGE_PLACEHOLDER.exec(testo)) !== null) {
      if (isIgnored(match.index, ignorati)) continue;
      const nomeFile = match[1].split("#", 1)[0];
      if (![...bersagli].some((b) => b.endsWith(`/${nomeFile}`))) continue;
      const posizione = positionAt(testo, match.index);
      riferimenti.push({
        file: relativo,
        riga: posizione.line,
        colonna: posizione.column,
        offset: match.index,
        forma: "placeholder",
        testo_originale: match[0],
        sostituzione: etichetta,
      });
    }
  }

  const metaDerivati = [];
  for (const nome of fs.readdirSync(path.join(workspace, REGISTRY_META))) {
    if (!nome.endsWith(".meta.yml") || nome === nomeMeta) continue;
    const altro = leggiMeta(workspace, nome);
    if ((altro.relazioni?.derivato_da ?? []).includes(meta.document_id)) {
      metaDerivati.push({ file: `${REGISTRY_META}/${nome}`, slug: altro.slug });
    }
  }

  return {
    slug,
    document_id: meta.document_id,
    etichetta,
    file_da_eliminare: fileDaEliminare,
    riferimenti,
    righe_index: righeIndex,
    meta_derivati: metaDerivati,
    avvertenze,
  };
}

// Applica le sostituzioni a un file, dalla fine verso l'inizio: così gli offset calcolati
// sul testo originale restano validi mentre il testo cambia.
function degradaFile(assoluto, sostituzioni) {
  let testo = fs.readFileSync(assoluto, "utf8");
  const ordinate = [...sostituzioni].sort((a, b) => b.offset - a.offset);
  for (const { offset, testo_originale: originale, sostituzione } of ordinate) {
    if (testo.slice(offset, offset + originale.length) !== originale) {
      throw new Error(`riferimento non più corrispondente in ${assoluto} a offset ${offset}`);
    }
    testo = testo.slice(0, offset) + sostituzione + testo.slice(offset + originale.length);
  }
  fs.writeFileSync(assoluto, testo, "utf8");
}

function rimuoviRigheIndex(assoluto, numeriRiga) {
  const daTogliere = new Set(numeriRiga);
  const righe = fs.readFileSync(assoluto, "utf8").split("\n");
  fs.writeFileSync(
    assoluto,
    righe.filter((_, indice) => !daTogliere.has(indice + 1)).join("\n"),
    "utf8",
  );
}

function patchMetaDerivati(workspace, piano) {
  const rimossaIl = new Date().toISOString();
  for (const derivato of piano.meta_derivati) {
    const assoluto = path.join(workspace, derivato.file);
    const aggiornato = spostaFonteRimossa(fs.readFileSync(assoluto, "utf8"), {
      documentId: piano.document_id,
      slug: piano.slug,
      rimossaIl,
    });
    fs.writeFileSync(assoluto, aggiornato, "utf8");
  }
}

// Ordine obbligatorio: prima le modifiche ai file che restano, poi le cancellazioni.
// Se una patch fallisce, nulla di irreversibile è ancora avvenuto.
function applicaPiano(workspace, piano) {
  const righeRimosse = new Set(piano.righe_index.map((r) => r.riga));

  const perFile = new Map();
  for (const riferimento of piano.riferimenti) {
    // Nell'index le righe di tabella spariscono intere: non ha senso degradarne il link.
    if (riferimento.file === INDEX && righeRimosse.has(riferimento.riga)) continue;
    if (!perFile.has(riferimento.file)) perFile.set(riferimento.file, []);
    perFile.get(riferimento.file).push(riferimento);
  }
  for (const [relativo, sostituzioni] of perFile) {
    degradaFile(path.join(workspace, relativo), sostituzioni);
  }

  if (piano.righe_index.length) {
    rimuoviRigheIndex(path.join(workspace, INDEX), [...righeRimosse]);
  }

  patchMetaDerivati(workspace, piano);

  for (const relativo of piano.file_da_eliminare) {
    const assoluto = path.join(workspace, relativo);
    if (fs.existsSync(assoluto)) fs.rmSync(assoluto);
  }
}

function main() {
  const args = parseArgs(process.argv);
  if (!/^[a-z0-9][a-z0-9_-]*$/iu.test(args.slug ?? "")) {
    throw errore("uso: node rimuovi-documento.mjs <slug> [--esegui --piano-id <id>]", 2);
  }
  const workspace = process.cwd();
  const piano = calcolaPiano(workspace, args.slug);
  const fileCoinvolti = new Set([
    ...piano.file_da_eliminare,
    ...piano.riferimenti.map(({ file }) => file),
    ...piano.meta_derivati.map(({ file }) => file),
    ...(piano.righe_index.length ? [INDEX] : []),
  ]);
  const impronte = [...fileCoinvolti].sort().map((file) => {
    const risolto = resolveWorkspacePath(file, workspace);
    if (!risolto.safe || risolto.normalized !== file
        || (file !== INDEX && !/^storage\/(?:sorgenti|testi|dati|grafo|meta)\//u.test(file))) {
      throw errore(`percorso fuori dal registro: ${file}`, 2);
    }
    if (!fs.existsSync(risolto.absolute)) return [file, null];
    const reale = fs.realpathSync(risolto.absolute);
    if (reale !== path.join(fs.realpathSync(workspace), file) || !fs.statSync(reale).isFile()) {
      throw errore(`risorsa non regolare: ${file}`, 2);
    }
    return [file, createHash("sha256").update(fs.readFileSync(reale)).digest("hex")];
  });
  piano.piano_id = createHash("sha256").update(JSON.stringify([piano, impronte])).digest("hex");

  log(
    `${piano.slug}: ${piano.file_da_eliminare.length} file, ` +
      `${piano.riferimenti.length} riferimenti, ${piano.righe_index.length} righe index, ` +
      `${piano.meta_derivati.length} meta derivati` +
      (args.esegui ? "" : " — dry-run, nessuna modifica"),
  );
  for (const avvertenza of piano.avvertenze) log(`⚠️  ${avvertenza}`);

  process.stdout.write(`${JSON.stringify(piano, null, 2)}\n`);

  if (args.esegui) {
    if (args.pianoId && args.pianoId !== piano.piano_id) {
      throw errore("il piano approvato è cambiato: richiedi una nuova conferma", 4);
    }
    applicaPiano(workspace, piano);
    log("piano applicato. Ripara la prosa nei nodi toccati, poi valida il registry e il grafo.");
  }
}

try {
  main();
} catch (e) {
  process.stderr.write(`[rimuovi-documento] ${e.message}\n`);
  process.exitCode = Number.isInteger(e.code) ? e.code : 1;
}
