// Şablon galerisi — belge, tablo ve sunum şablonları (Türkçe resmi yazışma dahil)
import { esc } from './store.js';

const today = () => new Date().toLocaleDateString('tr-TR');
const P = (t, style = '') => `<p${style ? ` style="${style}"` : ''}>${t}</p>`;
const R = t => P(t, 'text-align:right');
const C = t => P(t, 'text-align:center');
const J = t => P(t, 'text-align:justify;text-indent:1.25cm');
const TABLE = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const doc = (html, page = {}, extra = {}) => ({ html, header: '', footer: '', comments: [], page: { size: 'A4', orient: 'p', margin: 'normal', cols: 1, numbers: 'none', ...page }, ...extra });

// ---------- Tablo yardımcısı ----------
// rows: A1'den başlayan 2 boyutlu dizi. opts: { widths, head: [satır no'ları], styles: {A1:{…}}, ... }
const COLS = 'ABCDEFGHIJKLMNOP';
function sheet(name, rows, { widths = [], head = [1], total = [], styles = {}, fmt = {}, charts = [], valid = [], cf = [], freeze = { r: 0, c: 0 }, notes = {}, merges = [], rowH = {} } = {}) {
  const cells = {}, st = {};
  rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '' && v != null) cells[COLS[c] + (r + 1)] = String(v); }));
  for (const r of head) rows[r - 1]?.forEach((_, c) => { st[COLS[c] + r] = { b: 1, bg: '#2a2f3d', bb: 1 }; });
  for (const r of total) rows[r - 1]?.forEach((_, c) => { st[COLS[c] + r] = { b: 1, bt: 1 }; });
  // fmt: { 'C': 'try' } ya da { 'C2:C10': 'try' }
  for (const [k, f] of Object.entries(fmt)) {
    const m = /^([A-Z])(?:(\d+)(?::[A-Z](\d+))?)?$/.exec(k); if (!m) continue;
    const r1 = m[2] ? +m[2] : 1, r2 = m[3] ? +m[3] : m[2] ? +m[2] : rows.length;
    for (let r = r1; r <= r2; r++) { const a = m[1] + r; st[a] = { ...(st[a] || {}), fmt: f }; }
  }
  for (const [k, v] of Object.entries(styles)) st[k] = { ...(st[k] || {}), ...v };
  const colW = {}; widths.forEach((w, i) => { if (w) colW[i] = w; });
  return { name, cells, styles: st, rows: Math.max(100, rows.length + 20), cols: 26, colW, rowH, merges, freeze, cf, filter: null, charts, valid, notes };
}
const book = (...sheets) => ({ sheets, active: 0 });

