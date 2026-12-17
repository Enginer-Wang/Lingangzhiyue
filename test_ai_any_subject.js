'use strict';
// 验证：AI 作业分析支持所有学科（按学科+任务名批改）、进度/防重复点击、家长端分析
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const BASE = 'http://127.0.0.1:8787';
const DB = path.join(__dirname, 'data', 'smartviso.db');

async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then((r) => r.text());
const img = (name) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '_testimg', name)).toString('base64');

let pass = 0, fail = 0;
const ck = (name, ok, extra = '') => { console.log((ok ? '  ok  ' : ' FAIL ') + name + (extra ? ' :: ' + extra : '')); ok ? pass++ : fail++; };

(async () => {
  const tc = await login('teacher');
  const pc = await login('parent');

  console.log('=== 1. 教师端页面 ===');
  const page = await get(tc, '/teacher/ai-check');
  ck('页面有分析任务名称输入', page.includes('id="aiTitle"'));
  ck('名称不再默认「二年级口算小测」', !page.includes('value="二年级口算小测"'));
  ck('页面含所有学科说明', page.includes('语文 / 数学 / 英语'));
  ck('进度文字元素', page.includes('id="aiProgressText"'));
  ck('页面含 __LIVE_SCAN', page.includes('__LIVE_SCAN'));

  console.log('\n=== 2. 教师端：语文古诗默写（按学科+任务名） ===');
  const c1 = await post(tc, '/api/ai/scan/create', { title: '第三单元古诗文默写', subject_id: 1, class_id: 3, total_files: 1 });
  ck('创建语文分析任务', c1.body && c1.body.success === true, JSON.stringify(c1.body));
  const scan1 = c1.body.scan_id;
  const busy = await post(tc, '/api/ai/scan/create', { title: '另一个任务', subject_id: 2, total_files: 1 });
  ck('上一任务未完成时再次创建 → busy 拒绝', busy.body && busy.body.success === false && busy.body.busy === true, JSON.stringify(busy.body).slice(0, 160));
  const a1 = await post(tc, '/api/ai/analyze', { scan_id: scan1, dataUrl: img('chinese_poem.png') });
  ck('语文作业 AI 分析成功', a1.body && a1.body.success === true, (a1.body && (a1.body.error || '')) + ' | problems=' + (a1.body && a1.body.problems ? a1.body.problems.length : '-'));
  if (a1.body && a1.body.success) {
    console.log('    summary:', String(a1.body.summary || '').slice(0, 120));
    console.log('    sample:', JSON.stringify(a1.body.problems.slice(0, 2)).slice(0, 400));
    ck('识别到多道题（不是 0 题）', a1.body.problems.length >= 4, String(a1.body.problems.length));
  }
  const p1 = await post(tc, '/api/ai/scan/progress', { scan_id: scan1 });
  ck('进度：done 1/1 100%', p1.body.status === 'done' && p1.body.processed === 1 && p1.body.percent === 100, JSON.stringify(p1.body));

  console.log('\n=== 3. 教师端：英语单词默写 ===');
  const c2 = await post(tc, '/api/ai/scan/create', { title: 'Unit 3 单词默写', subject_id: 3, class_id: 3, total_files: 1 });
  ck('完成上一任务后可创建新任务', c2.body && c2.body.success === true, JSON.stringify(c2.body));
  const a2 = await post(tc, '/api/ai/analyze', { scan_id: c2.body.scan_id, dataUrl: img('english_words.png') });
  ck('英语作业 AI 分析成功', a2.body && a2.body.success === true, (a2.body && (a2.body.error || '')) + ' | problems=' + (a2.body && a2.body.problems ? a2.body.problems.length : '-'));
  if (a2.body && a2.body.success) {
    console.log('    summary:', String(a2.body.summary || '').slice(0, 120));
    console.log('    sample:', JSON.stringify(a2.body.problems.slice(0, 2)).slice(0, 400));
    ck('英语识别到多道题', a2.body.problems.length >= 4, String(a2.body.problems.length));
    ck('英语题有错题判断（hospitel 拼错）', a2.body.problems.some((p) => p.is_correct === false));
  }

  console.log('\n=== 4. 报告页 / 详情页 ===');
  const report = await get(tc, '/teacher/ai-check/report?id=' + scan1);
  ck('语文报告页正常', report.includes('AI 分析报告'), 'len=' + report.length);
  const db = new DatabaseSync(DB);
  const row = db.prepare('SELECT * FROM ai_scan_items WHERE scan_id = ?').get(scan1);
  ck('语文 scan_items 有数据', !!row, row ? ('score=' + row.score + ' correct=' + row.correct_count + ' wrong=' + row.wrong_count) : '');
  if (row) {
    const detail = await get(tc, '/teacher/ai-check/item?id=' + row.id);
    ck('原卷详情页正常', detail.includes('逐题 AI 批改'));
    ck('详情页不再硬加 "= ?"', !detail.includes(' = ?</div>'));
    const q = db.prepare('SELECT * FROM ai_scan_questions WHERE item_id = ? LIMIT 1').get(row.id);
    console.log('    question_type:', q ? q.question_type : '(none)', '| expression:', q ? String(q.expression).slice(0, 50) : '');
  }
  // 语文/英语扫描全部清理（保留用户原有记录）
  for (const sid of [scan1, c2.body.scan_id]) {
    db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(sid);
    db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(sid);
    db.prepare('DELETE FROM ai_scans WHERE id = ?').run(sid);
  }
  db.close();

  console.log('\n=== 5. 家长端 /parent/analysis ===');
  const paPage = await get(pc, '/parent/analysis');
  ck('页面含学科选择', paPage.includes('id="paSubject"'));
  ck('页面含进度条', paPage.includes('id="paProgress"'));
  ck('页面含补充说明', paPage.includes('id="paHint"'));
  const pa = await post(pc, '/api/parent/analysis', { dataUrl: img('chinese_poem.png'), title: '第三单元古诗默写', subject: '语文', hint: '第三单元古诗词默写' });
  ck('家长端语文作业分析成功', pa.body && pa.body.success === true, (pa.body && (pa.body.error || '')) + ' | problems=' + (pa.body && pa.body.problems ? pa.body.problems.length : '-'));
  if (pa.body && pa.body.success) {
    console.log('    subject:', pa.body.subject, '| score:', pa.body.score, '| title:', pa.body.title);
    console.log('    summary:', String(pa.body.summary || '').slice(0, 120));
  }
  if (pa.body && pa.body.success) {
    const db2 = new DatabaseSync(DB);
    db2.prepare('DELETE FROM parent_analysis_questions WHERE analysis_id = ?').run(pa.body.id);
    db2.prepare('DELETE FROM parent_analyses WHERE id = ?').run(pa.body.id);
    db2.close();
  }

  console.log('\npass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
