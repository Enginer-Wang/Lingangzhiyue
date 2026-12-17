'use strict';
// ---------- 家长端「作业分析」：无需老师布置，家长自主上传作业照片 → AI 分析做答情况 → 记录 ----------
const { getDB } = require('./db');
const { json } = require('./util');
const ds = require('./deepseek');
const aiScan = require('./ai_scan');

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

async function handleAnalyze(req, res, body, user) {
  const db = getDB();
  const child = db.prepare(`SELECT u.* FROM parent_children pc JOIN users u ON u.id = pc.student_id
    WHERE pc.parent_id = ? ORDER BY pc.id LIMIT 1`).get(user.id);
  if (!child) { json(res, 200, { success: false, error: '尚未绑定孩子，请先在个人中心添加孩子' }); return; }

  const dataUrl = body.dataUrl || body.image;
  if (!dataUrl) { json(res, 200, { success: false, error: '缺少图片数据 dataUrl' }); return; }
  let parsed = null;
  try { parsed = aiScan.parseDataUrl(dataUrl); } catch { parsed = null; }
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）' }); return; }
  if (parsed.buffer.length < 1024) { json(res, 200, { success: false, error: '图片太小，无法识别' }); return; }

  let saved;
  try { saved = aiScan.saveImage(dataUrl); } catch (e) { json(res, 200, { success: false, error: '保存图片失败: ' + e.message }); return; }

  let r;
  try {
    const subjectSel = String(body.subject || '').trim();
    r = await ds.analyzeFreeformHomework({
      dataUrl,
      subject: subjectSel && subjectSel !== 'auto' ? subjectSel : '',
      title: String(body.title || '').trim(),
      hint: String(body.hint || '').trim(),
    });
  } catch (e) {
    json(res, 200, { success: false, error: 'AI 分析失败: ' + e.message, image_path: saved.url });
    return;
  }
  const problems = r.problems || [];
  if (!problems.length) { json(res, 200, { success: false, error: 'AI 未识别到任何作答，请检查照片是否清晰', image_path: saved.url }); return; }

  const correct = problems.filter((p) => p.is_correct).length;
  const wrong = problems.length - correct;
  const score = Math.round((correct / problems.length) * 100);
  const title = String(body.title || '').trim() || r.title || '自主作业分析';
  const now = nowStr();
  const kp = JSON.stringify(r.knowledge_points || []);

  const id = db.prepare(`INSERT INTO parent_analyses
    (parent_id, student_id, title, image_path, student_name, subject, score, total, correct_count, wrong_count, summary, knowledge_points, model, raw_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(user.id, child.id, title, saved.url, r.student_name || child.name, r.subject || '',
      score, 100, correct, wrong, r.summary || '', kp, r.model || ds.getConfig().model, JSON.stringify(r), now).lastInsertRowid;

  const insQ = db.prepare(`INSERT INTO parent_analysis_questions
    (analysis_id, no, question_type, content, student_answer, correct_answer, is_correct, analysis, steps, diagram)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const p of problems) {
    insQ.run(id, p.no, p.question_type || '', p.content, p.student_answer, p.correct_answer, p.is_correct ? 1 : 0, p.analysis || '',
      JSON.stringify(p.steps || []), p.diagram || '');
  }

  json(res, 200, {
    success: true, id, title, score, total: 100, correct_count: correct, wrong_count: wrong,
    student_name: r.student_name || child.name, subject: r.subject || '', summary: r.summary || '',
    knowledge_points: r.knowledge_points || [], problems, image_path: saved.url,
    model: r.model, ms: r.ms,
  });
}

function handleDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id || 0);
  const row = db.prepare('SELECT * FROM parent_analyses WHERE id = ? AND parent_id = ?').get(id, user.id);
  if (!row) { json(res, 200, { success: false, error: '记录不存在' }); return; }
  db.prepare('DELETE FROM parent_analysis_questions WHERE analysis_id = ?').run(id);
  db.prepare('DELETE FROM parent_analyses WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

module.exports = { handleAnalyze, handleDelete };
