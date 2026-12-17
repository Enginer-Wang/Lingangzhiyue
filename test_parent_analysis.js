'use strict';
// 家长端自主作业分析：页面 + 上传分析 API + 详情页
const fs = require('node:fs');
const BASE = 'http://127.0.0.1:8787';
const IMG = 'D:/Code/smart guide/data/二年级口算小测/二年级口算小测/1tmk3n51gy9r1aekzz1hl2ml4_0.jpg';

async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}

(async () => {
  const pc = await login('parent');
  const page = await fetch(BASE + '/parent/analysis', { headers: { Cookie: pc } }).then((r) => r.text());
  console.log('page len', page.length, '| 作业分析:', page.includes('作业分析'), '| 上传按钮:', page.includes('paStart'), '| 自助分析:', page.includes('自助分析'));

  const dataUrl = 'data:image/jpeg;base64,' + fs.readFileSync(IMG).toString('base64');
  const res = await fetch(BASE + '/api/parent/analysis', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: pc },
    body: JSON.stringify({ dataUrl, title: '口算练习（家长自主分析）' }),
  }).then((r) => r.json());
  console.log('analyze:', res.success, res.success ? `id=${res.id} score=${res.score} correct=${res.correct_count} wrong=${res.wrong_count} name=${res.student_name} problems=${res.problems.length}` : res.error);
  if (res.success) {
    console.log('sample:', JSON.stringify(res.problems[0]).slice(0, 260));
    const d = await fetch(BASE + '/parent/analysis/detail?id=' + res.id, { headers: { Cookie: pc } }).then((r) => r.text());
    console.log('detail len', d.length, '| AI 解析:', d.includes('AI 解析'), '| 图片:', d.includes(res.image_path), '| 逐题:', d.includes('逐题作答分析'));
    const list = await fetch(BASE + '/parent/analysis', { headers: { Cookie: pc } }).then((r) => r.text());
    console.log('list includes record:', list.includes('口算练习（家长自主分析）'));
  }

  // 权限：教师不可调用
  const tc = await login('teacher');
  const deny = await fetch(BASE + '/api/parent/analysis', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: tc }, body: JSON.stringify({ dataUrl }) }).then((r) => r.status);
  console.log('teacher access /api/parent/analysis ->', deny, '(应 401)');

  const nav = await fetch(BASE + '/parent/home', { headers: { Cookie: pc } }).then((r) => r.text());
  console.log('parent nav has 作业分析:', nav.includes('/parent/analysis'), '| quick card:', nav.includes('自主上传作业照片分析'));
})();
