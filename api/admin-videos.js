/**
 * /api/admin-videos (Authorization: Bearer)
 * GET    ?course=c5            → فيديوهات الكورس
 * POST   ?action=sign          → رابط رفع مباشر على R2 (presigned PUT)
 * POST   { courseId, title, url } → إضافة فيديو (لينك أو رابط R2 بعد الرفع)
 * DELETE ?id=vid-...           → حذف فيديو
 */
const auth = require('./_auth');
const store = require('./_store');
const courses = require('./_courses');
const crypto = require('crypto');

/* ---------- R2: توقيع روابط الرفع (SigV4) ---------- */
const R2 = {
  account: process.env.R2_ACCOUNT_ID || '',
  key: process.env.R2_ACCESS_KEY_ID || '',
  secret: process.env.R2_SECRET_ACCESS_KEY || '',
  bucket: process.env.R2_BUCKET || '',
  publicBase: String(process.env.R2_PUBLIC_BASE || '').replace(/\/+$/, '')
};
function r2ready() { return !!(R2.account && R2.key && R2.secret && R2.bucket && R2.publicBase); }
function hmac(k, d) { return crypto.createHmac('sha256', k).update(d, 'utf8').digest(); }
function sha256hex(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }
function encSeg(s) { return encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
function encPath(p) { return p.split('/').map(encSeg).join('/'); }

function presignPut(objectKey, expires, contentType) {
  const host = R2.account + '.r2.cloudflarestorage.com';
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto', service = 's3';
  const scope = dateStamp + '/' + region + '/' + service + '/aws4_request';
  const ct = String(contentType || 'application/octet-stream');
  const signed = 'content-type;host';
  const canonicalHeaders = 'content-type:' + ct + '\n' + 'host:' + host + '\n';
  const q = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', R2.key + '/' + scope],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', signed]
  ].map(p => encSeg(p[0]) + '=' + encSeg(p[1])).join('&');
  const canonicalUri = '/' + R2.bucket + '/' + encPath(objectKey);
  const canonicalRequest = ['PUT', canonicalUri, q, canonicalHeaders, signed, 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest)].join('\n');
  let k = hmac('AWS4' + R2.secret, dateStamp);
  k = hmac(k, region); k = hmac(k, service); k = hmac(k, 'aws4_request');
  const sig = crypto.createHmac('sha256', k).update(stringToSign, 'utf8').digest('hex');
  return 'https://' + host + canonicalUri + '?' + q + '&X-Amz-Signature=' + sig;
}
function safeName(name) {
  const s = String(name || 'video').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-');
  return s.replace(/^[-.]+/, '').slice(-60) || 'video';
}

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
async function encodeKeyOk(req) {
  const given = String(req.headers['x-encode-key'] || '').trim();
  if (!given) return false;
  let stored = String(process.env.ENCODE_KEY || '').trim();
  if (!stored) {
    try { stored = String(await courses.getSetting('encode_key') || '').trim(); } catch (e) { stored = ''; }
  }
  if (!stored) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(stored);
  return a.length === b.length && require('crypto').timingSafeEqual(a, b);
}

function provider(url) {
  const u = String(url || '');
  if (!u) return 'none';
  if (/youtu\.be|youtube\.com/i.test(u)) return 'youtube';
  if (/drive\.google\.com/i.test(u)) return 'drive';
  if (/vimeo\.com/i.test(u)) return 'vimeo';
  if (/\.m3u8(\?|$)/i.test(u)) return 'hls';
  if (/\.mpd(\?|$)/i.test(u)) return 'dash';
  if (/\.(mp4|webm|m4v)(\?|$)/i.test(u)) return 'file';
  return 'link';
}

