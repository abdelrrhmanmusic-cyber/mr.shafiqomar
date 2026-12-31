/**
 * /api/admin-accounts  (Authorization: Bearer <admin token>)
 * GET                  → قائمة الحسابات
 * POST { id, password } → تغيير باسورد طالب (بيدخل الجديد ويحفظ الهاش بس)
 */
const auth = require('./_auth');
const store = require('./_store');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}
function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') return res.status(405).json({ error: 'method_not_allowed' });

  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = auth.readToken(token);
  if (!session || session.role !== 'admin') return res.status(401).json({ error: 'unauthorized' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  try {
    if (req.method === 'GET') {
      const rows = await store.listAccounts(500);
      const total = await store.countAccounts();
      return res.status(200).json({ ok: true, total, accounts: rows });
    }

    /* حذف حساب طالب */
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || readBody(req).id || '').trim();
      if (!id) return res.status(400).json({ error: 'bad_id' });
      const acc = await store.findById(id);
      if (!acc) return res.status(404).json({ error: 'not_found' });
      await store.deleteAccount(id);
      return res.status(200).json({ ok: true, id: id, phone: acc.phone, name: acc.name });
    }

    /* تغيير باسورد طالب: بنكتب هاش جديد، والباسورد القديم مش بيتقرأ ولا بيترجع في أي رد */
    const body = readBody(req);
    const id = String(body.id || '').trim();
    const password = String(body.password || '');
    if (!id) return res.status(400).json({ error: 'bad_id' });
    if (password.length < 6) return res.status(400).json({ error: 'weak_password' });
    if (password.length > 100) return res.status(400).json({ error: 'long_password' });

    const acc = await store.findById(id);
    if (!acc) return res.status(404).json({ error: 'not_found' });

    await store.updatePasswordHash(id, auth.hashPassword(password));
    return res.status(200).json({ ok: true, id, phone: acc.phone, name: acc.name });
  } catch (e) {
    console.error('admin-accounts failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
