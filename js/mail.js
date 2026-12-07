// Posta modülü — Outlook / Hotmail / Microsoft 365 ve Gmail (birden çok hesap)
import { connect as msConnect, disconnect as msDisconnect, clientId, setClientId, redirectUri, onMs } from './ms.js';
import { gConnect, gDisconnect, gClientId, setGClientId, gRedirectUri, onGoogle } from './google.js';
import { providers, connectedProviders } from './mail-providers.js';
import { esc, toast, download, store } from './store.js';
import { modal, confirmBox, popup } from './ui.js';

const $ = id => document.getElementById(id);
const COLORS = ['#38bdf8', '#a78bfa', '#f472b6', '#34d399', '#fbbf24', '#fb7c4a', '#5b8cff'];
export const colorFor = s => COLORS[[...String(s || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr') || '?';
const K_ACTIVE = 'masa-ofis-mail-active';
const MB = 1048576;

const fmtDate = iso => {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (now - d < 6 * 864e5) return d.toLocaleDateString('tr-TR', { weekday: 'short' });
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
};
const fmtSize = b => b > MB ? (b / MB).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const who = a => a.name || a.address;
const parseAddrs = s => s.split(/[;,]/).map(x => x.trim()).filter(Boolean).map(a => { const m = /<([^>]+)>/.exec(a); return m ? m[1] : a; });
const prov = id => providers.find(p => p.id === id);
const activeProvider = () => { const c = connectedProviders(); const want = localStorage.getItem(K_ACTIVE); return c.find(p => p.id === want) || c[0] || null; };

// ---------- Hesap bağlama ekranı ----------
function connectCards(onlyMissing = false) {
  const ms = !onlyMissing || !prov('outlook').connected(), g = !onlyMissing || !prov('gmail').connected();
  return `<div class="connect-grid">
    ${ms ? `<div class="card connect">
      <p class="eyebrow">Outlook · Hotmail · Microsoft 365</p><h2>Microsoft hesabı</h2>
      <p>Posta, takvim ve kişiler birlikte gelir. Şifren Masa Ofis'e gelmez; giriş Microsoft'un kendi sayfasında yapılır.</p>
      ${clientId() ? `<div class="row"><button class="btn grad ms-btn" data-c="ms"><span class="ms-logo"><i></i><i></i><i></i><i></i></span>Microsoft ile bağlan</button></div>
        <details class="sub"><summary>Uygulama kimliğini değiştir</summary><div class="row"><input class="field" data-id="ms" value="${esc(clientId())}"><button class="btn" data-save="ms">Kaydet</button></div></details>`
      : `<ol>
          <li><a href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener">Microsoft Entra › Uygulama kayıtları</a> › <b>Yeni kayıt</b>.</li>
          <li>Hesap türü: <b>Herhangi bir kuruluş dizinindeki hesaplar ve kişisel Microsoft hesapları</b>.</li>
          <li>Yeniden yönlendirme: <b>Tek sayfalı uygulama (SPA)</b> → <code>${esc(redirectUri())}</code></li>
          <li><b>Uygulama (istemci) kimliği</b>'ni aşağıya yapıştır.</li>
        </ol><div class="row"><input class="field" data-id="ms" placeholder="00000000-0000-0000-0000-000000000000"><button class="btn grad" data-save="ms">Kaydet</button></div>`}
    </div>` : ''}
    ${g ? `<div class="card connect">
      <p class="eyebrow">Gmail · Google Workspace</p><h2>Google hesabı</h2>
      <p>Gmail gelen kutun, etiketlerin ve gönderme. Giriş Google'ın kendi sayfasında yapılır.</p>
      ${gClientId() ? `<div class="row"><button class="btn grad g-btn" data-c="g"><span class="g-logo">G</span>Google ile bağlan</button></div>
        <details class="sub"><summary>İstemci kimliğini değiştir</summary><div class="row"><input class="field" data-id="g" value="${esc(gClientId())}"><button class="btn" data-save="g">Kaydet</button></div></details>`
      : `<ol>
          <li><a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener">Google Cloud Console</a>'da bir proje aç ve <b>Gmail API</b>'yi etkinleştir.</li>
          <li><b>OAuth izin ekranı</b>: Harici, uygulama adı “Masa Ofis”, kendi e-postanı <b>test kullanıcısı</b> olarak ekle.</li>
          <li><b>Kimlik bilgileri › OAuth istemci kimliği › Web uygulaması</b>. Yetkili JavaScript kaynağı: <code>${esc(location.origin)}</code>, yönlendirme URI'si: <code>${esc(gRedirectUri())}</code></li>
          <li>Oluşan <b>istemci kimliği</b>'ni aşağıya yapıştır.</li>
        </ol><div class="row"><input class="field" data-id="g" placeholder="…apps.googleusercontent.com"><button class="btn grad" data-save="g">Kaydet</button></div>`}
    </div>` : ''}
  </div><p class="msg err" id="cErr"></p>`;
}
function bindConnect(root, rerender) {
  root.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { try { b.dataset.c === 'ms' ? msConnect(location.hash || '#posta') : gConnect(location.hash || '#posta'); } catch (e) { root.querySelector('#cErr').textContent = e.message; } });
  root.querySelectorAll('[data-save]').forEach(b => b.onclick = () => {
    const k = b.dataset.save, v = root.querySelector(`[data-id="${k}"]`).value.trim(), err = root.querySelector('#cErr');
    if (k === 'ms' && !/^[0-9a-f-]{36}$/i.test(v)) { err.textContent = 'Microsoft kimliği 36 karakterlik bir GUID olmalı'; return; }
    if (k === 'g' && !/\.apps\.googleusercontent\.com$/.test(v)) { err.textContent = 'Google istemci kimliği “…apps.googleusercontent.com” ile biter'; return; }
    k === 'ms' ? setClientId(v) : setGClientId(v); rerender();
  });
}
export function renderConnect(root) {
  root.innerHTML = `<div class="dash"><div class="hello"><p class="eyebrow">Posta</p><h1>E-posta hesabını bağla</h1></div>${connectCards()}</div>`;
  bindConnect(root, () => renderConnect(root));
}

// ---------- Posta ekranı ----------
let state = null;
export function showMail(root) {
  const p = activeProvider();
  if (!p) { renderConnect(root); state = null; return; }
  if (state?.root === root && state.p === p && root.querySelector('.mail')) return;
  state = { root, p, folder: null, folders: [], items: [], next: null, sel: null, q: '' };
  const accts = connectedProviders();
  root.innerHTML = `
    <div class="mail">
      <aside class="mail-folders">
        <div class="accts">${accts.map(a => `<button class="acct-chip ${a === p ? 'on' : ''}" data-acct="${a.id}" style="--c:${a.color}"><span>${a.id === 'gmail' ? 'G' : 'O'}</span>${a.name}</button>`).join('')}<button class="acct-chip add" data-acct="+" title="Hesap ekle">+</button></div>
        <button class="btn grad compose">✎ Yeni e-posta</button>
        <div id="mFolders"></div>
        <div class="acct"><span>Bağlı hesap</span><b id="mAcct">…</b><button class="btn ghost small" id="mOut" style="margin-top:8px;padding-left:0">Bağlantıyı kes</button></div>
      </aside>
      <section class="mail-list">
        <div class="lhead"><input type="search" id="mSearch" placeholder="${p.id === 'gmail' ? 'Gmail\'de ara (ör. from:ali has:attachment)' : 'Postalarda ara…'}"><button class="icon-btn" id="mRefresh" title="Yenile">↻</button></div>
        <div class="mail-items" id="mItems"><div class="placeholder">Yükleniyor…</div></div>
      </section>
      <section class="mail-read" id="mRead"><div class="placeholder"><div><div class="big">✉</div>Okumak için bir e-posta seç</div></div></section>
    </div>`;
  root.querySelector('.compose').onclick = () => openCompose();
  root.querySelector('.accts').onclick = e => {
    const a = e.target.closest('[data-acct]')?.dataset.acct; if (!a) return;
    if (a === '+') { addAccount(root); return; }
    localStorage.setItem(K_ACTIVE, a); state = null; showMail(root);
  };
  $('mOut').onclick = async () => { if (await confirmBox(`${p.name} bağlantısı kesilsin mi?`, 'E-postaların hesabında kalır; yalnızca bu cihazdaki bağlantı kaldırılır.', 'Bağlantıyı kes')) { p.id === 'gmail' ? gDisconnect() : msDisconnect(); state = null; showMail(root); } };
  $('mRefresh').onclick = () => loadFolder(state.folder);
  let t; $('mSearch').oninput = e => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); loadFolder(state.folder); }, 450); };
  $('mItems').onclick = e => { if (e.target.closest('.loadmore')) return loadMore(); const it = e.target.closest('.mitem'); if (it) openMessage(it.dataset.id); };
  if (p.expired?.()) return renderExpired();
  p.email().then(m => { $('mAcct').textContent = m; }).catch(fail);
  loadFolders();
}
function renderExpired() {
  $('mItems').innerHTML = `<div class="placeholder"><div><div class="big">⏳</div>Gmail oturumunun süresi doldu (güvenlik için 1 saat).<br><button class="btn grad" id="gRenew" style="margin-top:12px">Oturumu yenile</button></div></div>`;
  $('gRenew').onclick = () => gConnect('#posta');
}
function addAccount(root) {
  const d = document.createElement('dialog'); d.className = 'mdl wide';
  d.innerHTML = `<h3>Hesap ekle</h3>${connectCards(true) || '<p class="sub">Tüm desteklenen hesaplar bağlı.</p>'}<footer><button class="btn ghost" data-x>Kapat</button></footer>`;
  document.body.appendChild(d); d.showModal();
  d.querySelector('[data-x]').onclick = () => { d.close(); d.remove(); };
  bindConnect(d, () => { d.close(); d.remove(); addAccount(root); });
}
function fail(e) {
  console.error(e);
  if (e.needLogin) { if (e.google) { renderExpired(); return; } toast('Oturum sona erdi, yeniden bağlan'); state && renderConnect(state.root); state = null; return; }
  toast('Posta hatası: ' + e.message);
}
async function loadFolders() {
  try { state.folders = await state.p.folders(); renderFolders(); loadFolder(state.folders[0]?.id); } catch (e) { fail(e); }
}
function renderFolders() {
  $('mFolders').innerHTML = state.folders.map(f => `<button class="f ${f.id === state.folder ? 'on' : ''}" data-id="${esc(f.id)}"><span>${f.icon || '📁'}</span><span>${esc(f.name)}</span>${f.unread ? `<em>${f.unread}</em>` : ''}</button>`).join('');
  $('mFolders').onclick = e => { const b = e.target.closest('.f'); if (b) { state.q = ''; $('mSearch').value = ''; loadFolder(b.dataset.id); } };
  setBadge(state.folders[0]?.unread || 0);
}
export function setBadge(n) { const b = $('mailBadge'); if (b) { b.hidden = !n; b.textContent = n > 99 ? '99+' : n; } }
async function loadFolder(id) {
  if (!state) return;
  state.folder = id; renderFolders();
  $('mItems').innerHTML = '<div class="placeholder">Yükleniyor…</div>';
  try { const r = await state.p.list(id, state.q); state.items = r.items; state.next = r.next; renderItems(); } catch (e) { fail(e); }
}
async function loadMore() {
  if (!state.next) return;
  try { const r = await state.p.list(state.folder, state.q, state.next); state.items.push(...r.items); state.next = r.next; renderItems(); } catch (e) { fail(e); }
}
function renderItems() {
  const el = $('mItems');
  if (!state.items.length) { el.innerHTML = `<div class="placeholder"><div><div class="big">∅</div>${state.q ? 'Sonuç bulunamadı' : 'Bu klasör boş'}</div></div>`; return; }
  el.innerHTML = state.items.map(m => `
    <button class="mitem ${m.isRead ? '' : 'unread'} ${m.id === state.sel ? 'on' : ''}" data-id="${esc(m.id)}">
      <div class="row1"><span class="from">${esc(who(m.from) || '(gönderen yok)')}</span><span class="date">${fmtDate(m.date)}</span></div>
      <div class="subj">${m.flagged ? (state.p.id === 'gmail' ? '⭐ ' : '🚩 ') : ''}${esc(m.subject || '(konu yok)')}</div>
      <div class="prev">${esc(m.preview || '')}</div>
      ${m.hasAtt ? '<span class="clip">📎</span>' : ''}
    </button>`).join('') + (state.next ? '<button class="loadmore">Daha fazla yükle</button>' : '');
}

