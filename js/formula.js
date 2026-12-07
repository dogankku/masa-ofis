// Formül motoru: hücre başvuruları, aralıklar, Türkçe ve İngilizce fonksiyon adları
export class FormulaError { constructor(code) { this.code = code; } toString() { return this.code; } }

export function colName(i) {
  let s = ''; i++;
  while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}
export function colIndex(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
export const addr = (r, c) => colName(c) + (r + 1);
export function parseRef(ref) {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref.toUpperCase());
  return m ? { r: +m[2] - 1, c: colIndex(m[1]) } : null;
}

const num = v => {
  if (v instanceof FormulaError) throw v;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return +v;
  if (v === '' || v == null) return 0;
  const n = parseNumber(v);
  if (n === null) throw new FormulaError('#DEĞER!');
  return n;
};
const nums = args => args.flat(Infinity).filter(v => typeof v === 'number');
const str = v => v === true ? 'DOĞRU' : v === false ? 'YANLIŞ' : String(v ?? '');

export function parseNumber(s) {
  if (typeof s === 'number') return s;
  s = String(s).trim();
  if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(s)) return parseFloat(s);
  if (/^-?\d{1,3}(\.\d{3})*(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  if (/^-?\d+(\.\d+)?%$/.test(s)) return parseFloat(s) / 100;
  return null;
}

function matches(v, crit) {
  if (typeof crit === 'number') return v === crit;
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(String(crit));
  const op = m[1] || '=', rhsRaw = m[2];
  const rhsN = parseNumber(rhsRaw);
  const lhs = typeof v === 'number' || rhsN === null ? v : parseNumber(v);
  const rhs = rhsN === null ? rhsRaw : rhsN;
  const a = typeof lhs === 'string' ? lhs.toLocaleLowerCase('tr') : lhs;
  const b = typeof rhs === 'string' ? rhs.toLocaleLowerCase('tr') : rhs;
  switch (op) {
    case '=': return a == b; case '<>': return a != b;
    case '<': return a < b; case '>': return a > b;
    case '<=': return a <= b; case '>=': return a >= b;
  }
}

const FN = {
  SUM: (...a) => nums(a).reduce((s, n) => s + n, 0),
  AVERAGE: (...a) => { const n = nums(a); if (!n.length) throw new FormulaError('#SAYI/0!'); return n.reduce((s, x) => s + x, 0) / n.length; },
  MIN: (...a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: (...a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (...a) => nums(a).length,
  COUNTA: (...a) => a.flat(Infinity).filter(v => v !== '' && v != null).length,
  COUNTBLANK: (...a) => a.flat(Infinity).filter(v => v === '' || v == null).length,
  IF: (c, a = true, b = false) => (c ? a : b),
  AND: (...a) => a.flat(Infinity).every(Boolean),
  OR: (...a) => a.flat(Infinity).some(Boolean),
  NOT: a => !a,
  ROUND: (x, d = 0) => { const p = 10 ** num(d); return Math.round(num(x) * p) / p; },
  ROUNDUP: (x, d = 0) => { const p = 10 ** num(d); return Math.ceil(num(x) * p) / p; },
  ROUNDDOWN: (x, d = 0) => { const p = 10 ** num(d); return Math.floor(num(x) * p) / p; },
  INT: x => Math.floor(num(x)),
  ABS: x => Math.abs(num(x)),
  SQRT: x => { if (num(x) < 0) throw new FormulaError('#SAYI!'); return Math.sqrt(num(x)); },
  POWER: (x, y) => num(x) ** num(y),
  MOD: (x, y) => { if (!num(y)) throw new FormulaError('#SAYI/0!'); return num(x) % num(y); },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  CONCAT: (...a) => a.flat(Infinity).map(str).join(''),
  LEN: s => str(s).length,
  UPPER: s => str(s).toLocaleUpperCase('tr'),
  LOWER: s => str(s).toLocaleLowerCase('tr'),
  TRIM: s => str(s).trim().replace(/\s+/g, ' '),
  LEFT: (s, n = 1) => str(s).slice(0, num(n)),
  RIGHT: (s, n = 1) => str(s).slice(-num(n) || undefined),
  TODAY: () => new Date().toLocaleDateString('tr-TR'),
  NOW: () => new Date().toLocaleString('tr-TR'),
  SUMIF: (range, crit, sumRange) => {
    const r = range.flat(), s = (sumRange || range).flat();
    return r.reduce((acc, v, i) => acc + (matches(v, crit) && typeof s[i] === 'number' ? s[i] : 0), 0);
  },
  COUNTIF: (range, crit) => range.flat().filter(v => matches(v, crit)).length,
  AVERAGEIF: (range, crit, avgRange) => {
    const r = range.flat(), s = (avgRange || range).flat();
    const vals = r.map((v, i) => matches(v, crit) ? s[i] : null).filter(v => typeof v === 'number');
    if (!vals.length) throw new FormulaError('#SAYI/0!');
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  },
  VLOOKUP: (key, table, col, approx = false) => {
    const rows = table.rows || [table];
    const k = typeof key === 'string' ? key.toLocaleLowerCase('tr') : key;
    for (const row of rows) {
      const v = typeof row[0] === 'string' ? row[0].toLocaleLowerCase('tr') : row[0];
      if (v === k) { const out = row[num(col) - 1]; if (out === undefined) throw new FormulaError('#BAŞV!'); return out; }
    }
    throw new FormulaError('#YOK');
  },
};
const sorted = a => nums(a).sort((x, y) => x - y);
const toDate = v => {
  if (v instanceof Date) return v;
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(String(v));
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  const d = new Date(v); if (isNaN(d)) throw new FormulaError('#DEĞER!'); return d;
};
const pairsMatch = (args, i) => { for (let k = 0; k < args.length; k += 2) if (!matches(args[k].flat()[i], args[k + 1])) return false; return true; };
Object.assign(FN, {
  MEDIAN: (...a) => { const n = sorted(a); if (!n.length) throw new FormulaError('#SAYI!'); const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; },
  VAR: (...a) => { const n = nums(a); if (n.length < 2) throw new FormulaError('#SAYI/0!'); const avg = n.reduce((s, x) => s + x, 0) / n.length; return n.reduce((s, x) => s + (x - avg) ** 2, 0) / (n.length - 1); },
  STDEV: (...a) => Math.sqrt(FN.VAR(...a)),
  MODE: (...a) => { const c = new Map(); let best, bc = 1; for (const x of nums(a)) { const k = (c.get(x) || 0) + 1; c.set(x, k); if (k > bc) { bc = k; best = x; } } if (best === undefined) throw new FormulaError('#YOK'); return best; },
  LARGE: (r, k) => { const n = sorted([r]).reverse(); const v = n[num(k) - 1]; if (v === undefined) throw new FormulaError('#SAYI!'); return v; },
  SMALL: (r, k) => { const n = sorted([r]); const v = n[num(k) - 1]; if (v === undefined) throw new FormulaError('#SAYI!'); return v; },
  RANK: (x, r, order = 0) => { const n = nums([r]); const v = num(x); return 1 + n.filter(y => (num(order) ? y < v : y > v)).length; },
  SUMPRODUCT: (...arrs) => { const fl = arrs.map(a => [a].flat(Infinity)); let s = 0; for (let i = 0; i < fl[0].length; i++) s += fl.reduce((p, a) => p * (typeof a[i] === 'number' ? a[i] : 0), 1); return s; },
  INDEX: (t, r, c = 1) => { const rows = t.rows || [[t].flat()]; const row = rows[num(r) - 1]; const v = row?.[num(c) - 1]; if (v === undefined) throw new FormulaError('#BAŞV!'); return v; },
  MATCH: (key, r, type = 0) => { const a = [r].flat(); const k = typeof key === 'string' ? key.toLocaleLowerCase('tr') : key; const i = a.findIndex(v => (typeof v === 'string' ? v.toLocaleLowerCase('tr') : v) === k); if (i < 0) throw new FormulaError('#YOK'); return i + 1; },
  HLOOKUP: (key, t, row) => { const rows = t.rows || [[t].flat()]; const k = typeof key === 'string' ? key.toLocaleLowerCase('tr') : key; const i = rows[0].findIndex(v => (typeof v === 'string' ? v.toLocaleLowerCase('tr') : v) === k); if (i < 0) throw new FormulaError('#YOK'); const v = rows[num(row) - 1]?.[i]; if (v === undefined) throw new FormulaError('#BAŞV!'); return v; },
  XLOOKUP: (key, look, ret, notFound) => { const a = [look].flat(), b = [ret].flat(); const k = typeof key === 'string' ? key.toLocaleLowerCase('tr') : key; const i = a.findIndex(v => (typeof v === 'string' ? v.toLocaleLowerCase('tr') : v) === k); if (i < 0) { if (notFound !== undefined) return notFound; throw new FormulaError('#YOK'); } return b[i]; },
  DATE: (y, m, d) => new Date(num(y), num(m) - 1, num(d)).toLocaleDateString('tr-TR'),
  YEAR: d => toDate(d).getFullYear(), MONTH: d => toDate(d).getMonth() + 1, DAY: d => toDate(d).getDate(),
  WEEKDAY: d => ((toDate(d).getDay() + 6) % 7) + 1,
  DAYS: (a, b) => Math.round((toDate(a) - toDate(b)) / 864e5),
  TEXT: (v, f) => { const n = num(v); const dec = (String(f).split(/[.,]/)[1] || '').length; return n.toLocaleString('tr-TR', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: /#[.,]##/.test(f) }); },
  SUBSTITUTE: (s, a, b) => str(s).split(str(a)).join(str(b)),
  MID: (s, st, n) => str(s).substr(num(st) - 1, num(n)),
  FIND: (a, s, st = 1) => { const i = str(s).indexOf(str(a), num(st) - 1); if (i < 0) throw new FormulaError('#DEĞER!'); return i + 1; },
  PROPER: s => str(s).toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr')),
  REPT: (s, n) => str(s).repeat(Math.max(0, num(n))),
  VALUE: s => num(s),
  CEILING: (x, sig = 1) => Math.ceil(num(x) / num(sig)) * num(sig),
  FLOOR: (x, sig = 1) => Math.floor(num(x) / num(sig)) * num(sig),
  SUMIFS: (sumR, ...p) => { const s = [sumR].flat(); return s.reduce((acc, v, i) => acc + (pairsMatch(p, i) && typeof v === 'number' ? v : 0), 0); },
  COUNTIFS: (...p) => p[0].flat().filter((_, i) => pairsMatch(p, i)).length,
  AVERAGEIFS: (avgR, ...p) => { const v = [avgR].flat().filter((x, i) => pairsMatch(p, i) && typeof x === 'number'); if (!v.length) throw new FormulaError('#SAYI/0!'); return v.reduce((a, b) => a + b, 0) / v.length; },
  IFERROR: (a, b) => { try { const v = typeof a === 'function' ? a() : a; return v instanceof FormulaError || (typeof v === 'number' && !isFinite(v)) ? (typeof b === 'function' ? b() : b) : v; } catch { return typeof b === 'function' ? b() : b; } },
  ISBLANK: v => v === '' || v == null, ISNUMBER: v => typeof v === 'number', ISTEXT: v => typeof v === 'string' && v !== '',
});

// Türkçe Excel adları
const TR = {
  TOPLA: 'SUM', ORTALAMA: 'AVERAGE', 'BAĞ_DEĞ_SAY': 'COUNT', 'BAĞ_DEĞ_DOLU_SAY': 'COUNTA', BOŞLUKSAY: 'COUNTBLANK',
  EĞER: 'IF', VE: 'AND', YADA: 'OR', DEĞİL: 'NOT', YUVARLA: 'ROUND', YUKARIYUVARLA: 'ROUNDUP', AŞAĞIYUVARLA: 'ROUNDDOWN',
  TAMSAYI: 'INT', MUTLAK: 'ABS', KAREKÖK: 'SQRT', KUVVET: 'POWER', MOD: 'MOD', ÇARPIM: 'PRODUCT', S_SAYI_ÜRET: 'RAND',
  BİRLEŞTİR: 'CONCAT', UZUNLUK: 'LEN', BÜYÜKHARF: 'UPPER', KÜÇÜKHARF: 'LOWER', KIRP: 'TRIM', SOLDAN: 'LEFT', SAĞDAN: 'RIGHT',
  BUGÜN: 'TODAY', ŞİMDİ: 'NOW', ETOPLA: 'SUMIF', EĞERSAY: 'COUNTIF', EĞERORTALAMA: 'AVERAGEIF', DÜŞEYARA: 'VLOOKUP',
  MAK: 'MAX', MAKS: 'MAX', MİN: 'MIN', ORTANCA: 'MEDIAN', STDSAPMA: 'STDEV', 'STDSAPMA.S': 'STDEV', 'VAR.S': 'VAR', ENÇOK_OLAN: 'MODE', BÜYÜK: 'LARGE', KÜÇÜK: 'SMALL',
  'RANK.EŞİT': 'RANK', 'TOPLA.ÇARPIM': 'SUMPRODUCT', İNDİS: 'INDEX', KAÇINCI: 'MATCH', YATAYARA: 'HLOOKUP', ÇAPRAZARA: 'XLOOKUP',
  TARİH: 'DATE', YIL: 'YEAR', AY: 'MONTH', GÜN: 'DAY', HAFTANINGÜNÜ: 'WEEKDAY', GÜNSAY: 'DAYS', METNEÇEVİR: 'TEXT', YERİNEKOY: 'SUBSTITUTE',
  PARÇAAL: 'MID', BUL: 'FIND', 'YAZIM.DÜZENİ': 'PROPER', YİNELE: 'REPT', SAYIYAÇEVİR: 'VALUE', TAVANAYUVARLA: 'CEILING', TABANAYUVARLA: 'FLOOR',
  ÇOKETOPLA: 'SUMIFS', ÇOKEĞERSAY: 'COUNTIFS', ÇOKEĞERORTALAMA: 'AVERAGEIFS', EĞERHATA: 'IFERROR', EBOŞSA: 'ISBLANK', ESAYIYSA: 'ISNUMBER', EMETİNSE: 'ISTEXT',
};
FN.PRODUCT = (...a) => nums(a).reduce((s, n) => s * n, 1);
// Türkiye'ye özel: KDV ve tutarı yazıyla (faturalar için)
const rate = r => { const n = Number(r); return n > 1 ? n / 100 : n; };
FN.VAT = (t, r = 20) => Number(t) * rate(r);
FN.VATINCL = (t, r = 20) => Number(t) * (1 + rate(r));
FN.VATEXCL = (t, r = 20) => Number(t) / (1 + rate(r));
const ONES = ['', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz'], TENS = ['', 'On', 'Yirmi', 'Otuz', 'Kırk', 'Elli', 'Altmış', 'Yetmiş', 'Seksen', 'Doksan'];
const SCALES = ['', 'Bin', 'Milyon', 'Milyar', 'Trilyon'];
function words(n) {
  if (n === 0) return 'Sıfır';
  const parts = []; let i = 0;
  while (n > 0) {
    const g = n % 1000; n = Math.floor(n / 1000);
    if (g) {
      const h = Math.floor(g / 100), t = Math.floor(g % 100 / 10), o = g % 10;
      let w = (h ? (h > 1 ? ONES[h] : '') + 'Yüz' : '') + TENS[t] + ONES[o];
      if (i === 1 && g === 1) w = '';
      parts.unshift(w + SCALES[i]);
    }
    i++;
  }
  return parts.join('');
}
// YAZIYLA(1234,5) → "BinİkiYüzOtuzDörtTürkLirasıElliKuruş" yerine okunaklı biçim: "Bin İki Yüz Otuz Dört Türk Lirası Elli Kuruş"
const spaced = s => s.replace(/([a-zçğıöşü])([A-ZÇĞİÖŞÜ])/g, '$1 $2');
FN.SPELLTRY = (v, unit = 'Türk Lirası', sub = 'Kuruş') => {
  const x = Math.round(Math.abs(Number(v)) * 100), tl = Math.floor(x / 100), kr = x % 100;
  return (Number(v) < 0 ? 'Eksi ' : '') + spaced(words(tl)) + ' ' + unit + (kr ? ' ' + spaced(words(kr)) + ' ' + sub : '');
};
Object.assign(TR, { KDV: 'VAT', KDVLİ: 'VATINCL', KDVDAHİL: 'VATINCL', KDVSİZ: 'VATEXCL', KDVHARİÇ: 'VATEXCL', YAZIYLA: 'SPELLTRY' });
FN.CONCATENATE = FN.CONCAT;
export const FUNCTION_NAMES = [...Object.keys(FN), ...Object.keys(TR)].sort();
export const toEnglishName = n => TR[n] || n;

const TOKEN = /\s+|"(?:[^"]|"")*"|(?:'[^']+'|[A-Za-zÇĞİÖŞÜçğıöşü_][\wÇĞİÖŞÜçğıöşü.]*)!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?|\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+|[A-ZÇĞİÖŞÜ_][A-ZÇĞİÖŞÜ0-9_.]*|\d+(?:\.\d+)?(?:E[+-]?\d+)?|<=|>=|<>|[-+*/^&(),;:<>=%]/giy;

export function tokenize(src) {
  const out = []; TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(src);
    if (!m || m.index !== at) throw new FormulaError('#AD?');
    if (!/^\s+$/.test(m[0])) out.push(m[0]);
  }
  return out;
}

// Formülü güvenli JavaScript'e çevir (yalnızca bilinen jetonlar)
function compile(src) {
  const toks = tokenize(src);
  let js = '';
  const stack = []; // parantez yığını: 'p' normal, 'lazy' EĞERHATA (tembel değerlendirme)
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], next = toks[i + 1];
    const up = t.toLocaleUpperCase('tr');
    if (t[0] === '"') js += JSON.stringify(t.slice(1, -1).replace(/""/g, '"'));
    else if (t.includes('!')) {
      const bang = t.lastIndexOf('!');
      const sheet = t.slice(0, bang).replace(/^'|'$/g, ''), ref = t.slice(bang + 1).toUpperCase();
      if (ref.includes(':')) { const [a, b] = ref.split(':'); js += `R(${JSON.stringify(a)},${JSON.stringify(b)},${JSON.stringify(sheet)})`; }
      else js += `V(${JSON.stringify(ref)},${JSON.stringify(sheet)})`;
    }
    else if (t.includes(':') && /\d/.test(t)) { const [a, b] = t.toUpperCase().split(':'); js += `R(${JSON.stringify(a)},${JSON.stringify(b)})`; }
    else if (/^[A-ZÇĞİÖŞÜ_]/i.test(t)) {
      if (next === '(') {
        const en = t.toUpperCase();
        const name = TR[up] || TR[en] || (FN[en] ? en : FN[up] ? up : null);
        if (!name) throw new FormulaError('#AD?');
        if (name === 'IFERROR') { js += 'F.IFERROR(()=>('; stack.push('lazy'); i++; }
        else js += `F.${name}`;
      }
      else if (up === 'TRUE' || up === 'DOĞRU') js += 'true';
      else if (up === 'FALSE' || up === 'YANLIŞ') js += 'false';
      else if (parseRef(t)) js += `V(${JSON.stringify(t.toUpperCase())})`;
      else throw new FormulaError('#AD?');
    }
    else if (/^\d/.test(t)) js += t;
    else if (t === '(') { stack.push('p'); js += '('; }
    else if (t === ')') { const k = stack.pop(); js += k === 'lazy' ? '))' : ')'; }
    else if (t === ';' || t === ',') js += stack[stack.length - 1] === 'lazy' ? '),()=>(' : ',';
    else js += { '^': '**', '&': '+""+', '=': '==', '<>': '!=', '%': '/100' }[t] ?? t;
  }
  return new Function('V', 'R', 'F', `"use strict";return (${js || '""'});`);
}

const compiled = new Map();

// getRaw(adres, sayfaAdı) -> ham hücre içeriği. Döndürülen fonksiyon: valueOf(adres, sayfaAdı)
export function createEvaluator(getRaw) {
  const cache = new Map(), visiting = new Set();
  const norm = sh => (sh || '').toLocaleLowerCase('tr');

  function valueOf(a, sheet = '') {
    const key = norm(sheet) + '!' + a;
    if (cache.has(key)) return cache.get(key);
    if (visiting.has(key)) return new FormulaError('#DÖNGÜ!');
    visiting.add(key);
    let v;
    try { v = compute(getRaw(a, sheet), sheet); }
    catch (e) { v = e instanceof FormulaError ? e : new FormulaError(e instanceof SyntaxError ? '#AD?' : '#DEĞER!'); }
    visiting.delete(key);
    cache.set(key, v);
    return v;
  }
  function V(a, sheet) {
    const v = valueOf(a.replace(/\$/g, ''), sheet);
    if (v instanceof FormulaError) throw v;
    return v === '' ? 0 : v;
  }
  function R(a, b, sheet) {
    const p = parseRef(a), q = parseRef(b);
    const rows = [];
    for (let r = Math.min(p.r, q.r); r <= Math.max(p.r, q.r); r++) {
      const row = [];
      for (let c = Math.min(p.c, q.c); c <= Math.max(p.c, q.c); c++) {
        const v = valueOf(addr(r, c), sheet);
        if (v instanceof FormulaError) throw v;
        row.push(v);
      }
      rows.push(row);
    }
    const flat = rows.flat(); flat.rows = rows;
    return flat;
  }
  function compute(raw, sheet) {
    if (raw == null || raw === '') return '';
    if (typeof raw !== 'string') return raw;
    if (raw[0] !== '=') { const n = parseNumber(raw); return n === null ? raw : n; }
    let fn = compiled.get(raw);
    if (!fn) { fn = compile(raw.slice(1)); compiled.set(raw, fn); }
    let v = fn((a, sh) => V(a, sh ?? sheet), (a, b, sh) => R(a, b, sh ?? sheet), FN);
    if (Array.isArray(v)) v = v[0] ?? '';
    if (typeof v === 'number' && !isFinite(v)) throw new FormulaError('#SAYI/0!');
    return v;
  }
  return valueOf;
}

// Satır/sütun eklenince formüllerdeki başvuruları kaydır
export function shiftRefs(formula, fn) {
  if (typeof formula !== 'string' || formula[0] !== '=') return formula;
  return formula.replace(/("(?:[^"]|"")*"|'[^']*'![$A-Z0-9:]+|[\wÇĞİÖŞÜçğıöşü.]+![$A-Z0-9:]+)|(?<![\wÇĞİÖŞÜçğıöşü.])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\w(])/g, (m, s, d1, col, d2, row) => {
    if (s) return s;
    const res = fn(+row - 1, colIndex(col));
    if (!res) return '#BAŞV!';
    return d1 + colName(res.c) + d2 + (res.r + 1);
  });
}

