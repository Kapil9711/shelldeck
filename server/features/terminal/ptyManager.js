'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const pty = require('node-pty');
const { getDefaultContextPath } = require('../context/contextService');

const ptySessions = new Map();
const CWD_STORE_PATH = path.join(os.homedir(), '.shelldeck', 'term-cwds.json');
// Keep disconnected PTYs alive for 30 minutes so laptop sleep/lock doesn't kill running shells.
const PTY_GRACE_MS = 30 * 60 * 1000;

function schedulePtyKill(termId, sessionObj, ptyProcess) {
  sessionObj.killTimer = setTimeout(async () => {
    const current = await getPtyCwd(termId);
    saveCwd(termId, current);
    ptySessions.delete(termId);
    ptyProcess.kill();
  }, PTY_GRACE_MS);
  sessionObj.killTimer.unref?.();
}

function loadSavedCwd(termId) {
  if (!termId) return null;
  try {
    const data = JSON.parse(fs.readFileSync(CWD_STORE_PATH, 'utf8'));
    const dir = data[termId];
    if (dir && fs.existsSync(dir)) return dir;
  } catch {
    // Ignore
  }
  return null;
}

function saveCwd(termId, dir) {
  if (!termId || !dir) return;
  try {
    fs.mkdirSync(path.dirname(CWD_STORE_PATH), { recursive: true });
    let data = {};
    try {
      data = JSON.parse(fs.readFileSync(CWD_STORE_PATH, 'utf8'));
    } catch {
      // Ignore
    }
    data[termId] = dir;
    fs.writeFileSync(CWD_STORE_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch {
    // Ignore
  }
}

/**
 * Spawns a local PTY shell session and wires it to a WebSocket.
 * @param {import('ws').WebSocket} ws
 * @param {string} [termId]
 * @param {string} [cwd]
 * @param {{ skipHistory?: boolean }} [options]
 */
function attachLocalPty(ws, termId, cwd, options = {}) {
  if (termId) {
    const existing = ptySessions.get(termId);
    if (existing) {
      if (existing.killTimer) {
        clearTimeout(existing.killTimer);
        existing.killTimer = null;
      }
      const ptyProcess = existing.proc;
      existing.ws = ws;
      if (!options.skipHistory && existing.history && ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'data', data: existing.history }));
      }
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'data' && typeof msg.data === 'string') {
            ptyProcess.write(msg.data);
          } else if (msg.type === 'resize' && msg.cols && msg.rows) {
            ptyProcess.resize(Math.max(10, msg.cols), Math.max(4, msg.rows));
          } else if (msg.type === 'ping' && ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: 'pong' }));
          }
        } catch {
          // Ignore
        }
      });
      ws.on('close', () => {
        if (existing.ws !== ws) return;
        schedulePtyKill(termId, existing, ptyProcess);
      });
      return;
    }
  }

  const startCwd = cwd || loadSavedCwd(termId) || os.homedir();
  const shell = process.env.SHELL || (process.platform === 'win32' ? 'powershell.exe' : '/bin/zsh');
  let ptyProcess;
  try {
    ptyProcess = pty.spawn(shell, [], {
      name: 'xterm-256color',
      cols: 100,
      rows: 30,
      cwd: startCwd,
      env: {
        ...process.env,
        SHELL_SESSIONS_DISABLE: '1',
        SHELLDECK_CONTEXT_FILE: getDefaultContextPath(),
      },
    });
  } catch (err) {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'data', data: `\r\n[ShellDeck] Failed to start shell (${shell}): ${err.message}\r\n` }));
      ws.close();
    }
    return;
  }

  const sessionObj = { proc: ptyProcess, ws, killTimer: null, history: '' };
  if (termId) ptySessions.set(termId, sessionObj);

  const cwdTimer = termId
    ? setInterval(async () => {
        const current = await getPtyCwd(termId);
        saveCwd(termId, current);
      }, 3000)
    : null;

  ptyProcess.onData((data) => {
    if (termId) {
      sessionObj.history = (sessionObj.history + data).slice(-65536);
    }
    if (sessionObj.ws.readyState === sessionObj.ws.OPEN) {
      sessionObj.ws.send(JSON.stringify({ type: 'data', data }));
    }
  });

  ptyProcess.onExit(({ exitCode }) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify({ type: 'exit', exitCode }));
      ws.close();
    }
  });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'data' && typeof msg.data === 'string') {
        ptyProcess.write(msg.data);
      } else if (msg.type === 'resize' && msg.cols && msg.rows) {
        ptyProcess.resize(Math.max(10, msg.cols), Math.max(4, msg.rows));
      } else if (msg.type === 'ping' && ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', () => {
    if (cwdTimer) clearInterval(cwdTimer);
    if (termId) {
      schedulePtyKill(termId, sessionObj, ptyProcess);
    } else {
      ptyProcess.kill();
    }
  });
}

function getPtyCwd(termId) {
  const session = ptySessions.get(termId);
  const proc = session?.proc;
  if (!proc) return Promise.resolve(os.homedir());
  return new Promise((resolve) => {
    execFile('lsof', ['-a', '-p', String(proc.pid), '-d', 'cwd', '-Fn'], (err, stdout) => {
      if (err || !stdout) return resolve(os.homedir());
      const line = stdout.split('\n').find((l) => l.startsWith('n'));
      resolve(line ? line.slice(1) : os.homedir());
    });
  });
}

function isPtyBusy(termId) {
  const session = ptySessions.get(termId);
  const proc = session?.proc;
  if (!proc) return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('pgrep', ['-P', String(proc.pid)], (err, stdout) => {
      if (err || !stdout) return resolve(false);
      resolve(stdout.trim().length > 0);
    });
  });
}

module.exports = { attachLocalPty, getPtyCwd, isPtyBusy };
