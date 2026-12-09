'use strict';
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  return (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/)[1];
}
(async () => {
  // 1. 教师批量扫描批改
  const tc = await login('teacher');
  const batch = await fetch(BASE + '/api/scan/batch', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + tc }, body: JSON.stringify({ title: '有理数运算·课堂练习', class_id: 3, subject_id: 0 }) }).then(r => r.json());
  console.log('scan batch:', JSON.stringify({ success: batch.success, scan_id: batch.scan_id, subject_id: batch.subject_id, students: batch.results && batch.results.length, sample: batch.results && batch.results[0] }));

  // 2. 班级分析
  const analysis = await fetch(BASE + '/api/scan/class_analysis', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'sv_session=' + tc }, body: JSON.stringify({ scan_id: batch.scan_id }) }).then(r => r.json());
  console.log('class analysis:', JSON.stringify({ qs: analysis.questions && analysis.questions.length, need_explain: (analysis.need_explain || []).map(x => x.idx) }));

  // 3. 页面渲染
  for (const p of ['/teacher/scan', '/teacher/scan/class?id=' + batch.scan_id, '/teacher/scan/student?id=1']) {
    const r = await fetch(BASE + p, { headers: { Cookie: 'sv_session=' + tc } });
    const t = await r.text();
    console.log(p, '->', r.status, t.length, 'b');
  }
  // 4. 学生/家长权限页
  const sc = await login('student');
  const sr = await fetch(BASE + '/student/scan/detail?id=1', { headers: { Cookie: 'sv_session=' + sc } });
  const st = await sr.text();
  console.log('/student/scan/detail?id=1 ->', sr.status, st.length, 'b', '| 隐藏答案(无"正确答案"):', !st.includes('正确答案'));
  const pc = await login('parent');
  const pr = await fetch(BASE + '/parent/scan/detail?id=1', { headers: { Cookie: 'sv_session=' + pc } });
  console.log('/parent/scan/detail?id=1 ->', pr.status, '| 显示答案:', (await pr.text()).includes('正确答案'));
  process.exit(0);
})();
