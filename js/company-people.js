// Şirket modülü — ekip, izinler, organizasyon şeması, bordro
import { esc, toast, uid, loadScript, LIBS, download } from './store.js';
import { modal, confirmBox, popup } from './ui.js';
import * as D from './company-data.js';
import { undoable } from './company-finance.js';
import { PAY_STEPS } from './company.js';

const workdays = (from, to) => { let n = 0, d = from; while (d <= to) { const w = new Date(d + 'T12:00').getDay(); if (w && w !== 6) n++; d = D.addDays(d, 1); } return n; };
const years = s => s ? (new Date() - new Date(s + 'T12:00')) / (365.25 * 864e5) : 0;
// 4857 sayılı İş Kanunu md. 53: 1-5 yıl 14, 5-15 yıl 20, 15+ yıl 26 iş günü (1 yıldan az: hak doğmaz)
const entitlement = p => { const y = years(p.start); return y < 1 ? 0 : y < 5 ? 14 : y < 15 ? 20 : 26; };
const usedThisYear = (d, p) => d.leaves.filter(l => l.personId === p.id && l.type === 'yillik' && l.status === 'approved' && l.from.slice(0, 4) === D.ymd().slice(0, 4)).reduce((s, l) => s + workdays(l.from, l.to), 0);
const av = (p, sm = '') => `<span class="co-av ${sm}" style="--c:${D.colorFor(p?.name)}">${esc(D.initials(p?.name))}</span>`;