async function openMessage(id) {
  state.sel = id; renderItems();
  state.root.querySelector('.mail').classList.add('reading');
  const box = $('mRead'); box.innerHTML = '<div class="placeholder">Açılıyor…</div>';
  const P = state.p;
  try {
    const m = await P.get(id);
    box.innerHTML = `
      <div class="rtools">
        <button class="icon-btn mobile-back" title="Listeye dön" style="display:none">←</button>
        <button class="btn small" data-a="reply">↩ Yanıtla</button>
        <button class="btn small" data-a="replyAll">↩↩ Tümünü yanıtla</button>
        <button class="btn small" data-a="forward">↪ İlet</button>
        <span class="spacer"></span>
        <button class="btn small ghost" data-a="flag">${m.flagged ? (P.id === 'gmail' ? 'Yıldızı kaldır' : 'Bayrağı kaldır') : (P.id === 'gmail' ? '⭐ Yıldızla' : '🚩 Bayrakla')}</button>
        <button class="btn small ghost" data-a="unread">Okunmadı yap</button>
        <button class="btn small ghost" data-a="archive">Arşivle</button>
        <button class="btn small ghost danger" data-a="delete">Sil</button>
      </div>
      <div class="rhead">
        <h2>${esc(m.subject || '(konu yok)')}</h2>
        <div class="who"><span class="avatar" style="background:${colorFor(m.from.address)}">${esc(initials(who(m.from)))}</span>
          <div><b>${esc(who(m.from))}</b> <small style="display:inline">&lt;${esc(m.from.address)}&gt;</small>
          <small>Kime: ${esc(m.to.map(who).join(', '))}${m.cc.length ? ' · Bilgi: ' + esc(m.cc.map(who).join(', ')) : ''} · ${new Date(m.date).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })}</small></div></div>
      </div>
      ${m.attachments.length ? `<div class="atts">${m.attachments.map((a, i) => `<button class="att" data-att="${i}">📎 ${esc(a.name)} <small>${fmtSize(a.size || 0)}</small></button>`).join('')}</div>` : ''}
      <iframe class="mail-frame" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" referrerpolicy="no-referrer" title="E-posta içeriği"></iframe>`;
    box.querySelector('iframe').srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><meta http-equiv="Content-Security-Policy" content="script-src 'none'"><style>body{font:14px/1.55 system-ui,sans-serif;color:#1a1b20;margin:18px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${m.html ?? `<pre style="white-space:pre-wrap;font:inherit">${esc(m.text || '')}</pre>`}</body></html>`;
    if (matchMedia('(max-width:720px)').matches) { const b = box.querySelector('.mobile-back'); b.style.display = ''; b.onclick = () => state.root.querySelector('.mail').classList.remove('reading'); }
    box.querySelector('.rtools').onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) act(a, m); };
    box.querySelectorAll('[data-att]').forEach(b => b.onclick = async () => { const a = m.attachments[+b.dataset.att]; try { download(a.name, await P.attachment(m.id, a.id)); } catch (e) { fail(e); } });
    if (!m.isRead) P.markRead(id, true).then(() => { const it = state.items.find(x => x.id === id); if (it) it.isRead = true; renderItems(); const f = state.folders.find(x => x.unread && (x.id === m.folder || x.id === state.folder)); if (f) { f.unread--; renderFolders(); } }).catch(() => {});
  } catch (e) { fail(e); }
}
async function act(a, m) {
  const P = state.p;
  try {
    if (a === 'reply' || a === 'replyAll' || a === 'forward') return openCompose({ mode: a, source: m, provider: P.id });
    if (a === 'flag') { await P.flag(m.id, !m.flagged); const it = state.items.find(x => x.id === m.id); if (it) it.flagged = !m.flagged; return openMessage(m.id); }
    if (a === 'unread') { await P.markRead(m.id, false); const it = state.items.find(x => x.id === m.id); if (it) it.isRead = false; renderItems(); toast('Okunmadı olarak işaretlendi'); return; }
    if (a === 'archive' || a === 'delete') {
      await (a === 'archive' ? P.archive(m.id) : P.trash(m.id));
      state.items = state.items.filter(x => x.id !== m.id); state.sel = null; renderItems();
      $('mRead').innerHTML = `<div class="placeholder">${a === 'archive' ? 'Arşivlendi' : 'Silinmiş öğelere taşındı'}</div>`;
      state.root.querySelector('.mail').classList.remove('reading');
      toast(a === 'archive' ? 'Arşivlendi' : 'Silindi');
    }
  } catch (e) { fail(e); }
}

