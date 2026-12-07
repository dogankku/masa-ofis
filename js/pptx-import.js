// PowerPoint (.pptx) dosyasını Masa Ofis sunumuna çevirir (JSZip, yerel)
import { loadScript, LIBS, uid, esc } from './store.js';

const EMU = 9525; // 1 px
const NS = { a: 'http://schemas.openxmlformats.org/drawingml/2006/main', p: 'http://schemas.openxmlformats.org/presentationml/2006/main', r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships' };
const q = (el, ns, tag) => el ? [...el.getElementsByTagNameNS(NS[ns], tag)] : [];
const q1 = (el, ns, tag) => q(el, ns, tag)[0] || null;
const kids = (el, ns, tag) => el ? [...el.children].filter(c => c.namespaceURI === NS[ns] && c.localName === tag) : [];
const kid = (el, ns, tag) => kids(el, ns, tag)[0] || null;
const parse = s => new DOMParser().parseFromString(s, 'application/xml');
const dir = p => p.slice(0, p.lastIndexOf('/') + 1);
const resolve = (base, target) => { const parts = (dir(base) + target).split('/'); const out = []; for (const x of parts) { if (x === '..') out.pop(); else if (x !== '.') out.push(x); } return out.join('/'); };
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp', emf: '', wmf: '', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };

export async function importPptx(file) {
  await loadScript(LIBS.jszip);
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const read = async p => { const f = zip.file(p); return f ? f.async('string') : null; };
  const rels = async p => { const x = await read(dir(p) + '_rels/' + p.slice(p.lastIndexOf('/') + 1) + '.rels'); const m = {}; if (x) for (const r of parse(x).getElementsByTagName('Relationship')) m[r.getAttribute('Id')] = { target: r.getAttribute('TargetMode') === 'External' ? r.getAttribute('Target') : resolve(p, r.getAttribute('Target')), type: r.getAttribute('Type'), external: r.getAttribute('TargetMode') === 'External' }; return m; };

  const presPath = 'ppt/presentation.xml';
  const pres = parse(await read(presPath)); const presRels = await rels(presPath);
  const sz = q1(pres, 'p', 'sldSz');
  const cx = +sz.getAttribute('cx') / EMU, cy = +sz.getAttribute('cy') / EMU;
  const S = Math.min(960 / cx, 540 / cy), OX = (960 - cx * S) / 2, OY = (540 - cy * S) / 2;

  // Tema renkleri
  let scheme = {};
  const themeRel = Object.values(presRels).find(r => r.type.endsWith('/theme'));
  if (themeRel) { const th = parse(await read(themeRel.target)); const cs = q1(th, 'a', 'clrScheme'); if (cs) for (const c of cs.children) { const v = c.firstElementChild; scheme[c.localName] = v?.localName === 'sysClr' ? (v.getAttribute('lastClr') || (v.getAttribute('val') === 'window' ? 'FFFFFF' : '000000')) : v?.getAttribute('val'); } }
  scheme.tx1 = scheme.dk1; scheme.bg1 = scheme.lt1; scheme.tx2 = scheme.dk2; scheme.bg2 = scheme.lt2;
  const colorOf = el => {
    if (!el) return null;
    const s = kid(el, 'a', 'srgbClr'); if (s) return '#' + s.getAttribute('val');
    const sc = kid(el, 'a', 'schemeClr'); if (sc && scheme[sc.getAttribute('val')]) return '#' + scheme[sc.getAttribute('val')];
    const sys = kid(el, 'a', 'sysClr'); if (sys) return '#' + (sys.getAttribute('lastClr') || '000000');
    return null;
  };
  const media = async (path) => { const f = zip.file(path); if (!f) return null; const ext = path.split('.').pop().toLowerCase(); if (!MIME[ext]) return null; return `data:${MIME[ext]};base64,` + await f.async('base64'); };

  const ids = q(q1(pres, 'p', 'sldIdLst'), 'p', 'sldId').map(e => e.getAttributeNS(NS.r, 'id'));
  const slides = [];
  for (const rid of ids) {
    const path = presRels[rid]?.target; if (!path) continue;
    const doc = parse(await read(path)); const srels = await rels(path);
    const layoutPath = Object.values(srels).find(r => r.type.endsWith('/slideLayout'))?.target;
    const layout = layoutPath ? parse(await read(layoutPath)) : null;
    const lrels = layoutPath ? await rels(layoutPath) : {};
    const masterPath = Object.values(lrels).find(r => r.type.endsWith('/slideMaster'))?.target;
    const master = masterPath ? parse(await read(masterPath)) : null;

    // Yer tutucu konumlarını düzen / ana slayttan devral
    const phOf = sp => { const ph = q1(kid(sp, 'p', 'nvSpPr') || kid(sp, 'p', 'nvPicPr'), 'p', 'ph'); return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') } : null; };
    const findPh = (d, ph) => d && q(d, 'p', 'sp').find(s => { const o = phOf(s); return o && ((ph.idx && o.idx === ph.idx) || o.type === ph.type || (ph.type === 'ctrTitle' && o.type === 'title') || (ph.type === 'subTitle' && o.type === 'body')); });
    const xfrmOf = (sp, ph) => { let x = q1(kid(sp, 'p', 'spPr'), 'a', 'xfrm'); if (!x && ph) x = q1(kid(findPh(layout, ph), 'p', 'spPr'), 'a', 'xfrm') || q1(kid(findPh(master, ph), 'p', 'spPr'), 'a', 'xfrm'); return x; };
    const box = x => { const off = kid(x, 'a', 'off'), ext = kid(x, 'a', 'ext'); return { x: Math.round(OX + +off.getAttribute('x') / EMU * S), y: Math.round(OY + +off.getAttribute('y') / EMU * S), w: Math.max(4, Math.round(+ext.getAttribute('cx') / EMU * S)), h: Math.max(4, Math.round(+ext.getAttribute('cy') / EMU * S)), rot: (+x.getAttribute('rot') || 0) / 60000 }; };

    // Arka plan
    const bgOf = d => { const bg = d && q1(d, 'p', 'bg'); if (!bg) return null; const pr = kid(bg, 'p', 'bgPr'); if (pr) { const sf = kid(pr, 'a', 'solidFill'); if (sf) return colorOf(sf); const gf = kid(pr, 'a', 'gradFill'); if (gf) { const stops = q(gf, 'a', 'gs').map(gs => colorOf(gs)).filter(Boolean); if (stops.length > 1) return `linear-gradient(135deg,${stops.join(',')})`; } } const ref = kid(bg, 'p', 'bgRef'); return ref ? colorOf(ref) : null; };
    const slide = { id: uid(), bg: bgOf(doc) || bgOf(layout) || bgOf(master) || '#ffffff', trans: 'none', notes: '', els: [] };

    const defaultSize = ph => ph?.type === 'title' || ph?.type === 'ctrTitle' ? 40 : 22;
    const textEl = (sp, ph, b) => {
      const body = kid(sp, 'p', 'txBody'); if (!body) return null;
      const paras = kids(body, 'a', 'p');
      let maxSize = 0, color = null, bold = false, align = 'left';
      const lines = paras.map(p => {
        const ppr = kid(p, 'a', 'pPr');
        const algn = ppr?.getAttribute('algn'); if (algn === 'ctr') align = 'center'; else if (algn === 'r') align = 'right';
        const bullet = ppr && (kid(ppr, 'a', 'buChar') || kid(ppr, 'a', 'buAutoNum')) && !kid(ppr, 'a', 'buNone');
        const runs = [...p.children].filter(c => c.localName === 'r' || c.localName === 'br' || c.localName === 'fld').map(r => {
          if (r.localName === 'br') return '<br>';
          const rpr = kid(r, 'a', 'rPr'); const t = esc(kid(r, 'a', 't')?.textContent || '');
          const sz = +rpr?.getAttribute('sz') / 100; if (sz) maxSize = Math.max(maxSize, sz);
          const c = colorOf(kid(rpr, 'a', 'solidFill')); if (c && !color) color = c;
          let h = t; if (rpr?.getAttribute('b') === '1') { h = `<b>${h}</b>`; bold = true; } if (rpr?.getAttribute('i') === '1') h = `<i>${h}</i>`; if (rpr?.getAttribute('u') && rpr.getAttribute('u') !== 'none') h = `<u>${h}</u>`;
          if (c) h = `<span style="color:${c}">${h}</span>`;
          return h;
        }).join('');
        return { html: runs, bullet: bullet || (ph && (ph.type === 'body' || ph.type === 'obj') && !!runs && ph.type !== 'subTitle') };
      }).filter(l => l.html !== '' || true);
      const text = lines.map(l => l.html).join('').replace(/<[^>]+>/g, '').trim(); if (!text) return null;
      let html = '', inList = false;
      for (const l of lines) { if (l.bullet && l.html) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${l.html}</li>`; } else { if (inList) { html += '</ul>'; inList = false; } html += l.html ? `<div>${l.html}</div>` : '<div><br></div>'; } }
      if (inList) html += '</ul>';
      const ptSize = maxSize || defaultSize(ph);
      return { id: uid(), type: 'text', ...b, html, size: Math.round(ptSize * 96 / 72 * S), color: color || '#' + (scheme.dk1 || '111111'), bold: (ph?.type === 'title' || ph?.type === 'ctrTitle') && !bold ? true : false, align };
    };

    for (const node of q1(doc, 'p', 'spTree')?.children || []) {
      const kind = node.localName;
      try {
        if (kind === 'sp') {
          const ph = phOf(node); const x = xfrmOf(node, ph); if (!x) continue;
          const b = box(x);
          const spPr = kid(node, 'p', 'spPr');
          const fill = colorOf(kid(spPr, 'a', 'solidFill'));
          const geom = q1(spPr, 'a', 'prstGeom')?.getAttribute('prst');
          const shapeMap = { rect: 'rect', roundRect: 'round', ellipse: 'ellipse', triangle: 'triangle', rightArrow: 'arrow', star5: 'star', diamond: 'diamond', line: 'line' };
          if (fill && geom && shapeMap[geom]) slide.els.push({ id: uid(), type: 'shape', shape: shapeMap[geom], ...b, fill });
          const t = textEl(node, ph, b); if (t) slide.els.push(t);
        } else if (kind === 'cxnSp') {
          const x = q1(kid(node, 'p', 'spPr'), 'a', 'xfrm'); if (!x) continue; const b = box(x);
          const c = colorOf(kid(q1(node, 'a', 'ln'), 'a', 'solidFill')) || '#888888';
          slide.els.push({ id: uid(), type: 'shape', shape: 'line', ...b, h: Math.max(b.h, 12), fill: c, stroke: 3 });
        } else if (kind === 'pic') {
          const ph = phOf(node); const x = xfrmOf(node, ph); if (!x) continue;
          const vid = q1(node, 'a', 'videoFile'); const vrid = vid?.getAttributeNS(NS.r, 'link');
          const rid = q1(node, 'a', 'blip')?.getAttributeNS(NS.r, 'embed');
          if (vrid && srels[vrid]) { const r = srels[vrid]; const src = r.external ? r.target : await media(r.target); if (src) { slide.els.push({ id: uid(), type: 'video', ...box(x), src }); continue; } }
          const src = rid && srels[rid] ? await media(srels[rid].target) : null;
          if (src) slide.els.push({ id: uid(), type: 'image', ...box(x), src });
        } else if (kind === 'graphicFrame') {
          const tbl = q1(node, 'a', 'tbl'); const x = kid(node, 'p', 'xfrm'); if (!tbl || !x) continue;
          const rows = q(tbl, 'a', 'tr').map(tr => q(tr, 'a', 'tc').map(tc => esc(q(tc, 'a', 't').map(t => t.textContent).join(' '))));
          const html = `<table><thead><tr>${(rows[0] || []).map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
          slide.els.push({ id: uid(), type: 'table', ...box(x), html, size: Math.round(16 * S * 1.3), color: '#' + (scheme.dk1 || '111111') });
        }
      } catch (e) { console.warn('PPTX öğesi atlandı', e); }
    }
    // Konuşmacı notları
    const notesPath = Object.values(srels).find(r => r.type.endsWith('/notesSlide'))?.target;
    if (notesPath) { const nd = parse(await read(notesPath)); const body = q(nd, 'p', 'sp').find(sp => phOf(sp)?.type === 'body'); slide.notes = body ? q(body, 'a', 'p').map(p => q(p, 'a', 't').map(t => t.textContent).join('')).join('\n').trim() : ''; }
    slides.push(slide);
  }
  if (!slides.length) throw new Error('Sunumda slayt bulunamadı');
  return { theme: 'klasik', slides };
}
