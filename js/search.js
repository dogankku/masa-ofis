// Uygulama genelinde arama — belgeler, tablolar, sunumlar, notlar, görevler, yapışkan notlar,
// takvim, kişiler, şirket verisi, PDF'ler (içerik dahil) ve bağlı e-posta hesapları.
import { store, blobs, esc } from './store.js';

// Türkçe karakter duyarsız katlama (uzunluk korunur: eşleşme konumu asıl metinde de geçerli)
const MAP = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
export const fold = s => String(s || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, c => MAP[c]);
const htmlText = h => { const d = document.createElement('div'); d.innerHTML = h || ''; d.querySelectorAll('style,script').forEach(x => x.remove()); return d.textContent.replace(/\s+/g, ' ').trim(); };
const cache = new Map();
function textOf(f) {
  const c = cache.get(f.id); if (c && c.u === f.updated) return c.t;
  const x = f.content || {}; let t = '';
  if (f.type === 'doc') t = [x.header, htmlText(x.html), x.footer].filter(Boolean).join(' ');
  else if (f.type === 'sheet') t = (x.sheets || []).map(s => s.name + ' ' + Object.values(s.cells || {}).filter(v => !String(v).startsWith('=')).join(' ')).join(' ');
  else if (f.type === 'slides') t = (x.slides || []).map(s => s.els.map(e => htmlText(e.html)).join(' ') + ' ' + (s.notes || '')).join(' ');
  else if (f.type === 'note') t = htmlText(x.html);
  else if (f.type === 'task') t = [x.note, ...(x.steps || []).map(s => s.t)].filter(Boolean).join(' ');
  else if (f.type === 'sticky') t = htmlText(x.html);
  cache.set(f.id, { u: f.updated, t }); return t;
}
// Eşleşen yerin çevresinden vurgulu kısa alıntı
export function snippet(text, words, len = 90) {
  const ft = fold(text); let i = -1, w = '';
  for (const x of words) { const k = ft.indexOf(x); if (k >= 0 && (i < 0 || k < i)) { i = k; w = x; } }
  if (i < 0) return esc(text.slice(0, len)) + (text.length > len ? '…' : '');
  const a = Math.max(0, i - 35), b = Math.min(text.length, i + w.length + len - 35);
  return (a ? '…' : '') + esc(text.slice(a, i)) + '<mark>' + esc(text.slice(i, i + w.length)) + '</mark>' + esc(text.slice(i + w.length, b)) + (b < text.length ? '…' : '');
}
const hit = (s, words) => { const f = fold(s); return words.every(w => f.includes(w)); };

const TYPE = { doc: ['Belgeler', 'var(--c-doc)', 'B'], sheet: ['Tablolar', 'var(--c-sheet)', 'T'], slides: ['Sunumlar', 'var(--c-slides)', 'S'], note: ['Notlar', 'var(--c-notes)', '✎'], task: ['Görevler', 'var(--c-task)', '☑'], sticky: ['Yapışkan notlar', 'var(--c-sticky)', '🗒'] };

