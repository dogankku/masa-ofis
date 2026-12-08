// Şirket modülü — şirket bilgileri, yükümlülük takvimi, belgeler, kurul toplantıları
import { esc, toast, uid, blobs, store, download } from './store.js';
import { scheduleSync } from './cloud.js';
import { modal, confirmBox, popup } from './ui.js';
import * as D from './company-data.js';
import { undoable } from './company-finance.js';
import { dueText, resetCompany } from './company.js';

const RECUR = { none: 'Tek sefer', monthly: 'Her ay', quarterly: 'Üç ayda bir', yearly: 'Her yıl' };
const roll = (s, r) => { const d = new Date(s + 'T12:00'); if (r === 'monthly') d.setMonth(d.getMonth() + 1); else if (r === 'quarterly') d.setMonth(d.getMonth() + 3); else if (r === 'yearly') d.setFullYear(d.getFullYear() + 1); return D.ymd(d); };
const size = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n > 1024 ? Math.round(n / 1024) + ' KB' : n ? n + ' B' : '';

export function renderCompany(ctx) {
  const { d, body, mutate } = ctx, p = d.profile, today = D.ymd();
  const filings = [...d.filings].sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  const meetings = [...d.meetings].sort((a, b) => b.date.localeCompare(a.date));
  const docs = [...d.docs].sort((a, b) => (a.expires || '9').localeCompare(b.expires || '9'));
  const tone = s => !s ? '' : s < today ? 'bad' : s <= D.addDays(today, 7) ? 'warn' : '';
  body.innerHTML = `<div class="co-grid">
    <section class="co-card"><header><h3>Şirket bilgileri</h3><button class="btn small" id="cpEdit">Düzenle</button></header>
      ${[['Unvan', p.legal], ['Vergi dairesi / VKN', [p.taxOffice, p.vkn].filter(Boolean).join(' · ')], ['MERSİS no', p.mersis], ['Kuruluş', D.dateTR(p.founded)], ['Adres', p.address], ['Telefon', p.phone], ['E-posta', p.email], ['IBAN', p.iban]].map(([k, v]) => `<div class="co-kv col"><span>${k}</span><b>${esc(v || '—')}</b></div>`).join('')}
      <div class="row"><button class="btn small ghost" id="cpCopy">⧉ Bilgileri kopyala</button></div></section>
    <section class="co-card span2"><header><h3>Yasal yükümlülükler ve son tarihler</h3><button class="btn small" id="flAdd">＋ Ekle</button></header>
      <div class="co-filings">${filings.map(f => `<div class="co-filing ${tone(f.due)}" data-id="${f.id}"><button class="tk-check" data-a="done" title="Tamamlandı"></button><div><b>${esc(f.title)}</b><small>${D.dateTR(f.due, { day: 'numeric', month: 'long', year: 'numeric' })} · ${dueText(f.due)} · ${RECUR[f.recur]}${f.note ? ' · ' + esc(f.note) : ''}</small>${f.history?.length ? `<small class="sub">Son tamamlanan: ${D.dateTR(f.history.at(-1).due)}</small>` : ''}</div><button class="icon-btn" data-a="menu">⋯</button></div>`).join('') || '<p class="sub">Kayıt yok.</p>'}</div>
      <p class="sub small">Örnek tarihler genel takvime göre girilmiştir; şirketinin durumuna göre mali müşavirinle doğrulayıp düzenle. Tamamlandı işaretleyince tekrarlayanlar bir sonraki döneme geçer.</p></section>
    <section class="co-card span2"><header><h3>Kurul toplantıları</h3><button class="btn small" id="mtAdd">＋ Toplantı</button></header>
      <div class="co-meets">${meetings.map(m => `<div class="co-meet ${m.status === 'done' ? 'past' : ''}" data-id="${m.id}"><div class="co-date"><b>${new Date(m.date + 'T12:00').getDate()}</b><small>${D.dateTR(m.date, { month: 'short', year: '2-digit' })}</small></div>
        <div><b>${esc(m.title)}</b><small>${esc(m.time || '')} · ${esc(m.location || '')} · ${m.attendees.map(id => esc(D.personOf(d, id)?.name || id)).join(', ')}</small>${m.decisions ? `<small class="dec">Karar: ${esc(m.decisions.slice(0, 140))}</small>` : ''}</div>
        <span class="pill ${m.status === 'done' ? 'paid' : 'sent'}">${m.status === 'done' ? 'Yapıldı' : 'Planlandı'}</span><button class="icon-btn" data-a="menu">⋯</button></div>`).join('') || '<p class="sub">Toplantı yok.</p>'}</div></section>
    <section class="co-card"><header><h3>Belgeler</h3><label class="btn small">＋ Yükle<input type="file" id="dcFile" multiple hidden></label></header>
      <div class="co-docs">${docs.map(x => `<div class="co-doc ${tone(x.expires)}" data-id="${x.id}"><span class="ic">${/pdf/i.test(x.mime || x.name) ? '📕' : /image/.test(x.mime || '') ? '🖼' : '📄'}</span><div><b>${esc(x.name)}</b><small>${esc(x.kind || '')}${x.expires ? ' · bitiş ' + D.dateTR(x.expires) + ` (${dueText(x.expires)})` : ''}${x.size ? ' · ' + size(x.size) : x.blob ? '' : ' · dosya eklenmedi'}</small></div><button class="icon-btn" data-a="menu">⋯</button></div>`).join('') || '<p class="sub">Belge yok.</p>'}</div>
      <p class="sub small">Yüklenen dosyalar bu cihazda saklanır.</p></section>
    <section class="co-card span3 co-danger"><header><h3>Veriler</h3></header><div class="row"><button class="btn small" id="dtSample">Örnek verileri yükle</button><button class="btn small ghost danger" id="dtReset">Tüm şirket verilerini sil</button><span class="sub small">${d.sample ? 'Şu an örnek veriler gösteriliyor.' : ''}</span></div></section>
  </div>`;
  const $ = s => body.querySelector(s);
  $('#dtSample').onclick = () => resetCompany(true); $('#dtReset').onclick = () => resetCompany(false);
  $('#cpCopy').onclick = async () => { try { await navigator.clipboard.writeText([p.legal || p.name, p.address, `${p.taxOffice} V.D. ${p.vkn}`, p.mersis && 'MERSİS: ' + p.mersis, p.iban && 'IBAN: ' + p.iban].filter(Boolean).join('\n')); toast('Şirket bilgileri kopyalandı'); } catch {} };
  $('#cpEdit').onclick = async () => {
    const v = await modal('Şirket bilgileri', [['name', 'Kısa ad'], ['legal', 'Ticari unvan'], ['taxOffice', 'Vergi dairesi'], ['vkn', 'Vergi kimlik no'], ['mersis', 'MERSİS no'], ['founded', 'Kuruluş tarihi', 'date'], ['address', 'Adres', 'textarea'], ['phone', 'Telefon'], ['email', 'E-posta', 'email'], ['iban', 'Tahsilat IBAN']].map(([name, label, type]) => ({ name, label, type, value: p[name] || '', rows: 2 })), { ok: 'Kaydet' });
    if (!v) return;
    if (v.vkn && !/^\d{10}$/.test(v.vkn.trim()) && !/^\d{11}$/.test(v.vkn.trim())) { toast('VKN 10, TCKN 11 haneli olmalı'); return; }
    mutate(x => { Object.assign(x.profile, Object.fromEntries(Object.entries(v).map(([k, val]) => [k, String(val).trim()]))); if (!x.profile.name) x.profile.name = 'Şirketim'; });
  };
  // Yükümlülükler
  $('#flAdd').onclick = () => editFiling(null);
  async function editFiling(id) {
    const f = d.filings.find(x => x.id === id) || { due: D.addDays(today, 7), recur: 'monthly' };
    const v = await modal(id ? 'Yükümlülüğü düzenle' : 'Yeni yükümlülük', [{ name: 'title', label: 'Başlık', value: f.title || '', placeholder: 'ör. Ba-Bs formu' }, { name: 'due', label: 'Son tarih', type: 'date', value: f.due }, { name: 'recur', label: 'Tekrar', type: 'select', options: Object.entries(RECUR), value: f.recur }, { name: 'note', label: 'Not', value: f.note || '' }], { ok: 'Kaydet' });
    if (!v || !v.title.trim()) return;
    mutate(x => { if (id) Object.assign(x.filings.find(y => y.id === id), { title: v.title.trim(), due: v.due, recur: v.recur, note: v.note }); else x.filings.push({ id: uid(), title: v.title.trim(), due: v.due, recur: v.recur, note: v.note, history: [] }); });
  }
  $('.co-filings').onclick = e => {
    const row = e.target.closest('[data-id]'), a = e.target.closest('[data-a]')?.dataset.a; if (!row || !a) return;
    const f = d.filings.find(x => x.id === row.dataset.id);
    if (a === 'done') {
      const prev = structuredClone(f), nextDue = roll(f.due, f.recur);
      mutate(x => { const y = x.filings.find(z => z.id === f.id); (y.history ||= []).push({ due: y.due, at: Date.now() }); if (y.recur === 'none') x.filings = x.filings.filter(z => z.id !== f.id); else y.due = roll(y.due, y.recur); });
      undoable(prev.recur === 'none' ? 'Tamamlandı ve listeden kaldırıldı' : `Tamamlandı · sonraki: ${D.dateTR(nextDue)}`, () => mutate(x => { x.filings = x.filings.filter(z => z.id !== f.id); x.filings.push(prev); }));
    }
    if (a === 'menu') popup(e.target, [
      { label: '✎ Düzenle', run: () => editFiling(f.id) },
      { label: '☑ Görev oluştur', run: async () => { const { createTask } = await import('./tasks.js'); await createTask({ title: f.title, due: f.due, important: true, note: f.note }); toast('Görevlere eklendi'); } },
      { label: '📅 Takvime ekle', run: async () => { (await import('./calendar.js')).addLocalEvent({ uid: 'filing-' + f.id + '-' + f.due, title: f.title, start: new Date(f.due + 'T00:00'), end: new Date(D.addDays(f.due, 1) + 'T00:00'), allDay: true }); toast('Takvime eklendi'); } },
      { label: '🗑 Sil', run: () => { mutate(x => { x.filings = x.filings.filter(y => y.id !== f.id); }); undoable('Silindi', () => mutate(x => { x.filings.push(f); })); } },
    ]);
  };
  // Kurul toplantıları
  $('#mtAdd').onclick = () => editMeeting(null);
  async function editMeeting(id) {
    const m = d.meetings.find(x => x.id === id) || { date: D.addDays(today, 14), time: '10:00', attendees: [], status: 'planned' };
    const dlg = document.createElement('dialog'); dlg.className = 'mdl wide';
    dlg.innerHTML = `<form method="dialog"><h3>${id ? 'Toplantıyı düzenle' : 'Yeni kurul toplantısı'}</h3><div class="inv-grid">
      <label class="full">Başlık<input name="title" value="${esc(m.title || '')}" required placeholder="ör. Yönetim kurulu – bütçe onayı"></label>
      <label>Tarih<input type="date" name="date" value="${m.date}"></label><label>Saat<input type="time" name="time" value="${m.time || ''}"></label><label>Yer<input name="location" value="${esc(m.location || '')}"></label>
      <label>Durum<select name="status"><option value="planned">Planlandı</option><option value="done" ${m.status === 'done' ? 'selected' : ''}>Yapıldı</option></select></label></div>
      <fieldset class="att"><legend>Katılımcılar</legend>${d.people.filter(p => p.status !== 'left').map(p => `<label class="chk"><input type="checkbox" name="att" value="${p.id}" ${m.attendees.includes(p.id) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</fieldset>
      <label class="full">Gündem<textarea name="agenda" rows="4">${esc(m.agenda || '')}</textarea></label>
      <label class="full">Alınan kararlar<textarea name="decisions" rows="3">${esc(m.decisions || '')}</textarea></label>
      <footer>${id ? '<button type="button" class="btn ghost danger" data-del>Sil</button>' : ''}<span class="spacer"></span><button type="button" class="btn ghost" data-c>Vazgeç</button><button class="btn grad" value="ok">Kaydet</button></footer></form>`;
    document.body.appendChild(dlg); dlg.showModal();
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('[data-c]').onclick = close; dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    dlg.querySelector('[data-del]')?.addEventListener('click', async () => { if (await confirmBox('Toplantı silinsin mi?', m.title, 'Sil')) { close(); mutate(x => { x.meetings = x.meetings.filter(y => y.id !== id); }); undoable('Toplantı silindi', () => mutate(x => { x.meetings.push(m); })); } });
    dlg.querySelector('form').onsubmit = e => {
      e.preventDefault(); const f = new FormData(e.target);
      const rec = { title: f.get('title').trim(), date: f.get('date'), time: f.get('time'), location: f.get('location'), status: f.get('status'), attendees: f.getAll('att'), agenda: f.get('agenda'), decisions: f.get('decisions') };
      if (!rec.title || !rec.date) { toast('Başlık ve tarih gerekli'); return; }
      mutate(x => { if (id) Object.assign(x.meetings.find(y => y.id === id), rec); else x.meetings.push({ id: uid(), ...rec }); });
      close();
    };
  }
  $('.co-meets').onclick = e => {
    const row = e.target.closest('[data-id]'); if (!row) return;
    const m = d.meetings.find(x => x.id === row.dataset.id);
    if (!e.target.closest('[data-a]')) return editMeeting(m.id);
    popup(e.target, [
      { label: '✎ Düzenle', run: () => editMeeting(m.id) },
      { label: '📝 Toplantı tutanağı oluştur', run: () => minutes(d, m) },
      { label: '📅 Takvime ekle ve davet et', run: async () => {
        const cal = await import('./calendar.js'); const [h, mi] = (m.time || '10:00').split(':').map(Number);
        const s = new Date(m.date + 'T12:00'); s.setHours(h, mi, 0, 0);
        cal.addLocalEvent({ uid: 'board-' + m.id, title: m.title, start: s, end: new Date(s.getTime() + 2 * 3600e3), location: m.location });
        toast('Takvime eklendi. Katılımcılara davet için Takvim’de etkinliği düzenleyip e-postalarını ekleyebilirsin.');
      } },
    ]);
  };
  // Belgeler
  $('#dcFile').onchange = async e => {
    for (const file of e.target.files) {
      if (file.size > 50 * 1048576) { toast(`${file.name}: en fazla 50 MB`); continue; }
      const v = await modal(file.name, [{ name: 'name', label: 'Belge adı', value: file.name.replace(/\.[^.]+$/, '') }, { name: 'kind', label: 'Tür', type: 'select', options: [['Resmi', 'Resmi'], ['Sözleşme', 'Sözleşme'], ['Finans', 'Finans'], ['İK', 'İK'], ['Diğer', 'Diğer']] }, { name: 'expires', label: 'Geçerlilik / bitiş tarihi (varsa)', type: 'date' }], { ok: 'Kaydet' });
      if (!v) continue;
      const bid = 'codoc-' + uid(); await blobs.put(bid, file);
      mutate(x => { x.docs.push({ id: uid(), name: v.name.trim() || file.name, kind: v.kind, expires: v.expires, blob: bid, mime: file.type, size: file.size, file: file.name, added: Date.now() }); });
    }
    e.target.value = '';
  };
  $('.co-docs').onclick = e => {
    const row = e.target.closest('[data-id]'); if (!row) return;
    const x = d.docs.find(y => y.id === row.dataset.id);
    const open = async () => { const b = x.blob && await blobs.get(x.blob); if (!b) { toast('Bu kayda dosya eklenmemiş ya da bu cihazda değil'); return; } const u = URL.createObjectURL(b); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); };
    if (!e.target.closest('[data-a]')) return open();
    popup(e.target, [
      { label: '👁 Aç', run: open },
      { label: '⬇ İndir', run: async () => { const b = x.blob && await blobs.get(x.blob); if (b) download(b, x.file || x.name); else toast('Dosya yok'); } },
      { label: '✎ Bilgileri düzenle', run: async () => { const v = await modal('Belge', [{ name: 'name', label: 'Ad', value: x.name }, { name: 'kind', label: 'Tür', value: x.kind || '' }, { name: 'expires', label: 'Bitiş tarihi', type: 'date', value: x.expires || '' }], { ok: 'Kaydet' }); if (v) mutate(y => Object.assign(y.docs.find(z => z.id === x.id), { name: v.name, kind: v.kind, expires: v.expires })); } },
      { label: '☑ Yenileme görevi oluştur', run: async () => { if (!x.expires) return toast('Önce bitiş tarihi gir'); const { createTask } = await import('./tasks.js'); await createTask({ title: `${x.name} yenile`, due: D.addDays(x.expires, -14) }); toast('Bitişten 2 hafta önceye görev eklendi'); } },
      { label: '🗑 Sil', run: async () => { if (!await confirmBox('Belge silinsin mi?', x.name, 'Sil')) return; mutate(y => { y.docs = y.docs.filter(z => z.id !== x.id); }); if (x.blob) blobs.remove?.(x.blob); } },
    ]);
  };
}

// Kurul kararından Masa Ofis belgesi (tutanak) oluştur
async function minutes(d, m) {
  const p = d.profile, names = m.attendees.map(id => D.personOf(d, id)?.name || id);
  const li = s => (s || '').split('\n').filter(x => x.trim()).map(x => `<li>${esc(x.replace(/^\d+[.)-]\s*/, ''))}</li>`).join('');
  const html = `<p style="text-align:center"><b>${esc((p.legal || p.name).toLocaleUpperCase('tr'))}</b></p><p style="text-align:center"><b>YÖNETİM KURULU KARARI</b></p><p><br></p>
    <table class="plain"><tbody><tr><td><b>Karar tarihi</b></td><td>${D.dateTR(m.date, { day: '2-digit', month: '2-digit', year: 'numeric' })}</td></tr><tr><td><b>Karar no</b></td><td>${new Date(m.date).getFullYear()}/…</td></tr><tr><td><b>Toplantı yeri</b></td><td>${esc(m.location || '')}</td></tr><tr><td><b>Katılanlar</b></td><td>${esc(names.join(', '))}</td></tr></tbody></table><p><br></p>
    <p style="text-align:justify;text-indent:1.25cm">Şirket yönetim kurulu yukarıda belirtilen tarihte şirket merkezinde toplanarak aşağıdaki gündem maddelerini görüşmüştür.</p>
    <h2>Gündem</h2><ol>${li(m.agenda) || '<li>……</li>'}</ol><h2>Kararlar</h2><ol>${li(m.decisions) || '<li>……</li>'}</ol>
    <p>Yukarıdaki kararlar toplantıya katılanların oybirliğiyle alınmıştır.</p><p><br></p>
    <table><thead><tr><th>Ad soyad</th><th>Görevi</th><th>İmza</th></tr></thead><tbody>${names.map(n => `<tr><td>${esc(n)}</td><td>Yönetim kurulu üyesi</td><td></td></tr>`).join('')}</tbody></table>`;
  const f = { id: uid(), type: 'doc', title: `Kurul kararı – ${D.dateTR(m.date)}`, created: Date.now(), updated: Date.now(), content: { html, header: '', footer: '', comments: [], page: { size: 'A4', orient: 'p', margin: 'normal', cols: 1, numbers: 'none' } } };
  await store.put(f); scheduleSync(); location.hash = '#f/' + f.id;
}
