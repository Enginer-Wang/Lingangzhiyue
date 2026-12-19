'use strict';
// ---------- 会话：登录持久化 + 过期机制 ----------
// 默认：24 小时未调用任何操作才过期（每次操作滑动续期）；勾选「30 天自动登录」：30 天无操作才过期。
// 只有用户主动 /logout 才会立即失效。
const { getDB } = require('./db');
const { randomId } = require('./util');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const TTL_IDLE = 24 * HOUR;       // 未勾选 remember：24h 无操作过期
const TTL_REMEMBER = 30 * DAY;    // 勾选 remember：30 天无操作过期

let tableReady = false;
function ensureTable() {
  if (tableReady) return;
  const db = getDB();
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );`);
  // 增量列（已有库自动补列）
  try {
    const cols = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
    if (!cols.includes('remember')) db.exec('ALTER TABLE sessions ADD COLUMN remember INTEGER DEFAULT 0');
    if (!cols.includes('last_used_at')) db.exec('ALTER TABLE sessions ADD COLUMN last_used_at INTEGER');
  } catch (e) { console.error('[session] migrate:', e.message); }
  tableReady = true;
}

function ttlOf(remember) { return remember ? TTL_REMEMBER : TTL_IDLE; }

function createSession(userId, remember = false) {
  ensureTable();
  const db = getDB();
  const token = randomId(32);
  const now = Date.now();
  const ttl = ttlOf(remember);
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at, remember, last_used_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(token, userId, now, now + ttl, remember ? 1 : 0, now);
  return { token, maxAge: ttl, remember: !!remember };
}

function getUser(req) {
  const { parseCookies } = require('./util');
  const cookies = parseCookies(req);
  const token = cookies['sv_session'];
  if (!token) return null;
  ensureTable();
  const db = getDB();
  const row = db.prepare('SELECT user_id, expires_at, remember FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at < now) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user) return null;

  // 滑动续期：每次有操作就把过期时间顺延（remember → 30 天；否则 → 24 小时无操作才过期）
  const remember = !!row.remember;
  const ttl = ttlOf(remember);
  db.prepare('UPDATE sessions SET expires_at = ?, last_used_at = ? WHERE token = ?').run(now + ttl, now, token);
  // 交给 handle() 用 Set-Cookie 刷新浏览器的 Max-Age（否则浏览器 Cookie 仍按旧期限过期）
  req._svCookie = `sv_session=${token}; Path=/; HttpOnly; Max-Age=${Math.floor(ttl / 1000)}; SameSite=Lax`;
  req._svRemember = remember;
  return user;
}

function destroySession(req) {
  const { parseCookies } = require('./util');
  const cookies = parseCookies(req);
  const token = cookies['sv_session'];
  if (!token) return;
  ensureTable();
  getDB().prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function requireUser(req, res, role = null) {
  const user = getUser(req);
  if (!user) return null;
  if (role && user.role !== role) return null;
  return user;
}

module.exports = { createSession, getUser, destroySession, requireUser, ttlOf, TTL_IDLE, TTL_REMEMBER };
