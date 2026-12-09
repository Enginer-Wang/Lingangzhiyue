'use strict';
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  return (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/)[1];
}
async function post(u, path, body) {
  const c = await login(u);
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + c }, body: JSON.stringify(body) });
  return r.json();
}
(async () => {
  console.log('task complete:', JSON.stringify(await post('teacher', '/api/task/complete', { id: 1 })));
  console.log('task delete:', JSON.stringify(await post('teacher', '/api/task/delete', { id: 999 })));
  console.log('student add:', JSON.stringify(await post('admin', '/api/student/add', { name: '测试学生', student_no: '20269999', class_id: 3 })));
  console.log('teacher add:', JSON.stringify(await post('admin', '/api/teacher/add', { name: '测试老师', subject_id: 2 })));
  console.log('class add:', JSON.stringify(await post('admin', '/api/class/add', { name: '七年级(5)班', grade: '七年级' })));
  console.log('parent bind:', JSON.stringify(await post('parent', '/api/parent/bind', { name: '李思远', student_no: '20260111' })));
  console.log('parent pwd wrong:', JSON.stringify(await post('parent', '/api/parent/password', { old_password: 'wrong', new_password: '123456' })));
  // 全页面冒烟
  const tc = await login('teacher');
  for (const p of ['/teacher/tasks','/teacher/cards','/teacher/essay','/teacher/reading','/teacher/question_bank/paper_center','/teacher/groups']) {
    const r = await fetch(BASE + p, { headers: { Cookie: 'sv_session=' + tc } });
    console.log(p, '->', r.status);
  }
  process.exit(0);
})();
