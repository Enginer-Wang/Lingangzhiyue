'use strict';
// 验证：系统管理员 system / 123456
const BASE = 'http://127.0.0.1:8787';
async function login(u, pw = '123456') {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=' + pw, redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return { cookie: m ? 'sv_session=' + m[1] : null, status: r.status, loc: r.headers.get('location') };
}
const post = (c, p, b) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: c }, body: JSON.stringify(b || {}) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const get = (c, p) => fetch(BASE + p, { headers: { Cookie: c } }).then(async (r) => ({ status: r.status, text: await r.text() }));

(async () => {
  const s = await login('system', '123456');
  console.log('system login:', s.status, s.loc, '| cookie:', !!s.cookie);

  console.log('\n=== 系统管理员页面 ===');
  for (const p of ['/sys_admin/dashboard', '/sys_admin/schools', '/sys_admin/school_admins', '/sys_admin/finance', '/sys_admin/ai_settings', '/sys_admin/profile']) {
    const r = await get(s.cookie, p);
    console.log(p.padEnd(28), r.status, r.text.length, /500|ReferenceError|TypeError/.test(r.text) ? 'ERR' : 'ok');
  }
  const dash = await get(s.cookie, '/sys_admin/dashboard');
  console.log('dashboard has 系统总览:', dash.text.includes('系统总览'), '| 学校管理:', dash.text.includes('学校管理'), '| 系统管理员:', dash.text.includes('系统管理员'));
  const ai = await get(s.cookie, '/sys_admin/ai_settings');
  console.log('ai_settings page token input:', ai.text.includes('aiKeyInput'), '| 余额:', ai.text.includes('API 可用余额'));

  console.log('\n=== 学校 CRUD ===');
  const sc = await post(s.cookie, '/api/sys/school/save', { name: '测试中学', code: 'TEST-SCH', contact: '王校长', balance: 500, status: 'active' });
  console.log('school add:', JSON.stringify(sc.body));
  const scId = sc.body && sc.body.id;
  const su = await post(s.cookie, '/api/sys/school/save', { id: scId, name: '测试中学(改)', code: 'TEST-SCH', contact: '李校长', balance: 500, status: 'suspended' });
  console.log('school update:', JSON.stringify(su.body));
  const sb = await post(s.cookie, '/api/sys/school/balance', { id: scId, amount: 300 });
  console.log('school balance +300:', JSON.stringify(sb.body));
  const sb2 = await post(s.cookie, '/api/sys/school/balance', { id: scId, amount: -100 });
  console.log('school balance -100:', JSON.stringify(sb2.body));
  console.log('school delete:', JSON.stringify((await post(s.cookie, '/api/sys/school/delete', { id: scId })).body));
  console.log('delete school 1 (has users):', JSON.stringify((await post(s.cookie, '/api/sys/school/delete', { id: 1 })).body));
  console.log('delete missing school:', JSON.stringify((await post(s.cookie, '/api/sys/school/delete', { id: 9999 })).body));

  console.log('\n=== 学校管理员 CRUD ===');
  const ad = await post(s.cookie, '/api/sys/school_admin/save', { name: '测试校管', username: 'testadmin123', phone: '13911112222', school_id: 1, password: '123456' });
  console.log('admin add:', JSON.stringify(ad.body));
  const adId = ad.body && ad.body.id;
  console.log('admin update:', JSON.stringify((await post(s.cookie, '/api/sys/school_admin/save', { id: adId, name: '测试校管2', username: 'testadmin123', phone: '13911112222', school_id: 1 })).body));
  console.log('reset pwd:', JSON.stringify((await post(s.cookie, '/api/sys/reset-password', { id: adId })).body));
  console.log('admin delete:', JSON.stringify((await post(s.cookie, '/api/sys/school_admin/delete', { id: adId })).body));

  console.log('\n=== 权限 ===');
  const ac = await login('admin');
  console.log('admin -> /sys_admin/dashboard:', (await get(ac.cookie, '/sys_admin/dashboard')).status, '(应 302 login)');
  console.log('admin -> /api/admin/ai-settings/balance:', (await post(ac.cookie, '/api/admin/ai-settings/balance', {})).status, '(应 401)');
  console.log('admin -> /school_admin/ai_settings:', (await get(ac.cookie, '/school_admin/ai_settings')).status, '(应 404)');
  console.log('sysadmin -> /api/admin/ai-settings (state):', JSON.stringify((await post(s.cookie, '/api/admin/ai-settings', {})).body).slice(0, 140));
  console.log('sysadmin -> /api/admin/ai-settings/balance:', (await post(s.cookie, '/api/admin/ai-settings/balance', {})).body.balance.ok);
  console.log('sysadmin -> /school_admin/dashboard:', (await get(s.cookie, '/school_admin/dashboard')).status, '(应 200, 学校端全部权限)');
  console.log('sysadmin -> /school_admin/students:', (await get(s.cookie, '/school_admin/students')).status);
  console.log('sysadmin -> /teacher/dashboard (应 302):', (await get(s.cookie, '/teacher/dashboard')).status);
})();
