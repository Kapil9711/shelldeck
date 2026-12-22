'use strict';

const { SEARCH_BYTES, searchContent } = require('../files/contentSearch');

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { Client } = require('ssh2');
const { renameDestination, searchFiles } = require('../files/fileService');
const { shellQuote, isSudoPasswordError, parseLsOutput } = require('./sshSudoHelpers');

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
  conn.once('close', () => {
    if (sshSessions.get(opts.id)?.conn === conn) sshSessions.delete(opts.id);
  });
  return { id: opts.id, label: `${opts.username}@${opts.host}:${connectConfig.port}` };
}

/**
 * Attaches an interactive SSH shell stream to a WebSocket.
 * Reuses an existing shell stream for the same termId so splitting/remounting preserves state.
 * @param {string} sessionId
 * @param {import('ws').WebSocket} ws
 * @param {string} [cwd]
 * @param {string} [termId]
 * @param {boolean} [skipHistory]
 */
function attachSshShell(sessionId, ws, cwd, termId, skipHistory = false) {
  const session = sshSessions.get(sessionId);
  if (!session) {
    ws.send(JSON.stringify({ type: 'data', data: '\r\n[ShellDeck] SSH session expired. Use SSH Quick Connect to reconnect.\r\n' }));
    ws.send(JSON.stringify({ type: 'exit', exitCode: 1 }));
    ws.close();
    return;
  }

  if (!session.shells) session.shells = new Map();

  const wireClient = (shellEntry) => {
    shellEntry.clients.add(ws);
    if (!skipHistory && shellEntry.history && ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: shellEntry.history }));
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ping') {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        } else if (msg.type === 'data' && typeof msg.data === 'string') {
          shellEntry.stream.write(msg.data);
        } else if (msg.type === 'resize' && msg.cols && msg.rows) {
          shellEntry.stream.setWindow(msg.rows, msg.cols, 0, 0);
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      shellEntry.clients.delete(ws);
      if (!termId && shellEntry.clients.size === 0) {
        shellEntry.stream.end();
      }
    });
  };

  if (termId && session.shells.has(termId)) {
    wireClient(session.shells.get(termId));
    return;
  }

  session.conn.shell({ term: 'xterm-256color', cols: 100, rows: 30 }, (err, stream) => {
    if (err) {
      ws.send(JSON.stringify({ type: 'data', data: `\r\n[ShellDeck] SSH shell error: ${err.message}\r\n` }));
      ws.close();
      return;
    }

    const shellEntry = { stream, history: '', clients: new Set() };
    if (termId) session.shells.set(termId, shellEntry);

    if (cwd) {
      stream.write(`cd "${String(cwd).replace(/"/g, '\\"')}" && clear\n`);
    }

    stream.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      shellEntry.history = (shellEntry.history + text).slice(-65536);
      for (const client of shellEntry.clients) {
        if (client.readyState === client.OPEN) {
          client.send(JSON.stringify({ type: 'data', data: text }));
        }
      }
    });

    stream.on('close', () => {
      if (termId) session.shells.delete(termId);
      for (const client of shellEntry.clients) {
        if (client.readyState === client.OPEN) {
          client.send(JSON.stringify({ type: 'exit', exitCode: 0 }));
          client.close();
        }
      }
      shellEntry.clients.clear();
    });

    wireClient(shellEntry);
  });
}

async function withSftp(sessionId, operation) {
  const session = sshSessions.get(sessionId);
  if (!session) throw new Error('SSH session not found');
  const sftp = await new Promise((resolve, reject) => {
    session.conn.sftp((err, client) => err ? reject(err) : resolve(client));
  });
  try {
    return await operation(sftp);
  } finally {
    sftp.end();
  }
}

function readSftpEntries(sftp, dir, forSearch = false) {
  return new Promise((resolve, reject) => {
    sftp.readdir(dir, (err, list) => {
      if (err) return reject(err);
      resolve(list.filter((item) =>
        item.filename !== '.' && item.filename !== '..' &&
        (!forSearch || /^[d-]/.test(item.longname))
      ).map((item) => ({
        name: item.filename,
        path: path.posix.join(dir, item.filename),
        isDirectory: item.attrs?.isDirectory() || item.longname.startsWith('d'),
        modifiedAt: Number.isFinite(item.attrs?.mtime) ? item.attrs.mtime * 1000 : null,
      })));
    });
  });
}

/**
 * Stores a sudo password in memory for the active SSH session.
 * @param {string} sessionId
 * @param {string} password
 */
function setSudoPassword(sessionId, password) {
  const session = sshSessions.get(sessionId);
  if (!session) throw new Error('SSH session not found');
  session.sudoPassword = String(password || '');
}

/**
 * Executes a shell command on the remote host using sudo.
 * Uses `sudo -S -p ""` when a sudo password is cached, or `sudo -n` otherwise.
 * @param {string} sessionId
 * @param {string} rawCommand
 * @param {string|null} [stdinData]
 * @returns {Promise<string>}
 */
