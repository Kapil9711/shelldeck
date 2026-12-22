'use strict';

const fs = require('node:fs/promises');

const SEARCH_BYTES = 512 * 1024;
const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'coverage']);
const MAX_MATCHES = 100;

/** Reads up to the search size limit from a regular local file. */
async function readSearchFile(filePath) {
  const file = await fs.open(filePath, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > SEARCH_BYTES) return null;
    const buffer = Buffer.alloc(stat.size);
    const { bytesRead } = await file.read(buffer);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** Creates a matcher for common named declarations in source files. */
function declarationPattern(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    '(?:^|[\\s;{}])(?:function\\s*\\*?\\s+|class\\s+|interface\\s+|type\\s+|enum\\s+|' +
    'def\\s+|func\\s+|fn\\s+|struct\\s+|trait\\s+|(?:const|let|var)\\s+)(' + escaped + ')(?![\\w$])' +
    '|^\\s*(?:(?:public|private|protected|static|async|override|readonly)\\s+)*(' + escaped +
    ')\\s*(?:\\([^;]*\\)\\s*(?::[^={]+)?\\{|[:=]\\s*(?:async\\s+)?(?:function\\b|\\([^)]*\\)\\s*=>))', 'd'
  );
}

/** Returns up to limit text or declaration matches with one-based editor coordinates. */
function findContentMatches(content, entry, query, definitions, limit = MAX_MATCHES) {
  if (!content || content.includes(0)) return [];
  const source = content.toString('utf8');
  if (source.includes('\uFFFD')) return [];
  if (!query || limit <= 0) return [];
  const declaration = definitions ? declarationPattern(query) : null;
  const needle = definitions ? null : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  const results = [];
  for (const [index, line] of source.split(/\r\n|\n|\r/).entries()) {
    if (definitions && /^\s*(?:\/\/|\/\*|\*|#(?!\[))/.test(line)) continue;
    const definition = declaration?.exec(line);
    const column = declaration
      ? (definition ? (definition.indices[1] ?? definition.indices[2])[0] : -1)
      : (needle.exec(line)?.index ?? -1);
    if (column < 0) continue;
    results.push({ path: entry.path, line: index + 1, column: column + 1, text: line.trim().slice(0, 240) });
    if (results.length >= limit) break;
  }
  return results;
}

/**
 * Searches regular files beneath root using injected directory and file readers.
 * Returns bounded matches and whether traversal stopped before exhausting the scope.
 * Propagates a failure to read the root and skips unavailable descendants.
 */
async function searchContent({ root, query, definitions, readEntries, readFile, signal, now = Date.now }) {
  const matches = [];
  const folders = [root];
  const deadline = now() + 3500;
  let scanned = 0;
  const stopped = () => signal.aborted || now() >= deadline || scanned >= 2500 || matches.length > MAX_MATCHES;
  for (const [index, folder] of folders.entries()) {
    if (stopped() || index >= 500) return { matches: matches.slice(0, MAX_MATCHES), limited: true };
    let entries;
    try {
      entries = await readEntries(folder);
    } catch (error) {
      if (index === 0) throw error;
      continue;
    }
    for (const entry of entries) {
      if (stopped()) return { matches: matches.slice(0, MAX_MATCHES), limited: true };
      if (entry.name.startsWith('.') || SKIP.has(entry.name)) continue;
      if (entry.isDirectory) {
        folders.push(entry.path);
        continue;
      }
      scanned++;
      const content = await readFile(entry.path).catch(() => null);
      matches.push(...findContentMatches(content, entry, query, definitions, MAX_MATCHES + 1 - matches.length));
    }
  }
  return { matches: matches.slice(0, MAX_MATCHES), limited: matches.length > MAX_MATCHES };
}

module.exports = { SEARCH_BYTES, findContentMatches, readSearchFile, searchContent };
