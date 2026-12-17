'use strict';
// ---------- 作业 AI 能力：试卷→结构化题目、家长上传照片→按题目批改、作业完成进度 ----------
const { getDB } = require('./db');
const { json, todayStr } = require('./util');
const ds = require('./deepseek');
const aiScan = require('./ai_scan');

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// 教师上传试卷/练习题照片 → AI 识别并返回可编辑的作业草稿（不落库，等老师确认后再发布）
async function handleAiParse(req, res, body, user) {
  const dataUrl = body.dataUrl || body.image;
  if (!dataUrl) { json(res, 200, { success: false, error: '缺少图片数据 dataUrl' }); return; }
  let parsed;
  try { parsed = aiScan.parseDataUrl(dataUrl); } catch { parsed = null; }
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）' }); return; }

  const db = getDB();
  let out;
  try {
    out = await ds.parseHomeworkImage({ dataUrl });
  } catch (e) {
    json(res, 200, { success: false, error: 'AI 识别失败: ' + e.message });
    return;
  }
  // 尽量把学科名映射到已有学科 id
  let subjectId = null;
  if (out.subject) {
    const s = db.prepare('SELECT id FROM subjects WHERE name LIKE ? OR ? LIKE name').get('%' + out.subject + '%', out.subject);
    if (s) subjectId = s.id;
  }
  // 试卷原图留档（发布后用作「作业原卷」）
  let saved = null;
  try { saved = aiScan.saveImage(dataUrl); } catch { saved = null; }
  json(res, 200, {
    success: true,
    image_path: saved ? saved.url : null,
    draft: {
      title: out.title, subject: out.subject, subject_id: subjectId, grade: out.grade,
      homework_type: out.homework_type, total_score: out.total_score, summary: out.summary,
      questions: out.questions,
    },
    model: out.model, ms: out.ms,
  });
}

