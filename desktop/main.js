// Masa Ofis — masaüstü uygulaması (Windows, macOS, Linux)
// Uygulama, yayındaki Masa Ofis'i açar: içerik güncellemeleri kendiliğinden gelir,
// ilk açılıştan sonra hizmet çalışanı (service worker) sayesinde internetsiz de çalışır.
const { app, BrowserWindow, Menu, shell, session, dialog, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_URL = process.env.MASA_OFIS_URL || 'https://dogankku.github.io/masa-ofis/'; // geliştirme için değiştirilebilir
const APP_ORIGIN = new URL(APP_URL).origin;
// Giriş akışları aynı pencerede kalmalı (yönlendirme ile geri dönülür)
const AUTH_HOSTS = [/(^|\.)login\.microsoftonline\.com$/, /(^|\.)login\.live\.com$/, /(^|\.)account\.live\.com$/, /(^|\.)accounts\.google\.com$/, /(^|\.)supabase\.co$/];
const isApp = u => typeof u === 'string' && u.startsWith(APP_URL);
const isAuth = u => { try { return AUTH_HOSTS.some(r => r.test(new URL(u).hostname)); } catch { return false; } };

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.setAppUserModelId('com.dogankku.masaofis');

let win = null;
const stateFile = () => path.join(app.getPath('userData'), 'pencere.json');
const loadState = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { width: 1400, height: 900 }; } };
const saveState = () => { if (!win || win.isDestroyed()) return; try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch {} };

