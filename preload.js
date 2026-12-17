const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('diaApp', {
  isElectron: true,
  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  openFile: (opts) => ipcRenderer.invoke('file:open', opts),
  copyImage: (dataUrl) => ipcRenderer.invoke('clipboard:write-image', dataUrl),
  copyText: (text) => ipcRenderer.invoke('clipboard:write-text', text),
  onOpenFile: (cb) => {
    ipcRenderer.on('app:open-file', (_event, payload) => {
      try { cb(payload); } catch (err) { console.error(err); }
    });
  },
});
