// Sürüm geçmişi — belge/tablo/sunumun önceki hâlleri
// Her cihazda yerel olarak (IndexedDB) tutulur; giriş yapılmışsa buluta da yazılır
// ve bağlantıyla paylaşılan dosyada başkalarının yaptığı değişikliklerden önceki hâller de görünür.
import { blobs, esc, toast } from './store.js';
import { cloudClient, currentUser } from './cloud.js';
import { modal, confirmBox } from './ui.js';

const KEY = id => 'ver-' + id;
const MAX = 40, GAP = 10 * 60e3;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Dosyanın şimdiki hâlini sürüm olarak sakla (etiketsizse en fazla 10 dakikada bir)
export async function snapshot(file, label = null) {
  if (!file?.content) return false;
  const list = (await blobs.get(KEY(file.id))) || [];
  const last = list[0];
  if (!label && last && (Date.now() - last.t < GAP || same(last.content, file.content))) return false;
  const entry = { t: Date.now(), title: file.title, content: structuredClone(file.content), label, author: 'Bu cihaz' };
  list.unshift(entry); list.length = Math.min(list.length, MAX);
  await blobs.put(KEY(file.id), list);
  const sb = cloudClient(), u = currentUser();
  if (sb && u && file.owner === u.id) sb.from('versions').insert({ file_id: file.id, title: file.title, content: file.content, label, author: u.email }).then(() => {}, () => {});
  return true;
}

async function listVersions(file) {
  const loc = ((await blobs.get(KEY(file.id))) || []).map((v, i) => ({ ...v, src: 'local', key: 'l' + i }));
  const sb = cloudClient(), u = currentUser();
  if (sb && u && file.owner === u.id) {
    try {
      const { data } = await sb.from('versions').select('id,title,label,author,created_at').eq('file_id', file.id).order('created_at', { ascending: false }).limit(60);
      for (const r of data || []) {
        const t = Date.parse(r.created_at);
        if (loc.some(l => Math.abs(l.t - t) < 15000)) continue; // aynı kayıt bu cihazda da var
        loc.push({ t, title: r.title, label: r.label, author: r.author === u.email ? 'Başka cihaz' : (r.author || 'Paylaşılan bağlantı'), src: 'cloud', id: r.id, key: 'c' + r.id });
      }
    } catch {}
  }
  return loc.sort((a, b) => b.t - a.t);
}
async function contentOf(file, v) {
  if (v.content) return v.content;
  const { data, error } = await cloudClient().from('versions').select('content').eq('id', v.id).single();
  if (error) throw error;
  return (v.content = data.content);
}

