/** POST /api/register  { name, stage, grade, phone, password } */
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
  const name = String(body.name || '').trim();
  const stage = String(body.stage || '').trim();
  const grade = String(body.grade || '').trim();
  const phone = normalizePhone(body.phone);
  const password = String(body.password || '');
  const gender = String(body.gender || '').trim();

  if (name.length < 3) return res.status(400).json({ error: 'bad_name' });
  if (!stage || !grade) return res.status(400).json({ error: 'bad_grade' });
  if (!phone) return res.status(400).json({ error: 'bad_phone' });
  if (password.length < 6) return res.status(400).json({ error: 'weak_password' });
  if (gender !== 'male' && gender !== 'female') return res.status(400).json({ error: 'bad_gender' });

  try {
    const existing = await store.findByPhone(phone);
    if (existing) return res.status(409).json({ error: 'exists' });

    const acc = {
      id: auth.newId(),
      name, stage, grade, phone, gender,
      password_hash: auth.hashPassword(password),
      created_at: Date.now(),
      last_login: Date.now()
    };
    await store.insertAccount(acc);
    const token = auth.signToken({ sub: acc.id, phone: acc.phone }, 30 * 24 * 3600 * 1000);
    return res.status(200).json({
      ok: true, token,
      account: { id: acc.id, name, stage, grade, phone, gender, createdAt: acc.created_at }
    });
  } catch (e) {
    console.error('register failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