// ---------- Sunum yardımcısı ----------
let n = 0;
const id = () => 'tp' + (++n).toString(36) + Math.random().toString(36).slice(2, 6);
const TXT = (x, y, w, h, html, size, color, o = {}) => ({ id: id(), type: 'text', x, y, w, h, html, size, color, align: 'left', font: o.font || 'Geist, "Segoe UI", sans-serif', ...o });
const BOX = (x, y, w, h, fill, shape = 'rect') => ({ id: id(), type: 'shape', shape, x, y, w, h, fill });
function deck(theme, palette, slides) {
  const { bg, title, text, accent } = palette;
  const out = slides.map(s => {
    const els = [];
    if (s.kind === 'title') els.push(TXT(80, 170, 800, 110, s.t, 54, title, { bold: true, align: 'center' }), BOX(430, 292, 100, 5, accent), TXT(160, 315, 640, 60, s.s || '', 24, text, { align: 'center' }));
    else if (s.kind === 'section') els.push(BOX(60, 200, 8, 140, accent), TXT(90, 200, 780, 90, s.t, 50, title, { bold: true }), TXT(90, 290, 780, 50, s.s || '', 22, text));
    else if (s.kind === 'cards') {
      els.push(TXT(60, 40, 840, 80, s.t, 38, title, { bold: true }), BOX(60, 118, 110, 6, accent));
      const w = (840 - (s.items.length - 1) * 20) / s.items.length;
      s.items.forEach(([h, b], i) => { const x = 60 + i * (w + 20); els.push(BOX(x, 160, w, 300, accent + '22', 'round'), TXT(x + 20, 180, w - 40, 60, h, 26, accent, { bold: true }), TXT(x + 20, 240, w - 40, 200, b, 18, text)); });
    } else if (s.kind === 'stats') {
      els.push(TXT(60, 40, 840, 80, s.t, 38, title, { bold: true }), BOX(60, 118, 110, 6, accent));
      const w = (840 - (s.items.length - 1) * 20) / s.items.length;
      s.items.forEach(([v, l], i) => { const x = 60 + i * (w + 20); els.push(TXT(x, 200, w, 100, v, 60, accent, { bold: true, align: 'center' }), TXT(x, 310, w, 60, l, 20, text, { align: 'center' })); });
    } else if (s.kind === 'table') {
      els.push(TXT(60, 40, 840, 80, s.t, 38, title, { bold: true }), BOX(60, 118, 110, 6, accent));
      els.push({ id: id(), type: 'table', x: 60, y: 150, w: 840, h: 46 * s.rows.length, html: `<table style="--acc:${accent}"><thead><tr>${s.rows[0].map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${s.rows.slice(1).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`, size: 18, color: text, font: 'Geist, "Segoe UI", sans-serif' });
    } else els.push(TXT(60, 40, 840, 80, s.t, 38, title, { bold: true }), BOX(60, 118, 110, 6, accent), TXT(60, 150, 840, 340, `<ul>${s.items.map(i => `<li>${i}</li>`).join('')}</ul>`, 24, text));
    return { id: id(), bg, trans: 'fade', notes: s.notes || '', els };
  });
  return { theme, slides: out };
}

