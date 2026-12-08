// Yapılacaklar modülü (Microsoft To Do muadili)
// Görevler ve listeler dosya deposunda tutulur (tür: task / tasklist), giriş yapılmışsa buluta eşitlenir.
import { store, uid, esc, toast } from './store.js';
import { scheduleSync, markDeleted } from './cloud.js';
import { modal, confirmBox, popup } from './ui.js';

const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return ymd(d); };
const SMART = [
  ['gunum', '☀', 'Günüm', '#fbbf24'], ['onemli', '★', 'Önemli', '#f472b6'], ['planli', '▦', 'Planlanan', '#38bdf8'],
  ['tumu', '∞', 'Tümü', '#a78bfa'], ['tamam', '✓', 'Tamamlanan', '#34d399'], ['gorevler', '⌂', 'Görevler', '#60a5fa'],
];
const LIST_COLORS = ['#60a5fa', '#34d399', '#f472b6', '#fbbf24', '#fb7c4a', '#a78bfa', '#2dd4bf', '#f87171'];
const REC = { none: 'Tekrarlanmaz', daily: 'Her gün', weekdays: 'Hafta içi', weekly: 'Her hafta', monthly: 'Her ay', yearly: 'Her yıl' };
const K_FIRED = 'masa-ofis-task-reminded';

async function all() { const f = await store.all(); return { tasks: f.filter(x => x.type === 'task'), lists: f.filter(x => x.type === 'tasklist').sort((a, b) => a.created - b.created) }; }
async function save(f) { f.updated = Date.now(); const fresh = await store.get(f.id); if (fresh) { f.synced = fresh.synced; f.owner = fresh.owner; } await store.put(f); scheduleSync(); refreshBadge(); }

// Diğer modüllerden görev oluşturma (e-posta, toplantı notu…)
export async function createTask({ title, note = '', list = null, due = '', important = false, myDay = false, source = null }) {
  const t = { id: uid(), type: 'task', title: title.trim().slice(0, 300), created: Date.now(), updated: Date.now(), content: { list, done: false, important, myDay: myDay ? ymd() : '', due, remind: '', rec: 'none', steps: [], note, source } };
  await store.put(t); scheduleSync(); refreshBadge();
  if (st && !st.root.hidden) render();
  return t;
}

const isToday = t => t.content.myDay === ymd() || (t.content.due && t.content.due <= ymd());
export async function todayTasks() { return (await all()).tasks.filter(t => !t.content.done && isToday(t)).sort((a, b) => (a.content.due || '9').localeCompare(b.content.due || '9')); }
export async function refreshBadge() {
  const b = document.getElementById('taskBadge'); if (!b) return;
  const n = (await todayTasks()).length; b.hidden = !n; b.textContent = n;
}

