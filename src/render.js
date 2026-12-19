'use strict';
const { escapeHtml } = require('./util');

const ROLE_NAMES = { teacher: '任课教师', student: '学生', parent: '家长', admin: '学校管理员', sysadmin: '系统管理员' };

// ---------- SVG 图标（原站侧栏使用的 stroke 图标） ----------
const ICONS = {
  dashboard: '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8.01" y2="16"/><line x1="16" y1="16" x2="16.01" y2="16"/>',
  ai: '<path d="M12 3l1.9 4.6 4.6 1.9-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"/><path d="M18.5 15.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1z"/>',
  workbench: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  tasks: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  homework: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
  analytics: '<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/>',
  risk: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 2"/>',
  grading: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  question_bank: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  groups: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  combo: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><polyline points="9 13 11 15 15 11"/>',
  essay: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5"/>',
  video: '<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>',
  reading: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/>',
  picker: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="8" y1="8" x2="8" y2="8"/><line x1="16" y1="8" x2="16" y2="8"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/><line x1="12" y1="12" x2="12" y2="12"/>',
  game: '<circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/>',
  scan: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/>',
  classes: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/>',
  school: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-4h6v4"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  finance: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
};

function svg(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

// ---------- 侧栏导航（原站真实结构） ----------
const LOCKED = '您当前未加入任何学校，AI相关功能暂不可用。';

const TEACHER_NAV = [
  { section: '教学中心', items: [
    { href: '/teacher/dashboard', label: '工作台', icon: 'dashboard', active: 'dashboard' },
    { href: '/teacher/dashboard?page=shixiaozhi', label: 'AI助手', icon: 'ai', active: 'shixiaozhi' },
    { href: '/teacher/workbench', label: '应用中心', icon: 'workbench', active: 'workbench' },
    { href: '/teacher/tasks', label: '任务中心', icon: 'tasks', active: 'tasks' },
    { href: '/teacher/homework', label: '布置作业', icon: 'homework', active: 'homework' },
    { href: '/teacher/ai-check', label: 'AI 作业分析', icon: 'scan', active: 'ai_check' },
    { href: '/teacher/classes', label: '班级管理', icon: 'classes', active: 'classes' },
  ]},
  { section: '学情分析', items: [
    { href: '/teacher/learning_analytics', label: '学情概览', icon: 'analytics', active: 'learning_analytics' },
    { href: '/teacher/risk_students', label: '关注学生', icon: 'risk', active: 'risk_students' },
    { href: '/teacher/grading_records', label: '批改记录', icon: 'grading', active: 'grading_records' },
  ]},
  { section: '教学资源', items: [
    { href: '/teacher/question_bank', label: '共享题库', icon: 'question_bank', active: 'question_bank' },
    { href: '/teacher/question_bank/paper_center', label: '单题组卷', icon: 'question_bank', active: 'paper_center' },
    { href: '/teacher/groups', label: '协作群', icon: 'groups', active: 'groups' },
    { href: '/teacher/combo_list', label: '题目组合', icon: 'combo', active: 'combo_list' },
    { href: '/teacher/essay', label: '作文智批', icon: 'essay', active: 'essay' },
    { href: '/teacher/video_courses', label: '视频课程', icon: 'video', active: 'video_courses' },
  ]},
  { section: '教学乐园', items: [
    { href: '/teacher/reading', label: 'AI晨读', icon: 'reading', active: 'reading' },
    { href: '/game/random_picker', label: '随机抽选器', icon: 'picker', active: 'picker' },
    { href: '/teacher/dashboard?page=game', label: '教学乐园', icon: 'game', active: 'game' },
  ]},
];

const ADMIN_NAV = [
  { section: '学校管理', items: [
    { href: '/school_admin/dashboard', label: '数据概览', icon: 'dashboard', active: 'dashboard' },
    { href: '/school_admin/students', label: '学生管理', icon: 'users', active: 'students' },
    { href: '/school_admin/classes', label: '班级管理', icon: 'classes', active: 'classes' },
    { href: '/school_admin/teachers', label: '教师管理', icon: 'users', active: 'teachers' },
    { href: '/school_admin/subjects', label: '学科管理', icon: 'essay', active: 'subjects' },
    { href: '/school_admin/school', label: '学校管理', icon: 'school', active: 'school' },
  ]},
  { section: '数据管理', items: [
    { href: '/school_admin/import', label: '数据导入', icon: 'scan', active: 'import' },
  ]},
  { section: '工作台定制', items: [
    { href: '/school_admin/workbench_banners', label: 'Banner 图设置', icon: 'game', active: 'workbench_banners' },
  ]},
  { section: '个人中心', items: [
    { href: '/school_admin/finance', label: '费用管理', icon: 'finance', active: 'finance' },
    { href: '/school_admin/notifications', label: '消息通知', icon: 'grading', active: 'notifications' },
    { href: '/school_admin/settings', label: '系统设置', icon: 'settings', active: 'settings' },
    { href: '/school_admin/profile', label: '个人中心', icon: 'settings', active: 'profile' },
  ]},
];

// 系统管理员（system）：管理所有学校、学校管理员、费用余额与 AI API 设置，并拥有学校端全部权限
const SYSADMIN_NAV = [
  { section: '系统管理', items: [
    { href: '/sys_admin/dashboard', label: '系统总览', icon: 'dashboard', active: 'dashboard' },
    { href: '/sys_admin/schools', label: '学校管理', icon: 'school', active: 'schools' },
    { href: '/sys_admin/school_admins', label: '学校管理员', icon: 'users', active: 'school_admins' },
    { href: '/sys_admin/finance', label: '费用与余额', icon: 'finance', active: 'finance' },
    { href: '/sys_admin/ai_settings', label: 'AI API 设置', icon: 'ai', active: 'ai_settings' },
  ]},
  { section: '学校运营（学校端全部权限）', items: [
    { href: '/school_admin/dashboard', label: '数据概览', icon: 'analytics', active: 'dashboard' },
    { href: '/school_admin/students', label: '学生管理', icon: 'users', active: 'students' },
    { href: '/school_admin/classes', label: '班级管理', icon: 'classes', active: 'classes' },
    { href: '/school_admin/teachers', label: '教师管理', icon: 'users', active: 'teachers' },
    { href: '/school_admin/subjects', label: '学科管理', icon: 'essay', active: 'subjects' },
    { href: '/school_admin/settings', label: '系统设置', icon: 'settings', active: 'settings' },
    { href: '/school_admin/import', label: '数据导入', icon: 'scan', active: 'import' },
    { href: '/school_admin/workbench_banners', label: 'Banner 图设置', icon: 'game', active: 'workbench_banners' },
  ]},
  { section: '账户', items: [
    { href: '/sys_admin/profile', label: '个人中心', icon: 'settings', active: 'profile' },
  ]},
];

// 学生端已并入家长端：家长可用孩子的学习功能（作业/成绩/错题本/报告/视频）
const PARENT_NAV = [
  { section: '孩子学习', items: [
    { href: '/parent/home', label: '孩子学习情况', icon: 'dashboard', active: 'home' },
    { href: '/parent/homework', label: '我的作业', icon: 'homework', active: 'homework' },
    { href: '/parent/ai', label: 'AI 家长助手', icon: 'ai', active: 'ai' },
    { href: '/parent/analysis', label: '作业分析', icon: 'scan', active: 'analysis' },
    { href: '/parent/grades', label: '成绩查询', icon: 'analytics', active: 'grades' },
    { href: '/parent/wrong', label: '错题本', icon: 'risk', active: 'wrong' },
    { href: '/parent/report', label: '学习报告', icon: 'grading', active: 'report' },
    { href: '/parent/paper', label: '查看原卷', icon: 'essay', active: 'paper' },
    { href: '/parent/video', label: '视频课程', icon: 'video', active: 'video' },
  ]},
  { section: '账户', items: [
    { href: '/parent/profile', label: '个人中心', icon: 'settings', active: 'profile' },
  ]},
];

function navHtml(nav, active) {
  return nav.map((sec) => `
    <div class="nav-section">
      <div class="nav-section-title">${escapeHtml(sec.section)}</div>
      ${sec.items.map((it) => {
        const isActive = it.active === active;
        const cls = it.locked ? 'nav-item nav-item-disabled' : `nav-item${isActive ? ' active' : ''}`;
        const lock = it.locked ? `<i class="fas fa-lock" style="font-size:0.7rem;margin-left:4px;"></i>` : '';
        const inner = `<span>${escapeHtml(it.label)}${lock}</span>`;
        const title = it.locked ? ` title="${escapeHtml(LOCKED)}" style="opacity:0.4;cursor:not-allowed;pointer-events:none;"` : '';
        if (it.href && !it.locked) return `<a href="${it.href}" class="${cls}">${svg(it.icon)}${inner}</a>`;
        return `<div class="${cls}"${title}>${svg(it.icon)}${inner}</div>`;
      }).join('')}
    </div>`).join('');
}

function sidebarHtml(role, active, user) {
  const isSys = !!(user && user.role === 'sysadmin');
  let nav = TEACHER_NAV;
  if (isSys) nav = SYSADMIN_NAV;
  else if (role === 'admin') nav = ADMIN_NAV;
  else if (role === 'parent') nav = PARENT_NAV;
  const isAdmin = role === 'admin' || isSys;
  const subtitle = isSys ? '系统管理' : (isAdmin ? '学校管理' : (role === 'parent' ? '家长工作台' : '教师工作台'));
  const roleName = ROLE_NAMES[isSys ? 'sysadmin' : role] || '';
  const initial = escapeHtml((user && user.name ? user.name : '?').slice(-1));

  return `
<div id="${isAdmin ? 'adminSidebar' : 'teacherSidebar'}" class="sidebar sidebar-light">
  <div class="sidebar-header">
    <div class="sidebar-brand">
      <div class="sidebar-logo">
        <svg viewBox="0 0 24 24" fill="white"><path d="M12 3L1 9l4 2.18v6L12 21l7-3.82v-6l2-1.09V17h2V9L12 3zm6.82 6L12 12.72 5.18 9 12 5.28 18.82 9zM17 15.99l-5 2.73-5-2.73v-3.72L12 15l5-2.73v3.72z"/></svg>
      </div>
      <div class="sidebar-brand-text">
        <div class="sidebar-title">临港慧批</div>
        <div class="sidebar-subtitle">${subtitle}</div>
      </div>
      <button class="sidebar-collapse-btn" id="sidebarCollapseBtn" title="折叠/展开侧边栏">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M9.4 4.8v14.4"/></svg>
      </button>
    </div>
  </div>
  <div class="sidebar-nav">${navHtml(nav, active)}</div>
  <div class="sidebar-footer">
    ${user && user.role === 'teacher' ? `<a class="side-ai-card" href="/teacher/dashboard?page=shixiaozhi" title="和 AI 助手对话">
      <div class="side-ai-avatar"><i class="fas fa-wand-magic-sparkles"></i></div>
      <div class="side-ai-text"><div class="side-ai-name">AI 助手<span class="side-ai-tag">AI</span></div><div class="side-ai-desc">备课 · 出题 · 批改</div></div>
      <i class="fas fa-arrow-right side-ai-go"></i>
    </a>` : (user && user.role === 'parent' ? `<a class="side-ai-card" href="/parent/ai" title="AI 家长助手">
      <div class="side-ai-avatar"><i class="fas fa-comments"></i></div>
      <div class="side-ai-text"><div class="side-ai-name">AI 家长助手<span class="side-ai-tag">AI</span></div><div class="side-ai-desc">学情 · 身心健康 · 沟通</div></div>
      <i class="fas fa-arrow-right side-ai-go"></i>
    </a>` : '')}
  </div>
  <div class="user-menu" id="userMenu">
    <button type="button" class="um-trigger" id="umTrigger">
      <span class="um-avatar">${initial}</span>
      <span class="um-meta"><span class="um-name">${escapeHtml(user ? user.name : '')}</span><span class="um-role">${roleName}</span></span>
      <i class="fas fa-chevron-down um-caret"></i>
    </button>
    <div class="um-panel" role="menu">
      <div class="um-head"><span class="um-avatar um-avatar-lg">${initial}</span><span class="um-head-info"><span class="um-head-name">${escapeHtml(user ? user.name : '')}</span><span class="um-head-sub">${escapeHtml(user ? user.uid : '')}</span></span></div>
      <a class="um-item" href="/profile"><i class="fas fa-user"></i>个人中心</a>
      <a class="um-item" href="/profile"><i class="fas fa-gear"></i>设置</a>
      <div class="um-sep"></div>
      <a class="um-item danger" href="/logout"><i class="fas fa-right-from-bracket"></i>退出登录</a>
    </div>
  </div>
</div>`;
}

function topbarHtml(title, subtitle, user) {
  const roleName = user ? (ROLE_NAMES[user.role] || '') : '';
  const initial = escapeHtml(((user && user.name) || '?').slice(-1));
  const hue = (user && user.avatar_hue) || 220;
  const avatarBg = `linear-gradient(135deg, hsl(${hue} 72% 62%), hsl(${(hue + 40) % 360} 72% 55%))`;
  return `
<div class="topbar">
  <div class="topbar-left">
    <button class="sx-nav-toggle" id="mobileNavToggle" aria-label="打开导航菜单"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg></button>
    <div><div class="page-title">${escapeHtml(title || '')}</div><div class="page-subtitle">${escapeHtml(subtitle || '')}</div></div>
  </div>
  <div class="topbar-right">
    <button class="icon-btn" id="fullscreenBtn" title="全屏"><i class="fas fa-expand"></i></button>
    <div class="notif-wrap">
      <button class="icon-btn" id="notifBtn" title="通知"><i class="fas fa-bell"></i><span class="dot" id="notifDot" style="display:none;"></span></button>
    </div>
    <div class="tb-user" id="tbUser">
      <button class="tb-user-btn" id="tbUserBtn">
        <span class="avatar sm" style="background:${avatarBg}">${initial}</span>
        <span class="tb-user-info"><span class="tb-user-name">${escapeHtml((user && user.name) || '')}</span><span class="tb-user-role">${escapeHtml(roleName)}</span></span>
        <i class="fas fa-chevron-down" style="font-size:0.7rem;color:#94a3b8;"></i>
      </button>
      <div class="tb-user-panel" id="tbUserPanel">
        <a href="/profile"><i class="fas fa-circle-user"></i>个人中心</a>
        <a href="/profile"><i class="fas fa-gear"></i>账号设置</a>
        <div class="tb-user-sep"></div>
        <a href="/logout" class="tb-logout"><i class="fas fa-right-from-bracket"></i>退出登录</a>
      </div>
    </div>
  </div>
</div>`;
}

function avatar(user, size = '') {
  const name = user && user.name ? user.name : '?';
  const hue = (user && user.avatar_hue) || 220;
  const initial = escapeHtml(name.slice(-1));
  const cls = size === 'lg' ? 'avatar lg' : (size === 'sm' ? 'avatar sm' : 'avatar');
  const bg = `linear-gradient(135deg, hsl(${hue} 72% 62%), hsl(${(hue + 40) % 360} 72% 55%))`;
  return `<span class="${cls}" style="background:${bg}">${initial}</span>`;
}

function badge(text, color = 'gray') {
  return `<span class="badge badge-${color}">${escapeHtml(text)}</span>`;
}

function kpiCard({ label, value, unit, icon, bg, trend, trendDir }) {
  const trendHtml = trend
    ? `<div class="stat-trend ${trendDir === 'down' ? 'down' : 'up'}"><i class="fas fa-arrow-${trendDir === 'down' ? 'down' : 'up'}"></i>${escapeHtml(trend)}</div>`
    : '';
  return `
  <div class="stat-card">
    <div class="stat-header">
      <div>
        <div class="stat-value">${escapeHtml(String(value))}${unit ? `<small style="font-size:13px;color:var(--text-light);font-weight:600;"> ${escapeHtml(unit)}</small>` : ''}</div>
        <div class="stat-label">${escapeHtml(label)}</div>
      </div>
      <div class="stat-icon" style="background:${bg || 'linear-gradient(135deg,#4f7cf7,#667eea)'}"><i class="fas ${icon}"></i></div>
    </div>
    ${trendHtml}
  </div>`;
}

function chips(items, active) {
  return `<div class="chips">${items.map((it) => {
    const label = typeof it === 'string' ? it : it.label;
    const key = typeof it === 'string' ? it : it.key;
    return `<span class="chip${key === active ? ' active' : ''}" data-chip="${escapeHtml(key)}">${escapeHtml(label)}</span>`;
  }).join('')}</div>`;
}

function pbar(pct, color = '') {
  const p = Math.max(0, Math.min(100, pct));
  return `<div class="pbar"><div class="pbar-fill ${color}" style="width:${p}%"></div></div>`;
}

function emptyState(text) {
  return `<div class="empty"><i class="fas fa-inbox"></i><div>${escapeHtml(text || '暂无数据')}</div></div>`;
}

function lineChart({ points, labels, width = 480, height = 200, id = 'lc' }) {
  const pad = { l: 34, r: 16, t: 20, b: 28 };
  const iw = width - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const max = Math.max(...points, 100);
  const min = Math.min(...points, 0) - 10;
  const range = max - min || 1;
  const x = (i) => pad.l + (i / (points.length - 1)) * iw;
  const y = (v) => pad.t + (1 - (v - min) / range) * ih;
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
  const area = `${path} L${x(points.length - 1)},${pad.t + ih} L${x(0)},${pad.t + ih} Z`;
  const grid = [0, 0.5, 1].map((f) => {
    const yy = pad.t + f * ih;
    const val = Math.round(max - f * range);
    return `<line x1="${pad.l}" y1="${yy}" x2="${width - pad.r}" y2="${yy}" stroke="rgba(148,163,184,0.25)"/><text x="${pad.l - 6}" y="${yy + 3}" text-anchor="end" font-size="9" fill="#94a3b8">${val}</text>`;
  }).join('');
  const dots = points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p).toFixed(1)}" r="4" fill="#818cf8"/>`).join('');
  const lab = labels.map((l, i) => `<text x="${x(i).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="9" fill="#94a3b8">${escapeHtml(l)}</text>`).join('');
  const vals = points.map((p, i) => `<text x="${x(i).toFixed(1)}" y="${y(p) - 8}" text-anchor="middle" font-size="9" fill="#64748b">${p}</text>`).join('');
  return `
  <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block">
    <defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(102,126,234,0.25)"></stop><stop offset="100%" stop-color="rgba(102,126,234,0)"></stop></linearGradient>
      <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#818cf8"></stop><stop offset="100%" stop-color="#06b6d4"></stop></linearGradient>
    </defs>
    ${grid}<path d="${area}" fill="url(#${id}g)"></path><path d="${path}" fill="none" stroke="url(#${id}s)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>
    ${dots}${vals}${lab}
  </svg>`;
}

