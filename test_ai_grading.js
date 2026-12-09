'use strict';
// AI 批改闭环测试
const BASE = 'http://127.0.0.1:8787';

async function login(username) {
  const res = await fetch(BASE + '/login', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'username=' + username + '&password=123456', redirect: 'manual',
  });
  const m = (res.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m[1];
}

(async () => {
  const cookie = await login('student');
  console.log('student cookie:', cookie ? 'ok' : 'MISSING');
  const answers = [
    { question_id: 12, answer: 'B' },
    { question_id: 13, answer: '正确' },
    { question_id: 14, answer: '5' },
    { question_id: 15, answer: 'x=4' },
  ];
  const res = await fetch(BASE + '/api/homework/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + cookie },
    body: JSON.stringify({ homework_id: 4, answers }),
  });
  const d = await res.json();
  console.log('submit result:', JSON.stringify(d));
  process.exit(0);
})();
