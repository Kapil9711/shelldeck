'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { app, BrowserWindow } = require('electron');
const express = require('express');
const { WebSocketServer } = require('ws');

const profile = mkdtempSync(path.join(os.tmpdir(), 'shelldeck-keys-test-'));
app.setPath('userData', profile);
process.on('exit', () => rmSync(profile, { recursive: true, force: true }));

/** Waits for a browser or socket transition, with a bounded timeout. */
async function waitFor(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await delay(100);
  }
  throw new Error('Timed out waiting for terminal input or connection.');
}

/** Sends a native key press to the focused xterm textarea. */
function press(contents, modifiers) {
  contents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter', modifiers });
  contents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter', modifiers });
}

async function smoke() {
  const page = express();
  page.use('/api', (_req, res) => res.json({}));
  page.use(express.static(path.join(__dirname, '../web/out')));
  const server = createServer(page);
  const sockets = new WebSocketServer({ server, path: '/ws/terminal' });
  const connections = [];
  const input = [];
  sockets.on('connection', (socket, request) => {
    connections.push(new URL(request.url, 'http://localhost').searchParams.get('termId'));
    socket.on('message', (raw) => {
      const message = JSON.parse(raw);
      if (message.type === 'data') input.push(message.data);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await app.whenReady();
    const window = new BrowserWindow({ width: 1100, height: 800 });
    const contents = window.webContents;
    await contents.loadURL(`http://127.0.0.1:${server.address().port}/?token=test`);
    await contents.executeJavaScript(`localStorage.setItem('shelldeck:workspaces', JSON.stringify({
      activeId: 'home', list: [{ id: 'home', name: 'Home', state: { tabs: [{
        id: 'tab-1', title: 'Tab 1', termTree: { type: 'leaf', id: 'term-1' }, fileExplorers: [], gitPanes: []
      }] } }]
    }))`);
    for (let round = 0; round < 2; round++) {
      const previousConnectionCount = connections.length;
      await contents.loadURL(contents.getURL());
      await waitFor(() => connections.length > previousConnectionCount);
      assert.equal(connections.at(-1), 'term-1');
      window.focus();
      await contents.executeJavaScript("document.querySelector('.xterm-helper-textarea').focus()");
      press(contents, ['shift']);
      press(contents, []);
      await waitFor(() => input.length >= (round + 1) * 2);
      assert.deepEqual(input.slice(round * 2), ['\x1b[13;2u', '\r']);
    }
    console.log('Terminal smoke test passed: Shift+Enter and Enter send distinct bytes before and after reload.');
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
