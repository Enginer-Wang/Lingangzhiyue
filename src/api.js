'use strict';
// ---------- 认证 / 验证码 / 短信 / 扫码 API ----------
const { getDB } = require('./db');
const { hashPassword, randomId, json, redirect, todayStr } = require('./util');
const { createSession } = require('./session');
const { gradeObjective, gradeShort, gradeEssay } = require('./ai');

// 内存态：滑块验证 token、短信验证码、二维码登录态
const captchaStore = new Map();
const smsStore = new Map();
const qrStore = new Map();

function roleDashboard(role) {
  switch (role) {
    case 'student': return '/parent/home';
    case 'parent': return '/parent/home';
    case 'admin': return '/school_admin/dashboard';
    case 'sysadmin': return '/sys_admin/dashboard';
    default: return '/teacher/dashboard';
  }
}

function setSessionCookie(res, token, maxAge) {
  const secure = '';
  res.setHeader('Set-Cookie', `sv_session=${token}; Path=/; HttpOnly; Max-Age=${Math.floor(maxAge / 1000)}${secure}; SameSite=Lax`);
}

// POST /login 处理
async function handleLogin(req, res, body) {
  const db = getDB();
  const isSms = body.login_type === 'sms';

  let user = null;
  if (isSms) {
    const phone = (body.phone || '').trim();
    const code = (body.sms_code || '').trim();
    if (!phone || !code) { redirect(res, '/login?err=' + encodeURIComponent('请填写手机号和验证码')); return; }
    const saved = smsStore.get(phone);
    if (!saved || saved.code !== code || saved.expires < Date.now()) {
      redirect(res, '/login?err=' + encodeURIComponent('验证码错误或已过期')); return;
    }
    smsStore.delete(phone);
    user = db.prepare('SELECT * FROM users WHERE phone = ? AND role IN (\'teacher\',\'admin\',\'student\',\'parent\') LIMIT 1').get(phone);
  } else {
    const username = (body.username || '').trim();
    const password = (body.password || '').trim();
    if (!username || !password) { redirect(res, '/login?err=' + encodeURIComponent('请输入用户名和密码')); return; }
    const ph = hashPassword(password);
    user = db.prepare(`SELECT * FROM users WHERE (username = ? OR phone = ? OR uid = ?) AND password_hash = ?`)
      .get(username, username, username, ph);
  }

  if (!user) {
    redirect(res, '/login?err=' + encodeURIComponent('用户名或密码错误')); return;
  }
  if (user.role === 'student') {
    redirect(res, '/login?err=' + encodeURIComponent('学生端已合并至家长端，请使用家长账号登录查看学习情况')); return;
  }
  const remember = body.remember === '1' || body.remember === 'on';
  const sess = createSession(user.id, remember);
  setSessionCookie(res, sess.token, sess.maxAge);
  redirect(res, roleDashboard(user.role));
}

// 发送短信验证码
function handleSendSms(req, res, body) {
  const phone = (body.phone || '').trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) { json(res, 200, { success: false, error: '请输入正确的手机号码' }); return; }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  smsStore.set(phone, { code, expires: Date.now() + 5 * 60 * 1000 });
  json(res, 200, { success: true, message: '验证码已发送' });
}

// 滑块验证
function handleSliderCaptcha(req, res, url, body) {
  const action = url.searchParams.get('action');
  if (action === 'get') {
    const token = randomId(16);
    const correctX = 25 + Math.floor(Math.random() * 205); // 25..229
    captchaStore.set(token, { correctX, expires: Date.now() + 5 * 60 * 1000 });
    json(res, 200, {
      success: true, token,
      canvas_w: 300, canvas_h: 120, piece_w: 46,
      bg: '/images/features/1.jpg',
      correct_x: correctX,
    });
  } else if (action === 'verify') {
    const token = body.token;
    const x = Number(body.x);
    const rec = captchaStore.get(token);
    if (!rec || rec.expires < Date.now()) { json(res, 200, { success: false, error: '验证已过期，请刷新' }); return; }
    if (Math.abs(x - rec.correctX) <= 5) {
      captchaStore.delete(token);
      json(res, 200, { success: true });
    } else {
      json(res, 200, { success: false, error: '滑块位置未对齐，请重试' });
    }
  } else {
    json(res, 200, { success: false, error: '未知操作' });
  }
}

// 扫码登录：生成本地演示二维码（指向本地确认页）
function handleQrcodeGenerate(req, res) {
  const id = randomId(12);
  qrStore.set(id, { status: 'pending', createdAt: Date.now() });
  json(res, 200, {
    success: true,
    qrcode_id: id,
    qrcode_url: 'http://127.0.0.1:8787/qr_confirm?qrcode_id=' + id,
    expire_in: 300,
  });
}

function handleQrcodeStatus(req, res, url) {
  const id = url.searchParams.get('qrcode_id');
  const rec = qrStore.get(id);
  if (!rec) { json(res, 200, { success: false, status: 'expired' }); return; }
  if (Date.now() - rec.createdAt > 300000) { json(res, 200, { success: true, status: 'expired' }); return; }
  json(res, 200, { success: true, status: rec.status, login_token: rec.login_token });
}

