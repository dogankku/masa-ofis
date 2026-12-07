// Posta modülü — Outlook / Hotmail / Microsoft 365 (Microsoft Graph)
import { graph, isConnected, connect, disconnect, me, clientId, setClientId, redirectUri, onMs } from './ms.js';
import { esc, toast, download, store } from './store.js';

const $ = id => document.getElementById(id);
const FOLDER_ORDER = ['inbox', 'drafts', 'sentitems', 'archive', 'junkemail', 'deleteditems'];
const FOLDER_ICON = { inbox: '📥', drafts: '📝', sentitems: '📤', archive: '🗄', junkemail: '⚠', deleteditems: '🗑' };
const COLORS = ['#38bdf8', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#fb7c4a', '#5b8cff'];
export const colorFor = s => COLORS[[...String(s || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr') || '?';

const fmtDate = iso => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (now - d < 6 * 864e5) return d.toLocaleDateString('tr-TR', { weekday: 'short' });
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const addrList = arr => (arr || []).map(r => r.emailAddress?.name || r.emailAddress?.address).join(', ');
const parseAddrs = s => s.split(/[;,]/).map(x => x.trim()).filter(Boolean).map(a => { const m = /<([^>]+)>/.exec(a); return { emailAddress: { address: m ? m[1] : a } }; });

// ---------- Kurulum / bağlantı ekranı ----------
function renderConnect(root) {
  const hasId = !!clientId();
  root.innerHTML = `
    <div class="card connect">
      <p class="eyebrow">Posta · Takvim · Kişiler</p>
      <h2>Outlook hesabını bağla</h2>
      <p>Outlook, Hotmail, Live ya da Microsoft 365 hesabınla giriş yap; e-postaların, takvimin ve kişilerin Masa Ofis'te açılsın. Şifren Masa Ofis'e gelmez, giriş Microsoft'un kendi sayfasında yapılır.</p>
      ${hasId ? `<div class="row"><button class="btn grad ms-btn" id="msConnect"><span class="ms-logo"><i></i><i></i><i></i><i></i></span>Microsoft ile giriş yap</button></div>
        <details style="margin-top:18px;color:var(--muted)"><summary>Uygulama kimliğini değiştir</summary><div class="row"><input class="field" id="msClient" value="${esc(clientId())}"><button class="btn" id="msSave">Kaydet</button></div></details>`
      : `<p style="margin-top:20px"><b style="color:var(--ink)">Tek seferlik kurulum (5 dakika):</b></p>
        <ol>
          <li><a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener">Microsoft Entra › Uygulama kayıtları</a> sayfasında <b>Yeni kayıt</b>'a tıkla.</li>
          <li>Ad: <code>Masa Ofis</code>. Hesap türü: <b>Herhangi bir kuruluş dizinindeki hesaplar ve kişisel Microsoft hesapları</b>.</li>
          <li>Yeniden yönlendirme URI'si: platform <b>Tek sayfalı uygulama (SPA)</b>, adres: <code>${esc(redirectUri())}</code></li>
          <li><b>Kaydet</b>'e bas, açılan sayfadaki <b>Uygulama (istemci) kimliği</b>'ni kopyalayıp aşağıya yapıştır.</li>
        </ol>
        <div class="row"><input class="field" id="msClient" placeholder="00000000-0000-0000-0000-000000000000"><button class="btn grad" id="msSave">Kaydet ve devam et</button></div>`}
      <p class="msg err" id="msErr"></p>
    </div>`;
  root.querySelector('#msConnect')?.addEventListener('click', () => connect(location.hash || '#posta').catch(e => { $('msErr').textContent = e.message; }));
  root.querySelector('#msSave')?.addEventListener('click', () => {
    const v = root.querySelector('#msClient').value.trim();
    if (!/^[0-9a-f-]{36}$/i.test(v)) { $('msErr').textContent = 'Kimlik 36 karakterlik bir GUID olmalı (ör. 1a2b3c4d-…)'; return; }
    setClientId(v); renderConnect(root);
  });
}
export { renderConnect };

// ---------- Posta ekranı ----------
let state = null;

export function showMail(root) {
  if (!isConnected()) { renderConnect(root); state = null; return; }
  if (state?.root === root && root.querySelector('.mail')) return; // zaten açık
  state = { root, folder: null, folders: [], items: [], next: null, sel: null, q: '' };
  root.innerHTML = `
    <div class="mail">
      <aside class="mail-folders">
        <button class="btn grad compose">✎ Yeni e-posta</button>
        <div id="mFolders"></div>
        <div class="acct"><span>Bağlı hesap</span><b id="mAcct">…</b><button class="btn ghost small" id="mOut" style="margin-top:8px;padding-left:0">Bağlantıyı kes</button></div>
      </aside>
      <section class="mail-list">
        <div class="lhead"><input type="search" id="mSearch" placeholder="Postalarda ara…"><button class="icon-btn" id="mRefresh" title="Yenile">↻</button></div>
        <div class="mail-items" id="mItems"><div class="placeholder">Yükleniyor…</div></div>
      </section>
      <section class="mail-read" id="mRead"><div class="placeholder"><div><div class="big">✉</div>Okumak için bir e-posta seç</div></div></section>
    </div>`;
  root.querySelector('.compose').onclick = () => openCompose();
  $('mOut').onclick = () => { if (confirm('Microsoft hesabının bağlantısı kesilsin mi?')) { disconnect(); showMail(root); } };
  $('mRefresh').onclick = () => loadFolder(state.folder);
  let t; $('mSearch').oninput = e => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); loadFolder(state.folder); }, 400); };
  $('mItems').onclick = e => {
    if (e.target.closest('.loadmore')) return loadMore();
    const it = e.target.closest('.mitem'); if (it) openMessage(it.dataset.id);
  };
  me().then(p => { $('mAcct').textContent = p.mail || p.userPrincipalName; }).catch(fail);
  loadFolders();
}