function donutChart({ value, max, size = 120, color = '#667eea', label }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value / max));
  return `
  <svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#eef1f7" stroke-width="12"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * pct).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="48%" text-anchor="middle" font-size="20" font-weight="800" fill="#0f172a">${value}</text>
    <text x="50%" y="62%" text-anchor="middle" font-size="9" fill="#94a3b8">${escapeHtml(label || '')}</text>
  </svg>`;
}

function pageShell({ user, role, title, subtitle, active, body, extraCss = '', extraJs = '' }) {
  const isSys = !!(user && user.role === 'sysadmin');
  const isAdmin = role === 'admin' || isSys;
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title || '')} - 临港慧批 ${isSys ? '系统管理端' : (isAdmin ? '学校端' : (role === 'parent' ? '家长端' : '教师端'))}</title>
  <link rel="icon" type="image/png" href="/images/logoP.png">
  <link rel="stylesheet" href="/assets/icons/fontawesome/css/all.min.css">
  <link rel="stylesheet" href="/assets/css/teacher/styles.css">
  <link rel="stylesheet" href="/assets/css/teacher/appearance.css">
  <link rel="stylesheet" href="/assets/css/app.css?v=8">
  <link rel="stylesheet" href="/assets/css/theme.css?v=8">
  ${extraCss}
