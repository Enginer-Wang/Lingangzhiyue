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

// ---------- 管理员：学生 / 教师 / 班级 的改与删 ----------
function handleStudentUpdate(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const cur = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'student'").get(id);
  if (!cur) { json(res, 200, { success: false, error: '学生不存在' }); return; }
  const name = String(body.name != null ? body.name : cur.name).trim();
  if (!name) { json(res, 200, { success: false, error: '请填写姓名' }); return; }
  const no = String(body.student_no != null ? body.student_no : (cur.student_no || '')).trim();
  if (no && db.prepare('SELECT id FROM users WHERE student_no = ? AND id <> ?').get(no, id)) { json(res, 200, { success: false, error: '学号已存在' }); return; }
  const classId = Number(body.class_id) || cur.class_id;
  const phone = body.phone != null ? String(body.phone).trim() : cur.phone;
  db.prepare('UPDATE users SET name = ?, student_no = ?, class_id = ?, phone = ? WHERE id = ?').run(name, no || null, classId, phone, id);
  json(res, 200, { success: true });
}

function handleStudentDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const cur = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'student'").get(id);
  if (!cur) { json(res, 200, { success: false, error: '学生不存在' }); return; }
  const subIds = db.prepare('SELECT id FROM submissions WHERE student_id = ?').all(id).map((r) => r.id);
  for (const sid of subIds) db.prepare('DELETE FROM submission_answers WHERE submission_id = ?').run(sid);
  db.prepare('DELETE FROM submissions WHERE student_id = ?').run(id);
  db.prepare('DELETE FROM wrong_questions WHERE student_id = ?').run(id);
  db.prepare('DELETE FROM exam_records WHERE student_id = ?').run(id);
  db.prepare('DELETE FROM reading_records WHERE student_id = ?').run(id);
  db.prepare('DELETE FROM parent_children WHERE student_id = ?').run(id);
  db.prepare('DELETE FROM essay_submissions WHERE student_id = ?').run(id);
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

function handleTeacherUpdate(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const cur = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'teacher'").get(id);
  if (!cur) { json(res, 200, { success: false, error: '教师不存在' }); return; }
  const name = String(body.name != null ? body.name : cur.name).trim();
  if (!name) { json(res, 200, { success: false, error: '请填写姓名' }); return; }
  const subjectId = body.subject_id != null && body.subject_id !== '' ? Number(body.subject_id) : cur.subject_id;
  const phone = body.phone != null ? String(body.phone).trim() : cur.phone;
  db.prepare('UPDATE users SET name = ?, subject_id = ?, phone = ? WHERE id = ?').run(name, subjectId, phone, id);
  json(res, 200, { success: true });
}

function handleTeacherDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const cur = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'teacher'").get(id);
  if (!cur) { json(res, 200, { success: false, error: '教师不存在' }); return; }
  const hw = db.prepare('SELECT COUNT(*) c FROM homework WHERE teacher_id = ?').get(id).c;
  if (hw > 0) { json(res, 200, { success: false, error: '该教师名下还有 ' + hw + ' 份作业，无法删除' }); return; }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

function handleClassUpdate(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const cur = db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
  if (!cur) { json(res, 200, { success: false, error: '班级不存在' }); return; }
  const name = String(body.name != null ? body.name : cur.name).trim();
  if (!name) { json(res, 200, { success: false, error: '请填写班级名称' }); return; }
  const grade = body.grade != null ? String(body.grade).trim() : cur.grade;
  db.prepare('UPDATE classes SET name = ?, grade = ? WHERE id = ?').run(name, grade, id);
  json(res, 200, { success: true });
}

function handleClassDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const cur = db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
  if (!cur) { json(res, 200, { success: false, error: '班级不存在' }); return; }
  const cnt = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student' AND class_id = ?").get(id).c;
  if (cnt > 0) { json(res, 200, { success: false, error: '该班级还有 ' + cnt + ' 名学生，无法删除' }); return; }
  db.prepare('DELETE FROM classes WHERE id = ?').run(id);
  json(res, 200, { success: true });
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

