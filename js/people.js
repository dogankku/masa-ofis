// Kişiler modülü — Outlook kişileri (bağlıysa) + cihazdaki yerel kişiler
import { graph, isConnected } from './ms.js';
import { esc, toast, uid } from './store.js';
import { colorFor, initials, openCompose } from './mail.js';

const K_LOCAL = 'masa-ofis-contacts';
const local = {
  all() { try { return JSON.parse(localStorage.getItem(K_LOCAL)) || []; } catch { return []; } },
  save(l) { try { localStorage.setItem(K_LOCAL, JSON.stringify(l)); } catch {} },
};
let st = null;

export function showPeople(root) {
  st = { root, list: [], sel: null, q: '' };
  root.innerHTML = `
    <div class="people">
      <section class="plist">
        <div class="lhead"><input type="search" id="pSearch" placeholder="Kişilerde ara…"><button class="btn grad small" id="pNew">+ Kişi</button></div>
        <div class="pitems" id="pItems"><div class="placeholder">Yükleniyor…</div></div>
      </section>
      <section class="pdetail" id="pDetail"><div class="placeholder"><div><div class="big">👤</div>Bir kişi seç ya da yeni kişi ekle${isConnected() ? '' : '<br><small><a href="#posta">Outlook bağlayınca</a> Outlook kişilerin de burada görünür.</small>'}</div></div></section>
    </div>`;
  root.querySelector('#pSearch').oninput = e => { st.q = e.target.value.toLocaleLowerCase('tr'); renderList(); };
  root.querySelector('#pNew').onclick = () => editForm();
  root.querySelector('#pItems').onclick = e => { const b = e.target.closest('.pitem'); if (b) showDetail(b.dataset.id); };
  load();
}

async function load() {
  const list = local.all().map(c => ({ ...c, source: 'local' }));
  if (isConnected()) {
    try {
      let url = '/me/contacts?$top=200&$select=id,displayName,emailAddresses,mobilePhone,businessPhones,homePhones,companyName,jobTitle&$orderby=displayName';
      while (url) {
        const r = await graph(url);
        list.push(...r.value.map(c => ({ id: c.id, source: 'outlook', name: c.displayName || '', email: c.emailAddresses?.[0]?.address || '', phone: c.mobilePhone || c.businessPhones?.[0] || c.homePhones?.[0] || '', company: c.companyName || '', title: c.jobTitle || '' })));
        url = r['@odata.nextLink'];
      }
    } catch (e) { if (!e.needLogin) toast('Outlook kişileri yüklenemedi: ' + e.message); }
  }
  st.list = list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  renderList();
}

function renderList() {
  const items = st.list.filter(c => !st.q || `${c.name} ${c.email} ${c.company}`.toLocaleLowerCase('tr').includes(st.q));
  const el = st.root.querySelector('#pItems');
  if (!items.length) { el.innerHTML = `<div class="placeholder">${st.q ? 'Sonuç yok' : 'Henüz kişi yok'}</div>`; return; }
  let letter = '';
  el.innerHTML = items.map(c => {
    const L = (c.name[0] || '#').toLocaleUpperCase('tr');
    const head = L !== letter ? (letter = L, `<p class="eyebrow" style="margin:12px 10px 4px">${esc(L)}</p>`) : '';
    return `${head}<button class="pitem ${c.id === st.sel ? 'on' : ''}" data-id="${esc(c.id)}"><span class="avatar" style="background:${colorFor(c.email || c.name)}">${esc(initials(c.name || c.email))}</span><span><b>${esc(c.name || c.email)}</b><small>${esc(c.email || c.phone || c.company)}</small></span></button>`;
  }).join('');
}

