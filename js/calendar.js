// Takvim modülü — Outlook takvimi (bağlıysa) + cihazdaki yerel etkinlikler
import { graph, isConnected } from './ms.js';
import { esc, toast, uid } from './store.js';

const K_LOCAL = 'masa-ofis-events';
const local = {
  all() { try { return JSON.parse(localStorage.getItem(K_LOCAL)) || []; } catch { return []; } },
  save(list) { try { localStorage.setItem(K_LOCAL, JSON.stringify(list)); } catch {} },
};
const DOW = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hm = d => d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

// Graph tarihleri UTC döner ("Z" eki olmadan)
const fromGraph = e => ({
  id: e.id, source: 'outlook', title: e.subject || '(başlıksız)', allDay: e.isAllDay,
  start: e.isAllDay ? new Date(e.start.dateTime.slice(0, 10) + 'T00:00') : new Date(e.start.dateTime + 'Z'),
  end: e.isAllDay ? new Date(e.end.dateTime.slice(0, 10) + 'T00:00') : new Date(e.end.dateTime + 'Z'),
  location: e.location?.displayName || '', color: '#38bdf8', link: e.webLink,
});
const fromLocal = e => ({ ...e, source: 'local', start: new Date(e.start), end: new Date(e.end), color: '#f472b6' });

export async function eventsBetween(from, to) {
  const out = local.all().map(fromLocal).filter(e => e.end >= from && e.start < to);
  if (isConnected()) {
    try {
      let url = `/me/calendarview?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$top=200&$select=id,subject,start,end,isAllDay,location,webLink&$orderby=start/dateTime`;
      while (url) { const r = await graph(url); out.push(...r.value.map(fromGraph)); url = r['@odata.nextLink']; }
    } catch (e) { if (!e.needLogin) toast('Outlook takvimi yüklenemedi: ' + e.message); }
  }
  return out.sort((a, b) => a.start - b.start);
}

let st = null;
export function showCalendar(root) {
  if (!st || st.root !== root) st = { root, month: startOfDay(new Date()), sel: startOfDay(new Date()), events: [] };
  st.month.setDate(1);
  root.innerHTML = `
    <div class="cal">
      <div class="cal-main">
        <div class="cal-head">
          <h2 id="calTitle"></h2>
          <button class="icon-btn" data-nav="-1" title="Önceki ay">‹</button>
          <button class="btn small" data-nav="0">Bugün</button>
          <button class="icon-btn" data-nav="1" title="Sonraki ay">›</button>
          <span class="spacer"></span>
          <span class="sync-state">${isConnected() ? '● Outlook takvimi bağlı' : 'Yalnızca bu cihaz · <a href="#posta">Outlook bağla</a>'}</span>
        </div>
        <div class="cal-grid" id="calGrid"></div>
      </div>
      <aside class="cal-side">
        <p class="eyebrow" id="selDow"></p><h3 id="selDate"></h3>
        <div class="agenda" id="agenda"></div>
        <form class="evform" id="evForm">
          <b>Etkinlik ekle</b>
          <input name="title" placeholder="Başlık" required maxlength="200">
          <div class="two"><input name="date" type="date" required><select name="where">${isConnected() ? '<option value="outlook">Outlook takvimi</option>' : ''}<option value="local">Bu cihaz</option></select></div>
          <div class="two"><input name="start" type="time" value="09:00"><input name="end" type="time" value="10:00"></div>
          <input name="location" placeholder="Konum (isteğe bağlı)">
          <label style="display:flex;gap:8px;align-items:center;color:var(--muted);font-size:13px"><input type="checkbox" name="allDay"> Tüm gün</label>
          <button class="btn grad">Ekle</button>
        </form>
      </aside>
    </div>`;
  root.querySelector('.cal-head').onclick = e => {
    const n = e.target.closest('[data-nav]')?.dataset.nav; if (n == null) return;
    if (n === '0') { st.month = startOfDay(new Date()); st.month.setDate(1); st.sel = startOfDay(new Date()); }
    else st.month = new Date(st.month.getFullYear(), st.month.getMonth() + +n, 1);
    load();
  };
  root.querySelector('#calGrid').onclick = e => { const d = e.target.closest('.day'); if (d) { st.sel = new Date(d.dataset.d + 'T00:00'); renderGrid(); renderSide(); } };
  root.querySelector('#evForm').onsubmit = addEvent;
  load();
}

