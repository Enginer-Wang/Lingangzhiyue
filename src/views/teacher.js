'use strict';
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, chips, pbar, emptyState, avatar, svg } = require('../render');
const { escapeHtml, fmtDate, timeAgo } = require('../util');

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 12) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function sparkline(points, color) {
  const w = 96, h = 28;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const range = (max - min) || 1;
  const pts = points.map((p, i) => `${(i / (points.length - 1) * w).toFixed(0)},${(h - 4 - (p - min) / range * (h - 8)).toFixed(0)}`).join(' ');
  return `<svg class="hd-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"></polyline></svg>`;
}

function teacherDashboard(user) {
  const db = getDB();
  const schoolId = user.school_id || 1;
  const classes = db.prepare('SELECT * FROM classes WHERE school_id = ?').all(schoolId);
  const classCount = classes.length;
  const classIds = classes.map((c) => c.id);
  const studentCount = classIds.length
    ? db.prepare(`SELECT COUNT(*) c FROM users WHERE role = 'student' AND class_id IN (${classIds.map(() => '?').join(',')})`).get(...classIds).c
    : 0;
  const subjectCount = db.prepare('SELECT COUNT(*) c FROM subjects').get().c;

  const pending = db.prepare("SELECT COUNT(*) c FROM tasks WHERE teacher_id = ? AND status IN ('pending','grading')").get(user.id).c;
  const gradedTotal = db.prepare("SELECT COUNT(*) c FROM tasks WHERE teacher_id = ? AND status = 'done'").get(user.id).c;
  const recentSubs = db.prepare(`
    SELECT COUNT(*) c FROM submissions s JOIN homework h ON h.id = s.homework_id
    WHERE h.teacher_id = ? AND s.status = 'graded'`).get(user.id).c;

  const recentTasks = db.prepare('SELECT * FROM tasks WHERE teacher_id = ? ORDER BY created_at DESC LIMIT 5').all(user.id);
  const recentSubRows = db.prepare(`
    SELECT s.*, h.title AS hw_title, u.name AS sname, u.avatar_hue
    FROM submissions s JOIN homework h ON h.id = s.homework_id JOIN users u ON u.id = s.student_id
    WHERE h.teacher_id = ? ORDER BY s.submitted_at DESC LIMIT 5`).all(user.id);

  const taskStatus = { pending: ['待批改', 'amber'], grading: ['批改中', 'blue'], done: ['已完成', 'green'], closed: ['已关闭', 'gray'] };

  // 批改进度列表
  const taskRows = recentTasks.length ? recentTasks.map((t) => {
    const [label, color] = taskStatus[t.status] || [t.status, 'gray'];
    const pct = t.total ? Math.round(t.graded / t.total * 100) : 0;
    return `<a href="/teacher/scan/class" style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #f3f6fb;color:inherit;text-decoration:none;">
      <div style="flex:1;min-width:0;"><div style="font-weight:600;font-size:0.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.title)}</div>
      <div style="color:#98a2b6;font-size:0.74rem;margin-top:2px;">${t.graded}/${t.total} 份 · 点击查看班级分析</div></div>
      <div style="width:90px;">${pbar(pct, t.status === 'done' ? 'green' : '')}</div>
      <span class="badge badge-${color}">${escapeHtml(label)}</span>
    </a>`;
  }).join('') : emptyState('暂无批改任务');

  // 最近提交列表
  const subRows = recentSubRows.length ? recentSubRows.map((s) => {
    const st = s.status === 'graded' ? ['已批改', 'green'] : ['待批改', 'amber'];
    return `<a href="/teacher/scan/student?id=${s.id}" style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #f3f6fb;color:inherit;text-decoration:none;">
      ${avatar({ name: s.sname, avatar_hue: s.avatar_hue }, 'sm')}
      <div style="flex:1;min-width:0;"><div style="font-weight:600;font-size:0.86rem;">${escapeHtml(s.sname)}</div>
      <div style="color:#98a2b6;font-size:0.74rem;">${escapeHtml(s.hw_title)} · 点击查看分析</div></div>
      <span class="badge badge-${st[1]}">${escapeHtml(st[0])}</span>
    </a>`;
  }).join('') : emptyState('暂无学生提交');

  const quick = [
    ['create_task', 'fa-clipboard-list', 't-blue', '布置作业'],
    ['task_center', 'fa-list-check', 't-green', '任务中心'],
    ['scan_upload', 'fa-file-import', 't-orange', '扫描上传'],
    ['essay_grade', 'fa-pen-nib', 't-violet', '作文智批'],
    ['learning_analytics', 'fa-chart-line', 't-indigo', '学情分析'],
    ['combo_list', 'fa-database', 't-cyan', '题目组合'],
    ['video_courses', 'fa-video', 't-amber', '视频课程'],
  ];
  const quickHtml = quick.map(([href, icon, cls, label]) =>
    `<a href="${href}"><i class="fas ${icon} ${cls}"></i>${escapeHtml(label)}</a>`).join('');

  // 迷你日历 + 侧栏
  function calendarHtml() {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth();
    const firstDay = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const today = now.getDate();
    const dow = ['日', '一', '二', '三', '四', '五', '六'];
    let html = dow.map((d) => `<div class="hd-cal-dow">${d}</div>`).join('');
    for (let i = 0; i < firstDay; i++) html += '<div class="hd-cal-day out"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const dowIdx = (firstDay + d - 1) % 7;
      const weekend = (dowIdx === 0 || dowIdx === 6) ? ' weekend' : '';
      const isToday = d === today ? ' today' : '';
      html += `<button type="button" class="hd-cal-day${weekend}${isToday}">${d}</button>`;
    }
    return `<section class="hd-card" id="hdCalCard">
      <div class="hd-cal-head"><div class="hd-cal-month"><b>${y}年${m + 1}月</b></div><a class="hd-cal-today" href="javascript:void(0)">点击日期添加日程</a></div>
      <div class="hd-cal"><div class="hd-cal-grid">${html}</div></div>
      <div class="hd-cal-legend"><span><i class="hd-cal-dot sched" style="display:inline-block;"></i>我的日程</span><span><i class="hd-cal-dot due" style="display:inline-block;"></i>任务截止</span></div>
    </section>`;
  }
  const hdSide = `<aside class="hd-side">
    ${calendarHtml()}
    <section class="hd-card"><div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-calendar-check"></i>今日日程</div></div><div class="hd-card-body"><div class="hd-empty"><i class="fas fa-mug-hot"></i>今日暂无安排</div></div></section>
    <section class="hd-card"><div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-bullhorn"></i>消息通知</div></div><div class="hd-card-body fill"><div class="hd-empty"><i class="fas fa-bell-slash"></i>暂无通知</div></div></section>
    <section class="hd-card"><div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-sparkles"></i>智能提醒</div></div><div class="hd-card-body"><div class="hd-empty"><i class="fas fa-thumbs-up"></i>暂无待办，保持这个节奏</div></div></section>
  </aside>`;

  const body = `
  <div class="hd-grid">
    <div class="hd-main">
      <section class="hd-hero" id="hdHero">
        <div class="hd-hero-orb hd-hero-orb-a"></div>
        <div class="hd-hero-orb hd-hero-orb-b"></div>
        <div class="hd-hero-inner">
          <div class="hd-hero-left">
            <div class="hd-hero-top">
              <div class="hd-hero-body">
                <h1>${escapeHtml(greeting())}，${escapeHtml(user.name)}老师 <span class="hd-wave">👋</span></h1>
                <p class="hd-hero-sub">提交都批改完了，今天可以提前规划下一节课。</p>
                <div class="hd-hero-meta">
                  <span><i class="fas fa-users"></i>${classCount} 个班级</span>
                  <span><i class="fas fa-user-graduate"></i>${studentCount} 名学生</span>
                  <span><i class="fas fa-layer-group"></i>${subjectCount} 门学科</span>
                </div>
                <div class="hd-hero-cta">
                  <a class="hd-btn hd-btn-primary" href="create_task"><i class="fas fa-plus"></i>布置作业</a>
                  <a class="hd-btn hd-btn-ghost" href="classes"><i class="fas fa-users-viewfinder"></i>查看班级</a>
                </div>
              </div>
            </div>
          </div>
          <div class="hd-hero-ai" id="hdAiCard">
            <div class="hd-hero-ai-head">
              <div class="hd-sxz-orb"><i class="fas fa-wand-magic-sparkles"></i></div>
              <div><div class="hd-hero-ai-name">AI助手 <span class="hd-hero-ai-live">在线</span></div>
              <div class="hd-hero-ai-desc">你的 AI 教学秘书，随叫随到</div></div>
            </div>
            <form class="hd-ask" id="hdAskForm" autocomplete="off">
              <span class="hd-ask-ico"><i class="fas fa-wand-magic-sparkles"></i></span>
              <input type="text" id="hdAskInput" maxlength="300" placeholder="问问AI助手：本周还有哪些作业要批？">
              <button type="submit" class="hd-ask-send"><i class="fas fa-arrow-up"></i></button>
            </form>
            <div class="hd-ask-chips">
              <button type="button" class="hd-chip" data-q="本周还有哪些作业需要批改？">本周待批改</button>
              <button type="button" class="hd-chip" data-q="帮我看看最近一次考试的班级表现">班级表现</button>
              <button type="button" class="hd-chip" data-q="帮我出一道初中数学选择题">帮我出题</button>
            </div>
            <div class="hd-ai-acts">
              <a class="hd-ai-act" href="create_task_online?ai=1"><i class="fas fa-lightbulb"></i>AI 出一套在线题</a>
              <a class="hd-ai-act" href="dashboard?page=shixiaozhi"><i class="fas fa-comments"></i>完整对话</a>
            </div>
          </div>
        </div>
      </section>

      <div class="hd-stats">
        <a class="hd-stat is-blue" href="task_center">
          <span class="hd-stat-icon"><i class="fas fa-calendar-day"></i></span>
          <div class="hd-stat-label">今日安排</div><div class="hd-stat-num">${pending}<small>项</small></div>
          <div class="hd-stat-meta">${pending} 个进行中任务</div>${sparkline([3, 4, 2, 5, 3, 6, pending])}
        </a>
        <a class="hd-stat is-orange" href="grading_records?status=pending">
          <span class="hd-stat-icon"><i class="fas fa-hourglass-half"></i></span>
          <div class="hd-stat-label">待批改</div><div class="hd-stat-num">${pending}<small>份</small></div>
          <div class="hd-stat-meta">${pending} 个待处理任务</div>${sparkline([1, 2, 1, 3, 2, pending])}
        </a>
        <a class="hd-stat is-green" href="classes">
          <span class="hd-stat-icon"><i class="fas fa-users"></i></span>
          <div class="hd-stat-label">任教班级</div><div class="hd-stat-num">${classCount}<small>个</small></div>
          <div class="hd-stat-meta">${studentCount} 名学生</div>${sparkline([classCount, classCount, classCount])}
        </a>
        <a class="hd-stat is-violet" href="grading_records">
          <span class="hd-stat-icon"><i class="fas fa-chart-simple"></i></span>
          <div class="hd-stat-label">累计批改</div><div class="hd-stat-num">${gradedTotal}<small>任务</small></div>
          <div class="hd-stat-meta">已批改提交 ${recentSubs} 份</div>${sparkline([2, 3, 3, 4, 4, gradedTotal])}
        </a>
      </div>

      <section class="hd-card">
        <div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-bolt"></i>快捷入口</div><a class="hd-card-link" href="workbench">全部应用<i class="fas fa-chevron-right"></i></a></div>
        <div class="hd-quick">${quickHtml}</div>
      </section>

      <div class="hd-row c3">
        <section class="hd-card">
          <div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-list-check"></i>批改进度</div><a class="hd-card-link" href="/teacher/scan/class">班级分析报告<i class="fas fa-chevron-right"></i></a></div>
          <div class="hd-card-body">${taskRows}</div>
        </section>
        <section class="hd-card">
          <div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-paper-plane"></i>最近提交</div><a class="hd-card-link" href="/teacher/scan/class">班级分析<i class="fas fa-chevron-right"></i></a></div>
          <div class="hd-card-body">${subRows}</div>
        </section>
        <section class="hd-card">
          <div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-chart-line"></i>学情概览</div><a class="hd-card-link" href="learning_analytics">查看<i class="fas fa-chevron-right"></i></a></div>
          <div class="hd-card-body center"><div class="hd-empty"><i class="fas fa-chart-line"></i>暂无学情数据<br><span style="font-size:0.8rem;color:#98a2b6;">完成批改后自动生成</span></div></div>
        </section>
      </div>
    </div>
    ${hdSide}
  </div>`;

  const extraCss = `<link rel="stylesheet" href="/assets/css/teacher/dashboard.css">`;
  const extraJs = `<script>
  (function(){
    function reply(q){ showModal('AI助手', '<div style="line-height:1.8;color:#374151;">' + q + '</div><div style="margin-top:12px;background:#f4f6fb;border-radius:12px;padding:12px 14px;font-size:0.88rem;color:#475569;"><i class="fas fa-wand-magic-sparkles" style="color:#4f7cf7;margin-right:6px;"></i>建议前往「AI助手」完整对话页使用备课/出题/批改能力。</div><div style="text-align:right;margin-top:12px;"><a class="btn btn-primary btn-sm" href="/teacher/dashboard?page=shixiaozhi">去完整对话</a></div>'); }
    var form = document.getElementById('hdAskForm');
    if (form) form.addEventListener('submit', function(e){ e.preventDefault(); reply(document.getElementById('hdAskInput').value || '本周待批改'); });
    var chips = document.querySelectorAll('.hd-chip');
    chips.forEach(function(c){ c.addEventListener('click', function(){ reply(c.getAttribute('data-q')); }); });
  })();
  </script>`;

  return pageShell({ user, role: 'teacher', title: '工作台', subtitle: new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }), active: 'dashboard', body, extraCss, extraJs });
}

function renderPage(user, pathname) { return null; }

module.exports = { teacherDashboard, renderPage };