// ---------- Yazma penceresi ----------
export function openCompose({ mode = 'new', source = null, to = '', subject = '', html = '', attachments = [], provider } = {}) {
  const accts = connectedProviders();
  if (!accts.length) { location.hash = '#posta'; toast('E-posta göndermek için önce bir hesap bağla'); return; }
  const dlg = document.createElement('dialog'); dlg.className = 'compose';
  const titles = { new: 'Yeni e-posta', reply: 'Yanıtla', replyAll: 'Tümünü yanıtla', forward: 'İlet' };
  let P = prov(provider) || activeProvider() || accts[0];
  if (source && mode !== 'forward') {
    to = source.from.address;
    if (mode === 'replyAll') to = [to, ...source.to.map(r => r.address)].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
  }
  if (source) subject = (mode === 'forward' ? 'İLT: ' : 'YNT: ') + (source.subject || '').replace(/^(YNT|İLT|RE|FW|FWD|Re|Fwd):\s*/i, '');
  const cc = mode === 'replyAll' ? source.cc.map(r => r.address).join(', ') : '';
  dlg.innerHTML = `
    <header><h3>${titles[mode]}</h3><button class="icon-btn" data-x>✕</button></header>
    <div class="fld"><label>Gönderen</label><select id="cFrom" ${source ? 'disabled' : ''}>${accts.map(a => `<option value="${a.id}" ${a === P ? 'selected' : ''}>${a.name}</option>`).join('')}</select></div>
    <div class="fld"><label>Kime</label><input id="cTo" value="${esc(to)}" placeholder="ad@ornek.com, …" autocomplete="email"></div>
    <div class="fld"><label>Bilgi</label><input id="cCc" value="${esc(cc)}"></div>
    <div class="fld"><label>Konu</label><input id="cSubj" value="${esc(subject)}"></div>
    <div class="ctools">
      <button data-c="bold"><b>K</b></button><button data-c="italic"><i>İ</i></button><button data-c="underline"><u>A</u></button>
      <button data-c="insertUnorderedList">•</button><button data-c="insertOrderedList">1.</button><button data-c="createLink">🔗</button>
      <label>📎 Dosya ekle<input type="file" multiple hidden id="cFile"></label>
      <button data-masa>📄 Masa dosyası ekle</button>
    </div>
    <div class="cbody" contenteditable="true">${html || '<p><br></p>'}${source ? `<p class="qhint">— ${new Date(source.date).toLocaleString('tr-TR')} tarihinde ${esc(who(source.from))} yazdı (alıntı gönderirken eklenir)</p>` : ''}</div>
    <div class="catts" id="cAtts"></div>
    <footer><span class="msg" id="cMsg"></span><button class="btn ghost" data-x>Vazgeç</button><button class="btn grad" id="cSend">Gönder ➤</button></footer>`;
  document.body.appendChild(dlg); dlg.showModal();
  const body = dlg.querySelector('.cbody');
  const files = [...attachments];
  const limit = () => P.maxAttach;
  const renderAtts = () => {
    const total = files.reduce((s, f) => s + f.size, 0);
    dlg.querySelector('#cAtts').innerHTML = files.map((f, i) => `<span class="att">📎 ${esc(f.name)} <small>${fmtSize(f.size)}</small><button data-rm="${i}">✕</button></span>`).join('') + (files.length ? `<small class="sub" style="align-self:center">Toplam ${fmtSize(total)} / en fazla ${fmtSize(limit())}</small>` : '');
  };
  renderAtts();
  dlg.querySelector('#cFrom').onchange = e => { P = prov(e.target.value); renderAtts(); };
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('cancel', async e => { e.preventDefault(); if (await confirmBox('Taslak kapatılsın mı?', 'Yazdıkların kaybolur.', 'Kapat')) close(); });
  dlg.querySelectorAll('[data-x]').forEach(b => b.onclick = () => close());
  dlg.querySelector('.ctools').onclick = async e => {
    const c = e.target.closest('[data-c]')?.dataset.c;
    if (c) { body.focus(); if (c === 'createLink') { const v = await modal('Bağlantı', [{ name: 'u', label: 'Adres', value: 'https://' }], { ok: 'Ekle' }); body.focus(); if (v?.u) document.execCommand(c, false, v.u); } else document.execCommand(c); }
    if (e.target.closest('[data-masa]')) pickMasaFile(e.target.closest('[data-masa]'), f => { files.push(f); renderAtts(); });
  };
  dlg.querySelector('#cAtts').onclick = e => { const i = e.target.closest('[data-rm]')?.dataset.rm; if (i != null) { files.splice(+i, 1); renderAtts(); } };
  dlg.querySelector('#cFile').onchange = e => { for (const f of e.target.files) files.push(f); e.target.value = ''; renderAtts(); };
  dlg.querySelector('#cSend').onclick = async () => {
    const msg = dlg.querySelector('#cMsg'), btn = dlg.querySelector('#cSend');
    const toList = parseAddrs(dlg.querySelector('#cTo').value), ccList = parseAddrs(dlg.querySelector('#cCc').value);
    if (!toList.length) { msg.textContent = 'En az bir alıcı yaz'; msg.className = 'msg err'; return; }
    const bad = [...toList, ...ccList].find(a => !/^\S+@\S+\.\S+$/.test(a));
    if (bad) { msg.textContent = 'Geçersiz adres: ' + bad; msg.className = 'msg err'; return; }
    const total = files.reduce((s, f) => s + f.size, 0);
    if (total > limit()) { msg.textContent = `Ekler ${P.name} için en fazla ${fmtSize(limit())} olabilir`; msg.className = 'msg err'; return; }
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Gönderiliyor…';
    const own = body.cloneNode(true); own.querySelector('.qhint')?.remove();
    try {
      await P.send({ mode, source, to: toList, cc: ccList, subject: dlg.querySelector('#cSubj').value, html: own.innerHTML, files, onProgress: t => { msg.textContent = t; } });
      toast('E-posta gönderildi'); close();
    } catch (e) { btn.disabled = false; msg.textContent = 'Gönderilemedi: ' + e.message; msg.className = 'msg err'; }
  };
  (to ? body : dlg.querySelector('#cTo')).focus();
}

