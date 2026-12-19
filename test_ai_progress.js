'use strict';
// 验证：多图分析进度 / 忙锁 / 中断恢复
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const BASE = 'http://127.0.0.1:8787';
const DB = path.join(__dirname, 'data', 'smartviso.db');
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return 'sv_session=' + m[1];
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const img = (n) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '_testimg', n)).toString('base64');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ck = (n, ok, x = '') => { console.log((ok ? '  ok  ' : ' FAIL ') + n + (x ? ' :: ' + x : '')); ok ? pass++ : fail++; };

(async () => {
  const c = await login('teacher');
  console.log('=== 多图任务 ===');
  const cr = await post(c, '/api/ai/scan/create', { title: '多学科综合练习', subject_id: 2, class_id: 3, total_files: 2 });
  ck('创建 2 张任务', cr.success && cr.total_files === 2, JSON.stringify(cr));
  const sid = cr.scan_id;
  let pr = await post(c, '/api/ai/scan/progress', { scan_id: sid });
  ck('刚开始：running 0/2 0%', pr.status === 'running' && pr.processed === 0 && pr.total === 2, JSON.stringify(pr));
  const a = await post(c, '/api/ai/analyze', { scan_id: sid, dataUrl: img('chinese_poem.png') });
  ck('第 1 张分析成功', a.success === true, a.error || '');
  pr = await post(c, '/api/ai/scan/progress', { scan_id: sid });
  ck('第 1 张后：running 1/2 50%', pr.status === 'running' && pr.processed === 1 && pr.percent === 50, JSON.stringify(pr));
  const b2 = await post(c, '/api/ai/scan/create', { title: '再来一个', subject_id: 1, total_files: 1 });
  ck('分析中再次点击 → busy 拒绝', b2.success === false && b2.busy === true, JSON.stringify(b2).slice(0, 140));
  const b = await post(c, '/api/ai/analyze', { scan_id: sid, dataUrl: img('english_words.png') });
  ck('第 2 张分析成功', b.success === true, b.error || '');
  pr = await post(c, '/api/ai/scan/progress', { scan_id: sid });
  ck('第 2 张后：done 2/2 100%', pr.status === 'done' && pr.processed === 2 && pr.percent === 100, JSON.stringify(pr));

  // 清理
  const db = new DatabaseSync(DB);
  db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scans WHERE id = ?').run(sid);
  db.close();

  console.log('\n=== 中断恢复 ===');
  const cr2 = await post(c, '/api/ai/scan/create', { title: '中断测试', subject_id: 1, total_files: 2 });
  ck('创建中断测试任务', cr2.success === true, JSON.stringify(cr2));
  await sleep(16500);
  const pr2 = await post(c, '/api/ai/scan/progress', { scan_id: cr2.scan_id });
  ck('无活动 16.5 秒后 → interrupted', pr2.status === 'interrupted', JSON.stringify(pr2));
  const cr3 = await post(c, '/api/ai/scan/create', { title: '重新开始', subject_id: 1, total_files: 1 });
  ck('中断后可创建新任务', cr3.success === true, JSON.stringify(cr3));
  // 清理
  const db2 = new DatabaseSync(DB);
  for (const id of [cr2.scan_id, cr3.scan_id]) {
    db2.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(id);
    db2.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(id);
    db2.prepare('DELETE FROM ai_scans WHERE id = ?').run(id);
  }
  db2.close();
  console.log('\npass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
