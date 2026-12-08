// Hesap tablosu modülü (Excel muadili) — çoklu sayfa
import { button, select, color, action, ribbon, group, modal, popup, confirmBox } from './ui.js';
import { createEvaluator, formatValue, addr, colName, parseRef, shiftRefs, FormulaError, toEnglishName, FUNCTION_NAMES } from './formula.js';
import { download, loadScript, LIBS, toast, esc } from './store.js';

const ROW_H = 26, HEAD_W = 48, DEF_W = 100;
const newSheet = name => ({ name, cells: {}, styles: {}, rows: 100, cols: 26, colW: {}, rowH: {}, merges: [], freeze: { r: 0, c: 0 }, cf: [], filter: null, charts: [], valid: [], notes: {} });

export function sheetFromWorkbook(wb) {
  const sheets = wb.SheetNames.map(n => {
    const ws = wb.Sheets[n], sh = newSheet(n);
    for (const key of Object.keys(ws)) {
      if (key[0] === '!') continue;
      const c = ws[key];
      sh.cells[key] = c.f ? '=' + c.f : String(c.v ?? '');
    }
    const range = window.XLSX.utils.decode_range(ws['!ref'] || 'A1');
    sh.rows = Math.max(100, range.e.r + 20); sh.cols = Math.max(26, range.e.c + 5);
    sh.merges = (ws['!merges'] || []).map(m => `${addr(m.s.r, m.s.c)}:${addr(m.e.r, m.e.c)}`);
    (ws['!cols'] || []).forEach((c, i) => { if (c?.wpx) sh.colW[i] = Math.round(c.wpx); });
    return sh;
  });
  return { sheets, active: 0 };
}

// Eski tek sayfalı biçimi yenisine çevir
export function normalizeSheet(content) {
  if (content?.sheets) return { active: 0, ...content, sheets: content.sheets.map(s => ({ ...newSheet(s.name), ...s })) };
  const sh = newSheet('Sayfa1');
  if (content) Object.assign(sh, { cells: content.cells || {}, styles: content.styles || {}, rows: content.rows || 100, cols: content.cols || 26 });
  return { sheets: [sh], active: 0 };
}

const rangeOf = s => { const [a, b] = s.split(':'); const p = parseRef(a), q = parseRef(b || a); return { r1: Math.min(p.r, q.r), r2: Math.max(p.r, q.r), c1: Math.min(p.c, q.c), c2: Math.max(p.c, q.c) }; };
const inBox = (b, r, c) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2;
const mix = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const [x, y] = [p(a), p(b)]; return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; };
const cmpVals = (a, b, desc) => { if (a === '' && b !== '') return 1; if (b === '' && a !== '') return -1; const r = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'tr', { numeric: true }); return desc ? -r : r; };

