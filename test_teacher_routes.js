'use strict';
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  return (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/)[1];
}
(async () => {
  const c = await login('teacher');
  const routes = ['/teacher/dashboard','/teacher/workbench','/teacher/learning_analytics','/teacher/risk_students','/teacher/grading_records','/teacher/tasks','/teacher/homework','/teacher/scan','/teacher/essay','/teacher/reading','/teacher/classes','/teacher/question_bank','/teacher/question_bank/paper_center','/teacher/groups','/teacher/combo_list','/teacher/video_courses','/game/random_picker','/teacher/dashboard?page=game','/teacher/dashboard?page=shixiaozhi'];
  let fail = 0;
  for (const p of routes) {
    const r = await fetch(BASE + p, { headers: { Cookie: 'sv_session=' + c } });
    const t = await r.text();
    const ok = r.status === 200 && t.includes('<!DOCTYPE html>') && !t.includes('<title>404</title>');
    if (!ok) fail++;
    console.log(`${ok ? '  ok ' : ' FAIL'} ${p.padEnd(42)} -> ${r.status} (${t.length}b)`);
  }
  console.log(fail === 0 ? '\n全部通过 ✔' : `\n${fail} 失败 ✘`);
  process.exit(fail ? 1 : 0);
})();
