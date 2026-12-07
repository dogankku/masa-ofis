// Yapışkan notlar (post-it) — renkli, taşınabilir, boyutlandırılabilir notlar
// Dosya deposunda tür "sticky" olarak tutulur; giriş yapılmışsa buluta eşitlenir.
import { store, uid, esc, toast } from './store.js';
import { scheduleSync, markDeleted } from './cloud.js';
import { confirmBox, popup } from './ui.js';

export const STICKY_COLORS = { sari: ['Sarı', '#fde68a'], pembe: ['Pembe', '#fbcfe8'], yesil: ['Yeşil', '#bbf7d0'], mavi: ['Mavi', '#bfdbfe'], mor: ['Mor', '#ddd6fe'], turuncu: ['Turuncu', '#fed7aa'], gri: ['Gri', '#e5e7eb'] };
const ORDER = Object.keys(STICKY_COLORS);
const K_MODE = 'masa-ofis-sticky-mode';
const plain = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.replace(/\s+/g, ' ').trim(); };
const allStickies = async () => (await store.all()).filter(f => f.type === 'sticky');

async function persist(n) {
  const fresh = await store.get(n.id); if (!fresh) return;
  n.updated = Date.now(); n.synced = fresh.synced; n.owner = fresh.owner; n.title = plain(n.content.html).slice(0, 80);
  await store.put(n); scheduleSync();
}
export async function createSticky(opts = {}) {
  const list = await allStickies();
  const k = list.length;
  // Boş bir yer bul (diğer notlarla çakışmasın)
  const hit = (x, y) => list.some(o => { const c = o.content; return x < c.x + (c.w || 230) + 12 && x + 230 + 12 > c.x && y < c.y + (c.h || 210) + 12 && y + 210 + 12 > c.y; });
  let x = 24, y = 24;
  outer: for (let r = 0; r < 40; r++) for (let c = 0; c < 6; c++) { x = 24 + c * 250; y = 24 + r * 230; if (!hit(x, y)) break outer; }
  const n = { id: uid(), type: 'sticky', title: '', created: Date.now(), updated: Date.now(), content: { html: opts.html || '', color: opts.color || ORDER[k % ORDER.length], x, y, w: 230, h: 210, z: Math.max(0, ...list.map(s => s.content.z || 0)) + 1, pinned: !!opts.pinned } };
  await store.put(n); scheduleSync();
  return n;
}

// ---------- Pano ----------
let st = null;
export function showStickies(root, focusId) {
  st = { root, mode: localStorage.getItem(K_MODE) || (matchMedia('(max-width:720px)').matches ? 'grid' : 'free'), q: '', color: '', timers: {} };
  root.innerHTML = `
    <div class="sticky-app">
      <header class="sk-head">
        <div><p class="eyebrow">Yapışkan notlar</p><h1>Panon</h1></div>
        <span class="spacer"></span>
        <input type="search" class="field" id="skSearch" placeholder="Notlarda ara…">
        <div class="sk-colors" id="skFilter" title="Renge göre süz"><button data-f="" class="on">Tümü</button>${ORDER.map(k => `<button data-f="${k}" style="--sc:${STICKY_COLORS[k][1]}" title="${STICKY_COLORS[k][0]}"></button>`).join('')}</div>
        <div class="seg"><button data-mode="free" title="Serbest yerleşim">Serbest</button><button data-mode="grid" title="Izgara">Izgara</button></div>
        <button class="btn grad" id="skNew">＋ Yeni not</button>
      </header>
      <div class="sk-board" id="skBoard"></div>
    </div>`;
  const $ = s => root.querySelector(s);
  $('#skNew').onclick = async () => { const n = await createSticky({ color: st.color || undefined }); await render(); focus(n.id); };
  $('#skSearch').oninput = e => { st.q = e.target.value.trim().toLocaleLowerCase('tr'); render(); };
  $('#skFilter').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; st.color = b.dataset.f; $('#skFilter').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); render(); };
  root.querySelector('.seg').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) { st.mode = b.dataset.mode; localStorage.setItem(K_MODE, st.mode); render(); } };
  // Panoya çift tıkla → o noktaya yeni not
  $('#skBoard').addEventListener('dblclick', async e => {
    if (e.target !== $('#skBoard') || st.mode !== 'free') return;
    const r = $('#skBoard').getBoundingClientRect();
    const n = await createSticky({ color: st.color || undefined });
    n.content.x = Math.max(0, e.clientX - r.left + $('#skBoard').scrollLeft - 30); n.content.y = Math.max(0, e.clientY - r.top + $('#skBoard').scrollTop - 20);
    await store.put(n); await render(); focus(n.id);
  });
  render().then(() => focusId && focus(focusId));
}
function focus(id) { const el = st?.root.querySelector(`.sticky[data-id="${id}"] .sk-body`); if (el) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); el.focus(); } }

