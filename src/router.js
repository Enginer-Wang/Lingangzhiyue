'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { getDB } = require('./db');
const { parseFormBody, parseJsonBody, json, redirect, html } = require('./util');
const { getUser, destroySession } = require('./session');
const api = require('./api');
const scan = require('./scan');
const aiScan = require('./ai_scan');
const homeworkAi = require('./homework_ai');
const aiAdmin = require('./ai_admin');
const parentAnalysis = require('./parent_analysis');
const schedule = require('./schedule');
const aiChat = require('./ai_chat');
const parentAi = require('./parent_ai');
const sysAdmin = require('./sys_admin');
const aiViews = require('./views/ai_views');
const scanViews = require('./views/scan_views');
const crud = require('./crud');
const profileView = require('./views/profile');
const { loginPage } = require('./views/login');
const teacher = require('./views/teacher');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
};

async function handle(req, res, pathname, url) {
  const method = req.method;

  // 登录持久化：每次请求滑动续期（24h 无操作 / 勾选 30 天自动登录 → 30 天），并把新的 Cookie 过期时间回写给浏览器
  getUser(req);
  if (req._svCookie) res.setHeader('Set-Cookie', req._svCookie);

  // ---------- API ----------
  if (pathname.startsWith('/api/')) {
    await handleApi(req, res, pathname, url);
    return;
  }

  // ---------- 认证动作 ----------
  if (pathname === '/login' && method === 'POST') {
    const body = await parseFormBody(req);
    await api.handleLogin(req, res, body);
    return;
  }
  if (pathname === '/logout') {
    destroySession(req);
    res.setHeader('Set-Cookie', 'sv_session=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax');
    redirect(res, '/login');
    return;
  }

  // ---------- 页面路由 ----------
  const user = getUser(req);

  // 公开页面
  if (pathname === '/student/login') { redirect(res, '/parent/index'); return; }
  if (pathname === '/login' || pathname === '/parent/index') {
    const roleHint = pathname === '/parent/index' ? '家长' : '教师 / 管理员';
    const err = url.searchParams.get('err') || '';
    html(res, loginPage({ error: err, roleHint }));
    return;
  }
  if (pathname === '/register') { html(res, registerPage()); return; }
  if (pathname === '/forgot_password') { html(res, simplePage('找回密码', '请通过手机号验证重置密码。')); return; }

  // 首页：营销落地页
  if (pathname === '/') {
    const landing = path.join(__dirname, '..', 'public', 'index.html');
    if (fs.existsSync(landing)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(landing).pipe(res);
    } else {
      redirect(res, '/login');
    }
    return;
  }

  // 个人中心
  if (pathname === '/profile') {
    if (!user) { redirect(res, '/login'); return; }
    html(res, profileView.profilePage(user));
    return;
  }

  // 受保护页面
  if (pathname.startsWith('/teacher') || pathname.startsWith('/game/')) {
    if (!requireRole(res, user, 'teacher')) return;
    await handleTeacher(req, res, pathname, url, user);
    return;
  }
  if (pathname.startsWith('/student')) {
    // 学生端已并入家长端：旧的学生端链接统一跳转到家长端对应页面
    const stuMap = {
      '/student/login': '/parent/index',
      '/student/dashboard': '/parent/home',
      '/student/homework': '/parent/homework',
      '/student/grades': '/parent/grades',
      '/student/wrong': '/parent/wrong',
      '/student/report': '/parent/report',
      '/student/video': '/parent/video',
    };
    redirect(res, stuMap[pathname] || '/parent/home');
    return;
  }
  if (pathname.startsWith('/parent')) {
    if (!requireRole(res, user, 'parent')) return;
    await handleParent(req, res, pathname, url, user);
    return;
  }
  if (pathname.startsWith('/sys_admin')) {
    if (!requireRole(res, user, 'sysadmin')) return;
    await handleSysAdmin(req, res, pathname, url, user);
    return;
  }
  if (pathname.startsWith('/school_admin')) {
    if (!requireRole(res, user, 'admin')) return;
    await handleAdmin(req, res, pathname, user);
    return;
  }

  // 营销二级页占位（原站营销站点页面，本地版仅还原核心产品）
  if (/^\/(hardware|articles|news|about|help|downloads|support|open)(\/|$)/.test(pathname)) {
    html(res, marketingPage(pathname), 200);
    return;
  }

  html(res, notFound(), 404);
}

