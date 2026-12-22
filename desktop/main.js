'use strict';

const { app, BrowserWindow, Menu, WebContentsView } = require('electron');
const { GEMINI_URL, createGeminiOverlay, isGeminiShortcut } = require('./geminiView');

const workspaceUrl = new URL(process.env.SHELLDECK_DESKTOP_URL);
if (workspaceUrl.protocol !== 'http:' || workspaceUrl.hostname !== '127.0.0.1') {
  throw new Error('The desktop launcher requires a local ShellDeck server.');
}

const securePreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false };
const geminiOrigins = new Set([new URL(GEMINI_URL).origin, 'https://accounts.google.com']);

/** Keeps a renderer on its approved top-level origins and denies renderer-created windows. */
function restrictNavigation(contents, origins) {
  function check(event) {
    if (event.isMainFrame && !origins.has(new URL(event.url).origin)) event.preventDefault();
  }
  contents.on('will-navigate', check);
  contents.on('will-redirect', check);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

/** Opens the desktop workspace and registers the shortcut on both renderer surfaces. */
function openWorkspace() {
  const window = new BrowserWindow({ width: 1440, height: 900, title: 'ShellDeck', webPreferences: securePreferences });
  const workspace = window.webContents;
  restrictNavigation(workspace, new Set([workspaceUrl.origin]));

  const overlay = createGeminiOverlay({
    window,
    focusWorkspace: () => workspace.focus(),
    createView() {
      const view = new WebContentsView({
        webPreferences: { ...securePreferences, partition: 'persist:shelldeck-gemini' },
      });
      const contents = view.webContents;
      restrictNavigation(contents, geminiOrigins);
      contents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
      contents.session.setPermissionCheckHandler(() => false);
      registerShortcut(contents);
      contents.loadURL(GEMINI_URL).catch((error) => console.error('Could not load Gemini:', error.message));
      return view;
    },
  });

  function registerShortcut(contents) {
    contents.on('before-input-event', (event, input) => {
      if (!isGeminiShortcut(input)) return;
      event.preventDefault();
      overlay.toggle();
    });
  }

  registerShortcut(workspace);
  window.on('resize', overlay.resize);
  window.on('closed', overlay.close);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Show or Hide Gemini (⌘G)', click: overlay.toggle },
      { role: 'reload' },
    ] },
    { role: 'windowMenu' },
  ]));
  return window.loadURL(workspaceUrl.href);
}

app.on('window-all-closed', () => app.quit());
app.whenReady().then(openWorkspace).catch((error) => {
  console.error('Could not open ShellDeck:', error.message);
  app.exit(1);
});
