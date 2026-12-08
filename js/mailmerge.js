// Adres mektup birleştirme (Word "Postalar" sekmesi)
// Alıcı listesi: Masa Ofis tablosu ya da Excel/CSV. Alanlar «Ad» biçiminde belgeye eklenir.
import { store, esc, toast, uid, loadScript, LIBS } from './store.js';
import { scheduleSync } from './cloud.js';
import { modal, confirmBox, popup } from './ui.js';

export function attachMerge({ tab, group, button, page, data, cmd, onChange, title }) {
  data.merge ||= null; // { name, sheetId, fields, rows }
  let previewOn = false, idx = 0;
  let g = group(tab, 'Alıcılar');
  button(g, '📋 Alıcı listesi seç', 'Masa Ofis tablosundan ya da Excel/CSV dosyasından alıcı listesi seç', pickSource, 'wide-btn');
  const info = document.createElement('span'); info.className = 'mm-info'; g.append(info);
  g = group(tab, 'Alanlar');
  button(g, '« » Alan ekle', 'İmlecin olduğu yere bir birleştirme alanı ekle', e => {
    if (!data.merge) { toast('Önce alıcı listesi seç'); return pickSource(); }
    popup(e.currentTarget, data.merge.fields.map(f => ({ label: `«${esc(f)}»`, run: () => insertField(f) })));
  }, 'wide-btn');
  button(g, '👋 Selamlama satırı', '“Sayın «Ad» «Soyad»,” satırı ekle', () => {
    if (!data.merge) { toast('Önce alıcı listesi seç'); return pickSource(); }
    const f = data.merge.fields, nm = f.find(x => /^ad$|^isim|name|ad soyad|adı/i.test(x)) || f[0], sn = f.find(x => /soyad|surname/i.test(x) && x !== nm);
    cmd('insertHTML', `<p>Sayın ${field(nm)}${sn ? ' ' + field(sn) : ''},</p>`);
  }, 'wide-btn');
  g = group(tab, 'Önizleme');
  const prevBtn = button(g, '👁 Sonuçları önizle', 'Alanların yerine gerçek değerleri göster', () => setPreview(!previewOn), 'wide-btn');
  button(g, '◀', 'Önceki kayıt', () => { if (data.merge) { idx = (idx - 1 + data.merge.rows.length) % data.merge.rows.length; if (!previewOn) setPreview(true); else fill(); } });
  const nav = document.createElement('span'); nav.className = 'mm-nav'; g.append(nav);
  button(g, '▶', 'Sonraki kayıt', () => { if (data.merge) { idx = (idx + 1) % data.merge.rows.length; if (!previewOn) setPreview(true); else fill(); } });
  g = group(tab, 'Bitir');
  button(g, '⎘ Tek belgede birleştir', 'Her kayıt için bir sayfa içeren yeni belge oluştur', mergeToDoc, 'wide-btn');
  button(g, '✉ E-posta olarak gönder', 'Her alıcıya kişiselleştirilmiş e-posta gönder', mergeToMail, 'wide-btn');
  refreshInfo();

  const field = f => `<span class="mf" contenteditable="false" data-f="${esc(f)}">«${esc(f)}»</span>`;
  function insertField(f) { if (previewOn) setPreview(false); cmd('insertHTML', field(f) + '&#8203;'); }
  function refreshInfo() {
    info.textContent = data.merge ? `${data.merge.name} · ${data.merge.rows.length} kayıt` : 'Liste seçilmedi';
    nav.textContent = data.merge && previewOn ? `${idx + 1} / ${data.merge.rows.length}` : '';
    prevBtn.classList.toggle('on', previewOn);
  }
  const val = (row, f) => { const v = row[data.merge.fields.indexOf(f)]; return v == null ? '' : String(v); };
  function fill() {
    const row = data.merge.rows[idx];
    page.querySelectorAll('.mf').forEach(s => { s.textContent = data.merge.fields.includes(s.dataset.f) ? val(row, s.dataset.f) : `«${s.dataset.f}»`; s.classList.add('pv'); });
    refreshInfo();
  }
  function setPreview(on) {
    if (on && !data.merge) { toast('Önce alıcı listesi seç'); return; }
    previewOn = on;
    if (on) fill(); else page.querySelectorAll('.mf').forEach(s => { s.textContent = `«${s.dataset.f}»`; s.classList.remove('pv'); });
    refreshInfo();
  }
  // Kayıt sırasında önizleme metni değil alan adı saklansın
  function clean(root) { root.querySelectorAll('.mf').forEach(s => { s.textContent = `«${s.dataset.f}»`; s.classList.remove('pv'); }); return root; }

  async function pickSource() {
    const sheets = (await store.all()).filter(f => f.type === 'sheet').sort((a, b) => b.updated - a.updated);
    const v = await modal('Alıcı listesi', [{ name: 'src', label: 'Kaynak', type: 'select', options: [...sheets.map(s => ['s:' + s.id, '▦ ' + s.title]), ['file', '⬆ Excel / CSV dosyası yükle…']], value: data.merge?.sheetId ? 's:' + data.merge.sheetId : (sheets[0] ? 's:' + sheets[0].id : 'file') }],
      { ok: 'Seç', text: 'İlk satır alan adlarını içermeli (ör. Ad, Soyad, E-posta, Şirket). Boş satırlar atlanır.' });
    if (!v) return;
    let name, rows, sheetId = null;
    try {
      if (v.src === 'file') {
        const f = await new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.xlsx,.xls,.csv'; i.onchange = () => res(i.files[0]); i.click(); });
        if (!f) return;
        await loadScript(LIBS.xlsx);
        const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
        rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        name = f.name;
      } else {
        sheetId = v.src.slice(2); const sh = await store.get(sheetId);
        rows = await sheetRows(sh.content); name = sh.title;
      }
    } catch (e) { toast('Liste okunamadı: ' + e.message); return; }
    rows = rows.filter(r => r.some(c => String(c).trim()));
    if (rows.length < 2) { toast('Listede başlık satırından sonra en az bir kayıt olmalı'); return; }
    const fields = rows[0].map((h, i) => String(h).trim() || `Sütun ${i + 1}`);
    data.merge = { name, sheetId, fields, rows: rows.slice(1).map(r => fields.map((_, i) => r[i] ?? '')) };
    idx = 0; refreshInfo(); onChange();
    toast(`${data.merge.rows.length} kayıt yüklendi · alanlar: ${fields.slice(0, 5).join(', ')}${fields.length > 5 ? '…' : ''}`);
  }
  async function sheetRows(content) {
    const { normalizeSheet } = await import('./sheet.js');
    const { createEvaluator, formatValue, addr } = await import('./formula.js');
    const book = normalizeSheet(content), s0 = book.sheets[book.active || 0] || book.sheets[0];
    const ev = createEvaluator((a, n) => (n ? book.sheets.find(x => x.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr')) : s0)?.cells[a]);
    let maxR = 0, maxC = 0;
    for (const a of Object.keys(s0.cells)) { const m = /^([A-Z]+)(\d+)$/.exec(a); if (!m) continue; const c = m[1].split('').reduce((s, ch) => s * 26 + ch.charCodeAt(0) - 64, 0) - 1; maxR = Math.max(maxR, +m[2]); maxC = Math.max(maxC, c + 1); }
    const out = [];
    for (let r = 0; r < maxR; r++) { const row = []; for (let c = 0; c < maxC; c++) { const a = addr(r, c); row.push(s0.cells[a] !== undefined ? String(formatValue(ev(a), s0.styles?.[a]?.fmt)) : ''); } out.push(row); }
    return out;
  }
  function render(row) {
    const c = clean(page.cloneNode(true));
    c.querySelectorAll('.mf').forEach(s => s.replaceWith(document.createTextNode(data.merge.fields.includes(s.dataset.f) ? val(row, s.dataset.f) : '')));
    c.innerHTML = c.innerHTML.replace(/​/g, '');
    return c.innerHTML;
  }
  async function mergeToDoc() {
    if (!data.merge) { toast('Önce alıcı listesi seç'); return pickSource(); }
    if (!page.querySelector('.mf')) { toast('Belgede birleştirme alanı yok; önce “Alan ekle”'); return; }
    const html = data.merge.rows.map(render).join('<div class="pb" contenteditable="false"></div>');
    const f = { id: uid(), type: 'doc', title: `${title()} – birleştirilmiş (${data.merge.rows.length})`, created: Date.now(), updated: Date.now(), content: { html, header: data.header || '', footer: data.footer || '', comments: [], page: { ...data.page } } };
    await store.put(f); scheduleSync();
    toast(`${data.merge.rows.length} sayfalık belge oluşturuldu`);
    location.hash = '#f/' + f.id;
  }
  async function mergeToMail() {
    if (!data.merge) { toast('Önce alıcı listesi seç'); return pickSource(); }
    const { connectedProviders } = await import('./mail-providers.js');
    const provs = connectedProviders().filter(p => !p.expired?.());
    if (!provs.length) { toast('Önce Posta’dan bir e-posta hesabı bağla'); return; }
    const emailField = data.merge.fields.find(f => /e-?posta|mail/i.test(f)) || data.merge.fields[0];
    const v = await modal('E-posta olarak gönder', [
      { name: 'to', label: 'E-posta adresi sütunu', type: 'select', options: data.merge.fields.map(f => [f, f]), value: emailField },
      { name: 'subject', label: 'Konu (alan kullanabilirsin: «Ad»)', value: title() },
      { name: 'from', label: 'Gönderen hesap', type: 'select', options: provs.map(p => [p.id, p.name]) },
    ], { ok: 'Devam', text: `${data.merge.rows.length} kişiye ayrı ayrı gönderilecek. Her e-posta, belgedeki alanların o kişinin bilgileriyle doldurulmuş hâli olur.` });
    if (!v) return;
    const P = provs.find(p => p.id === v.from);
    const list = data.merge.rows.map(r => ({ r, to: val(r, v.to).trim() })).filter(x => /^\S+@\S+\.\S+$/.test(x.to));
    const skipped = data.merge.rows.length - list.length;
    if (!list.length) { toast('Geçerli e-posta adresi bulunamadı'); return; }
    const subj = r => v.subject.replace(/«([^»]+)»/g, (_, f) => data.merge.fields.includes(f) ? val(r, f) : '');
    if (!await confirmBox(`${list.length} e-posta gönderilsin mi?`, `İlk alıcı: ${list[0].to} · Konu: ${subj(list[0].r)}${skipped ? `\n${skipped} kayıtta geçerli adres yok, atlanacak.` : ''}`, 'Gönder')) return;
    let ok = 0; const fail = [];
    for (const [i, x] of list.entries()) {
      toast(`Gönderiliyor… ${i + 1}/${list.length}`);
      try { await P.send({ mode: 'new', to: [x.to], cc: [], subject: subj(x.r), html: render(x.r), files: [] }); ok++; }
      catch (e) { fail.push(`${x.to}: ${e.message}`); }
      await new Promise(r => setTimeout(r, 350)); // sağlayıcı sınırlarına takılmamak için
    }
    await modal('Gönderim tamamlandı', [], { ok: 'Kapat', text: `${ok} e-posta gönderildi.${fail.length ? `\nGönderilemeyen ${fail.length}:\n` + fail.slice(0, 8).join('\n') : ''}${skipped ? `\n${skipped} kayıt adres olmadığı için atlandı.` : ''}` });
  }
  return { clean };
}
