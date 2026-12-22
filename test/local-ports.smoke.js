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
const { listLocalPorts } = require('../server/features/system/localPorts');
const { createLanInventory } = require('../server/features/system/lanInventory');

const profile = mkdtempSync(path.join(os.tmpdir(), 'shelldeck-ports-test-'));
app.setPath('userData', profile);
process.on('exit', () => rmSync(profile, { recursive: true, force: true }));

/** Waits for a browser or network transition with a bounded timeout. */
async function waitFor(read) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await read()) return;
    await delay(100);
  }
  throw new Error('Timed out waiting for a port scanner update');
}

/** Runs the built port scanner and opens a real local HTTP listener in ShellDeck. */
async function smoke() {
  const service = createServer((_req, res) => res.end('Local HTTP fixture'));
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  const target = `http://127.0.0.1:${service.address().port}`;
  let publish = false;
  let advertised = [];
  const inventory = createLanInventory({
    intervalMs: 100,
    listDevices: async () => [{ ip: '127.0.0.1', name: 'Fixture device', mac: '00:11:22:33:44:55' }],
    discover: () => ({
      refresh() {
        if (publish) advertised = [{
          name: 'Fixture web service', host: 'fixture.local', type: 'http', port: service.address().port, addresses: ['127.0.0.1'],
        }];
      },
      services: () => advertised,
      close() {},
    }),
  });

  const web = express();
  web.get('/api/ports', async (_req, res) => res.json({ ports: [
    ...(await listLocalPorts()),
    { port: 32585, command: 'Legacy fixture', pid: 1 },
    { port: 80, command: 'LAN fixture', pid: 1, address: '*:80', protocol: 'TCP',
      family: 'IPv4', url: 'http://127.0.0.1:80', lanUrls: ['http://192.168.1.1:80'] },
  ] }));
  web.get('/api/network/devices', async (_req, res) => res.json({ devices: await inventory.read() }));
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
        id: 'tab-1', title: 'Tab 1', termTree: { type: 'leaf', id: 'term-1' }, showNetwork: true,
        fileExplorers: [], gitPanes: []
      }] } }]
    }))`);
    await contents.loadURL(`${origin}/?token=test`);
    const urlLink = `document.querySelector(${JSON.stringify(`section[aria-label="Local ports"] a[href="${target}"]`)})`;
    await waitFor(() => contents.executeJavaScript(`Boolean(${urlLink})`));
    assert.equal(await contents.executeJavaScript("Boolean(document.querySelector('section[aria-label=\"Local ports\"] a[href=\"http://127.0.0.1:32585\"]'))"), true);
    await contents.executeJavaScript(`Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copiedUrl = text; } }
    })`);
    await contents.executeJavaScript("document.querySelector('button[aria-label=\"Copy http://192.168.1.1:80\"]').click()");
    await waitFor(() => contents.executeJavaScript("Array.from(document.querySelectorAll('[role=status]')).some((item) => item.textContent === 'Copied')"));
    assert.equal(await contents.executeJavaScript('window.copiedUrl'), 'http://192.168.1.1:80');
    await contents.executeJavaScript(`${urlLink}.click()`);
    await waitFor(() => contents.mainFrame.frames.some((frame) => frame.url === `${target}/`));
    assert.match(await contents.mainFrame.frames.find((frame) => frame.url === `${target}/`).executeJavaScript('document.body.textContent'), /Local HTTP fixture/);
    assert.equal(await contents.executeJavaScript("Boolean(document.querySelector('section[aria-label=\"Local ports\"]'))"), false);
    publish = true;
    await waitFor(() => advertised.length > 0);
    await contents.executeJavaScript("document.querySelector('button[title=\"Close pane\"]').click()");
    await waitFor(() => contents.executeJavaScript("!document.querySelector('iframe[title=\"Web Browser\"]')"));
    await contents.executeJavaScript("document.querySelector('button[title=\"Network & Open Ports\"]').click()");
    const lanLink = `document.querySelector(${JSON.stringify(`[aria-label="Advertised web services"] a[href="${target}"]`)})`;
    await waitFor(() => contents.executeJavaScript(`Boolean(${lanLink})`));
    assert.match(await contents.executeJavaScript("document.querySelector('[aria-label=\"LAN devices\"]').textContent"), /Fixture device.*00:11:22:33:44:55.*Fixture web service/);
    await contents.executeJavaScript(`${lanLink}.click()`);
    await waitFor(() => contents.mainFrame.frames.some((frame) => frame.url === `${target}/`));
    console.log('Network smoke test passed: local URL copied and opened; background LAN discovery appeared after reopening the modal.');
  } finally {
    inventory.close();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close();
    service.close();
  }
}

smoke().then(() => app.exit(0)).catch((error) => {
  console.error(error);
  app.exit(1);
});
