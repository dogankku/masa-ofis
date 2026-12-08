// Masa Ofis — lisanslama (yalnızca masaüstü ana süreç; Node erişimi burada).
// Model: donanıma bağlı (HWID) anahtar. İlk FREE_USES açılış ücretsiz, sonra lisans gerekir.
// Sayaç 3 ayrı GİZLİ yerde (Windows'ta biri Kayıt Defteri) tutulur, en büyük değer esas alınır;
// biri silinse bile deneme sıfırlanmaz. Durum, makineye özel anahtarla şifrelenir (başka PC'ye kopyalanamaz).
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const FREE_USES = 200;                 // ücretsiz açılış sayısı
const PUBKEY_B64 = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEPrOFdZNm32OGuZ77wQPQvvZESDW6KGA/TuNEl3qvVCsggJmujuNCqzyoKU7Xz8/3/gTHLgU3wo+ls/ZmMlZSpA=='; // imza doğrulama için açık anahtar (gizli DEĞİL)
const KEY_VERSION = 1;
const SALT = 'masaofis-lic-v1';

// ---- Donanım kimliği (HWID) --------------------------------------------------
function platformId() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true });
      const m = out.match(/MachineGuid\s+REG_SZ\s+([\w-]+)/i);
      if (m) return 'w:' + m[1];
    } else if (process.platform === 'darwin') {
      const out = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8' });
      const m = out.match(/IOPlatformUUID"\s*=\s*"([\w-]+)"/);
      if (m) return 'm:' + m[1];
    } else {
      for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        try { const v = fs.readFileSync(f, 'utf8').trim(); if (v) return 'l:' + v; } catch {}
      }
    }
  } catch {}
  // Yedek: ağ donanım adresleri
  const macs = Object.values(os.networkInterfaces()).flat().filter(n => n && !n.internal && n.mac && n.mac !== '00:00:00:00:00:00').map(n => n.mac).sort();
  return 'f:' + (macs[0] || os.hostname());
}
function cpuSig() { const c = os.cpus()?.[0]?.model || ''; return c.replace(/\s+/g, ' ').trim(); }

let _hwid = null;
function hwidRaw() {
  if (_hwid) return _hwid;
  const basis = [platformId(), cpuSig(), os.arch()].join('|');
  _hwid = crypto.createHash('sha256').update(basis).digest('hex'); // kanonik HWID (64 hex)
  return _hwid;
}
// Müşteriye gösterilen biçim: ilk 24 hex, 4'erli gruplar  (ör. 1A2B-3C4D-...)
function hwidDisplay() { return hwidRaw().slice(0, 24).toUpperCase().replace(/(.{4})(?=.)/g, '$1-'); }

// ---- Lisans anahtarı doğrulama ----------------------------------------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0; const out = [];
  for (const ch of clean) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { bits -= 8; out.push((val >>> bits) & 0xff); } }
  return Buffer.from(out);
}
// Anahtar = base32( version(1) || ECDSA-P256 imza, 64 bayt ham r||s )  — imza HWID'in ilk 24 hex'i üzerine
function licenseValid(key, hwid24) {
  try {
    const raw = b32decode(key);
    if (raw.length !== 65 || raw[0] !== KEY_VERSION) return false;
    const sig = raw.slice(1); // 64 bayt ham imza
    const pub = crypto.createPublicKey({ key: Buffer.from(PUBKEY_B64, 'base64'), format: 'der', type: 'spki' });
    return crypto.verify('sha256', Buffer.from(hwid24, 'utf8'), { key: pub, dsaEncoding: 'ieee-p1363' }, sig);
  } catch { return false; }
}

// ---- Makineye özel şifreli durum --------------------------------------------
function stateKey() { return crypto.createHash('sha256').update(hwidRaw() + SALT).digest(); }
function enc(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', stateKey(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
function dec(b64) {
  try {
    const buf = Buffer.from(String(b64), 'base64');
    const iv = buf.slice(0, 12), tag = buf.slice(12, 28), ct = buf.slice(28);
    const d = crypto.createDecipheriv('aes-256-gcm', stateKey(), iv); d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(ct), d.final()]).toString('utf8'));
  } catch { return null; }
}

