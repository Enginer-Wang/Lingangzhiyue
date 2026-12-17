'use strict';
// 验证：dashboard 日程 / AI 助手真实对话 / 模板 / 协作群 / 管理员 Banner & 班级查看
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then((r) => r.json());
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then((r) => r.text());

(async () => {
  const tc = await login('teacher');
  const dash = await get(tc, '/teacher/dashboard');
  console.log('dashboard len', dash.length, '| 日历 data-date:', dash.includes('data-date='), '| 学情概览数据:', dash.includes('平均正确率'), '| 消息通知:', dash.includes('提交了'));

  // ---- 日程 ----
  const sc = await post(tc, '/api/schedule/create', { date: '2026-12-17', time: '15:30', title: '批改第三单元作业', note: '测试日程' });
  console.log('schedule create:', JSON.stringify(sc));
  const dash2 = await get(tc, '/teacher/dashboard');
  console.log('dashboard shows schedule:', dash2.includes('批改第三单元作业'), '| has-sched:', dash2.includes('has-sched'));
  const delSc = await post(tc, '/api/schedule/delete', { id: sc.id });
  console.log('schedule delete:', JSON.stringify(delSc));

  // ---- AI chat ----
  const chat = await post(tc, '/api/teacher/ai-chat', { message: '我们班这周还有哪些作业要批改？' });
  console.log('ai-chat:', chat.success, '| cid:', chat.conversation_id, '| reply:', String(chat.reply || chat.error || '').slice(0, 120));
  if (chat.success) {
    const page = await get(tc, '/teacher/dashboard?page=shixiaozhi&c=' + chat.conversation_id);
    console.log('chat page len', page.length, '| contains user msg:', page.includes('这周还有哪些作业要批改'), '| replies rendered:', page.includes('sxz-bubble'));
    const page2 = await get(tc, '/teacher/dashboard?page=shixiaozhi');
    console.log('chat page default (recent conv loaded):', page2.includes('这周还有哪些作业要批改'));
  }

  // ---- 模板 ----
  const tpl = await post(tc, '/api/template/save', { name: '测试模板', description: 'test', size: 'A4' });
  console.log('template save:', JSON.stringify(tpl));
  const cardsPage = await get(tc, '/teacher/cards');
  console.log('cards page has template:', cardsPage.includes('测试模板'));
  if (tpl.success) console.log('template delete:', JSON.stringify(await post(tc, '/api/template/delete', { id: tpl.id })));

  // ---- groups ----
  const gj = await post(tc, '/api/group/join', { key: 'math7' });
  console.log('group join:', JSON.stringify(gj));
  const gp = await get(tc, '/teacher/groups');
  console.log('groups page has 已加入:', gp.includes('已加入'));

  // ---- admin: banners ----
  const ac = await login('admin');
  const b = await post(ac, '/api/admin/banner/save', { id: 0, title: '测试Banner', image: '' });
  console.log('banner save:', JSON.stringify(b));
  const bp = await get(ac, '/school_admin/workbench_banners');
  console.log('banner page shows:', bp.includes('测试Banner'));
  if (b.success) console.log('banner delete:', JSON.stringify(await post(ac, '/api/admin/banner/delete', { id: b.id })));

  const cp = await get(ac, '/school_admin/classes');
  console.log('classes page has viewClass:', cp.includes('viewClass('));
})();
