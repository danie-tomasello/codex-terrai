#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  INTERNAL_LINK,
  STORAGE_PLACEHOLDER,
  ignoredCodeRanges,
  isIgnored,
  markdownFiles,
  parseWikiInner,
  positionAt,
  posix,
  relativeToWorkspace,
  safeBasename,
  splitPlaceholder,
  stripMarkdownExtension,
} from "./riferimenti-lib.mjs";

function parseArgs(argv) {
  const args = { mode: null, all: false, files: [] };
  for (let index = 2; index < argv.length; index++) {
    const token = argv[index];
    if (token === "--check" || token === "--fix") {
      if (args.mode && args.mode !== token.slice(2)) throw new Error("usa una sola modalità: --check oppure --fix");
      args.mode = token.slice(2);
    } else if (token === "--tutto") {
      args.all = true;
    } else if (token.startsWith("--")) {
      throw new Error(`argomento sconosciuto: ${token}`);
    } else {
      args.files.push(token);
    }
  }
  if (!args.mode) throw new Error("specifica --check oppure --fix");
  if (!args.all && args.files.length === 0) throw new Error("specifica almeno un file oppure --tutto");
  return args;
}

function filesInFlatDirectory(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => path.join(directory, entry.name));
}

function buildIndexes(workspace, graphRoot) {
  const graphFiles = markdownFiles(graphRoot);
  const nodes = new Map();
  for (const file of graphFiles) {
    const basename = path.basename(file, ".md").toLowerCase();
    if (!nodes.has(basename)) nodes.set(basename, []);
    nodes.get(basename).push(file);
  }

  const resourceLevels = ["sorgenti", "testi", "dati"].map((name) => {
    const files = filesInFlatDirectory(path.join(workspace, "storage", name));
    const byName = new Map();
    for (const file of files) {
      const filename = path.basename(file).toLowerCase();
      if (!byName.has(filename)) byName.set(filename, []);
      byName.get(filename).push(file);
    }
    return { name, byName };
  });

  return { graphFiles, nodes, resourceLevels };
}

function resolveNode(target, indexes, workspace) {
  const basename = path.posix.basename(stripMarkdownExtension(target)).toLowerCase();
  const matches = indexes.nodes.get(basename) ?? [];
  if (matches.length === 0) return { error: "unresolved_node", matches: [] };
  if (matches.length > 1) return { error: "ambiguous_node", matches: matches.map((file) => relativeToWorkspace(file, workspace)) };
  const relative = relativeToWorkspace(matches[0], workspace).replace(/\.md$/iu, "");
  return { path: relative, matches: [relative] };
}

function resolveResource(filename, indexes, workspace) {
  if (!safeBasename(filename)) return { error: "unsafe_filename", matches: [] };
  for (const level of indexes.resourceLevels) {
    const matches = level.byName.get(filename.toLowerCase()) ?? [];
    if (matches.length === 0) continue;
    if (matches.length > 1) {
      return {
        error: "ambiguous_file",
        matches: matches.map((file) => relativeToWorkspace(file, workspace)),
      };
    }
    return { path: relativeToWorkspace(matches[0], workspace), matches: [relativeToWorkspace(matches[0], workspace)] };
  }
  return { error: "unresolved_file", matches: [] };
}

function errorFor(text, file, index, code, reference, matches = []) {
  return { file, ...positionAt(text, index), code, reference, matches };
}

