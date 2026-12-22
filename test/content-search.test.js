'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { listLocalDir } = require('../server/features/files/fileService');
const { SEARCH_BYTES, findContentMatches, readSearchFile, searchContent } = require('../server/features/files/contentSearch');

test('matches literal text and returns precise declaration coordinates', () => {
  const entry = { path: '/project/test.js' };
  const source = Buffer.from('call();\r\nexport function call() {}\r\n  static call() {\r\n// call()\r\nconst callback = 0;');
  assert.deepEqual(findContentMatches(source, entry, 'call()', false).map(({ line, column }) => [line, column]),
    [[1, 1], [2, 17], [3, 10], [4, 4]]);
  assert.deepEqual(findContentMatches(source, entry, 'call', true).map(({ line, column }) => [line, column]),
    [[2, 17], [3, 10]]);
  assert.deepEqual(findContentMatches(Buffer.from('const $call = 1'), entry, '$call', true).map(({ column }) => column), [7]);
  assert.deepEqual(findContentMatches(Buffer.from('call\0'), entry, 'call', false), []);
  assert.deepEqual(findContentMatches(Buffer.alloc(0), entry, 'call', false), []);
});

test('searches real nested files, skipping build output, binary, and oversized files', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-content-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'src'));
  await fs.mkdir(path.join(root, 'node_modules'));
  const match = path.join(root, 'src', 'index.js');
  await Promise.all([
    fs.writeFile(match, '\nexport function ping() {}\n'),
    fs.writeFile(path.join(root, 'node_modules', 'skip.js'), 'ping'),
    fs.writeFile(path.join(root, '.hidden'), 'ping'),
    fs.writeFile(path.join(root, 'image'), 'ping\0'),
    fs.writeFile(path.join(root, 'oversized'), 'ping' + ' '.repeat(SEARCH_BYTES)),
  ]);
  const options = {
    root, query: 'PING', signal: new AbortController().signal,
    readEntries: async (directory) => (await listLocalDir(directory, false)).entries,
    readFile: readSearchFile,
  };
  assert.deepEqual(await searchContent(options), {
    matches: [{ path: match, line: 2, column: 17, text: 'export function ping() {}' }], limited: false,
  });
  assert.deepEqual(await searchContent({ ...options, root: path.join(root, 'missing') }).catch((error) => error.code), 'ENOENT');
});

test('returns bounded results and stops a cancelled or timed-out traversal', async () => {
  const options = {
    root: '/project', query: 'hit', signal: new AbortController().signal,
    readEntries: async () => [{ name: 'many.js', path: '/project/many.js', isDirectory: false }],
    readFile: async () => Buffer.from('hit\n'.repeat(105)),
  };
  const result = await searchContent(options);
  assert.equal(result.matches.length, 100);
  assert.equal(result.limited, true);
  const cancelled = new AbortController();
  cancelled.abort();
  assert.deepEqual(await searchContent({ ...options, signal: cancelled.signal }), { matches: [], limited: true });
  let time = -3500;
  assert.deepEqual(await searchContent({ ...options, now: () => time += 3500 }), { matches: [], limited: true });
});
