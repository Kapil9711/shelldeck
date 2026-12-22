'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shellDeckDesktop', {
  openGemini: () => ipcRenderer.send('workspace:open-gemini'),
});
