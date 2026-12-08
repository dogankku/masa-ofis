// Mesajlar modülü — WhatsApp, Telegram, X (Twitter), SMS, e-posta
// • Telegram: bot üzerinden uygulama içinde iki yönlü sohbet (Supabase aktarıcı fonksiyonu ile)
// • WhatsApp / X / SMS: resmî paylaşım bağlantılarıyla, metin hazır şekilde uygulamada açılır
import { esc, toast, uid } from './store.js';
import { modal, confirmBox } from './ui.js';
import { openCompose, colorFor, initials } from './mail.js';
import { isConnected, graph } from './ms.js';

const FN_URL = 'https://zznuxwahmvdqannwqqlu.supabase.co/functions/v1/telegram';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp6bnV4d2FobXZkcWFubndxcWx1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2Mjk4ODEsImV4cCI6MjExMjIwNTg4MX0.jZLWNy3eqySzag3M6THveJyUYQv75y63YL8rTdXXYSo';
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const K = { token: 'masa-ofis-tg-token', msgs: 'masa-ofis-tg-msgs', offset: 'masa-ofis-tg-offset', hist: 'masa-ofis-msg-history', drafts: 'masa-ofis-x-drafts', tpl: 'masa-ofis-msg-templates' };

const CHANNELS = [
  ['inbox', '📥', 'Tümü (tek kutu)', 'var(--accent)'],
  ['compose', '✦', 'Her yere yaz', 'var(--c-home)'],
  ['telegram', '✈', 'Telegram', '#2aabee'],
  ['whatsapp', '◉', 'WhatsApp', '#25d366'],
  ['x', '𝕏', 'X (Twitter)', '#e7e9ea'],
];

// Türkiye numarası: 0532… → 90532…
export const normPhone = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.length === 11 && d[0] === '0') d = '90' + d.slice(1); if (d.length === 10 && d[0] === '5') d = '90' + d; return d; };
const open = url => { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); };
export const links = {
  whatsapp: (text, phone) => phone ? `https://wa.me/${normPhone(phone)}?text=${encodeURIComponent(text)}` : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`,
  telegram: text => `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`,
  x: text => `https://x.com/intent/post?text=${encodeURIComponent(text)}`,
  sms: (text, phone) => `sms:${phone ? normPhone(phone).replace(/^90/, '+90') : ''}?body=${encodeURIComponent(text)}`,
};

// X için uzun metni 280 karakterlik numaralı parçalara böl
export function splitThread(text, limit = 280) {
  const t = text.trim(); if (t.length <= limit) return [t];
  const words = t.split(/(\s+)/), parts = []; let cur = '';
  const room = limit - 8; // " (12/12)"
  for (const w of words) { if ((cur + w).length > room && cur.trim()) { parts.push(cur.trim()); cur = w.trimStart(); } else cur += w; }
  if (cur.trim()) parts.push(cur.trim());
  return parts.map((p, i) => `${p} (${i + 1}/${parts.length})`);
}
const xLen = s => [...s].reduce((n, ch) => n + (/[ᄀ-￿]/.test(ch) && !/[À-ɏЀ-ӿ]/.test(ch) ? 2 : 1), 0) + (s.match(/https?:\/\/\S+/g) || []).reduce((n, u) => n - u.length + 23, 0);

async function tg(method, params = {}) {
  const token = LS.get(K.token, '');
  if (!token) throw new Error('Önce bot anahtarını gir');
  const r = await fetch(FN_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ANON, apikey: ANON }, body: JSON.stringify({ token, method, params }) });
  const d = await r.json().catch(() => ({ ok: false, description: 'Sunucu yanıtı okunamadı' }));
  if (!d.ok) throw new Error(d.description || 'Telegram hatası');
  return d.result;
}

let st = null;
export function showMessages(root, prefill) {
  st = { root, ch: st?.ch || 'inbox', chat: st?.chat || null, poll: null, text: prefill || st?.text || '' };
  if (prefill) st.ch = 'compose';
  root.innerHTML = `
    <div class="msg-app">
      <aside class="msg-ch">${CHANNELS.map(([k, i, l, c]) => `<button class="mch ${k === st.ch ? 'on' : ''}" data-ch="${k}" style="--c:${c}"><span class="mi">${i}</span>${l}${k === 'telegram' ? '<em id="tgUnread"></em>' : ''}</button>`).join('')}
        <p class="sub msg-note">WhatsApp ve X'te mesaj, uygulamanın kendisinde hazır metinle açılır; gönder tuşuna sen basarsın. Telegram'da sohbetler burada iki yönlü çalışır.</p>
      </aside>
      <section class="msg-main" id="msgMain"></section>
    </div>`;
  root.querySelector('.msg-ch').onclick = e => { const b = e.target.closest('[data-ch]'); if (b) { st.ch = b.dataset.ch; root.querySelectorAll('.mch').forEach(x => x.classList.toggle('on', x === b)); render(); } };
  render();
}
export function stopMessages() { if (st?.poll) { clearInterval(st.poll); st.poll = null; } }

