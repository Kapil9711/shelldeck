'use strict';

const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { EventEmitter, once } = require('node:events');
const test = require('node:test');
const { Server } = require('ssh2');
const { attachSshShell, connectSsh } = require('../server/features/ssh/sshService');

const reloadState = import('../web/src/features/ssh/sshReloadState.mjs');

function makeStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

class BrowserSocket extends EventEmitter {
  OPEN = 1;
  readyState = this.OPEN;

  send(frame) {
    this.emit('frame', JSON.parse(frame));
  }

  close() {
    this.readyState = 3;
    this.emit('close');
  }

  input(data) {
    this.emit('message', JSON.stringify({ type: 'data', data }));
  }
}

test('reload state is isolated by browser tab and workspace and clears on local reset', async () => {
  const { readSshReloadState, saveSshReloadState } = await reloadState;
  const storage = makeStorage();
  const sshSession = { id: 'one', label: 'remote', password: 'ignored' };
  saveSshReloadState(storage, 'home', [{ id: 'tab-1', sshSession }]);
  const read = (id) => readSshReloadState(() => storage, id);
  assert.deepEqual([...read('home')], [['tab-1', { id: 'one', label: 'remote' }]]);
  assert.equal(read('other').size, 0);
  assert.equal(readSshReloadState(makeStorage, 'home').size, 0);
  saveSshReloadState(storage, 'home', [{ id: 'tab-1', sshSession: null }]);
  assert.equal(read('home').size, 0);
  storage.setItem('shelldeck:ssh-reload', '{');
  assert.equal(read('home').size, 0);
  assert.equal(readSshReloadState(() => { throw new Error('blocked'); }, 'home').size, 0);
});

test('reloaded terminal reattaches to the same SSH channel and working directory', { timeout: 5000 }, async (t) => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  let peer;
  let shellCount = 0;
  const server = new Server({ hostKeys: [privateKey] }, (client) => {
    peer = client;
    client.on('authentication', (ctx) => ctx.accept());
    client.on('ready', () => client.on('session', (accept) => {
      const session = accept();
      session.on('pty', (acceptPty) => acceptPty());
      session.on('shell', (acceptShell) => {
        shellCount++;
        const channel = acceptShell();
        let cwd = '/home';
        channel.write('ready');
        channel.on('data', (chunk) => {
          const command = chunk.toString().trim();
          if (command.startsWith('cd ')) cwd = command.slice(3);
          channel.write(cwd);
        });
      });
    }));
  });
  t.after(() => {
    peer?.end();
    server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  const { readSshReloadState, saveSshReloadState } = await reloadState;
  const sshSession = await connectSsh({
    id: 'reload-integration',
    host: '127.0.0.1',
    port: server.address().port,
    username: 'test',
  });
  const before = new BrowserSocket();
  const ready = once(before, 'frame');
  attachSshShell(sshSession.id, before, undefined, 'term-1');
  assert.deepEqual(await ready, [{ type: 'data', data: 'ready' }]);
  const changed = once(before, 'frame');
  before.input('cd /srv/project\n');
  assert.deepEqual(await changed, [{ type: 'data', data: '/srv/project' }]);
  before.close();

  const storage = makeStorage();
  saveSshReloadState(storage, 'home', [{ id: 'tab-1', sshSession }]);
  const restored = readSshReloadState(() => storage, 'home').get('tab-1');
  const after = new BrowserSocket();
  const history = once(after, 'frame');
  attachSshShell(restored.id, after, undefined, 'term-1');
  assert.deepEqual(await history, [{ type: 'data', data: 'ready/srv/project' }]);
  const pwd = once(after, 'frame');
  after.input('pwd\n');
  assert.deepEqual(await pwd, [{ type: 'data', data: '/srv/project' }]);
  assert.equal(shellCount, 1);
  after.close();
});

test('missing SSH sessions send an error and stop terminal reconnect attempts', () => {
  const ws = new BrowserSocket();
  const frames = [];
  ws.on('frame', (frame) => frames.push(frame));
  attachSshShell('missing', ws, undefined, 'term-1');
  assert.match(frames[0].data, /SSH session expired/);
  assert.deepEqual(frames[1], { type: 'exit', exitCode: 1 });
  assert.equal(ws.readyState, 3);
});
