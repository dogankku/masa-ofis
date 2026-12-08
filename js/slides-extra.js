// Sunum ekleri: Morph geçişi ve sunumu videoya aktarma
import { toast, download, esc } from './store.js';
import { modal } from './ui.js';

const W = 960, H = 540;

// ---------- Morph ----------
// Önceki slayttaki eşleşen öğeleri (çoğaltılmış slaytta aynı öğe ya da aynı içerik) yeni konum/boyut/renge akıcı biçimde taşır.
export function morph(st, from, to, renderEl, done, ms = 850) {
  const key = e => e.mk || e.id;
  const used = new Set(), match = new Map();
  const same = (f, e) => f.type === e.type && (e.type === 'text' || e.type === 'table' ? f.html === e.html : e.type === 'image' || e.type === 'video' ? f.src === e.src : f.shape === e.shape);
  for (const e of to.els) {
    const f = from.els.find(x => !used.has(x) && key(x) === key(e)) || from.els.find(x => !used.has(x) && same(x, e));
    if (f) { used.add(f); match.set(e.id, f); }
  }
  const nodes = [...st.querySelectorAll(':scope > .el[data-id]')].filter(n => !n.hasAttribute('data-anim'));
  const ends = [];
  // Kaybolacak öğeler
  st.insertAdjacentHTML('afterbegin', `<div class="mgone">${from.els.filter(f => !used.has(f)).map(renderEl).join('')}</div>`);
  const gone = st.querySelector('.mgone');
  const shapeOf = n => n.querySelector(':scope > div:not(.handle)');
  for (const n of nodes) {
    const e = to.els.find(x => x.id === n.dataset.id), f = e && match.get(e.id);
    const end = { left: n.style.left, top: n.style.top, width: n.style.width, height: n.style.height, transform: n.style.transform, opacity: n.style.opacity || '1', fontSize: n.style.fontSize, color: n.style.color, bg: shapeOf(n)?.style.background };
    ends.push([n, end]);
    n.style.transition = 'none';
    if (f) {
      Object.assign(n.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px', transform: f.rot ? `rotate(${f.rot}deg)` : 'none', opacity: f.opacity ?? 1 });
      if (f.size && e.size) n.style.fontSize = f.size + 'px';
      if (f.color && e.color) n.style.color = f.color;
      if (f.fill && shapeOf(n)) { shapeOf(n).style.transition = 'none'; shapeOf(n).style.background = f.fill; }
    } else n.style.opacity = '0';
  }
  const bgEnd = st.style.background; st.style.transition = 'none'; st.style.background = from.bg;
  void st.offsetWidth;
  const T = `${ms}ms cubic-bezier(.65,0,.35,1)`;
  st.style.transition = `background ${T}`; st.style.background = bgEnd;
  if (gone) { gone.style.transition = `opacity ${ms * .6}ms ease`; gone.style.opacity = '0'; }
  for (const [n, end] of ends) {
    n.style.transition = ['left', 'top', 'width', 'height', 'transform', 'opacity', 'font-size', 'color'].map(p => `${p} ${T}`).join(',');
    Object.assign(n.style, { left: end.left, top: end.top, width: end.width, height: end.height, transform: end.transform, opacity: end.opacity, fontSize: end.fontSize, color: end.color });
    const sh = shapeOf(n); if (sh && end.bg) { sh.style.transition = `background ${T}`; sh.style.background = end.bg; }
  }
  setTimeout(() => { gone?.remove(); st.style.transition = ''; for (const [n] of ends) { n.style.transition = ''; const sh = shapeOf(n); if (sh) sh.style.transition = ''; } done?.(); }, ms + 60);
}

// ---------- Videoya aktarma ----------
let cssCache = null;
function slideCss() {
  if (cssCache) return cssCache;
  const out = [];
  for (const sh of document.styleSheets) {
    let rules; try { rules = sh.cssRules; } catch { continue; }
    for (const r of rules) {
      const sel = r.selectorText || '';
      if (/(^|[\s,>])\.el\b|\.mlayer|\.tbl/.test(sel) && !/\.(sel|handle|editing|vtag|present|ghost)\b/.test(sel)) out.push(r.cssText);
    }
  }
  return (cssCache = out.join('\n') + '.mlayer{position:absolute;inset:0}.el.vid{background:#000}');
}
async function slideImage(s, html) {
  const box = document.createElement('div');
  box.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  box.setAttribute('style', `position:relative;width:${W}px;height:${H}px;overflow:hidden;background:${s.bg || '#fff'};font-family:Geist,"Segoe UI",Arial,sans-serif`);
  box.innerHTML = `<style>${slideCss()}</style>${html(s)}`;
  box.querySelectorAll('.el.vid').forEach(v => { v.innerHTML = '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:48px;background:#111">▶</div>'; });
  box.querySelectorAll('[data-anim]').forEach(n => n.removeAttribute('data-anim'));
  box.querySelectorAll('script,iframe').forEach(n => n.remove());
  const xhtml = new XMLSerializer().serializeToString(box);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  return img;
}
export async function exportVideo({ slides, html, title }) {
  if (!slides.length) { toast('Gösterilecek slayt yok'); return; }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { toast('Bu tarayıcı video kaydını desteklemiyor (Chrome ya da Edge kullanın)'); return; }
  const v = await modal('Videoya aktar', [
    { name: 'dur', label: 'Slayt başına süre (saniye)', type: 'number', value: 5, min: 1, max: 60, step: 0.5 },
    { name: 'res', label: 'Çözünürlük', type: 'select', options: [['1080', 'Full HD (1920×1080)'], ['720', 'HD (1280×720)']] },
    { name: 'fade', label: 'Slaytlar arası yumuşak geçiş', type: 'checkbox', value: true },
  ], { ok: 'Kaydı başlat', text: `${slides.length} slayt · yaklaşık ${Math.ceil(slides.length * 5)} saniye. Kayıt gerçek zamanlı yapılır; bitene kadar bu sekmeyi açık tut. Videolar ve animasyonlar son hâlleriyle görünür.` });
  if (!v) return;
  const D = Math.max(1, +v.dur || 5) * 1000, F = v.fade ? 600 : 0, scale = v.res === '720' ? 4 / 3 : 2;
  const prog = document.createElement('dialog'); prog.className = 'mdl';
  prog.innerHTML = `<h3>Video hazırlanıyor</h3><p class="sub" id="vpMsg">Slaytlar çiziliyor…</p><div class="vp-bar"><i></i></div><footer><button class="btn ghost" id="vpX">İptal</button></footer>`;
  document.body.appendChild(prog); prog.showModal();
  let cancelled = false; prog.querySelector('#vpX').onclick = () => { cancelled = true; };
  prog.addEventListener('cancel', e => { e.preventDefault(); cancelled = true; });
  const msg = t => { prog.querySelector('#vpMsg').textContent = t; }, bar = p => { prog.querySelector('.vp-bar i').style.width = (p * 100).toFixed(1) + '%'; };
  let frames;
  try { frames = []; for (const [i, s] of slides.entries()) { frames.push(await slideImage(s, html)); bar((i + 1) / slides.length * 0.1); } }
  catch (e) { prog.remove(); toast('Slaytlar çizilemedi: ' + e.message); return; }
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale;
  const g = cv.getContext('2d');
  const draw = (img, a = 1) => { g.globalAlpha = a; g.drawImage(img, 0, 0, cv.width, cv.height); g.globalAlpha = 1; };
  draw(frames[0]);
  let stream;
  try { stream = cv.captureStream(30); } catch (e) { prog.remove(); toast('Tarayıcı tuvali kaydetmeye izin vermedi: ' + e.message); return; }
  const mime = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: v.res === '720' ? 4e6 : 8e6 });
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const finished = new Promise(r => { rec.onstop = r; });
  rec.start(500);
  const total = slides.length * D, t0 = performance.now();
  msg(`Kaydediliyor… (${mime.includes('mp4') ? 'MP4' : 'WebM'})`);
  await new Promise(res => {
    const tick = setInterval(() => {
      const el = performance.now() - t0;
      if (cancelled || el >= total) { clearInterval(tick); res(); return; }
      const i = Math.min(frames.length - 1, Math.floor(el / D)), t = el - i * D;
      g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
      draw(frames[i]);
      if (F && i < frames.length - 1 && t > D - F) draw(frames[i + 1], (t - (D - F)) / F);
      bar(0.1 + 0.9 * el / total); msg(`Kaydediliyor… slayt ${i + 1}/${frames.length} · ${Math.ceil((total - el) / 1000)} sn kaldı`);
    }, 1000 / 30);
  });
  rec.stop(); await finished; stream.getTracks().forEach(t => t.stop());
  prog.close(); prog.remove();
  if (cancelled) { toast('Video kaydı iptal edildi'); return; }
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type: mime.split(';')[0] });
  download(blob, `${title || 'sunum'}.${ext}`);
  toast(`Video hazır: ${(blob.size / 1048576).toFixed(1)} MB ${ext.toUpperCase()}`);
}
