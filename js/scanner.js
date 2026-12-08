// Belge tarayıcı — kamera ya da fotoğraftan kâğıdı bul, perspektifi düzelt, filtrele, çok sayfalı PDF yap
import { esc, toast } from './store.js';

const MAXOUT = 2200; // çıktının uzun kenarı (piksel)

// ---------- Görüntü işleme ----------
function gray(d) { const g = new Uint8Array(d.length / 4); for (let i = 0, j = 0; i < d.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8; return g; }
function otsu(g) {
  const h = new Array(256).fill(0); for (const v of g) h[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
  let sB = 0, wB = 0, best = 0, t = 127; const n = g.length;
  for (let i = 0; i < 256; i++) { wB += h[i]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += i * h[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; t = i; } }
  return t;
}
// Kâğıdı bul: en büyük açık renkli bölgenin uç noktaları → dört köşe (orijinal piksel koordinatı)
export function detectQuad(img) {
  const s = Math.min(1, 360 / Math.max(img.width, img.height)), w = Math.max(8, Math.round(img.width * s)), h = Math.max(8, Math.round(img.height * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
  const g = gray(x.getImageData(0, 0, w, h).data), t = otsu(g), seen = new Uint8Array(w * h);
  let best = null;
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || g[i] <= t) continue;
    const q = [i]; seen[i] = 1; let a = 0, tl = [1e9, 0, 0], tr = [-1e9, 0, 0], br = [-1e9, 0, 0], bl = [1e9, 0, 0];
    while (q.length) {
      const p = q.pop(), px = p % w, py = (p / w) | 0; a++;
      if (px + py < tl[0]) tl = [px + py, px, py]; if (px - py > tr[0]) tr = [px - py, px, py]; if (px + py > br[0]) br = [px + py, px, py]; if (px - py < bl[0]) bl = [px - py, px, py];
      for (const n of [p - 1, p + 1, p - w, p + w]) { if (n < 0 || n >= w * h || seen[n] || g[n] <= t) continue; if ((n === p - 1 && px === 0) || (n === p + 1 && px === w - 1)) continue; seen[n] = 1; q.push(n); }
    }
    if (!best || a > best.a) best = { a, pts: [tl, tr, br, bl] };
  }
  if (!best || best.a < w * h * 0.12) return fullQuad(img);
  return best.pts.map(([, px, py]) => [px / s, py / s]);
}
export const fullQuad = img => [[0, 0], [img.width, 0], [img.width, img.height], [0, img.height]];
// 4 nokta eşlemesinden homografi (dst → src)
function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [x, y] = dst[i], [u, v] = src[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]]; for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
  return b.map((v, i) => v / A[i][i]).concat(1);
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function warp(img, quad, filter = 'color') {
  let W = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2])), H = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2]));
  const k = Math.min(1, MAXOUT / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k);
  const sc = document.createElement('canvas'); sc.width = img.width; sc.height = img.height; const sx = sc.getContext('2d', { willReadFrequently: true }); sx.drawImage(img, 0, 0);
  const S = sx.getImageData(0, 0, img.width, img.height).data, SW = img.width, SH = img.height;
  const m = homography(quad, [[0, 0], [W, 0], [W, H], [0, H]]);
  const out = new ImageData(W, H), O = out.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = m[6] * x + m[7] * y + 1, u = (m[0] * x + m[1] * y + m[2]) / z, v = (m[3] * x + m[4] * y + m[5]) / z;
    const x0 = Math.max(0, Math.min(SW - 2, u | 0)), y0 = Math.max(0, Math.min(SH - 2, v | 0)), fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0));
    const i00 = (y0 * SW + x0) * 4, i10 = i00 + 4, i01 = i00 + SW * 4, i11 = i01 + 4, o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) O[o + c] = (S[i00 + c] * (1 - fx) + S[i10 + c] * fx) * (1 - fy) + (S[i01 + c] * (1 - fx) + S[i11 + c] * fx) * fy;
    O[o + 3] = 255;
  }
  applyFilter(out, filter);
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(out, 0, 0);
  return c;
}
function applyFilter(im, f) {
  const d = im.data, n = d.length;
  if (f === 'gray' || f === 'bw') {
    const g = gray(d);
    if (f === 'gray') { for (let i = 0, j = 0; i < n; i += 4, j++) d[i] = d[i + 1] = d[i + 2] = g[j]; return; }
    // Uyarlamalı eşik (gölgeli fotoğraflarda bile net siyah-beyaz)
    const W = im.width, H = im.height, I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + r; } }
    const R = Math.max(8, Math.round(Math.min(W, H) / 40));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x1 = Math.max(0, x - R), y1 = Math.max(0, y - R), x2 = Math.min(W, x + R + 1), y2 = Math.min(H, y + R + 1);
      const mean = (I[y2 * (W + 1) + x2] - I[y1 * (W + 1) + x2] - I[y2 * (W + 1) + x1] + I[y1 * (W + 1) + x1]) / ((x2 - x1) * (y2 - y1));
      const v = g[y * W + x] < mean * 0.88 ? 0 : 255, o = (y * W + x) * 4; d[o] = d[o + 1] = d[o + 2] = v;
    }
    return;
  }
  if (f === 'vivid') {
    // Otomatik seviyeler: %2–%98 aralığını gerdir, kâğıdı beyazlat
    const h = new Array(256).fill(0); for (let i = 0; i < n; i += 4) h[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++;
    const tot = n / 4; let lo = 0, hi = 255, a = 0; for (let i = 0; i < 256; i++) { a += h[i]; if (a > tot * .02) { lo = i; break; } } a = 0; for (let i = 255; i >= 0; i--) { a += h[i]; if (a > tot * .1) { hi = i; break; } }
    const k = 255 / Math.max(1, hi - lo); for (let i = 0; i < n; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, (d[i + c] - lo) * k));
  }
}
const rotate = cv => { const c = document.createElement('canvas'); c.width = cv.height; c.height = cv.width; const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(cv, 0, 0); return c; };
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Resim açılamadı')); i.src = src; });