function isAdminRole(u) { return !!u && (u.role === 'admin' || u.role === 'sysadmin'); }

function requireRole(res, user, role) {
  if (user && (user.role === role || (role === 'admin' && user.role === 'sysadmin'))) return true;
  redirect(res, '/login');
  return false;
}

function loadView(name) {
  try { return require('./views/' + name); } catch (e) { return null; }
}

async function handleTeacher(req, res, pathname, url, user) {
  if (pathname === '/teacher/dashboard' || pathname === '/teacher') {
    const page = url.searchParams.get('page');
    const pages = loadView('teacher_pages');
    if (page === 'game' && pages && pages.gameCenter) { html(res, pages.gameCenter(user)); return; }
    if (page === 'shixiaozhi' && pages && pages.shixiaozhi) {
      html(res, pages.shixiaozhi(user, { c: url.searchParams.get('c'), fresh: url.searchParams.get('new') === '1' }));
      return;
    }
    html(res, teacher.teacherDashboard(user));
    return;
  }
  if (pathname === '/game/random_picker') {
    const extra = loadView('teacher_extra');
    if (extra && extra.teacherPicker) { html(res, extra.teacherPicker(user)); return; }
  }
  if (pathname === '/teacher/ai-check') { html(res, aiViews.teacherAiCheck(user)); return; }
  if (pathname === '/teacher/ai-check/report') {
    const id = Number(url.searchParams.get('id')) || 0;
    const out = aiViews.teacherAiReport(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('AI 分析报告不存在'), 404); return;
  }
  if (pathname === '/teacher/ai-check/item') {
    const id = Number(url.searchParams.get('id')) || 0;
    const out = aiViews.teacherAiItem(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('原卷不存在'), 404); return;
  }
  if (pathname === '/teacher/scan') { redirect(res, '/teacher/ai-check'); return; }
  if (pathname === '/teacher/scan/class') {
    const id = url.searchParams.get('id') || null;
    const out = scanViews.teacherScanClass(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('暂无扫描批改任务'), 404); return;
  }
  if (pathname === '/teacher/scan/student') {
    const id = url.searchParams.get('id');
    const out = scanViews.teacherScanStudent(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('学生提交不存在'), 404); return;
  }
  const extra = loadView('teacher_extra');
  if (pathname === '/teacher/homework' && extra && typeof extra.teacherHomework === 'function') {
    html(res, extra.teacherHomework(user, url.searchParams.get('date') || ''));
    return;
  }
  if (pathname === '/teacher/homework/detail' && extra && typeof extra.teacherHomeworkDetail === 'function') {
    const id = url.searchParams.get('id');
    const out = extra.teacherHomeworkDetail(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('作业不存在'), 404);
    return;
  }
  const pages = loadView('teacher_pages');
  if (pages && typeof pages.renderPage === 'function') {
    const out = pages.renderPage(user, pathname);
    if (out) { html(res, out); return; }
  }
  if (extra && typeof extra.renderPage === 'function') {
    const out = extra.renderPage(user, pathname);
    if (out) { html(res, out); return; }
  }
  html(res, notFound(), 404);
}

