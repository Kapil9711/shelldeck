'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { createServer } = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { app, BrowserWindow, session } = require('electron');
const express = require('express');
const { WebSocketServer } = require('ws');

const profile = mkdtempSync(path.join(os.tmpdir(), 'shelldeck-preview-test-'));
app.setPath('userData', profile);
process.on('exit', () => rmSync(profile, { recursive: true, force: true }));

const longName = `${'a-long-filename-'.repeat(12)}.md`;
const first = { name: longName, path: `/project/docs/${longName}`, kind: 'text', ext: '.md', content: '# Preview fixture' };
const second = { name: 'other.md', path: '/project/examples/other.md', kind: 'text', ext: '.md', content: '# Other fixture' };
const child = { name: 'child.md', path: '/project/docs/nested/child.md', kind: 'text', ext: '.md', content: '# Child fixture\n  function Edited() {}' };
const extraTabs = Array.from({ length: 10 }, (_, index) => ({
  name: `package-${index}-workspace-configuration.json`,
  path: `/project/docs/package-${index}-workspace-configuration.json`,
  kind: 'text',
  ext: '.json',
  content: '{}',
}));

/** Waits for an asynchronous UI transition with a bounded timeout. */
async function waitFor(read) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await read()) return;
    await delay(100);
  }
  throw new Error('Timed out waiting for the file preview UI');
}

