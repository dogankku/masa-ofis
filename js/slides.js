// Sunum modülü (PowerPoint muadili)
import { morph as morphImpl, exportVideo } from './slides-extra.js';
import { button, select, color, fileButton, action, ribbon, group, modal, popup } from './ui.js';
import { uid, readAsDataURL, loadScript, LIBS, toast, esc } from './store.js';

const W = 960, H = 540;
const THEMES = {
  klasik: { name: 'Klasik', bg: '#ffffff', title: '#1d2433', text: '#3b4252', accent: '#2b5cab', font: 'Calibri, Carlito, sans-serif' },
  gece: { name: 'Gece', bg: '#14213d', title: '#ffffff', text: '#d9e2f2', accent: '#fca311', font: '"Segoe UI", sans-serif' },
  aurora: { name: 'Aurora', bg: 'linear-gradient(135deg,#1e1b4b 0%,#581c87 55%,#9d174d 100%)', title: '#ffffff', text: '#e9e3ff', accent: '#f472b6', font: 'Geist, "Segoe UI", sans-serif' },
  okyanus: { name: 'Okyanus', bg: 'linear-gradient(160deg,#0f766e 0%,#0e7490 50%,#1e3a8a 100%)', title: '#ffffff', text: '#e0f2fe', accent: '#fde047', font: '"Segoe UI", sans-serif' },
  orman: { name: 'Orman', bg: '#f1f5ee', title: '#1f4d2e', text: '#2e3b30', accent: '#1f7a4d', font: 'Georgia, serif' },
  kum: { name: 'Kum', bg: '#f6efe3', title: '#5a3e1b', text: '#4a3a2a', accent: '#c2551f', font: 'Georgia, serif' },
  minimal: { name: 'Minimal', bg: '#0b0b0c', title: '#fafafa', text: '#a1a1aa', accent: '#22d3ee', font: 'Geist, Arial, sans-serif' },
};
const LAYOUTS = { title: 'Başlık slaytı', content: 'Başlık ve içerik', two: 'İki içerik', section: 'Bölüm başlığı', imgtext: 'Resim ve metin', quote: 'Alıntı', compare: 'Karşılaştırma', blank: 'Boş' };
const TRANSITIONS = { none: 'Yok', fade: 'Solma', slide: 'Kaydırma', zoom: 'Yakınlaştırma', flip: 'Çevirme', cover: 'Örtme', morph: 'Morph (biçim değiştir)' };
const ANIMS = { none: 'Yok', fade: 'Belirme', up: 'Aşağıdan uç', left: 'Soldan uç', zoom: 'Büyüme', bounce: 'Sekme' };
const SHAPES = { rect: 'Dikdörtgen', round: 'Yuvarlak köşe', ellipse: 'Elips', triangle: 'Üçgen', arrow: 'Ok', star: 'Yıldız', diamond: 'Eşkenar dörtgen', line: 'Çizgi' };
const CLIP = {
  triangle: 'polygon(50% 0,100% 100%,0 100%)', arrow: 'polygon(0 30%,65% 30%,65% 0,100% 50%,65% 100%,65% 70%,0 70%)',
  star: 'polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)', diamond: 'polygon(50% 0,100% 50%,50% 100%,0 50%)',
};

function T(id, x, y, w, h, html, size, color, extra = {}) { return { id: uid(), type: 'text', x, y, w, h, html, size, color, align: 'left', ...extra }; }
function makeSlide(kind, th) {
  const t = THEMES[th] || THEMES.klasik, f = { font: t.font };
  const s = { id: uid(), bg: t.bg, trans: 'fade', notes: '', els: [] };
  const title = (y = 40, txt = 'Başlık') => T(0, 60, y, 840, 80, txt, 40, t.title, { bold: true, ...f });
  const bar = (y = 122) => ({ id: uid(), type: 'shape', shape: 'rect', x: 60, y, w: 110, h: 6, fill: t.accent });
  const list = (x, y, w, h, items) => T(0, x, y, w, h, `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`, 24, t.text, f);
  switch (kind) {
    case 'title': s.els = [T(0, 80, 170, 800, 110, 'Sunum başlığı', 56, t.title, { bold: true, align: 'center', ...f }), { id: uid(), type: 'shape', shape: 'rect', x: 430, y: 292, w: 100, h: 5, fill: t.accent }, T(0, 180, 315, 600, 60, 'Alt başlık · Ad Soyad', 24, t.text, { align: 'center', ...f })]; break;
    case 'content': s.els = [title(), bar(), list(60, 150, 840, 340, ['Birinci madde', 'İkinci madde', 'Üçüncü madde'])]; break;
    case 'two': s.els = [title(), bar(), list(60, 150, 400, 340, ['Sol sütun', 'Madde']), list(500, 150, 400, 340, ['Sağ sütun', 'Madde'])]; break;
    case 'section': s.els = [{ id: uid(), type: 'shape', shape: 'rect', x: 60, y: 200, w: 8, h: 140, fill: t.accent }, T(0, 90, 200, 780, 90, 'Bölüm başlığı', 52, t.title, { bold: true, ...f }), T(0, 90, 290, 780, 50, 'Kısa açıklama', 22, t.text, f)]; break;
    case 'imgtext': s.els = [{ id: uid(), type: 'shape', shape: 'round', x: 60, y: 60, w: 400, h: 420, fill: t.accent + '33' }, T(0, 140, 250, 240, 40, '🖼 Resim ekle', 20, t.text, { align: 'center', ...f }), T(0, 500, 80, 400, 80, 'Başlık', 38, t.title, { bold: true, ...f }), list(500, 180, 400, 300, ['Açıklama maddesi', 'Diğer madde'])]; break;
    case 'quote': s.els = [T(0, 100, 120, 760, 80, '“', 120, t.accent, { bold: true, ...f }), T(0, 120, 200, 720, 160, 'Etkili bir alıntı buraya gelir.', 36, t.title, { italic: true, align: 'center', ...f }), T(0, 120, 380, 720, 40, '— Kaynak', 20, t.text, { align: 'center', ...f })]; break;
    case 'compare': s.els = [title(), bar(), T(0, 60, 150, 400, 50, 'Seçenek A', 28, t.accent, { bold: true, ...f }), list(60, 200, 400, 280, ['Artı', 'Eksi']), T(0, 500, 150, 400, 50, 'Seçenek B', 28, t.accent, { bold: true, ...f }), list(500, 200, 400, 280, ['Artı', 'Eksi'])]; break;
  }
  return s;
}

