'use strict';
// 验证：教师端布置作业（字段完整 / 截止日期 / 学科 / 班级 / 作业类型）+ 标准答案 AI 识别与回填
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const BASE = 'http://127.0.0.1:8787';
const DB_PATH = path.join(__dirname, 'data', 'smartviso.db');

async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then((r) => r.text());

(async () => {
  const cookie = await login('teacher');
  let pass = 0, fail = 0;
  const ck = (name, ok, extra = '') => { console.log((ok ? '  ok  ' : ' FAIL ') + name + (extra ? ' :: ' + extra : '')); ok ? pass++ : fail++; };

  console.log('=== 1. 布置作业页面（按钮/字段/脚本） ===');
  const page = await get(cookie, '/teacher/homework');
  ck('页面能打开', page.includes('在线作业'));
  ck('发布在线作业按钮存在', page.includes('id="toggleCreate"'));
  ck('创建面板存在', page.includes('id="createPanel"'));
  ck('点击脚本存在（toggle hidden）', page.includes("panel.classList.toggle('hidden')"));
  // 内联脚本语法（之前正则里的 \n 变成真实换行导致整段 JS 不执行 → 按钮点不动）
  let okScript = true, err = '';
  for (const m of page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) { try { new Function(m[1]); } catch (e) { okScript = false; err = e.message; } }
  ck('内联脚本语法正确（按钮可点击的前提）', okScript, err);
  ck('截止日期字段', page.includes('id="hwDeadline"'));
  ck('学科选择', page.includes('id="hwSubject"'));
  ck('班级选择', page.includes('id="hwClass"'));
  ck('作业类型', page.includes('id="hwKind"'));
  ck('标准答案上传', page.includes('id="hwAnsFile"'), 'hwAnsFile');
  ck('默认截止时间 JS', page.includes("dl.value = d.getFullYear()"));

  console.log('\n=== 2. 发布作业（带 kind / answer_image） ===');
  const questions = [
    { type: 'fill', content: '24 ÷ 8 = ____', answer: '', score: 20, options: [], analysis: '' },
    { type: 'fill', content: '7 × 6 = ____', answer: '', score: 20, options: [], analysis: '' },
    { type: 'fill', content: '45 ÷ 5 = ____', answer: '', score: 20, options: [], analysis: '' },
    { type: 'fill', content: '9 × 9 = ____', answer: '', score: 20, options: [], analysis: '' },
    { type: 'fill', content: '56 ÷ 7 = ____', answer: '', score: 20, options: [], analysis: '' },
  ];
  const created = await post(cookie, '/api/homework/create', {
    title: '【测试】标准答案验证作业', subject_id: 2, class_id: 3, deadline: '2026-12-18T23:00', total_score: 100,
    mode: 'photo', kind: '口算练习', questions,
  });
  ck('创建成功', created.success === true, JSON.stringify(created));
  const hwId = created.id;

  const detail0 = await get(cookie, '/teacher/homework/detail?id=' + hwId);
  ck('详情页显示作业类型', detail0.includes('口算练习'));
  ck('详情页有上传标准答案入口', detail0.includes('id="hwAnsReFile"'));
  ck('详情页含 hw.kind 标题', detail0.includes('【测试】标准答案验证作业'));

  // 列出今天作业
  const list = await get(cookie, '/teacher/homework');
  ck('今日列表包含新作业', list.includes('【测试】标准答案验证作业'));

  console.log('\n=== 3. AI 识别标准答案 + 保存回填 ===');
  const imgFile = path.join(__dirname, 'public', 'images', 'ai-uploads', '2nj-kousuan', '1tmk3n51gy9r1aekzz1hl2ml4_0.jpg');
  const dataUrl = 'data:image/jpeg;base64,' + fs.readFileSync(imgFile).toString('base64');
  const ai = await post(cookie, '/api/homework/ai-answers', { homework_id: hwId, dataUrl });
  ck('AI 识别标准答案成功', ai.success === true, ai.error || ('答案数 ' + (ai.answers || []).length + ', image ' + ai.image_path));
  if (ai.success) {
    console.log('   answers:', JSON.stringify(ai.answers).slice(0, 400));
    const saved = await post(cookie, '/api/homework/save-answers', { homework_id: hwId, answers: ai.answers, image_path: ai.image_path });
    ck('保存标准答案', saved.success === true && saved.updated > 0, JSON.stringify(saved));
    const detail1 = await get(cookie, '/teacher/homework/detail?id=' + hwId);
    ck('详情页出现标准答案图', detail1.includes(ai.image_path || '###'));
    ck('详情页有解析/答案', detail1.includes('参考答案'));
    const db = new DatabaseSync(DB_PATH);
    const filled = db.prepare("SELECT COUNT(*) c FROM questions WHERE homework_id = ? AND answer <> ''").get(hwId).c;
    ck('题目答案已回填 (' + filled + ' 题)', filled > 0);
    db.close();
  }

  // 清理测试作业
  const db = new DatabaseSync(DB_PATH);
  const qids = db.prepare('SELECT id FROM questions WHERE homework_id = ?').all(hwId).map((r) => r.id);
  for (const qid of qids) { db.prepare('DELETE FROM wrong_questions WHERE question_id = ?').run(qid); db.prepare('DELETE FROM submission_answers WHERE question_id = ?').run(qid); }
  db.prepare('DELETE FROM submissions WHERE homework_id = ?').run(hwId);
  db.prepare('DELETE FROM questions WHERE homework_id = ?').run(hwId);
  db.prepare('DELETE FROM homework WHERE id = ?').run(hwId);
  db.close();
  console.log('\ncleanup done. pass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