module.exports = async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  const q0 = req.query || {};
  const action0 = String(q0.action || '').trim();
  const encEndpoint = (action0 === 'sign-batch' || action0 === 'encode-done' || action0 === 'encode-progress' || action0 === 'encode-failed' || String(q0.encode || '').trim() === 'queue');
  let ok = !!admin(req);
  if (!ok && encEndpoint) ok = await encodeKeyOk(req);
  if (!ok) return res.status(401).json({ error: 'unauthorized' });
  if (!store.isConfigured()) return res.status(503).json({ error: 'not_configured' });

  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      const qVideo = String(q.questions || '').trim();
      if (qVideo) return res.status(200).json({ ok: true, questions: await courses.listQuestions(qVideo) });
      if (String(q.encode || '').trim() === 'queue') {
        const list = await courses.listCourses(null);
        const pending = [];
        for (const c of list) {
          const vids = await courses.listVideos(c.id);
          for (const v of vids) {
            const e = v.files && v.files.encode;
            if (e && e.state === 'pending') pending.push({ id: v.id, courseId: c.id, title: v.title, url: v.url });
          }
        }
        return res.status(200).json({ ok: true, pending: pending });
      }
      const rVideo = String(q.results || '').trim();
      if (rVideo) {
        return res.status(200).json({
          ok: true,
          attempts: await courses.listAttempts(rVideo),
          questions: await courses.listQuestions(rVideo)
        });
      }
      const courseId = String(q.course || '').trim();
      if (!courseId) return res.status(400).json({ error: 'bad_course' });
      return res.status(200).json({ ok: true, videos: await courses.listVideos(courseId) });
    }
    if (req.method === 'POST') {
      const b = readBody(req);
      const action = String((req.query && req.query.action) || b.action || '').trim();

      /* --- رابط رفع مباشر: المتصفح يرفع على R2 من غير ما يعدّي على السيرفر --- */
      if (action === 'sign') {
        if (!r2ready()) return res.status(503).json({ error: 'storage_not_configured' });
        const courseId = String(b.courseId || '').trim();
        if (!courseId) return res.status(400).json({ error: 'bad_course' });
        const batch = safeName(b.batch || (Date.now() + '-' + crypto.randomBytes(3).toString('hex')));
        const rawRel = String(b.relPath || b.filename || 'file').replace(/\\/g, '/');
        const parts = rawRel.split('/').filter(Boolean);
        if (!parts.length || parts.some(function (x) { return x === '.' || x === '..'; })) {
          return res.status(400).json({ error: 'bad_path' });
        }
        const cleanRel = parts.map(function (x) { return x.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120); }).join('/');
        const objectKey = 'videos/' + safeName(courseId) + '/' + batch + '/' + cleanRel;
        const expires = 3600;
        return res.status(200).json({
          ok: true,
          uploadUrl: presignPut(objectKey, expires, b.contentType),
          publicUrl: R2.publicBase + '/' + objectKey,
          key: objectKey,
          expires: expires
        });
      }

      /* --- مفتاح الترميز (للأدمن فقط) --- */
      if (action === 'set-encode-key') {
        if (!admin(req)) return res.status(401).json({ error: 'unauthorized' });
        const key = String(b.key || '').trim();
        if (key.length < 20) return res.status(400).json({ error: 'weak_key' });
        await courses.setSetting('encode_key', key);
        return res.status(200).json({ ok: true });
      }

      /* --- نسبة الترميز --- */
      if (action === 'encode-progress') {
        const pid = String(b.id || '').trim();
        const pct = Math.max(0, Math.min(99, Math.round(Number(b.pct) || 0)));
        if (!pid) return res.status(400).json({ error: 'bad_id' });
        await courses.setVideoEncode(pid, 'pending', { pct: pct });
        return res.status(200).json({ ok: true, pct: pct });
      }

      /* --- الترميز وقع --- */
      if (action === 'encode-failed') {
        const fid = String(b.id || '').trim();
        if (!fid) return res.status(400).json({ error: 'bad_id' });
        await courses.setVideoEncode(fid, 'failed', { pct: null, reason: String(b.reason || '').slice(0, 120) });
        return res.status(200).json({ ok: true });
      }

      /* --- خلص ترميز الحصة: نحدّث لينك الحصة --- */
      if (action === 'encode-done') {
        const dvid = String(b.id || '').trim();
        const durl = String(b.url || '').trim();
        if (!dvid || !/^https?:\/\//i.test(durl)) return res.status(400).json({ error: 'bad_input' });
        const dv = await courses.updateVideo(dvid, { url: durl, provider: provider(durl) });
        if (!dv) return res.status(404).json({ error: 'not_found' });
        await courses.setVideoEncode(dvid, 'done', { url: durl });
        return res.status(200).json({ ok: true, video: dv });
      }

      /* --- روابط رفع لدفعة ملفات (للترميز التلقائي) --- */
      if (action === 'sign-batch') {
        if (!r2ready()) return res.status(503).json({ error: 'storage_not_configured' });
        const courseId = String(b.courseId || '').trim();
        if (!courseId) return res.status(400).json({ error: 'bad_course' });
        const batch = safeName(b.batch || '');
        if (!batch) return res.status(400).json({ error: 'bad_batch' });
        const list = Array.isArray(b.paths) ? b.paths.slice(0, 250) : [];
        if (!list.length) return res.status(400).json({ error: 'bad_paths' });
        const items = [];
        for (const raw of list) {
          const rel = String(raw || '').replace(/\\/g, '/');
          const parts = rel.split('/').filter(Boolean);
          if (!parts.length || parts.some(function (x) { return x === '.' || x === '..'; })) continue;
          const cleanRel = parts.map(function (x) { return x.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120); }).join('/');
          const key = 'videos/' + safeName(courseId) + '/' + batch + '/' + cleanRel;
          const ct = /\.m3u8$/i.test(cleanRel) ? 'application/vnd.apple.mpegurl'
            : (/\.ts$/i.test(cleanRel) ? 'video/mp2t'
            : (/\.mp4$/i.test(cleanRel) ? 'video/mp4' : 'application/octet-stream'));
          items.push({ rel: cleanRel, key: key, uploadUrl: presignPut(key, 3600, ct), publicUrl: R2.publicBase + '/' + key, contentType: ct });
        }
        return res.status(200).json({ ok: true, items: items });
      }

      /* --- أسئلة الواجب والامتحان --- */
      if (action === 'save-question') {
        const videoId = String(b.videoId || '').trim();
        const text = String(b.text || '').trim();
        const kind = String(b.kind || '').trim();
        if (!videoId || !text) return res.status(400).json({ error: 'bad_question' });
        if (['mcq', 'tf', 'fill', 'essay'].indexOf(kind) === -1) return res.status(400).json({ error: 'bad_kind' });
        const choices = Array.isArray(b.choices) ? b.choices.map(x => String(x || '').trim()).filter(Boolean) : [];
        if (kind === 'mcq' && choices.length < 2) return res.status(400).json({ error: 'need_choices' });
        const q = {
          id: String(b.id || ('q' + crypto.randomBytes(6).toString('hex'))).trim(),
          videoId: videoId, kind: kind, text: text, choices: kind === 'mcq' ? choices : [],
          answer: String(b.answer == null ? '' : b.answer), points: Math.max(1, Number(b.points) || 1),
          section: String(b.section || 'exam') === 'homework' ? 'homework' : 'exam'
        };
        await courses.saveQuestion(q);
        return res.status(200).json({ ok: true, id: q.id });
      }
      if (action === 'reorder-questions') {
        const videoId = String(b.videoId || '').trim();
        const ids = Array.isArray(b.ids) ? b.ids.map(x => String(x)) : [];
        if (!videoId || !ids.length) return res.status(400).json({ error: 'bad_reorder' });
        await courses.reorderQuestions(videoId, ids);
        return res.status(200).json({ ok: true });
      }

      /* --- حفظ ملف (واجب / امتحان / ملخص) على الحصة --- */
      if (action === 'attach') {
        const videoId = String(b.videoId || '').trim();
        const kind = String(b.kind || '').trim();
        if (!videoId) return res.status(400).json({ error: 'bad_video' });
        if (['homework', 'exam', 'summary'].indexOf(kind) === -1) return res.status(400).json({ error: 'bad_kind' });
        const fileUrl = String(b.url || '').trim();
        if (fileUrl && !/^https?:\/\//i.test(fileUrl)) return res.status(400).json({ error: 'bad_url' });
        const files = await courses.addVideoFile(videoId, kind, fileUrl, String(b.name || '').trim());
        if (!files) return res.status(404).json({ error: 'not_found' });
        return res.status(200).json({ ok: true, files: files });
      }

      /* --- تعديل بيانات حصة موجودة --- */
      if (action === 'update-video') {
        const vid = String(b.id || '').trim();
        if (!vid) return res.status(400).json({ error: 'bad_id' });
        const ntitle = String(b.title == null ? '' : b.title).trim();
        const nurl = String(b.url || '').trim();
        if (!nurl) return res.status(400).json({ error: 'bad_url' });
        if (!/^https?:\/\//i.test(nurl)) return res.status(400).json({ error: 'bad_url' });
        const nv = await courses.updateVideo(vid, { title: ntitle, url: nurl, provider: provider(nurl) });
        if (!nv) return res.status(404).json({ error: 'not_found' });
        if (/\.m3u8(\?|#|$)/i.test(nurl)) await courses.setVideoEncode(vid, 'done', { url: nurl });
        return res.status(200).json({ ok: true, video: nv });
      }

      /* --- إضافة الفيديو بعد الرفع (أو بلينك) --- */
      const courseId = String(b.courseId || '').trim();
      const url = String(b.url || '').trim();
      const title = String(b.title || '').trim();
      if (!courseId) return res.status(400).json({ error: 'bad_course' });
      if (url && !/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'bad_url' });
      const v = {
        id: 'vid' + crypto.randomBytes(6).toString('hex'),
        courseId, title, url, provider: provider(url)
      };
      const saved = await courses.addVideo(v);
      if (b.encode) await courses.setVideoEncode(saved.id, 'pending', { source: url });
      return res.status(200).json({ ok: true, video: saved });
    }
    if (req.method === 'DELETE') {
      const q = req.query || {};
      const qid = String(q.qid || '').trim();
      if (qid) {
        await courses.deleteQuestion(qid);
        return res.status(200).json({ ok: true });
      }
      const id = String(q.id || '').trim();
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
