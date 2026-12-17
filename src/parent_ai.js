'use strict';
// ---------- 家长端 AI 助手：贴合家长视角（孩子学情 / 身心健康 / 亲子沟通） ----------
const { getDB } = require('./db');
const { json } = require('./util');
const ds = require('./deepseek');

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function childOf(db, parentId) {
  return db.prepare(`SELECT u.*, c.name AS class_name FROM parent_children pc
    JOIN users u ON u.id = pc.student_id LEFT JOIN classes c ON c.id = u.class_id
    WHERE pc.parent_id = ? ORDER BY pc.id LIMIT 1`).get(parentId);
}

function buildParentPrompt(db, parent) {
  const child = childOf(db, parent.id);
  if (!child) return '你是「临港慧批」的家长端 AI 助手。当前家长还没有绑定孩子，请先提醒家长在「个人中心」绑定孩子后再获取个性化帮助。';
  const sub = db.prepare(`SELECT COUNT(*) c, ROUND(AVG(CAST(s.score AS REAL) / NULLIF(h.total_score,0) * 100)) p
    FROM submissions s JOIN homework h ON h.id = s.homework_id WHERE s.student_id = ?`).get(child.id);
  const totalHw = db.prepare('SELECT COUNT(*) c FROM homework WHERE class_id = ?').get(child.class_id).c;
  const pending = db.prepare(`SELECT COUNT(*) c FROM homework h WHERE h.class_id = ?
    AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.homework_id = h.id AND s.student_id = ?)`).get(child.class_id, child.id).c;
  const wrong = db.prepare('SELECT COUNT(*) c FROM wrong_questions WHERE student_id = ?').get(child.id).c;
  const exams = db.prepare('SELECT COUNT(*) c, ROUND(AVG(score)) a, MAX(score) mx FROM exam_records WHERE student_id = ?').get(child.id);
  const subj = db.prepare(`SELECT s.name, ROUND(AVG(e.score)) a FROM exam_records e JOIN subjects s ON s.id = e.subject_id
    WHERE e.student_id = ? GROUP BY s.id ORDER BY a ASC`).all(child.id);
  const subjText = subj.length ? subj.map((x) => `${x.name} ${x.a} 分`).join('、') : '暂无考试成绩';
  const recent = db.prepare(`SELECT h.title, h.total_score, s.score, s.status FROM submissions s JOIN homework h ON h.id = s.homework_id
    WHERE s.student_id = ? ORDER BY s.id DESC LIMIT 3`).all(child.id);
  const recentText = recent.length ? recent.map((r) => `《${r.title}》${r.score}/${r.total_score}`).join('、') : '暂无作业记录';
  const read = db.prepare('SELECT COALESCE(SUM(minutes),0) m, COUNT(*) c FROM reading_records WHERE student_id = ?').get(child.id);

  return `你是「临港慧批」的家长端 AI 助手，服务对象是 ${parent.name}（${child.name} 同学的家长）。
你是懂孩子、懂教育的家庭教育顾问 + 学情分析师。

【孩子当前学情数据（真实）】
- 孩子：${child.name}，${child.class_name || '未分班'}
- 已提交作业 ${sub.c} 份（全班共 ${totalHw} 份作业），作业平均正确率 ${sub.p == null ? '暂无' : sub.p + '%'}；待完成 ${pending} 份
- 错题本：${wrong} 道
- 考试：${exams.c} 次，平均 ${exams.a == null ? '暂无' : exams.a} 分，最高 ${exams.mx == null ? '暂无' : exams.mx} 分
- 各科平均分（由低到高）：${subjText}
- 最近作业：${recentText}
- 阅读记录：${read.c} 条，累计 ${read.m} 分钟

【回答要求】
1. 先共情家长，再给出具体、可操作的建议。
2. 可谈：作业完成情况、薄弱学科、错题复盘、复习计划、学习习惯、学习压力与身心健康、作息专注力、亲子沟通等。
3. 用简体中文，简洁、温暖、有条理（可用小标题 / 列表），避免空话。
4. 尽量结合上面真实数据，不要编造不存在的成绩或事件。
5. 涉及心理或健康时，提醒家长多陪伴观察，必要时寻求专业帮助，不要做医学诊断。`;
}

async function handleChat(req, res, body, user) {
  const db = getDB();
  const message = String(body.message || '').trim();
  if (!message) { json(res, 200, { success: false, error: '消息不能为空' }); return; }

  let cid = Number(body.conversation_id) || 0;
  let conv = cid ? db.prepare('SELECT * FROM parent_ai_conversations WHERE id = ? AND parent_id = ?').get(cid, user.id) : null;
  if (!conv) {
    const now = nowStr();
    cid = db.prepare('INSERT INTO parent_ai_conversations (parent_id, title, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(user.id, message.slice(0, 24), now, now).lastInsertRowid;
  }

  db.prepare('INSERT INTO parent_ai_messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(cid, 'user', message, nowStr());
  const history = db.prepare('SELECT role, content FROM parent_ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 14').all(cid).reverse();
  const messages = [{ role: 'system', content: buildParentPrompt(db, user) }]
    .concat(history.map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.content })));

  try {
    const r = await ds.chatCompletion(messages, { max_tokens: 1500, timeoutMs: 120000 });
    const reply = (r.content || '').trim() || '（AI 没有返回内容，请再试一次）';
    db.prepare('INSERT INTO parent_ai_messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(cid, 'assistant', reply, nowStr());
    db.prepare('UPDATE parent_ai_conversations SET updated_at = ? WHERE id = ?').run(nowStr(), cid);
    json(res, 200, { success: true, conversation_id: cid, reply });
  } catch (e) {
    json(res, 200, { success: false, error: 'AI 调用失败：' + e.message, conversation_id: cid });
  }
}

function handleConversationDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id || 0);
  const conv = db.prepare('SELECT id FROM parent_ai_conversations WHERE id = ? AND parent_id = ?').get(id, user.id);
  if (!conv) { json(res, 200, { success: false, error: '对话不存在' }); return; }
  db.prepare('DELETE FROM parent_ai_messages WHERE conversation_id = ?').run(id);
  db.prepare('DELETE FROM parent_ai_conversations WHERE id = ?').run(id);
  json(res, 200, { success: true });
}

module.exports = { handleChat, handleConversationDelete, buildParentPrompt };