function showDetail(id) {
  const c = st.list.find(x => x.id === id); if (!c) return;
  st.sel = id; renderList();
  st.root.querySelector('.people').classList.add('reading');
  st.root.querySelector('#pDetail').innerHTML = `
    <button class="btn ghost small mobile-only" id="pBack" style="margin-bottom:12px">← Kişiler</button>
    <div class="card pcard">
      <span class="avatar" style="background:${colorFor(c.email || c.name)}">${esc(initials(c.name || c.email))}</span>
      <h2>${esc(c.name || '(adsız)')}</h2>
      <p style="color:var(--muted);margin:4px 0 0">${esc([c.title, c.company].filter(Boolean).join(' · '))}</p>
      <dl>
        ${c.email ? `<dt>E-posta</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}
        ${c.phone ? `<dt>Telefon</dt><dd><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></dd>` : ''}
        <dt>Kaynak</dt><dd>${c.source === 'outlook' ? 'Outlook kişileri' : 'Bu cihaz'}</dd>
      </dl>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${c.email ? '<button class="btn grad" id="pMail">✉ E-posta yaz</button>' : ''}
        ${c.phone ? '<button class="btn" id="pWa" style="color:#25d366">◉ WhatsApp</button><button class="btn" id="pSms">💬 SMS</button>' : ''}
        ${c.source === 'local' ? '<button class="btn" id="pEdit">Düzenle</button><button class="btn danger" id="pDel">Sil</button>' : ''}
      </div>
    </div>`;
  const q = s => st.root.querySelector(s);
  q('#pBack').onclick = () => st.root.querySelector('.people').classList.remove('reading');
  q('#pMail')?.addEventListener('click', () => openCompose({ to: c.email }));
  q('#pWa')?.addEventListener('click', async () => { const { links } = await import('./messages.js'); window.open(links.whatsapp('', c.phone), '_blank', 'noopener'); });
  q('#pSms')?.addEventListener('click', async () => { const { links } = await import('./messages.js'); location.href = links.sms('', c.phone); });
  q('#pEdit')?.addEventListener('click', () => editForm(c));
  q('#pDel')?.addEventListener('click', () => { if (confirm('Kişi silinsin mi?')) { local.save(local.all().filter(x => x.id !== c.id)); st.sel = null; load(); st.root.querySelector('#pDetail').innerHTML = '<div class="placeholder">Kişi silindi</div>'; } });
}

function editForm(c = null) {
  st.root.querySelector('.people').classList.add('reading');
  st.root.querySelector('#pDetail').innerHTML = `
    <div class="card pcard">
      <h2>${c ? 'Kişiyi düzenle' : 'Yeni kişi'}</h2>
      <form id="pForm" style="margin-top:18px">
        <input name="name" placeholder="Ad Soyad" required value="${esc(c?.name || '')}">
        <input name="email" type="email" placeholder="E-posta" value="${esc(c?.email || '')}">
        <input name="phone" type="tel" placeholder="Telefon" value="${esc(c?.phone || '')}">
        <input name="company" placeholder="Şirket" value="${esc(c?.company || '')}">
        <input name="title" placeholder="Unvan" value="${esc(c?.title || '')}">
        ${!c && isConnected() ? '<label style="display:flex;gap:8px;align-items:center;color:var(--muted)"><input type="checkbox" name="toOutlook" checked style="width:auto"> Outlook kişilerine kaydet</label>' : ''}
        <div style="display:flex;gap:8px"><button class="btn grad">Kaydet</button><button type="button" class="btn ghost" id="pCancel">Vazgeç</button></div>
      </form>
    </div>`;
  const form = st.root.querySelector('#pForm');
  st.root.querySelector('#pCancel').onclick = () => { st.root.querySelector('.people').classList.remove('reading'); st.root.querySelector('#pDetail').innerHTML = ''; };
  form.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(['name', 'email', 'phone', 'company', 'title'].map(k => [k, form[k].value.trim()]));
    try {
      if (form.toOutlook?.checked) {
        const r = await graph('/me/contacts', { method: 'POST', body: { displayName: v.name, givenName: v.name.split(' ')[0], surname: v.name.split(' ').slice(1).join(' '), emailAddresses: v.email ? [{ address: v.email, name: v.name }] : [], mobilePhone: v.phone || null, companyName: v.company || null, jobTitle: v.title || null } });
        st.sel = r.id;
      } else {
        const id = c?.id || uid();
        local.save([...local.all().filter(x => x.id !== id), { id, ...v }]);
        st.sel = id;
      }
      toast('Kişi kaydedildi'); await load(); showDetail(st.sel);
    } catch (err) { toast('Kaydedilemedi: ' + err.message); }
  };
  form.name.focus();
}
