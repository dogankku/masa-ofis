// Takvim modülü — ay / hafta / gün görünümü, tekrarlayan etkinlikler, hatırlatmalar
// Outlook takvimi (bağlıysa) + cihazdaki yerel etkinlikler
import { graph, isConnected } from './ms.js';
import { esc, toast, uid } from './store.js';
import { modal, confirmBox, popup } from './ui.js';
import { connectedProviders } from './mail-providers.js';
import { buildICS, icsFile } from './ics.js';

const K_LOCAL = 'masa-ofis-events', K_FIRED = 'masa-ofis-reminded';
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const local = { all: () => LS.get(K_LOCAL, []), save: l => LS.set(K_LOCAL, l) };
const DOW = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const HOUR = 46;
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hm = d => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const REC = { none: 'Tekrarlanmaz', daily: 'Her gün', weekdays: 'Hafta içi her gün', weekly: 'Her hafta', monthly: 'Her ay', yearly: 'Her yıl' };
const REM = [['-1', 'Hatırlatma yok'], ['0', 'Başlarken'], ['5', '5 dakika önce'], ['15', '15 dakika önce'], ['30', '30 dakika önce'], ['60', '1 saat önce'], ['1440', '1 gün önce']];
const COLORS = ['#f472b6', '#a78bfa', '#34d399', '#fbbf24', '#fb7c4a', '#5b8cff'];

const fromGraph = e => ({
  id: e.id, source: 'outlook', title: e.subject || '(başlıksız)', allDay: e.isAllDay,
  start: e.isAllDay ? new Date(e.start.dateTime.slice(0, 10) + 'T00:00') : new Date(e.start.dateTime + 'Z'),
  end: e.isAllDay ? new Date(e.end.dateTime.slice(0, 10) + 'T00:00') : new Date(e.end.dateTime + 'Z'),
  location: e.location?.displayName || '', attendees: (e.attendees || []).map(a => a.emailAddress?.address).filter(Boolean), color: '#38bdf8', remind: e.isReminderOn ? e.reminderMinutesBeforeStart : -1, recurring: e.type === 'occurrence', link: e.webLink,
});
// Yerel tekrarları aralık içinde aç
function expandLocal(e, from, to) {
  const s0 = new Date(e.start), dur = new Date(e.end) - s0, until = e.until ? new Date(e.until + 'T23:59') : null;
  const base = { ...e, source: 'local', color: e.color || COLORS[0], recurring: e.rec && e.rec !== 'none' };
  if (!e.rec || e.rec === 'none') return s0 < to && new Date(e.end) > from ? [{ ...base, start: s0, end: new Date(e.end) }] : [];
  const out = []; let d = new Date(s0), n = 0;
  const skip = new Set(e.exdates || []);
  while (d < to && n < 3000 && (!until || d <= until)) {
    const ok = e.rec !== 'weekdays' || (d.getDay() > 0 && d.getDay() < 6);
    if (ok && d.getTime() + dur > from.getTime() && !skip.has(ymd(d))) out.push({ ...base, start: new Date(d), end: new Date(d.getTime() + dur), occ: ymd(d) });
    n++;
    if (e.rec === 'daily' || e.rec === 'weekdays') d = addDays(d, 1);
    else if (e.rec === 'weekly') d = addDays(d, 7);
    else if (e.rec === 'monthly') d = new Date(s0.getFullYear(), s0.getMonth() + n, s0.getDate(), s0.getHours(), s0.getMinutes());
    else d = new Date(s0.getFullYear() + n, s0.getMonth(), s0.getDate(), s0.getHours(), s0.getMinutes());
  }
  return out;
}

export async function eventsBetween(from, to) {
  const out = local.all().flatMap(e => expandLocal(e, from, to));
  if (isConnected()) {
    try {
      let url = `/me/calendarview?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$top=250&$select=id,subject,start,end,isAllDay,location,webLink,isReminderOn,reminderMinutesBeforeStart,type,attendees&$orderby=start/dateTime`;
      while (url) { const r = await graph(url); out.push(...r.value.map(fromGraph)); url = r['@odata.nextLink']; }
    } catch (e) { if (!e.needLogin) toast('Outlook takvimi yüklenemedi: ' + e.message); }
  }
  return out.sort((a, b) => a.start - b.start);
}

