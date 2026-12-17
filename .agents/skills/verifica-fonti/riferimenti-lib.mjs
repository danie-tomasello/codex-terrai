import fs from "node:fs";
import path from "node:path";

export const INTERNAL_LINK = /!?\[\[([^\]\n]+?)\]\]/g;
export const STORAGE_PLACEHOLDER = /storage:([A-Za-z0-9.][^\s)\]}>"']*)/g;

export function posix(value) {
  return value.split(path.sep).join("/");
}

export function relativeToWorkspace(file, workspace = process.cwd()) {
  return posix(path.relative(workspace, file));
}

export function listFilesRecursive(root, predicate = () => true) {
  if (!fs.existsSync(root)) return [];
  const output = [];
  (function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (predicate(target)) output.push(target);
    }
  })(root);
  return output;
}

export function markdownFiles(root) {
  return listFilesRecursive(root, (file) => file.toLowerCase().endsWith(".md"));
}

export function ignoredCodeRanges(text) {
  const ranges = [];
  let offset = 0;
  let fence = null;
  let fenceStart = 0;

  for (const line of text.match(/[^\n]*(?:\n|$)/g) ?? []) {
    if (!line) continue;
    const marker = line.match(/^\s*(`{3,}|~{3,})/u)?.[1];
    if (fence) {
      if (marker?.[0] === fence[0] && marker.length >= fence.length) {
        ranges.push([fenceStart, offset + line.length]);
        fence = null;
      }
    } else if (marker) {
      fence = marker;
      fenceStart = offset;
    } else {
      const inline = /(`+)([^\n]*?)\1/g;
      let match;
      while ((match = inline.exec(line)) !== null) {
        ranges.push([offset + match.index, offset + match.index + match[0].length]);
      }
    }
    offset += line.length;
  }
  if (fence) ranges.push([fenceStart, text.length]);
  return ranges.sort((a, b) => a[0] - b[0]);
}

export function isIgnored(index, ranges) {
  return ranges.some(([start, end]) => index >= start && index < end);
}

export function positionAt(text, index) {
  const before = text.slice(0, index);
  const lines = before.split("\n");
  return { line: lines.length, column: lines.at(-1).length + 1 };
}

export function parseWikiInner(inner) {
  const aliasIndex = inner.indexOf("|");
  const targetWithAnchor = (aliasIndex === -1 ? inner : inner.slice(0, aliasIndex)).trim();
  const alias = aliasIndex === -1 ? "" : inner.slice(aliasIndex);
  const hashIndex = targetWithAnchor.indexOf("#");
  const blockIndex = targetWithAnchor.indexOf("^");
  const indexes = [hashIndex, blockIndex].filter((value) => value >= 0);
  const anchorIndex = indexes.length ? Math.min(...indexes) : -1;
  const target = (anchorIndex === -1 ? targetWithAnchor : targetWithAnchor.slice(0, anchorIndex)).trim();
  const anchor = anchorIndex === -1 ? "" : targetWithAnchor.slice(anchorIndex);
  return { target, anchor, alias };
}

export function stripMarkdownExtension(value) {
  return value.replace(/\.md$/iu, "");
}

export function safeBasename(value) {
  return (
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(value) &&
    value !== "." &&
    value !== ".." &&
    !value.includes("/") &&
    !value.includes("\\")
  );
}

export function splitPlaceholder(value) {
  const anchorIndex = value.indexOf("#");
  return {
    filename: anchorIndex === -1 ? value : value.slice(0, anchorIndex),
    anchor: anchorIndex === -1 ? "" : value.slice(anchorIndex),
  };
}

export function frontmatterRange(text) {
  if (!text.startsWith("---")) return null;
  const firstEnd = text.indexOf("\n");
  if (firstEnd === -1) return null;
  const closing = text.indexOf("\n---", firstEnd);
  if (closing === -1) return null;
  const endOfClosing = text.indexOf("\n", closing + 1);
  return [0, endOfClosing === -1 ? text.length : endOfClosing + 1];
}

export function localMarkdownLinks(text, ignoredRanges) {
  const output = [];
  const pattern = /!?\[[^\]\n]*\]\(([^)\n]+)\)/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (isIgnored(match.index, ignoredRanges)) continue;
    const rawDestination = match[1].trim();
    const destination = rawDestination.startsWith("<") && rawDestination.endsWith(">")
      ? rawDestination.slice(1, -1)
      : rawDestination;
    if (
      !destination ||
      destination.startsWith("#") ||
      /^[A-Za-z][A-Za-z0-9+.-]*:/u.test(destination)
    ) continue;
    output.push({ destination, index: match.index + match[0].indexOf(match[1]) });
  }
  return output;
}

export function frontmatterLocalPaths(text) {
  const range = frontmatterRange(text);
  if (!range) return [];
  const frontmatter = text.slice(...range);
  const output = [];
  const pattern = /(?:storage|production|attachments)\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+/g;
  let match;
  while ((match = pattern.exec(frontmatter)) !== null) {
    output.push({ destination: match[0].replace(/[.,;:]+$/u, ""), index: match.index });
  }
  return output;
}

export function resolveWorkspacePath(destination, workspace = process.cwd()) {
  const withoutAnchor = destination.split("#", 1)[0];
  let decoded;
  try {
    decoded = decodeURIComponent(withoutAnchor);
  } catch {
    return { safe: false, reason: "encoding_non_valido", absolute: null };
  }
  if (!decoded || decoded.includes("\\") || path.isAbsolute(decoded)) {
    return { safe: false, reason: "path_non_relativo", absolute: null };
  }
  const normalized = posix(path.posix.normalize(decoded));
  if (normalized === ".." || normalized.startsWith("../") || normalized !== decoded) {
    return { safe: false, reason: "path_non_normalizzato", absolute: null };
  }
  const workspaceAbsolute = path.resolve(workspace);
  const absolute = path.resolve(workspaceAbsolute, decoded);
  const relative = path.relative(workspaceAbsolute, absolute);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return { safe: false, reason: "path_fuori_workspace", absolute };
  }
  return { safe: true, reason: null, absolute, normalized };
}