</head>
<body>
  ${sidebarHtml(role, active, user)}
  <div class="main-content">
    ${topbarHtml(title, subtitle, user)}
    <div class="content">
      ${body}
    </div>
  </div>
  <script src="/assets/libs/jquery-3.6.0.min.js"></script>
  <script src="/assets/libs/bootstrap.bundle.min.js"></script>
  <script src="/assets/js/app.js?v=3"></script>
  <script src="/assets/js/ai-upload.js?v=1"></script>
  ${extraJs}
</body>
</html>`;
}

// KaTeX（本地 assets/libs/katex）：AI 解析中的公式（$...$ / $$...$$ / \(...\) / \[...\]）渲染
const KATEX_CSS = '<link rel="stylesheet" href="/assets/libs/katex/katex.min.css">';
const KATEX_DELIMS = JSON.stringify([
  { left: '$$', right: '$$', display: true },
  { left: '$', right: '$', display: false },
  { left: '\\(', right: '\\)', display: false },
  { left: '\\[', right: '\\]', display: true },
]);
const KATEX_JS = `<script src="/assets/libs/katex/katex.min.js"></script>
<script src="/assets/libs/katex/mhchem.min.js"></script>
<script src="/assets/libs/katex/auto-render.min.js"></script>
<script>try { if (window.renderMathInElement) renderMathInElement(document.body, { delimiters: ${KATEX_DELIMS}, throwOnError: false, strict: 'ignore' }); } catch (e) {}</script>`;

module.exports = {
  ROLE_NAMES, avatar, badge, kpiCard, chips, pbar, emptyState, lineChart, donutChart, pageShell, svg, ICONS,
  KATEX_CSS, KATEX_JS,
};
