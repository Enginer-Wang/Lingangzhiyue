'use strict';
const { getDB } = require('../db');
const { pageShell, badge, pbar, emptyState, avatar } = require('../render');
const { escapeHtml, fmtDate } = require('../util');

const esc = escapeHtml;

// 展示扫描答题卡的「原卷图片」占位（真实场景为上传的照片）
function scanImage(imagePath, title) {
  if (!imagePath) return `<div class="hd-empty"><i class="fas fa-image"></i>暂无原卷图片</div>`;
  return `<div style="border:1px solid var(--border-subtle);border-radius:12px;overflow:hidden;background:#f8fafc;">
    <img src="${esc(imagePath)}" alt="${esc(title || '原卷')}" style="width:100%;max-width:420px;height:auto;display:block;margin:0 auto;">
  </div>`;
}

// 逐题详情（按角色决定是否显示正确答案）
function questionDetail(submission, showAnswer) {
  const db = getDB();
  const questions = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(submission.homework_id);
  const answers = db.prepare('SELECT * FROM submission_answers WHERE submission_id = ?').all(submission.id);
  const am = {};
  for (const a of answers) am[a.question_id] = a;
  const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' };

  if (!questions.length) return emptyState('暂无题目');

  return questions.map((q, i) => {
    const a = am[q.id];
    const recognized = a ? (a.recognized_answer || a.answer || '（未识别）') : '（未识别）';
    const correct = a ? a.correct === 1 : 0;
    const got = a ? a.score : 0;
    const status = correct ? '<span class="badge badge-green"><i class="fas fa-check"></i>正确</span>' : '<span class="badge badge-red"><i class="fas fa-xmark"></i>错误</span>';
    const solution = q.solution ? `<div style="margin-top:8px;background:#f8faff;border-left:3px solid #4f7cf7;border-radius:8px;padding:10px 14px;font-size:0.82rem;color:#374151;line-height:1.7;"><b style="color:#4f7cf7;">解题步骤</b><br>${esc(q.solution)}</div>` : '';

    return `<div style="padding:14px 0;border-bottom:1px solid var(--border-subtle);">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
        <div style="font-weight:600;line-height:1.6;flex:1;min-width:200px;">${badge(typeLabel[q.type] || q.type, 'indigo')} <span style="margin-left:4px;">${i + 1}. ${esc(q.content)}</span></div>
        <div style="display:flex;align-items:center;gap:8px;">${status}<span style="color:#98a2b6;font-size:0.8rem;">${got}/${q.score} 分</span></div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:10px;">
        <div style="flex:1;min-width:170px;background:${correct ? '#d1fae5' : '#fef2f2'};border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:${correct ? '#065f46' : '#b91c1c'};margin-bottom:3px;">识别作答</div>
          <div style="font-weight:600;color:${correct ? '#065f46' : '#b91c1c'};">${esc(recognized)}</div>
        </div>
        ${showAnswer ? `<div style="flex:1;min-width:170px;background:#f1f5f9;border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:#475569;margin-bottom:3px;">正确答案</div>
          <div style="font-weight:600;color:#0f172a;">${esc(q.answer || '—')}</div>
        </div>` : ''}
      </div>
      ${solution}
    </div>`;
  }).join('');
}

// 扫描详情页（教师/家长显示答案，学生不显示）
function scanDetailPage({ user, role, title, active, submission, student, showAnswer, backHref }) {
  const pct = submission.total ? Math.round(submission.score / submission.total * 100) : 0;
  const body = `
  <div class="page-head">
    <div><div class="ph-title">${esc(title)}</div><div class="ph-desc">${esc(student.name)} · 学号 ${esc(student.student_no || '—')} · ${esc(fmtDate(submission.submitted_at))}</div></div>
    <a class="btn btn-outline" href="${backHref}"><i class="fas fa-arrow-left"></i>返回</a>
  </div>
  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-camera"></i>原卷图片</div>
      ${scanImage(submission.image_path, title)}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-circle-question"></i>逐题批改详情</div>
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:14px;flex-wrap:wrap;">
        <div style="font-size:1.6rem;font-weight:800;">${submission.score}<small style="font-size:0.95rem;color:#98a2b6;"> / ${submission.total || 100}</small></div>
        <div style="color:#6b7280;font-size:0.86rem;">正确率 ${pct}%</div>
        <div>${badge('扫描批改', 'indigo')}</div>
      </div>
      ${questionDetail(submission, showAnswer)}
    </div>
  </div>`;
  return pageShell({ user, role, title, active, body });
}

