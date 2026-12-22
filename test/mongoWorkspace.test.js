'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { MongoClient } = require('mongodb');
const { cleanWorkspaceSnapshot } = require('../server/features/system/workspaceSnapshot');

function snapshot() {
  return {
    version: 1,
    workspaces: { activeId: 'home', list: [{
      id: 'home', name: 'Home', password: 'local-only',
      state: { activeTabId: 'tab', browserWidth: 640, tabs: [{
        id: 'tab', title: 'Project', termTree: { type: 'leaf', id: 'terminal' },
        fileExplorers: [{ id: 'files', initialPath: '/project' }], gitPanes: [],
        preview: { content: 'local preview' }, sshSession: { id: 'session' }, maximizedBlock: 'preview',
        showBrowser: true, browserUrl: 'https://pos.example.com/orders?view=open#today',
      }] },
    }] },
    prefs: { theme: 'nord', accent: '#58a6ff' },
    showHidden: true,
    fileSort: 'newest',
  };
}

test('workspace snapshots retain layout and remove passwords, SSH sessions and file previews', () => {
  const cleaned = cleanWorkspaceSnapshot(snapshot());
  const workspace = cleaned.workspaces.list[0];
  assert.equal(workspace.password, undefined);
  assert.equal(workspace.state.activeTabId, 'tab');
  assert.equal(workspace.state.tabs[0].fileExplorers[0].initialPath, '/project');
  assert.equal(workspace.state.tabs[0].sshSession, null);
  assert.equal(workspace.state.tabs[0].preview, null);
  assert.equal(workspace.state.tabs[0].maximizedBlock, null);
  assert.equal(workspace.state.tabs[0].browserUrl, 'https://pos.example.com/orders?view=open#today');
  assert.equal(workspace.state.tabs[0].showBrowser, true);
  assert.equal(workspace.state.browserWidth, 640);
  assert.deepEqual(cleaned.prefs, { theme: 'nord', accent: '#58a6ff' });
  assert.equal(cleaned.showHidden, true);
  assert.equal(cleaned.fileSort, 'newest');
});

test('workspace snapshots omit missing, invalid, or credential-bearing browser URLs', () => {
  for (const value of [undefined, '', 42, 'https://', 'javascript:alert(1)', 'https://user:pass@example.com']) {
    const input = snapshot();
    input.workspaces.list[0].state.tabs[0].browserUrl = value;
    const tab = cleanWorkspaceSnapshot(input).workspaces.list[0].state.tabs[0];
    assert.equal(Object.hasOwn(tab, 'browserUrl'), false);
    assert.equal(tab.showBrowser, true);
  }
});

test('restoring a legacy backup keeps URLs only from matching local tabs with missing URLs', async () => {
  const { restoreBrowserUrls } = await import('../web/src/features/browser/restoreBrowserUrls.mjs');
  const backup = { tabs: [{ id: 'first' }, { id: 'second', browserUrl: 'https://backup.example.com' }, { id: 'new' }] };
  const local = { tabs: [{ id: 'second', browserUrl: 'https://local.example.com' }, { id: 'first', browserUrl: 'http://localhost:3000' }] };
  assert.deepEqual(restoreBrowserUrls(backup, local), {
    tabs: [{ id: 'first', browserUrl: 'http://localhost:3000' }, backup.tabs[1], backup.tabs[2]],
  });
  assert.equal(restoreBrowserUrls(backup, null), backup);
  assert.equal(restoreBrowserUrls(null, local), null);
  assert.equal(backup.tabs[0].browserUrl, undefined);
});

