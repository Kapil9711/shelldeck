'use strict';

const fs = require('fs/promises');
const path = require('path');
const os = require('os');

const MAX_PREVIEW_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']);
const pendingRenames = new Set();

/**
 * Lists entries in a local directory, sorted with folders first.
 * @param {string} [targetPath]
 * @param {boolean} [includeModified] Include modification times and non-regular entries for display.
 */
async function listLocalDir(targetPath, includeModified = true) {
  const resolved = path.resolve(targetPath || os.homedir());
  const dirents = await fs.readdir(resolved, { withFileTypes: true });

  const entries = dirents
    .filter((d) => !d.name.startsWith('.DS_Store') && (includeModified || d.isFile() || d.isDirectory()))
    .map((d) => ({
      name: d.name,
      path: path.join(resolved, d.name),
      isDirectory: d.isDirectory(),
    }))
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  if (includeModified) {
    const pending = entries.values();
    await Promise.all(Array.from({ length: Math.min(16, entries.length) }, async () => {
      for (const entry of pending) {
        entry.modifiedAt = (await fs.lstat(entry.path).catch(() => null))?.mtimeMs ?? null;
      }
    }));
  }

  return {
    path: resolved,
    parent: path.dirname(resolved),
    entries,
  };
}

/** Resolves a sibling name for a rename, throwing if either input is invalid. */
function renameDestination(filePath, name, paths = path) {
  if (!paths.isAbsolute(filePath) || filePath === paths.parse(filePath).root) {
    throw new Error('Select a file or folder to rename.');
  }
  if (typeof name !== 'string' || !name.trim() || name === '.' || name === '..' ||
      name.includes('/') || name.includes('\0') || paths.basename(name) !== name ||
      (paths === path.win32 && (/[<>:"|?*]/.test(name) || /[. ]$/.test(name)))) {
    throw new Error('Enter a valid name without a path.');
  }
  return paths.join(paths.dirname(filePath), name);
}

/** Renames an existing local item and rejects destination conflicts. */
async function renameLocalEntry(filePath, name) {
  const destination = renameDestination(filePath, name);
  // WHY: concurrent ShellDeck requests must not both pass the destination check.
  const key = destination.toLowerCase();
  if (pendingRenames.has(key)) throw new Error('A rename to that name is already in progress.');
  pendingRenames.add(key);
  try {
    const source = await fs.lstat(filePath);
    if (destination === filePath) return { path: destination };
    const target = await fs.lstat(destination).catch((err) => {
      if (err.code === 'ENOENT') return false;
      throw err;
    });
    if (target) {
      const sameItem = source.dev === target.dev && source.ino === target.ino;
      const caseOnly = filePath.toLowerCase() === destination.toLowerCase();
      const exactNameExists = sameItem && caseOnly &&
        (await fs.readdir(path.dirname(destination))).includes(name);
      if (!sameItem || !caseOnly || exactNameExists) {
        throw new Error('An item with that name already exists.');
      }
    }
    await fs.rename(filePath, destination);
    return { path: destination };
  } finally {
    pendingRenames.delete(key);
  }
}

const SKIPPED_SEARCH_FOLDERS = new Set(['node_modules', '.git', '.next', '.cache']);

/** Searches regular files by name under root, bounded by traversal time and result count. */
async function searchFiles(root, query, showHidden, readEntries, signal) {
  const needle = query.trim().toLowerCase();
  if (!needle) return { files: [], limited: false };
  const folders = [root];
  const matches = [];
  const deadline = Date.now() + 3500;
  let index = 0;
  for (; index < folders.length && index < 500 && Date.now() < deadline && !signal.aborted; index++) {
    let entries;
    try {
      entries = await readEntries(folders[index]);
    } catch (err) {
      if (index === 0) throw err;
      continue;
    }
    for (const entry of entries) {
      if (!showHidden && entry.name.startsWith('.')) continue;
      if (entry.isDirectory) {
        if (!SKIPPED_SEARCH_FOLDERS.has(entry.name)) folders.push(entry.path);
        continue;
      }
      const name = entry.name.toLowerCase();
      if (name.includes(needle)) {
        const rank = name === needle ? 0 : name.startsWith(needle) ? 1 : 2;
        matches.push({ name: entry.name, path: entry.path, rank });
      }
    }
  }
  matches.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
  return {
    files: matches.slice(0, 100).map(({ name, path }) => ({ name, path })),
    limited: index < folders.length || matches.length > 100,
  };
}

/**
 * Reads a local file for preview (text or base64 image).
 * @param {string} filePath
 */
async function readLocalPreview(filePath) {
  const expanded = filePath.startsWith('~')
    ? path.join(os.homedir(), filePath.slice(1))
    : filePath;
  const resolved = path.resolve(expanded);
  const stat = await fs.stat(resolved);
  if (stat.isDirectory()) {
    throw new Error('Cannot preview a directory');
  }
  if (stat.size > MAX_PREVIEW_BYTES) {
    return {
      path: resolved,
      name: path.basename(resolved),
      kind: 'too-large',
      size: stat.size,
    };
  }

  const ext = path.extname(resolved).toLowerCase();
  if (ext === '.pdf') {
    const buf = await fs.readFile(resolved);
    return {
      path: resolved,
      name: path.basename(resolved),
      kind: 'pdf',
      mime: 'application/pdf',
      content: buf.toString('base64'),
    };
  }
  if (IMAGE_EXTS.has(ext)) {
    const buf = await fs.readFile(resolved);
    const mime = ext === '.svg' ? 'image/svg+xml' : `image/${ext.slice(1)}`;
    return {
      path: resolved,
      name: path.basename(resolved),
      kind: 'image',
      mime,
      content: buf.toString('base64'),
    };
  }

  const content = await fs.readFile(resolved, 'utf8');
  return {
    path: resolved,
    name: path.basename(resolved),
    kind: 'text',
    ext,
    content,
  };
}

async function writeLocalFile(filePath, content) {
  const resolved = path.resolve(filePath);
  await fs.writeFile(resolved, content, 'utf8');
  return readLocalPreview(resolved);
}

async function ensureAiDoc(cwd, filename) {
  const allowed = new Set(['GEMINI.md', 'AGENTS.md']);
  if (!allowed.has(filename)) throw new Error('Unsupported AI doc filename');
  const target = path.join(path.resolve(cwd || os.homedir()), filename);
  try {
    await fs.access(target);
  } catch {
    const globalRef = filename === 'GEMINI.md' ? '~/.gemini/GEMINI.md' : '~/.codex/AGENTS.md';
    const template = `# ${filename === 'GEMINI.md' ? 'Antigravity (GEMINI)' : 'Codex (AGENTS)'} Project Rules\n\n- Always follow the global rules in \`${globalRef}\`.\n- If \`SHELLDECK_CONTEXT_FILE\` is set, read it before starting and append a brief handoff summary when finished.\n`;
    await fs.writeFile(target, template, 'utf8');
  }
  return readLocalPreview(target);
}

module.exports = { listLocalDir, renameLocalEntry, renameDestination, searchFiles, readLocalPreview, writeLocalFile, ensureAiDoc, MAX_PREVIEW_BYTES };
