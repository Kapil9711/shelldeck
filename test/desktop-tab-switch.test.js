'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { handleTabSwitchShortcut } = require('../desktop/tabSwitchShortcut');

test('Ctrl+Tab switches to next tab and prevents default', () => {
  const calls = [];
  const event = { preventDefault: () => calls.push('prevent') };
  const onSwitch = (dir) => calls.push(dir);
  handleTabSwitchShortcut(event, { type: 'keyDown', control: true, key: 'Tab' }, onSwitch);
  handleTabSwitchShortcut(event, { type: 'keyDown', control: true, key: 'Tab', isAutoRepeat: true }, onSwitch);
  assert.deepEqual(calls, ['prevent', 'next', 'prevent']);
});

test('Ctrl+Q switches to previous tab and is case-insensitive', () => {
  const calls = [];
  const event = { preventDefault: () => calls.push('prevent') };
  const onSwitch = (dir) => calls.push(dir);
  handleTabSwitchShortcut(event, { type: 'keyDown', control: true, key: 'q' }, onSwitch);
  handleTabSwitchShortcut(event, { type: 'keyDown', control: true, key: 'Q' }, onSwitch);
  assert.deepEqual(calls, ['prevent', 'prev', 'prevent', 'prev']);
});

test('ignores keyUp, missing control, extra modifiers, and unrelated keys', () => {
  const calls = [];
  const event = { preventDefault: () => calls.push('prevent') };
  const onSwitch = (dir) => calls.push(dir);
  const base = { type: 'keyDown', control: true, key: 'Tab' };
  for (const change of [
    { type: 'keyUp' },
    { control: false },
    { meta: true },
    { alt: true },
    { shift: true },
    { key: 'a' },
    { key: '' },
  ]) {
    handleTabSwitchShortcut(event, { ...base, ...change }, onSwitch);
  }
  assert.deepEqual(calls, []);
});
