import { store, uid, toast, loadScript, LIBS, esc } from './store.js';
import { Writer } from './writer.js';
import { Sheet, sheetFromWorkbook, normalizeSheet } from './sheet.js';
import { Slides } from './slides.js';
import { initCloud, onCloud, scheduleSync, markDeleted } from './cloud.js';
import { openGallery } from './templates.js';
import { searchAll } from './search.js';
import { snapshot, openHistory } from './versions.js';
import { openShare, fetchShared, saveShared, sharedWithMe, rememberShared, forgetShared } from './share.js';
import { showTasks, todayTasks, startTaskReminders, rerenderTasks, createTask } from './tasks.js';
import { showStickies, stickyStrip, rerenderStickies, createSticky } from './sticky.js';
import { confirmBox } from './ui.js';
import { showCompany, destroyCharts } from './company.js';
import { applyAppearance, openAppearance } from './appearance.js';
import { load as loadCompany } from './company-data.js';
import { initAccountUI } from './account.js';
import { handleCallback, onMs } from './ms.js';
import { gHandleCallback, onGoogle } from './google.js';
import { connectedProviders } from './mail-providers.js';
import { showMail, openCompose, inboxPreview, openMessageById, colorFor, initials, startMailQueue } from './mail.js';
import { showCalendar, todayEvents, hm, startReminders } from './calendar.js';
import { showPeople } from './people.js';
import { showNotes, flushNotes } from './notes.js';
import { showPdf } from './pdf.js';
import { showMessages, stopMessages } from './messages.js';

const MODULES = { doc: Writer, sheet: Sheet, slides: Slides };
const TYPE_INFO = {
  doc: { letter: 'B', label: 'Belge', plural: 'Belgeler', untitled: 'Adsız belge', color: 'var(--c-doc)', route: 'belgeler' },
  sheet: { letter: 'T', label: 'Tablo', plural: 'Tablolar', untitled: 'Adsız tablo', color: 'var(--c-sheet)', route: 'tablolar' },
  slides: { letter: 'S', label: 'Sunum', plural: 'Sunumlar', untitled: 'Adsız sunum', color: 'var(--c-slides)', route: 'sunumlar' },
};
const ROUTES = { gorevler: 'tasks', yapiskan: 'sticky', ana: 'home', posta: 'mail', takvim: 'calendar', kisiler: 'people', notlar: 'notes', pdf: 'pdf', mesajlar: 'messages', belgeler: 'files', tablolar: 'files', sunumlar: 'files' };
const ROUTE_TYPE = { belgeler: 'doc', tablolar: 'sheet', sunumlar: 'slides' };
const $ = id => document.getElementById(id);
let current = null; // açık dosya { file, instance }
let filter = 'all', filesType = 'doc';

// ---------- Dosya kartları ----------
const relTime = t => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'şimdi';
  if (s < 3600) return Math.floor(s / 60) + ' dk önce';
  if (s < 86400) return Math.floor(s / 3600) + ' sa önce';
  if (s < 604800) return Math.floor(s / 86400) + ' gün önce';
  return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
};
function preview(f) {
  if (f.type === 'doc') {
    const txt = (f.content?.html || '').replace(/<(h1|h2|h3)[^>]*>/g, '<b style="font-size:9px">').replace(/<\/(h1|h2|h3)>/g, '</b><br>').replace(/<(?!\/?b|br)[^>]+>/g, ' ').slice(0, 600);
    return `<div class="sheetlet">${txt}</div>`;
  }
  if (f.type === 'sheet') {
    const cells = normalizeSheet(f.content).sheets[0].cells;
    const rows = [];
    for (let r = 1; r <= 9; r++) { const row = []; for (const c of 'ABCD') row.push(esc(String(cells[c + r] ?? '').slice(0, 10))); rows.push(`<tr>${row.map(v => `<td style="border:1px solid #2a2e38;padding:1px 3px;height:9px">${v.startsWith('=') ? '<i>ƒx</i>' : v}</td>`).join('')}</tr>`); }
    return `<div class="sheetlet dark" style="padding:0"><table style="border-collapse:collapse;width:100%;font-size:6px">${rows.join('')}</table></div>`;
  }
  const s = f.content?.slides?.[0];
  const title = s?.els?.find(e => e.type === 'text')?.html?.replace(/<[^>]+>/g, '') || '';
  return `<div class="sheetlet" style="background:${esc(s?.bg || '#fff')};display:grid;place-items:center;text-align:center;font-size:11px;font-weight:700;color:${esc(s?.els?.[0]?.color || '#111')}">${esc(title.slice(0, 60))}</div>`;
}
function fileCards(files, emptyMsg) {
  if (!files.length) return `<div class="empty"><b>${emptyMsg[0]}</b>${emptyMsg[1]}</div>`;
  return files.map(f => `
    <div class="fcard" data-id="${f.id}" style="--c:${TYPE_INFO[f.type].color}" tabindex="0">
      <div class="thumb-area">${preview(f)}</div>
      <div class="meta"><span class="ftype" style="--c:${TYPE_INFO[f.type].color}">${TYPE_INFO[f.type].letter}</span><span class="n"><b>${esc(f.title)}</b><small>${relTime(f.updated)}</small></span></div>
      <button class="del" data-del="${f.id}" title="Sil" aria-label="Sil">✕</button>
    </div>`).join('');
}
async function handleFileClick(e) {
  const del = e.target.closest('[data-del]');
  if (del) {
    e.stopPropagation();
    if (confirm('Bu dosya kalıcı olarak silinsin mi?')) { const f = await store.get(del.dataset.del); await store.remove(del.dataset.del); markDeleted(f); refresh(); toast('Dosya silindi'); }
    return;
  }
  const card = e.target.closest('.fcard');
  if (card) openFile(card.dataset.id);
}
$('fileList').addEventListener('click', handleFileClick);
$('filesGrid').addEventListener('click', handleFileClick);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList?.contains('fcard')) openFile(e.target.dataset.id); });