// ---------- 管理员：CSV 学生批量导入 ----------
function handleStudentImport(req, res, body, user) {
  const db = getDB();
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!rows.length) { json(res, 200, { success: false, error: '没有可导入的数据行' }); return; }
  const schoolId = user.school_id || 1;
  const insUser = db.prepare(`INSERT INTO users (uid, username, password_hash, name, role, phone, subject_id, class_id, school_id, student_no, avatar_hue, created_at)
    VALUES (?, ?, ?, ?, 'student', NULL, NULL, ?, ?, ?, ?, ?)`);
  let imported = 0, skipped = 0, n = 0;
  const errors = [];
  for (const r of rows) {
    const name = String((r && r.name) || '').trim();
    const no = String((r && (r.student_no || r.no || r['学号'])) || '').trim();
    const className = String((r && (r.class_name || r.class || r['班级'])) || '').trim();
    if (!name) { skipped++; continue; }
    if (no && db.prepare("SELECT id FROM users WHERE username = ? OR student_no = ?").get(no, no)) { skipped++; continue; }
    let cls = className ? db.prepare('SELECT id FROM classes WHERE name = ?').get(className) : null;
    try {
      if (className && !cls) cls = { id: db.prepare('INSERT INTO classes (school_id, name, grade) VALUES (?, ?, ?)').run(schoolId, className, '').lastInsertRowid };
      const classId = cls ? cls.id : 3;
      insUser.run('S' + uid(''), no || ('stu' + Date.now() + n), hashPassword('123456'), name, classId, schoolId, no || null, (n * 37) % 360, todayStr());
      imported++;
    } catch (e) { skipped++; errors.push(name + ': ' + e.message); }
    n++;
  }
  json(res, 200, { success: true, imported, skipped, errors: errors.slice(0, 5) });
}

// ---------- 管理员：Banner 图（持久化） ----------
function handleBannerSave(req, res, body, user) {
  const db = getDB();
  const title = String(body.title || '').trim();
  if (!title) { json(res, 200, { success: false, error: '请填写 Banner 标题' }); return; }
  const image = String(body.image || '').trim();
  const id = Number(body.id) || 0;
  if (id) {
    const r = db.prepare('UPDATE banners SET title = ?, image = ? WHERE id = ?').run(title, image, id);
    json(res, 200, { success: r.changes > 0, id });
  } else {
    const rid = db.prepare('INSERT INTO banners (title, image, sort, created_at) VALUES (?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM banners), ?)')
      .run(title, image, new Date().toISOString().slice(0, 16).replace('T', ' ')).lastInsertRowid;
    json(res, 200, { success: true, id: rid });
  }
}

function handleBannerDelete(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('DELETE FROM banners WHERE id = ?').run(Number(body.id));
  json(res, 200, { success: r.changes > 0 });
}

// ---------- 教师：答题卡模板（持久化） ----------
function handleTemplateSave(req, res, body, user) {
  const db = getDB();
  const name = String(body.name || '').trim();
  if (!name) { json(res, 200, { success: false, error: '请填写模板名称' }); return; }
  const id = Number(body.id) || 0;
  const desc = String(body.description || '').trim();
  const size = String(body.size || 'A4').trim();
  if (id) {
    db.prepare('UPDATE card_templates SET name = ?, description = ?, size = ? WHERE id = ?').run(name, desc, size, id);
    json(res, 200, { success: true, id });
  } else {
    const rid = db.prepare('INSERT INTO card_templates (name, description, size, color, icon) VALUES (?, ?, ?, ?, ?)')
      .run(name, desc, size, '#667eea', 'fa-table-cells').lastInsertRowid;
    json(res, 200, { success: true, id: rid });
  }
}

function handleTemplateDelete(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('DELETE FROM card_templates WHERE id = ?').run(Number(body.id));
  json(res, 200, { success: r.changes > 0 });
}

// ---------- 教师：协作群加入（持久化） ----------
function handleGroupJoin(req, res, body, user) {
  const db = getDB();
  const key = String(body.key || '').trim().slice(0, 80);
  if (!key) { json(res, 200, { success: false, error: '协作群不存在' }); return; }
  db.prepare('INSERT OR IGNORE INTO group_members (teacher_id, group_key, joined_at) VALUES (?, ?, ?)').run(user.id, key, new Date().toISOString().slice(0, 16).replace('T', ' '));
  json(res, 200, { success: true });
}

function handleGroupLeave(req, res, body, user) {
  const db = getDB();
  db.prepare('DELETE FROM group_members WHERE teacher_id = ? AND group_key = ?').run(user.id, String(body.key || ''));
  json(res, 200, { success: true });
}

module.exports = {
  handleTaskComplete, handleTaskDelete, handleStudentAdd, handleTeacherAdd,
  handleClassAdd, handleParentBind, handleParentPassword, handlePassword,
  handleSubjectAdd, handleSubjectDelete, handleSchoolUpdate, handleSettingsSave,
  handleBannerSave, handleBannerDelete, handleTemplateSave, handleTemplateDelete,
  handleGroupJoin, handleGroupLeave, handleStudentImport,
  handleStudentUpdate, handleStudentDelete, handleTeacherUpdate, handleTeacherDelete,
  handleClassUpdate, handleClassDelete,
};
