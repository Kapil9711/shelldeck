const test = require('node:test');
const assert = require('node:assert/strict');
const { isValidEmulatorSerial, buildInputArgs } = require('../server/features/emulator/emulatorService');

test('isValidEmulatorSerial validates emulator serial format', () => {
  assert.equal(isValidEmulatorSerial('emulator-5554'), true);
  assert.equal(isValidEmulatorSerial('emulator-5580'), true);
  assert.equal(isValidEmulatorSerial(''), false);
  assert.equal(isValidEmulatorSerial('127.0.0.1:5555'), false);
  assert.equal(isValidEmulatorSerial('emulator-abc'), false);
  assert.equal(isValidEmulatorSerial('emulator-5554; rm -rf /'), false);
});

test('buildInputArgs handles tap, swipe, keyevent, and text actions', () => {
  assert.deepEqual(
    buildInputArgs({ type: 'tap', x: 120.4, y: 340.9 }),
    ['shell', 'input', 'tap', '120', '341']
  );

  assert.deepEqual(
    buildInputArgs({ type: 'swipe', x1: 100, y1: 500, x2: 100, y2: 100, durationMs: 300 }),
    ['shell', 'input', 'swipe', '100', '500', '100', '100', '300']
  );

  assert.deepEqual(
    buildInputArgs({ type: 'keyevent', keycode: 4 }),
    ['shell', 'input', 'keyevent', '4']
  );

  assert.deepEqual(
    buildInputArgs({ type: 'text', text: 'hello world' }),
    ['shell', 'input', 'text', 'hello%sworld']
  );
});

test('buildInputArgs rejects invalid payloads and coordinates', () => {
  assert.throws(() => buildInputArgs(null), /Invalid input payload/);
  assert.throws(() => buildInputArgs({ type: 'tap', x: -1, y: 10 }), /Invalid tap coordinates/);
  assert.throws(() => buildInputArgs({ type: 'swipe', x1: 0, y1: 0, x2: NaN, y2: 10 }), /Invalid swipe coordinates/);
  assert.throws(() => buildInputArgs({ type: 'keyevent', keycode: 999 }), /Invalid keycode/);
  assert.throws(() => buildInputArgs({ type: 'text', text: '' }), /Invalid text input/);
  assert.throws(() => buildInputArgs({ type: 'unknown' }), /Unsupported input type/);
});