async function renderHome() {
  const all = (await store.all()).filter(f => TYPE_INFO[f.type]).sort((a, b) => b.updated - a.updated);
  const files = all.filter(f => filter === 'all' || f.type === filter).slice(0, 12);
  $('fileList').innerHTML = fileCards(files, ['Masan boş', 'Yukarıdan bir belge, tablo ya da sunum başlat.']);
  const h = new Date().getHours();
  $('greeting').textContent = h < 6 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
  $('todayLabel').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }) + ` · ${all.length} dosya`;
  renderWidgets();
  stickyStrip($('skStrip'));
  const sw = sharedWithMe();
  $('sharedBox').hidden = !sw.length;
  $('sharedRow').innerHTML = sw.map(x => `<a class="shared-chip" href="#paylas/${esc(x.token)}" style="--c:${TYPE_INFO[x.type]?.color || 'var(--c-home)'}"><span class="ftype" style="--c:${TYPE_INFO[x.type]?.color || 'var(--c-home)'}">${TYPE_INFO[x.type]?.letter || '?'}</span><span><b>${esc(x.title)}</b><small>${x.mode === 'edit' ? '✎ Düzenleyebilirsin' : '👁 Görüntüleme'}</small></span></a>`).join('');
}
async function renderWidgets() {
  const wm = $('wMail').querySelector('.wbody'), wc = $('wCal').querySelector('.wbody');
  if (!connectedProviders().length) wm.innerHTML = `<div class="wempty">Outlook ya da Gmail hesabını bağla; e-postaların burada görünsün.<a class="btn grad small" href="#posta">Hesabı bağla</a></div>`;
  else {
    wm.innerHTML = '<div class="wempty">Yükleniyor…</div>';
    inboxPreview().then(r => {
      if (!r) { wm.innerHTML = '<div class="wempty">Gmail oturumunun süresi doldu.<a class="btn small" href="#posta">Yenile</a></div>'; return; }
      $('wMail').querySelector('h3').textContent = `Gelen kutusu${r.unread ? ` · ${r.unread} okunmamış` : ''}`;
      wm.innerHTML = r.items.length ? r.items.map(m => `<div class="wrow" data-mid="${esc(m.id)}" data-prov="${r.provider}"><span class="avatar" style="width:32px;height:32px;font-size:12px;background:${colorFor(m.from.address)}">${esc(initials(m.from.name || m.from.address))}</span><span class="t"><b style="${m.isRead ? 'font-weight:500' : ''}">${esc(m.from.name || m.from.address || '')}</b><small>${esc(m.subject || '(konu yok)')}</small></span><span class="when">${new Date(m.date).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span></div>`).join('') : '<div class="wempty">Gelen kutun boş 🎉</div>';
    }).catch(e => { wm.innerHTML = `<div class="wempty">${e.needLogin ? 'Oturum sona erdi.' : 'Yüklenemedi.'}<a class="btn small" href="#posta">Postaya git</a></div>`; });
  }
  wm.onclick = e => { const r = e.target.closest('[data-mid]'); if (r) openMessageById(r.dataset.mid, r.dataset.prov); };
  const evs = await todayEvents();
  wc.innerHTML = evs.length ? evs.map(e => `<div class="wrow" onclick="location.hash='#takvim'"><span class="when" style="min-width:48px">${e.allDay ? 'Tüm gün' : hm(e.start)}</span><span class="t"><b>${esc(e.title)}</b><small>${esc(e.location || (e.source === 'outlook' ? 'Outlook' : 'Bu cihaz'))}</small></span></div>`).join('')
    : `<div class="wempty">Bugün takviminde bir şey yok.<a class="btn small" href="#takvim">Etkinlik ekle</a></div>`;
  const tks = await todayTasks();
  $('wTasks').innerHTML = tks.length ? `<p class="wsub">Bugünkü görevler · ${tks.length}</p>` + tks.slice(0, 5).map(t => `<div class="wrow" data-task="${t.id}"><span class="tk-check" data-done title="Tamamla"></span><span class="t"><b>${esc(t.title)}</b>${t.content.due && t.content.due < new Date().toISOString().slice(0, 10) ? '<small style="color:var(--c-pdf)">Gecikti</small>' : ''}</span></div>`).join('') : '';
  $('wTasks').onclick = async e => {
    const r = e.target.closest('[data-task]'); if (!r) return;
    if (e.target.closest('[data-done]')) { const t = await store.get(r.dataset.task); t.content.done = true; t.content.doneAt = Date.now(); t.updated = Date.now(); await store.put(t); scheduleSync(); toast('Görev tamamlandı ✓'); rerenderTasks(); renderWidgets(); return; }
    location.hash = '#gorevler';
  };
}