function fail(e) {
  console.error(e);
  if (e.needLogin) { toast('Microsoft oturumu sona erdi, yeniden bağlan'); state && renderConnect(state.root); state = null; return; }
  toast('Posta hatası: ' + e.message);
}

async function loadFolders() {
  try {
    const wk = await Promise.all(FOLDER_ORDER.map(n => graph(`/me/mailFolders/${n}?$select=id,displayName,unreadItemCount,totalItemCount`).then(f => ({ ...f, wk: n })).catch(() => null)));
    const all = await graph('/me/mailFolders?$top=50&$select=id,displayName,unreadItemCount');
    const known = new Set(wk.filter(Boolean).map(f => f.id));
    state.folders = [...wk.filter(Boolean), ...all.value.filter(f => !known.has(f.id))];
    renderFolders();
    loadFolder(state.folders[0]?.id);
  } catch (e) { fail(e); }
}
function renderFolders() {
  $('mFolders').innerHTML = state.folders.map(f => `<button class="f ${f.id === state.folder ? 'on' : ''}" data-id="${f.id}"><span>${FOLDER_ICON[f.wk] || '📁'}</span><span>${esc(f.displayName)}</span>${f.unreadItemCount ? `<em>${f.unreadItemCount}</em>` : ''}</button>`).join('');
  $('mFolders').onclick = e => { const b = e.target.closest('.f'); if (b) { state.q = ''; $('mSearch').value = ''; loadFolder(b.dataset.id); } };
  const inbox = state.folders.find(f => f.wk === 'inbox');
  setBadge(inbox?.unreadItemCount || 0);
}
export function setBadge(n) { const b = $('mailBadge'); if (b) { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; } }

