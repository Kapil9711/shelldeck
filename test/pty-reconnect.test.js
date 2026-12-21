'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const path = require('node:path');

class MockWebSocket extends EventEmitter {
  constructor() {
    super();
    this.OPEN = 1;
    this.CLOSED = 3;
    this.readyState = this.OPEN;
    this.sent = [];
  }

  send(payload) {
    this.sent.push(JSON.parse(payload));
  }

  close() {
    this.readyState = this.CLOSED;
    this.emit('close');
  }
}

test('attachLocalPty skips history replay when skipHistory is true and responds to ping', () => {
  const ptyPath = require.resolve('node-pty');
  const originalPty = require.cache[ptyPath];

  const fakeProc = {
    pid: process.pid,
    onDataCb: null,
    onExitCb: null,
    writes: [],
    onData(cb) {
      this.onDataCb = cb;
    },
    onExit(cb) {
      this.onExitCb = cb;
    },
    write(data) {
      this.writes.push(data);
    },
    resize() {},
    kill() {},
  };

  require.cache[ptyPath] = {
    id: ptyPath,
    filename: ptyPath,
    loaded: true,
    exports: {
      spawn: () => fakeProc,
    },
  };

  const managerPath = path.resolve(__dirname, '../server/features/terminal/ptyManager.js');
  delete require.cache[managerPath];
  const { attachLocalPty } = require(managerPath);

  const termId = `test-reconnect-${Date.now()}`;
  const ws1 = new MockWebSocket();
  attachLocalPty(ws1, termId);

  // Simulate output and ping on initial connection
  fakeProc.onDataCb('hello-before-sleep');
  ws1.emit('message', Buffer.from(JSON.stringify({ type: 'ping' })));
  assert.ok(ws1.sent.some((m) => m.type === 'data' && m.data === 'hello-before-sleep'));
  assert.ok(ws1.sent.some((m) => m.type === 'pong'));

  // Simulate sleep dropping the first socket
  ws1.close();

  // Reconnect in-place with skipHistory: true
  const ws2 = new MockWebSocket();
  attachLocalPty(ws2, termId, undefined, { skipHistory: true });
  assert.equal(
    ws2.sent.some((m) => m.type === 'data' && m.data === 'hello-before-sleep'),
    false,
    'in-place reconnect should not duplicate history'
  );

  // Input and ping should work on the reconnected socket
  ws2.emit('message', Buffer.from(JSON.stringify({ type: 'data', data: 'ls\n' })));
  ws2.emit('message', Buffer.from(JSON.stringify({ type: 'ping' })));
  assert.deepEqual(fakeProc.writes, ['ls\n']);
  assert.ok(ws2.sent.some((m) => m.type === 'pong'));

  // Clean up
  ws2.close();
  if (originalPty) require.cache[ptyPath] = originalPty;
  else delete require.cache[ptyPath];
});
