'use strict';
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, pbar, emptyState, avatar, lineChart } = require('../render');
const { escapeHtml, fmtDate, timeAgo } = require('../util');

const esc = escapeHtml;

function pageHead(title, desc, extra = '') {
  return `<div class="page-head"><div><div class="ph-title">${esc(title)}</div><div class="ph-desc">${esc(desc)}</div></div>${extra}</div>`;
}

function card(title, icon, body, extra = '') {
  return `<div class="card"><div class="card-title"><i class="fas ${icon}"></i>${esc(title)}${extra}</div>${body}</div>`;
}

// ---------- 应用中心 ----------
function workbench(user) {
  const apps = [
    ['/teacher/homework', 'fa-clipboard-list', '#4f7cf7', '布置作业', '创建在线作业，支持多题型与文档导入'],
    ['/teacher/tasks', 'fa-list-check', '#2fa978', '任务中心', '管理批改任务与扫描作业'],
    ['/teacher/ai-check', 'fa-file-import', '#f08a3c', 'AI 作业分析', '上传作业照片，AI 真实识别批改'],
    ['/teacher/essay', 'fa-pen-nib', '#8b5cf6', '作文智批', 'AI 作文评分与评语生成'],
    ['/teacher/reading', 'fa-book-open', '#06b6d4', 'AI晨读', '单词跟读，提升听说能力'],
    ['/game/random_picker', 'fa-shuffle', '#ec4899', '随机抽选器', '课堂随机点名与抽选'],
    ['/teacher/learning_analytics', 'fa-chart-line', '#4f7cf7', '学情概览', '多维度学情数据报告'],
    ['/teacher/video_courses', 'fa-video', '#f59e0b', '视频课程', '精选名师课程'],
  ];
  const grid = apps.map(([href, icon, color, name, desc]) => `
    <a class="app-card" href="${href}">
      <span class="app-icon"><i class="fas ${icon}"></i></span>
      <span class="app-main">
        <span class="app-name">${esc(name)}</span>
        <span class="app-desc">${esc(desc)}</span>
      </span>
      <i class="fas fa-chevron-right app-go"></i>
    </a>`).join('');
  const extraCss = `<style>
  .app-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px;}
  .app-card{display:flex;align-items:center;gap:14px;padding:18px 20px;background:#fff;border:1px solid var(--border-subtle,#eef2f7);border-radius:16px;text-decoration:none;color:inherit;box-shadow:0 14px 30px -26px rgba(30,58,138,.55);transition:transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s,border-color .22s;}
  .app-card:hover{transform:translateY(-3px);border-color:#c7d2fe;box-shadow:0 18px 36px -20px rgba(37,99,235,.45);}
  .app-icon{width:48px;height:48px;flex:none;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:1.15rem;color:#2563eb;background:linear-gradient(135deg,#e8f0ff,#dbeafe);border:1px solid rgba(37,99,235,.12);transition:background .2s,color .2s;}
  .app-card:hover .app-icon{background:linear-gradient(135deg,#2563eb,#3b82f6);color:#fff;}
  .app-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;}
  .app-name{font-weight:700;font-size:.95rem;color:#1e293b;}
  .app-desc{font-size:.78rem;color:var(--text-mute);line-height:1.5;}
  .app-go{font-size:.72rem;color:#cbd5e1;transition:transform .2s,color .2s;}
  .app-card:hover .app-go{color:#2563eb;transform:translateX(3px);}
  @media(max-width:640px){.app-grid{grid-template-columns:1fr;}}
  </style>`;
  const body = pageHead('应用中心', '临港慧批 教师端全部应用。') + `<div class="app-grid">${grid}</div>`;
  return pageShell({ user, role: 'teacher', title: '应用中心', active: 'workbench', body, extraCss });
}