// ---------- Arayüz ----------
export function openScanner() {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'scanner';
    d.innerHTML = `<header><b>📷 Belge tara</b><span class="sub" id="scInfo">Kamerayla çek ya da fotoğraf seç. Kâğıdın kenarları otomatik bulunur.</span><span class="spacer"></span><button class="icon-btn" data-x>✕</button></header>
      <div class="sc-body"><aside class="sc-pages" id="scPages"></aside>
        <section class="sc-main" id="scMain"><div class="sc-start"><button class="btn grad" id="scCam">📷 Kamerayı aç</button><label class="btn">🖼 Fotoğraf seç<input type="file" accept="image/*" capture="environment" multiple hidden id="scFile"></label><p class="sub">İpucu: kâğıdı koyu bir zemine koy, ışık iyi olsun.</p></div></section></div>
      <footer><label class="chk"><input type="checkbox" id="scOcr"> Metni de tanı (aranabilir, düzenlenebilir PDF)</label><span class="spacer"></span><button class="btn ghost" data-x>Vazgeç</button><button class="btn grad" id="scDone" disabled>PDF oluştur</button></footer>`;
    document.body.appendChild(d); d.showModal();
    const pages = []; let stream = null;
    const main = d.querySelector('#scMain');
    const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
    const close = v => { stop(); d.close(); d.remove(); resolve(v); };
    d.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    d.querySelectorAll('[data-x]').forEach(b => b.onclick = () => close(null));
    const start = main.innerHTML;
    const home = () => { main.innerHTML = start; bindStart(); };
    function drawPages() {
      d.querySelector('#scPages').innerHTML = pages.map((p, i) => `<div class="sc-pg"><img src="${p.thumb}" alt=""><span>${i + 1}</span><div><button data-up="${i}" title="Yukarı">↑</button><button data-rot="${i}" title="Döndür">↻</button><button data-del="${i}" title="Sil">✕</button></div></div>`).join('') + `<button class="sc-add" id="scMore">＋ Sayfa ekle</button>`;
      d.querySelector('#scDone').disabled = !pages.length;
      d.querySelector('#scDone').textContent = pages.length ? `PDF oluştur (${pages.length} sayfa)` : 'PDF oluştur';
      d.querySelector('#scMore').onclick = home;
    }
    d.querySelector('#scPages').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.del) { pages.splice(+b.dataset.del, 1); drawPages(); }
      if (b.dataset.up && +b.dataset.up > 0) { const i = +b.dataset.up; [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]]; drawPages(); }
      if (b.dataset.rot) { const p = pages[+b.dataset.rot]; p.canvas = rotate(p.canvas); p.thumb = p.canvas.toDataURL('image/jpeg', .5); drawPages(); }
    };
    function bindStart() {
      main.querySelector('#scFile').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) { const url = URL.createObjectURL(f); try { await edit(await loadImg(url), fs.length > 1); } finally { URL.revokeObjectURL(url); } } if (fs.length > 1) home(); };
      main.querySelector('#scCam').onclick = camera;
    }
    bindStart(); drawPages();
    async function camera() {
      if (!navigator.mediaDevices?.getUserMedia) { toast('Bu cihazda kamera kullanılamıyor; “Fotoğraf seç” ile devam et'); return; }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false }); }
      catch (e) { toast('Kameraya erişilemedi: ' + (e.name === 'NotAllowedError' ? 'izin verilmedi' : e.message)); return; }
      main.innerHTML = `<div class="sc-cam"><video autoplay playsinline muted></video><button class="sc-shot" title="Çek"></button></div>`;
      const v = main.querySelector('video'); v.srcObject = stream;
      main.querySelector('.sc-shot').onclick = async () => {
        const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
        stop(); await edit(await loadImg(c.toDataURL('image/jpeg', .95)));
      };
    }
    // Kırpma düzenleyici: 4 köşe tutamağı + filtre
    function edit(img, auto = false) {
      return new Promise(done => {
        let quad = detectQuad(img), filter = 'vivid';
        if (auto) { add(); return; }
        main.innerHTML = `<div class="sc-edit"><div class="sc-canvas"><canvas></canvas>${[0, 1, 2, 3].map(i => `<span class="sc-h" data-h="${i}"></span>`).join('')}</div>
          <div class="sc-tools"><button class="btn small" data-t="auto">✨ Otomatik bul</button><button class="btn small" data-t="full">⬚ Tüm resim</button>
          <select id="scFilter"><option value="vivid">Belge (net, beyaz zemin)</option><option value="color">Orijinal renk</option><option value="gray">Gri tonlama</option><option value="bw">Siyah-beyaz</option></select>
          <span class="spacer"></span><button class="btn ghost small" data-t="retake">Vazgeç</button><button class="btn grad" data-t="ok">✓ Sayfayı ekle</button></div></div>`;
        const box = main.querySelector('.sc-canvas'), cv = box.querySelector('canvas'), hs = [...box.querySelectorAll('.sc-h')];
        const fit = () => { const r = main.getBoundingClientRect(); const k = Math.min((r.width - 40) / img.width, (r.height - 90) / img.height, 1); cv.width = img.width * k; cv.height = img.height * k; cv.dataset.k = k; draw(); };
        const draw = () => {
          const k = +cv.dataset.k, g = cv.getContext('2d'); g.drawImage(img, 0, 0, cv.width, cv.height);
          g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.rect(0, 0, cv.width, cv.height); g.moveTo(quad[0][0] * k, quad[0][1] * k); for (const p of [quad[3], quad[2], quad[1]]) g.lineTo(p[0] * k, p[1] * k); g.closePath(); g.fill('evenodd');
          g.strokeStyle = '#8b7bff'; g.lineWidth = 2.5; g.beginPath(); quad.forEach((p, i) => i ? g.lineTo(p[0] * k, p[1] * k) : g.moveTo(p[0] * k, p[1] * k)); g.closePath(); g.stroke();
          hs.forEach((h, i) => { h.style.left = quad[i][0] * k + 'px'; h.style.top = quad[i][1] * k + 'px'; });
        };
        hs.forEach((h, i) => h.onpointerdown = e => {
          e.preventDefault(); h.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), k = +cv.dataset.k;
          h.onpointermove = ev => { quad[i] = [Math.max(0, Math.min(img.width, (ev.clientX - r.left) / k)), Math.max(0, Math.min(img.height, (ev.clientY - r.top) / k))]; draw(); };
          h.onpointerup = () => { h.onpointermove = null; };
        });
        main.querySelector('#scFilter').onchange = e => { filter = e.target.value; };
        main.querySelector('.sc-tools').onclick = e => {
          const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return;
          if (t === 'auto') { quad = detectQuad(img); draw(); }
          if (t === 'full') { quad = fullQuad(img); draw(); }
          if (t === 'retake') { home(); done(); }
          if (t === 'ok') { add(); home(); }
        };
        new ResizeObserver(fit).observe(main); fit();
        function add() {
          d.querySelector('#scInfo').textContent = 'İşleniyor…';
          setTimeout(() => { const c = warp(img, quad, filter); pages.push({ canvas: c, thumb: c.toDataURL('image/jpeg', .5) }); drawPages(); d.querySelector('#scInfo').textContent = `${pages.length} sayfa tarandı. Başka sayfa ekleyebilir ya da PDF oluşturabilirsin.`; done(); }, 20);
        }
      });
    }
    d.querySelector('#scDone').onclick = async () => {
      const files = await Promise.all(pages.map((p, i) => new Promise(r => p.canvas.toBlob(b => r(new File([b], `tarama-${i + 1}.jpg`, { type: 'image/jpeg' })), 'image/jpeg', .85))));
      close({ files, ocr: d.querySelector('#scOcr').checked });
    };
  });
}
