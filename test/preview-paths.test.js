'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');

test('file tabs match their explorer folder and descendants without matching sibling prefixes', async () => {
  const { isFileInExplorer, previewDirectory } = await import('../web/src/features/files/previewPaths.mjs');
  assert.equal(isFileInExplorer('/project/docs/a.md', '/project/docs'), true);
  assert.equal(isFileInExplorer('/project/docs/child/a.md', '/project/docs/'), true);
  assert.equal(isFileInExplorer('/project/docs-old/a.md', '/project/docs'), false);
  assert.equal(isFileInExplorer('/project/Docs/a.md', '/project/docs'), false);
  assert.equal(isFileInExplorer('/a.md', '/'), true);
  assert.equal(isFileInExplorer('/a.md', ''), true);
  assert.equal(isFileInExplorer('C:\\Projects\\Docs\\a.md', 'c:/projects'), true);
  assert.equal(isFileInExplorer('D:\\Projects\\a.md', 'c:/projects'), false);
  assert.equal(previewDirectory('/file.md'), '/');
  assert.equal(previewDirectory('/parent/file.md'), '/parent');
  assert.equal(previewDirectory('C:\\file.md'), 'C:/');
  assert.equal(previewDirectory('file.md'), '');
});
