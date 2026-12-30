/** GET /api/admin-accounts  (Authorization: Bearer <admin token>) */
const auth = require('./_auth');
const store = require('./_store');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });

  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = auth.readToken(token);
  if (!session || session.role !== 'admin') return res.status(401).json({ error: 'unauthorized' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  try {
    const rows = await store.listAccounts(500);
    const total = await store.countAccounts();
    return res.status(200).json({ ok: true, total, accounts: rows });
  } catch (e) {
    console.error('admin list failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
