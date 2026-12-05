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
  // 自绘标题栏用的窗口控制
  // 原生文件对话框（另存为 / 打开）
  saveTextFile: (options) => ipcRenderer.invoke('dialog:saveText', options),
  openTextFile: (options) => ipcRenderer.invoke('dialog:openText', options),
  windowControls: {
    minimize: () => ipcRenderer.invoke('win:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
    close: () => ipcRenderer.invoke('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
    onMaximizedChange: (cb) => {
      const handler = (_e, value) => cb(value);
      ipcRenderer.on('win:maximized-changed', handler);
      return () => ipcRenderer.removeListener('win:maximized-changed', handler);
    },
  },
});

contextBridge.exposeInMainWorld('appVersion', process.env.PINXIANG_VERSION || '1.1.0');
