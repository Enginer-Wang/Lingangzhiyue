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
    ['/teacher/homework', 'fa-clipboard-list', 't-blue', '布置作业'],
    ['/teacher/tasks', 'fa-list-check', 't-green', '任务中心'],
    ['/teacher/ai-check', 'fa-file-import', 't-orange', 'AI 作业分析'],
    ['/teacher/essay', 'fa-pen-nib', 't-violet', '作文智批'],
    ['/teacher/learning_analytics', 'fa-chart-line', 't-indigo', '学情分析'],
    ['/teacher/combo_list', 'fa-database', 't-cyan', '题目组合'],
    ['/teacher/video_courses', 'fa-video', 't-amber', '视频课程'],
  ];
  const quickHtml = quick.map(([href, icon, cls, label]) =>
    `<a href="${href}"><i class="fas ${icon} ${cls}"></i>${escapeHtml(label)}</a>`).join('');

  // ---------- 今日 / 本月日程（真实数据，来自 schedules 表） ----------
  const nowD = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const todayLocal = `${nowD.getFullYear()}-${pad2(nowD.getMonth() + 1)}-${pad2(nowD.getDate())}`;
  const ym = `${nowD.getFullYear()}-${pad2(nowD.getMonth() + 1)}`;
  const monthSched = db.prepare('SELECT * FROM schedules WHERE teacher_id = ? AND date LIKE ? ORDER BY date, time').all(user.id, ym + '%');
  const todaySched = db.prepare('SELECT * FROM schedules WHERE teacher_id = ? AND date = ? ORDER BY time').all(user.id, todayLocal);
  const schedDates = new Set(monthSched.map((s) => s.date));

  // ---------- 学情概览 / 通知 / 提醒（真实数据） ----------
  const perf = db.prepare(`SELECT COUNT(*) c, ROUND(AVG(CAST(s.score AS REAL) / NULLIF(h.total_score, 0) * 100)) p
    FROM submissions s JOIN homework h ON h.id = s.homework_id WHERE h.teacher_id = ? AND s.status = 'graded'`).get(user.id);
  const weakCount = db.prepare('SELECT COUNT(*) c FROM (SELECT student_id FROM exam_records GROUP BY student_id HAVING AVG(score) < 60)').get().c;
  const notifList = [];
  if (pending > 0) notifList.push({ icon: 'fa-list-check', text: `还有 ${pending} 个批改任务待处理`, href: '/teacher/tasks' });
  const recentSub4 = db.prepare(`SELECT s.id, u.name AS sname, h.title AS hw_title FROM submissions s
    JOIN users u ON u.id = s.student_id JOIN homework h ON h.id = s.homework_id
    WHERE h.teacher_id = ? ORDER BY s.id DESC LIMIT 3`).all(user.id);
  for (const s of recentSub4) notifList.push({ icon: 'fa-paper-plane', text: `${s.sname} 提交了《${s.hw_title}》`, href: '/teacher/scan/student?id=' + s.id });
  const notifHtml = notifList.length
    ? notifList.slice(0, 4).map((n) => `<a href="${n.href}" style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px dashed #e8edf7;color:inherit;text-decoration:none;font-size:0.84rem;"><i class="fas ${n.icon}" style="color:#2563eb;margin-top:3px;"></i><span>${escapeHtml(n.text)}</span></a>`).join('')
    : `<div class="hd-empty"><i class="fas fa-bell-slash"></i>暂无通知</div>`;
  const reminderList = [];
  if (pending > 0) reminderList.push({ icon: 'fa-clock', text: `有 ${pending} 个批改任务待完成`, href: '/teacher/tasks' });
  if (weakCount > 0) reminderList.push({ icon: 'fa-user-clock', text: `有 ${weakCount} 名学生平均分低于 60 分，建议重点关注`, href: '/teacher/risk_students' });
  if (!todaySched.length) reminderList.push({ icon: 'fa-calendar-plus', text: '今日还没有日程，点击日历上的日期添加', href: '' });
  if (!reminderList.length) reminderList.push({ icon: 'fa-thumbs-up', text: '暂无待办，保持这个节奏', href: '' });
  const reminderHtml = reminderList.map((r) => (r.href
    ? `<a href="${r.href}" style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px dashed #e8edf7;color:inherit;text-decoration:none;font-size:0.84rem;"><i class="fas ${r.icon}" style="color:#f59e0b;margin-top:3px;"></i><span>${escapeHtml(r.text)}</span></a>`
    : `<div style="display:flex;gap:8px;align-items:flex-start;padding:6px 0;border-bottom:1px dashed #e8edf7;font-size:0.84rem;"><i class="fas ${r.icon}" style="color:#f59e0b;margin-top:3px;"></i><span>${escapeHtml(r.text)}</span></div>`)).join('');

  const todaySchedHtml = todaySched.length ? todaySched.map((s) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px dashed #e8edf7;">
      <span style="font-weight:700;color:#2563eb;font-size:0.82rem;min-width:40px;">${escapeHtml(s.time || '--:--')}</span>
      <div style="flex:1;min-width:0;"><div style="font-weight:600;font-size:0.84rem;">${escapeHtml(s.title)}</div>${s.note ? `<div style="color:#98a2b6;font-size:0.74rem;">${escapeHtml(s.note)}</div>` : ''}</div>
      <button type="button" class="btn btn-ghost btn-sm" onclick="delSchedule(${s.id})" title="删除日程"><i class="fas fa-xmark"></i></button>
    </div>`).join('') : `<div class="hd-empty"><i class="fas fa-mug-hot"></i>今日暂无安排，点击日历日期添加</div>`;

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
      const ds = `${y}-${pad2(m + 1)}-${pad2(d)}`;
      html += `<button type="button" class="hd-cal-day${weekend}${isToday}${schedDates.has(ds) ? ' has-sched' : ''}" data-date="${ds}" title="点击添加日程">${d}</button>`;
    }
    return `<section class="hd-card" id="hdCalCard">
      <div class="hd-cal-head"><div class="hd-cal-month"><b>${y}年${m + 1}月</b></div><a class="hd-cal-today" href="javascript:void(0)" id="hdCalAddToday">点击日期添加日程</a></div>
      <div class="hd-cal"><div class="hd-cal-grid">${html}</div></div>
      <div class="hd-cal-legend"><span><i class="hd-cal-dot sched" style="display:inline-block;"></i>我的日程</span><span><i class="hd-cal-dot due" style="display:inline-block;"></i>任务截止</span></div>
    </section>`;
  }
  const hdSide = `<aside class="hd-side">
    ${calendarHtml()}
    <section class="hd-card"><div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-calendar-check"></i>今日日程</div></div><div class="hd-card-body">${todaySchedHtml}</div></section>
    <section class="hd-card"><div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-bullhorn"></i>消息通知</div></div><div class="hd-card-body fill">${notifHtml}</div></section>
    <section class="hd-card"><div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-sparkles"></i>智能提醒</div></div><div class="hd-card-body">${reminderHtml}</div></section>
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
                  <a class="hd-btn hd-btn-primary" href="/teacher/homework"><i class="fas fa-plus"></i>布置作业</a>
                  <a class="hd-btn hd-btn-ghost" href="/teacher/classes"><i class="fas fa-users-viewfinder"></i>查看班级</a>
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
              <a class="hd-ai-act" href="/teacher/homework?ai=1"><i class="fas fa-lightbulb"></i>AI 出一套在线题</a>
              <a class="hd-ai-act" href="/teacher/dashboard?page=shixiaozhi"><i class="fas fa-comments"></i>完整对话</a>
            </div>
          </div>
        </div>
      </section>

      <div class="hd-stats">
        <a class="hd-stat is-blue" href="/teacher/tasks">
          <span class="hd-stat-icon"><i class="fas fa-calendar-day"></i></span>
          <div class="hd-stat-label">今日安排</div><div class="hd-stat-num">${pending}<small>项</small></div>
          <div class="hd-stat-meta">${pending} 个进行中任务</div>${sparkline([3, 4, 2, 5, 3, 6, pending])}
        </a>
        <a class="hd-stat is-orange" href="/teacher/grading_records?status=pending">
          <span class="hd-stat-icon"><i class="fas fa-hourglass-half"></i></span>
          <div class="hd-stat-label">待批改</div><div class="hd-stat-num">${pending}<small>份</small></div>
          <div class="hd-stat-meta">${pending} 个待处理任务</div>${sparkline([1, 2, 1, 3, 2, pending])}
        </a>
        <a class="hd-stat is-green" href="/teacher/classes">
          <span class="hd-stat-icon"><i class="fas fa-users"></i></span>
          <div class="hd-stat-label">任教班级</div><div class="hd-stat-num">${classCount}<small>个</small></div>
          <div class="hd-stat-meta">${studentCount} 名学生</div>${sparkline([classCount, classCount, classCount])}
        </a>
        <a class="hd-stat is-violet" href="/teacher/grading_records">
          <span class="hd-stat-icon"><i class="fas fa-chart-simple"></i></span>
          <div class="hd-stat-label">累计批改</div><div class="hd-stat-num">${gradedTotal}<small>任务</small></div>
          <div class="hd-stat-meta">已批改提交 ${recentSubs} 份</div>${sparkline([2, 3, 3, 4, 4, gradedTotal])}
        </a>
      </div>

      <section class="hd-card">
        <div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-bolt"></i>快捷入口</div><a class="hd-card-link" href="/teacher/workbench">全部应用<i class="fas fa-chevron-right"></i></a></div>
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
          <div class="hd-card-head"><div class="hd-card-title"><i class="fas fa-chart-line"></i>学情概览</div><a class="hd-card-link" href="/teacher/learning_analytics">查看<i class="fas fa-chevron-right"></i></a></div>
          <div class="hd-card-body">${perf && perf.c ? `<div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap;">
            <div><div style="font-size:1.5rem;font-weight:800;color:#2563eb;">${perf.p == null ? '—' : perf.p + '%'}</div><div style="color:#98a2b8;font-size:0.74rem;">平均正确率</div></div>
            <div><div style="font-size:1.5rem;font-weight:800;">${perf.c}</div><div style="color:#98a2b8;font-size:0.74rem;">份已批改</div></div>
            <div><div style="font-size:1.5rem;font-weight:800;">${weakCount}</div><div style="color:#98a2b8;font-size:0.74rem;">待关注学生</div></div>
          </div>` : `<div class="hd-empty"><i class="fas fa-chart-line"></i>暂无学情数据<br><span style="font-size:0.8rem;color:#98a2b6;">完成批改后自动生成</span></div>`}</div>
        </section>
      </div>
    </div>
    ${hdSide}
  </div>`;

  const extraCss = `<link rel="stylesheet" href="/assets/css/teacher/dashboard.css">
  <style>
    .hd-cal-day { cursor:pointer; }
    .hd-cal-day.has-sched { box-shadow: inset 0 -3px 0 #4f7cf7; font-weight:700; }
    .hd-cal-day:hover { background:#eef4ff; }
  </style>`;
  const extraJs = `<script>
  (function(){
    function escHtml(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

    // ----- AI 助手：真实调用 /api/teacher/ai-chat -----
    var asking = false;
    function askAI(q){
      q = (q || '').trim(); if (!q || asking) return;
      asking = true;
      showModal('AI助手', '<div id="hdAiReply" style="line-height:1.8;color:#334155;">AI 思考中…</div>');
      fetch('/api/teacher/ai-chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ message: q }) })
        .then(function(r){ return r.json(); })
        .then(function(d){
          asking = false;
          var el = document.getElementById('hdAiReply');
          if (!el) return;
          if (d.success) {
            el.innerHTML = '<div style="white-space:pre-wrap;">' + escHtml(d.reply) + '</div>' +
              '<div style="text-align:right;margin-top:12px;"><a class="btn btn-primary btn-sm" href="/teacher/dashboard?page=shixiaozhi&c=' + d.conversation_id + '">去完整对话</a></div>';
          } else {
            el.innerHTML = '<div style="color:#dc2626;">' + escHtml(d.error || 'AI 调用失败') + '</div>';
          }
        }).catch(function(){ asking = false; var el = document.getElementById('hdAiReply'); if (el) el.textContent = '网络错误，请重试'; });
    }
    var form = document.getElementById('hdAskForm');
    if (form) form.addEventListener('submit', function(e){ e.preventDefault(); askAI(document.getElementById('hdAskInput').value); });
    document.querySelectorAll('.hd-chip').forEach(function(c){ c.addEventListener('click', function(){ askAI(c.getAttribute('data-q')); }); });

    // ----- 日历：点击日期添加日程 -----
    window.openScheduleModal = function(date){
      date = date || '${todayLocal}';
      showModal('添加日程 · ' + date,
        '<div class="field"><label>日期</label><input id="scDate" type="date" value="' + date + '"></div>' +
        '<div class="field"><label>时间</label><input id="scTime" type="time" value="09:00"></div>' +
        '<div class="field"><label>日程内容</label><input id="scTitle" placeholder="如：批改第三单元作业"></div>' +
        '<div class="field"><label>备注</label><input id="scNote" placeholder="可选"></div>' +
        '<div style="text-align:right;"><button class="btn btn-primary" onclick="saveSchedule()"><i class="fas fa-check"></i>保存日程</button></div>');
    };
    window.saveSchedule = function(){
      var date = document.getElementById('scDate').value;
      var title = document.getElementById('scTitle').value.trim();
      if (!title) { alert('请填写日程内容'); return; }
      fetch('/api/schedule/create', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ date: date, time: document.getElementById('scTime').value, title: title, note: document.getElementById('scNote').value.trim() }) })
        .then(function(r){ return r.json(); })
        .then(function(d){ if (d.success) { toast('已添加日程'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '添加失败'); } });
    };
    window.delSchedule = function(id){
      fetch('/api/schedule/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id }) })
        .then(function(r){ return r.json(); })
        .then(function(d){ if (d.success) { toast('已删除日程'); setTimeout(function(){ location.reload(); }, 400); } });
    };
    document.querySelectorAll('.hd-cal-day[data-date]').forEach(function(b){ b.addEventListener('click', function(){ window.openScheduleModal(b.getAttribute('data-date')); }); });
    var calToday = document.getElementById('hdCalAddToday');
    if (calToday) calToday.addEventListener('click', function(){ window.openScheduleModal('${todayLocal}'); });
  })();
  </script>`;

  return pageShell({ user, role: 'teacher', title: '工作台', subtitle: new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }), active: 'dashboard', body, extraCss, extraJs });
}

function renderPage(user, pathname) { return null; }

module.exports = { teacherDashboard, renderPage };
