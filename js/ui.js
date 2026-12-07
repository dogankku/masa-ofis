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