async function renderFiles() {
  const info = TYPE_INFO[filesType];
  const q = $('filesSearch').value.trim().toLocaleLowerCase('tr');
  const all = (await store.all()).filter(f => f.type === filesType).sort((a, b) => b.updated - a.updated);
  const files = all.filter(f => !q || f.title.toLocaleLowerCase('tr').includes(q));
  $('filesTitle').textContent = info.plural;
  $('filesCount').textContent = `${all.length} ${info.label.toLocaleLowerCase('tr')}`;
  $('filesNew').textContent = `+ Yeni ${info.label.toLocaleLowerCase('tr')}`;
  $('filesGrid').innerHTML = fileCards(files, q ? ['Bulunamadı', `“${esc(q)}” ile eşleşen dosya yok.`] : [`Henüz ${info.label.toLocaleLowerCase('tr')} yok`, 'Sağ üstteki düğmeyle ilkini oluştur.']);
}
$('filesSearch').oninput = renderFiles;
$('filesNew').onclick = () => createFile(filesType);
$('filesTpl').onclick = () => openTemplates(filesType);
const openTemplates = type => openGallery((t, title, content) => createFile(t, title, content), { type, preview: f => preview(f) });
document.querySelector('[data-act="tpl"]').onclick = () => openTemplates();

document.querySelectorAll('[data-new]').forEach(b => b.onclick = () => createFile(b.dataset.new));
document.querySelector('[data-act="compose"]').onclick = () => openCompose();
document.querySelector('[data-act="meeting"]').onclick = () => { sessionStorage.setItem('masa-ofis-meeting', '1'); location.hash = '#notlar'; if (!$('notes').hidden) showNotes($('notes')); };
document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-filter]').forEach(x => x.classList.toggle('active', x === b));
  filter = b.dataset.filter; renderHome();
});
$('newMenuBtn').onclick = () => openPalette('yeni ');

async function createFile(type, title, content = null) {
  const file = { id: uid(), type, title: title || TYPE_INFO[type].untitled, content, created: Date.now(), updated: Date.now() };
  await store.put(file);
  location.hash = '#f/' + file.id;
}

// ---------- İçe aktarma ----------
$('importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const name = f.name.replace(/\.[^.]+$/, '');
  const ext = f.name.split('.').pop().toLowerCase();
  try {
    if (ext === 'docx') {
      await loadScript(LIBS.mammoth);
      const res = await window.mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() });
      createFile('doc', name, { html: res.value });
    } else if (ext === 'html') createFile('doc', name, { html: await f.text() });
    else if (ext === 'txt') createFile('doc', name, { html: (await f.text()).split('\n').map(l => `<p>${esc(l) || '<br>'}</p>`).join('') });
    else if (ext === 'pptx') { const { importPptx } = await import('./pptx-import.js'); toast('Sunum içe aktarılıyor…'); createFile('slides', name, await importPptx(f)); }
    else if (ext === 'pdf') { location.hash = '#pdf'; toast('PDF ekranında “PDF aç ve düzenle” ile açabilirsin'); }
    else if (['xlsx', 'xls', 'csv'].includes(ext)) {
      await loadScript(LIBS.xlsx);
      createFile('sheet', name, sheetFromWorkbook(window.XLSX.read(await f.arrayBuffer())));
    } else toast('Bu dosya türü desteklenmiyor');
  } catch (err) { console.error(err); toast('İçe aktarılamadı: ' + err.message); }
};

