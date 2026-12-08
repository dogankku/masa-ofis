// Şirket modülü — kabuk, özet paneli, analiz ve ayarlar
import { esc, toast, loadScript, LIBS } from './store.js';
import { modal, confirmBox } from './ui.js';
import * as D from './company-data.js';
import { renderBank, renderCards, renderInvoices } from './company-finance.js';
import { renderTeam, renderPayroll } from './company-people.js';
import { renderCompany } from './company-docs.js';

const TABS = [
  ['ozet', 'Özet', '◎'], ['analiz', 'Analiz', '↗'], ['banka', 'Banka', '₺'], ['kartlar', 'Kartlar', '▭'], ['faturalar', 'Faturalar', '🧾'],
  ['ekip', 'Ekip', '👥'], ['bordro', 'Bordro', '💳'], ['sirket', 'Şirket', '🏛'],
];
let root = null, tab = 'ozet', unsub = null;
const charts = new Set();
export function destroyCharts() { charts.forEach(c => c.destroy()); charts.clear(); }
export async function chart(canvas, cfg) {
  await loadScript(LIBS.chart);
  const css = getComputedStyle(document.documentElement), ink = css.getPropertyValue('--muted').trim(), line = css.getPropertyValue('--line').trim();
  window.Chart.defaults.color = ink; window.Chart.defaults.borderColor = line; window.Chart.defaults.font.family = css.getPropertyValue('--font');
  const c = new window.Chart(canvas, cfg); charts.add(c); return c;
}

export async function showCompany(el, sub) {
  root = el; tab = TABS.some(t => t[0] === sub) ? sub : tab;
  const d = await D.load();
  unsub?.(); unsub = D.onCompany(() => { if (!root.hidden) draw(); });
  if (!d) return welcome();
  draw();
}
function welcome() {
  root.innerHTML = `<div class="co-welcome"><div class="co-wcard">
    <p class="eyebrow">Şirket paneli</p><h1>İşletmeni tek yerden yönet</h1>
    <p class="sub">Banka hesapları, kartlar, faturalar, ekip, izinler, bordro ve şirket evrakları bir arada. Verilerin bu cihazda tutulur; Masa Ofis hesabınla giriş yaptıysan buluta da eşitlenir.</p>
    <div class="co-wgrid">${TABS.slice(2).map(([, n, i]) => `<span><b>${i}</b>${n}</span>`).join('')}</div>
    <div class="row"><button class="btn grad" data-s="1">Örnek verilerle başla</button><button class="btn" data-s="0">Boş başla</button></div>
    <small class="sub">Örnek veriler hayali bir şirkete aittir. İstediğin zaman Ayarlar'dan silebilirsin.</small></div></div>`;
  root.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => { await D.reset(b.dataset.s === '1'); draw(); });
}

function draw() {
  const d = D.data(); if (!d) return welcome();
  destroyCharts(); document.querySelector('.co-undo')?.remove();
  const pendingLeaves = d.leaves.filter(l => l.status === 'pending').length, uncat = d.txs.filter(t => !t.category && !t.transfer).length;
  const overdue = d.invoices.filter(i => D.invoiceStatus(i) === 'overdue').length;
  const badge = { banka: uncat, ekip: pendingLeaves, faturalar: overdue };
  root.innerHTML = `<div class="co">
    <header class="co-head">
      <div class="co-id"><span class="co-logo" style="--c:${D.colorFor(d.profile.name)}">${esc(D.initials(d.profile.name))}</span><div><b>${esc(d.profile.name)}</b><small>${d.sample ? 'Örnek veriler · ' : ''}${new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</small></div></div>
      <nav class="co-tabs" role="tablist">${TABS.map(([k, n, i]) => `<a href="#sirket/${k}" class="${k === tab ? 'on' : ''}" role="tab"><span>${i}</span>${n}${badge[k] ? `<em>${badge[k]}</em>` : ''}</a>`).join('')}</nav>
      <button class="icon-btn" id="coSettings" title="Şirket ayarları">⚙</button>
    </header>
    <div class="co-body" id="coBody"></div></div>`;
  root.querySelector('#coSettings').onclick = settings;
  const body = root.querySelector('#coBody');
  const ctx = { d, body, mutate: D.mutate, go: t => { location.hash = '#sirket/' + t; } };
  ({ ozet: dashboard, analiz: analytics, banka: renderBank, kartlar: renderCards, faturalar: renderInvoices, ekip: renderTeam, bordro: renderPayroll, sirket: renderCompany })[tab](ctx);
}

