'use strict';

const fs = require('fs/promises');
const os = require('os');
const path = require('path');

function getDefaultContextPath() {
  return path.join(os.homedir(), '.shelldeck', 'context.md');
}

async function ensureContextFile(filePath = getDefaultContextPath()) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await fs.access(filePath);
  } catch {
    await fs.writeFile(filePath, '# ShellDeck Shared AI Context\n\n', 'utf8');
  }
  return filePath;
}

async function readContext(filePath = getDefaultContextPath()) {
  const target = await ensureContextFile(filePath);
  const content = await fs.readFile(target, 'utf8');
  return { path: target, content };
}

async function appendContext(entry, source = 'user', filePath = getDefaultContextPath()) {
  if (!entry || !entry.trim()) throw new Error('Context entry cannot be empty');
  const target = await ensureContextFile(filePath);
  const block = `\n## [${source}] ${new Date().toISOString()}\n${entry.trim()}\n`;
  await fs.appendFile(target, block, 'utf8');
  return readContext(target);
}

async function clearContext(filePath = getDefaultContextPath()) {
  const target = await ensureContextFile(filePath);
  await fs.writeFile(target, '# ShellDeck Shared AI Context\n\n', 'utf8');
  return readContext(target);
}

/**
 * Compresses raw terminal scrollback into a token-efficient summary:
 * strips ANSI codes, collapses duplicate/blank lines, and keeps the latest ~12k chars.
 * @param {string} rawLog
 */
function compressTerminalLog(rawLog) {
  const noAnsi = String(rawLog || '').replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '');
  const lines = noAnsi.split(/\r?\n/);
  const deduped = [];
  for (const line of lines) {
    const trimmed = line.trimEnd();
    if (!trimmed) continue;
    if (deduped.length > 0 && deduped[deduped.length - 1] === trimmed) continue;
    deduped.push(trimmed);
  }
  const joined = deduped.join('\n');
  const MAX_CHARS = 12000;
  return joined.length > MAX_CHARS ? `...(truncated)...\n${joined.slice(-MAX_CHARS)}` : joined;
}

async function appendCompressedLog(rawLog, source = 'terminal', filePath = getDefaultContextPath()) {
  const compressed = compressTerminalLog(rawLog);
  if (!compressed) throw new Error('Terminal log is empty');
  return appendContext(`\`\`\`\n${compressed}\n\`\`\``, source, filePath);
}

module.exports = {
  getDefaultContextPath,
  readContext,
  appendContext,
  clearContext,
  compressTerminalLog,
  appendCompressedLog,
};
