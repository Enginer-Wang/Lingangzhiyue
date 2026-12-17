'use strict';
// 验证：管理员 CRUD、dashboard 图表、作业日期筛选、家长 AI 助手
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then((r) => r.text());

(async () => {
  const ac = await login('admin');
  const tc = await login('teacher');
  const pc = await login('parent');

  console.log('=== 1. admin dashboard 图表 ===');
  const dash = await get(ac, '/school_admin/dashboard');
  for (const k of ['折线图', '饼图', '三维 3D', '费用使用情况', '作业批改趋势', '用户活跃度', 'dash-3d']) console.log(' ', k, dash.includes(k));
  const st = await post(ac, '/api/admin/dashboard-stats', {});
  console.log('stats success:', st.success, '| students:', st.stats && st.stats.kpi.students, '| finance balance:', st.stats && st.stats.finance.balance);

  console.log('\n=== 2. 管理员 CRUD ===');
  const stu = await post(ac, '/api/student/add', { name: '测试学生A', student_no: 'TEST0001', class_id: 3 });
  console.log('student add:', JSON.stringify(stu));
  const su = await post(ac, '/api/student/update', { id: stu.id, name: '测试学生B', student_no: 'TEST0001', class_id: 4, phone: '13900000000' });
  console.log('student update:', JSON.stringify(su));
  const sd = await post(ac, '/api/student/delete', { id: stu.id });
  console.log('student delete:', JSON.stringify(sd));

  const tch = await post(ac, '/api/teacher/add', { name: '测试教师A', subject_id: 2 });
  console.log('teacher add:', JSON.stringify(tch));
  console.log('teacher update:', JSON.stringify(await post(ac, '/api/teacher/update', { id: tch.id, name: '测试教师B', subject_id: 3 })));
  console.log('teacher delete:', JSON.stringify(await post(ac, '/api/teacher/delete', { id: tch.id })));

  const cls = await post(ac, '/api/class/add', { name: '测试班级A', grade: '九年级' });
  console.log('class add:', JSON.stringify(cls));
  console.log('class update:', JSON.stringify(await post(ac, '/api/class/update', { id: cls.id, name: '测试班级B', grade: '九年级' })));
  console.log('class delete:', JSON.stringify(await post(ac, '/api/class/delete', { id: cls.id })));

  // 有学生的班级不能删
  console.log('delete class 3 (has students):', JSON.stringify(await post(ac, '/api/class/delete', { id: 3 })));

  console.log('\n=== 3. 作业日期筛选 ===');
  const th = await get(tc, '/teacher/homework');
  console.log('teacher default(today): 今天:', th.includes('今天的作业'), '| has 二年级表内乘除法口算练习:', th.includes('二年级表内乘除法口算练习'), '| has 有理数运算练习(history):', th.includes('有理数运算练习'));
  const thAll = await get(tc, '/teacher/homework?date=all');
  console.log('teacher all: 全部历史作业:', thAll.includes('全部历史作业'), '| has 有理数:', thAll.includes('有理数运算练习'));
  const thHist = await get(tc, '/teacher/homework?date=2026-12-09');
  console.log('teacher date=2026-12-09:', thHist.includes('有理数运算练习'), '| 日期显示:', thHist.includes('2026-12-09 的作业'));
  const ph = await get(pc, '/parent/homework');
  console.log('parent default: 今天的作业:', ph.includes('今天的作业'), '| hwDateSel:', ph.includes('hwDateSel'), '| has 全部历史 link:', ph.includes('?date=all'));
  const phAll = await get(pc, '/parent/homework?date=all');
  console.log('parent all has 有理数:', phAll.includes('有理数运算练习'));
  const phHist = await get(pc, '/parent/homework?date=2026-12-09');
  console.log('parent 2026-12-09 has 有理数:', phHist.includes('有理数运算练习'));

  console.log('\n=== 4. 家长 AI 助手 ===');
  const pai = await get(pc, '/parent/ai');
  console.log('page len', pai.length, '| AI 家长助手:', pai.includes('AI 家长助手'), '| prompts:', pai.includes('孩子最近作业完成情况怎么样'), '| keywords:', pai.includes('身心健康'), pai.includes('劣势学科'));
  const chat = await post(pc, '/api/parent/ai-chat', { message: '孩子最近作业完成情况怎么样？' });
  console.log('ai-chat:', chat.success, '| cid:', chat.conversation_id, '| reply:', String(chat.reply || chat.error || '').slice(0, 160));
  if (chat.success) {
    const after = await get(pc, '/parent/ai?c=' + chat.conversation_id);
    console.log('chat page contains msg:', after.includes('孩子最近作业完成情况怎么样'), '| bubbles:', after.includes('pai-bubble'));
  }
  const deny = await fetch(BASE + '/api/parent/ai-chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: tc }, body: '{"message":"x"}' }).then((r) => r.status);
  console.log('teacher -> parent ai chat:', deny, '(应 401)');
})();
