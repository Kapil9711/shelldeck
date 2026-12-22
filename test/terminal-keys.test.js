'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('terminal Shift+Enter encodes a distinct key and leaves ordinary input to xterm', async () => {
  const { encodeShiftEnter } = await import('../web/src/features/terminal/terminalKeys.mjs');
  const shiftEnter = { type: 'keydown', key: 'Enter', shiftKey: true };
  assert.equal(encodeShiftEnter(shiftEnter), '\x1b[13;2u');
  for (const change of [
    { shiftKey: false }, { key: 'a' }, { type: 'keyup' }, { type: 'keypress' },
    { altKey: true }, { ctrlKey: true }, { metaKey: true }, { isComposing: true },
  ]) {
    assert.equal(encodeShiftEnter({ ...shiftEnter, ...change }), undefined);
  }
});
