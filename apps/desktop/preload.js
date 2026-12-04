/**
 * 预加载脚本 - 暴露安全 API 给前端
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  saveApiKeys: (keys) => ipcRenderer.invoke('apikeys:save', keys),
  getApiKeys: () => ipcRenderer.invoke('apikeys:get'),
  checkForUpdate: () => ipcRenderer.invoke('update:check'),
  openDialog: () => ipcRenderer.invoke('dialog:open'),
  openLogFolder: () => ipcRenderer.invoke('diag:openLogFolder'),
  copyDiagnostics: () => ipcRenderer.invoke('diag:copyInfo'),
});

contextBridge.exposeInMainWorld('appVersion', '0.9.0');
