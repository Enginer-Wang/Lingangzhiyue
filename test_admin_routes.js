'use strict';
const BASE = 'http://127.0.0.1:8787';
async function login(u) {
  const r = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + u + '&password=123456', redirect: 'manual' });
  return (r.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/)[1];
}
(async () => {
  const c = await login('admin');
  const routes = ['/school_admin/dashboard','/school_admin/students','/school_admin/classes','/school_admin/teachers','/school_admin/import','/school_admin/workbench_banners','/school_admin/finance','/school_admin/notifications','/school_admin/profile'];
  let fail = 0;
  for (const p of routes) {
    const r = await fetch(BASE + p, { headers: { Cookie: 'sv_session=' + c } });
    const t = await r.text();
    const ok = r.status === 200 && t.includes('<!DOCTYPE html>') && !t.includes('<title>404</title>');
    if (!ok) fail++;
    console.log(`${ok ? '  ok ' : ' FAIL'} ${p.padEnd(36)} -> ${r.status} (${t.length}b)`);
  }
  console.log(fail === 0 ? '\nadmin 全部通过 ✔' : `\n${fail} 失败 ✘`);
  process.exit(fail ? 1 : 0);
})();
