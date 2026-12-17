#!/usr/bin/env node
// Scanner deterministico del grafo e dei riferimenti locali dello Storage.
// stdout = JSON; stderr = sommario; exit 1 se esistono difetti strutturali, 2 per errori CLI/runtime.

import fs from "node:fs";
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
} from "./riferimenti-lib.mjs";
import { parseMetaYaml } from "../rimuovi-documento/meta-yaml.mjs";

const DEFAULT_RADICE = "storage/grafo";
const DEFAULT_INDEX = "index.md";
const REGISTRY_META = "storage/meta";

function parseArgs(argv) {
  const args = { radice: undefined, index: DEFAULT_INDEX, tutto: false };
  const positional = [];
  for (let index = 2; index < argv.length; index++) {
    const token = argv[index];
    if (token === "--index") {
      if (!argv[index + 1]) throw new Error("--index richiede un file");
      args.index = argv[++index];
    } else if (token === "--tutto") args.tutto = true;
    else if (token.startsWith("--")) throw new Error(`argomento sconosciuto: ${token}`);
    else positional.push(token);
  }
  args.radice = positional[0] || DEFAULT_RADICE;
  return args;
}

const baseOf = (file) => path.basename(file, ".md");
const isFolderNote = (file) => baseOf(file).toLowerCase() === path.basename(path.dirname(file)).toLowerCase();

function issue(text, source, index, fields = {}) {
  return { file: source, ...positionAt(text, index), ...fields };
}

function workspacePathOccurrences(text, ignored, wikiRanges) {
  const output = [];
  const pattern = /(?:storage|production|attachments)\/[^\s\]\[()<>{}"'`]+/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (isIgnored(match.index, ignored)) continue;
    if (wikiRanges.some(([start, end]) => match.index >= start && match.index < end)) continue;
    const destination = match[0].replace(/[.,;:]+$/u, "");
    output.push({ destination, index: match.index });
  }
  return output;
}

function validateLocalReference(text, source, reference, workspace, pathMorti, pathNonSicuri) {
  const resolved = resolveWorkspacePath(reference.destination, workspace);
  if (!resolved.safe) {
    pathNonSicuri.push(issue(text, source, reference.index, {
      path: reference.destination,
      motivo: resolved.reason,
    }));
    return;
  }
  if (!fs.existsSync(resolved.absolute)) {
    pathMorti.push(issue(text, source, reference.index, { path: reference.destination }));
  }
}

// Path dei nodi dichiarati dai meta, o null se il registry non esiste (workspace
// parziale o test mirati: in quel caso il controllo non si applica).
function nodiDichiarati(workspace) {
  const registry = path.resolve(workspace, REGISTRY_META);
  if (!fs.existsSync(registry) || !fs.statSync(registry).isDirectory()) return null;
  const dichiarati = new Set();
  for (const nome of fs.readdirSync(registry)) {
    if (!nome.endsWith(".meta.yml")) continue;
    const meta = parseMetaYaml(fs.readFileSync(path.join(registry, nome), "utf8"));
    for (const nodo of meta.risorse?.nodi_grafo ?? []) {
      if (nodo.path) dichiarati.add(posix(nodo.path));
    }
  }
  return dichiarati;
}

