'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shellDeckDesktop', {
  openGemini: () => ipcRenderer.send('workspace:open-gemini'),
  onSwitchTab: (callback) => {
    const handler = (_event, direction) => callback(direction);
    ipcRenderer.on('workspace:switch-tab', handler);
    return () => ipcRenderer.removeListener('workspace:switch-tab', handler);
  },
});
