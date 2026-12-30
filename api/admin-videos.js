/**
 * /api/admin-videos  (Authorization: Bearer <admin token>)
 *   GET    ?course=c5            → فيديوهات الكورس
 *   POST   { courseId, title, url } → إضافة فيديو (لينك)
 *   DELETE ?id=vid-...           → حذف فيديو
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
function provider(url) {
  const u = String(url || '');
  if (/youtu\.be|youtube\.com/i.test(u)) return 'youtube';
  if (/drive\.google\.com/i.test(u)) return 'drive';
  if (/vimeo\.com/i.test(u)) return 'vimeo';
  if (/\.(mp4|webm|m4v)(\?|$)/i.test(u)) return 'file';
  return 'link';
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!admin(req)) return res.status(401).json({ error: 'unauthorized' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  try {
    if (req.method === 'GET') {
      const courseId = String((req.query && req.query.course) || '').trim();
      if (!courseId) return res.status(400).json({ error: 'bad_course' });
      return res.status(200).json({ ok: true, videos: await courses.listVideos(courseId) });
    }
    if (req.method === 'POST') {
      const b = readBody(req);
      const courseId = String(b.courseId || '').trim();
      const url = String(b.url || '').trim();
      const title = String(b.title || '').trim();
      if (!courseId) return res.status(400).json({ error: 'bad_course' });
      if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'bad_url' });
      const v = {
        id: 'vid' + crypto.randomBytes(6).toString('hex'),
        courseId, title, url, provider: provider(url)
      };
      return res.status(200).json({ ok: true, video: await courses.addVideo(v) });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '').trim();
      if (!id) return res.status(400).json({ error: 'bad_id' });
      await courses.deleteVideo(id);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) {
    console.error('admin-videos failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