function runSudoCommand(sessionId, rawCommand, stdinData = null) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  const hasPassword = Boolean(session.sudoPassword);
  const sudoCmd = hasPassword
    ? `sudo -S -p "" sh -c ${shellQuote(rawCommand)}`
    : `sudo -n sh -c ${shellQuote(rawCommand)}`;

  return new Promise((resolve, reject) => {
    session.conn.exec(sudoCmd, (err, stream) => {
      if (err) return reject(err);
      let stdout = '';
      let stderr = '';
      stream.on('data', (d) => { stdout += d.toString('utf8'); });
      stream.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
      stream.on('close', (code) => {
        if (code === 0) return resolve(stdout);
        if (isSudoPasswordError(stderr)) {
          if (hasPassword) delete session.sudoPassword;
          const authErr = new Error('Sudo password required or incorrect');
          authErr.code = 'SUDO_PASSWORD_REQUIRED';
          return reject(authErr);
        }
        reject(new Error(stderr.trim() || `Sudo command exited with code ${code}`));
      });

      if (hasPassword) stream.write(`${session.sudoPassword}\n`);
      if (stdinData !== null) stream.write(String(stdinData));
      stream.end();
    });
  });
}

/** Lists a remote directory over SFTP (or sudo ls) and rejects if the session or path is unavailable. */
async function listSshDir(sessionId, targetPath = '/', useSudo = false) {
  if (useSudo) {
    const requested = targetPath || '/';
    const dir = path.posix.isAbsolute(requested)
      ? path.posix.normalize(requested)
      : (await runSudoCommand(sessionId, `cd ${shellQuote(requested)} && pwd`)).trim() || '/';
    const stdout = await runSudoCommand(sessionId, `ls -la ${shellQuote(dir)}`);
    return { path: dir, parent: path.posix.dirname(dir), entries: parseLsOutput(dir, stdout) };
  }
  return withSftp(sessionId, async (sftp) => {
    const requested = targetPath || '/';
    const dir = path.posix.isAbsolute(requested) ? path.posix.normalize(requested) :
      await new Promise((resolve, reject) => {
        sftp.realpath(requested, (err, absolute) => err ? reject(err) : resolve(absolute));
      });
    const entries = await readSftpEntries(sftp, dir);
    entries.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));
    return { path: dir, parent: path.posix.dirname(dir), entries };
  });
}

/** Searches a remote folder over one SFTP channel (or sudo) for the active SSH session. */
function searchSshFiles(sessionId, root, query, showHidden, signal, useSudo = false) {
  if (useSudo) {
    return searchFiles(root, query, showHidden, async (dir) => (await listSshDir(sessionId, dir, true)).entries, signal);
  }
  return withSftp(sessionId, (sftp) =>
    searchFiles(root, query, showHidden, (dir) => readSftpEntries(sftp, dir, true), signal)
  );
}

/** Searches remote regular files through one SFTP session with bounded reads. */
function searchSshContent(sessionId, options) {
  return withSftp(sessionId, (sftp) => searchContent({
    ...options,
    readEntries: (dir) => readSftpEntries(sftp, dir, true),
    readFile: async (filePath) => {
      const stream = sftp.createReadStream(filePath, { end: SEARCH_BYTES });
      const abort = () => stream.destroy();
      options.signal.addEventListener('abort', abort, { once: true });
      try {
        const chunks = [];
        for await (const chunk of stream) chunks.push(chunk);
        const content = Buffer.concat(chunks);
        return content.length <= SEARCH_BYTES ? content : null;
      } finally {
        options.signal.removeEventListener('abort', abort);
      }
    },
  }));
}

/** Renames a sibling through standard SFTP rename (or sudo mv), which rejects an existing destination. */
async function renameSshEntry(sessionId, filePath, name, useSudo = false) {
  const destination = renameDestination(filePath, name, path.posix);
  if (destination === filePath) return { path: destination };
  if (useSudo) {
    await runSudoCommand(sessionId, `[ ! -e ${shellQuote(destination)} ] && mv ${shellQuote(filePath)} ${shellQuote(destination)}`);
    return { path: destination };
  }
  return withSftp(sessionId, (sftp) => new Promise((resolve, reject) => {
    sftp.rename(filePath, destination, (err) => err ? reject(err) : resolve({ path: destination }));
  }));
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

async function readSshPreview(sessionId, filePath, useSudo = false) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  let target = filePath;
  if (target.startsWith('~/')) {
    const home = (await execSshCommand(sessionId, 'echo $HOME')).trim() || '/root';
    target = path.posix.join(home, target.slice(2));
  }

  if (useSudo) {
    const content = await runSudoCommand(sessionId, `cat ${shellQuote(target)}`);
    return {
      path: target,
      name: path.posix.basename(target),
      kind: 'text',
      ext: path.posix.extname(target).toLowerCase(),
      content,
    };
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

async function writeSshFile(sessionId, filePath, content, useSudo = false) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  const text = String(content ?? '');
  if (useSudo) {
    await runSudoCommand(sessionId, `cat > ${shellQuote(filePath)}`, text);
    return {
      path: filePath,
      name: path.posix.basename(filePath),
      kind: 'text',
      ext: path.posix.extname(filePath).toLowerCase(),
      content: text,
    };
  }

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

async function createSshEntry(sessionId, targetPath, isDirectory, useSudo = false) {
  const session = sshSessions.get(sessionId);
  if (!session) return Promise.reject(new Error('SSH session not found'));

  if (useSudo) {
    const cmd = isDirectory ? `mkdir -p ${shellQuote(targetPath)}` : `touch ${shellQuote(targetPath)}`;
    await runSudoCommand(sessionId, cmd);
    return { ok: true, path: targetPath };
  }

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
  searchSshContent,
  connectSsh,
  attachSshShell,
  setSudoPassword,
  listSshDir,
  searchSshFiles,
  renameSshEntry,
  readSshPreview,
  writeSshFile,
  createSshEntry,
  execSshCommand,
  listProfiles,
  saveProfile,
  deleteProfile,
};