// Masa Ofis dosyasını e-postaya ekle (belge → .docx, tablo → .csv)
async function pickMasaFile(anchor, cb) {
  const files = (await store.all()).filter(f => f.type === 'doc' || f.type === 'sheet').sort((a, b) => b.updated - a.updated).slice(0, 20);
  if (!files.length) { toast('Eklenebilecek belge ya da tablo yok'); return; }
  popup(anchor, files.map(f => ({ label: `${f.type === 'doc' ? '📄' : '📊'} ${esc(f.title)}`, run: async () => {
    if (f.type === 'doc') {
      const { exportDocx } = await import('./docx-export.js');
      cb(new File([await exportDocx(f.content || {}, f.content?.html || '', f.title)], f.title + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    } else {
      const { createEvaluator, formatValue, addr, parseRef } = await import('./formula.js');
      const { normalizeSheet } = await import('./sheet.js');
      const sh = normalizeSheet(f.content); const first = sh.sheets[0];
      const ev = createEvaluator((a, s) => (s ? sh.sheets.find(x => x.name.toLocaleLowerCase('tr') === s.toLocaleLowerCase('tr')) : first)?.cells[a]);
      let mr = 0, mc = 0; for (const k of Object.keys(first.cells)) { const p = parseRef(k); mr = Math.max(mr, p.r); mc = Math.max(mc, p.c); }
      const lines = []; for (let r = 0; r <= mr; r++) { const row = []; for (let c = 0; c <= mc; c++) { const v = String(formatValue(ev(addr(r, c)))); row.push(/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v); } lines.push(row.join(';')); }
      cb(new File(['﻿' + lines.join('\r\n')], f.title + '.csv', { type: 'text/csv' }));
    }
  } })));
}

// ---------- Ana sayfa özeti ----------
export async function inboxPreview() {
  const ok = connectedProviders().filter(p => !p.expired?.());
  const P = ok.find(p => p.id === localStorage.getItem(K_ACTIVE)) || ok[0];
  if (!P) return null;
  const r = await P.inbox();
  setBadge(r.unread);
  return { ...r, provider: P.id };
}
export function openMessageById(id, providerId) {
  if (providerId) localStorage.setItem(K_ACTIVE, providerId);
  location.hash = '#posta';
  setTimeout(() => state && openMessage(id), 700);
}
onMs(c => { if (!c && !connectedProviders().length) setBadge(0); });
onGoogle(() => { state = null; });