function main() {
  const args = parseArgs(process.argv);
  const workspace = process.cwd();
  const graphRoot = path.resolve(workspace, args.radice);
  const indexFile = path.resolve(workspace, args.index);
  if (!fs.existsSync(graphRoot) || !fs.statSync(graphRoot).isDirectory()) {
    throw new Error(`percorso storage inesistente: ${args.radice}`);
  }

  const files = markdownFiles(graphRoot);
  const graphRootRelative = relativeToWorkspace(graphRoot, workspace);
  const perBase = new Map();
  const canonicalTargets = new Map();
  for (const file of files) {
    const basename = baseOf(file).toLowerCase();
    if (!perBase.has(basename)) perBase.set(basename, []);
    perBase.get(basename).push(relativeToWorkspace(file, workspace));
    canonicalTargets.set(relativeToWorkspace(file, workspace).replace(/\.md$/iu, ""), file);
  }
  const resolveUnique = (basename) => perBase.get(basename)?.length === 1 ? perBase.get(basename)[0] : null;

  const sources = files.map((file) => ({
    file,
    source: relativeToWorkspace(file, workspace),
    base: baseOf(file).toLowerCase(),
    folderNote: isFolderNote(file),
    rootIndex: false,
  }));
  if (fs.existsSync(indexFile)) {
    sources.push({
      file: indexFile,
      source: relativeToWorkspace(indexFile, workspace),
      base: baseOf(indexFile).toLowerCase(),
      folderNote: false,
      rootIndex: true,
    });
  }

  const arcs = new Set();
  const inbound = new Map();
  const penzolanti = [];
  const wikilinkNonCanonici = [];
  const wikilinkPathMorti = [];
  const placeholderIrrisolti = [];
  const pathMorti = [];
  const pathNonSicuri = [];

  for (const current of sources) {
    const text = fs.readFileSync(current.file, "utf8");
    const ignored = ignoredCodeRanges(text);
    const wikiRanges = [];
    const linkedBasenames = new Set();

    INTERNAL_LINK.lastIndex = 0;
    let match;
    while ((match = INTERNAL_LINK.exec(text)) !== null) {
      if (isIgnored(match.index, ignored)) continue;
      wikiRanges.push([match.index, match.index + match[0].length]);
      const parsed = parseWikiInner(match[1]);
      if (!parsed.target) continue;
      const hasPath = parsed.target.includes("/") || parsed.target.includes("\\");
      let targetBase;
      let targetExists = false;

      if (!hasPath) {
        targetBase = path.posix.basename(stripMarkdownExtension(parsed.target)).toLowerCase();
        wikilinkNonCanonici.push(issue(text, current.source, match.index, { riferimento: match[0] }));
        const matches = perBase.get(targetBase) ?? [];
        targetExists = matches.length > 0;
        if (!targetExists) {
          if (!current.rootIndex) {
            penzolanti.push({ da: current.base, a: targetBase, da_file: current.source });
          }
          continue;
        }
      } else {
        if (parsed.target.includes("\\") || path.posix.isAbsolute(parsed.target) || parsed.target.includes("..")) {
          pathNonSicuri.push(issue(text, current.source, match.index, {
            path: parsed.target,
            motivo: "wikilink_non_sicuro",
          }));
          continue;
        }
        const normalizedTarget = posix(path.posix.normalize(stripMarkdownExtension(parsed.target)));
        targetBase = path.posix.basename(normalizedTarget).toLowerCase();
        targetExists = normalizedTarget.startsWith(`${graphRootRelative}/`) && canonicalTargets.has(normalizedTarget);
        if (!targetExists) {
          wikilinkPathMorti.push(issue(text, current.source, match.index, {
            riferimento: match[0],
            path: parsed.target,
          }));
          continue;
        }
      }

      if (targetBase === current.base || linkedBasenames.has(targetBase)) continue;
      linkedBasenames.add(targetBase);
      if (!inbound.has(targetBase)) inbound.set(targetBase, new Set());
      inbound.get(targetBase).add(current.base);
      if (!current.rootIndex) arcs.add(`${current.base}->${targetBase}`);
    }

    STORAGE_PLACEHOLDER.lastIndex = 0;
    while ((match = STORAGE_PLACEHOLDER.exec(text)) !== null) {
      if (isIgnored(match.index, ignored)) continue;
      placeholderIrrisolti.push(issue(text, current.source, match.index, { riferimento: match[0] }));
    }

    const references = workspacePathOccurrences(text, ignored, wikiRanges);
    const seenReferences = new Set(references.map((reference) => `${reference.index}:${reference.destination}`));
    for (const reference of localMarkdownLinks(text, ignored)) {
      if (/^(?:storage|production|attachments)\//u.test(reference.destination)) continue;
      const key = `${reference.index}:${reference.destination}`;
      if (!seenReferences.has(key)) references.push(reference);
    }
    for (const reference of references) {
      validateLocalReference(text, current.source, reference, workspace, pathMorti, pathNonSicuri);
    }
  }

  const orfane = [];
  for (const file of files) {
    const basename = baseOf(file).toLowerCase();
    if (isFolderNote(file)) continue;
    if (!inbound.has(basename) || inbound.get(basename).size === 0) {
      orfane.push({ pagina: baseOf(file), file: relativeToWorkspace(file, workspace) });
    }
  }

  const folderNoteBases = new Set(files.filter(isFolderNote).map((file) => baseOf(file).toLowerCase()));
  const sensoUnico = [];
  for (const arc of arcs) {
    const [from, to] = arc.split("->");
    if (arcs.has(`${to}->${from}`)) continue;
    if (!args.tutto && folderNoteBases.has(from)) continue;
    sensoUnico.push({ da: from, a: to, da_file: resolveUnique(from), a_file: resolveUnique(to) });
  }

  const ambigui = [];
  for (const [basename, paths] of perBase) {
    if (paths.length > 1) ambigui.push({ nome: basename, file: paths });
  }

  // Cerca i nodi assenti dal registry locale.
  const dichiarati = nodiDichiarati(workspace);
  const nodiSenzaMeta = [];
  if (dichiarati) {
    for (const file of files) {
      const relativo = relativeToWorkspace(file, workspace);
      if (dichiarati.has(relativo)) continue;
      nodiSenzaMeta.push({
        pagina: baseOf(file),
        file: relativo,
        motivo: "non dichiarato da alcun meta in risorse.nodi_grafo: assente dal registry",
      });
    }
  }

  let indexDeclared = null;
  if (fs.existsSync(indexFile)) {
    const match = fs.readFileSync(indexFile, "utf8").match(/Pagine totali:\s*(\d+)/iu);
    if (match) indexDeclared = Number(match[1]);
  }
  const conteggio = {
    pagine_reali: files.length,
    index_dichiarato: indexDeclared,
    allineato: indexDeclared === null ? null : indexDeclared === files.length,
  };

  const hasErrors = [
    orfane,
    sensoUnico,
    penzolanti,
    ambigui,
    wikilinkNonCanonici,
    wikilinkPathMorti,
    placeholderIrrisolti,
    pathMorti,
    pathNonSicuri,
    nodiSenzaMeta,
  ].some((items) => items.length > 0) || conteggio.allineato === false;

  const result = {
    radice: args.radice,
    totale_pagine: files.length,
    valido: !hasErrors,
    n_orfane: orfane.length,
    n_senso_unico: sensoUnico.length,
    n_penzolanti: penzolanti.length,
    n_ambigui: ambigui.length,
    n_wikilink_non_canonici: wikilinkNonCanonici.length,
    n_wikilink_path_morti: wikilinkPathMorti.length,
    n_placeholder_irrisolti: placeholderIrrisolti.length,
    n_path_morti: pathMorti.length,
    n_path_non_sicuri: pathNonSicuri.length,
    n_nodi_senza_meta: nodiSenzaMeta.length,
    conteggio,
    orfane,
    senso_unico: sensoUnico,
    penzolanti,
    ambigui,
    wikilink_non_canonici: wikilinkNonCanonici,
    wikilink_path_morti: wikilinkPathMorti,
    placeholder_irrisolti: placeholderIrrisolti,
    path_morti: pathMorti,
    path_non_sicuri: pathNonSicuri,
    nodi_senza_meta: nodiSenzaMeta,
  };

  process.stderr.write(
    `[scova-grafo] pagine: ${files.length} | orfane: ${orfane.length} | senso_unico: ${sensoUnico.length} | ` +
      `penzolanti: ${penzolanti.length} | ambigui: ${ambigui.length} | wikilink brevi: ${wikilinkNonCanonici.length} | ` +
      `wikilink morti: ${wikilinkPathMorti.length} | placeholder: ${placeholderIrrisolti.length} | ` +
      `path morti: ${pathMorti.length} | path non sicuri: ${pathNonSicuri.length} | ` +
      `nodi senza meta: ${nodiSenzaMeta.length}\n`,
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (hasErrors) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  process.stderr.write(`[scova-grafo] ${error.message}\n`);
  process.stdout.write(`${JSON.stringify({ valido: false, fatal_error: error.message }, null, 2)}\n`);
  process.exitCode = 2;
}
