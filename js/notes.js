// Not Defteri modülü (OneNote muadili) — not defterleri, sayfalar, yapılacaklar, etiketler
import { store, uid, esc, toast, readAsDataURL } from './store.js';
import { scheduleSync, markDeleted } from './cloud.js';
import { modal, confirmBox, popup } from './ui.js';
import { startMeeting } from './meeting.js';
import { blobs, download } from './store.js';

const NB_COLORS = ['#a78bfa', '#38bdf8', '#34d399', '#fbbf24', '#fb7c4a', '#f472b6', '#5b8cff'];
const K_NB = 'masa-ofis-notebooks';
const nbStore = {
  all() { try { return JSON.parse(localStorage.getItem(K_NB)) || null; } catch { return null; } },
  save(l) { try { localStorage.setItem(K_NB, JSON.stringify(l)); } catch {} },
};
const TEMPLATES = {
  blank: { t: 'Boş sayfa', html: '<p><br></p>' },
  meeting: { t: 'Toplantı notu', html: '<h2>Toplantı</h2><p><b>Tarih:</b> {tarih}</p><p><b>Katılımcılar:</b> </p><h3>Gündem</h3><ul><li></li></ul><h3>Kararlar</h3><ul><li></li></ul><h3>Yapılacaklar</h3><ul class="todo"><li>Görev</li></ul>' },
  todo: { t: 'Yapılacaklar', html: '<h2>Yapılacaklar</h2><ul class="todo"><li>Birinci görev</li><li>İkinci görev</li></ul>' },
  daily: { t: 'Günlük', html: '<h2>{tarih}</h2><h3>Bugün öncelikler</h3><ul class="todo"><li></li></ul><h3>Notlar</h3><p><br></p>' },
  idea: { t: 'Fikir defteri', html: '<h2>💡 Fikir</h2><p><b>Problem:</b> </p><p><b>Çözüm:</b> </p><p><b>Sonraki adım:</b> </p>' },
};

let st = null;
export async function showNotes(root, openId) {
  let nbs = nbStore.all();
  if (!nbs) { nbs = [{ id: 'genel', name: 'Genel', color: NB_COLORS[0] }]; nbStore.save(nbs); }
  if (!nbs.some(n => n.id === 'toplantilar')) { nbs.push({ id: 'toplantilar', name: 'Toplantılar', color: '#f472b6' }); nbStore.save(nbs); }
  st = { root, nbs, nb: st?.nb || 'all', page: openId || st?.page || null, q: '', tag: null, editor: null, saveT: 0 };
  root.innerHTML = `
    <div class="notes-app">
      <aside class="nb-col">
        <div class="nb-head"><b>Not defterleri</b><button class="icon-btn" id="nbAdd" title="Yeni not defteri">+</button></div>
        <div id="nbList"></div>
        <div class="nb-head" style="margin-top:14px"><b>Etiketler</b></div>
        <div id="tagList" class="tag-list"></div>
      </aside>
      <section class="pg-col">
        <div class="lhead"><input type="search" id="nSearch" placeholder="Tüm notlarda ara…"><button class="btn grad small" id="pgAdd">+ Sayfa</button></div>
        <button class="meet-btn" id="meetBtn"><span class="rdot"></span><span><b>Toplantı kaydı başlat</b><small>Dinle, yazıya dök, özet ve yapılacakları çıkar</small></span></button>
        <div id="pgList" class="pg-list"></div>
      </section>
      <section class="note-ed" id="noteEd"></section>
    </div>`;
  root.querySelector('#nbAdd').onclick = addNotebook;
  const meet = () => startMeeting(async id => { st.nb = 'toplantilar'; st.page = id; await renderAll(); openPage(id); });
  root.querySelector('#meetBtn').onclick = meet;
  if (sessionStorage.getItem('masa-ofis-meeting')) { sessionStorage.removeItem('masa-ofis-meeting'); setTimeout(meet, 50); }
  root.querySelector('#pgAdd').onclick = e => popup(e.currentTarget, Object.entries(TEMPLATES).map(([k, v]) => ({ label: v.t, run: () => addPage(k) })));
  root.querySelector('#nSearch').oninput = e => { st.q = e.target.value.toLocaleLowerCase('tr'); renderPages(); };
  root.querySelector('#nbList').onclick = e => { const b = e.target.closest('[data-nb]'); if (b) { st.nb = b.dataset.nb; st.tag = null; renderAll(); } };
  root.querySelector('#nbList').oncontextmenu = e => { const b = e.target.closest('[data-nb]'); if (!b || b.dataset.nb === 'all') return; e.preventDefault(); nbMenu(b); };
  root.querySelector('#tagList').onclick = e => { const b = e.target.closest('[data-tag]'); if (b) { st.tag = st.tag === b.dataset.tag ? null : b.dataset.tag; renderPages(); renderTags(); } };
  root.querySelector('#pgList').onclick = e => { const b = e.target.closest('[data-pg]'); if (b) openPage(b.dataset.pg); };
  await renderAll();
  if (st.page) openPage(st.page); else { const first = (await pages())[0]; first ? openPage(first.id) : emptyEditor(); }
}

