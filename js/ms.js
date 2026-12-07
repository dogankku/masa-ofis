// Microsoft hesabı (Outlook / Hotmail / Microsoft 365) — OAuth 2.0 PKCE + Microsoft Graph
// Kütüphane gerekmez. Erişim belirteci yalnızca bu tarayıcıda saklanır.

// Azure'da kaydedilen uygulamanın "Application (client) ID" değeri.
// Boş bırakılırsa kullanıcı Posta ekranındaki kurulum alanından girebilir.
export const DEFAULT_CLIENT_ID = '';

const AUTH = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SCOPES = 'openid profile email offline_access User.Read Mail.ReadWrite Mail.Send MailboxSettings.ReadWrite Calendars.ReadWrite Contacts.ReadWrite';
const K_TOKENS = 'masa-ofis-ms-tokens', K_CLIENT = 'masa-ofis-ms-client', K_PENDING = 'masa-ofis-ms-pending', K_CB = 'masa-ofis-ms-cb';

const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: k => { try { localStorage.removeItem(k); } catch {} } };

export const clientId = () => ls.get(K_CLIENT) || DEFAULT_CLIENT_ID;
export const setClientId = id => ls.set(K_CLIENT, id.trim());
export const redirectUri = () => location.origin + location.pathname.replace(/[^/]*$/, '') + 'ms-auth.html';

let tokens = null;
try { tokens = JSON.parse(ls.get(K_TOKENS)); } catch {}
const listeners = new Set();
export const onMs = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach(fn => fn(isConnected()));
export const isConnected = () => !!tokens?.refresh || (tokens?.access && tokens.exp > Date.now());

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomStr = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function connect(returnTo = '#posta') {
  if (!clientId()) throw new Error('Önce Microsoft uygulama kimliğini (client ID) girin');
  const verifier = randomStr(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const state = randomStr(16);
  sessionStorage.setItem(K_PENDING, JSON.stringify({ verifier, state, returnTo }));
  const q = new URLSearchParams({
    client_id: clientId(), response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query',
    scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
  });
  location.href = `${AUTH}/authorize?${q}`;
}

async function tokenRequest(params) {
  const res = await fetch(`${AUTH}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId(), scope: SCOPES, ...params }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description?.split('\r\n')[0] || data.error || 'Belirteç alınamadı');
  tokens = { access: data.access_token, refresh: data.refresh_token || tokens?.refresh, exp: Date.now() + (data.expires_in - 60) * 1000 };
  ls.set(K_TOKENS, JSON.stringify(tokens));
  return tokens.access;
}

// ms-auth.html'den dönüşte çağrılır
export async function handleCallback() {
  const raw = sessionStorage.getItem(K_CB);
  if (!raw) return null;
  sessionStorage.removeItem(K_CB);
  const cb = JSON.parse(raw);
  const pending = JSON.parse(sessionStorage.getItem(K_PENDING) || 'null');
  sessionStorage.removeItem(K_PENDING);
  if (cb.error) throw new Error(cb.error_description || cb.error);
  if (!pending || pending.state !== cb.state) throw new Error('Giriş isteği doğrulanamadı, tekrar deneyin');
  await tokenRequest({ grant_type: 'authorization_code', code: cb.code, redirect_uri: redirectUri(), code_verifier: pending.verifier });
  profile = null;
  emit();
  return pending.returnTo;
}

let refreshing = null;
async function accessToken(force = false) {
  if (!tokens) throw new NeedLogin();
  if (!force && tokens.access && tokens.exp > Date.now()) return tokens.access;
  if (!tokens.refresh) { disconnect(); throw new NeedLogin(); }
  refreshing ??= tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh }).catch(e => { disconnect(); throw new NeedLogin(e.message); }).finally(() => { refreshing = null; });
  return refreshing;
}

export class NeedLogin extends Error { constructor(m = 'Microsoft hesabına yeniden giriş gerekli') { super(m); this.needLogin = true; } }

export async function graph(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const url = path.startsWith('http') ? path : GRAPH + path;
  const go = async force => fetch(url, {
    method,
    headers: { Authorization: 'Bearer ' + await accessToken(force), ...(body && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body && !(body instanceof Blob) ? JSON.stringify(body) : body,
  });
  let res = await go(false);
  if (res.status === 401) res = await go(true);
  if (res.status === 429) { await new Promise(r => setTimeout(r, (+res.headers.get('Retry-After') || 2) * 1000)); res = await go(false); }
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error?.message || msg; } catch {}
    throw new Error(msg);
  }
  if (raw) return res;
  if (res.status === 202 || res.status === 204) return null;
  return res.json();
}

let profile = null;
export async function me() {
  profile ??= await graph('/me?$select=displayName,mail,userPrincipalName');
  return profile;
}

export function disconnect() {
  tokens = null; profile = null;
  ls.del(K_TOKENS);
  emit();
}