const LIST_SELECT = '$select=id,subject,from,receivedDateTime,isRead,bodyPreview,hasAttachments,flag&$top=40';
async function loadFolder(id) {
  if (!state) return;
  state.folder = id; renderFolders();
  $('mItems').innerHTML = '<div class="placeholder">Yükleniyor…</div>';
  try {
    const url = state.q
      ? `/me/messages?$search="${encodeURIComponent(state.q.replace(/"/g, ''))}"&${LIST_SELECT}`
      : `/me/mailFolders/${id}/messages?${LIST_SELECT}&$orderby=receivedDateTime desc`;
    const r = await graph(url);
    state.items = r.value; state.next = r['@odata.nextLink'] || null;
    renderItems();
  } catch (e) { fail(e); }
}
async function loadMore() {
  if (!state.next) return;
  try { const r = await graph(state.next); state.items.push(...r.value); state.next = r['@odata.nextLink'] || null; renderItems(); } catch (e) { fail(e); }
}
function renderItems() {
  const el = $('mItems');
  if (!state.items.length) { el.innerHTML = `<div class="placeholder"><div><div class="big">∅</div>${state.q ? 'Sonuç bulunamadı' : 'Bu klasör boş'}</div></div>`; return; }
  el.innerHTML = state.items.map(m => `
    <button class="mitem ${m.isRead ? '' : 'unread'} ${m.id === state.sel ? 'on' : ''}" data-id="${m.id}">
      <div class="row1"><span class="from">${esc(m.from?.emailAddress?.name || m.from?.emailAddress?.address || '(gönderen yok)')}</span><span class="date">${fmtDate(m.receivedDateTime)}</span></div>
      <div class="subj">${m.flag?.flagStatus === 'flagged' ? '🚩 ' : ''}${esc(m.subject || '(konu yok)')}</div>
      <div class="prev">${esc(m.bodyPreview || '')}</div>
      ${m.hasAttachments ? '<span class="clip">📎</span>' : ''}
    </button>`).join('') + (state.next ? '<button class="loadmore">Daha fazla yükle</button>' : '');
}

async function openMessage(id) {
  state.sel = id; renderItems();
  state.root.querySelector('.mail').classList.add('reading');
  const box = $('mRead');
  box.innerHTML = '<div class="placeholder">Açılıyor…</div>';
  try {
    const m = await graph(`/me/messages/${id}?$select=id,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,isRead,flag,parentFolderId`, { headers: { Prefer: 'outlook.body-content-type="html"' } });
    const atts = m.hasAttachments ? (await graph(`/me/messages/${id}/attachments?$select=id,name,size,contentType,isInline`)).value.filter(a => !a.isInline) : [];
    const from = m.from?.emailAddress || {};
    box.innerHTML = `
      <div class="rtools">
        <button class="icon-btn mobile-back" title="Listeye dön" style="display:none">←</button>
        <button class="btn small" data-a="reply">↩ Yanıtla</button>
        <button class="btn small" data-a="replyAll">↩↩ Tümünü yanıtla</button>
        <button class="btn small" data-a="forward">↪ İlet</button>
        <span class="spacer"></span>
        <button class="btn small ghost" data-a="flag">${m.flag?.flagStatus === 'flagged' ? 'Bayrağı kaldır' : '🚩 Bayrakla'}</button>
        <button class="btn small ghost" data-a="unread">Okunmadı yap</button>
        <button class="btn small ghost" data-a="archive">Arşivle</button>
        <button class="btn small ghost danger" data-a="delete">Sil</button>
      </div>
      <div class="rhead">
        <h2>${esc(m.subject || '(konu yok)')}</h2>
        <div class="who"><span class="avatar" style="background:${colorFor(from.address)}">${esc(initials(from.name || from.address))}</span>
          <div><b>${esc(from.name || from.address || '')}</b> <small style="display:inline">&lt;${esc(from.address || '')}&gt;</small>
          <small>Kime: ${esc(addrList(m.toRecipients))}${m.ccRecipients?.length ? ' · Bilgi: ' + esc(addrList(m.ccRecipients)) : ''} · ${new Date(m.receivedDateTime).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })}</small></div></div>
      </div>
      ${atts.length ? `<div class="atts">${atts.map(a => `<button class="att" data-att="${a.id}">📎 ${esc(a.name)} <small>${fmtSize(a.size)}</small></button>`).join('')}</div>` : ''}
      <iframe class="mail-frame" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" referrerpolicy="no-referrer" title="E-posta içeriği"></iframe>`;
    const frame = box.querySelector('iframe');
    // Uzak resimler ve betikler engellenmez ama betik çalıştırılmaz (sandbox); bağlantılar yeni sekmede açılır
    frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><meta http-equiv="Content-Security-Policy" content="script-src 'none'"><style>body{font:14px/1.55 system-ui,sans-serif;color:#1a1b20;margin:18px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${m.body?.contentType === 'html' ? m.body.content : `<pre style="white-space:pre-wrap;font:inherit">${esc(m.body?.content || '')}</pre>`}</body></html>`;
    if (matchMedia('(max-width:720px)').matches) { const b = box.querySelector('.mobile-back'); b.style.display = ''; b.onclick = () => state.root.querySelector('.mail').classList.remove('reading'); }
    box.querySelector('.rtools').onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) act(a, m); };
    box.querySelectorAll('[data-att]').forEach(b => b.onclick = async () => {
      try {
        const a = await graph(`/me/messages/${id}/attachments/${b.dataset.att}`);
        const bin = Uint8Array.from(atob(a.contentBytes), c => c.charCodeAt(0));
        download(a.name, new Blob([bin], { type: a.contentType || 'application/octet-stream' }));
      } catch (e) { fail(e); }
    });
    if (!m.isRead) {
      graph(`/me/messages/${id}`, { method: 'PATCH', body: { isRead: true } }).then(() => {
        const it = state.items.find(x => x.id === id); if (it) it.isRead = true; renderItems();
        const f = state.folders.find(x => x.id === m.parentFolderId); if (f && f.unreadItemCount) { f.unreadItemCount--; renderFolders(); }
      }).catch(() => {});
    }
  } catch (e) { fail(e); }
}

