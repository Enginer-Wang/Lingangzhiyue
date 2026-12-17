'use strict';
// ---------- 教师工作台日程（日历） ----------
const { getDB } = require('./db');
const { json, todayStr } = require('./util');

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function handleCreate(req, res, body, user) {
  const db = getDB();
  const date = String(body.date || '').trim();
  const title = String(body.title || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { json(res, 200, { success: false, error: '日期格式不正确' }); return; }
  if (!title) { json(res, 200, { success: false, error: '请填写日程内容' }); return; }
  const time = String(body.time || '').trim().slice(0, 5);
  const note = String(body.note || '').trim().slice(0, 300);
  const id = db.prepare('INSERT INTO schedules (teacher_id, date, time, title, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(user.id, date, time, title.slice(0, 120), note, nowStr()).lastInsertRowid;
  json(res, 200, { success: true, id });
}

function handleDelete(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('DELETE FROM schedules WHERE id = ? AND teacher_id = ?').run(Number(body.id), user.id);
  json(res, 200, { success: r.changes > 0 });
}

function listMonth(user, ym) {
  return getDB().prepare('SELECT * FROM schedules WHERE teacher_id = ? AND date LIKE ? ORDER BY date, time')
    .all(user.id, ym + '%');
}

function listDate(user, date) {
  return getDB().prepare('SELECT * FROM schedules WHERE teacher_id = ? AND date = ? ORDER BY time').all(user.id, date);
}

function todayStrLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

module.exports = { handleCreate, handleDelete, listMonth, listDate, todayStrLocal };
