'use strict';
// ---------- 通用 CRUD：让每个按钮都有真实后端 ----------
const { getDB } = require('./db');
const { json, hashPassword, uid, todayStr } = require('./util');

// 完成任务
function handleTaskComplete(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('UPDATE tasks SET status = ? WHERE id = ? AND teacher_id = ?').run('done', Number(body.id), user.id);
  json(res, 200, { success: r.changes > 0 });
}

// 删除任务
function handleTaskDelete(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('DELETE FROM tasks WHERE id = ? AND teacher_id = ?').run(Number(body.id), user.id);
  json(res, 200, { success: r.changes > 0 });
}

// 管理员：新增学生
function handleStudentAdd(req, res, body, user) {
  const db = getDB();
  const name = (body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写姓名' }); return; }
  const no = (body.student_no || '').trim() || ('S' + Date.now().toString().slice(-6));
  const exist = db.prepare('SELECT id FROM users WHERE student_no = ?').get(no);
  if (exist) { json(res, 200, { success: false, error: '学号已存在' }); return; }
  const username = 'stu' + Date.now().toString().slice(-6);
  const r = db.prepare(`INSERT INTO users (uid, username, password_hash, name, role, phone, class_id, school_id, student_no, avatar_hue, created_at)
    VALUES (?, ?, ?, ?, 'student', ?, ?, ?, ?, ?, ?)`).run(
    'S' + uid(''), username, hashPassword('123456'), name, body.phone || null, Number(body.class_id) || null, user.school_id || 1, no, (Math.random() * 360) | 0, todayStr());
  json(res, 200, { success: true, id: r.lastInsertRowid });
}

// 管理员：新增教师
function handleTeacherAdd(req, res, body, user) {
  const db = getDB();
  const name = (body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写姓名' }); return; }
  const username = 'tch' + Date.now().toString().slice(-6);
  const r = db.prepare(`INSERT INTO users (uid, username, password_hash, name, role, phone, subject_id, school_id, avatar_hue, created_at)
    VALUES (?, ?, ?, ?, 'teacher', ?, ?, ?, ?, ?)`).run(
    'T' + uid(''), username, hashPassword('123456'), name, body.phone || null, Number(body.subject_id) || null, user.school_id || 1, (Math.random() * 360) | 0, todayStr());
  json(res, 200, { success: true, id: r.lastInsertRowid });
}

// 管理员：新增班级
function handleClassAdd(req, res, body, user) {
  const db = getDB();
  const name = (body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写班级名称' }); return; }
  const r = db.prepare('INSERT INTO classes (school_id, name, grade) VALUES (?, ?, ?)').run(user.school_id || 1, name, body.grade || null);
  json(res, 200, { success: true, id: r.lastInsertRowid });
}

// 家长：绑定孩子
function handleParentBind(req, res, body, user) {
  const db = getDB();
  const no = (body.student_no || '').trim();
  const name = (body.name || '').trim();
  if (!no || !name) { json(res, 200, { success: false, error: '请填写学号与姓名' }); return; }
  const child = db.prepare("SELECT * FROM users WHERE role = 'student' AND student_no = ? AND name = ?").get(no, name);
  if (!child) { json(res, 200, { success: false, error: '未找到匹配的学生，请核对学号与姓名' }); return; }
  const exist = db.prepare('SELECT id FROM parent_children WHERE parent_id = ? AND student_id = ?').get(user.id, child.id);
  if (exist) { json(res, 200, { success: false, error: '该孩子已绑定' }); return; }
  db.prepare('INSERT INTO parent_children (parent_id, student_id) VALUES (?, ?)').run(user.id, child.id);
  json(res, 200, { success: true, name: child.name });
}

// 家长：修改密码
function handleParentPassword(req, res, body, user) {
  const db = getDB();
  const oldPw = body.old_password || '';
  const newPw = body.new_password || '';
  if (!newPw || newPw.length < 6) { json(res, 200, { success: false, error: '新密码至少 6 位' }); return; }
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  if (u.password_hash !== hashPassword(oldPw)) { json(res, 200, { success: false, error: '原密码错误' }); return; }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPw), user.id);
  json(res, 200, { success: true });
}

// 通用：修改当前登录用户密码
function handlePassword(req, res, body, user) {
  const db = getDB();
  const oldPw = body.old_password || '';
  const newPw = body.new_password || '';
  if (!newPw || newPw.length < 6) { json(res, 200, { success: false, error: '新密码至少 6 位' }); return; }
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  // 若提供原密码则校验（首次设置可为空）
  if (oldPw && u.password_hash !== hashPassword(oldPw)) { json(res, 200, { success: false, error: '原密码错误' }); return; }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPw), user.id);
  json(res, 200, { success: true });
}

// 管理员：新增学科
function handleSubjectAdd(req, res, body, user) {
  const db = getDB();
  const name = (body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写学科名称' }); return; }
  const exist = db.prepare('SELECT id FROM subjects WHERE name = ?').get(name);
  if (exist) { json(res, 200, { success: false, error: '该学科已存在' }); return; }
  const r = db.prepare('INSERT INTO subjects (name, color) VALUES (?, ?)').run(name, body.color || '#6e6e73');
  json(res, 200, { success: true, id: r.lastInsertRowid });
}

// 管理员：删除学科
function handleSubjectDelete(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('DELETE FROM subjects WHERE id = ?').run(Number(body.id));
  json(res, 200, { success: r.changes > 0 });
}

// 管理员：更新学校信息
function handleSchoolUpdate(req, res, body, user) {
  const db = getDB();
  const name = (body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写学校名称' }); return; }
  db.prepare('UPDATE schools SET name = ?, code = ? WHERE id = ?').run(name, body.code || '', user.school_id || 1);
  json(res, 200, { success: true });
}

// 管理员：保存系统设置
function handleSettingsSave(req, res, body, user) {
  const db = getDB();
  const ins = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const k of ['term', 'allow_register', 'notice']) {
    if (body[k] != null) ins.run(k, String(body[k]));
  }
  json(res, 200, { success: true });
}

module.exports = {
  handleTaskComplete, handleTaskDelete, handleStudentAdd, handleTeacherAdd,
  handleClassAdd, handleParentBind, handleParentPassword, handlePassword,
  handleSubjectAdd, handleSubjectDelete, handleSchoolUpdate, handleSettingsSave,
};