// ---------- Ekran ----------
let st = null;
export function showTasks(root) {
  if (!st || st.root !== root) st = { root, view: localStorage.getItem('masa-ofis-task-view') || 'gunum', sel: null, showDone: false, q: '' };
  const openId = sessionStorage.getItem('masa-ofis-open-task'); if (openId) { sessionStorage.removeItem('masa-ofis-open-task'); st.view = 'tumu'; st.sel = openId; st.showDone = true; }
  root.innerHTML = `
    <div class="tasks-app">
      <aside class="tk-side">
        <input type="search" class="field" id="tkSearch" placeholder="Görevlerde ara…">
        <nav id="tkSmart"></nav><hr><nav id="tkLists"></nav>
        <button class="btn ghost small" id="tkNewList">＋ Yeni liste</button>
      </aside>
      <section class="tk-main">
        <header class="tk-head"><span class="tk-ico" id="tkIco"></span><div><h2 id="tkTitle"></h2><small id="tkSub"></small></div><span class="spacer"></span><button class="icon-btn" id="tkMore" title="Liste seçenekleri">⋯</button></header>
        <form class="tk-add" id="tkAdd"><span>＋</span><input id="tkAddIn" placeholder="Görev ekle — ör. “Raporu gönder yarın”" autocomplete="off"><button class="btn grad small">Ekle</button></form>
        <div class="tk-items" id="tkItems"></div>
      </section>
      <aside class="tk-detail" id="tkDetail" hidden></aside>
    </div>`;
  const $ = s => root.querySelector(s);
  $('#tkSmart').onclick = $('#tkLists').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { st.view = b.dataset.v; st.q = ''; $('#tkSearch').value = ''; localStorage.setItem('masa-ofis-task-view', st.view); st.sel = null; render(); } };
  $('#tkSearch').oninput = e => { st.q = e.target.value.trim().toLocaleLowerCase('tr'); render(); };
  $('#tkNewList').onclick = newList;
  $('#tkMore').onclick = e => listMenu(e.currentTarget);
  $('#tkAdd').onsubmit = async e => {
    e.preventDefault();
    const inp = $('#tkAddIn'); let title = inp.value.trim(); if (!title) return;
    // Doğal dil: "bugün", "yarın", "haftaya", "!" (önemli)
    let due = '', important = false;
    title = title.replace(/\s+(bugün|yarın|haftaya)$/i, (m, w) => { due = { bugün: ymd(), yarın: addDays(ymd(), 1), haftaya: addDays(ymd(), 7) }[w.toLocaleLowerCase('tr')]; return ''; });
    if (/!$/.test(title)) { important = true; title = title.replace(/\s*!$/, ''); }
    const v = st.view, list = v.startsWith('l:') ? v.slice(2) : null;
    await createTask({ title, list, due: due || (v === 'planli' ? ymd() : ''), important: important || v === 'onemli', myDay: v === 'gunum' });
    inp.value = ''; inp.focus();
  };
  $('#tkItems').onclick = async e => {
    const row = e.target.closest('[data-id]'); if (!row) { if (e.target.closest('.tk-donehead')) { st.showDone = !st.showDone; render(); } return; }
    const t = await store.get(row.dataset.id); if (!t) return;
    if (e.target.closest('.tk-check')) return toggleDone(t);
    if (e.target.closest('.tk-star')) { t.content.important = !t.content.important; await save(t); return render(); }
    st.sel = t.id; render();
  };
  render(); refreshBadge();
}

function viewInfo(v, lists) {
  const s = SMART.find(x => x[0] === v); if (s) return { ico: s[1], name: s[2], color: s[3] };
  const l = lists.find(x => 'l:' + x.id === v); return l ? { ico: l.content?.emoji || '☰', name: l.title, color: l.content?.color || LIST_COLORS[0], list: l } : { ico: '⌂', name: 'Görevler', color: '#60a5fa' };
}
function inView(t, v) {
  const c = t.content;
  if (v === 'tamam') return c.done;
  if (v === 'gunum') return isToday(t) || (c.done && c.myDay === ymd());
  if (v === 'onemli') return c.important;
  if (v === 'planli') return !!c.due && !c.done;
  if (v === 'tumu') return !c.done;
  if (v === 'gorevler') return !c.list;
  return c.list === v.slice(2);
}
const dueLabel = d => {
  if (!d) return '';
  const t = ymd(); if (d === t) return 'Bugün'; if (d === addDays(t, 1)) return 'Yarın'; if (d === addDays(t, -1)) return 'Dün';
  return new Date(d + 'T12:00').toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
};