async function act(a, m) {
  try {
    if (a === 'reply' || a === 'replyAll' || a === 'forward') return openCompose({ mode: a, source: m });
    if (a === 'flag') { const on = m.flag?.flagStatus !== 'flagged'; await graph(`/me/messages/${m.id}`, { method: 'PATCH', body: { flag: { flagStatus: on ? 'flagged' : 'notFlagged' } } }); toast(on ? 'Bayraklandı' : 'Bayrak kaldırıldı'); const it = state.items.find(x => x.id === m.id); if (it) it.flag = { flagStatus: on ? 'flagged' : 'notFlagged' }; return openMessage(m.id); }
    if (a === 'unread') { await graph(`/me/messages/${m.id}`, { method: 'PATCH', body: { isRead: false } }); const it = state.items.find(x => x.id === m.id); if (it) it.isRead = false; renderItems(); toast('Okunmadı olarak işaretlendi'); return; }
    if (a === 'archive' || a === 'delete') {
      await graph(`/me/messages/${m.id}/move`, { method: 'POST', body: { destinationId: a === 'archive' ? 'archive' : 'deleteditems' } });
      state.items = state.items.filter(x => x.id !== m.id); state.sel = null; renderItems();
      $('mRead').innerHTML = `<div class="placeholder">${a === 'archive' ? 'Arşivlendi' : 'Silinmiş Öğeler klasörüne taşındı'}</div>`;
      state.root.querySelector('.mail').classList.remove('reading');
      toast(a === 'archive' ? 'Arşivlendi' : 'Silindi');
    }
  } catch (e) { fail(e); }
}

