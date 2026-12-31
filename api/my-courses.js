/**
 * /api/my-courses — الكورسات المشترك بها للحساب الحالي
 * GET  (Authorization: Bearer <token>)  → { ok, courses: [...] }
 *
 * لسه مفيش اشتراكات متسجلة في الداتابيز (الاشتراك والدفع مش مبنيين)،
 * فبترجع قائمة فاضية. لما جدول الاشتراكات يتبني، الفانكشن دي بس هي اللي هتتغير.
 */
const auth = require('./_auth');
const store = require('./_store');
const courses = require('./_courses');

function readBody(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}
function norm(s) {
  return String(s == null ? '' : s)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/\s+/g, ' ')
    .trim();
}
function publicQuestion(q) {
  return { id: q.id, kind: q.kind, text: q.text, choices: q.choices || [], points: q.points };
}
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
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  /* تنزيل ملف الحصة (ملخص/واجب/امتحان) من خلال الدومين بتاعنا عشان ينزل على الموبايل */
  if (req.method === 'GET') {
    const fileUrl = String((req.query && req.query.file) || '').trim();
    if (fileUrl) {
      const R2BASE = 'https://pub-633168a45178473aaa343f3bc9d87ceb.r2.dev/';
      if (fileUrl.indexOf(R2BASE) !== 0) return res.status(400).json({ error: 'bad_file' });
      const up = await fetch(fileUrl);
      if (!up || !up.ok) return res.status(404).json({ error: 'not_found' });
      const buf = Buffer.from(await up.arrayBuffer());
      let name = String((req.query && req.query.name) || 'file.pdf').replace(/[\r\n"\\/]/g, '').slice(0, 120).trim() || 'file.pdf';
      res.setHeader('Content-Type', up.headers.get('content-type') || 'application/octet-stream');
      res.setHeader('Content-Disposition', 'attachment; filename="' + name.replace(/[^\x20-\x7e]/g, '_') + '"; filename*=UTF-8\'\'' + encodeURIComponent(name));
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Cache-Control', 'private, max-age=60');
      return res.status(200).send(buf);
    }
  }
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  const session = auth.readToken(bearer(req));
  if (!session || !session.sub) return res.status(401).json({ error: 'unauthorized' });

  try {
    const acc = await store.findById(session.sub);
    if (!acc) return res.status(401).json({ error: 'unauthorized' });

    if (req.method === 'POST') {
      const b = readBody(req);
      const action = String((req.query && req.query.action) || b.action || '').trim();
      if (action !== 'submit') return res.status(400).json({ error: 'bad_action' });
      const videoId = String(b.videoId || '').trim();
      const kind = String(b.kind || 'exam').trim() === 'homework' ? 'homework' : 'exam';
      const answers = b.answers && typeof b.answers === 'object' ? b.answers : {};
      if (!videoId) return res.status(400).json({ error: 'bad_video' });

      const section = String(b.section || 'exam') === 'homework' ? 'homework' : 'exam';
      const qs = await courses.listQuestions(videoId, section);
      if (!qs.length) return res.status(400).json({ error: 'no_questions' });

      let score = 0, total = 0, pending = 0;
      const details = qs.map(q => {
        const given = answers[q.id];
        total += q.points;
        if (q.kind === 'essay') { pending += q.points; return { id: q.id, graded: false }; }
        let ok = false;
        if (q.kind === 'mcq') ok = String(given == null ? '' : given) === String(q.answer);
        else if (q.kind === 'tf') ok = String(given == null ? '' : given) === String(q.answer);
        else if (q.kind === 'fill') ok = !!norm(given) && norm(given) === norm(q.answer);
        if (ok) score += q.points;
        return { id: q.id, graded: true, correct: ok };
      });

      await courses.saveAttempt({
        id: 'att' + require('crypto').randomBytes(8).toString('hex'),
        videoId: videoId, accountId: acc.id, kind: kind, answers: answers,
        score: score, total: total, pending: pending
      });
      return res.status(200).json({ ok: true, score: score, total: total, pending: pending, details: details });
    }

    const q = req.query || {};
    const examVideo = String(q.exam || '').trim();
    if (examVideo) {
      const section = String(q.section || 'exam') === 'homework' ? 'homework' : 'exam';
      const qs = await courses.listQuestions(examVideo, section);
      const mine = await courses.latestAttempt(examVideo, acc.id);
      return res.status(200).json({ ok: true, questions: qs.map(publicQuestion), mine: mine });
    }
    return res.status(200).json({ ok: true, courses: [] });
  } catch (e) {
    console.error('my-courses failed', e.message, e.detail || '');
    return res.status(500).json({ error: 'server_error' });
  }
};
