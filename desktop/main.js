'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, WebContentsView, ipcMain, nativeImage } = require('electron');
const { GEMINI_URL, createGeminiOverlay, handleGeminiShortcut } = require('./geminiView');
const { handleTabSwitchShortcut } = require('./tabSwitchShortcut');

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
  const iconPath = path.join(__dirname, 'icon.png');
  const appIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;
  if (appIcon && !appIcon.isEmpty() && process.platform === 'darwin' && app.dock) {
    app.dock.setIcon(appIcon);
  }
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    title: 'ShellDeck',
    icon: appIcon && !appIcon.isEmpty() ? appIcon : undefined,
    webPreferences: { ...securePreferences, preload: path.join(__dirname, 'workspacePreload.js') },
  });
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
    contents.on('before-input-event', (event, input) => handleGeminiShortcut(event, input, overlay.toggle));
  }

  registerShortcut(workspace);
  workspace.on('before-input-event', (event, input) => {
    handleTabSwitchShortcut(event, input, (direction) => workspace.send('workspace:switch-tab', direction));
  });
  window.on('resize', overlay.resize);
  function openGemini(event) {
    if (event.sender === workspace && event.senderFrame === workspace.mainFrame &&
        new URL(event.senderFrame.url).origin === workspaceUrl.origin) overlay.toggle();
  }
  ipcMain.on('workspace:open-gemini', openGemini);
  window.on('closed', () => {
    ipcMain.removeListener('workspace:open-gemini', openGemini);
    overlay.close();
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { id: 'toggle-gemini', label: 'Show or Hide Gemini', accelerator: 'Command+G', click: overlay.toggle },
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
