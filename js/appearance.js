// Görünüm ayarları — tema, vurgu rengi, yazı boyutu, başlık yazı tipi, kart stili, köşeler, sıklık, hareket
const KEY = 'masa-ofis-appearance';
export const ACCENTS = {
  mor: ['Mor', '#8b7bff', 'linear-gradient(135deg,#7c6cff 0%,#c45cff 55%,#ff6aa7 100%)'],
  mavi: ['Mavi', '#3b82f6', 'linear-gradient(135deg,#2563eb 0%,#06b6d4 100%)'],
  yesil: ['Yeşil', '#10b981', 'linear-gradient(135deg,#059669 0%,#84cc16 100%)'],
  turuncu: ['Turuncu', '#f97316', 'linear-gradient(135deg,#ea580c 0%,#f59e0b 100%)'],
  pembe: ['Pembe', '#ec4899', 'linear-gradient(135deg,#db2777 0%,#f472b6 60%,#fb7185 100%)'],
  grafit: ['Grafit', '#64748b', 'linear-gradient(135deg,#334155 0%,#64748b 100%)'],
};
const DEF = { theme: 'dark', accent: 'mor', custom: '', size: 15, head: 'sans', cards: 'glass', radius: 'normal', density: 'normal', motion: 'full', glow: true };
export const getAppearance = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...DEF }; } };
const mq = matchMedia('(prefers-color-scheme: light)');

export function applyAppearance(a = getAppearance()) {
  const h = document.documentElement, s = h.style;
  const theme = a.theme === 'auto' ? (mq.matches ? 'light' : 'dark') : a.theme;
  h.dataset.theme = theme; h.dataset.cards = a.cards; h.dataset.density = a.density; h.dataset.motion = a.motion; h.dataset.glow = a.glow ? 'on' : 'off';
  let [, acc, grad] = ACCENTS[a.accent] || ACCENTS.mor;
  if (a.accent === 'ozel' && /^#[0-9a-f]{6}$/i.test(a.custom)) { acc = a.custom; grad = `linear-gradient(135deg,${a.custom} 0%,color-mix(in srgb,${a.custom} 55%,#ff6aa7) 100%)`; }
  s.setProperty('--accent', acc); s.setProperty('--grad', grad); s.setProperty('--sel', `color-mix(in srgb,${acc} ${theme === 'light' ? 14 : 20}%,transparent)`);
  s.setProperty('--c-home', acc);
  s.fontSize = ''; document.body && (document.body.style.fontSize = a.size + 'px');
  s.setProperty('--font-head', { sans: 'var(--font)', serif: '"MasaSerif","Noto Serif",Georgia,serif', mono: 'var(--mono)' }[a.head]);
  const R = { sharp: [8, 6, 4], normal: [22, 14, 9], round: [30, 20, 13] }[a.radius];
  s.setProperty('--r-lg', R[0] + 'px'); s.setProperty('--r', R[1] + 'px'); s.setProperty('--r-sm', R[2] + 'px');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#f6f6f9' : '#0a0b0f');
}
mq.addEventListener?.('change', () => { if (getAppearance().theme === 'auto') applyAppearance(); });

export function openAppearance() {
  let a = getAppearance();
  const d = document.createElement('dialog'); d.className = 'mdl wide appear';
  const seg = (k, opts) => `<div class="seg ap-seg" data-k="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(a[k]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const draw = () => {
    d.innerHTML = `<header class="ghead"><h3>Görünüm</h3><button class="icon-btn" data-x>✕</button></header>
      <div class="ap-grid">
        <div class="ap-row"><b>Tema</b>${seg('theme', [['dark', '🌙 Koyu'], ['light', '☀ Açık'], ['auto', '◐ Sistem']])}</div>
        <div class="ap-row"><b>Vurgu rengi</b><div class="ap-acc">${Object.entries(ACCENTS).map(([k, [n, c]]) => `<button data-acc="${k}" title="${n}" class="${a.accent === k ? 'on' : ''}" style="--a:${c}"></button>`).join('')}<label class="${a.accent === 'ozel' ? 'on' : ''}" title="Kendi rengin"><input type="color" id="apCustom" value="${a.custom || '#8b7bff'}">Özel</label></div></div>
        <div class="ap-row"><b>Yazı boyutu</b><div class="ap-range"><small>A</small><input type="range" id="apSize" min="13" max="18" step="1" value="${a.size}"><big>A</big><span>${a.size}px</span></div></div>
        <div class="ap-row"><b>Başlık yazı tipi</b>${seg('head', [['sans', 'Modern'], ['serif', 'Klasik'], ['mono', 'Teknik']])}</div>
        <div class="ap-row"><b>Kartlar</b>${seg('cards', [['glass', 'Cam'], ['solid', 'Düz']])}</div>
        <div class="ap-row"><b>Köşeler</b>${seg('radius', [['sharp', 'Keskin'], ['normal', 'Yumuşak'], ['round', 'Yuvarlak']])}</div>
        <div class="ap-row"><b>Sıklık</b>${seg('density', [['compact', 'Sıkı'], ['normal', 'Normal'], ['comfy', 'Ferah']])}</div>
        <div class="ap-row"><b>Hareket</b>${seg('motion', [['full', 'Tam'], ['calm', 'Sakin']])}</div>
        <div class="ap-row"><b>Arka plan ışıltısı</b>${seg('glow', [[true, 'Açık'], [false, 'Kapalı']])}</div>
      </div>
      <div class="ap-prev"><div class="ap-card"><span class="ftype" style="--c:var(--accent)">A</span><div><b>Önizleme</b><small>Değişiklikler hemen uygulanır ve bu cihazda saklanır.</small></div><button class="btn grad small">Düğme</button></div></div>
      <footer><button class="btn ghost" data-reset>Varsayılana dön</button><span class="spacer"></span><button class="btn grad" data-x>Tamam</button></footer>`;
  };
  const set = patch => { a = { ...a, ...patch }; localStorage.setItem(KEY, JSON.stringify(a)); applyAppearance(a); draw(); };
  draw(); document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  d.onclick = e => {
    if (e.target === d || e.target.closest('[data-x]')) return close();
    if (e.target.closest('[data-reset]')) { localStorage.removeItem(KEY); a = { ...DEF }; applyAppearance(a); return draw(); }
    const b = e.target.closest('.ap-seg [data-v]'); if (b) { const k = b.closest('[data-k]').dataset.k, v = b.dataset.v; return set({ [k]: v === 'true' ? true : v === 'false' ? false : v }); }
    const ac = e.target.closest('[data-acc]'); if (ac) return set({ accent: ac.dataset.acc });
  };
  d.addEventListener('input', e => {
    if (e.target.id === 'apSize') { a.size = +e.target.value; localStorage.setItem(KEY, JSON.stringify(a)); applyAppearance(a); d.querySelector('.ap-range span').textContent = a.size + 'px'; }
    if (e.target.id === 'apCustom') { a.accent = 'ozel'; a.custom = e.target.value; localStorage.setItem(KEY, JSON.stringify(a)); applyAppearance(a); }
  });
  d.addEventListener('change', e => { if (e.target.id === 'apCustom') draw(); });
}
