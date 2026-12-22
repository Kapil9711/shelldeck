'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

const directory = (path) => ({ path, isDirectory: true });
const file = (path) => ({ path, isDirectory: false });

test('explorer refresh reads only reachable expanded folders and keeps successful listings', async () => {
  const { refreshExpandedFolders } = await import('../web/src/features/files/refreshExpandedFolders.mjs');
  const calls = [];
  const updated = {
    '/expanded': [directory('/expanded/nested'), file('/expanded/new')],
    '/expanded/nested': [],
  };
  const cached = { '/expanded': [], '/expanded/nested': [], '/removed': [], '/unavailable': [] };
  const result = await refreshExpandedFolders(
    [directory('/expanded'), directory('/collapsed'), directory('/unavailable')],
    cached,
    async (path) => { calls.push(path); return updated[path]; },
    new AbortController().signal,
  );
  assert.deepEqual(result, updated);
  assert.deepEqual(new Set(calls), new Set(['/expanded', '/expanded/nested', '/unavailable']));
  assert.deepEqual(cached['/expanded'], []);
});

test('explorer refresh ignores a response after cancellation', async () => {
  const { refreshExpandedFolders } = await import('../web/src/features/files/refreshExpandedFolders.mjs');
  const request = new AbortController();
  const result = await refreshExpandedFolders([directory('/expanded')], { '/expanded': [] }, async () => {
    request.abort();
    return [file('/expanded/new')];
  }, request.signal);
  assert.deepEqual(result, {});
});