// ---------- Önizleme ----------
async function render(type, content) {
  if (type === 'doc') return `<div class="vpaper">${content.html || ''}</div>`;
  if (type === 'sheet') {
    const { normalizeSheet } = await import('./sheet.js');
    const { createEvaluator, formatValue, addr } = await import('./formula.js');
    const sh = normalizeSheet(content), s0 = sh.sheets[0];
    const ev = createEvaluator((a, n) => (n ? sh.sheets.find(x => x.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr')) : s0)?.cells[a]);
    let rows = '';
    for (let r = 0; r < 30; r++) { let row = `<th>${r + 1}</th>`; for (let c = 0; c < 10; c++) { const a = addr(r, c); row += `<td>${s0.cells[a] !== undefined ? esc(String(formatValue(ev(a), s0.styles[a]?.fmt))) : ''}</td>`; } rows += `<tr>${row}</tr>`; }
    return `<div class="vsheet"><p class="sub">${esc(s0.name)}${sh.sheets.length > 1 ? ` (+${sh.sheets.length - 1} sayfa)` : ''}</p><table><tr><th></th>${'ABCDEFGHIJ'.split('').map(c => `<th>${c}</th>`).join('')}</tr>${rows}</table></div>`;
  }
  return `<div class="vslides">${(content.slides || []).map((s, i) => `<div class="vslide" style="background:${esc(s.bg || '#fff')}">${s.els.filter(e => e.type === 'text' || e.type === 'table').map(e => `<div style="left:${e.x / 4}px;top:${e.y / 4}px;width:${e.w / 4}px;font-size:${(e.size || 20) / 4}px;color:${esc(e.color || '#111')};${e.bold ? 'font-weight:700;' : ''}text-align:${e.align || 'left'}">${e.html || ''}</div>`).join('')}<small>${i + 1}</small></div>`).join('')}</div>`;
}

// ---------- Sürüm geçmişi penceresi ----------
// onRestore(content, title) → dosyayı geri yükler; onCopy(title, content) → kopya oluşturur
export async function openHistory(file, { onRestore, onCopy, current }) {
  const d = document.createElement('dialog'); d.className = 'mdl wide history';
  d.innerHTML = `<header class="ghead"><h3>Sürüm geçmişi · ${esc(file.title)}</h3><button class="btn small" data-name>＋ Bu hâli adlandırarak kaydet</button><button class="icon-btn" data-x>✕</button></header>
    <div class="hbody"><div class="hlist"><p class="sub">Yükleniyor…</p></div><div class="hprev"><p class="sub">Soldan bir sürüm seç.</p></div></div>
    <footer><span class="msg" id="hMsg"></span><button class="btn" data-copy disabled>Kopya olarak aç</button><button class="btn grad" data-restore disabled>Bu sürümü geri yükle</button></footer>`;
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  let list = [], sel = null;
  const fmt = t => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const day = t => { const x = new Date(t), n = new Date(); return x.toDateString() === n.toDateString() ? 'Bugün' : new Date(n - 864e5).toDateString() === x.toDateString() ? 'Dün' : x.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); };
  async function load() {
    list = await listVersions(file);
    let g = '';
    d.querySelector('.hlist').innerHTML = `<button class="hitem cur on" data-k="cur"><b>Şimdiki sürüm</b><small>${fmt(Date.now())}</small></button>` +
      (list.length ? list.map(v => (day(v.t) !== g ? (g = day(v.t), `<p class="hday">${g}</p>`) : '') + `<button class="hitem" data-k="${v.key}"><b>${v.label ? '🏷 ' + esc(v.label) : fmt(v.t).split(' ').pop()}</b><small>${v.label ? fmt(v.t) + ' · ' : ''}${esc(v.author || '')}</small></button>`).join('')
        : '<p class="sub" style="padding:12px">Henüz kayıtlı eski sürüm yok. Düzenledikçe en fazla 10 dakikada bir otomatik sürüm alınır.</p>');
    show('cur');
  }
  async function show(k) {
    d.querySelectorAll('.hitem').forEach(b => b.classList.toggle('on', b.dataset.k === k));
    const prev = d.querySelector('.hprev');
    sel = k === 'cur' ? null : list.find(v => v.key === k);
    d.querySelector('[data-restore]').disabled = !sel; d.querySelector('[data-copy]').disabled = !sel;
    prev.innerHTML = '<p class="sub">Yükleniyor…</p>';
    try { prev.innerHTML = await render(file.type, sel ? await contentOf(file, sel) : current()); }
    catch (e) { prev.innerHTML = `<p class="msg err">Önizleme açılamadı: ${esc(e.message)}</p>`; }
  }
  d.onclick = async e => {
    if (e.target === d || e.target.closest('[data-x]')) return close();
    const it = e.target.closest('[data-k]'); if (it) return show(it.dataset.k);
    if (e.target.closest('[data-name]')) {
      const v = await modal('Sürümü adlandır', [{ name: 'l', label: 'Ad', placeholder: 'ör. Müşteriye gönderilen' }], { ok: 'Kaydet' });
      if (v?.l?.trim()) { await snapshot({ ...file, content: current() }, v.l.trim()); toast('Sürüm kaydedildi'); load(); }
      return;
    }
    if (!sel) return;
    if (e.target.closest('[data-copy]')) { const c = await contentOf(file, sel); close(); onCopy(`${file.title} (${fmt(sel.t)})`, structuredClone(c)); return; }
    if (e.target.closest('[data-restore]')) {
      if (!(await confirmBox('Bu sürüm geri yüklensin mi?', 'Şimdiki hâl de sürüm geçmişine kaydedilir; istersen ona geri dönebilirsin.', 'Geri yükle'))) return;
      const c = await contentOf(file, sel);
      await snapshot({ ...file, content: current() }, 'Geri yüklemeden önce');
      close(); onRestore(structuredClone(c), sel.title);
    }
  };
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  load();
}
