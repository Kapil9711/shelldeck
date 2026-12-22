'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { app, BrowserWindow, Menu, session } = require('electron');

const profile = mkdtempSync(path.join(os.tmpdir(), 'shelldeck-desktop-test-'));
app.setPath('userData', profile);
process.on('exit', () => rmSync(profile, { recursive: true, force: true }));

/** Waits for a renderer transition and fails if it never occurs. */
async function waitFor(condition) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await condition()) return;
    await delay(100);
  }
  throw new Error('Timed out waiting for the desktop view to change.');
}

/** Sends the same modifier and key events as a physical Command+Shift+G press. */
function pressShortcut(contents) {
  contents.sendInputEvent({ type: 'keyDown', keyCode: 'G', modifiers: ['meta', 'shift'] });
  contents.sendInputEvent({ type: 'keyUp', keyCode: 'G', modifiers: ['meta', 'shift'] });
}

async function smoke() {
  const server = createServer((_request, response) => response.end('ShellDeck workspace fixture'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  process.env.SHELLDECK_DESKTOP_URL = `http://127.0.0.1:${server.address().port}/`;

  try {
    await app.whenReady();
    if (!process.env.SHELLDECK_TEST_LIVE_GEMINI) {
      session.fromPartition('persist:shelldeck-gemini').protocol.handle('https', () =>
        new Response('<title>Gemini fixture</title><input id="chat">', {
          headers: { 'Content-Type': 'text/html', 'X-Frame-Options': 'DENY' },
        }));
    }
    require('../desktop/main');
    await waitFor(() => BrowserWindow.getAllWindows()[0]?.webContents.getURL() === process.env.SHELLDECK_DESKTOP_URL);
    const [window] = BrowserWindow.getAllWindows();
    const workspace = window.webContents;
    const initialViews = window.contentView.children.length;
    const geminiMenu = Menu.getApplicationMenu().getMenuItemById('toggle-gemini');
    assert.equal(geminiMenu.accelerator, 'Command+Shift+G');

    window.focus();
    workspace.focus();
    pressShortcut(workspace);
    await waitFor(() => window.contentView.children.length > initialViews);
    const gemini = window.contentView.children.at(-1);
    await waitFor(() => gemini.webContents.getURL() && !gemini.webContents.isLoadingMainFrame());
    assert.equal(new URL(gemini.webContents.getURL()).hostname, 'gemini.google.com');
    if (process.env.SHELLDECK_TEST_LIVE_GEMINI) assert.match(gemini.webContents.getTitle(), /Gemini/i);
    else assert.equal(gemini.webContents.getTitle(), 'Gemini fixture');
    const [width, height] = window.getContentSize();
    assert.deepEqual(gemini.getBounds(), { x: 0, y: 0, width, height });
    const page = gemini.webContents.getURL();

    pressShortcut(gemini.webContents);
    await waitFor(() => !gemini.getVisible());
    pressShortcut(workspace);
    await waitFor(() => gemini.getVisible());
    assert.equal(window.contentView.children.at(-1), gemini);
    assert.equal(gemini.webContents.getURL(), page);
    assert.equal(gemini.webContents.isLoadingMainFrame(), false);
    geminiMenu.click(undefined, window, {});
    await waitFor(() => !gemini.getVisible());
    geminiMenu.click(undefined, window, {});
    await waitFor(() => gemini.getVisible());
    geminiMenu.click(undefined, window, {});
    await waitFor(() => !gemini.getVisible());
    await workspace.executeJavaScript('window.shellDeckDesktop.openGemini()');
    await waitFor(() => gemini.getVisible());
    console.log('Desktop Gemini smoke test passed: top-level page loaded and Cmd+Shift+G hid and restored the same view.');
  } finally {
    server.close();
  }
}

smoke().then(() => app.exit(0)).catch((error) => {
  console.error(error);
  app.exit(1);
});
