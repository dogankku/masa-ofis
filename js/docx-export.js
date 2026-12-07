// Masa Ofis belgesini gerçek Word (.docx) dosyasına çevirir (docx kütüphanesi, yerel)
import { loadScript, LIBS } from './store.js';

const SIZES = { A4: [794, 1123], Letter: [816, 1056], A5: [559, 794], Legal: [816, 1344] };
const MARGINS = { normal: [96, 96], dar: [48, 48], orta: [96, 72], genis: [96, 192] };
const TW = px => Math.round(px * 15); // 1 px = 15 twip

const toHex = c => {
  if (!c) return undefined;
  if (c.startsWith('#')) return c.slice(1, 7).toUpperCase();
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c);
  if (!m || m[4] === '0') return undefined;
  return [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, '0')).join('').toUpperCase();
};
const ptOf = fs => { if (!fs) return; const n = parseFloat(fs); if (!n) return; return Math.round((fs.endsWith('px') ? n * .75 : n) * 2); };

async function imageData(src) {
  try {
    const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
    const img = new Image(); await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = src; });
    const type = /image\/jpe?g/.test(src) ? 'jpg' : /image\/gif/.test(src) ? 'gif' : /image\/bmp/.test(src) ? 'bmp' : 'png';
    return { bytes, w: img.naturalWidth, h: img.naturalHeight, type };
  } catch { return null; }
}

