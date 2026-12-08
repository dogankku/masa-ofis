// Çevrimdışı önbellek: uygulama dosyaları önceden, CDN kütüphaneleri ilk kullanımda saklanır
const CACHE = 'masa-ofis-v19';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/ui.js', 'js/formula.js', 'js/writer.js', 'js/sheet.js', 'js/slides.js', 'js/cloud.js', 'js/account.js', 'js/ms.js', 'js/google.js', 'js/templates.js', 'js/versions.js', 'js/share.js', 'js/tasks.js', 'js/sticky.js', 'js/ics.js', 'js/company.js', 'js/company-data.js', 'js/company-finance.js', 'js/company-people.js', 'js/company-docs.js', 'js/appearance.js', 'js/mailmerge.js', 'js/slides-extra.js', 'js/search.js', 'js/scanner.js', 'js/mail-providers.js', 'js/mail.js', 'js/calendar.js', 'js/people.js', 'js/notes.js', 'js/meeting.js', 'js/pdf.js', 'js/messages.js', 'js/docx-export.js', 'js/pptx-import.js', 'vendor/docx.iife.js', 'vendor/jszip.min.js', 'vendor/chart.umd.js', 'vendor/mammoth.browser.min.js', 'vendor/xlsx.full.min.js', 'vendor/pptxgen.bundle.js', 'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/fonts/NotoSans-Regular.ttf', 'vendor/fonts/NotoSans-Bold.ttf', 'vendor/fonts/NotoSerif-Regular.ttf', 'vendor/fonts/NotoSerif-Bold.ttf', 'manifest.json', 'icons/icon.svg', 'tanitim/'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // Uygulama dosyaları: önce ağ (güncel kalsın), yoksa önbellek
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else if (['cdn.jsdelivr.net', 'unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(url.hostname)) {
    // Sürümlü kütüphaneler: önce önbellek
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })));
  }
});
