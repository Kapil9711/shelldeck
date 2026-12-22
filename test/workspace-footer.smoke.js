'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('the exported workspace includes the widget bar without a Gemini footer', () => {
  const html = readFileSync(path.join(__dirname, '../web/out/index.html'), 'utf8');
  assert.match(html, /<button\b[^>]*title="Toggle File Explorer"/);
  assert.doesNotMatch(html, /<button\b[^>]*title="Open Gemini/);
  assert.equal(Array.from(html.matchAll(/<footer\b/g)).length, 1, 'Expected only the workspace status footer');
});
