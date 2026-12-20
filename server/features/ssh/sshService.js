'use strict';

const fs = require('fs/promises');
const path = require('path');
const { Client } = require('ssh2');

const sshSessions = new Map();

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
function attachSshShell(sessionId, ws) {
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
function readSshPreview(sessionId, filePath) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  return new Promise((resolve, reject) => {
    session.conn.sftp((err, sftp) => {
      if (err) return reject(err);
      sftp.readFile(filePath, (readErr, buf) => {
        sftp.end();
        if (readErr) return reject(readErr);
        resolve({
          path: filePath,
          name: path.posix.basename(filePath),
          kind: 'text',
          ext: path.posix.extname(filePath).toLowerCase(),
          content: buf.toString('utf8'),
        });
      });
    });
  });
}

module.exports = { connectSsh, attachSshShell, listSshDir, readSshPreview };
