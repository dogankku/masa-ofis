// Kelime işlemci modülü (Word muadili)
import { button, sep, select, color, fileButton, action, ribbon, group, modal, popup } from './ui.js';
import { download, readAsDataURL, toast, esc, uid } from './store.js';
import { attachMerge } from './mailmerge.js';
import { exportDocx } from './docx-export.js';

const SIZES = { A4: [794, 1123], Letter: [816, 1056], A5: [559, 794], Legal: [816, 1344] };
const MARGINS = { normal: [96, 96], dar: [48, 48], orta: [96, 72], genis: [96, 192] }; // [üst/alt, sol/sağ] px
const MM = px => Math.round(px * 25.4 / 96);
const SYMBOLS = '© ® ™ € ₺ $ £ ¥ § ¶ • … – — « » ‹ › ° ± × ÷ ≠ ≤ ≥ ≈ ∞ √ ∑ π µ Ω α β γ δ ← → ↑ ↓ ↔ ✓ ✗ ★ ☆ ♥ ☎ ✉ ☀ ☂'.split(' ');

export function Writer(ctx) {
  const { toolbar: tb, body, actions, status, file } = ctx;
  const data = {
    html: '<h1>Başlık</h1><p>Yazmaya başlayın…</p>', header: '', footer: '', comments: [],
    page: { size: 'A4', orient: 'p', margin: 'normal', cols: 1, numbers: 'none' }, track: false, zoom: 100, view: 'pages',
    ...(file.content || {}),
  };
  data.page = { size: 'A4', orient: 'p', margin: 'normal', cols: 1, numbers: 'none', ...data.page };

  body.innerHTML = `
    <div class="page-wrap">
      <div class="paper">
        <div class="sheets" aria-hidden="true"></div>
        <div class="hf hdr" contenteditable="plaintext-only" data-ph="Üst bilgi — çift tıklayıp yaz" spellcheck="false"></div>
        <div class="page" contenteditable="true" spellcheck="true"></div>
        <div class="hf ftr" contenteditable="plaintext-only" data-ph="Alt bilgi" spellcheck="false"></div>
        <div class="pmarks" aria-hidden="true"></div>
      </div>
      <aside class="cpanel" hidden><h4>Yorumlar</h4><div class="clist"></div></aside>
    </div>`;
  const paper = body.querySelector('.paper'), page = body.querySelector('.page');
  const hdr = body.querySelector('.hdr'), ftr = body.querySelector('.ftr');
  const cpanel = body.querySelector('.cpanel'), pmarks = body.querySelector('.pmarks'), sheetsEl = body.querySelector('.sheets');
  const pagStyle = document.createElement('style'); document.head.appendChild(pagStyle);
  page.innerHTML = data.html; hdr.textContent = data.header; ftr.textContent = data.footer;
  document.execCommand('styleWithCSS', false, true);
  const printStyle = document.createElement('style'); document.head.appendChild(printStyle);

  let savedRange = null;
  const restore = () => { page.focus(); if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); } };
  const cmd = (c, v = null) => { restore(); document.execCommand(c, false, v); onChange(); };
  const toggles = {};
  const R = ribbon(tb, ['Giriş', 'Ekle', 'Düzen', 'Postalar', 'Gözden Geçir', 'Görünüm']);

  // ===== Giriş =====
  let g = group(R['Giriş'], 'Pano');
  button(g, '↶', 'Geri al (Ctrl+Z)', () => cmd('undo'));
  button(g, '↷', 'Yinele (Ctrl+Y)', () => cmd('redo'));
  button(g, '🖌', 'Biçim boyacısı: seçili metnin biçimini kopyala, sonra hedefi seç', formatPainter);
  g = group(R['Giriş'], 'Yazı tipi');
  select(g, 'Yazı tipi', [['Calibri, Carlito, sans-serif', 'Calibri'], ['Arial, sans-serif', 'Arial'], ['"Segoe UI", sans-serif', 'Segoe UI'], ['Georgia, serif', 'Georgia'], ['"Times New Roman", serif', 'Times New Roman'], ['Garamond, serif', 'Garamond'], ['Verdana, sans-serif', 'Verdana'], ['"Courier New", monospace', 'Courier New']], v => cmd('fontName', v));
  const sizeSel = select(g, 'Yazı boyutu (pt)', [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72].map(n => [n, n]), v => setFontSize(v));
  sizeSel.value = '11';
  toggles.bold = button(g, '<b>K</b>', 'Kalın (Ctrl+B)', () => cmd('bold'));
  toggles.italic = button(g, '<i>İ</i>', 'İtalik (Ctrl+I)', () => cmd('italic'));
  toggles.underline = button(g, '<u>A</u>', 'Altı çizili (Ctrl+U)', () => cmd('underline'));
  toggles.strikeThrough = button(g, '<s>abc</s>', 'Üstü çizili', () => cmd('strikeThrough'));
  toggles.subscript = button(g, 'x₂', 'Alt simge', () => cmd('subscript'));
  toggles.superscript = button(g, 'x²', 'Üst simge', () => cmd('superscript'));
  color(g, 'Yazı rengi', '#c62828', v => cmd('foreColor', v), 'A');
  color(g, 'Vurgu rengi', '#fff176', v => cmd('hiliteColor', v), '🖍');
  button(g, 'Aa', 'Büyük/küçük harf', e => popup(e.currentTarget, [
    { label: 'cümle düzeni', run: () => changeCase('sentence') }, { label: 'küçük harf', run: () => changeCase('lower') },
    { label: 'BÜYÜK HARF', run: () => changeCase('upper') }, { label: 'Her Sözcüğün İlk Harfi Büyük', run: () => changeCase('title') },
  ]));
  button(g, 'T̸', 'Biçimlendirmeyi temizle', () => cmd('removeFormat'));
  g = group(R['Giriş'], 'Paragraf');
  toggles.insertUnorderedList = button(g, '•≡', 'Madde işaretli liste', () => cmd('insertUnorderedList'));
  toggles.insertOrderedList = button(g, '1≡', 'Numaralı liste', () => cmd('insertOrderedList'));
  button(g, '☐', 'Yapılacaklar listesi', () => cmd('insertHTML', '<ul class="checklist"><li>Görev</li></ul>'));
  button(g, '⇤', 'Girinti azalt', () => cmd('outdent'));
  button(g, '⇥', 'Girinti artır', () => cmd('indent'));
  toggles.justifyLeft = button(g, '⯇', 'Sola hizala', () => cmd('justifyLeft'));
  toggles.justifyCenter = button(g, '≡', 'Ortala', () => cmd('justifyCenter'));
  toggles.justifyRight = button(g, '⯈', 'Sağa hizala', () => cmd('justifyRight'));
  toggles.justifyFull = button(g, '☰', 'İki yana yasla', () => cmd('justifyFull'));
  select(g, 'Satır aralığı', [['', '↕ Aralık'], ['1', '1,0'], ['1.15', '1,15'], ['1.5', '1,5'], ['2', '2,0'], ['2.5', '2,5'], ['3', '3,0']], v => { if (v) setBlockStyle('lineHeight', v); });
  select(g, 'Paragraf sonrası boşluk', [['', '¶ Boşluk'], ['0', '0 nk'], ['6pt', '6 nk'], ['10pt', '10 nk'], ['12pt', '12 nk'], ['18pt', '18 nk']], v => { if (v) setBlockStyle('marginBottom', v); });
  g = group(R['Giriş'], 'Stiller');
  const blockSel = select(g, 'Paragraf stili', [['p', 'Normal'], ['h1', 'Başlık 1'], ['h2', 'Başlık 2'], ['h3', 'Başlık 3'], ['h4', 'Başlık 4'], ['blockquote', 'Alıntı'], ['pre', 'Kod']], v => cmd('formatBlock', v));
  g = group(R['Giriş'], 'Düzenleme');
  button(g, '🔍 Bul', 'Bul ve değiştir (Ctrl+F)', () => openFind(), 'wide-btn');

  // ===== Ekle =====
  g = group(R['Ekle'], 'Sayfalar');
  button(g, '⤓ Sayfa sonu', 'Sayfa sonu ekle (Ctrl+Enter)', insertPageBreak, 'wide-btn');
  g = group(R['Ekle'], 'Tablo');
  button(g, '▦ Tablo', 'Tablo ekle', insertTable, 'wide-btn');
  button(g, '+Satır', 'İmlecin altına satır ekle', () => tableOp('row'));
  button(g, '+Sütun', 'İmlecin sağına sütun ekle', () => tableOp('col'));
  button(g, '−Satır', 'Satırı sil', () => tableOp('delrow'));
  button(g, '−Sütun', 'Sütunu sil', () => tableOp('delcol'));
  g = group(R['Ekle'], 'Çizimler');
  fileButton(g, '🖼 Resim', 'Resim ekle', 'image/*', async f => cmd('insertImage', await readAsDataURL(f)));
  button(g, '― Çizgi', 'Yatay çizgi', () => cmd('insertHorizontalRule'), 'wide-btn');
  button(g, '▭ Metin kutusu', 'Çerçeveli metin kutusu', () => cmd('insertHTML', '<div class="textbox">Metin kutusu</div><p><br></p>'), 'wide-btn');
  g = group(R['Ekle'], 'Bağlantılar');
  button(g, '🔗 Bağlantı', 'Bağlantı ekle (Ctrl+K)', insertLink, 'wide-btn');
  g = group(R['Ekle'], 'Başvurular');
  button(g, '☰ İçindekiler', 'Başlıklardan içindekiler tablosu ekle/güncelle', insertTOC, 'wide-btn');
  button(g, 'ab¹ Dipnot', 'Dipnot ekle', insertFootnote, 'wide-btn');
  g = group(R['Ekle'], 'Simgeler');
  button(g, 'Ω Simge', 'Özel karakter ekle', e => symbolPicker(e.currentTarget), 'wide-btn');
  button(g, '📅 Tarih', 'Bugünün tarihini ekle', () => cmd('insertText', new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })), 'wide-btn');

  // ===== Düzen =====
  g = group(R['Düzen'], 'Sayfa yapısı');
  const marginSel = select(g, 'Kenar boşlukları', [['normal', '▢ Normal (2,54 cm)'], ['dar', '▢ Dar (1,27 cm)'], ['orta', '▢ Orta (1,91 cm)'], ['genis', '▢ Geniş (5,08 cm)']], v => setPage({ margin: v }));
  const orientSel = select(g, 'Yönlendirme', [['p', '▯ Dikey'], ['l', '▭ Yatay']], v => setPage({ orient: v }));
  const sizeSelP = select(g, 'Kâğıt boyutu', Object.keys(SIZES).map(k => [k, k]), v => setPage({ size: v }));
  const colSel = select(g, 'Sütunlar', [['1', '▥ Tek sütun'], ['2', '▥ İki sütun'], ['3', '▥ Üç sütun']], v => setPage({ cols: +v }));
  g = group(R['Düzen'], 'Üst bilgi ve alt bilgi');
  button(g, '⬒ Üst bilgi', 'Üst bilgiyi düzenle', () => { hdr.focus(); }, 'wide-btn');
  button(g, '⬓ Alt bilgi', 'Alt bilgiyi düzenle', () => { ftr.focus(); }, 'wide-btn');
  const numSel = select(g, 'Sayfa numarası (yazdırırken)', [['none', '# Numara yok'], ['bottom-center', '# Alt orta'], ['bottom-right', '# Alt sağ'], ['top-right', '# Üst sağ']], v => setPage({ numbers: v }));

  // ===== Gözden Geçir =====
  const merge = attachMerge({ tab: R['Postalar'], group, button, page, data, cmd: (c, v) => cmd(c, v), onChange: () => onChange(), title: () => ctx.title() });
  const htmlOut = () => merge.clean(page.cloneNode(true)).innerHTML;
  g = group(R['Gözden Geçir'], 'Yorumlar');
  button(g, '💬 Yeni yorum', 'Seçili metne yorum ekle', addComment, 'wide-btn');
  button(g, '☰ Yorumlar', 'Yorum panelini aç/kapat', () => { cpanel.hidden = !cpanel.hidden; renderComments(); }, 'wide-btn');
  g = group(R['Gözden Geçir'], 'İzleme');
  const trackBtn = button(g, '✎ Değişiklikleri izle', 'Açıkken eklenen metin yeşil, silinen metin kırmızı çizili görünür', () => { data.track = !data.track; trackBtn.classList.toggle('on', data.track); toast(data.track ? 'Değişiklik izleme açık' : 'Değişiklik izleme kapalı'); ctx.changed(); }, 'wide-btn');
  trackBtn.classList.toggle('on', data.track);
  button(g, '✓ Tümünü kabul et', 'Tüm izlenen değişiklikleri kabul et', () => resolveChanges(true), 'wide-btn');
  button(g, '✗ Tümünü reddet', 'Tüm izlenen değişiklikleri reddet', () => resolveChanges(false), 'wide-btn');
  g = group(R['Gözden Geçir'], 'Yazım denetleme');
  button(g, '123 Sözcük sayısı', 'Ayrıntılı sözcük sayısı', wordCount, 'wide-btn');

  // ===== Görünüm =====
  g = group(R['Görünüm'], 'Görünüm');
  const viewBtns = {
    pages: button(g, '▭ Sayfa düzeni', 'Belgeyi yazdırılacağı gibi ayrı sayfalar hâlinde göster', () => setView('pages'), 'wide-btn'),
    web: button(g, '≡ Akış', 'Sayfa sınırları olmadan kesintisiz göster', () => setView('web'), 'wide-btn'),
  };
  function setView(v) { data.view = v; Object.entries(viewBtns).forEach(([k, b]) => b.classList.toggle('on', k === v)); paginate(); ctx.changed(); }
  viewBtns[data.view === 'web' ? 'web' : 'pages'].classList.add('on');
  g = group(R['Görünüm'], 'Yakınlaştır');
  const zoom = document.createElement('input'); zoom.type = 'range'; zoom.min = 50; zoom.max = 200; zoom.step = 10; zoom.value = data.zoom; zoom.title = 'Yakınlaştırma';
  const zl = document.createElement('span'); zl.className = 'zl'; zl.style.cssText = 'font:12px var(--mono);min-width:44px;text-align:center';
  zoom.oninput = () => { data.zoom = +zoom.value; applyPage(); };
  g.append(zoom, zl);
  button(g, '100%', 'Gerçek boyut', () => { zoom.value = 100; zoom.oninput(); });
  g = group(R['Görünüm'], 'Odak');
  button(g, '⛶ Odak modu', 'Araç çubuklarını gizle (Esc ile çık)', () => { document.body.classList.add('focus-mode'); toast('Odak modu · çıkmak için Esc'); }, 'wide-btn');

  // ===== Dışa aktarma =====
  const fullHtml = () => {
    const pm = currentPageCss();
    return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(ctx.title())}</title><style>@page{size:${pm.w}mm ${pm.h}mm;margin:${pm.mt}mm ${pm.ml}mm}body{font-family:Calibri,sans-serif;font-size:11pt}ins.trk{color:#15803d}del.trk{color:#b91c1c}</style></head><body>${data.header ? `<p style="color:#666;font-size:9pt">${esc(data.header)}</p>` : ''}${htmlOut()}${data.footer ? `<p style="color:#666;font-size:9pt">${esc(data.footer)}</p>` : ''}</body></html>`;
  };
  action(actions, 'Word (.docx)', async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Hazırlanıyor…';
    try { download(ctx.title() + '.docx', await exportDocx({ ...data, header: hdr.textContent, footer: ftr.textContent }, htmlOut(), ctx.title())); }
    catch (err) { console.error(err); toast('Word dosyası oluşturulamadı: ' + err.message); }
    finally { b.disabled = false; b.textContent = 'Word (.docx)'; }
  });
  action(actions, 'HTML', () => download(ctx.title() + '.html', new Blob([fullHtml()], { type: 'text/html' })));
  action(actions, 'PDF / Yazdır', async () => { if ((await import('./store.js')).isNativeApp()) { toast('Android uygulamasında yazdırma yerine Word dosyası paylaşılıyor'); return download(ctx.title() + '.docx', await exportDocx({ ...data, header: hdr.textContent, footer: ftr.textContent }, htmlOut(), ctx.title())); } stripCommentMarksForPrint(true); window.print(); stripCommentMarksForPrint(false); }, true);

  // ===== Yardımcılar =====
  function currentPageCss() {
    let [w, h] = SIZES[data.page.size] || SIZES.A4; if (data.page.orient === 'l') [w, h] = [h, w];
    const [mt, ml] = MARGINS[data.page.margin] || MARGINS.normal;
    return { w: MM(w), h: MM(h), mt: MM(mt), ml: MM(ml), pw: w, ph: h, pmt: mt, pml: ml };
  }
  function applyPage() {
    const p = currentPageCss();
    paper.style.width = p.pw + 'px';
    paper.style.setProperty('--ph', p.ph + 'px');
    paper.style.padding = `${p.pmt}px ${p.pml}px`;
    paper.style.minHeight = p.ph + 'px';
    paper.style.zoom = data.zoom / 100;
    page.style.columnCount = data.page.cols > 1 ? data.page.cols : '';
    hdr.style.left = ftr.style.left = hdr.style.right = ftr.style.right = p.pml + 'px';
    hdr.style.top = Math.max(12, p.pmt / 2 - 10) + 'px'; ftr.style.bottom = Math.max(12, p.pmt / 2 - 10) + 'px';
    zl.textContent = data.zoom + '%';
    marginSel.value = data.page.margin; orientSel.value = data.page.orient; sizeSelP.value = data.page.size; colSel.value = String(data.page.cols); numSel.value = data.page.numbers;
    const q = s => '"' + String(s).replace(/["\\]/g, '\\$&') + '"';
    const num = 'counter(page) " / " counter(pages)';
    const box = (pos, txt) => `@${pos}{content:${txt};font:9pt Calibri,sans-serif;color:#555}`;
    const boxes = [];
    if (data.header) boxes.push(box(data.page.numbers === 'top-right' ? 'top-left' : 'top-center', q(data.header)));
    if (data.footer) boxes.push(box(data.page.numbers === 'bottom-center' ? 'bottom-left' : 'bottom-center', q(data.footer)));
    if (data.page.numbers !== 'none') boxes.push(box(data.page.numbers, num));
    printStyle.textContent = `@media print{@page{size:${p.w}mm ${p.h}mm;margin:${p.mt}mm ${p.ml}mm;${boxes.join('')}}}`;
    paginate(); updateStatus();
  }
  function setPage(patch) { Object.assign(data.page, patch); applyPage(); ctx.changed(); }

  function setFontSize(pt) {
    restore();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    document.execCommand('styleWithCSS', false, true);
    page.querySelectorAll('font[size="7"]').forEach(f => { const s = document.createElement('span'); s.style.fontSize = pt + 'pt'; s.innerHTML = f.innerHTML; f.replaceWith(s); });
    onChange();
  }
  function blocksInSelection() {
    restore();
    const sel = getSelection(); if (!sel.rangeCount) return [];
    const r = sel.getRangeAt(0);
    const isBlock = n => n.nodeType === 1 && /^(P|H[1-6]|LI|BLOCKQUOTE|PRE|DIV)$/.test(n.tagName) && n !== page;
    const up = n => { while (n && n !== page && !isBlock(n)) n = n.parentNode; return n === page ? null : n; };
    const out = new Set([up(r.startContainer), up(r.endContainer)].filter(Boolean));
    page.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,blockquote,pre').forEach(b => { if (r.intersectsNode(b)) out.add(b); });
    return [...out];
  }
  function setBlockStyle(prop, v) {
    const blocks = blocksInSelection();
    if (!blocks.length) { cmd('formatBlock', 'p'); return setBlockStyle(prop, v); }
    blocks.forEach(b => b.style[prop] = v); onChange();
  }
  function changeCase(mode) {
    restore();
    const s = getSelection().toString(); if (!s) { toast('Önce metin seçin'); return; }
    const lower = s.toLocaleLowerCase('tr');
    const out = mode === 'upper' ? s.toLocaleUpperCase('tr') : mode === 'lower' ? lower
      : mode === 'title' ? lower.replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr'))
      : lower.replace(/(^\s*|[.!?]\s+)(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr'));
    document.execCommand('insertText', false, out); onChange();
  }
  let painter = null;
  function formatPainter() {
    restore();
    const n = getSelection().anchorNode; const el = n?.nodeType === 3 ? n.parentElement : n;
    if (!el || !page.contains(el)) { toast('Önce biçimini kopyalayacağın metne tıkla'); return; }
    const cs = getComputedStyle(el);
    painter = { fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, textDecoration: cs.textDecorationLine, color: cs.color, fontSize: cs.fontSize, fontFamily: cs.fontFamily, backgroundColor: cs.backgroundColor };
    toast('Biçim kopyalandı · şimdi hedef metni seç');
  }
  page.addEventListener('mouseup', () => {
    if (!painter) return;
    const sel = getSelection(); if (sel.isCollapsed) return;
    wrapText(sel.getRangeAt(0), () => { const span = document.createElement('span'); Object.assign(span.style, painter); return span; });
    painter = null; onChange(); toast('Biçim uygulandı');
  });

  // Seçimdeki her metin parçasını ayrı ayrı sar (paragraflar arası seçimde yapıyı bozmaz)
  function wrapText(range, make) {
    const nodes = [];
    const w = document.createTreeWalker(range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode : range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) if (range.intersectsNode(n) && n.nodeValue.trim()) nodes.push(n);
    for (let t of nodes) {
      const start = t === range.startContainer ? range.startOffset : 0;
      const end = t === range.endContainer ? range.endOffset : t.nodeValue.length;
      if (end <= start) continue;
      if (end < t.nodeValue.length) t.splitText(end);
      if (start > 0) t = t.splitText(start);
      const el = make(); t.replaceWith(el); el.appendChild(t);
    }
  }
  async function insertTable() {
    const v = await modal('Tablo ekle', [{ name: 'r', label: 'Satır sayısı', type: 'number', value: 3, min: 1, max: 100 }, { name: 'c', label: 'Sütun sayısı', type: 'number', value: 3, min: 1, max: 20 }, { name: 'h', label: 'İlk satır başlık olsun', type: 'checkbox', value: true }], { ok: 'Ekle' });
    if (!v) return;
    const r = Math.min(100, Math.max(1, +v.r || 1)), c = Math.min(20, Math.max(1, +v.c || 1));
    const head = v.h ? `<thead><tr>${'<th>Başlık</th>'.repeat(c)}</tr></thead>` : '';
    cmd('insertHTML', `<table>${head}<tbody>${('<tr>' + '<td><br></td>'.repeat(c) + '</tr>').repeat(v.h ? r - 1 || 1 : r)}</tbody></table><p><br></p>`);
  }
  function tableOp(op) {
    restore();
    const n = getSelection().anchorNode; const cell = (n?.nodeType === 3 ? n.parentElement : n)?.closest?.('td,th');
    if (!cell || !page.contains(cell)) { toast('İmleci bir tablo hücresine koyun'); return; }
    const row = cell.parentElement, table = cell.closest('table'), idx = cell.cellIndex;
    if (op === 'row') { const nr = row.cloneNode(true); nr.querySelectorAll('td,th').forEach(c => c.innerHTML = '<br>'); row.after(nr); }
    if (op === 'col') table.querySelectorAll('tr').forEach(tr => { const c = tr.cells[idx]; const nc = document.createElement(c?.tagName === 'TH' ? 'th' : 'td'); nc.innerHTML = '<br>'; (c || tr.lastElementChild).after(nc); });
    if (op === 'delrow') { row.remove(); if (!table.querySelector('tr')) table.remove(); }
    if (op === 'delcol') { table.querySelectorAll('tr').forEach(tr => tr.cells[idx]?.remove()); if (!table.querySelector('td,th')) table.remove(); }
    onChange();
  }
  async function insertLink() {
    restore(); const txt = getSelection().toString();
    const v = await modal('Bağlantı ekle', [{ name: 'u', label: 'Adres', value: 'https://' }, ...(txt ? [] : [{ name: 't', label: 'Görünecek metin' }])], { ok: 'Ekle' });
    if (!v?.u) return;
    if (txt) cmd('createLink', v.u); else cmd('insertHTML', `<a href="${esc(v.u)}">${esc(v.t || v.u)}</a>`);
  }
  function insertPageBreak() { cmd('insertHTML', '<div class="pb" contenteditable="false"></div><p><br></p>'); }
  function insertTOC() {
    const hs = [...page.querySelectorAll('h1,h2,h3')].filter(h => !h.closest('.toc'));
    if (!hs.length) { toast('Önce Başlık 1/2/3 stiliyle başlıklar oluşturun'); return; }
    hs.forEach(h => { if (!h.id) h.id = 'h-' + uid(); });
    const html = `<div class="toc" contenteditable="false"><p class="toc-title">İçindekiler</p>${hs.map(h => `<a class="toc-${h.tagName.toLowerCase()}" href="#${h.id}">${esc(h.textContent)}</a>`).join('')}</div>`;
    const old = page.querySelector('.toc');
    if (old) { old.outerHTML = html; toast('İçindekiler güncellendi'); onChange(); } else cmd('insertHTML', html + '<p><br></p>');
  }
  async function insertFootnote() {
    restore(); const range = savedRange?.cloneRange();
    const v = await modal('Dipnot ekle', [{ name: 't', label: 'Dipnot metni', type: 'textarea', rows: 3 }], { ok: 'Ekle' });
    if (!v?.t) return;
    const id = uid();
    const sup = document.createElement('sup'); sup.className = 'fn'; sup.dataset.fn = id; sup.contentEditable = 'false';
    if (range && page.contains(range.startContainer)) { range.collapse(false); range.insertNode(sup); } else page.appendChild(sup);
    let list = page.querySelector('ol.footnotes');
    if (!list) { page.insertAdjacentHTML('beforeend', '<hr class="fn-sep"><ol class="footnotes"></ol>'); list = page.querySelector('ol.footnotes'); }
    const li = document.createElement('li'); li.id = 'fn-' + id; li.textContent = v.t; list.appendChild(li);
    renumberFootnotes(); onChange();
  }
  function renumberFootnotes() {
    const list = page.querySelector('ol.footnotes'); if (!list) return;
    const sups = [...page.querySelectorAll('sup.fn')];
    sups.forEach((s, i) => { s.textContent = i + 1; const li = list.querySelector('#fn-' + CSS.escape(s.dataset.fn)); if (li) list.appendChild(li); });
    list.querySelectorAll('li').forEach(li => { if (!sups.some(s => 'fn-' + s.dataset.fn === li.id)) li.remove(); });
    if (!list.children.length) { list.previousElementSibling?.classList.contains('fn-sep') && list.previousElementSibling.remove(); list.remove(); }
  }
  function symbolPicker(anchor) {
    const m = popup(anchor, []);
    m.classList.add('symgrid');
    for (const s of SYMBOLS) { const b = document.createElement('button'); b.textContent = s; b.onclick = () => { m.remove(); cmd('insertText', s); }; m.appendChild(b); }
  }

  // ----- Yorumlar -----
  async function addComment() {
    restore();
    const sel = getSelection();
    if (!sel.rangeCount || sel.isCollapsed || !page.contains(sel.anchorNode)) { toast('Önce yorum yapılacak metni seçin'); return; }
    if (!sel.toString().trim()) { toast('Önce yorum yapılacak metni seçin'); return; }
    const range = sel.getRangeAt(0).cloneRange();
    const v = await modal('Yorum ekle', [{ name: 't', label: 'Yorumun', type: 'textarea', rows: 3 }], { ok: 'Yorum ekle' });
    if (!v?.t) return;
    const id = uid();
    wrapText(range, () => { const s = document.createElement('span'); s.className = 'cmt'; s.dataset.c = id; return s; });
    data.comments.push({ id, text: v.t, date: Date.now(), done: false });
    cpanel.hidden = false; renderComments(); onChange();
  }
  function renderComments() {
    const list = cpanel.querySelector('.clist');
    const live = new Set([...page.querySelectorAll('span.cmt')].map(s => s.dataset.c));
    data.comments = data.comments.filter(c => live.has(c.id));
    list.innerHTML = data.comments.length ? data.comments.map(c => {
      const quote = [...page.querySelectorAll(`span.cmt[data-c="${c.id}"]`)].map(x => x.textContent).join(' ');
      return `<div class="citem ${c.done ? 'done' : ''}" data-id="${c.id}"><q>${esc(quote.slice(0, 80))}</q><p>${esc(c.text)}</p><small>${new Date(c.date).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</small><div><button data-a="done">${c.done ? 'Yeniden aç' : '✓ Çözüldü'}</button><button data-a="del">Sil</button></div></div>`;
    }).join('') : '<p class="sub">Henüz yorum yok. Metin seçip “Yeni yorum”a bas.</p>';
  }
  cpanel.addEventListener('click', e => {
    const item = e.target.closest('.citem'); if (!item) return;
    const id = item.dataset.id, c = data.comments.find(x => x.id === id), spans = [...page.querySelectorAll(`span.cmt[data-c="${id}"]`)], span = spans[0];
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'done') { c.done = !c.done; spans.forEach(x => x.classList.toggle('done', c.done)); }
    else if (a === 'del') { spans.forEach(x => x.replaceWith(...x.childNodes)); data.comments = data.comments.filter(x => x.id !== id); }
    else span?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    renderComments(); onChange();
  });
  function stripCommentMarksForPrint(on) { body.classList.toggle('printing', on); }

  // ----- Değişiklikleri izle -----
  page.addEventListener('beforeinput', e => {
    if (!data.track) return;
    const t = e.inputType, sel = getSelection();
    if (!sel.rangeCount) return;
    if (t === 'insertText' || t === 'insertReplacementText' || t === 'insertFromPaste' || t === 'insertFromDrop') {
      e.preventDefault();
      const text = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
      let r = sel.getRangeAt(0);
      if (!r.collapsed) markDeleted(r, false);
      insertTracked(text); onChange();
    } else if (t.startsWith('delete')) {
      e.preventDefault();
      if (sel.isCollapsed) sel.modify('extend', t.includes('Backward') ? 'backward' : 'forward', t.includes('Word') ? 'word' : 'character');
      if (!sel.isCollapsed) markDeleted(sel.getRangeAt(0), t.includes('Backward'));
      onChange();
    }
  });
  function insertTracked(text) {
    const sel = getSelection(); const r = sel.getRangeAt(0);
    const n = r.startContainer, host = (n.nodeType === 3 ? n.parentElement : n).closest?.('ins.trk');
    if (host && n.nodeType === 3) { n.insertData(r.startOffset, text); r.setStart(n, r.startOffset + text.length); r.collapse(true); }
    else {
      const ins = document.createElement('ins'); ins.className = 'trk'; ins.textContent = text;
      r.insertNode(ins); r.setStart(ins.firstChild, text.length); r.collapse(true);
    }
    sel.removeAllRanges(); sel.addRange(r);
  }
  function markDeleted(r, backward) {
    const host = (r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentElement : r.commonAncestorContainer).closest?.('ins.trk');
    if (host) { r.deleteContents(); if (!host.textContent) host.remove(); return; } // kendi eklemen: gerçekten sil
    const del = document.createElement('del'); del.className = 'trk';
    del.appendChild(r.extractContents());
    del.querySelectorAll('ins.trk').forEach(x => x.remove());
    if (!del.textContent) return;
    r.insertNode(del);
    const sel = getSelection(); const nr = document.createRange();
    backward ? nr.setStartBefore(del) : nr.setStartAfter(del); nr.collapse(true);
    sel.removeAllRanges(); sel.addRange(nr);
  }
  function resolveChanges(accept) {
    const ins = page.querySelectorAll('ins.trk'), del = page.querySelectorAll('del.trk');
    if (!ins.length && !del.length) { toast('İzlenen değişiklik yok'); return; }
    ins.forEach(x => accept ? x.replaceWith(...x.childNodes) : x.remove());
    del.forEach(x => accept ? x.remove() : x.replaceWith(...x.childNodes));
    toast(`${ins.length + del.length} değişiklik ${accept ? 'kabul edildi' : 'reddedildi'}`); onChange();
  }

  async function wordCount() {
    const text = page.innerText.trim();
    const words = text ? text.split(/\s+/).length : 0;
    await modal('Sözcük sayısı', [], { ok: 'Kapat', text: `Sayfa: ${pageCount()} · Sözcük: ${words.toLocaleString('tr-TR')} · Karakter (boşluksuz): ${text.replace(/\s/g, '').length.toLocaleString('tr-TR')} · Karakter (boşluklu): ${text.length.toLocaleString('tr-TR')} · Paragraf: ${page.querySelectorAll('p,li,h1,h2,h3,h4').length}` });
  }
  // ----- Gerçek sayfa görünümü -----
  // İçeriğe dokunmadan (geri al yığını bozulmasın) ayrı bir stil katmanıyla sığmayan paragrafı sonraki sayfaya iter.
  const GAP = 28;
  let pages = 1, pagTimer = 0;
  const schedulePaginate = () => { clearTimeout(pagTimer); pagTimer = setTimeout(paginate, 200); };
  function paginate() {
    clearTimeout(pagTimer);
    const p = currentPageCss();
    const paged = data.view !== 'web' && !(data.page.cols > 1) && page.isConnected;
    paper.classList.toggle('paged', paged);
    pagStyle.textContent = '';
    if (!paged) { sheetsEl.innerHTML = ''; paper.style.minHeight = p.ph + 'px'; pages = Math.max(1, Math.ceil(paper.scrollHeight / p.ph)); pmarks.innerHTML = Array.from({ length: pages - 1 }, (_, i) => `<i style="top:${(i + 1) * p.ph}px"><span>Sayfa ${i + 2}</span></i>`).join(''); queueMicrotask(updateStatus); return; }
    pmarks.innerHTML = '';
    const H = p.ph, M = p.pmt, CH = H - 2 * M, base = page.offsetTop, rules = [];
    let pageTop = 0, limit = CH, force = false;
    const kids = [...page.children];
    kids.forEach((el, i) => {
      let top = el.offsetTop - base; const h = el.offsetHeight;
      let target = null;
      if (i > 0 && (force || (top + h > limit + 0.5 && top > pageTop + 0.5))) target = limit + 2 * M + GAP;
      else if (i > 0 && top < pageTop - 0.5) target = pageTop;
      if (target !== null) {
        const m0 = parseFloat(getComputedStyle(el).marginTop) || 0;
        let mt = target - top + m0;
        const sel = `.paper.paged .page > :nth-child(${i + 1})`;
        rules.push([sel, mt]); pagStyle.textContent = rules.map(([s, v]) => `${s}{margin-top:${v}px!important}`).join('');
        top = el.offsetTop - base;
        if (Math.abs(top - target) > 0.5) { mt += target - top; rules[rules.length - 1][1] = mt; pagStyle.textContent = rules.map(([s, v]) => `${s}{margin-top:${v}px!important}`).join(''); top = el.offsetTop - base; }
        if (target > pageTop) { pageTop = target; limit = target + CH; }
      }
      let bottom = top + h;
      while (bottom > limit + 0.5) { pageTop = limit + 2 * M + GAP; limit = pageTop + CH; } // sayfadan uzun blok
      force = el.classList.contains('pb');
    });
    pages = Math.round((limit - CH) / (H + GAP)) + 1;
    paper.style.minHeight = (pages * H + (pages - 1) * GAP) + 'px';
    const pos = data.page.numbers;
    queueMicrotask(updateStatus);
    sheetsEl.innerHTML = Array.from({ length: pages }, (_, i) => `<div class="sheet" style="top:${i * (H + GAP)}px;height:${H}px">${i > 0 && data.header ? `<div class="hf-c top" style="left:${p.pml}px;right:${p.pml}px;top:${Math.max(12, M / 2 - 10)}px">${esc(data.header)}</div>` : ''}${i < pages - 1 && data.footer ? `<div class="hf-c bot" style="left:${p.pml}px;right:${p.pml}px;bottom:${Math.max(12, M / 2 - 10)}px">${esc(data.footer)}</div>` : ''}${pos && pos !== 'none' ? `<div class="pnum ${pos}" style="--m:${p.pml}px;--v:${Math.max(12, M / 2 - 10)}px">${i + 1} / ${pages}</div>` : ''}</div>`).join('');
  }
  const pageCount = () => pages;
  page.addEventListener('load', e => { if (e.target.tagName === 'IMG') schedulePaginate(); }, true);

  // ----- Durum çubuğu -----
  function updateStatus() {
    const text = page.innerText.trim();
    const words = text ? text.split(/\s+/).length : 0;
    const n = pageCount();
    const changes = page.querySelectorAll('ins.trk,del.trk').length;
    status.innerHTML = `<span>Sayfa <b>${n}</b></span><span><b>${words.toLocaleString('tr-TR')}</b> sözcük</span><span>${text.replace(/\s/g, '').length.toLocaleString('tr-TR')} karakter</span>${data.comments.length ? `<span>💬 ${data.comments.length} yorum</span>` : ''}${changes ? `<span>✎ ${changes} değişiklik</span>` : ''}${data.track ? '<span style="color:#34d399">● İzleme açık</span>' : ''}<span>${data.page.size} ${data.page.orient === 'l' ? 'yatay' : 'dikey'}</span><span>Türkçe</span>`;
  }
  function updateToggles() {
    for (const [c, b] of Object.entries(toggles)) { try { b.classList.toggle('on', document.queryCommandState(c)); } catch {} }
    const block = (document.queryCommandValue('formatBlock') || 'p').toLowerCase();
    if ([...blockSel.options].some(o => o.value === block)) blockSel.value = block;
    const n = getSelection().anchorNode; const el = n?.nodeType === 3 ? n.parentElement : n;
    if (el && page.contains(el)) { const pt = Math.round(parseFloat(getComputedStyle(el).fontSize) * 0.75); if ([...sizeSel.options].some(o => +o.value === pt)) sizeSel.value = pt; }
  }
  let rafStatus = 0;
  function onChange() { cancelAnimationFrame(rafStatus); rafStatus = requestAnimationFrame(() => { renumberFootnotes(); updateStatus(); }); schedulePaginate(); ctx.changed(); }

  page.addEventListener('input', onChange);
  hdr.addEventListener('input', () => { data.header = hdr.textContent; applyPage(); ctx.changed(); });
  ftr.addEventListener('input', () => { data.footer = ftr.textContent; applyPage(); ctx.changed(); });
  page.addEventListener('click', e => {
    const li = e.target.closest('ul.checklist > li');
    if (li && e.target === li && e.offsetX < 24) { li.classList.toggle('done'); onChange(); }
    const a = e.target.closest('.toc a'); if (a) { e.preventDefault(); page.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' }); }
    const c = e.target.closest('span.cmt'); if (c) { cpanel.hidden = false; renderComments(); cpanel.querySelector(`[data-id="${c.dataset.c}"]`)?.classList.add('flash'); }
  });
  page.addEventListener('paste', e => {
    const img = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
    if (img) { e.preventDefault(); readAsDataURL(img.getAsFile()).then(src => cmd('insertImage', src)); }
  });
  const selHandler = () => {
    const sel = document.getSelection();
    if (sel.rangeCount && page.contains(sel.anchorNode)) { savedRange = sel.getRangeAt(0).cloneRange(); updateToggles(); }
  };
  document.addEventListener('selectionchange', selHandler);
  const keyHandler = e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); }
    if (mod && e.key === 'Enter' && page.contains(document.activeElement)) { e.preventDefault(); insertPageBreak(); }
    if (mod && e.key.toLowerCase() === 'k' && page.contains(getSelection().anchorNode) && !getSelection().isCollapsed) { e.preventDefault(); e.stopImmediatePropagation(); insertLink(); }
    if (e.key === 'Escape' && document.body.classList.contains('focus-mode')) document.body.classList.remove('focus-mode');
  };
  document.addEventListener('keydown', keyHandler, true);
  applyPage();
  document.fonts?.ready.then(() => page.isConnected && paginate());
  if (data.comments.length) { cpanel.hidden = false; renderComments(); }
  page.focus();

  // ----- Bul / değiştir -----
  let findBar;
  function openFind() {
    if (findBar) { findBar.querySelector('input').focus(); return; }
    findBar = document.createElement('div'); findBar.className = 'find-bar';
    findBar.innerHTML = `<input placeholder="Bul"><input placeholder="Değiştir"><label style="font-size:12px;color:var(--muted)"><input type="checkbox"> Büyük/küçük</label><button class="btn small">Sonraki</button><button class="btn small">Tümünü değiştir</button><span class="cnt"></span><button class="btn ghost small">✕</button>`;
    body.prepend(findBar);
    const [fi, ri, cs] = findBar.querySelectorAll('input');
    const [nextBtn, repBtn, closeBtn] = findBar.querySelectorAll('button');
    const cnt = findBar.querySelector('.cnt');
    const re = () => new RegExp(fi.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs.checked ? 'g' : 'gi');
    fi.oninput = () => { cnt.textContent = fi.value ? `${(page.innerText.match(re()) || []).length} sonuç` : ''; if (fi.value) { getSelection().collapse(page, 0); window.find?.(fi.value, cs.checked); } };
    const next = () => fi.value && (window.find?.(fi.value, cs.checked, false, true) || (getSelection().collapse(page, 0), window.find?.(fi.value, cs.checked)));
    fi.onkeydown = e => { if (e.key === 'Enter') next(); };
    nextBtn.onclick = next;
    repBtn.onclick = () => {
      if (!fi.value) return;
      const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT); let n = 0, node;
      while ((node = walker.nextNode())) { const r = node.nodeValue.replace(re(), () => (n++, ri.value)); if (r !== node.nodeValue) node.nodeValue = r; }
      toast(`${n} yer değiştirildi`); onChange(); fi.oninput();
    };
    closeBtn.onclick = () => { findBar.remove(); findBar = null; };
    fi.focus();
  }

  return {
    serialize: () => ({ ...data, html: htmlOut(), header: hdr.textContent, footer: ftr.textContent }),
    destroy() { document.removeEventListener('selectionchange', selHandler); document.removeEventListener('keydown', keyHandler, true); printStyle.remove(); pagStyle.remove(); clearTimeout(pagTimer); document.body.classList.remove('focus-mode'); },
  };
}