// ---------- 学情概览 ----------
function learningAnalytics(user) {
  const db = getDB();
  const classCount = db.prepare('SELECT COUNT(*) c FROM classes WHERE school_id = ?').get(user.school_id || 1).c;
  const studentCount = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student'").get().c;
  const examCount = db.prepare('SELECT COUNT(*) c FROM exam_records').get().c;
  const avgScore = db.prepare('SELECT AVG(score) a FROM exam_records').get().a || 0;

  const subjRows = db.prepare(`
    SELECT s.name, s.color, COUNT(*) cnt, AVG(e.score) avg_score, MAX(e.score) max_score
    FROM exam_records e JOIN subjects s ON s.id = e.subject_id
    GROUP BY s.id ORDER BY avg_score DESC`).all();

  const subjHtml = subjRows.length ? subjRows.map((s) => {
    const pct = Math.round(s.avg_score);
    return `<div style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-weight:600;font-size:0.88rem;"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${s.color};margin-right:6px;"></span>${esc(s.name)}</span>
        <span style="color:var(--text-sub);font-size:0.82rem;">${Math.round(s.avg_score)} 分 · ${s.cnt} 次</span>
      </div>${pbar(pct, pct >= 85 ? 'green' : (pct < 60 ? 'warn' : ''))}</div>`;
  }).join('') : emptyState('暂无学情数据');

  // 班级平均分对比
  const classRows = db.prepare(`
    SELECT c.name, AVG(e.score) avg_score, COUNT(DISTINCT e.student_id) students
    FROM exam_records e JOIN users u ON u.id = e.student_id JOIN classes c ON c.id = u.class_id
    GROUP BY c.id ORDER BY avg_score DESC`).all();
  const classHtml = classRows.length ? classRows.map((r) => `<tr>
      <td style="font-weight:600;">${esc(r.name)}</td>
      <td>${Math.round(r.avg_score || 0)} 分</td>
      <td>${r.students} 人</td>
      <td style="min-width:140px;">${pbar(Math.round(r.avg_score || 0), Math.round(r.avg_score) >= 85 ? 'green' : '')}</td>
    </tr>`).join('') : `<tr><td colspan="4">${emptyState('暂无数据')}</td></tr>`;

  const body = pageHead('学情概览', '全维度学情数据报告，助力精准教学。') + `
  <div class="kpi-grid">
    ${kpiCard({ label: '任教班级', value: classCount, unit: '个', icon: 'fa-users', bg: '#4f7cf7' })}
    ${kpiCard({ label: '学生总数', value: studentCount, unit: '人', icon: 'fa-user-graduate', bg: '#2fa978' })}
    ${kpiCard({ label: '考试次数', value: examCount, unit: '次', icon: 'fa-file-signature', bg: '#f08a3c' })}
    ${kpiCard({ label: '整体平均分', value: Math.round(avgScore), unit: '分', icon: 'fa-chart-line', bg: '#8b5cf6' })}
  </div>
  <div class="grid-2">
    ${card('各科掌握情况', 'fa-chart-simple', subjHtml)}
    ${card('班级平均分对比', 'fa-school', `<div class="table-wrap"><table class="tbl"><thead><tr><th>班级</th><th>平均分</th><th>人数</th><th>水平</th></tr></thead><tbody>${classHtml}</tbody></table></div>`)}
  </div>`;
  return pageShell({ user, role: 'teacher', title: '学情概览', active: 'learning_analytics', body });
}