async function handleParent(req, res, pathname, url, user) {
  const v = loadView('parent');
  if (pathname === '/parent/ai') {
    const pai = loadView('parent_ai');
    if (pai) { html(res, pai.parentAi(user, { c: url.searchParams.get('c'), fresh: url.searchParams.get('new') === '1' })); return; }
  }
  if (pathname === '/parent/analysis') {
    const pa = loadView('parent_analysis');
    if (pa) { html(res, pa.parentAnalysis(user)); return; }
  }
  if (pathname === '/parent/analysis/detail') {
    const pa = loadView('parent_analysis');
    const id = Number(url.searchParams.get('id')) || 0;
    const out = pa && pa.parentAnalysisDetail(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('分析记录不存在'), 404); return;
  }
  if (pathname === '/parent/homework' && v && typeof v.parentHomework === 'function') {
    const out = v.parentHomework(user, url.searchParams.get('date') || '');
    if (out) { html(res, out); return; }
  }
  if (pathname === '/parent/homework/detail' && v && typeof v.parentHomeworkDetail === 'function') {
    const id = url.searchParams.get('id');
    const out = v.parentHomeworkDetail(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('作业不存在'), 404);
    return;
  }
  if (pathname === '/parent/scan/detail') {
    const id = url.searchParams.get('id');
    const out = scanViews.parentScanDetail(user, id);
    if (out) { html(res, out); return; }
    html(res, notFound('作答不存在'), 404);
    return;
  }
  if (pathname === '/parent/paper' && v && typeof v.parentPaper === 'function') {
    const id = url.searchParams.get('id') || null;
    const out = v.parentPaper(user, id, {
      date: url.searchParams.get('date') || '',
      subject: url.searchParams.get('subject') || '',
      source: url.searchParams.get('source') || '',
    });
    if (out) { html(res, out); return; }
    html(res, notFound('原卷不存在'), 404);
    return;
  }
  if (v && typeof v.renderPage === 'function') {
    const out = v.renderPage(user, pathname);
    if (out) { html(res, out); return; }
  }
  html(res, notFound('家长端建设中…'), 200);
}


async function handleSysAdmin(req, res, pathname, url, user) {
  const v = loadView('sys_admin');
  if (pathname === '/sys_admin/ai_settings') {
    const adminView = require('./views/admin');
    html(res, adminView.adminAiSettings(user));
    return;
  }
  if (v && typeof v.renderPage === 'function') {
    const out = v.renderPage(user, pathname);
    if (out) { html(res, out); return; }
  }
  html(res, notFound(), 404);
}

async function handleAdmin(req, res, pathname, user) {
  if (pathname === '/school_admin/ai_settings') {
    if (user && user.role === 'sysadmin') { redirect(res, '/sys_admin/ai_settings'); return; }
    html(res, notFound('AI API 设置已移至系统管理员端'), 403);
    return;
  }
  const v = loadView('admin');
  if (v && typeof v.renderPage === 'function') {
    const out = v.renderPage(user, pathname);
    if (out) { html(res, out); return; }
  }
  html(res, notFound('页面不存在'), 404);
}