function go(hash) { if (win) { win.show(); win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`).catch(() => {}); } }

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    width: st.width, height: st.height, x: st.x, y: st.y, minWidth: 900, minHeight: 600,
    title: 'Masa Ofis', backgroundColor: '#0a0b0f', show: false, autoHideMenuBar: process.platform !== 'darwin',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: true },
  });
  if (st.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  ['resize', 'move', 'close'].forEach(e => win.on(e, saveState));
  win.webContents.session.setSpellCheckerLanguages(['tr', 'en-US']);

  win.loadURL(APP_URL);
  // İlk açılışta internet yoksa (önbellek de yoksa) bilgilendirme ekranı
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => {
    if (isMain && code !== -3 && isApp(url)) win.loadFile(path.join(__dirname, 'offline.html'), { query: { u: APP_URL } });
  });
  // Bağlantılar: uygulama ve giriş sayfaları pencerede, diğerleri varsayılan tarayıcıda
  win.webContents.on('will-navigate', (e, url) => { if (!isApp(url) && !isAuth(url) && !url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url.startsWith('blob:') || isApp(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#ffffff', icon: path.join(__dirname, 'build', 'icon.png') } };
    }
    if (/^(https?|mailto|tel|sms):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('closed', () => { win = null; });
}

function buildMenu() {
  const mac = process.platform === 'darwin';
  const nav = [['Ana sayfa', '#ana', 'CmdOrCtrl+1'], ['Posta', '#posta', 'CmdOrCtrl+2'], ['Takvim', '#takvim', 'CmdOrCtrl+3'], ['Görevler', '#gorevler', 'CmdOrCtrl+4'], ['Notlar', '#notlar', 'CmdOrCtrl+5'], ['Mesajlar', '#mesajlar', 'CmdOrCtrl+6'], ['Şirket paneli', '#sirket', 'CmdOrCtrl+7'], ['PDF', '#pdf', 'CmdOrCtrl+8']];
  const tpl = [
    ...(mac ? [{ label: 'Masa Ofis', submenu: [{ role: 'about', label: 'Masa Ofis hakkında' }, { type: 'separator' }, { role: 'hide', label: 'Gizle' }, { role: 'hideOthers', label: 'Diğerlerini gizle' }, { type: 'separator' }, { role: 'quit', label: 'Çıkış' }] }] : []),
    { label: 'Dosya', submenu: [
      { label: 'Yeni belge', accelerator: 'CmdOrCtrl+N', click: () => go('#belgeler') },
      { label: 'Ara ya da komut yaz…', accelerator: 'CmdOrCtrl+K', click: () => win?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: [mac ? 'meta' : 'control'] }) },
      { type: 'separator' },
      { label: 'Yazdır…', accelerator: 'CmdOrCtrl+P', click: () => win?.webContents.print() },
      { type: 'separator' },
      mac ? { role: 'close', label: 'Pencereyi kapat' } : { role: 'quit', label: 'Çıkış' },
    ] },
    { label: 'Düzen', submenu: [
      { role: 'undo', label: 'Geri al' }, { role: 'redo', label: 'Yinele' }, { type: 'separator' },
      { role: 'cut', label: 'Kes' }, { role: 'copy', label: 'Kopyala' }, { role: 'paste', label: 'Yapıştır' }, { role: 'pasteAndMatchStyle', label: 'Biçimsiz yapıştır' }, { role: 'selectAll', label: 'Tümünü seç' },
    ] },
    { label: 'Görünüm', submenu: [
      { role: 'reload', label: 'Yeniden yükle' }, { role: 'forceReload', label: 'Önbelleği yok sayarak yeniden yükle' }, { type: 'separator' },
      { role: 'resetZoom', label: 'Gerçek boyut' }, { role: 'zoomIn', label: 'Yakınlaştır' }, { role: 'zoomOut', label: 'Uzaklaştır' }, { type: 'separator' },
      { role: 'togglefullscreen', label: 'Tam ekran' }, { role: 'toggleDevTools', label: 'Geliştirici araçları' },
    ] },
    { label: 'Git', submenu: nav.map(([label, h, accelerator]) => ({ label, accelerator, click: () => go(h) })) },
    { label: 'Pencere', submenu: [{ role: 'minimize', label: 'Simge durumuna küçült' }, ...(mac ? [{ role: 'zoom', label: 'Yakınlaştır' }, { role: 'front', label: 'Tümünü öne getir' }] : [{ role: 'close', label: 'Kapat' }])] },
    { label: 'Yardım', submenu: [
      { label: 'Masa Ofis tanıtım sayfası', click: () => shell.openExternal(APP_URL + 'tanitim/') },
      { label: 'İmza doğrulama', click: () => shell.openExternal(APP_URL + 'dogrula.html') },
      { type: 'separator' },
      { label: `Sürüm ${app.getVersion()}`, enabled: false },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

app.whenReady().then(() => {
  nativeTheme.themeSource = 'system';
  // Kamera, mikrofon, bildirim ve pano izinleri yalnızca Masa Ofis sayfalarına verilir
  const ALLOWED = new Set(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'display-capture']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => cb(ALLOWED.has(perm) && (isApp(details.requestingUrl || wc.getURL()) || (details.requestingUrl || '').startsWith('file:'))));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => ALLOWED.has(perm) && (origin === APP_ORIGIN || origin === 'file://'));
  // İndirmeler: İndirilenler klasörüne önerilen adla kaydet, sonunda haber ver
  session.defaultSession.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ title: 'Kaydet', defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
    item.once('done', (_ev, state) => {
      if (state === 'completed' && win) win.webContents.executeJavaScript(`document.getElementById('toast') && (document.getElementById('toast').textContent = ${JSON.stringify('Kaydedildi: ' + path.basename(item.getSavePath()))}, document.getElementById('toast').classList.add('show'), setTimeout(() => document.getElementById('toast').classList.remove('show'), 3000))`).catch(() => {});
    });
  });
  buildMenu();
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
// Uygulama dışı sayfalarda yeni pencere/webview açılmasını engelle
app.on('web-contents-created', (_e, wc) => { wc.on('will-attach-webview', ev => ev.preventDefault()); });
process.on('uncaughtException', err => { dialog.showErrorBox('Masa Ofis', String(err?.message || err)); });
