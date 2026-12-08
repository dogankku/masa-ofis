// Google hesabı (Gmail) — OAuth 2.0 (tarayıcı uygulamaları için Google'ın erişim belirteci akışı)
// Belirteç yalnızca bu tarayıcıda saklanır; süresi dolunca (1 saat) tek tıkla yenilenir.
export const DEFAULT_GOOGLE_CLIENT_ID = '';
const SCOPES = 'openid email profile https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.settings.basic';
const K_TOK = 'masa-ofis-g-token', K_CLIENT = 'masa-ofis-g-client', K_PENDING = 'masa-ofis-g-pending', K_CB = 'masa-ofis-g-cb';
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: k => { try { localStorage.removeItem(k); } catch {} } };

export const gClientId = () => ls.get(K_CLIENT) || DEFAULT_GOOGLE_CLIENT_ID;
export const setGClientId = v => ls.set(K_CLIENT, v.trim());
export const gRedirectUri = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'google-auth.html';
let tok = null; try { tok = JSON.parse(ls.get(K_TOK)); } catch {}
export const gConnected = () => !!tok?.access;
export const gExpired = () => !tok || tok.exp < Date.now();
const listeners = new Set();
export const onGoogle = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(f => f(gConnected()));

export function gConnect(returnTo = '#posta', hint = '') {
  if (!gClientId()) throw new Error('Önce Google istemci kimliğini (client ID) girin');
  if (window.Capacitor?.isNativePlatform?.()) throw new Error('Google, uygulama içinden girişe izin vermiyor. Gmail’i telefonda Chrome’dan Masa Ofis web sürümüyle (dogankku.github.io/masa-ofis) bağlayabilirsin.');
  const state = crypto.getRandomValues(new Uint32Array(4)).join('-');
  sessionStorage.setItem(K_PENDING, JSON.stringify({ state, returnTo }));
  const q = new URLSearchParams({ client_id: gClientId(), redirect_uri: gRedirectUri(), response_type: 'token', scope: SCOPES, include_granted_scopes: 'true', state, prompt: hint ? 'none' : 'select_account', ...(hint ? { login_hint: hint } : {}) });
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}
export function gHandleCallback() {
  const raw = sessionStorage.getItem(K_CB); if (!raw) return null;
  sessionStorage.removeItem(K_CB);
  const cb = JSON.parse(raw), pending = JSON.parse(sessionStorage.getItem(K_PENDING) || 'null');
  sessionStorage.removeItem(K_PENDING);
  if (cb.error) throw new Error(cb.error === 'access_denied' ? 'Google izni verilmedi' : cb.error);
  if (!pending || pending.state !== cb.state) throw new Error('Google giriş isteği doğrulanamadı');
  tok = { access: cb.access_token, exp: Date.now() + (+cb.expires_in - 60) * 1000, email: tok?.email };
  ls.set(K_TOK, JSON.stringify(tok)); emit();
  return pending.returnTo;
}
export class GNeedLogin extends Error { constructor() { super('Gmail oturumu sona erdi'); this.needLogin = true; this.google = true; } }
export async function gapi(path, { method = 'GET', body, headers = {}, raw = false, upload = false } = {}) {
  if (!tok?.access) throw new GNeedLogin();
  if (gExpired()) throw new GNeedLogin();
  const url = path.startsWith('http') ? path : (upload ? 'https://gmail.googleapis.com/upload/gmail/v1/users/me' : 'https://gmail.googleapis.com/gmail/v1/users/me') + path;
  const res = await fetch(url, { method, headers: { Authorization: 'Bearer ' + tok.access, ...(body && typeof body === 'object' && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body && typeof body === 'object' && !(body instanceof Blob) ? JSON.stringify(body) : body });
  if (res.status === 401) { tok.exp = 0; ls.set(K_TOK, JSON.stringify(tok)); throw new GNeedLogin(); }
  if (!res.ok) { let m = res.statusText; try { m = (await res.json()).error?.message || m; } catch {} throw new Error(m); }
  if (raw) return res;
  return res.status === 204 ? null : res.json();
}
export async function gEmail() {
  if (tok?.email) return tok.email;
  const p = await gapi('/profile'); tok.email = p.emailAddress; ls.set(K_TOK, JSON.stringify(tok)); return tok.email;
}
export function gDisconnect() {
  if (tok?.access) fetch('https://oauth2.googleapis.com/revoke?token=' + tok.access, { method: 'POST' }).catch(() => {});
  tok = null; ls.del(K_TOK); emit();
}