// ---------- Şablonlar ----------
export const TEMPLATES = [
  // ===== Belgeler =====
  { id: 'dilekce', type: 'doc', cat: 'Resmi', name: 'Dilekçe', desc: 'Kuruma hitaben genel dilekçe', build: () => doc(
    R(today()) + '<p><br></p>' + C('<b>……………… MÜDÜRLÜĞÜNE</b>') + C('<b>……………… / ŞEHİR</b>') + '<p><br></p>' +
    J('……………… tarihinde ……………… konusunda başvuruda bulunmuş bulunmaktayım. Başvurumla ilgili ……………… hususunun incelenerek gereğinin yapılmasını arz ederim.') +
    J('Gereğini bilgilerinize saygılarımla arz ederim.') + '<p><br></p>' + R('Ad SOYAD') + R('İmza') + '<p><br></p>' +
    P('<b>Adres:</b> ……………………………………………') + P('<b>Telefon:</b> 0 (5__) ___ __ __') + P('<b>T.C. Kimlik No:</b> ___________') + '<p><br></p>' + P('<b>Ekler:</b>') + '<ol><li>……………</li></ol>', { margin: 'normal' }) },
  { id: 'resmi-yazi', type: 'doc', cat: 'Resmi', name: 'Resmi yazı', desc: 'Resmî Yazışma Yönetmeliği düzeninde üst yazı', build: () => doc(
    C('<b>T.C.</b>') + C('<b>……………… VALİLİĞİ</b>') + C('<b>……………… Müdürlüğü</b>') + '<p><br></p>' +
    `<table class="plain"><tbody><tr><td>Sayı&nbsp;&nbsp;: E-12345678-000-0000</td><td style="text-align:right">${today()}</td></tr><tr><td>Konu&nbsp;: ………………</td><td></td></tr></tbody></table>` + '<p><br></p>' +
    C('<b>……………… BAŞKANLIĞINA</b>') + '<p><br></p>' + P('İlgi&nbsp;&nbsp;: a) ……………… tarihli ve ……… sayılı yazı.') + '<p><br></p>' +
    J('İlgi (a) yazı ile ……………… hususu bildirilmiştir. Bu çerçevede ……………… yapılması uygun görülmüştür.') + J('Bilgilerinizi ve gereğini rica ederim.') + '<p><br></p>' +
    R('Ad SOYAD') + R('Unvan') + '<p><br></p>' + P('<b>Ek:</b>') + P('1- ……………… (… sayfa)') + '<p><br></p>' + P('<b>Dağıtım:</b>') + P('Gereği:&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Bilgi:'),
    {}, { footer: 'Adres: ……………… · Telefon: ……………… · E-posta: ………………' }) },
  { id: 'istifa', type: 'doc', cat: 'Resmi', name: 'İstifa dilekçesi', desc: 'İhbar süresine uyarak iş akdini sonlandırma', build: () => doc(
    R(today()) + '<p><br></p>' + C('<b>……………… A.Ş.</b>') + C('<b>İNSAN KAYNAKLARI MÜDÜRLÜĞÜNE</b>') + '<p><br></p>' +
    J('Şirketinizde ……………… tarihinden bu yana ……………… pozisyonunda çalışmaktayım. Kişisel nedenlerle iş sözleşmemi, yasal ihbar süresine uyarak ……………… tarihi itibarıyla sona erdirmek istiyorum.') +
    J('Çalıştığım süre boyunca gösterilen destek için teşekkür eder, gereğini arz ederim.') + '<p><br></p>' + R('Ad SOYAD') + R('İmza') + P('<b>Adres:</b> ……………………')) },
  { id: 'cv', type: 'doc', cat: 'Kişisel', name: 'Özgeçmiş (CV)', desc: 'Sade, tek sayfa özgeçmiş', build: () => doc(
    '<h1>Ad SOYAD</h1>' + P('<b>Unvan / Hedef pozisyon</b> · Şehir · e-posta@ornek.com · 0 (5__) ___ __ __ · linkedin.com/in/…') +
    '<h2>Özet</h2>' + P('Alanında … yıl deneyimli, … konusunda uzmanlaşmış; … sonuçlar elde etmiş bir profesyonel.') +
    '<h2>Deneyim</h2><h3>Pozisyon — Şirket <span style="font-weight:400">(2022 – Günümüz)</span></h3><ul><li>Somut başarı: %… artış sağladı</li><li>Sorumluluk ve kullanılan araçlar</li></ul>' +
    '<h3>Pozisyon — Şirket <span style="font-weight:400">(2019 – 2022)</span></h3><ul><li>Başarı</li><li>Proje</li></ul>' +
    '<h2>Eğitim</h2>' + P('<b>Üniversite</b> — Bölüm, Lisans (2015 – 2019)') +
    '<h2>Yetenekler</h2>' + P('Yetenek 1 · Yetenek 2 · Yetenek 3') + '<h2>Diller</h2>' + P('Türkçe (ana dil) · İngilizce (ileri)') + '<h2>Referanslar</h2>' + P('İstendiğinde sunulacaktır.'), { margin: 'narrow' }) },
  { id: 'onyazi', type: 'doc', cat: 'Kişisel', name: 'Ön yazı (başvuru mektubu)', desc: 'İş başvurusuna eşlik eden mektup', build: () => doc(
    P('Ad SOYAD') + P('e-posta@ornek.com · 0 (5__) ___ __ __') + R(today()) + '<p><br></p>' + P('Sayın ………………,') +
    J('……………… ilanınızda yer alan ……………… pozisyonu için başvurmak istiyorum. … yıllık deneyimim ve … alanındaki çalışmalarımla ekibinize katkı sağlayabileceğime inanıyorum.') +
    J('Önceki görevimde ……………… sağladım. Şirketinizin ……………… hedeflerine bu deneyimle destek olmak isterim.') +
    J('Özgeçmişimi ekte bilgilerinize sunuyor, görüşme fırsatı için teşekkür ediyorum.') + '<p><br></p>' + P('Saygılarımla,') + P('Ad SOYAD')) },
  { id: 'teklif', type: 'doc', cat: 'İş', name: 'Fiyat teklifi', desc: 'Kalemli, KDV dahil fiyat teklifi', build: () => doc(
    '<h1>FİYAT TEKLİFİ</h1>' + `<table class="plain"><tbody><tr><td><b>Firma Adı</b><br>Adres<br>Vergi Dairesi / No</td><td style="text-align:right"><b>Teklif No:</b> 2026-001<br><b>Tarih:</b> ${today()}<br><b>Geçerlilik:</b> 15 gün</td></tr></tbody></table>` +
    P('<b>Sayın:</b> ……………… (Müşteri)') + P('Talebiniz doğrultusunda hazırladığımız teklif aşağıdadır.') +
    TABLE(['#', 'Ürün / Hizmet', 'Miktar', 'Birim fiyat', 'Tutar'], [['1', '……………', '1', '0,00 ₺', '0,00 ₺'], ['2', '……………', '1', '0,00 ₺', '0,00 ₺'], ['', '<b>Ara toplam</b>', '', '', '0,00 ₺'], ['', 'KDV (%20)', '', '', '0,00 ₺'], ['', '<b>Genel toplam</b>', '', '', '<b>0,00 ₺</b>']]) +
    '<h3>Koşullar</h3><ul><li>Ödeme: siparişte %50, teslimde %50</li><li>Teslim süresi: … iş günü</li><li>Fiyatlara KDV dahildir.</li></ul>' + '<p><br></p>' + R('Yetkili Ad SOYAD') + R('Kaşe / İmza')) },
  { id: 'tutanak', type: 'doc', cat: 'İş', name: 'Toplantı tutanağı', desc: 'Katılımcılar, gündem, kararlar, görevler', build: () => doc(
    '<h1>Toplantı Tutanağı</h1>' + TABLE(['Bilgi', ''], [['Tarih / Saat', today() + ' · __:__'], ['Yer', '……………'], ['Yönetici', '……………'], ['Katılımcılar', '……………'], ['Tutanağı tutan', '……………']]) +
    '<h2>Gündem</h2><ol><li>……………</li><li>……………</li></ol><h2>Görüşmeler</h2>' + P('……………') +
    '<h2>Alınan kararlar</h2><ol><li>……………</li></ol><h2>Görevler</h2>' + TABLE(['Görev', 'Sorumlu', 'Son tarih'], [['……………', '……', '……'], ['……………', '……', '……']]) +
    '<h2>Bir sonraki toplantı</h2>' + P('Tarih: ……………') + '<p><br></p>' + TABLE(['Ad SOYAD', 'İmza'], [['', ''], ['', ''], ['', '']])) },
  { id: 'rapor', type: 'doc', cat: 'İş', name: 'Proje raporu', desc: 'Yönetici özeti, bulgular, öneriler', build: () => doc(
    '<h1>Proje Raporu</h1>' + P(`<i>Hazırlayan: Ad Soyad · ${today()}</i>`) + '<h2>1. Yönetici özeti</h2>' + P('Projenin amacı, ulaşılan sonuç ve öneri birkaç cümlede.') +
    '<h2>2. Kapsam ve yöntem</h2>' + P('……………') + '<h2>3. Bulgular</h2><h3>3.1 ……………</h3>' + P('……………') + '<h3>3.2 ……………</h3>' + P('……………') +
    '<h2>4. Riskler</h2>' + TABLE(['Risk', 'Olasılık', 'Etki', 'Önlem'], [['……', 'Orta', 'Yüksek', '……'], ['……', 'Düşük', 'Orta', '……']]) +
    '<h2>5. Öneriler ve sonraki adımlar</h2><ol><li>……………</li><li>……………</li></ol>', { numbers: 'bottom-center' }) },
  { id: 'mektup', type: 'doc', cat: 'Kişisel', name: 'Resmî olmayan mektup', desc: 'Kısa mektup / teşekkür yazısı', build: () => doc(R(today()) + '<p><br></p>' + P('Sevgili ………,') + J('……………') + J('……………') + '<p><br></p>' + P('Sevgilerimle,') + P('………')) },

  // ===== Tablolar =====
  { id: 'butce', type: 'sheet', cat: 'Kişisel', name: 'Aylık bütçe', desc: 'Gelir, gider, kalan ve pasta grafiği', build: () => book(sheet('Bütçe', [
    ['Gelirler', 'Tutar'], ['Maaş', '45000'], ['Ek gelir', '5000'], ['Toplam gelir', '=TOPLA(B2:B3)'], [],
    ['Giderler', 'Tutar'], ['Kira', '15000'], ['Market', '8000'], ['Faturalar', '3500'], ['Ulaşım', '2500'], ['Eğitim', '2000'], ['Sağlık', '1000'], ['Eğlence', '2500'], ['Diğer', '1500'], ['Toplam gider', '=TOPLA(B7:B14)'], [],
    ['Kalan', '=B4-B15'], ['Tasarruf oranı', '=EĞERHATA(B17/B4;0)'],
  ], { widths: [180, 140], head: [1, 6], total: [4, 15, 17], fmt: { 'B2:B17': 'try', B18: 'pct' }, charts: [{ id: 'c1', range: 'A7:B14', type: 'doughnut', title: 'Gider dağılımı', stacked: false, x: 380, y: 20, w: 420, h: 320 }],
    cf: [{ range: 'B17', type: 'lt', a: '0', b: '', color: '#7f1d1d' }] })) },
  { id: 'fatura', type: 'sheet', cat: 'İş', name: 'Fatura (KDV\'li)', desc: 'Kalemler, KDV, genel toplam ve yazıyla tutar', build: () => book(sheet('Fatura', [
    ['FATURA', '', '', '', '', ''], ['Satıcı', 'Firma adı · Vergi D. / No', '', 'Fatura No', 'A-0001'], ['Alıcı', 'Müşteri adı · Vergi D. / No', '', 'Tarih', today()], [],
    ['#', 'Açıklama', 'Miktar', 'Birim fiyat', 'KDV %', 'Tutar (KDV hariç)'],
    ['1', 'Ürün / hizmet', '1', '1000', '20', '=C6*D6'], ['2', '', '', '', '20', '=C7*D7'], ['3', '', '', '', '20', '=C8*D8'], ['4', '', '', '', '20', '=C9*D9'], ['5', '', '', '', '10', '=C10*D10'], [],
    ['', '', '', '', 'Ara toplam', '=TOPLA(F6:F10)'], ['', '', '', '', 'KDV', '=TOPLA.ÇARPIM(F6:F10;E6:E10)/100'], ['', '', '', '', 'Genel toplam', '=F12+F13'], [],
    ['Yalnız:', '=YAZIYLA(F14)'],
  ], { widths: [60, 260, 80, 110, 70, 160], head: [5], total: [14], fmt: { 'D6:D10': 'try', 'F6:F14': 'try' }, styles: { A1: { b: 1, fs: 22 }, A16: { b: 1 }, B16: { i: 1 } }, merges: ['A1:F1', 'B16:F16'], rowH: { 0: 40 } })) },
  { id: 'stok', type: 'sheet', cat: 'İş', name: 'Stok takibi', desc: 'Giriş-çıkış, kalan ve kritik stok uyarısı', build: () => book(sheet('Stok', [
    ['Ürün kodu', 'Ürün', 'Giriş', 'Çıkış', 'Kalan', 'Kritik seviye', 'Durum', 'Birim maliyet', 'Stok değeri'],
    ...[['ST-001', 'Ürün A', 120, 80, 25], ['ST-002', 'Ürün B', 60, 55, 10], ['ST-003', 'Ürün C', 200, 40, 30], ['ST-004', 'Ürün D', 15, 10, 8]].map(([k, u, g, c, kr], i) => {
      const r = i + 2; return [k, u, g, c, `=C${r}-D${r}`, kr, `=EĞER(E${r}<=F${r};"Sipariş ver";"Yeterli")`, '0', `=E${r}*H${r}`];
    }), ['', 'Toplam', '=TOPLA(C2:C5)', '=TOPLA(D2:D5)', '=TOPLA(E2:E5)', '', '', '', '=TOPLA(I2:I5)'],
  ], { widths: [100, 180, 80, 80, 80, 110, 120, 120, 130], total: [6], fmt: { 'H2:I6': 'try' }, freeze: { r: 1, c: 0 }, cf: [{ range: 'G2:G5', type: 'eq', a: 'Sipariş ver', b: '', color: '#7f1d1d' }] })) },
  { id: 'satis', type: 'sheet', cat: 'İş', name: 'Satış raporu', desc: 'Aylık ürün satışları, toplamlar ve grafik', build: () => {
    const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran'];
    const rows = [['Ay', 'Ürün A', 'Ürün B', 'Ürün C', 'Toplam'], ...months.map((m, i) => { const r = i + 2; return [m, 1200 + i * 150, 900 + (i % 3) * 200, 600 + i * 90, `=TOPLA(B${r}:D${r})`]; }), ['Toplam', '=TOPLA(B2:B7)', '=TOPLA(C2:C7)', '=TOPLA(D2:D7)', '=TOPLA(E2:E7)'], ['Ortalama', '=ORTALAMA(B2:B7)', '=ORTALAMA(C2:C7)', '=ORTALAMA(D2:D7)', '=ORTALAMA(E2:E7)']];
    return book(sheet('Satışlar', rows, { widths: [110, 110, 110, 110, 120], total: [8], fmt: { 'B2:E9': 'try' }, charts: [{ id: 'c1', range: 'A1:D7', type: 'bar', title: 'Aylık satışlar', stacked: true, x: 620, y: 20, w: 460, h: 300 }] }));
  } },
  { id: 'bordro', type: 'sheet', cat: 'İş', name: 'Maaş hesaplama', desc: 'Brütten nete basit hesap (oranları güncelleyin)', build: () => book(sheet('Bordro', [
    ['Personel', 'Brüt maaş', 'SGK işçi payı', 'İşsizlik payı', 'Gelir vergisi matrahı', 'Gelir vergisi', 'Damga vergisi', 'Net maaş'],
    ...[2, 3, 4].map(r => [`Personel ${r - 1}`, '0', `=B${r}*$K$2`, `=B${r}*$K$3`, `=B${r}-C${r}-D${r}`, `=E${r}*$K$4`, `=B${r}*$K$5`, `=B${r}-C${r}-D${r}-F${r}-G${r}`]),
    ['Toplam', '=TOPLA(B2:B4)', '=TOPLA(C2:C4)', '=TOPLA(D2:D4)', '=TOPLA(E2:E4)', '=TOPLA(F2:F4)', '=TOPLA(G2:G4)', '=TOPLA(H2:H4)'],
  ].map((r, i) => [...r, '', ...[['Oranlar', ''], ['SGK işçi', '0.14'], ['İşsizlik', '0.01'], ['Gelir vergisi', '0.15'], ['Damga', '0.00759']][i] || []]),
  { widths: [120, 120, 120, 110, 160, 120, 120, 130, 20, 120, 90], total: [5], fmt: { 'B2:H5': 'try', 'K2:K5': 'pct' }, styles: { J1: { b: 1, bg: '#2a2f3d' }, K1: { b: 1, bg: '#2a2f3d' } },
    notes: { J1: 'Oranları ve gelir vergisi dilimini yürürlükteki mevzuata göre güncelleyin. Asgari ücret istisnası ve kümülatif dilimler bu basit şablona dahil değildir.' } })) },
  { id: 'plan', type: 'sheet', cat: 'İş', name: 'Proje planı', desc: 'Görev, sorumlu, tarih, ilerleme, durum', build: () => book(sheet('Plan', [
    ['Görev', 'Sorumlu', 'Başlangıç', 'Bitiş', 'İlerleme', 'Durum', 'Not'],
    ['Analiz', 'Ayşe', '01.12.2026', '07.12.2026', '1', 'Tamamlandı', ''], ['Tasarım', 'Mehmet', '08.12.2026', '20.12.2026', '0.5', 'Devam ediyor', ''],
    ['Geliştirme', 'Ekip', '21.12.2026', '31.01.2027', '0', 'Başlamadı', ''], ['Test', 'Zeynep', '01.02.2027', '14.02.2027', '0', 'Başlamadı', ''], ['Yayın', 'Ekip', '15.02.2027', '15.02.2027', '0', 'Başlamadı', ''],
    [], ['Genel ilerleme', '', '', '', '=ORTALAMA(E2:E6)'],
  ], { widths: [180, 110, 110, 110, 90, 130, 200], total: [8], fmt: { 'E2:E8': 'pct' }, freeze: { r: 1, c: 0 },
    valid: [{ range: 'F2:F40', type: 'list', items: ['Başlamadı', 'Devam ediyor', 'Tamamlandı', 'Beklemede'] }],
    cf: [{ range: 'F2:F40', type: 'eq', a: 'Tamamlandı', b: '', color: '#14532d' }, { range: 'F2:F40', type: 'eq', a: 'Beklemede', b: '', color: '#78350f' }] })) },
  { id: 'notlar', type: 'sheet', cat: 'Eğitim', name: 'Not çizelgesi', desc: 'Sınav ortalaması, harf notu ve geçme durumu', build: () => book(sheet('Notlar', [
    ['Öğrenci', 'Vize', 'Ödev', 'Final', 'Ortalama', 'Harf', 'Durum'],
    ...['Öğrenci 1', 'Öğrenci 2', 'Öğrenci 3', 'Öğrenci 4'].map((s, i) => { const r = i + 2; return [s, 70 + i * 5, 80, 60 + i * 8, `=YUVARLA(B${r}*0,3+C${r}*0,2+D${r}*0,5;1)`, `=EĞER(E${r}>=85;"AA";EĞER(E${r}>=75;"BA";EĞER(E${r}>=65;"BB";EĞER(E${r}>=55;"CB";EĞER(E${r}>=50;"CC";"FF")))))`, `=EĞER(E${r}>=50;"Geçti";"Kaldı")`]; }),
    ['Sınıf ortalaması', '=ORTALAMA(B2:B5)', '=ORTALAMA(C2:C5)', '=ORTALAMA(D2:D5)', '=ORTALAMA(E2:E5)'],
  ].map(r => r.map(v => typeof v === 'string' ? v.replace(/(\d),(\d)/g, '$1.$2') : v)), { widths: [160, 80, 80, 80, 100, 70, 90], total: [6], cf: [{ range: 'G2:G5', type: 'eq', a: 'Kaldı', b: '', color: '#7f1d1d' }] })) },

  // ===== Sunumlar =====
  { id: 'is-sunumu', type: 'slides', cat: 'İş', name: 'İş sunumu', desc: 'Problem, çözüm, pazar, plan', build: () => deck('aurora', { bg: 'linear-gradient(135deg,#1e1b4b 0%,#581c87 55%,#9d174d 100%)', title: '#ffffff', text: '#e9e3ff', accent: '#f472b6' }, [
    { kind: 'title', t: 'Şirket / Ürün adı', s: 'Tek cümlelik değer önerisi' },
    { kind: 'list', t: 'Problem', items: ['Müşterinin yaşadığı sorun', 'Bugünkü çözümlerin eksikleri', 'Sorunun maliyeti'] },
    { kind: 'cards', t: 'Çözümümüz', items: [['Hızlı', 'Kısa açıklama'], ['Kolay', 'Kısa açıklama'], ['Uygun', 'Kısa açıklama']] },
    { kind: 'stats', t: 'Rakamlarla', items: [['%42', 'Büyüme'], ['12 bin', 'Kullanıcı'], ['4,8', 'Memnuniyet']] },
    { kind: 'table', t: 'Yol haritası', rows: [['Dönem', 'Hedef', 'Durum'], ['Ç1', 'Ürün çıkışı', 'Tamam'], ['Ç2', 'Pazarlama', 'Sürüyor'], ['Ç3', 'Yeni pazar', 'Planlandı']] },
    { kind: 'section', t: 'Teşekkürler', s: 'e-posta@ornek.com · www.ornek.com' },
  ]) },
  { id: 'proje-durum', type: 'slides', cat: 'İş', name: 'Proje durum raporu', desc: 'Özet, ilerleme, riskler, sonraki adımlar', build: () => deck('gece', { bg: '#14213d', title: '#ffffff', text: '#d9e2f2', accent: '#fca311' }, [
    { kind: 'title', t: 'Proje Durum Raporu', s: today() },
    { kind: 'stats', t: 'Özet', items: [['%65', 'Tamamlanma'], ['3', 'Açık risk'], ['12 gün', 'Teslime kalan']] },
    { kind: 'list', t: 'Bu dönem tamamlananlar', items: ['……', '……', '……'] },
    { kind: 'table', t: 'Riskler', rows: [['Risk', 'Etki', 'Önlem'], ['……', 'Yüksek', '……'], ['……', 'Orta', '……']] },
    { kind: 'list', t: 'Sonraki adımlar', items: ['……', '……'] },
  ]) },
  { id: 'egitim', type: 'slides', cat: 'Eğitim', name: 'Ders / eğitim sunumu', desc: 'Hedefler, konu anlatımı, özet', build: () => deck('orman', { bg: '#f1f5ee', title: '#1f4d2e', text: '#2e3b30', accent: '#1f7a4d' }, [
    { kind: 'title', t: 'Konu başlığı', s: 'Eğitmen · Tarih' },
    { kind: 'list', t: 'Bu derste öğreneceklerimiz', items: ['Hedef 1', 'Hedef 2', 'Hedef 3'] },
    { kind: 'section', t: '1. Bölüm', s: 'Kısa açıklama' },
    { kind: 'cards', t: 'Temel kavramlar', items: [['Kavram A', 'Tanım'], ['Kavram B', 'Tanım']] },
    { kind: 'list', t: 'Özet', items: ['……', '……'] },
    { kind: 'section', t: 'Sorular?', s: '' },
  ]) },
];

