/**
 * /api/me  — حساب المستخدم الحالي
 *   GET   → بيانات الحساب (بالجلسة)
 *   POST  → تعديل الاسم أو رقم الموبايل   { name } أو { phone }
 */
const auth = require('./_auth');
const store = require('./_store');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}
function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}
function bearer(req) {
  const h = String(req.headers.authorization || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}
function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '20' + d.slice(1);
  if (d.length < 10 || d.length > 15) return null;
  return d;
}
function publicAccount(acc) {
  return {
    id: acc.id, name: acc.name, stage: acc.stage, grade: acc.grade,
    phone: acc.phone, gender: acc.gender || null
  };
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  const token = bearer(req);
  const session = auth.readToken(token);
  if (!session || !session.sub) return res.status(401).json({ error: 'unauthorized' });

  try {
    const acc = await store.findById(session.sub);
    if (!acc) return res.status(401).json({ error: 'unauthorized' });

    if (req.method === 'GET') return res.status(200).json({ ok: true, account: publicAccount(acc) });

    const body = readBody(req);
    let changed = false;

    if (typeof body.name === 'string') {
      const name = body.name.trim().replace(/\s+/g, ' ');
      if (name.length < 3) return res.status(400).json({ error: 'bad_name' });
      if (name.length > 60) return res.status(400).json({ error: 'bad_name' });
      if (name !== acc.name) { await store.updateName(acc.id, name); acc.name = name; changed = true; }
    }

    if (typeof body.phone === 'string') {
      const phone = normalizePhone(body.phone);
      if (!phone) return res.status(400).json({ error: 'bad_phone' });
      if (phone !== acc.phone) {
        const other = await store.findByPhone(phone);
        if (other && other.id !== acc.id) return res.status(409).json({ error: 'phone_taken' });
        await store.updatePhone(acc.id, phone);
        acc.phone = phone;
        changed = true;
      }
    }

    if (!changed && typeof body.name !== 'string' && typeof body.phone !== 'string') {
      return res.status(400).json({ error: 'nothing_to_update' });
    }

    // الرقم بيتغير → بنطلع توكن جديد بنفس المدة
    let token2 = token;
    if (typeof body.phone === 'string' && changed) {
      token2 = auth.signToken({ sub: acc.id, phone: acc.phone }, 30 * 24 * 3600 * 1000);
    }
    return res.status(200).json({ ok: true, token: token2, account: publicAccount(acc) });
  } catch (e) {
    console.error('me failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
