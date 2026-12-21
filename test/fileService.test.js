'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { listLocalDir, readLocalPreview, renameLocalEntry, searchFiles } = require('../server/features/files/fileService');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'shelldeck-files-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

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

  it('reports modification times for files and folders', async (t) => {
    const root = await fixture(t);
    const older = path.join(root, 'older.txt');
    const newer = path.join(root, 'newer');
    const oldTime = new Date('2024-01-01T00:00:00Z');
    const newTime = new Date('2024-02-01T00:00:00Z');
    await fs.writeFile(older, 'older');
    await fs.mkdir(newer);
    await fs.utimes(older, oldTime, oldTime);
    await fs.utimes(newer, newTime, newTime);
    const { entries } = await listLocalDir(root);
    assert.deepEqual(entries.map(({ name, modifiedAt }) => [name, modifiedAt]), [
      ['newer', newTime.getTime()], ['older.txt', oldTime.getTime()],
    ]);
    assert.deepEqual((await listLocalDir(newer)).entries, []);
    await assert.rejects(listLocalDir(older), { code: 'ENOTDIR' });
  });

  it('renames files and folders and rejects invalid names or existing destinations', async (t) => {
    const root = await fixture(t);
    const source = path.join(root, 'source.txt');
    const existing = path.join(root, 'existing.txt');
    const folder = path.join(root, 'folder');
    await fs.writeFile(source, 'source');
    await fs.writeFile(existing, 'existing');
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, 'nested.txt'), 'nested');
    for (const name of ['', '  ', '..', '../outside.txt', 'bad\0name']) {
      await assert.rejects(renameLocalEntry(source, name), /valid name/);
    }
    await assert.rejects(renameLocalEntry('relative.txt', 'new.txt'), /Select a file/);
    await assert.rejects(renameLocalEntry(source, 'existing.txt'), /already exists/);
    const renamedFile = await renameLocalEntry(source, 'New name.txt');
    await assert.rejects(fs.stat(source), { code: 'ENOENT' });
    assert.equal(await fs.readFile(renamedFile.path, 'utf8'), 'source');
    assert.equal(await fs.readFile(existing, 'utf8'), 'existing');
    const caseChanged = await renameLocalEntry(renamedFile.path, 'new name.txt');
    assert.ok((await fs.readdir(root)).includes(path.basename(caseChanged.path)));
    const renamedFolder = await renameLocalEntry(folder, 'renamed folder');
    assert.equal(await fs.readFile(path.join(renamedFolder.path, 'nested.txt'), 'utf8'), 'nested');
  });

  it('preserves both files when concurrent requests rename to the same destination', async (t) => {
    const root = await fixture(t);
    const sources = ['first', 'second'];
    await Promise.all(sources.map((source) => fs.writeFile(path.join(root, source), source)));
    const results = await Promise.allSettled(sources.map((source) => renameLocalEntry(path.join(root, source), 'destination')));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    const entries = await fs.readdir(root);
    assert.equal(entries.length, 2);
    const contents = await Promise.all(entries.map((name) => fs.readFile(path.join(root, name), 'utf8')));
    assert.deepEqual(contents.sort(), sources);
  });

  it('searches nested names in rank order and applies hidden-file and cancellation rules', async (t) => {
    const root = await fixture(t);
    for (const name of ['sub', '.hidden', 'node_modules']) await fs.mkdir(path.join(root, name));
    for (const name of ['sub/note.md', 'notes.txt', 'release-note.md', '.hidden/note.md', 'node_modules/note.md']) {
      await fs.writeFile(path.join(root, name), name);
    }
    const controller = new AbortController();
    const readEntries = async (dir) => (await listLocalDir(dir, false)).entries;
    const search = (query, hidden = false) => searchFiles(root, query, hidden, readEntries, controller.signal);
    const { files, limited } = await search(' NOTE.MD ');
    assert.deepEqual(files.map(({ path: file }) => path.relative(root, file)), ['sub/note.md', 'release-note.md']);
    assert.equal(limited, false);
    assert.equal((await search('note.md', true)).files.length, 3);
    assert.deepEqual((await search('missing')).files, []);
    assert.deepEqual((await search('  ')).files, []);
    await assert.rejects(searchFiles(path.join(root, 'missing'), 'note', false, readEntries, controller.signal), { code: 'ENOENT' });
    controller.abort();
    assert.deepEqual(await search('note'), { files: [], limited: true });
  });
});