// ---------- Özet ----------
async function dashboard({ d, body, go }) {
  const today = D.ymd(), mk = D.monthKey(today);
  const { burn, cash, runway } = D.burnRunway(d);
  const uncat = d.txs.filter(t => !t.category && !t.transfer);
  const active = d.people.filter(p => p.status === 'active'), working = active.filter(p => !D.onLeave(d, p.id) && ![0, 6].includes(new Date().getDay()));
  const away = active.filter(p => D.onLeave(d, p.id));
  const cardSpend = -d.txs.filter(t => t.cardId && D.monthKey(t.date) === mk && t.amount < 0).reduce((s, t) => s + t.amount, 0);
  const overdue = d.invoices.filter(i => D.invoiceStatus(i) === 'overdue'), open = d.invoices.filter(i => ['sent', 'overdue'].includes(D.invoiceStatus(i)));
  const other = d.accounts.filter(a => a.currency && a.currency !== 'TRY');
  const figs = [
    ['Toplam bakiye', D.money(cash, 'TRY', 0), other.map(a => D.money(D.balance(d, a.id), a.currency, 0)).join(' · ') || `${d.accounts.length} hesap`, 'banka'],
    ['Kategorisiz hareket', uncat.length, uncat.length ? 'Kategorilemek için tıkla' : 'Hepsi düzenli ✓', 'banka', uncat.length ? 'warn' : 'ok'],
    ['Bugün çalışan', `${working.length}/${active.length}`, away.length ? `${away.map(p => p.name.split(' ')[0]).join(', ')} izinde` : 'Herkes burada', 'ekip'],
    ['Kart harcaması (bu ay)', D.money(cardSpend, 'TRY', 0), `${d.cards.filter(c => !c.frozen).length} aktif kart`, 'kartlar'],
    ['Aylık net harcama', D.money(Math.max(0, burn), 'TRY', 0), burn <= 0 ? 'Şirket kâr ediyor 🎉' : 'Son 3 ay ortalaması', 'analiz'],
    ['Nakit ömrü', runway === Infinity ? '∞' : runway.toFixed(1) + ' ay', runway === Infinity ? 'Gelir giderden fazla' : 'Bu hızla nakit biter: ' + D.monthName(D.addMonths(mk, Math.floor(runway))), 'analiz', runway < 6 ? 'warn' : 'ok'],
    ['Gecikmiş fatura', overdue.length, overdue.length ? D.money(overdue.reduce((s, i) => s + D.invoiceTotal(i), 0), 'TRY', 0) + ' tahsil edilmedi' : 'Gecikme yok', 'faturalar', overdue.length ? 'bad' : 'ok'],
    ['Açık alacak', D.money(open.reduce((s, i) => s + D.invoiceTotal(i), 0), 'TRY', 0), `${open.length} fatura`, 'faturalar'],
  ];
  const run = d.payroll.runs.find(r => r.period === mk);
  const next = d.meetings.filter(m => m.status !== 'done' && m.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const nextFiling = d.filings.filter(f => f.due).sort((a, b) => a.due.localeCompare(b.due))[0];
  body.innerHTML = `
    <section class="co-strip-wrap"><button class="icon-btn co-pg" data-pg="-1" aria-label="Önceki">‹</button><div class="co-strip" id="coStrip">${figs.map(([l, v, s, t, tone]) => `<button class="co-fig ${tone || ''}" data-go="${t}"><small>${l}</small><b>${esc(String(v))}</b><span>${esc(s)}</span></button>`).join('')}</div><button class="icon-btn co-pg" data-pg="1" aria-label="Sonraki">›</button></section>
    <div class="co-grid">
      <section class="co-card span2"><header><h3>Gelir ve harcama</h3><div class="seg sm" id="coMetric"><button data-m="income" class="on">Gelir</button><button data-m="spend">Harcama</button></div><div class="seg sm" id="coRange"><button data-r="7">7 gün</button><button data-r="30" class="on">30 gün</button><button data-r="90">90 gün</button></div></header>
        <div class="co-kpi" id="coKpi"></div><div class="co-chart"><canvas id="coRev"></canvas></div></section>
      <section class="co-card"><header><h3>Bordro · ${D.monthName(mk)}</h3><a href="#sirket/bordro" class="more">Aç →</a></header>${payrollMini(d, run)}</section>
      <section class="co-card"><header><h3>Yapılacaklar</h3><a href="#gorevler" class="more">Tümü →</a></header><form class="co-todo-add"><input placeholder="Görev ekle ve Enter'a bas"></form><div id="coTodos" class="co-todos"></div></section>
      <section class="co-card"><header><h3>Son e-postalar</h3><a href="#posta" class="more">Posta →</a></header><div id="coMail" class="co-list"><p class="sub">Yükleniyor…</p></div></section>
      <section class="co-card"><header><h3>Takvimde sırada</h3><a href="#sirket/sirket" class="more">Şirket →</a></header>
        ${next ? `<div class="co-meet"><div class="co-date"><b>${new Date(next.date + 'T12:00').getDate()}</b><small>${D.dateTR(next.date, { month: 'short' })}</small></div><div><b>${esc(next.title)}</b><small>${esc(next.time || '')} · ${esc(next.location || '')}</small><small>${next.attendees.map(id => esc(D.personOf(d, id)?.name || id)).join(', ')}</small></div></div>` : '<p class="sub">Planlanmış kurul toplantısı yok.</p>'}
        ${nextFiling ? `<div class="co-meet small"><div class="co-date alt"><b>${new Date(nextFiling.due + 'T12:00').getDate()}</b><small>${D.dateTR(nextFiling.due, { month: 'short' })}</small></div><div><b>${esc(nextFiling.title)}</b><small>${dueText(nextFiling.due)}</small></div></div>` : ''}
      </section>
      <section class="co-card"><header><h3>Bugün ekip</h3><a href="#sirket/ekip" class="more">Ekip →</a></header><div class="co-people">${active.map(p => `<span class="co-av ${D.onLeave(d, p.id) ? 'away' : ''}" title="${esc(p.name)} · ${D.onLeave(d, p.id) ? 'İzinde' : 'Çalışıyor'}" style="--c:${D.colorFor(p.name)}">${esc(D.initials(p.name))}</span>`).join('') || '<p class="sub">Henüz çalışan eklenmedi.</p>'}</div>
        ${d.leaves.filter(l => l.status === 'pending').length ? `<a class="co-alert" href="#sirket/ekip">⏳ ${d.leaves.filter(l => l.status === 'pending').length} izin talebi onay bekliyor</a>` : ''}</section>
    </div>`;
  body.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  const strip = body.querySelector('#coStrip');
  body.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => strip.scrollBy({ left: +b.dataset.pg * strip.clientWidth * 0.8, behavior: 'smooth' }));
  // Gelir grafiği
  let metric = 'income', range = 30, ch = null;
  const series = () => {
    const days = [...Array(range)].map((_, i) => D.addDays(today, i - range + 1));
    const val = (from, i) => d.txs.filter(t => !t.transfer && t.date === D.addDays(from, i) && (metric === 'income' ? t.amount > 0 : t.amount < 0) && (d.accounts.find(a => a.id === t.accountId)?.currency || 'TRY') === 'TRY').reduce((s, t) => s + Math.abs(t.amount), 0);
    let a = 0, b = 0; const cur = [], prev = [];
    days.forEach((_, i) => { a += val(days[0], i); b += val(D.addDays(days[0], -range), i); cur.push(a); prev.push(b); });
    return { labels: days.map(x => D.dateTR(x, { day: 'numeric', month: 'short' })), cur, prev };
  };
  const renderChart = async () => {
    const s = series(), diff = s.prev.at(-1) ? (s.cur.at(-1) - s.prev.at(-1)) / s.prev.at(-1) * 100 : 0;
    const good = metric === 'income' ? diff >= 0 : diff <= 0;
    body.querySelector('#coKpi').innerHTML = `<b>${D.money(s.cur.at(-1), 'TRY', 0)}</b><span class="${good ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} %${Math.abs(diff).toFixed(1)}</span><small>önceki ${range} güne göre (${D.money(s.prev.at(-1), 'TRY', 0)})</small>`;
    const col = metric === 'income' ? '#34d399' : '#f472b6';
    if (ch) { ch.data.labels = s.labels; ch.data.datasets[0].data = s.cur; ch.data.datasets[1].data = s.prev; ch.data.datasets[0].borderColor = col; ch.data.datasets[0].backgroundColor = col + '22'; ch.update(); return; }
    ch = await chart(body.querySelector('#coRev'), { type: 'line', data: { labels: s.labels, datasets: [
      { label: 'Bu dönem', data: s.cur, borderColor: col, backgroundColor: col + '22', fill: true, tension: .35, pointRadius: 0, borderWidth: 2.5 },
      { label: 'Önceki dönem', data: s.prev, borderColor: '#8c90a0', borderDash: [5, 5], pointRadius: 0, borderWidth: 1.5, tension: .35 }] },
      options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${D.money(c.parsed.y, 'TRY', 0)}` } } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } }, y: { ticks: { callback: v => D.compact(v) } } } } });
  };
  body.querySelector('#coMetric').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; metric = b.dataset.m; body.querySelectorAll('#coMetric button').forEach(x => x.classList.toggle('on', x === b)); renderChart(); };
  body.querySelector('#coRange').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; range = +b.dataset.r; body.querySelectorAll('#coRange button').forEach(x => x.classList.toggle('on', x === b)); renderChart(); };
  renderChart();
  // Yapılacaklar (Görevler modülüyle ortak)
  const tasks = await import('./tasks.js');
  const drawTodos = async () => {
    const list = await tasks.todayTasks();
    body.querySelector('#coTodos').innerHTML = list.slice(0, 7).map(t => `<label class="co-todo"><input type="checkbox" data-t="${t.id}"><span>${esc(t.title)}</span>${t.content.due && t.content.due < today ? '<em>Gecikti</em>' : ''}</label>`).join('') || '<p class="sub">Bugün için görev yok 🎉</p>';
  };
  body.querySelector('#coTodos').onchange = async e => {
    const id = e.target.dataset.t; if (!id) return;
    const { store } = await import('./store.js'); const { scheduleSync } = await import('./cloud.js');
    const t = await store.get(id); t.content.done = true; t.content.doneAt = Date.now(); t.updated = Date.now(); await store.put(t); scheduleSync();
    e.target.closest('.co-todo').classList.add('done'); toast('Görev tamamlandı ✓'); tasks.refreshBadge(); setTimeout(drawTodos, 600);
  };
  body.querySelector('.co-todo-add').onsubmit = async e => { e.preventDefault(); const i = e.target.querySelector('input'); if (!i.value.trim()) return; await tasks.createTask({ title: i.value.trim(), myDay: true }); i.value = ''; drawTodos(); };
  drawTodos();
  // E-postalar
  import('./mail.js').then(async ({ inboxPreview, openMessageById, colorFor }) => {
    const box = body.querySelector('#coMail'); if (!box) return;
    try {
      const r = await inboxPreview();
      if (!r) { box.innerHTML = '<p class="sub">Posta hesabı bağlı değil.</p><a class="btn small" href="#posta">Hesap bağla</a>'; return; }
      box.innerHTML = r.items.slice(0, 4).map(m => `<button class="co-row" data-mid="${esc(m.id)}"><span class="co-av sm" style="--c:${colorFor(m.from.address)}">${esc(D.initials(m.from.name || m.from.address))}</span><span><b class="${m.isRead ? '' : 'unread'}">${esc(m.from.name || m.from.address)}</b><small>${esc(m.subject || '(konu yok)')}</small></span><time>${new Date(m.date).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</time></button>`).join('') || '<p class="sub">Gelen kutusu boş.</p>';
      box.onclick = e => { const b = e.target.closest('[data-mid]'); if (b) openMessageById(b.dataset.mid, r.provider); };
    } catch { box.innerHTML = '<p class="sub">Posta hesabı bağlı değil.</p><a class="btn small" href="#posta">Hesap bağla</a>'; }
  });
}
export function dueText(s) { const n = Math.round((new Date(s + 'T12:00') - new Date(D.ymd() + 'T12:00')) / 864e5); return n < 0 ? `${-n} gün gecikti` : n === 0 ? 'Bugün son gün' : n === 1 ? 'Yarın son gün' : `${n} gün kaldı`; }
export const PAY_STEPS = [['draft', 'Taslak'], ['approved', 'Onaylandı'], ['submitted', 'Bankaya gönderildi'], ['paid', 'Ödendi']];
function payrollMini(d, run) {
  if (!run) return `<p class="sub">Bu ayın bordrosu henüz hazırlanmadı.</p><a class="btn grad small" href="#sirket/bordro">Bordro hazırla</a>`;
  const idx = PAY_STEPS.findIndex(s => s[0] === run.status), tot = run.lines.reduce((s, l) => s + l.net, 0), cost = run.lines.reduce((s, l) => s + l.cost, 0);
  return `<div class="co-steps">${PAY_STEPS.map(([k, l], i) => `<span class="${i <= idx ? 'on' : ''}">${l}</span>`).join('')}</div>
    <div class="co-kv"><span>Net ödenecek</span><b>${D.money(tot, 'TRY', 0)}</b></div><div class="co-kv"><span>İşverene maliyet</span><b>${D.money(cost, 'TRY', 0)}</b></div><div class="co-kv"><span>Ödeme günü</span><b>${D.dateTR(run.payDay)}</b></div>`;
}

// ---------- Analiz ----------
async function analytics({ d, body, mutate }) {
  const mk = D.monthKey(D.ymd());
  const months = D.monthly(d, 12);
  const { burn, cash } = D.burnRunway(d);
  body.innerHTML = `<div class="co-grid">
    <section class="co-card span2"><header><h3>Aylık gelir ve harcama</h3></header><div class="co-chart tall"><canvas id="anBar"></canvas></div></section>
    <section class="co-card"><header><h3>Harcama dağılımı</h3><select id="anPer" class="co-sel"><option value="1">Bu ay</option><option value="3" selected>Son 3 ay</option><option value="12">Son 12 ay</option></select></header><div class="co-chart"><canvas id="anPie"></canvas></div><div id="anTop" class="co-list"></div></section>
    <section class="co-card span3"><header><h3>Nakit ömrü planlayıcı</h3><small class="sub">İşe alımları ve ek geliri ekle, nakdin ne zaman biteceğini gör</small></header>
      <div class="rw">
        <div class="rw-in">
          <label>Bugünkü nakit<input type="number" id="rwCash" value="${Math.round(cash)}" step="1000"></label>
          <label>Aylık net harcama (son 3 ay)<input type="number" id="rwBurn" value="${Math.round(burn)}" step="1000"></label>
          <label>Ek aylık gelir beklentisi<input type="number" id="rwInc" value="${d.plan.extraIncome || 0}" step="1000"></label>
          <h4>Planlanan işe alımlar</h4><div id="rwHires"></div>
          <form id="rwAdd" class="rw-add"><input name="role" placeholder="Pozisyon" required><input name="gross" type="number" placeholder="Brüt maaş" required min="0" step="1000"><input name="start" type="month" value="${D.addMonths(mk, 1)}" required><button class="btn small">Ekle</button></form>
        </div>
        <div><div class="rw-out" id="rwOut"></div><div class="co-chart tall"><canvas id="rwChart"></canvas></div></div>
      </div></section></div>`;
  await chart(body.querySelector('#anBar'), { type: 'bar', data: { labels: months.map(m => D.monthName(m.key, true)), datasets: [
    { label: 'Gelir', data: months.map(m => m.income), backgroundColor: '#34d399', borderRadius: 6 }, { label: 'Harcama', data: months.map(m => m.spend), backgroundColor: '#f472b6', borderRadius: 6 },
    { type: 'line', label: 'Net', data: months.map(m => m.income - m.spend), borderColor: '#a78bfa', pointRadius: 3, tension: .3 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${D.money(c.parsed.y, 'TRY', 0)}` } } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: v => D.compact(v) } } } } });
  let pie = null;
  const drawPie = async () => {
    const n = +body.querySelector('#anPer').value, from = D.addMonths(mk, -(n - 1));
    const by = {};
    d.txs.filter(t => t.amount < 0 && !t.transfer && D.monthKey(t.date) >= from).forEach(t => { by[t.category || ''] = (by[t.category || ''] || 0) - t.amount; });
    const rows = Object.entries(by).sort((a, b) => b[1] - a[1]), tot = rows.reduce((s, r) => s + r[1], 0);
    const lab = k => D.catOf(d, k)?.name || 'Kategorisiz', col = k => D.catOf(d, k)?.color || '#64748b';
    body.querySelector('#anTop').innerHTML = rows.slice(0, 6).map(([k, v]) => `<div class="co-kv"><span><i class="dot" style="background:${col(k)}"></i>${esc(lab(k))}</span><b>${D.money(v, 'TRY', 0)} <small>%${(v / tot * 100).toFixed(0)}</small></b></div>`).join('');
    pie?.destroy(); charts.delete(pie);
    pie = await chart(body.querySelector('#anPie'), { type: 'doughnut', data: { labels: rows.map(r => lab(r[0])), datasets: [{ data: rows.map(r => r[1]), backgroundColor: rows.map(r => col(r[0])), borderWidth: 0 }] }, options: { maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.label}: ${D.money(c.parsed, 'TRY', 0)}` } } } } });
  };
  body.querySelector('#anPer').onchange = drawPie; drawPie();
  // Nakit ömrü planlayıcı
  let rw = null;
  const S = d.payroll.settings;
  const plan = () => {
    const c0 = +body.querySelector('#rwCash').value || 0, b0 = +body.querySelector('#rwBurn').value || 0, inc = +body.querySelector('#rwInc').value || 0;
    const labels = [], base = [], withH = []; let a = c0, b = c0, outA = null, outB = null;
    for (let i = 0; i <= 24; i++) {
      const m = D.addMonths(mk, i); labels.push(D.monthName(m, true) + (m.endsWith('-01') ? ' ' + m.slice(2, 4) : ''));
      if (i) {
        const hires = d.plan.hires.filter(h => h.start <= m).reduce((s, h) => s + D.calcPay(+h.gross, 0, S).cost, 0);
        a -= b0; b -= b0 + hires - inc;
      }
      base.push(a); withH.push(b);
      if (a < 0 && outA === null) outA = m; if (b < 0 && outB === null) outB = m;
    }
    const txt = (o, n) => o ? `<b class="bad">${D.monthName(o)}</b> ayında nakit biter` : n <= 0 ? '<b class="ok">Nakit azalmıyor</b>' : '<b class="ok">24 ay boyunca yeterli</b>';
    body.querySelector('#rwOut').innerHTML = `<div><small>Bugünkü gidişle</small>${txt(outA, b0)}</div><div><small>Planla birlikte</small>${txt(outB, b0 - inc)}</div><div><small>İşe alımların aylık maliyeti (tam kadro)</small><b>${D.money(d.plan.hires.reduce((s, h) => s + D.calcPay(+h.gross, 0, S).cost, 0), 'TRY', 0)}</b></div>`;
    body.querySelector('#rwHires').innerHTML = d.plan.hires.map(h => `<div class="rw-h"><b>${esc(h.role)}</b><span>${D.money(+h.gross, 'TRY', 0)} brüt · ${D.monthName(h.start)}</span><small>maliyet ${D.money(D.calcPay(+h.gross, 0, S).cost, 'TRY', 0)}/ay</small><button class="icon-btn" data-rm="${h.id}" title="Kaldır">✕</button></div>`).join('') || '<p class="sub">Henüz planlanmış işe alım yok.</p>';
    return { labels, base, withH };
  };
  const drawPlan = async () => {
    const p = plan();
    if (rw) { rw.data.labels = p.labels; rw.data.datasets[0].data = p.base; rw.data.datasets[1].data = p.withH; rw.update(); return; }
    rw = await chart(body.querySelector('#rwChart'), { type: 'line', data: { labels: p.labels, datasets: [
      { label: 'Bugünkü gidiş', data: p.base, borderColor: '#8c90a0', borderDash: [5, 5], pointRadius: 0, tension: .2 },
      { label: 'Plan ile', data: p.withH, borderColor: '#a78bfa', backgroundColor: '#a78bfa22', fill: 'origin', pointRadius: 0, tension: .2, borderWidth: 2.5 }] },
      options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${D.money(c.parsed.y, 'TRY', 0)}` } } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 9 } }, y: { ticks: { callback: v => D.compact(v) } } } } });
  };
  ['#rwCash', '#rwBurn'].forEach(s => body.querySelector(s).oninput = drawPlan);
  body.querySelector('#rwInc').oninput = e => { mutate(x => { x.plan.extraIncome = +e.target.value || 0; }, { silent: true }); drawPlan(); };
  body.querySelector('#rwAdd').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); mutate(x => { x.plan.hires.push({ id: Math.random().toString(36).slice(2), role: f.get('role'), gross: +f.get('gross'), start: f.get('start') }); }, { silent: true }); e.target.reset(); e.target.start.value = D.addMonths(mk, 1); drawPlan(); };
  body.querySelector('#rwHires').onclick = e => { const id = e.target.closest('[data-rm]')?.dataset.rm; if (id) { mutate(x => { x.plan.hires = x.plan.hires.filter(h => h.id !== id); }, { silent: true }); drawPlan(); } };
  drawPlan();
}

