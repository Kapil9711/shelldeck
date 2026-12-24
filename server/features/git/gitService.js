'use strict';

const { execFile } = require('child_process');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

function runGit(cwd, args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: cwd || os.homedir() }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr?.trim() || err.message));
      resolve(stdout);
    });
  });
}

/**
 * Returns true when a git porcelain v1 XY status pair represents a merge conflict.
 */
function isConflictStatus(x, y) {
  return x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D');
}

async function getGitStatus(cwd) {
  try {
    await runGit(cwd, ['rev-parse', '--is-inside-work-tree']);
  } catch {
    return { isRepo: false, branch: '', conflicts: [], staged: [], unstaged: [] };
  }

  const out = await runGit(cwd, ['status', '--porcelain=v1', '-b']);
  const lines = out.split('\n').filter(Boolean);
  let branch = '';
  const conflicts = [];
  const staged = [];
  const unstaged = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      branch = line.slice(3).split('...')[0].trim();
      continue;
    }
    const x = line[0];
    const y = line[1];
    const filePath = line.slice(3).trim();
    if (isConflictStatus(x, y)) {
      conflicts.push({ path: filePath, status: `${x}${y}` });
      continue;
    }
    if (x !== ' ' && x !== '?') {
      staged.push({ path: filePath, status: x });
    }
    if (y !== ' ' || x === '?') {
      unstaged.push({ path: filePath, status: x === '?' ? 'U' : y });
    }
  }

  return { isRepo: true, branch, conflicts, staged, unstaged };
}

function stageFile(cwd, filePath) {
  return runGit(cwd, ['add', '--', filePath]);
}

function unstageFile(cwd, filePath) {
  return runGit(cwd, ['restore', '--staged', '--', filePath]);
}

function stageAll(cwd) {
  return runGit(cwd, ['add', '-A']);
}

async function commitChanges(cwd, message) {
  if (!message || !message.trim()) throw new Error('Commit message is required');
  return runGit(cwd, ['commit', '-m', message.trim()]);
}

async function getGitFileDiff(cwd, filePath, staged = false) {
  const args = staged ? ['diff', '--cached', '--', filePath] : ['diff', '--', filePath];
  let diff = await runGit(cwd, args);
  if (!diff.trim()) {
    try {
      const fullPath = path.join(cwd || os.homedir(), filePath);
      const raw = await fs.readFile(fullPath, 'utf8');
      diff = raw
        .split('\n')
        .map((line) => `+${line}`)
        .join('\n');
    } catch {
      diff = '(Binary or empty file)';
    }
  }
  return { filePath, staged, diff };
}

async function getGitDetails(cwd) {
  let commits = [];
  let branches = [];
  let remoteBranches = [];
  try {
    const logOut = await runGit(cwd, ['log', '-n', '20', '--pretty=format:%h|%s|%cr']);
    commits = logOut
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, message, time] = line.split('|');
        return { hash, message, time };
      });
  } catch {
    commits = [];
  }
  try {
    const brOut = await runGit(cwd, ['branch', '--format=%(refname:short)|%(HEAD)']);
    branches = brOut
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [name, head] = line.split('|');
        return { name, current: head === '*' };
      });
  } catch {
    branches = [];
  }
  try {
    const remoteOut = await runGit(cwd, ['branch', '-r', '--format=%(refname:short)']);
    remoteBranches = remoteOut
      .split('\n')
      .map((line) => line.trim())
      .filter((name) => name && !name.endsWith('/HEAD') && name !== 'origin');
  } catch {
    remoteBranches = [];
  }
  return { commits, branches, remoteBranches };
}

async function checkoutRef(cwd, ref) {
  if (!ref) throw new Error('Ref is required');
  if (ref.startsWith('origin/')) {
    const localName = ref.slice('origin/'.length);
    try {
      return await runGit(cwd, ['checkout', localName]);
    } catch {
      return runGit(cwd, ['checkout', '--track', ref]);
    }
  }
  return runGit(cwd, ['checkout', ref]);
}

function renameBranch(cwd, oldName, newName) {
  if (!oldName || !newName || !newName.trim()) throw new Error('Branch names are required');
  return runGit(cwd, ['branch', '-m', oldName, newName.trim()]);
}

function deleteBranch(cwd, name) {
  if (!name) throw new Error('Branch name is required');
  return runGit(cwd, ['branch', '-d', name]);
}

module.exports = {
  isConflictStatus,
  getGitStatus,
  stageFile,
  unstageFile,
  stageAll,
  commitChanges,
  getGitFileDiff,
  getGitDetails,
  checkoutRef,
  renameBranch,
  deleteBranch,
};
