'use strict';

const fs = require('fs/promises');
const os = require('os');
const path = require('path');

function getRulePath(target) {
  if (target === 'codex') {
    return path.join(os.homedir(), '.codex', 'AGENTS.md');
  }
  return path.join(os.homedir(), '.gemini', 'GEMINI.md');
}

async function readGlobalRules(target = 'agy') {
  const filePath = getRulePath(target);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await fs.access(filePath);
  } catch {
    await fs.writeFile(
      filePath,
      `# Global ${target === 'codex' ? 'Codex' : 'Antigravity'} Rules\n\n- Follow project conventions.\n`,
      'utf8'
    );
  }
  const content = await fs.readFile(filePath, 'utf8');
  return { path: filePath, content };
}

async function writeGlobalRules(target = 'agy', content = '') {
  const filePath = getRulePath(target);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, String(content), 'utf8');
  return { path: filePath, content: String(content) };
}

module.exports = { readGlobalRules, writeGlobalRules };