async function render() {
  const board = st.root.querySelector('#skBoard'); if (!board) return;
  board.classList.toggle('grid', st.mode === 'grid');
  st.root.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === st.mode));
  let list = await allStickies();
  list = list.filter(n => (!st.color || n.content.color === st.color) && (!st.q || plain(n.content.html).toLocaleLowerCase('tr').includes(st.q)));
  list.sort(st.mode === 'grid' ? (a, b) => (b.content.pinned - a.content.pinned) || b.updated - a.updated : (a, b) => (a.content.z || 0) - (b.content.z || 0));
  board.innerHTML = list.map(n => {
    const c = n.content, col = STICKY_COLORS[c.color]?.[1] || STICKY_COLORS.sari[1];
    return `<div class="sticky" data-id="${n.id}" style="--sc:${col};${st.mode === 'free' ? `left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;z-index:${c.z || 1}` : ''}">
      <div class="sk-bar"><button class="sk-b" data-a="color" title="Renk">●</button><button class="sk-b ${c.pinned ? 'on' : ''}" data-a="pin" title="Ana sayfada göster">📌</button><span class="sk-grip" title="Taşı"></span><button class="sk-b" data-a="more" title="Diğer">⋯</button><button class="sk-b" data-a="del" title="Sil">✕</button></div>
      <div class="sk-body" contenteditable="true" spellcheck="true" data-ph="Not yaz…">${c.html}</div>
      <div class="sk-tools"><button data-c="bold"><b>K</b></button><button data-c="italic"><i>İ</i></button><button data-c="underline"><u>A</u></button><button data-c="strikeThrough"><s>S</s></button><button data-c="insertUnorderedList">•</button><small>${new Date(n.updated).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</small></div>
    </div>`;
  }).join('') || `<div class="sk-empty"><div class="big">🗒</div><b>${st.q || st.color ? 'Eşleşen not yok' : 'Henüz yapışkan not yok'}</b><small>“Yeni not” düğmesiyle ya da panoya çift tıklayarak ekle.</small></div>`;
  for (const el of board.querySelectorAll('.sticky')) bind(el);
}

