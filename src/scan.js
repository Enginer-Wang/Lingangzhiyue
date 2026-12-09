'use strict';
// ---------- 扫描批改工作流（批量上传 → 自动识别学科/作业 → 笔迹识别 → 智能判分 → 班级分析） ----------
const { getDB } = require('./db');
const { json, todayStr } = require('./util');
const { recognizeSheet } = require('./ocr');
const { gradeObjective, gradeShort } = require('./ai');

function studentAbility(db, studentId) {
  const r = db.prepare('SELECT AVG(score) a FROM exam_records WHERE student_id = ?').get(studentId);
  const avg = r && r.a != null ? r.a : 75;
  return Math.min(0.95, Math.max(0.35, avg / 100));
}

function detectSubject(db, title, fallbackId) {
  const subs = db.prepare('SELECT id, name FROM subjects ORDER BY id').all();
  for (const s of subs) if (title.includes(s.name)) return s.id;
  return fallbackId || 2;
}

// 批量扫描上传 + 自动识别 + 批改
function handleScanBatch(req, res, body, user) {
  const db = getDB();
  const title = (body.title || '').trim() || ('扫描批改 ' + todayStr().slice(5));
  const classId = Number(body.class_id) || 3;
  const subjectId = Number(body.subject_id) || detectSubject(db, title, user.subject_id || 2);

  const students = db.prepare("SELECT * FROM users WHERE role = 'student' AND class_id = ? ORDER BY student_no").all(classId);
  if (!students.length) { json(res, 200, { success: false, error: '该班级暂无学生' }); return; }

  // 关联题目：该学科该班级最近一次作业
  const homework = db.prepare('SELECT * FROM homework WHERE subject_id = ? AND class_id = ? ORDER BY id DESC LIMIT 1').get(subjectId, classId);
  const questions = homework ? db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(homework.id) : [];
  const hwId = homework ? homework.id : null;

  const insScan = db.prepare('INSERT INTO scan_tasks (teacher_id, title, subject_id, class_id, homework_id, status, image_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const scanId = insScan.run(user.id, title, subjectId, classId, hwId, 'done', students.length, todayStr()).lastInsertRowid;

  const insSub = db.prepare('INSERT INTO submissions (homework_id, student_id, status, score, submitted_at, source, image_path) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insAns = db.prepare('INSERT INTO submission_answers (submission_id, question_id, answer, correct, score, recognized_answer) VALUES (?, ?, ?, ?, ?, ?)');
  const insWrong = db.prepare('INSERT INTO wrong_questions (student_id, question_id, subject_id, source, created_at) VALUES (?, ?, ?, ?, ?)');

  const results = [];
  for (const s of students) {
    const ability = studentAbility(db, s.id);
    const recognized = questions.length ? recognizeSheet(questions, s.id, ability) : [];
    const imagePath = `/images/scan/${s.student_no || s.id}.png`;
    const subId = insSub.run(hwId || 0, s.id, 'graded', 0, todayStr() + ' ' + new Date().toTimeString().slice(0, 8), 'scan', imagePath).lastInsertRowid;

    let total = 0, wrongCount = 0;
    for (const q of questions) {
      const rec = recognized.find((r) => r.question_id === q.id);
      const ua = rec ? rec.answer : '';
      const g = q.type === 'short' ? gradeShort(q, ua) : gradeObjective(q, ua);
      total += g.score;
      insAns.run(subId, q.id, ua, g.correct, g.score, ua);
      if (!g.correct) { wrongCount++; insWrong.run(s.id, q.id, subjectId, title, todayStr()); }
    }
    db.prepare('UPDATE submissions SET score = ? WHERE id = ?').run(total, subId);
    results.push({ student_id: s.id, name: s.name, student_no: s.student_no, score: total, total: questions.reduce((a, q) => a + q.score, 0), wrong: wrongCount, image: imagePath });
  }

  json(res, 200, { success: true, scan_id: scanId, subject_id: subjectId, title, question_count: questions.length, results });
}

// 班级整体分析：每题错误率 + 需讲解题目
function classAnalysis(req, res, body, user) {
  const db = getDB();
  const scanId = Number(body.scan_id || body.task_id);
  const scan = scanId ? db.prepare('SELECT * FROM scan_tasks WHERE id = ? AND teacher_id = ?').get(scanId, user.id) : null;
  const classId = scan ? scan.class_id : (Number(body.class_id) || 3);
  const subjectId = scan ? scan.subject_id : (Number(body.subject_id) || 2);

  const homework = scan && scan.homework_id
    ? db.prepare('SELECT * FROM homework WHERE id = ?').get(scan.homework_id)
    : db.prepare('SELECT * FROM homework WHERE subject_id = ? AND class_id = ? ORDER BY id DESC LIMIT 1').get(subjectId, classId);
  const questions = homework ? db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(homework.id) : [];

  // 该班该作业的提交
  const students = db.prepare("SELECT COUNT(*) c FROM users WHERE role='student' AND class_id=?").get(classId).c;
  const subs = homework
    ? db.prepare('SELECT * FROM submissions WHERE homework_id = ? ORDER BY student_id').all(homework.id)
    : [];

  const questionStats = questions.map((q) => {
    const answers = db.prepare('SELECT sa.* FROM submission_answers sa JOIN submissions sub ON sub.id = sa.submission_id WHERE sa.question_id = ? AND sub.homework_id = ?').all(q.id, homework ? homework.id : 0);
    const total = answers.length;
    const wrong = answers.filter((a) => !a.correct).length;
    const rate = total ? Math.round(wrong / total * 100) : 0;
    return { id: q.id, idx: q.idx, content: q.content, type: q.type, answer: q.answer, solution: q.solution, total, wrong, rate };
  });

  // 需讲解题目：错误率 >= 50%
  const needExplain = questionStats.filter((q) => q.total > 0 && q.rate >= 50);
  const classAvg = subs.length ? Math.round(subs.reduce((a, s) => a + s.score, 0) / subs.length) : 0;

  json(res, 200, { success: true, class_id: classId, subject_id: subjectId, student_count: students, submit_count: subs.length, class_avg: classAvg, questions: questionStats, need_explain: needExplain });
}

module.exports = { handleScanBatch, classAnalysis, detectSubject, studentAbility };
