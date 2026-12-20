'use strict';

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { Client } = require('ssh2');

const sshSessions = new Map();
const PROFILES_PATH = path.join(os.homedir(), '.shelldeck', 'profiles.json');

async function listProfiles() {
  try {
    const raw = await fs.readFile(PROFILES_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveProfile(profile) {
  const list = await listProfiles();
  const id = profile.id || `${profile.username}@${profile.host}:${Number(profile.port) || 22}`;
  const next = [
    ...list.filter((p) => p.id !== id),
    {
      id,
      name: profile.name || `${profile.username}@${profile.host}`,
      host: profile.host,
      port: Number(profile.port) || 22,
      username: profile.username,
      pemPath: profile.pemPath || '',
    },
  ];
  await fs.mkdir(path.dirname(PROFILES_PATH), { recursive: true });
  await fs.writeFile(PROFILES_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

async function deleteProfile(id) {
  const list = await listProfiles();
  const next = list.filter((p) => p.id !== id);
  await fs.mkdir(path.dirname(PROFILES_PATH), { recursive: true });
  await fs.writeFile(PROFILES_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

/**
 * Creates and stores an SSH connection using a .pem key path or password.
 * @param {{ id: string, host: string, port?: number, username: string, pemPath?: string, password?: string }} opts
 */
async function connectSsh(opts) {
  const conn = new Client();
  const connectConfig = {
    host: opts.host,
    port: Number(opts.port) || 22,
    username: opts.username,
    readyTimeout: 15000,
  };

  if (opts.pemPath) {
    const expanded = opts.pemPath.startsWith('~')
      ? path.join(require('os').homedir(), opts.pemPath.slice(1))
      : opts.pemPath;
    connectConfig.privateKey = await fs.readFile(expanded, 'utf8');
  } else if (opts.password) {
    connectConfig.password = opts.password;
  }

  await new Promise((resolve, reject) => {
    conn.on('ready', resolve);
    conn.on('error', reject);
    conn.connect(connectConfig);
  });

  sshSessions.set(opts.id, { conn, label: `${opts.username}@${opts.host}:${connectConfig.port}` });
  return { id: opts.id, label: `${opts.username}@${opts.host}:${connectConfig.port}` };
}

/**
 * Attaches an interactive SSH shell stream to a WebSocket.
 * @param {string} sessionId
 * @param {import('ws').WebSocket} ws
 */
function attachSshShell(sessionId, ws, cwd) {
  const session = sshSessions.get(sessionId);
  if (!session) {
    ws.send(JSON.stringify({ type: 'data', data: '\r\n[ShellDeck] SSH session not found.\r\n' }));
    ws.close();
    return;
  }

  session.conn.shell({ term: 'xterm-256color', cols: 100, rows: 30 }, (err, stream) => {
    if (err) {
      ws.send(JSON.stringify({ type: 'data', data: `\r\n[ShellDeck] SSH shell error: ${err.message}\r\n` }));
      ws.close();
      return;
    }

    if (cwd) {
      stream.write(`cd "${String(cwd).replace(/"/g, '\\"')}" && clear\n`);
    }

    stream.on('data', (chunk) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data: chunk.toString('utf8') }));
      }
    });

    stream.on('close', () => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'exit', exitCode: 0 }));
        ws.close();
      }
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'data' && typeof msg.data === 'string') {
          stream.write(msg.data);
        } else if (msg.type === 'resize' && msg.cols && msg.rows) {
          stream.setWindow(msg.rows, msg.cols, 0, 0);
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      stream.end();
    });
  });
}

/**
 * Lists a remote directory over SFTP for an active SSH session.
 * @param {string} sessionId
 * @param {string} [targetPath]
 */
function listSshDir(sessionId, targetPath = '/') {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  return new Promise((resolve, reject) => {
    session.conn.sftp((err, sftp) => {
      if (err) return reject(err);
      const dir = targetPath || '/';
      sftp.readdir(dir, (readErr, list) => {
        sftp.end();
        if (readErr) return reject(readErr);
        const entries = list
          .map((item) => ({
            name: item.filename,
            path: path.posix.join(dir, item.filename),
            isDirectory: item.longname.startsWith('d'),
          }))
          .sort((a, b) => {
            if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
        resolve({
          path: dir,
          parent: path.posix.dirname(dir),
          entries,
        });
      });
    });
  });
}

/**
 * Reads a remote text file over SFTP for preview.
 * @param {string} sessionId
 * @param {string} filePath
 */
function execSshCommand(sessionId, command) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  return new Promise((resolve, reject) => {
    session.conn.exec(command, (err, stream) => {
      if (err) return reject(err);
      let out = '';
      stream.on('data', (d) => {
        out += d.toString('utf8');
      });
      stream.on('close', () => resolve(out));
    });
  });
}

async function readSshPreview(sessionId, filePath) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  let target = filePath;
  if (target.startsWith('~/')) {
    const home = (await execSshCommand(sessionId, 'echo $HOME')).trim() || '/root';
    target = path.posix.join(home, target.slice(2));
  }

  return new Promise((resolve, reject) => {
    session.conn.sftp((err, sftp) => {
      if (err) return reject(err);
      sftp.readFile(target, (readErr, buf) => {
        sftp.end();
        if (readErr) return reject(readErr);
        resolve({
          path: target,
          name: path.posix.basename(target),
          kind: 'text',
          ext: path.posix.extname(target).toLowerCase(),
          content: buf.toString('utf8'),
        });
      });
    });
  });
}

function writeSshFile(sessionId, filePath, content) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  return new Promise((resolve, reject) => {
    session.conn.sftp((err, sftp) => {
      if (err) return reject(err);
      sftp.writeFile(filePath, String(content ?? ''), 'utf8', (writeErr) => {
        sftp.end();
        if (writeErr) return reject(writeErr);
        resolve({
          path: filePath,
          name: path.posix.basename(filePath),
          kind: 'text',
          ext: path.posix.extname(filePath).toLowerCase(),
          content: String(content ?? ''),
        });
      });
    });
  });
}

function createSshEntry(sessionId, targetPath, isDirectory) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  return new Promise((resolve, reject) => {
    session.conn.sftp((err, sftp) => {
      if (err) return reject(err);
      const done = (opErr) => {
        sftp.end();
        if (opErr) return reject(opErr);
        resolve({ ok: true, path: targetPath });
      };
      if (isDirectory) sftp.mkdir(targetPath, done);
      else sftp.writeFile(targetPath, '', 'utf8', done);
    });
  });
}

module.exports = {
  connectSsh,
  attachSshShell,
  listSshDir,
  readSshPreview,
  writeSshFile,
  createSshEntry,
  execSshCommand,
  listProfiles,
  saveProfile,
  deleteProfile,
};
