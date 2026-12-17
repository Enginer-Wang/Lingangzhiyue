'use strict';
const { getDB } = require('../db');
const { pageShell, badge, avatar, kpiCard } = require('../render');
const { escapeHtml } = require('../util');

const esc = escapeHtml;

function profilePage(user) {
  const db = getDB();
  const roleName = { teacher: '任课教师', student: '学生', parent: '家长', admin: '学校管理员', sysadmin: '系统管理员' }[user.role] || '';
  const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(user.school_id || 1);
  const subj = user.subject_id ? db.prepare('SELECT name FROM subjects WHERE id = ?').get(user.subject_id) : null;
  const cls = user.class_id ? db.prepare('SELECT name FROM classes WHERE id = ?').get(user.class_id) : null;

  // 角色相关统计
  let stats = [];
  if (user.role === 'teacher') {
    const classes = db.prepare('SELECT COUNT(*) c FROM classes WHERE school_id = ?').get(user.school_id || 1).c;
    const students = db.prepare("SELECT COUNT(*) c FROM users WHERE role='student'").get().c;
    const tasks = db.prepare('SELECT COUNT(*) c FROM tasks WHERE teacher_id = ?').get(user.id).c;
    stats = [['任教班级', classes, 'fa-users', '#3b82f6'], ['学生人数', students, 'fa-user-graduate', '#10b981'], ['批改任务', tasks, 'fa-list-check', '#f59e0b']];
  } else if (user.role === 'student') {
    const exams = db.prepare('SELECT COUNT(*) c FROM exam_records WHERE student_id = ?').get(user.id).c;
    const wrong = db.prepare('SELECT COUNT(*) c FROM wrong_questions WHERE student_id = ?').get(user.id).c;
    const avg = db.prepare('SELECT AVG(score) a FROM exam_records WHERE student_id = ?').get(user.id).a;
    stats = [['考试次数', exams, 'fa-file-signature', '#3b82f6'], ['平均分', Math.round(avg || 0), 'fa-chart-line', '#10b981'], ['错题数', wrong, 'fa-triangle-exclamation', '#f59e0b']];
  } else if (user.role === 'parent') {
    const children = db.prepare('SELECT COUNT(*) c FROM parent_children WHERE parent_id = ?').get(user.id).c;
    stats = [['绑定孩子', children, 'fa-children', '#3b82f6']];
  } else {
    const teachers = db.prepare("SELECT COUNT(*) c FROM users WHERE role='teacher'").get().c;
    const students = db.prepare("SELECT COUNT(*) c FROM users WHERE role='student'").get().c;
    stats = [['教师数', teachers, 'fa-chalkboard-user', '#3b82f6'], ['学生数', students, 'fa-user-graduate', '#10b981'], ['班级数', db.prepare('SELECT COUNT(*) c FROM classes').get().c, 'fa-school', '#f59e0b']];
  }

  const statHtml = stats.map(([label, value, icon, color]) => `
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div><div class="stat-icon" style="background:${color}"><i class="fas ${icon}"></i></div></div></div>`).join('');

  const body = `
  <div class="page-head"><div><div class="ph-title">个人中心</div><div class="ph-desc">账号信息与偏好设置</div></div><a class="btn btn-outline" href="/logout"><i class="fas fa-right-from-bracket"></i>退出登录</a></div>

  <div class="grid-2">
    <div class="card">
      <div style="display:flex;align-items:center;gap:18px;">
        ${avatar(user, 'lg')}
        <div style="line-height:1.5;">
          <div style="font-weight:800;font-size:1.25rem;">${esc(user.name)}</div>
          <div style="color:var(--text-sub);font-size:0.88rem;">${roleName} · UID ${esc(user.uid)}</div>
          <div style="margin-top:6px;">${badge('已认证', 'green')} ${badge(school ? school.name : '未加入学校', 'indigo')}</div>
        </div>
      </div>
      <div style="margin-top:20px;border-top:1px solid var(--border-subtle);padding-top:16px;">
        <div style="display:flex;gap:24px;flex-wrap:wrap;font-size:0.88rem;">
          <div><div style="color:var(--text-mute);font-size:0.75rem;">账号</div><div style="font-weight:600;">${esc(user.username || '—')}</div></div>
          <div><div style="color:var(--text-mute);font-size:0.75rem;">手机号</div><div style="font-weight:600;">${esc(user.phone || '—')}</div></div>
          ${subj ? `<div><div style="color:var(--text-mute);font-size:0.75rem;">学科</div><div style="font-weight:600;">${esc(subj.name)}</div></div>` : ''}
          ${cls ? `<div><div style="color:var(--text-mute);font-size:0.75rem;">班级</div><div style="font-weight:600;">${esc(cls.name)}</div></div>` : ''}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><i class="fas fa-gear"></i>偏好设置</div>
      <div class="field"><label>界面主题</label><select id="themeSel" onchange="applyTheme(this.value)"><option value="light">浅色</option><option value="dark">深色</option></select></div>
      <div class="field"><label>侧栏默认收起</label>
        <label style="display:flex;align-items:center;gap:8px;font-weight:500;cursor:pointer;"><input type="checkbox" id="sbCollapsed" onchange="toggleSb()"> 进入时自动收起侧栏</label>
      </div>
      <div class="field"><label>修改密码</label>
        <div style="display:flex;gap:8px;"><input type="password" id="newPwd" placeholder="新密码（至少6位）"><button class="btn btn-primary" onclick="changePwd()">保存</button></div>
      </div>
    </div>
  </div>

  <div class="kpi-grid" style="margin-top:16px;">${statHtml}</div>`;

  const extraJs = `<script>
window.applyTheme = function(v){ document.documentElement.setAttribute('data-sxz-theme', v === 'dark' ? 'dark' : 'light'); try { localStorage.setItem('sxz_theme', v); } catch(e){} toast(v === 'dark' ? '已切换深色主题' : '已切换浅色主题'); };
window.toggleSb = function(){ var c = document.getElementById('sbCollapsed').checked; document.body.classList.toggle('nav-sidebar-collapsed', c); var sb = document.querySelector('.sidebar'); if (sb) sb.classList.toggle('nav-collapsed', c); try { localStorage.setItem('sidebar_collapsed', c ? '1' : '0'); } catch(e){} };
window.changePwd = function(){ var p = document.getElementById('newPwd').value.trim(); if(p.length < 6){ toast('密码至少 6 位'); return; } fetch('/api/password', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ old_password:'', new_password:p }) }).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('密码已更新'); document.getElementById('newPwd').value=''; } else { toast(d.error || '修改失败'); } }); };
</script>`;

  return pageShell({ user, role: user.role, title: '个人中心', active: '', body, extraJs });
}

module.exports = { profilePage };