// ---------- Yazma penceresi ----------
export function openCompose({ mode = 'new', source = null, to = '', subject = '', html = '', attachments = [] } = {}) {
  if (!isConnected()) { location.hash = '#posta'; toast('E-posta göndermek için önce Outlook hesabını bağla'); return; }
  const dlg = document.createElement('dialog'); dlg.className = 'compose';
  const titles = { new: 'Yeni e-posta', reply: 'Yanıtla', replyAll: 'Tümünü yanıtla', forward: 'İlet' };
  const from = source?.from?.emailAddress;
  if (source && mode !== 'forward') {
    to = from?.address || '';
    if (mode === 'replyAll') to = [to, ...(source.toRecipients || []).map(r => r.emailAddress.address)].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
  }
  if (source) subject = (mode === 'forward' ? 'İLT: ' : 'YNT: ') + (source.subject || '').replace(/^(YNT|İLT|RE|FW|FWD):\s*/i, '');
  const cc = mode === 'replyAll' ? addrList(source?.ccRecipients) : '';
  dlg.innerHTML = `
    <header><h3>${titles[mode]}</h3><button class="icon-btn" data-x>✕</button></header>
    <div class="fld"><label>Kime</label><input id="cTo" value="${esc(to)}" placeholder="ad@ornek.com, …" autocomplete="email"></div>
    <div class="fld"><label>Bilgi</label><input id="cCc" value="${esc(cc)}"></div>
    <div class="fld"><label>Konu</label><input id="cSubj" value="${esc(subject)}"></div>
    <div class="ctools">
      <button data-c="bold"><b>K</b></button><button data-c="italic"><i>İ</i></button><button data-c="underline"><u>A</u></button>
      <button data-c="insertUnorderedList">•</button><button data-c="insertOrderedList">1.</button><button data-c="createLink">🔗</button>
      <label>📎 Dosya ekle<input type="file" multiple hidden id="cFile"></label>
      <button data-masa>📄 Masa dosyası ekle</button>
    </div>
    <div class="cbody" contenteditable="true">${html || '<p><br></p>'}${source ? `<br><blockquote>${new Date(source.receivedDateTime).toLocaleString('tr-TR')} tarihinde ${esc(from?.name || from?.address || '')} şunu yazdı:</blockquote>` : ''}</div>
    <div class="catts" id="cAtts"></div>
    <footer><span class="msg" id="cMsg"></span><button class="btn ghost" data-x>Vazgeç</button><button class="btn grad" id="cSend">Gönder ➤</button></footer>`;
  document.body.appendChild(dlg); dlg.showModal();
  const body = dlg.querySelector('.cbody');
  const files = [...attachments];
  const renderAtts = () => {
    dlg.querySelector('#cAtts').innerHTML = files.map((f, i) => `<span class="att">📎 ${esc(f.name)} <small>${fmtSize(f.size)}</small><button data-rm="${i}">✕</button></span>`).join('');
  };
  renderAtts();
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', e => { e.preventDefault(); if (confirm('Taslak kapatılsın mı?')) close(); });
  dlg.querySelectorAll('[data-x]').forEach(b => b.onclick = () => close());
  dlg.querySelector('.ctools').onclick = async e => {
    const c = e.target.closest('[data-c]')?.dataset.c;
    if (c) { body.focus(); if (c === 'createLink') { const u = prompt('Bağlantı adresi:', 'https://'); if (u) document.execCommand(c, false, u); } else document.execCommand(c); }
    if (e.target.closest('[data-masa]')) pickMasaFile(f => { files.push(f); renderAtts(); });
  };
  dlg.querySelector('#cAtts').onclick = e => { const i = e.target.closest('[data-rm]')?.dataset.rm; if (i != null) { files.splice(+i, 1); renderAtts(); } };
  dlg.querySelector('#cFile').onchange = e => { for (const f of e.target.files) files.push(f); e.target.value = ''; renderAtts(); };
  dlg.querySelector('#cSend').onclick = async () => {
    const msg = dlg.querySelector('#cMsg'), btn = dlg.querySelector('#cSend');
    const toList = parseAddrs(dlg.querySelector('#cTo').value), ccList = parseAddrs(dlg.querySelector('#cCc').value);
    if (!toList.length) { msg.textContent = 'En az bir alıcı yaz'; msg.className = 'msg err'; return; }
    const bad = [...toList, ...ccList].find(r => !/^\S+@\S+\.\S+$/.test(r.emailAddress.address));
    if (bad) { msg.textContent = 'Geçersiz adres: ' + bad.emailAddress.address; msg.className = 'msg err'; return; }
    const total = files.reduce((s, f) => s + f.size, 0);
    if (total > 3 * 1048576) { msg.textContent = 'Eklerin toplamı 3 MB\'ı geçemez (bu sürümde)'; msg.className = 'msg err'; return; }
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Gönderiliyor…';
    try {
      let draft;
      if (source) {
        const fn = { reply: 'createReply', replyAll: 'createReplyAll', forward: 'createForward' }[mode];
        draft = await graph(`/me/messages/${source.id}/${fn}`, { method: 'POST' });
        const quoted = (await graph(`/me/messages/${draft.id}?$select=body`, { headers: { Prefer: 'outlook.body-content-type="html"' } })).body.content;
        const mine = body.innerHTML.replace(/<br><blockquote>[\s\S]*<\/blockquote>$/, '');
        await graph(`/me/messages/${draft.id}`, { method: 'PATCH', body: { subject: dlg.querySelector('#cSubj').value, toRecipients: toList, ccRecipients: ccList, body: { contentType: 'HTML', content: mine + quoted } } });
      } else {
        draft = await graph('/me/messages', { method: 'POST', body: { subject: dlg.querySelector('#cSubj').value, toRecipients: toList, ccRecipients: ccList, body: { contentType: 'HTML', content: body.innerHTML } } });
      }
      for (const f of files) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        await graph(`/me/messages/${draft.id}/attachments`, { method: 'POST', body: { '@odata.type': '#microsoft.graph.fileAttachment', name: f.name, contentType: f.type || 'application/octet-stream', contentBytes: btoa(bin) } });
      }
      await graph(`/me/messages/${draft.id}/send`, { method: 'POST' });
      toast('E-posta gönderildi'); close();
    } catch (e) { btn.disabled = false; msg.textContent = 'Gönderilemedi: ' + e.message; msg.className = 'msg err'; }
  };
  (to ? body : dlg.querySelector('#cTo')).focus();
}