export function Sheet(ctx) {
  const { toolbar: tb, body, actions, status, file } = ctx;
  const data = normalizeSheet(file.content);
  let S = data.sheets[data.active] || data.sheets[0];
  let ev;
  let active = { r: 0, c: 0 }, anchor = { r: 0, c: 0 };
  let editing = null;
  const undo = [], redo = [];
  const val = (a, sheet = S.name) => ev(a, sheet);

  // ----- Düzen -----
  body.style.display = 'flex'; body.style.flexDirection = 'column'; body.style.overflow = 'hidden';
  body.innerHTML = `
    <div class="formula-bar"><span class="addr">A1</span><button class="fxbtn" title="Fonksiyon ekle">fx</button><input spellcheck="false" list="fnList" placeholder="Değer ya da =TOPLA(A1:A5)"></div>
    <datalist id="fnList">${FUNCTION_NAMES.map(n => `<option value="=${n}(">`).join('')}</datalist>
    <div class="grid-wrap" style="flex:1;overflow:auto;position:relative"><input class="sink" aria-label="Hücre girişi" autocomplete="off" style="position:fixed;left:-9999px;top:0;width:10px;opacity:0"><table class="grid"></table><div class="chart-layer"></div></div>
    <div class="sheet-tabs"><button class="icon-btn addsheet" title="Yeni sayfa">+</button><div class="stabs"></div></div>`;
  const addrBox = body.querySelector('.addr');
  const fbar = body.querySelector('.formula-bar input');
  const wrap = body.querySelector('.grid-wrap');
  const table = body.querySelector('.grid');
  const sink = body.querySelector('.sink');
  const tabsEl = body.querySelector('.stabs');
  const layer = body.querySelector('.chart-layer');
  let tabStart = null;

  const colW = c => S.colW[c] || DEF_W;
  const rowH = r => S.rowH[r] || ROW_H;
  const td = (r, c) => table.rows[r + 1]?.cells[c + 1];
  const mergeAt = (r, c) => S.merges.map(rangeOf).find(b => inBox(b, r, c));

  function buildGrid() {
    body.classList.toggle('protected', !!S.protect); try { protUI?.(); } catch {}
    let h = `<colgroup><col style="width:${HEAD_W}px">${Array.from({ length: S.cols }, (_, c) => `<col style="width:${colW(c)}px">`).join('')}</colgroup><thead><tr><th class="corner"></th>`;
    for (let c = 0; c < S.cols; c++) h += `<th data-col="${c}">${colName(c)}<span class="rsz"></span></th>`;
    h += '</tr></thead><tbody>';
    for (let r = 0; r < S.rows; r++) {
      h += `<tr${S.rowH[r] ? ` style="height:${S.rowH[r]}px"` : ''}><th data-row="${r}">${r + 1}<span class="rszr"></span></th>`;
      for (let c = 0; c < S.cols; c++) h += `<td data-r="${r}" data-c="${c}"></td>`;
      h += '</tr>';
    }
    table.innerHTML = h + '</tbody>';
    table.style.width = (HEAD_W + Array.from({ length: S.cols }, (_, c) => colW(c)).reduce((a, b) => a + b, 0)) + 'px';
    layer.style.width = table.style.width;
    applyLayout(); recalc(); renderTabs();
  }

  // Birleştirme + bölmeleri dondurma
  function applyLayout() {
    table.querySelectorAll('td[colspan],td[rowspan]').forEach(t => { t.removeAttribute('colspan'); t.removeAttribute('rowspan'); });
    table.querySelectorAll('.covered').forEach(t => t.classList.remove('covered'));
    for (const m of S.merges) {
      const b = rangeOf(m);
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const t = td(r, c); if (!t) continue; if (r === b.r1 && c === b.c1) { t.colSpan = b.c2 - b.c1 + 1; t.rowSpan = b.r2 - b.r1 + 1; } else t.classList.add('covered'); }
    }
    table.querySelectorAll('.frz').forEach(t => { t.classList.remove('frz', 'frz-r', 'frz-c'); t.style.removeProperty('top'); t.style.removeProperty('left'); });
    const { r: fr, c: fc } = S.freeze;
    const left = [HEAD_W]; for (let c = 1; c <= fc; c++) left.push(left[c - 1] + colW(c - 1));
    const tops = [ROW_H]; for (let r = 1; r <= fr; r++) tops.push(tops[r - 1] + rowH(r - 1));
    for (let r = 0; r < Math.min(S.rows, Math.max(fr, fc ? S.rows : 0)); r++) {
      const row = table.rows[r + 1]; if (!row) continue;
      const top = tops[r] ?? 0;
      if (r < fr) { const th = row.cells[0]; th.classList.add('frz', 'frz-r'); th.style.top = top + 'px'; }
      for (let c = 0; c < (r < fr ? S.cols : fc); c++) {
        const t = row.cells[c + 1]; if (!t) continue;
        if (r < fr) { t.classList.add('frz', 'frz-r'); t.style.top = top + 'px'; }
        if (c < fc) { t.classList.add('frz', 'frz-c'); t.style.left = left[c] + 'px'; }
      }
    }
    for (let c = 0; c < fc; c++) { const th = table.rows[0].cells[c + 1]; th.classList.add('frz', 'frz-c'); th.style.left = left[c] + 'px'; }
  }

  const STYLE_PROPS = ['font-weight', 'font-style', 'text-decoration', 'font-size', 'text-align', 'color', 'background', 'border-top', 'border-bottom', 'border-left', 'border-right'];
  function recalc() {
    ev = createEvaluator((a, sh) => { const s = sh ? data.sheets.find(x => x.name.toLocaleLowerCase('tr') === sh.toLocaleLowerCase('tr')) : S; return s?.cells[a]; });
    for (const cell of table.querySelectorAll('td[data-filled]')) {
      cell.textContent = ''; cell.classList.remove('num', 'err', 'wrapc', 'unl'); cell.removeAttribute('data-icon'); cell.style.removeProperty('--ic');
      STYLE_PROPS.forEach(p => cell.style.removeProperty(p));
      cell.removeAttribute('data-filled');
    }
    const keys = new Set([...Object.keys(S.cells), ...Object.keys(S.styles)]);
    const cfs = S.cf.map(rule => ({ rule, box: rangeOf(rule.range) }));
    for (const x of cfs) {
      const vs = [];
      for (let r = x.box.r1; r <= Math.min(x.box.r2, S.rows - 1); r++) for (let c = x.box.c1; c <= Math.min(x.box.c2, S.cols - 1); c++) { const a = addr(r, c); if (S.cells[a] === undefined) continue; keys.add(a); const v = val(a); if (typeof v === 'number') vs.push(v); }
      x.min = Math.min(...vs); x.max = Math.max(...vs); x.vs = vs;
      const sorted = [...vs].sort((p, q) => p - q), N = Math.max(1, parseInt(x.rule.a) || 10);
      x.avg = vs.length ? vs.reduce((p, q) => p + q, 0) / vs.length : 0;
      x.topT = sorted[Math.max(0, sorted.length - N)]; x.botT = sorted[Math.min(sorted.length - 1, N - 1)];
    }
    for (const k of keys) {
      const p = parseRef(k); if (!p) continue;
      const cell = td(p.r, p.c); if (!cell) continue;
      const v = S.cells[k] !== undefined ? val(k) : '';
      const st = S.styles[k] || {};
      cell.textContent = formatValue(v, st.fmt, st.dec);
      cell.dataset.filled = 1;
      if (typeof v === 'number') cell.classList.add('num');
      if (v instanceof FormulaError) cell.classList.add('err');
      if (st.wrap) cell.classList.add('wrapc');
      if (st.unlock && S.protect) cell.classList.add('unl');
      const css = {};
      if (st.b) css['font-weight'] = '700'; if (st.i) css['font-style'] = 'italic'; if (st.u) css['text-decoration'] = 'underline';
      if (st.fs) css['font-size'] = st.fs + 'px'; if (st.align) css['text-align'] = st.align; if (st.color) css.color = st.color; if (st.bg) css.background = st.bg;
      for (const side of ['t', 'b', 'l', 'r']) if (st['b' + side]) css['border-' + { t: 'top', b: 'bottom', l: 'left', r: 'right' }[side]] = '1px solid #9aa3b8';
      for (const x of cfs) {
        if (!inBox(x.box, p.r, p.c) || v === '') continue;
        const R = x.rule, n = typeof v === 'number' ? v : null, a = parseFloat(String(R.a).replace(',', '.')), b = parseFloat(String(R.b).replace(',', '.'));
        let hit = false;
        if (R.type === 'gt') hit = n !== null && n > a; else if (R.type === 'lt') hit = n !== null && n < a;
        else if (R.type === 'between') hit = n !== null && n >= Math.min(a, b) && n <= Math.max(a, b);
        else if (R.type === 'eq') hit = n !== null ? n === a : String(v).toLocaleLowerCase('tr') === String(R.a).toLocaleLowerCase('tr');
        else if (R.type === 'contains') hit = String(v).toLocaleLowerCase('tr').includes(String(R.a).toLocaleLowerCase('tr'));
        else if (R.type === 'dup') { let cnt = 0; for (let r = x.box.r1; r <= x.box.r2 && cnt < 2; r++) for (let c = x.box.c1; c <= x.box.c2; c++) if (S.cells[addr(r, c)] !== undefined && val(addr(r, c)) === v) cnt++; hit = cnt > 1; }
        else if ((R.type === 'scale' || R.type === 'scale-r') && n !== null && x.max > x.min) { let t = (n - x.min) / (x.max - x.min); if (R.type === 'scale-r') t = 1 - t; css.background = t < .5 ? mix('#e5484d', '#f5c518', t * 2) : mix('#f5c518', '#30a46c', (t - .5) * 2); css.color = '#111'; }
        else if (R.type === 'scale2' && n !== null && x.max > x.min) { const t = (n - x.min) / (x.max - x.min); css.background = mix('#ffffff', R.color, t); css.color = '#111'; }
        else if (R.type === 'bar' && n !== null) {
          const lo = Math.min(0, x.min), hi = Math.max(0, x.max), span = hi - lo || 1, zero = -lo / span * 100;
          const from = n >= 0 ? zero : zero + n / span * 100, to = n >= 0 ? zero + n / span * 100 : zero, col = n >= 0 ? R.color : '#e5484d';
          css.background = `linear-gradient(90deg,transparent ${from}%,${col}99 ${from}%,${col}55 ${to}%,transparent ${to}%)`;
        }
        else if (R.type === 'icons' && n !== null && x.max > x.min) { const t = (n - x.min) / (x.max - x.min); cell.dataset.icon = t >= 2 / 3 ? '▲' : t >= 1 / 3 ? '▶' : '▼'; cell.style.setProperty('--ic', t >= 2 / 3 ? '#30a46c' : t >= 1 / 3 ? '#f5a524' : '#e5484d'); }
        else if (R.type === 'top') hit = n !== null && n >= x.topT;
        else if (R.type === 'bottom') hit = n !== null && n <= x.botT;
        else if (R.type === 'above') hit = n !== null && n > x.avg;
        else if (R.type === 'below') hit = n !== null && n < x.avg;
        if (hit) { css.background = R.color + '40'; css.color = R.color; css['font-weight'] = '600'; }
      }
      for (const [prop, value] of Object.entries(css)) cell.style.setProperty(prop, value);
    }
    table.querySelectorAll('td.has-note').forEach(t => { t.classList.remove('has-note'); t.removeAttribute('title'); });
    for (const [k, txt] of Object.entries(S.notes || {})) { const p = parseRef(k); const t = td(p.r, p.c); if (t) { t.classList.add('has-note'); t.title = txt; } }
    renderFilter();
    paintSelection();
    updateStatus();
    renderCharts();
  }

  // ----- Filtre -----
  function filterBox() { const f = S.filter; if (!f) return null; let last = f.r; for (const k of Object.keys(S.cells)) { const p = parseRef(k); if (p.c >= f.c1 && p.c <= f.c2) last = Math.max(last, p.r); } return { ...f, last }; }
  function renderFilter() {
    table.querySelectorAll('.fbtn').forEach(b => b.remove());
    for (const tr of table.tBodies[0]?.rows || []) tr.style.display = '';
    const f = filterBox(); if (!f) return;
    for (let c = f.c1; c <= f.c2; c++) { const t = td(f.r, c); if (t) { const b = document.createElement('button'); b.className = 'fbtn' + (f.hidden?.[c]?.length ? ' on' : ''); b.dataset.fc = c; b.textContent = '▾'; t.appendChild(b); } }
    for (let r = f.r + 1; r <= f.last; r++) {
      let show = true;
      for (const [c, hid] of Object.entries(f.hidden || {})) if (hid.length && hid.includes(String(formatValue(val(addr(r, +c)))))) show = false;
      if (table.rows[r + 1]) table.rows[r + 1].style.display = show ? '' : 'none';
    }
  }
  function openFilterMenu(c, anchorEl) {
    const f = filterBox(); S.filter.hidden ??= {};
    const values = [...new Set(Array.from({ length: f.last - f.r }, (_, i) => String(formatValue(val(addr(f.r + 1 + i, c))))))].sort((a, b) => a.localeCompare(b, 'tr', { numeric: true }));
    const hidden = new Set(S.filter.hidden[c] || []);
    const m = popup(anchorEl, [{ label: '↑ A → Z sırala', run: () => sortBy(c, false, f) }, { label: '↓ Z → A sırala', run: () => sortBy(c, true, f) }, '-']);
    const box = document.createElement('div'); box.className = 'fvals';
    box.innerHTML = `<label><input type="checkbox" data-all ${hidden.size ? '' : 'checked'}> (Tümünü seç)</label>` + values.map(v => `<label><input type="checkbox" value="${esc(v)}" ${hidden.has(v) ? '' : 'checked'}> ${esc(v || '(Boş)')}</label>`).join('');
    const ok = document.createElement('button'); ok.className = 'btn grad small'; ok.textContent = 'Uygula'; ok.style.margin = '8px';
    m.append(box, ok);
    box.querySelector('[data-all]').onchange = e => box.querySelectorAll('input[value]').forEach(i => i.checked = e.target.checked);
    ok.onclick = () => { commit(() => { S.filter.hidden[c] = [...box.querySelectorAll('input[value]')].filter(i => !i.checked).map(i => i.value); }); m.remove(); };
  }
  function sortBy(c, desc, f) {
    commit(() => {
      const rows = [];
      for (let r = f.r + 1; r <= f.last; r++) { const row = []; for (let cc = 0; cc < S.cols; cc++) row.push([S.cells[addr(r, cc)], S.styles[addr(r, cc)]]); rows.push({ key: val(addr(r, c)), row }); }
      rows.sort((x, y) => cmpVals(x.key, y.key, desc));
      rows.forEach((o, i) => o.row.forEach(([v, s], cc) => { const a = addr(f.r + 1 + i, cc); setCell(a, v); if (s) S.styles[a] = s; else delete S.styles[a]; }));
    });
  }

  // ----- Seçim -----
  const rangeBox = () => ({ r1: Math.min(active.r, anchor.r), r2: Math.max(active.r, anchor.r), c1: Math.min(active.c, anchor.c), c2: Math.max(active.c, anchor.c) });
  const rangeStr = () => { const b = rangeBox(); return `${addr(b.r1, b.c1)}:${addr(b.r2, b.c2)}`; };
  const eachInRange = fn => { const b = rangeBox(); for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) fn(r, c, addr(r, c), b); };

  function paintSelection() {
    table.querySelectorAll('.active,.in-range,.hl').forEach(e => e.classList.remove('active', 'in-range', 'hl'));
    const b = rangeBox();
    const multi = b.r1 !== b.r2 || b.c1 !== b.c2;
    for (let r = b.r1; r <= Math.min(b.r2, S.rows - 1); r++) { table.rows[r + 1]?.cells[0].classList.add('hl'); if (multi && (b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) < 20000) for (let c = b.c1; c <= b.c2; c++) td(r, c)?.classList.add('in-range'); }
    for (let c = b.c1; c <= Math.min(b.c2, S.cols - 1); c++) table.rows[0].cells[c + 1]?.classList.add('hl');
    td(active.r, active.c)?.classList.add('active');
    const a = addr(active.r, active.c);
    table.querySelectorAll('.vbtn').forEach(x => x.remove());
    const rule = validationAt(active.r, active.c);
    if (rule?.type === 'list' && !editing) { const b = document.createElement('button'); b.className = 'vbtn'; b.textContent = '▾'; b.title = 'Listeden seç'; td(active.r, active.c)?.appendChild(b); }
    addrBox.textContent = multi ? `${addr(b.r1, b.c1)}:${addr(b.r2, b.c2)}` : a;
    if (document.activeElement !== fbar) fbar.value = S.cells[a] ?? '';
    const st = S.styles[a] || {};
    toggles.b.classList.toggle('on', !!st.b); toggles.i.classList.toggle('on', !!st.i); toggles.u.classList.toggle('on', !!st.u); toggles.wrap.classList.toggle('on', !!st.wrap);
    fmtSel.value = st.fmt || ''; fsSel.value = String(st.fs || 13);
  }
  function select_(r, c, extend = false) {
    r = Math.max(0, Math.min(S.rows - 1, r)); c = Math.max(0, Math.min(S.cols - 1, c));
    const m = mergeAt(r, c); if (m && !extend) { r = m.r1; c = m.c1; }
    active = { r, c };
    if (!extend) anchor = { ...active };
    paintSelection();
    td(active.r, active.c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function updateStatus() {
    const vals = []; let count = 0;
    const b = rangeBox();
    if ((b.r2 - b.r1 + 1) * (b.c2 - b.c1 + 1) <= 50000) eachInRange((r, c, a) => { if (S.cells[a] !== undefined && S.cells[a] !== '') { count++; const v = val(a); if (typeof v === 'number') vals.push(v); } });
    if (vals.length > 1) {
      const sum = vals.reduce((x, y) => x + y, 0);
      status.innerHTML = `<span>Toplam: <b>${formatValue(sum)}</b></span><span>Ortalama: <b>${formatValue(Math.round(sum / vals.length * 1e4) / 1e4)}</b></span><span>Sayı: ${count}</span><span>Min: ${formatValue(Math.min(...vals))}</span><span>Maks: ${formatValue(Math.max(...vals))}</span>`;
    } else status.innerHTML = `<span><b>${esc(S.name)}</b></span><span>${Object.keys(S.cells).length} dolu hücre</span>${S.freeze.r || S.freeze.c ? '<span>❄ Bölmeler donduruldu</span>' : ''}${S.filter ? '<span>▾ Filtre açık</span>' : ''}${S.protect ? '<span>🔒 Korumalı</span>' : ''}<span>Başka sayfaya başvuru: Sayfa2!A1</span>`;
  }

  // ----- Değişiklik / geri alma -----
  const snap = () => JSON.stringify(data);
  function snapshot() { undo.push(snap()); if (undo.length > 80) undo.shift(); redo.length = 0; }
  function restore(from, to) {
    if (!from.length) return;
    to.push(snap());
    const s = JSON.parse(from.pop());
    data.sheets = s.sheets; data.active = s.active; S = data.sheets[data.active];
    buildGrid(); ctx.changed();
  }
  function setCell(a, raw) { if (raw === '' || raw == null) delete S.cells[a]; else S.cells[a] = raw; }
  function commit(fn, rebuild = false) {
    if (!S.protect || protectOff) { snapshot(); fn(); rebuild ? buildGrid() : (applyLayout(), recalc()); ctx.changed(); return; }
    // Korumalı sayfa: değişikliği uygula, kilitli hücreye ya da yapıya dokunduysa geri al
    const pre = snap(), oldS = JSON.parse(JSON.stringify(S));
    fn();
    const why = violation(oldS, S);
    if (why) { const s = JSON.parse(pre); data.sheets = s.sheets; S = data.sheets[data.active]; buildGrid(); toast('🔒 Sayfa korumalı: ' + why); return; }
    undo.push(pre); if (undo.length > 80) undo.shift(); redo.length = 0;
    rebuild ? buildGrid() : (applyLayout(), recalc()); ctx.changed();
  }
  let protectOff = false, protUI = null;
  const isLocked = a => !!S.protect && !(S.styles[a] || {}).unlock;
  function violation(o, n) {
    const strip = x => JSON.stringify({ ...x, cells: 0, styles: 0, filter: n.protect?.filter ? 0 : x.filter, notes: x.notes });
    if (strip(o) !== strip(n)) return 'satır, sütun, grafik ve sayfa yapısı değiştirilemez';
    for (const a of new Set([...Object.keys(o.cells), ...Object.keys(n.cells)])) if (o.cells[a] !== n.cells[a] && !(o.styles[a] || {}).unlock) return `${a} kilitli`;
    for (const a of new Set([...Object.keys(o.styles), ...Object.keys(n.styles)])) if (JSON.stringify(o.styles[a]) !== JSON.stringify(n.styles[a])) return 'biçimlendirme kapalı';
    return null;
  }

  // ----- Hücre düzenleme -----
  function startEdit(initial) {
    if (editing) return;
    if (isLocked(addr(active.r, active.c))) { toast('🔒 Bu hücre korumalı. Gözden Geçir › Korumayı kaldır'); return; }
    const cell = td(active.r, active.c);
    const a = addr(active.r, active.c);
    const original = S.cells[a] ?? '';
    const input = document.createElement('input');
    input.value = initial ?? original;
    cell.textContent = ''; cell.appendChild(input);
    editing = { cell, input, original, a };
    input.focus();
    input.oninput = () => { fbar.value = input.value; };
    input.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); enterMove(e.shiftKey); }
      else if (e.key === 'Tab') { e.preventDefault(); finishEdit(true); tabMove(e.shiftKey); }
      else if (e.key === 'Escape') finishEdit(false);
      e.stopPropagation();
    };
    input.onblur = () => editing?.input === input && finishEdit(true);
  }
  function finishEdit(save) {
    if (!editing) return;
    const { input, original, a } = editing;
    const v = input.value;
    if (save && v !== original) { const err = validate(a, v); if (err) { toast(err); input.select(); return; } }
    editing = null; input.remove();
    if (save && v !== original) commit(() => setCell(a, v)); else recalc();
    focusGrid();
  }
  function focusGrid() { if (document.activeElement === sink && !sinkOk) sink.blur(); sinkOk = true; sink.focus({ preventScroll: true }); }
  let sinkOk = true;
  sink.addEventListener('blur', () => { sinkOk = false; });
  function enterMove(up) { const c = tabStart ?? active.c; tabStart = null; select_(active.r + (up ? -1 : 1), up ? active.c : c); }
  function tabMove(back) { if (tabStart === null) tabStart = active.c; select_(active.r, active.c + (back ? -1 : 1)); }

  fbar.addEventListener('focus', () => { if (editing) finishEdit(true); });
  fbar.addEventListener('keydown', e => {
    const a = addr(active.r, active.c);
    if (e.key === 'Enter') { e.preventDefault(); if (fbar.value !== (S.cells[a] ?? '')) { const err = validate(a, fbar.value); if (err) { toast(err); return; } commit(() => setCell(a, fbar.value)); } fbar.blur(); select_(active.r + 1, active.c); focusGrid(); }
    if (e.key === 'Escape') { fbar.value = S.cells[a] ?? ''; focusGrid(); }
  });
  const fxMenu = anchorEl => {
    const common = ['TOPLA', 'ORTALAMA', 'EĞER', 'DÜŞEYARA', 'ÇAPRAZARA', 'ETOPLA', 'EĞERSAY', 'ÇOKETOPLA', 'EĞERHATA', 'MAK', 'MİN', 'YUVARLA', 'BİRLEŞTİR', 'BUGÜN', 'İNDİS', 'KAÇINCI', 'ORTANCA', 'BAĞ_DEĞ_SAY'];
    popup(anchorEl, common.map(n => ({ label: `<code>${n}</code>`, run: () => { select_(active.r, active.c); startEdit('=' + n + '('); } })));
  };
  body.querySelector('.fxbtn').onclick = e => fxMenu(e.currentTarget);

  // ----- Fare -----
  let dragging = false, resizing = null;
  table.addEventListener('mousedown', e => {
    if (e.target.classList.contains('fbtn')) { e.preventDefault(); e.stopPropagation(); openFilterMenu(+e.target.dataset.fc, e.target); return; }
    if (e.target.classList.contains('rsz')) { e.preventDefault(); const c = +e.target.parentElement.dataset.col; resizing = { c, x: e.clientX, w: colW(c) }; return; }
    if (e.target.classList.contains('rszr')) { e.preventDefault(); const r = +e.target.parentElement.dataset.row; resizing = { r, y: e.clientY, h: rowH(r) }; return; }
    if (e.target.classList.contains('vbtn')) { e.preventDefault(); e.stopPropagation(); listPick(e.target); return; }
    const cell = e.target.closest('td');
    if (cell && !e.target.closest('input')) {
      e.preventDefault();
      const target = editing?.input || (document.activeElement === fbar ? fbar : null);
      if (target && target.value.startsWith('=') && /[=(;,:+\-*/^&<> ]$/.test(target.value)) {
        target.value += addr(+cell.dataset.r, +cell.dataset.c);
        if (target !== fbar) fbar.value = target.value;
        target.focus(); return;
      }
      if (editing) finishEdit(true);
      focusGrid(); tabStart = null;
      select_(+cell.dataset.r, +cell.dataset.c, e.shiftKey);
      dragging = true; return;
    }
    const th = e.target.closest('th');
    if (th?.dataset.col) { e.preventDefault(); anchor = { r: 0, c: e.shiftKey ? rangeBox().c1 : +th.dataset.col }; active = { r: S.rows - 1, c: +th.dataset.col }; paintSelection(); updateStatus(); focusGrid(); }
    if (th?.dataset.row) { e.preventDefault(); anchor = { r: e.shiftKey ? rangeBox().r1 : +th.dataset.row, c: 0 }; active = { r: +th.dataset.row, c: S.cols - 1 }; paintSelection(); updateStatus(); focusGrid(); }
  });
  table.addEventListener('mouseover', e => {
    if (!dragging) return;
    const cell = e.target.closest('td'); if (!cell) return;
    active = { r: +cell.dataset.r, c: +cell.dataset.c }; paintSelection();
  });
  const onMove = e => {
    if (!resizing) return;
    if (resizing.r != null) { const h = Math.max(18, resizing.h + e.clientY - resizing.y); table.rows[resizing.r + 1].style.height = h + 'px'; resizing.nh = h; return; }
    const w = Math.max(30, resizing.w + e.clientX - resizing.x);
    table.querySelector('colgroup').children[resizing.c + 1].style.width = w + 'px';
    resizing.nw = w;
  };
  const onUp = () => {
    if (dragging) { dragging = false; updateStatus(); }
    if (resizing?.nw) { const { c, nw } = resizing; resizing = null; commit(() => { S.colW[c] = nw; }, true); }
    else if (resizing?.nh) { const { r, nh } = resizing; resizing = null; commit(() => { S.rowH[r] = nh; }, true); }
    else resizing = null;
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
  table.addEventListener('dblclick', e => {
    const rs = e.target.closest('.rsz'); if (rs) { autoFit(+rs.parentElement.dataset.col); return; }
    if (e.target.closest('td')) startEdit();
  });
  function autoFit(c) {
    let w = 40; const m = document.createElement('canvas').getContext('2d'); m.font = '13px Geist, sans-serif';
    for (let r = 0; r < S.rows; r++) { const t = td(r, c); if (t?.textContent) w = Math.max(w, m.measureText(t.textContent).width + 18); }
    commit(() => { S.colW[c] = Math.min(500, Math.ceil(w)); }, true);
  }

  // ----- Klavye -----
  wrap.addEventListener('keydown', e => {
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dr, dc] = moves[e.key];
      if (mod) {
        let { r, c } = active;
        while (r + dr >= 0 && r + dr < S.rows && c + dc >= 0 && c + dc < S.cols && S.cells[addr(r + dr, c + dc)] !== undefined) { r += dr; c += dc; }
        if (r === active.r && c === active.c) { r = dr ? (dr > 0 ? S.rows - 1 : 0) : r; c = dc ? (dc > 0 ? S.cols - 1 : 0) : c; }
        select_(r, c, e.shiftKey);
      } else {
        const m = !e.shiftKey && mergeAt(active.r, active.c);
        select_(active.r + dr + (m && dr > 0 ? m.r2 - active.r : 0), active.c + dc + (m && dc > 0 ? m.c2 - active.c : 0), e.shiftKey);
      }
      if (e.shiftKey) updateStatus();
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); enterMove(e.shiftKey); return; }
    if (e.key === 'Tab') { e.preventDefault(); tabMove(e.shiftKey); return; }
    if (e.key === 'F2') { e.preventDefault(); startEdit(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); commit(() => eachInRange((r, c, a) => setCell(a, ''))); return; }
    if (!mod) return;
    const k = e.key.toLowerCase();
    const acts = { z: () => restore(undo, redo), y: () => restore(redo, undo), b: () => toggleStyle('b'), i: () => toggleStyle('i'), u: () => toggleStyle('u'), f: findReplace, d: fillDown, a: () => { anchor = { r: 0, c: 0 }; active = { r: S.rows - 1, c: S.cols - 1 }; paintSelection(); updateStatus(); } };
    if (acts[k]) { e.preventDefault(); acts[k](); }
  });
  sink.addEventListener('input', () => { const v = sink.value; sink.value = ''; if (v && !editing) startEdit(v); });

  // Kopyala / kes / yapıştır
  let clipOrigin = null;
  function copyTo(e) {
    e.preventDefault();
    const b = rangeBox(); const rows = [], html = [];
    for (let r = b.r1; r <= b.r2; r++) { const row = [], hr = []; for (let c = b.c1; c <= b.c2; c++) { row.push(S.cells[addr(r, c)] ?? ''); hr.push(`<td>${esc(formatValue(val(addr(r, c))))}</td>`); } rows.push(row.join('\t')); html.push(`<tr>${hr.join('')}</tr>`); }
    e.clipboardData.setData('text/plain', rows.join('\n'));
    e.clipboardData.setData('text/html', `<table>${html.join('')}</table>`);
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
    const needR = active.r + rows.length, needC = active.c + Math.max(...rows.map(r => r.length));
    const grow = needR > S.rows || needC > S.cols;
    commit(() => {
      rows.forEach((row, i) => row.forEach((v, j) => setCell(addr(active.r + i, active.c + j), shiftRefs(v, (r, c) => ({ r: r + dr, c: c + dc })))));
      if (needR > S.rows) S.rows = needR + 10; if (needC > S.cols) S.cols = needC;
    }, grow);
    anchor = { ...active }; active = { r: active.r + rows.length - 1, c: active.c + rows[0].length - 1 }; paintSelection();
  });
  function fillDown() {
    const b = rangeBox(); if (b.r1 === b.r2) { toast('Doldurmak için aşağı doğru birden fazla hücre seçin'); return; }
    commit(() => { for (let c = b.c1; c <= b.c2; c++) { const src = S.cells[addr(b.r1, c)] ?? ''; for (let r = b.r1 + 1; r <= b.r2; r++) setCell(addr(r, c), shiftRefs(src, (rr, cc) => ({ r: rr + (r - b.r1), c: cc }))); } });
  }

  // ----- Biçim -----
  function toggleStyle(k) { setStyle(k, (S.styles[addr(active.r, active.c)] || {})[k] ? undefined : 1); }
  function setStyle(k, v) {
    commit(() => eachInRange((r, c, a) => {
      const st = { ...(S.styles[a] || {}) };
      if (v === undefined || v === '') delete st[k]; else st[k] = v;
      if (Object.keys(st).length) S.styles[a] = st; else delete S.styles[a];
    }));
  }
  function setBorders(kind) {
    commit(() => eachInRange((r, c, a, b) => {
      const st = { ...(S.styles[a] || {}) };
      delete st.bt; delete st.bb; delete st.bl; delete st.br;
      if (kind === 'all') Object.assign(st, { bt: 1, bb: 1, bl: 1, br: 1 });
      if (kind === 'outer') { if (r === b.r1) st.bt = 1; if (r === b.r2) st.bb = 1; if (c === b.c1) st.bl = 1; if (c === b.c2) st.br = 1; }
      if (kind === 'bottom' && r === b.r2) st.bb = 1;
      if (Object.keys(st).length) S.styles[a] = st; else delete S.styles[a];
    }));
  }
  function changeDecimals(d) {
    const st = S.styles[addr(active.r, active.c)] || {};
    const v = val(addr(active.r, active.c));
    const cur = st.dec ?? (typeof v === 'number' ? Math.min(10, (String(v).split('.')[1] || '').length) : 0);
    setStyle('dec', Math.max(0, Math.min(10, cur + d)));
  }
  function toggleMerge() {
    const b = rangeBox();
    const hit = S.merges.findIndex(m => { const x = rangeOf(m); return !(x.r2 < b.r1 || x.r1 > b.r2 || x.c2 < b.c1 || x.c1 > b.c2); });
    if (hit >= 0) { commit(() => S.merges.splice(hit, 1)); toast('Birleştirme kaldırıldı'); return; }
    if (b.r1 === b.r2 && b.c1 === b.c2) { toast('Birleştirmek için birden fazla hücre seçin'); return; }
    commit(() => {
      eachInRange((r, c, a) => { if (r !== b.r1 || c !== b.c1) delete S.cells[a]; });
      S.merges.push(rangeStr());
      const a = addr(b.r1, b.c1); S.styles[a] = { ...(S.styles[a] || {}), align: 'center' };
    });
    active = { r: b.r1, c: b.c1 }; anchor = { ...active }; paintSelection();
  }
  function toggleFreeze(kind) {
    commit(() => {
      if (kind === 'none') S.freeze = { r: 0, c: 0 };
      else if (kind === 'row') S.freeze = { r: 1, c: 0 };
      else if (kind === 'col') S.freeze = { r: 0, c: 1 };
      else S.freeze = { r: active.r, c: active.c };
    });
    toast(S.freeze.r || S.freeze.c ? 'Bölmeler donduruldu' : 'Dondurma kaldırıldı');
  }
  function toggleFilter() {
    if (S.filter) { commit(() => { S.filter = null; }); toast('Filtre kaldırıldı'); return; }
    let b = rangeBox();
    if (b.r1 === b.r2 && b.c1 === b.c2) {
      let c1 = active.c, c2 = active.c, r = active.r;
      while (r > 0 && S.cells[addr(r - 1, active.c)] !== undefined) r--;
      while (c1 > 0 && S.cells[addr(r, c1 - 1)] !== undefined) c1--;
      while (c2 < S.cols - 1 && S.cells[addr(r, c2 + 1)] !== undefined) c2++;
      b = { r1: r, c1, c2 };
    }
    commit(() => { S.filter = { r: b.r1, c1: b.c1, c2: b.c2, hidden: {} }; });
    toast('Filtre eklendi · başlıklardaki ▾ düğmelerini kullan');
  }

  // ----- Satır / sütun -----
  function remap(fn) {
    const cells = {}, styles = {};
    for (const [k, v] of Object.entries(S.cells)) { const p = parseRef(k); const n = fn(p.r, p.c); if (n) cells[addr(n.r, n.c)] = shiftRefs(v, fn); }
    for (const [k, v] of Object.entries(S.styles)) { const p = parseRef(k); const n = fn(p.r, p.c); if (n) styles[addr(n.r, n.c)] = v; }
    const notes = {}; for (const [k, v] of Object.entries(S.notes || {})) { const p = parseRef(k); const n = fn(p.r, p.c); if (n) notes[addr(n.r, n.c)] = v; }
    S.cells = cells; S.styles = styles; S.notes = notes;
    const mapBox = s => { const b = rangeOf(s); const a = fn(b.r1, b.c1), z = fn(b.r2, b.c2); return a && z ? `${addr(a.r, a.c)}:${addr(z.r, z.c)}` : null; };
    S.merges = S.merges.map(mapBox).filter(Boolean);
    S.cf = S.cf.map(x => ({ ...x, range: mapBox(x.range) })).filter(x => x.range);
    S.valid = S.valid.map(x => ({ ...x, range: mapBox(x.range) })).filter(x => x.range);
    S.charts.forEach(ch => { const m = mapBox(ch.range); if (m) ch.range = m; });
  }
  const shiftRowH = fn => { const h = {}; for (const [k, v] of Object.entries(S.rowH)) { const n = fn(+k); if (n != null) h[n] = v; } S.rowH = h; };
  const insertRow = () => commit(() => { const at = rangeBox().r1; remap((r, c) => ({ r: r >= at ? r + 1 : r, c })); shiftRowH(r => r >= at ? r + 1 : r); S.rows++; }, true);
  const deleteRow = () => commit(() => { const { r1, r2 } = rangeBox(), n = r2 - r1 + 1; remap((r, c) => r >= r1 && r <= r2 ? null : { r: r > r2 ? r - n : r, c }); shiftRowH(r => r >= r1 && r <= r2 ? null : r > r2 ? r - n : r); }, true);
  const insertCol = () => commit(() => { const at = rangeBox().c1; remap((r, c) => ({ r, c: c >= at ? c + 1 : c })); S.cols++; const w = {}; for (const [k, v] of Object.entries(S.colW)) w[+k >= at ? +k + 1 : k] = v; S.colW = w; }, true);
  const deleteCol = () => commit(() => { const { c1, c2 } = rangeBox(), n = c2 - c1 + 1; remap((r, c) => c >= c1 && c <= c2 ? null : { r, c: c > c2 ? c - n : c }); const w = {}; for (const [k, v] of Object.entries(S.colW)) if (+k < c1) w[k] = v; else if (+k > c2) w[+k - n] = v; S.colW = w; }, true);

  function sortRange(desc) {
    const b = rangeBox();
    if (b.r1 === b.r2) { toast('Sıralamak için birden fazla satır seçin'); return; }
    commit(() => {
      const rows = [];
      for (let r = b.r1; r <= b.r2; r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push([S.cells[addr(r, c)], S.styles[addr(r, c)]]); rows.push({ key: val(addr(r, active.c)), row }); }
      rows.sort((x, y) => cmpVals(x.key, y.key, desc));
      rows.forEach((o, i) => o.row.forEach(([v, s], j) => { const a = addr(b.r1 + i, b.c1 + j); setCell(a, v); if (s) S.styles[a] = s; else delete S.styles[a]; }));
    });
  }
  function autoSum(fn = 'TOPLA') {
    const { r, c } = active;
    let top = r - 1;
    while (top >= 0 && typeof val(addr(top, c)) === 'number') top--;
    if (top + 1 <= r - 1) return commit(() => setCell(addr(r, c), `=${fn}(${addr(top + 1, c)}:${addr(r - 1, c)})`));
    let left = c - 1; while (left >= 0 && typeof val(addr(r, left)) === 'number') left--;
    if (left + 1 <= c - 1) commit(() => setCell(addr(r, c), `=${fn}(${addr(r, left + 1)}:${addr(r, c - 1)})`)); else startEdit(`=${fn}(`);
  }

  // ----- Koşullu biçimlendirme -----
  async function addCF() {
    const v = await modal('Koşullu biçimlendirme', [
      { name: 'range', label: 'Aralık', value: rangeStr() },
      { name: 'type', label: 'Kural', type: 'select', options: [['gt', 'Büyüktür'], ['lt', 'Küçüktür'], ['between', 'Arasında'], ['eq', 'Eşittir'], ['contains', 'Metin içerir'], ['dup', 'Yinelenen değerler'], ['top', 'En büyük N değer (Değer = N)'], ['bottom', 'En küçük N değer (Değer = N)'], ['above', 'Ortalamanın üstü'], ['below', 'Ortalamanın altı'], ['scale', 'Renk ölçeği: düşük kırmızı → yüksek yeşil'], ['scale-r', 'Renk ölçeği: düşük yeşil → yüksek kırmızı'], ['scale2', 'Renk ölçeği: beyaz → seçili renk'], ['bar', 'Veri çubukları (eksiler kırmızı)'], ['icons', 'Simge kümesi ▲ ▶ ▼']] },
      { name: 'a', label: 'Değer', placeholder: 'ör. 100' }, { name: 'b', label: 'İkinci değer (yalnızca “Arasında” için)' },
      { name: 'color', label: 'Renk', type: 'select', options: [['#e5484d', 'Kırmızı'], ['#30a46c', 'Yeşil'], ['#f5a524', 'Turuncu'], ['#3e63dd', 'Mavi'], ['#8e4ec6', 'Mor']] },
    ], { ok: 'Kuralı ekle' });
    if (!v) return;
    const range = v.range.toUpperCase().replace(/\s/g, '');
    if (!/^[A-Z]{1,3}\d+(:[A-Z]{1,3}\d+)?$/.test(range)) { toast('Aralık geçersiz (ör. B2:B20)'); return; }
    commit(() => S.cf.push({ range, type: v.type, a: v.a, b: v.b, color: v.color }));
  }
  function manageCF(anchorEl) {
    if (!S.cf.length) { toast('Bu sayfada kural yok'); return; }
    const names = { gt: '>', lt: '<', between: 'arasında', eq: '=', contains: 'içerir', dup: 'yinelenen', scale: 'renk ölçeği', 'scale-r': 'ters renk ölçeği', scale2: 'tek renk ölçeği', bar: 'veri çubuğu', icons: 'simgeler', top: 'en büyük', bottom: 'en küçük', above: 'ortalama üstü', below: 'ortalama altı' };
    popup(anchorEl, [...S.cf.map((x, i) => ({ label: `🗑 ${x.range} · ${names[x.type]} ${esc(x.a || '')}`, run: () => commit(() => S.cf.splice(i, 1)) })), '-', { label: 'Tüm kuralları temizle', run: () => commit(() => { S.cf = []; }) }]);
  }

  // ----- Özet tablo (pivot) — formüllerle canlı kalır -----
  async function pivot() {
    const b = rangeBox();
    if (b.r1 === b.r2) { toast('Önce başlık satırıyla birlikte veri aralığını seçin'); return; }
    const heads = []; for (let c = b.c1; c <= b.c2; c++) heads.push([String(c), String(val(addr(b.r1, c)) || colName(c))]);
    const v = await modal('Özet tablo oluştur', [
      { name: 'row', label: 'Satırlar (grupla)', type: 'select', options: heads },
      { name: 'val', label: 'Değerler', type: 'select', options: heads.slice().reverse() },
      { name: 'agg', label: 'Hesaplama', type: 'select', options: [['ETOPLA', 'Toplam'], ['EĞERORTALAMA', 'Ortalama'], ['EĞERSAY', 'Sayı']] },
    ], { ok: 'Oluştur' });
    if (!v) return;
    const rc = +v.row, vc = +v.val;
    const absR = c => `'${S.name}'!$${colName(c)}$${b.r1 + 2}:$${colName(c)}$${b.r2 + 1}`;
    const keys = [...new Set(Array.from({ length: b.r2 - b.r1 }, (_, i) => val(addr(b.r1 + 1 + i, rc))).filter(x => x !== ''))].sort((x, y) => cmpVals(x, y));
    let n = 1; while (data.sheets.some(s => s.name === 'Özet' + n)) n++;
    const sh = newSheet('Özet' + n);
    const aggName = { ETOPLA: 'Toplam', EĞERORTALAMA: 'Ortalama', EĞERSAY: 'Sayı' }[v.agg];
    sh.cells.A1 = heads.find(h => +h[0] === rc)[1]; sh.cells.B1 = `${aggName}: ${heads.find(h => +h[0] === vc)[1]}`;
    sh.styles.A1 = { b: 1, bg: '#2a2f3d', bb: 1 }; sh.styles.B1 = { b: 1, bg: '#2a2f3d', bb: 1, align: 'right' };
    keys.forEach((k, i) => {
      const r = i + 2;
      sh.cells['A' + r] = String(k);
      sh.cells['B' + r] = v.agg === 'EĞERSAY' ? `=EĞERSAY(${absR(rc)};A${r})` : `=${v.agg}(${absR(rc)};A${r};${absR(vc)})`;
    });
    const tr = keys.length + 2;
    sh.cells['A' + tr] = 'Genel toplam';
    sh.cells['B' + tr] = v.agg === 'EĞERORTALAMA' ? `=ORTALAMA(${absR(vc)})` : `=TOPLA(B2:B${tr - 1})`;
    sh.styles['A' + tr] = { b: 1, bt: 1 }; sh.styles['B' + tr] = { b: 1, bt: 1 };
    sh.colW = { 0: 170, 1: 170 };
    commit(() => { data.sheets.push(sh); data.active = data.sheets.length - 1; S = sh; }, true);
    toast('Özet tablo oluşturuldu · kaynak veri değişince güncellenir');
  }

  // ----- Bul / değiştir -----
  async function findReplace() {
    const v = await modal('Bul ve değiştir', [{ name: 'q', label: 'Aranan' }, { name: 'r', label: 'Yeni değer (boş bırakırsan yalnızca bulur)' }, { name: 'all', label: 'Tüm sayfalarda değiştir', type: 'checkbox' }], { ok: 'Uygula' });
    if (!v?.q) return;
    const esc_ = v.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (v.r === '') {
      const re = new RegExp(esc_, 'i');
      const hits = Object.keys(S.cells).filter(k => re.test(S.cells[k]) || re.test(String(formatValue(val(k))))).map(parseRef).sort((a, b) => a.r - b.r || a.c - b.c);
      if (!hits.length) { toast('Bulunamadı'); return; }
      const next = hits.find(h => h.r > active.r || (h.r === active.r && h.c > active.c)) || hits[0];
      select_(next.r, next.c); toast(`${hits.length} sonuç`); return;
    }
    let n = 0; const re = new RegExp(esc_, 'gi');
    commit(() => { for (const sh of v.all ? data.sheets : [S]) for (const k of Object.keys(sh.cells)) sh.cells[k] = sh.cells[k].replace(re, () => (n++, v.r)); });
    toast(`${n} yer değiştirildi`);
  }
  function removeDuplicates() {
    const b = rangeBox(); if (b.r1 === b.r2) { toast('Önce veri aralığını seçin'); return; }
    let removed = 0;
    commit(() => {
      const seen = new Set(), keep = [];
      for (let r = b.r1; r <= b.r2; r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push(S.cells[addr(r, c)] ?? ''); const k = row.join('\u0001'); if (seen.has(k)) { removed++; continue; } seen.add(k); keep.push(row); }
      for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) setCell(addr(r, c), keep[r - b.r1]?.[c - b.c1] ?? '');
    });
    toast(removed ? `${removed} yinelenen satır kaldırıldı` : 'Yinelenen satır yok');
  }

  // ----- Grafikler (tablonun içine yerleşir, veri değişince güncellenir) -----
  const CHART_TYPES = [['bar', 'Sütun'], ['line', 'Çizgi'], ['pie', 'Pasta'], ['doughnut', 'Halka'], ['radar', 'Radar'], ['polarArea', 'Kutupsal']];
  const PALETTE = ['#5b8cff', '#34d399', '#fb7c4a', '#a78bfa', '#fbbf24', '#38bdf8', '#f472b6'];
  const charts = new Map(); // id -> Chart örneği
  let chartLib = null;
  function chartData(ch) {
    const b = rangeOf(ch.range);
    const head = [], labels = [], series = [];
    for (let c = b.c1 + 1; c <= b.c2; c++) { head.push(String(val(addr(b.r1, c)) || colName(c))); series.push([]); }
    for (let r = b.r1 + 1; r <= b.r2; r++) { const l = val(addr(r, b.c1)); if (l === '' && series.every((_, i) => val(addr(r, b.c1 + 1 + i)) === '')) continue; labels.push(String(formatValue(l))); for (let c = b.c1 + 1; c <= b.c2; c++) { const v = val(addr(r, c)); series[c - b.c1 - 1].push(typeof v === 'number' ? v : 0); } }
    return { head, labels, series };
  }
  function chartConfig(ch) {
    const { head, labels, series } = chartData(ch);
    const round = /pie|doughnut|polarArea/.test(ch.type);
    return { type: ch.type, data: { labels, datasets: series.map((d, i) => ({ label: head[i], data: d, backgroundColor: round ? PALETTE : PALETTE[i % 7] + (ch.type === 'line' ? '33' : ''), borderColor: round ? '#12141a' : PALETTE[i % 7], fill: ch.type === 'line' && ch.stacked, tension: .3, borderRadius: ch.type === 'bar' ? 5 : 0 })) },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 300 }, plugins: { title: { display: !!ch.title, text: ch.title, color: '#e8eaf0' }, legend: { labels: { color: '#c9ccd6' } } }, scales: round || ch.type === 'radar' ? {} : { x: { stacked: ch.stacked, ticks: { color: '#9aa0ae' }, grid: { color: 'rgba(255,255,255,.06)' } }, y: { stacked: ch.stacked, ticks: { color: '#9aa0ae' }, grid: { color: 'rgba(255,255,255,.06)' } } } } };
  }
  async function renderCharts() {
    const list = S.charts || [];
    for (const [id, inst] of charts) if (!list.some(c => c.id === id) || !layer.querySelector(`[data-ch="${id}"]`)) { inst.destroy(); charts.delete(id); }
    layer.querySelectorAll('.xchart').forEach(n => { if (!list.some(c => c.id === n.dataset.ch)) n.remove(); });
    if (!list.length) return;
    if (!chartLib) { try { await loadScript(LIBS.chart); chartLib = window.Chart; } catch { return; } }
    for (const ch of list) {
      let node = layer.querySelector(`[data-ch="${ch.id}"]`);
      if (!node) {
        node = document.createElement('div'); node.className = 'xchart'; node.dataset.ch = ch.id;
        node.innerHTML = `<div class="xbar"><span>${esc(ch.title || 'Grafik')}</span><button data-cm title="Grafik menüsü">⋯</button></div><div class="xbody"><canvas></canvas></div><i class="xh"></i>`;
        layer.appendChild(node);
      }
      Object.assign(node.style, { left: ch.x + 'px', top: ch.y + 'px', width: ch.w + 'px', height: ch.h + 'px' });
      node.querySelector('.xbar span').textContent = ch.title || 'Grafik';
      const inst = charts.get(ch.id);
      if (inst && inst.config.type === ch.type) { const cfg = chartConfig(ch); inst.data = cfg.data; inst.options = cfg.options; inst.update('none'); }
      else { inst?.destroy(); charts.set(ch.id, new chartLib(node.querySelector('canvas'), chartConfig(ch))); }
    }
  }
  function insertChart() {
    const b = rangeBox();
    if (b.r1 === b.r2 && b.c1 === b.c2) { toast('Önce grafik verisini seçin (ilk sütun etiket, ilk satır başlık)'); return; }
    let lastC = b.c2; for (const k of Object.keys(S.cells)) { const p = parseRef(k); if (p.r >= b.r1 && p.r <= b.r2 + 15) lastC = Math.max(lastC, p.c); }
    let x = HEAD_W; for (let c = 0; c <= lastC; c++) x += colW(c);
    let y = ROW_H; for (let r = 0; r < b.r1; r++) y += rowH(r);
    commit(() => S.charts.push({ id: Math.random().toString(36).slice(2, 9), range: rangeStr(), type: 'bar', title: '', stacked: false, x: x + 20, y, w: 460, h: 280 }));
    toast('Grafik eklendi · başlığından sürükle, köşesinden boyutlandır');
  }
  let chDrag = null;
  layer.addEventListener('pointerdown', e => {
    const node = e.target.closest('.xchart'); if (!node) return;
    const ch = S.charts.find(c => c.id === node.dataset.ch);
    if (e.target.closest('[data-cm]')) { e.stopPropagation(); chartMenu(ch, e.target.closest('[data-cm]')); return; }
    const isResize = e.target.classList.contains('xh');
    if (!isResize && !e.target.closest('.xbar')) return;
    e.preventDefault(); snapshot();
    chDrag = { ch, node, resize: isResize, sx: e.clientX, sy: e.clientY, ox: ch.x, oy: ch.y, ow: ch.w, oh: ch.h };
    node.setPointerCapture(e.pointerId);
  });
  layer.addEventListener('pointermove', e => {
    if (!chDrag) return;
    const d = chDrag, dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (d.resize) { d.ch.w = Math.max(220, d.ow + dx); d.ch.h = Math.max(160, d.oh + dy); } else { d.ch.x = Math.max(HEAD_W, d.ox + dx); d.ch.y = Math.max(ROW_H, d.oy + dy); }
    Object.assign(d.node.style, { left: d.ch.x + 'px', top: d.ch.y + 'px', width: d.ch.w + 'px', height: d.ch.h + 'px' });
  });
  layer.addEventListener('pointerup', () => { if (chDrag) { chDrag = null; charts.forEach(c => c.resize()); ctx.changed(); } });
  function chartMenu(ch, anchorEl) {
    popup(anchorEl, [
      ...CHART_TYPES.map(([t, l]) => ({ label: (ch.type === t ? '● ' : '○ ') + l, run: () => commit(() => { ch.type = t; }) })),
      '-',
      { label: (ch.stacked ? '☑' : '☐') + ' Yığılmış', run: () => commit(() => { ch.stacked = !ch.stacked; }) },
      { label: '✎ Başlık ve veri aralığı', run: async () => { const v = await modal('Grafik', [{ name: 't', label: 'Başlık', value: ch.title }, { name: 'r', label: 'Veri aralığı', value: ch.range }], { ok: 'Kaydet' }); if (v) { const r = v.r.toUpperCase().replace(/\s/g, ''); if (!/^[A-Z]{1,3}\d+:[A-Z]{1,3}\d+$/.test(r)) { toast('Aralık geçersiz'); return; } commit(() => { ch.title = v.t; ch.range = r; }); } } },
      { label: '⬇ PNG olarak indir', run: () => { const a = document.createElement('a'); a.href = charts.get(ch.id).toBase64Image('image/png', 1); a.download = (ch.title || ctx.title() + '-grafik') + '.png'; a.click(); } },
      { label: '🗑 Grafiği sil', run: () => commit(() => { S.charts = S.charts.filter(c => c !== ch); }) },
    ]);
  }

  // ----- Veri doğrulama -----
  function validationAt(r, c) { return (S.valid || []).find(v => inBox(rangeOf(v.range), r, c)); }
  function validate(a, v) {
    if (v === '' || v[0] === '=') return null;
    const p = parseRef(a); const rule = validationAt(p.r, p.c); if (!rule) return null;
    if (rule.type === 'list' && !rule.items.some(i => i.toLocaleLowerCase('tr') === v.toLocaleLowerCase('tr'))) return `Geçersiz değer. İzin verilenler: ${rule.items.join(', ')}`;
    if (rule.type === 'number') { const n = parseFloat(v.replace(/\./g, '').replace(',', '.')); if (isNaN(n)) return 'Bu hücreye yalnızca sayı girilebilir'; if (rule.min !== '' && n < +rule.min) return `En küçük değer ${rule.min}`; if (rule.max !== '' && n > +rule.max) return `En büyük değer ${rule.max}`; }
    if (rule.type === 'text' && rule.max !== '' && v.length > +rule.max) return `En fazla ${rule.max} karakter girilebilir`;
    return null;
  }
  async function addValidation() {
    const v = await modal('Veri doğrulama', [
      { name: 'range', label: 'Aralık', value: rangeStr() },
      { name: 'type', label: 'İzin ver', type: 'select', options: [['list', 'Liste (açılır menü)'], ['number', 'Sayı aralığı'], ['text', 'Metin uzunluğu'], ['none', 'Kuralı kaldır']] },
      { name: 'items', label: 'Liste öğeleri (virgülle ayır) — Liste için', placeholder: 'Beklemede, Onaylandı, Reddedildi' },
      { name: 'min', label: 'En küçük (sayı için)', type: 'number' }, { name: 'max', label: 'En büyük / en fazla karakter', type: 'number' },
    ], { ok: 'Uygula' });
    if (!v) return;
    const range = v.range.toUpperCase().replace(/\s/g, ''); if (!/^[A-Z]{1,3}\d+(:[A-Z]{1,3}\d+)?$/.test(range)) { toast('Aralık geçersiz'); return; }
    const b = rangeOf(range);
    commit(() => {
      S.valid = S.valid.filter(x => { const o = rangeOf(x.range); return o.r2 < b.r1 || o.r1 > b.r2 || o.c2 < b.c1 || o.c1 > b.c2; });
      if (v.type === 'list') { const items = v.items.split(/[,;]/).map(x => x.trim()).filter(Boolean); if (!items.length) { toast('Liste öğelerini yazın'); return; } S.valid.push({ range, type: 'list', items }); }
      else if (v.type !== 'none') S.valid.push({ range, type: v.type, min: v.min, max: v.max });
    });
    toast(v.type === 'none' ? 'Doğrulama kaldırıldı' : 'Doğrulama eklendi');
  }
  function listPick(btn) {
    const rule = validationAt(active.r, active.c); if (!rule) return;
    const a = addr(active.r, active.c);
    popup(btn, [...rule.items.map(i => ({ label: esc(i), run: () => { commit(() => setCell(a, i)); focusGrid(); } })), '-', { label: 'Temizle', run: () => commit(() => setCell(a, '')) }]);
  }

  // ----- Hücre notları ve sağ tık menüsü -----
  async function editNote() {
    const a = addr(active.r, active.c);
    const v = await modal(`Not · ${a}`, [{ name: 't', label: 'Not', type: 'textarea', rows: 4, value: S.notes[a] || '' }], { ok: 'Kaydet' });
    if (v === null) return;
    commit(() => { if (v.t.trim()) S.notes[a] = v.t.trim(); else delete S.notes[a]; });
  }
  table.addEventListener('contextmenu', e => {
    const cell = e.target.closest('td'); if (!cell) return;
    e.preventDefault();
    const r = +cell.dataset.r, c = +cell.dataset.c, b = rangeBox();
    if (!inBox(b, r, c)) select_(r, c);
    const a = addr(active.r, active.c);
    popup(cell, [
      { label: '✂ Kes', run: () => { focusGrid(); document.execCommand('cut'); } },
      { label: '⧉ Kopyala', run: () => { focusGrid(); document.execCommand('copy'); } },
      '-',
      { label: S.notes[a] ? '📝 Notu düzenle' : '📝 Not ekle', run: editNote },
      ...(S.notes[a] ? [{ label: '🗑 Notu sil', run: () => commit(() => { delete S.notes[a]; }) }] : []),
      { label: '✓ Veri doğrulama', run: addValidation },
      '-',
      { label: '＋ Üste satır ekle', run: insertRow }, { label: '＋ Sola sütun ekle', run: insertCol },
      { label: '− Satırı sil', run: deleteRow }, { label: '− Sütunu sil', run: deleteCol },
      '-',
      { label: '⌫ İçeriği temizle', run: () => commit(() => eachInRange((rr, cc, aa) => setCell(aa, ''))) },
      { label: '⌫ Biçimi temizle', run: () => commit(() => eachInRange((rr, cc, aa) => delete S.styles[aa])) },
    ]);
  });

  // ----- Sayfa sekmeleri -----
  function renderTabs() { tabsEl.innerHTML = data.sheets.map((s, i) => `<button class="stab ${s === S ? 'on' : ''}" data-i="${i}">${esc(s.name)}</button>`).join(''); }
  function switchSheet(i) {
    if (editing) finishEdit(true);
    data.active = i; S = data.sheets[i]; active = { r: 0, c: 0 }; anchor = { r: 0, c: 0 };
    buildGrid(); select_(0, 0); ctx.changed();
  }
  tabsEl.onclick = e => { const t = e.target.closest('.stab'); if (t) switchSheet(+t.dataset.i); };
  tabsEl.ondblclick = e => { const t = e.target.closest('.stab'); if (t) renameSheet(+t.dataset.i); };
  tabsEl.oncontextmenu = e => {
    const t = e.target.closest('.stab'); if (!t) return; e.preventDefault();
    const i = +t.dataset.i;
    popup(t, [
      { label: '✎ Yeniden adlandır', run: () => renameSheet(i) },
      { label: '⧉ Çoğalt', run: () => { const c = JSON.parse(JSON.stringify(data.sheets[i])); c.name = uniqueName(c.name + ' (2)'); commit(() => { data.sheets.splice(i + 1, 0, c); }); switchSheet(i + 1); } },
      { label: '← Sola taşı', run: () => { if (i > 0) commit(() => { const [s] = data.sheets.splice(i, 1); data.sheets.splice(i - 1, 0, s); data.active = data.sheets.indexOf(S); }, true); } },
      { label: '→ Sağa taşı', run: () => { if (i < data.sheets.length - 1) commit(() => { const [s] = data.sheets.splice(i, 1); data.sheets.splice(i + 1, 0, s); data.active = data.sheets.indexOf(S); }, true); } },
      '-',
      { label: '🗑 Sil', run: async () => { if (data.sheets.length === 1) { toast('Son sayfa silinemez'); return; } if (await confirmBox('Sayfa silinsin mi?', `“${data.sheets[i].name}” içindeki tüm veriler silinecek.`, 'Sil')) { commit(() => { data.sheets.splice(i, 1); }); switchSheet(Math.max(0, i - 1)); } } },
    ]);
  };
  const uniqueName = base => { let n = base, k = 2; while (data.sheets.some(s => s.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'))) n = base.replace(/\s*\(\d+\)$/, '') + ` (${k++})`; return n; };
  async function renameSheet(i) {
    const v = await modal('Sayfayı yeniden adlandır', [{ name: 'n', label: 'Sayfa adı', value: data.sheets[i].name }], { ok: 'Kaydet' });
    const n = v?.n?.trim(); if (!n || n === data.sheets[i].name) return;
    if (/[!'[\]*?/\\:]/.test(n)) { toast('Sayfa adında ! \' [ ] * ? / \\ : kullanılamaz'); return; }
    if (data.sheets.some((s, j) => j !== i && s.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'))) { toast('Bu adda bir sayfa zaten var'); return; }
    const old = data.sheets[i].name, oe = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    commit(() => {
      data.sheets[i].name = n;
      const re = new RegExp(`('${oe}'|(?<![\\wÇĞİÖŞÜçğıöşü.])${oe})!`, 'gi');
      for (const s of data.sheets) for (const k of Object.keys(s.cells)) if (s.cells[k][0] === '=') s.cells[k] = s.cells[k].replace(re, `'${n}'!`);
    }, true);
  }
  body.querySelector('.addsheet').onclick = () => { commit(() => { data.sheets.push(newSheet(uniqueName('Sayfa' + (data.sheets.length + 1)))); }); switchSheet(data.sheets.length - 1); };

  // ===== Şerit menü =====
  const RB = ribbon(tb, ['Giriş', 'Ekle', 'Formüller', 'Veri', 'Gözden Geçir', 'Görünüm']);
  let g = group(RB['Giriş'], 'Pano');
  button(g, '↶', 'Geri al (Ctrl+Z)', () => restore(undo, redo));
  button(g, '↷', 'Yinele (Ctrl+Y)', () => restore(redo, undo));
  button(g, '⬇ Doldur', 'Aşağı doldur (Ctrl+D)', fillDown, 'wide-btn');
  g = group(RB['Giriş'], 'Yazı tipi');
  const fsSel = select(g, 'Yazı boyutu', [10, 11, 12, 13, 14, 16, 18, 20, 24, 28].map(n => [n, n]), v => setStyle('fs', +v === 13 ? undefined : +v));
  const toggles = {
    b: button(g, '<b>K</b>', 'Kalın (Ctrl+B)', () => toggleStyle('b')),
    i: button(g, '<i>İ</i>', 'İtalik (Ctrl+I)', () => toggleStyle('i')),
    u: button(g, '<u>A</u>', 'Altı çizili (Ctrl+U)', () => toggleStyle('u')),
  };
  color(g, 'Yazı rengi', '#ff6b6b', v => setStyle('color', v), 'A');
  color(g, 'Dolgu rengi', '#3b4a6b', v => setStyle('bg', v), '🪣');
  button(g, '▦', 'Kenarlıklar', e => popup(e.currentTarget, [
    { label: '▦ Tüm kenarlıklar', run: () => setBorders('all') }, { label: '▢ Dış kenarlıklar', run: () => setBorders('outer') },
    { label: '▁ Alt kenarlık', run: () => setBorders('bottom') }, { label: '☐ Kenarlık yok', run: () => setBorders('none') },
  ]));
  g = group(RB['Giriş'], 'Hizalama');
  button(g, '⯇', 'Sola hizala', () => setStyle('align', 'left'));
  button(g, '≡', 'Ortala', () => setStyle('align', 'center'));
  button(g, '⯈', 'Sağa hizala', () => setStyle('align', 'right'));
  toggles.wrap = button(g, '↵ Kaydır', 'Metni kaydır', () => toggleStyle('wrap'), 'wide-btn');
  button(g, '⊞ Birleştir', 'Birleştir ve ortala / birleştirmeyi kaldır', toggleMerge, 'wide-btn');
  g = group(RB['Giriş'], 'Sayı');
  const fmtSel = select(g, 'Sayı biçimi', [['', 'Genel'], ['int', '0'], ['fix2', '0,00'], ['thou', '#.##0,00'], ['try', '₺ Para'], ['usd', '$ Dolar'], ['eur', '€ Euro'], ['pct', '% Yüzde'], ['date', 'Tarih'], ['sci', 'Bilimsel']], v => setStyle('fmt', v));
  button(g, '.0←', 'Ondalık azalt', () => changeDecimals(-1));
  button(g, '.00→', 'Ondalık artır', () => changeDecimals(1));
  g = group(RB['Giriş'], 'Stiller');
  button(g, '🎨 Koşullu', 'Koşullu biçimlendirme ekle', addCF, 'wide-btn');
  button(g, '⚙ Kurallar', 'Koşullu biçimlendirme kurallarını yönet', e => manageCF(e.currentTarget), 'wide-btn');
  button(g, '⌫ Temizle', 'Biçimi temizle', () => commit(() => eachInRange((r, c, a) => delete S.styles[a])), 'wide-btn');
  g = group(RB['Giriş'], 'Hücreler');
  button(g, '+Satır', 'Üste satır ekle', insertRow);
  button(g, '−Satır', 'Seçili satırları sil', deleteRow);
  button(g, '+Sütun', 'Sola sütun ekle', insertCol);
  button(g, '−Sütun', 'Seçili sütunları sil', deleteCol);

  g = group(RB['Ekle'], 'Grafikler');
  button(g, '📊 Grafik', 'Seçili veriden tabloya grafik yerleştir', insertChart, 'wide-btn');
  g = group(RB['Ekle'], 'Tablolar');
  button(g, '⊟ Özet tablo', 'Seçili veriden özet tablo (pivot) oluştur', pivot, 'wide-btn');
  button(g, '＋ Sayfa', 'Yeni sayfa ekle', () => body.querySelector('.addsheet').click(), 'wide-btn');

  g = group(RB['Formüller'], 'Otomatik');
  button(g, 'Σ Toplam', 'Otomatik toplam', () => autoSum('TOPLA'), 'wide-btn');
  button(g, 'x̄ Ortalama', 'Otomatik ortalama', () => autoSum('ORTALAMA'), 'wide-btn');
  button(g, '# Say', 'Sayıları say', () => autoSum('BAĞ_DEĞ_SAY'), 'wide-btn');
  button(g, '↑ Maks', 'En büyük', () => autoSum('MAX'), 'wide-btn');
  button(g, '↓ Min', 'En küçük', () => autoSum('MIN'), 'wide-btn');
  g = group(RB['Formüller'], 'Kitaplık');
  button(g, 'ƒx Fonksiyon ekle', 'Sık kullanılan fonksiyonlar', e => fxMenu(e.currentTarget), 'wide-btn');

  g = group(RB['Veri'], 'Sırala ve filtrele');
  button(g, 'A→Z', 'Artan sırala (etkin sütuna göre)', () => sortRange(false));
  button(g, 'Z→A', 'Azalan sırala', () => sortRange(true));
  button(g, '▾ Filtre', 'Filtre ekle / kaldır', toggleFilter, 'wide-btn');
  g = group(RB['Veri'], 'Veri araçları');
  button(g, '✓ Veri doğrulama', 'Açılır liste ya da sayı sınırı', addValidation, 'wide-btn');
  button(g, '🔍 Bul/Değiştir', 'Bul ve değiştir (Ctrl+F)', findReplace, 'wide-btn');
  button(g, '✂ Yinelenenleri kaldır', 'Seçili aralıkta yinelenen satırları kaldır', removeDuplicates, 'wide-btn');

  g = group(RB['Gözden Geçir'], 'Notlar');
  button(g, '📝 Not ekle/düzenle', 'Seçili hücreye not', editNote, 'wide-btn');
  button(g, '🗑 Notu sil', 'Seçili hücrenin notunu sil', () => { const a = addr(active.r, active.c); if (S.notes[a]) commit(() => { delete S.notes[a]; }); }, 'wide-btn');
  button(g, '👁 Tüm notları göster', 'Notları hücrelerin yanında göster', () => body.classList.toggle('show-notes'), 'wide-btn');
  g = group(RB['Gözden Geçir'], 'Koruma');
  const protBtn = button(g, '🔒 Sayfayı koru', 'Hücreleri ve sayfa yapısını değişikliğe kapat', toggleProtect, 'wide-btn');
  button(g, '🔓 Seçili hücrelerin kilidini aç', 'Koruma açıkken bile düzenlenebilecek hücreleri belirle (form alanları gibi)', toggleUnlock, 'wide-btn');
  protUI = () => refreshProt();
  const refreshProt = () => { protBtn.innerHTML = S.protect ? '🔓 Korumayı kaldır' : '🔒 Sayfayı koru'; protBtn.classList.toggle('on', !!S.protect); body.classList.toggle('protected', !!S.protect); };
  const hashPw = async (pw, salt) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + pw)))].map(b => b.toString(16).padStart(2, '0')).join('');
  async function toggleProtect() {
    if (S.protect) {
      if (S.protect.hash) {
        const v = await modal('Korumayı kaldır', [{ name: 'pw', label: 'Şifre', type: 'password' }], { ok: 'Kaldır' }); if (!v) return;
        if (await hashPw(v.pw, S.protect.salt) !== S.protect.hash) { toast('Şifre yanlış'); return; }
      }
      protectOff = true; commit(() => { delete S.protect; }); protectOff = false; refreshProt(); toast('Sayfa koruması kaldırıldı'); return;
    }
    const v = await modal(`“${S.name}” sayfasını koru`, [{ name: 'pw', label: 'Şifre (isteğe bağlı)', type: 'password' }, { name: 'pw2', label: 'Şifre tekrar', type: 'password' }, { name: 'filter', label: 'Filtre ve sıralamaya izin ver', type: 'checkbox', value: true }],
      { ok: 'Koru', text: 'Kilitli hücreler, biçimlendirme ve sayfa yapısı değiştirilemez. Kilidini önceden açtığın hücreler düzenlenebilir kalır. Not: Bu koruma kazara değişikliği önler; dosyayı şifreleme yerine geçmez.' });
    if (!v) return;
    if (v.pw !== v.pw2) { toast('Şifreler aynı değil'); return; }
    const salt = Math.random().toString(36).slice(2);
    const prot = { filter: v.filter, ...(v.pw ? { salt, hash: await hashPw(v.pw, salt) } : {}) };
    protectOff = true; commit(() => { S.protect = prot; }); protectOff = false; refreshProt();
    toast('🔒 Sayfa korundu');
  }
  function toggleUnlock() {
    if (S.protect) { toast('Önce korumayı kaldır'); return; }
    const a0 = addr(active.r, active.c), on = !(S.styles[a0] || {}).unlock;
    setStyle('unlock', on ? 1 : undefined); toast(on ? 'Seçili hücrelerin kilidi açık (koruma açılınca düzenlenebilir)' : 'Seçili hücreler yeniden kilitli');
  }
  g = group(RB['Görünüm'], 'Bölmeleri dondur');
  button(g, '❄ Bölmeleri dondur', 'Seçili hücrenin üstü ve solu sabit kalır', () => toggleFreeze('here'), 'wide-btn');
  button(g, '❄ Üst satır', 'Üst satırı dondur', () => toggleFreeze('row'), 'wide-btn');
  button(g, '❄ İlk sütun', 'İlk sütunu dondur', () => toggleFreeze('col'), 'wide-btn');
  button(g, 'Çöz', 'Dondurmayı kaldır', () => toggleFreeze('none'), 'wide-btn');

  // ----- Dışa aktarma -----
  const usedBox = sh => { let mr = 0, mc = 0; for (const k of Object.keys(sh.cells)) { const p = parseRef(k); mr = Math.max(mr, p.r); mc = Math.max(mc, p.c); } return { mr, mc }; };
  action(actions, 'CSV', () => {
    const { mr, mc } = usedBox(S); const lines = [];
    for (let r = 0; r <= mr; r++) { const row = []; for (let c = 0; c <= mc; c++) { const v = String(formatValue(val(addr(r, c)))); row.push(/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v); } lines.push(row.join(';')); }
    download(`${ctx.title()} - ${S.name}.csv`, new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' }));
  });
  action(actions, 'Excel (.xlsx)', async () => {
    try { await loadScript(LIBS.xlsx); } catch { toast('Excel kütüphanesi yüklenemedi'); return; }
    const X = window.XLSX, wb = X.utils.book_new();
    for (const sh of data.sheets) {
      const ws = {}; const { mr, mc } = usedBox(sh);
      for (const [k, raw] of Object.entries(sh.cells)) {
        const v = val(k, sh.name);
        const cell = typeof v === 'number' ? { t: 'n', v } : typeof v === 'boolean' ? { t: 'b', v } : { t: 's', v: String(formatValue(v)) };
        if (raw[0] === '=') cell.f = raw.slice(1).replace(/([A-ZÇĞİÖŞÜ_.]+)(?=\()/g, n => toEnglishName(n)).replace(/;/g, ',');
        ws[k] = cell;
      }
      ws['!ref'] = `A1:${addr(mr, mc)}`;
      ws['!merges'] = sh.merges.map(m => { const b = rangeOf(m); return { s: { r: b.r1, c: b.c1 }, e: { r: b.r2, c: b.c2 } }; });
      ws['!cols'] = Array.from({ length: mc + 1 }, (_, c) => ({ wpx: sh.colW[c] || DEF_W }));
      X.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
    }
    X.writeFile(wb, ctx.title() + '.xlsx');
  }, true);

  buildGrid();
  select_(0, 0);
  focusGrid();

  return {
    serialize: () => JSON.parse(JSON.stringify(data)),
    destroy() { charts.forEach(c => c.destroy()); document.removeEventListener('mouseup', onUp); document.removeEventListener('mousemove', onMove); body.removeAttribute('style'); body.classList.remove('show-notes'); },
  };
}
