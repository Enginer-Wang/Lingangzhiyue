'use strict';
// 检查所有页面内联 <script> 的语法（捕获模板字符串里的转义错误等）
const BASE = 'http://127.0.0.1:8787';

async function login(username) {
  const res = await fetch(BASE + '/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'username=' + username + '&password=123456', redirect: 'manual' });
  const m = (res.headers.get('set-cookie') || '').match(/sv_session=([^;]+)/);
  return m ? m[1] : null;
}

const ROLES = [
  { user: 'teacher', pages: ['/teacher/dashboard', '/teacher/workbench', '/teacher/learning_analytics', '/teacher/risk_students', '/teacher/grading_records', '/teacher/tasks', '/teacher/homework', '/teacher/ai-check', '/teacher/ai-check/report?id=1', '/teacher/ai-check/item?id=1', '/teacher/essay', '/teacher/reading', '/teacher/classes', '/teacher/question_bank', '/teacher/question_bank/paper_center', '/teacher/groups', '/teacher/combo_list', '/teacher/video_courses', '/game/random_picker', '/teacher/dashboard?page=game', '/teacher/dashboard?page=shixiaozhi', '/teacher/scan', '/teacher/cards', '/teacher/homework/detail?id=6'] },
  { user: 'parent', pages: ['/parent/home', '/parent/homework', '/parent/homework/detail?id=1', '/parent/analysis', '/parent/ai', '/parent/grades', '/parent/wrong', '/parent/report', '/parent/paper', '/parent/video', '/parent/profile'] },
  { user: 'admin', pages: ['/school_admin/dashboard', '/school_admin/students', '/school_admin/classes', '/school_admin/teachers', '/school_admin/subjects', '/school_admin/school', '/school_admin/settings', '/school_admin/import', '/school_admin/workbench_banners', '/school_admin/finance', '/school_admin/notifications', '/school_admin/profile'] },
  { user: 'system', pages: ['/sys_admin/dashboard', '/sys_admin/schools', '/sys_admin/school_admins', '/sys_admin/finance', '/sys_admin/ai_settings', '/sys_admin/profile'] },
];

(async () => {
  let bad = 0, checked = 0;
  for (const role of ROLES) {
    const cookie = await login(role.user);
    if (!cookie) { console.log('login failed', role.user); bad++; continue; }
    for (const p of role.pages) {
      const html = await fetch(BASE + p, { headers: { Cookie: 'sv_session=' + cookie } }).then((r) => r.text());
      const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.trim());
      for (const s of scripts) {
        checked++;
        try { new Function(s); } catch (e) {
          bad++;
          console.log('SYNTAX ERROR', role.user, p, '::', e.message);
          const lines = s.split('\n');
          for (let i = 0; i < lines.length; i++) if (/\\\\|\\n|regex/i.test(lines[i]) && lines[i].length < 300 && /split\(|test\(|match\(/.test(lines[i])) console.log('   L' + (i + 1) + ':', lines[i].trim().slice(0, 200));
        }
      }
    }
  }
  console.log('inline scripts checked:', checked, '| syntax errors:', bad);
  process.exitCode = bad ? 1 : 0;
})();
