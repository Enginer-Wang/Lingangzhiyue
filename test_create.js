'use strict';
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  return (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/)[1];
}
(async () => {
  const c = await login('teacher');
  const essay = await fetch(BASE + '/api/essay/create', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + c }, body: JSON.stringify({ title: '难忘的一天', class_id: 3, subject_id: 1 }) }).then(r => r.json());
  console.log('essay create:', JSON.stringify(essay));
  const task = await fetch(BASE + '/api/task/create', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + c }, body: JSON.stringify({ title: '第八单元数学周测', type: 'ai', subject_id: 2, class_id: 3 }) }).then(r => r.json());
  console.log('task create:', JSON.stringify(task));
  process.exit(0);
})();