const pages = async () => (await store.all()).filter(f => f.type === 'note').sort((a, b) => (b.content?.pinned ? 1 : 0) - (a.content?.pinned ? 1 : 0) || b.updated - a.updated);
const tagsOf = html => [...new Set((String(html).replace(/<[^>]+>/g, ' ').match(/#[\p{L}\d_]{2,}/gu) || []).map(t => t.toLocaleLowerCase('tr')))];

async function renderAll() { renderNotebooks(); await renderPages(); renderTags(); }
async function renderNotebooks() {
  const all = await pages();
  const count = id => all.filter(p => (p.content?.notebook || 'genel') === id).length;
  st.root.querySelector('#nbList').innerHTML = `<button class="nb ${st.nb === 'all' ? 'on' : ''}" data-nb="all" style="--c:var(--c-home)"><i></i>Tüm notlar<em>${all.length}</em></button>` +
    st.nbs.map(n => `<button class="nb ${st.nb === n.id ? 'on' : ''}" data-nb="${esc(n.id)}" style="--c:${n.color}"><i></i>${esc(n.name)}<em>${count(n.id)}</em></button>`).join('');
}
async function renderTags() {
  const tags = new Map();
  for (const p of await pages()) for (const t of tagsOf(p.content?.html)) tags.set(t, (tags.get(t) || 0) + 1);
  st.root.querySelector('#tagList').innerHTML = tags.size ? [...tags].sort((a, b) => b[1] - a[1]).map(([t, n]) => `<button class="tag ${st.tag === t ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)} <small>${n}</small></button>`).join('') : '<p class="sub">Not içinde #etiket yaz</p>';
}
async function renderPages() {
  const list = (await pages()).filter(p => (st.nb === 'all' || (p.content?.notebook || 'genel') === st.nb)
    && (!st.tag || tagsOf(p.content?.html).includes(st.tag))
    && (!st.q || (p.title + ' ' + (p.content?.html || '').replace(/<[^>]+>/g, ' ')).toLocaleLowerCase('tr').includes(st.q)));
  const el = st.root.querySelector('#pgList');
  if (!list.length) { el.innerHTML = `<div class="placeholder"><div><div class="big">🗒</div>${st.q || st.tag ? 'Eşleşen not yok' : 'Bu defterde sayfa yok'}</div></div>`; return; }
  el.innerHTML = list.map(p => {
    const nb = st.nbs.find(n => n.id === (p.content?.notebook || 'genel'));
    const txt = (p.content?.html || '').replace(/<li[^>]*>/g, ' • ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const todo = (p.content?.html.match(/<li/g) && /class="todo"/.test(p.content.html)) ? (() => { const d = document.createElement('div'); d.innerHTML = p.content.html; const all = d.querySelectorAll('ul.todo li'); const done = d.querySelectorAll('ul.todo li.done'); return all.length ? `<span class="tprog">${done.length}/${all.length} ✓</span>` : ''; })() : '';
    return `<button class="pg ${p.id === st.page ? 'on' : ''}" data-pg="${p.id}" style="--c:${nb?.color || 'var(--c-home)'}">
      <b>${p.content?.pinned ? '📌 ' : ''}${esc(p.title || 'Başlıksız')}</b>
      <small>${esc(txt.slice(0, 90))}</small>
      <span class="pmeta">${new Date(p.updated).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}${todo}</span>
    </button>`;
  }).join('');
}

function emptyEditor() { st.root.querySelector('#noteEd').innerHTML = '<div class="placeholder"><div><div class="big">✎</div>Bir sayfa seç ya da yeni sayfa oluştur</div></div>'; }

async function addNotebook() {
  const v = await modal('Yeni not defteri', [{ name: 'n', label: 'Ad', placeholder: 'ör. İş, Okul, Tarifler' }], { ok: 'Oluştur' });
  if (!v?.n?.trim()) return;
  const nb = { id: uid(), name: v.n.trim(), color: NB_COLORS[st.nbs.length % NB_COLORS.length] };
  st.nbs.push(nb); nbStore.save(st.nbs); st.nb = nb.id; renderAll();
}
function nbMenu(btn) {
  const nb = st.nbs.find(n => n.id === btn.dataset.nb);
  popup(btn, [
    { label: '✎ Yeniden adlandır', run: async () => { const v = await modal('Not defterini yeniden adlandır', [{ name: 'n', label: 'Ad', value: nb.name }], { ok: 'Kaydet' }); if (v?.n?.trim()) { nb.name = v.n.trim(); nbStore.save(st.nbs); renderAll(); } } },
    { label: '🎨 Rengi değiştir', run: () => { nb.color = NB_COLORS[(NB_COLORS.indexOf(nb.color) + 1) % NB_COLORS.length]; nbStore.save(st.nbs); renderAll(); } },
    '-',
    { label: '🗑 Sil (sayfalar Genel\'e taşınır)', run: async () => {
      if (nb.id === 'genel') { toast('Genel defter silinemez'); return; }
      if (!await confirmBox('Not defteri silinsin mi?', 'İçindeki sayfalar Genel defterine taşınır.', 'Sil')) return;
      for (const p of await pages()) if (p.content?.notebook === nb.id) { p.content.notebook = 'genel'; p.updated = Date.now(); await store.put(p); }
      st.nbs = st.nbs.filter(n => n !== nb); nbStore.save(st.nbs); st.nb = 'all'; scheduleSync(); renderAll();
    } },
  ]);
}

async function addPage(tpl = 'blank') {
  const t = TEMPLATES[tpl];
  const today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const f = { id: uid(), type: 'note', title: tpl === 'blank' ? '' : (tpl === 'daily' ? today : t.t), content: { html: t.html.replaceAll('{tarih}', today), notebook: st.nb === 'all' ? 'genel' : st.nb }, created: Date.now(), updated: Date.now() };
  await store.put(f); scheduleSync();
  st.page = f.id; await renderAll(); openPage(f.id, true);
}

async function openPage(id, focusTitle = false) {
  await flush();
  const p = await store.get(id); if (!p) { emptyEditor(); return; }
  st.page = id; renderPages();
  st.root.querySelector('.notes-app').classList.add('reading');
  const nbOpts = st.nbs.map(n => `<option value="${esc(n.id)}" ${n.id === (p.content?.notebook || 'genel') ? 'selected' : ''}>${esc(n.name)}</option>`).join('');
  const box = st.root.querySelector('#noteEd');
  box.innerHTML = `
    <div class="ntools">
      <button class="icon-btn mobile-only" data-n="back">←</button>
      <button data-c="formatBlock" data-v="h2" title="Başlık">H</button><button data-c="bold" title="Kalın"><b>K</b></button><button data-c="italic" title="İtalik"><i>İ</i></button><button data-c="underline" title="Altı çizili"><u>A</u></button><button data-c="strikeThrough" title="Üstü çizili"><s>S</s></button>
      <button data-c="hiliteColor" data-v="#fde68a" title="Vurgula">🖍</button>
      <button data-c="insertUnorderedList" title="Liste">•</button><button data-n="todo" title="Yapılacak kutusu">☑</button>
      <button data-n="table" title="Tablo">▦</button><label title="Resim ekle">🖼<input type="file" accept="image/*" hidden id="nImg"></label>
      <button data-n="stamp" title="Tarih/saat damgası">🕒</button>
      <button data-n="totasks" title="Yapılacak kutularını Görevler'e aktar">☑➜ Görevlere</button>
      <span class="spacer"></span>
      <select id="nNb" title="Not defteri">${nbOpts}</select>
      <button data-n="pin" title="Sabitle">${p.content?.pinned ? '📌 Sabit' : '📌'}</button>
      <button data-n="del" title="Sayfayı sil">🗑</button>
    </div>
    <div class="nsheet">
      <input class="ntitle" placeholder="Başlık" value="${esc(p.title)}">
      <p class="ndate">${new Date(p.created).toLocaleString('tr-TR', { dateStyle: 'full', timeStyle: 'short' })}</p>
      ${p.content?.audio ? '<div class="naudio"><span>🎙 Toplantı ses kaydı</span><audio controls preload="metadata"></audio><button class="btn small" data-n="dlaudio">İndir</button></div>' : ''}
      <div class="nbody" contenteditable="true" spellcheck="true">${p.content?.html || '<p><br></p>'}</div>
    </div>`;
  const title = box.querySelector('.ntitle'), body = box.querySelector('.nbody');
  if (p.content?.audio) blobs.get('audio-' + id).then(b => {
    const a = box.querySelector('.naudio audio');
    if (b && a) { a.src = URL.createObjectURL(b); box.querySelector('[data-n=dlaudio]').onclick = () => download((p.title || 'toplanti') + '.webm', b); }
    else box.querySelector('.naudio').innerHTML = '<span>🎙 Ses kaydı bu cihazda değil (yalnızca kaydedildiği cihazda saklanır)</span>';
  });
  // Dökümdeki zaman damgasına tıklayınca sese git
  body.addEventListener('click', e => { const t = e.target.closest('.tr-line time'); const a = box.querySelector('.naudio audio'); if (t && a?.src) { const [m, s2] = t.textContent.split(':').map(Number); a.currentTime = m * 60 + s2; a.play(); } });
  st.editor = { id, title, body, nbSel: box.querySelector('#nNb'), pinned: !!p.content?.pinned, created: p.created };
  const changed = () => { clearTimeout(st.saveT); st.saveT = setTimeout(flush, 600); };
  title.oninput = changed; body.oninput = changed; st.editor.nbSel.onchange = () => { changed(); flush().then(renderAll); };
  body.addEventListener('click', e => { const li = e.target.closest('ul.todo > li'); if (li && e.target === li && e.offsetX < 26) { li.classList.toggle('done'); changed(); } });
  body.addEventListener('paste', e => { const img = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (img) { e.preventDefault(); readAsDataURL(img.getAsFile()).then(src => { document.execCommand('insertImage', false, src); changed(); }); } });
  body.addEventListener('keydown', e => {
    // Markdown kısayolları: "[] " yapılacak, "# " başlık, "- " liste
    if (e.key !== ' ') return;
    const sel = getSelection(); const n = sel.anchorNode; if (!n || n.nodeType !== 3) return;
    const before = n.nodeValue.slice(0, sel.anchorOffset);
    const map = { '[]': 'todo', '#': 'h2', '##': 'h3', '-': 'ul', '*': 'ul', '1.': 'ol' };
    const k = map[before.trim()]; if (!k || before.trim() !== before.replace(/ /g, ' ').trim() || n.parentElement.closest('li')) return;
    e.preventDefault(); n.nodeValue = n.nodeValue.slice(sel.anchorOffset);
    if (k === 'todo') document.execCommand('insertHTML', false, '<ul class="todo"><li><br></li></ul>');
    else if (k === 'ul') document.execCommand('insertUnorderedList'); else if (k === 'ol') document.execCommand('insertOrderedList');
    else document.execCommand('formatBlock', false, k);
    changed();
  });
  box.querySelector('.ntools').onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { body.focus(); document.execCommand(b.dataset.c, false, b.dataset.v || null); changed(); return; }
    const n = b.dataset.n;
    if (n === 'back') { st.root.querySelector('.notes-app').classList.remove('reading'); return; }
    if (n === 'todo') { body.focus(); document.execCommand('insertHTML', false, '<ul class="todo"><li><br></li></ul>'); changed(); }
    if (n === 'table') { body.focus(); document.execCommand('insertHTML', false, '<table><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></table><p><br></p>'); changed(); }
    if (n === 'stamp') { body.focus(); document.execCommand('insertText', false, new Date().toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }) + ' — '); changed(); }
    if (n === 'totasks') { await flush(true); const { tasksFromNote } = await import('./tasks.js'); tasksFromNote(id, title.value || 'Not', body.innerHTML); return; }
        if (n === 'pin') { st.editor.pinned = !st.editor.pinned; b.textContent = st.editor.pinned ? '📌 Sabit' : '📌'; await flush(true); renderPages(); }
    if (n === 'del') {
      if (!await confirmBox('Sayfa silinsin mi?', 'Bu işlem geri alınamaz.', 'Sil')) return;
      const f = await store.get(id); clearTimeout(st.saveT); st.editor = null;
      await store.remove(id); blobs.remove('audio-' + id).catch(() => {}); markDeleted(f); st.page = null; await renderAll(); emptyEditor(); toast('Sayfa silindi');
    }
  };
  box.querySelector('#nImg').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { body.focus(); document.execCommand('insertImage', false, await readAsDataURL(f)); changed(); } };
  if (focusTitle) title.focus(); else body.focus();
}

async function flush(force = false) {
  clearTimeout(st?.saveT);
  const e = st?.editor; if (!e) return;
  const p = await store.get(e.id); if (!p) return;
  const html = e.body.innerHTML, title = e.title.value.trim();
  if (!force && p.content?.html === html && p.title === title && p.content?.notebook === e.nbSel.value && !!p.content?.pinned === e.pinned) return;
  p.title = title; p.content = { ...p.content, html, notebook: e.nbSel.value, pinned: e.pinned }; p.updated = Date.now();
  await store.put(p); scheduleSync(); renderPages(); renderTags(); renderNotebooks();
}
export const flushNotes = () => flush();