// ---------- 教师扫描上传（批量上传 + 自动识别学科/作业） ----------
function teacherScan(user) {
  const db = getDB();
  const classes = db.prepare('SELECT * FROM classes WHERE school_id = ? ORDER BY id').all(user.school_id || 1);
  const scanTasks = db.prepare('SELECT * FROM scan_tasks WHERE teacher_id = ? ORDER BY created_at DESC LIMIT 10').all(user.id);

  const classOpts = classes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  const taskRows = scanTasks.length ? scanTasks.map((t) => `<tr>
    <td><a href="/teacher/scan/class?id=${t.id}" style="font-weight:600;color:var(--primary);">${esc(t.title)}</a></td>
    <td>${badge('已完成', 'green')}</td>
    <td>${t.image_count} 份</td>
    <td>${esc(fmtDate(t.created_at).slice(0, 10))}</td>
    <td><a class="btn btn-ghost btn-sm" href="/teacher/scan/class?id=${t.id}"><i class="fas fa-chart-bar"></i>班级分析</a></td>
  </tr>`).join('') : `<tr><td colspan="5">${emptyState('暂无扫描批改任务')}</td></tr>`;

  const body = `
  <div class="page-head"><div><div class="ph-title">扫描上传</div><div class="ph-desc">批量上传学生答题卡照片，自动识别学科与作业并完成智能批改。</div></div></div>
  <div class="card">
    <div class="card-title"><i class="fas fa-cloud-arrow-up"></i>批量上传与识别</div>
    <div class="grid-2">
      <div class="field"><label>批改任务名称</label><input type="text" id="scanTitle" placeholder="如：第三单元数学测验（扫描批改）"></div>
      <div class="field"><label>选择班级</label><select id="scanClass">${classOpts}</select></div>
      <div class="field"><label>学科（留空自动识别）</label><select id="scanSubject"><option value="">自动识别</option>${db.prepare('SELECT id,name FROM subjects ORDER BY id').all().map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div>
      <div class="field"><label>答题卡照片</label>
        <div style="border:2px dashed #c7d2fe;border-radius:14px;padding:22px;text-align:center;color:#6b7280;">
          <i class="fas fa-images" style="font-size:1.8rem;color:#4f7cf7;display:block;margin-bottom:8px;"></i>
          <div style="font-weight:600;">支持批量拖拽 / 选择多张答题卡照片</div>
          <div style="font-size:0.8rem;color:#98a2b6;margin-top:6px;">系统自动按学号识别学生、自动识别学科与作业</div>
        </div>
      </div>
    </div>
    <button class="btn btn-primary" id="scanStart"><i class="fas fa-wand-magic-sparkles"></i>开始识别与批改</button>
    <div id="scanProgress" style="margin-top:14px;display:none;">
      <div class="pbar"><div class="pbar-fill" id="scanBar" style="width:0%"></div></div>
      <div id="scanText" style="font-size:0.8rem;color:#98a2b6;margin-top:6px;"></div>
    </div>
    <div id="scanResult" style="margin-top:14px;"></div>
  </div>
  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-history"></i>扫描批改记录</div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>任务</th><th>状态</th><th>份数</th><th>日期</th><th>操作</th></tr></thead><tbody>${taskRows}</tbody></table></div>
  </div>`;

  const extraJs = `<script>
  (function(){
    var btn = document.getElementById('scanStart');
    if (!btn) return;
    btn.addEventListener('click', function(){
      var title = document.getElementById('scanTitle').value.trim() || '扫描批改任务';
      var classId = document.getElementById('scanClass').value;
      var subjectId = document.getElementById('scanSubject').value;
      btn.disabled = true;
      var prog = document.getElementById('scanProgress'); prog.style.display = 'block';
      var bar = document.getElementById('scanBar'), txt = document.getElementById('scanText');
      var p = 0;
      var timer = setInterval(function(){ p = Math.min(100, p + Math.floor(Math.random()*16)+8); bar.style.width = p+'%'; txt.textContent = '正在识别笔迹并批改… '+p+'%'; }, 180);
      fetch('/api/scan/batch', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ title:title, class_id:parseInt(classId,10), subject_id: subjectId ? parseInt(subjectId,10) : 0 }) })
        .then(function(r){ return r.json(); }).then(function(d){
          clearInterval(timer); bar.style.width='100%'; txt.textContent = '识别批改完成';
          if (d.success) {
            var rows = d.results.map(function(x){ return '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eef1f6;"><span style="font-weight:600;">'+x.name+'</span><span style="color:#6b7280;">'+x.score+' / '+x.total+' 分</span></div>'; }).join('');
            document.getElementById('scanResult').innerHTML = '<div class="hd-empty" style="padding:16px;border:1px solid #d1fae5;border-radius:12px;background:#ecfdf5;"><i class="fas fa-circle-check" style="color:#059669;"></i>批量识别批改完成，共 '+d.results.length+' 名学生</div>' + rows + '<a class="btn btn-primary" style="margin-top:12px;justify-content:center;" href="/teacher/scan/class?id='+d.scan_id+'"><i class="fas fa-chart-bar"></i>查看班级分析</a>';
            btn.disabled = false;
          } else { alert('失败：' + (d.error || '请重试')); btn.disabled = false; }
        }).catch(function(){ clearInterval(timer); alert('网络错误'); btn.disabled = false; });
    });
  })();
  </script>`;

  return pageShell({ user, role: 'teacher', title: '扫描上传', active: 'scan', body, extraJs });
}