async function handleApi(req, res, pathname, url) {
  switch (pathname) {
    case '/api/send_sms.php': {
      const body = await parseFormBody(req);
      api.handleSendSms(req, res, body);
      return;
    }
    case '/api/slider_captcha.php': {
      const body = await parseFormBody(req);
      api.handleSliderCaptcha(req, res, url, body);
      return;
    }
    case '/api/homework/submit': {
      const user = getUser(req);
      if (!user || (user.role !== 'student' && user.role !== 'parent')) { json(res, 401, { success: false, error: '请先登录家长账号' }); return; }
      const jb = await parseJsonBody(req);
      api.handleHomeworkSubmit(req, res, jb, user);
      return;
    }
    case '/api/homework/create': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      const jb = await parseJsonBody(req);
      api.handleHomeworkCreate(req, res, jb, user);
      return;
    }
    case '/api/homework/ai-parse': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      await homeworkAi.handleAiParse(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/homework/ai-answers': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      await homeworkAi.handleAiAnswers(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/homework/save-answers': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      homeworkAi.handleSaveAnswers(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/homework/photo-submit': {
      const user = getUser(req);
      if (!user || (user.role !== 'parent' && user.role !== 'student')) { json(res, 401, { success: false, error: '请先登录家长账号' }); return; }
      await homeworkAi.handlePhotoSubmit(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/homework/progress': {
      const user = getUser(req);
      if (!user) { json(res, 401, { success: false, error: '请先登录' }); return; }
      homeworkAi.handleHomeworkProgress(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/essay/create': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      const jb = await parseJsonBody(req);
      api.handleEssayCreate(req, res, jb, user);
      return;
    }
    case '/api/task/create': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      const jb = await parseJsonBody(req);
      api.handleTaskCreate(req, res, jb, user);
      return;
    }
    case '/api/invite/create': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '请先登录管理员账号' }); return; }
      const jb = await parseJsonBody(req);
      api.handleInviteCreate(req, res, jb, user);
      return;
    }
    case '/api/invite/disable': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '请先登录管理员账号' }); return; }
      const jb = await parseJsonBody(req);
      api.handleInviteDisable(req, res, jb, user);
      return;
    }
    case '/api/scan/batch': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      const jb = await parseJsonBody(req);
      scan.handleScanBatch(req, res, jb, user);
      return;
    }
    case '/api/scan/class_analysis': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      const jb = await parseJsonBody(req);
      scan.classAnalysis(req, res, jb, user);
      return;
    }
    case '/api/ai/scan/create': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanCreate(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/ai/analyze': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      const jb = await parseJsonBody(req);
      await aiScan.handleAnalyzeImage(req, res, jb, user);
      return;
    }
    case '/api/ai/scan/summary': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanSummary(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/ai/scan/progress': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanProgress(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/ai/scan/finish': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanFinish(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/ai/scan/add-image': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanAddImage(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/ai/scan/start': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanStart(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/ai/scan/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiScan.handleScanDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/task/complete': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTaskComplete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/task/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTaskDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/schedule/create': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      schedule.handleCreate(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/schedule/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      schedule.handleDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/teacher/ai-chat': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      await aiChat.handleChat(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/teacher/ai-conversation/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '请先登录教师账号' }); return; }
      aiChat.handleConversationDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/sys/school/save': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      sysAdmin.handleSchoolSave(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/sys/school/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      sysAdmin.handleSchoolDelete(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/sys/school/balance': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      sysAdmin.handleSchoolBalance(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/sys/school_admin/save': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      sysAdmin.handleSchoolAdminSave(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/sys/school_admin/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      sysAdmin.handleSchoolAdminDelete(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/sys/reset-password': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      sysAdmin.handleResetPassword(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/admin/banner/save': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleBannerSave(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/admin/import-students': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleStudentImport(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/admin/dashboard-stats': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      const { getDashboardStats } = require('./admin_stats');
      json(res, 200, { success: true, stats: getDashboardStats() });
      return;
    }
    case '/api/admin/banner/delete': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleBannerDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/template/save': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTemplateSave(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/template/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTemplateDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/group/join': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleGroupJoin(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/group/leave': {
      const user = getUser(req);
      if (!user || user.role !== 'teacher') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleGroupLeave(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/student/add': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleStudentAdd(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/teacher/add': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTeacherAdd(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/class/add': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleClassAdd(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/student/update': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleStudentUpdate(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/student/delete': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleStudentDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/teacher/update': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTeacherUpdate(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/teacher/delete': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleTeacherDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/class/update': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleClassUpdate(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/class/delete': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleClassDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/parent/bind': {
      const user = getUser(req);
      if (!user || user.role !== 'parent') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleParentBind(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/parent/password': {
      const user = getUser(req);
      if (!user || user.role !== 'parent') { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleParentPassword(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/parent/analysis': {
      const user = getUser(req);
      if (!user || user.role !== 'parent') { json(res, 401, { success: false, error: '请先登录家长账号' }); return; }
      await parentAnalysis.handleAnalyze(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/parent/analysis/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'parent') { json(res, 401, { success: false, error: '请先登录家长账号' }); return; }
      parentAnalysis.handleDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/parent/ai-chat': {
      const user = getUser(req);
      if (!user || user.role !== 'parent') { json(res, 401, { success: false, error: '请先登录家长账号' }); return; }
      await parentAi.handleChat(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/parent/ai-conversation/delete': {
      const user = getUser(req);
      if (!user || user.role !== 'parent') { json(res, 401, { success: false, error: '请先登录家长账号' }); return; }
      parentAi.handleConversationDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/password': {
      const user = getUser(req);
      if (!user) { json(res, 401, { success: false, error: '请先登录' }); return; }
      crud.handlePassword(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/subject/add': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleSubjectAdd(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/subject/delete': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleSubjectDelete(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/school/update': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleSchoolUpdate(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/settings/save': {
      const user = getUser(req);
      if (!user || !isAdminRole(user)) { json(res, 401, { success: false, error: '无权限' }); return; }
      crud.handleSettingsSave(req, res, await parseJsonBody(req), user);
      return;
    }
    case '/api/admin/ai-settings': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      aiAdmin.handleGet(req, res);
      return;
    }
    case '/api/admin/ai-settings/save': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      await aiAdmin.handleSave(req, res, await parseJsonBody(req));
      return;
    }
    case '/api/admin/ai-settings/test': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      await aiAdmin.handleTest(req, res);
      return;
    }
    case '/api/admin/ai-settings/balance': {
      const user = getUser(req);
      if (!user || user.role !== 'sysadmin') { json(res, 401, { success: false, error: '无权限' }); return; }
      await aiAdmin.handleBalance(req, res);
      return;
    }
    case '/api/qrcode/generate':
      api.handleQrcodeGenerate(req, res);
      return;
    case '/api/qrcode/status':
      api.handleQrcodeStatus(req, res, url);
      return;
    case '/api/qrcode/do_login': {
      const jb = await parseJsonBody(req);
      api.handleQrcodeDoLogin(req, res, jb);
      return;
    }
    case '/api/qrcode/confirm': {
      const jb = await parseJsonBody(req);
      api.handleQrcodeConfirm(req, res, jb);
      return;
    }
    default:
      json(res, 404, { success: false, error: '接口不存在' });
  }
}

function registerPage() {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>注册 - 临港慧批</title>
<link href="/assets/libs/bootstrap.min.css" rel="stylesheet"><link href="/assets/icons/fontawesome/css/all.min.css" rel="stylesheet">
<link href="/assets/css/app.css" rel="stylesheet"><style>body{background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh;}</style></head>
<body><div class="card" style="width:400px;padding:32px;">
<div style="display:flex;align-items:center;gap:12px;margin-bottom:20px;"><img src="/images/logoP.png" style="width:44px;height:44px;border-radius:12px;"><div><div style="font-weight:800;font-size:1.1rem;">临港慧批</div><div style="color:var(--text-mute);font-size:0.8rem;">注册账号，开启智慧教学</div></div></div>
<div class="field"><label>手机号</label><input placeholder="请输入手机号"></div>
<div class="field"><label>密码</label><input type="password" placeholder="请设置密码"></div>
<div class="field"><label>身份</label><select><option>教师</option><option>学生</option><option>家长</option><option>学校管理员</option></select></div>
<button class="btn btn-primary" style="width:100%;justify-content:center;">立即注册</button>
<div style="text-align:center;margin-top:16px;font-size:0.86rem;color:var(--text-sub);">已有账号？<a href="/login" style="color:var(--primary);font-weight:600;">去登录</a></div>
</div></body></html>`;
}

function simplePage(title, msg) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>${title} - 临港慧批</title>
<link href="/assets/libs/bootstrap.min.css" rel="stylesheet"><link href="/assets/css/app.css" rel="stylesheet"></head>
<body style="background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh;">
<div class="card" style="width:360px;text-align:center;padding:36px;"><h5 style="font-weight:800;">${title}</h5><p style="color:var(--text-sub);font-size:0.88rem;">${msg}</p><a class="btn btn-primary" style="justify-content:center;" href="/login">返回登录</a></div></body></html>`;
}

function profilePage(user) {
  const roleName = { teacher: '教师', student: '学生', parent: '家长', admin: '学校管理员' }[user.role] || '';
  const db = getDB();
  let extra = '';
  if (user.role === 'student' && user.class_id) {
    const cls = db.prepare('SELECT name FROM classes WHERE id = ?').get(user.class_id);
    extra = `<div class="field"><label>班级</label><div style="padding:9px 0;">${cls ? cls.name : ''}</div></div>`;
  }
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>个人中心 - 临港慧批</title>
<link href="/assets/libs/bootstrap.min.css" rel="stylesheet"><link href="/assets/icons/fontawesome/css/all.min.css" rel="stylesheet">
<link href="/assets/css/app.css" rel="stylesheet"></head><body style="background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh;">
<div class="card" style="width:440px;padding:32px;">
<div style="display:flex;align-items:center;gap:16px;margin-bottom:24px;">
  <span class="avatar lg" style="background:linear-gradient(135deg,hsl(${user.avatar_hue || 220} 72% 62%),hsl(${(user.avatar_hue || 220) + 40} 72% 55%))">${user.name.slice(-1)}</span>
  <div><div style="font-weight:800;font-size:1.2rem;">${user.name}</div><div style="color:var(--text-mute);font-size:0.82rem;">${roleName} · UID ${user.uid}</div></div>
</div>
<div class="field"><label>账号</label><div style="padding:9px 0;">${user.username || '-'}</div></div>
<div class="field"><label>手机号</label><div style="padding:9px 0;">${user.phone || '-'}</div></div>
${extra}
<a class="btn btn-primary" style="width:100%;justify-content:center;" href="${api.roleDashboard(user.role)}">返回工作台</a>
<div style="text-align:center;margin-top:14px;"><a href="/logout" style="color:var(--red);font-size:0.86rem;">退出登录</a></div>
</div></body></html>`;
}

function notFound(msg) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>404</title>
<link href="/assets/css/app.css" rel="stylesheet"></head><body style="background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;">
<div><div style="font-size:4rem;font-weight:800;color:var(--primary);">404</div><p style="color:var(--text-sub);">${msg || '页面不存在'}</p><a href="/" class="btn btn-primary">返回首页</a></div></body></html>`;
}

function marketingPage(pathname) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>页面建设中 - 临港慧批</title>
<link href="/assets/libs/bootstrap.min.css" rel="stylesheet"><link href="/assets/icons/fontawesome/css/all.min.css" rel="stylesheet">
<link href="/assets/css/app.css" rel="stylesheet"></head><body style="background:var(--bg);display:flex;align-items:center;justify-content:center;min-height:100vh;">
<div class="card" style="width:420px;text-align:center;padding:40px 32px;">
  <div style="font-size:2.6rem;color:var(--primary);margin-bottom:12px;"><i class="fas fa-hammer"></i></div>
  <h5 style="font-weight:800;">页面建设中</h5>
  <p style="color:var(--text-sub);font-size:0.88rem;margin:10px 0 22px;">「${pathname}」为原站营销站点页面，本地还原版聚焦于智慧教学核心产品（登录 + 教师/学生/家长/学校管理员四端），该页未包含在内。</p>
  <div style="display:flex;gap:10px;justify-content:center;">
    <a class="btn btn-primary" href="/">返回首页</a>
    <a class="btn btn-outline" href="/login">进入系统</a>
  </div>
</div></body></html>`;
}

module.exports = { handle };