// 家长（或学生）为「图片作业」上传孩子的作答照片 → AI 按题目批改
async function handlePhotoSubmit(req, res, body, user) {
  const db = getDB();
  let studentId = user.id;
  if (user.role === 'parent') {
    const ch = db.prepare('SELECT student_id FROM parent_children WHERE parent_id = ? ORDER BY id LIMIT 1').get(user.id);
    if (!ch) { json(res, 200, { success: false, error: '尚未绑定孩子，无法提交作业' }); return; }
    studentId = ch.student_id;
  }
  const hw = db.prepare('SELECT * FROM homework WHERE id = ?').get(body.homework_id);
  if (!hw) { json(res, 200, { success: false, error: '作业不存在' }); return; }
  const student = db.prepare('SELECT * FROM users WHERE id = ?').get(studentId);
  if (!student || student.class_id !== hw.class_id) { json(res, 200, { success: false, error: '该作业不属于你孩子的班级' }); return; }
  if (hw.type !== 'photo') { json(res, 200, { success: false, error: '该作业为在线作答类型，无需拍照上传' }); return; }

  const existing = db.prepare('SELECT id FROM submissions WHERE homework_id = ? AND student_id = ?').get(hw.id, studentId);
  if (existing) { json(res, 200, { success: false, error: '已提交过该作业' }); return; }

  const questions = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(hw.id);
  if (!questions.length) { json(res, 200, { success: false, error: '该作业暂无题目，无法判断对错' }); return; }

  const dataUrl = body.dataUrl || body.image;
  if (!dataUrl) { json(res, 200, { success: false, error: '缺少图片数据 dataUrl' }); return; }
  let parsed = null;
  try { parsed = aiScan.parseDataUrl(dataUrl); } catch { parsed = null; }
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）' }); return; }

  let saved;
  try { saved = aiScan.saveImage(dataUrl); } catch (e) { json(res, 200, { success: false, error: '保存图片失败: ' + e.message }); return; }

  let graded;
  try {
    graded = await ds.gradePhotoSubmission({
      dataUrl,
      questions: questions.map((q) => ({
        type: q.type, content: q.content, options: q.options ? safeJsonParse(q.options) : [], answer: q.answer, score: q.score, analysis: q.analysis || q.solution || '',
      })),
    });
  } catch (e) {
    json(res, 200, { success: false, error: 'AI 批改失败: ' + e.message, image_path: saved.url });
    return;
  }

  // 以「题号」匹配答案（idx 从 1 开始）
  const byNo = new Map();
  for (const a of (graded.answers || [])) byNo.set(Number(a.no), a);

  const insSub = db.prepare('INSERT INTO submissions (homework_id, student_id, status, score, submitted_at, source, image_path) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insAns = db.prepare('INSERT INTO submission_answers (submission_id, question_id, answer, correct, score, recognized_answer) VALUES (?, ?, ?, ?, ?, ?)');
  const insWrong = db.prepare('INSERT INTO wrong_questions (student_id, question_id, subject_id, source, created_at) VALUES (?, ?, ?, ?, ?)');

  const subId = insSub.run(hw.id, studentId, 'graded', 0, nowStr(), 'photo', saved.url).lastInsertRowid;
  let total = 0;
  const results = [];
  questions.forEach((q, i) => {
    const a = byNo.get(i + 1) || byNo.get(Number(q.idx)) || {};
    const ua = a.student_answer != null ? String(a.student_answer) : '';
    const ok = a.is_correct === true;
    const sc = ok ? q.score : 0;
    total += sc;
    insAns.run(subId, q.id, ua, ok ? 1 : 0, sc, ua);
    if (!ok) insWrong.run(studentId, q.id, hw.subject_id, hw.title, todayStr());
    results.push({ question_id: q.id, idx: i + 1, correct: ok, score: sc, answer: q.answer, student_answer: ua, analysis: a.analysis || '' });
  });
  db.prepare('UPDATE submissions SET score = ? WHERE id = ?').run(total, subId);

  json(res, 200, {
    success: true, submission_id: subId, score: total, total: hw.total_score,
    image_path: saved.url, student_name: graded.student_name || student.name,
    summary: graded.summary || '', results, model: graded.model,
  });
}

function safeJsonParse(s) { try { return JSON.parse(s); } catch { return []; } }

// 作业完成进度（教师详情页轮询实现「实时同步」）
function handleHomeworkProgress(req, res, body, user) {
  const db = getDB();
  const id = Number(body.homework_id || body.id || 0);
  const hw = db.prepare('SELECT * FROM homework WHERE id = ?').get(id);
  if (!hw) { json(res, 404, { success: false, error: '作业不存在' }); return; }
  if (user.role === 'teacher' && hw.teacher_id !== user.id) { json(res, 403, { success: false, error: '无权限' }); return; }

  const total = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student' AND class_id = ?").get(hw.class_id).c;
  const subs = db.prepare(`SELECT s.id, s.student_id, s.status, s.score, s.submitted_at, s.source, s.image_path, u.name, u.student_no
    FROM submissions s JOIN users u ON u.id = s.student_id
    WHERE s.homework_id = ? ORDER BY s.submitted_at DESC`).all(hw.id);
  const doneIds = new Set(subs.map((s) => s.student_id));
  const allStu = db.prepare("SELECT id, name, student_no FROM users WHERE role = 'student' AND class_id = ? ORDER BY student_no").all(hw.class_id);
  const pending = allStu.filter((s) => !doneIds.has(s.id)).map((s) => ({ id: s.id, name: s.name, student_no: s.student_no }));
  const graded = subs.filter((s) => s.status === 'graded');
  const avg = graded.length ? Math.round(graded.reduce((a, s) => a + (s.score || 0), 0) / graded.length * 10) / 10 : 0;
  json(res, 200, {
    success: true, homework_id: hw.id, total, submitted: subs.length, pending_count: pending.length,
    graded: graded.length, avg_score: avg, pending,
    submissions: subs.map((s) => ({ id: s.id, student_id: s.student_id, name: s.name, student_no: s.student_no, status: s.status, score: s.score, submitted_at: s.submitted_at, source: s.source })),
  });
}

// 教师上传「标准答案」照片 → AI 识别标准答案（可连同题目列表一起给 AI 做参考）
async function handleAiAnswers(req, res, body, user) {
  const db = getDB();
  const dataUrl = body.dataUrl || body.image;
  if (!dataUrl) { json(res, 200, { success: false, error: '缺少图片数据 dataUrl' }); return; }
  let parsed = null;
  try { parsed = aiScan.parseDataUrl(dataUrl); } catch { parsed = null; }
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）' }); return; }

  let questions = [];
  if (body.homework_id) {
    const hw = db.prepare('SELECT * FROM homework WHERE id = ?').get(Number(body.homework_id));
    if (hw && (user.role !== 'teacher' || hw.teacher_id === user.id)) {
      questions = db.prepare('SELECT idx, type, content, options FROM questions WHERE homework_id = ? ORDER BY idx').all(hw.id);
    }
  } else if (Array.isArray(body.questions)) {
    questions = body.questions.map((q, i) => ({
      idx: i + 1, type: q.type || '', content: q.content || '',
      options: Array.isArray(q.options) ? q.options.join(' / ') : (q.options || ''),
    }));
  }

  let out;
  try {
    out = await ds.parseAnswerSheet({ dataUrl, questions });
  } catch (e) {
    json(res, 200, { success: false, error: 'AI 识别失败: ' + e.message });
    return;
  }
  let saved = null;
  try { saved = aiScan.saveImage(dataUrl); } catch { saved = null; }
  json(res, 200, {
    success: true, answers: out.answers, summary: out.summary,
    image_path: saved ? saved.url : null, model: out.model, ms: out.ms,
  });
}

// 把 AI 识别的标准答案写入题目（作业批改时作为参考答案），并保存标准答案原图
function handleSaveAnswers(req, res, body, user) {
  const db = getDB();
  const hwId = Number(body.homework_id) || 0;
  const hw = db.prepare('SELECT * FROM homework WHERE id = ?').get(hwId);
  if (!hw) { json(res, 200, { success: false, error: '作业不存在' }); return; }
  if (user.role === 'teacher' && hw.teacher_id !== user.id) { json(res, 200, { success: false, error: '无权限' }); return; }

  const answers = Array.isArray(body.answers) ? body.answers : [];
  let updated = 0;
  for (const a of answers) {
    const no = Number(a.no);
    if (!no) continue;
    const q = db.prepare('SELECT * FROM questions WHERE homework_id = ? AND idx = ?').get(hwId, no);
    if (!q) continue;
    const ans = String(a.answer == null ? '' : a.answer).trim();
    const an = String(a.analysis || '').trim();
    db.prepare(`UPDATE questions SET answer = ?, analysis = CASE WHEN ? <> '' THEN ? ELSE analysis END,
      solution = CASE WHEN ? <> '' THEN ? ELSE solution END WHERE id = ?`)
      .run(ans || q.answer, an, an, an, an, q.id);
    updated++;
  }
  if (body.image_path && String(body.image_path).startsWith('/images/')) {
    db.prepare('UPDATE homework SET answer_image = ? WHERE id = ?').run(String(body.image_path), hwId);
  }
  json(res, 200, { success: true, updated });
}

module.exports = { handleAiParse, handlePhotoSubmit, handleHomeworkProgress, handleAiAnswers, handleSaveAnswers };
