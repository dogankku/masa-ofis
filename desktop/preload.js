// Sayfaya yalnızca masaüstünde çalıştığı bilgisini verir (Node erişimi açılmaz)
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('masaDesktop', { platform: process.platform, desktop: true });
