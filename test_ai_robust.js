'use strict';
// 验证：AI hooks / 登录持久化(24h 滑动 + 30天自动登录) / 413 JSON / 字迹不清判错
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const BASE = 'http://127.0.0.1:8787';
const DB = path.join(__dirname, 'data', 'smartviso.db');
let pass = 0, fail = 0;
const ck = (n, ok, x = '') => { console.log((ok ? '  ok  ' : ' FAIL ') + n + (x ? ' :: ' + x : '')); ok ? pass++ : fail++; };

async function loginRaw(body) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, redirect: 'manual' });
  const sc = r.headers.get('set-cookie') || '';
  const m = sc.match(/sv_session=([^;]+)/);
  const age = (sc.match(/Max-Age=(\d+)/) || [])[1];
  return { status: r.status, cookie: m ? 'sv_session=' + m[1] : null, token: m ? m[1] : null, age: age ? Number(age) : null };
}

(async () => {
  console.log('=== 1. AI hooks（输出格式强制规范化） ===');
  const hooks = require('./src/ai_hooks');
  const ds = require('./src/deepseek');
  const g = ds.normalizeResult({
    student_name: '张三',
    problems: [
      { no: 1, expression: '1+1', student_answer: '2', correct_answer: '2', is_correct: 'true' },
      { no: 2, expression: '2+2', student_answer: '无法辨认（字迹不清）', correct_answer: '4', is_correct: true },
      { no: 3, expression: '3+3', student_answer: '6', correct_answer: '6', is_correct: 'yes', steps: '第一步\n第二步', diagram_svg: '<svg viewBox="0 0 10 10"><script>alert(1)</script><line x1="0" y1="0" x2="10" y2="10" stroke="red"/></svg>' },
    ],
  });
  ck('grade hook：problems 数组归一', Array.isArray(g.problems) && g.problems.length === 3);
  ck('字迹无法辨认 → 强制 is_correct=false', g.problems[1].is_correct === false, JSON.stringify(g.problems[1]));
  ck('字迹无法辨认 → analysis 标注原因', /无法辨认|字迹/.test(g.problems[1].analysis));
  ck('steps 字符串 → 数组', Array.isArray(g.problems[2].steps) && g.problems[2].steps.length === 2, JSON.stringify(g.problems[2].steps));
  ck('SVG 经 sanitize（去除 script）', g.problems[2].diagram.includes('<svg') && !/script/i.test(g.problems[2].diagram));
  const bad = ds.normalizeResult(null);
  ck('null 输入 → 返回合法空结构', Array.isArray(bad.problems) && bad.problems.length === 0);
  const f = ds.normalizeFreeProblems([{ no: 1, content: 'x', student_answer: '', correct_answer: 'x', is_correct: true }]);
  ck('未作答 → 判错', f[0].is_correct === false);
  const p = ds.normalizeParsed({ title: 't', questions: [{ content: 'q1', answer: 'a' }] });
  ck('parse hook：questions 归一', p.questions.length === 1 && p.questions[0].type === 'fill');
  const a = ds.normalizeAnswers({ answers: [{ no: 1, answer: '3' }, { no: 2, answer: '' }] });
  ck('answers hook：过滤空答案', a.length === 1);

  console.log('\n=== 2. 登录持久化 + 过期机制 ===');
  const db = new DatabaseSync(DB);
  const l1 = await loginRaw('username=teacher&password=123456');
  ck('默认登录：cookie Max-Age=86400（24h）', l1.age === 86400, 'age=' + l1.age);
  let row = db.prepare('SELECT remember, expires_at, last_used_at FROM sessions WHERE token = ?').get(l1.token);
  ck('默认登录：remember=0，过期≈24h 后', row && row.remember === 0 && Math.abs(row.expires_at - Date.now() - 86400000) < 60000, row ? String(row.expires_at - Date.now()) : '');
  const exp0 = row.expires_at;
  await new Promise((r) => setTimeout(r, 1100));
  const r1 = await fetch(BASE + '/teacher/dashboard', { headers: { Cookie: l1.cookie }, redirect: 'manual' });
  ck('访问页面成功 200', r1.status === 200, 'status=' + r1.status);
  const sc1 = r1.headers.get('set-cookie') || '';
  ck('每次操作回写 Set-Cookie 刷新 Max-Age', /Max-Age=86400/.test(sc1), sc1.slice(0, 120));
  row = db.prepare('SELECT expires_at FROM sessions WHERE token = ?').get(l1.token);
  ck('滑动续期：expires_at 被顺延', row.expires_at > exp0, `${exp0} -> ${row.expires_at}`);
  // 模拟过期
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(Date.now() - 1000, l1.token);
  const r2 = await fetch(BASE + '/teacher/dashboard', { headers: { Cookie: l1.cookie }, redirect: 'manual' });
  ck('过期后访问 → 302 回登录页', r2.status === 302 && (r2.headers.get('location') || '').includes('/login'), r2.status + ' ' + r2.headers.get('location'));

  const l2 = await loginRaw('username=teacher&password=123456&remember=1');
  ck('30天自动登录：cookie Max-Age=2592000', l2.age === 2592000, 'age=' + l2.age);
  const row2 = db.prepare('SELECT remember, expires_at FROM sessions WHERE token = ?').get(l2.token);
  ck('30天自动登录：remember=1，过期≈30天后', row2 && row2.remember === 1 && Math.abs(row2.expires_at - Date.now() - 30 * 86400000) < 60000, String(row2.expires_at - Date.now()));
  const r3 = await fetch(BASE + '/teacher/dashboard', { headers: { Cookie: l2.cookie }, redirect: 'manual' });
  const sc3 = r3.headers.get('set-cookie') || '';
  ck('30天会话每次操作续期（Set-Cookie Max-Age=2592000）', r3.status === 200 && /Max-Age=2592000/.test(sc3));
  // 登出立即失效
  const r4 = await fetch(BASE + '/logout', { headers: { Cookie: l2.cookie }, redirect: 'manual' });
  ck('logout → 302 到登录页并清除 Cookie', r4.status === 302 && /Max-Age=0/.test(r4.headers.get('set-cookie') || ''));
  const after = db.prepare('SELECT token FROM sessions WHERE token = ?').get(l2.token);
  ck('logout 后会话记录被删除', !after);
  // 清理
  db.prepare('DELETE FROM sessions WHERE token = ?').run(l1.token);
  db.close();

  console.log('\n=== 3. 超大请求 → JSON 413（不是 HTML/网络错误） ===');
  const l3 = await loginRaw('username=teacher&password=123456');
  try {
    const huge = JSON.stringify({ scan_id: 1, dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(31 * 1024 * 1024) });
    const rr = await fetch(BASE + '/api/ai/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: l3.cookie }, body: huge });
    const ct = rr.headers.get('content-type') || '';
    let j = null; try { j = await rr.json(); } catch (e) { /* ignore */ }
    ck('超大请求返回 413 JSON', rr.status === 413 && ct.includes('json') && j && j.success === false && j.code === 'PAYLOAD_TOO_LARGE', rr.status + ' ' + ct + ' ' + JSON.stringify(j).slice(0, 120));
  } catch (e) { ck('超大请求返回 413 JSON', false, e.message); }

  console.log('\npass:', pass, 'fail:', fail);
  process.exitCode = fail ? 1 : 0;
})();
