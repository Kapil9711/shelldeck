'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { listLocalDir, readLocalPreview } = require('../server/features/files/fileService');

describe('fileService', () => {
  it('lists directories before files', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-test-'));
    await fs.mkdir(path.join(tmp, 'z-folder'));
    await fs.writeFile(path.join(tmp, 'a-file.txt'), 'hello');

    const res = await listLocalDir(tmp);
    assert.equal(res.entries[0].name, 'z-folder');
    assert.equal(res.entries[0].isDirectory, true);
    assert.equal(res.entries[1].name, 'a-file.txt');
    assert.equal(res.entries[1].isDirectory, false);

    await fs.rm(tmp, { recursive: true, force: true });
  });

  it('previews text files and rejects directories', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-test-'));
    const file = path.join(tmp, 'note.md');
    await fs.writeFile(file, '# ShellDeck');

    const preview = await readLocalPreview(file);
    assert.equal(preview.kind, 'text');
    assert.equal(preview.content, '# ShellDeck');

    await assert.rejects(() => readLocalPreview(tmp), /Cannot preview a directory/);
    await fs.rm(tmp, { recursive: true, force: true });
  });
});
