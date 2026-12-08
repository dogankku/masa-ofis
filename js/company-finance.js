// Şirket modülü — banka hesapları, hareketler, kartlar, faturalar
import { esc, toast, uid, loadScript, LIBS, download } from './store.js';
import { modal, confirmBox, popup } from './ui.js';
import * as D from './company-data.js';

// ---------- Geri alınabilir işlem çubuğu ----------
let undoBar = null;
export function undoable(text, undo) {
  undoBar?.remove(); clearTimeout(undoBar?._t);
  const b = document.createElement('div'); b.className = 'co-undo';
  b.innerHTML = `<span>${esc(text)}</span><button class="btn small">Geri al</button>`;
  b.querySelector('button').onclick = () => { undo(); b.remove(); toast('Geri alındı'); };
  document.body.appendChild(b); undoBar = b; b._t = setTimeout(() => b.remove(), 8000);
}

const catOptions = (d, sel, amount) => `<option value="">— Kategori seç —</option>${['in', 'out'].map(k => `<optgroup label="${k === 'in' ? 'Gelir' : 'Gider'}">${d.categories.filter(c => c.kind === k).map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}`;
const maskIban = s => s ? s.replace(/\s/g, '').replace(/^(.{4}).+(.{4})$/, '$1 •••• •••• $2') : '';

// ================= Banka =================
const F = { q: '', acc: '', cat: '', range: '90', dir: '' };
export function renderBank({ d, body, mutate }) {
  const sel = new Set();
  body.innerHTML = `
    <div class="co-accs" id="bkAccs"></div>
    <div class="co-toolbar">
      <input type="search" id="bkQ" placeholder="Hareketlerde ara…" value="${esc(F.q)}">
      <select id="bkAcc"><option value="">Tüm hesaplar</option>${d.accounts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>
      <select id="bkCat"><option value="">Tüm kategoriler</option><option value="-">Kategorisiz</option>${d.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
      <select id="bkRange"><option value="30">Son 30 gün</option><option value="90">Son 90 gün</option><option value="365">Son 1 yıl</option><option value="all">Tümü</option></select>
      <select id="bkDir"><option value="">Giriş + çıkış</option><option value="in">Yalnız giriş</option><option value="out">Yalnız çıkış</option></select>
      <span class="spacer"></span>
      <button class="btn small" id="bkImport">⬆ Ekstre içe aktar</button><button class="btn small" id="bkExport">⬇ Excel</button><button class="btn small" id="bkTransfer">⇄ Transfer</button><button class="btn grad small" id="bkAdd">＋ Hareket</button>
    </div>
    <div class="co-uncat" id="bkUncat" hidden></div>
    <div class="co-bulk" id="bkBulk" hidden><b id="bkN"></b><select id="bkBulkCat">${catOptions(d, '')}</select><button class="btn small grad" id="bkBulkApply">Kategoriyi uygula</button><button class="btn small ghost danger" id="bkBulkDel">Sil</button><button class="btn small ghost" id="bkBulkX">Seçimi temizle</button></div>
    <div class="co-table-wrap"><table class="co-table"><thead><tr><th><input type="checkbox" id="bkAll" aria-label="Tümünü seç"></th><th>Tarih</th><th>Açıklama</th><th>Kategori</th><th class="r">Tutar</th><th>Hesap</th></tr></thead><tbody id="bkRows"></tbody></table></div>
    <input type="file" id="bkFile" accept=".csv,.xlsx,.xls,.txt" hidden>`;
  const $ = s => body.querySelector(s);
  $('#bkAcc').value = F.acc; $('#bkCat').value = F.cat; $('#bkRange').value = F.range; $('#bkDir').value = F.dir;
  const accName = id => d.accounts.find(a => a.id === id)?.name || '';
  const curOf = id => d.accounts.find(a => a.id === id)?.currency || 'TRY';
  const filtered = () => {
    const from = F.range === 'all' ? '' : D.addDays(D.ymd(), -+F.range), q = F.q.toLocaleLowerCase('tr');
    return d.txs.filter(t => (!F.acc || t.accountId === F.acc) && (!F.cat || (F.cat === '-' ? !t.category && !t.transfer : t.category === F.cat)) && (!from || t.date >= from) && (!F.dir || (F.dir === 'in' ? t.amount > 0 : t.amount < 0)) && (!q || (t.desc + ' ' + (t.note || '')).toLocaleLowerCase('tr').includes(q)))
      .sort((a, b) => b.date.localeCompare(a.date));
  };
  const drawAccs = () => {
    $('#bkAccs').innerHTML = d.accounts.map(a => `<div class="co-acc" style="--c:${a.color || '#38bdf8'}" data-acc="${a.id}"><small>${esc(a.bank || '')}</small><b>${esc(a.name)}</b><span class="bal">${D.money(D.balance(d, a.id), a.currency || 'TRY')}</span><span class="iban" title="${esc(a.iban || '')}">${esc(maskIban(a.iban))} ${a.iban ? '<button class="cp" data-cp="' + esc(a.iban) + '" title="IBAN kopyala">⧉</button>' : ''}</span><button class="icon-btn edit" data-edacc="${a.id}" title="Düzenle">✎</button></div>`).join('') + '<button class="co-acc add" id="bkNewAcc">＋<small>Hesap ekle</small></button>';
  };
  const drawRows = () => {
    const rows = filtered().slice(0, 400);
    $('#bkRows').innerHTML = rows.map(t => {
      const c = D.catOf(d, t.category), card = d.cards.find(x => x.id === t.cardId);
      return `<tr data-id="${t.id}" class="${sel.has(t.id) ? 'sel' : ''}"><td><input type="checkbox" data-ck ${sel.has(t.id) ? 'checked' : ''} aria-label="Seç"></td><td class="nw">${D.dateTR(t.date)}</td>
        <td><span class="desc">${esc(t.desc)}</span>${card ? `<span class="chip">▭ ${esc(card.last4)}</span>` : ''}${t.transfer ? `<span class="chip">⇄ ${esc(accName(t.transfer))}</span>` : ''}${t.note ? `<small class="note">${esc(t.note)}</small>` : ''}</td>
        <td>${t.transfer ? '<span class="sub">Transfer</span>' : `<select data-cat class="${c ? '' : 'empty'}" style="${c ? `--cc:${c.color}` : ''}">${catOptions(d, t.category)}</select>`}</td>
        <td class="r nw ${t.amount > 0 ? 'pos' : ''}">${t.amount > 0 ? '+' : ''}${D.money(t.amount, curOf(t.accountId))}</td><td class="sub nw">${esc(accName(t.accountId))}</td></tr>`;
    }).join('') || '<tr><td colspan="6" class="sub" style="padding:30px;text-align:center">Bu filtrede hareket yok.</td></tr>';
    const unc = d.txs.filter(t => !t.category && !t.transfer).length;
    $('#bkUncat').hidden = !unc;
    $('#bkUncat').innerHTML = `<span>⚠ <b>${unc}</b> hareketin kategorisi yok. Kategorilenmemiş hareketler raporları eksik gösterir.</span>${F.cat === '-' ? '' : '<button class="btn small" id="bkShowUnc">Yalnız onları göster</button>'}<button class="btn small grad" id="bkAuto">Otomatik öner</button>`;
    $('#bkAll').checked = rows.length && rows.every(t => sel.has(t.id));
    bulk();
  };
  const bulk = () => { $('#bkBulk').hidden = !sel.size; $('#bkN').textContent = `${sel.size} hareket seçili`; };
  drawAccs(); drawRows();
  const refilter = () => { F.q = $('#bkQ').value; F.acc = $('#bkAcc').value; F.cat = $('#bkCat').value; F.range = $('#bkRange').value; F.dir = $('#bkDir').value; sel.clear(); drawRows(); };
  ['#bkAcc', '#bkCat', '#bkRange', '#bkDir'].forEach(s => $(s).onchange = refilter); $('#bkQ').oninput = refilter;
  body.onclick = async e => {
    const t = e.target;
    if (t.id === 'bkShowUnc') { $('#bkCat').value = '-'; $('#bkRange').value = 'all'; return refilter(); }
    if (t.id === 'bkAuto') {
      const before = d.txs.map(x => [x.id, x.category]); let n = 0;
      mutate(x => { for (const tx of x.txs.filter(y => !y.category && !y.transfer)) { const c = D.suggestCategory(x, tx.desc, tx.amount); if (c) { tx.category = c; n++; } } }, { silent: true });
      drawRows(); if (n) undoable(`${n} harekete kategori önerildi`, () => { const m = new Map(before); mutate(x => x.txs.forEach(y => { if (m.has(y.id)) y.category = m.get(y.id); }), { silent: true }); drawRows(); }); else toast('Öneri bulunamadı; elle seçebilirsin');
      return;
    }
    if (t.dataset.cp) { e.stopPropagation(); try { await navigator.clipboard.writeText(t.dataset.cp); toast('IBAN kopyalandı'); } catch {} return; }
    if (t.closest('[data-edacc]')) return editAccount(t.closest('[data-edacc]').dataset.edacc);
    if (t.closest('#bkNewAcc')) return editAccount(null);
    if (t.closest('[data-acc]') && !t.closest('button')) { $('#bkAcc').value = t.closest('[data-acc]').dataset.acc; return refilter(); }
    if (t.id === 'bkAdd') return editTx(null);
    if (t.id === 'bkTransfer') return transfer();
    if (t.id === 'bkImport') return $('#bkFile').click();
    if (t.id === 'bkExport') return exportXlsx(filtered());
    if (t.id === 'bkBulkX') { sel.clear(); return drawRows(); }
    if (t.id === 'bkBulkApply' || t.id === 'bkBulkDel') {
      const ids = [...sel];
      if (t.id === 'bkBulkApply') {
        const cat = $('#bkBulkCat').value; if (!cat) return toast('Önce kategori seç');
        const before = new Map(d.txs.filter(x => sel.has(x.id)).map(x => [x.id, x.category]));
        mutate(x => x.txs.forEach(y => { if (before.has(y.id) && !y.transfer) y.category = cat; }), { silent: true });
        sel.clear(); drawRows(); undoable(`${ids.length} harekete “${D.catOf(d, cat).name}” atandı`, () => { mutate(x => x.txs.forEach(y => { if (before.has(y.id)) y.category = before.get(y.id); }), { silent: true }); drawRows(); });
      } else {
        const removed = d.txs.filter(x => sel.has(x.id));
        mutate(x => { x.txs = x.txs.filter(y => !sel.has(y.id)); }, { silent: true });
        sel.clear(); drawAccs(); drawRows(); undoable(`${removed.length} hareket silindi`, () => { mutate(x => { x.txs.push(...removed); }, { silent: true }); drawAccs(); drawRows(); });
      }
      return;
    }
    const row = t.closest('tr[data-id]');
    if (row && !t.closest('input,select')) return editTx(row.dataset.id);
  };
  body.onchange = e => {
    const t = e.target, row = t.closest('tr[data-id]');
    if (t.id === 'bkAll') { filtered().slice(0, 400).forEach(x => t.checked ? sel.add(x.id) : sel.delete(x.id)); return drawRows(); }
    if (t.matches('[data-ck]')) { t.checked ? sel.add(row.dataset.id) : sel.delete(row.dataset.id); row.classList.toggle('sel', t.checked); return bulk(); }
    if (t.matches('[data-cat]')) {
      const id = row.dataset.id, prev = d.txs.find(x => x.id === id).category, cat = t.value;
      mutate(x => { x.txs.find(y => y.id === id).category = cat; }, { silent: true });
      t.classList.toggle('empty', !cat); t.style.setProperty('--cc', D.catOf(d, cat)?.color || '');
      undoable(cat ? `Kategori: ${D.catOf(d, cat).name}` : 'Kategori kaldırıldı', () => { mutate(x => { x.txs.find(y => y.id === id).category = prev; }, { silent: true }); drawRows(); });
      if (F.cat === '-') setTimeout(drawRows, 700);
      return;
    }
    if (t.id === 'bkFile' && t.files[0]) { importStatement(t.files[0]); t.value = ''; }
  };

  async function editAccount(id) {
    const a = d.accounts.find(x => x.id === id) || {};
    const v = await modal(id ? 'Hesabı düzenle' : 'Yeni banka hesabı', [
      { name: 'name', label: 'Hesap adı', value: a.name || '', placeholder: 'ör. Ana ticari hesap' }, { name: 'bank', label: 'Banka', value: a.bank || '' },
      { name: 'iban', label: 'IBAN', value: a.iban || '', placeholder: 'TR00 0000 …' },
      { name: 'currency', label: 'Para birimi', type: 'select', options: [['TRY', '₺ Türk lirası'], ['USD', '$ ABD doları'], ['EUR', '€ Euro'], ['GBP', '£ Sterlin']], value: a.currency || 'TRY' },
      { name: 'opening', label: id ? 'Açılış bakiyesi (hareketler bunun üzerine eklenir)' : 'Bugünkü bakiye', type: 'number', step: '0.01', value: a.opening ?? 0 },
    ], { ok: 'Kaydet' });
    if (!v || !v.name.trim()) return;
    if (id) mutate(x => Object.assign(x.accounts.find(y => y.id === id), { name: v.name.trim(), bank: v.bank, iban: v.iban.trim().toUpperCase(), currency: v.currency, opening: +v.opening || 0 }));
    else mutate(x => x.accounts.push({ id: uid(), name: v.name.trim(), bank: v.bank, iban: v.iban.trim().toUpperCase(), currency: v.currency, opening: +v.opening || 0, color: ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6'][x.accounts.length % 5] }));
  }
  async function editTx(id) {
    const t = d.txs.find(x => x.id === id) || { date: D.ymd(), amount: '', accountId: F.acc || d.accounts[0]?.id };
    if (!d.accounts.length) { toast('Önce bir banka hesabı ekle'); return editAccount(null); }
    const fields = [
      { name: 'date', label: 'Tarih', type: 'date', value: t.date }, { name: 'desc', label: 'Açıklama', value: t.desc || '' },
      { name: 'amount', label: 'Tutar (giriş için +, çıkış için −)', type: 'number', step: '0.01', value: t.amount },
      { name: 'accountId', label: 'Hesap', type: 'select', options: d.accounts.map(a => [a.id, a.name]), value: t.accountId },
      { name: 'category', label: 'Kategori', type: 'select', options: [['', '— Kategorisiz —'], ...d.categories.map(c => [c.id, (c.kind === 'in' ? '↓ ' : '↑ ') + c.name])], value: t.category || '' },
      { name: 'cardId', label: 'Kart (isteğe bağlı)', type: 'select', options: [['', '—'], ...d.cards.map(c => [c.id, `${c.name} ••${c.last4}`])], value: t.cardId || '' },
      { name: 'note', label: 'Not', value: t.note || '' },
    ];
    if (id) fields.push({ name: 'del', label: 'Bu hareketi sil', type: 'checkbox', value: false });
    const v = await modal(id ? 'Hareketi düzenle' : 'Yeni hareket', fields, { ok: 'Kaydet' });
    if (!v) return;
    if (v.del) { const old = { ...t }; mutate(x => { x.txs = x.txs.filter(y => y.id !== id); }); undoable('Hareket silindi', () => mutate(x => { x.txs.push(old); })); return; }
    if (!v.desc.trim() || !(+v.amount)) { toast('Açıklama ve sıfırdan farklı bir tutar gerekli'); return; }
    const rec = { date: v.date, desc: v.desc.trim(), amount: +v.amount, accountId: v.accountId, category: v.category, cardId: v.cardId || undefined, note: v.note };
    mutate(x => { if (id) Object.assign(x.txs.find(y => y.id === id), rec); else x.txs.unshift({ id: uid(), ...rec }); });
  }
  async function transfer() {
    if (d.accounts.length < 2) { toast('Transfer için en az iki hesap gerekli'); return; }
    const v = await modal('Hesaplar arası transfer', [
      { name: 'from', label: 'Gönderen hesap', type: 'select', options: d.accounts.map(a => [a.id, `${a.name} (${D.money(D.balance(d, a.id), a.currency)})`]) },
      { name: 'to', label: 'Alan hesap', type: 'select', options: d.accounts.map(a => [a.id, a.name]), value: d.accounts[1].id },
      { name: 'amount', label: 'Tutar', type: 'number', step: '0.01', min: 0 }, { name: 'date', label: 'Tarih', type: 'date', value: D.ymd() }, { name: 'desc', label: 'Açıklama', value: 'Hesaplar arası transfer' },
    ], { ok: 'Transferi kaydet', text: 'Bu yalnızca kayıt tutar; parayı bankan üzerinden göndermen gerekir.' });
    if (!v) return;
    const a = +v.amount; if (!(a > 0) || v.from === v.to) { toast(v.from === v.to ? 'İki farklı hesap seç' : 'Geçerli bir tutar yaz'); return; }
    const fa = d.accounts.find(x => x.id === v.from), ta = d.accounts.find(x => x.id === v.to);
    if ((fa.currency || 'TRY') !== (ta.currency || 'TRY')) { toast('Farklı para birimli hesaplar arası transferi iki ayrı hareket olarak gir'); return; }
    mutate(x => { x.txs.unshift({ id: uid(), date: v.date, desc: v.desc, amount: -a, accountId: v.from, category: '', transfer: v.to }, { id: uid(), date: v.date, desc: v.desc, amount: a, accountId: v.to, category: '', transfer: v.from }); });
    toast('Transfer kaydedildi');
  }
  async function importStatement(file) {
    if (!d.accounts.length) { toast('Önce bir banka hesabı ekle'); return; }
    await loadScript(LIBS.xlsx);
    let rows;
    try {
      const buf = await file.arrayBuffer();
      let wb;
      if (/\.(csv|txt)$/i.test(file.name)) {
        const text = new TextDecoder(/\uFFFD/.test(new TextDecoder().decode(buf.slice(0, 4000))) ? 'windows-1254' : 'utf-8').decode(buf).replace(/^\uFEFF/, '');
        const first = text.split(/\r?\n/).slice(0, 5).join('\n'), FS = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
        wb = window.XLSX.read(text, { type: 'string', raw: true, FS });
      } else wb = window.XLSX.read(buf, { type: 'array', cellDates: false });
      rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }).filter(r => r.some(c => String(c).trim()));
    } catch (e) { toast('Dosya okunamadı: ' + e.message); return; }
    // Başlık satırını bul (bankalar üstte bilgi satırları koyabiliyor)
    const hi = rows.findIndex(r => D.guessColumns([r]).header); if (hi > 0) rows = rows.slice(hi);
    const g = D.guessColumns(rows);
    const cols = rows[0].map((h, i) => [String(i), `${String.fromCharCode(65 + i)}: ${String(h).slice(0, 30)}`]);
    const v = await modal(`Ekstre: ${file.name}`, [
      { name: 'acc', label: 'Hangi hesaba?', type: 'select', options: d.accounts.map(a => [a.id, a.name]), value: F.acc || d.accounts[0].id },
      { name: 'date', label: 'Tarih sütunu', type: 'select', options: cols, value: String(Math.max(0, g.date)) },
      { name: 'desc', label: 'Açıklama sütunu', type: 'select', options: cols, value: String(Math.max(0, g.desc)) },
      { name: 'amount', label: 'Tutar sütunu (tek sütun, ± işaretli)', type: 'select', options: [['', '— Borç/Alacak ayrı —'], ...cols], value: g.amount >= 0 ? String(g.amount) : (g.debit >= 0 ? '' : '2') },
      { name: 'debit', label: 'Borç / çıkan sütunu (ayrıysa)', type: 'select', options: [['', '—'], ...cols], value: g.debit >= 0 ? String(g.debit) : '' },
      { name: 'credit', label: 'Alacak / giren sütunu (ayrıysa)', type: 'select', options: [['', '—'], ...cols], value: g.credit >= 0 ? String(g.credit) : '' },
      { name: 'header', label: 'İlk satır başlık', type: 'checkbox', value: g.header },
    ], { ok: 'Önizle', text: `${rows.length} satır bulundu. Sütunları kontrol et.` });
    if (!v) return;
    const body = v.header ? rows.slice(1) : rows, existing = new Set(d.txs.filter(t => t.accountId === v.acc).map(t => `${t.date}|${t.amount.toFixed(2)}|${t.desc.slice(0, 20)}`));
    const parsed = []; let skipped = 0, dup = 0;
    for (const r of body) {
      const date = D.parseDate(r[+v.date]); const desc = String(r[+v.desc] || '').trim();
      const amount = v.amount !== '' ? D.parseAmount(r[+v.amount]) : (D.parseAmount(v.credit !== '' ? r[+v.credit] : 0) - Math.abs(D.parseAmount(v.debit !== '' ? r[+v.debit] : 0)));
      if (!date || !amount) { skipped++; continue; }
      const key = `${date}|${amount.toFixed(2)}|${desc.slice(0, 20)}`; if (existing.has(key)) { dup++; continue; } existing.add(key);
      parsed.push({ id: uid(), date, desc: desc || '(açıklamasız)', amount: Math.round(amount * 100) / 100, accountId: v.acc, category: D.suggestCategory(d, desc, amount), note: '' });
    }
    if (!parsed.length) { toast(`Aktarılacak yeni hareket yok${dup ? ` (${dup} tanesi zaten kayıtlı)` : ''}`); return; }
    const ok = await confirmBox(`${parsed.length} hareket aktarılsın mı?`, `${parsed.slice(0, 3).map(p => `${D.dateTR(p.date)} · ${p.desc.slice(0, 30)} · ${D.money(p.amount)}`).join('\n')}${parsed.length > 3 ? '\n…' : ''}${dup ? `\n${dup} tekrar eden atlandı.` : ''}${skipped ? `\n${skipped} satır okunamadı.` : ''}\n${parsed.filter(p => p.category).length} tanesine kategori önerildi.`, 'Aktar');
    if (!ok) return;
    const ids = new Set(parsed.map(p => p.id));
    mutate(x => { x.txs.push(...parsed); });
    undoable(`${parsed.length} hareket içe aktarıldı`, () => mutate(x => { x.txs = x.txs.filter(t => !ids.has(t.id)); }));
  }
  async function exportXlsx(list) {
    await loadScript(LIBS.xlsx);
    const rows = [['Tarih', 'Açıklama', 'Kategori', 'Tutar', 'Para birimi', 'Hesap', 'Kart', 'Not'], ...list.map(t => [t.date, t.desc, t.transfer ? 'Transfer' : D.catOf(d, t.category)?.name || '', t.amount, curOf(t.accountId), accName(t.accountId), d.cards.find(c => c.id === t.cardId)?.last4 || '', t.note || ''])];
    const ws = window.XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = [{ wch: 11 }, { wch: 40 }, { wch: 20 }, { wch: 14 }, { wch: 6 }, { wch: 22 }, { wch: 6 }, { wch: 30 }];
    const wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, 'Hareketler');
    download(new Blob([window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `hareketler-${D.ymd()}.xlsx`);
  }
}

// ================= Kartlar =================
export function renderCards({ d, body, mutate }) {
  const mk = D.monthKey(D.ymd());
  const spent = c => -d.txs.filter(t => t.cardId === c.id && D.monthKey(t.date) === mk && t.amount < 0).reduce((s, t) => s + t.amount, 0);
  body.innerHTML = `<div class="co-toolbar"><p class="sub" style="margin:0">Kart limitleri ve dondurma burada kayıt amaçlıdır; kartı gerçekten dondurmak için bankanın uygulamasını da kullan.</p><span class="spacer"></span><button class="btn grad small" id="cdAdd">＋ Kart ekle</button></div>
    <div class="co-cards">${d.cards.map(c => { const s = spent(c), pct = c.limit ? Math.min(100, s / c.limit * 100) : 0, h = D.personOf(d, c.holder);
      return `<div class="co-cardwrap"><div class="co-ccard ${c.frozen ? 'frozen' : ''}" style="--cc:${c.color || '#1f2937'}"><div class="top"><b>${esc(c.name)}</b><span>${c.frozen ? '❄ Donduruldu' : 'Aktif'}</span></div><div class="chipi"></div><div class="num">•••• •••• •••• ${esc(c.last4)}</div><div class="bot"><span>${esc(h?.name || '—')}</span><span>${esc(d.accounts.find(a => a.id === c.accountId)?.name || '')}</span></div></div>
        <div class="co-limit"><div class="co-kv"><span>Bu ay harcanan</span><b>${D.money(s, 'TRY', 0)}</b></div><div class="bar ${pct > 90 ? 'bad' : pct > 70 ? 'warn' : ''}"><i style="width:${pct}%"></i></div><div class="co-kv"><span>Aylık limit</span><b>${D.money(c.limit, 'TRY', 0)}</b></div></div>
        <div class="row"><button class="btn small" data-fz="${c.id}">${c.frozen ? '☀ Çöz' : '❄ Dondur'}</button><button class="btn small" data-lim="${c.id}">Limit</button><button class="btn small ghost" data-cd="${c.id}">Düzenle</button></div>
        <div class="co-list mini">${d.txs.filter(t => t.cardId === c.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5).map(t => `<div class="co-kv"><span>${D.dateTR(t.date, { day: 'numeric', month: 'short' })} · ${esc(t.desc)}</span><b>${D.money(t.amount, 'TRY')}</b></div>`).join('') || '<p class="sub">Harcama yok.</p>'}</div></div>`; }).join('') || '<p class="sub">Henüz kart eklenmedi.</p>'}</div>`;
  body.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.fz) { const c = d.cards.find(x => x.id === b.dataset.fz); mutate(x => { x.cards.find(y => y.id === c.id).frozen = !c.frozen; }); toast(c.frozen ? 'Kart donduruldu' : 'Kart çözüldü'); return; }
    if (b.dataset.lim) { const c = d.cards.find(x => x.id === b.dataset.lim); const v = await modal('Aylık limit', [{ name: 'l', label: `${c.name} ••${c.last4}`, type: 'number', value: c.limit, step: 1000, min: 0 }], { ok: 'Kaydet' }); if (v) mutate(x => { x.cards.find(y => y.id === c.id).limit = +v.l || 0; }); return; }
    if (b.id === 'cdAdd' || b.dataset.cd) {
      const c = d.cards.find(x => x.id === b.dataset.cd) || {};
      const v = await modal(c.id ? 'Kartı düzenle' : 'Yeni kart', [
        { name: 'name', label: 'Kart adı', value: c.name || '', placeholder: 'ör. Pazarlama kartı' }, { name: 'last4', label: 'Son 4 hane (tam kart numarasını yazma)', value: c.last4 || '', placeholder: '1234' },
        { name: 'holder', label: 'Kart sahibi', type: 'select', options: [['', '—'], ...d.people.map(p => [p.id, p.name])], value: c.holder || '' },
        { name: 'accountId', label: 'Bağlı hesap', type: 'select', options: d.accounts.map(a => [a.id, a.name]), value: c.accountId || d.accounts[0]?.id },
        { name: 'limit', label: 'Aylık limit', type: 'number', value: c.limit || 50000, step: 1000 },
        { name: 'color', label: 'Renk', type: 'select', options: [['#1f2937', 'Antrasit'], ['#4c1d95', 'Mor'], ['#0f766e', 'Yeşil'], ['#1e3a8a', 'Lacivert'], ['#9f1239', 'Bordo']], value: c.color || '#1f2937' },
        ...(c.id ? [{ name: 'del', label: 'Bu kartı sil', type: 'checkbox' }] : []),
      ], { ok: 'Kaydet' });
      if (!v) return;
      if (v.del) { if (await confirmBox('Kart silinsin mi?', 'Harcamalar silinmez, yalnızca karttan ayrılır.', 'Sil')) mutate(x => { x.cards = x.cards.filter(y => y.id !== c.id); x.txs.forEach(t => { if (t.cardId === c.id) delete t.cardId; }); }); return; }
      const last4 = v.last4.replace(/\D/g, '').slice(-4);
      if (!v.name.trim() || last4.length !== 4) { toast('Kart adı ve 4 haneli son numara gerekli'); return; }
      const rec = { name: v.name.trim(), last4, holder: v.holder, accountId: v.accountId, limit: +v.limit || 0, color: v.color };
      mutate(x => { if (c.id) Object.assign(x.cards.find(y => y.id === c.id), rec); else x.cards.push({ id: uid(), frozen: false, ...rec }); });
    }
  };
}

// ================= Faturalar =================
let invFilter = 'all';
export function renderInvoices({ d, body, mutate }) {
  const st = i => D.invoiceStatus(i);
  const sum = s => d.invoices.filter(i => s === 'all' || st(i) === s).reduce((a, i) => a + D.invoiceTotal(i), 0);
  const counts = s => d.invoices.filter(i => s === 'all' || st(i) === s).length;
  const draw = () => {
    const list = d.invoices.filter(i => invFilter === 'all' || st(i) === invFilter).sort((a, b) => b.issue.localeCompare(a.issue));
    body.innerHTML = `
      <div class="co-sums">${[['all', 'Tümü'], ['draft', 'Taslak'], ['sent', 'Gönderildi'], ['overdue', 'Gecikmiş'], ['paid', 'Ödendi']].map(([k, l]) => `<button class="co-sum ${k} ${invFilter === k ? 'on' : ''}" data-f="${k}"><small>${l} · ${counts(k)}</small><b>${D.money(sum(k), 'TRY', 0)}</b></button>`).join('')}</div>
      <div class="co-toolbar"><span class="spacer"></span><button class="btn grad small" id="ivNew">＋ Yeni fatura</button></div>
      <div class="co-table-wrap"><table class="co-table"><thead><tr><th>Fatura no</th><th>Müşteri</th><th>Düzenleme</th><th>Vade</th><th class="r">Tutar (KDV dahil)</th><th>Durum</th><th></th></tr></thead><tbody>
      ${list.map(i => `<tr data-id="${i.id}"><td class="mono">${esc(i.no)}</td><td><b>${esc(i.customer)}</b></td><td class="nw">${D.dateTR(i.issue)}</td><td class="nw">${D.dateTR(i.due)}${st(i) === 'overdue' ? `<small class="bad"> · ${-Math.round((new Date(i.due + 'T12:00') - new Date(D.ymd() + 'T12:00')) / 864e5)} gün</small>` : ''}</td><td class="r nw">${D.money(D.invoiceTotal(i))}</td><td><span class="pill ${st(i)}">${D.INV_LABEL[st(i)]}</span></td><td class="r"><button class="icon-btn" data-menu="${i.id}" title="İşlemler">⋯</button></td></tr>`).join('') || '<tr><td colspan="7" class="sub" style="padding:30px;text-align:center">Fatura yok.</td></tr>'}</tbody></table></div>
      <p class="sub small">Bu bölüm fatura takibi içindir; resmi e-Fatura/e-Arşiv düzenlemek için entegratörünü ya da GİB portalını kullan.</p>`;
  };
  draw();
  body.onclick = async e => {
    const f = e.target.closest('[data-f]'); if (f) { invFilter = f.dataset.f; return draw(); }
    if (e.target.closest('#ivNew')) return editInvoice(null);
    const m = e.target.closest('[data-menu]');
    if (m) {
      const i = d.invoices.find(x => x.id === m.dataset.menu), s = st(i);
      return popup(m, [
        { label: '✎ Düzenle', run: () => editInvoice(i.id) },
        { label: '🖨 Yazdır / PDF', run: () => printInvoice(d, i) },
        ...(s !== 'paid' ? [{ label: '✉ E-postayla gönder', run: () => sendInvoice(i) }] : []),
        ...(s === 'draft' ? [{ label: '➤ Gönderildi olarak işaretle', run: () => mutate(x => { x.invoices.find(y => y.id === i.id).status = 'sent'; }) }] : []),
        ...(s !== 'paid' && s !== 'draft' ? [{ label: '✓ Ödendi olarak işaretle', run: () => markPaid(i) }] : []),
        ...(s === 'paid' ? [{ label: '↺ Ödenmedi yap', run: () => mutate(x => { const y = x.invoices.find(z => z.id === i.id); y.status = 'sent'; if (y.txId) x.txs = x.txs.filter(t => t.id !== y.txId); y.txId = null; y.paidAt = null; }) }] : []),
        { label: '⧉ Çoğalt', run: () => mutate(x => { x.invoices.push({ ...structuredClone(i), id: uid(), no: nextNo(x), issue: D.ymd(), due: D.addDays(D.ymd(), 30), status: 'draft', paidAt: null, txId: null }); }) },
        { label: '🗑 Sil', run: async () => { if (await confirmBox('Fatura silinsin mi?', `${i.no} · ${i.customer}`, 'Sil')) { mutate(x => { x.invoices = x.invoices.filter(y => y.id !== i.id); }); undoable('Fatura silindi', () => mutate(x => { x.invoices.push(i); })); } } },
      ]);
    }
    const row = e.target.closest('tr[data-id]'); if (row) editInvoice(row.dataset.id);
  };
  const nextNo = x => { const y = new Date().getFullYear(), pre = (x.profile.name || 'FTR').replace(/[^A-ZÇĞİÖŞÜa-zçğıöşü]/g, '').slice(0, 3).toLocaleUpperCase('tr').replace(/[ÇĞİÖŞÜ]/g, c => ({ Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' })[c]) || 'FTR'; const n = Math.max(0, ...x.invoices.filter(i => i.no.startsWith(pre + y)).map(i => +i.no.slice(-9) || 0)) + 1; return `${pre}${y}${String(n).padStart(9, '0')}`; };
  async function markPaid(i) {
    const v = await modal('Ödeme alındı', [{ name: 'acc', label: 'Hangi hesaba?', type: 'select', options: d.accounts.filter(a => (a.currency || 'TRY') === 'TRY').map(a => [a.id, a.name]) }, { name: 'date', label: 'Tarih', type: 'date', value: D.ymd() }, { name: 'tx', label: 'Banka hareketi olarak da ekle', type: 'checkbox', value: true }], { ok: 'Ödendi', text: `${i.customer} · ${D.money(D.invoiceTotal(i))}` });
    if (!v) return;
    mutate(x => { const y = x.invoices.find(z => z.id === i.id); y.status = 'paid'; y.paidAt = v.date; if (v.tx && v.acc) { const t = { id: uid(), date: v.date, desc: `${i.customer} – ${i.no} tahsilatı`, amount: Math.round(D.invoiceTotal(i) * 100) / 100, accountId: v.acc, category: 'satis', note: '' }; x.txs.unshift(t); y.txId = t.id; } });
    toast('Fatura ödendi olarak işaretlendi');
  }
  async function sendInvoice(i) {
    const { openCompose } = await import('./mail.js');
    if (i.status === 'draft') mutate(x => { x.invoices.find(y => y.id === i.id).status = 'sent'; }, { silent: true });
    openCompose({ to: i.email || '', subject: `${d.profile.name} – ${i.no} numaralı fatura`, html: `<p>Sayın ${esc(i.customer)},</p><p>${esc(i.no)} numaralı faturanızın ayrıntıları aşağıdadır. Son ödeme tarihi <b>${D.dateTR(i.due, { day: 'numeric', month: 'long', year: 'numeric' })}</b>.</p>${invoiceHTML(d, i, true)}<p>Ödemeyi ${esc(d.profile.iban || 'IBAN')} numaralı hesabımıza yapabilirsiniz.</p><p>Saygılarımızla,<br>${esc(d.profile.name)}</p>` });
  }
  async function editInvoice(id) {
    const i = structuredClone(d.invoices.find(x => x.id === id) || { id: null, no: nextNo(d), customer: '', email: '', issue: D.ymd(), due: D.addDays(D.ymd(), 30), items: [{ desc: '', qty: 1, price: 0, vat: 20 }], status: 'draft', note: '' });
    const dlg = document.createElement('dialog'); dlg.className = 'mdl wide inv-ed';
    const itemRow = (it, k) => `<tr data-k="${k}"><td><input data-f="desc" value="${esc(it.desc)}" placeholder="Ürün / hizmet"></td><td><input data-f="qty" type="number" step="any" value="${it.qty}"></td><td><input data-f="price" type="number" step="0.01" value="${it.price}"></td><td><select data-f="vat">${[0, 1, 10, 20].map(v => `<option ${+it.vat === v ? 'selected' : ''}>${v}</option>`).join('')}</select></td><td class="r nw" data-line>${D.money(it.qty * it.price)}</td><td><button type="button" class="icon-btn" data-rm="${k}">✕</button></td></tr>`;
    dlg.innerHTML = `<form method="dialog"><h3>${id ? 'Faturayı düzenle' : 'Yeni fatura'}</h3>
      <div class="inv-grid"><label>Fatura no<input name="no" value="${esc(i.no)}" required></label><label>Müşteri<input name="customer" value="${esc(i.customer)}" required list="ivCust"></label><label>Müşteri e-postası<input name="email" type="email" value="${esc(i.email || '')}"></label><label>Düzenleme tarihi<input name="issue" type="date" value="${i.issue}"></label><label>Vade<input name="due" type="date" value="${i.due}"></label></div>
      <datalist id="ivCust">${[...new Set(d.invoices.map(x => x.customer))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <table class="co-table inv-items"><thead><tr><th>Açıklama</th><th>Miktar</th><th>Birim fiyat</th><th>KDV %</th><th class="r">Tutar</th><th></th></tr></thead><tbody id="ivItems">${i.items.map(itemRow).join('')}</tbody></table>
      <button type="button" class="btn small" id="ivAddItem">＋ Kalem ekle</button>
      <div class="inv-tot" id="ivTot"></div>
      <label class="full">Not<textarea name="note" rows="2">${esc(i.note || '')}</textarea></label>
      <footer><button type="button" class="btn ghost" data-c>Vazgeç</button><button class="btn grad" value="ok">Kaydet</button></footer></form>`;
    document.body.appendChild(dlg); dlg.showModal();
    const items = () => [...dlg.querySelectorAll('#ivItems tr')].map(tr => ({ desc: tr.querySelector('[data-f=desc]').value, qty: +tr.querySelector('[data-f=qty]').value || 0, price: +tr.querySelector('[data-f=price]').value || 0, vat: +tr.querySelector('[data-f=vat]').value }));
    const tot = () => { const its = items(), x = { items: its }; dlg.querySelectorAll('#ivItems tr').forEach((tr, k) => { tr.querySelector('[data-line]').textContent = D.money(its[k].qty * its[k].price); }); const sub = D.invoiceSub(x), all = D.invoiceTotal(x); dlg.querySelector('#ivTot').innerHTML = `<div class="co-kv"><span>Ara toplam</span><b>${D.money(sub)}</b></div><div class="co-kv"><span>KDV</span><b>${D.money(all - sub)}</b></div><div class="co-kv big"><span>Genel toplam</span><b>${D.money(all)}</b></div>`; };
    tot();
    dlg.addEventListener('input', tot); dlg.addEventListener('change', tot);
    dlg.querySelector('#ivAddItem').onclick = () => { dlg.querySelector('#ivItems').insertAdjacentHTML('beforeend', itemRow({ desc: '', qty: 1, price: 0, vat: 20 }, Date.now())); tot(); };
    dlg.querySelector('#ivItems').onclick = e => { const r = e.target.closest('[data-rm]'); if (r && dlg.querySelectorAll('#ivItems tr').length > 1) { r.closest('tr').remove(); tot(); } };
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('[data-c]').onclick = close; dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.querySelector('form').onsubmit = e => {
      e.preventDefault(); const f = new FormData(e.target), its = items().filter(x => x.desc.trim() || x.price);
      if (!its.length) { toast('En az bir kalem ekle'); return; }
      if (f.get('due') < f.get('issue')) { toast('Vade, düzenleme tarihinden önce olamaz'); return; }
      const rec = { no: f.get('no').trim(), customer: f.get('customer').trim(), email: f.get('email').trim(), issue: f.get('issue'), due: f.get('due'), items: its, note: f.get('note') };
      if (d.invoices.some(x => x.no === rec.no && x.id !== id)) { toast('Bu fatura numarası zaten var'); return; }
      mutate(x => { if (id) Object.assign(x.invoices.find(y => y.id === id), rec); else x.invoices.push({ id: uid(), status: 'draft', paidAt: null, ...rec }); });
      close(); toast('Fatura kaydedildi');
    };
  }
}
export function invoiceHTML(d, i, compactMail = false) {
  const sub = D.invoiceSub(i), all = D.invoiceTotal(i);
  const vatRows = Object.entries(i.items.reduce((m, it) => { m[it.vat] = (m[it.vat] || 0) + it.qty * it.price * it.vat / 100; return m; }, {})).filter(([, v]) => v);
  return `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:12px 0" cellpadding="8"><thead><tr style="background:#f1f3f7;text-align:left"><th>Açıklama</th><th style="text-align:right">Miktar</th><th style="text-align:right">Birim fiyat</th><th style="text-align:right">KDV</th><th style="text-align:right">Tutar</th></tr></thead><tbody>${i.items.map(it => `<tr style="border-bottom:1px solid #e5e7eb"><td>${esc(it.desc)}</td><td style="text-align:right">${it.qty}</td><td style="text-align:right">${D.money(it.price)}</td><td style="text-align:right">%${it.vat}</td><td style="text-align:right">${D.money(it.qty * it.price)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="4" style="text-align:right">Ara toplam</td><td style="text-align:right">${D.money(sub)}</td></tr>${vatRows.map(([r, v]) => `<tr><td colspan="4" style="text-align:right">KDV (%${r})</td><td style="text-align:right">${D.money(v)}</td></tr>`).join('')}<tr><td colspan="4" style="text-align:right"><b>Genel toplam</b></td><td style="text-align:right"><b>${D.money(all)}</b></td></tr></tfoot></table>${compactMail ? '' : ''}`;
}
async function printInvoice(d, i) {
  const { createEvaluator } = await import('./formula.js');
  const words = createEvaluator(a => ({ A1: String(Math.round(D.invoiceTotal(i) * 100) / 100), B1: '=YAZIYLA(A1)' })[a])('B1');
  const p = d.profile, w = window.open('', '_blank');
  if (!w) { toast('Açılır pencere engellendi'); return; }
  w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(i.no)}</title><style>body{font:14px/1.5 system-ui,sans-serif;color:#111;max-width:800px;margin:40px auto;padding:0 30px}h1{font-size:28px;margin:0}header{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid #111;padding-bottom:16px;margin-bottom:20px}.meta{text-align:right}small{color:#555}.box{display:flex;justify-content:space-between;gap:20px;margin-bottom:10px}@media print{body{margin:0}}</style></head><body>
    <header><div><h1>${esc(p.name)}</h1><small>${esc(p.legal || '')}<br>${esc(p.address || '')}<br>${esc(p.taxOffice ? p.taxOffice + ' V.D.' : '')} ${esc(p.vkn ? 'VKN: ' + p.vkn : '')}<br>${esc(p.phone || '')} ${esc(p.email || '')}</small></div>
    <div class="meta"><h1>FATURA</h1><b>${esc(i.no)}</b><br>Tarih: ${D.dateTR(i.issue, { day: '2-digit', month: '2-digit', year: 'numeric' })}<br>Vade: ${D.dateTR(i.due, { day: '2-digit', month: '2-digit', year: 'numeric' })}</div></header>
    <div class="box"><div><small>SAYIN</small><br><b>${esc(i.customer)}</b><br>${esc(i.email || '')}</div></div>
    ${invoiceHTML(d, i)}<p><b>Yalnız:</b> <i>${esc(words)}</i></p>${i.note ? `<p>${esc(i.note)}</p>` : ''}<p><small>Ödeme: ${esc(p.iban || '')}</small></p>
    <p style="margin-top:40px"><small>Bu belge bilgi amaçlıdır; resmi e-Fatura/e-Arşiv faturası yerine geçmez.</small></p><script>onload=()=>print()<\/script></body></html>`);
  w.document.close();
}