// ---------- 教师班级分析（每题错误率 + 需讲解题目） ----------
function teacherScanClass(user, scanId) {
  const db = getDB();
  let scan;
  if (scanId) scan = db.prepare('SELECT * FROM scan_tasks WHERE id = ? AND teacher_id = ?').get(scanId, user.id);
  else scan = db.prepare('SELECT * FROM scan_tasks WHERE teacher_id = ? ORDER BY id DESC LIMIT 1').get(user.id);
  if (!scan) return null;
  const homework = db.prepare('SELECT * FROM homework WHERE id = ?').get(scan.homework_id || 0);
  const questions = homework ? db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(homework.id) : [];
  const students = db.prepare("SELECT * FROM users WHERE role='student' AND class_id = ? ORDER BY student_no").all(scan.class_id);
  const subs = homework ? db.prepare('SELECT * FROM submissions WHERE homework_id = ? AND source = ? ORDER BY student_id').all(homework.id, 'scan') : [];

  // 每题错误率
  const qRows = questions.map((q) => {
    const answers = db.prepare('SELECT sa.* FROM submission_answers sa JOIN submissions sub ON sub.id = sa.submission_id WHERE sa.question_id = ? AND sub.homework_id = ? AND sub.source = ?').all(q.id, homework.id, 'scan');
    const total = answers.length, wrong = answers.filter((a) => !a.correct).length;
    const rate = total ? Math.round(wrong / total * 100) : 0;
    return `<tr>
      <td>${q.idx}</td>
      <td style="max-width:280px;">${esc(q.content)}</td>
      <td>${wrong}/${total}</td>
      <td style="min-width:120px;">${pbar(rate, rate >= 50 ? 'warn' : '')}<span style="font-size:0.74rem;color:#98a2b6;">${rate}%</span></td>
    </tr>`;
  }).join('');

  // 需讲解题目
  const needExplain = questions.map((q) => {
    const answers = db.prepare('SELECT sa.* FROM submission_answers sa JOIN submissions sub ON sub.id = sa.submission_id WHERE sa.question_id = ? AND sub.homework_id = ? AND sub.source = ?').all(q.id, homework.id, 'scan');
    const wrong = answers.filter((a) => !a.correct).length;
    const rate = answers.length ? Math.round(wrong / answers.length * 100) : 0;
    return { q, rate };
  }).filter((x) => x.rate >= 50);

  const explainHtml = needExplain.length ? needExplain.map((x) => `<div style="padding:12px 0;border-bottom:1px solid #eef1f6;">
    <div style="font-weight:600;">第 ${x.q.idx} 题 · ${esc(x.q.content)}</div>
    <div style="color:#98a2b6;font-size:0.78rem;margin:4px 0;">错误率 ${x.rate}% · 答案：${esc(x.q.answer || '—')}</div>
    ${x.q.solution ? `<div style="background:#f8faff;border-left:3px solid #4f7cf7;border-radius:8px;padding:8px 12px;font-size:0.8rem;color:#374151;margin-top:6px;">${esc(x.q.solution)}</div>` : ''}
  </div>`).join('') : emptyState('本次错误率均低于 50%，无需集中讲解');

  // 学生列表（可点进详情）
  const studentRows = students.map((s) => {
    const sub = subs.find((x) => x.student_id === s.id);
    const pct = sub && sub.score != null && homework ? Math.round(sub.score / (homework.total_score || 30) * 100) : null;
    return `<tr>
      <td><div style="display:flex;align-items:center;gap:10px;">${avatar({ name: s.name, avatar_hue: s.avatar_hue }, 'sm')}<span style="font-weight:600;">${esc(s.name)}</span></div></td>
      <td style="color:#98a2b6;">${esc(s.student_no || '—')}</td>
      <td>${sub ? `<span style="font-weight:700;">${sub.score}</span> / ${homework ? homework.total_score : 100}` : '—'}</td>
      <td style="min-width:100px;">${pct != null ? pbar(pct, pct >= 85 ? 'green' : (pct < 60 ? 'warn' : '')) : ''}</td>
      <td>${sub ? `<a class="btn btn-ghost btn-sm" href="/teacher/scan/student?id=${sub.id}"><i class="fas fa-eye"></i>查看详情</a>` : '—'}</td>
    </tr>`;
  }).join('');

  const classAvg = subs.length ? Math.round(subs.reduce((a, x) => a + (x.score || 0), 0) / subs.length) : 0;

  const body = `
  <div class="page-head">
    <div><div class="ph-title">${esc(scan.title)} · 班级分析</div><div class="ph-desc">整体做题情况 · 每题错误率 · 需讲解题目</div></div>
    <a class="btn btn-outline" href="/teacher/scan"><i class="fas fa-arrow-left"></i>返回扫描上传</a>
  </div>
  <div class="kpi-grid">
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value">${students.length}<small style="font-size:13px;color:#6b7280;"> 人</small></div><div class="stat-label">班级人数</div></div><div class="stat-icon" style="background:linear-gradient(135deg,#4f7cf7,#667eea)"><i class="fas fa-users"></i></div></div></div>
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value">${subs.length}<small style="font-size:13px;color:#6b7280;"> 人</small></div><div class="stat-label">已批改</div></div><div class="stat-icon" style="background:linear-gradient(135deg,#43b38d,#34a06b)"><i class="fas fa-circle-check"></i></div></div></div>
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value">${classAvg}<small style="font-size:13px;color:#6b7280;"> 分</small></div><div class="stat-label">班级均分</div></div><div class="stat-icon" style="background:linear-gradient(135deg,#e6a757,#e08b49)"><i class="fas fa-chart-line"></i></div></div></div>
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value">${needExplain.length}<small style="font-size:13px;color:#6b7280;"> 题</small></div><div class="stat-label">需讲解题目</div></div><div class="stat-icon" style="background:linear-gradient(135deg,#e53e3e,#c53030)"><i class="fas fa-lightbulb"></i></div></div></div>
  </div>
  <div class="grid-2">
    <div class="card"><div class="card-title"><i class="fas fa-chart-bar"></i>每题错误率</div><div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>题目</th><th>错误/总</th><th>错误率</th></tr></thead><tbody>${qRows}</tbody></table></div></div>
    <div class="card"><div class="card-title"><i class="fas fa-lightbulb"></i>需讲解题目汇总</div>${explainHtml}</div>
  </div>
  <div class="card" style="margin-top:16px;"><div class="card-title"><i class="fas fa-user-graduate"></i>学生批改结果（点学生查看原卷与分析）</div><div class="table-wrap"><table class="tbl"><thead><tr><th>学生</th><th>学号</th><th>得分</th><th>正确率</th><th>操作</th></tr></thead><tbody>${studentRows}</tbody></table></div></div>`;

  return pageShell({ user, role: 'teacher', title: '班级分析', active: 'scan', body });
}

