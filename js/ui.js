// Araç çubuğu yardımcıları
export function button(parent, label, title, onClick, cls = '') {
  const b = document.createElement('button');
  b.innerHTML = label; b.title = title; if (cls) b.className = cls;
  b.addEventListener('mousedown', e => e.preventDefault()); // seçimi kaybetme
  b.addEventListener('click', onClick);
  parent.appendChild(b);
  return b;
}
export function sep(parent) {
  const s = document.createElement('span'); s.className = 'sep'; parent.appendChild(s);
}
export function select(parent, title, options, onChange) {
  const s = document.createElement('select'); s.title = title;
  s.innerHTML = options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  s.onchange = () => onChange(s.value);
  parent.appendChild(s);
  return s;
}
export function color(parent, title, value, onInput, icon) {
  const l = document.createElement('label'); l.className = 'tb'; l.title = title;
  l.innerHTML = `${icon}<input type="color" value="${value}">`;
  const input = l.querySelector('input');
  l.addEventListener('mousedown', e => { if (e.target !== input) e.preventDefault(); });
  input.addEventListener('input', () => onInput(input.value));
  parent.appendChild(l);
  return input;
}
export function fileButton(parent, label, title, accept, onFile) {
  const l = document.createElement('label'); l.className = 'tb'; l.title = title;
  l.innerHTML = `${label}<input type="file" accept="${accept}" hidden>`;
  const input = l.querySelector('input');
  input.onchange = () => { const f = input.files[0]; input.value = ''; if (f) onFile(f); };
  parent.appendChild(l);
  return l;
}
export function action(parent, label, onClick, primary = false) {
  const b = document.createElement('button');
  b.className = 'btn' + (primary ? ' primary' : ''); b.textContent = label; b.onclick = onClick;
  parent.appendChild(b);
  return b;
}

// ---------- Şerit menü (Office ribbon) ----------
// const r = ribbon(toolbar, ['Giriş','Ekle']); button(r.Giriş, ...)
export function ribbon(parent, names) {
  parent.classList.add('has-ribbon');
  const tabs = document.createElement('div'); tabs.className = 'rtabs'; tabs.setAttribute('role', 'tablist');
  const panels = {};
  const wrap = document.createElement('div'); wrap.className = 'rpanels';
  names.forEach((n, i) => {
    const t = document.createElement('button'); t.className = 'rtab' + (i ? '' : ' on'); t.textContent = n; t.type = 'button';
    t.setAttribute('role', 'tab');
    const p = document.createElement('div'); p.className = 'rpanel'; p.hidden = i > 0;
    t.addEventListener('mousedown', e => e.preventDefault());
    t.onclick = () => { tabs.querySelectorAll('.rtab').forEach(x => x.classList.toggle('on', x === t)); Object.values(panels).forEach(x => x.hidden = x !== p); };
    tabs.appendChild(t); wrap.appendChild(p); panels[n] = p;
  });
  parent.append(tabs, wrap);
  return panels;
}

// Etiketli küçük grup (ör. "Yazı tipi")
export function group(parent, label) {
  const g = document.createElement('div'); g.className = 'rgroup';
  const inner = document.createElement('div'); inner.className = 'rgroup-items';
  const l = document.createElement('span'); l.className = 'rgroup-label'; l.textContent = label;
  g.append(inner, l); parent.appendChild(g);
  return inner;
}

// ---------- Modern iletişim kutusu (prompt/confirm yerine) ----------
// fields: [{name,label,type,value,options:[[v,l]],placeholder}]
export function modal(title, fields = [], { ok = 'Tamam', cancel = 'Vazgeç', text = '' } = {}) {
  return new Promise(resolve => {
    const d = document.createElement('dialog'); d.className = 'mdl';
    d.innerHTML = `<form method="dialog"><h3></h3>${text ? '<p class="sub"></p>' : ''}<div class="mfields"></div><footer><button type="button" class="btn ghost" data-c>${cancel}</button><button class="btn grad" value="ok">${ok}</button></footer></form>`;
    d.querySelector('h3').textContent = title;
    if (text) d.querySelector('.sub').textContent = text;
    const box = d.querySelector('.mfields');
    for (const f of fields) {
      const lab = document.createElement('label');
      lab.append(document.createTextNode(f.label || ''));
      let el;
      if (f.type === 'select') { el = document.createElement('select'); for (const [v, l] of f.options) { const o = new Option(l, v); el.add(o); } }
      else if (f.type === 'textarea') { el = document.createElement('textarea'); el.rows = f.rows || 4; }
      else { el = document.createElement('input'); el.type = f.type || 'text'; if (f.min != null) el.min = f.min; if (f.max != null) el.max = f.max; if (f.step != null) el.step = f.step; }
      el.name = f.name; if (f.value != null) { if (el.type === 'checkbox') el.checked = !!f.value; else el.value = f.value; }
      if (f.placeholder) el.placeholder = f.placeholder;
      if (f.type === 'checkbox') { lab.classList.add('chk'); lab.prepend(el); } else lab.append(el);
      box.appendChild(lab);
    }
    const prevFocus = document.activeElement;
    document.body.appendChild(d); d.showModal();
    d.querySelector('input,select,textarea')?.focus();
    const done = v => { d.close(); d.remove(); if (prevFocus?.isConnected) { prevFocus.blur?.(); prevFocus.focus?.({ preventScroll: true }); } resolve(v); };
    d.querySelector('[data-c]').onclick = () => done(null);
    d.addEventListener('cancel', e => { e.preventDefault(); done(null); });
    d.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const out = {};
      for (const f of fields) { const el = d.querySelector(`[name="${f.name}"]`); out[f.name] = el.type === 'checkbox' ? el.checked : el.value; }
      done(out);
    };
  });
}
export const confirmBox = (title, text, ok = 'Evet') => modal(title, [], { ok, text }).then(v => v !== null);

// Açılır menü
export function popup(anchor, items) {
  document.querySelector('.popmenu')?.remove();
  const m = document.createElement('div'); m.className = 'popmenu';
  for (const it of items) {
    if (it === '-') { m.appendChild(Object.assign(document.createElement('hr'))); continue; }
    const b = document.createElement('button'); b.innerHTML = it.label; b.onclick = () => { m.remove(); it.run(); };
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
  setTimeout(() => document.addEventListener('mousedown', function h(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', h); } }), 0);
  return m;
}
