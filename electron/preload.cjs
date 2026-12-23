const { contextBridge, ipcRenderer } = require('electron');

const bridge = {
  listPrinters: () => ipcRenderer.invoke('printers:list'),
  discoverLanPrinters: (subnet = null) => ipcRenderer.invoke('printers:discoverLan', { subnet }),
  getLocalSubnets: () => ipcRenderer.invoke('printers:getSubnets'),
  getPrinterStatus: (payload) => ipcRenderer.invoke('printers:getStatus', payload),
  probeIpPrinter: (payload) => ipcRenderer.invoke('printers:probeIp', payload),
  sendRawPrint: (payload) => ipcRenderer.invoke('printers:sendRaw', payload),
  resetPrinterBuffer: (payload) => ipcRenderer.invoke('printers:resetBuffer', payload),
  testTcpPrinter: (host, port = 9100) => ipcRenderer.invoke('printers:testTcp', { host, port }),
  saveTmintFile: (content, defaultName) => ipcRenderer.invoke('file:saveTmint', { content, defaultName }),
  openTmintFile: () => ipcRenderer.invoke('file:openTmint'),
  saveProjectFile: (content, defaultName) => ipcRenderer.invoke('file:saveTmint', { content, defaultName }),
  openProjectFile: () => ipcRenderer.invoke('file:openTmint'),
  saveMemory: (payload) => ipcRenderer.invoke('memory:save', payload),
  loadMemory: () => ipcRenderer.invoke('memory:load'),
  getPlatformInfo: () => ipcRenderer.invoke('app:platform'),
  onOpenTmintPath: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('tmint:opened', handler);
    return () => ipcRenderer.removeListener('tmint:opened', handler);
  },
  onMenuCommand: (callback) => {
    const handler = (_event, cmd) => callback(cmd);
    ipcRenderer.on('menu:command', handler);
    return () => ipcRenderer.removeListener('menu:command', handler);
  }
};

contextBridge.exposeInMainWorld('tagmintDesktop', bridge);
contextBridge.exposeInMainWorld('labelForgeDesktop', bridge);
