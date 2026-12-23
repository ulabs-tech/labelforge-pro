const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('labelForgeDesktop', {
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  sendRawPrint: (payload) => ipcRenderer.invoke('printers:sendRaw', payload),
  testTcpPrinter: (host, port = 9100) => ipcRenderer.invoke('printers:testTcp', { host, port }),
  saveProjectFile: (content, defaultName) => ipcRenderer.invoke('file:saveProject', { content, defaultName }),
  openProjectFile: () => ipcRenderer.invoke('file:openProject'),
  getPlatformInfo: () => ipcRenderer.invoke('app:platform'),
  onMenuCommand: (callback) => {
    const handler = (_event, cmd) => callback(cmd);
    ipcRenderer.on('menu:command', handler);
    return () => ipcRenderer.removeListener('menu:command', handler);
  }
});
