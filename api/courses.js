/**
 * GET /api/courses?grade=g4  → كورسات الموقع (عام)
 * GET /api/courses?id=c5     → كورس واحد + فيديوهاته (لصفحة الكورس)
 */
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

  const q = req.query || {};
  const id = String(q.id || '').trim();

  if (id) {
    if (!store.isConfigured()) return res.status(503).json({ ok: false, error: 'not_configured' });
    try {
      const course = await courses.getCourse(id);
      if (!course) return res.status(404).json({ ok: false, error: 'not_found' });
      const videos = await courses.listVideos(id);
      return res.status(200).json({ ok: true, course, videos });
    } catch (e) {
      console.error('course failed', e.message, e.detail || '');
      return res.status(500).json({ ok: false, error: 'server_error' });
    }
  }

  if (!store.isConfigured()) return res.status(200).json({ ok: true, courses: [], not_configured: true });
  const grade = String(q.grade || '').trim();
  try {
    const list = await courses.listCourses(grade || null);
    return res.status(200).json({ ok: true, courses: list });
  } catch (e) {
    console.error('courses failed', e.message, e.detail || '');
    return res.status(200).json({ ok: true, courses: [], error: 'server_error' });
  }
};