// ---------- 关注学生 ----------
function riskStudents(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT u.id, u.name, u.student_no, u.avatar_hue, c.name AS class_name,
      AVG(e.score) avg_score, COUNT(e.id) cnt
    FROM users u
    LEFT JOIN exam_records e ON e.student_id = u.id
    LEFT JOIN classes c ON c.id = u.class_id
    WHERE u.role = 'student'
    GROUP BY u.id ORDER BY avg_score ASC NULLS LAST LIMIT 12`).all();

  const items = rows.length ? rows.map((r) => {
    const score = r.avg_score != null ? Math.round(r.avg_score) : null;
    const level = score == null ? badge('暂无数据', 'gray') : score < 60 ? badge('重点关注', 'red') : score < 75 ? badge('需关注', 'amber') : badge('正常', 'green');
    return `<tr>
      <td><div style="display:flex;align-items:center;gap:10px;">${avatar({ name: r.name, avatar_hue: r.avatar_hue }, 'sm')}<span style="font-weight:600;">${esc(r.name)}</span></div></td>
      <td>${esc(r.class_name || '—')}</td>
      <td style="color:var(--text-mute);">${esc(r.student_no || '—')}</td>
      <td><span style="font-weight:700;">${score == null ? '—' : score}</span></td>
      <td>${level}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="5">${emptyState('暂无学生数据')}</td></tr>`;

  const body = pageHead('关注学生', '基于学情数据自动识别需重点关注的薄弱学生。') + `
  ${card('关注列表', 'fa-triangle-exclamation', `<div class="table-wrap"><table class="tbl"><thead><tr><th>学生</th><th>班级</th><th>学号</th><th>平均分</th><th>状态</th></tr></thead><tbody>${items}</tbody></table></div>`)}`;
  return pageShell({ user, role: 'teacher', title: '关注学生', active: 'risk_students', body });
}

// ---------- 批改记录 ----------
function gradingRecords(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT t.*, s.name AS subj_name, c.name AS class_name
    FROM tasks t LEFT JOIN subjects s ON s.id = t.subject_id LEFT JOIN classes c ON c.id = t.class_id
    WHERE t.teacher_id = ? ORDER BY t.created_at DESC`).all(user.id);
  const STATUS = { pending: ['待批改', 'amber'], grading: ['批改中', 'blue'], done: ['已完成', 'green'], closed: ['已关闭', 'gray'] };
  const trs = rows.length ? rows.map((t) => {
    const [l, cl] = STATUS[t.status] || [t.status, 'gray'];
    const pct = t.total ? Math.round(t.graded / t.total * 100) : 0;
    return `<tr>
      <td><div style="font-weight:600;">${esc(t.title)}</div><div style="color:var(--text-mute);font-size:0.76rem;">${esc(fmtDate(t.created_at).slice(0, 10))}</div></td>
      <td>${esc(t.subj_name || '—')}</td><td>${esc(t.class_name || '—')}</td>
      <td>${badge(l, cl)}</td>
      <td style="min-width:130px;">${pbar(pct, t.status === 'done' ? 'green' : '')}<div style="font-size:0.72rem;color:var(--text-mute);margin-top:4px;">${t.graded}/${t.total} 份</div></td>
    </tr>`;
  }).join('') : `<tr><td colspan="5">${emptyState('暂无批改记录')}</td></tr>`;

  const body = pageHead('批改记录', '查看全部批改任务与进度。') + `
  ${card('批改任务列表', 'fa-list-check', `<div class="table-wrap"><table class="tbl"><thead><tr><th>任务</th><th>科目</th><th>班级</th><th>状态</th><th>进度</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  return pageShell({ user, role: 'teacher', title: '批改记录', active: 'grading_records', body });
}

