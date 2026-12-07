// PDF modülü — aç, görüntüle, üzerine yaz/çiz/imzala, sayfaları düzenle, birleştir, form doldur, oluştur
// Kütüphaneler uygulamayla birlikte gelir (vendor/), internet gerekmez. Türkçe karakterler için Noto Sans gömülür.
import { loadScript, blobs, uid, esc, toast, download, readAsDataURL, store } from './store.js';
import { modal, confirmBox, popup } from './ui.js';

const BASE = new URL('../', import.meta.url).href;
const A4 = [595.28, 841.89];
let libsReady;
async function libs() {
  libsReady ??= (async () => {
    await Promise.all([loadScript(BASE + 'vendor/pdf-lib.min.js'), loadScript(BASE + 'vendor/fontkit.umd.min.js'), loadScript(BASE + 'vendor/pdf.min.js')]);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'vendor/pdf.worker.min.js';
  })().catch(e => { libsReady = null; throw e; });
  return libsReady;
}
let fontBytes;
async function fonts(doc) {
  fontBytes ??= await Promise.all(['NotoSans-Regular', 'NotoSans-Bold'].map(n => fetch(BASE + `vendor/fonts/${n}.ttf`).then(r => r.arrayBuffer())));
  doc.registerFontkit(window.fontkit);
  return { reg: await doc.embedFont(fontBytes[0], { subset: false }), bold: await doc.embedFont(fontBytes[1], { subset: false }) };
}
const hexRgb = h => { const n = parseInt(h.slice(1), 16); return window.PDFLib.rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };

// ---------- Kayıtlı çalışmalar (yalnızca bu cihaz) ----------
const K_LIST = 'masa-ofis-pdfs';
const recent = { all() { try { return JSON.parse(localStorage.getItem(K_LIST)) || []; } catch { return []; } }, save(l) { try { localStorage.setItem(K_LIST, JSON.stringify(l.slice(0, 30))); } catch {} } };

let W = null; // açık çalışma
let ctxApp = {};

export async function showPdf(root, app = {}) {
  ctxApp = app;
  if (W && W.root === root && root.querySelector('.pdf-ed')) return;
  W = null;
  renderLanding(root);
}