// ---- 3 gizli saklama yeri ----------------------------------------------------
function hideWin(p) { try { execFileSync('attrib', ['+h', '+s', p], { windowsHide: true }); } catch {} }
function fileSlot(p) {
  return {
    read() { try { return dec(fs.readFileSync(p, 'utf8')); } catch { return null; } },
    write(obj) { try { fs.mkdirSync(path.dirname(p), { recursive: true }); if (process.platform === 'win32') hideWin(path.dirname(p)); fs.writeFileSync(p, enc(obj)); if (process.platform === 'win32') hideWin(p); } catch {} },
  };
}
const REG_PATH = 'HKCU\\Software\\Classes\\CLSID\\{8F3D1C2A-7B4E-4A19-9C5D-2E6F0A1B3C4D}';
const REG_VAL = 'Cache';
function regSlot() {
  return {
    read() { try { const out = execFileSync('reg', ['query', REG_PATH, '/v', REG_VAL], { encoding: 'utf8', windowsHide: true }); const m = out.match(/Cache\s+REG_SZ\s+(\S+)/i); return m ? dec(m[1]) : null; } catch { return null; } },
    write(obj) { try { execFileSync('reg', ['add', REG_PATH, '/v', REG_VAL, '/t', 'REG_SZ', '/d', enc(obj), '/f'], { windowsHide: true }); } catch {} },
  };
}
function slots() {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const pd = process.env.ProgramData || 'C:\\ProgramData';
    const la = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const ad = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return [regSlot(), fileSlot(path.join(pd, '.msofc', 'd.dat')), fileSlot(path.join(la, '.msof', 'cfg')), fileSlot(path.join(ad, 'Microsoft', '.msofx', 's'))];
  }
  if (process.platform === 'darwin') {
    return [fileSlot(path.join(home, 'Library', 'Application Support', '.msof', 'd')), fileSlot(path.join(home, 'Library', 'Caches', '.msofc', 'd')), fileSlot(path.join(home, '.msofid'))];
  }
  return [fileSlot(path.join(home, '.config', '.msof', 'd')), fileSlot(path.join(home, '.cache', '.msofc', 'd')), fileSlot(path.join(home, '.msofid'))];
}

// En büyük sayacı ve geçerli lisansı birleştir, hepsine geri yaz (biri silinse de kurtarır)
function readState() {
  const all = slots().map(s => { try { return s.read(); } catch { return null; } }).filter(Boolean);
  let c = 0, lic = null, t = null;
  for (const st of all) { if (typeof st.c === 'number' && st.c > c) c = st.c; if (st.lic) lic = st.lic; if (st.t && !t) t = st.t; }
  return { c, lic, t: t || new Date().toISOString() };
}
function writeState(st) { for (const s of slots()) { try { s.write(st); } catch {} } }

// ---- Dış API -----------------------------------------------------------------
// Açılışta çağrılır: lisanslıysa serbest; değilse sayacı artırır. { ok, licensed, used, left, hwid }
function checkAndCount() {
  try {
    const hwid24 = hwidRaw().slice(0, 24);
    const st = readState();
    if (st.lic && licenseValid(st.lic, hwid24)) return { ok: true, licensed: true, used: st.c, left: Infinity, hwid: hwidDisplay() };
    st.c = (st.c || 0) + 1;
    writeState(st);
    const left = Math.max(0, FREE_USES - st.c);
    return { ok: left > 0, licensed: false, used: st.c, left, hwid: hwidDisplay() };
  } catch {
    return { ok: true, licensed: false, used: 0, left: FREE_USES, hwid: hwidDisplay(), error: true }; // hata olursa kilitleme
  }
}
// Durumu artırmadan sor (etkinleştirme ekranı için)
function status() {
  const hwid24 = hwidRaw().slice(0, 24);
  const st = readState();
  const licensed = !!(st.lic && licenseValid(st.lic, hwid24));
  return { licensed, used: st.c, left: licensed ? Infinity : Math.max(0, FREE_USES - st.c), hwid: hwidDisplay(), free: FREE_USES };
}
// Kullanıcının girdiği anahtarı dener; geçerliyse kaydeder. { ok, reason? }
function activate(key) {
  const hwid24 = hwidRaw().slice(0, 24);
  if (!licenseValid(key, hwid24)) return { ok: false, reason: 'Anahtar bu bilgisayar için geçerli değil.' };
  const st = readState(); st.lic = String(key).trim(); writeState(st);
  return { ok: true };
}

module.exports = { FREE_USES, checkAndCount, status, activate, hwidDisplay };