test('workspace snapshots reject malformed versions and layouts and permit empty workspace layouts', () => {
  assert.throws(() => cleanWorkspaceSnapshot(null), /valid ShellDeck/);
  assert.throws(() => cleanWorkspaceSnapshot({ ...snapshot(), version: 2 }), /valid ShellDeck/);
  const invalid = snapshot();
  invalid.workspaces.list[0].state.tabs[0].termTree = { type: 'split', children: [] };
  assert.throws(() => cleanWorkspaceSnapshot(invalid), /invalid terminal layout/);
  const empty = snapshot();
  empty.workspaces.list[0].state = {};
  empty.workspaces.activeId = 'missing';
  empty.fileSort = 'invalid';
  assert.equal(cleanWorkspaceSnapshot(empty).workspaces.activeId, 'home');
  assert.equal(cleanWorkspaceSnapshot(empty).fileSort, undefined);
});

async function freePort() {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitForMongo(uri, process) {
  for (let attempt = 0; attempt < 25; attempt++) {
    if (process.exitCode !== null) throw new Error(`mongod exited with code ${process.exitCode}`);
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 300 });
    try {
      await client.db().command({ ping: 1 });
      return;
    } catch {
      // Wait for the local fixture to start listening.
    } finally {
      await client.close();
    }
  }
  throw new Error('The MongoDB fixture did not start.');
}

const binary = process.env.SHELLDECK_TEST_MONGOD;
test('MongoDB API authenticates, connects, saves, replaces, and loads state', { skip: !binary, timeout: 25000 }, async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-mongo-test-'));
  const mongoPort = await freePort();
  const database = 'shell_test';
  const uri = `mongodb://127.0.0.1:${mongoPort}/${database}`;
  const daemon = spawn(binary, ['--dbpath', directory, '--bind_ip', '127.0.0.1', '--port', String(mongoPort)], { stdio: 'ignore' });
  const finished = once(daemon, 'close');
  t.after(async () => {
    daemon.kill();
    await finished;
    await fs.rm(directory, { recursive: true, force: true });
  });
  await waitForMongo(uri, daemon);
  process.env.PORT = String(await freePort());
  process.env.TMPDIR = directory;
  const { server, url } = await require('../server').startServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const session = new URL(url);
  const base = `${session.origin}/api/state/mongodb/`;
  const headers = { 'X-ShellDeck-Token': session.searchParams.get('token'), 'Content-Type': 'application/json' };
  const request = (route, method = 'GET', body) => fetch(base + route, { method, headers, body: JSON.stringify(body) });

  assert.equal((await fetch(base + 'connection')).status, 401);
  assert.deepEqual(await (await request('connection')).json(), { connected: false });
  assert.equal((await request('connection', 'POST', { uri: 'invalid' })).status, 400);
  assert.equal((await request('snapshot', 'PUT', { snapshot: snapshot() })).status, 409);
  assert.deepEqual(await (await request('connection', 'POST', { uri })).json(), { connected: true, database });
  assert.equal((await request('snapshot')).status, 404);
  assert.equal((await request('snapshot', 'PUT', { snapshot: {} })).status, 400);
  assert.equal((await request('snapshot', 'PUT', { snapshot: snapshot() })).status, 200);
  const next = snapshot();
  next.prefs.theme = 'dracula';
  next.workspaces.list[0].state.tabs[0].browserUrl = 'https://updated.example.com';
  assert.equal((await request('snapshot', 'PUT', { snapshot: next })).status, 200);
  const loaded = await (await request('snapshot')).json();
  assert.deepEqual(loaded.snapshot, JSON.parse(JSON.stringify(cleanWorkspaceSnapshot(next))));

  const client = new MongoClient(uri);
  try {
    const documents = await client.db().collection('shelldeck_state').find().toArray();
    assert.equal(documents.length, 1);
    assert.equal(documents[0].snapshot.workspaces.list[0].password, undefined);
    assert.equal(documents[0].snapshot.workspaces.list[0].state.tabs[0].browserUrl, 'https://updated.example.com');
  } finally {
    await client.close();
  }
  assert.deepEqual(await (await request('connection', 'POST', { uri: `mongodb://127.0.0.1:${mongoPort}/` })).json(),
    { connected: true, database: 'shelldeck' });
});
