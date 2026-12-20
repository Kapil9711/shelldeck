'use strict';

const fs = require('fs/promises');
const path = require('path');
const os = require('os');

const MAX_PREVIEW_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']);

/**
 * Lists entries in a local directory, sorted with folders first.
 * @param {string} [targetPath]
 */
async function listLocalDir(targetPath) {
  const resolved = path.resolve(targetPath || os.homedir());
  const dirents = await fs.readdir(resolved, { withFileTypes: true });

  const entries = dirents
    .filter((d) => !d.name.startsWith('.DS_Store'))
    .map((d) => ({
      name: d.name,
      path: path.join(resolved, d.name),
      isDirectory: d.isDirectory(),
    }))
    .sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  return {
    path: resolved,
    parent: path.dirname(resolved),
    entries,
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

module.exports = { listLocalDir, readLocalPreview, writeLocalFile, ensureAiDoc, MAX_PREVIEW_BYTES };
