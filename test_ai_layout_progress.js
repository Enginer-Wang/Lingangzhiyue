'use strict';
// 验证：max_tokens=1M（自动按 API 上限降级）、教师报告进度条、自适应布局、家长端上传 UI
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const BASE = 'http://127.0.0.1:8787';
const DB = path.join(__dirname, 'data', 'smartviso.db');
const ds = require('./src/deepseek');

async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return 'sv_session=' + m[1];
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then((r) => r.text());
let pass = 0, fail = 0;
const ck = (n, ok, x = '') => { console.log((ok ? '  ok  ' : ' FAIL ') + n + (x ? ' :: ' + x : '')); ok ? pass++ : fail++; };

(async () => {
  const tc = await login('teacher');
  const pc = await login('parent');
  const db = new DatabaseSync(DB);

  console.log('=== 1. max_tokens 1M ===');
  const src = fs.readFileSync(path.join(__dirname, 'src', 'deepseek.js'), 'utf8');
  ck('分析调用使用 max_tokens: 1000000', (src.match(/max_tokens: 1000000/g) || []).length >= 3, String((src.match(/max_tokens: 1000000/g) || []).length));
  try {
    const r = await ds.chatCompletion([{ role: 'user', content: '只回复 OK' }], { max_tokens: 1000000, timeoutMs: 30000 });
    ck('1M max_tokens 请求成功（超出上限自动降级重试）', String(r.content).includes('OK'), JSON.stringify(String(r.content)).slice(0, 60));
  } catch (e) { ck('1M max_tokens 请求成功（超出上限自动降级重试）', false, e.message); }

  console.log('\n=== 2. 家长端上传照片 UI ===');
  const paPage = await get(pc, '/parent/analysis');
  ck('上传卡片 pa-upload', paPage.includes('pa-upload') && paPage.includes('id="paUpload"'));
  ck('文件名 + 预览元素', paPage.includes('id="paFileName"') && paPage.includes('id="paPreview"'));
  ck('拖拽提示文案', paPage.includes('把照片拖到这里'));
  ck('必填星号', paPage.includes('pa-req'));
  ck('上传卡片样式（虚线/圆角）', paPage.includes('border:1.5px dashed #93c5fd'));

  console.log('\n=== 3. 自适应布局（长解析 → 上下堆叠） ===');
  const parent = db.prepare("SELECT id FROM users WHERE username='parent'").get();
  const child = db.prepare('SELECT student_id FROM parent_children WHERE parent_id = ? LIMIT 1').get(parent.id);
  // 3a. 短记录（左右）
  const insRec = db.prepare(`INSERT INTO parent_analyses (parent_id, student_id, title, image_path, student_name, subject, score, total, correct_count, wrong_count, summary, knowledge_points, model, raw_json, created_at)
    VALUES (?, ?, ?, '', '测试学生', '数学', 80, 100, 8, 2, '测试', '[]', 'deepseek-flash', '{}', '2026-12-17 23:00:00')`);
  const shortId = insRec.run(parent.id, child.student_id, '短解析布局测试').lastInsertRowid;
  const insQ = db.prepare(`INSERT INTO parent_analysis_questions (analysis_id, no, question_type, content, student_answer, correct_answer, is_correct, analysis, steps, diagram) VALUES (?, ?, '计算', ?, '3', '3', 1, ?, ?, '')`);
  insQ.run(shortId, 1, '24÷8=____', '短线解析', JSON.stringify(['一步']));
  const shortHtml = await get(pc, '/parent/analysis/detail?id=' + shortId);
  ck('短解析：默认左右布局（无 is-stacked）', shortHtml.includes('pa-detail-grid') && !/class="pa-detail-grid[^"]*is-stacked/.test(shortHtml));
  ck('布局切换按钮存在', shortHtml.includes('paLayoutToggle'));
  // 3b. 长记录（上下）
  const longId = insRec.run(parent.id, child.student_id, '长解析布局测试').lastInsertRowid;
  const longText = '这是一段很长的解析内容，包含完整的解题步骤与推导过程，用来模拟压轴题、长篇阅读理解等复杂题目的详细讲解。'.repeat(10);
  const insQLong = db.prepare(`INSERT INTO parent_analysis_questions (analysis_id, no, question_type, content, student_answer, correct_answer, is_correct, analysis, steps, diagram) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (let i = 1; i <= 8; i++) {
    insQLong.run(longId, i, '解答题', longText.slice(0, 300), longText.slice(0, 80), longText.slice(0, 80), i % 3 !== 0 ? 1 : 0, longText, JSON.stringify([longText, longText, longText]), '');
  }
  const longHtml = await get(pc, '/parent/analysis/detail?id=' + longId);
  ck('长解析：自动切换为上下布局（is-stacked）', /class="pa-detail-grid[^"]*is-stacked/.test(longHtml));
  ck('长解析页面仍可切换', longHtml.includes('切换为左右布局'));
  db.prepare('DELETE FROM parent_analysis_questions WHERE analysis_id IN (?, ?)').run(shortId, longId);
  db.prepare('DELETE FROM parent_analyses WHERE id IN (?, ?)').run(shortId, longId);

  console.log('\n=== 4. 教师端报告页进度条 ===');
  const cr = await post(tc, '/api/ai/scan/create', { title: '进度条测试任务', subject_id: 2, class_id: 3, total_files: 3 });
  ck('创建 3 张进度任务', cr.body && cr.body.success === true, JSON.stringify(cr.body));
  const scanId = cr.body.scan_id;
  const rep = await get(tc, '/teacher/ai-check/report?id=' + scanId);
  ck('报告页显示 分析进度', rep.includes('分析进度'));
  ck('报告页有进度条元素', rep.includes('id="repBar"') && rep.includes('id="repProgText"'));
  ck('报告页显示 0 / 3 张（0%）', rep.includes('0 / 3 张（0%）'));
  ck('分析中自动刷新提示', rep.includes('每 2 秒自动刷新进度'));
  ck('上传页进度条仍存在', (await get(tc, '/teacher/ai-check')).includes('id="aiProgressText"'));
  // 清理
  db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(scanId);
  db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(scanId);
  db.prepare('DELETE FROM ai_scans WHERE id = ?').run(scanId);
  db.close();

  console.log('\npass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