export const CATS = ['Tümü', 'Resmi', 'İş', 'Kişisel', 'Eğitim'];
const TYPE_LABEL = { doc: 'Belge', sheet: 'Tablo', slides: 'Sunum' };

// Galeri penceresi. onPick(type, title, content)
export function openGallery(onPick, { type = null, preview } = {}) {
  const d = document.createElement('dialog'); d.className = 'mdl wide gallery';
  let cat = 'Tümü', kind = type;
  d.innerHTML = `<header class="ghead"><h3>Şablondan oluştur</h3><button class="icon-btn" data-x>✕</button></header>
    <div class="gfilters"><div class="seg" data-k>${[['', 'Hepsi'], ['doc', 'Belge'], ['sheet', 'Tablo'], ['slides', 'Sunum']].map(([k, l]) => `<button data-kind="${k}" class="${(kind || '') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="chips">${CATS.map(c => `<button class="chip ${c === cat ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('')}</div></div>
    <div class="ggrid"></div>`;
  const grid = d.querySelector('.ggrid');
  const render = () => {
    const list = TEMPLATES.filter(t => (!kind || t.type === kind) && (cat === 'Tümü' || t.cat === cat));
    grid.innerHTML = list.map(t => `<button class="gcard" data-t="${t.id}" style="--c:var(--c-${t.type})">
      <div class="thumb-area">${preview ? preview({ type: t.type, content: t.build() }) : ''}</div>
      <div class="gmeta"><span class="ftype" style="--c:var(--c-${t.type})">${TYPE_LABEL[t.type][0]}</span><span><b>${esc(t.name)}</b><small>${esc(t.desc)}</small></span></div></button>`).join('') || '<p class="sub">Bu filtrede şablon yok.</p>';
  };
  render();
  d.onclick = e => {
    if (e.target === d || e.target.closest('[data-x]')) { d.close(); d.remove(); return; }
    const k = e.target.closest('[data-kind]'); if (k) { kind = k.dataset.kind || null; d.querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', b === k)); render(); return; }
    const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; d.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b === c)); render(); return; }
    const t = e.target.closest('[data-t]'); if (t) { const tp = TEMPLATES.find(x => x.id === t.dataset.t); d.close(); d.remove(); onPick(tp.type, tp.name, tp.build()); }
  };
  d.addEventListener('close', () => d.remove());
  document.body.appendChild(d); d.showModal();
}