/** Runs the production preview/editor with local file and Monaco fixtures. */
async function smoke() {
  const web = express();
  const saved = [];
  const searchQueries = [];
  web.use(express.json());
  web.get('/api/files', (req, res) => res.json(req.query.path === '/project/docs/nested' ? {
    path: '/project/docs/nested', parent: '/project/docs', entries: [{ ...child, isDirectory: false }],
  } : {
    path: '/project/docs', parent: '/project', entries: [
      { ...first, isDirectory: false }, { name: 'nested', path: '/project/docs/nested', isDirectory: true },
    ],
  }));
  web.get('/api/files/content-search', (req, res) => {
    searchQueries.push(req.query);
    res.json({ matches: [{ path: child.path, line: 2, column: 3, text: '  function Edited() {}' }], limited: false });
  });
  web.get('/api/files/preview', (req, res) => res.json(req.query.path === child.path ? child : first));
  web.post('/api/files/write', (req, res) => {
    saved.push(req.body);
    res.json({ ...second, content: req.body.content });
  });
  web.use('/api', (_req, res) => res.json({}));
  web.use('/monaco', express.static(path.join(__dirname, '../web/node_modules/monaco-editor/min/vs')));
  web.use(express.static(path.join(__dirname, '../web/out')));
  const server = createServer(web);
  const sockets = new WebSocketServer({ server, path: '/ws/terminal' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    await app.whenReady();
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['https://cdn.jsdelivr.net/npm/monaco-editor@*/min/vs/*'] },
      ({ url }, respond) => respond({ redirectURL: `${origin}/monaco/${url.split('/min/vs/')[1]}` }));
    const window = new BrowserWindow({ useContentSize: true, width: 1100, height: 750 });
    const contents = window.webContents;
    await contents.loadURL(origin);
    await contents.executeJavaScript(`localStorage.setItem('shelldeck:workspaces', JSON.stringify({
      activeId: 'home', list: [{ id: 'home', name: 'Home', state: {
        paneOrder: ['terminal', 'preview', 'files'],
        tabs: [{
          id: 'tab-1', title: 'Tab 1', termTree: { type: 'leaf', id: 'term-1' },
          fileExplorers: [{ id: 'files-1', initialPath: '/project/docs' }],
          gitPanes: [], openPreviews: ${JSON.stringify([second, ...extraTabs])}
        }]
      } }]
    }))`);
    await contents.loadURL(`${origin}/?token=test`);
    const findByName = (name) => `[...document.querySelectorAll('button > span')].find((label) => label.textContent === ${JSON.stringify(name)})?.parentElement`;
    const findFile = findByName(longName);
    await waitFor(() => contents.executeJavaScript(`Boolean(${findFile})`));
    assert.deepEqual(await contents.executeJavaScript(`(() => {
      const original = window.open;
      let args;
      window.open = (...values) => { args = values; };
      try {
        document.querySelector('footer button[title^="Open Gemini"]').click();
        return args;
      } finally {
        window.open = original;
      }
    })()`), ['https://gemini.google.com/', '_blank', 'noopener,noreferrer']);
    await contents.executeJavaScript(`${findByName('nested')}.click()`);
    await waitFor(() => contents.executeJavaScript(`Boolean(${findByName(child.name)})`));
    await contents.executeJavaScript(`{ const opener = ${findFile}; window.fixtureOpener = opener; opener.focus(); opener.click(); }`);
    await waitFor(() => contents.executeJavaScript("Boolean(document.querySelector('dialog[open]'))"));
    await waitFor(() => contents.executeJavaScript("document.querySelector('dialog aside').contains(window.fixtureOpener)"));
    assert.equal(await contents.executeJavaScript(`document.querySelector('dialog aside').contains(${findByName(child.name)})`), true);

    for (const [width, height] of [[1100, 750], [330, 420]]) {
      const stacked = width <= 600;
      window.setContentSize(width, height);
      await waitFor(() => contents.executeJavaScript(`innerWidth === ${width} && innerHeight === ${height} &&
        document.querySelector('[aria-label="Resize file explorer"]').getAttribute('aria-orientation') === '${stacked ? 'horizontal' : 'vertical'}'`));
      const layout = await contents.executeJavaScript(`(() => {
        const dialog = document.querySelector('dialog[open]');
        const { x, y, width, height } = dialog.getBoundingClientRect();
        const close = dialog.querySelector('[aria-label="Close file preview"]').getBoundingClientRect();
        const header = dialog.querySelector('header');
        const tabs = header.querySelector('nav[aria-label="Open files"]');
        return {
          x, y, width, height, closeVisible: close.right <= innerWidth,
          title: dialog.querySelector('h2').textContent, scrollable: tabs.scrollWidth > tabs.clientWidth,
          compact: header.offsetHeight <= 46,
        };
      })()`);
      assert.deepEqual(layout, { x: 0, y: 0, width, height, closeVisible: true, title: longName, scrollable: true, compact: true });
      const divider = await contents.executeJavaScript(`(() => {
        const handle = document.querySelector('[aria-label="Resize file explorer"]');
        const rect = handle.getBoundingClientRect();
        return { x: Math.floor(rect.x + rect.width / 2), y: Math.floor(rect.y + rect.height / 2),
          orientation: handle.getAttribute('aria-orientation') };
      })()`);
      assert.equal(divider.orientation, stacked ? 'horizontal' : 'vertical');
      const measure = () => contents.executeJavaScript(`document.querySelector('dialog aside').offset${stacked ? 'Height' : 'Width'}`);
      const before = await measure();
      const moved = { x: divider.x + (stacked ? 0 : 40), y: divider.y + (stacked ? 40 : 0) };
      contents.sendInputEvent({ type: 'mouseDown', button: 'left', x: divider.x, y: divider.y, clickCount: 1 });
      contents.sendInputEvent({ type: 'mouseMove', ...moved, modifiers: ['leftButtonDown'] });
      contents.sendInputEvent({ type: 'mouseUp', button: 'left', ...moved, clickCount: 1 });
      await waitFor(async () => await measure() === before + 40);
      await contents.executeJavaScript(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
        key: '${stacked ? 'ArrowUp' : 'ArrowLeft'}', bubbles: true
      }))`);
      await waitFor(async () => await measure() === before + 24);
    }

    const click = (selector) => contents.executeJavaScript(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await contents.executeJavaScript(`${findByName(child.name)}.click()`);
    await waitFor(() => contents.executeJavaScript("document.querySelector('dialog h2').textContent === 'child.md'"));
    assert.equal(await contents.executeJavaScript("document.querySelector('nav [data-active=true]').dataset.outside"), 'false');
    const outsideTab = "nav [data-outside=true] button[aria-current], nav [data-outside=true] button[title]";
    await click(outsideTab);
    await waitFor(() => contents.executeJavaScript(`document.querySelector('dialog h2').textContent === ${JSON.stringify(second.name)}`));
    assert.equal(await contents.executeJavaScript("document.querySelector('nav [data-active=true]').dataset.outside"), 'true');
    assert.equal(await contents.executeJavaScript("document.querySelector('dialog aside').contains(window.fixtureOpener)"), true);
    await contents.executeJavaScript("[...document.querySelectorAll('dialog button')].find((button) => button.textContent === 'Code').click()");
    await waitFor(() => contents.executeJavaScript("Boolean(window.monaco?.editor.getEditors().some((editor) => editor.getModel()?.uri.path === '/project/examples/other.md'))"));
    await contents.executeJavaScript(`{
      const editor = window.monaco.editor.getEditors().find((item) => item.getModel()?.uri.path === '/project/examples/other.md');
      editor.focus();
      editor.setSelection(editor.getModel().getFullModelRange());
    }`);
    await contents.insertText('# Edited fixture');
    await waitFor(() => contents.executeJavaScript("window.monaco.editor.getEditors()[0].getValue() === '# Edited fixture'"));
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'S', modifiers: ['meta'] });
    await waitFor(() => contents.executeJavaScript("document.querySelector('dialog').textContent.includes('Save Changes?')"));
    await contents.executeJavaScript("[...document.querySelectorAll('dialog button')].find((button) => button.textContent === 'Save').click()");
    await waitFor(() => saved.length === 1);
    assert.deepEqual(saved, [{ path: second.path, content: '# Edited fixture' }]);
    await waitFor(() => contents.executeJavaScript("!document.querySelector('dialog').textContent.includes('Save Changes?')"));
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'F', modifiers: ['meta', 'shift'] });
    await waitFor(() => contents.executeJavaScript('document.activeElement?.getAttribute("aria-label") === "Search file contents"'));
    await contents.insertText('Edited');
    await waitFor(() => contents.executeJavaScript(`document.querySelector('[aria-label="Search files"] button')?.textContent.includes('function Edited')`));
    assert.equal(searchQueries[0].q, 'Edited');
    assert.equal(searchQueries[0].path, '/project/docs');
    await click('[aria-label="Search files"] button');
    const atMatch = () => contents.executeJavaScript(`(() => {
      const editor = window.monaco.editor.getEditors()[0];
      const position = editor?.getPosition();
      return editor?.getModel().uri.path === ${JSON.stringify(child.path)} &&
        position?.lineNumber === 2 && position.column === 3;
    })()`);
    await waitFor(atMatch).catch(async (error) => {
      const state = await contents.executeJavaScript(`window.monaco.editor.getEditors().map(editor => ({
        path: editor.getModel()?.uri.path, position: editor.getPosition(), value: editor.getValue()
      }))`);
      throw new Error(JSON.stringify({ state, searchQueries }), { cause: error });
    });
    await click('[aria-label="Search workspace"]');
    await click('button[title^=\"/project/examples/other.md\"]');
    await waitFor(() => contents.executeJavaScript("window.monaco.editor.getEditors()[0]?.getModel()?.uri.path === '/project/examples/other.md'"));
    const position = await contents.executeJavaScript(`(() => {
      const editor = window.monaco.editor.getEditors()[0];
      const pos = editor.getScrolledVisiblePosition({ lineNumber: 1, column: 4 });
      const rect = editor.getDomNode().getBoundingClientRect();
      return { x: Math.round(rect.x + pos.left + 2), y: Math.round(rect.y + pos.top + pos.height / 2) };
    })()`);
    contents.sendInputEvent({ type: 'mouseDown', button: 'left', modifiers: ['meta'], clickCount: 1, ...position });
    contents.sendInputEvent({ type: 'mouseUp', button: 'left', modifiers: ['meta'], clickCount: 1, ...position });
    await waitFor(atMatch).catch(async (error) => {
      const state = await contents.executeJavaScript(`window.monaco.editor.getEditors().map(editor => ({
        path: editor.getModel()?.uri.path, position: editor.getPosition(), value: editor.getValue()
      }))`);
      throw new Error(JSON.stringify({ state, searchQueries }), { cause: error });
    });
    assert.equal(searchQueries.at(-1).definitions, 'true');
    assert.equal(searchQueries.at(-1).q, 'Edited');
    await click('button[aria-label="Close other.md"]');
    await waitFor(() => contents.executeJavaScript("document.querySelector('dialog h2').textContent === 'child.md'"));
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await waitFor(() => contents.executeJavaScript("!document.querySelector('dialog[open]')"));
    assert.equal(await contents.executeJavaScript("document.activeElement === window.fixtureOpener"), true);
    console.log('File preview smoke test passed: Gemini footer, full-viewport layout, editing, workspace search, Cmd-click, and focus restoration.');
  } finally {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close();
  }
}

smoke().then(() => app.exit(0)).catch((error) => {
  console.error(error);
  app.exit(1);
});
