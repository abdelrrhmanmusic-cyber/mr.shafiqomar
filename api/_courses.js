/**
 * الكورسات والفيديوهات — نفس قاعدة D1 بتاعة الحسابات.
 * الجداول بتتعمل لوحدها أول مرة (CREATE TABLE IF NOT EXISTS).
 */
const store = require('./_store');

let ensured = false;

async function ensure() {
  if (ensured) return;
  await store.d1(`CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    grade TEXT NOT NULL,
    title TEXT NOT NULL,
    subject TEXT,
    term TEXT,
    price INTEGER,
    old_price INTEGER,
    sort INTEGER,
    created_at INTEGER,
    updated_at INTEGER,
    image TEXT
  )`, []);
  await store.d1('CREATE INDEX IF NOT EXISTS idx_courses_grade ON courses(grade)', []);
  try { await store.d1('ALTER TABLE courses ADD COLUMN image TEXT', []); } catch (e) { /* موجود بالفعل */ }
  await store.d1('CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)', []);
  await store.d1(`CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    title TEXT,
    url TEXT NOT NULL,
    provider TEXT,
    sort INTEGER,
    created_at INTEGER
  )`, []);
  await store.d1('CREATE INDEX IF NOT EXISTS idx_videos_course ON videos(course_id)', []);
  ensured = true;
}

/* كورسات الموقع الحالية — بتتحط في الداتابيز أول مرة بس، وبعد كده الأدمن هو المصدر */
const SEED = [
  { id:'c1',  grade:'g1', title:'كورس اللغة العربية',              term:'الترم الأول',  subject:'اللغة العربية', price:250, old:350 },
  { id:'c2',  grade:'g1', title:'اللغة العربية – الترم الثاني',     term:'الترم الثاني', subject:'اللغة العربية', price:250, old:350 },
  { id:'c3',  grade:'g2', title:'كورس اللغة العربية',              term:'الترم الأول',  subject:'اللغة العربية', price:250, old:350 },
  { id:'c4',  grade:'g3', title:'كورس اللغة العربية',              term:'الترم الثاني', subject:'اللغة العربية', price:275, old:375 },
  { id:'c5',  grade:'g4', title:'كورس اللغة العربية',              term:'الترم الثاني', subject:'اللغة العربية', price:300, old:420 },
  { id:'c6',  grade:'g4', title:'مراجعة ليلة الامتحان',            term:'الترم الأول',  subject:'مراجعة',       price:150, old:250 },
  { id:'c7',  grade:'g5', title:'كورس اللغة العربية',              term:'الترم الأول',  subject:'اللغة العربية', price:300, old:420 },
  { id:'c8',  grade:'g6', title:'كورس اللغة العربية',              term:'الترم الثاني', subject:'اللغة العربية', price:325, old:450 },
  { id:'c9',  grade:'p1', title:'كورس اللغة العربية',              term:'الترم الأول',  subject:'اللغة العربية', price:350, old:480 },
  { id:'c10', grade:'p2', title:'كورس اللغة العربية',              term:'الترم الثاني', subject:'اللغة العربية', price:350, old:480 },
  { id:'c11', grade:'p3', title:'كورس اللغة العربية',              term:'الترم الثاني', subject:'اللغة العربية', price:400, old:550 },
  { id:'c12', grade:'p3', title:'مراجعة نهائية – الشهادة الإعدادية', term:'الترم الأول',  subject:'مراجعة',       price:200, old:300 }
];

async function seedIfEmpty() {
  const rows = await store.d1('SELECT COUNT(*) AS n FROM courses', []);
  const n = rows[0] ? Number(rows[0].n) : 0;
  if (n > 0) return;
  const now = Date.now();
  for (let i = 0; i < SEED.length; i++) {
    const c = SEED[i];
    await store.d1(
      'INSERT INTO courses (id, grade, title, subject, term, price, old_price, sort, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.grade, c.title, c.subject, c.term, c.price, c.old, i, now, now]
    );
  }
}

function mapCourse(r) {
  return {
    id: r.id, grade: r.grade, title: r.title, subject: r.subject, term: r.term,
    price: Number(r.price) || 0, oldPrice: Number(r.old_price) || 0, sort: Number(r.sort) || 0,
    image: r.image || ''
  };
}

async function listCourses(grade) {
  await ensure();
  await seedIfEmpty();
  const rows = grade
    ? await store.d1('SELECT * FROM courses WHERE grade = ? ORDER BY sort ASC, created_at ASC', [grade])
    : await store.d1('SELECT * FROM courses ORDER BY sort ASC, created_at ASC', []);
  return rows.map(mapCourse);
}

