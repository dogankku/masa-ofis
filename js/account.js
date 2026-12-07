// Giriş / kayıt penceresi ve eşitleme göstergesi
import { onCloud, signIn, signUp, magicLink, resetPassword, updatePassword, signOut, sync, currentUser } from './cloud.js';
import { toast } from './store.js';

const $ = id => document.getElementById(id);
const dlg = $('authDialog');
let mode = 'signin';

const STATE_TEXT = {
  local: '', synced: '☁ Eşitlendi', syncing: '⟳ Eşitleniyor…', offline: '⚠ Çevrimdışı · cihaza kaydediliyor', error: '⚠ Eşitlenemedi',
};

function setMode(m) {
  mode = m;
  dlg.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('pwRow').hidden = m === 'magic';
  $('forgotBtn').hidden = m !== 'signin';
  $('authPassword').autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  $('authSubmit').textContent = { signin: 'Giriş yap', signup: 'Hesap oluştur', magic: 'Giriş bağlantısı gönder' }[m];
  msg('');
}
function msg(text, kind = '') { const m = $('authMsg'); m.textContent = text; m.className = 'msg ' + kind; }

function show(panel) {
  $('authForm').hidden = panel !== 'form';
  $('accountPanel').hidden = panel !== 'account';
  $('newPwForm').hidden = panel !== 'newpw';
  if (!dlg.open) dlg.showModal();
}

export function initAccountUI() {
  dlg.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  dlg.querySelectorAll('[data-close]').forEach(b => b.onclick = () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  $('accountBtn').onclick = () => {
    if (currentUser()) { $('accountEmail').textContent = currentUser().email; show('account'); }
    else { setMode('signin'); show('form'); $('authEmail').focus(); }
  };

  $('authForm').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('authEmail').value.trim(), password = $('authPassword').value;
    if (!/^\S+@\S+\.\S+$/.test(email)) return msg('Geçerli bir e-posta adresi girin', 'err');
    if (mode !== 'magic' && password.length < 6) return msg('Şifre en az 6 karakter olmalı', 'err');
    const btn = $('authSubmit'); btn.disabled = true; msg('Bekleyin…');
    try {
      if (mode === 'signin') { await signIn(email, password); dlg.close(); toast('Giriş yapıldı, dosyalar eşitleniyor'); }
      else if (mode === 'signup') {
        const data = await signUp(email, password);
        if (data.session) { dlg.close(); toast('Hesap oluşturuldu'); }
        else msg('Doğrulama e-postası gönderildi. E-postadaki bağlantıya tıklayınca giriş yapılır.', 'ok');
      } else { await magicLink(email); msg('Giriş bağlantısı e-postana gönderildi. Bu cihazda açman yeterli.', 'ok'); }
    } catch (err) { msg(err.message, 'err'); }
    finally { btn.disabled = false; }
  });

  $('forgotBtn').onclick = async () => {
    const email = $('authEmail').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return msg('Önce e-posta adresini yaz', 'err');
    try { await resetPassword(email); msg('Şifre sıfırlama bağlantısı gönderildi', 'ok'); } catch (err) { msg(err.message, 'err'); }
  };

  $('newPwForm').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('newPw').value, m = $('newPwMsg');
    if (pw.length < 6) { m.textContent = 'Şifre en az 6 karakter olmalı'; m.className = 'msg err'; return; }
    try { await updatePassword(pw); dlg.close(); toast('Şifren güncellendi'); } catch (err) { m.textContent = err.message; m.className = 'msg err'; }
  });

  $('syncNow').onclick = () => sync();
  $('signOutBtn').onclick = async () => {
    $('signOutBtn').disabled = true;
    try { await signOut($('wipeLocal').checked); dlg.close(); toast('Çıkış yapıldı'); }
    finally { $('signOutBtn').disabled = false; $('wipeLocal').checked = false; }
  };

  onCloud(ev => {
    if (ev.type === 'recovery') { show('newpw'); return; }
    if (ev.type !== 'state') return;
    const s = $('syncState');
    s.textContent = ev.user ? STATE_TEXT[ev.state] : (ev.state === 'offline' ? 'Yerel mod' : '');
    s.classList.toggle('error', ev.state === 'error');
    $('avatar').textContent = ev.user ? ev.user.email[0].toLocaleUpperCase('tr') : '?';
    $('accountBtn').title = ev.user ? 'Masa Ofis hesabı: ' + ev.user.email : 'Masa Ofis hesabı: giriş yap';
    $('accountSync').textContent = ev.user ? 'Durum: ' + (STATE_TEXT[ev.state] || '—') : '';
    // Düzenleyicide de göster
    const ed = $('saveState');
    if (ed) ed.dataset.cloud = ev.user ? STATE_TEXT[ev.state] : '';
  });
}
