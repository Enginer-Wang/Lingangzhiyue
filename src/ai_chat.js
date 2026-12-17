'use strict';
// ---------- 教师端 AI 助手：真实 DeepSeek 对话 + 会话持久化 ----------
const { getDB } = require('./db');
const { json } = require('./util');
const ds = require('./deepseek');

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function buildSystemPrompt(db, user) {
  const classes = db.prepare('SELECT COUNT(*) c FROM classes WHERE school_id = ?').get(user.school_id || 1).c;
  const students = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student'").get().c;
  const pending = db.prepare("SELECT COUNT(*) c FROM tasks WHERE teacher_id = ? AND status IN ('pending','grading')").get(user.id).c;
  const hwCount = db.prepare('SELECT COUNT(*) c FROM homework WHERE teacher_id = ?').get(user.id).c;
  const avgRow = db.prepare(`SELECT ROUND(AVG(CAST(s.score AS REAL) / NULLIF(h.total_score,0) * 100)) p
    FROM submissions s JOIN homework h ON h.id = s.homework_id WHERE h.teacher_id = ?`).get(user.id);
  const recent = db.prepare(`SELECT h.title, ROUND(AVG(CAST(s.score AS REAL) / NULLIF(h.total_score,0) * 100)) p, COUNT(*) n
    FROM homework h JOIN submissions s ON s.homework_id = h.id WHERE h.teacher_id = ? GROUP BY h.id ORDER BY h.id DESC LIMIT 3`).all(user.id);
  const recentText = recent.length ? recent.map((r) => `《${r.title}》平均正确率 ${r.p == null ? '—' : r.p + '%'}（${r.n} 份提交）`).join('；') : '暂无';

  return `你是「临港慧批」的 AI 教学助手，服务对象是 ${user.name} 老师，擅长备课、出题、作业批改建议与学情分析。
当前系统数据：学校共 ${classes} 个班级、${students} 名学生；该老师已布置 ${hwCount} 份作业、待批改任务 ${pending} 个、累计批改平均正确率 ${avgRow && avgRow.p != null ? avgRow.p + '%' : '暂无数据'}。
近期作业：${recentText}。
请用简体中文简洁、专业地回答；条理清晰，适当使用列表；涉及数据时结合上面的真实数据；不要编造不存在的学生或数据。`;
}

async function handleChat(req, res, body, user) {
  const db = getDB();
  const message = String(body.message || '').trim();
  if (!message) { json(res, 200, { success: false, error: '消息不能为空' }); return; }

  let cid = Number(body.conversation_id) || 0;
  let conv = cid ? db.prepare('SELECT * FROM ai_conversations WHERE id = ? AND teacher_id = ?').get(cid, user.id) : null;
  if (!conv) {
    const now = nowStr();
    cid = db.prepare('INSERT INTO ai_conversations (teacher_id, title, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(user.id, message.slice(0, 24), now, now).lastInsertRowid;
    conv = db.prepare('SELECT * FROM ai_conversations WHERE id = ?').get(cid);
  }

  const now = nowStr();
  db.prepare('INSERT INTO ai_messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(cid, 'user', message, now);

  const history = db.prepare('SELECT role, content FROM ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 14').all(cid).reverse();
  const messages = [{ role: 'system', content: buildSystemPrompt(db, user) }]
    .concat(history.map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.content })));

  try {
    const r = await ds.chatCompletion(messages, { max_tokens: 1500, timeoutMs: 120000 });
    const reply = (r.content || '').trim() || '（AI 没有返回内容，请再试一次）';
    db.prepare('INSERT INTO ai_messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(cid, 'assistant', reply, nowStr());
    db.prepare('UPDATE ai_conversations SET updated_at = ?, title = CASE WHEN title IS NULL OR title = \'\' THEN ? ELSE title END WHERE id = ?').run(nowStr(), message.slice(0, 24), cid);
    json(res, 200, { success: true, conversation_id: cid, reply });
  } catch (e) {
    json(res, 200, { success: false, error: 'AI 调用失败：' + e.message, conversation_id: cid });
  }
}

function handleConversationDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id || 0);
  const conv = db.prepare('SELECT id FROM ai_conversations WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!conv) { json(res, 200, { success: false, error: '对话不存在' }); return; }
  db.prepare('DELETE FROM ai_messages WHERE conversation_id = ?').run(id);
  db.prepare('DELETE FROM ai_conversations WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

module.exports = { handleChat, handleConversationDelete, buildSystemPrompt };
