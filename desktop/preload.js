// Sayaya yalnızca masaüstünde çalıştığı bilgisini ve lisans köprüsünü verir (doğrudan Node erişimi açılmaz)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('masaDesktop', { platform: process.platform, desktop: true });
contextBridge.exposeInMainWorld('masaLicense', {
  status: () => ipcRenderer.invoke('lic:status'),
  activate: (key) => ipcRenderer.invoke('lic:activate', key),
  pickFile: () => ipcRenderer.invoke('lic:pickFile'),
  continueTrial: () => ipcRenderer.invoke('lic:continueTrial'),
});
