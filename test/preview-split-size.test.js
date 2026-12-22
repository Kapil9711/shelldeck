'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('preview sidebar size bounds reserve editor space in both layouts', async () => {
  const { previewSplitLimits } = await import('../web/src/features/files/previewSplitSize.mjs');
  assert.deepEqual(previewSplitLimits(1100, false), { min: 160, max: 847 });
  assert.deepEqual(previewSplitLimits(380, true), { min: 88, max: 272 });
  assert.deepEqual(previewSplitLimits(160, true), { min: 52, max: 52 });
  assert.deepEqual(previewSplitLimits(0, false), { min: 0, max: 0 });
});
