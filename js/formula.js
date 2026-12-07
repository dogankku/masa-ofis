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
// Türkçe Excel adları
const TR = {
  TOPLA: 'SUM', ORTALAMA: 'AVERAGE', 'BAĞ_DEĞ_SAY': 'COUNT', 'BAĞ_DEĞ_DOLU_SAY': 'COUNTA', BOŞLUKSAY: 'COUNTBLANK',
  EĞER: 'IF', VE: 'AND', YADA: 'OR', DEĞİL: 'NOT', YUVARLA: 'ROUND', YUKARIYUVARLA: 'ROUNDUP', AŞAĞIYUVARLA: 'ROUNDDOWN',
  TAMSAYI: 'INT', MUTLAK: 'ABS', KAREKÖK: 'SQRT', KUVVET: 'POWER', MOD: 'MOD', ÇARPIM: 'PRODUCT', S_SAYI_ÜRET: 'RAND',
  BİRLEŞTİR: 'CONCAT', UZUNLUK: 'LEN', BÜYÜKHARF: 'UPPER', KÜÇÜKHARF: 'LOWER', KIRP: 'TRIM', SOLDAN: 'LEFT', SAĞDAN: 'RIGHT',
  BUGÜN: 'TODAY', ŞİMDİ: 'NOW', ETOPLA: 'SUMIF', EĞERSAY: 'COUNTIF', EĞERORTALAMA: 'AVERAGEIF', DÜŞEYARA: 'VLOOKUP',
};
FN.PRODUCT = (...a) => nums(a).reduce((s, n) => s * n, 1);
FN.CONCATENATE = FN.CONCAT;
export const FUNCTION_NAMES = [...Object.keys(FN), ...Object.keys(TR)].sort();
export const toEnglishName = n => TR[n] || n;

const TOKEN = /\s+|"(?:[^"]|"")*"|\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+|[A-ZÇĞİÖŞÜ_][A-ZÇĞİÖŞÜ0-9_.]*|\d+(?:\.\d+)?(?:E[+-]?\d+)?|<=|>=|<>|[-+*/^&(),;:<>=%]/giy;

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
  toks.forEach((t, i) => {
    const next = toks[i + 1];
    const up = t.toLocaleUpperCase('tr');
    if (t[0] === '"') js += JSON.stringify(t.slice(1, -1).replace(/""/g, '"'));
    else if (t.includes(':') && /\d/.test(t)) { const [a, b] = t.toUpperCase().split(':'); js += `R(${JSON.stringify(a)},${JSON.stringify(b)})`; }
    else if (/^[A-ZÇĞİÖŞÜ_]/i.test(t)) {
      if (next === '(') {
        const en = t.toUpperCase();
        const name = TR[up] || TR[en] || (FN[en] ? en : FN[up] ? up : null);
        if (!name) throw new FormulaError('#AD?');
        js += `F.${name}`;
      }
      else if (up === 'TRUE' || up === 'DOĞRU') js += 'true';
      else if (up === 'FALSE' || up === 'YANLIŞ') js += 'false';
      else if (parseRef(t)) js += `V(${JSON.stringify(t.toUpperCase())})`;
      else throw new FormulaError('#AD?');
    }
    else if (/^\d/.test(t)) js += t;
    else js += { '^': '**', '&': '+""+', '=': '==', '<>': '!=', ';': ',', '%': '/100' }[t] ?? t;
  });
  return new Function('V', 'R', 'F', `"use strict";return (${js || '""'});`);
}

const compiled = new Map();

// getRaw(address) -> ham hücre içeriği
export function createEvaluator(getRaw) {
  const cache = new Map(), visiting = new Set();

  function valueOf(a) {
    if (cache.has(a)) return cache.get(a);
    if (visiting.has(a)) return new FormulaError('#DÖNGÜ!');
    visiting.add(a);
    let v;
    try { v = compute(getRaw(a)); }
    catch (e) { v = e instanceof FormulaError ? e : new FormulaError(e instanceof SyntaxError ? '#AD?' : '#DEĞER!'); }
    visiting.delete(a);
    cache.set(a, v);
    return v;
  }
  function V(a) {
    const v = valueOf(a.replace(/\$/g, ''));
    if (v instanceof FormulaError) throw v;
    return v === '' ? 0 : v;
  }
  function R(a, b) {
    const p = parseRef(a), q = parseRef(b);
    const rows = [];
    for (let r = Math.min(p.r, q.r); r <= Math.max(p.r, q.r); r++) {
      const row = [];
      for (let c = Math.min(p.c, q.c); c <= Math.max(p.c, q.c); c++) {
        const v = valueOf(addr(r, c));
        if (v instanceof FormulaError) throw v;
        row.push(v);
      }
      rows.push(row);
    }
    const flat = rows.flat(); flat.rows = rows;
    return flat;
  }
  function compute(raw) {
    if (raw == null || raw === '') return '';
    if (typeof raw !== 'string') return raw;
    if (raw[0] !== '=') { const n = parseNumber(raw); return n === null ? raw : n; }
    let fn = compiled.get(raw);
    if (!fn) { fn = compile(raw.slice(1)); compiled.set(raw, fn); }
    let v = fn(V, R, FN);
    if (Array.isArray(v)) v = v[0] ?? '';
    if (typeof v === 'number' && !isFinite(v)) throw new FormulaError('#SAYI/0!');
    return v;
  }
  return valueOf;
}

// Satır/sütun eklenince formüllerdeki başvuruları kaydır
export function shiftRefs(formula, fn) {
  if (typeof formula !== 'string' || formula[0] !== '=') return formula;
  return formula.replace(/("(?:[^"]|"")*")|(\$?)([A-Z]{1,3})(\$?)(\d+)(?![A-Za-z(])/g, (m, s, d1, col, d2, row) => {
    if (s) return s;
    const res = fn(+row - 1, colIndex(col));
    if (!res) return '#BAŞV!';
    return d1 + colName(res.c) + d2 + (res.r + 1);
  });
}

export function formatValue(v, fmt) {
  if (v instanceof FormulaError) return v.code;
  if (typeof v === 'boolean') return v ? 'DOĞRU' : 'YANLIŞ';
  if (typeof v !== 'number') return v;
  switch (fmt) {
    case 'fix2': return v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'try': return v.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' });
    case 'usd': return v.toLocaleString('tr-TR', { style: 'currency', currency: 'USD' });
    case 'pct': return v.toLocaleString('tr-TR', { style: 'percent', maximumFractionDigits: 2 });
    default: return v.toLocaleString('tr-TR', { maximumFractionDigits: 10, useGrouping: Math.abs(v) >= 10000 });
  }
}