async function getCourse(id) {
  await ensure();
  const rows = await store.d1('SELECT * FROM courses WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? mapCourse(rows[0]) : null;
}

async function saveCourse(c) {
  await ensure();
  const now = Date.now();
  const exists = await getCourse(c.id);
  const image = (c.image === undefined || c.image === null) ? (exists ? exists.image : '') : String(c.image).trim();
  if (exists) {
    await store.d1(
      'UPDATE courses SET grade = ?, title = ?, subject = ?, term = ?, price = ?, old_price = ?, image = ?, updated_at = ? WHERE id = ?',
      [c.grade, c.title, c.subject, c.term, c.price, c.oldPrice, image, now, c.id]
    );
  } else {
    await store.d1(
      'INSERT INTO courses (id, grade, title, subject, term, price, old_price, sort, created_at, updated_at, image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.grade, c.title, c.subject, c.term, c.price, c.oldPrice, 1000 + Math.floor(now / 1000) % 100000, now, now, image]
    );
  }
  return getCourse(c.id);
}

function parseFiles(raw) {
  try {
    const o = raw ? JSON.parse(raw) : {};
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  } catch (e) { return {}; }
}

async function listVideos(courseId) {
  await ensure();
  const rows = await store.d1('SELECT * FROM videos WHERE course_id = ? ORDER BY sort ASC, created_at ASC', [courseId]);
  return rows.map(r => ({ id: r.id, courseId: r.course_id, title: r.title || '', url: r.url, provider: r.provider || '', createdAt: r.created_at, files: parseFiles(r.files) }));
}

async function addVideoFile(id, kind, url, name) {
  await ensure();
  const rows = await store.d1('SELECT files FROM videos WHERE id = ?', [id]);
  if (!rows.length) return null;
  const files = parseFiles(rows[0].files);
  if (url) files[kind] = { url: url, name: name || '' };
  else delete files[kind];
  await store.d1('UPDATE videos SET files = ? WHERE id = ?', [JSON.stringify(files), id]);
  return files;
}

async function getSetting(k) {
  await ensure();
  const rows = await store.d1('SELECT v FROM settings WHERE k = ?', [k]);
  return rows.length ? String(rows[0].v || '') : '';
}

async function setSetting(k, v) {
  await ensure();
  await store.d1('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', [k, String(v || '')]);
  return true;
}

async function setVideoEncode(id, state, extra) {
  await ensure();
  const rows = await store.d1('SELECT files FROM videos WHERE id = ?', [id]);
  if (!rows.length) return null;
  const files = parseFiles(rows[0].files);
  if (state) {
    const prev = (files.encode && typeof files.encode === 'object') ? files.encode : {};
    const info = Object.assign({}, prev, { state: state, at: Date.now() }, extra || {});
    files.encode = info;
  } else {
    delete files.encode;
  }
  await store.d1('UPDATE videos SET files = ? WHERE id = ?', [JSON.stringify(files), id]);
  return files;
}

async function addVideo(v) {
  await ensure();
  await store.d1(
    'INSERT INTO videos (id, course_id, title, url, provider, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [v.id, v.courseId, v.title || '', v.url, v.provider || '', 0, Date.now()]
  );
  return { id: v.id, courseId: v.courseId, title: v.title || '', url: v.url, provider: v.provider || '' };
}

async function updateVideo(id, f) {
  await ensure();
  const rows = await store.d1('SELECT * FROM videos WHERE id = ?', [id]);
  if (!rows.length) return null;
  const cur = rows[0];
  const title = (f && typeof f.title === 'string') ? f.title : (cur.title || '');
  const url = (f && typeof f.url === 'string' && f.url) ? f.url : cur.url;
  const provider = (f && typeof f.provider === 'string' && f.provider) ? f.provider : (cur.provider || '');
  await store.d1('UPDATE videos SET title = ?, url = ?, provider = ? WHERE id = ?', [title, url, provider, id]);
  return { id: id, courseId: cur.course_id, title: title, url: url, provider: provider, createdAt: cur.created_at, files: parseFiles(cur.files) };
}

async function deleteVideo(id) {
  await ensure();
  await store.d1('DELETE FROM videos WHERE id = ?', [id]);
}

async function deleteCourse(id) {
  await ensure();
  const vids = await store.d1('SELECT id FROM videos WHERE course_id = ?', [id]);
  for (const v of vids) {
    await store.d1('DELETE FROM questions WHERE video_id = ?', [v.id]);
    await store.d1('DELETE FROM attempts WHERE video_id = ?', [v.id]);
  }
  await store.d1('DELETE FROM videos WHERE course_id = ?', [id]);
  await store.d1('DELETE FROM courses WHERE id = ?', [id]);
}

/* ===== الأسئلة والمحاولات ===== */
function parseJson(raw, fallback) {
  try { const v = raw ? JSON.parse(raw) : fallback; return v === null || v === undefined ? fallback : v; }
  catch (e) { return fallback; }
}

async function listQuestions(videoId, section) {
  await ensure();
  const rows = section
    ? await store.d1('SELECT * FROM questions WHERE video_id = ? AND section = ? ORDER BY sort ASC, created_at ASC', [videoId, section])
    : await store.d1('SELECT * FROM questions WHERE video_id = ? ORDER BY section ASC, sort ASC, created_at ASC', [videoId]);
  return rows.map(r => ({
    id: r.id, videoId: r.video_id, section: r.section || 'exam', kind: r.kind, text: r.text,
    choices: parseJson(r.choices, []), answer: r.answer == null ? '' : String(r.answer),
    points: Number(r.points) || 1, sort: Number(r.sort) || 0
  }));
}

async function saveQuestion(q) {
  await ensure();
  const existing = await store.d1('SELECT id, sort FROM questions WHERE id = ?', [q.id]);
  const sort = existing.length ? Number(existing[0].sort) || 0 : (Number(q.sort) || 0);
  await store.d1(
    'INSERT INTO questions (id, video_id, kind, text, choices, answer, points, sort, created_at, section) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, text = excluded.text, choices = excluded.choices, answer = excluded.answer, points = excluded.points, section = excluded.section',
    [q.id, q.videoId, q.kind, q.text, JSON.stringify(q.choices || []), String(q.answer == null ? '' : q.answer), Number(q.points) || 1, sort, Date.now(), q.section === 'homework' ? 'homework' : 'exam']
  );
  return { id: q.id };
}

async function deleteQuestion(id) {
  await ensure();
  await store.d1('DELETE FROM questions WHERE id = ?', [id]);
}

async function reorderQuestions(videoId, ids) {
  await ensure();
  for (let i = 0; i < ids.length; i++) {
    await store.d1('UPDATE questions SET sort = ? WHERE id = ? AND video_id = ?', [i, ids[i], videoId]);
  }
}

async function saveAttempt(a) {
  await ensure();
  await store.d1(
    'INSERT INTO attempts (id, video_id, account_id, kind, answers, score, total, pending, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [a.id, a.videoId, a.accountId, a.kind, JSON.stringify(a.answers || {}), a.score, a.total, a.pending, Date.now()]
  );
  return { id: a.id };
}

async function listAttempts(videoId) {
  await ensure();
  const rows = await store.d1(
    'SELECT a.*, acc.name AS acc_name, acc.phone AS acc_phone FROM attempts a LEFT JOIN accounts acc ON acc.id = a.account_id WHERE a.video_id = ? ORDER BY a.created_at DESC',
    [videoId]
  );
  return rows.map(r => ({
    id: r.id, videoId: r.video_id, accountId: r.account_id, kind: r.kind,
    answers: parseJson(r.answers, {}), score: Number(r.score) || 0, total: Number(r.total) || 0,
    pending: Number(r.pending) || 0, createdAt: r.created_at,
    name: r.acc_name || '', phone: r.acc_phone || ''
  }));
}

async function latestAttempt(videoId, accountId, kind) {
  await ensure();
  const sec = (kind === 'homework' || kind === 'exam') ? kind : '';
  const rows = sec
    ? await store.d1(
      'SELECT * FROM attempts WHERE video_id = ? AND account_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1',
      [videoId, accountId, sec]
    )
    : await store.d1(
      'SELECT * FROM attempts WHERE video_id = ? AND account_id = ? ORDER BY created_at DESC LIMIT 1',
      [videoId, accountId]
    );
  if (!rows.length) return null;
  const r = rows[0];
  return { id: r.id, kind: r.kind, answers: parseJson(r.answers, {}), score: Number(r.score) || 0, total: Number(r.total) || 0, pending: Number(r.pending) || 0, createdAt: r.created_at };
}

module.exports = { ensure, listCourses, getCourse, saveCourse, deleteCourse, listVideos, addVideo, updateVideo, setVideoEncode, getSetting, setSetting, deleteVideo, addVideoFile,
  listQuestions, saveQuestion, deleteQuestion, reorderQuestions, saveAttempt, listAttempts, latestAttempt };
