'use strict';
// ---------- 真实 AI 作业分析：上传照片 → DeepSeek 视觉识别 → 批改 → 学情分析 ----------
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getDB } = require('./db');
const { json, todayStr } = require('./util');
const ds = require('./deepseek');

const UPLOAD_ROOT = path.join(__dirname, '..', 'public', 'images', 'ai-uploads');

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// 解析 data URL → { buffer, mime, ext }
function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const m = /^data:(image\/(png|jpeg|jpg|webp));base64,([\s\S]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const ext = mime.includes('png') ? '.png' : (mime.includes('webp') ? '.webp' : '.jpg');
  return { buffer: Buffer.from(m[3], 'base64'), mime, ext };
}

function saveImage(dataUrl) {
  const p = parseDataUrl(dataUrl);
  if (!p) return null;
  const day = todayStr().replace(/-/g, '');
  const dir = path.join(UPLOAD_ROOT, day);
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(8).toString('hex') + p.ext;
  fs.writeFileSync(path.join(dir, name), p.buffer);
  return { url: '/images/ai-uploads/' + day + '/' + name, bytes: p.buffer.length };
}

// 新建一次 AI 作业分析任务
function handleScanCreate(req, res, body, user) {
  const db = getDB();
  const title = String(body.title || '').trim() || ('AI 作业分析 ' + todayStr());
  const subjectId = Number(body.subject_id) || user.subject_id || 2;
  const classId = Number(body.class_id) || 0;
  const id = db.prepare(`INSERT INTO ai_scans (teacher_id, title, subject_id, class_id, status, image_count, model, created_at)
    VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)`)
    .run(user.id, title, subjectId, classId, ds.getConfig().model, nowStr()).lastInsertRowid;
  json(res, 200, { success: true, scan_id: id, model: ds.getConfig().model });
}

// 分析一张照片（真实调用 DeepSeek 视觉模型）
async function handleAnalyzeImage(req, res, body, user) {
  const db = getDB();
  const dataUrl = body.dataUrl || body.image || body.image_data;
  if (!dataUrl) { json(res, 200, { success: false, error: '缺少图片数据 dataUrl' }); return; }
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）' }); return; }
  if (parsed.buffer.length < 1024) { json(res, 200, { success: false, error: '图片太小，无法识别' }); return; }

  let scanId = Number(body.scan_id) || 0;
  if (scanId) {
    const s = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(scanId, user.id);
    if (!s) { json(res, 200, { success: false, error: '任务不存在' }); return; }
  } else {
    const title = String(body.title || '').trim() || ('AI 作业分析 ' + todayStr());
    scanId = db.prepare(`INSERT INTO ai_scans (teacher_id, title, subject_id, class_id, status, image_count, model, created_at)
      VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)`)
      .run(user.id, title, Number(body.subject_id) || user.subject_id || 2, Number(body.class_id) || 0, ds.getConfig().model, nowStr()).lastInsertRowid;
  }

  let saved;
  try { saved = saveImage(dataUrl); } catch (e) { json(res, 200, { success: false, error: '保存图片失败: ' + e.message }); return; }

  let result;
  try {
    result = await ds.analyzeHomeworkPhoto({
      dataUrl,
      subjectContext: body.subject_context || '',
    });
  } catch (e) {
    // 识别失败也把图片记录下来，便于重试
    json(res, 200, { success: false, error: 'AI 识别失败: ' + e.message, image_path: saved.url });
    return;
  }

  const problems = result.problems || [];
  const correct = problems.filter((p) => p.is_correct).length;
  const wrong = problems.length - correct;
  const total = 100;
  const score = problems.length ? Math.round((correct / problems.length) * total) : 0;
  const studentName = String(body.student_name || result.student_name || '未识别姓名').trim() || '未识别姓名';
  const raw = JSON.stringify(result);

  const itemId = db.prepare(`INSERT INTO ai_scan_items
    (scan_id, teacher_id, image_path, student_name, score, total, correct_count, wrong_count, summary, model, raw_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(scanId, user.id, saved.url, studentName, score, total, correct, wrong, result.summary || '', result.model || ds.getConfig().model, raw, nowStr()).lastInsertRowid;

  const insQ = db.prepare(`INSERT INTO ai_scan_questions
    (item_id, scan_id, no, expression, student_answer, correct_answer, is_correct, analysis)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const q of problems) {
    insQ.run(itemId, scanId, q.no, q.expression, q.student_answer, q.correct_answer, q.is_correct ? 1 : 0, q.analysis || '');
  }

  db.prepare('UPDATE ai_scans SET image_count = (SELECT COUNT(*) FROM ai_scan_items WHERE scan_id = ?), status = ? WHERE id = ?')
    .run(scanId, 'done', scanId);

  json(res, 200, {
    success: true, scan_id: scanId, item_id: itemId, image_path: saved.url,
    student_name: studentName, score, total, correct_count: correct, wrong_count: wrong,
    summary: result.summary || '', problems, model: result.model, ms: result.ms,
  });
}

