'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createGeminiOverlay, isGeminiShortcut } = require('../desktop/geminiView');

test('only an unmodified Command+G key-down toggles Gemini', () => {
  const shortcut = { type: 'keyDown', meta: true, key: 'g' };
  assert.equal(isGeminiShortcut(shortcut), true);
  assert.equal(isGeminiShortcut({ ...shortcut, key: 'G' }), true);
  for (const change of [
    { meta: false }, { key: 'f' }, { type: 'keyUp' }, { control: true },
    { alt: true }, { shift: true }, { isAutoRepeat: true },
  ]) {
    assert.equal(isGeminiShortcut({ ...shortcut, ...change }), false);
  }
});

test('Gemini is created on demand, fills the window, and hides without closing', () => {
  const calls = [];
  let size = [1200, 800];
  const view = {
    setBounds: (bounds) => calls.push(bounds),
    setVisible: (visible) => calls.push(visible),
    webContents: {
      focus: () => calls.push('focus Gemini'),
      close: () => calls.push('close Gemini'),
    },
  };
  const overlay = createGeminiOverlay({
    window: {
      contentView: { addChildView: (child) => calls.push(child) },
      getContentSize: () => size,
    },
    createView: () => view,
    focusWorkspace: () => calls.push('focus workspace'),
  });

  overlay.resize();
  overlay.close();
  assert.deepEqual(calls, []);
  overlay.toggle();
  assert.deepEqual(calls.splice(0), [view, { x: 0, y: 0, width: 1200, height: 800 }, true, 'focus Gemini']);

  overlay.toggle();
  size = [900, 700];
  overlay.resize();
  assert.deepEqual(calls.splice(0), [false, 'focus workspace']);
  overlay.toggle();
  assert.deepEqual(calls.splice(0), [{ x: 0, y: 0, width: 900, height: 700 }, true, 'focus Gemini']);
  size = [850, 650];
  overlay.resize();
  overlay.close();
  overlay.close();
  assert.deepEqual(calls, [{ x: 0, y: 0, width: 850, height: 650 }, 'close Gemini']);
});

test('a failed view creation leaves the workspace available for another attempt', () => {
  let attempts = 0;
  const overlay = createGeminiOverlay({
    window: { contentView: { addChildView() {} }, getContentSize: () => [1, 1] },
    createView() {
      if (++attempts === 1) throw new Error('view unavailable');
      return { setBounds() {}, setVisible() {}, webContents: { focus() {}, close() {} } };
    },
    focusWorkspace() {},
  });
  assert.throws(overlay.toggle, /view unavailable/);
  assert.doesNotThrow(overlay.toggle);
  overlay.close();
});
