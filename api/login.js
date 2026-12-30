/** POST /api/login  { phone, password } */
const auth = require('./_auth');
const store = require('./_store');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}
function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}
function normalizePhone(raw) {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '20' + d.slice(1);
  if (d.length < 10 || d.length > 15) return null;
  return d;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  const body = readBody(req);
  const phone = normalizePhone(body.phone);
  const password = String(body.password || '');
  if (!phone || !password) return res.status(400).json({ error: 'missing' });

  try {
    const acc = await store.findByPhone(phone);
    if (!acc || !auth.verifyPassword(password, acc.password_hash)) {
      return res.status(401).json({ error: 'invalid' });
    }
    await store.markLogin(acc.id, Date.now());
    const token = auth.signToken({ sub: acc.id, phone: acc.phone }, 30 * 24 * 3600 * 1000);
    return res.status(200).json({
      ok: true, token,
      account: { id: acc.id, name: acc.name, stage: acc.stage, grade: acc.grade, phone: acc.phone, gender: acc.gender || null }
    });
  } catch (e) {
    console.error('login failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
