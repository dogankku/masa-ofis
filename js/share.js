// Bağlantıyla paylaşma — "görüntüleyebilir" ya da "düzenleyebilir"
// Paylaşım için dosyanın buluta eşitlenmiş olması gerekir (Masa Ofis hesabıyla giriş).
import { store, esc, toast } from './store.js';
import { cloudClient, currentUser, sync, cloudReady } from './cloud.js';
import { confirmBox } from './ui.js';

const K_WITH_ME = 'masa-ofis-shared-with-me';
export const sharedWithMe = () => { try { return JSON.parse(localStorage.getItem(K_WITH_ME)) || []; } catch { return []; } };
export function rememberShared(item) {
  const list = [item, ...sharedWithMe().filter(x => x.token !== item.token)].slice(0, 30);
  try { localStorage.setItem(K_WITH_ME, JSON.stringify(list)); } catch {}
}
export function forgetShared(token) { try { localStorage.setItem(K_WITH_ME, JSON.stringify(sharedWithMe().filter(x => x.token !== token))); } catch {} }

export const shareUrl = token => location.origin + location.pathname + '#paylas/' + token;
const newToken = () => { const b = crypto.getRandomValues(new Uint8Array(18)); return [...b].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 28); };

export async function openShare(fileId, { compose } = {}) {
  await cloudReady;
  const sb = cloudClient(), u = currentUser();
  if (!sb) { toast('Paylaşmak için internet bağlantısı gerekli'); return; }
  if (!u) {
    if (await confirmBox('Paylaşmak için giriş yap', 'Bağlantıyla paylaşılan dosyalar Masa Ofis bulutunda tutulur. Ücretsiz hesabınla giriş yaptıktan sonra paylaşabilirsin.', 'Giriş yap')) document.getElementById('accountBtn')?.click();
    return;
  }
  await sync();
  const file = await store.get(fileId);
  if (!file || file.owner !== u.id) { toast('Dosya henüz buluta yüklenemedi, biraz sonra tekrar dene'); return; }

  const d = document.createElement('dialog'); d.className = 'mdl share';
  d.innerHTML = `<h3>“${esc(file.title)}” paylaş</h3>
    <p class="sub">Bağlantıya sahip olan herkes dosyayı açabilir. Hesap gerekmez. İstediğin zaman bağlantıyı kaldırabilirsin.</p>
    <div class="share-new"><select id="shMode"><option value="view">👁 Görüntüleyebilir</option><option value="edit">✎ Düzenleyebilir</option></select><button class="btn grad" id="shCreate">Bağlantı oluştur</button></div>
    <div class="share-list" id="shList"><p class="sub">Yükleniyor…</p></div>
    <footer><button class="btn ghost" data-x>Kapat</button></footer>`;
  document.body.appendChild(d); d.showModal();
  const close = () => { d.close(); d.remove(); };
  d.querySelector('[data-x]').onclick = close;
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });

  async function load() {
    const { data, error } = await sb.from('shares').select('token,mode,created_at').eq('file_id', file.id).order('created_at', { ascending: false });
    const box = d.querySelector('#shList');
    if (error) { box.innerHTML = `<p class="msg err">${esc(error.message)}</p>`; return; }
    box.innerHTML = data.length ? data.map(s => `<div class="share-row" data-t="${s.token}">
      <span class="badge-mode ${s.mode}">${s.mode === 'edit' ? '✎ Düzenleyebilir' : '👁 Görüntüleyebilir'}</span>
      <input readonly value="${esc(shareUrl(s.token))}">
      <button class="btn small" data-a="copy">Kopyala</button>
      <button class="btn small" data-a="wa" title="WhatsApp ile gönder">WhatsApp</button>
      ${compose ? '<button class="btn small" data-a="mail" title="E-postayla gönder">E-posta</button>' : ''}
      <button class="btn small ghost danger" data-a="del" title="Bağlantıyı kaldır">Kaldır</button></div>`).join('')
      : '<p class="sub">Bu dosya için henüz paylaşım bağlantısı yok.</p>';
  }
  d.querySelector('#shCreate').onclick = async () => {
    const mode = d.querySelector('#shMode').value;
    const { error } = await sb.from('shares').insert({ token: newToken(), file_id: file.id, mode, owner: u.id });
    if (error) { toast('Bağlantı oluşturulamadı: ' + error.message); return; }
    toast('Paylaşım bağlantısı oluşturuldu'); await load();
    d.querySelector('.share-row [data-a=copy]')?.click();
  };
  d.querySelector('#shList').onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const row = e.target.closest('[data-t]'), url = shareUrl(row.dataset.t), mode = row.querySelector('.badge-mode').classList.contains('edit') ? 'düzenleyebilirsin' : 'görüntüleyebilirsin';
    if (a === 'copy') { try { await navigator.clipboard.writeText(url); toast('Bağlantı kopyalandı'); } catch { row.querySelector('input').select(); toast('Bağlantıyı seçip kopyala'); } }
    if (a === 'wa') window.open('https://wa.me/?text=' + encodeURIComponent(`“${file.title}” dosyasını Masa Ofis'te ${mode}: ${url}`), '_blank', 'noopener');
    if (a === 'mail') { close(); compose({ subject: file.title, html: `<p>Merhaba,</p><p>“${esc(file.title)}” dosyasını aşağıdaki bağlantıdan ${mode}:</p><p><a href="${url}">${esc(url)}</a></p>` }); }
    if (a === 'del' && await confirmBox('Bağlantı kaldırılsın mı?', 'Bu bağlantıyı kullanan kişiler artık dosyayı açamaz.', 'Kaldır')) {
      const { error } = await sb.from('shares').delete().eq('token', row.dataset.t);
      if (error) toast('Kaldırılamadı: ' + error.message); else { toast('Bağlantı kaldırıldı'); load(); }
    }
  };
  load();
}

// Paylaşılan dosyayı oku / kaydet
export async function fetchShared(token) {
  await cloudReady;
  const sb = cloudClient(); if (!sb) throw new Error('Paylaşılan dosyayı açmak için internet bağlantısı gerekli');
  const { data, error } = await sb.rpc('get_shared', { p_token: token });
  if (error) throw new Error(error.message);
  return data; // null → bağlantı geçersiz
}
export async function saveShared(token, title, content, base, force = false) {
  const sb = cloudClient();
  const { data, error } = await sb.rpc('save_shared', { p_token: token, p_title: title, p_content: content, p_base: base, p_name: currentUser()?.email || 'Misafir', p_force: force });
  if (error) throw new Error(error.message);
  return data;
}
