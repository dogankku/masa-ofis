// Posta modülü — Outlook / Hotmail / Microsoft 365 ve Gmail (birden çok hesap)
import { connect as msConnect, disconnect as msDisconnect, clientId, setClientId, redirectUri, onMs } from './ms.js';
import { gConnect, gDisconnect, gClientId, setGClientId, gRedirectUri, onGoogle } from './google.js';
import { providers, connectedProviders } from './mail-providers.js';
import { esc, toast, download, store, blobs, uid } from './store.js';
import { parseICS, buildICS, icsFile, PARTSTAT, PART_LABEL } from './ics.js';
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
        <button class="f mset" id="mSettings"><span>⚙</span><span>İmza, kurallar, zamanlanmış</span><em id="mQueueN" hidden></em></button>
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
  $('mSettings').onclick = () => openMailSettings(p);
  queueCount();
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
        <button class="btn small ghost" data-a="task" title="Bu e-postadan görev oluştur">☑ Görev yap</button>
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
      <div class="invite-slot"></div>
      ${m.attachments.length ? `<div class="atts">${m.attachments.map((a, i) => `<button class="att" data-att="${i}">📎 ${esc(a.name)} <small>${fmtSize(a.size || 0)}</small></button>`).join('')}</div>` : ''}
      <iframe class="mail-frame" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" referrerpolicy="no-referrer" title="E-posta içeriği"></iframe>`;
    box.querySelector('iframe').srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><meta http-equiv="Content-Security-Policy" content="script-src 'none'"><style>body{font:14px/1.55 system-ui,sans-serif;color:#1a1b20;margin:18px;word-wrap:break-word}img{max-width:100%;height:auto}</style></head><body>${m.html ?? `<pre style="white-space:pre-wrap;font:inherit">${esc(m.text || '')}</pre>`}</body></html>`;
    if (matchMedia('(max-width:720px)').matches) { const b = box.querySelector('.mobile-back'); b.style.display = ''; b.onclick = () => state.root.querySelector('.mail').classList.remove('reading'); }
    box.querySelector('.rtools').onclick = e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) act(a, m); };
    box.querySelectorAll('[data-att]').forEach(b => b.onclick = async () => { const a = m.attachments[+b.dataset.att]; try { download(a.name, await P.attachment(m.id, a.id)); } catch (e) { fail(e); } });
    showInvite(box.querySelector('.invite-slot'), m, P);
    if (!m.isRead) P.markRead(id, true).then(() => { const it = state.items.find(x => x.id === id); if (it) it.isRead = true; renderItems(); const f = state.folders.find(x => x.unread && (x.id === m.folder || x.id === state.folder)); if (f) { f.unread--; renderFolders(); } }).catch(() => {});
  } catch (e) { fail(e); }
}
async function act(a, m) {
  const P = state.p;
  try {
    if (a === 'reply' || a === 'replyAll' || a === 'forward') return openCompose({ mode: a, source: m, provider: P.id });
    if (a === 'task') {
      const { createTask } = await import('./tasks.js');
      const text = (m.text || new DOMParser().parseFromString(m.html || '', 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600);
      await createTask({ title: m.subject || '(konu yok)', note: `${who(m.from)} <${m.from.address}> · ${new Date(m.date).toLocaleString('tr-TR')}\n\n${text}`, myDay: true, source: { kind: 'mail', id: m.id, provider: P.id, subject: m.subject } });
      toast('Görev oluşturuldu · Günüm listesinde'); return;
    }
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
    <div class="cbody" contenteditable="true">${html || '<p><br></p>'}${sigBlock(P.id, !!source)}${source ? `<p class="qhint">— ${new Date(source.date).toLocaleString('tr-TR')} tarihinde ${esc(who(source.from))} yazdı (alıntı gönderirken eklenir)</p>` : ''}</div>
    <div class="catts" id="cAtts"></div>
    <footer><span class="msg" id="cMsg"></span><button class="btn ghost" data-x>Vazgeç</button><button class="btn" id="cLater" title="Daha sonra gönder">⏱ Zamanla</button><button class="btn grad" id="cSend">Gönder ➤</button></footer>`;
  document.body.appendChild(dlg); dlg.showModal();
  const body = dlg.querySelector('.cbody');
  const files = [...attachments];
  const limit = () => P.maxAttach;
  const renderAtts = () => {
    const total = files.reduce((s, f) => s + f.size, 0);
    dlg.querySelector('#cAtts').innerHTML = files.map((f, i) => `<span class="att">📎 ${esc(f.name)} <small>${fmtSize(f.size)}</small><button data-rm="${i}">✕</button></span>`).join('') + (files.length ? `<small class="sub" style="align-self:center">Toplam ${fmtSize(total)} / en fazla ${fmtSize(limit())}</small>` : '');
  };
  renderAtts();
  dlg.querySelector('#cFrom').onchange = e => {
    P = prov(e.target.value); renderAtts();
    const old = body.querySelector('[data-sig]'), nb = document.createElement('div'); nb.innerHTML = sigBlock(P.id, !!source);
    if (old) old.replaceWith(...nb.childNodes); else if (nb.firstChild) body.insertBefore(nb.firstChild, body.querySelector('.qhint'));
  };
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
  const msg = dlg.querySelector('#cMsg');
  const collect = () => {
    const toList = parseAddrs(dlg.querySelector('#cTo').value), ccList = parseAddrs(dlg.querySelector('#cCc').value);
    const err = t => { msg.textContent = t; msg.className = 'msg err'; return null; };
    if (!toList.length) return err('En az bir alıcı yaz');
    const bad = [...toList, ...ccList].find(a => !/^\S+@\S+\.\S+$/.test(a));
    if (bad) return err('Geçersiz adres: ' + bad);
    const total = files.reduce((s, f) => s + f.size, 0);
    if (total > limit()) return err(`Ekler ${P.name} için en fazla ${fmtSize(limit())} olabilir`);
    const own = body.cloneNode(true); own.querySelector('.qhint')?.remove(); own.querySelectorAll('[data-sig]').forEach(x => x.removeAttribute('data-sig'));
    return { mode, source, to: toList, cc: ccList, subject: dlg.querySelector('#cSubj').value, html: own.innerHTML, files };
  };
  const busy = v => dlg.querySelectorAll('#cSend,#cLater').forEach(b => { b.disabled = v; });
  dlg.querySelector('#cSend').onclick = async () => {
    const m = collect(); if (!m) return;
    busy(true); msg.className = 'msg'; msg.textContent = 'Gönderiliyor…';
    try { await P.send({ ...m, onProgress: t => { msg.textContent = t; } }); toast('E-posta gönderildi'); close(); }
    catch (e) { busy(false); msg.textContent = 'Gönderilemedi: ' + e.message; msg.className = 'msg err'; }
  };
  dlg.querySelector('#cLater').onclick = async () => {
    const m = collect(); if (!m) return;
    const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(9, 0, 0, 0);
    const v = await modal('Ne zaman gönderilsin?', [{ name: 'at', label: 'Tarih ve saat', type: 'datetime-local', value: localInput(t) }], { ok: 'Zamanla',
      text: P.nativeSchedule ? 'Outlook e-postayı Giden Kutusu\'nda bekletir ve zamanı gelince sunucudan gönderir; bilgisayarın kapalı olabilir.' : 'Gmail zamanlamayı dışarıdan desteklemiyor: e-posta bu cihazda bekler ve zamanı geldiğinde Masa Ofis açıksa (ya da ilk açıldığında) gönderilir.' });
    if (!v?.at) return;
    const at = new Date(v.at);
    if (!(at > new Date())) { msg.textContent = 'İleri bir zaman seç'; msg.className = 'msg err'; return; }
    busy(true); msg.className = 'msg'; msg.textContent = 'Zamanlanıyor…';
    try {
      if (P.nativeSchedule) await P.send({ ...m, sendAt: at, onProgress: t => { msg.textContent = t; } });
      else await queueAdd({ ...m, provider: P.id, sendAt: at.getTime(), source: m.source ? JSON.parse(JSON.stringify(m.source)) : null });
      toast(`Zamanlandı · ${at.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}`); close();
    } catch (e) { busy(false); msg.textContent = 'Zamanlanamadı: ' + e.message; msg.className = 'msg err'; }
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

const localInput = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// ---------- İmza ----------
const K_SIG = 'masa-ofis-signatures';
const sigs = () => { try { return JSON.parse(localStorage.getItem(K_SIG)) || {}; } catch { return {}; } };
function sigBlock(pid, reply) {
  const s = sigs()[pid]; if (!s?.html || (reply ? !s.onReply : !s.onNew)) return '';
  return `<div data-sig><p><br></p><p>-- </p>${s.html}</div>`;
}

// ---------- Zamanlanmış gönderim kuyruğu (Gmail için, bu cihazda) ----------
const QKEY = 'mail-queue';
const queue = async () => (await blobs.get(QKEY)) || [];
async function queueAdd(item) { const q = await queue(); q.push({ id: uid(), ...item }); await blobs.put(QKEY, q); queueCount(); }
async function queueCount() { const n = (await queue()).length, el = $('mQueueN'); if (el) { el.hidden = !n; el.textContent = n; } }
let qBusy = false;
async function flushQueue() {
  if (qBusy || !navigator.onLine) return; qBusy = true;
  try {
    const q = await queue(), now = Date.now(), keep = [];
    for (const it of q) {
      const P = prov(it.provider);
      if (it.sendAt > now || !P?.connected() || P.expired?.()) { keep.push(it); continue; }
      try { await P.send(it); toast(`Zamanlanmış e-posta gönderildi: ${it.subject || '(konu yok)'}`); }
      catch (e) { it.error = e.message; keep.push(it); }
    }
    if (keep.length !== q.length || keep.some(k => k.error)) await blobs.put(QKEY, keep);
  } finally { qBusy = false; queueCount(); }
}
let qTimer = null;
export function startMailQueue() { if (qTimer) return; flushQueue(); qTimer = setInterval(flushQueue, 30000); window.addEventListener('online', flushQueue); }

// ---------- Ayarlar: imza, kurallar, zamanlanmış ----------
const ACTIONS = [['move', 'Klasöre taşı'], ['read', 'Okundu olarak işaretle'], ['important', 'Önemli olarak işaretle'], ['delete', 'Sil (çöp kutusuna)']];
async function openMailSettings(P, tab = 'sig') {
  const d = document.createElement('dialog'); d.className = 'mdl wide mailset';
  const accts = connectedProviders();
  d.innerHTML = `<header class="ghead"><h3>Posta ayarları</h3><button class="icon-btn" data-x>✕</button></header>
    <div class="seg mtabs">${[['sig', 'İmza'], ['rules', 'Kurallar'], ['queue', 'Zamanlanmış']].map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}</div>
    <div class="mset-body"></div>`;
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  const bodyEl = d.querySelector('.mset-body');
  const show = async t => {
    tab = t; d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    if (t === 'sig') {
      let pid = P.id; const S = sigs();
      const draw = () => {
        const cur = S[pid] || { html: '', onNew: true, onReply: true };
        bodyEl.innerHTML = `<label class="lbl">Hesap <select id="sAcct">${accts.map(a => `<option value="${a.id}" ${a.id === pid ? 'selected' : ''}>${a.name}</option>`).join('')}</select></label>
          <div class="ctools sigtools"><button data-c="bold"><b>K</b></button><button data-c="italic"><i>İ</i></button><button data-c="underline"><u>A</u></button><button data-c="foreColor" data-v="#2563eb" style="color:#2563eb">A</button><button data-c="createLink">🔗</button><label>🖼 Logo<input type="file" accept="image/*" hidden id="sImg"></label></div>
          <div class="sig-ed" contenteditable="true">${cur.html || '<p><b>Ad Soyad</b><br>Unvan · Şirket<br>0 (5__) ___ __ __</p>'}</div>
          <label class="chk"><input type="checkbox" id="sNew" ${cur.onNew ? 'checked' : ''}> Yeni e-postalara ekle</label>
          <label class="chk"><input type="checkbox" id="sReply" ${cur.onReply ? 'checked' : ''}> Yanıt ve iletilere ekle</label>
          <footer><button class="btn ghost" id="sClear">İmzayı kaldır</button><button class="btn grad" id="sSave">Kaydet</button></footer>`;
        const ed = bodyEl.querySelector('.sig-ed');
        bodyEl.querySelector('#sAcct').onchange = e => { pid = e.target.value; draw(); };
        bodyEl.querySelector('.sigtools').onclick = async e => { const b = e.target.closest('[data-c]'); if (!b) return; ed.focus(); if (b.dataset.c === 'createLink') { const v = await modal('Bağlantı', [{ name: 'u', label: 'Adres', value: 'https://' }], { ok: 'Ekle' }); ed.focus(); if (v?.u) document.execCommand('createLink', false, v.u); } else document.execCommand(b.dataset.c, false, b.dataset.v || null); };
        bodyEl.querySelector('#sImg').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 200 * 1024) { toast('Logo en fazla 200 KB olmalı'); return; } const r = new FileReader(); r.onload = () => { ed.focus(); document.execCommand('insertHTML', false, `<img src="${r.result}" alt="" style="max-height:60px">`); }; r.readAsDataURL(f); };
        bodyEl.querySelector('#sSave').onclick = () => { S[pid] = { html: ed.innerHTML.trim(), onNew: bodyEl.querySelector('#sNew').checked, onReply: bodyEl.querySelector('#sReply').checked }; localStorage.setItem(K_SIG, JSON.stringify(S)); toast('İmza kaydedildi'); };
        bodyEl.querySelector('#sClear').onclick = () => { delete S[pid]; localStorage.setItem(K_SIG, JSON.stringify(S)); toast('İmza kaldırıldı'); draw(); };
      };
      draw();
    }
    if (t === 'rules') {
      bodyEl.innerHTML = '<p class="sub">Yükleniyor…</p>';
      let rules, folders;
      try { [rules, folders] = await Promise.all([P.rules(), state?.p === P && state.folders.length ? state.folders : P.folders()]); }
      catch (e) {
        bodyEl.innerHTML = `<p class="msg err">Kurallar okunamadı: ${esc(e.message)}</p><p class="sub">Bu özellik yeni bir izin istiyor. Hesabı yeniden bağlaman yeterli.</p><button class="btn grad" id="rRe">${P.name} hesabını yeniden bağla</button>`;
        bodyEl.querySelector('#rRe').onclick = () => P.id === 'gmail' ? gConnect('#posta') : msConnect('#posta');
        return;
      }
      const targets = folders.filter(f => P.id === 'gmail' ? !/^(INBOX|SENT|DRAFT|SPAM|TRASH|STARRED|IMPORTANT)$/.test(f.id) : f.wk !== 'inbox' && f.wk !== 'drafts' && f.wk !== 'outbox' && f.wk !== 'sentitems');
      const fname = id => folders.find(f => f.id === id)?.name || '';
      bodyEl.innerHTML = `<p class="sub">${P.name} hesabındaki kurallar sunucuda çalışır: Masa Ofis kapalıyken de gelen e-postalara uygulanır.</p>
        <div class="rules">${rules.length ? rules.map(r => `<div class="rule"><div><b>${esc(r.name)}</b><small>${[r.from && 'Gönderen “' + esc(r.from) + '” içeriyorsa', r.subject && 'Konu “' + esc(r.subject) + '” içeriyorsa'].filter(Boolean).join(' ve ') || 'Koşul'} → ${esc((ACTIONS.find(a => a[0] === r.action) || [, 'Diğer'])[1])}${r.action === 'move' ? ' “' + esc(fname(r.target)) + '”' : ''}</small></div><button class="btn small ghost danger" data-del="${esc(r.id)}">Sil</button></div>`).join('') : '<p class="sub">Henüz kural yok.</p>'}</div>
        <h4>Yeni kural</h4>
        <div class="rform">${P.id === 'outlook' ? '<label>Kural adı<input class="field" id="rName" placeholder="ör. Faturalar"></label>' : ''}
          <label>Gönderen şunu içeriyorsa<input class="field" id="rFrom" placeholder="ör. fatura@ ya da @firma.com"></label>
          <label>Konu şunu içeriyorsa<input class="field" id="rSubj" placeholder="ör. Fatura"></label>
          <label>Yapılacak işlem<select class="field" id="rAct">${ACTIONS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
          <label id="rTargetL">Hedef ${P.id === 'gmail' ? 'etiket' : 'klasör'}<select class="field" id="rTarget">${targets.map(f => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('') || '<option value="">(önce bir klasör/etiket oluştur)</option>'}</select></label></div>
        <footer><span class="msg" id="rMsg"></span><button class="btn grad" id="rAdd">Kuralı ekle</button></footer>`;
      const act = bodyEl.querySelector('#rAct'), tl = bodyEl.querySelector('#rTargetL');
      act.onchange = () => { tl.hidden = act.value !== 'move'; }; act.onchange();
      bodyEl.querySelector('.rules').onclick = async e => { const id = e.target.closest('[data-del]')?.dataset.del; if (!id || !await confirmBox('Kural silinsin mi?', '', 'Sil')) return; try { await P.deleteRule(id); toast('Kural silindi'); show('rules'); } catch (err) { toast('Silinemedi: ' + err.message); } };
      bodyEl.querySelector('#rAdd').onclick = async () => {
        const from = bodyEl.querySelector('#rFrom').value.trim(), subject = bodyEl.querySelector('#rSubj').value.trim(), m = bodyEl.querySelector('#rMsg');
        if (!from && !subject) { m.textContent = 'Gönderen ya da konu koşulu yaz'; m.className = 'msg err'; return; }
        const r = { name: bodyEl.querySelector('#rName')?.value.trim() || [from, subject].filter(Boolean).join(' / '), from, subject, action: act.value, target: bodyEl.querySelector('#rTarget').value };
        if (r.action === 'move' && !r.target) { m.textContent = 'Hedef klasör seç'; m.className = 'msg err'; return; }
        try { await P.addRule(r); toast('Kural eklendi'); show('rules'); } catch (err) { m.textContent = 'Eklenemedi: ' + err.message; m.className = 'msg err'; }
      };
    }
    if (t === 'queue') {
      const q = await queue();
      bodyEl.innerHTML = `<p class="sub">Gmail için zamanlanan e-postalar bu cihazda bekler; zamanı gelince Masa Ofis açıksa gönderilir. Outlook'ta zamanlananlar Giden Kutusu klasöründe durur.</p>
        <div class="rules">${q.length ? q.sort((a, b) => a.sendAt - b.sendAt).map(it => `<div class="rule"><div><b>${esc(it.subject || '(konu yok)')}</b><small>${esc(it.to.join(', '))} · ${new Date(it.sendAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })} · ${prov(it.provider)?.name || ''}${it.error ? ' · ⚠ ' + esc(it.error) : ''}</small></div><button class="btn small" data-now="${it.id}">Şimdi gönder</button><button class="btn small ghost danger" data-cancel="${it.id}">İptal</button></div>`).join('') : '<p class="sub">Bekleyen zamanlanmış e-posta yok.</p>'}</div>`;
      bodyEl.querySelector('.rules').onclick = async e => {
        const c = e.target.closest('[data-cancel]')?.dataset.cancel, n = e.target.closest('[data-now]')?.dataset.now;
        if (c) { await blobs.put(QKEY, (await queue()).filter(x => x.id !== c)); toast('Zamanlanmış e-posta iptal edildi'); queueCount(); show('queue'); }
        if (n) { await blobs.put(QKEY, (await queue()).map(x => x.id === n ? { ...x, sendAt: 0 } : x)); await flushQueue(); show('queue'); }
      };
    }
  };
  d.onclick = e => { if (e.target === d || e.target.closest('[data-x]')) return close(); const t = e.target.closest('[data-tab]'); if (t) show(t.dataset.tab); };
  show(tab);
}

// ---------- Toplantı daveti kartı ----------
async function showInvite(slot, m, P) {
  let inv = m.invite;
  if (!inv) {
    let txt = typeof m.ics === 'string' ? m.ics : null;
    if (!txt) { const a = m.ics?.att ? { id: m.ics.att } : m.attachments.find(a => /\.ics$/i.test(a.name) || /calendar/i.test(a.mime || '')); if (a) { try { txt = await (await P.attachment(m.id, a.id)).text(); } catch {} } }
    const e = txt && parseICS(txt); if (e) inv = { kind: 'ics', ...e };
  }
  if (!inv || !slot.isConnected) return;
  const when = inv.allDay ? inv.start.toLocaleDateString('tr-TR', { dateStyle: 'full' }) : `${inv.start.toLocaleString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} – ${inv.end.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
  const RESP = { accepted: 'Kabul ettin', tentativelyAccepted: 'Belki dedin', declined: 'Reddettin' };
  const replyFrom = inv.method === 'REPLY' ? inv.attendees?.[0] : null;
  slot.innerHTML = `<div class="invite ${inv.method === 'CANCEL' ? 'cancel' : ''}"><span class="inv-ico">📅</span><div class="inv-t">
      <b>${inv.method === 'CANCEL' ? 'İptal edildi: ' : inv.method === 'REPLY' ? 'Davet yanıtı: ' : ''}${esc(inv.title || '(başlıksız toplantı)')}</b>
      <small>${esc(when)}${inv.location ? ' · 📍 ' + esc(inv.location) : ''}</small>
      ${inv.organizer?.address ? `<small>Düzenleyen: ${esc(inv.organizer.name || inv.organizer.address)}</small>` : ''}
      ${replyFrom ? `<small>${esc(replyFrom.address)}: ${{ ACCEPTED: 'Katılacak', TENTATIVE: 'Belki', DECLINED: 'Katılmayacak' }[replyFrom.status] || replyFrom.status}</small>` : ''}
      ${RESP[inv.response] ? `<small class="inv-st">✓ ${RESP[inv.response]}</small>` : ''}</div>
    ${inv.method === 'REQUEST' || inv.method === 'PUBLISH' ? `<div class="inv-a"><button class="btn small grad" data-r="accept">✓ Katılacağım</button><button class="btn small" data-r="tentative">? Belki</button><button class="btn small ghost" data-r="decline">✕ Katılmayacağım</button></div>` : ''}
    ${inv.method === 'CANCEL' && inv.kind === 'ics' ? '<div class="inv-a"><button class="btn small" data-r="remove">Takvimimden kaldır</button></div>' : ''}</div>`;
  slot.onclick = async e => {
    const r = e.target.closest('[data-r]')?.dataset.r; if (!r) return;
    const cal = await import('./calendar.js');
    if (r === 'remove') { cal.removeLocalByUid(inv.uid); toast('Takvimden kaldırıldı'); return; }
    slot.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      if (inv.kind === 'graph') await P.rsvp(inv, r);
      else {
        const me = await P.email();
        if (inv.organizer?.address && inv.method === 'REQUEST') await P.send({ mode: 'new', to: [inv.organizer.address], cc: [], subject: `${PART_LABEL[r]}: ${inv.title || ''}`, html: `<p>${esc(me)} toplantı davetine yanıt verdi: <b>${PART_LABEL[r]}</b>.</p>`, files: [icsFile(buildICS({ method: 'REPLY', uid: inv.uid, seq: inv.seq || 0, title: inv.title, start: inv.start, end: inv.end, allDay: inv.allDay, location: inv.location, organizer: inv.organizer, me, partstat: PARTSTAT[r] }), 'REPLY')] });
        if (r !== 'decline') cal.addLocalEvent({ uid: inv.uid, title: inv.title, start: inv.start, end: inv.end, allDay: inv.allDay, location: inv.location, organizer: inv.organizer?.address });
        else cal.removeLocalByUid(inv.uid);
      }
      toast(`Yanıt gönderildi: ${PART_LABEL[r]}${inv.kind === 'ics' && r !== 'decline' ? ' · takvimine eklendi' : ''}`);
      slot.querySelector('.inv-a').innerHTML = `<span class="inv-st">✓ ${PART_LABEL[r]}</span>`;
    } catch (err) { toast('Yanıt gönderilemedi: ' + err.message); slot.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  };
}
export { openMailSettings };
