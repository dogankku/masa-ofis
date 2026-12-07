// Bulut hesabı ve eşitleme (Supabase)
// Dosyalar önce cihazda (IndexedDB) tutulur; giriş yapılmışsa arka planda buluta eşitlenir.
// Çakışmada en son düzenlenen sürüm kazanır.
import { store, toast } from './store.js';

const SUPABASE_URL = 'https://zznuxwahmvdqannwqqlu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_IHFxHsvyOOaAyevc-1NUBQ_38U_fSPz'; // herkese açık anahtar; erişimi RLS kuralları korur
const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/+esm';

let sb = null, user = null, syncing = false, again = false, state = 'local', timer;
const listeners = new Set();
export const onCloud = fn => { listeners.add(fn); fn({ type: 'state', state, user }); };
const emit = ev => listeners.forEach(fn => fn(ev));
function setState(s) { state = s; emit({ type: 'state', state, user }); }
export const currentUser = () => user;
export const cloudClient = () => sb;
let readyFn; export const cloudReady = new Promise(r => { readyFn = r; });

export async function initCloud() {
  try {
    const { createClient } = await import(SDK);
    sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
  } catch {
    setState('offline'); // internet yok: uygulama yerel modda çalışır
    readyFn();
    window.addEventListener('online', () => !sb && initCloud(), { once: true });
    return;
  }
  const { data } = await sb.auth.getSession();
  user = data.session?.user || null;
  if (/[?&](code|error)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
  sb.auth.onAuthStateChange((event, session) => {
    const prev = user?.id;
    user = session?.user || null;
    if (event === 'PASSWORD_RECOVERY') emit({ type: 'recovery' });
    setState(user ? 'synced' : 'local');
    if (user && user.id !== prev) setTimeout(sync, 0);
  });
  setState(user ? 'synced' : 'local');
  readyFn();
  if (user) sync();
  window.addEventListener('online', () => sync());
  window.addEventListener('offline', () => user && setState('offline'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setInterval(sync, 60_000);
}

// ----- Hesap işlemleri -----
const redirectTo = () => location.origin + location.pathname;
const trError = e => {
  const m = e?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'E-posta ya da şifre hatalı';
  if (/Email not confirmed/i.test(m)) return 'E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzu kontrol edin';
  if (/already registered/i.test(m)) return 'Bu e-posta ile zaten bir hesap var';
  if (/Password should be at least/i.test(m)) return 'Şifre en az 6 karakter olmalı';
  if (/rate limit|security purposes/i.test(m)) return 'Çok fazla deneme yapıldı, biraz bekleyip tekrar deneyin';
  if (/Unable to validate email|invalid format/i.test(m)) return 'Geçerli bir e-posta adresi girin';
  return m;
};
async function call(p) {
  if (!sb) throw new Error('Bulut servisine ulaşılamıyor (internet bağlantısını kontrol edin)');
  const { data, error } = await p(sb.auth);
  if (error) throw new Error(trError(error));
  return data;
}
export const signIn = (email, password) => call(a => a.signInWithPassword({ email, password }));
export const signUp = (email, password) => call(a => a.signUp({ email, password, options: { emailRedirectTo: redirectTo() } }));
export const magicLink = email => call(a => a.signInWithOtp({ email, options: { emailRedirectTo: redirectTo() } }));
export const resetPassword = email => call(a => a.resetPasswordForEmail(email, { redirectTo: redirectTo() }));
export const updatePassword = password => call(a => a.updateUser({ password }));

export async function signOut(removeLocal) {
  const id = user?.id;
  await sync();
  if (sb) await sb.auth.signOut();
  if (removeLocal && id) for (const f of await store.all()) if (f.owner === id) await store.remove(f.id);
  emit({ type: 'remote-change', ids: [] });
}

// ----- Silinen dosyalar (buluta da bildirilir) -----
const TOMB = 'masa-ofis-tombstones';
const tombs = () => { try { return JSON.parse(localStorage.getItem(TOMB)) || []; } catch { return []; } };
export function markDeleted(file) {
  if (!file?.owner) return; // hiç buluta gitmemiş
  try { localStorage.setItem(TOMB, JSON.stringify([...tombs().filter(t => t.id !== file.id), { id: file.id, type: file.type, owner: file.owner }])); } catch {}
  scheduleSync();
}

// ----- Eşitleme -----
export function scheduleSync() { clearTimeout(timer); timer = setTimeout(sync, 2500); }

export async function sync() {
  if (!sb || !user) return;
  if (!navigator.onLine) { setState('offline'); return; }
  if (syncing) { again = true; return; }
  syncing = true; setState('syncing');
  const uidNow = user.id;
  const changed = [];
  try {
    // 1) Buluttan gelen değişiklikler
    const cursorKey = 'masa-ofis-cursor-' + uidNow;
    let cursor = localStorage.getItem(cursorKey) || '1970-01-01T00:00:00Z';
    for (;;) {
      const { data, error } = await sb.from('files').select('*').gt('server_updated_at', cursor).order('server_updated_at').limit(50);
      if (error) throw error;
      for (const r of data) {
        const local = await store.get(r.id);
        if (r.deleted) {
          if (local && local.owner === uidNow && local.updated <= r.updated) { await store.remove(r.id); changed.push(r.id); }
        } else if (!local || r.updated > local.updated) {
          await store.put({ id: r.id, type: r.type, title: r.title, content: r.content, created: r.created, updated: r.updated, synced: r.updated, owner: uidNow });
          changed.push(r.id);
        } else if (local.updated === r.updated && local.synced !== r.updated) {
          await store.put({ ...local, synced: r.updated, owner: uidNow });
        }
        cursor = r.server_updated_at;
      }
      localStorage.setItem(cursorKey, cursor);
      if (data.length < 50) break;
    }

    // 2) Cihazdaki değişiklikleri gönder (giriş yapmadan önce oluşturulanlar da bu hesaba eklenir)
    const dirty = (await store.all()).filter(f => (!f.owner || f.owner === uidNow) && f.synced !== f.updated);
    for (let i = 0; i < dirty.length; i += 10) {
      const batch = dirty.slice(i, i + 10);
      const { error } = await sb.from('files').upsert(batch.map(f => ({
        id: f.id, owner: uidNow, type: f.type, title: f.title, content: f.content, created: f.created || f.updated, updated: f.updated, deleted: false,
      })), { onConflict: 'owner,id' });
      if (error) throw error;
      for (const f of batch) {
        const fresh = await store.get(f.id); // bu sırada düzenlenmiş olabilir
        if (fresh) await store.put({ ...fresh, owner: uidNow, synced: fresh.updated === f.updated ? f.updated : fresh.synced });
      }
    }

    // 3) Silinenler
    const mine = tombs().filter(t => t.owner === uidNow);
    if (mine.length) {
      const { error } = await sb.from('files').upsert(mine.map(t => ({ id: t.id, owner: uidNow, type: t.type, title: '', content: null, created: 0, updated: Date.now(), deleted: true })), { onConflict: 'owner,id' });
      if (error) throw error;
      try { localStorage.setItem(TOMB, JSON.stringify(tombs().filter(t => t.owner !== uidNow))); } catch {}
    }
    setState('synced');
  } catch (e) {
    console.warn('Eşitleme hatası', e);
    setState(navigator.onLine ? 'error' : 'offline');
  } finally {
    syncing = false;
    if (changed.length) emit({ type: 'remote-change', ids: changed });
    if (again) { again = false; scheduleSync(); }
  }
}

export { toast };