async function load() {
  const first = new Date(st.month), offset = (first.getDay() + 6) % 7;
  st.gridStart = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
  st.gridEnd = new Date(st.gridStart.getFullYear(), st.gridStart.getMonth(), st.gridStart.getDate() + 42);
  st.root.querySelector('#calTitle').textContent = st.month.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
  renderGrid(); renderSide();
  st.events = await eventsBetween(st.gridStart, st.gridEnd);
  renderGrid(); renderSide();
}

const onDay = (e, d) => { const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return e.start < next && (e.end > d || sameDay(e.start, d)); };

function renderGrid() {
  const today = new Date();
  let h = DOW.map(d => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = new Date(st.gridStart.getFullYear(), st.gridStart.getMonth(), st.gridStart.getDate() + i);
    const evs = st.events.filter(e => onDay(e, d));
    h += `<div class="day ${d.getMonth() !== st.month.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''} ${sameDay(d, st.sel) ? 'sel' : ''}" data-d="${ymd(d)}">
      <span class="d">${d.getDate()}</span>
      ${evs.slice(0, 3).map(e => `<span class="ev" style="--ec:${e.color}">${e.allDay ? '' : hm(e.start) + ' '}${esc(e.title)}</span>`).join('')}
      ${evs.length > 3 ? `<span class="ev" style="--ec:#8c90a0">+${evs.length - 3} daha</span>` : ''}
    </div>`;
  }
  st.root.querySelector('#calGrid').innerHTML = h;
}

function renderSide() {
  const d = st.sel;
  st.root.querySelector('#selDow').textContent = d.toLocaleDateString('tr-TR', { weekday: 'long' });
  st.root.querySelector('#selDate').textContent = d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  st.root.querySelector('#evForm').date.value = ymd(d);
  const evs = st.events.filter(e => onDay(e, d));
  st.root.querySelector('#agenda').innerHTML = evs.length ? evs.map(e => `
    <div class="item" style="--ec:${e.color}">
      <button class="x" data-del="${esc(e.id)}" data-src="${e.source}" title="Sil">✕</button>
      <b>${esc(e.title)}</b>
      <small>${e.allDay ? 'Tüm gün' : `${hm(e.start)} – ${hm(e.end)}`}${e.location ? ' · ' + esc(e.location) : ''} · ${e.source === 'outlook' ? 'Outlook' : 'Bu cihaz'}</small>
    </div>`).join('') : '<p style="color:var(--muted);margin:0">Bu gün için etkinlik yok.</p>';
  st.root.querySelector('#agenda').onclick = async e => {
    const b = e.target.closest('[data-del]'); if (!b || !confirm('Etkinlik silinsin mi?')) return;
    try {
      if (b.dataset.src === 'outlook') await graph(`/me/events/${b.dataset.del}`, { method: 'DELETE' });
      else local.save(local.all().filter(x => x.id !== b.dataset.del));
      toast('Etkinlik silindi'); load();
    } catch (err) { toast('Silinemedi: ' + err.message); }
  };
}

async function addEvent(e) {
  e.preventDefault();
  const f = e.target, allDay = f.allDay.checked;
  const start = allDay ? new Date(f.date.value + 'T00:00') : new Date(`${f.date.value}T${f.start.value || '09:00'}`);
  let end = allDay ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1) : new Date(`${f.date.value}T${f.end.value || '10:00'}`);
  if (end <= start) end = new Date(start.getTime() + 3600e3);
  const btn = f.querySelector('button'); btn.disabled = true;
  try {
    if (f.where.value === 'outlook') {
      const iso = d => d.toISOString().slice(0, 19);
      await graph('/me/events', { method: 'POST', body: {
        subject: f.title.value, isAllDay: allDay,
        start: allDay ? { dateTime: f.date.value + 'T00:00:00', timeZone: 'UTC' } : { dateTime: iso(start), timeZone: 'UTC' },
        end: allDay ? { dateTime: ymd(end) + 'T00:00:00', timeZone: 'UTC' } : { dateTime: iso(end), timeZone: 'UTC' },
        location: { displayName: f.location.value },
      } });
    } else {
      local.save([...local.all(), { id: uid(), title: f.title.value, allDay, start: start.toISOString(), end: end.toISOString(), location: f.location.value }]);
    }
    toast('Etkinlik eklendi'); f.title.value = ''; f.location.value = ''; load();
  } catch (err) { toast('Eklenemedi: ' + err.message); }
  finally { btn.disabled = false; }
}

export async function todayEvents() {
  const d = startOfDay(new Date());
  return eventsBetween(d, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
}
export { hm };