// ---------- 教师查看单个学生详情 ----------
function teacherScanStudent(user, submissionId) {
  const db = getDB();
  const sub = db.prepare('SELECT * FROM submissions WHERE id = ?').get(submissionId);
  if (!sub) return null;
  const student = db.prepare('SELECT * FROM users WHERE id = ?').get(sub.student_id);
  const homework = db.prepare('SELECT * FROM homework WHERE id = ?').get(sub.homework_id);
  const scanTask = db.prepare('SELECT id FROM scan_tasks WHERE homework_id = ? ORDER BY id DESC LIMIT 1').get(sub.homework_id);
  const backHref = scanTask ? ('/teacher/scan/class?id=' + scanTask.id) : (homework ? ('/teacher/homework/detail?id=' + homework.id) : '/teacher/homework');
  return scanDetailPage({ user, role: 'teacher', title: (homework ? homework.title : '扫描批改') + ' · 学生详情', active: scanTask ? 'scan' : 'homework', submission: { ...sub, total: homework ? homework.total_score : 100 }, student, showAnswer: true, backHref });
}

// ---------- 学生查看自己的扫描结果（只显示对错+步骤，不显示答案） ----------
function studentScanDetail(user, submissionId) {
  const db = getDB();
  const sub = db.prepare('SELECT * FROM submissions WHERE id = ? AND student_id = ?').get(submissionId, user.id);
  if (!sub) return null;
  const homework = db.prepare('SELECT * FROM homework WHERE id = ?').get(sub.homework_id);
  return scanDetailPage({ user, role: 'student', title: (homework ? homework.title : '扫描批改') + ' · 我的作答', active: 'homework', submission: { ...sub, total: homework ? homework.total_score : 100 }, student: user, showAnswer: false, backHref: '/student/homework' });
}