// Masa Ofis dosyasını e-postaya ekle (belge → .doc, tablo → .csv)
async function pickMasaFile(cb) {
  const files = (await store.all()).filter(f => f.type !== 'slides').sort((a, b) => b.updated - a.updated).slice(0, 30);
  if (!files.length) { toast('Eklenebilecek belge ya da tablo yok'); return; }
  const list = files.map((f, i) => `${i + 1}. ${f.title} (${f.type === 'doc' ? 'belge' : 'tablo'})`).join('\n');
  const n = parseInt(prompt('Eklenecek dosyanın numarası:\n\n' + list, '1'));
  const f = files[n - 1]; if (!f) return;
  if (f.type === 'doc') {
    const { exportDocx } = await import('./docx-export.js');
    cb(new File([await exportDocx(f.content || {}, f.content?.html || '', f.title)], f.title + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  } else {
    const { createEvaluator, formatValue, addr, parseRef } = await import('./formula.js');
    const { normalizeSheet } = await import('./sheet.js');
    const sh = normalizeSheet(f.content); const first = sh.sheets[0];
    const ev = createEvaluator((a, s) => (s ? sh.sheets.find(x => x.name.toLocaleLowerCase('tr') === s.toLocaleLowerCase('tr')) : first)?.cells[a]);
    const cells = first.cells;
    let mr = 0, mc = 0; for (const k of Object.keys(cells)) { const p = parseRef(k); mr = Math.max(mr, p.r); mc = Math.max(mc, p.c); }
    const lines = []; for (let r = 0; r <= mr; r++) { const row = []; for (let c = 0; c <= mc; c++) { const v = String(formatValue(ev(addr(r, c)))); row.push(/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v); } lines.push(row.join(';')); }
    cb(new File(['﻿' + lines.join('\r\n')], f.title + '.csv', { type: 'text/csv' }));
  }
}

// ---------- Ana sayfa özeti ----------
export async function inboxPreview() {
  if (!isConnected()) return null;
  const [r, inbox] = await Promise.all([
    graph(`/me/mailFolders/inbox/messages?$select=id,subject,from,receivedDateTime,isRead&$top=5&$orderby=receivedDateTime desc`),
    graph('/me/mailFolders/inbox?$select=unreadItemCount'),
  ]);
  setBadge(inbox.unreadItemCount);
  return { items: r.value, unread: inbox.unreadItemCount };
}
export function openMessageById(id) { location.hash = '#posta'; setTimeout(() => state && openMessage(id), 600); }
onMs(c => { if (!c) setBadge(0); });