function normalizeFile(file, mode, indexes, workspace) {
  const relativeFile = relativeToWorkspace(file, workspace);
  const text = fs.readFileSync(file, "utf8");
  const ignored = ignoredCodeRanges(text);
  const replacements = [];
  const errors = [];

  INTERNAL_LINK.lastIndex = 0;
  let match;
  while ((match = INTERNAL_LINK.exec(text)) !== null) {
    if (isIgnored(match.index, ignored)) continue;
    const parsed = parseWikiInner(match[1]);
    if (!parsed.target || parsed.target.includes("/") || parsed.target.includes("\\")) continue;
    const resolved = resolveNode(parsed.target, indexes, workspace);
    if (resolved.error) {
      errors.push(errorFor(text, relativeFile, match.index, resolved.error, match[0], resolved.matches));
      continue;
    }
    const embed = match[0].startsWith("!") ? "!" : "";
    replacements.push({
      start: match.index,
      end: match.index + match[0].length,
      value: `${embed}[[${resolved.path}${parsed.anchor}${parsed.alias}]]`,
      type: "node",
    });
  }

  STORAGE_PLACEHOLDER.lastIndex = 0;
  while ((match = STORAGE_PLACEHOLDER.exec(text)) !== null) {
    if (isIgnored(match.index, ignored)) continue;
    const { filename, anchor } = splitPlaceholder(match[1]);
    const resolved = resolveResource(filename, indexes, workspace);
    if (resolved.error) {
      errors.push(errorFor(text, relativeFile, match.index, resolved.error, match[0], resolved.matches));
      continue;
    }
    replacements.push({
      start: match.index,
      end: match.index + match[0].length,
      value: `${resolved.path}${anchor}`,
      type: "file",
    });
  }

  if (errors.length > 0) {
    return { file: relativeFile, changed: false, needsChange: false, replacements: 0, errors };
  }
  if (replacements.length === 0) {
    return { file: relativeFile, changed: false, needsChange: false, replacements: 0, errors: [] };
  }

  if (mode === "fix") {
    let output = text;
    for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
      output = output.slice(0, replacement.start) + replacement.value + output.slice(replacement.end);
    }
    const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
    try {
      fs.writeFileSync(temporary, output, "utf8");
      fs.renameSync(temporary, file);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }
  return {
    file: relativeFile,
    changed: mode === "fix",
    needsChange: mode === "check",
    replacements: replacements.length,
    errors: [],
  };
}

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function selectedFiles(args, workspace, graphRoot, graphFiles) {
  const candidates = args.all
    ? [path.join(workspace, "index.md"), ...graphFiles]
    : args.files.map((file) => path.resolve(workspace, file));
  const unique = [...new Set(candidates.map((file) => path.resolve(file)))];
  for (const file of unique) {
    const isIndex = file === path.join(workspace, "index.md");
    const isGraphMarkdown = isInside(graphRoot, file) && file.toLowerCase().endsWith(".md");
    if (!isIndex && !isGraphMarkdown) throw new Error(`file fuori perimetro: ${posix(file)}`);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`file inesistente: ${posix(file)}`);
  }
  return unique.sort();
}

function main() {
  const args = parseArgs(process.argv);
  const workspace = process.cwd();
  const graphRoot = path.join(workspace, "storage", "grafo");
  if (!fs.existsSync(graphRoot)) throw new Error(`grafo inesistente: ${posix(graphRoot)}`);
  const indexes = buildIndexes(workspace, graphRoot);
  const files = selectedFiles(args, workspace, graphRoot, indexes.graphFiles);
  const results = files.map((file) => normalizeFile(file, args.mode, indexes, workspace));
  const errors = results.flatMap((result) => result.errors);
  const filesNeedingChanges = results.filter((result) => result.needsChange).map((result) => result.file);
  const report = {
    mode: args.mode,
    valid: errors.length === 0 && filesNeedingChanges.length === 0,
    files_checked: results.length,
    files_changed: results.filter((result) => result.changed).map((result) => result.file),
    files_needing_changes: filesNeedingChanges,
    files_unchanged: results
      .filter((result) => !result.changed && !result.needsChange && result.errors.length === 0)
      .map((result) => result.file),
    replacements: results.reduce((sum, result) => sum + result.replacements, 0),
    errors,
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(
    `[normalizza-riferimenti] file: ${report.files_checked} | modificati: ${report.files_changed.length} | ` +
      `da modificare: ${report.files_needing_changes.length} | sostituzioni: ${report.replacements} | ` +
      `errori: ${errors.length}\n`,
  );
  if (!report.valid) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  process.stderr.write(`[normalizza-riferimenti] ${error.message}\n`);
  process.stdout.write(`${JSON.stringify({ valid: false, fatal_error: error.message }, null, 2)}\n`);
  process.exitCode = 2;
}
