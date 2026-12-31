/**
 * /api/admin-courses  (Authorization: Bearer <admin token>)
 *   GET  ?grade=g4   → كورسات الصف (+ عدد الفيديوهات لكل كورس)
 *   POST { id?, grade, title, subject, term, price, oldPrice } → إنشاء أو تعديل
 */
const auth = require('./_auth');
const store = require('./_store');
const courses = require('./_courses');
const crypto = require('crypto');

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
function admin(req) {
  const h = String(req.headers.authorization || '');
  const s = auth.readToken(h.startsWith('Bearer ') ? h.slice(7).trim() : '');
  return s && s.role === 'admin' ? s : null;
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!admin(req)) return res.status(401).json({ error: 'unauthorized' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  try {
    if (req.method === 'GET') {
      const grade = String((req.query && req.query.grade) || '').trim();
      const list = await courses.listCourses(grade || null);
      const withVideos = [];
      for (const c of list) {
        const v = await courses.listVideos(c.id);
        withVideos.push({ ...c, videos: v });
      }
      return res.status(200).json({ ok: true, courses: withVideos });
    }

    if (req.method === 'POST') {
      const b = readBody(req);
      const title = String(b.title || '').trim();
      const grade = String(b.grade || '').trim();
      if (title.length < 2) return res.status(400).json({ error: 'bad_title' });
      if (!grade) return res.status(400).json({ error: 'bad_grade' });
      const course = {
        id: String(b.id || '').trim() || ('k' + crypto.randomBytes(5).toString('hex')),
        grade,
        title,
        subject: String(b.subject || 'اللغة العربية').trim(),
        term: String(b.term || 'الترم الأول').trim(),
        price: Math.max(0, parseInt(b.price, 10) || 0),
        oldPrice: Math.max(0, parseInt(b.oldPrice, 10) || 0),
        image: (b.image === undefined || b.image === null) ? undefined : String(b.image).trim()
      };
      const saved = await courses.saveCourse(course);
      return res.status(200).json({ ok: true, course: saved });
    }

    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '').trim();
      if (!id) return res.status(400).json({ error: 'bad_id' });
      await courses.deleteCourse(id);
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) {
    console.error('admin-courses failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
