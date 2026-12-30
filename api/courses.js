/** GET /api/courses?grade=g4  → كورسات الموقع (عام، من غير توكن) */
const store = require('./_store');
const courses = require('./_courses');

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
  if (!store.isConfigured()) return res.status(200).json({ ok: true, courses: [], not_configured: true });

  const grade = String((req.query && req.query.grade) || '').trim();
  try {
    const list = await courses.listCourses(grade || null);
    return res.status(200).json({ ok: true, courses: list });
  } catch (e) {
    console.error('courses failed', e.message, e.detail || '');
    return res.status(200).json({ ok: true, courses: [], error: 'server_error' });
  }
};