// ================= Ekip =================
let teamTab = 'kisiler';
export function renderTeam(ctx) {
  const { d, body } = ctx;
  const pending = d.leaves.filter(l => l.status === 'pending').length;
  body.innerHTML = `<div class="co-toolbar"><div class="seg" id="tmTabs">${[['kisiler', 'Kişiler'], ['izinler', `İzinler${pending ? ` <em class="cnt">${pending}</em>` : ''}`], ['sema', 'Organizasyon şeması']].map(([k, l]) => `<button data-t="${k}" class="${teamTab === k ? 'on' : ''}">${l}</button>`).join('')}</div><span class="spacer"></span>
    <button class="btn small" id="tmLeave">＋ İzin talebi</button><button class="btn grad small" id="tmAdd">＋ Çalışan</button></div><div id="tmBody"></div>`;
  body.querySelector('#tmTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { teamTab = b.dataset.t; renderTeam(ctx); } };
  body.querySelector('#tmAdd').onclick = () => editPerson(ctx, null);
  body.querySelector('#tmLeave').onclick = () => newLeave(ctx);
  ({ kisiler: people, izinler: leaves, sema: org })[teamTab](ctx, body.querySelector('#tmBody'));
}
function people(ctx, el) {
  const { d } = ctx, today = D.ymd();
  const list = d.people.filter(p => p.status !== 'left').sort((a, b) => (a.dept || '').localeCompare(b.dept || '', 'tr') || a.name.localeCompare(b.name, 'tr'));
  const left = d.people.filter(p => p.status === 'left');
  el.innerHTML = `<div class="co-table-wrap"><table class="co-table"><thead><tr><th>Ad soyad</th><th>Pozisyon</th><th>Birim</th><th>Yöneticisi</th><th>İşe giriş</th><th>Yıllık izin</th><th>Bugün</th><th></th></tr></thead><tbody>
    ${list.map(p => { const e = entitlement(p), u = usedThisYear(d, p), lv = d.leaves.find(l => l.personId === p.id && l.status === 'approved' && l.from <= today && l.to >= today);
      return `<tr data-id="${p.id}"><td><div class="co-person">${av(p, 'sm')}<span><b>${esc(p.name)}</b><small>${esc(p.email || '')}</small></span></div></td><td>${esc(p.role || '')}</td><td>${esc(p.dept || '')}</td><td>${esc(D.personOf(d, p.managerId)?.name || '—')}</td>
        <td class="nw">${D.dateTR(p.start)}<small class="sub"> · ${years(p.start) >= 1 ? Math.floor(years(p.start)) + ' yıl' : Math.max(0, Math.floor(years(p.start) * 12)) + ' ay'}</small></td>
        <td class="nw">${e ? `${Math.max(0, e - u)}/${e} gün` : '<span class="sub">Henüz yok</span>'}</td><td>${lv ? `<span class="pill ${lv.type === 'uzaktan' ? 'sent' : 'draft'}">${D.LEAVE_TYPES[lv.type]}</span>` : '<span class="pill paid">Çalışıyor</span>'}</td>
        <td class="r nw">${p.email ? `<button class="icon-btn" data-mail="${p.id}" title="E-posta">✉</button>` : ''}<button class="icon-btn" data-ed="${p.id}" title="Düzenle">✎</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="sub" style="padding:30px;text-align:center">Henüz çalışan yok.</td></tr>'}</tbody></table></div>
    ${left.length ? `<details class="co-left"><summary>Ayrılan çalışanlar (${left.length})</summary>${left.map(p => `<div class="co-kv" data-id="${p.id}"><span>${esc(p.name)} · ${esc(p.role || '')}</span><button class="btn small ghost" data-ed="${p.id}">Düzenle</button></div>`).join('')}</details>` : ''}
    <p class="sub small">Yıllık izin hakkı İş Kanunu'ndaki kıdem basamaklarına göre hesaplanır (1–5 yıl 14, 5–15 yıl 20, 15+ yıl 26 iş günü; 18 yaş altı ve 50 yaş üstü için en az 20 gün). Toplu iş sözleşmesi ya da şirket politikası daha fazlasını verebilir.</p>`;
  el.onclick = async e => {
    const ed = e.target.closest('[data-ed]'); if (ed) return editPerson(ctx, ed.dataset.ed);
    const ml = e.target.closest('[data-mail]'); if (ml) { const p = D.personOf(d, ml.dataset.mail); const { openCompose } = await import('./mail.js'); return openCompose({ to: p.email }); }
    const row = e.target.closest('tr[data-id]'); if (row) editPerson(ctx, row.dataset.id);
  };
}
async function editPerson({ d, mutate }, id) {
  const p = D.personOf(d, id) || { start: D.ymd(), status: 'active', gross: d.payroll.settings.minGross };
  const fields = [
    { name: 'name', label: 'Ad soyad', value: p.name || '' }, { name: 'role', label: 'Pozisyon', value: p.role || '' },
    { name: 'dept', label: 'Birim', value: p.dept || '', placeholder: 'ör. Yazılım, Satış' },
    { name: 'managerId', label: 'Yöneticisi', type: 'select', options: [['', '— Yok (en üst) —'], ...d.people.filter(x => x.id !== id && x.status !== 'left').map(x => [x.id, x.name])], value: p.managerId || '' },
    { name: 'email', label: 'E-posta', type: 'email', value: p.email || '' }, { name: 'phone', label: 'Telefon', value: p.phone || '' },
    { name: 'start', label: 'İşe giriş tarihi', type: 'date', value: p.start }, { name: 'gross', label: 'Aylık brüt maaş (₺)', type: 'number', step: '0.01', value: p.gross || 0 },
    { name: 'iban', label: 'Maaş IBAN (banka talimatı için)', value: p.iban || '' },
    { name: 'status', label: 'Durum', type: 'select', options: [['active', 'Çalışıyor'], ['left', 'Ayrıldı']], value: p.status },
  ];
  if (id) fields.push({ name: 'del', label: 'Kaydı tamamen sil', type: 'checkbox' });
  const v = await modal(id ? p.name : 'Yeni çalışan', fields, { ok: 'Kaydet' });
  if (!v) return;
  if (v.del) {
    if (!await confirmBox('Çalışan kaydı silinsin mi?', 'İzin kayıtları da silinir. Geçmiş bordrolarda adı kalır. Ayrılan çalışanlar için “Ayrıldı” durumu daha uygundur.', 'Sil')) return;
    mutate(x => { x.people = x.people.filter(y => y.id !== id); x.leaves = x.leaves.filter(l => l.personId !== id); x.people.forEach(y => { if (y.managerId === id) y.managerId = p.managerId || null; }); });
    return;
  }
  if (!v.name.trim()) { toast('Ad soyad gerekli'); return; }
  // Döngüsel yöneticiyi önle
  if (id && v.managerId) { let m = v.managerId, guard = 0; while (m && guard++ < 50) { if (m === id) { toast('Bu kişi kendi ekibinden birine bağlanamaz'); return; } m = D.personOf(d, m)?.managerId; } }
  const rec = { name: v.name.trim(), role: v.role, dept: v.dept.trim(), managerId: v.managerId || null, email: v.email.trim(), phone: v.phone, start: v.start, gross: +v.gross || 0, iban: v.iban.trim().toUpperCase(), status: v.status };
  mutate(x => { if (id) Object.assign(x.people.find(y => y.id === id), rec); else x.people.push({ id: uid(), ...rec }); });
  toast('Kaydedildi');
}
function leaves(ctx, el) {
  const { d, mutate } = ctx, today = D.ymd();
  const row = l => { const p = D.personOf(d, l.personId); return `<div class="co-leave ${l.status}" data-id="${l.id}">${av(p, 'sm')}<div><b>${esc(p?.name || '?')}</b><small>${D.LEAVE_TYPES[l.type]} · ${D.dateTR(l.from)}${l.to !== l.from ? ' – ' + D.dateTR(l.to) : ''} · ${workdays(l.from, l.to)} iş günü${l.note ? ' · ' + esc(l.note) : ''}</small>${l.type === 'yillik' && p ? `<small>Kalan hak: ${Math.max(0, entitlement(p) - usedThisYear(d, p))} gün</small>` : ''}</div>
    ${l.status === 'pending' ? '<button class="btn small grad" data-a="ok">✓ Onayla</button><button class="btn small ghost" data-a="no">✕ Reddet</button>' : `<span class="pill ${l.status === 'approved' ? 'paid' : 'overdue'}">${l.status === 'approved' ? 'Onaylandı' : 'Reddedildi'}</span><button class="icon-btn" data-a="del" title="Sil">🗑</button>`}</div>`; };
  const pend = d.leaves.filter(l => l.status === 'pending').sort((a, b) => a.from.localeCompare(b.from));
  const up = d.leaves.filter(l => l.status === 'approved' && l.to >= today).sort((a, b) => a.from.localeCompare(b.from));
  const past = d.leaves.filter(l => l.status === 'declined' || (l.status === 'approved' && l.to < today)).sort((a, b) => b.from.localeCompare(a.from)).slice(0, 20);
  el.innerHTML = `<div class="co-grid two"><section class="co-card"><header><h3>Onay bekleyen</h3></header>${pend.map(row).join('') || '<p class="sub">Bekleyen talep yok.</p>'}</section>
    <section class="co-card"><header><h3>Bugün ve yaklaşan</h3></header>${up.map(row).join('') || '<p class="sub">Yaklaşan izin yok.</p>'}</section>
    <section class="co-card span2"><header><h3>Geçmiş</h3></header>${past.map(row).join('') || '<p class="sub">Kayıt yok.</p>'}</section></div>`;
  el.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const id = b.closest('[data-id]').dataset.id, l = d.leaves.find(x => x.id === id), p = D.personOf(d, l.personId);
    if (b.dataset.a === 'del') { mutate(x => { x.leaves = x.leaves.filter(y => y.id !== id); }); undoable('İzin kaydı silindi', () => mutate(x => { x.leaves.push(l); })); return; }
    const st = b.dataset.a === 'ok' ? 'approved' : 'declined';
    if (st === 'approved' && l.type === 'yillik' && p) { const left = entitlement(p) - usedThisYear(d, p), need = workdays(l.from, l.to); if (need > left && !await confirmBox('İzin hakkı yetersiz', `${p.name} için kalan yıllık izin ${Math.max(0, left)} gün, talep ${need} iş günü. Yine de onaylansın mı?`, 'Onayla')) return; }
    mutate(x => { x.leaves.find(y => y.id === id).status = st; });
    if (st === 'approved' && l.type !== 'uzaktan') { const cal = await import('./calendar.js'); cal.addLocalEvent({ uid: 'leave-' + id, title: `${p?.name || ''} – ${D.LEAVE_TYPES[l.type]}`, start: new Date(l.from + 'T00:00'), end: new Date(D.addDays(l.to, 1) + 'T00:00'), allDay: true }); }
    if (st === 'declined') (await import('./calendar.js')).removeLocalByUid('leave-' + id);
    undoable(st === 'approved' ? 'İzin onaylandı · takvime eklendi' : 'İzin reddedildi', async () => { mutate(x => { x.leaves.find(y => y.id === id).status = 'pending'; }); (await import('./calendar.js')).removeLocalByUid('leave-' + id); });
    if (p?.email) { const { connectedProviders } = await import('./mail-providers.js'); if (connectedProviders().length && await confirmBox('Çalışana bildirilsin mi?', `${p.name} adlı çalışana e-postayla haber verilsin mi?`, 'E-posta yaz')) { const { openCompose } = await import('./mail.js'); openCompose({ to: p.email, subject: `İzin talebiniz ${st === 'approved' ? 'onaylandı' : 'reddedildi'}`, html: `<p>Merhaba ${esc(p.name.split(' ')[0])},</p><p>${D.dateTR(l.from, { day: 'numeric', month: 'long' })}${l.to !== l.from ? ' – ' + D.dateTR(l.to, { day: 'numeric', month: 'long' }) : ''} tarihli ${D.LEAVE_TYPES[l.type].toLocaleLowerCase('tr')} talebin <b>${st === 'approved' ? 'onaylandı' : 'reddedildi'}</b>.</p>` }); } }
  };
}
async function newLeave({ d, mutate }) {
  if (!d.people.length) { toast('Önce çalışan ekle'); return; }
  const v = await modal('İzin talebi', [
    { name: 'personId', label: 'Çalışan', type: 'select', options: d.people.filter(p => p.status !== 'left').map(p => [p.id, p.name]) },
    { name: 'type', label: 'Tür', type: 'select', options: Object.entries(D.LEAVE_TYPES) },
    { name: 'from', label: 'Başlangıç', type: 'date', value: D.addDays(D.ymd(), 1) }, { name: 'to', label: 'Bitiş', type: 'date', value: D.addDays(D.ymd(), 1) },
    { name: 'note', label: 'Not', value: '' }, { name: 'approve', label: 'Hemen onayla', type: 'checkbox' },
  ], { ok: 'Kaydet' });
  if (!v) return;
  if (v.to < v.from) { toast('Bitiş tarihi başlangıçtan önce olamaz'); return; }
  const l = { id: uid(), personId: v.personId, type: v.type, from: v.from, to: v.to, note: v.note, status: v.approve ? 'approved' : 'pending', created: Date.now() };
  mutate(x => { x.leaves.push(l); });
  if (v.approve && v.type !== 'uzaktan') { const p = D.personOf(d, v.personId); (await import('./calendar.js')).addLocalEvent({ uid: 'leave-' + l.id, title: `${p.name} – ${D.LEAVE_TYPES[v.type]}`, start: new Date(v.from + 'T00:00'), end: new Date(D.addDays(v.to, 1) + 'T00:00'), allDay: true }); }
  toast(v.approve ? 'İzin kaydedildi ve onaylandı' : 'İzin talebi oluşturuldu');
}
function org(ctx, el) {
  const { d } = ctx, act = d.people.filter(p => p.status !== 'left');
  const kids = id => act.filter(p => (p.managerId || null) === id && p.id !== id);
  const roots = act.filter(p => !p.managerId || !act.some(x => x.id === p.managerId));
  const node = (p, depth = 0) => depth > 20 ? '' : `<li><button class="org-node" data-ed="${p.id}" style="--c:${D.colorFor(p.name)}">${av(p)}<b>${esc(p.name)}</b><small>${esc(p.role || '')}</small>${D.onLeave(d, p.id) ? '<em>İzinde</em>' : ''}</button>${kids(p.id).length ? `<ul>${kids(p.id).map(k => node(k, depth + 1)).join('')}</ul>` : ''}</li>`;
  el.innerHTML = act.length ? `<div class="org-wrap"><ul class="org">${roots.map(r => node(r)).join('')}</ul></div><p class="sub small">Bir kişiye tıklayıp “Yöneticisi” alanını değiştirerek şemayı düzenleyebilirsin.</p>` : '<p class="sub">Henüz çalışan yok.</p>';
  el.onclick = e => { const b = e.target.closest('[data-ed]'); if (b) editPerson(ctx, b.dataset.ed); };
}