// ---------- 共享题库 / 单题组卷 ----------
function questionBank(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT q.*, s.name AS subj_name, h.title AS hw_title
    FROM questions q JOIN homework h ON h.id = q.homework_id JOIN subjects s ON s.id = h.subject_id
    ORDER BY q.id DESC LIMIT 30`).all();
  const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' };
  const trs = rows.length ? rows.map((q) => `<tr>
      <td style="max-width:340px;">${esc(q.content)}</td>
      <td>${badge(typeLabel[q.type] || q.type, 'indigo')}</td>
      <td>${esc(q.subj_name || '—')}</td>
      <td>${esc(q.answer || '—')}</td>
      <td>${q.score} 分</td>
    </tr>`).join('') : `<tr><td colspan="5">${emptyState('题库暂无题目')}</td></tr>`;

  const body = pageHead('共享题库', '全校共享的题目资源，支持按学科与题型筛选。') + `
  ${card('题目列表', 'fa-database', `<div class="table-wrap"><table class="tbl"><thead><tr><th>题干</th><th>题型</th><th>学科</th><th>答案</th><th>分值</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  return pageShell({ user, role: 'teacher', title: '共享题库', active: 'question_bank', body });
}

function paperCenter(user) {
  const db = getDB();
  const questions = db.prepare('SELECT q.*, s.name AS subj_name FROM questions q JOIN homework h ON h.id = q.homework_id JOIN subjects s ON s.id = h.subject_id ORDER BY q.id').all();
  const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' };
  const body = pageHead('单题组卷', '从题库挑选题目，快速组卷。') + `
  <div class="grid-2">
    ${card('组卷设置', 'fa-sliders', `<div class="field"><label>学科</label><select id="paperSubject"><option value="">全部学科</option>${db.prepare('SELECT id,name FROM subjects ORDER BY id').all().map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div><div class="field"><label>题型</label><select id="paperType"><option value="">全部题型</option><option value="choice">选择题</option><option value="fill">填空题</option><option value="judge">判断题</option><option value="short">简答题</option></select></div><div class="field"><label>题目数量</label><input type="number" id="paperCount" value="5"></div>`)}
    <div class="card"><div class="card-title"><i class="fas fa-file-lines"></i>组卷预览</div><div id="paperPreview">${emptyState('点击「生成试卷」生成预览')}</div></div>
  </div>
  <div class="card" style="margin-top:16px;"><div style="display:flex;gap:10px;justify-content:flex-end;"><button class="btn btn-primary" onclick="genPaper()"><i class="fas fa-wand-magic-sparkles"></i>生成试卷</button></div></div>`;
  const extraJs = `<script>
window.__PAPER_Q = ${JSON.stringify(questions.map((q) => ({ id: q.id, type: q.type, content: q.content, answer: q.answer, score: q.score, subj: q.subj_name })))};
window.__PAPER_SUBJECTS = ${JSON.stringify(Object.fromEntries(db.prepare('SELECT id, name FROM subjects').all().map((s) => [String(s.id), s.name])))};
window.genPaper = function(){
  var subj = document.getElementById('paperSubject').value, type = document.getElementById('paperType').value, n = parseInt(document.getElementById('paperCount').value || '5', 10);
  var subjName = subj ? window.__PAPER_SUBJECTS[subj] : '';
  var pool = window.__PAPER_Q.filter(function(q){ return (!subj || q.subj === subjName) && (!type || q.type === type); });
  var picked = pool.slice(0, Math.max(1, n));
  var typeMap = { choice:'选择题', judge:'判断题', fill:'填空题', short:'简答题' };
  var html = picked.length ? picked.map(function(q,i){ return '<div style="padding:10px 0;border-bottom:1px solid #eef1f6;"><div style="font-weight:600;">'+(i+1)+'. ['+typeMap[q.type]+'] '+q.content+'</div><div style="color:#94a3b8;font-size:0.78rem;margin-top:4px;">答案：'+q.answer+' · '+q.score+' 分 · '+q.subj+'</div></div>'; }).join('') : '<div class="hd-empty"><i class="fas fa-inbox"></i>暂无符合条件题目</div>';
  document.getElementById('paperPreview').innerHTML = html;
  toast('试卷已生成，共 '+picked.length+' 题');
};
</script>`;
  return pageShell({ user, role: 'teacher', title: '单题组卷', active: 'paper_center', body, extraJs });
}

// ---------- 协作群 ----------
function groups(user) {
  const db = getDB();
  const joined = new Set(db.prepare('SELECT group_key FROM group_members WHERE teacher_id = ?').all(user.id).map((r) => r.group_key));
  const items = [
    ['math7', '七年级数学备课组', '12 人', '李建国', 'fa-users'],
    ['chinese', '初中语文教研组', '9 人', '王芳', 'fa-book'],
    ['english', '英语听说专项组', '7 人', '张伟', 'fa-language'],
  ];
  const grid = items.map(([key, name, cnt, leader, icon]) => `<div class="card" style="display:flex;align-items:center;gap:14px;">
    <div style="width:46px;height:46px;border-radius:13px;background:#eef3ff;color:#4f7cf7;display:flex;align-items:center;justify-content:center;font-size:1.1rem;"><i class="fas ${icon}"></i></div>
    <div style="flex:1;"><div style="font-weight:700;">${esc(name)}</div><div style="color:var(--text-sub);font-size:0.8rem;margin-top:3px;">${esc(cnt)} · 组长 ${esc(leader)}</div></div>
    ${joined.has(key)
      ? `<button class="btn btn-outline btn-sm" disabled><i class="fas fa-check"></i>已加入</button>`
      : `<button class="btn btn-ghost btn-sm" onclick="joinGroup('${key}', this)"><i class="fas fa-plus"></i>加入</button>`}
  </div>`).join('');
  const body = pageHead('协作群', '教师协作群，共享资源、协同备课。') + `<div class="grid-3">${grid}</div>`;
  const extraJs = `<script>
window.joinGroup = function(key, btn){
  btn.disabled = true;
  fetch('/api/group/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key: key }) })
    .then(function(r){ return r.json(); })
    .then(function(d){
      if (d.success) { btn.outerHTML = '<button class="btn btn-outline btn-sm" disabled><i class="fas fa-check"></i>已加入</button>'; toast('已加入协作群'); }
      else { toast(d.error || '加入失败'); btn.disabled = false; }
    }).catch(function(){ toast('网络错误'); btn.disabled = false; });
};
</script>`;
  return pageShell({ user, role: 'teacher', title: '协作群', active: 'groups', body, extraJs });
}

// ---------- 题目组合 ----------
function comboList(user) {
  const db = getDB();
  const combos = [
    ['有理数运算专项', '数学', '8 题', 'fa-square-root-variable', '#4f7cf7'],
    ['古诗词默写', '语文', '6 题', 'fa-book-open', '#f59e0b'],
    ['英语时态练习', '英语', '10 题', 'fa-language', '#2fa978'],
  ];
  const grid = combos.map(([name, subj, cnt, icon, color]) => `<div class="card" style="display:flex;align-items:center;gap:14px;">
    <div style="width:46px;height:46px;border-radius:13px;background:${color};color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.1rem;"><i class="fas ${icon}"></i></div>
    <div style="flex:1;"><div style="font-weight:700;">${esc(name)}</div><div style="color:var(--text-sub);font-size:0.8rem;margin-top:3px;">${esc(subj)} · ${esc(cnt)}</div></div>
    <a class="btn btn-ghost btn-sm" href="/teacher/question_bank/paper_center"><i class="fas fa-eye"></i>使用</a>
  </div>`).join('');
  const body = pageHead('题目组合', '常用题目组合，一键复用。') + `<div class="grid-3">${grid}</div>`;
  return pageShell({ user, role: 'teacher', title: '题目组合', active: 'combo_list', body });
}

// ---------- 视频课程 ----------
function videoCourses(user) {
  const db = getDB();
  const courses = db.prepare('SELECT v.*, s.name AS subj_name FROM video_courses v LEFT JOIN subjects s ON s.id = v.subject_id ORDER BY v.hot DESC, v.plays DESC').all();
  const grid = courses.map((c) => `<div class="card" style="overflow:hidden;padding:0;">
    <div style="position:relative;cursor:pointer;" data-play="${esc(c.title)}" data-dur="${esc(c.duration || '')}" data-teacher="${esc(c.teacher || '')}"><img src="${esc(c.cover || '/images/features/1.jpg')}" style="width:100%;height:140px;object-fit:cover;display:block;">
    ${c.hot ? `<span style="position:absolute;left:10px;top:10px;">${badge('热门', 'red')}</span>` : ''}
    <span style="position:absolute;right:10px;bottom:10px;background:rgba(15,23,42,0.75);color:#fff;font-size:0.72rem;padding:3px 8px;border-radius:8px;">${esc(c.duration || '')}</span></div>
    <div style="padding:14px 16px;"><div style="font-weight:700;font-size:0.92rem;">${esc(c.title)}</div>
    <div style="color:var(--text-mute);font-size:0.78rem;margin-top:6px;">${esc(c.subj_name || '')} · ${esc(c.teacher || '')} · ${c.plays} 次播放</div></div>
  </div>`).join('');
  const body = pageHead('视频课程', '精选名师课程，随点随学。') + `<div class="grid-4">${grid}</div>`;
  const extraJs = `<script>
document.querySelectorAll('[data-play]').forEach(function(el){
  el.addEventListener('click', function(){
    var t = el.getAttribute('data-play') || '';
    showModal(t, '<div style="text-align:center;"><div style="background:#0f172a;border-radius:12px;padding:56px 20px;color:#fff;"><i class="fas fa-play-circle" style="font-size:3rem;color:#60a5fa;"></i><div style="margin-top:14px;font-weight:600;">' + t + '</div><div style="color:#94a3b8;font-size:0.8rem;margin-top:6px;">' + (el.getAttribute('data-teacher') || '') + ' · ' + (el.getAttribute('data-dur') || '') + '</div></div></div>');
  });
});
</script>`;
  return pageShell({ user, role: 'teacher', title: '视频课程', active: 'video_courses', body, extraJs });
}

// ---------- 班级管理 ----------
function classes(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT c.id, c.name, c.grade,
      (SELECT COUNT(*) FROM users u WHERE u.class_id = c.id AND u.role = 'student') AS students
    FROM classes c WHERE c.school_id = ? ORDER BY c.id`).all(user.school_id || 1);
  const trs = rows.map((r) => `<tr>
      <td style="font-weight:600;">${esc(r.name)}</td>
      <td>${esc(r.grade || '—')}</td>
      <td>${r.students} 人</td>
      <td><a class="btn btn-ghost btn-sm" href="/teacher/learning_analytics"><i class="fas fa-chart-line"></i>学情</a></td>
    </tr>`).join('');
  const body = pageHead('班级管理', '管理任教班级与学生。') + `
  ${card('我的班级', 'fa-users', `<div class="table-wrap"><table class="tbl"><thead><tr><th>班级</th><th>年级</th><th>学生数</th><th>操作</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  return pageShell({ user, role: 'teacher', title: '班级管理', active: 'classes', body });
}

// ---------- 教学乐园 ----------
function gameCenter(user) {
  const games = [
    ['/game/random_picker', 'fa-shuffle', '#ec4899', '随机抽选器', '课堂随机点名'],
    ['/teacher/reading', 'fa-book-open', '#06b6d4', 'AI晨读', '单词跟读练习'],
    ['/teacher/dashboard?page=shixiaozhi', 'fa-wand-magic-sparkles', '#8b5cf6', 'AI助手', 'AI 教学助手'],
  ];
  const grid = games.map(([href, icon, color, name, desc]) => `<a class="card" href="${href}" style="display:block;text-decoration:none;color:inherit;text-align:center;padding:24px 16px;">
    <div style="width:56px;height:56px;border-radius:16px;background:${color};color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.4rem;margin:0 auto 12px;"><i class="fas ${icon}"></i></div>
    <div style="font-weight:700;">${esc(name)}</div><div style="color:var(--text-sub);font-size:0.8rem;margin-top:4px;">${esc(desc)}</div>
  </a>`).join('');
  const body = pageHead('教学乐园', '课堂互动小工具，让教学更有趣。') + `<div class="grid-3">${grid}</div>`;
  return pageShell({ user, role: 'teacher', title: '教学乐园', active: 'game', body });
}

// ---------- AI助手（Claude Desktop 风格，真实 DeepSeek 对话 + 会话持久化） ----------
function shixiaozhi(user, opts = {}) {
  const db = getDB();
  const prompts = ['本周还有哪些作业要批？', '帮我出一道初中数学选择题', '最近一次考试的班级表现如何？', '帮我写一份学情分析报告'];
  const convs = db.prepare('SELECT id, title, updated_at FROM ai_conversations WHERE teacher_id = ? ORDER BY updated_at DESC LIMIT 30').all(user.id);
  let activeId = 0;
  if (opts.c && convs.some((c) => c.id === Number(opts.c))) activeId = Number(opts.c);
  else if (!opts.fresh && convs.length) activeId = convs[0].id;
  const activeConv = activeId ? db.prepare('SELECT * FROM ai_conversations WHERE id = ?').get(activeId) : null;
  const msgs = activeId ? db.prepare('SELECT role, content FROM ai_messages WHERE conversation_id = ? ORDER BY id').all(activeId) : [];

  const chatList = convs.length ? convs.map((c) => `<a class="sxz-conv${c.id === activeId ? ' active' : ''}" href="/teacher/dashboard?page=shixiaozhi&c=${c.id}"><i class="fas fa-comment-dots"></i><span class="sxz-conv-t">${esc(c.title || '未命名对话')}</span><span class="sxz-conv-time">${esc(String(c.updated_at || '').slice(5, 16))}</span></a>`).join('')
    : '<div style="padding:10px 12px;color:#94a3b8;font-size:0.82rem;">还没有对话，发一条消息开始吧</div>';

  const msgHtml = msgs.length ? msgs.map((m) => m.role === 'user'
    ? `<div class="sxz-msg user"><div class="sxz-bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`
    : `<div class="sxz-msg ai"><span class="sxz-avatar"><i class="fas fa-wand-magic-sparkles"></i></span><div class="sxz-bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`).join('')
    : `<div class="sxz-msg ai"><span class="sxz-avatar"><i class="fas fa-wand-magic-sparkles"></i></span><div class="sxz-bubble">你好，${esc(user.name)}老师！我是你的 AI 教学助手，可以帮你备课、出题、分析学情。试试问我问题吧～</div></div>`;

  const body = `
  <div class="sxz-wrap">
    <aside class="sxz-side">
      <div class="sxz-side-head"><a class="btn btn-primary" href="/teacher/dashboard?page=shixiaozhi&new=1" style="width:100%;justify-content:center;text-decoration:none;"><i class="fas fa-plus"></i>新对话</a></div>
      <div class="sxz-side-label">最近对话</div>
      <div class="sxz-side-list">${chatList}</div>
    </aside>
    <div class="sxz-main">
      <div class="sxz-main-head"><i class="fas fa-wand-magic-sparkles" style="color:#2563eb;"></i> ${esc(activeConv ? activeConv.title : '新对话')}</div>
      <div class="sxz-chat" id="sxzChat">${msgHtml}</div>
      <div class="sxz-input-bar">
        <div class="sxz-prompts">${prompts.map((p) => `<button type="button" class="chip" data-q="${esc(p)}">${esc(p)}</button>`).join('')}</div>
        <div class="sxz-input-row"><textarea id="sxzInput" rows="1" placeholder="给 AI 助手发送消息…（Enter 发送，Shift+Enter 换行）"></textarea><button class="btn btn-primary" id="sxzSend" title="发送"><i class="fas fa-arrow-up"></i></button></div>
      </div>
    </div>
  </div>`;

  const extraCss = `<style>
  .sxz-wrap { display:flex; height:calc(100vh - 132px); border-radius:18px; overflow:hidden; box-shadow:0 18px 40px -14px rgba(30,58,138,0.28); border:1px solid rgba(30,58,138,0.08); background:#fff; }
  .sxz-side { width:240px; background:#f8faff; border-right:1px solid rgba(30,58,138,0.08); display:flex; flex-direction:column; flex-shrink:0; }
  .sxz-side-head { padding:16px; border-bottom:1px solid rgba(30,58,138,0.06); }
  .sxz-side-label { font-size:0.72rem; color:#94a3b8; padding:14px 16px 6px; letter-spacing:0.5px; }
  .sxz-side-list { flex:1; overflow-y:auto; padding:0 10px 14px; display:flex; flex-direction:column; gap:4px; }
  .sxz-conv { display:flex; flex-direction:column; align-items:flex-start; gap:3px; padding:11px 12px; border:none; background:transparent; border-radius:12px; cursor:pointer; text-align:left; transition:all .2s; font-family:inherit; text-decoration:none; color:inherit; }
  .sxz-conv:hover { background:rgba(37,99,235,0.06); }
  .sxz-conv.active { background:#e8f0fe; }
  .sxz-conv i { font-size:0.8rem; color:#2563eb; }
  .sxz-conv-t { font-size:0.86rem; font-weight:600; color:#1f2937; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%; }
  .sxz-conv-time { font-size:0.72rem; color:#94a3b8; }
  .sxz-main { flex:1; display:flex; flex-direction:column; min-width:0; }
  .sxz-main-head { padding:14px 20px; border-bottom:1px solid rgba(30,58,138,0.08); font-weight:700; font-size:0.95rem; color:#1f2937; }
  .sxz-chat { flex:1; overflow-y:auto; padding:20px; display:flex; flex-direction:column; gap:16px; }
  .sxz-msg { display:flex; gap:10px; align-items:flex-start; }
  .sxz-msg.user { justify-content:flex-end; }
  .sxz-avatar { width:30px; height:30px; border-radius:10px; background:linear-gradient(135deg,#2563eb,#3b82f6); color:#fff; display:flex; align-items:center; justify-content:center; font-size:0.8rem; flex-shrink:0; }
  .sxz-bubble { background:#f1f5ff; border-radius:14px 14px 14px 4px; padding:12px 16px; max-width:76%; font-size:0.9rem; line-height:1.65; color:#1f2937; white-space:normal; word-break:break-word; }
  .sxz-msg.user .sxz-bubble { background:linear-gradient(135deg,#2563eb,#3b82f6); color:#fff; border-radius:14px 14px 4px 14px; box-shadow:0 10px 24px -10px rgba(37,99,235,0.5); }
  .sxz-input-bar { padding:14px 20px 16px; border-top:1px solid rgba(30,58,138,0.08); }
  .sxz-prompts { display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap; }
  .sxz-input-row { display:flex; gap:8px; align-items:flex-end; }
  .sxz-input-row textarea { flex:1; border:1.5px solid #e2e8f0; border-radius:14px; padding:12px 16px; font-size:0.9rem; font-family:inherit; outline:none; resize:none; min-height:46px; max-height:120px; background:#fff; }
  .sxz-input-row textarea:focus { border-color:#2563eb; box-shadow:0 0 0 4px rgba(37,99,235,0.12); }
  .sxz-input-row .btn { padding:12px 18px; }
  .sxz-typing { color:#64748b; }
  @media (max-width:768px) { .sxz-side { display:none; } }
  </style>`;

  const extraJs = `<script>
  (function(){
    var box = document.getElementById('sxzChat'), input = document.getElementById('sxzInput');
    var CURRENT = ${Number(activeId) || 0};
    var busy = false;
    function add(text, me){
      var row = document.createElement('div');
      row.className = 'sxz-msg' + (me ? ' user' : ' ai');
      if(!me){ var av = document.createElement('span'); av.className='sxz-avatar'; av.innerHTML='<i class="fas fa-wand-magic-sparkles"></i>'; row.appendChild(av); }
      var b = document.createElement('div'); b.className='sxz-bubble'; b.textContent = text; row.appendChild(b);
      box.appendChild(row); box.scrollTop = box.scrollHeight;
      return row;
    }
    function ask(q){
      q = (q || '').trim();
      if(!q || busy) return;
      busy = true;
      input.value=''; input.style.height='auto';
      var sendBtn = document.getElementById('sxzSend'); if(sendBtn) sendBtn.disabled = true;
      add(q, true);
      var wait = add('AI 思考中…', false);
      wait.querySelector('.sxz-bubble').classList.add('sxz-typing');
      fetch('/api/teacher/ai-chat', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ conversation_id: CURRENT, message: q }) })
        .then(function(r){ return r.json(); })
        .then(function(d){
          if (wait && wait.parentNode) wait.remove();
          busy = false; if(sendBtn) sendBtn.disabled = false;
          if (d.success) {
            CURRENT = d.conversation_id;
            add(d.reply, false);
            setTimeout(function(){ location.href = '/teacher/dashboard?page=shixiaozhi&c=' + d.conversation_id; }, 600);
          } else {
            add('⚠ ' + (d.error || 'AI 调用失败，请重试'), false);
          }
        })
        .catch(function(){
          if (wait && wait.parentNode) wait.remove();
          busy = false; if(sendBtn) sendBtn.disabled = false;
          add('网络错误，请稍后重试', false);
        });
    }
    document.getElementById('sxzSend').addEventListener('click', function(){ ask(input.value); });
    input.addEventListener('keydown', function(e){ if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); ask(input.value); } });
    input.addEventListener('input', function(){ this.style.height='auto'; this.style.height=Math.min(this.scrollHeight,120)+'px'; });
    document.querySelectorAll('[data-q]').forEach(function(c){ c.addEventListener('click', function(){ ask(c.getAttribute('data-q')); }); });
    box.scrollTop = box.scrollHeight;
  })();
  </script>`;

  return pageShell({ user, role: 'teacher', title: 'AI助手', active: 'shixiaozhi', body, extraCss, extraJs });
}

function renderPage(user, pathname) {
  switch (pathname) {
    case '/teacher/workbench': return workbench(user);
    case '/teacher/learning_analytics': return learningAnalytics(user);
    case '/teacher/risk_students': return riskStudents(user);
    case '/teacher/grading_records': return gradingRecords(user);
    case '/teacher/question_bank': return questionBank(user);
    case '/teacher/question_bank/paper_center': return paperCenter(user);
    case '/teacher/groups': return groups(user);
    case '/teacher/combo_list': return comboList(user);
    case '/teacher/video_courses': return videoCourses(user);
    case '/teacher/classes': return classes(user);
    default: return null;
  }
}

module.exports = {
  workbench, learningAnalytics, riskStudents, gradingRecords, questionBank,
  paperCenter, groups, comboList, videoCourses, classes, gameCenter, shixiaozhi, renderPage,
};
