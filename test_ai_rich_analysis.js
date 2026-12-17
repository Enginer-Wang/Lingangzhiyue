'use strict';
// 验证：公式 / 解题步骤 / 图形辅助线 / 家长端左右视图
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const BASE = 'http://127.0.0.1:8787';
const DB = path.join(__dirname, 'data', 'smartviso.db');
const dataUrl = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '_testimg', 'math_geo.png')).toString('base64');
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

  console.log('=== 1. 资源 ===');
  for (const u of ['/assets/libs/katex/katex.min.js', '/assets/libs/katex/katex.min.css', '/assets/libs/katex/auto-render.min.js', '/assets/libs/katex/mhchem.min.js']) {
    const r = await fetch(BASE + u);
    ck('资源 ' + u, r.status === 200, 'status ' + r.status);
  }
  const fontR = await fetch(BASE + '/assets/libs/katex/fonts/KaTeX_Main-Regular.woff2');
  ck('KaTeX 字体可访问', fontR.status === 200, 'status ' + fontR.status);

  console.log('\n=== 2. 教师端：数学几何 + 公式 ===');
  const c = await post(tc, '/api/ai/scan/create', { title: '几何与代数综合练习', subject_id: 2, class_id: 3, total_files: 1 });
  ck('创建任务', c.body && c.body.success, JSON.stringify(c.body));
  const sid = c.body.scan_id;
  const a = await post(tc, '/api/ai/analyze', { scan_id: sid, dataUrl });
  ck('数学几何作业分析成功', a.body && a.body.success === true, a.body && (a.body.error || ''));
  if (a.body && a.body.success) {
    console.log('   summary:', String(a.body.summary || '').slice(0, 160));
    const ps = a.body.problems || [];
    console.log('   problems:', ps.length);
    for (const p of ps.slice(0, 5)) console.log('    #' + p.no, '|', p.question_type, '|', String(p.expression || '').slice(0, 55), '| steps:', (p.steps || []).length, '| diagram:', (p.diagram || '').length, '| correct:', String(p.correct_answer || '').slice(0, 50));
    ck('每题有 steps', ps.length > 0 && ps.some((p) => (p.steps || []).length > 0));
    ck('至少一题有图形 SVG', ps.some((p) => (p.diagram || '').length > 20), ps.filter((p) => p.diagram).map((p) => p.diagram.length).join(','));
    ck('解析中有 LaTeX 公式', ps.some((p) => /\$[^$]+\$|\\frac|\\angle/.test([p.analysis, p.steps, p.correct_answer].join(' '))));
  }
  const db = new DatabaseSync(DB);
  const it = db.prepare('SELECT * FROM ai_scan_items WHERE scan_id = ?').get(sid);
  if (it) {
    const q1 = db.prepare('SELECT * FROM ai_scan_questions WHERE item_id = ? ORDER BY no LIMIT 1').get(it.id);
    ck('DB 保存 steps / diagram', q1 && q1.steps && q1.steps.length > 2 && (q1.diagram || '').length > 0, JSON.stringify({ steps: (q1.steps || '').length, diagram: (q1.diagram || '').length }));
    const itemPage = await get(tc, '/teacher/ai-check/item?id=' + it.id);
    ck('教师原卷详情页含 KaTeX', itemPage.includes('/assets/libs/katex/katex.min.js'));
    ck('教师原卷详情页含 解题步骤', itemPage.includes('解题步骤'));
    ck('教师原卷详情页含 图形/辅助线', itemPage.includes('图形 / 辅助线示意'));
    ck('教师原卷详情页有 svg 图形', /class="ai-diagram"[\s\S]{0,200}<svg/i.test(itemPage));
    const report = await get(tc, '/teacher/ai-check/report?id=' + sid);
    ck('报告页含 KaTeX', report.includes('/assets/libs/katex/katex.min.js'));
  }
  db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(sid);
  db.prepare('DELETE FROM ai_scans WHERE id = ?').run(sid);

  console.log('\n=== 3. 家长端：数学几何 + 左右视图 ===');
  const pa = await post(pc, '/api/parent/analysis', { dataUrl, title: '几何与代数综合练习', subject: '数学' });
  ck('家长端数学几何作业分析成功', pa.body && pa.body.success === true, pa.body && (pa.body.error || ''));
  if (pa.body && pa.body.success) {
    const ps = pa.body.problems || [];
    console.log('   problems:', ps.length, '| steps:', ps.filter((p) => (p.steps || []).length).length, '| diagrams:', ps.filter((p) => p.diagram).length);
    const pg = await get(pc, '/parent/analysis/detail?id=' + pa.body.id);
    ck('家长详情页左右视图 pa-detail-grid', pg.includes('pa-detail-grid') && pg.includes('pa-detail-left') && pg.includes('pa-detail-right'));
    ck('家长详情页自适应媒体查询', pg.includes('@media(max-width:900px)'));
    ck('家长详情页含 KaTeX', pg.includes('/assets/libs/katex/katex.min.js'));
    ck('家长详情页含 解题步骤', pg.includes('解题步骤'));
    ck('家长详情页含 图形/辅助线', pg.includes('图形 / 辅助线示意'));
    ck('家长详情页有 svg 图形', /class="ai-diagram"[\s\S]{0,200}<svg/i.test(pg));
    const db2 = new DatabaseSync(DB);
    const qq = db2.prepare('SELECT * FROM parent_analysis_questions WHERE analysis_id = ? ORDER BY no LIMIT 1').get(pa.body.id);
    ck('DB parent_analysis_questions steps/diagram/question_type', qq && qq.steps && qq.steps.length > 2 && (qq.diagram || '').length > 0 && !!qq.question_type);
    db2.prepare('DELETE FROM parent_analysis_questions WHERE analysis_id = ?').run(pa.body.id);
    db2.prepare('DELETE FROM parent_analyses WHERE id = ?').run(pa.body.id);
    db2.close();
  }
  db.close();
  console.log('\npass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
