'use strict';
// 全角色全页面冒烟测试
const BASE = 'http://127.0.0.1:8787';

async function login(username) {
  const res = await fetch(BASE + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'username=' + username + '&password=123456',
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const m = setCookie.match(/sv_session=([^;]+)/);
  return m ? m[1] : null;
}

async function get(path, cookie) {
  const res = await fetch(BASE + path, { headers: cookie ? { Cookie: 'sv_session=' + cookie } : {} });
  const text = await res.text();
  return { status: res.status, len: text.length, isHtml: text.includes('<!DOCTYPE html>'), has404: text.includes('<title>404</title>') };
}

const ROLES = [
  { name: 'teacher', user: 'teacher', pages: ['/teacher/dashboard','/teacher/workbench','/teacher/learning_analytics','/teacher/risk_students','/teacher/grading_records','/teacher/tasks','/teacher/homework','/teacher/ai-check','/teacher/ai-check/report?id=1','/teacher/ai-check/item?id=1','/teacher/essay','/teacher/reading','/teacher/classes','/teacher/question_bank','/teacher/question_bank/paper_center','/teacher/groups','/teacher/combo_list','/teacher/video_courses','/game/random_picker','/teacher/dashboard?page=game','/teacher/dashboard?page=shixiaozhi'] },
  // 学生端已合并至家长端：家长可用孩子的学习功能
  { name: 'parent', user: 'parent', pages: ['/parent/home','/parent/homework','/parent/homework/detail?id=1','/parent/analysis','/parent/ai','/parent/grades','/parent/wrong','/parent/report','/parent/paper','/parent/video','/parent/profile'] },
  { name: 'admin', user: 'admin', pages: ['/school_admin/dashboard','/school_admin/students','/school_admin/classes','/school_admin/teachers','/school_admin/subjects','/school_admin/school','/school_admin/settings','/school_admin/import','/school_admin/workbench_banners','/school_admin/finance','/school_admin/notifications','/school_admin/profile'] },
  // 系统管理员 system：学校/学校管理员/费用余额/AI API 设置 + 学校端全部页面
  { name: 'sysadmin', user: 'system', pages: ['/sys_admin/dashboard','/sys_admin/schools','/sys_admin/school_admins','/sys_admin/finance','/sys_admin/ai_settings','/sys_admin/profile','/school_admin/dashboard','/school_admin/students'] },
];

(async () => {
  let fail = 0;
  for (const role of ROLES) {
    const cookie = await login(role.user);
    if (!cookie) { console.log(`[FAIL] ${role.name} 登录失败`); fail++; continue; }
    for (const p of role.pages) {
      const r = await get(p, cookie);
      const ok = r.status === 200 && r.isHtml && !r.has404;
      if (!ok) fail++;
      console.log(`${ok ? '  ok ' : ' FAIL'} ${role.name.padEnd(8)} ${p.padEnd(28)} -> ${r.status} (${r.len}b)${r.has404 ? ' [404 page]' : ''}`);
    }
  }
  // 未登录应跳转登录
  const anon = await fetch(BASE + '/teacher/dashboard', { redirect: 'manual' });
  console.log(`${anon.status === 302 ? '  ok ' : ' FAIL'} 未登录 /teacher/dashboard -> ${anon.status} (应 302)`);
  if (anon.status !== 302) fail++;
  // 学生端已下线：旧链接应 302 到家长端；学生账号登录应被拒绝
  for (const [from, to] of [['/student/dashboard', '/parent/home'], ['/student/wrong', '/parent/wrong'], ['/student/login', '/parent/index']]) {
    const rr = await fetch(BASE + from, { redirect: 'manual' });
    const ok = rr.status === 302 && (rr.headers.get('location') || '') === to;
    if (!ok) fail++;
    console.log(`${ok ? '  ok ' : ' FAIL'} ${from} -> ${rr.status} ${rr.headers.get('location') || ''} (应 302 ${to})`);
  }
  const sr = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=student&password=123456', redirect: 'manual' });
  const sOk = sr.status === 302 && (sr.headers.get('location') || '').startsWith('/login?err=');
  if (!sOk) fail++;
  console.log(`${sOk ? '  ok ' : ' FAIL'} 学生账号登录 -> ${sr.status} ${sr.headers.get('location') || ''} (应拒绝并回登录页)`);
  console.log(fail === 0 ? '\n全部通过 ✔' : `\n${fail} 项失败 ✘`);
  process.exit(fail === 0 ? 0 : 1);
})();
