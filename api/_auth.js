/** تشفير الباسورد + توكنات الجلسة — كلها بـ crypto المدمج في Node، من غير مكتبات. */
const crypto = require('crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('hex'), hash.toString('hex')].join('$');
}

function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, N, r, p, saltHex, hashHex] = parts;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length, { N: +N, r: +r, p: +p });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (e) { return false; }
}

function b64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64u(s) {
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function secret() { return process.env.SESSION_SECRET || process.env.OTP_SECRET || ''; }

function signToken(payload, ttlMs) {
  const sec = secret();
  if (!sec) throw new Error('no_secret');
  const body = b64u(JSON.stringify({ ...payload, e: Date.now() + ttlMs }));
  const sig = b64u(crypto.createHmac('sha256', sec).update(body).digest());
  return 's1.' + body + '.' + sig;
}

function readToken(token) {
  const sec = secret();
  if (!sec || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 's1') return null;
  const expected = b64u(crypto.createHmac('sha256', sec).update(parts[1]).digest());
  const a = Buffer.from(parts[2]), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(fromB64u(parts[1]).toString('utf8'));
    if (!p || typeof p.e !== 'number' || Date.now() > p.e) return null;
    return p;
  } catch (e) { return null; }
}

function adminPasswordOk(input) {
  const expected = String(process.env.ADMIN_PASSWORD || '');
  if (!expected) return false;
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function newId() { return crypto.randomBytes(12).toString('hex'); }

module.exports = { hashPassword, verifyPassword, signToken, readToken, adminPasswordOk, newId };