// ================= Bordro =================
let selRun = null;
export function renderPayroll({ d, body, mutate }) {
  const mk = D.monthKey(D.ymd()), S = d.payroll.settings;
  const runs = [...d.payroll.runs].sort((a, b) => b.period.localeCompare(a.period));
  const run = runs.find(r => r.id === selRun) || runs.find(r => r.period === mk) || null;
  const tot = (r, k) => r.lines.reduce((s, l) => s + (l[k] || 0), 0);
  const step = r => PAY_STEPS.findIndex(s => s[0] === r.status);
  const nextPeriods = [0, 1, -1, -2].map(i => D.addMonths(mk, i)).filter(p => !d.payroll.runs.some(r => r.period === p));
  body.innerHTML = `<div class="co-grid pay">
    <section class="co-card"><header><h3>Bordrolar</h3></header>
      <div class="co-runs">${runs.map(r => `<button class="co-run ${run?.id === r.id ? 'on' : ''}" data-run="${r.id}"><b>${D.monthName(r.period)}</b><small>${D.money(tot(r, 'net'), 'TRY', 0)} net · ${r.lines.length} kişi</small><span class="pill ${r.status === 'paid' ? 'paid' : r.status === 'draft' ? 'draft' : 'sent'}">${PAY_STEPS[step(r)][1]}</span></button>`).join('') || '<p class="sub">Henüz bordro yok.</p>'}</div>
      ${nextPeriods.length ? `<div class="row"><select id="prPer">${nextPeriods.map(p => `<option value="${p}">${D.monthName(p)}</option>`).join('')}</select><button class="btn grad small" id="prNew">Bordro hazırla</button></div>` : ''}
    </section>
    <section class="co-card span2" id="prDetail">${run ? detail(run) : '<div class="co-empty"><b>Bu ayın bordrosu yok</b><p class="sub">Soldan dönemi seçip “Bordro hazırla”ya bas. Aktif çalışanların brüt maaşlarından net ve işveren maliyeti hesaplanır.</p></div>'}</section></div>
    <p class="sub small">Hesap; ${S.year} gelir vergisi dilimleri, SGK işçi %${S.sgkW}+%${S.unempW}, işveren %${S.sgkE}−${S.discount} puan indirim +%${S.unempE}, damga binde ${(S.stamp * 10).toFixed(2)}, SGK tavanı asgari ücretin ${S.ceilingX} katı ve asgari ücret gelir/damga vergisi istisnasıyla yapılır. Kümülatif matrah, yıl başından beri aynı ücret alındığı varsayılarak tahmin edilir. Resmi bordro için mali müşavirinizin hesabını esas alın; oranları ⚙ Ayarlar'dan değiştirebilirsiniz.</p>`;
  function detail(r) {
    const i = step(r), edit = r.status === 'draft';
    return `<header><h3>${D.monthName(r.period)} bordrosu</h3><span class="spacer"></span><button class="btn small" data-a="xlsx">⬇ Excel</button><button class="btn small" data-a="bank">⬇ Banka talimatı</button></header>
      <div class="co-steps big">${PAY_STEPS.map(([, l], k) => `<span class="${k <= i ? 'on' : ''}">${l}${r.history?.find(h => h.s === PAY_STEPS[k][0]) ? `<small>${new Date(r.history.find(h => h.s === PAY_STEPS[k][0]).at).toLocaleDateString('tr-TR')}</small>` : ''}</span>`).join('')}</div>
      <div class="co-sums small"><div class="co-sum"><small>Toplam brüt</small><b>${D.money(tot(r, 'gross'), 'TRY', 0)}</b></div><div class="co-sum"><small>Net ödenecek</small><b>${D.money(tot(r, 'net'), 'TRY', 0)}</b></div><div class="co-sum"><small>SGK + vergi (SGK, muhtasar)</small><b>${D.money(tot(r, 'cost') - tot(r, 'net'), 'TRY', 0)}</b></div><div class="co-sum"><small>İşverene toplam maliyet</small><b>${D.money(tot(r, 'cost'), 'TRY', 0)}</b></div></div>
      <div class="co-table-wrap"><table class="co-table pay-t"><thead><tr><th>Çalışan</th><th class="r">Brüt</th><th class="r">SGK işçi</th><th class="r">İşsizlik</th><th class="r">Gelir v.</th><th class="r">Damga v.</th><th class="r">Net</th><th class="r">İşveren SGK+İşs.</th><th class="r">Maliyet</th><th></th></tr></thead><tbody>
      ${r.lines.map((l, k) => `<tr data-k="${k}"><td><b>${esc(l.name)}</b></td><td class="r">${edit ? `<input type="number" step="0.01" value="${l.gross}" data-gross="${k}">` : D.money(l.gross)}</td><td class="r">${D.money(l.sgkW)}</td><td class="r">${D.money(l.unempW)}</td><td class="r">${D.money(l.gv)}</td><td class="r">${D.money(l.dv)}</td><td class="r"><b>${D.money(l.net)}</b></td><td class="r">${D.money(l.sgkE + l.unempE)}</td><td class="r">${D.money(l.cost)}</td><td class="r"><button class="icon-btn" data-slip="${k}" title="Ücret pusulası">🧾</button>${edit ? `<button class="icon-btn" data-rm="${k}" title="Bu bordrodan çıkar">✕</button>` : ''}</td></tr>`).join('')}
      </tbody><tfoot><tr><td>Toplam</td><td class="r">${D.money(tot(r, 'gross'))}</td><td class="r">${D.money(tot(r, 'sgkW'))}</td><td class="r">${D.money(tot(r, 'unempW'))}</td><td class="r">${D.money(tot(r, 'gv'))}</td><td class="r">${D.money(tot(r, 'dv'))}</td><td class="r">${D.money(tot(r, 'net'))}</td><td class="r">${D.money(tot(r, 'sgkE') + tot(r, 'unempE'))}</td><td class="r">${D.money(tot(r, 'cost'))}</td><td></td></tr></tfoot></table></div>
      <div class="row end">${r.status === 'draft' ? '<button class="btn ghost danger" data-a="delrun">Taslağı sil</button><button class="btn" data-a="recalc">Çalışan listesinden yenile</button><button class="btn grad" data-a="approve">✓ Onayla</button>'
        : r.status === 'approved' ? '<button class="btn ghost" data-a="back">Taslağa geri al</button><button class="btn grad" data-a="submit">➤ Bankaya gönderildi</button>'
        : r.status === 'submitted' ? '<button class="btn ghost" data-a="back">Geri al</button><button class="btn grad" data-a="paid">✓ Ödendi olarak işaretle</button>'
        : `<span class="sub">Ödeme ${r.txId ? 'banka hareketlerine işlendi' : 'tamamlandı'}.</span>`}</div>`;
  }
  const save = fn => mutate(x => fn(x.payroll.runs.find(y => y.id === run.id)));
  const addHist = (r, s) => { r.status = s; (r.history ||= []).push({ at: Date.now(), s }); };
  body.onclick = async e => {
    const rb = e.target.closest('[data-run]'); if (rb) { selRun = rb.dataset.run; return renderPayroll({ d, body, mutate }); }
    if (e.target.id === 'prNew') {
      const per = body.querySelector('#prPer').value, mi = +per.slice(5) - 1, act = d.people.filter(p => p.status !== 'left' && p.gross > 0 && p.start <= `${per}-31`);
      if (!act.length) { toast('Brüt maaşı girilmiş aktif çalışan yok'); return; }
      const r = { id: uid(), period: per, status: 'draft', lines: act.map(p => ({ personId: p.id, name: p.name, ...D.calcPay(p.gross, mi, S) })), created: Date.now(), payDay: `${D.addMonths(per, 1)}-05`, history: [{ at: Date.now(), s: 'draft' }] };
      selRun = r.id; mutate(x => { x.payroll.runs.push(r); }); return;
    }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a && e.target.closest('[data-rm]')) { const k = +e.target.closest('[data-rm]').dataset.rm; save(r => { r.lines.splice(k, 1); }); return; }
    if (!a && e.target.closest('[data-slip]')) return slip(d, run, run.lines[+e.target.closest('[data-slip]').dataset.slip]);
    if (!a || !run) return;
    if (a === 'approve') { if (await confirmBox('Bordro onaylansın mı?', `${run.lines.length} çalışan · net ${D.money(tot(run, 'net'))}. Onaydan sonra tutarlar kilitlenir.`, 'Onayla')) save(r => addHist(r, 'approved')); }
    if (a === 'back') save(r => addHist(r, r.status === 'submitted' ? 'approved' : 'draft'));
    if (a === 'submit') save(r => addHist(r, 'submitted'));
    if (a === 'recalc') { const mi = +run.period.slice(5) - 1; save(r => { r.lines = d.people.filter(p => p.status !== 'left' && p.gross > 0).map(p => ({ personId: p.id, name: p.name, ...D.calcPay(p.gross, mi, S) })); }); toast('Çalışan listesinden yeniden hesaplandı'); }
    if (a === 'delrun' && await confirmBox('Taslak silinsin mi?', '', 'Sil')) { selRun = null; mutate(x => { x.payroll.runs = x.payroll.runs.filter(y => y.id !== run.id); }); }
    if (a === 'paid') {
      const v = await modal('Ödeme yapıldı', [{ name: 'acc', label: 'Maaşlar hangi hesaptan ödendi?', type: 'select', options: d.accounts.filter(x => (x.currency || 'TRY') === 'TRY').map(x => [x.id, x.name]) }, { name: 'date', label: 'Ödeme tarihi', type: 'date', value: D.ymd() }, { name: 'tx', label: 'Banka hareketi olarak ekle', type: 'checkbox', value: true }, { name: 'rem', label: 'SGK ve muhtasar ödemesi için görev oluştur', type: 'checkbox', value: true }], { ok: 'Ödendi', text: `Net ${D.money(tot(run, 'net'))}` });
      if (!v) return;
      mutate(x => { const r = x.payroll.runs.find(y => y.id === run.id); addHist(r, 'paid'); if (v.tx && v.acc) { const t = { id: uid(), date: v.date, desc: `${D.monthName(run.period)} maaş ödemeleri`, amount: -Math.round(tot(run, 'net') * 100) / 100, accountId: v.acc, category: 'maas', note: '' }; x.txs.unshift(t); r.txId = t.id; } });
      if (v.rem) { const { createTask } = await import('./tasks.js'); await createTask({ title: `${D.monthName(run.period)} SGK primi ve muhtasar vergisini öde`, due: `${D.addMonths(run.period, 1)}-26`, important: true, note: `Tahmini tutar: ${D.money(tot(run, 'cost') - tot(run, 'net'))} (SGK işçi+işveren, işsizlik, gelir ve damga vergisi)` }); }
      toast('Bordro ödendi olarak işaretlendi');
    }
    if (a === 'xlsx' || a === 'bank') {
      await loadScript(LIBS.xlsx);
      const rows = a === 'xlsx' ? [['Çalışan', 'Brüt', 'SGK işçi', 'İşsizlik işçi', 'Gelir vergisi', 'Damga vergisi', 'Net', 'SGK işveren', 'İşsizlik işveren', 'Maliyet'], ...run.lines.map(l => [l.name, l.gross, l.sgkW, l.unempW, l.gv, l.dv, l.net, l.sgkE, l.unempE, l.cost])]
        : [['Alıcı adı', 'IBAN', 'Tutar', 'Açıklama'], ...run.lines.map(l => [l.name, D.personOf(d, l.personId)?.iban || '', l.net, `${D.monthName(run.period)} maaş`])];
      const ws = window.XLSX.utils.aoa_to_sheet(rows), wb = window.XLSX.utils.book_new(); window.XLSX.utils.book_append_sheet(wb, ws, a === 'xlsx' ? 'Bordro' : 'Talimat');
      download(new Blob([window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' })]), `${a === 'xlsx' ? 'bordro' : 'maas-talimati'}-${run.period}.xlsx`);
      if (a === 'bank' && run.lines.some(l => !D.personOf(d, l.personId)?.iban)) toast('Bazı çalışanların IBAN bilgisi eksik; Ekip > Düzenle\'den ekleyebilirsin');
    }
  };
  body.onchange = e => {
    const k = e.target.dataset.gross; if (k == null) return;
    const mi = +run.period.slice(5) - 1, g = +e.target.value || 0;
    save(r => { const l = r.lines[+k]; Object.assign(l, D.calcPay(g, mi, S)); });
  };
}
function slip(d, run, l) {
  const w = window.open('', '_blank'); if (!w) { toast('Açılır pencere engellendi'); return; }
  const p = D.personOf(d, l.personId) || {}, R = (a, b) => `<tr><td>${a}</td><td style="text-align:right">${D.money(b)}</td></tr>`;
  w.document.write(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Ücret pusulası – ${esc(l.name)}</title><style>body{font:14px/1.5 system-ui,sans-serif;max-width:640px;margin:40px auto;color:#111}table{width:100%;border-collapse:collapse}td{padding:6px 4px;border-bottom:1px solid #e5e7eb}h1{font-size:22px;margin:0}small{color:#555}</style></head><body>
    <h1>Ücret pusulası</h1><small>${esc(d.profile.legal || d.profile.name)} · ${D.monthName(run.period)}</small><p><b>${esc(l.name)}</b><br>${esc(p.role || '')}${p.start ? ' · İşe giriş: ' + D.dateTR(p.start) : ''}</p>
    <table>${R('Brüt ücret', l.gross)}${R('SGK işçi payı', -l.sgkW)}${R('İşsizlik sigortası işçi payı', -l.unempW)}${R('Gelir vergisi (istisna sonrası)', -l.gv)}${R('Damga vergisi (istisna sonrası)', -l.dv)}<tr><td><b>Net ödenen</b></td><td style="text-align:right"><b>${D.money(l.net)}</b></td></tr></table>
    <p><small>Bu pusula Masa Ofis'te tahmini olarak hesaplanmıştır; resmi bordro yerine geçmez.</small></p><script>onload=()=>print()<\/script></body></html>`);
  w.document.close();
}
