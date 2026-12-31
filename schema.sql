-- جداول موقع مستر شفيق عمر على Cloudflare D1
CREATE TABLE IF NOT EXISTS accounts (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  stage         TEXT NOT NULL,
  grade         TEXT NOT NULL,
  phone         TEXT NOT NULL UNIQUE,
  gender        TEXT,
  password_hash TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  last_login    INTEGER
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_phone ON accounts(phone);
CREATE INDEX IF NOT EXISTS idx_accounts_created ON accounts(created_at);

-- كورسات لوحة التحكم (رفع المستوى) — بتتعمل كمان لوحدها من الكود
CREATE TABLE IF NOT EXISTS courses (
  id         TEXT PRIMARY KEY,
  grade      TEXT NOT NULL,
  title      TEXT NOT NULL,
  subject    TEXT,
  term       TEXT,
  price      INTEGER,
  old_price  INTEGER,
  sort       INTEGER,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_courses_grade ON courses(grade);

CREATE TABLE IF NOT EXISTS videos (
  id         TEXT PRIMARY KEY,
  course_id  TEXT NOT NULL,
  title      TEXT,
  url        TEXT NOT NULL,
  provider   TEXT,
  sort       INTEGER,
  created_at INTEGER,
  files      TEXT
);
CREATE INDEX IF NOT EXISTS idx_videos_course ON videos(course_id);
