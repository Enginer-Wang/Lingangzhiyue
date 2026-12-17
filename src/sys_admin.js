'use strict';
// ---------- 系统管理员：学校 / 学校管理员 / 学校费用余额 管理 ----------
const { getDB } = require('./db');
const { json, hashPassword, uid, todayStr } = require('./util');

// ---------- 学校 ----------
function handleSchoolSave(req, res, body) {
  const db = getDB();
  const id = Number(body.id) || 0;
  const name = String(body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写学校名称' }); return; }
  const code = String(body.code || '').trim();
  const contact = String(body.contact || '').trim();
  const status = body.status === 'suspended' ? 'suspended' : 'active';
  const balanceNum = body.balance != null && body.balance !== '' ? Number(body.balance) : null;

  if (code && db.prepare('SELECT id FROM schools WHERE code = ? AND id <> ?').get(code, id)) {
    json(res, 200, { success: false, error: '学校代码已存在' }); return;
  }
  if (id) {
    const cur = db.prepare('SELECT * FROM schools WHERE id = ?').get(id);
    if (!cur) { json(res, 200, { success: false, error: '学校不存在' }); return; }
    db.prepare('UPDATE schools SET name = ?, code = ?, contact = ?, status = ?, balance = ? WHERE id = ?')
      .run(name, code, contact, status, balanceNum == null ? (cur.balance == null ? 1000 : cur.balance) : balanceNum, id);
    json(res, 200, { success: true, id });
  } else {
    const rid = db.prepare('INSERT INTO schools (name, code, contact, status, balance) VALUES (?, ?, ?, ?, ?)')
      .run(name, code, contact, status, balanceNum == null ? 1000 : balanceNum).lastInsertRowid;
    json(res, 200, { success: true, id: rid });
  }
}

function handleSchoolDelete(req, res, body) {
  const db = getDB();
  const id = Number(body.id) || 0;
  const cur = db.prepare('SELECT * FROM schools WHERE id = ?').get(id);
  if (!cur) { json(res, 200, { success: false, error: '学校不存在' }); return; }
  const users = db.prepare('SELECT COUNT(*) c FROM users WHERE school_id = ?').get(id).c;
  if (users > 0) { json(res, 200, { success: false, error: '该学校还有 ' + users + ' 名用户，无法删除' }); return; }
  db.prepare('DELETE FROM schools WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

// 调整某学校费用余额：amount 正数为充值，负数为扣减
function handleSchoolBalance(req, res, body) {
  const db = getDB();
  const id = Number(body.id) || 0;
  const cur = db.prepare('SELECT * FROM schools WHERE id = ?').get(id);
  if (!cur) { json(res, 200, { success: false, error: '学校不存在' }); return; }
  let amount;
  if (body.amount != null && body.amount !== '') amount = Number(body.amount);
  else if (body.balance != null && body.balance !== '') amount = Number(body.balance) - (cur.balance || 0);
  else { json(res, 200, { success: false, error: '请输入金额' }); return; }
  if (!Number.isFinite(amount)) { json(res, 200, { success: false, error: '金额格式不正确' }); return; }
  const newBalance = Math.max(0, Math.round(((cur.balance || 0) + amount) * 100) / 100);
  db.prepare('UPDATE schools SET balance = ? WHERE id = ?').run(newBalance, id);
  json(res, 200, { success: true, balance: newBalance, amount });
}

// ---------- 学校管理员 ----------
function handleSchoolAdminSave(req, res, body) {
  const db = getDB();
  const id = Number(body.id) || 0;
  const name = String(body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写管理员姓名' }); return; }
  const username = String(body.username || '').trim();
  const phone = String(body.phone || '').trim();
  const schoolId = Number(body.school_id) || 1;
  const password = String(body.password || '').trim();

  if (id) {
    const cur = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'admin'").get(id);
    if (!cur) { json(res, 200, { success: false, error: '学校管理员不存在' }); return; }
    if (username && db.prepare('SELECT id FROM users WHERE username = ? AND id <> ?').get(username, id)) {
      json(res, 200, { success: false, error: '用户名已存在' }); return;
    }
    db.prepare('UPDATE users SET name = ?, username = ?, phone = ?, school_id = ? WHERE id = ?')
      .run(name, username || cur.username, phone, schoolId, id);
    if (password) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
    json(res, 200, { success: true, id });
  } else {
    const uname = username || ('admin' + Date.now().toString().slice(-6));
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(uname)) { json(res, 200, { success: false, error: '用户名已存在' }); return; }
    const rid = db.prepare(`INSERT INTO users (uid, username, password_hash, name, role, phone, school_id, avatar_hue, created_at)
      VALUES (?, ?, ?, ?, 'admin', ?, ?, ?, ?)`)
      .run('A' + uid(''), uname, hashPassword(password || '123456'), name, phone, schoolId, (Math.random() * 360) | 0, todayStr()).lastInsertRowid;
    json(res, 200, { success: true, id: rid });
  }
}

function handleSchoolAdminDelete(req, res, body) {
  const db = getDB();
  const id = Number(body.id) || 0;
  const cur = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'admin'").get(id);
  if (!cur) { json(res, 200, { success: false, error: '学校管理员不存在' }); return; }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

// 重置任意用户密码为 123456
function handleResetPassword(req, res, body) {
  const db = getDB();
  const id = Number(body.id) || 0;
  const cur = db.prepare('SELECT id, username FROM users WHERE id = ?').get(id);
  if (!cur) { json(res, 200, { success: false, error: '用户不存在' }); return; }
  if (cur.username === 'system') { json(res, 200, { success: false, error: '系统管理员密码请到个人中心修改' }); return; }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword('123456'), id);
  json(res, 200, { success: true, password: '123456' });
}

module.exports = { handleSchoolSave, handleSchoolDelete, handleSchoolBalance, handleSchoolAdminSave, handleSchoolAdminDelete, handleResetPassword };