async function render() {
  if (!st) return;
  const $ = s => st.root.querySelector(s); if (!$('#tkItems')) return;
  const { tasks, lists } = await all();
  const today = ymd();
  // Kenar çubuğu
  const count = v => tasks.filter(t => !t.content.done && inView(t, v)).length;
  $('#tkSmart').innerHTML = SMART.map(([k, ico, n, c]) => `<button data-v="${k}" class="${st.view === k ? 'on' : ''}" style="--c:${c}"><span class="i">${ico}</span>${n}<em>${k === 'tamam' ? '' : count(k) || ''}</em></button>`).join('');
  $('#tkLists').innerHTML = lists.map(l => `<button data-v="l:${l.id}" class="${st.view === 'l:' + l.id ? 'on' : ''}" style="--c:${l.content?.color || LIST_COLORS[0]}"><span class="i">${esc(l.content?.emoji || '☰')}</span>${esc(l.title)}<em>${count('l:' + l.id) || ''}</em></button>`).join('');
  const info = viewInfo(st.view, lists);
  $('#tkIco').textContent = info.ico; $('#tkIco').style.setProperty('--c', info.color); $('#tkTitle').textContent = st.q ? `“${st.q}” araması` : info.name;
  $('#tkSub').textContent = st.view === 'gunum' ? new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  $('#tkMore').hidden = !info.list;
  $('#tkAdd').hidden = st.view === 'tamam' || !!st.q;
  st.root.querySelector('.tasks-app').style.setProperty('--tc', info.color);

  let shown = st.q ? tasks.filter(t => (t.title + ' ' + (t.content.note || '')).toLocaleLowerCase('tr').includes(st.q)) : tasks.filter(t => inView(t, st.view));
  const listName = id => lists.find(l => l.id === id)?.title || 'Görevler';
  const row = t => {
    const c = t.content, steps = c.steps?.length ? `${c.steps.filter(s => s.done).length}/${c.steps.length}` : '';
    const meta = [
      (st.view.startsWith('l:') ? '' : `<span>${esc(listName(c.list))}</span>`),
      c.myDay === today && st.view !== 'gunum' ? '<span>☀ Günüm</span>' : '',
      c.due ? `<span class="${!c.done && c.due < today ? 'late' : c.due === today ? 'today' : ''}">📅 ${dueLabel(c.due)}</span>` : '',
      c.remind ? `<span>🔔 ${new Date(c.remind).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : '',
      c.rec && c.rec !== 'none' ? '<span>↻</span>' : '', steps ? `<span>☰ ${steps}</span>` : '', c.note ? '<span>🗒</span>' : '', c.source?.kind === 'mail' ? '<span>✉ E-posta</span>' : c.source?.kind === 'note' ? '<span>✎ Not</span>' : '',
    ].filter(Boolean).join('<i>·</i>');
    return `<div class="tk-row ${c.done ? 'done' : ''} ${st.sel === t.id ? 'on' : ''}" data-id="${t.id}">
      <button class="tk-check" title="${c.done ? 'Tamamlanmadı yap' : 'Tamamla'}" aria-label="Tamamla"></button>
      <div class="tk-t"><b>${esc(t.title)}</b>${meta ? `<small>${meta}</small>` : ''}</div>
      <button class="tk-star ${c.important ? 'on' : ''}" title="Önemli">${c.important ? '★' : '☆'}</button></div>`;
  };
  let html = '';
  if (st.view === 'planli' && !st.q) {
    const groups = [['Gecikmiş', t => t.content.due < today], ['Bugün', t => t.content.due === today], ['Yarın', t => t.content.due === addDays(today, 1)], ['Bu hafta', t => t.content.due <= addDays(today, 7)], ['Daha sonra', () => true]];
    const rest = [...shown].sort((a, b) => a.content.due.localeCompare(b.content.due));
    for (const [g, fn] of groups) { const part = rest.filter(t => !t._g && fn(t)); part.forEach(t => { t._g = 1; }); if (part.length) html += `<p class="tk-group">${g} <em>${part.length}</em></p>` + part.map(row).join(''); }
  } else if (st.view === 'tamam') {
    html = shown.sort((a, b) => (b.content.doneAt || 0) - (a.content.doneAt || 0)).map(row).join('');
  } else {
    const open = shown.filter(t => !t.content.done).sort((a, b) => b.created - a.created), done = shown.filter(t => t.content.done).sort((a, b) => (b.content.doneAt || 0) - (a.content.doneAt || 0));
    html = open.map(row).join('');
    if (done.length) html += `<button class="tk-donehead">${st.showDone ? '▾' : '▸'} Tamamlanan <em>${done.length}</em></button>` + (st.showDone ? done.map(row).join('') : '');
  }
  $('#tkItems').innerHTML = html || `<div class="tk-empty"><div class="big">${info.ico}</div><b>${st.view === 'gunum' ? 'Bugüne odaklan' : st.q ? 'Sonuç yok' : 'Burada görev yok'}</b><small>${st.view === 'gunum' ? 'Bugün yapmak istediklerini ekle. Son tarihi bugün olanlar da burada görünür.' : 'Yukarıdan yeni görev ekleyebilirsin.'}</small></div>`;
  renderDetail(tasks.find(t => t.id === st.sel), lists);
}

async function toggleDone(t) {
  const c = t.content; c.done = !c.done; c.doneAt = c.done ? Date.now() : null;
  await save(t);
  if (c.done && c.rec && c.rec !== 'none') {
    // Tekrarlayan görev: bir sonraki tekrarı oluştur
    const base = c.due || ymd(); let next;
    if (c.rec === 'daily') next = addDays(base, 1);
    else if (c.rec === 'weekdays') { next = addDays(base, 1); while ([0, 6].includes(new Date(next + 'T12:00').getDay())) next = addDays(next, 1); }
    else if (c.rec === 'weekly') next = addDays(base, 7);
    else { const d = new Date(base + 'T12:00'); c.rec === 'monthly' ? d.setMonth(d.getMonth() + 1) : d.setFullYear(d.getFullYear() + 1); next = ymd(d); }
    const shift = c.remind ? new Date(c.remind).getTime() + (new Date(next + 'T12:00') - new Date(base + 'T12:00')) : null;
    const n = await createTask({ title: t.title, note: c.note, list: c.list, due: next, important: c.important });
    n.content.rec = c.rec; n.content.steps = (c.steps || []).map(s => ({ ...s, done: false })); n.content.remind = shift ? toLocalInput(new Date(shift)) : ''; await save(n);
    toast(`Tamamlandı · sonraki: ${dueLabel(next)}`);
  } else if (c.done) { toast('Görev tamamlandı ✓'); try { navigator.vibrate?.(20); } catch {} }
  render();
}
const toLocalInput = d => `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

function renderDetail(t, lists) {
  const box = st.root.querySelector('#tkDetail');
  st.root.querySelector('.tasks-app').classList.toggle('detail', !!t);
  if (!t) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  const c = t.content;
  box.innerHTML = `
    <div class="tkd-head"><button class="tk-check ${c.done ? 'on' : ''}" data-a="done"></button><textarea class="tkd-title" rows="1">${esc(t.title)}</textarea><button class="tk-star ${c.important ? 'on' : ''}" data-a="star">${c.important ? '★' : '☆'}</button></div>
    <div class="tkd-steps">${(c.steps || []).map(s => `<div class="tkd-step ${s.done ? 'done' : ''}" data-s="${s.id}"><button class="tk-check small ${s.done ? 'on' : ''}" data-a="sdone"></button><input value="${esc(s.t)}" data-a="sedit"><button class="icon-btn" data-a="sdel" title="Adımı sil">✕</button></div>`).join('')}
      <form class="tkd-addstep"><span>＋</span><input placeholder="Adım ekle"></form></div>
    <div class="tkd-card"><button class="tkd-opt ${c.myDay === ymd() ? 'on' : ''}" data-a="myday">☀ ${c.myDay === ymd() ? 'Günüme eklendi' : 'Günüme ekle'}</button></div>
    <div class="tkd-card">
      <label class="tkd-f"><span>📅 Son tarih</span><input type="date" value="${c.due || ''}" data-f="due"></label>
      <div class="tkd-quick"><button data-due="0">Bugün</button><button data-due="1">Yarın</button><button data-due="7">Haftaya</button>${c.due ? '<button data-due="x">Kaldır</button>' : ''}</div>
      <label class="tkd-f"><span>🔔 Hatırlat</span><input type="datetime-local" value="${c.remind || ''}" data-f="remind"></label>
      <label class="tkd-f"><span>↻ Tekrar</span><select data-f="rec">${Object.entries(REC).map(([k, l]) => `<option value="${k}" ${c.rec === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="tkd-f"><span>☰ Liste</span><select data-f="list"><option value="">Görevler</option>${lists.map(l => `<option value="${l.id}" ${c.list === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></label>
    </div>
    ${c.source?.kind === 'mail' ? `<div class="tkd-card"><button class="tkd-opt" data-a="src">✉ E-postayı aç: ${esc(c.source.subject || '')}</button></div>` : c.source?.kind === 'note' ? `<div class="tkd-card"><button class="tkd-opt" data-a="src">✎ Notu aç: ${esc(c.source.title || '')}</button></div>` : ''}
    <textarea class="tkd-note" placeholder="Not ekle">${esc(c.note || '')}</textarea>
    <footer class="tkd-foot"><button class="icon-btn" data-a="close" title="Kapat">⇥</button><small>${new Date(t.created).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} tarihinde oluşturuldu</small><button class="icon-btn danger" data-a="del" title="Görevi sil">🗑</button></footer>`;
  const upd = async fn => { const f = await store.get(t.id); if (!f) return; fn(f.content, f); await save(f); render(); };
  const ta = box.querySelector('.tkd-title'); const grow = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }; grow();
  ta.oninput = grow; ta.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ta.blur(); } };
  ta.onchange = () => { const v = ta.value.trim(); if (v) upd((c, f) => { f.title = v; }); };
  box.querySelector('.tkd-note').onchange = e => upd(c => { c.note = e.target.value; });
  box.querySelector('.tkd-addstep').onsubmit = e => { e.preventDefault(); const v = e.target.querySelector('input').value.trim(); if (v) upd(c => { (c.steps ||= []).push({ id: uid(), t: v, done: false }); }).then(() => st.root.querySelector('.tkd-addstep input')?.focus()); };
  box.querySelectorAll('[data-f]').forEach(el => el.onchange = () => upd(c => {
    const k = el.dataset.f; c[k] = el.value || (k === 'list' ? null : '');
    if (k === 'remind' && el.value && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  }));
  box.querySelectorAll('[data-s] input').forEach(inp => inp.onchange = () => upd(c => { const s = c.steps.find(x => x.id === inp.closest('[data-s]').dataset.s); if (s) s.t = inp.value; }));
  box.onclick = async e => {
    const q = e.target.closest('[data-due]'); if (q) return upd(c => { c.due = q.dataset.due === 'x' ? '' : addDays(ymd(), +q.dataset.due); });
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a || a === 'sedit') return;
    const sid = e.target.closest('[data-s]')?.dataset.s;
    if (a === 'done') { const f = await store.get(t.id); return toggleDone(f); }
    if (a === 'star') return upd(c => { c.important = !c.important; });
    if (a === 'myday') return upd(c => { c.myDay = c.myDay === ymd() ? '' : ymd(); });
    if (a === 'sdone') return upd(c => { const s = c.steps.find(x => x.id === sid); s.done = !s.done; });
    if (a === 'sdel') return upd(c => { c.steps = c.steps.filter(x => x.id !== sid); });
    if (a === 'close') { st.sel = null; return render(); }
    if (a === 'src') { const s = c.source; if (s.kind === 'mail') { const { openMessageById } = await import('./mail.js'); openMessageById(s.id, s.provider); } else { sessionStorage.setItem('masa-ofis-open-note', s.id); location.hash = '#notlar'; } return; }
    if (a === 'del' && await confirmBox('Görev silinsin mi?', t.title, 'Sil')) { const f = await store.get(t.id); await store.remove(t.id); markDeleted(f); st.sel = null; toast('Görev silindi'); refreshBadge(); render(); }
  };
}

async function newList() {
  const v = await modal('Yeni liste', [{ name: 'n', label: 'Liste adı', placeholder: 'ör. Market, İş, Proje X' }, { name: 'e', label: 'Simge (isteğe bağlı)', placeholder: '🛒' }], { ok: 'Oluştur' });
  if (!v?.n.trim()) return;
  const { lists } = await all();
  const l = { id: uid(), type: 'tasklist', title: v.n.trim(), created: Date.now(), updated: Date.now(), content: { color: LIST_COLORS[lists.length % LIST_COLORS.length], emoji: v.e.trim().slice(0, 4) } };
  await store.put(l); scheduleSync(); st.view = 'l:' + l.id; render();
}
async function listMenu(anchor) {
  const id = st.view.slice(2), l = await store.get(id); if (!l) return;
  popup(anchor, [
    { label: '✎ Yeniden adlandır', run: async () => { const v = await modal('Listeyi yeniden adlandır', [{ name: 'n', label: 'Ad', value: l.title }, { name: 'e', label: 'Simge', value: l.content?.emoji || '' }], { ok: 'Kaydet' }); if (v?.n.trim()) { l.title = v.n.trim(); l.content = { ...l.content, emoji: v.e.trim().slice(0, 4) }; await save(l); render(); } } },
    { label: '🎨 Renk değiştir', run: async () => { l.content = { ...l.content, color: LIST_COLORS[(LIST_COLORS.indexOf(l.content?.color) + 1) % LIST_COLORS.length] }; await save(l); render(); } },
    { label: '✓ Tamamlananları temizle', run: async () => { const { tasks } = await all(); for (const t of tasks.filter(x => x.content.list === id && x.content.done)) { await store.remove(t.id); markDeleted(t); } render(); } },
    { label: '🗑 Listeyi sil', run: async () => {
      if (!await confirmBox('Liste silinsin mi?', 'İçindeki görevler de silinir.', 'Sil')) return;
      const { tasks } = await all(); for (const t of tasks.filter(x => x.content.list === id)) { await store.remove(t.id); markDeleted(t); }
      await store.remove(id); markDeleted(l); st.view = 'gorevler'; render(); refreshBadge();
    } },
  ]);
}
export function rerenderTasks() { if (st && !st.root.hidden) render(); refreshBadge(); }

// ---------- Hatırlatmalar ----------
let timer = null;
export function startTaskReminders() {
  if (timer) return;
  const check = async () => {
    let fired; try { fired = JSON.parse(localStorage.getItem(K_FIRED)) || {}; } catch { fired = {}; }
    const now = Date.now();
    for (const t of (await all()).tasks) {
      const r = t.content.remind; if (!r || t.content.done) continue;
      const at = new Date(r).getTime(), key = t.id + '|' + r;
      if (fired[key] || at > now || now - at > 6 * 3600e3) continue;
      fired[key] = now;
      toast(`🔔 Görev: ${t.title}`);
      if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('Masa Ofis · Görev', { body: t.title, icon: 'icons/icon.svg', tag: key }); } catch {} }
    }
    for (const k of Object.keys(fired)) if (now - fired[k] > 14 * 864e5) delete fired[k];
    try { localStorage.setItem(K_FIRED, JSON.stringify(fired)); } catch {}
  };
  check(); timer = setInterval(check, 30000);
  refreshBadge();
}

// Bir notun yapılacaklar kutularını görevlere aktar
export async function tasksFromNote(noteId, noteTitle, html) {
  const d = document.createElement('div'); d.innerHTML = html;
  const items = [...d.querySelectorAll('ul.todo > li:not(.done)')].map(li => li.textContent.trim()).filter(Boolean);
  if (!items.length) { toast('Bu notta tamamlanmamış yapılacak kutusu yok'); return 0; }
  const { lists } = await all();
  const v = await modal(`${items.length} görev aktarılacak`, [{ name: 'l', label: 'Liste', type: 'select', options: [['', 'Görevler'], ...lists.map(l => [l.id, l.title])] }, { name: 'd', label: 'Günüme ekle', type: 'checkbox', value: true }], { ok: 'Aktar', text: items.slice(0, 6).map(x => '• ' + x).join('\n') + (items.length > 6 ? `\n… ve ${items.length - 6} tane daha` : '') });
  if (!v) return 0;
  for (const t of items) await createTask({ title: t, list: v.l || null, myDay: v.d, source: { kind: 'note', id: noteId, title: noteTitle } });
  toast(`${items.length} görev eklendi`);
  return items.length;
}
