// iCalendar (.ics) — toplantı daveti (REQUEST) ve katılım yanıtı (REPLY)
// Gmail, Outlook, Apple Takvim bu biçimi tanır.

const unfold = s => s.replace(/\r?\n[ \t]/g, '');
const unesc = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
const escT = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
function parseDate(v, params) {
  if (/VALUE=DATE/i.test(params) || /^\d{8}$/.test(v)) return { date: new Date(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8)), allDay: true };
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v); if (!m) return { date: new Date(v), allDay: false };
  const a = m.slice(1, 7).map(Number);
  return { date: m[7] ? new Date(Date.UTC(a[0], a[1] - 1, a[2], a[3], a[4], a[5])) : new Date(a[0], a[1] - 1, a[2], a[3], a[4], a[5]), allDay: false };
}
export function parseICS(text) {
  const lines = unfold(text).split(/\r?\n/);
  const method = (lines.find(l => /^METHOD:/i.test(l)) || '').split(':')[1]?.trim().toUpperCase() || 'PUBLISH';
  const ev = { method, attendees: [] }; let inEv = false;
  for (const l of lines) {
    if (/^BEGIN:VEVENT/i.test(l)) { inEv = true; continue; }
    if (/^END:VEVENT/i.test(l)) break;
    if (!inEv) continue;
    const i = l.indexOf(':'); if (i < 0) continue;
    const head = l.slice(0, i), val = l.slice(i + 1), [name, ...ps] = head.split(';'), params = ps.join(';');
    switch (name.toUpperCase()) {
      case 'UID': ev.uid = val; break;
      case 'SUMMARY': ev.title = unesc(val); break;
      case 'LOCATION': ev.location = unesc(val); break;
      case 'DESCRIPTION': ev.desc = unesc(val); break;
      case 'SEQUENCE': ev.seq = +val || 0; break;
      case 'DTSTART': { const d = parseDate(val, params); ev.start = d.date; ev.allDay = d.allDay; break; }
      case 'DTEND': ev.end = parseDate(val, params).date; break;
      case 'ORGANIZER': ev.organizer = { address: val.replace(/^mailto:/i, ''), name: unesc((/CN="?([^";]+)"?/i.exec(params) || [])[1] || '') }; break;
      case 'ATTENDEE': ev.attendees.push({ address: val.replace(/^mailto:/i, ''), status: (/PARTSTAT=([^;]+)/i.exec(params) || [])[1] || '' }); break;
    }
  }
  if (!ev.end && ev.start) ev.end = new Date(ev.start.getTime() + (ev.allDay ? 864e5 : 3600e3));
  return ev.uid && ev.start ? ev : null;
}

const utc = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const day = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const fold = l => { const out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); } out.push(l); return out.join('\r\n'); };

// method: REQUEST (davet) | REPLY (yanıt) | CANCEL
export function buildICS({ method = 'REQUEST', uid, seq = 0, title, start, end, allDay = false, location = '', desc = '', organizer, attendees = [], me, partstat }) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Masa Ofis//TR', 'CALSCALE:GREGORIAN', `METHOD:${method}`, 'BEGIN:VEVENT', `UID:${uid}`, `SEQUENCE:${seq}`, `DTSTAMP:${utc(new Date())}`,
    allDay ? `DTSTART;VALUE=DATE:${day(start)}` : `DTSTART:${utc(start)}`, allDay ? `DTEND;VALUE=DATE:${day(end)}` : `DTEND:${utc(end)}`,
    `SUMMARY:${escT(title)}`];
  if (location) L.push(`LOCATION:${escT(location)}`);
  if (desc) L.push(`DESCRIPTION:${escT(desc)}`);
  if (organizer) L.push(`ORGANIZER${organizer.name ? `;CN="${organizer.name.replace(/"/g, '')}"` : ''}:mailto:${organizer.address}`);
  if (method === 'REPLY') L.push(`ATTENDEE;PARTSTAT=${partstat};RSVP=FALSE:mailto:${me}`);
  else for (const a of attendees) L.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a}`);
  if (method === 'CANCEL') L.push('STATUS:CANCELLED');
  L.push('END:VEVENT', 'END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
export const icsFile = (text, method) => new File([text], method === 'REPLY' ? 'yanit.ics' : 'davet.ics', { type: `text/calendar; method=${method}; charset=UTF-8` });
export const PARTSTAT = { accept: 'ACCEPTED', tentative: 'TENTATIVE', decline: 'DECLINED' };
export const PART_LABEL = { accept: 'Kabul edildi', tentative: 'Belki', decline: 'Reddedildi' };
