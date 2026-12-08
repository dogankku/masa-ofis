// IndexedDB tabanlı yerel dosya deposu
const DB_NAME = 'masa-ofis', STORE = 'files', BLOBS = 'blobs';
let dbPromise;

function openDb() {
  return dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(BLOBS)) db.createObjectStore(BLOBS); // ses kayıtları gibi büyük dosyalar (yalnızca bu cihazda)
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(mode, fn, name = STORE) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const req = fn(tx.objectStore(name));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
  }));
}

export const store = {
  all: () => run('readonly', s => s.getAll()),
  get: id => run('readonly', s => s.get(id)),
  put: file => run('readwrite', s => s.put(file)),
  remove: id => run('readwrite', s => s.delete(id)),
};
export const blobs = {
  get: k => run('readonly', s => s.get(k), BLOBS),
  put: (k, v) => run('readwrite', s => s.put(v, k), BLOBS),
  remove: k => run('readwrite', s => s.delete(k), BLOBS),
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// CDN kütüphanelerini ihtiyaç anında yükle
const loaded = {};
export function loadScript(src) {
  return loaded[src] ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve;
    s.onerror = () => { delete loaded[src]; reject(new Error('Kütüphane yüklenemedi: ' + src)); };
    document.head.appendChild(s);
  });
}
const V = p => new URL('../vendor/' + p, import.meta.url).href;
export const LIBS = {
  xlsx: V('xlsx.full.min.js'),
  mammoth: V('mammoth.browser.min.js'),
  pptx: V('pptxgen.bundle.js'),
  docx: V('docx.iife.js'),
  jszip: V('jszip.min.js'),
  chart: V('chart.umd.js'),
  tesseract: V('tesseract/tesseract.min.js'),
  vendor: V(''),
};

export function download(name, blob) {
  if (name instanceof Blob) [name, blob] = [blob, name]; // iki sıra da kabul edilir
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

export const readAsDataURL = file => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(file); });

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
