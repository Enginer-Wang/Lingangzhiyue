'use strict';
const fs = require('node:fs');
const BASE = 'http://127.0.0.1:8787';

async function login(u, pw = '123456') {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=' + pw, redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return { cookie: m ? 'sv_session=' + m[1] : null, status: r.status, location: r.headers.get('location'), body: await r.text() };
}

(async () => {
  console.log('=== 1. 教师 AI 作业分析页面 ===');
  const t = await login('teacher');
  console.log('teacher login status', t.status, '->', t.location);
  const auth = { Cookie: t.cookie };
  for (const p of ['/teacher/ai-check', '/teacher/ai-check/report?id=1', '/teacher/ai-check/item?id=1', '/teacher/scan', '/teacher/dashboard']) {
    const r = await fetch(BASE + p, { headers: auth, redirect: 'manual' });
    const txt = await r.text();
    console.log(p, '->', r.status, r.status === 302 ? r.headers.get('location') : ('len=' + txt.length));
  }

  console.log('\n=== 2. 家长端（学生功能已并入） ===');
  const p = await login('parent');
  console.log('parent login', p.status, '->', p.location);
  const pa = { Cookie: p.cookie };
  for (const path of ['/parent/home', '/parent/homework', '/parent/grades', '/parent/wrong', '/parent/report', '/parent/paper', '/parent/video', '/parent/profile']) {
    const r = await fetch(BASE + path, { headers: pa });
    const txt = await r.text();
    const hasErr = /服务器内部错误|ReferenceError|TypeError/.test(txt);
    console.log(path.padEnd(18), r.status, 'len=' + txt.length, hasErr ? 'HAS ERROR!' : 'ok');
  }
  for (const path of ['/parent/homework/detail?id=1']) {
    const r = await fetch(BASE + path, { headers: pa });
    const txt = await r.text();
    console.log(path.padEnd(24), r.status, 'len=' + txt.length, /服务器内部错误|Error/.test(txt) ? 'ERR' : 'ok');
  }

  console.log('\n=== 3. 学生端已下线 ===');
  for (const path of ['/student/login', '/student/dashboard', '/student/homework', '/student/wrong']) {
    const r = await fetch(BASE + path, { headers: pa, redirect: 'manual' });
    console.log(path, '->', r.status, r.headers.get('location'));
  }
  const s = await login('student');
  console.log('student login ->', s.status, s.location);

  console.log('\n=== 4. 错题本（家长端） ===');
  const wrong = await fetch(BASE + '/parent/wrong', { headers: pa }).then((r) => r.text());
  console.log('has 错题本:', wrong.includes('错题本'), '| rows:', (wrong.match(/wrong-item/g) || []).length);

  console.log('\n=== 5. AI 分析 API 真实调用（上传一张测试图片） ===');
  const imgPath = 'D:/Code/smart guide/data/二年级口算小测/二年级口算小测/1tmk3n51gy9r1aekzz1hl2ml4_0.jpg';
  const dataUrl = 'data:image/jpeg;base64,' + fs.readFileSync(imgPath).toString('base64');
  const cr = await fetch(BASE + '/api/ai/scan/create', { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify({ title: '接口测试任务' }) }).then((r) => r.json());
  console.log('scan create:', JSON.stringify(cr));
  const ar = await fetch(BASE + '/api/ai/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify({ scan_id: cr.scan_id, dataUrl }) }).then((r) => r.json());
  console.log('analyze success:', ar.success, 'name:', ar.student_name, 'score:', ar.score, 'problems:', ar.problems ? ar.problems.length : 0, 'ms:', ar.ms);
  if (ar.success) {
    const sum = await fetch(BASE + '/api/ai/scan/summary', { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify({ scan_id: cr.scan_id }) }).then((r) => r.json());
    console.log('summary questions:', sum.questions.length, JSON.stringify(sum.questions));
    console.log('report page:', (await fetch(BASE + '/teacher/ai-check/report?id=' + cr.scan_id, { headers: auth })).status);
  }
})();
