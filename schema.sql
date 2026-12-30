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