export function Slides(ctx) {
  const { toolbar: tb, body, actions, status, file } = ctx;
  const data = file.content?.slides ? structuredClone(file.content) : { theme: 'klasik', slides: [makeSlide('title', 'klasik'), makeSlide('content', 'klasik')] };
  data.slides.forEach(s => { s.trans ??= 'none'; s.notes ??= ''; });
  data.master ??= { els: [], footer: '', date: false, num: false, skipFirst: true };
  let cur = 0, selId = null, masterMode = false;
  const undo = [], redo = [];

  body.innerHTML = `<div class="slides-layout"><div class="thumbs"></div><div class="stage-col"><div class="stage-wrap"><div class="stage"></div></div><textarea class="notes" placeholder="Konuşmacı notları — sunum sırasında N tuşuyla görünür"></textarea></div></div>`;
  const thumbs = body.querySelector('.thumbs'), stageWrap = body.querySelector('.stage-wrap'), stage = body.querySelector('.stage'), notes = body.querySelector('.notes');
  const masterView = { get els() { return data.master.els; }, set els(v) { data.master.els = v; }, get bg() { return data.slides[cur].bg; }, set bg(v) {}, trans: 'none', notes: '', hidden: false };
  const slide = () => masterMode ? masterView : data.slides[cur];
  // Asıl slayt: her slaytta görünen öğeler + alt bilgi, tarih, slayt numarası
  function masterEls(s) {
    const i = data.slides.indexOf(s), m = data.master;
    if (s.noMaster || i < 0 || (m.skipFirst && i === 0)) return [];
    return [...m.els.map(e => ({ ...e, anim: undefined })), ...footerEls(i)];
  }
  function footerEls(i) {
    const m = data.master, col = theme().text, out = [];
    const F = (id, x, w, align, html) => ({ id, type: 'text', x, y: 498, w, h: 30, size: 14, color: col, align, html, opacity: .75 });
    if (m.footer) out.push(F('m-foot', 40, 420, 'left', esc(m.footer)));
    if (m.date) out.push(F('m-date', 380, 200, 'center', new Date().toLocaleDateString('tr-TR')));
    if (m.num) out.push(F('m-num', 800, 120, 'right', String(i + 1)));
    return out;
  }
  const masterLayer = s => { const els = masterEls(s); return els.length ? `<div class="mlayer">${els.map(e => elHTML(e, true)).join('')}</div>` : ''; };
  const selEl = () => slide().els.find(e => e.id === selId);
  const theme = () => THEMES[data.theme] || THEMES.klasik;

  function snapshot() { undo.push(JSON.stringify(data)); if (undo.length > 80) undo.shift(); redo.length = 0; }
  function restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(data));
    Object.assign(data, JSON.parse(from.pop()));
    cur = Math.min(cur, data.slides.length - 1); selId = null;
    render(); ctx.changed();
  }
  const changed = () => { renderThumbs(); ctx.changed(); };

  // ----- Çizim -----
  function elHTML(el, present = false) {
    const base = `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;${el.rot ? `transform:rotate(${el.rot}deg);` : ''}${el.opacity != null && el.opacity < 1 ? `opacity:${el.opacity};` : ''}${el.shadow ? 'filter:drop-shadow(0 10px 18px rgba(0,0,0,.35));' : ''}`;
    const anim = present && el.anim && el.anim !== 'none' ? ` data-anim="${el.anim}"` : '';
    const h = present ? '' : '<span class="handle"></span>';
    if (el.type === 'text') return `<div class="el text" data-id="${el.id}"${anim} style="${base}font-size:${el.size}px;color:${el.color};text-align:${el.align || 'left'};font-weight:${el.bold ? 700 : 400};font-style:${el.italic ? 'italic' : 'normal'};text-decoration:${el.underline ? 'underline' : 'none'};font-family:${el.font || 'inherit'};line-height:${el.lh || 1.25}${el.fill ? `;background:${el.fill};border-radius:10px` : ''}">${el.html}${h}</div>`;
    if (el.type === 'image') return `<div class="el" data-id="${el.id}"${anim} style="${base}"><img src="${el.src}" alt="" style="border-radius:${el.radius || 0}px">${h}</div>`;
    if (el.type === 'video') { const yt = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{6,})/.exec(el.src || ''); return `<div class="el vid" data-id="${el.id}"${anim} style="${base}">${yt ? `<iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen style="width:100%;height:100%;border:0;${present ? '' : 'pointer-events:none'}"></iframe>` : `<video src="${el.src}" ${present ? 'controls' : 'muted'} preload="metadata" style="width:100%;height:100%;object-fit:contain;background:#000;${present ? '' : 'pointer-events:none'}"></video>`}${present ? '' : '<span class="vtag">▶ Video</span>'}${h}</div>`; }
    if (el.type === 'table') return `<div class="el text tbl" data-id="${el.id}"${anim} style="${base}font-size:${el.size || 18}px;color:${el.color};font-family:${el.font || 'inherit'}">${el.html}${h}</div>`;
    if (el.shape === 'line') return `<div class="el" data-id="${el.id}"${anim} style="${base}"><div style="position:absolute;left:0;right:0;top:50%;height:${el.stroke || 4}px;margin-top:-${(el.stroke || 4) / 2}px;background:${el.fill};border-radius:4px"></div>${h}</div>`;
    const radius = el.shape === 'ellipse' ? '50%' : el.shape === 'round' ? '18px' : '0';
    return `<div class="el" data-id="${el.id}"${anim} style="${base}"><div style="position:absolute;inset:0;background:${el.fill};border-radius:${radius};${CLIP[el.shape] ? `clip-path:${CLIP[el.shape]}` : ''}"></div>${h}</div>`;
  }
  const morph = (st, a, b, done) => morphImpl(st, a, b, e => elHTML(e, true), done);
  const slideHTML = (s, present) => masterLayer(s) + s.els.map(e => elHTML(e, present)).join('');

  function renderStage() {
    stage.style.background = slide().bg;
    stage.classList.toggle('mastering', masterMode);
    stage.innerHTML = masterMode
      ? `<div class="ghost">${data.slides[cur].els.map(e => elHTML(e, true)).join('')}</div><div class="mlayer">${footerEls(cur).map(e => elHTML(e, true)).join('')}</div>${data.master.els.map(e => elHTML(e)).join('')}<div class="mbanner">Asıl slayt · buraya eklediğin öğeler tüm slaytlarda görünür</div>`
      : slideHTML(slide());
    if (selId) stage.querySelector(`[data-id="${selId}"]`)?.classList.add('sel');
    if (document.activeElement !== notes) notes.value = slide().notes || '';
    syncControls();
    fit();
  }
  function renderThumbs() {
    const scale = 160 / W;
    thumbs.innerHTML = data.slides.map((s, i) => `
      <div class="thumb ${i === cur ? 'active' : ''}" data-i="${i}" draggable="true" style="height:${H * scale}px">
        <span class="n">${i + 1}${s.trans && s.trans !== 'none' ? ' ✦' : ''}</span>
        <div class="mini" style="transform:scale(${scale});background:${s.bg};position:relative">${slideHTML(s, false)}</div>
      </div>`).join('');
    const anims = slide().els.filter(e => e.anim && e.anim !== 'none').length;
    status.innerHTML = `<span>Slayt <b>${cur + 1}</b> / ${data.slides.length}</span><span>Geçiş: ${TRANSITIONS[slide().trans] || 'Yok'}</span>${anims ? `<span>✦ ${anims} animasyon</span>` : ''}${slide().notes ? '<span>📝 Not var</span>' : ''}<span>Çift tık: düzenle · Sürükle: taşı · Köşe: boyut · Del: sil · F5: sun</span>`;
  }
  function render() { renderStage(); renderThumbs(); }
  function fit() {
    const s = Math.min((stageWrap.clientWidth - 48) / W, (stageWrap.clientHeight - 32) / H, 1.4);
    stage.style.transform = `scale(${Math.max(0.2, s)})`;
  }
  const ro = new ResizeObserver(fit); ro.observe(stageWrap);
  notes.addEventListener('input', () => { slide().notes = notes.value; ctx.changed(); });

  // ----- Küçük resimler -----
  thumbs.addEventListener('click', e => { const t = e.target.closest('.thumb'); if (t) { stopEditing(); cur = +t.dataset.i; selId = null; render(); } });
  thumbs.addEventListener('contextmenu', e => {
    const t = e.target.closest('.thumb'); if (!t) return; e.preventDefault(); cur = +t.dataset.i; render();
    popup(t, [{ label: '＋ Yeni slayt', run: () => layoutMenu(t) }, { label: '⧉ Çoğalt', run: duplicateSlide }, { label: '🙈 Gizle / göster', run: () => { snapshot(); slide().hidden = !slide().hidden; changed(); } }, '-', { label: '🗑 Sil', run: deleteSlide }]);
  });
  let dragFrom = null;
  thumbs.addEventListener('dragstart', e => { dragFrom = +e.target.closest('.thumb').dataset.i; });
  thumbs.addEventListener('dragover', e => e.preventDefault());
  thumbs.addEventListener('drop', e => {
    e.preventDefault();
    const t = e.target.closest('.thumb'); if (!t || dragFrom === null) return;
    const to = +t.dataset.i; if (to === dragFrom) return;
    snapshot();
    const [s] = data.slides.splice(dragFrom, 1); data.slides.splice(to, 0, s);
    cur = to; dragFrom = null; render(); ctx.changed();
  });

  // ----- Öğe seçimi, taşıma, boyutlandırma -----
  let drag = null;
  stage.addEventListener('mousedown', e => {
    const node = e.target.closest('.el');
    if (node?.classList.contains('editing')) return;
    if (!node) { stopEditing(); selId = null; renderStage(); return; }
    e.preventDefault();
    if (selId !== node.dataset.id) { stopEditing(); selId = node.dataset.id; renderStage(); }
    const el = selEl();
    const scale = stage.getBoundingClientRect().width / W;
    drag = { el, node: stage.querySelector(`[data-id="${selId}"]`), resize: e.target.classList.contains('handle'), sx: e.clientX, sy: e.clientY, ox: el.x, oy: el.y, ow: el.w, oh: el.h, scale, moved: false };
  });
  const guides = document.createElement('div'); guides.className = 'guides';
  const onMove = e => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / drag.scale, dy = (e.clientY - drag.sy) / drag.scale;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!drag.moved) { snapshot(); drag.moved = true; stage.appendChild(guides); }
    const snap = v => e.altKey ? v : Math.round(v / 10) * 10;
    if (drag.resize) {
      drag.el.w = Math.max(20, snap(drag.ow + dx));
      drag.el.h = Math.max(10, e.shiftKey && drag.el.type === 'image' ? drag.el.w * drag.oh / drag.ow : snap(drag.oh + dy));
    } else {
      let x = snap(drag.ox + dx), y = snap(drag.oy + dy);
      // Akıllı kılavuz: slayt ortasına yapış
      const cx = x + drag.el.w / 2, cy = y + drag.el.h / 2; let gx = false, gy = false;
      if (Math.abs(cx - W / 2) < 8) { x = W / 2 - drag.el.w / 2; gx = true; }
      if (Math.abs(cy - H / 2) < 8) { y = H / 2 - drag.el.h / 2; gy = true; }
      guides.className = 'guides' + (gx ? ' gx' : '') + (gy ? ' gy' : '');
      drag.el.x = x; drag.el.y = y;
    }
    Object.assign(drag.node.style, { left: drag.el.x + 'px', top: drag.el.y + 'px', width: drag.el.w + 'px', height: drag.el.h + 'px' });
  };
  const onUp = () => { guides.remove(); if (drag?.moved) changed(); drag = null; };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);

  let editNode = null;
  stage.addEventListener('dblclick', e => {
    const node = e.target.closest('.el.text'); if (!node) return;
    snapshot();
    editNode = node;
    node.classList.remove('sel'); node.classList.add('editing');
    node.querySelector('.handle')?.remove();
    node.contentEditable = 'true'; node.focus();
    if (!node.classList.contains('tbl')) document.getSelection().selectAllChildren(node);
  });
  stage.addEventListener('input', () => {
    if (!editNode) return;
    const el = slide().els.find(x => x.id === editNode.dataset.id);
    el.html = editNode.innerHTML; ctx.changed();
  });
  function stopEditing() {
    if (!editNode) return;
    const el = slide().els.find(x => x.id === editNode.dataset.id);
    if (el) el.html = editNode.innerHTML;
    editNode = null; renderThumbs(); renderStage();
  }

  // ----- İşlemler -----
  function addEl(el) { snapshot(); stopEditing(); el.id = uid(); slide().els.push(el); selId = el.id; renderStage(); changed(); }
  function patch(props) { const el = selEl(); if (!el) { toast('Önce bir öğe seçin'); return; } snapshot(); Object.assign(el, props); renderStage(); changed(); }
  function cmdOrPatch(execCmd, val, props) {
    if (editNode) { document.execCommand(execCmd, false, val); editNode.dispatchEvent(new Event('input', { bubbles: true })); }
    else patch(props);
  }
  function newSlide(kind = 'content') { snapshot(); stopEditing(); const s = makeSlide(kind, data.theme); s.trans = slide()?.trans || 'fade'; data.slides.splice(cur + 1, 0, s); cur++; selId = null; render(); ctx.changed(); }
  function layoutMenu(anchorEl) { popup(anchorEl, Object.entries(LAYOUTS).map(([k, l]) => ({ label: l, run: () => newSlide(k) }))); }
  function duplicateSlide() { if (masterMode) return; snapshot(); const copy = structuredClone(slide()); copy.id = uid(); copy.els.forEach(e => { e.mk ||= e.id; e.id = uid(); }); data.slides.splice(cur + 1, 0, copy); cur++; selId = null; render(); ctx.changed(); }
  function deleteSlide() { if (data.slides.length === 1) { toast('Son slayt silinemez'); return; } snapshot(); data.slides.splice(cur, 1); cur = Math.min(cur, data.slides.length - 1); selId = null; render(); ctx.changed(); }
  function deleteEl() { if (!selId) return; snapshot(); slide().els = slide().els.filter(e => e.id !== selId); selId = null; renderStage(); changed(); }
  function duplicateEl() { const el = selEl(); if (!el) return; const c = structuredClone(el); c.x += 20; c.y += 20; addEl(c); }
  function applyTheme(name) {
    snapshot();
    const old = theme(); data.theme = name; const t = theme();
    for (const s of data.slides) {
      if (s.bg === old.bg) s.bg = t.bg;
      for (const el of s.els) {
        if (el.color === old.title) el.color = t.title; else if (el.color === old.text) el.color = t.text; else if (el.color === old.accent) el.color = t.accent;
        if (el.fill === old.accent) el.fill = t.accent; else if (el.fill === old.accent + '33') el.fill = t.accent + '33';
        if (el.font === old.font) el.font = t.font;
      }
    }
    render(); ctx.changed();
  }
  function layer(dir) { const els = slide().els, i = els.findIndex(e => e.id === selId); if (i < 0) return; snapshot(); const [el] = els.splice(i, 1); dir > 0 ? els.push(el) : els.unshift(el); renderStage(); changed(); }
  function alignEl(k) {
    const el = selEl(); if (!el) { toast('Önce bir öğe seçin'); return; }
    const m = { left: { x: 40 }, hcenter: { x: (W - el.w) / 2 }, right: { x: W - el.w - 40 }, top: { y: 30 }, vcenter: { y: (H - el.h) / 2 }, bottom: { y: H - el.h - 30 } };
    patch(m[k]);
  }
  async function insertTable() {
    const v = await modal('Tablo ekle', [{ name: 'r', label: 'Satır', type: 'number', value: 3, min: 1, max: 12 }, { name: 'c', label: 'Sütun', type: 'number', value: 3, min: 1, max: 8 }], { ok: 'Ekle' });
    if (!v) return;
    const r = Math.min(12, Math.max(1, +v.r)), c = Math.min(8, Math.max(1, +v.c)), t = theme();
    const html = `<table style="--acc:${t.accent}"><thead><tr>${Array.from({ length: c }, (_, i) => `<th>Başlık ${i + 1}</th>`).join('')}</tr></thead><tbody>${('<tr>' + '<td>Veri</td>'.repeat(c) + '</tr>').repeat(Math.max(1, r - 1))}</tbody></table>`;
    addEl({ type: 'table', x: 80, y: 140, w: 800, h: Math.min(360, 46 * r), html, size: 18, color: t.text, font: t.font });
  }
  async function setBackground() {
    const v = await modal('Arka plan', [
      { name: 'type', label: 'Tür', type: 'select', options: [['solid', 'Düz renk'], ['grad', 'Degrade']] },
      { name: 'c1', label: 'Renk 1', type: 'color', value: '#1e1b4b' }, { name: 'c2', label: 'Renk 2 (degrade)', type: 'color', value: '#9d174d' },
      { name: 'all', label: 'Tüm slaytlara uygula', type: 'checkbox' },
    ], { ok: 'Uygula' });
    if (!v) return;
    snapshot();
    const bg = v.type === 'grad' ? `linear-gradient(135deg,${v.c1} 0%,${v.c2} 100%)` : v.c1;
    (v.all ? data.slides : [slide()]).forEach(s => s.bg = bg);
    render(); ctx.changed();
  }
  function syncControls() {
    transSel.value = slide().trans || 'none';
    const el = selEl();
    animSel.value = el?.anim || 'none'; animSel.disabled = !el;
  }

  // ----- Klavye -----
  const keyHandler = e => {
    if (document.getElementById('editor').hidden || document.querySelector('.present')) return;
    if (e.target.closest?.('input,select,textarea,[contenteditable="true"]') && e.key !== 'Escape') return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { stopEditing(); selId = null; renderStage(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); deleteEl(); }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); restore(undo, redo); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); restore(redo, undo); }
    else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); selId ? duplicateEl() : duplicateSlide(); }
    else if (mod && e.key.toLowerCase() === 'm') { e.preventDefault(); newSlide('content'); }
    else if (e.key === 'F5') { e.preventDefault(); present(e.shiftKey ? cur : 0); }
    else if (selId && e.key.startsWith('Arrow')) {
      e.preventDefault(); const st = e.shiftKey ? 10 : 1, el = selEl();
      snapshot();
      if (e.key === 'ArrowLeft') el.x -= st; if (e.key === 'ArrowRight') el.x += st;
      if (e.key === 'ArrowUp') el.y -= st; if (e.key === 'ArrowDown') el.y += st;
      renderStage(); changed();
    } else if (!selId && (e.key === 'ArrowDown' || e.key === 'PageDown') && cur < data.slides.length - 1) { cur++; render(); }
    else if (!selId && (e.key === 'ArrowUp' || e.key === 'PageUp') && cur > 0) { cur--; render(); }
  };
  document.addEventListener('keydown', keyHandler);

  // ----- Sunum modu: geçişler, animasyonlar, notlar, süre -----
  function present(start = 0) {
    stopEditing();
    const order = data.slides.map((s, i) => i).filter(i => !data.slides[i].hidden);
    if (!order.length) { toast('Tüm slaytlar gizli'); return; }
    let pos = Math.max(0, order.indexOf(start)); if (pos < 0) pos = 0;
    let step = 0, first = true; const t0 = Date.now();
    const ov = document.createElement('div'); ov.className = 'present';
    ov.innerHTML = `<div class="stage"></div><div class="counter"></div><div class="pnotes" hidden></div><div class="ptools"><button data-p="prev">‹</button><button data-p="next">›</button><button data-p="notes">Notlar (N)</button><button data-p="black">Karart (B)</button><button data-p="x">Çık (Esc)</button></div>`;
    document.body.appendChild(ov);
    const st = ov.querySelector('.stage'), counter = ov.querySelector('.counter'), pn = ov.querySelector('.pnotes');
    const anims = () => [...st.querySelectorAll('[data-anim]')];
    const scale = () => Math.min(innerWidth / W, innerHeight / H);
    const show = (dir = 1) => {
      const s = data.slides[order[pos]];
      st.className = 'stage'; void st.offsetWidth;
      st.style.background = s.bg; st.innerHTML = slideHTML(s, true);
      st.style.setProperty('--sc', scale()); st.style.transform = `scale(${scale()})`;
      const prevS = dir > 0 && pos > 0 ? data.slides[order[pos - 1]] : null;
      if (s.trans === 'morph') { if (prevS && !first) morph(st, prevS, s); }
      else if (s.trans && s.trans !== 'none') st.classList.add('tr-' + s.trans, dir < 0 ? 'back' : 'fwd');
      first = false;
      step = 0;
      const m = Math.floor((Date.now() - t0) / 60000), sec = Math.floor((Date.now() - t0) / 1000) % 60;
      counter.textContent = `${pos + 1} / ${order.length} · ${m}:${String(sec).padStart(2, '0')}`;
      pn.textContent = s.notes || '(Bu slayt için not yok)';
    };
    const next = () => { const a = anims(); if (step < a.length) { a[step].classList.add('in'); step++; return; } if (pos < order.length - 1) { pos++; show(1); } else end(); };
    const prev = () => { if (step > 0) { step--; anims()[step].classList.remove('in'); return; } if (pos > 0) { pos--; show(-1); anims().forEach(a => a.classList.add('in')); step = anims().length; } };
    let ended = false;
    const end = () => { if (ended) return close(); ended = true; st.innerHTML = ''; st.style.background = '#000'; counter.textContent = 'Sunum bitti · çıkmak için tıklayın'; };
    const timer = setInterval(() => { if (!ended) { const m = Math.floor((Date.now() - t0) / 60000), sec = Math.floor((Date.now() - t0) / 1000) % 60; counter.textContent = counter.textContent.replace(/· \d+:\d+$/, `· ${m}:${String(sec).padStart(2, '0')}`); } }, 1000);
    const close = () => { clearInterval(timer); document.removeEventListener('keydown', k, true); removeEventListener('resize', onResize); ov.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
    const k = e => {
      e.stopPropagation(); e.preventDefault();
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n'].includes(e.key) && e.key !== 'n') { ended ? close() : next(); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { ended = false; prev(); }
      else if (e.key.toLowerCase() === 'n') pn.hidden = !pn.hidden;
      else if (e.key.toLowerCase() === 'b') ov.classList.toggle('blackout');
      else if (e.key === 'Home') { pos = 0; show(); } else if (e.key === 'End') { pos = order.length - 1; show(); }
      else if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', k, true);
    ov.addEventListener('click', e => {
      const p = e.target.closest('[data-p]')?.dataset.p;
      if (p === 'prev') return prev(); if (p === 'next') return next(); if (p === 'notes') { pn.hidden = !pn.hidden; return; } if (p === 'black') return ov.classList.toggle('blackout'); if (p === 'x') return close();
      if (e.target.closest('.ptools,.pnotes')) return;
      if (ended) return close();
      e.clientX < innerWidth / 4 ? prev() : next();
    });
    const onResize = () => { st.style.transform = `scale(${scale()})`; };
    addEventListener('resize', onResize);
    ov.requestFullscreen?.().catch(() => {});
    show();
  }

  // ----- PDF (yazdır) -----
  async function exportPdf() {
    stopEditing();
    if ((await import('./store.js')).isNativeApp()) { toast('Android uygulamasında PDF yerine PowerPoint dosyası paylaşılıyor'); return exportPptx(); }
    const box = document.createElement('div'); box.className = 'print-slides';
    box.innerHTML = data.slides.filter(s => !s.hidden).map(s => `<div class="pslide" style="background:${s.bg}">${slideHTML(s, false)}</div>`).join('');
    const ps = document.createElement('style'); ps.textContent = '@media print{@page{size:960px 540px;margin:0}}';
    document.head.appendChild(ps); document.body.appendChild(box); document.body.classList.add('printing-slides');
    setTimeout(() => { window.print(); box.remove(); ps.remove(); document.body.classList.remove('printing-slides'); }, 50);
  }

  // ===== Şerit menü =====
  const R = ribbon(tb, ['Giriş', 'Ekle', 'Tasarım', 'Geçişler', 'Animasyonlar', 'Slayt Gösterisi']);
  let g = group(R['Giriş'], 'Pano');
  button(g, '↶', 'Geri al (Ctrl+Z)', () => restore(undo, redo));
  button(g, '↷', 'Yinele (Ctrl+Y)', () => restore(redo, undo));
  g = group(R['Giriş'], 'Slaytlar');
  button(g, '＋ Yeni slayt', 'Düzen seçerek yeni slayt (Ctrl+M)', e => layoutMenu(e.currentTarget), 'wide-btn');
  button(g, '⧉', 'Slaydı çoğalt', duplicateSlide);
  button(g, '🗑', 'Slaydı sil', deleteSlide);
  g = group(R['Giriş'], 'Yazı tipi');
  const fontS = select(g, 'Yazı tipi', [['', 'Yazı tipi'], ['Geist, sans-serif', 'Geist'], ['Calibri, Carlito, sans-serif', 'Calibri'], ['"Segoe UI", sans-serif', 'Segoe UI'], ['Georgia, serif', 'Georgia'], ['"Times New Roman", serif', 'Times'], ['"Courier New", monospace', 'Courier'], ['Impact, sans-serif', 'Impact']], v => { if (v) cmdOrPatch('fontName', v, { font: v }); fontS.value = ''; });
  select(g, 'Yazı boyutu', [['', 'Boyut'], ...[12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 54, 64, 80, 96].map(n => [n, n])], v => { if (v) patch({ size: +v }); g.querySelectorAll('select')[1].value = ''; });
  button(g, '<b>K</b>', 'Kalın', () => cmdOrPatch('bold', null, { bold: !selEl()?.bold }));
  button(g, '<i>İ</i>', 'İtalik', () => cmdOrPatch('italic', null, { italic: !selEl()?.italic }));
  button(g, '<u>A</u>', 'Altı çizili', () => cmdOrPatch('underline', null, { underline: !selEl()?.underline }));
  color(g, 'Yazı / şekil rengi', '#2b5cab', v => { const el = selEl(); if (editNode) cmdOrPatch('foreColor', v); else if (el?.type === 'shape') patch({ fill: v }); else patch({ color: v }); }, 'A');
  g = group(R['Giriş'], 'Paragraf');
  button(g, '⯇', 'Sola hizala', () => patch({ align: 'left' }));
  button(g, '≡', 'Ortala', () => patch({ align: 'center' }));
  button(g, '⯈', 'Sağa hizala', () => patch({ align: 'right' }));
  button(g, '•≡', 'Madde işaretli liste', () => { if (editNode) cmdOrPatch('insertUnorderedList'); else toast('Önce metni düzenlemek için çift tıklayın'); });
  select(g, 'Satır aralığı', [['', '↕'], ['1', '1,0'], ['1.25', '1,25'], ['1.5', '1,5'], ['2', '2,0']], v => { if (v) patch({ lh: +v }); g.querySelectorAll('select')[0].value = ''; });
  g = group(R['Giriş'], 'Yerleştir');
  button(g, '⬆', 'Öne getir', () => layer(1));
  button(g, '⬇', 'Arkaya gönder', () => layer(-1));
  button(g, '⊞ Hizala', 'Slayta hizala', e => popup(e.currentTarget, [{ label: '⇤ Sola', run: () => alignEl('left') }, { label: '↔ Yatay ortala', run: () => alignEl('hcenter') }, { label: '⇥ Sağa', run: () => alignEl('right') }, '-', { label: '⤒ Üste', run: () => alignEl('top') }, { label: '↕ Dikey ortala', run: () => alignEl('vcenter') }, { label: '⤓ Alta', run: () => alignEl('bottom') }]), 'wide-btn');
  button(g, '◐', 'Saydamlık / gölge', e => popup(e.currentTarget, [{ label: 'Saydamlık %100', run: () => patch({ opacity: 1 }) }, { label: 'Saydamlık %70', run: () => patch({ opacity: .7 }) }, { label: 'Saydamlık %40', run: () => patch({ opacity: .4 }) }, '-', { label: 'Gölge aç/kapat', run: () => patch({ shadow: !selEl()?.shadow }) }, { label: 'Döndür 15°', run: () => patch({ rot: ((selEl()?.rot || 0) + 15) % 360 }) }, { label: 'Döndürmeyi sıfırla', run: () => patch({ rot: 0 }) }]));

  g = group(R['Ekle'], 'Metin');
  button(g, 'T Metin kutusu', 'Metin kutusu ekle', () => addEl(T(0, 280, 220, 400, 80, 'Yeni metin', 28, theme().text, { font: theme().font })), 'wide-btn');
  g = group(R['Ekle'], 'Görseller');
  fileButton(g, '🖼 Resim', 'Resim ekle', 'image/*', async f => {
    const src = await readAsDataURL(f);
    const img = new Image(); img.onload = () => { const s = Math.min(1, 600 / img.width, 400 / img.height); addEl({ type: 'image', src, x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, w: img.width * s, h: img.height * s }); }; img.src = src;
  });
  button(g, '◆ Şekil', 'Şekil ekle', e => popup(e.currentTarget, Object.entries(SHAPES).map(([k, l]) => ({ label: l, run: () => addEl(k === 'line' ? { type: 'shape', shape: 'line', x: 300, y: 260, w: 360, h: 20, fill: theme().accent, stroke: 4 } : { type: 'shape', shape: k, x: 380, y: 200, w: 200, h: 140, fill: theme().accent }) }))), 'wide-btn');
  button(g, '▦ Tablo', 'Tablo ekle', insertTable, 'wide-btn');
  g = group(R['Ekle'], 'Medya');
  button(g, '🎬 Video', 'Video dosyası ya da YouTube bağlantısı ekle', e => popup(e.currentTarget, [
    { label: '📁 Bilgisayardan video', run: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/mp4,video/webm'; i.onchange = async () => { const f = i.files[0]; if (!f) return; if (f.size > 25 * 1048576) { toast('Video en fazla 25 MB olabilir'); return; } addEl({ type: 'video', src: await readAsDataURL(f), x: 160, y: 90, w: 640, h: 360 }); }; i.click(); } },
    { label: '▶ YouTube bağlantısı', run: async () => { const v = await modal('YouTube videosu', [{ name: 'u', label: 'Video bağlantısı', placeholder: 'https://www.youtube.com/watch?v=…' }], { ok: 'Ekle' }); if (v?.u && /youtu/.test(v.u)) addEl({ type: 'video', src: v.u.trim(), x: 160, y: 90, w: 640, h: 360 }); else if (v) toast('Geçerli bir YouTube bağlantısı girin'); } },
  ]), 'wide-btn');
  g = group(R['Ekle'], 'Simgeler');
  button(g, '☺ Simge', 'Emoji/simge ekle', e => { const m = popup(e.currentTarget, []); m.classList.add('symgrid'); for (const s of '✓ ✗ ★ ⚡ 🚀 💡 📈 📊 🎯 ✅ ❌ ⭐ 🔥 💰 🏆 📌 ⏱ 🔒 🌍 💬 👍 ❤ ➜ ●'.split(' ')) { const b = document.createElement('button'); b.textContent = s; b.onclick = () => { m.remove(); addEl(T(0, 430, 220, 100, 100, s, 64, theme().accent, { align: 'center' })); }; m.appendChild(b); } }, 'wide-btn');

  g = group(R['Tasarım'], 'Temalar');
  const themeSel = select(g, 'Tema', Object.entries(THEMES).map(([k, t]) => [k, '🎨 ' + t.name]), applyTheme);
  themeSel.value = data.theme;
  g = group(R['Tasarım'], 'Asıl slayt');
  const masterBtn = button(g, '▣ Asıl slaytı düzenle', 'Logo, filigran gibi tüm slaytlarda görünecek öğeleri düzenle', toggleMaster, 'wide-btn');
  button(g, '⚙ Alt bilgi', 'Alt bilgi metni, tarih ve slayt numarası', footerSettings, 'wide-btn');
  button(g, '⊘ Bu slaytta gizle', 'Asıl slayt öğelerini yalnızca bu slaytta gizle', () => { if (masterMode) return; snapshot(); data.slides[cur].noMaster = !data.slides[cur].noMaster; render(); ctx.changed(); toast(data.slides[cur].noMaster ? 'Asıl öğeler bu slaytta gizli' : 'Asıl öğeler bu slaytta görünür'); }, 'wide-btn');
  function toggleMaster() {
    stopEditing(); selId = null; masterMode = !masterMode;
    masterBtn.classList.toggle('on', masterMode); masterBtn.innerHTML = masterMode ? '✓ Asıl slayttan çık' : '▣ Asıl slaytı düzenle';
    notes.disabled = masterMode; render();
    if (masterMode) toast('Asıl slayt: eklediğin öğeler tüm slaytlarda görünür');
  }
  async function footerSettings() {
    const m = data.master;
    const v = await modal('Alt bilgi', [{ name: 'footer', label: 'Alt bilgi metni', value: m.footer, placeholder: 'ör. Şirket adı · Gizli' }, { name: 'date', label: 'Tarihi göster', type: 'checkbox', value: m.date }, { name: 'num', label: 'Slayt numarasını göster', type: 'checkbox', value: m.num }, { name: 'skipFirst', label: 'Başlık (ilk) slaytında gösterme', type: 'checkbox', value: m.skipFirst }], { ok: 'Tümüne uygula' });
    if (!v) return; snapshot(); Object.assign(m, { footer: v.footer.trim(), date: v.date, num: v.num, skipFirst: v.skipFirst }); render(); ctx.changed();
  }
  g = group(R['Tasarım'], 'Özelleştir');
  button(g, '🖌 Arka plan', 'Arka plan rengi / degrade', setBackground, 'wide-btn');

  g = group(R['Geçişler'], 'Bu slayda geçiş');
  const transSel = select(g, 'Geçiş efekti', Object.entries(TRANSITIONS), v => { snapshot(); slide().trans = v; changed(); });
  button(g, '⟳ Tümüne uygula', 'Bu geçişi tüm slaytlara uygula', () => { snapshot(); const t = slide().trans; data.slides.forEach(s => s.trans = t); changed(); toast('Geçiş tüm slaytlara uygulandı'); }, 'wide-btn');
  button(g, '▶ Önizle', 'Geçişi önizle', () => { if (slide().trans === 'morph') { if (cur === 0) { toast('Morph bir önceki slayttan bu slayda geçişte çalışır'); return; } stopEditing(); stage.innerHTML = slideHTML(slide(), true); morph(stage, data.slides[cur - 1], slide(), () => renderStage()); return; } stage.classList.remove('tr-' + slide().trans); void stage.offsetWidth; stage.classList.add('tr-' + slide().trans, 'fwd'); setTimeout(() => stage.classList.remove('tr-' + slide().trans, 'fwd'), 900); }, 'wide-btn');

  g = group(R['Animasyonlar'], 'Seçili öğe');
  const animSel = select(g, 'Giriş animasyonu (sunumda tıkladıkça sırayla)', Object.entries(ANIMS), v => patch({ anim: v }));
  button(g, '↑ Önce', 'Animasyon sırasında öne al', () => layer(-1));
  button(g, '↓ Sonra', 'Animasyon sırasında sona al', () => layer(1));
  button(g, '✕ Tümünü kaldır', 'Bu slayttaki tüm animasyonları kaldır', () => { snapshot(); slide().els.forEach(e => delete e.anim); renderStage(); changed(); }, 'wide-btn');

  g = group(R['Slayt Gösterisi'], 'Başlat');
  button(g, '▶ Baştan', 'Baştan başlat (F5)', () => present(0), 'wide-btn');
  button(g, '▷ Geçerli slayttan', 'Geçerli slayttan başlat (Shift+F5)', () => present(cur), 'wide-btn');
  g = group(R['Slayt Gösterisi'], 'Ayarla');
  button(g, '🙈 Slaydı gizle', 'Sunumda bu slaydı atla', () => { snapshot(); slide().hidden = !slide().hidden; changed(); toast(slide().hidden ? 'Slayt sunumda gizlenecek' : 'Slayt gösterilecek'); }, 'wide-btn');
  button(g, '📝 Notlar', 'Konuşmacı notlarına git', () => notes.focus(), 'wide-btn');

  action(actions, 'PDF', exportPdf);
  action(actions, 'PowerPoint (.pptx)', exportPptx);
  action(actions, '🎬 Video', () => { stopEditing(); exportVideo({ slides: data.slides.filter(s => !s.hidden), html: s => slideHTML(s, true), title: ctx.title() }); });
  action(actions, '▶ Sun', () => present(cur), true);

  async function exportPptx() {
    stopEditing();
    try { await loadScript(LIBS.pptx); } catch { toast('PowerPoint kütüphanesi yüklenemedi'); return; }
    const pptx = new window.PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    const inch = v => v / 96;
    const hex = c => { const m = /#([0-9a-f]{6})/i.exec(c || ''); return m ? m[1] : '000000'; };
    const shapeName = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', arrow: 'rightArrow', star: 'star5', diamond: 'diamond' };
    for (const s of data.slides) {
      const sl = pptx.addSlide();
      sl.background = { color: hex(s.bg) };
      if (s.hidden) sl.hidden = true;
      if (s.notes) sl.addNotes(s.notes);
      for (const el of [...masterEls(s), ...s.els]) {
        const pos = { x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h), rotate: el.rot || 0 };
        if (el.type === 'image') sl.addImage({ data: el.src, ...pos });
        else if (el.type === 'video') { if (/youtu/.test(el.src)) { const id = /(?:v=|youtu\.be\/|embed\/)([\w-]{6,})/.exec(el.src)?.[1]; if (id) sl.addMedia({ type: 'online', link: `https://www.youtube.com/embed/${id}`, ...pos }); } else sl.addMedia({ type: 'video', data: el.src, extn: el.src.startsWith('data:video/webm') ? 'webm' : 'mp4', ...pos }); }
        else if (el.type === 'shape' && el.shape === 'line') sl.addShape('line', { x: pos.x, y: inch(el.y + el.h / 2), w: pos.w, h: 0, line: { color: hex(el.fill), width: el.stroke || 4 } });
        else if (el.type === 'shape') sl.addShape(shapeName[el.shape] || 'rect', { ...pos, fill: { color: hex(el.fill), transparency: el.fill?.length === 9 ? 80 : 0 }, line: { color: hex(el.fill) } });
        else if (el.type === 'table') {
          const tmp = document.createElement('div'); tmp.innerHTML = el.html;
          const rows = [...tmp.querySelectorAll('tr')].map((tr, i) => [...tr.cells].map(c => ({ text: c.textContent, options: i === 0 ? { bold: true, fill: { color: hex(theme().accent) }, color: 'FFFFFF' } : {} })));
          sl.addTable(rows, { ...pos, fontSize: Math.round((el.size || 18) * 0.75), color: hex(el.color), border: { type: 'solid', color: 'CCCCCC', pt: 1 } });
        } else {
          const tmp = document.createElement('div'); tmp.innerHTML = el.html;
          const items = tmp.querySelectorAll('li');
          const runs = items.length ? [...items].map(li => ({ text: li.textContent, options: { bullet: true, breakLine: true } })) : tmp.innerText.split('\n').map(t => ({ text: t, options: { breakLine: true } }));
          sl.addText(runs, { ...pos, fontSize: Math.round(el.size * 0.75), color: hex(el.color), bold: !!el.bold, italic: !!el.italic, underline: !!el.underline, align: el.align || 'left', valign: 'top', fontFace: (el.font || 'Calibri').split(',')[0].replace(/"/g, '') });
        }
      }
    }
    await pptx.writeFile({ fileName: ctx.title() + '.pptx' });
  }

  render();

  return {
    serialize: () => { if (editNode) { const el = slide().els.find(x => x.id === editNode.dataset.id); if (el) el.html = editNode.innerHTML; } return structuredClone(data); },
    destroy() { document.removeEventListener('keydown', keyHandler); document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); ro.disconnect(); },
  };
}
