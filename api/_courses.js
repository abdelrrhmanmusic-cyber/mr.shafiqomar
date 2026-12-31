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
    updated_at INTEGER
  )`, []);
  await store.d1('CREATE INDEX IF NOT EXISTS idx_courses_grade ON courses(grade)', []);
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
    price: Number(r.price) || 0, oldPrice: Number(r.old_price) || 0, sort: Number(r.sort) || 0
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
  if (exists) {
    await store.d1(
      'UPDATE courses SET grade = ?, title = ?, subject = ?, term = ?, price = ?, old_price = ?, updated_at = ? WHERE id = ?',
      [c.grade, c.title, c.subject, c.term, c.price, c.oldPrice, now, c.id]
    );
  } else {
    await store.d1(
      'INSERT INTO courses (id, grade, title, subject, term, price, old_price, sort, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.grade, c.title, c.subject, c.term, c.price, c.oldPrice, 1000 + Math.floor(now / 1000) % 100000, now, now]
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

async function addVideo(v) {
  await ensure();
  await store.d1(
    'INSERT INTO videos (id, course_id, title, url, provider, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [v.id, v.courseId, v.title || '', v.url, v.provider || '', 0, Date.now()]
  );
  return { id: v.id, courseId: v.courseId, title: v.title || '', url: v.url, provider: v.provider || '' };
}

async function deleteVideo(id) {
  await ensure();
  await store.d1('DELETE FROM videos WHERE id = ?', [id]);
}

module.exports = { ensure, listCourses, getCourse, saveCourse, listVideos, addVideo, deleteVideo, addVideoFile };