// ---------- Düzenleyici ----------
async function openFile(id, discard = false) {
  const file = await store.get(id);
  if (!file) { closeEditor(true); toast('Dosya bulunamadı'); location.hash = '#ana'; return; }
  if (location.hash !== '#f/' + id) history.pushState(null, '', '#f/' + id);
  closeEditor(discard);
  showView('editor');
  const info = TYPE_INFO[file.type];
  $('edIcon').textContent = info.letter; $('edIcon').style.setProperty('--c', info.color);
  $('titleInput').value = file.title;
  document.title = file.title + ' – Masa Ofis';
  for (const k of ['toolbar', 'edBody', 'edActions', 'statusBar']) $(k).innerHTML = '';
  setSaved(true);
  const ctx = {
    file, toolbar: $('toolbar'), body: $('edBody'), actions: $('edActions'), status: $('statusBar'),
    title: () => $('titleInput').value.trim() || info.untitled,
    changed: () => scheduleSave(),
  };
  current = { file, instance: MODULES[file.type](ctx) };
  snapshot(file).catch(() => {});
  const hb = document.createElement('button'); hb.className = 'btn'; hb.textContent = '🕘 Geçmiş'; hb.title = 'Sürüm geçmişi';
  hb.onclick = async () => { await saveNow(); const f = await store.get(file.id); openHistory(f, { current: () => current.instance.serialize(), onRestore: (content, title) => restoreVersion(file.id, content, title), onCopy: (title, content) => createFile(file.type, title, content) }); };
  const sb = document.createElement('button'); sb.className = 'btn grad'; sb.textContent = '⤴ Paylaş'; sb.title = 'Bağlantıyla paylaş';
  sb.onclick = async () => { await saveNow(); openShare(file.id, { compose: openCompose }); };
  $('edActions').prepend(hb, sb);
  // E-postayla gönder (belge ve tablo)
  if (file.type !== 'slides') {
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = '✉ E-postayla gönder';
    b.onclick = async () => { await saveNow(); sendFileByMail(file.id); };
    $('edActions').prepend(b);
  }
}
async function restoreVersion(id, content, title) {
  clearTimeout(saveTimer);
  const f = await store.get(id); if (!f) return;
  f.content = content; if (title) f.title = title; f.updated = Date.now();
  await store.put(f); scheduleSync();
  await openFile(id, true); toast('Sürüm geri yüklendi');
}