// ---------- 家长查看自己孩子的扫描结果 ----------
function parentScanDetail(user, submissionId) {
  const db = getDB();
  const child = db.prepare('SELECT u.* FROM parent_children pc JOIN users u ON u.id = pc.student_id WHERE pc.parent_id = ? LIMIT 1').get(user.id);
  if (!child) return null;
  let sub = db.prepare('SELECT * FROM submissions WHERE id = ? AND student_id = ?').get(submissionId, child.id);
  if (!sub) {
    // 兼容旧链接把 homework id 当成 submission id 的情况：按作业 id 取孩子最近一次提交
    sub = db.prepare('SELECT * FROM submissions WHERE homework_id = ? AND student_id = ? ORDER BY id DESC LIMIT 1').get(Number(submissionId), child.id);
  }
  if (!sub) return null;
  const homework = db.prepare('SELECT * FROM homework WHERE id = ?').get(sub.homework_id);
  return scanDetailPage({ user, role: 'parent', title: (homework ? homework.title : '扫描批改') + ' · 孩子作答', active: 'paper', submission: { ...sub, total: homework ? homework.total_score : 100 }, student: child, showAnswer: true, backHref: '/parent/paper' });
}

module.exports = { teacherScan, teacherScanClass, teacherScanStudent, studentScanDetail, parentScanDetail };
