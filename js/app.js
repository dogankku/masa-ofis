import { store, uid, toast, loadScript, LIBS, esc } from './store.js';
import { Writer } from './writer.js';
import { Sheet, sheetFromWorkbook } from './sheet.js';
import { Slides } from './slides.js';

const MODULES = { doc: Writer, sheet: Sheet, slides: Slides };
const TYPE_INFO = {
  doc: { letter: 'B', label: 'Belge', untitled: 'Adsız belge' },
  sheet: { letter: 'T', label: 'Tablo', untitled: 'Adsız tablo' },
  slides: { letter: 'S', label: 'Sunum', untitled: 'Adsız sunum' },
};
const $ = id => document.getElementById(id);
let current = null; // { file, instance }
let filter = 'all';

// ---------- Ana sayfa ----------
async function renderList() {
  const q = $('search').value.trim().toLocaleLowerCase('tr');
  const files = (await store.all())
    .filter(f => filter === 'all' || f.type === filter)
    .filter(f => !q || f.title.toLocaleLowerCase('tr').includes(q))
    .sort((a, b) => b.updated - a.updated);
  const list = $('fileList');
  if (!files.length) {
    list.innerHTML = `<div class="empty">${q ? 'Eşleşen dosya yok.' : 'Henüz dosya yok. Yukarıdan yeni bir dosya oluşturun.'}</div>`;
    return;
  }
  list.innerHTML = files.map(f => `
    <div class="file-row" data-id="${f.id}">
      <span class="ic small ${f.type}">${TYPE_INFO[f.type].letter}</span>
      <span class="name">${esc(f.title)}</span>
      <span class="date">${new Date(f.updated).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</span>
      <button class="del" data-del="${f.id}" title="Sil">🗑</button>
    </div>`).join('');
}

$('fileList').addEventListener('click', async e => {
  const del = e.target.closest('[data-del]');
  if (del) {
    e.stopPropagation();
    if (confirm('Bu dosya kalıcı olarak silinsin mi?')) { await store.remove(del.dataset.del); renderList(); }
    return;
  }
  const row = e.target.closest('.file-row');
  if (row) openFile(row.dataset.id);
});
document.querySelectorAll('[data-new]').forEach(b => b.onclick = () => createFile(b.dataset.new));
document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-filter]').forEach(x => x.classList.toggle('active', x === b));
  filter = b.dataset.filter; renderList();
});
$('search').oninput = renderList;

async function createFile(type, title, content = null) {
  const file = { id: uid(), type, title: title || TYPE_INFO[type].untitled, content, created: Date.now(), updated: Date.now() };
  await store.put(file);
  openFile(file.id);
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
    } else if (ext === 'html') {
      createFile('doc', name, { html: await f.text() });
    } else if (ext === 'txt') {
      createFile('doc', name, { html: (await f.text()).split('\n').map(l => `<p>${esc(l) || '<br>'}</p>`).join('') });
    } else if (['xlsx', 'xls', 'csv'].includes(ext)) {
      await loadScript(LIBS.xlsx);
      const wb = window.XLSX.read(await f.arrayBuffer());
      createFile('sheet', name, sheetFromWorkbook(wb));
    } else toast('Bu dosya türü desteklenmiyor');
  } catch (err) { console.error(err); toast('İçe aktarılamadı: ' + err.message); }
};

// ---------- Düzenleyici ----------
async function openFile(id) {
  const file = await store.get(id);
  if (!file) return;
  if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
  closeEditor();
  $('home').hidden = true; $('editor').hidden = false;
  const info = TYPE_INFO[file.type];
  $('edIcon').className = 'ic small ' + file.type; $('edIcon').textContent = info.letter;
  $('titleInput').value = file.title;
  document.title = file.title + ' – Masa Ofis';
  for (const k of ['toolbar', 'edBody', 'edActions', 'statusBar']) $(k).innerHTML = '';
  setSaved(true);

  const ctx = {
    file,
    toolbar: $('toolbar'), body: $('edBody'), actions: $('edActions'), status: $('statusBar'),
    title: () => $('titleInput').value.trim() || info.untitled,
    changed: () => scheduleSave(),
  };
  current = { file, instance: MODULES[file.type](ctx) };
}

let saveTimer;
function scheduleSave() {
  setSaved(false);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 700);
}
async function saveNow() {
  clearTimeout(saveTimer);
  if (!current) return;
  const { file, instance } = current;
  file.content = instance.serialize();
  file.title = $('titleInput').value.trim() || TYPE_INFO[file.type].untitled;
  file.updated = Date.now();
  await store.put(file);
  setSaved(true);
}
function setSaved(ok) { $('saveState').textContent = ok ? 'Kaydedildi ✓' : 'Kaydediliyor…'; }

function closeEditor() {
  if (!current) return;
  saveNow();
  current.instance.destroy?.();
  current = null;
}

$('titleInput').oninput = () => { document.title = $('titleInput').value + ' – Masa Ofis'; scheduleSave(); };
$('backBtn').onclick = () => { history.pushState(null, '', location.pathname); showHome(); };
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow().then(() => toast('Kaydedildi')); }
});
window.addEventListener('beforeunload', () => current && saveNow());

function showHome() {
  closeEditor();
  $('editor').hidden = true; $('home').hidden = false;
  document.title = 'Masa Ofis';
  renderList();
}

function route() {
  const id = location.hash.slice(1);
  id ? openFile(id) : showHome();
}
window.addEventListener('popstate', route);
route();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
