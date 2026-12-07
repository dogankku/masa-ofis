// Hesap tablosu modülü
import { button, sep, select, color, action } from './ui.js';
import { createEvaluator, formatValue, addr, colName, parseRef, shiftRefs, FormulaError, toEnglishName, FUNCTION_NAMES } from './formula.js';
import { download, loadScript, LIBS, toast, esc } from './store.js';

export function sheetFromWorkbook(wb) {
  const ws = wb.Sheets[wb.SheetNames[0]];
  const cells = {};
  for (const key of Object.keys(ws)) {
    if (key[0] === '!') continue;
    const c = ws[key];
    cells[key] = c.f ? '=' + c.f : String(c.v ?? '');
  }
  const range = window.XLSX.utils.decode_range(ws['!ref'] || 'A1');
  return { cells, styles: {}, rows: Math.max(100, range.e.r + 20), cols: Math.max(26, range.e.c + 5) };
}

export function Sheet(ctx) {
  const { toolbar: tb, body, actions, status, file } = ctx;
  const data = { cells: {}, styles: {}, rows: 100, cols: 26, ...(file.content || {}) };
  let ev;
  let active = { r: 0, c: 0 }, anchor = { r: 0, c: 0 };
  let editing = null; // { td, input, original }
  const undo = [], redo = [];

  // ----- Düzen -----
  body.style.display = 'flex'; body.style.flexDirection = 'column'; body.style.overflow = 'hidden';
  body.innerHTML = `
    <div class="formula-bar"><span class="addr">A1</span><span class="fx">fx</span><input spellcheck="false" list="fnList" placeholder="Değer ya da =TOPLA(A1:A5)"></div>
    <datalist id="fnList">${FUNCTION_NAMES.map(n => `<option value="=${n}(">`).join('')}</datalist>
    <div class="grid-wrap" style="flex:1;overflow:auto;position:relative"><input class="sink" aria-label="Hücre girişi" autocomplete="off" style="position:fixed;left:-9999px;top:0;width:10px;opacity:0"><table class="grid"></table></div>`;
  const addrBox = body.querySelector('.addr');
  const fbar = body.querySelector('.formula-bar input');
  const wrap = body.querySelector('.grid-wrap');
  const table = body.querySelector('.grid');
  const sink = body.querySelector('.sink'); // klavye/IME girişini yakalar (Türkçe karakterler, mobil)
  let tabStart = null;

  function buildGrid() {
    let h = '<thead><tr><th></th>';
    for (let c = 0; c < data.cols; c++) h += `<th data-col="${c}">${colName(c)}</th>`;
    h += '</tr></thead><tbody>';
    for (let r = 0; r < data.rows; r++) {
      h += `<tr><th data-row="${r}">${r + 1}</th>`;
      for (let c = 0; c < data.cols; c++) h += `<td data-r="${r}" data-c="${c}"></td>`;
      h += '</tr>';
    }
    table.innerHTML = h + '</tbody>';
    recalc();
  }
  const td = (r, c) => table.rows[r + 1]?.cells[c + 1];

  function recalc() {
    ev = createEvaluator(a => data.cells[a]);
    for (const cell of table.querySelectorAll('td[data-filled]')) { cell.textContent = ''; cell.className = ''; cell.removeAttribute('style'); cell.removeAttribute('data-filled'); }
    const keys = new Set([...Object.keys(data.cells), ...Object.keys(data.styles)]);
    for (const k of keys) {
      const p = parseRef(k); if (!p) continue;
      const cell = td(p.r, p.c); if (!cell) continue;
      const v = data.cells[k] !== undefined ? ev(k) : '';
      const st = data.styles[k] || {};
      cell.textContent = formatValue(v, st.fmt);
      cell.dataset.filled = 1;
      cell.className = (typeof v === 'number' ? 'num' : '') + (v instanceof FormulaError ? ' err' : '');
      cell.style.cssText = [st.b && 'font-weight:700', st.i && 'font-style:italic', st.u && 'text-decoration:underline',
        st.align && `text-align:${st.align}`, st.color && `color:${st.color}`, st.bg && `background:${st.bg}`].filter(Boolean).join(';');
    }
    paintSelection();
    updateStatus();
  }

  // ----- Seçim -----
  const rangeBox = () => ({ r1: Math.min(active.r, anchor.r), r2: Math.max(active.r, anchor.r), c1: Math.min(active.c, anchor.c), c2: Math.max(active.c, anchor.c) });
  const eachInRange = fn => { const b = rangeBox(); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) fn(r, c, addr(r, c)); };

  function paintSelection() {
    table.querySelectorAll('.active,.in-range,.hl').forEach(e => e.classList.remove('active', 'in-range', 'hl'));
    const b = rangeBox();
    const multi = b.r1 !== b.r2 || b.c1 !== b.c2;
    for (let r = b.r1; r <= b.r2; r++) { table.rows[r + 1]?.cells[0].classList.add('hl'); if (multi) for (let c = b.c1; c <= b.c2; c++) td(r, c)?.classList.add('in-range'); }
    for (let c = b.c1; c <= b.c2; c++) table.rows[0].cells[c + 1]?.classList.add('hl');
    td(active.r, active.c)?.classList.add('active');
    const a = addr(active.r, active.c);
    addrBox.textContent = multi ? `${addr(b.r1, b.c1)}:${addr(b.r2, b.c2)}` : a;
    if (document.activeElement !== fbar) fbar.value = data.cells[a] ?? '';
    const st = data.styles[a] || {};
    toggles.b.classList.toggle('on', !!st.b); toggles.i.classList.toggle('on', !!st.i); toggles.u.classList.toggle('on', !!st.u);
    fmtSel.value = st.fmt || '';
  }
  function focusGrid() { sink.focus({ preventScroll: true }); }
  function enterMove(up) {
    const c = tabStart ?? active.c; tabStart = null;
    select_(active.r + (up ? -1 : 1), up ? active.c : c);
  }
  function tabMove(back) {
    if (tabStart === null) tabStart = active.c;
    select_(active.r, active.c + (back ? -1 : 1));
  }
  function select_(r, c, extend = false) {
    active = { r: Math.max(0, Math.min(data.rows - 1, r)), c: Math.max(0, Math.min(data.cols - 1, c)) };
    if (!extend) anchor = { ...active };
    paintSelection();
    td(active.r, active.c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function updateStatus() {
    const vals = []; let count = 0;
    eachInRange((r, c, a) => { if (data.cells[a] !== undefined && data.cells[a] !== '') { count++; const v = ev(a); if (typeof v === 'number') vals.push(v); } });
    if (vals.length > 1) {
      const sum = vals.reduce((x, y) => x + y, 0);
      status.innerHTML = `<span>Toplam: <b>${formatValue(sum)}</b></span><span>Ortalama: <b>${formatValue(Math.round(sum / vals.length * 1e4) / 1e4)}</b></span><span>Sayı: ${count}</span><span>Min: ${formatValue(Math.min(...vals))}</span><span>Maks: ${formatValue(Math.max(...vals))}</span>`;
    } else status.innerHTML = `<span>${Object.keys(data.cells).length} dolu hücre</span><span>Formül için = ile başlayın · Türkçe (TOPLA, EĞER…) ve İngilizce (SUM, IF…) adlar geçerli</span>`;
  }

  // ----- Değişiklik ve geri alma -----
  function snapshot() { undo.push(JSON.stringify({ cells: data.cells, styles: data.styles, rows: data.rows, cols: data.cols })); if (undo.length > 100) undo.shift(); redo.length = 0; }
  function restore(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify({ cells: data.cells, styles: data.styles, rows: data.rows, cols: data.cols }));
    const s = JSON.parse(from.pop());
    const rebuild = s.rows !== data.rows || s.cols !== data.cols;
    Object.assign(data, s);
    rebuild ? buildGrid() : recalc();
    ctx.changed();
  }
  function setCell(a, raw) { if (raw === '' || raw == null) delete data.cells[a]; else data.cells[a] = raw; }
  function commit(fn) { snapshot(); fn(); recalc(); ctx.changed(); }

  // ----- Hücre düzenleme -----
  function startEdit(initial) {
    if (editing) return;
    const cell = td(active.r, active.c);
    const a = addr(active.r, active.c);
    const original = data.cells[a] ?? '';
    const input = document.createElement('input');
    input.value = initial ?? original;
    cell.textContent = ''; cell.appendChild(input);
    editing = { cell, input, original, a };
    input.focus();
    input.oninput = () => { fbar.value = input.value; };
    input.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); enterMove(e.shiftKey); }
      else if (e.key === 'Tab') { e.preventDefault(); finishEdit(true); tabMove(e.shiftKey); }
      else if (e.key === 'Escape') { finishEdit(false); }
      e.stopPropagation();
    };
    input.onblur = () => editing?.input === input && finishEdit(true);
  }
  function finishEdit(save, value) {
    if (!editing) return;
    const { input, original, a } = editing;
    const v = value ?? input.value;
    editing = null;
    input.remove();
    if (save && v !== original) commit(() => setCell(a, v)); else recalc();
    focusGrid();
  }

  fbar.addEventListener('focus', () => { if (editing) finishEdit(true); });
  fbar.addEventListener('keydown', e => {
    const a = addr(active.r, active.c);
    if (e.key === 'Enter') { e.preventDefault(); if (fbar.value !== (data.cells[a] ?? '')) commit(() => setCell(a, fbar.value)); fbar.blur(); select_(active.r + 1, active.c); focusGrid(); }
    if (e.key === 'Escape') { fbar.value = data.cells[a] ?? ''; focusGrid(); }
  });

  // ----- Fare -----
  let dragging = false;
  table.addEventListener('mousedown', e => {
    const cell = e.target.closest('td');
    if (cell && !e.target.closest('input')) {
      e.preventDefault();
      // Formül yazılırken tıklanan hücreyi başvuru olarak ekle
      const target = editing?.input || (document.activeElement === fbar ? fbar : null);
      if (target && target.value.startsWith('=') && /[=(;,:+\-*/^&<> ]$/.test(target.value)) {
        target.value += addr(+cell.dataset.r, +cell.dataset.c);
        if (target !== fbar) fbar.value = target.value;
        target.focus();
        return;
      }
      if (editing) finishEdit(true);
      focusGrid(); tabStart = null;
      select_(+cell.dataset.r, +cell.dataset.c, e.shiftKey);
      dragging = true;
      return;
    }
    const th = e.target.closest('th');
    if (th?.dataset.col) { e.preventDefault(); anchor = { r: 0, c: +th.dataset.col }; active = { r: data.rows - 1, c: +th.dataset.col }; paintSelection(); updateStatus(); focusGrid(); }
    if (th?.dataset.row) { e.preventDefault(); anchor = { r: +th.dataset.row, c: 0 }; active = { r: +th.dataset.row, c: data.cols - 1 }; paintSelection(); updateStatus(); focusGrid(); }
  });
  table.addEventListener('mouseover', e => {
    if (!dragging) return;
    const cell = e.target.closest('td'); if (!cell) return;
    active = { r: +cell.dataset.r, c: +cell.dataset.c }; paintSelection();
  });
  const up = () => { if (dragging) { dragging = false; updateStatus(); } };
  document.addEventListener('mouseup', up);
  table.addEventListener('dblclick', e => { if (e.target.closest('td')) startEdit(); });

  // ----- Klavye -----
  wrap.addEventListener('keydown', e => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dr, dc] = moves[e.key];
      if (mod) { // veri kenarına atla
        let { r, c } = active;
        while (r + dr >= 0 && r + dr < data.rows && c + dc >= 0 && c + dc < data.cols && data.cells[addr(r + dr, c + dc)] !== undefined) { r += dr; c += dc; }
        if (r === active.r && c === active.c) { r = dr ? (dr > 0 ? data.rows - 1 : 0) : r; c = dc ? (dc > 0 ? data.cols - 1 : 0) : c; }
        select_(r, c, e.shiftKey);
      } else select_(active.r + dr, active.c + dc, e.shiftKey);
      if (e.shiftKey) updateStatus();
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); enterMove(e.shiftKey); return; }
    if (e.key === 'Tab') { e.preventDefault(); tabMove(e.shiftKey); return; }
    if (e.key === 'F2') { e.preventDefault(); startEdit(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); commit(() => eachInRange((r, c, a) => setCell(a, ''))); return; }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); restore(undo, redo); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); restore(redo, undo); return; }
    if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleStyle('b'); return; }
    if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); toggleStyle('i'); return; }
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); anchor = { r: 0, c: 0 }; active = { r: data.rows - 1, c: data.cols - 1 }; paintSelection(); updateStatus(); return; }
  });
  sink.addEventListener('input', () => { const v = sink.value; sink.value = ''; if (v && !editing) startEdit(v); });

  // Kopyala / kes / yapıştır (TSV — Excel ile uyumlu)
  let clipOrigin = null;
  function copyTo(e) {
    e.preventDefault();
    const b = rangeBox(); const rows = [];
    for (let r = b.r1; r <= b.r2; r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push(data.cells[addr(r, c)] ?? ''); rows.push(row.join('\t')); }
    e.clipboardData.setData('text/plain', rows.join('\n'));
    clipOrigin = { r: b.r1, c: b.c1 };
  }
  wrap.addEventListener('copy', e => { if (!editing) copyTo(e); });
  wrap.addEventListener('cut', e => { if (editing) return; copyTo(e); clipOrigin = null; commit(() => eachInRange((r, c, a) => setCell(a, ''))); });
  wrap.addEventListener('paste', e => {
    if (editing) return;
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain'); if (!text) return;
    const rows = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(l => l.split('\t'));
    const dr = clipOrigin ? active.r - clipOrigin.r : 0, dc = clipOrigin ? active.c - clipOrigin.c : 0;
    commit(() => {
      const needR = active.r + rows.length, needC = active.c + Math.max(...rows.map(r => r.length));
      rows.forEach((row, i) => row.forEach((v, j) => {
        // Göreli formül başvurularını kaydır
        const moved = shiftRefs(v, (r, c) => ({ r: r + dr, c: c + dc }));
        setCell(addr(active.r + i, active.c + j), moved);
      }));
      if (needR > data.rows || needC > data.cols) { data.rows = Math.max(data.rows, needR + 10); data.cols = Math.max(data.cols, needC); buildGrid(); }
    });
    anchor = { ...active }; active = { r: active.r + rows.length - 1, c: active.c + rows[0].length - 1 }; paintSelection();
  });

  // ----- Biçim -----
  function toggleStyle(k) {
    const on = !(data.styles[addr(active.r, active.c)] || {})[k];
    setStyle(k, on || undefined);
  }
  function setStyle(k, v) {
    commit(() => eachInRange((r, c, a) => {
      const st = { ...(data.styles[a] || {}) };
      if (v === undefined || v === '') delete st[k]; else st[k] = v;
      if (Object.keys(st).length) data.styles[a] = st; else delete data.styles[a];
    }));
  }

  // ----- Satır / sütun işlemleri -----
  function remap(fn) {
    const cells = {}, styles = {};
    for (const [k, v] of Object.entries(data.cells)) { const p = parseRef(k); const n = fn(p.r, p.c); if (n) cells[addr(n.r, n.c)] = shiftRefs(v, fn); }
    for (const [k, v] of Object.entries(data.styles)) { const p = parseRef(k); const n = fn(p.r, p.c); if (n) styles[addr(n.r, n.c)] = v; }
    data.cells = cells; data.styles = styles;
  }
  const insertRow = () => commit(() => { const at = rangeBox().r1; remap((r, c) => ({ r: r >= at ? r + 1 : r, c })); data.rows++; buildGrid(); });
  const deleteRow = () => commit(() => { const { r1, r2 } = rangeBox(), n = r2 - r1 + 1; remap((r, c) => r >= r1 && r <= r2 ? null : { r: r > r2 ? r - n : r, c }); });
  const insertCol = () => commit(() => { const at = rangeBox().c1; remap((r, c) => ({ r, c: c >= at ? c + 1 : c })); data.cols++; buildGrid(); });
  const deleteCol = () => commit(() => { const { c1, c2 } = rangeBox(), n = c2 - c1 + 1; remap((r, c) => c >= c1 && c <= c2 ? null : { r, c: c > c2 ? c - n : c }); });

  function sortRange(desc) {
    const b = rangeBox();
    if (b.r1 === b.r2) { toast('Sıralamak için birden fazla satır seçin'); return; }
    commit(() => {
      const rows = [];
      for (let r = b.r1; r <= b.r2; r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push([data.cells[addr(r, c)], data.styles[addr(r, c)]]); rows.push({ key: ev(addr(r, active.c)), row }); }
      rows.sort((x, y) => {
        const a = x.key, bb = y.key;
        if (a === '' && bb !== '') return 1; if (bb === '' && a !== '') return -1;
        const res = typeof a === 'number' && typeof bb === 'number' ? a - bb : String(a).localeCompare(String(bb), 'tr');
        return desc ? -res : res;
      });
      rows.forEach((o, i) => o.row.forEach(([v, s], j) => {
        const a = addr(b.r1 + i, b.c1 + j);
        setCell(a, v); if (s) data.styles[a] = s; else delete data.styles[a];
      }));
    });
  }

  function autoSum() {
    const { r, c } = active;
    let top = r - 1;
    while (top >= 0 && typeof ev(addr(top, c)) === 'number') top--;
    if (top + 1 <= r - 1) commit(() => setCell(addr(r, c), `=TOPLA(${addr(top + 1, c)}:${addr(r - 1, c)})`));
    else { let left = c - 1; while (left >= 0 && typeof ev(addr(r, left)) === 'number') left--; if (left + 1 <= c - 1) commit(() => setCell(addr(r, c), `=TOPLA(${addr(r, left + 1)}:${addr(r, c - 1)})`)); else startEdit('=TOPLA('); }
  }

  // ----- Grafik -----
  async function chart() {
    const b = rangeBox();
    if (b.r1 === b.r2 && b.c1 === b.c2) { toast('Önce grafik verisini seçin (ilk sütun etiket, ilk satır başlık)'); return; }
    try { await loadScript('https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js'); } catch { toast('Grafik kütüphanesi yüklenemedi (internet gerekli)'); return; }
    const head = []; for (let c = b.c1 + 1; c <= b.c2; c++) head.push(String(ev(addr(b.r1, c))));
    const labels = [], series = head.map(() => []);
    for (let r = b.r1 + 1; r <= b.r2; r++) { labels.push(String(ev(addr(r, b.c1)))); for (let c = b.c1 + 1; c <= b.c2; c++) { const v = ev(addr(r, c)); series[c - b.c1 - 1].push(typeof v === 'number' ? v : 0); } }
    const ov = document.createElement('div');
    ov.className = 'present'; ov.style.cursor = 'default'; ov.style.background = '#000a';
    ov.innerHTML = `<div style="background:rgba(18,20,27,.97);border:1px solid rgba(255,255,255,.14);padding:16px;border-radius:18px;width:min(860px,94vw)">
      <div style="display:flex;gap:8px;margin-bottom:10px;align-items:center"><b style="flex:1">Grafik</b>
      <select class="btn"><option value="bar">Sütun</option><option value="line">Çizgi</option><option value="pie">Pasta</option><option value="doughnut">Halka</option></select>
      <button class="btn" data-png>PNG indir</button><button class="btn" data-close>Kapat</button></div><canvas height="420"></canvas></div>`;
    document.body.appendChild(ov);
    const palette = ['#2b5cab', '#1f7a4d', '#c2551f', '#8e44ad', '#d4a017', '#16a085'];
    let ch;
    const draw = type => {
      ch?.destroy();
      ch = new window.Chart(ov.querySelector('canvas'), { type, data: { labels, datasets: series.map((d, i) => ({ label: head[i], data: d, backgroundColor: type.match(/pie|doughnut/) ? palette : palette[i % 6], borderColor: palette[i % 6] })) }, options: { responsive: true } });
    };
    draw('bar');
    ov.querySelector('select').onchange = e => draw(e.target.value);
    ov.querySelector('[data-png]').onclick = () => { const a = document.createElement('a'); a.href = ch.toBase64Image(); a.download = ctx.title() + '-grafik.png'; a.click(); };
    ov.querySelector('[data-close]').onclick = () => ov.remove();
  }

  // ----- Araç çubuğu -----
  button(tb, '↶', 'Geri al (Ctrl+Z)', () => restore(undo, redo));
  button(tb, '↷', 'Yinele (Ctrl+Y)', () => restore(redo, undo));
  sep(tb);
  const toggles = {
    b: button(tb, '<b>K</b>', 'Kalın (Ctrl+B)', () => toggleStyle('b')),
    i: button(tb, '<i>İ</i>', 'İtalik (Ctrl+I)', () => toggleStyle('i')),
    u: button(tb, '<u>A</u>', 'Altı çizili', () => toggleStyle('u')),
  };
  color(tb, 'Yazı rengi', '#c62828', v => setStyle('color', v), 'A');
  color(tb, 'Dolgu rengi', '#fff59d', v => setStyle('bg', v), '🪣');
  button(tb, '⌫', 'Biçimi temizle', () => commit(() => eachInRange((r, c, a) => delete data.styles[a])));
  sep(tb);
  button(tb, '⯇', 'Sola hizala', () => setStyle('align', 'left'));
  button(tb, '≡', 'Ortala', () => setStyle('align', 'center'));
  button(tb, '⯈', 'Sağa hizala', () => setStyle('align', 'right'));
  sep(tb);
  const fmtSel = select(tb, 'Sayı biçimi', [['', 'Genel'], ['fix2', '0,00'], ['try', '₺ Para'], ['usd', '$ Dolar'], ['pct', '% Yüzde']], v => setStyle('fmt', v));
  sep(tb);
  button(tb, 'Σ', 'Otomatik toplam', autoSum);
  button(tb, 'A→Z', 'Artan sırala (etkin sütuna göre)', () => sortRange(false));
  button(tb, 'Z→A', 'Azalan sırala', () => sortRange(true));
  button(tb, '📊', 'Grafik oluştur', chart);
  sep(tb);
  button(tb, '+Satır', 'Üste satır ekle', insertRow);
  button(tb, '−Satır', 'Seçili satırları sil', deleteRow);
  button(tb, '+Sütun', 'Sola sütun ekle', insertCol);
  button(tb, '−Sütun', 'Seçili sütunları sil', deleteCol);

  // ----- Dışa aktarma -----
  action(actions, 'CSV', () => {
    let maxR = 0, maxC = 0;
    for (const k of Object.keys(data.cells)) { const p = parseRef(k); maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); }
    const lines = [];
    for (let r = 0; r <= maxR; r++) { const row = []; for (let c = 0; c <= maxC; c++) { const v = String(formatValue(ev(addr(r, c)))); row.push(/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v); } lines.push(row.join(';')); }
    download(ctx.title() + '.csv', new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
  });
  action(actions, 'Excel (.xlsx)', async () => {
    try { await loadScript(LIBS.xlsx); } catch { toast('Excel kütüphanesi yüklenemedi (internet gerekli)'); return; }
    const X = window.XLSX, ws = {};
    let maxR = 0, maxC = 0;
    for (const [k, raw] of Object.entries(data.cells)) {
      const p = parseRef(k); maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c);
      const v = ev(k);
      const cell = typeof v === 'number' ? { t: 'n', v } : typeof v === 'boolean' ? { t: 'b', v } : { t: 's', v: String(formatValue(v)) };
      if (raw[0] === '=') cell.f = raw.slice(1).replace(/([A-ZÇĞİÖŞÜ_.]+)(?=\()/g, n => toEnglishName(n)).replace(/;/g, ',');
      ws[k] = cell;
    }
    ws['!ref'] = `A1:${addr(maxR, maxC)}`;
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Sayfa1');
    X.writeFile(wb, ctx.title() + '.xlsx');
  }, true);

  buildGrid();
  select_(0, 0);
  focusGrid();

  return {
    serialize: () => ({ cells: data.cells, styles: data.styles, rows: data.rows, cols: data.cols }),
    destroy() { document.removeEventListener('mouseup', up); body.removeAttribute('style'); },
  };
}
