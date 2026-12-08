// Şirket modülü — veri katmanı
// Tüm şirket verisi tek kayıtta (tür: company) tutulur; giriş yapılmışsa buluta eşitlenir.
import { store, uid } from './store.js';
import { scheduleSync } from './cloud.js';

export const CID = 'company-main';
const listeners = new Set();
export const onCompany = fn => { listeners.add(fn); return () => listeners.delete(fn); };

let cache = null;
export async function load() {
  const f = await store.get(CID);
  cache = f ? f.content : null;
  if (cache) migrate(cache);
  return cache;
}
export const data = () => cache;
let saveT = null;
// Değişikliği uygula ve kaydet. fn(d) veriyi değiştirir.
export async function mutate(fn, { silent = false } = {}) {
  fn(cache);
  clearTimeout(saveT);
  saveT = setTimeout(persist, 250);
  if (!silent) listeners.forEach(l => l());
}
async function persist() {
  const old = await store.get(CID);
  await store.put({ ...(old || {}), id: CID, type: 'company', title: cache.profile.name || 'Şirket', content: cache, created: old?.created || Date.now(), updated: Date.now() });
  scheduleSync();
}
export async function flushCompany() { if (saveT) { clearTimeout(saveT); saveT = null; await persist(); } }
export async function reset(withSample) {
  cache = withSample ? sample() : empty();
  await persist(); listeners.forEach(l => l());
}
function migrate(d) {
  d.categories ||= DEFAULT_CATS(); d.accounts ||= []; d.txs ||= []; d.cards ||= []; d.invoices ||= []; d.people ||= []; d.leaves ||= [];
  d.payroll ||= { settings: PAYROLL_DEFAULTS(), runs: [] }; d.payroll.settings = { ...PAYROLL_DEFAULTS(), ...d.payroll.settings };
  d.filings ||= []; d.docs ||= []; d.meetings ||= []; d.plan ||= { hires: [], extraIncome: 0 };
}

