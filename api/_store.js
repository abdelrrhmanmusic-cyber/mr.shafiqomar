/**
 * طبقة البيانات: Cloudflare D1 عن طريق الـ REST API.
 * للاختبار المحلي بس: DB_DRIVER=memory بيستخدم مخزن في الذاكرة.
 */
const crypto = require('crypto');

function cfg() {
  return {
    account: process.env.CF_ACCOUNT_ID || '',
    db: process.env.CF_D1_ID || '',
    token: process.env.CF_API_TOKEN || ''
  };
}
function isConfigured() {
  if (process.env.DB_DRIVER === 'memory') return true;
  const c = cfg();
  return Boolean(c.account && c.db && c.token);
}

async function d1(sql, params) {
  const c = cfg();
  const url = 'https://api.cloudflare.com/client/v4/accounts/' + c.account + '/d1/database/' + c.db + '/query';
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql, params: params || [] })
  });
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.success === false) {
    const err = new Error('d1_error');
    err.status = res.status;
    err.detail = data && data.errors ? data.errors : null;
    throw err;
  }
  const first = Array.isArray(data.result) ? data.result[0] : data.result;
  return (first && first.results) || [];
}

/* ===== المخزن في الذاكرة (اختبار محلي) ===== */
const mem = new Map();

/* ===== الواجهة ===== */
async function findByPhone(phone) {
  if (process.env.DB_DRIVER === 'memory') {
    for (const row of mem.values()) if (row.phone === phone) return row;
    return null;
  }
  const rows = await d1('SELECT * FROM accounts WHERE phone = ? LIMIT 1', [phone]);
  return rows[0] || null;
}

async function insertAccount(acc) {
  if (process.env.DB_DRIVER === 'memory') {
    mem.set(acc.id, { ...acc });
    return acc;
  }
  await d1(
    'INSERT INTO accounts (id, name, stage, grade, phone, gender, password_hash, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [acc.id, acc.name, acc.stage, acc.grade, acc.phone, acc.gender || null, acc.password_hash, acc.created_at, acc.last_login || null]
  );
  return acc;
}

async function markLogin(id, ts) {
  if (process.env.DB_DRIVER === 'memory') {
    const row = mem.get(id); if (row) row.last_login = ts;
    return;
  }
  await d1('UPDATE accounts SET last_login = ? WHERE id = ?', [ts, id]);
}

async function listAccounts(limit) {
  const max = Math.min(Math.max(+limit || 500, 1), 1000);
  if (process.env.DB_DRIVER === 'memory') {
    return [...mem.values()]
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, max)
      .map(({ id, name, stage, grade, phone, gender, created_at, last_login }) => ({ id, name, stage, grade, phone, gender, created_at, last_login }));
  }
  return d1(
    'SELECT id, name, stage, grade, phone, gender, created_at, last_login FROM accounts ORDER BY created_at DESC LIMIT ?',
    [max]
  );
}

async function countAccounts() {
  if (process.env.DB_DRIVER === 'memory') return mem.size;
  const rows = await d1('SELECT COUNT(*) AS n FROM accounts', []);
  return rows[0] ? Number(rows[0].n) : 0;
}


async function findById(id) {
  if (!id) return null;
  if (process.env.DB_DRIVER === 'memory') return mem.get(id) || null;
  const rows = await d1('SELECT * FROM accounts WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

async function updateName(id, name) {
  if (process.env.DB_DRIVER === 'memory') {
    const row = mem.get(id); if (row) row.name = name;
    return;
  }
  await d1('UPDATE accounts SET name = ? WHERE id = ?', [name, id]);
}

async function updatePasswordHash(id, hash) {
  if (process.env.DB_DRIVER === 'memory') {
    const row = mem.get(id); if (row) row.password_hash = hash;
    return;
  }
  await d1('UPDATE accounts SET password_hash = ? WHERE id = ?', [hash, id]);
}

async function updatePhone(id, phone) {
  if (process.env.DB_DRIVER === 'memory') {
    const row = mem.get(id); if (row) row.phone = phone;
    return;
  }
  await d1('UPDATE accounts SET phone = ? WHERE id = ?', [phone, id]);
}

async function deleteAccount(id) {
  return d1('DELETE FROM accounts WHERE id = ?', [id]);
}

module.exports = { isConfigured, findByPhone, findById, updateName, updatePhone, updatePasswordHash, insertAccount, markLogin, listAccounts, countAccounts, deleteAccount, d1 };
