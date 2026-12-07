// Sunum modülü
import { button, sep, select, color, fileButton, action } from './ui.js';
import { uid, readAsDataURL, loadScript, LIBS, toast } from './store.js';

const W = 960, H = 540;
const THEMES = {
  klasik: { bg: '#ffffff', title: '#1d2433', text: '#333333', accent: '#c2551f' },
  gece: { bg: '#14213d', title: '#ffffff', text: '#d9e2f2', accent: '#fca311' },
  orman: { bg: '#f1f5ee', title: '#1f4d2e', text: '#2e3b30', accent: '#1f7a4d' },
  kum: { bg: '#f6efe3', title: '#5a3e1b', text: '#4a3a2a', accent: '#c2551f' },
};

function titleSlide(theme) {
  const t = THEMES[theme];
  return { id: uid(), bg: t.bg, els: [
    { id: uid(), type: 'text', x: 80, y: 170, w: 800, h: 110, html: 'Sunum başlığı', size: 54, color: t.title, bold: true, align: 'center' },
    { id: uid(), type: 'text', x: 180, y: 300, w: 600, h: 60, html: 'Alt başlık · Ad Soyad', size: 24, color: t.text, align: 'center' },
  ] };
}
function contentSlide(theme) {
  const t = THEMES[theme];
  return { id: uid(), bg: t.bg, els: [
    { id: uid(), type: 'text', x: 60, y: 40, w: 840, h: 80, html: 'Başlık', size: 40, color: t.title, bold: true, align: 'left' },
    { id: uid(), type: 'shape', shape: 'rect', x: 60, y: 120, w: 120, h: 6, fill: t.accent },
    { id: uid(), type: 'text', x: 60, y: 150, w: 840, h: 340, html: '<ul><li>Birinci madde</li><li>İkinci madde</li><li>Üçüncü madde</li></ul>', size: 26, color: t.text, align: 'left' },
  ] };
}

