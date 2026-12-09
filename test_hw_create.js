'use strict';
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  return (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/)[1];
}
(async () => {
  const cookie = await login('teacher');
  const payload = {
    title: '单元测试·勾股定理',
    subject_id: 2, class_id: 3, deadline: '2026-12-15T18:00:00', mode: 'online',
    questions: [
      { type: 'choice', content: '直角三角形的两直角边为3和4，斜边为？', answer: 'C', score: 5 },
      { type: 'fill', content: 'a^2 + b^2 = ____', answer: 'c^2', score: 5 },
    ],
  };
  const cr = await fetch(BASE + '/api/homework/create', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + cookie }, body: JSON.stringify(payload) });
  const cd = await cr.json();
  console.log('create:', JSON.stringify(cd));
  const id = cd.id;
  const dr = await fetch(BASE + '/teacher/homework/detail?id=' + id, { headers: { Cookie: 'sv_session=' + cookie } });
  const dt = await dr.text();
  console.log('detail status:', dr.status, 'has title:', dt.includes('勾股定理'), 'len:', dt.length);
  process.exit(0);
})();