function handleQrcodeDoLogin(req, res, body) {
  const rec = qrStore.get(body.token);
  if (!rec || rec.status !== 'confirmed') { json(res, 200, { success: false, error: '请先在手机端确认登录' }); return; }
  const user = require('./db').getDB().prepare('SELECT * FROM users WHERE id = ?').get(rec.userId);
  if (!user) { json(res, 200, { success: false, error: '用户不存在' }); return; }
  const sess = createSession(user.id, false);
  setSessionCookie(res, sess.token, sess.maxAge);
  qrStore.delete(body.token);
  json(res, 200, { success: true, redirect: roleDashboard(user.role) });
}

// 二维码确认页（模拟手机扫码后的确认界面）
function qrConfirmPage(qrcodeId) {
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>确认登录 - 临港慧批</title>
<link href="/assets/libs/bootstrap.min.css" rel="stylesheet">
<link href="/assets/icons/fontawesome/css/all.min.css" rel="stylesheet">
<link href="/assets/css/app.css" rel="stylesheet">
<style>body{background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh;}</style>
</head><body>
<div class="card" style="width:340px;text-align:center;padding:32px;">
  <div style="font-size:2.6rem;color:var(--primary);margin-bottom:12px;"><i class="fas fa-mobile-screen-button"></i></div>
  <h5 style="font-weight:800;">确认登录电脑端</h5>
  <p style="color:var(--text-sub);font-size:0.86rem;margin:8px 0 22px;">扫码登录临港慧批，请选择登录账号</p>
  <button class="btn btn-primary" style="width:100%;justify-content:center;" onclick="confirmLogin()">确认登录</button>
  <a href="/login" style="display:inline-block;margin-top:14px;color:var(--text-sub);font-size:0.84rem;">取消</a>
</div>
<script>
function confirmLogin(){
  fetch('/api/qrcode/confirm', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({qrcode_id:'${qrcodeId}'})})
    .then(r=>r.json()).then(d=>{
      if(d.success){ document.body.innerHTML='<div style="text-align:center;color:var(--green);font-size:1.1rem;"><i class="fas fa-circle-check" style="font-size:2.4rem;"></i><p>登录成功，请回到电脑查看</p></div>'; }
      else { alert('确认失败'); }
    });
}
</script>
</body></html>`;
}

function handleQrcodeConfirm(req, res, body) {
  const id = body.qrcode_id;
  const rec = qrStore.get(id);
  if (!rec) { json(res, 200, { success: false }); return; }
  // 演示：默认登录教师账号
  const user = getDB().prepare("SELECT * FROM users WHERE role = 'teacher' LIMIT 1").get();
  rec.status = 'confirmed';
  rec.login_token = randomId(16);
  rec.userId = user.id;
  json(res, 200, { success: true });
}

// 在线作业提交 + AI 自动批改（学生端已并入家长端：家长可为绑定的孩子提交）
function handleHomeworkSubmit(req, res, body, user) {
  const db = getDB();
  let studentId = user.id;
  if (user.role === 'parent') {
    const ch = db.prepare('SELECT student_id FROM parent_children WHERE parent_id = ? ORDER BY id LIMIT 1').get(user.id);
    if (!ch) { json(res, 200, { success: false, error: '尚未绑定孩子，无法提交作业' }); return; }
    studentId = ch.student_id;
  }
  const homework = db.prepare('SELECT * FROM homework WHERE id = ?').get(body.homework_id);
  if (!homework) { json(res, 200, { success: false, error: '作业不存在' }); return; }
  const existing = db.prepare('SELECT id FROM submissions WHERE homework_id = ? AND student_id = ?')
    .get(body.homework_id, studentId);
  if (existing) { json(res, 200, { success: false, error: '已提交过该作业' }); return; }

  const questions = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(body.homework_id);
  if (!questions.length) { json(res, 200, { success: false, error: '该作业暂无题目' }); return; }

  const answerMap = {};
  for (const a of (body.answers || [])) answerMap[a.question_id] = a.answer;

  const insSub = db.prepare('INSERT INTO submissions (homework_id, student_id, status, score, submitted_at) VALUES (?, ?, ?, ?, ?)');
  const insAns = db.prepare('INSERT INTO submission_answers (submission_id, question_id, answer, correct, score) VALUES (?, ?, ?, ?, ?)');
  const insWrong = db.prepare('INSERT INTO wrong_questions (student_id, question_id, subject_id, source, created_at) VALUES (?, ?, ?, ?, ?)');
  const now = todayStr() + ' ' + new Date().toTimeString().slice(0, 8);

  const subId = insSub.run(body.homework_id, studentId, 'graded', 0, now).lastInsertRowid;
  let totalScore = 0;
  const results = [];
  for (const q of questions) {
    const ua = answerMap[q.id] != null ? String(answerMap[q.id]) : '';
    const r = q.type === 'short' ? gradeShort(q, ua) : gradeObjective(q, ua);
    insAns.run(subId, q.id, ua, r.correct, r.score);
    totalScore += r.score;
    if (!r.correct) insWrong.run(studentId, q.id, homework.subject_id, homework.title, todayStr());
    results.push({ question_id: q.id, type: q.type, correct: r.correct, score: r.score, answer: q.answer });
  }
  const total = questions.reduce((s, q) => s + q.score, 0);
  db.prepare('UPDATE submissions SET score = ? WHERE id = ?').run(totalScore, subId);
  json(res, 200, { success: true, score: totalScore, total, results });
}

// 教师发布在线作业
function handleHomeworkCreate(req, res, body, user) {
  const db = getDB();
  const title = (body.title || '').trim();
  if (!title) { json(res, 200, { success: false, error: '请填写作业标题' }); return; }
  const questions = Array.isArray(body.questions)
    ? body.questions.filter((q) => q && q.content && String(q.content).trim())
    : [];
  const total = questions.reduce((s, q) => s + (Number(q.score) || 5), 0) || Number(body.total_score) || 100;
  const deadline = body.deadline || (todayStr() + 'T23:00:00');
  const paperImage = (typeof body.paper_image === 'string' && body.paper_image.startsWith('/images/')) ? body.paper_image : null;
  const answerImage = (typeof body.answer_image === 'string' && body.answer_image.startsWith('/images/')) ? body.answer_image : null;
  const kind = String(body.kind || '').trim().slice(0, 40) || null;
  const insHw = db.prepare(`INSERT INTO homework (teacher_id, subject_id, class_id, title, deadline, total_score, type, status, created_at, paper_image, kind, answer_image)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const hwId = insHw.run(
    user.id, Number(body.subject_id) || 2, Number(body.class_id) || 3, title, deadline,
    total, body.mode === 'photo' ? 'photo' : 'online', 'published', todayStr(), paperImage, kind, answerImage,
  ).lastInsertRowid;
  const insQ = db.prepare(`INSERT INTO questions (homework_id, idx, type, content, options, answer, score, analysis, solution)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  questions.forEach((q, i) => {
    let type = ['choice', 'judge', 'fill', 'short'].includes(q.type) ? q.type : 'short';
    let options = q.options || null;
    if (Array.isArray(options)) options = options.length ? JSON.stringify(options) : null;
    if ((type === 'choice' || type === 'judge') && !options) {
      options = type === 'judge' ? JSON.stringify(['正确', '错误']) : null;
    }
    const analysis = String(q.analysis || '');
    insQ.run(hwId, i + 1, type, String(q.content).trim(), options, String(q.answer || '').trim(), Number(q.score) || 5, analysis, analysis);
  });
  json(res, 200, { success: true, id: hwId, total, questionCount: questions.length });
}

// 教师布置作文
function handleEssayCreate(req, res, body, user) {
  const db = getDB();
  const title = (body.title || '').trim();
  if (!title) { json(res, 200, { success: false, error: '请填写作文题目' }); return; }
  const ins = db.prepare('INSERT INTO essays (teacher_id, title, class_id, subject_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const id = ins.run(user.id, title, Number(body.class_id) || 3, Number(body.subject_id) || 1, 'pending', todayStr()).lastInsertRowid;
  json(res, 200, { success: true, id });
}

// 教师新建批改任务
function handleTaskCreate(req, res, body, user) {
  const db = getDB();
  const title = (body.title || '').trim();
  if (!title) { json(res, 200, { success: false, error: '请填写任务名称' }); return; }
  const classId = Number(body.class_id) || 3;
  const total = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student' AND class_id = ?").get(classId).c;
  const ins = db.prepare('INSERT INTO tasks (teacher_id, title, subject_id, class_id, type, status, total, graded, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const id = ins.run(user.id, title, Number(body.subject_id) || 2, classId, body.type || 'ai', 'pending', total, 0, todayStr()).lastInsertRowid;
  json(res, 200, { success: true, id });
}

// 管理员生成邀请码
function genInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'SV-2026-';
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function handleInviteCreate(req, res, body, user) {
  const db = getDB();
  const code = genInviteCode();
  const expires = body.expires_at || '2027-01-31';
  db.prepare('INSERT INTO invites (school_id, code, status, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(user.school_id || 1, code, 'active', expires, todayStr());
  json(res, 200, { success: true, code, expires_at: expires });
}

function handleInviteDisable(req, res, body, user) {
  const db = getDB();
  const r = db.prepare('UPDATE invites SET status = ? WHERE id = ? AND school_id = ?').run('disabled', Number(body.id), user.school_id || 1);
  json(res, 200, { success: r.changes > 0 });
}

module.exports = {
  handleLogin, handleSendSms, handleSliderCaptcha,
  handleQrcodeGenerate, handleQrcodeStatus, handleQrcodeDoLogin,
  handleQrcodeConfirm, qrConfirmPage, roleDashboard, handleHomeworkSubmit,
  handleHomeworkCreate, handleEssayCreate, handleTaskCreate,
  handleInviteCreate, handleInviteDisable,
};