function renderLanding(root) {
  const list = recent.all();
  root.innerHTML = `
    <div class="dash">
      <div class="hello"><p class="eyebrow">PDF araçları</p><h1>PDF</h1></div>
      <div class="create-row pdf-actions">
        <label class="create" style="--c:var(--c-pdf)"><span class="glyph">✎</span><b>PDF aç ve düzenle</b><small>Yaz, çiz, imzala, vurgula, form doldur</small><input type="file" accept="application/pdf" hidden data-a="open"></label>
        <label class="create" style="--c:var(--c-doc)"><span class="glyph">⊕</span><b>PDF birleştir</b><small>Birden çok PDF'i tek dosyada topla</small><input type="file" accept="application/pdf" multiple hidden data-a="merge"></label>
        <button class="create" style="--c:var(--c-sheet)" data-a="blank"><span class="glyph">＋</span><b>Yeni PDF oluştur</b><small>Boş sayfalarla başla ya da metin yaz</small></button>
        <label class="create" style="--c:var(--c-slides)"><span class="glyph">🖼</span><b>Resimlerden PDF</b><small>Fotoğraf ve taramaları PDF yap</small><input type="file" accept="image/*" multiple hidden data-a="images"></label>
        <button class="create" style="--c:var(--c-notes)" data-a="fromdoc"><span class="glyph">B</span><b>Belgeden PDF</b><small>Masa Ofis belgeni PDF'e çevir</small></button>
      </div>
      <div class="drop" id="pdfDrop">PDF dosyasını buraya sürükle-bırak</div>
      <div class="section-head"><h2>Son PDF çalışmaları</h2></div>
      <div class="file-grid">${list.length ? list.map(x => `<div class="fcard" data-w="${x.id}" style="--c:var(--c-pdf)" tabindex="0"><div class="thumb-area"><div class="sheetlet" style="display:grid;place-items:center;font-size:28px">📄</div></div><div class="meta"><span class="ftype" style="--c:var(--c-pdf)">P</span><span class="n"><b>${esc(x.name)}</b><small>${x.pages} sayfa · ${new Date(x.updated).toLocaleDateString('tr-TR')}</small></span></div><button class="del" data-del="${x.id}">✕</button></div>`).join('') : '<div class="empty"><b>Henüz PDF yok</b>Yukarıdan bir PDF aç ya da yeni oluştur.</div>'}</div>
    </div>`;
  root.querySelectorAll('input[type=file]').forEach(i => i.onchange = async e => {
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    try {
      await libs();
      if (i.dataset.a === 'images') return openWork(root, await pdfFromImages(files), 'Resimler');
      openWork(root, null, files[0].name.replace(/\.pdf$/i, ''), files);
    } catch (err) { console.error(err); toast('PDF açılamadı: ' + err.message); }
  });
  root.querySelector('[data-a=blank]').onclick = () => newBlank(root);
  root.querySelector('[data-a=fromdoc]').onclick = () => fromDoc(root);
  const drop = root.querySelector('#pdfDrop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
  drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = async e => { e.preventDefault(); drop.classList.remove('on'); const files = [...e.dataTransfer.files].filter(f => f.type === 'application/pdf'); if (files.length) { await libs(); openWork(root, null, files[0].name.replace(/\.pdf$/i, ''), files); } };
  root.querySelector('.file-grid').onclick = async e => {
    const d = e.target.closest('[data-del]');
    if (d) { e.stopPropagation(); if (await confirmBox('Çalışma silinsin mi?', 'Bu cihazdan kaldırılır.', 'Sil')) { const w = await blobs.get('pdfwork-' + d.dataset.del); for (const s of w?.sources || []) blobs.remove('pdfsrc-' + s).catch(() => {}); blobs.remove('pdfwork-' + d.dataset.del); recent.save(recent.all().filter(x => x.id !== d.dataset.del)); renderLanding(root); } return; }
    const c = e.target.closest('[data-w]'); if (c) { await libs(); resumeWork(root, c.dataset.w); }
  };
}

// ---------- Oluşturma yardımcıları ----------
async function newBlank(root) {
  const v = await modal('Yeni PDF', [
    { name: 'name', label: 'Dosya adı', value: 'Yeni PDF' },
    { name: 'n', label: 'Sayfa sayısı', type: 'number', value: 1, min: 1, max: 50 },
    { name: 'size', label: 'Sayfa boyutu', type: 'select', options: [['a4', 'A4 dikey'], ['a4l', 'A4 yatay'], ['letter', 'Letter']] },
    { name: 'text', label: 'İsteğe bağlı: metin yaz (otomatik sayfalara bölünür)', type: 'textarea', rows: 6 },
  ], { ok: 'Oluştur' });
  if (!v) return;
  await libs();
  const { PDFDocument, rgb } = window.PDFLib;
  const doc = await PDFDocument.create(); const f = await fonts(doc);
  const size = v.size === 'a4l' ? [A4[1], A4[0]] : v.size === 'letter' ? [612, 792] : A4;
  if (v.text.trim()) layoutText(doc, f, [{ text: v.name, bold: true, size: 20 }, ...v.text.split('\n').map(t => ({ text: t, size: 11 }))], size);
  const need = Math.max(0, (+v.n || 1) - doc.getPageCount());
  for (let i = 0; i < need; i++) doc.addPage(size);
  void rgb;
  openWork(root, await doc.save(), v.name || 'Yeni PDF');
}
// Basit metin dizgisi: satır kaydırma + sayfalara bölme
function layoutText(doc, f, blocks, size = A4) {
  const M = 56, maxW = size[0] - 2 * M;
  let page = doc.addPage(size), y = size[1] - M;
  for (const b of blocks) {
    const font = b.bold ? f.bold : f.reg, fs = b.size || 11, lh = fs * 1.45;
    const prefix = b.bullet ? '•  ' : '', indent = b.bullet ? font.widthOfTextAtSize(prefix, fs) : 0;
    const wordsArr = String(b.text).replace(/\t/g, '    ').split(' ');
    let line = '', first = true;
    const flush = () => {
      if (y - lh < M) { page = doc.addPage(size); y = size[1] - M; }
      y -= lh;
      page.drawText((first ? prefix : '') + line, { x: M + (first ? 0 : indent) + (b.indent || 0), y, size: fs, font, color: b.color ? hexRgb(b.color) : window.PDFLib.rgb(.1, .1, .12) });
      first = false; line = '';
    };
    for (const w of wordsArr) {
      const test = line ? line + ' ' + w : w;
      if (font.widthOfTextAtSize((first ? prefix : '') + test, fs) > maxW - (b.indent || 0) && line) flush();
      line = line ? line + ' ' + w : w;
    }
    flush();
    y -= b.after ?? fs * 0.5;
  }
}
async function pdfFromImages(files) {
  const { PDFDocument } = window.PDFLib;
  const doc = await PDFDocument.create();
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let img;
    if (/png/i.test(file.type)) img = await doc.embedPng(bytes);
    else if (/jpe?g/i.test(file.type)) img = await doc.embedJpg(bytes);
    else { // webp vb. → PNG'ye çevir
      const url = await readAsDataURL(file); const im = new Image(); await new Promise(r => { im.onload = r; im.src = url; });
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
      img = await doc.embedPng(await (await fetch(c.toDataURL('image/png'))).arrayBuffer());
    }
    const land = img.width > img.height, size = land ? [A4[1], A4[0]] : A4;
    const s = Math.min((size[0] - 40) / img.width, (size[1] - 40) / img.height, 1.5);
    const p = doc.addPage(size);
    p.drawImage(img, { x: (size[0] - img.width * s) / 2, y: (size[1] - img.height * s) / 2, width: img.width * s, height: img.height * s });
  }
  return doc.save();
}
async function fromDoc(root) {
  const docs = (await store.all()).filter(f => f.type === 'doc').sort((a, b) => b.updated - a.updated);
  if (!docs.length) { toast('Henüz belge yok'); return; }
  const v = await modal('Belgeden PDF', [{ name: 'id', label: 'Belge', type: 'select', options: docs.map(d => [d.id, d.title]) }], { ok: 'PDF oluştur', text: 'Metin, başlıklar, listeler ve tablolar aktarılır. Birebir sayfa düzeni için belgede “PDF / Yazdır” da kullanabilirsin.' });
  if (!v) return;
  await libs();
  const d = docs.find(x => x.id === v.id);
  const { PDFDocument } = window.PDFLib;
  const doc = await PDFDocument.create(); const f = await fonts(doc);
  const div = document.createElement('div'); div.innerHTML = d.content?.html || '';
  const blocks = [];
  const walk = el => {
    for (const n of el.children) {
      const t = n.tagName, txt = n.textContent.replace(/\s+/g, ' ').trim();
      if (/^H[1-3]$/.test(t)) blocks.push({ text: txt, bold: true, size: { H1: 20, H2: 15, H3: 12.5 }[t], color: '#1f3a68', after: 6 });
      else if (t === 'UL' || t === 'OL') [...n.children].forEach((li, i) => blocks.push({ text: (t === 'OL' ? `${i + 1}. ` : '') + li.textContent.trim(), bullet: t === 'UL', size: 11, indent: 10, after: 2 }));
      else if (t === 'TABLE') [...n.querySelectorAll('tr')].forEach(tr => blocks.push({ text: [...tr.cells].map(c => c.textContent.trim()).join('   |   '), size: 10, bold: tr.querySelector('th') != null, after: 2 }));
      else if (t === 'DIV' && n.classList.contains('pb')) blocks.push({ text: '', size: 1, after: 9999 });
      else if (t === 'DIV' && !n.classList.contains('toc')) walk(n);
      else if (txt) blocks.push({ text: txt, size: 11, italic: t === 'BLOCKQUOTE' });
    }
  };
  walk(div);
  if (!blocks.length) blocks.push({ text: d.title, bold: true, size: 18 });
  layoutText(doc, f, [{ text: d.title, bold: true, size: 22, after: 10 }, ...blocks.map(b => b.after === 9999 ? { ...b, after: 2000 } : b)]);
  openWork(root, await doc.save(), d.title);
}