// ---------- Paylaşılan dosya (#paylas/<token>) ----------
async function openShared(token) {
  closeEditor(); showView('editor'); markRail('');
  for (const k of ['toolbar', 'edActions', 'statusBar']) $(k).innerHTML = '';
  $('titleInput').value = 'Paylaşılan dosya'; $('saveState').textContent = '';
  $('edBody').innerHTML = '<div class="placeholder">Paylaşılan dosya açılıyor…</div>';
  let d;
  try { d = await fetchShared(token); } catch (e) { $('edBody').innerHTML = `<div class="placeholder"><div><div class="big">⚠</div>${esc(e.message)}</div></div>`; return; }
  if (!d || !MODULES[d.type]) { forgetShared(token); $('edBody').innerHTML = '<div class="placeholder"><div><div class="big">🔒</div>Bu paylaşım bağlantısı geçersiz ya da dosyanın sahibi bağlantıyı kaldırmış.</div></div>'; return; }
  rememberShared({ token, title: d.title, type: d.type, mode: d.mode, t: Date.now() });
  mountShared(token, d);
}
function mountShared(token, d) {
  if (current) { current.instance.destroy?.(); clearInterval(current.shared?.poll); current = null; }
  const info = TYPE_INFO[d.type];
  const file = { id: 'shared:' + token, type: d.type, title: d.title, content: d.content, updated: d.updated };
  $('edIcon').textContent = info.letter; $('edIcon').style.setProperty('--c', info.color);
  $('titleInput').value = d.title; $('titleInput').readOnly = d.mode !== 'edit';
  document.title = d.title + ' – Masa Ofis';
  for (const k of ['toolbar', 'edBody', 'edActions', 'statusBar']) $(k).innerHTML = '';
  const sh = { token, mode: d.mode, base: d.updated, dirty: false, saving: false };
  const ctx = { file, toolbar: $('toolbar'), body: $('edBody'), actions: $('edActions'), status: $('statusBar'), title: () => $('titleInput').value.trim() || info.untitled, changed: () => sharedChanged() };
  current = { file, instance: MODULES[d.type](ctx), shared: sh };
  const view = d.mode !== 'edit';
  $('toolbar').hidden = view; $('edBody').classList.toggle('readonly', view);
  if (view) $('edBody').querySelectorAll('[contenteditable]').forEach(e => { e.contentEditable = 'false'; });
  $('saveState').textContent = view ? '👁 Yalnızca görüntüleme' : '✎ Paylaşılan dosya · değişiklikler sahibine kaydedilir';
  $('saveState').classList.remove('dirty');
  const cp = document.createElement('button'); cp.className = 'btn'; cp.textContent = '⎘ Kopyasını kaydet';
  cp.onclick = () => createFile(d.type, d.title + ' (kopya)', current.instance.serialize());
  $('edActions').prepend(cp);
  sh.poll = setInterval(async () => {
    if (!current?.shared || current.shared !== sh || sh.dirty || sh.saving || document.hidden) return;
    const n = await fetchShared(token).catch(() => null);
    if (current?.shared === sh && n && n.updated > sh.base) { mountShared(token, n); toast('Dosya başka biri tarafından güncellendi'); }
  }, 12000);
}
let sharedTimer;
function sharedChanged() {
  const sh = current?.shared; if (!sh || sh.mode !== 'edit') return;
  sh.dirty = true; $('saveState').textContent = 'Kaydediliyor…'; $('saveState').classList.add('dirty');
  clearTimeout(sharedTimer); sharedTimer = setTimeout(saveSharedNow, 1500);
}
async function saveSharedNow() {
  clearTimeout(sharedTimer);
  const c = current, sh = c?.shared; if (!sh || sh.mode !== 'edit' || !sh.dirty || sh.saving) return;
  sh.saving = true;
  try {
    const title = $('titleInput').value.trim() || TYPE_INFO[c.file.type].untitled, content = c.instance.serialize();
    let r = await saveShared(sh.token, title, content, sh.base);
    if (r.conflict) {
      if (await confirmBox('Dosya bu arada değişti', 'Başka biri aynı dosyayı kaydetti. Kendi sürümünü kaydedersen onlarınki sürüm geçmişinde kalır. Vazgeçersen onların sürümü açılır.', 'Benimkini kaydet')) r = await saveShared(sh.token, title, c.instance.serialize(), sh.base, true);
      else { sh.saving = false; mountShared(sh.token, { mode: sh.mode, type: c.file.type, title: r.title, content: r.content, updated: r.updated }); return; }
    }
    sh.base = r.updated; sh.dirty = false;
    $('saveState').textContent = '✓ Kaydedildi · paylaşılan dosya'; $('saveState').classList.remove('dirty');
  } catch (e) { toast('Kaydedilemedi: ' + e.message); }
  finally { sh.saving = false; }
}
// Görüntüleme modunda düzenlemeyi engelle
document.addEventListener('keydown', e => {
  if (current?.shared?.mode !== 'view' || !$('edBody').contains(e.target)) return;
  if (/^(Arrow|Page|Home|End|Tab|Escape)/.test(e.key) || ((e.ctrlKey || e.metaKey) && /^[ac]$/i.test(e.key))) return;
  e.preventDefault(); e.stopPropagation();
}, true);
['paste', 'drop', 'cut'].forEach(t => document.addEventListener(t, e => { if (current?.shared?.mode === 'view' && $('edBody').contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true));

async function sendFileByMail(id) {
  const f = await store.get(id);
  let att;
  if (f.type === 'doc') { const { exportDocx } = await import('./docx-export.js'); att = new File([await exportDocx(f.content || {}, f.content?.html || '', f.title)], f.title + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }); }
  else {
    const { createEvaluator, formatValue, addr, parseRef } = await import('./formula.js');
    const sh = normalizeSheet(f.content); const first = sh.sheets[0];
    const ev = createEvaluator((a, s) => (s ? sh.sheets.find(x => x.name.toLocaleLowerCase('tr') === s.toLocaleLowerCase('tr')) : first)?.cells[a]);
    const cells = first.cells;
    let mr = 0, mc = 0; for (const k of Object.keys(cells)) { const p = parseRef(k); mr = Math.max(mr, p.r); mc = Math.max(mc, p.c); }
    const lines = []; for (let r = 0; r <= mr; r++) { const row = []; for (let c = 0; c <= mc; c++) row.push(String(formatValue(ev(addr(r, c))))); lines.push(row.join(';')); }
    att = new File(['﻿' + lines.join('\r\n')], f.title + '.csv', { type: 'text/csv' });
  }
  openCompose({ subject: f.title, attachments: [att] });
}

let saveTimer;
function scheduleSave() { if (current?.shared) return sharedChanged(); setSaved(false); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700); }
async function saveNow() {
  clearTimeout(saveTimer);
  if (!current) return;
  if (current.shared) return saveSharedNow();
  const { file, instance } = current;
  file.content = instance.serialize();
  file.title = $('titleInput').value.trim() || TYPE_INFO[file.type].untitled;
  file.updated = Date.now();
  const fresh = await store.get(file.id);
  if (fresh) { file.synced = fresh.synced; file.owner = fresh.owner; }
  await store.put(file);
  setSaved(true);
  scheduleSync();
  snapshot(file).catch(() => {});
}
function setSaved(ok) {
  const el = $('saveState');
  el.textContent = ok ? 'Kaydedildi' + (el.dataset.cloud ? ' · ' + el.dataset.cloud.replace(/^\S+ /, '') : '') : 'Kaydediliyor…';
  el.classList.toggle('dirty', !ok);
}
function closeEditor(discard = false) {
  if (!current) return;
  if (current.shared) { clearInterval(current.shared.poll); if (!discard) saveSharedNow(); $('toolbar').hidden = false; $('titleInput').readOnly = false; $('edBody').classList.remove('readonly'); }
  else if (discard) clearTimeout(saveTimer); else saveNow();
  current.instance.destroy?.();
  current = null;
}
$('titleInput').oninput = () => { document.title = $('titleInput').value + ' – Masa Ofis'; scheduleSave(); };
$('backBtn').onclick = () => { const t = current?.file.type; location.hash = t ? '#' + TYPE_INFO[t].route : '#ana'; };
window.addEventListener('beforeunload', () => current && saveNow());