export function formatValue(v, fmt, dec) {
  if (v instanceof FormulaError) return v.code;
  if (typeof v === 'boolean') return v ? 'DOĞRU' : 'YANLIŞ';
  if (typeof v !== 'number') return v;
  if (dec != null && (!fmt || fmt === 'fix2' || fmt === 'thou')) return v.toLocaleString('tr-TR', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: fmt === 'thou' || Math.abs(v) >= 10000 });
  if (dec != null && (fmt === 'try' || fmt === 'usd' || fmt === 'eur')) return v.toLocaleString('tr-TR', { style: 'currency', currency: { try: 'TRY', usd: 'USD', eur: 'EUR' }[fmt], minimumFractionDigits: dec, maximumFractionDigits: dec });
  if (dec != null && fmt === 'pct') return v.toLocaleString('tr-TR', { style: 'percent', minimumFractionDigits: dec, maximumFractionDigits: dec });
  switch (fmt) {
    case 'thou': return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
    case 'int': return Math.round(v).toLocaleString('tr-TR');
    case 'eur': return v.toLocaleString('tr-TR', { style: 'currency', currency: 'EUR' });
    case 'sci': return v.toExponential(2).replace('.', ',');
    case 'date': { const d = new Date(Math.round((v - 25569) * 864e5)); return isNaN(d) ? String(v) : d.toLocaleDateString('tr-TR', { timeZone: 'UTC' }); }
    case 'fix2': return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'try': return v.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' });
    case 'usd': return v.toLocaleString('tr-TR', { style: 'currency', currency: 'USD' });
    case 'pct': return v.toLocaleString('tr-TR', { style: 'percent', maximumFractionDigits: 2 });
    default: return v.toLocaleString('tr-TR', { maximumFractionDigits: 10, useGrouping: Math.abs(v) >= 10000 });
  }
}