// ---------- Çalışma (düzenleyici) ----------
async function openWork(root, bytes, name, files) {
  await libs();
  const id = uid();
  const work = { id, name, sources: [], pages: [], anns: [], fields: {} };
  const list = files ? await Promise.all(files.map(f => f.arrayBuffer())) : [bytes];
  for (const b of list) {
    const sid = uid();
    await blobs.put('pdfsrc-' + sid, new Uint8Array(b));
    work.sources.push(sid);
  }
  W = { root, work, docs: {}, pdfjs: {}, zoom: 1, tool: 'select', sel: null, undo: [] };
  for (const sid of work.sources) {
    const pj = await loadPdfjs(sid);
    for (let i = 0; i < pj.numPages; i++) {
      const pg = await pj.getPage(i + 1);
      const vp = pg.getViewport({ scale: 1 });
      work.pages.push({ id: uid(), src: sid, index: i, rot: 0, w: vp.width, h: vp.height });
    }
  }
  await saveWork();
  renderEditor();
}
async function resumeWork(root, id) {
  const work = await blobs.get('pdfwork-' + id);
  if (!work) { toast('Çalışma bulunamadı'); recent.save(recent.all().filter(x => x.id !== id)); renderLanding(root); return; }
  W = { root, work, docs: {}, pdfjs: {}, zoom: 1, tool: 'select', sel: null, undo: [] };
  renderEditor();
}
async function loadPdfjs(sid) {
  if (W.pdfjs[sid]) return W.pdfjs[sid];
  const bytes = await blobs.get('pdfsrc-' + sid);
  W.pdfjs[sid] = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
  return W.pdfjs[sid];
}
let saveT;
async function saveWork() {
  clearTimeout(saveT);
  const w = W.work;
  await blobs.put('pdfwork-' + w.id, JSON.parse(JSON.stringify(w)));
  recent.save([{ id: w.id, name: w.name, pages: w.pages.length, updated: Date.now() }, ...recent.all().filter(x => x.id !== w.id)]);
}
const changed = () => { clearTimeout(saveT); saveT = setTimeout(saveWork, 600); };
const snapshot = () => { W.undo.push(JSON.stringify({ pages: W.work.pages, anns: W.work.anns })); if (W.undo.length > 60) W.undo.shift(); };
const undo = () => { const s = W.undo.pop(); if (!s) return; Object.assign(W.work, JSON.parse(s)); W.sel = null; renderPages(); renderThumbs(); changed(); };

const TOOLS = [['select', '↖', 'Seç / taşı'], ['text', 'T', 'Metin ekle'], ['highlight', '🖍', 'Vurgula'], ['draw', '✎', 'Kalemle çiz'], ['rect', '▭', 'Dikdörtgen'], ['whiteout', '⬜', 'Beyazla kapat (sansür)'], ['sign', '✍', 'İmza'], ['image', '🖼', 'Resim']];