// ---------- Yönlendirme ----------
function showView(name) {
  if ($('notes').hidden === false && name !== 'notes') flushNotes();
  if (name !== 'messages') stopMessages();
  for (const v of ['home', 'files', 'mail', 'calendar', 'people', 'notes', 'pdf', 'messages', 'tasks', 'sticky', 'company', 'editor']) $(v).hidden = v !== name;
  $('topbar').hidden = name === 'editor';
}
function markRail(key) {
  document.querySelectorAll('.rail-items a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + key));
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'ana';
  if (h.startsWith('paylas/')) { const t = h.slice(7); if (current?.shared?.token !== t) openShared(t); return; }
  if (h === 'sirket' || h.startsWith('sirket/')) { closeEditor(); showView('company'); markRail('sirket'); document.title = 'Şirket – Masa Ofis'; showCompany($('company'), h.split('/')[1]); return; }
  destroyCharts();
  if (h.startsWith('f/')) { const f = h.slice(2); if (current?.file.id !== f) openFile(f); markRail(''); return; }
  if (!ROUTES[h] && h.length > 6) { location.replace('#f/' + h); return; } // eski bağlantılar
  closeEditor();
  const view = ROUTES[h] || 'home';
  showView(view); markRail(ROUTES[h] ? h : 'ana');
  document.title = ({ home: 'Masa Ofis', mail: 'Posta', calendar: 'Takvim', people: 'Kişiler', notes: 'Not Defteri', pdf: 'PDF', messages: 'Mesajlar', tasks: 'Görevler', sticky: 'Yapışkan notlar', files: TYPE_INFO[ROUTE_TYPE[h]]?.plural })[view] + (view === 'home' ? '' : ' – Masa Ofis');
  if (view === 'home') renderHome();
  if (view === 'files') { filesType = ROUTE_TYPE[h]; $('filesSearch').value = ''; renderFiles(); }
  if (view === 'mail') showMail($('mail'));
  if (view === 'calendar') showCalendar($('calendar'));
  if (view === 'people') showPeople($('people'));
  if (view === 'messages') showMessages($('messages'));
  if (view === 'tasks') showTasks($('tasks'));
  if (view === 'sticky') { const id = sessionStorage.getItem('masa-ofis-open-sticky'); sessionStorage.removeItem('masa-ofis-open-sticky'); showStickies($('sticky'), id); }
  if (view === 'pdf') showPdf($('pdf'), { createDoc: (title, html) => createFile('doc', title, { html }) });
  if (view === 'notes') { const id = sessionStorage.getItem('masa-ofis-open-note'); sessionStorage.removeItem('masa-ofis-open-note'); showNotes($('notes'), id); }
}
function refresh() { if (!$('home').hidden) renderHome(); if (!$('files').hidden) renderFiles(); rerenderTasks(); rerenderStickies(); if (!$('company').hidden && !$('company').contains(document.activeElement) && !document.querySelector('dialog[open]')) loadCompany().then(() => showCompany($('company'), location.hash.split('/')[1])); }
window.addEventListener('hashchange', route);

// ---------- Komut paleti (Ctrl+K) ----------
const pal = $('palette'), palIn = $('paletteInput'), palList = $('paletteList');
let palItems = [], palSel = 0;
async function openPalette(prefill = '') {
  const everything = (await store.all()).sort((a, b) => b.updated - a.updated);
  const files = everything.filter(f => TYPE_INFO[f.type]);
  const noteFiles = everything.filter(f => f.type === 'note');
  const actions = [
    { g: 'Oluştur', t: 'Yeni belge', k: 'yeni belge word', c: 'var(--c-doc)', l: 'B', run: () => createFile('doc') },
    { g: 'Oluştur', t: 'Yeni tablo', k: 'yeni tablo excel', c: 'var(--c-sheet)', l: 'T', run: () => createFile('sheet') },
    { g: 'Oluştur', t: 'Yeni sunum', k: 'yeni sunum powerpoint', c: 'var(--c-slides)', l: 'S', run: () => createFile('slides') },
    { g: 'Oluştur', t: 'Şablondan oluştur', k: 'şablon dilekçe fatura cv özgeçmiş bütçe resmi yazı teklif', c: 'var(--c-home)', l: '❖', run: () => openTemplates() },
    { g: 'Oluştur', t: 'Yeni görev', k: 'yeni görev yapılacak todo', c: 'var(--c-task)', l: '☑', run: async () => { await createTask({ title: 'Yeni görev', myDay: true }); location.hash = '#gorevler'; } },
    { g: 'Oluştur', t: 'Yeni yapışkan not', k: 'yeni yapışkan not post-it sticky', c: 'var(--c-sticky)', l: '🗒', run: async () => { const n = await createSticky(); sessionStorage.setItem('masa-ofis-open-sticky', n.id); location.hash = '#yapiskan'; if (!$('sticky').hidden) showStickies($('sticky'), n.id); } },
    { g: 'Git', t: 'Şirket paneli', k: 'şirket panel banka hesap kart fatura bordro maaş ekip izin runway nakit', c: '#34d399', l: '🏛', run: () => location.hash = '#sirket' },
    { g: 'Git', t: 'Bordro', k: 'bordro maaş ödeme sgk', c: '#34d399', l: '💳', run: () => location.hash = '#sirket/bordro' },
    { g: 'Git', t: 'Faturalar', k: 'fatura alacak tahsilat', c: '#34d399', l: '🧾', run: () => location.hash = '#sirket/faturalar' },
    { g: 'Git', t: 'Banka hareketleri', k: 'banka hareket ekstre kategori', c: '#34d399', l: '₺', run: () => location.hash = '#sirket/banka' },
    { g: 'Ayarlar', t: 'Görünüm: tema ve renkler', k: 'görünüm tema açık koyu renk yazı boyutu karanlık mod', c: 'var(--accent)', l: '◐', run: () => openAppearance() },
    { g: 'Git', t: 'Görevler', k: 'görevler yapılacaklar to do', c: 'var(--c-task)', l: '☑', run: () => location.hash = '#gorevler' },
    { g: 'Git', t: 'Yapışkan notlar', k: 'yapışkan notlar post-it pano', c: 'var(--c-sticky)', l: '🗒', run: () => location.hash = '#yapiskan' },
    { g: 'Oluştur', t: 'Yeni e-posta', k: 'yeni eposta mail outlook', c: 'var(--c-mail)', l: '@', run: () => openCompose() },
    { g: 'Git', t: 'Ana sayfa', k: 'ana sayfa', c: 'var(--c-home)', l: '⌂', run: () => location.hash = '#ana' },
    { g: 'Git', t: 'Posta', k: 'posta mail gelen kutusu outlook', c: 'var(--c-mail)', l: '✉', run: () => location.hash = '#posta' },
    { g: 'Git', t: 'Takvim', k: 'takvim etkinlik', c: 'var(--c-cal)', l: '▦', run: () => location.hash = '#takvim' },
    { g: 'Git', t: 'Kişiler', k: 'kişiler rehber', c: 'var(--c-people)', l: '☺', run: () => location.hash = '#kisiler' },
    { g: 'Git', t: 'Belgeler', k: 'belgeler', c: 'var(--c-doc)', l: 'B', run: () => location.hash = '#belgeler' },
    { g: 'Git', t: 'Tablolar', k: 'tablolar', c: 'var(--c-sheet)', l: 'T', run: () => location.hash = '#tablolar' },
    { g: 'Git', t: 'Sunumlar', k: 'sunumlar', c: 'var(--c-slides)', l: 'S', run: () => location.hash = '#sunumlar' },
    { g: 'Git', t: 'Tanıtım sayfası', k: 'tanıtım hakkında', c: 'var(--c-home)', l: 'i', run: () => location.href = 'tanitim/' },
    { g: 'Git', t: 'Mesajlar (WhatsApp, Telegram, X)', k: 'mesaj whatsapp telegram twitter x sms', c: 'var(--c-msg)', l: '✦', run: () => location.hash = '#mesajlar' },
    { g: 'Git', t: 'PDF araçları', k: 'pdf düzenle birleştir imza oluştur', c: 'var(--c-pdf)', l: 'P', run: () => location.hash = '#pdf' },
    { g: 'Git', t: 'Not Defteri', k: 'notlar not defteri onenote', c: 'var(--c-notes)', l: '✎', run: () => location.hash = '#notlar' },
    { g: 'Oluştur', t: 'Toplantı kaydı başlat', k: 'toplantı kayıt dinle yazıya dök', c: 'var(--c-notes)', l: '●', run: () => { sessionStorage.setItem('masa-ofis-meeting', '1'); location.hash = '#notlar'; } },
    ...noteFiles.map(f => ({ g: 'Notlar', t: f.title || 'Başlıksız not', k: f.title + ' not', c: 'var(--c-notes)', l: '✎', sub: relTime(f.updated), run: () => { sessionStorage.setItem('masa-ofis-open-note', f.id); location.hash = '#notlar'; if (!$('notes').hidden) showNotes($('notes'), f.id); } })),
    ...files.map(f => ({ g: 'Dosyalar', t: f.title, k: f.title, c: TYPE_INFO[f.type].color, l: TYPE_INFO[f.type].letter, sub: relTime(f.updated), run: () => openFile(f.id) })),
  ];
  const opener = {
    file: (id, q) => { openFile(id).then(() => setTimeout(() => { if (q && document.querySelector('.page')) { getSelection().removeAllRanges(); window.find?.(q.trim(), false, false, true); } }, 500)); },
    note: id => { sessionStorage.setItem('masa-ofis-open-note', id); location.hash = '#notlar'; if (!$('notes').hidden) showNotes($('notes'), id); },
    task: id => { sessionStorage.setItem('masa-ofis-open-task', id); if (location.hash === '#gorevler') showTasks($('tasks')); else location.hash = '#gorevler'; },
    sticky: id => { sessionStorage.setItem('masa-ofis-open-sticky', id); if (location.hash === '#yapiskan') showStickies($('sticky'), id); else location.hash = '#yapiskan'; },
    hash: h => { location.hash = h; },
    mail: (id, prov) => openMessageById(id, prov),
    pdf: id => { sessionStorage.setItem('masa-ofis-open-pdf', id); if (location.hash === '#pdf') showPdf($('pdf'), { createDoc: (title, html) => createFile('doc', title, { html }) }); else location.hash = '#pdf'; },
  };
  let found = [], seq = 0, sTimer = 0;
  const render = () => {
    const q = palIn.value.trim().toLocaleLowerCase('tr'), deep = q.length >= 2;
    palItems = [...actions.filter(a => (!q || q.split(/\s+/).every(w => (a.k + ' ' + a.t).toLocaleLowerCase('tr').includes(w))) && !(deep && (a.g === 'Dosyalar' || a.g === 'Notlar'))).slice(0, deep ? 8 : 40), ...(deep ? found : [])];
    palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
    let g = '';
    palList.innerHTML = palItems.length ? palItems.map((a, i) => (a.g !== g ? (g = a.g, `<li class="grp">${esc(a.g)}</li>`) : '') + `<li class="${i === palSel ? 'on' : ''}${a.html ? ' rich' : ''}" data-i="${i}" role="option"><span class="ftype" style="--c:${a.c}">${esc(a.l)}</span>${a.html ? `<span class="pt"><b>${esc(a.t)}</b>${a.sub ? `<small>${a.sub}</small>` : ''}</span>` : `${esc(a.t)}${a.sub ? `<small>${a.sub}</small>` : ''}`}</li>`).join('') : `<li class="grp">${deep ? 'Aranıyor…' : 'Sonuç yok'}</li>`;
    palList.querySelector('li.on')?.scrollIntoView({ block: 'nearest' });
  };
  const deepSearch = () => {
    clearTimeout(sTimer); const q = palIn.value.trim(), my = ++seq;
    if (q.length < 2) { found = []; return render(); }
    sTimer = setTimeout(async () => {
      const r = await searchAll(q, opener, more => { if (my !== seq) return; found = [...found, ...more]; render(); });
      if (my !== seq) return; found = r; render();
      if (!r.length && !palItems.length) palList.innerHTML = '<li class="grp">Sonuç yok</li>';
    }, 160);
  };
  palIn.value = prefill; palSel = 0; render(); if (prefill) deepSearch();
  palIn.oninput = () => { palSel = 0; render(); deepSearch(); };
  palIn.onkeydown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palSel + 1, palItems.length - 1); render(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(palSel - 1, 0); render(); }
    if (e.key === 'Enter') { e.preventDefault(); const a = palItems[palSel]; if (a) { pal.close(); a.run(); } }
  };
  palList.onclick = e => { const li = e.target.closest('[data-i]'); if (li) { pal.close(); palItems[+li.dataset.i].run(); } };
  pal.showModal(); palIn.focus();
}
pal.addEventListener('click', e => { if (e.target === pal) pal.close(); });
$('paletteBtn').onclick = () => openPalette();
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.open ? pal.close() : openPalette(); }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow().then(() => toast('Kaydedildi')); }
});

// ---------- Başlat ----------
initAccountUI();
onCloud(ev => {
  if (ev.type !== 'remote-change') return;
  refresh();
  if (current && (ev.ids.includes(current.file.id) || !ev.ids.length) && $('saveState').textContent.startsWith('Kaydedildi')) openFile(current.file.id, true);
});
onMs(() => { if (!$('home').hidden) renderWidgets(); });
try { const g = gHandleCallback(); if (g) { toast('Google hesabı bağlandı'); localStorage.setItem('masa-ofis-mail-active', 'gmail'); history.replaceState(null, '', g); } } catch (e) { toast('Google girişi başarısız: ' + e.message); }
onGoogle(() => { if (!$('home').hidden) renderWidgets(); });
handleCallback().then(ret => { if (ret) { toast('Microsoft hesabı bağlandı'); localStorage.setItem('masa-ofis-mail-active', 'outlook'); history.replaceState(null, '', ret); } })
  .catch(e => toast('Microsoft girişi başarısız: ' + e.message))
  .finally(() => route());
applyAppearance();
$('appearBtn').onclick = () => openAppearance();
initCloud();
startReminders();
startTaskReminders();
startMailQueue();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
