// جسر آمن بين صفحة التطبيق ونظام التشغيل (تشغيل مع بدء النظام وغيره)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('NoorDesktop', {
  isDesktop: true,
  platform: process.platform,
  getAutoStart: () => ipcRenderer.invoke('noor:getAutoStart'),
  // تسجيل مواعيد الأذان والتذكير في مُجدوِل نظام التشغيل (تعمل والتطبيق مقفول)
  schedule: (data) => ipcRenderer.invoke('noor:schedule', data),
  setSalawat: (mins) => ipcRenderer.invoke('noor:setSalawat', +mins || 0),
  getVersion: () => ipcRenderer.invoke('noor:getVersion'),
  setAutoStart: (on) => ipcRenderer.invoke('noor:setAutoStart', !!on)
});
