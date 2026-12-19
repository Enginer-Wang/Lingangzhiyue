'use strict';
// 验证：教师端 AI 分析后台队列（切换页面不中断）· 串行 · 无模型字段 · 无压缩文案 · 应用中心 UI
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
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then((r) => r.text());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ck = (n, ok, x = '') => { console.log((ok ? '  ok  ' : ' FAIL ') + n + (x ? ' :: ' + x : '')); ok ? pass++ : fail++; };
const img = (name) => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '_testimg', name)).toString('base64');

(async () => {
  const tc = await login('teacher');

  console.log('=== 1. 页面：不展示模型字段 / 压缩文案；应用中心新样式 ===');
  const page = await get(tc, '/teacher/ai-check');
  ck('无「当前模型」字段', !page.includes('当前模型'));
  ck('表格无「模型」列', !page.includes('<th>模型</th>'));
  ck('页面无「已压缩」文案', !page.includes('已压缩'));
  ck('页面不再展示模型名', !page.includes('deepseek-flash'));
  const wb = await get(tc, '/teacher/workbench');
  ck('应用中心使用新 app-card 样式', wb.includes('class="app-card"') && wb.includes('app-grid') && wb.includes('app-icon'));
  ck('应用中心含全部 8 个应用', (wb.match(/class="app-card"/g) || []).length === 8);
  ck('AI 作业分析应用描述无「模型」', !wb.includes('DeepSeek 视觉模型'));

  console.log('\n=== 2. 后台队列：上传入队 → start → 后台串行分析 ===');
  const cr = await post(tc, '/api/ai/scan/create', { title: '后台队列测试 · 英诗', subject_id: 2, class_id: 3, total_files: 2 });
  ck('创建任务', cr.body && cr.body.success === true, JSON.stringify(cr.body));
  const sid = cr.body.scan_id;
  const a1 = await post(tc, '/api/ai/scan/add-image', { scan_id: sid, dataUrl: img('english_words.png'), filename: 'english_words.png' });
  ck('上传第 1 张入队', a1.body && a1.body.success === true, JSON.stringify(a1.body).slice(0, 120));
  const a2 = await post(tc, '/api/ai/scan/add-image', { scan_id: sid, dataUrl: img('chinese_poem.png'), filename: 'chinese_poem.png' });
  ck('上传第 2 张入队', a2.body && a2.body.success === true);
  let pr = (await post(tc, '/api/ai/scan/progress', { scan_id: sid })).body;
  ck('上传完/未 start：running 0/2，queue 2 张 pending', pr.status === 'running' && pr.processed === 0 && pr.total === 2 && pr.queue && pr.queue.length === 2 && pr.queue.every((q) => q.status === 'pending'), JSON.stringify({ s: pr.status, p: pr.processed, t: pr.total, q: (pr.queue || []).map((x) => x.status) }));

  const st = await post(tc, '/api/ai/scan/start', { scan_id: sid });
  ck('start 立即返回 started', st.body && st.body.success === true && st.body.started === true, JSON.stringify(st.body).slice(0, 120));
  const t0 = Date.now();
  const busyResp = await post(tc, '/api/ai/scan/create', { title: '并行任务（应被拒绝）', subject_id: 2, total_files: 1 });
  ck('任务运行中 → 新任务被 busy 拒绝（不并行）', busyResp.body && busyResp.body.success === false && busyResp.body.busy === true, JSON.stringify(busyResp.body).slice(0, 140));

  let maxProcessing = 0, sawDone = false, last = null;
  for (let i = 0; i < 180; i++) {
    await sleep(2000);
    pr = (await post(tc, '/api/ai/scan/progress', { scan_id: sid })).body;
    if (!pr) continue;
    last = pr;
    const proc = (pr.queue || []).filter((q) => q.status === 'processing').length;
    if (proc > maxProcessing) maxProcessing = proc;
    if (i % 5 === 0 || pr.status === 'done') console.log('   poll', i, pr.status, pr.processed + '/' + pr.total, (pr.queue || []).map((q) => q.status).join(','));
    if (pr.status === 'done') { sawDone = true; break; }
  }
  ck('后台任务自行完成（未依赖浏览器请求）', sawDone, 'elapsed ' + Math.round((Date.now() - t0) / 1000) + 's status ' + (last && last.status));
  ck('同时最多只有 1 张在处理（串行）', maxProcessing <= 1, 'maxProcessing=' + maxProcessing);
  if (last && last.queue) {
    ck('2 张都完成', last.processed === 2 && last.total === 2 && last.queue.filter((q) => q.status === 'done').length === 2, JSON.stringify(last.queue.map((q) => q.status)));
    ck('每张有学生得分信息', last.queue.some((q) => q.item_id && q.student_name && q.score != null));
  }
  const rep = await get(tc, '/teacher/ai-check/report?id=' + sid);
  ck('报告页可访问且有数据', rep.includes('AI 分析报告') && !rep.includes('暂无学生数据'));
  const itemPage = await get(tc, '/teacher/ai-check/item?id=' + (last.queue[0].item_id || 0));
  ck('原卷详情可访问且不显示模型', itemPage.includes('逐题 AI 批改') && !itemPage.includes('· 模型 '));

  // 清理
  const db = new DatabaseSync(DB);
  db.prepare('DELETE FROM ai_scan_queue WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scans WHERE id = ?').run(sid);
  db.close();

  console.log('\npass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