function bind(el) {
  const id = el.dataset.id, body = el.querySelector('.sk-body');
  const get = () => store.get(id);
  const saveSoon = () => { clearTimeout(st.timers[id]); st.timers[id] = setTimeout(async () => { const n = await get(); if (!n) return; n.content.html = body.innerHTML; await persist(n); }, 500); };
  body.addEventListener('input', saveSoon);
  body.addEventListener('focus', () => raise(el));
  body.addEventListener('keydown', e => { if (e.key === 'Escape') body.blur(); });
  el.querySelector('.sk-tools').addEventListener('mousedown', e => e.preventDefault());
  el.querySelector('.sk-tools').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { document.execCommand(b.dataset.c); saveSoon(); } };
  el.querySelector('.sk-bar').onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const n = await get(); if (!n) return;
    if (a === 'color') popup(e.target, ORDER.map(k => ({ label: `<span class="dot" style="background:${STICKY_COLORS[k][1]}"></span> ${STICKY_COLORS[k][0]}`, run: async () => { n.content.color = k; await persist(n); el.style.setProperty('--sc', STICKY_COLORS[k][1]); } })));
    if (a === 'pin') { n.content.pinned = !n.content.pinned; await persist(n); e.target.closest('button').classList.toggle('on', n.content.pinned); toast(n.content.pinned ? 'Ana sayfaya sabitlendi' : 'Ana sayfadan kaldırıldı'); }
    if (a === 'del') { if (plain(n.content.html) && !await confirmBox('Not silinsin mi?', plain(n.content.html).slice(0, 80), 'Sil')) return; await store.remove(id); markDeleted(n); el.remove(); toast('Not silindi'); }
    if (a === 'more') popup(e.target, [
      { label: '⧉ Çoğalt', run: async () => { const c = await createSticky({ html: n.content.html, color: n.content.color }); await render(); focus(c.id); } },
      { label: '📋 Metni kopyala', run: async () => { try { await navigator.clipboard.writeText(plain(n.content.html)); toast('Kopyalandı'); } catch { toast('Kopyalanamadı'); } } },
      { label: '☑ Göreve dönüştür', run: async () => { const { createTask } = await import('./tasks.js'); const t = plain(n.content.html); if (!t) return toast('Not boş'); await createTask({ title: t.slice(0, 120), note: t.length > 120 ? t : '', myDay: true }); toast('Görev oluşturuldu · Günüm'); } },
      { label: '✎ Not Defteri\'ne taşı', run: async () => {
        const p = { id: uid(), type: 'note', title: plain(n.content.html).slice(0, 60) || 'Yapışkan not', created: Date.now(), updated: Date.now(), content: { html: n.content.html || '<p><br></p>', notebook: 'genel' } };
        await store.put(p); await store.remove(id); markDeleted(n); scheduleSync(); sessionStorage.setItem('masa-ofis-open-note', p.id); location.hash = '#notlar';
      } },
    ]);
  };
  if (st.mode !== 'free') return;
  // Sürükle (üst şerit) ve boyutlandır (sağ alt köşe, CSS resize)
  const bar = el.querySelector('.sk-bar');
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    e.preventDefault(); raise(el);
    const sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
    bar.setPointerCapture(e.pointerId); el.classList.add('drag');
    const mv = ev => { el.style.left = Math.max(0, ox + ev.clientX - sx) + 'px'; el.style.top = Math.max(0, oy + ev.clientY - sy) + 'px'; };
    const up = async () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); el.classList.remove('drag'); const n = await get(); if (n) { n.content.x = el.offsetLeft; n.content.y = el.offsetTop; await persist(n); } };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up);
  });
  let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(async () => { const n = await get(); if (!n || !el.isConnected) return; const w = el.offsetWidth, h = el.offsetHeight; if (Math.abs(w - n.content.w) > 2 || Math.abs(h - n.content.h) > 2) { n.content.w = w; n.content.h = h; await persist(n); } }, 400); }).observe(el);
}
async function raise(el) {
  if (st.mode !== 'free') return;
  const top = Math.max(0, ...[...st.root.querySelectorAll('.sticky')].map(x => +x.style.zIndex || 0));
  if (+el.style.zIndex === top && top) return;
  el.style.zIndex = top + 1;
  const n = await store.get(el.dataset.id); if (n) { n.content.z = top + 1; await store.put({ ...n }); }
}
export function rerenderStickies() { if (st && !st.root.hidden && !st.root.contains(document.activeElement)) render(); }

// ---------- Ana sayfa şeridi ----------
export async function stickyStrip(box) {
  const list = (await allStickies()).sort((a, b) => (b.content.pinned - a.content.pinned) || b.updated - a.updated).slice(0, 8);
  box.innerHTML = list.map(n => `<button class="sticky mini" data-id="${n.id}" style="--sc:${STICKY_COLORS[n.content.color]?.[1] || '#fde68a'}">${n.content.pinned ? '<i class="pin">📌</i>' : ''}<span>${esc(plain(n.content.html).slice(0, 140)) || '<em>Boş not</em>'}</span></button>`).join('') + '<button class="sticky mini add" data-new>＋<small>Yeni not</small></button>';
  box.onclick = async e => {
    const b = e.target.closest('.sticky'); if (!b) return;
    const id = b.dataset.id || (await createSticky()).id;
    sessionStorage.setItem('masa-ofis-open-sticky', id); location.hash = '#yapiskan';
  };
}
