'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { app, BrowserWindow } = require('electron');
const express = require('express');
const { WebSocketServer } = require('ws');
const { listLocalDir } = require('../server/features/files/fileService');

const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'shelldeck-explorer-test-'));
const profile = path.join(fixture, 'profile');
const repo = path.join(fixture, 'repo');
fs.mkdirSync(profile);
fs.mkdirSync(repo);
app.setPath('userData', profile);
process.on('exit', () => fs.rmSync(fixture, { recursive: true, force: true }));

/** Waits for an asynchronous explorer update. */
async function waitFor(read) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (await read()) return;
    await delay(100);
  }
  throw new Error('Timed out waiting for refreshed explorer entries');
}

/** Creates two real Git trees with both root and expanded-folder changes. */
function prepareRepo() {
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=ShellDeck Test', '-c', 'user.email=test@example.invalid',
    '-c', 'core.hooksPath=/dev/null', ...args,
  ], { cwd: repo, stdio: 'pipe' });
  git('init', '-b', 'first');
  fs.mkdirSync(path.join(repo, 'src'));
  fs.writeFileSync(path.join(repo, 'old.md'), 'old');
  fs.writeFileSync(path.join(repo, 'src/old-child.md'), 'old child');
  git('add', '.');
  git('commit', '-m', 'First tree');
  git('checkout', '-b', 'second');
  git('mv', 'old.md', 'new.md');
  git('mv', 'src/old-child.md', 'src/new-child.md');
  fs.mkdirSync(path.join(repo, 'new-folder'));
  fs.writeFileSync(path.join(repo, 'new-folder/item.md'), 'new directory');
  git('add', '.');
  git('commit', '-m', 'Second tree');
  git('checkout', 'first');
  return git;
}

/** Exercises the built explorer against a real directory and branch switch. */
async function smoke() {
  const git = prepareRepo();
  const web = express();
  web.get('/api/files', async (req, res) => {
    try {
      res.json(await listLocalDir(req.query.path || repo));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });
  web.use('/api', (_req, res) => res.json({}));
  web.use(express.static(path.join(__dirname, '../web/out')));
  const server = createServer(web);
  const sockets = new WebSocketServer({ server, path: '/ws/terminal' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    await app.whenReady();
    const window = new BrowserWindow({ width: 1100, height: 750 });
    const contents = window.webContents;
    await contents.loadURL(origin);
    await contents.executeJavaScript(`localStorage.setItem('shelldeck:workspaces', JSON.stringify({
      activeId: 'home', list: [{ id: 'home', name: 'Home', state: { tabs: [{
        id: 'tab-1', title: 'Tab 1', termTree: { type: 'leaf', id: 'term-1' },
        fileExplorers: [{ id: 'files-1', initialPath: ${JSON.stringify(repo)} }], gitPanes: []
      }] } }]
    }))`);
    await contents.loadURL(`${origin}/?token=test`);
    const find = (name) => `[...document.querySelectorAll('button > span')].find((label) => label.textContent === ${JSON.stringify(name)})`;
    const has = (name) => contents.executeJavaScript(`Boolean(${find(name)})`);
    await waitFor(() => has('old.md'));
    await contents.executeJavaScript(`${find('src')}.parentElement.click()`);
    await waitFor(() => has('old-child.md'));
    git('checkout', 'second');
    await waitFor(() => has('new.md'));
    await waitFor(() => has('new-child.md'));
    assert.equal(await has('new-folder'), true);
    assert.equal(await has('old.md'), false);
    assert.equal(await has('old-child.md'), false);
    console.log('Explorer smoke test passed: git checkout refreshed the root and expanded folder without a click.');
  } finally {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close();
  }
}

smoke().then(() => app.exit(0)).catch((error) => {
  console.error(error);
  app.exit(1);
});