function render() {
  stopMessages();
  const m = st.root.querySelector('#msgMain');
  ({ inbox: renderInbox, compose: renderCompose, telegram: renderTelegram, whatsapp: renderWhatsApp, x: renderX })[st.ch](m);
}

// ---------- Her yere yaz ----------
function renderCompose(m) {
  const tpls = LS.get(K.tpl, ['Merhaba, nasılsınız?', 'Toplantımız yarın saat 10:00\'da. Görüşmek üzere.', 'Dosyayı e-postayla gönderdim, kontrol edebilir misiniz?']);
  const hist = LS.get(K.hist, []);
  m.innerHTML = `
    <div class="msg-wrap">
      <h2>Bir kez yaz, istediğin yerde gönder</h2>
      <div class="card mcompose">
        <div class="mto"><input id="mPhone" placeholder="Alıcı telefon (WhatsApp / SMS için, isteğe bağlı) — ör. 0532 123 45 67"><button class="btn small" id="mPick">Kişilerden seç</button></div>
        <textarea id="mText" rows="7" placeholder="Mesajını yaz…">${esc(st.text)}</textarea>
        <div class="mcount"><span id="mLen">0 karakter</span><span id="mX"></span></div>
        <div class="msend">
          <button class="sendb" data-s="whatsapp" style="--c:#25d366">◉ WhatsApp</button>
          <button class="sendb" data-s="telegram" style="--c:#2aabee">✈ Telegram</button>
          <button class="sendb" data-s="x" style="--c:#e7e9ea">𝕏 X'te paylaş</button>
          <button class="sendb" data-s="mail" style="--c:var(--c-mail)">✉ E-posta</button>
          <button class="sendb" data-s="sms" style="--c:#fbbf24">💬 SMS</button>
          <button class="sendb" data-s="copy" style="--c:var(--muted)">⧉ Kopyala</button>
        </div>
      </div>
      <div class="mcols">
        <div><h3>Şablonlar <button class="btn ghost small" id="tplAdd">+ Ekle</button></h3><div class="mlist" id="tplList">${tpls.map((t, i) => `<div class="mrow" data-tpl="${i}"><span>${esc(t)}</span><button data-rmt="${i}" title="Sil">✕</button></div>`).join('')}</div></div>
        <div><h3>Son gönderilenler</h3><div class="mlist">${hist.length ? hist.slice(0, 12).map(h => `<div class="mrow" data-h="${esc(h.text)}"><span><b>${esc(h.via)}</b> · ${esc(h.text.slice(0, 80))}</span><small>${new Date(h.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</small></div>`).join('') : '<p class="sub">Henüz yok</p>'}</div></div>
      </div>
    </div>`;
  const ta = m.querySelector('#mText'), phone = m.querySelector('#mPhone');
  const upd = () => { st.text = ta.value; const n = [...ta.value].length; m.querySelector('#mLen').textContent = `${n} karakter`; const x = xLen(ta.value); m.querySelector('#mX').innerHTML = x > 280 ? `<span style="color:#fbbf24">X için ${splitThread(ta.value).length} parçalık zincire bölünür</span>` : `X: ${x}/280`; };
  ta.oninput = upd; upd();
  m.querySelector('#mPick').onclick = () => pickContact(c => { phone.value = c.phone || ''; if (!c.phone) toast('Bu kişinin telefonu kayıtlı değil'); });
  m.querySelector('.msend').onclick = async e => {
    const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return;
    const text = ta.value.trim(); if (!text) { toast('Önce mesajı yaz'); ta.focus(); return; }
    if (s === 'copy') { await navigator.clipboard.writeText(text).catch(() => {}); toast('Panoya kopyalandı'); return; }
    if (s === 'mail') { openCompose({ html: esc(text).replace(/\n/g, '<br>') }); log('E-posta', text); return; }
    if (s === 'x' && xLen(text) > 280) { st.ch = 'x'; st.text = text; st.root.querySelectorAll('.mch').forEach(x => x.classList.toggle('on', x.dataset.ch === 'x')); render(); return; }
    if ((s === 'sms') && !phone.value.trim()) { toast('SMS için telefon numarası gir'); phone.focus(); return; }
    open(links[s](text, phone.value)); log({ whatsapp: 'WhatsApp', telegram: 'Telegram', x: 'X', sms: 'SMS' }[s], text);
  };
  m.querySelector('#tplList').onclick = e => {
    const rm = e.target.closest('[data-rmt]'); if (rm) { e.stopPropagation(); tpls.splice(+rm.dataset.rmt, 1); LS.set(K.tpl, tpls); renderCompose(m); return; }
    const r = e.target.closest('[data-tpl]'); if (r) { ta.value = tpls[+r.dataset.tpl]; upd(); ta.focus(); }
  };
  m.querySelectorAll('[data-h]').forEach(r => r.onclick = () => { ta.value = r.dataset.h; upd(); });
  m.querySelector('#tplAdd').onclick = async () => { const v = await modal('Yeni şablon', [{ name: 't', label: 'Şablon metni', type: 'textarea', rows: 4, value: ta.value }], { ok: 'Kaydet' }); if (v?.t?.trim()) { tpls.unshift(v.t.trim()); LS.set(K.tpl, tpls); renderCompose(m); } };
}
function log(via, text) { const h = LS.get(K.hist, []); h.unshift({ via, text, at: Date.now() }); LS.set(K.hist, h.slice(0, 50)); }

async function pickContact(cb) {
  const loc = LS.get('masa-ofis-contacts', []).map(c => ({ name: c.name, phone: c.phone, email: c.email }));
  let all = loc;
  if (isConnected()) { try { const r = await graph('/me/contacts?$top=200&$select=displayName,mobilePhone,businessPhones,emailAddresses'); all = [...loc, ...r.value.map(c => ({ name: c.displayName, phone: c.mobilePhone || c.businessPhones?.[0] || '', email: c.emailAddresses?.[0]?.address }))]; } catch {} }
  all = all.filter(c => c.phone);
  if (!all.length) { toast('Telefonu kayıtlı kişi yok · Kişiler ekranından ekleyebilirsin'); return; }
  const v = await modal('Kişi seç', [{ name: 'i', label: 'Kişi', type: 'select', options: all.map((c, i) => [i, `${c.name} · ${c.phone}`]) }], { ok: 'Seç' });
  if (v) cb(all[+v.i]);
}

// ---------- Telegram ----------
function renderTelegram(m) {
  const token = LS.get(K.token, '');
  if (!token) {
    m.innerHTML = `
      <div class="card connect">
        <p class="eyebrow">Telegram</p><h2>Telegram botunu bağla</h2>
        <p>Botuna yazan kişilerle ve botun eklendiği gruplarla buradan iki yönlü sohbet edersin: müşteri hattı, ekip duyuruları, sipariş bildirimi gibi.</p>
        <ol>
          <li>Telegram'da <a href="https://t.me/BotFather" target="_blank" rel="noopener"><b>@BotFather</b></a>'ı aç ve <code>/newbot</code> yaz.</li>
          <li>Bota bir ad ve <code>…bot</code> ile biten bir kullanıcı adı ver.</li>
          <li>BotFather'ın verdiği <b>anahtarı (token)</b> kopyalayıp aşağıya yapıştır.</li>
        </ol>
        <div class="row"><input class="field" id="tgTok" placeholder="123456789:AAH…" autocomplete="off"><button class="btn grad" id="tgSave">Bağla</button></div>
        <p class="sub" style="margin-top:12px">Anahtar yalnızca bu cihazda saklanır. Kişisel Telegram hesabının sohbetleri değil, yalnızca bota gelen mesajlar görünür.</p>
        <p class="msg err" id="tgErr"></p>
      </div>`;
    m.querySelector('#tgSave').onclick = async () => {
      const v = m.querySelector('#tgTok').value.trim(); const err = m.querySelector('#tgErr');
      if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(v)) { err.textContent = 'Anahtar biçimi hatalı (ör. 123456789:AAH…)'; return; }
      LS.set(K.token, v);
      try { const me = await tg('getMe'); LS.set('masa-ofis-tg-bot', me); toast(`@${me.username} bağlandı`); renderTelegram(m); }
      catch (e) { LS.set(K.token, ''); err.textContent = 'Bağlanamadı: ' + e.message; }
    };
    return;
  }
  const bot = LS.get('masa-ofis-tg-bot', {});
  m.innerHTML = `
    <div class="chat-app">
      <div class="chat-list"><div class="lhead"><b>@${esc(bot.username || 'bot')}</b><span class="spacer"></span><button class="icon-btn" id="tgRef" title="Yenile">↻</button><button class="icon-btn" id="tgOut" title="Bağlantıyı kes">⏏</button></div><div id="tgChats" class="chats"></div></div>
      <div class="chat-view" id="tgView"><div class="placeholder"><div><div class="big">✈</div>Bir sohbet seç<br><small>Bota ilk mesajı kişinin göndermesi gerekir: <a href="https://t.me/${esc(bot.username || '')}" target="_blank" rel="noopener">t.me/${esc(bot.username || '')}</a></small></div></div></div>
    </div>`;
  m.querySelector('#tgRef').onclick = () => pollTg(true);
  m.querySelector('#tgOut').onclick = async () => { if (await confirmBox('Telegram botu bağlantısı kesilsin mi?', 'Sohbet geçmişi bu cihazda kalır.', 'Kes')) { LS.set(K.token, ''); renderTelegram(m); } };
  m.querySelector('#tgChats').onclick = e => { const c = e.target.closest('[data-chat]'); if (c) { st.chat = c.dataset.chat; renderChats(); renderChat(); } };
  renderChats(); if (st.chat) renderChat();
  pollTg();
  st.poll = setInterval(() => { if (!document.hidden && st.root.isConnected && !st.root.hidden) pollTg(); }, 5000);
}
let polling = false;
async function pollTg(manual = false) {
  if (polling) return; polling = true;
  try {
    const offset = LS.get(K.offset, 0);
    const ups = await tg('getUpdates', { offset, timeout: 0, allowed_updates: ['message', 'channel_post'] });
    if (ups.length) {
      const msgs = LS.get(K.msgs, []);
      for (const u of ups) {
        const ms = u.message || u.channel_post; if (!ms) continue;
        msgs.push({ id: ms.message_id, chat: String(ms.chat.id), chatName: ms.chat.title || [ms.chat.first_name, ms.chat.last_name].filter(Boolean).join(' ') || ms.chat.username || 'Sohbet', from: ms.from ? [ms.from.first_name, ms.from.last_name].filter(Boolean).join(' ') : '', out: false, text: ms.text || ms.caption || (ms.photo ? '📷 Fotoğraf' : ms.document ? '📎 ' + (ms.document.file_name || 'Dosya') : ms.sticker ? ms.sticker.emoji || '🏷 Çıkartma' : ms.voice ? '🎤 Sesli mesaj' : '…'), at: ms.date * 1000, unread: String(ms.chat.id) !== st?.chat });
      }
      LS.set(K.msgs, msgs.slice(-2000)); LS.set(K.offset, ups.at(-1).update_id + 1);
      if (st?.ch === 'telegram') { renderChats(); renderChat(); }
    } else if (manual) toast('Yeni mesaj yok');
  } catch (e) { if (manual) toast('Telegram: ' + e.message); }
  finally { polling = false; }
}
function chats() {
  const by = new Map();
  for (const m of LS.get(K.msgs, [])) { const c = by.get(m.chat) || { id: m.chat, name: m.chatName, last: m, unread: 0 }; c.last = m; c.name = m.chatName || c.name; if (m.unread) c.unread++; by.set(m.chat, c); }
  return [...by.values()].sort((a, b) => b.last.at - a.last.at);
}
function renderChats() {
  const list = st.root.querySelector('#tgChats'); if (!list) return;
  const cs = chats(); const unread = cs.reduce((n, c) => n + c.unread, 0);
  const u = st.root.querySelector('#tgUnread'); if (u) u.textContent = unread || '';
  list.innerHTML = cs.length ? cs.map(c => `<button class="chatrow ${c.id === st.chat ? 'on' : ''}" data-chat="${esc(c.id)}"><span class="avatar" style="background:${colorFor(c.name)}">${esc(initials(c.name))}</span><span class="t"><b>${esc(c.name)}</b><small>${c.last.out ? 'Sen: ' : ''}${esc(c.last.text.slice(0, 60))}</small></span>${c.unread ? `<em>${c.unread}</em>` : `<time>${new Date(c.last.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time>`}</button>`).join('') : '<div class="placeholder" style="height:auto;padding:30px 12px">Henüz mesaj yok.<br>Botuna Telegram\'dan bir mesaj gönder, burada görünsün.</div>';
}
function renderChat() {
  const v = st.root.querySelector('#tgView'); if (!v || !st.chat) return;
  const all = LS.get(K.msgs, []); let changed = false;
  all.forEach(m => { if (m.chat === st.chat && m.unread) { m.unread = false; changed = true; } });
  if (changed) { LS.set(K.msgs, all); renderChats(); }
  const msgs = all.filter(m => m.chat === st.chat);
  const name = msgs.at(-1)?.chatName || 'Sohbet';
  const keepDraft = v.querySelector('textarea')?.value || '';
  let lastDay = '';
  v.innerHTML = `
    <div class="chat-head"><button class="icon-btn mobile-only" data-b>←</button><span class="avatar" style="background:${colorFor(name)}">${esc(initials(name))}</span><b>${esc(name)}</b></div>
    <div class="bubbles">${msgs.map(m => { const day = new Date(m.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }); const sep = day !== lastDay ? (lastDay = day, `<div class="daysep">${day}</div>`) : ''; return `${sep}<div class="bub ${m.out ? 'out' : 'in'}">${m.from && !m.out && m.from !== name ? `<small class="who">${esc(m.from)}</small>` : ''}${esc(m.text).replace(/\n/g, '<br>')}<time>${new Date(m.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}${m.out ? ' ✓' : ''}</time></div>`; }).join('')}</div>
    <form class="chat-send"><textarea rows="1" placeholder="Mesaj yaz… (Enter gönderir, Shift+Enter yeni satır)">${esc(keepDraft)}</textarea><button class="btn grad">➤</button></form>`;
  const b = v.querySelector('.bubbles'); b.scrollTop = b.scrollHeight;
  v.querySelector('[data-b]').onclick = () => { st.chat = null; st.root.querySelector('.chat-app').classList.remove('reading'); };
  st.root.querySelector('.chat-app').classList.add('reading');
  const ta = v.querySelector('textarea'), form = v.querySelector('form');
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async e => {
    e.preventDefault(); const text = ta.value.trim(); if (!text) return;
    const btn = form.querySelector('button'); btn.disabled = true;
    try {
      const r = await tg('sendMessage', { chat_id: st.chat, text });
      const msgs2 = LS.get(K.msgs, []); msgs2.push({ id: r.message_id, chat: st.chat, chatName: name, out: true, text, at: r.date * 1000 }); LS.set(K.msgs, msgs2);
      ta.value = ''; renderChat(); renderChats();
    } catch (err) { toast('Gönderilemedi: ' + err.message); }
    finally { btn.disabled = false; ta.focus(); }
  };
  ta.focus();
}

// ---------- WhatsApp ----------
async function renderWhatsApp(m) {
  let contacts = LS.get('masa-ofis-contacts', []).filter(c => c.phone).map(c => ({ name: c.name, phone: c.phone }));
  m.innerHTML = `
    <div class="msg-wrap">
      <h2>WhatsApp'ta yaz</h2>
      <div class="card mcompose">
        <div class="mto"><input id="wPhone" placeholder="Telefon numarası — ör. 0532 123 45 67"></div>
        <textarea id="wText" rows="5" placeholder="Mesajın…"></textarea>
        <div class="msend"><button class="sendb" id="wGo" style="--c:#25d366">◉ WhatsApp'ta aç ve gönder</button><button class="sendb" id="wAny" style="--c:#25d366">Kişiyi WhatsApp'ta seç</button></div>
      </div>
      <h3>Telefonu kayıtlı kişiler</h3>
      <div class="mlist" id="wList"><p class="sub">Yükleniyor…</p></div>
      <div class="card info"><b>Uygulama içinde WhatsApp sohbetlerini okumak</b><p>WhatsApp kişisel hesaplar için resmî bir bağlantı izni vermiyor. Sohbetleri uygulama içinde okuyup yanıtlamak için <b>WhatsApp Business Platform</b> (işletme numarası) gerekir. İşletme numaran varsa bunu da bağlayabiliriz.</p></div>
    </div>`;
  if (isConnected()) { try { const r = await graph('/me/contacts?$top=200&$select=displayName,mobilePhone,businessPhones'); contacts = [...contacts, ...r.value.map(c => ({ name: c.displayName, phone: c.mobilePhone || c.businessPhones?.[0] || '' })).filter(c => c.phone)]; } catch {} }
  const list = m.querySelector('#wList');
  list.innerHTML = contacts.length ? contacts.map((c, i) => `<div class="mrow" data-i="${i}"><span class="avatar" style="width:30px;height:30px;font-size:12px;background:${colorFor(c.name)}">${esc(initials(c.name))}</span><span><b>${esc(c.name)}</b> · ${esc(c.phone)}</span><button class="btn small" style="color:#25d366">Yaz</button></div>`).join('') : '<p class="sub">Telefonu kayıtlı kişi yok. <a href="#kisiler">Kişiler</a> ekranından ekleyebilirsin.</p>';
  list.onclick = e => { const r = e.target.closest('[data-i]'); if (r) { m.querySelector('#wPhone').value = contacts[+r.dataset.i].phone; m.querySelector('#wText').focus(); } };
  m.querySelector('#wGo').onclick = () => { const p = m.querySelector('#wPhone').value, t = m.querySelector('#wText').value; if (normPhone(p).length < 10) { toast('Geçerli bir telefon numarası gir'); return; } open(links.whatsapp(t, p)); if (t) log('WhatsApp', t); };
  m.querySelector('#wAny').onclick = () => { const t = m.querySelector('#wText').value; if (!t.trim()) { toast('Önce mesajı yaz'); return; } open(links.whatsapp(t)); log('WhatsApp', t); };
}

// ---------- X (Twitter) ----------
function renderX(m) {
  const drafts = LS.get(K.drafts, []);
  m.innerHTML = `
    <div class="msg-wrap">
      <h2>X gönderisi hazırla</h2>
      <div class="card mcompose">
        <textarea id="xText" rows="6" placeholder="Ne oluyor?">${esc(st.text)}</textarea>
        <div class="mcount"><span id="xCount"></span><span class="xring"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="bgc"/><circle cx="18" cy="18" r="15" class="fg" id="xRing"/></svg></span></div>
        <div id="xParts"></div>
        <div class="msend"><button class="sendb" id="xPost" style="--c:#e7e9ea">𝕏 X'te paylaş</button><button class="sendb" id="xSave" style="--c:var(--c-home)">💾 Taslak kaydet</button></div>
      </div>
      <h3>Taslaklar (${drafts.length})</h3>
      <div class="mlist" id="xDrafts">${drafts.length ? drafts.map((d, i) => `<div class="mrow" data-d="${i}"><span>${esc(d.text.slice(0, 140))}${d.text.length > 140 ? '…' : ''}</span><small>${new Date(d.at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</small><button data-rmd="${i}" title="Sil">✕</button></div>`).join('') : '<p class="sub">Kaydedilmiş taslak yok</p>'}</div>
    </div>`;
  const ta = m.querySelector('#xText'), ring = m.querySelector('#xRing');
  const upd = () => {
    st.text = ta.value; const n = xLen(ta.value);
    m.querySelector('#xCount').textContent = `${n} / 280`;
    const c = 2 * Math.PI * 15; ring.style.strokeDasharray = c; ring.style.strokeDashoffset = c * (1 - Math.min(1, n / 280)); ring.style.stroke = n > 280 ? '#f87171' : n > 260 ? '#fbbf24' : '#38bdf8';
    const parts = n > 280 ? splitThread(ta.value) : [];
    m.querySelector('#xParts').innerHTML = parts.length ? `<p class="sub">280 karakteri aştığı için ${parts.length} gönderilik zincire bölündü. Her parçayı sırayla paylaş:</p>${parts.map((p, i) => `<div class="xpart"><span>${esc(p)}</span><button class="btn small" data-xp="${i}">${i ? 'Yanıt olarak paylaş' : 'İlkini paylaş'}</button></div>`).join('')}` : '';
    m.querySelectorAll('[data-xp]').forEach(b => b.onclick = () => { open(links.x(parts[+b.dataset.xp])); b.textContent = '✓ Açıldı'; });
  };
  ta.oninput = upd; upd();
  m.querySelector('#xPost').onclick = () => { const t = ta.value.trim(); if (!t) return toast('Önce gönderiyi yaz'); if (xLen(t) > 280) return toast('Uzun metin: aşağıdaki parçaları sırayla paylaş'); open(links.x(t)); log('X', t); };
  m.querySelector('#xSave').onclick = () => { const t = ta.value.trim(); if (!t) return; drafts.unshift({ id: uid(), text: t, at: Date.now() }); LS.set(K.drafts, drafts.slice(0, 100)); toast('Taslak kaydedildi'); renderX(m); };
  m.querySelector('#xDrafts').onclick = e => {
    const rm = e.target.closest('[data-rmd]'); if (rm) { e.stopPropagation(); drafts.splice(+rm.dataset.rmd, 1); LS.set(K.drafts, drafts); renderX(m); return; }
    const d = e.target.closest('[data-d]'); if (d) { ta.value = drafts[+d.dataset.d].text; upd(); ta.focus(); }
  };
}

// ---------- Tek gelen kutusu: e-posta + Telegram + gönderilenler ----------
const SRC = { mail: ['✉', 'var(--c-mail)'], telegram: ['✈', '#2aabee'], whatsapp: ['◉', '#25d366'], x: ['𝕏', '#9ca3af'], sms: ['💬', '#a78bfa'] };
let ibFilter = 'all', ibCache = { mail: [], at: 0 };
async function renderInbox(m) {
  m.innerHTML = `<div class="ib">
    <div class="ib-list"><header class="ib-head"><h2>Tek gelen kutusu</h2><button class="icon-btn" id="ibRef" title="Yenile">⟳</button></header>
      <div class="seg ib-f">${[['all', 'Tümü'], ['unread', 'Okunmamış'], ['mail', 'E-posta'], ['telegram', 'Telegram'], ['sent', 'Gönderilen']].map(([k, l]) => `<button data-f="${k}" class="${ibFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="ibItems" class="ib-items"><p class="sub" style="padding:16px">Yükleniyor…</p></div></div>
    <div class="ib-view" id="ibView"><div class="placeholder"><div><div class="big">📥</div>E-postalar, Telegram sohbetleri ve gönderdiğin mesajlar burada tek listede.</div></div></div></div>`;
  m.querySelector('.ib-f').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; ibFilter = b.dataset.f; m.querySelectorAll('.ib-f button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  m.querySelector('#ibRef').onclick = () => { ibCache.at = 0; load(true); };
  const items = () => {
    const tgChats = chats().map(c => ({ src: 'telegram', id: c.id, who: c.name, text: (c.last.out ? 'Sen: ' : '') + c.last.text, at: c.last.at, unread: c.unread > 0, badge: c.unread }));
    const sent = LS.get(K.hist, []).map((h, i) => ({ src: h.via, id: 'h' + i, who: { whatsapp: 'WhatsApp', x: 'X (Twitter)', sms: 'SMS', telegram: 'Telegram', mail: 'E-posta' }[h.via] || h.via, text: 'Sen: ' + h.text, at: h.at, sent: true }));
    return [...ibCache.mail, ...tgChats, ...sent].sort((a, b) => b.at - a.at)
      .filter(x => ibFilter === 'all' ? true : ibFilter === 'unread' ? x.unread : ibFilter === 'sent' ? x.sent : x.src === ibFilter && !x.sent);
  };
  const draw = () => {
    const box = m.querySelector('#ibItems'); if (!box) return;
    const list = items();
    box.innerHTML = list.length ? list.map((x, i) => `<button class="ib-row ${x.unread ? 'unread' : ''}" data-i="${i}"><span class="ib-src" style="--c:${SRC[x.src]?.[1] || '#888'}" title="${x.src}">${SRC[x.src]?.[0] || '•'}</span><span class="t"><b>${esc(x.who)}</b>${x.subject ? `<i>${esc(x.subject)}</i>` : ''}<small>${esc(String(x.text || '').slice(0, 110))}</small></span><span class="ib-r"><time>${relWhen(x.at)}</time>${x.badge ? `<em>${x.badge}</em>` : x.unread ? '<em class="dot"></em>' : ''}${x.acct ? `<small>${esc(x.acct)}</small>` : ''}</span></button>`).join('')
      : `<div class="placeholder" style="height:auto;padding:30px 16px">${ibFilter === 'all' ? 'Henüz bir şey yok. Posta’dan e-posta hesabı ya da Telegram’dan bot bağlayabilirsin.' : 'Bu filtrede öğe yok.'}</div>`;
    box.onclick = e => { const r = e.target.closest('[data-i]'); if (!r) return; box.querySelectorAll('.ib-row').forEach(x => x.classList.toggle('on', x === r)); openItem(list[+r.dataset.i]); };
  };
  async function load(force) {
    draw();
    if (LS.get(K.token, '')) pollTg().then(draw);
    if (!force && Date.now() - ibCache.at < 60000) return;
    try {
      const { connectedProviders } = await import('./mail-providers.js');
      const res = await Promise.all(connectedProviders().filter(p => !p.expired?.()).map(P => P.list(P.id === 'gmail' ? 'INBOX' : 'inbox').then(r => r.items.slice(0, 25).map(x => ({ src: 'mail', id: x.id, prov: P.id, acct: P.name, who: x.from?.name || x.from?.address || '', subject: x.subject || '(konu yok)', text: x.preview || '', at: +new Date(x.date), unread: !x.isRead }))).catch(() => [])));
      ibCache = { mail: res.flat(), at: Date.now() };
    } catch {}
    draw();
  }
  async function openItem(x) {
    const v = m.querySelector('#ibView');
    if (x.src === 'telegram' && !x.sent) { st.ch = 'telegram'; st.chat = x.id; st.root.querySelectorAll('.mch').forEach(b => b.classList.toggle('on', b.dataset.ch === 'telegram')); render(); return; }
    if (x.sent) { v.innerHTML = `<div class="ib-sent"><span class="ib-src big" style="--c:${SRC[x.src]?.[1]}">${SRC[x.src]?.[0]}</span><h3>${esc(x.who)} ile gönderildi</h3><small class="sub">${new Date(x.at).toLocaleString('tr-TR')}</small><p>${esc(x.text.replace(/^Sen: /, '')).replace(/\n/g, '<br>')}</p><button class="btn" id="ibAgain">↻ Yeniden yaz</button></div>`; v.querySelector('#ibAgain').onclick = () => { st.ch = 'compose'; st.text = x.text.replace(/^Sen: /, ''); render(); }; return; }
    v.innerHTML = '<p class="sub" style="padding:20px">Açılıyor…</p>';
    try {
      const { connectedProviders } = await import('./mail-providers.js');
      const P = connectedProviders().find(p => p.id === x.prov), msg = await P.get(x.id);
      if (!msg.isRead) { P.markRead(x.id, true).catch(() => {}); x.unread = false; draw(); }
      v.innerHTML = `<div class="ib-mail"><header><h3>${esc(msg.subject || '(konu yok)')}</h3><small>${esc(msg.from.name || '')} &lt;${esc(msg.from.address)}&gt; · ${new Date(msg.date).toLocaleString('tr-TR')} · ${esc(P.name)}</small>
        <div class="row"><button class="btn small" data-a="reply">↩ Yanıtla</button><button class="btn small" data-a="fwd">↪ İlet</button><button class="btn small ghost" data-a="open">Posta’da aç</button><button class="btn small ghost" data-a="task">☑ Görev yap</button></div></header>
        <iframe sandbox="allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer"></iframe></div>`;
      v.querySelector('iframe').srcdoc = `<base target="_blank"><style>body{font:14px/1.55 system-ui,sans-serif;color:#1d1f25;margin:16px}img{max-width:100%}</style>${msg.html || `<pre style="white-space:pre-wrap;font:inherit">${esc(msg.text || '')}</pre>`}`;
      v.querySelector('.row').onclick = async e => {
        const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
        if (a === 'reply' || a === 'fwd') openCompose({ mode: a === 'reply' ? 'reply' : 'forward', source: msg, provider: P.id });
        if (a === 'open') { const { openMessageById } = await import('./mail.js'); openMessageById(x.id, P.id); }
        if (a === 'task') { const { createTask } = await import('./tasks.js'); await createTask({ title: msg.subject || '(konu yok)', myDay: true, source: { kind: 'mail', id: x.id, provider: P.id, subject: msg.subject } }); toast('Görev oluşturuldu'); }
      };
    } catch (e) { v.innerHTML = `<p class="msg err" style="padding:20px">E-posta açılamadı: ${esc(e.message)}</p>`; }
  }
  load(false);
  st.poll = setInterval(() => { if (!document.hidden && st.root.isConnected && !st.root.hidden && st.ch === 'inbox') load(false); }, 30000);
}
const relWhen = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }); };