// open: { file(id), note(id), task(id), sticky(id), hash(h), mail(id, provider), pdf(id) }
export async function searchAll(q, open, onMore) {
  const words = fold(q).split(/\s+/).filter(Boolean); if (!words.length || q.trim().length < 2) return [];
  const out = [], all = await store.all();
  for (const f of all) {
    const T = TYPE[f.type]; if (!T) continue;
    const title = f.title || '', body = textOf(f), inTitle = hit(title, words), inBody = !inTitle && hit(title + ' ' + body, words);
    if (!inTitle && !inBody) continue;
    const run = f.type === 'note' ? () => open.note(f.id) : f.type === 'task' ? () => open.task(f.id) : f.type === 'sticky' ? () => open.sticky(f.id) : () => open.file(f.id, q);
    out.push({ g: T[0], c: T[1], l: T[2], t: f.type === 'sticky' ? (body.slice(0, 50) || 'Boş not') : (title || 'Başlıksız'), sub: inBody || f.type === 'sticky' ? snippet(body, words) : '', score: (inTitle ? 2 : 1) + f.updated / 1e15, run, html: true });
  }
  // Takvim ve kişiler (bu cihaz)
  const LS = k => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
  for (const e of LS('masa-ofis-events')) if (hit(`${e.title} ${e.location || ''}`, words)) out.push({ g: 'Takvim', c: 'var(--c-cal)', l: '📅', t: e.title, sub: new Date(e.start).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: e.allDay ? undefined : 'short' }), score: 1.5, run: () => open.hash('#takvim') });
  for (const p of LS('masa-ofis-contacts')) if (hit(`${p.name} ${p.email || ''} ${p.phone || ''} ${p.company || ''}`, words)) out.push({ g: 'Kişiler', c: 'var(--c-people)', l: '👤', t: p.name, sub: esc([p.email, p.phone, p.company].filter(Boolean).join(' · ')), score: 1.8, run: () => open.hash('#kisiler'), html: true });
  // Şirket paneli
  const co = all.find(f => f.type === 'company')?.content;
  if (co) {
    const C = (t, sub, h) => out.push({ g: 'Şirket', c: '#34d399', l: '🏛', t, sub, score: 1.2, run: () => open.hash(h), html: true });
    const money = v => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(v);
    co.people?.forEach(p => hit(`${p.name} ${p.role} ${p.dept} ${p.email}`, words) && C(p.name, esc(`${p.role || ''} · ${p.dept || ''}`), '#sirket/ekip'));
    co.invoices?.forEach(i => hit(`${i.no} ${i.customer} ${i.items.map(x => x.desc).join(' ')}`, words) && C(`Fatura ${i.no}`, esc(i.customer), '#sirket/faturalar'));
    co.txs?.filter(t => hit(`${t.desc} ${t.note || ''}`, words)).slice(0, 6).forEach(t => C(t.desc, esc(`${t.date} · ${money(t.amount)}`), '#sirket/banka'));
    co.meetings?.forEach(m => hit(`${m.title} ${m.agenda} ${m.decisions}`, words) && C(m.title, snippet(`${m.agenda} ${m.decisions}`, words), '#sirket/sirket'));
    co.docs?.forEach(d => hit(d.name, words) && C(d.name, esc(d.kind || 'Belge'), '#sirket/sirket'));
    co.filings?.forEach(f => hit(f.title, words) && C(f.title, esc('Son tarih ' + f.due), '#sirket/sirket'));
  }
  // PDF'ler: ad ve (önceden çıkarılmış) içerik
  const pdfs = LS('masa-ofis-pdfs'), needText = [];
  for (const p of pdfs) {
    const tx = await blobs.get('pdftext-' + p.id).catch(() => null);
    if (!tx || tx.u !== p.updated) needText.push(p);
    const body = tx?.t || '';
    if (hit(`${p.name} ${body}`, words)) out.push({ g: 'PDF', c: 'var(--c-pdf)', l: 'P', t: p.name, sub: body && !hit(p.name, words) ? snippet(body, words) : `${p.pages} sayfa`, score: 1.4, run: () => open.pdf(p.id), html: true });
  }
  out.sort((a, b) => b.score - a.score);
  // Arka planda: PDF metinlerini çıkar ve e-postalarda ara
  if (onMore) {
    (async () => {
      const more = [];
      for (const p of needText.slice(0, 5)) {
        const t = await pdfText(p.id).catch(() => '');
        await blobs.put('pdftext-' + p.id, { u: p.updated, t }).catch(() => {});
        if (t && hit(`${p.name} ${t}`, words) && !out.some(o => o.g === 'PDF' && o.t === p.name)) more.push({ g: 'PDF', c: 'var(--c-pdf)', l: 'P', t: p.name, sub: snippet(t, words), score: 1.4, run: () => open.pdf(p.id), html: true });
      }
      if (more.length) onMore(more);
    })();
    (async () => {
      try {
        const { connectedProviders } = await import('./mail-providers.js');
        for (const P of connectedProviders().filter(p => !p.expired?.())) {
          const r = await P.list('inbox', q.trim()).catch(() => null);
          const items = (r?.items || []).slice(0, 6).map(m => ({ g: `E-posta · ${P.name}`, c: 'var(--c-mail)', l: '✉', t: m.subject || '(konu yok)', sub: esc(`${m.from?.name || m.from?.address || ''} · ${new Date(m.date).toLocaleDateString('tr-TR')}`), score: 1, run: () => open.mail(m.id, P.id), html: true }));
          if (items.length) onMore(items);
        }
      } catch {}
    })();
  }
  return out.slice(0, 60);
}

async function pdfText(id) {
  const w = await blobs.get('pdfwork-' + id); if (!w) return '';
  const { loadScript } = await import('./store.js');
  const BASE = new URL('../', import.meta.url).href;
  if (!window.pdfjsLib) { await loadScript(BASE + 'vendor/pdf.min.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'vendor/pdf.worker.min.js'; }
  let text = '';
  for (const sid of w.sources || []) {
    const bytes = await blobs.get('pdfsrc-' + sid); if (!bytes) continue;
    const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
    for (let i = 1; i <= Math.min(doc.numPages, 60); i++) { const tc = await (await doc.getPage(i)).getTextContent(); text += tc.items.map(x => x.str).join(' ') + '\n'; }
    doc.destroy?.();
  }
  // Düzenlemede eklenen metinler
  for (const a of w.anns || []) if (a.text) text += ' ' + a.text;
  return text.replace(/\s+/g, ' ').trim().slice(0, 200000);
}