let st = null;
export function showCalendar(root) {
  if (!st || st.root !== root) st = { root, view: LS.get('masa-ofis-cal-view', 'month'), cur: startOfDay(new Date()), sel: startOfDay(new Date()), events: [] };
  root.innerHTML = `
    <div class="cal">
      <div class="cal-main">
        <div class="cal-head">
          <h2 id="calTitle"></h2>
          <button class="icon-btn" data-nav="-1" title="Önceki">‹</button>
          <button class="btn small" data-nav="0">Bugün</button>
          <button class="icon-btn" data-nav="1" title="Sonraki">›</button>
          <span class="spacer"></span>
          <div class="seg">${[['day', 'Gün'], ['week', 'Hafta'], ['month', 'Ay']].map(([k, l]) => `<button data-view="${k}" class="${st.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <button class="btn grad small" id="calNew">+ Etkinlik</button>
        </div>
        <div id="calBody" class="cal-body"></div>
        <p class="cal-src">${isConnected() ? '● Outlook takvimi bağlı' : 'Yalnızca bu cihaz · <a href="#posta">Outlook bağla</a>'} · <a href="#" id="calNotif">Bildirimleri aç</a></p>
      </div>
      <aside class="cal-side">
        <p class="eyebrow" id="selDow"></p><h3 id="selDate"></h3>
        <div class="agenda" id="agenda"></div>
      </aside>
    </div>`;
  root.querySelector('.cal-head').onclick = e => {
    const v = e.target.closest('[data-view]')?.dataset.view;
    if (v) { st.view = v; LS.set('masa-ofis-cal-view', v); root.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v)); return load(); }
    const n = e.target.closest('[data-nav]')?.dataset.nav; if (n == null) return;
    if (n === '0') { st.cur = startOfDay(new Date()); st.sel = startOfDay(new Date()); }
    else { const k = +n; st.cur = st.view === 'month' ? new Date(st.cur.getFullYear(), st.cur.getMonth() + k, 1) : addDays(st.cur, k * (st.view === 'week' ? 7 : 1)); if (st.view !== 'month') st.sel = st.cur; }
    load();
  };
  root.querySelector('#calNew').onclick = () => editEvent({ start: at(st.sel, 9), end: at(st.sel, 10) });
  root.querySelector('#calNotif').onclick = async e => { e.preventDefault(); if (!('Notification' in window)) return toast('Bu tarayıcı bildirimleri desteklemiyor'); const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Hatırlatma bildirimleri açık' : 'Bildirim izni verilmedi'); };
  load();
}
const at = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

function range() {
  if (st.view === 'month') { const f = new Date(st.cur.getFullYear(), st.cur.getMonth(), 1); const s = addDays(f, -((f.getDay() + 6) % 7)); return [s, addDays(s, 42)]; }
  if (st.view === 'week') { const s = addDays(startOfDay(st.cur), -((st.cur.getDay() + 6) % 7)); return [s, addDays(s, 7)]; }
  const s = startOfDay(st.cur); return [s, addDays(s, 1)];
}
async function load() {
  const [from, to] = range();
  st.from = from; st.to = to;
  const t = st.root.querySelector('#calTitle');
  t.textContent = st.view === 'month' ? st.cur.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })
    : st.view === 'week' ? `${from.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} – ${addDays(to, -1).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}`
    : st.cur.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
  render();
  st.events = await eventsBetween(from, to);
  render();
}
function render() { st.view === 'month' ? renderMonth() : renderTimeGrid(st.view === 'week' ? 7 : 1); renderSide(); }
const onDay = (e, d) => { const next = addDays(startOfDay(d), 1); return e.start < next && (e.end > startOfDay(d) || sameDay(e.start, d)); };

function renderMonth() {
  const today = new Date();
  let h = '<div class="cal-grid">' + DOW.map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = addDays(st.from, i), evs = st.events.filter(e => onDay(e, d));
    h += `<div class="day ${d.getMonth() !== st.cur.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''} ${sameDay(d, st.sel) ? 'sel' : ''}" data-d="${ymd(d)}">
      <span class="d">${d.getDate()}</span>
      ${evs.slice(0, 3).map(e => `<span class="ev" data-ev="${esc(e.id)}" data-occ="${e.occ || ''}" style="--ec:${e.color}">${e.recurring ? '↻ ' : ''}${e.allDay ? '' : hm(e.start) + ' '}${esc(e.title)}</span>`).join('')}
      ${evs.length > 3 ? `<span class="ev more" style="--ec:#8c90a0">+${evs.length - 3} daha</span>` : ''}
    </div>`;
  }
  const body = st.root.querySelector('#calBody'); body.innerHTML = h + '</div>';
  body.onclick = e => { const ev = e.target.closest('[data-ev]'); if (ev) return showEvent(ev); const d = e.target.closest('.day'); if (d) { st.sel = new Date(d.dataset.d + 'T00:00'); renderMonth(); renderSide(); } };
  body.ondblclick = e => { const d = e.target.closest('.day'); if (d && !e.target.closest('[data-ev]')) { const day = new Date(d.dataset.d + 'T00:00'); editEvent({ start: at(day, 9), end: at(day, 10) }); } };
}

function renderTimeGrid(n) {
  const today = new Date(), days = Array.from({ length: n }, (_, i) => addDays(st.from, i));
  const allDay = days.map(d => st.events.filter(e => e.allDay && onDay(e, d)));
  let h = `<div class="tg" style="--n:${n}"><div class="tg-head"><div></div>${days.map((d, i) => `<div class="tg-dh ${sameDay(d, today) ? 'today' : ''}" data-d="${ymd(d)}"><small>${DOW[(d.getDay() + 6) % 7]}</small><b>${d.getDate()}</b></div>`).join('')}</div>
    <div class="tg-all"><div class="tg-lbl">Tüm gün</div>${allDay.map(evs => `<div>${evs.map(e => `<span class="ev" data-ev="${esc(e.id)}" data-occ="${e.occ || ''}" style="--ec:${e.color}">${esc(e.title)}</span>`).join('')}</div>`).join('')}</div>
    <div class="tg-scroll"><div class="tg-body"><div class="tg-hours">${Array.from({ length: 24 }, (_, i) => `<div>${String(i).padStart(2, '0')}:00</div>`).join('')}</div>`;
  for (const d of days) {
    const evs = st.events.filter(e => !e.allDay && onDay(e, d)).map(e => ({ e, s: Math.max(0, (e.start - startOfDay(d)) / 60000), en: Math.min(1440, (e.end - startOfDay(d)) / 60000) }));
    // çakışanları yan yana diz
    evs.sort((a, b) => a.s - b.s); const cols = [];
    for (const x of evs) { let c = cols.findIndex(end => end <= x.s); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = x.en; x.c = c; }
    const nc = Math.max(1, cols.length);
    h += `<div class="tg-col ${sameDay(d, today) ? 'today' : ''}" data-d="${ymd(d)}">${Array.from({ length: 24 }, () => '<i></i>').join('')}
      ${evs.map(x => `<div class="tev" data-ev="${esc(x.e.id)}" data-occ="${x.e.occ || ''}" style="--ec:${x.e.color};top:${x.s / 60 * HOUR}px;height:${Math.max(20, (x.en - x.s) / 60 * HOUR - 2)}px;left:${x.c / nc * 100}%;width:${100 / nc}%"><b>${x.e.recurring ? '↻ ' : ''}${esc(x.e.title)}</b><small>${hm(x.e.start)} – ${hm(x.e.end)}${x.e.location ? ' · ' + esc(x.e.location) : ''}</small></div>`).join('')}
      ${sameDay(d, today) ? `<div class="now" style="top:${(today.getHours() * 60 + today.getMinutes()) / 60 * HOUR}px"></div>` : ''}
    </div>`;
  }
  const body = st.root.querySelector('#calBody'); body.innerHTML = h + '</div></div></div>';
  const sc = body.querySelector('.tg-scroll'); sc.scrollTop = 7 * HOUR;
  body.onclick = e => { const ev = e.target.closest('[data-ev]'); if (ev) return showEvent(ev); const dh = e.target.closest('.tg-dh'); if (dh) { st.cur = new Date(dh.dataset.d + 'T00:00'); st.sel = st.cur; st.view = 'day'; LS.set('masa-ofis-cal-view', 'day'); st.root.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === 'day')); load(); } };
  body.querySelectorAll('.tg-col').forEach(col => col.addEventListener('dblclick', e => {
    if (e.target.closest('.tev')) return;
    const r = col.getBoundingClientRect(), mins = Math.floor((e.clientY - r.top) / HOUR * 2) * 30;
    const day = new Date(col.dataset.d + 'T00:00'); editEvent({ start: at(day, Math.floor(mins / 60), mins % 60), end: at(day, Math.floor(mins / 60) + 1, mins % 60) });
  }));
}

function renderSide() {
  const d = st.sel;
  st.root.querySelector('#selDow').textContent = d.toLocaleDateString('tr-TR', { weekday: 'long' });
  st.root.querySelector('#selDate').textContent = d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const evs = st.events.filter(e => onDay(e, d));
  const ag = st.root.querySelector('#agenda');
  ag.innerHTML = (evs.length ? evs.map(e => `
    <div class="item" style="--ec:${e.color}" data-ev="${esc(e.id)}" data-occ="${e.occ || ''}">
      <b>${e.recurring ? '↻ ' : ''}${esc(e.title)}</b>
      <small>${e.allDay ? 'Tüm gün' : `${hm(e.start)} – ${hm(e.end)}`}${e.location ? ' · ' + esc(e.location) : ''} · ${e.source === 'outlook' ? 'Outlook' : 'Bu cihaz'}${e.remind >= 0 ? ' · 🔔' : ''}</small>
    </div>`).join('') : '<p style="color:var(--muted);margin:0">Bu gün için etkinlik yok.</p>') + `<button class="btn small" id="sideAdd" style="margin-top:6px">+ Bu güne etkinlik ekle</button>`;
  ag.onclick = e => { const it = e.target.closest('[data-ev]'); if (it) showEvent(it); };
  ag.querySelector('#sideAdd').onclick = () => editEvent({ start: at(d, 9), end: at(d, 10) });
}

function findEvent(node) { return st.events.find(e => e.id === node.dataset.ev && (e.occ || '') === (node.dataset.occ || '')); }
function showEvent(node) {
  const e = findEvent(node); if (!e) return;
  const items = [
    { label: `<b>${esc(e.title)}</b>`, run: () => {} },
    { label: `🕒 ${e.allDay ? 'Tüm gün' : `${e.start.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })} – ${hm(e.end)}`}`, run: () => {} },
    ...(e.location ? [{ label: `📍 ${esc(e.location)}`, run: () => {} }] : []),
    ...(e.recurring ? [{ label: '↻ Tekrarlayan etkinlik', run: () => {} }] : []),
    ...(e.attendees?.length ? [{ label: `👥 ${esc(e.attendees.slice(0, 4).join(', '))}${e.attendees.length > 4 ? ` +${e.attendees.length - 4}` : ''}`, run: () => {} }] : []),
    ...(e.organizer ? [{ label: `Düzenleyen: ${esc(e.organizer)}`, run: () => {} }] : []),
    '-',
  ];
  if (e.source === 'local') {
    const orig = local.all().find(x => x.id === e.id);
    items.push({ label: '✎ Düzenle', run: () => editEvent(orig) });
    if (e.recurring) items.push({ label: '🗑 Yalnızca bu tekrarı sil', run: () => { orig.exdates = [...(orig.exdates || []), e.occ]; local.save(local.all().map(x => x.id === orig.id ? orig : x)); toast('Bu tekrar silindi'); load(); } });
    items.push({ label: e.recurring ? '🗑 Tüm seriyi sil' : '🗑 Sil', run: async () => {
      const inv = orig.attendees?.length && !orig.organizer;
      if (await confirmBox('Etkinlik silinsin mi?', inv ? `${e.title} · Katılımcılara iptal bildirimi gönderilir.` : e.title, 'Sil')) {
        local.save(local.all().filter(x => x.id !== e.id));
        if (inv) sendInvite(orig, 'CANCEL').catch(err => toast('İptal bildirimi gönderilemedi: ' + err.message));
        toast('Silindi'); load();
      } } });
  } else {
    if (e.link) items.push({ label: '↗ Outlook\'ta aç', run: () => window.open(e.link, '_blank', 'noopener') });
    items.push({ label: '🗑 Sil', run: async () => { if (await confirmBox('Outlook etkinliği silinsin mi?', e.title, 'Sil')) { try { await graph(`/me/events/${e.id}`, { method: 'DELETE' }); toast('Silindi'); load(); } catch (err) { toast('Silinemedi: ' + err.message); } } } });
  }
  popup(node, items);
}

async function editEvent(ev = {}) {
  const s = ev.start ? new Date(ev.start) : at(st.sel, 9), en = ev.end ? new Date(ev.end) : at(st.sel, 10);
  const isNew = !ev.id;
  const v = await modal(isNew ? 'Yeni etkinlik' : 'Etkinliği düzenle', [
    { name: 'title', label: 'Başlık', value: ev.title || '', placeholder: 'ör. Müşteri görüşmesi' },
    { name: 'date', label: 'Tarih', type: 'date', value: ymd(s) },
    { name: 'start', label: 'Başlangıç', type: 'time', value: hhmm(s) }, { name: 'end', label: 'Bitiş', type: 'time', value: hhmm(en) },
    { name: 'allDay', label: 'Tüm gün', type: 'checkbox', value: !!ev.allDay },
    { name: 'location', label: 'Konum', value: ev.location || '' },
    { name: 'attendees', label: 'Katılımcılar (e-posta, virgülle) — davet gönderilir', value: (ev.attendees || []).join(', '), placeholder: 'ali@ornek.com, ayse@ornek.com' },
    { name: 'rec', label: 'Tekrar', type: 'select', options: Object.entries(REC), value: ev.rec || 'none' },
    { name: 'until', label: 'Tekrar bitişi (isteğe bağlı)', type: 'date', value: ev.until || '' },
    { name: 'remind', label: 'Hatırlatma', type: 'select', options: REM, value: String(ev.remind ?? 15) },
    ...(isNew && isConnected() ? [{ name: 'where', label: 'Takvim', type: 'select', options: [['outlook', 'Outlook takvimi'], ['local', 'Bu cihaz']] }] : []),
  ], { ok: isNew ? 'Ekle' : 'Kaydet' });
  if (!v) return;
  if (!v.title.trim()) { toast('Başlık yazın'); return; }
  const attendees = v.attendees.split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  const badA = attendees.find(a => !/^\S+@\S+\.\S+$/.test(a)); if (badA) { toast('Geçersiz e-posta: ' + badA); return; }
  const allDay = v.allDay, start = allDay ? new Date(v.date + 'T00:00') : new Date(`${v.date}T${v.start || '09:00'}`);
  let end = allDay ? addDays(start, 1) : new Date(`${v.date}T${v.end || '10:00'}`); if (end <= start) end = new Date(start.getTime() + 3600e3);
  try {
    if ((v.where || 'local') === 'outlook') {
      const iso = d => d.toISOString().slice(0, 19);
      const body = { subject: v.title, isAllDay: allDay, start: { dateTime: allDay ? v.date + 'T00:00:00' : iso(start), timeZone: 'UTC' }, end: { dateTime: allDay ? ymd(end) + 'T00:00:00' : iso(end), timeZone: 'UTC' }, location: { displayName: v.location }, isReminderOn: v.remind !== '-1', reminderMinutesBeforeStart: Math.max(0, +v.remind) };
      if (v.rec !== 'none') {
        const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const pattern = { daily: { type: 'daily', interval: 1 }, weekdays: { type: 'weekly', interval: 1, daysOfWeek: days.slice(1, 6) }, weekly: { type: 'weekly', interval: 1, daysOfWeek: [days[start.getDay()]] }, monthly: { type: 'absoluteMonthly', interval: 1, dayOfMonth: start.getDate() }, yearly: { type: 'absoluteYearly', interval: 1, dayOfMonth: start.getDate(), month: start.getMonth() + 1 } }[v.rec];
        body.recurrence = { pattern, range: v.until ? { type: 'endDate', startDate: v.date, endDate: v.until } : { type: 'noEnd', startDate: v.date } };
      }
      if (attendees.length) body.attendees = attendees.map(a => ({ emailAddress: { address: a }, type: 'required' }));
      await graph('/me/events', { method: 'POST', body }); // Outlook davetleri kendisi gönderir
    } else {
      const item = { ...ev, id: ev.id || uid(), title: v.title.trim(), allDay, start: start.toISOString(), end: end.toISOString(), location: v.location, rec: v.rec, until: v.until || '', remind: +v.remind, exdates: ev.exdates || [], color: ev.color || COLORS[local.all().length % COLORS.length], attendees, uid: ev.uid || (uid() + '@masa-ofis'), seq: ev.id ? (ev.seq || 0) + 1 : 0 };
      delete item.source; delete item.recurring; delete item.occ;
      local.save([...local.all().filter(x => x.id !== item.id), item]);
      if (attendees.length && !item.organizer) {
        try { await sendInvite(item, 'REQUEST'); toast(`Davet ${attendees.length} kişiye gönderildi`); }
        catch (err) { toast('Etkinlik kaydedildi ama davet gönderilemedi: ' + err.message); }
      }
    }
    toast(isNew ? 'Etkinlik eklendi' : 'Etkinlik güncellendi');
    st.sel = startOfDay(start); if (st.view !== 'month') st.cur = st.sel;
    load();
  } catch (err) { toast('Kaydedilemedi: ' + err.message); }
}

// ---------- Hatırlatmalar (uygulama açıkken) ----------
async function checkReminders() {
  const now = new Date();
  const evs = await eventsBetween(addDays(now, -1), addDays(now, 2));
  const fired = LS.get(K_FIRED, {});
  for (const e of evs) {
    if (!(e.remind >= 0) || e.allDay) continue;
    const when = e.start.getTime() - e.remind * 60000, key = e.id + '|' + (e.occ || e.start.toISOString());
    if (fired[key] || now < when || now - e.start > 10 * 60000) continue;
    fired[key] = Date.now();
    const body = `${hm(e.start)}${e.location ? ' · ' + e.location : ''}`;
    toast(`🔔 ${e.title} · ${body}`);
    try { new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=').play().catch(() => {}); } catch {}
    if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('Masa Ofis · ' + e.title, { body, icon: 'icons/icon.svg', tag: key }); } catch {} }
  }
  for (const k of Object.keys(fired)) if (Date.now() - fired[k] > 7 * 864e5) delete fired[k];
  LS.set(K_FIRED, fired);
}
let remTimer = null;
export function startReminders() { if (remTimer) return; checkReminders(); remTimer = setInterval(checkReminders, 30000); }

export async function todayEvents() {
  const d = startOfDay(new Date());
  return eventsBetween(d, addDays(d, 1));
}

// ---------- Davetler (yerel etkinlik → e-postayla .ics) ----------
const RRULE = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
async function sendInvite(ev, method) {
  const P = connectedProviders().find(p => p.id === localStorage.getItem('masa-ofis-mail-active') && !p.expired?.()) || connectedProviders().find(p => !p.expired?.());
  if (!P) throw new Error('Davet göndermek için Posta\'dan bir e-posta hesabı bağla');
  const me = await P.email();
  let ics = buildICS({ method, uid: ev.uid, seq: ev.seq || 0, title: ev.title, start: new Date(ev.start), end: new Date(ev.end), allDay: ev.allDay, location: ev.location, organizer: { address: me }, attendees: ev.attendees });
  if (ev.rec && ev.rec !== 'none' && method === 'REQUEST') ics = ics.replace('BEGIN:VEVENT\r\n', `BEGIN:VEVENT\r\nRRULE:${RRULE[ev.rec]}${ev.until ? ';UNTIL=' + ev.until.replace(/-/g, '') + 'T235959Z' : ''}\r\n`);
  const when = ev.allDay ? new Date(ev.start).toLocaleDateString('tr-TR', { dateStyle: 'full' }) : new Date(ev.start).toLocaleString('tr-TR', { dateStyle: 'full', timeStyle: 'short' });
  const subject = (method === 'CANCEL' ? 'İptal: ' : ev.seq ? 'Güncellendi: ' : 'Davet: ') + ev.title;
  const html = `<p>${method === 'CANCEL' ? 'Bu toplantı iptal edildi.' : 'Toplantıya davetlisiniz.'}</p><p><b>${esc(ev.title)}</b><br>🕒 ${esc(when)}${ev.location ? `<br>📍 ${esc(ev.location)}` : ''}<br>Düzenleyen: ${esc(me)}</p>${method === 'CANCEL' ? '' : '<p>Takvim uygulamanızda (Gmail, Outlook, Apple) “Evet / Belki / Hayır” ile yanıtlayabilirsiniz.</p>'}`;
  await P.send({ mode: 'new', to: ev.attendees, cc: [], subject, html, files: [icsFile(ics, method)] });
}
// Gelen davet kabul edilince yerel takvime ekle (aynı UID varsa güncelle)
export function addLocalEvent({ uid: u, title, start, end, allDay, location, organizer }) {
  const list = local.all(), old = list.find(x => x.uid && x.uid === u);
  const item = { ...(old || {}), id: old?.id || uid(), uid: u, title: title || '(toplantı)', start: new Date(start).toISOString(), end: new Date(end).toISOString(), allDay: !!allDay, location: location || '', rec: 'none', until: '', remind: 15, exdates: [], color: old?.color || '#38bdf8', organizer: organizer || '', attendees: [] };
  local.save([...list.filter(x => x.id !== item.id), item]);
  if (st) load();
}
export function removeLocalByUid(u) { local.save(local.all().filter(x => x.uid !== u)); if (st) load(); }
