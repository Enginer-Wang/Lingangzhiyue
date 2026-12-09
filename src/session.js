'use strict';
const { getDB } = require('./db');
const { randomId } = require('./util');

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
  tableReady = true;
}

function createSession(userId, remember = false) {
  ensureTable();
  const db = getDB();
  const token = randomId(32);
  const now = Date.now();
  const ttl = remember ? 30 * 24 * 3600 * 1000 : 7 * 24 * 3600 * 1000;
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, now, now + ttl);
  return { token, maxAge: ttl };
}

function getUser(req) {
  const { parseCookies } = require('./util');
  const cookies = parseCookies(req);
  const token = cookies['sv_session'];
  if (!token) return null;
  ensureTable();
  const db = getDB();
  const row = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token = ?').get(token);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  return user || null;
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

module.exports = { createSession, getUser, destroySession, requireUser };