function renderEditor() {
  const root = W.root;
  root.innerHTML = `
    <div class="pdf-ed">
      <header class="pdf-top">
        <button class="icon-btn" data-x="back" title="PDF araçları">←</button>
        <input class="title-input" value="${esc(W.work.name)}" id="pdfName">
        <div class="pdf-tools">${TOOLS.map(([k, i, t]) => `<button data-tool="${k}" title="${t}" class="${k === W.tool ? 'on' : ''}">${i}<span>${t.split(' ')[0]}</span></button>`).join('')}</div>
        <div class="pdf-props"><input type="color" id="pColor" value="#d6336c" title="Renk"><select id="pSize" title="Yazı boyutu">${[8, 10, 12, 14, 18, 24, 32, 48].map(n => `<option ${n === 14 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <span class="spacer"></span>
        <button class="btn small" data-x="more">⋯ Daha fazla</button>
        <button class="btn grad small" data-x="save">⬇ PDF indir</button>
      </header>
      <div class="pdf-body">
        <aside class="pdf-thumbs" id="pThumbs"></aside>
        <main class="pdf-view" id="pView"></main>
        <aside class="pdf-side" id="pSide" hidden></aside>
      </div>
    </div>`;
  root.querySelector('#pdfName').oninput = e => { W.work.name = e.target.value; changed(); };
  root.querySelector('.pdf-tools').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  root.querySelector('.pdf-top').addEventListener('click', e => {
    const x = e.target.closest('[data-x]')?.dataset.x; if (!x) return;
    if (x === 'back') { saveWork(); W = null; renderLanding(root); }
    if (x === 'save') exportPdf();
    if (x === 'more') popup(e.target.closest('button'), [
      { label: '＋ Boş sayfa ekle', run: addBlankPage },
      { label: '⊕ Başka PDF ekle (birleştir)', run: appendPdf },
      { label: '☰ Form alanlarını doldur', run: showForm },
      { label: '⇩ Metni çıkar → Masa belgesi', run: extractText },
      { label: '⎘ Sayfaları resim olarak indir (PNG)', run: pagesToPng },
      '-',
      { label: '🔍 Yakınlaştır', run: () => zoomBy(0.15) }, { label: '🔎 Uzaklaştır', run: () => zoomBy(-0.15) },
      { label: '↶ Geri al (Ctrl+Z)', run: undo },
    ]);
  });
  root.querySelector('#pThumbs').onclick = e => {
    const a = e.target.closest('[data-pa]'); const t = e.target.closest('.pthumb');
    if (a) { e.stopPropagation(); pageAction(a.dataset.pa, t.dataset.p); return; }
    if (t) root.querySelector(`.pdfpage[data-p="${t.dataset.p}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  let dragP = null;
  root.querySelector('#pThumbs').ondragstart = e => { dragP = e.target.closest('.pthumb')?.dataset.p; };
  root.querySelector('#pThumbs').ondragover = e => e.preventDefault();
  root.querySelector('#pThumbs').ondrop = e => {
    e.preventDefault(); const t = e.target.closest('.pthumb'); if (!t || !dragP || t.dataset.p === dragP) return;
    snapshot(); const P = W.work.pages; const from = P.findIndex(p => p.id === dragP), to = P.findIndex(p => p.id === t.dataset.p);
    const [m] = P.splice(from, 1); P.splice(to, 0, m); renderPages(); renderThumbs(); changed();
  };
  renderPages(); renderThumbs();
}
function setTool(t) {
  if (t === 'sign') return signature();
  if (t === 'image') return pickImage();
  W.tool = t; W.sel = null;
  W.root.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  W.root.querySelector('#pView').dataset.tool = t;
  drawAnns();
}
function zoomBy(d) { W.zoom = Math.max(.4, Math.min(3, W.zoom + d)); renderPages(); }

async function renderPageCanvas(p, canvas, scale) {
  const rot = p.rot % 360;
  if (p.src === 'blank') {
    const w = (rot % 180 ? p.h : p.w) * scale, h = (rot % 180 ? p.w : p.h) * scale;
    canvas.width = w * devicePixelRatio; canvas.height = h * devicePixelRatio; canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const c = canvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); return;
  }
  const pj = await loadPdfjs(p.src); const pg = await pj.getPage(p.index + 1);
  const vp = pg.getViewport({ scale: scale * devicePixelRatio, rotation: (pg.rotate + rot) % 360 });
  canvas.width = vp.width; canvas.height = vp.height; canvas.style.width = vp.width / devicePixelRatio + 'px'; canvas.style.height = vp.height / devicePixelRatio + 'px';
  await pg.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
}
const dispSize = p => (p.rot % 180 ? [p.h, p.w] : [p.w, p.h]);

function renderThumbs() {
  const el = W.root.querySelector('#pThumbs');
  el.innerHTML = W.work.pages.map((p, i) => `<div class="pthumb" data-p="${p.id}" draggable="true"><canvas></canvas><span>${i + 1}</span><div class="pacts"><button data-pa="rot" title="Döndür">⟳</button><button data-pa="dup" title="Çoğalt">⧉</button><button data-pa="del" title="Sil">✕</button></div></div>`).join('');
  el.querySelectorAll('.pthumb').forEach(t => { const p = W.work.pages.find(x => x.id === t.dataset.p); renderPageCanvas(p, t.querySelector('canvas'), 130 / dispSize(p)[0]).catch(() => {}); });
}
function renderPages() {
  const view = W.root.querySelector('#pView');
  const avail = Math.max(320, view.clientWidth - 60);
  view.innerHTML = W.work.pages.map(p => `<div class="pdfpage" data-p="${p.id}"><canvas></canvas><div class="ov"></div></div>`).join('') || '<div class="placeholder">Sayfa yok · “Daha fazla › Boş sayfa ekle”</div>';
  view.dataset.tool = W.tool;
  for (const p of W.work.pages) {
    const [dw] = dispSize(p);
    p._scale = Math.min(1.6, avail / dw) * W.zoom;
    const node = view.querySelector(`.pdfpage[data-p="${p.id}"]`);
    renderPageCanvas(p, node.querySelector('canvas'), p._scale).catch(e => console.warn(e));
    const [w, h] = dispSize(p); node.style.width = w * p._scale + 'px'; node.style.height = h * p._scale + 'px';
    bindOverlay(node.querySelector('.ov'), p);
  }
  drawAnns();
}

// ----- Ek açıklamalar (koordinatlar: sayfanın görünen hâlinde, ölçek 1) -----
function drawAnns() {
  for (const node of W.root.querySelectorAll('.pdfpage')) {
    const p = W.work.pages.find(x => x.id === node.dataset.p); const s = p._scale; const ov = node.querySelector('.ov');
    ov.innerHTML = W.work.anns.filter(a => a.page === p.id).map(a => {
      const st = `left:${a.x * s}px;top:${a.y * s}px;width:${a.w * s}px;height:${a.h * s}px`;
      const sel = W.sel === a.id ? ' sel' : '';
      if (a.type === 'text') return `<div class="ann text${sel}" data-a="${a.id}" style="${st};font-size:${a.size * s}px;color:${a.color};font-weight:${a.bold ? 700 : 400}">${esc(a.text).replace(/\n/g, '<br>')}<i class="h"></i></div>`;
      if (a.type === 'draw') return `<svg class="ann draw${sel}" data-a="${a.id}" style="${st}" viewBox="0 0 ${a.w} ${a.h}" preserveAspectRatio="none"><polyline points="${a.points.map(([x, y]) => `${x - a.x},${y - a.y}`).join(' ')}" fill="none" stroke="${a.color}" stroke-width="${a.stroke || 2}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
      if (a.type === 'image') return `<div class="ann img${sel}" data-a="${a.id}" style="${st}"><img src="${a.src}" alt=""><i class="h"></i></div>`;
      const bg = a.type === 'highlight' ? `${a.color}59` : a.type === 'whiteout' ? '#fff' : 'transparent';
      return `<div class="ann box ${a.type}${sel}" data-a="${a.id}" style="${st};background:${bg};${a.type === 'rect' ? `border:${Math.max(1, 2 * s)}px solid ${a.color}` : ''}"><i class="h"></i></div>`;
    }).join('');
  }
}
function bindOverlay(ov, p) {
  let act = null;
  const pt = e => { const r = ov.getBoundingClientRect(); return [(e.clientX - r.left) / p._scale, (e.clientY - r.top) / p._scale]; };
  ov.onpointerdown = e => {
    const color = W.root.querySelector('#pColor').value, size = +W.root.querySelector('#pSize').value;
    const [x, y] = pt(e);
    const hit = e.target.closest('.ann');
    if (W.tool === 'select') {
      if (!hit) { W.sel = null; drawAnns(); return; }
      const a = W.work.anns.find(z => z.id === hit.dataset.a); W.sel = a.id; drawAnns();
      if (hit.classList.contains('editing')) return;
      e.preventDefault(); snapshot();
      act = { mode: e.target.classList.contains('h') ? 'resize' : 'move', a, x, y, ox: a.x, oy: a.y, ow: a.w, oh: a.h, pts: a.points?.map(q => [...q]) };
    } else if (W.tool === 'text') {
      e.preventDefault(); snapshot();
      const a = { id: uid(), page: p.id, type: 'text', x, y: y - size * .7, w: 220, h: size * 1.5, text: 'Metin', size, color, bold: false };
      W.work.anns.push(a); W.sel = a.id; setTool('select'); drawAnns(); editText(a); changed(); return;
    } else {
      e.preventDefault(); snapshot();
      const a = W.tool === 'draw' ? { id: uid(), page: p.id, type: 'draw', x, y, w: 1, h: 1, points: [[x, y]], color, stroke: 2.5 } : { id: uid(), page: p.id, type: W.tool, x, y, w: 1, h: 1, color };
      W.work.anns.push(a); act = { mode: 'create', a, x, y };
    }
    ov.setPointerCapture(e.pointerId);
  };
  ov.onpointermove = e => {
    if (!act) return;
    const [x, y] = pt(e), a = act.a;
    if (act.mode === 'move') { const dx = x - act.x, dy = y - act.y; a.x = act.ox + dx; a.y = act.oy + dy; if (a.points) a.points = act.pts.map(([px, py]) => [px + dx, py + dy]); }
    else if (act.mode === 'resize') { a.w = Math.max(10, act.ow + x - act.x); a.h = Math.max(8, act.oh + y - act.y); if (a.type === 'image') a.h = a.w * act.oh / act.ow; }
    else if (a.type === 'draw') { a.points.push([x, y]); const xs = a.points.map(q => q[0]), ys = a.points.map(q => q[1]); a.x = Math.min(...xs); a.y = Math.min(...ys); a.w = Math.max(1, Math.max(...xs) - a.x); a.h = Math.max(1, Math.max(...ys) - a.y); }
    else { a.x = Math.min(x, act.x); a.y = Math.min(y, act.y); a.w = Math.abs(x - act.x); a.h = Math.abs(y - act.y); }
    drawAnns();
  };
  ov.onpointerup = () => {
    if (!act) return;
    const a = act.a;
    if (act.mode === 'create' && a.type !== 'draw' && (a.w < 4 || a.h < 4)) W.work.anns = W.work.anns.filter(z => z !== a);
    act = null; drawAnns(); changed();
  };
  ov.ondblclick = e => { const hit = e.target.closest('.ann.text'); if (hit) editText(W.work.anns.find(z => z.id === hit.dataset.a)); };
}
function editText(a) {
  const node = W.root.querySelector(`.ann[data-a="${a.id}"]`); if (!node) return;
  node.classList.add('editing'); node.querySelector('.h')?.remove();
  node.contentEditable = 'plaintext-only'; node.focus(); getSelection().selectAllChildren(node);
  node.onblur = () => { const sc = W.work.pages.find(p => p.id === a.page)._scale; a.text = node.innerText.replace(/\n$/, '') || ' '; a.w = Math.max(a.w, node.scrollWidth / sc); a.h = node.scrollHeight / sc; node.onblur = null; setTimeout(() => { drawAnns(); changed(); }, 0); };
  node.onkeydown = e => { if (e.key === 'Escape') node.blur(); e.stopPropagation(); };
}
function placeImage(src, w0, h0, type) {
  const view = W.root.querySelector('#pView');
  const vis = [...view.querySelectorAll('.pdfpage')].find(n => n.getBoundingClientRect().bottom > view.getBoundingClientRect().top + 120) || view.querySelector('.pdfpage');
  if (!vis) return;
  const p = W.work.pages.find(x => x.id === vis.dataset.p); const [pw, ph] = dispSize(p);
  const s = Math.min(1, (pw * .4) / w0, (ph * .3) / h0);
  snapshot();
  const a = { id: uid(), page: p.id, type: 'image', src, x: (pw - w0 * s) / 2, y: (ph - h0 * s) / 2, w: w0 * s, h: h0 * s, sig: type === 'sign' };
  W.work.anns.push(a); W.sel = a.id; setTool('select'); drawAnns(); changed();
  toast('Sürükleyerek yerleştir, köşeden boyutlandır');
}
function pickImage() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg';
  i.onchange = async () => { const f = i.files[0]; if (!f) return; const src = await readAsDataURL(f); const im = new Image(); im.onload = () => placeImage(src, im.width, im.height, 'image'); im.src = src; };
  i.click();
}
function signature() {
  const d = document.createElement('dialog'); d.className = 'mdl sigpad';
  d.innerHTML = `<h3>İmzanı çiz</h3><p class="sub">Fare ya da parmağınla aşağıya imza at.</p><canvas width="600" height="220"></canvas><footer><select id="sigC"><option value="#111827">Siyah</option><option value="#1d4ed8">Mavi</option></select><button class="btn ghost" data-s="clr">Temizle</button><span class="spacer"></span><button class="btn ghost" data-s="x">Vazgeç</button><button class="btn grad" data-s="ok">Ekle</button></footer>`;
  document.body.appendChild(d); d.showModal();
  const c = d.querySelector('canvas'), g = c.getContext('2d'); g.lineWidth = 3; g.lineCap = g.lineJoin = 'round';
  let drawing = false, any = false;
  const P = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { drawing = true; any = true; g.strokeStyle = d.querySelector('#sigC').value; g.beginPath(); g.moveTo(...P(e)); c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (drawing) { g.lineTo(...P(e)); g.stroke(); } };
  c.onpointerup = () => { drawing = false; };
  d.onclick = e => {
    const s = e.target.closest('[data-s]')?.dataset.s;
    if (s === 'clr') { g.clearRect(0, 0, c.width, c.height); any = false; }
    if (s === 'x') { d.close(); d.remove(); }
    if (s === 'ok') {
      if (!any) { toast('Önce imza at'); return; }
      // boş kenarları kırp
      const img = g.getImageData(0, 0, c.width, c.height).data; let x1 = c.width, y1 = c.height, x2 = 0, y2 = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (img[(y * c.width + x) * 4 + 3]) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
      const cc = document.createElement('canvas'); cc.width = x2 - x1 + 12; cc.height = y2 - y1 + 12; cc.getContext('2d').drawImage(c, x1 - 6, y1 - 6, cc.width, cc.height, 0, 0, cc.width, cc.height);
      d.close(); d.remove(); placeImage(cc.toDataURL('image/png'), cc.width / 2, cc.height / 2, 'sign');
    }
  };
}

// ----- Sayfa işlemleri -----
function pageAction(kind, pid) {
  const P = W.work.pages, i = P.findIndex(p => p.id === pid);
  snapshot();
  if (kind === 'rot') {
    const [, hOld] = dispSize(P[i]);
    P[i].rot = (P[i].rot + 90) % 360;
    // Ek açıklamaları sayfayla birlikte 90° saat yönünde döndür
    for (const a of W.work.anns.filter(z => z.page === pid)) {
      const nx = hOld - (a.y + a.h), ny = a.x;
      if (a.points) a.points = a.points.map(([x, y]) => [hOld - y, x]);
      if (a.type === 'text') { a.x = hOld - a.y - a.h; a.y = a.x === nx ? ny : ny; }
      else { [a.w, a.h] = [a.h, a.w]; a.x = nx; a.y = ny; }
    }
  }
  if (kind === 'dup') { const c = { ...P[i], id: uid() }; P.splice(i + 1, 0, c); W.work.anns.filter(a => a.page === pid).forEach(a => W.work.anns.push({ ...structuredClone(a), id: uid(), page: c.id })); }
  if (kind === 'del') { if (P.length === 1) { toast('Son sayfa silinemez'); W.undo.pop(); return; } P.splice(i, 1); W.work.anns = W.work.anns.filter(a => a.page !== pid); toast('Sayfa silindi · Ctrl+Z ile geri al'); }
  renderPages(); renderThumbs(); changed();
}
function addBlankPage() { snapshot(); const last = W.work.pages.at(-1); W.work.pages.push({ id: uid(), src: 'blank', index: 0, rot: 0, w: last?.w || A4[0], h: last?.h || A4[1] }); renderPages(); renderThumbs(); changed(); }
function appendPdf() {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf'; i.multiple = true;
  i.onchange = async () => {
    snapshot();
    for (const f of i.files) {
      const sid = uid(); await blobs.put('pdfsrc-' + sid, new Uint8Array(await f.arrayBuffer())); W.work.sources.push(sid);
      const pj = await loadPdfjs(sid);
      for (let k = 0; k < pj.numPages; k++) { const vp = (await pj.getPage(k + 1)).getViewport({ scale: 1 }); W.work.pages.push({ id: uid(), src: sid, index: k, rot: 0, w: vp.width, h: vp.height }); }
    }
    renderPages(); renderThumbs(); changed(); toast('PDF eklendi');
  };
  i.click();
}

// ----- Form alanları -----
async function showForm() {
  const side = W.root.querySelector('#pSide'); side.hidden = false;
  const { PDFDocument } = window.PDFLib;
  const rows = [];
  for (const sid of W.work.sources) {
    try {
      const doc = await PDFDocument.load(await blobs.get('pdfsrc-' + sid), { ignoreEncryption: true });
      for (const f of doc.getForm().getFields()) {
        const L = window.PDFLib;
        const n = f.getName(), key = sid + '|' + n, cur = W.work.fields[key];
        const t = f instanceof L.PDFTextField ? 'PDFTextField' : f instanceof L.PDFCheckBox ? 'PDFCheckBox' : f instanceof L.PDFDropdown ? 'PDFDropdown' : f instanceof L.PDFRadioGroup ? 'PDFRadioGroup' : f instanceof L.PDFOptionList ? 'PDFDropdown' : '';
        if (t === 'PDFTextField') rows.push(`<label>${esc(n)}<input data-f="${esc(key)}" value="${esc(cur ?? f.getText() ?? '')}"></label>`);
        else if (t === 'PDFCheckBox') rows.push(`<label class="chk"><input type="checkbox" data-f="${esc(key)}" ${(cur ?? f.isChecked()) ? 'checked' : ''}> ${esc(n)}</label>`);
        else if (t === 'PDFDropdown' || t === 'PDFRadioGroup') { const opts = f.getOptions(); const v = cur ?? (t === 'PDFDropdown' ? f.getSelected()[0] : f.getSelected()); rows.push(`<label>${esc(n)}<select data-f="${esc(key)}"><option></option>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`); }
      }
    } catch (e) { console.warn(e); }
  }
  side.innerHTML = `<div class="side-head"><b>Form alanları</b><button class="icon-btn" data-c>✕</button></div>${rows.length ? `<p class="sub">Değerler indirirken PDF'e yazılır.</p><div class="ffields">${rows.join('')}</div>` : '<p class="sub">Bu PDF\'te doldurulabilir form alanı yok. Metin aracıyla (T) istediğin yere yazabilirsin.</p>'}`;
  side.querySelector('[data-c]').onclick = () => { side.hidden = true; };
  side.oninput = e => { const k = e.target.dataset.f; if (k) { W.work.fields[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; changed(); } };
}

// ----- Metin çıkarma / resim -----
async function extractText() {
  const parts = [];
  for (const p of W.work.pages) {
    if (p.src === 'blank') continue;
    const pg = await (await loadPdfjs(p.src)).getPage(p.index + 1);
    const tc = await pg.getTextContent();
    let lastY = null, line = '', lines = [];
    for (const it of tc.items) { const y = Math.round(it.transform[5]); if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line.trim()); line = ''; } line += it.str + (it.hasEOL ? '' : ''); lastY = y; }
    lines.push(line.trim());
    parts.push(lines.filter(Boolean).map(l => `<p>${esc(l)}</p>`).join(''));
  }
  const html = parts.filter(Boolean).join('<div class="pb" contenteditable="false"></div>');
  if (!html) { toast('Metin bulunamadı (taranmış PDF olabilir)'); return; }
  if (ctxApp.createDoc) { ctxApp.createDoc(W.work.name, html); toast('Metin yeni bir belgeye aktarıldı'); }
}
async function pagesToPng() {
  for (const [i, p] of W.work.pages.entries()) {
    const c = document.createElement('canvas'); await renderPageCanvas(p, c, 2);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    download(`${W.work.name}-sayfa-${i + 1}.png`, blob);
  }
}

// ----- Dışa aktarma -----
async function exportPdf() {
  const btn = W.root.querySelector('[data-x=save]'); btn.disabled = true; btn.textContent = 'Hazırlanıyor…';
  try {
    const { PDFDocument, degrees, rgb } = window.PDFLib;
    const out = await PDFDocument.create(); const f = await fonts(out);
    const srcDocs = {};
    for (const sid of W.work.sources) {
      const d = await PDFDocument.load(await blobs.get('pdfsrc-' + sid), { ignoreEncryption: true });
      const vals = Object.entries(W.work.fields).filter(([k]) => k.startsWith(sid + '|'));
      if (vals.length) {
        const form = d.getForm();
        for (const [k, v] of vals) { const n = k.slice(sid.length + 1); try { const fld = form.getField(n); const L = window.PDFLib; const t = fld instanceof L.PDFTextField ? 'PDFTextField' : fld instanceof L.PDFCheckBox ? 'PDFCheckBox' : ''; if (t === 'PDFTextField') fld.setText(String(v)); else if (t === 'PDFCheckBox') v ? fld.check() : fld.uncheck(); else if (v) fld.select(String(v)); } catch {} }
        try { form.updateFieldAppearances((await fonts(d)).reg); } catch (e) { console.warn(e); }
        form.flatten();
      }
      srcDocs[sid] = d;
    }
    for (const p of W.work.pages) {
      let page;
      if (p.src === 'blank') page = out.addPage([p.w, p.h]);
      else { [page] = await out.copyPages(srcDocs[p.src], [p.index]); out.addPage(page); }
      const baseRot = page.getRotation().angle || 0;
      const rot = (baseRot + p.rot) % 360;
      page.setRotation(degrees(rot));
      // görünen koordinatı PDF koordinatına çevir
      const { width: pw, height: ph } = page.getSize();
      const toPdf = (x, y) => {
        switch (rot) { case 90: return [y, x]; case 180: return [pw - x, y]; case 270: return [pw - y, ph - x]; default: return [x, ph - y]; }
      };
      const box = a => { const [x1, y1] = toPdf(a.x, a.y), [x2, y2] = toPdf(a.x + a.w, a.y + a.h); return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }; };
      for (const a of W.work.anns.filter(z => z.page === p.id)) {
        if (a.type === 'highlight') page.drawRectangle({ ...box(a), color: hexRgb(a.color), opacity: .35 });
        else if (a.type === 'whiteout') page.drawRectangle({ ...box(a), color: rgb(1, 1, 1) });
        else if (a.type === 'rect') page.drawRectangle({ ...box(a), borderColor: hexRgb(a.color), borderWidth: 2 });
        else if (a.type === 'draw') for (let i = 1; i < a.points.length; i++) { const [x1, y1] = toPdf(...a.points[i - 1]), [x2, y2] = toPdf(...a.points[i]); page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: a.stroke || 2, color: hexRgb(a.color), lineCap: 1 }); }
        else if (a.type === 'image') { const img = a.src.startsWith('data:image/png') ? await out.embedPng(a.src) : await out.embedJpg(a.src); const b = box(a); page.drawImage(img, { ...b, rotate: degrees(rot), ...(rot === 90 ? { x: b.x + b.width } : rot === 180 ? { x: b.x + b.width, y: b.y + b.height } : rot === 270 ? { y: b.y + b.height } : {}) }); }
        else if (a.type === 'text') {
          a.text.split('\n').forEach((ln, i) => {
            const [x, y] = toPdf(a.x + 2, a.y + a.size * (i + 1) * 1.18 - a.size * .18);
            page.drawText(ln, { x, y, size: a.size, font: a.bold ? f.bold : f.reg, color: hexRgb(a.color), rotate: degrees(rot) });
          });
        }
      }
    }
    out.setTitle(W.work.name); out.setProducer('Masa Ofis'); out.setCreator('Masa Ofis');
    const bytes = await out.save();
    download((W.work.name || 'belge') + '.pdf', new Blob([bytes], { type: 'application/pdf' }));
    toast('PDF indirildi');
  } catch (e) { console.error(e); toast('PDF oluşturulamadı: ' + e.message); }
  finally { btn.disabled = false; btn.textContent = '⬇ PDF indir'; }
}

document.addEventListener('keydown', e => {
  if (!W || W.root.hidden || !W.root.querySelector('.pdf-ed')) return;
  if (e.target.closest?.('input,textarea,select,[contenteditable="plaintext-only"]')) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && W.sel) { e.preventDefault(); snapshot(); W.work.anns = W.work.anns.filter(a => a.id !== W.sel); W.sel = null; drawAnns(); changed(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  const map = { v: 'select', t: 'text', h: 'highlight', p: 'draw', r: 'rect' };
  if (!e.ctrlKey && !e.metaKey && map[e.key]) setTool(map[e.key]);
});
