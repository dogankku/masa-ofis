// Kelime işlemci modülü
import { button, sep, select, color, fileButton, action } from './ui.js';
import { download, readAsDataURL, toast, esc } from './store.js';

export function Writer(ctx) {
  const { toolbar: tb, body, actions, status, file } = ctx;
  body.innerHTML = `<div class="page-wrap"><div class="page" contenteditable="true" spellcheck="true"></div></div>`;
  const page = body.querySelector('.page');
  page.innerHTML = file.content?.html || '<h1>Başlık</h1><p>Yazmaya başlayın…</p>';
  document.execCommand('styleWithCSS', false, true);

  let savedRange = null;
  const cmd = (c, v = null) => {
    page.focus();
    if (savedRange) { const sel = getSelection(); sel.removeAllRanges(); sel.addRange(savedRange); }
    document.execCommand(c, false, v); onChange();
  };
  const toggles = {};

  button(tb, '↶', 'Geri al (Ctrl+Z)', () => cmd('undo'));
  button(tb, '↷', 'Yinele (Ctrl+Y)', () => cmd('redo'));
  sep(tb);
  const blockSel = select(tb, 'Paragraf stili', [['p', 'Normal metin'], ['h1', 'Başlık 1'], ['h2', 'Başlık 2'], ['h3', 'Başlık 3'], ['blockquote', 'Alıntı'], ['pre', 'Kod']], v => cmd('formatBlock', v));
  select(tb, 'Yazı tipi', [['Calibri, Carlito, sans-serif', 'Calibri'], ['Arial, sans-serif', 'Arial'], ['Georgia, serif', 'Georgia'], ['"Times New Roman", serif', 'Times New Roman'], ['Consolas, monospace', 'Consolas']], v => cmd('fontName', v));
  select(tb, 'Yazı boyutu', [['3', '11'], ['1', '8'], ['2', '10'], ['4', '14'], ['5', '18'], ['6', '24'], ['7', '36']], v => cmd('fontSize', v));
  sep(tb);
  toggles.bold = button(tb, '<b>K</b>', 'Kalın (Ctrl+B)', () => cmd('bold'));
  toggles.italic = button(tb, '<i>İ</i>', 'İtalik (Ctrl+I)', () => cmd('italic'));
  toggles.underline = button(tb, '<u>A</u>', 'Altı çizili (Ctrl+U)', () => cmd('underline'));
  toggles.strikeThrough = button(tb, '<s>Ü</s>', 'Üstü çizili', () => cmd('strikeThrough'));
  color(tb, 'Yazı rengi', '#c62828', v => cmd('foreColor', v), 'A');
  color(tb, 'Vurgu rengi', '#fff176', v => cmd('hiliteColor', v), '🖍');
  sep(tb);
  toggles.justifyLeft = button(tb, '⯇', 'Sola hizala', () => cmd('justifyLeft'));
  toggles.justifyCenter = button(tb, '≡', 'Ortala', () => cmd('justifyCenter'));
  toggles.justifyRight = button(tb, '⯈', 'Sağa hizala', () => cmd('justifyRight'));
  toggles.justifyFull = button(tb, '☰', 'İki yana yasla', () => cmd('justifyFull'));
  sep(tb);
  toggles.insertUnorderedList = button(tb, '•', 'Madde işaretli liste', () => cmd('insertUnorderedList'));
  toggles.insertOrderedList = button(tb, '1.', 'Numaralı liste', () => cmd('insertOrderedList'));
  button(tb, '⇥', 'Girinti artır', () => cmd('indent'));
  button(tb, '⇤', 'Girinti azalt', () => cmd('outdent'));
  sep(tb);
  button(tb, '🔗', 'Bağlantı ekle', () => { const u = prompt('Bağlantı adresi:', 'https://'); if (u) cmd('createLink', u); });
  fileButton(tb, '🖼', 'Resim ekle', 'image/*', async f => cmd('insertImage', await readAsDataURL(f)));
  button(tb, '▦', 'Tablo ekle', () => {
    const spec = prompt('Tablo boyutu (satır x sütun):', '3x3'); if (!spec) return;
    const [r, c] = spec.toLowerCase().split('x').map(n => Math.min(50, Math.max(1, parseInt(n) || 1)));
    const row = '<tr>' + '<td><br></td>'.repeat(c) + '</tr>';
    cmd('insertHTML', `<table><tbody>${row.repeat(r)}</tbody></table><p><br></p>`);
  });
  button(tb, '―', 'Yatay çizgi', () => cmd('insertHorizontalRule'));
  button(tb, 'T̸', 'Biçimlendirmeyi temizle', () => cmd('removeFormat'));
  sep(tb);
  button(tb, '🔍', 'Bul ve değiştir (Ctrl+F)', () => openFind());

  // Dışa aktarma
  action(actions, 'Word (.doc)', () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(ctx.title())}</title></head><body>${page.innerHTML}</body></html>`;
    download(ctx.title() + '.doc', new Blob(['﻿' + html], { type: 'application/msword' }));
  });
  action(actions, 'HTML', () => download(ctx.title() + '.html', new Blob([`<!DOCTYPE html><meta charset="utf-8"><title>${esc(ctx.title())}</title>${page.innerHTML}`], { type: 'text/html' })));
  action(actions, 'PDF / Yazdır', () => window.print(), true);

  // Durum çubuğu ve araç çubuğu durumu
  function updateStatus() {
    const text = page.innerText.trim();
    const words = text ? text.split(/\s+/).length : 0;
    status.innerHTML = `<span>${words} sözcük</span><span>${text.replace(/\s/g, '').length} karakter</span><span>~${Math.max(1, Math.ceil(words / 200))} dk okuma</span>`;
  }
  function updateToggles() {
    for (const [c, b] of Object.entries(toggles)) b.classList.toggle('on', document.queryCommandState(c));
    const block = (document.queryCommandValue('formatBlock') || 'p').toLowerCase();
    if ([...blockSel.options].some(o => o.value === block)) blockSel.value = block;
  }
  function onChange() { updateStatus(); ctx.changed(); }

  page.addEventListener('input', onChange);
  page.addEventListener('paste', e => {
    // Yalnızca resim yapıştırmalarını özel işle
    const img = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
    if (img) { e.preventDefault(); readAsDataURL(img.getAsFile()).then(src => cmd('insertImage', src)); }
  });
  const selHandler = () => {
    const sel = document.getSelection();
    if (sel.rangeCount && page.contains(sel.anchorNode)) { savedRange = sel.getRangeAt(0).cloneRange(); updateToggles(); }
  };
  document.addEventListener('selectionchange', selHandler);
  const keyHandler = e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); openFind(); }
  };
  document.addEventListener('keydown', keyHandler);
  updateStatus();
  page.focus();

  // Bul / değiştir
  let findBar;
  function openFind() {
    if (findBar) { findBar.querySelector('input').focus(); return; }
    findBar = document.createElement('div'); findBar.className = 'find-bar';
    findBar.innerHTML = `<input placeholder="Bul"><input placeholder="Değiştir"><button class="btn">Tümünü değiştir</button><span class="cnt"></span><button class="btn ghost">✕</button>`;
    body.prepend(findBar);
    const [fi, ri] = findBar.querySelectorAll('input');
    const [repBtn, closeBtn] = findBar.querySelectorAll('button');
    const cnt = findBar.querySelector('.cnt');
    fi.oninput = () => {
      const q = fi.value;
      cnt.textContent = q ? `${(page.innerText.match(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')) || []).length} sonuç` : '';
      if (q) { getSelection().collapse(page, 0); window.find?.(q); }
    };
    fi.onkeydown = e => { if (e.key === 'Enter') window.find?.(fi.value); };
    repBtn.onclick = () => {
      const q = fi.value; if (!q) return;
      const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      let n = 0, node;
      while ((node = walker.nextNode())) {
        const r = node.nodeValue.replace(re, () => (n++, ri.value));
        if (r !== node.nodeValue) node.nodeValue = r;
      }
      toast(`${n} yer değiştirildi`); onChange(); fi.oninput();
    };
    closeBtn.onclick = () => { findBar.remove(); findBar = null; };
    fi.focus();
  }

  return {
    serialize: () => ({ html: page.innerHTML }),
    destroy() { document.removeEventListener('selectionchange', selHandler); document.removeEventListener('keydown', keyHandler); },
  };
}
