'use strict';
// 验证：管理员 AI API 设置页 + 保存/测试/余额 API
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  const m = (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? 'sv_session=' + m[1] : null;
}
const postJson = (cookie, path, body) => fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body || {}) }).then((r) => r.json());

(async () => {
  const ac = await login('admin');
  const page = await fetch(BASE + '/school_admin/ai_settings', { headers: { Cookie: ac } }).then((r) => r.text());
  console.log('page len', page.length, '| 有 AI API 设置:', page.includes('AI API 设置'), '| 有余额区:', page.includes('API 可用余额'), '| 有 Token 输入:', page.includes('aiKeyInput'), '| 有连通测试:', page.includes('aiTest'));

  const st = await postJson(ac, '/api/admin/ai-settings', {});
  console.log('state:', JSON.stringify(st));

  const test = await postJson(ac, '/api/admin/ai-settings/test', {});
  console.log('test:', JSON.stringify(test.test));

  const bal = await postJson(ac, '/api/admin/ai-settings/balance', {});
  console.log('balance:', JSON.stringify(bal.balance));

  // 保存（不传 key，只确认保存逻辑 + 脱敏）
  const saved = await postJson(ac, '/api/admin/ai-settings/save', { api_key: '', model: 'deepseek-flash', base_url: 'https://api.deepseek.com' });
  console.log('save:', JSON.stringify({ success: saved.success, configured: saved.configured, key_masked: saved.key_masked, model: saved.model, test_ok: saved.test && saved.test.ok, balance_ok: saved.balance && saved.balance.ok }));

  // 非管理员应被拒绝
  const tc = await login('teacher');
  const denied = await fetch(BASE + '/api/admin/ai-settings/balance', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: tc }, body: '{}' }).then((r) => r.status);
  console.log('teacher access balance ->', denied, '(应 401)');

  const adminNav = await fetch(BASE + '/school_admin/dashboard', { headers: { Cookie: ac } }).then((r) => r.text());
  console.log('admin nav has AI API 设置:', adminNav.includes('AI API 设置'), adminNav.includes('/school_admin/ai_settings'));
})();