// ---------- Yardımcılar ----------
export const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return ymd(d); };
export const monthKey = s => s.slice(0, 7);
export const addMonths = (key, n) => { const [y, m] = key.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const monthName = (key, short = false) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('tr-TR', short ? { month: 'short' } : { month: 'long', year: 'numeric' }); };
const nf = {};
export function money(v, cur = 'TRY', dec = 2) {
  const k = cur + dec; nf[k] ||= new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, minimumFractionDigits: dec, maximumFractionDigits: dec });
  return nf[k].format(Number(v) || 0);
}
export const compact = (v, cur = 'TRY') => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 }).format(Number(v) || 0);
export const dateTR = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => s ? new Date(s + (s.length === 10 ? 'T12:00' : '')).toLocaleDateString('tr-TR', o) : '';
export const balance = (d, accId) => { const a = d.accounts.find(x => x.id === accId); return (a?.opening || 0) + d.txs.filter(t => t.accountId === accId).reduce((s, t) => s + t.amount, 0); };
export const catOf = (d, id) => d.categories.find(c => c.id === id);
export const personOf = (d, id) => d.people.find(p => p.id === id);
export const invoiceTotal = inv => inv.items.reduce((s, i) => s + i.qty * i.price * (1 + (i.vat || 0) / 100), 0);
export const invoiceSub = inv => inv.items.reduce((s, i) => s + i.qty * i.price, 0);
export function invoiceStatus(inv) { if (inv.status === 'paid') return 'paid'; if (inv.status === 'draft') return 'draft'; return inv.due < ymd() ? 'overdue' : 'sent'; }
export const INV_LABEL = { draft: 'Taslak', sent: 'Gönderildi', overdue: 'Gecikmiş', paid: 'Ödendi' };
export function onLeave(d, personId, day = ymd()) { return d.leaves.some(l => l.personId === personId && l.status === 'approved' && l.type !== 'uzaktan' && l.from <= day && l.to >= day); }
export const LEAVE_TYPES = { yillik: 'Yıllık izin', hastalik: 'Hastalık', mazeret: 'Mazeret', ucretsiz: 'Ücretsiz izin', uzaktan: 'Uzaktan çalışma' };
export const initials = n => (n || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toLocaleUpperCase('tr');
const PALETTE = ['#a78bfa', '#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#fb7c4a', '#60a5fa', '#2dd4bf', '#f87171', '#c084fc'];
export const colorFor = s => PALETTE[[...(s || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];

// Aylık net harcama (burn) ve nakit ömrü
export function monthly(d, months = 6, end = monthKey(ymd())) {
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const k = addMonths(end, -i), tx = d.txs.filter(t => monthKey(t.date) === k && !t.transfer && cur(d, t) === 'TRY');
    out.push({ key: k, income: tx.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0), spend: -tx.filter(t => t.amount < 0).reduce((s, t) => s + t.amount, 0) });
  }
  return out;
}
const cur = (d, t) => d.accounts.find(a => a.id === t.accountId)?.currency || 'TRY';
export const cashTRY = d => d.accounts.filter(a => (a.currency || 'TRY') === 'TRY').reduce((s, a) => s + balance(d, a.id), 0);
export function burnRunway(d) {
  const m = monthly(d, 4).slice(0, 3); // son 3 tam ay
  const net = m.reduce((s, x) => s + (x.spend - x.income), 0) / 3;
  const cash = cashTRY(d);
  return { burn: net, cash, runway: net > 0 ? cash / net : Infinity };
}

// ---------- Bordro ----------
export const PAYROLL_DEFAULTS = () => ({
  year: 2026, minGross: 33030, // 2026 brüt asgari ücret
  brackets: [[190000, 15], [400000, 20], [1500000, 27], [5300000, 35], [Infinity, 40]], // ücretliler 2026
  sgkW: 14, unempW: 1, sgkE: 21.75, discount: 2, unempE: 2, stamp: 0.759, ceilingX: 9,
});
function incomeTax(base, br) { let t = 0, prev = 0; for (const [lim, r] of br) { if (base <= prev) break; t += (Math.min(base, lim) - prev) * r / 100; prev = lim; } return t; }
// monthIdx: 0 = Ocak. Kümülatif matrahta yıl boyunca aynı ücret varsayılır.
export function calcPay(gross, monthIdx, S) {
  const br = S.brackets.map(([l, r]) => [l === null ? Infinity : l, r]);
  const base = Math.min(gross, S.minGross * S.ceilingX);
  const sgkW = base * S.sgkW / 100, unempW = base * S.unempW / 100;
  const matrah = gross - sgkW - unempW;
  const cum = matrah * monthIdx;
  let gv = incomeTax(cum + matrah, br) - incomeTax(cum, br);
  const mwMatrah = S.minGross * (1 - (S.sgkW + S.unempW) / 100), mwCum = mwMatrah * monthIdx;
  const gvEx = incomeTax(mwCum + mwMatrah, br) - incomeTax(mwCum, br);
  gv = Math.max(0, gv - gvEx);
  const dv = Math.max(0, (gross - S.minGross) * S.stamp / 100);
  const net = gross - sgkW - unempW - gv - dv;
  const sgkE = base * (S.sgkE - S.discount) / 100, unempE = base * S.unempE / 100;
  const r = v => Math.round(v * 100) / 100;
  return { gross: r(gross), sgkW: r(sgkW), unempW: r(unempW), gv: r(gv), dv: r(dv), net: r(net), sgkE: r(sgkE), unempE: r(unempE), cost: r(gross + sgkE + unempE) };
}

// ---------- Başlangıç verisi ----------
const DEFAULT_CATS = () => [
  ['satis', 'Satış geliri', 'in', '#34d399'], ['hizmet', 'Hizmet geliri', 'in', '#2dd4bf'], ['diger-gelir', 'Diğer gelir', 'in', '#a3e635'],
  ['maas', 'Maaş ve bordro', 'out', '#a78bfa'], ['kira', 'Kira', 'out', '#f472b6'], ['vergi', 'Vergi ve SGK', 'out', '#f87171'], ['yazilim', 'Yazılım ve abonelik', 'out', '#38bdf8'],
  ['pazarlama', 'Pazarlama', 'out', '#fb7c4a'], ['seyahat', 'Seyahat ve ulaşım', 'out', '#fbbf24'], ['yemek', 'Yemek', 'out', '#facc15'], ['ofis', 'Ofis giderleri', 'out', '#c084fc'], ['danismanlik', 'Danışmanlık', 'out', '#60a5fa'], ['banka', 'Banka masrafı', 'out', '#94a3b8'],
].map(([id, name, kind, color]) => ({ id, name, kind, color }));

function empty() {
  return { v: 1, profile: { name: 'Şirketim', legal: '', taxOffice: '', vkn: '', mersis: '', address: '', founded: '', phone: '', email: '', iban: '' }, categories: DEFAULT_CATS(), accounts: [], txs: [], cards: [], invoices: [], people: [], leaves: [], payroll: { settings: PAYROLL_DEFAULTS(), runs: [] }, filings: defaultFilings(), docs: [], meetings: [], plan: { hires: [], extraIncome: 0 } };
}
function nextDay(day, from = ymd()) { const [y, m] = from.split('-').map(Number); let d = new Date(y, m - 1, day); if (ymd(d) < from) d = new Date(y, m, day); return ymd(d); }
function defaultFilings() {
  return [
    { id: uid(), title: 'Muhtasar ve prim hizmet beyannamesi', kind: 'beyan', due: nextDay(26), recur: 'monthly', note: 'Bordro sonrası; SGK ve gelir vergisi stopajı', history: [] },
    { id: uid(), title: 'KDV beyannamesi', kind: 'beyan', due: nextDay(28), recur: 'monthly', note: '', history: [] },
    { id: uid(), title: 'e-Defter berat yükleme', kind: 'beyan', due: nextDay(28), recur: 'monthly', note: 'Mali müşavirle teyit edin', history: [] },
    { id: uid(), title: 'Geçici vergi beyannamesi', kind: 'beyan', due: (() => { const t = ymd(), y = +t.slice(0, 4); return [2, 5, 8, 11, 14].map(m => ymd(new Date(y, m - 1, 17))).find(x => x >= t); })(), recur: 'quarterly', note: 'Çeyreği izleyen ikinci ayın 17\'si', history: [] },
    { id: uid(), title: 'Kurumlar vergisi beyannamesi', kind: 'beyan', due: `${new Date().getFullYear() + 1}-04-30`, recur: 'yearly', note: '', history: [] },
    { id: uid(), title: 'Olağan genel kurul toplantısı', kind: 'kurul', due: `${new Date().getFullYear() + 1}-03-31`, recur: 'yearly', note: 'Hesap döneminin bitiminden itibaren 3 ay içinde', history: [] },
  ];
}

// Belirlenimci (her seferinde aynı) sahte rastgele sayı
function rng(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
export function sample() {
  const d = empty(), R = rng(20261208), pick = a => a[Math.floor(R() * a.length)], amt = (a, b) => Math.round((a + R() * (b - a)) / 10) * 10;
  const today = ymd(), thisM = monthKey(today);
  d.profile = { name: 'Kuzey Yazılım A.Ş.', legal: 'Kuzey Yazılım ve Danışmanlık Anonim Şirketi', taxOffice: 'Kozyatağı', vkn: '1234567890', mersis: '0123456789000015', address: 'Atatürk Mah. Örnek Sok. No:1 Kat:3, Ataşehir / İstanbul', founded: '2023-03-14', phone: '0 216 000 00 00', email: 'info@kuzeyyazilim.com.tr', iban: 'TR00 0000 0000 0000 0000 0000 00' };
  d.accounts = [
    { id: 'acc1', name: 'Ana ticari hesap', bank: 'Örnek Bank', iban: 'TR12 0006 4000 0011 2345 6789 01', currency: 'TRY', opening: 2650000, color: '#38bdf8' },
    { id: 'acc2', name: 'Vergi ve SGK hesabı', bank: 'Örnek Bank', iban: 'TR45 0006 4000 0011 2345 6789 02', currency: 'TRY', opening: 520000, color: '#a78bfa' },
    { id: 'acc3', name: 'Döviz hesabı', bank: 'Diğer Banka', iban: 'TR78 0001 0000 0099 8877 6655 44', currency: 'USD', opening: 18400, color: '#34d399' },
  ];
  const P = (name, role, dept, managerId, gross, start, extra = {}) => ({ id: 'p' + (d.people.length + 1), name, role, dept, managerId, email: name.toLocaleLowerCase('tr').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').replace(/\s+/g, '.') + '@kuzeyyazilim.com.tr', phone: '', start, gross, status: 'active', ...extra });
  d.people.push(P('Elif Kaya', 'Kurucu & Genel Müdür', 'Yönetim', null, 180000, '2023-03-14'));
  d.people.push(P('Mert Demir', 'Teknik Lider', 'Yazılım', 'p1', 145000, '2023-05-02'));
  d.people.push(P('Zeynep Arslan', 'Ürün Tasarımcısı', 'Ürün', 'p1', 98000, '2024-01-15'));
  d.people.push(P('Can Yıldız', 'Kıdemli Geliştirici', 'Yazılım', 'p2', 120000, '2023-09-04'));
  d.people.push(P('Ayşe Şahin', 'Geliştirici', 'Yazılım', 'p2', 82000, '2024-06-03'));
  d.people.push(P('Burak Öztürk', 'Satış Müdürü', 'Satış', 'p1', 105000, '2024-02-12'));
  d.people.push(P('Selin Aydın', 'Müşteri Başarı Uzmanı', 'Satış', 'p6', 64000, '2025-03-10'));
  d.people.push(P('Deniz Çelik', 'Muhasebe ve İK', 'Operasyon', 'p1', 70000, '2024-09-16'));
  d.leaves = [
    { id: uid(), personId: 'p3', type: 'yillik', from: addDays(today, -1), to: addDays(today, 3), note: 'Tatil', status: 'approved', created: Date.now() - 864e6 },
    { id: uid(), personId: 'p5', type: 'yillik', from: addDays(today, 9), to: addDays(today, 13), note: 'Aile ziyareti', status: 'pending', created: Date.now() - 864e5 },
    { id: uid(), personId: 'p7', type: 'mazeret', from: addDays(today, 2), to: addDays(today, 2), note: 'Resmi işlem', status: 'pending', created: Date.now() - 3600e3 },
    { id: uid(), personId: 'p4', type: 'uzaktan', from: today, to: today, note: '', status: 'approved', created: Date.now() - 864e5 * 3 },
  ];
  d.cards = [
    { id: 'card1', name: 'Şirket kartı – Yönetim', holder: 'p1', last4: '4821', limit: 150000, frozen: false, accountId: 'acc1', color: '#1f2937' },
    { id: 'card2', name: 'Yazılım abonelikleri', holder: 'p2', last4: '7710', limit: 60000, frozen: false, accountId: 'acc1', color: '#4c1d95' },
    { id: 'card3', name: 'Satış ve seyahat', holder: 'p6', last4: '3398', limit: 80000, frozen: false, accountId: 'acc1', color: '#0f766e' },
  ];
  const customers = ['Atlas Lojistik', 'Mavi Deniz Turizm', 'Ege Gıda', 'Pera Mimarlık', 'Doruk Enerji', 'Lale Kozmetik'];
  const T = (date, desc, amount, accountId, category, extra = {}) => d.txs.push({ id: uid(), date, desc, amount, accountId, category, note: '', ...extra });
  // Son 7 ay hareketleri
  for (let i = 6; i >= 0; i--) {
    const mk = addMonths(thisM, -i), day = n => `${mk}-${String(n).padStart(2, '0')}`, ok = n => day(n) <= today;
    const growth = 1 + (6 - i) * 0.06;
    for (let k = 0; k < 5; k++) { const dd = 3 + k * 5; if (ok(dd)) T(day(dd), `${pick(customers)} – fatura tahsilatı`, amt(90000, 260000) * growth, 'acc1', pick(['satis', 'hizmet'])); }
    if (ok(1)) T(day(1), 'Ofis kirası', -85000, 'acc1', 'kira');
    if (ok(5)) T(day(5), 'Maaş ödemeleri', -Math.round(d.people.reduce((s, p) => s + calcPay(p.gross, +mk.slice(5) - 1, d.payroll.settings).net, 0)), 'acc1', 'maas');
    if (ok(26)) T(day(26), 'SGK ve muhtasar ödemesi', -amt(240000, 270000), 'acc2', 'vergi');
    if (ok(28)) T(day(28), 'KDV ödemesi', -amt(60000, 140000), 'acc2', 'vergi');
    if (ok(10)) T(day(10), 'Vergi hesabına aktarım', -380000, 'acc1', '', { transfer: 'acc2' });
    if (ok(10)) T(day(10), 'Ana hesaptan aktarım', 380000, 'acc2', '', { transfer: 'acc1' });
    if (ok(7)) T(day(7), 'Bulut sunucu hizmeti', -amt(18000, 26000), 'acc1', 'yazilim', { cardId: 'card2' });
    if (ok(8)) T(day(8), 'Tasarım aracı aboneliği', -4200, 'acc1', 'yazilim', { cardId: 'card2' });
    if (ok(12)) T(day(12), 'Proje yönetim aracı', -6800, 'acc1', 'yazilim', { cardId: 'card2' });
    if (ok(14)) T(day(14), 'Dijital reklam', -amt(25000, 45000), 'acc1', 'pazarlama', { cardId: 'card3' });
    if (ok(18)) T(day(18), 'Müşteri ziyareti – uçak bileti', -amt(6000, 14000), 'acc1', 'seyahat', { cardId: 'card3' });
    if (ok(20)) T(day(20), 'Ekip öğle yemeği', -amt(5000, 9000), 'acc1', 'yemek', { cardId: 'card1' });
    if (ok(22)) T(day(22), 'Mali müşavirlik hizmeti', -15000, 'acc1', 'danismanlik');
    if (ok(15)) T(day(15), 'Elektrik, internet', -amt(7000, 11000), 'acc1', 'ofis');
    if (ok(27)) T(day(27), 'Hesap işletim ücreti', -450, 'acc1', 'banka');
    if (ok(16)) T(day(16), 'Yurt dışı müşteri ödemesi', amt(2500, 6000), 'acc3', 'hizmet');
  }
  // Son günlerin kategorisiz hareketleri
  [[-2, 'POS – KIRTASİYE DÜNYASI', -1840, 'card1'], [-2, 'EFT GELEN – PERA MİMARLIK', 148000, null], [-3, 'YEMEKSEPETİ*ORDER', -2360, 'card1'], [-4, 'TAKSİ HİZMETİ', -620, 'card3'],
    [-5, 'HAVALE – D. ENERJİ', 96500, null], [-6, 'AMZN MKTPLACE', -3150, 'card2'], [-1, 'KARGO ÖDEMESİ', -480, 'card1'], [0, 'OTOPARK', -250, 'card3']]
    .forEach(([o, desc, a, card]) => T(addDays(today, o), desc, a, 'acc1', '', card ? { cardId: card } : {}));
  d.txs.sort((a, b) => b.date.localeCompare(a.date));
  // Faturalar
  const INV = (no, cust, issueOff, dueOff, items, status) => d.invoices.push({ id: uid(), no, customer: cust, email: 'muhasebe@' + cust.toLocaleLowerCase('tr').split(' ')[0].replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ç/g, 'c') + '.com', issue: addDays(today, issueOff), due: addDays(today, dueOff), items, status, paidAt: status === 'paid' ? addDays(today, dueOff - 2) : null });
  INV('KZY2026000118', 'Atlas Lojistik', -48, -18, [{ desc: 'Filo takip yazılımı – Ekim lisansı', qty: 1, price: 120000, vat: 20 }], 'sent');
  INV('KZY2026000121', 'Ege Gıda', -40, -10, [{ desc: 'Mobil uygulama geliştirme – 2. etap', qty: 1, price: 95000, vat: 20 }, { desc: 'Bakım', qty: 2, price: 7500, vat: 20 }], 'sent');
  INV('KZY2026000124', 'Mavi Deniz Turizm', -20, 10, [{ desc: 'Rezervasyon modülü', qty: 1, price: 168000, vat: 20 }], 'sent');
  INV('KZY2026000125', 'Lale Kozmetik', -12, 18, [{ desc: 'E-ticaret entegrasyonu', qty: 1, price: 84000, vat: 20 }], 'sent');
  INV('KZY2026000126', 'Pera Mimarlık', -30, 0, [{ desc: 'Proje portalı', qty: 1, price: 123333.33, vat: 20 }], 'paid');
  INV('KZY2026000127', 'Doruk Enerji', -3, 27, [{ desc: 'Enerji izleme paneli – kurulum', qty: 1, price: 210000, vat: 20 }], 'sent');
  INV('KZY2026000128', 'Atlas Lojistik', 0, 30, [{ desc: 'Filo takip yazılımı – Aralık lisansı', qty: 1, price: 120000, vat: 20 }], 'draft');
  // Geçen ayın bordrosu ödendi, bu ay taslak
  const lastM = addMonths(thisM, -1), S = d.payroll.settings;
  const run = (period, status) => { const mi = +period.slice(5) - 1; const lines = d.people.map(p => ({ personId: p.id, name: p.name, ...calcPay(p.gross, mi, S) })); return { id: uid(), period, status, lines, created: Date.now(), payDay: `${addMonths(period, 1)}-05`, history: [{ at: Date.now(), s: status }] }; };
  d.payroll.runs = [run(addMonths(thisM, -2), 'paid'), run(lastM, 'paid')];
  // Kurul toplantıları
  d.meetings = [
    { id: uid(), title: 'Yönetim kurulu – çeyrek değerlendirmesi', date: addDays(today, 9), time: '10:00', location: 'Merkez ofis toplantı odası', attendees: ['p1', 'p2', 'p6'], agenda: '1. Çeyrek sonuçları\n2. 2027 bütçesi\n3. İşe alım planı', decisions: '', status: 'planned' },
    { id: uid(), title: 'Yönetim kurulu – yatırım kararı', date: addDays(today, -62), time: '14:00', location: 'Çevrim içi', attendees: ['p1', 'p2', 'p6'], agenda: '1. Yeni ürün yatırımı', decisions: 'Yeni ürün için 1.500.000 TL bütçe ayrılmasına oybirliğiyle karar verildi.', status: 'done' },
  ];
  d.docs = [
    { id: uid(), name: 'Vergi levhası', kind: 'Resmi', expires: `${new Date().getFullYear() + 1}-05-31`, added: Date.now(), size: 0 },
    { id: uid(), name: 'İmza sirküleri', kind: 'Resmi', expires: '', added: Date.now(), size: 0 },
    { id: uid(), name: 'Ticaret sicil gazetesi – kuruluş', kind: 'Resmi', expires: '', added: Date.now(), size: 0 },
    { id: uid(), name: 'Ofis kira sözleşmesi', kind: 'Sözleşme', expires: addDays(today, 40), added: Date.now(), size: 0 },
    { id: uid(), name: 'İş sağlığı ve güvenliği hizmet sözleşmesi', kind: 'Sözleşme', expires: addDays(today, 120), added: Date.now(), size: 0 },
  ];
  d.plan = { hires: [{ id: uid(), role: 'Geliştirici', gross: 85000, start: addMonths(thisM, 2) }], extraIncome: 0 };
  d.sample = true;
  return d;
}

// ---------- Banka ekstresi içe aktarma ----------
// rows: dizi dizisi (ilk satır başlık olabilir). Tarih / açıklama / tutar (ya da borç-alacak) sütunlarını tahmin eder.
export function guessColumns(rows) {
  const head = rows[0].map(h => String(h || '').toLocaleLowerCase('tr'));
  const find = re => head.findIndex(h => re.test(h));
  return { date: find(/tarih|date|valör/), desc: find(/açıklama|aciklama|description|işlem|detay|alıcı|karşı/), amount: find(/^tutar|amount|miktar|işlem tutarı/), debit: find(/borç|borc|çıkan|debit/), credit: find(/alacak|giren|credit/), header: head.some(h => /tarih|date|tutar|amount|açıklama/.test(h)) };
}
export function parseAmount(v) {
  if (typeof v === 'number') return v;
  let s = String(v || '').replace(/[^\d,.\-+]/g, ''); if (!s) return 0;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  return parseFloat(s) || 0;
}
export function parseDate(v) {
  if (typeof v === 'number') { const d = new Date(Math.round((v - 25569) * 864e5)); return ymd(new Date(d.getTime() + d.getTimezoneOffset() * 6e4)); }
  const s = String(v || '').trim(); let m;
  if ((m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return m[0];
  const d = new Date(s); return isNaN(d) ? '' : ymd(d);
}
// Açıklamaya göre otomatik kategori (daha önce aynı açıklamayla kategorilenen harekete bakar)
const RULES = [
  ['maas', /maaş|maas|bordro|ücret öd/], ['kira', /\bkira/], ['vergi', /sgk|vergi|gib|kdv|muhtasar|stopaj|harç|harc/],
  ['yemek', /yemeksepeti|getir|trendyol yemek|restoran|restaurant|cafe|kafe|lokanta|kahve|starbucks|burger|pizza|yemek/],
  ['seyahat', /taksi|uber|bitaksi|otopark|thy|türk hava|turk hava|pegasus|ajet|otel|hotel|akaryakıt|akaryakit|opet|shell|petrol ofisi|bp |hgs|ogs|köprü|otoyol/],
  ['yazilim', /aws|amazon web|google|microsoft|adobe|github|figma|notion|slack|zoom|apple\.com|openai|anthropic|hosting|domain|abonelik|subscription|amzn/],
  ['ofis', /kırtasiye|kirtasiye|kargo|aras|yurtiçi|mng|ptt|elektrik|enerjisa|ck enerji|igdaş|igdas|doğalgaz|dogalgaz|\bsu\b|iski|aski|internet|turkcell|türk telekom|turk telekom|vodafone|superonline|temizlik|market|migros|a101|bim\b|şok\b/],
  ['pazarlama', /reklam|ads|meta |facebook|instagram|linkedin|tiktok|google ads/],
  ['danismanlik', /müşavir|musavir|avukat|hukuk|danışman|danisman|noter/],
  ['banka', /masraf|komisyon|işletim ücreti|isletim ucreti|eft ücret|havale ücret|bsmv|kart aidat/],
];
export function suggestCategory(d, desc, amount) {
  const low = desc.toLocaleLowerCase('tr');
  if (amount > 0) { if (/eft gelen|havale gelen|fast gelen|gelen eft|gelen havale|tahsil|fatura|ödeme alındı/.test(low)) return 'satis'; }
  else for (const [c, re] of RULES) if (re.test(low) && d.categories.some(x => x.id === c)) return c;
  const key = desc.toLocaleLowerCase('tr').replace(/[\d*#.-]+/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 2).join(' ');
  if (!key) return '';
  const hit = d.txs.find(t => t.category && t.desc.toLocaleLowerCase('tr').includes(key) && Math.sign(t.amount) === Math.sign(amount));
  return hit?.category || '';
}
