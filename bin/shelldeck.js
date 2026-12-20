#!/usr/bin/env node
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { getConfig } = require('../server/config/env');
const { startServer } = require('../server');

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

(async () => {
  try {
    const { host, port } = getConfig();
    if (await isAlreadyRunning(host, port)) {
      const url = getRunningUrl(host, port);
      console.log(`\n  ShellDeck is already running at http://${host}:${port}/ — opening/updating window.\n`);
      await openStandaloneWindow(url);
      return;
    }

    const { url } = await startServer();
    console.log(`\n  ShellDeck is running at: ${url}\n`);
    await openStandaloneWindow(url);
  } catch (err) {
    console.error('Failed to start ShellDeck:', err);
    process.exit(1);
  }
})();