// ---------- Ayarlar ----------
async function settings() {
  const d = D.data(), S = d.payroll.settings;
  const v = await modal('Şirket ayarları', [
    { name: 'name', label: 'Şirket adı (kısa)', value: d.profile.name },
    { name: 'sgkE', label: 'SGK işveren payı % (indirimsiz)', value: S.sgkE, type: 'number' },
    { name: 'discount', label: 'İşveren prim indirimi (puan) — imalat dışı 2, imalat 5', value: S.discount, type: 'number' },
    { name: 'minGross', label: 'Brüt asgari ücret (₺)', value: S.minGross, type: 'number' },
    { name: 'stamp', label: 'Damga vergisi %', value: S.stamp, type: 'number' },
    { name: 'brackets', label: 'Gelir vergisi dilimleri (sınır:oran, virgülle)', value: S.brackets.map(([l, r]) => `${l === Infinity || l === null ? '∞' : l}:${r}`).join(', ') },
  ], { ok: 'Kaydet', text: 'Varsayılanlar 2026 yılı değerleridir. Mevzuat değiştiğinde ya da teşvik kullanıyorsanız mali müşavirinizle kontrol edip güncelleyin. Diğer şirket bilgileri “Şirket” sekmesindedir.' });
  if (!v) return;
  const br = v.brackets.split(',').map(x => x.trim().split(':')).filter(x => x.length === 2).map(([l, r]) => [/∞|inf/i.test(l) ? null : +String(l).replace(/\./g, ''), +r]);
  if (br.length < 2 || br.some(([l, r], i) => !(r > 0) || (l === null && i !== br.length - 1))) { toast('Dilimler anlaşılamadı; ör. 190000:15, 400000:20, ∞:40'); return; }
  await D.mutate(x => { x.profile.name = v.name.trim() || x.profile.name; Object.assign(x.payroll.settings, { sgkE: +v.sgkE, discount: +v.discount, minGross: +v.minGross, stamp: +v.stamp, brackets: br }); });
  toast('Ayarlar kaydedildi');
}
export async function resetCompany(withSample) {
  if (!await confirmBox(withSample ? 'Örnek veriler yüklensin mi?' : 'Tüm şirket verileri silinsin mi?', 'Bu işlem şirket panelindeki mevcut verilerin yerine geçer ve geri alınamaz. (Görevler, e-postalar ve belgeler etkilenmez.)', withSample ? 'Örnekleri yükle' : 'Hepsini sil')) return;
  await D.reset(withSample); toast(withSample ? 'Örnek veriler yüklendi' : 'Şirket verileri sıfırlandı');
}