export async function exportDocx(data, html, title) {
  await loadScript(LIBS.docx);
  const D = window.docx;
  const page = data.page || {};
  let [pw, ph] = SIZES[page.size] || SIZES.A4; if (page.orient === 'l') [pw, ph] = [ph, pw];
  const [mt, ml] = MARGINS[page.margin] || MARGINS.normal;
  const contentW = (pw - 2 * ml) * 0.75; // pt

  const root = document.createElement('div'); root.innerHTML = html;
  // Dipnotlar
  const footnotes = {}; const fnIds = new Map(); let fnN = 1;
  root.querySelectorAll('sup.fn').forEach(s => { const li = root.querySelector('#fn-' + CSS.escape(s.dataset.fn)); fnIds.set(s.dataset.fn, fnN); footnotes[fnN] = { children: [new D.Paragraph(li?.textContent || '')] }; fnN++; });
  root.querySelectorAll('ol.footnotes, hr.fn-sep').forEach(n => n.remove());
  // Yorumlar
  const comments = []; const cIds = new Map();
  for (const c of data.comments || []) { const id = comments.length; cIds.set(c.id, id); comments.push({ id, author: 'Masa Ofis', initials: 'MO', date: new Date(c.date), children: [new D.Paragraph(c.text)] }); }
  const openedComments = new Set(), lastSpan = new Map();
  root.querySelectorAll('span.cmt').forEach(s => lastSpan.set(s.dataset.c, s));
  let revId = 1;

  // ----- Satır içi -----
  async function inlines(node, fmt = {}, out = []) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        const text = n.nodeValue.replace(/\s+/g, ' ');
        if (!text) continue;
        const opts = { text, bold: fmt.b, italics: fmt.i, underline: fmt.u ? {} : undefined, strike: fmt.s, superScript: fmt.sup, subScript: fmt.sub, color: fmt.color, size: fmt.size, font: fmt.font, shading: fmt.bg ? { type: D.ShadingType.CLEAR, fill: fmt.bg, color: 'auto' } : undefined };
        if (fmt.ins) out.push(new D.InsertedTextRun({ ...opts, id: revId++, author: 'Masa Ofis', date: new Date().toISOString() }));
        else if (fmt.del) out.push(new D.DeletedTextRun({ ...opts, id: revId++, author: 'Masa Ofis', date: new Date().toISOString() }));
        else if (fmt.link) out.push(new D.ExternalHyperlink({ link: fmt.link, children: [new D.TextRun({ ...opts, style: 'Hyperlink' })] }));
        else out.push(new D.TextRun(opts));
        continue;
      }
      if (n.nodeType !== 1) continue;
      const t = n.tagName, st = n.style, f = { ...fmt };
      if (t === 'BR') { out.push(new D.TextRun({ text: '', break: 1 })); continue; }
      if (t === 'IMG') { const im = await imageData(n.src); if (im) { const w = Math.min(contentW / 0.75, n.width || im.w); out.push(new D.ImageRun({ type: im.type, data: im.bytes, transformation: { width: w, height: Math.round(w * im.h / im.w) } })); } continue; }
      if (t === 'SUP' && n.classList.contains('fn')) { const id = fnIds.get(n.dataset.fn); if (id) out.push(new D.FootnoteReferenceRun(id)); continue; }
      if (/^(B|STRONG)$/.test(t) || +st.fontWeight >= 600 || st.fontWeight === 'bold') f.b = true;
      if (/^(I|EM)$/.test(t) || st.fontStyle === 'italic') f.i = true;
      if (t === 'U' || st.textDecoration.includes('underline') || st.textDecorationLine?.includes('underline')) f.u = true;
      if (/^(S|STRIKE)$/.test(t) || st.textDecoration.includes('line-through')) f.s = true;
      if (t === 'SUP') f.sup = true; if (t === 'SUB') f.sub = true;
      if (t === 'A' && n.getAttribute('href')?.match(/^(https?:|mailto:)/)) f.link = n.href;
      if (t === 'FONT' && n.color) f.color = toHex(n.color);
      if (st.color) f.color = toHex(st.color) || f.color;
      if (st.backgroundColor) f.bg = toHex(st.backgroundColor) || f.bg;
      if (st.fontSize) f.size = ptOf(st.fontSize) || f.size;
      if (st.fontFamily) f.font = st.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      if (t === 'INS' && n.classList.contains('trk')) f.ins = true;
      if (t === 'DEL' && n.classList.contains('trk')) f.del = true;
      if (t === 'SPAN' && n.classList.contains('cmt') && cIds.has(n.dataset.c)) {
        const id = cIds.get(n.dataset.c);
        if (!openedComments.has(id)) { openedComments.add(id); out.push(new D.CommentRangeStart(id)); }
        await inlines(n, f, out);
        if (lastSpan.get(n.dataset.c) === n) { out.push(new D.CommentRangeEnd(id)); out.push(new D.TextRun({ children: [new D.CommentReference(id)] })); }
        continue;
      }
      await inlines(n, f, out);
    }
    return out;
  }
  const align = el => ({ center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, justify: D.AlignmentType.JUSTIFIED })[el.style?.textAlign] ;
  const spacing = el => { const lh = parseFloat(el.style?.lineHeight); const mb = el.style?.marginBottom; return { line: lh ? Math.round(lh * 240) : undefined, after: mb ? Math.round(parseFloat(mb) * (mb.endsWith('pt') ? 20 : 15)) : undefined }; };

  // ----- Bloklar -----
  const HEAD = { H1: D.HeadingLevel.HEADING_1, H2: D.HeadingLevel.HEADING_2, H3: D.HeadingLevel.HEADING_3, H4: D.HeadingLevel.HEADING_4 };
  async function blocks(node, out = [], list = null) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push(new D.Paragraph({ children: await inlines({ childNodes: [n] }) })); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if (HEAD[t]) out.push(new D.Paragraph({ heading: HEAD[t], alignment: align(n), children: await inlines(n) }));
      else if (t === 'P' || (t === 'DIV' && !n.className)) {
        if (n.querySelector('p,h1,h2,h3,h4,ul,ol,table,div')) await blocks(n, out, list);
        else out.push(new D.Paragraph({ alignment: align(n), spacing: spacing(n), children: await inlines(n) }));
      }
      else if (t === 'BLOCKQUOTE') out.push(new D.Paragraph({ style: 'Quote', indent: { left: 720 }, children: await inlines(n, { i: true }) }));
      else if (t === 'PRE') n.textContent.split('\n').forEach(line => out.push(new D.Paragraph({ children: [new D.TextRun({ text: line, font: 'Consolas', size: 19 })], shading: { type: D.ShadingType.CLEAR, fill: 'F4F5F7', color: 'auto' } })));
      else if (t === 'UL' || t === 'OL') {
        const level = list ? list.level + 1 : 0;
        const check = n.classList.contains('checklist') || n.classList.contains('todo');
        for (const li of n.children) {
          const nested = [...li.children].filter(c => c.tagName === 'UL' || c.tagName === 'OL');
          const clone = li.cloneNode(true); clone.querySelectorAll(':scope > ul, :scope > ol').forEach(x => x.remove());
          const runs = await inlines(clone);
          if (check) runs.unshift(new D.TextRun({ text: li.classList.contains('done') ? '☑ ' : '☐ ' }));
          out.push(new D.Paragraph(t === 'OL' ? { numbering: { reference: 'masa-num', level: Math.min(level, 8) }, children: runs } : check ? { indent: { left: 360 + level * 360 }, children: runs } : { bullet: { level: Math.min(level, 8) }, children: runs }));
          for (const sub of nested) await blocks({ childNodes: [sub] }, out, { level });
        }
      }
      else if (t === 'TABLE') {
        const rows = [];
        for (const tr of n.querySelectorAll('tr')) {
          const cells = [];
          for (const td of tr.cells) {
            const isTh = td.tagName === 'TH';
            const paras = [];
            if (td.querySelector('p,ul,ol')) await blocks(td, paras); else paras.push(new D.Paragraph({ children: await inlines(td, isTh ? { b: true } : {}) }));
            cells.push(new D.TableCell({ children: paras.length ? paras : [new D.Paragraph('')], shading: isTh ? { type: D.ShadingType.CLEAR, fill: 'EEF2F8', color: 'auto' } : undefined, columnSpan: td.colSpan > 1 ? td.colSpan : undefined, rowSpan: td.rowSpan > 1 ? td.rowSpan : undefined }));
          }
          rows.push(new D.TableRow({ children: cells, tableHeader: !!tr.querySelector('th') }));
        }
        if (rows.length) out.push(new D.Table({ rows, width: { size: 100, type: D.WidthType.PERCENTAGE } }), new D.Paragraph(''));
      }
      else if (t === 'IMG') out.push(new D.Paragraph({ children: await inlines({ childNodes: [n] }) }));
      else if (t === 'HR') out.push(new D.Paragraph({ border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: '999999', space: 1 } }, children: [] }));
      else if (n.classList.contains('pb')) out.push(new D.Paragraph({ children: [new D.PageBreak()] }));
      else if (n.classList.contains('toc')) out.push(new D.TableOfContents('İçindekiler', { hyperlink: true, headingStyleRange: '1-3' }));
      else if (n.classList.contains('textbox')) out.push(new D.Paragraph({ border: ['top', 'bottom', 'left', 'right'].reduce((o, k) => (o[k] = { style: D.BorderStyle.SINGLE, size: 8, color: '4A5568', space: 6 }, o), {}), children: await inlines(n) }));
      else await blocks(n, out, list);
    }
    return out;
  }
  const children = await blocks(root);

  // Üst / alt bilgi + sayfa numarası
  const num = () => [new D.TextRun({ children: [D.PageNumber.CURRENT] }), new D.TextRun(' / '), new D.TextRun({ children: [D.PageNumber.TOTAL_PAGES] })];
  const pos = page.numbers || 'none';
  const hfPara = (text, numbersHere, alignment) => new D.Paragraph({ alignment, children: [...(text ? [new D.TextRun({ text, color: '666666', size: 18 })] : []), ...(numbersHere ? [...(text ? [new D.TextRun('    ')] : []), ...num()] : [])] });
  const header = data.header || pos === 'top-right' ? new D.Header({ children: [hfPara(data.header, pos === 'top-right', pos === 'top-right' ? D.AlignmentType.RIGHT : D.AlignmentType.CENTER)] }) : undefined;
  const footer = data.footer || pos.startsWith('bottom') ? new D.Footer({ children: [hfPara(data.footer, pos.startsWith('bottom'), pos === 'bottom-right' ? D.AlignmentType.RIGHT : D.AlignmentType.CENTER)] }) : undefined;

  const doc = new D.Document({
    creator: 'Masa Ofis', title, features: { updateFields: !!root.querySelector('.toc'), trackRevisions: !!data.track },
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } }, paragraphStyles: [{ id: 'Quote', name: 'Quote', basedOn: 'Normal', run: { italics: true, color: '555555' } }] },
    numbering: { config: [{ reference: 'masa-num', levels: Array.from({ length: 9 }, (_, i) => ({ level: i, format: [D.LevelFormat.DECIMAL, D.LevelFormat.LOWER_LETTER, D.LevelFormat.LOWER_ROMAN][i % 3], text: `%${i + 1}.`, alignment: D.AlignmentType.START, style: { paragraph: { indent: { left: 720 + i * 360, hanging: 360 } } } })) }] },
    footnotes, comments: comments.length ? { children: comments } : undefined,
    sections: [{
      properties: {
        page: { size: { width: TW(page.orient === 'l' ? ph : pw), height: TW(page.orient === 'l' ? pw : ph), orientation: page.orient === 'l' ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: { top: TW(mt), bottom: TW(mt), left: TW(ml), right: TW(ml) } },
        column: page.cols > 1 ? { count: page.cols, space: 420 } : undefined,
      },
      headers: header ? { default: header } : undefined, footers: footer ? { default: footer } : undefined,
      children: children.length ? children : [new D.Paragraph('')],
    }],
  });
  return D.Packer.toBlob(doc);
}
