#!/usr/bin/env node
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { getConfig } = require('../server/config/env');
const { startServer } = require('../server');

const PID_FILE = path.join(os.tmpdir(), 'shelldeck.pid');
const SESSION_FILE = path.join(os.tmpdir(), 'shelldeck-session.json');

function cleanupTempFiles() {
  for (const file of [PID_FILE, SESSION_FILE]) {
    try {
      fs.unlinkSync(file);
    } catch {
      // Ignore missing files
    }
  }
}

function getRunningUrl(host, port) {
  try {
    const raw = fs.readFileSync(path.join(os.tmpdir(), 'shelldeck-session.json'), 'utf8');
    const data = JSON.parse(raw);
    if (data.url) return data.url;
  } catch {
    // Fallback
  }
  return `http://${host}:${port}/`;
}

function isAlreadyRunning(host, port) {
  return new Promise((resolve) => {
    const req = http.get(`http://${host}:${port}/`, () => resolve(true));
    req.on('error', () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function reloadAndFocusExistingWindow(host, port) {
  if (process.platform !== 'darwin') return;
  const script = `
    tell application "Google Chrome"
      activate
      repeat with w in windows
        repeat with t in tabs of w
          if URL of t starts with "http://${host}:${port}" then
            reload t
          end if
        end repeat
      end repeat
    end tell
  `;
  execFile('osascript', ['-e', script], () => {});
}

function openStandaloneWindow(url) {
  if (process.platform === 'darwin') {
    const baseUrl = url.split('/?')[0];
    const script = `
      tell application "Google Chrome"
        repeat with w in windows
          repeat with t in tabs of w
            if URL of t starts with "${baseUrl}" then
              set URL of t to "${url}"
              activate
              return "reused"
            end if
          end repeat
        end repeat
      end tell
      return "none"
    `;
    return new Promise((resolve) => {
      execFile('osascript', ['-e', script], (_err, stdout) => {
        if (stdout && stdout.trim() === 'reused') {
          return resolve();
        }
        execFile(
          'open',
          ['-na', 'Google Chrome', '--args', `--app=${url}`],
          async (openErr) => {
            if (openErr) {
              const { default: open } = await import('open');
              await open(url);
            }
            resolve();
          }
        );
      });
    });
  }
  return import('open').then(({ default: open }) => open(url));
}

function stopDaemon() {
  let pid = 0;
  try {
    pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
    if (pid > 0) {
      process.kill(pid, 'SIGTERM');
    }
  } catch {
    // Not running or no PID file
  }
  cleanupTempFiles();
  return pid;
}

async function waitForStop(host, port, pid) {
  for (let i = 0; i < 20; i++) {
    if (!(await isAlreadyRunning(host, port))) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (pid > 0) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Process already exited
    }
  }
}

function spawnDaemon() {
  const child = spawn(process.execPath, [__filename, '--daemon'], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

(async () => {
  try {
    const arg = process.argv[2];
    if (!arg || arg === 'desktop') {
      await require('../desktop/launch').launch();
      return;
    }
    const { host, port } = getConfig();

    if (arg === '--daemon') {
      fs.writeFileSync(PID_FILE, String(process.pid), 'utf8');
      const { url } = await startServer();
      await openStandaloneWindow(url);
      return;
    }

    if (arg === 'stop') {
      stopDaemon();
      return;
    }

    if (arg === 'restart') {
      const pid = stopDaemon();
      await waitForStop(host, port, pid);
      cleanupTempFiles();
      await require('../desktop/launch').launch();
      return;
    }

    if (arg === 'browser') {
      if (await isAlreadyRunning(host, port)) {
        const url = getRunningUrl(host, port);
        await openStandaloneWindow(url);
        return;
      }

      spawnDaemon();
      return;
    }

    console.error(`Unknown command: ${arg}\nUsage: shelldeck [browser|desktop|stop|restart]`);
    process.exit(1);
  } catch (err) {
    console.error('Failed to start ShellDeck:', err);
    process.exit(1);
  }
})();
