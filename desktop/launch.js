'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const electron = require('electron');
const { getConfig } = require('../server/config/env');

/** Reuses the running local workspace server after checking its authenticated health endpoint. */
async function findServer() {
  const { host, port } = getConfig();
  try {
    const { url } = JSON.parse(await fs.readFile(path.join(os.tmpdir(), 'shelldeck-session.json'), 'utf8'));
    const workspace = new URL(url);
    if (workspace.origin !== `http://${host}:${port}` || !workspace.searchParams.get('token')) return null;
    const health = new URL('/api/health', workspace);
    health.search = workspace.search;
    const response = await fetch(health, { redirect: 'error', signal: AbortSignal.timeout(1000) });
    if (response.ok && (await response.json()).ok === true) return workspace.href;
  } catch {
    // The session file can outlive the server.
  }
  return null;
}

/** Starts Electron from Node so the existing backend can use its Node-native PTY dependency. */
async function launch() {
  const url = await findServer() || (await require('../server').startServer()).url;
  const child = spawn(electron, [path.join(__dirname, 'main.js')], {
    env: { ...process.env, SHELLDECK_DESKTOP_URL: url },
    stdio: 'inherit',
  });
  child.once('exit', (code) => process.exit(code ?? 1));
  child.once('error', (error) => {
    console.error('Could not launch Electron:', error.message);
    process.exit(1);
  });
}

launch().catch((error) => {
  console.error('Could not launch ShellDeck Desktop:', error.message);
  process.exit(1);
});
