'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('reorderOpenFiles moves a tab forward and backward without mutating input', async () => {
  const { reorderOpenFiles } = await import('../web/src/features/files/reorderTabs.mjs');
  const files = [{ path: '/a' }, { path: '/b' }, { path: '/c' }];
  assert.deepEqual(reorderOpenFiles(files, '/a', '/c'), [{ path: '/b' }, { path: '/c' }, { path: '/a' }]);
  assert.deepEqual(reorderOpenFiles(files, '/c', '/a'), [{ path: '/c' }, { path: '/a' }, { path: '/b' }]);
  assert.deepEqual(files, [{ path: '/a' }, { path: '/b' }, { path: '/c' }]);
});

test('reorderOpenFiles returns original array for invalid or no-op moves', async () => {
  const { reorderOpenFiles } = await import('../web/src/features/files/reorderTabs.mjs');
  const files = [{ path: '/a' }, { path: '/b' }];
  assert.equal(reorderOpenFiles(files, '/a', '/a'), files);
  assert.equal(reorderOpenFiles(files, '/missing', '/b'), files);
  assert.equal(reorderOpenFiles(files, '/a', '/missing'), files);
  assert.equal(reorderOpenFiles(files, '', '/b'), files);
});
