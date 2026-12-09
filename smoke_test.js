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
  { name: 'teacher', user: 'teacher', pages: ['/teacher/dashboard','/teacher/workbench','/teacher/learning_analytics','/teacher/risk_students','/teacher/grading_records','/teacher/tasks','/teacher/homework','/teacher/scan','/teacher/essay','/teacher/reading','/teacher/classes','/teacher/question_bank','/teacher/question_bank/paper_center','/teacher/groups','/teacher/combo_list','/teacher/video_courses','/game/random_picker','/teacher/dashboard?page=game','/teacher/dashboard?page=shixiaozhi'] },
  { name: 'student', user: 'student', pages: ['/student/dashboard','/student/homework','/student/grades','/student/wrong','/student/report','/student/video'] },
  { name: 'parent', user: 'parent', pages: ['/parent/home','/parent/report','/parent/paper','/parent/profile'] },
  { name: 'admin', user: 'admin', pages: ['/school_admin/dashboard','/school_admin/students','/school_admin/classes','/school_admin/teachers','/school_admin/import','/school_admin/workbench_banners','/school_admin/finance','/school_admin/notifications','/school_admin/profile'] },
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
  console.log(fail === 0 ? '\n全部通过 ✔' : `\n${fail} 项失败 ✘`);
  process.exit(fail === 0 ? 0 : 1);
})();
