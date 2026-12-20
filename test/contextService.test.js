'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { readContext, appendContext, clearContext, compressTerminalLog } = require('../server/features/context/contextService');

describe('contextService', () => {
  it('initializes, appends, and clears shared context', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-ctx-'));
    const ctxFile = path.join(tmp, 'context.md');

    const initial = await readContext(ctxFile);
    assert.match(initial.content, /ShellDeck Shared AI Context/);

    const updated = await appendContext('Working on auth bug', 'codex', ctxFile);
    assert.match(updated.content, /\[codex\]/);
    assert.match(updated.content, /Working on auth bug/);

    const cleared = await clearContext(ctxFile);
    assert.equal(cleared.content, '# ShellDeck Shared AI Context\n\n');

    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('rejects empty context entries', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-ctx-'));
    const ctxFile = path.join(tmp, 'context.md');
    await assert.rejects(() => appendContext('   ', 'agy', ctxFile), /cannot be empty/);
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('compresses terminal logs by stripping ANSI and duplicate lines', () => {
    const raw = '\x1b[32mnpm test\x1b[0m\n\nline 1\nline 1\nline 2\n';
    const compressed = compressTerminalLog(raw);
    assert.equal(compressed, 'npm test\nline 1\nline 2');
  });
});