export function Slides(ctx) {
  const { toolbar: tb, body, actions, status, file } = ctx;
  const data = file.content?.slides ? structuredClone(file.content) : { theme: 'klasik', slides: [titleSlide('klasik'), contentSlide('klasik')] };
  let cur = 0, selId = null;
  const undo = [], redo = [];

  body.innerHTML = `<div class="slides-layout"><div class="thumbs"></div><div class="stage-wrap"><div class="stage"></div></div></div>`;
  const thumbs = body.querySelector('.thumbs');
  const stageWrap = body.querySelector('.stage-wrap');
  const stage = body.querySelector('.stage');

  const slide = () => data.slides[cur];
  const selEl = () => slide().els.find(e => e.id === selId);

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
  function elHTML(el) {
    const base = `left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;`;
    if (el.type === 'text') return `<div class="el text" data-id="${el.id}" style="${base}font-size:${el.size}px;color:${el.color};text-align:${el.align || 'left'};font-weight:${el.bold ? 700 : 400};font-style:${el.italic ? 'italic' : 'normal'};font-family:${el.font || 'inherit'}">${el.html}<span class="handle"></span></div>`;
    if (el.type === 'image') return `<div class="el" data-id="${el.id}" style="${base}"><img src="${el.src}" alt=""><span class="handle"></span></div>`;
    const radius = el.shape === 'ellipse' ? '50%' : el.shape === 'round' ? '18px' : '0';
    return `<div class="el" data-id="${el.id}" style="${base}background:${el.fill};border-radius:${radius}"><span class="handle"></span></div>`;
  }
  const slideHTML = s => s.els.map(elHTML).join('');

  function renderStage() {
    stage.style.background = slide().bg;
    stage.innerHTML = slideHTML(slide());
    if (selId) stage.querySelector(`[data-id="${selId}"]`)?.classList.add('sel');
    fit();
  }
  function renderThumbs() {
    const scale = 160 / W;
    thumbs.innerHTML = data.slides.map((s, i) => `
      <div class="thumb ${i === cur ? 'active' : ''}" data-i="${i}" draggable="true" style="height:${H * scale}px">
        <span class="n">${i + 1}</span>
        <div class="mini" style="transform:scale(${scale});background:${s.bg};position:relative">${slideHTML(s).replace(/contenteditable="true"/g, '')}</div>
      </div>`).join('');
    status.innerHTML = `<span>Slayt ${cur + 1} / ${data.slides.length}</span><span>Çift tıkla: metni düzenle · Sürükle: taşı · Köşe: boyutlandır · Del: sil · F5: sunum</span>`;
  }
  function render() { renderStage(); renderThumbs(); }
  function fit() {
    const s = Math.min((stageWrap.clientWidth - 48) / W, (stageWrap.clientHeight - 48) / H, 1.4);
    stage.style.transform = `scale(${Math.max(0.2, s)})`;
  }
  const ro = new ResizeObserver(fit); ro.observe(stageWrap);

  // ----- Küçük resimler -----
  thumbs.addEventListener('click', e => { const t = e.target.closest('.thumb'); if (t) { stopEditing(); cur = +t.dataset.i; selId = null; render(); } });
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
  const onMove = e => {
    if (!drag) return;
    const dx = (e.clientX - drag.sx) / drag.scale, dy = (e.clientY - drag.sy) / drag.scale;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!drag.moved) { snapshot(); drag.moved = true; }
    const snap = v => e.altKey ? v : Math.round(v / 10) * 10;
    if (drag.resize) {
      drag.el.w = Math.max(20, snap(drag.ow + dx));
      drag.el.h = Math.max(20, e.shiftKey && drag.el.type === 'image' ? drag.el.w * drag.oh / drag.ow : snap(drag.oh + dy));
    } else { drag.el.x = snap(drag.ox + dx); drag.el.y = snap(drag.oy + dy); }
    Object.assign(drag.node.style, { left: drag.el.x + 'px', top: drag.el.y + 'px', width: drag.el.w + 'px', height: drag.el.h + 'px' });
  };
  const onUp = () => { if (drag?.moved) changed(); drag = null; };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);

  // Metin düzenleme
  let editNode = null;
  stage.addEventListener('dblclick', e => {
    const node = e.target.closest('.el.text'); if (!node) return;
    snapshot();
    editNode = node;
    node.classList.remove('sel'); node.classList.add('editing');
    node.querySelector('.handle')?.remove();
    node.contentEditable = 'true'; node.focus();
    document.getSelection().selectAllChildren(node);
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

  // ----- Öğe ekleme / düzenleme -----
  function addEl(el) {
    snapshot(); stopEditing();
    el.id = uid(); slide().els.push(el); selId = el.id;
    renderStage(); changed();
  }
  function patch(props) {
    const el = selEl(); if (!el) { toast('Önce bir öğe seçin'); return; }
    snapshot(); Object.assign(el, props); renderStage(); changed();
  }
  function cmdOrPatch(execCmd, val, props) {
    if (editNode) { document.execCommand(execCmd, false, val); editNode.dispatchEvent(new Event('input', { bubbles: true })); }
    else patch(props);
  }
  const theme = () => THEMES[data.theme] || THEMES.klasik;

  function newSlide(kind = 'content') {
    snapshot(); stopEditing();
    data.slides.splice(cur + 1, 0, kind === 'title' ? titleSlide(data.theme) : kind === 'blank' ? { id: uid(), bg: theme().bg, els: [] } : contentSlide(data.theme));
    cur++; selId = null; render(); ctx.changed();
  }
  function duplicateSlide() {
    snapshot();
    const copy = structuredClone(slide()); copy.id = uid(); copy.els.forEach(e => e.id = uid());
    data.slides.splice(cur + 1, 0, copy); cur++; selId = null; render(); ctx.changed();
  }
  function deleteSlide() {
    if (data.slides.length === 1) { toast('Son slayt silinemez'); return; }
    snapshot(); data.slides.splice(cur, 1); cur = Math.min(cur, data.slides.length - 1); selId = null; render(); ctx.changed();
  }
  function deleteEl() {
    if (!selId) return;
    snapshot(); slide().els = slide().els.filter(e => e.id !== selId); selId = null; renderStage(); changed();
  }
  function applyTheme(name) {
    snapshot();
    const old = theme(); data.theme = name; const t = theme();
    for (const s of data.slides) {
      if (s.bg === old.bg) s.bg = t.bg;
      for (const el of s.els) {
        if (el.color === old.title) el.color = t.title; else if (el.color === old.text) el.color = t.text;
        if (el.fill === old.accent) el.fill = t.accent;
      }
    }
    render(); ctx.changed();
  }
  function layer(dir) {
    const els = slide().els, i = els.findIndex(e => e.id === selId); if (i < 0) return;
    snapshot(); const [el] = els.splice(i, 1);
    dir > 0 ? els.push(el) : els.unshift(el); renderStage(); changed();
  }

  // ----- Klavye -----
  const keyHandler = e => {
    if (document.getElementById('editor').hidden) return;
    if (e.target.closest?.('input,select,[contenteditable="true"]') && e.key !== 'Escape') return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { stopEditing(); selId = null; renderStage(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selId) { e.preventDefault(); deleteEl(); }
    else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); restore(undo, redo); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); restore(redo, undo); }
    else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); if (selId) { const c = structuredClone(selEl()); c.x += 20; c.y += 20; addEl(c); } else duplicateSlide(); }
    else if (e.key === 'F5') { e.preventDefault(); present(e.shiftKey ? cur : 0); }
    else if (selId && e.key.startsWith('Arrow')) {
      e.preventDefault(); const st = e.shiftKey ? 10 : 1, el = selEl();
      if (!drag) snapshot();
      if (e.key === 'ArrowLeft') el.x -= st; if (e.key === 'ArrowRight') el.x += st;
      if (e.key === 'ArrowUp') el.y -= st; if (e.key === 'ArrowDown') el.y += st;
      renderStage(); changed();
    } else if (!selId && (e.key === 'ArrowDown' || e.key === 'PageDown') && cur < data.slides.length - 1) { cur++; render(); }
    else if (!selId && (e.key === 'ArrowUp' || e.key === 'PageUp') && cur > 0) { cur--; render(); }
  };
  document.addEventListener('keydown', keyHandler);

  // ----- Sunum modu -----
  function present(start = 0) {
    stopEditing();
    let i = start;
    const ov = document.createElement('div'); ov.className = 'present';
    ov.innerHTML = `<div class="stage"></div><div class="counter"></div>`;
    document.body.appendChild(ov);
    const st = ov.querySelector('.stage'), counter = ov.querySelector('.counter');
    const show = () => {
      const s = data.slides[i];
      st.style.background = s.bg; st.innerHTML = slideHTML(s);
      st.style.transform = `scale(${Math.min(innerWidth / W, innerHeight / H)})`;
      counter.textContent = `${i + 1} / ${data.slides.length}`;
    };
    const close = () => { document.removeEventListener('keydown', k, true); ov.remove(); if (document.fullscreenElement) document.exitFullscreen(); };
    const k = e => {
      e.stopPropagation(); e.preventDefault();
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { if (i < data.slides.length - 1) { i++; show(); } }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { if (i > 0) { i--; show(); } }
      else if (e.key === 'Home') { i = 0; show(); } else if (e.key === 'End') { i = data.slides.length - 1; show(); }
      else if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', k, true);
    ov.addEventListener('click', e => { if (e.clientX < innerWidth / 3) { if (i > 0) i--; } else if (i < data.slides.length - 1) i++; else return close(); show(); });
    ov.requestFullscreen?.().catch(() => {});
    window.addEventListener('resize', show, { once: true });
    show();
  }

  // ----- Araç çubuğu -----
  button(tb, '↶', 'Geri al (Ctrl+Z)', () => restore(undo, redo));
  button(tb, '↷', 'Yinele (Ctrl+Y)', () => restore(redo, undo));
  sep(tb);
  select(tb, 'Yeni slayt', [['', '+ Yeni slayt'], ['content', 'Başlık ve içerik'], ['title', 'Başlık slaytı'], ['blank', 'Boş']], v => { if (v) newSlide(v); tb.querySelector('select').value = ''; });
  button(tb, '⧉', 'Slaydı çoğalt', duplicateSlide);
  button(tb, '🗑', 'Slaydı sil', deleteSlide);
  sep(tb);
  button(tb, 'T+', 'Metin kutusu ekle', () => addEl({ type: 'text', x: 280, y: 220, w: 400, h: 80, html: 'Yeni metin', size: 28, color: theme().text, align: 'left' }));
  fileButton(tb, '🖼', 'Resim ekle', 'image/*', async f => {
    const src = await readAsDataURL(f);
    const img = new Image(); img.onload = () => {
      const s = Math.min(1, 600 / img.width, 400 / img.height);
      addEl({ type: 'image', src, x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, w: img.width * s, h: img.height * s });
    }; img.src = src;
  });
  select(tb, 'Şekil ekle', [['', '◼ Şekil'], ['rect', 'Dikdörtgen'], ['round', 'Yuvarlak köşe'], ['ellipse', 'Elips']], v => {
    if (v) addEl({ type: 'shape', shape: v, x: 380, y: 200, w: 200, h: 140, fill: theme().accent });
    tb.querySelectorAll('select')[1].value = '';
  });
  sep(tb);
  select(tb, 'Yazı boyutu', [['', 'Boyut'], ...[14, 18, 20, 24, 28, 32, 40, 48, 54, 64, 80].map(n => [n, n])], v => { if (v) patch({ size: +v }); tb.querySelectorAll('select')[2].value = ''; });
  button(tb, '<b>K</b>', 'Kalın', () => cmdOrPatch('bold', null, { bold: !selEl()?.bold }));
  button(tb, '<i>İ</i>', 'İtalik', () => cmdOrPatch('italic', null, { italic: !selEl()?.italic }));
  color(tb, 'Yazı / şekil rengi', '#c2551f', v => {
    const el = selEl();
    if (editNode) cmdOrPatch('foreColor', v);
    else if (el?.type === 'shape') patch({ fill: v }); else patch({ color: v });
  }, 'A');
  button(tb, '⯇', 'Sola hizala', () => patch({ align: 'left' }));
  button(tb, '≡', 'Ortala', () => patch({ align: 'center' }));
  button(tb, '⯈', 'Sağa hizala', () => patch({ align: 'right' }));
  button(tb, '⬆', 'Öne getir', () => layer(1));
  button(tb, '⬇', 'Arkaya gönder', () => layer(-1));
  sep(tb);
  color(tb, 'Slayt arka planı', '#ffffff', v => { snapshot(); slide().bg = v; renderStage(); changed(); }, '🎨');
  select(tb, 'Tema', Object.keys(THEMES).map(k => [k, 'Tema: ' + k[0].toLocaleUpperCase('tr') + k.slice(1)]), applyTheme).value = data.theme;

  action(actions, 'PowerPoint (.pptx)', exportPptx);
  action(actions, '▶ Sun', () => present(cur), true);

  async function exportPptx() {
    stopEditing();
    try { await loadScript(LIBS.pptx); } catch { toast('PowerPoint kütüphanesi yüklenemedi (internet gerekli)'); return; }
    const pptx = new window.PptxGenJS();
    pptx.layout = 'LAYOUT_16x9'; // 10 x 5.625 inç
    const inch = v => v / 96;
    const hex = c => (c || '#000000').replace('#', '').slice(0, 6);
    for (const s of data.slides) {
      const sl = pptx.addSlide();
      sl.background = { color: hex(s.bg) };
      for (const el of s.els) {
        const pos = { x: inch(el.x), y: inch(el.y), w: inch(el.w), h: inch(el.h) };
        if (el.type === 'image') sl.addImage({ data: el.src, ...pos });
        else if (el.type === 'shape') sl.addShape(el.shape === 'ellipse' ? 'ellipse' : el.shape === 'round' ? 'roundRect' : 'rect', { ...pos, fill: { color: hex(el.fill) }, line: { color: hex(el.fill) } });
        else {
          const tmp = document.createElement('div'); tmp.innerHTML = el.html;
          const items = tmp.querySelectorAll('li');
          const runs = items.length
            ? [...items].map(li => ({ text: li.textContent, options: { bullet: true, breakLine: true } }))
            : tmp.innerText.split('\n').map(t => ({ text: t, options: { breakLine: true } }));
          sl.addText(runs, { ...pos, fontSize: Math.round(el.size * 0.75), color: hex(el.color), bold: !!el.bold, italic: !!el.italic, align: el.align || 'left', valign: 'top', fontFace: 'Calibri' });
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
