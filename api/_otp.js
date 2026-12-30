/**
 * منطق مشترك لدوال الـ OTP (واتساب كلاود API).
 * التوكن بيتوقّع بـ HMAC، فمفيش داتابيز مطلوبة: الكود نفسه مش بيتخزن،
 * بنخزن بصمته (hash) جوه توكن موقّع وبيتأكد منه السيرفر.
 */
const crypto = require('crypto');

const CODE_LEN = 4;                       // نفس عدد الخانات في صفحة التسجيل
const TTL_MS = 5 * 60 * 1000;             // صلاحية الكود ٥ دقايق
const MAX_ATTEMPTS = 5;
const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v21.0';

function env(name) { return (process.env[name] || '').trim(); }

function isConfigured() {
  return Boolean(env('WHATSAPP_TOKEN') && env('WHATSAPP_PHONE_NUMBER_ID') && env('OTP_SECRET'));
}

/** أي رقم يكتبه المستخدم → صيغة دولية بدون + (مثال: 201012345678) */
function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '20' + d.slice(1);
  if (d.length < 10 || d.length > 15) return null;
  return d;
}

function randomCode() {
  const max = Math.pow(10, CODE_LEN);
  const min = Math.pow(10, CODE_LEN - 1);
  return String(crypto.randomInt(min, max));
}

function hashCode(code, secret) {
  return crypto.createHash('sha256').update(secret + ':' + code).digest('hex');
}

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

function signToken(payload) {
  const secret = env('OTP_SECRET');
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  return 'v1.' + body + '.' + sig;
}

function readToken(token) {
  const secret = env('OTP_SECRET');
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const body = parts[1];
  const expected = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  const a = Buffer.from(parts[2]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(fromB64url(body).toString('utf8'));
    if (!p || typeof p.p !== 'string' || typeof p.h !== 'string' || typeof p.e !== 'number') return null;
    return p;
  } catch (e) { return null; }
}

/** إرسال الكود كقالب معتمد عبر WhatsApp Cloud API */
async function sendWhatsApp(to, code) {
  const token = env('WHATSAPP_TOKEN');
  const phoneId = env('WHATSAPP_PHONE_NUMBER_ID');
  const tplName = env('WHATSAPP_TEMPLATE_NAME') || 'shafiq_otp';
  const lang = env('WHATSAPP_TEMPLATE_LANG') || 'ar';

  const url = 'https://graph.facebook.com/' + API_VERSION + '/' + encodeURIComponent(phoneId) + '/messages';
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: tplName,
      language: { code: lang },
      components: [{ type: 'body', parameters: [{ type: 'text', text: code }] }]
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  let data = null;
  try { data = await res.json(); } catch (e) { /* رد غير JSON */ }

  if (!res.ok) {
    const err = new Error('whatsapp_send_failed');
    err.status = res.status;
    err.meta = data && data.error ? {
      message: data.error.message,
      type: data.error.type,
      code: data.error.code,
      subcode: data.error.error_subcode
    } : null;
    throw err;
  }
  return data;
}

/* ---- حد بسيط لعدد المحاولات في الذاكرة (لكل نسخة من الدالة) ---- */
const hits = new Map();
function allowSend(key, limit, windowMs) {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= limit) { hits.set(key, arr); return false; }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
  return true;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}

module.exports = {
  CODE_LEN, TTL_MS, MAX_ATTEMPTS,
  isConfigured, normalizePhone, randomCode, hashCode,
  signToken, readToken, sendWhatsApp, allowSend, cors, readBody
};
