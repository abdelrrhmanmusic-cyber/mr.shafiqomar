/**
 * /api/my-courses — الكورسات المشترك بها للحساب الحالي
 * GET  (Authorization: Bearer <token>)  → { ok, courses: [...] }
 *
 * لسه مفيش اشتراكات متسجلة في الداتابيز (الاشتراك والدفع مش مبنيين)،
 * فبترجع قائمة فاضية. لما جدول الاشتراكات يتبني، الفانكشن دي بس هي اللي هتتغير.
 */
const auth = require('./_auth');
const store = require('./_store');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}
function bearer(req) {
  const h = String(req.headers.authorization || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  const session = auth.readToken(bearer(req));
  if (!session || !session.sub) return res.status(401).json({ error: 'unauthorized' });

  try {
    const acc = await store.findById(session.sub);
    if (!acc) return res.status(401).json({ error: 'unauthorized' });
    return res.status(200).json({ ok: true, courses: [] });
  } catch (e) {
    console.error('my-courses failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