// 班级/整体分析：每题错误率 + 需讲解题目
function analyzeScan(scanId) {
  const db = getDB();
  const scan = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
  if (!scan) return null;
  const items = db.prepare('SELECT * FROM ai_scan_items WHERE scan_id = ? ORDER BY id').all(scanId);
  const qs = db.prepare('SELECT * FROM ai_scan_questions WHERE scan_id = ? ORDER BY no, id').all(scanId);

  // 不同学生拿到的题面可能不同（同题号、不同算式），按题号聚合才符合「第 N 题错误率」
  const groups = new Map();
  for (const q of qs) {
    const key = String(q.no || 0);
    if (!groups.has(key)) groups.set(key, { no: q.no, total: 0, wrong: 0, exprs: new Map(), answers: [] });
    const g = groups.get(key);
    g.total += 1;
    if (!q.is_correct) g.wrong += 1;
    const ex = String(q.expression || '').trim();
    g.exprs.set(ex, (g.exprs.get(ex) || 0) + 1);
    g.answers.push(q.student_answer);
  }
  const questions = [...groups.values()].map((g) => {
    const exprs = [...g.exprs.entries()].sort((a, b) => b[1] - a[1]);
    const single = exprs.length === 1;
    const rate = g.total ? Math.round((g.wrong / g.total) * 100) : 0;
    return {
      no: g.no,
      expression: single ? exprs[0][0] : '',
      label: single ? exprs[0][0] : ('第 ' + g.no + ' 题（' + exprs.length + ' 种题面）'),
      total: g.total, wrong: g.wrong, rate,
      need_explain: g.total > 0 && rate >= 50,
    };
  }).sort((a, b) => a.no - b.no);

  const avg = items.length ? Math.round(items.reduce((s, i) => s + i.score, 0) / items.length) : 0;
  const totalCorrect = items.reduce((s, i) => s + i.correct_count, 0);
  const totalQ = items.reduce((s, i) => s + i.correct_count + i.wrong_count, 0);
  return {
    scan, items, questions,
    summary: {
      students: items.length,
      avg_score: avg,
      total_questions: totalQ,
      correct_rate: totalQ ? Math.round((totalCorrect / totalQ) * 100) : 0,
      need_explain: questions.filter((q) => q.need_explain),
    },
  };
}

// GET/POST 读取任务分析数据
function handleScanSummary(req, res, body, user) {
  const id = Number(body.scan_id || body.id);
  const a = analyzeScan(id);
  if (!a) { json(res, 404, { success: false, error: '任务不存在' }); return; }
  json(res, 200, { success: true, scan: a.scan, items: a.items, questions: a.questions, summary: a.summary });
}

// 删除 AI 任务
function handleScanDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const s = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!s) { json(res, 200, { success: false, error: '任务不存在' }); return; }
  db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(id);
  db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(id);
  db.prepare('DELETE FROM ai_scans WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

module.exports = { handleScanCreate, handleAnalyzeImage, handleScanSummary, handleScanDelete, analyzeScan, parseDataUrl, saveImage };
