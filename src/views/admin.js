'use strict';
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, pbar, emptyState, avatar } = require('../render');
const { escapeHtml, fmtDate } = require('../util');

const esc = escapeHtml;
function pageHead(title, desc, extra = '') {
  return `<div class="page-head"><div><div class="ph-title">${esc(title)}</div><div class="ph-desc">${esc(desc)}</div></div>${extra}</div>`;
}
function card(title, icon, body) {
  return `<div class="card"><div class="card-title"><i class="fas ${icon}"></i>${esc(title)}</div>${body}</div>`;
}

// ---------- 数据概览（动态数据分析：折线图 / 饼图 / 3D 图） ----------
function adminDashboard(user) {
  const db = getDB();
  const { getDashboardStats } = require('../admin_stats');
  const charts = require('./admin_charts');
  const s = getDashboardStats();
  const k = s.kpi;

  const classRows = db.prepare(`
    SELECT c.name, c.grade,
      (SELECT COUNT(*) FROM users u WHERE u.class_id = c.id AND u.role='student') AS cnt
    FROM classes c ORDER BY c.id`).all();
  const classHtml = classRows.map((r) => `<tr><td style="font-weight:600;">${esc(r.name)}</td><td>${esc(r.grade || '—')}</td><td>${r.cnt} 人</td><td>${badge('正常', 'green')}</td></tr>`).join('');

  const trend = charts.multiLineChart({
    labels: s.months.map((m) => m.label),
    series: [
      { name: '作业提交', color: '#2563eb', points: s.months.map((m) => m.submissions) },
      { name: '考试次数', color: '#10b981', points: s.months.map((m) => m.exams) },
    ],
  });
  const active = charts.multiLineChart({
    labels: s.days.map((d) => d.label),
    series: [
      { name: '活跃用户(登录去重)', color: '#8b5cf6', points: s.days.map((d) => d.active) },
      { name: '当日作业提交', color: '#f59e0b', points: s.days.map((d) => d.submissions) },
    ],
  });
  const pieStatus = charts.pieChart({ items: s.statusPie });
  const pieRoles = charts.pieChart({ items: s.rolePie });
  const bars3d = charts.bar3D({ items: s.classBars });

  const body = pageHead('数据概览', '学校作业批改、用户活跃度、费用使用情况 —— 动态数据分析') + `
  <div class="kpi-grid">
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value" data-k="students">${k.students}</div><div class="stat-label">学生数</div></div><div class="stat-icon" style="background:#2563eb"><i class="fas fa-user-graduate"></i></div></div></div>
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value" data-k="teachers">${k.teachers}</div><div class="stat-label">教师数</div></div><div class="stat-icon" style="background:#10b981"><i class="fas fa-chalkboard-user"></i></div></div></div>
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value" data-k="classes">${k.classes}</div><div class="stat-label">班级数</div></div><div class="stat-icon" style="background:#f59e0b"><i class="fas fa-school"></i></div></div></div>
    <div class="stat-card"><div class="stat-header"><div><div class="stat-value" data-k="subs">${k.subs}</div><div class="stat-label">作业批改份数</div></div><div class="stat-icon" style="background:#8b5cf6"><i class="fas fa-file-signature"></i></div></div></div>
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-line"></i>作业批改趋势（${new Date().getFullYear()} 年 · 折线图）</div>
      ${trend}
      <div style="display:flex;gap:16px;margin-top:6px;font-size:0.8rem;color:var(--text-sub);">
        <span><span class="chart-dot" style="display:inline-block;background:#2563eb"></span> 作业提交</span>
        <span><span class="chart-dot" style="display:inline-block;background:#10b981"></span> 考试次数</span>
      </div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-line"></i>用户活跃度（近 7 天）</div>
      ${active}
      <div style="display:flex;gap:16px;margin-top:6px;font-size:0.8rem;color:var(--text-sub);">
        <span><span class="chart-dot" style="display:inline-block;background:#8b5cf6"></span> 活跃用户(登录去重)</span>
        <span><span class="chart-dot" style="display:inline-block;background:#f59e0b"></span> 当日作业提交</span>
      </div>
    </div>
  </div>

  <div class="grid-2" style="margin-top:16px;">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-pie"></i>作业批改状态分布（饼图）</div>
      <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap;">
        ${pieStatus}
        <div style="flex:1;min-width:160px;">${charts.legend(s.statusPie)}</div>
      </div>
      <div style="font-size:0.8rem;color:var(--text-sub);margin-top:8px;">整体答题正确率 <b>${k.correctRate}%</b> · 错题 ${k.wrongTotal} 道 · AI 作业分析 ${k.aiItems + k.parentAnalyses} 次</div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-pie"></i>用户角色分布（饼图）</div>
      <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap;">
        ${pieRoles}
        <div style="flex:1;min-width:160px;">${charts.legend(s.rolePie)}</div>
      </div>
      <div style="font-size:0.8rem;color:var(--text-sub);margin-top:8px;">全校用户 ${k.students + k.teachers + k.parents + 1} 人 · 待批改任务 ${k.pendingTasks} 个</div>
    </div>
  </div>

  <div class="grid-2" style="margin-top:16px;">
    <div class="card">
      <div class="card-title"><i class="fas fa-cubes"></i>各班级学生数（三维 3D 柱状图）</div>
      <div class="dash-3d">${bars3d}</div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-wallet"></i>费用使用情况</div>
      <div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:10px;">
        <div><div style="font-size:1.6rem;font-weight:800;color:#2563eb;">¥${s.finance.balance}</div><div style="color:var(--text-mute);font-size:0.76rem;">套餐余额</div></div>
        <div><div style="font-size:1.6rem;font-weight:800;">¥${s.finance.used}</div><div style="color:var(--text-mute);font-size:0.76rem;">累计消耗</div></div>
        <div><div style="font-size:1.6rem;font-weight:800;">¥${s.finance.monthUsed}</div><div style="color:var(--text-mute);font-size:0.76rem;">本月消耗</div></div>
      </div>
      ${pbar(Math.min(100, Math.round(s.finance.used / Math.max(1, s.finance.totalPlan) * 100)), 'blue')}
      <div style="font-size:0.8rem;color:var(--text-sub);margin-top:8px;">套餐总额 ¥${s.finance.totalPlan} · 单价 ¥${s.finance.unit}/次 · 计费 ${s.finance.billable} 次（批改 + AI 分析）</div>
      <div style="margin-top:8px;"><a class="btn btn-ghost btn-sm" href="/school_admin/finance">查看费用管理 <i class="fas fa-chevron-right"></i></a></div>
    </div>
  </div>

  <div class="grid-2" style="margin-top:16px;">
    ${card('各班级概况', 'fa-users', `<div class="table-wrap"><table class="tbl"><thead><tr><th>班级</th><th>年级</th><th>学生数</th><th>状态</th></tr></thead><tbody>${classHtml}</tbody></table></div>`)}
    ${card('平台能力', 'fa-robot', `<div style="line-height:1.9;color:var(--text-sub);font-size:0.9rem;">
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>AI 智能批改（选择/填空/判断/简答/作文）</div>
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>学情数据分析与报告生成</div>
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>家校数据实时互通</div>
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>全链路 HTTPS 加密</div>
    </div>`)}
  </div>
  <div style="text-align:right;color:var(--text-mute);font-size:0.76rem;margin-top:10px;">
    <button class="btn btn-ghost btn-sm" onclick="location.reload()"><i class="fas fa-rotate"></i>刷新数据</button>
    <span id="dashUpdated">数据更新时间：${new Date().toLocaleTimeString()}</span>
  </div>`;

  const extraCss = `<style>
  @keyframes drawLine { to { stroke-dashoffset: 0; } }
  .chart-dot { width:10px; height:10px; border-radius:3px; flex:none; display:inline-block; }
  .chart-legend-row { display:flex; align-items:center; gap:8px; padding:5px 0; font-size:0.82rem; }
  .chart-legend-label { color:#475569; flex:1; }
  .chart-legend-val { color:#64748b; }
  .dash-3d { perspective:900px; }
  .dash-3d svg { transition:transform .6s cubic-bezier(.22,1,.36,1); }
  .dash-3d:hover svg { transform:rotateX(6deg) rotateY(-4deg) scale(1.02); }
  </style>`;

  const extraJs = `<script>
  (function(){
    // 动态数据：每 30 秒拉取最新指标并刷新数字
    function pull(){
      fetch('/api/admin/dashboard-stats', { method:'POST', headers:{'Content-Type':'application/json'}, body:'{}' })
        .then(function(r){ return r.json(); })
        .then(function(d){
          if (!d.success || !d.stats) return;
          var k = d.stats.kpi || {};
          document.querySelectorAll('[data-k]').forEach(function(el){
            var key = el.getAttribute('data-k');
            if (k[key] != null && el.textContent !== String(k[key])) el.textContent = k[key];
          });
          var t = document.getElementById('dashUpdated');
          if (t) t.textContent = '数据更新时间：' + new Date().toLocaleTimeString();
        }).catch(function(){});
    }
    setInterval(pull, 30000);
  })();
  </script>`;

  return pageShell({ user, role: 'admin', title: '数据概览', active: 'dashboard', body, extraCss, extraJs });
}

// ---------- 学生管理 ----------
function adminStudents(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT u.*, c.name AS class_name FROM users u LEFT JOIN classes c ON c.id = u.class_id
    WHERE u.role = 'student' ORDER BY u.class_id, u.student_no`).all();
  const classOpts = db.prepare('SELECT id,name FROM classes ORDER BY id').all().map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  const trs = rows.map((r) => `<tr>
    <td><div style="display:flex;align-items:center;gap:10px;">${avatar({ name: r.name, avatar_hue: r.avatar_hue }, 'sm')}<span style="font-weight:600;">${esc(r.name)}</span></div></td>
    <td>${esc(r.student_no || '—')}</td><td>${esc(r.class_name || '未分班')}</td>
    <td style="color:var(--text-mute);">${esc(r.phone || '—')}</td>
    <td>${badge('在读', 'green')}</td>
    <td style="white-space:nowrap;"><button class="btn btn-ghost btn-sm" onclick="editStudent(${r.id})"><i class="fas fa-pen"></i>编辑</button> <button class="btn btn-danger btn-sm" onclick="delStudent(${r.id}, this)"><i class="fas fa-trash"></i>删除</button></td>
  </tr>`).join('');
  const data = rows.map((r) => ({ id: r.id, name: r.name, student_no: r.student_no || '', class_id: r.class_id || '', phone: r.phone || '' }));
  const body = pageHead('学生管理', '全校学生信息管理。', `<button class="btn btn-primary" onclick="openStudentAdd()"><i class="fas fa-plus"></i>新增学生</button>`) + `
  ${card('学生列表', 'fa-user-graduate', `<div class="table-wrap"><table class="tbl"><thead><tr><th>姓名</th><th>学号</th><th>班级</th><th>手机号</th><th>状态</th><th>操作</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  const extraJs = `<script>
window.__STUDENTS = ${JSON.stringify(data).replace(/</g, '\\u003c')};
window.openStudentAdd = function(){ showModal('新增学生', '<div class="field"><label>姓名</label><input id="saName" placeholder="学生姓名"></div><div class="field"><label>学号</label><input id="saNo" placeholder="如 20260120"></div><div class="field"><label>班级</label><select id="saClass">${classOpts}</select></div><div style="text-align:right;"><button class="btn btn-primary" onclick="submitStudentAdd(this)"><i class="fas fa-check"></i>保存</button></div>'); };
window.submitStudentAdd = function(btn){ var name=document.getElementById('saName').value.trim(), no=document.getElementById('saNo').value.trim(); if(!name){ toast('请填写姓名'); return; } btn.disabled=true; fetch('/api/student/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name,student_no:no,class_id:parseInt(document.getElementById('saClass').value,10)})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已新增学生 '+name); setTimeout(function(){location.reload();},600); } else { toast(d.error||'新增失败'); btn.disabled=false; } }); };
window.editStudent = function(id){
  var s = (window.__STUDENTS || []).filter(function(x){ return x.id === id; })[0] || {};
  var opts = ${JSON.stringify(classOpts)}.replace(/ selected/g, '');
  showModal('编辑学生', '<div class="field"><label>姓名</label><input id="esName" value="' + (s.name || '') + '"></div><div class="field"><label>学号</label><input id="esNo" value="' + (s.student_no || '') + '"></div><div class="field"><label>班级</label><select id="esClass">' + opts + '</select></div><div class="field"><label>手机号</label><input id="esPhone" value="' + (s.phone || '') + '"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveStudent(' + id + ', this)"><i class="fas fa-check"></i>保存</button></div>');
  var sel = document.getElementById('esClass'); if (sel) sel.value = String(s.class_id);
};
window.saveStudent = function(id, btn){
  var name = document.getElementById('esName').value.trim(); if (!name) { toast('请填写姓名'); return; }
  btn.disabled = true;
  fetch('/api/student/update', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id, name:name, student_no:document.getElementById('esNo').value.trim(), class_id:document.getElementById('esClass').value, phone:document.getElementById('esPhone').value.trim() }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已保存'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); btn.disabled = false; } });
};
window.delStudent = function(id, btn){
  if (!confirm('确定删除该学生？其作业/成绩/错题记录也会一并删除')) return;
  btn.disabled = true;
  fetch('/api/student/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '删除失败'); btn.disabled = false; } });
};
</script>`;
  return pageShell({ user, role: 'admin', title: '学生管理', active: 'students', body, extraJs });
}

// ---------- 班级管理 ----------
function adminClasses(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM users u WHERE u.class_id = c.id AND u.role='student') AS cnt FROM classes c ORDER BY c.id`).all();
  const trs = rows.map((r) => `<tr>
    <td style="font-weight:600;">${esc(r.name)}</td><td>${esc(r.grade || '—')}</td><td>${r.cnt} 人</td>
    <td style="white-space:nowrap;"><button class="btn btn-ghost btn-sm" onclick="viewClass(${r.id})"><i class="fas fa-eye"></i>查看</button> <button class="btn btn-ghost btn-sm" onclick="editClass(${r.id})"><i class="fas fa-pen"></i>编辑</button> <button class="btn btn-danger btn-sm" onclick="delClass(${r.id}, this)"><i class="fas fa-trash"></i>删除</button></td>
  </tr>`).join('');
  const allStu = db.prepare("SELECT id, name, student_no, class_id FROM users WHERE role = 'student' ORDER BY student_no").all();
  const byClass = {};
  for (const s of allStu) (byClass[s.class_id] = byClass[s.class_id] || []).push({ name: s.name, no: s.student_no || '—' });
  const body = pageHead('班级管理', '年级班级设置与管理。', `<button class="btn btn-primary" onclick="openClassAdd()"><i class="fas fa-plus"></i>新增班级</button>`) + `
  ${card('班级列表', 'fa-school', `<div class="table-wrap"><table class="tbl"><thead><tr><th>班级</th><th>年级</th><th>学生数</th><th>操作</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  const extraJs = `<script>
window.__CLASS_STUDENTS = ${JSON.stringify(byClass).replace(/</g, '\\u003c')};
window.__CLASSES = ${JSON.stringify(rows.map((r) => ({ id: r.id, name: r.name, grade: r.grade || '' }))).replace(/</g, '\\u003c')};
window.editClass = function(id){
  var c = (window.__CLASSES || []).filter(function(x){ return x.id === id; })[0] || {};
  showModal('编辑班级', '<div class="field"><label>班级名称</label><input id="ecName" value="' + (c.name || '') + '"></div><div class="field"><label>年级</label><input id="ecGrade" value="' + (c.grade || '') + '"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveClass(' + id + ', this)"><i class="fas fa-check"></i>保存</button></div>');
};
window.saveClass = function(id, btn){
  var name = document.getElementById('ecName').value.trim(); if (!name) { toast('请填写班级名称'); return; }
  btn.disabled = true;
  fetch('/api/class/update', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id, name:name, grade:document.getElementById('ecGrade').value.trim() }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已保存'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); btn.disabled = false; } });
};
window.delClass = function(id, btn){
  if (!confirm('确定删除该班级？')) return;
  btn.disabled = true;
  fetch('/api/class/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '删除失败'); btn.disabled = false; } });
};
window.viewClass = function(id){
  var list = window.__CLASS_STUDENTS[id] || [];
  var rows = list.length ? list.map(function(s,i){ return '<tr><td>'+(i+1)+'</td><td>'+s.name+'</td><td>'+s.no+'</td></tr>'; }).join('') : '<tr><td colspan="3" style="text-align:center;color:#94a3b8;">该班级暂无学生</td></tr>';
  showModal('班级学生名单', '<table class="tbl"><thead><tr><th>#</th><th>姓名</th><th>学号</th></tr></thead><tbody>'+rows+'</tbody></table>');
};
window.openClassAdd = function(){ showModal('新增班级', '<div class="field"><label>班级名称</label><input id="caName" placeholder="如 七年级(4)班"></div><div class="field"><label>年级</label><input id="caGrade" placeholder="如 七年级"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="submitClassAdd(this)"><i class="fas fa-check"></i>保存</button></div>'); };
window.submitClassAdd = function(btn){ var name=document.getElementById('caName').value.trim(); if(!name){ toast('请填写班级名称'); return; } btn.disabled=true; fetch('/api/class/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name,grade:document.getElementById('caGrade').value.trim()})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已新增班级 '+name); setTimeout(function(){location.reload();},600); } else { toast(d.error||'新增失败'); btn.disabled=false; } }); };
</script>`;
  return pageShell({ user, role: 'admin', title: '班级管理', active: 'classes', body, extraJs });
}

// ---------- 教师管理 ----------
function adminTeachers(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT u.*, s.name AS subj_name FROM users u LEFT JOIN subjects s ON s.id = u.subject_id
    WHERE u.role = 'teacher' ORDER BY u.id`).all();
  const subjOpts = db.prepare('SELECT id,name FROM subjects ORDER BY id').all().map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  const trs = rows.map((r) => `<tr>
    <td><div style="display:flex;align-items:center;gap:10px;">${avatar({ name: r.name, avatar_hue: r.avatar_hue }, 'sm')}<span style="font-weight:600;">${esc(r.name)}</span></div></td>
    <td>${esc(r.subj_name || '—')}</td><td style="color:var(--text-mute);">${esc(r.phone || '—')}</td>
    <td>${badge('在职', 'green')}</td>
    <td style="white-space:nowrap;"><button class="btn btn-ghost btn-sm" onclick="editTeacher(${r.id})"><i class="fas fa-pen"></i>编辑</button> <button class="btn btn-danger btn-sm" onclick="delTeacher(${r.id}, this)"><i class="fas fa-trash"></i>删除</button></td>
  </tr>`).join('');
  const data = rows.map((r) => ({ id: r.id, name: r.name, subject_id: r.subject_id || '', phone: r.phone || '' }));
  const body = pageHead('教师管理', '学校教师信息管理。', `<button class="btn btn-primary" onclick="openTeacherAdd()"><i class="fas fa-plus"></i>新增教师</button>`) + `
  ${card('教师列表', 'fa-chalkboard-user', `<div class="table-wrap"><table class="tbl"><thead><tr><th>姓名</th><th>学科</th><th>手机号</th><th>状态</th><th>操作</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  const extraJs = `<script>
window.__TEACHERS = ${JSON.stringify(data).replace(/</g, '\\u003c')};
window.openTeacherAdd = function(){ showModal('新增教师', '<div class="field"><label>姓名</label><input id="taName" placeholder="教师姓名"></div><div class="field"><label>学科</label><select id="taSubj">${subjOpts}</select></div><div style="text-align:right;"><button class="btn btn-primary" onclick="submitTeacherAdd(this)"><i class="fas fa-check"></i>保存</button></div>'); };
window.submitTeacherAdd = function(btn){ var name=document.getElementById('taName').value.trim(); if(!name){ toast('请填写姓名'); return; } btn.disabled=true; fetch('/api/teacher/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name,subject_id:parseInt(document.getElementById('taSubj').value,10)})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已新增教师 '+name); setTimeout(function(){location.reload();},600); } else { toast(d.error||'新增失败'); btn.disabled=false; } }); };
window.editTeacher = function(id){
  var t = (window.__TEACHERS || []).filter(function(x){ return x.id === id; })[0] || {};
  showModal('编辑教师', '<div class="field"><label>姓名</label><input id="etName" value="' + (t.name || '') + '"></div><div class="field"><label>学科</label><select id="etSubj">' + ${JSON.stringify(subjOpts)} + '</select></div><div class="field"><label>手机号</label><input id="etPhone" value="' + (t.phone || '') + '"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveTeacher(' + id + ', this)"><i class="fas fa-check"></i>保存</button></div>');
  var sel = document.getElementById('etSubj'); if (sel) sel.value = String(t.subject_id);
};
window.saveTeacher = function(id, btn){
  var name = document.getElementById('etName').value.trim(); if (!name) { toast('请填写姓名'); return; }
  btn.disabled = true;
  fetch('/api/teacher/update', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id, name:name, subject_id:document.getElementById('etSubj').value, phone:document.getElementById('etPhone').value.trim() }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已保存'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); btn.disabled = false; } });
};
window.delTeacher = function(id, btn){
  if (!confirm('确定删除该教师？')) return;
  btn.disabled = true;
  fetch('/api/teacher/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id:id }) })
    .then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '删除失败'); btn.disabled = false; } });
};
</script>`;
  return pageShell({ user, role: 'admin', title: '教师管理', active: 'teachers', body, extraJs });
}

// ---------- 数据导入 ----------
function adminImport(user) {
  const body = pageHead('数据导入', 'CSV 批量导入学生数据。') + `
  ${card('导入说明', 'fa-file-import', `<div style="line-height:1.9;color:var(--text-sub);font-size:0.88rem;">
    <div><i class="fas fa-circle-check" style="color:var(--green);margin-right:8px;"></i>支持 .csv 文件（UTF-8），首行表头：姓名,学号,班级</div>
    <div><i class="fas fa-circle-check" style="color:var(--green);margin-right:8px;"></i>学生导入：姓名、学号、班级（班级不存在会自动新建）</div>
    <div><i class="fas fa-circle-check" style="color:var(--green);margin-right:8px;"></i>已存在的学号会自动跳过，默认密码 123456</div>
    <div style="margin-top:8px;"><a href="data:text/csv;charset=utf-8,%E5%A7%93%E5%90%8D%2C%E5%AD%A6%E5%8F%B7%2C%E7%8F%AD%E7%BA%A7%0A%E5%BC%A0%E4%B8%89%2C20260001%2C%E4%B8%83%E5%B9%B4%E7%BA%A7(1)%E7%8F%AD" download="学生导入模板.csv" style="color:var(--primary);font-weight:600;">下载 CSV 模板</a></div>
  </div>`)}
  <div class="card" style="margin-top:16px;"><div style="border:2px dashed #c7d2fe;border-radius:14px;padding:40px;text-align:center;color:var(--text-sub);">
    <i class="fas fa-file-excel" style="font-size:2rem;color:#4f7cf7;display:block;margin-bottom:10px;"></i>
    <div style="font-weight:600;">选择 CSV 文件进行导入</div>
    <div id="importFileName" style="color:#98a2b6;font-size:0.8rem;margin-top:4px;"></div>
    <input type="file" id="importFile" accept=".csv" style="display:none;" onchange="document.getElementById('importFileName').textContent = this.files[0] ? this.files[0].name : ''; document.getElementById('importBtn').style.display='inline-flex';">
    <button class="btn btn-outline btn-sm" style="margin-top:14px;" onclick="document.getElementById('importFile').click()"><i class="fas fa-folder-open"></i>选择文件</button>
    <button class="btn btn-primary btn-sm" id="importBtn" style="margin-top:14px;display:none;" onclick="doImport(this)"><i class="fas fa-upload"></i>开始导入</button>
  </div></div>`;
  const extraJs = `<script>
window.doImport = function(btn){
  var f = document.getElementById('importFile');
  if (!f.files.length) { toast('请先选择文件'); return; }
  btn.disabled = true; btn.textContent = '导入中…';
  var fr = new FileReader();
  fr.onload = function(){
    var text = String(fr.result || '').replace(/^\\uFEFF/, '');
    var lines = text.split(/\\r?\\n/).filter(function(l){ return l.trim(); });
    var rows = [];
    for (var i = 0; i < lines.length; i++) {
      var c = lines[i].split(/,|，|\\t/).map(function(s){ return s.trim().replace(/^"|"$/g, ''); });
      if (i === 0 && (c[0].indexOf('姓名') >= 0 || c[0].toLowerCase() === 'name')) continue;
      if (!c[0]) continue;
      rows.push({ name: c[0], student_no: c[1] || '', class_name: c[2] || '' });
    }
    if (!rows.length) { toast('未解析到数据行（表头：姓名,学号,班级）'); btn.disabled = false; btn.textContent = '开始导入'; return; }
    fetch('/api/admin/import-students', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ rows: rows }) })
      .then(function(r){ return r.json(); })
      .then(function(d){
        if (d.success) { toast('导入完成：成功 ' + d.imported + ' 人，跳过 ' + d.skipped + ' 人'); setTimeout(function(){ location.reload(); }, 900); }
        else { toast(d.error || '导入失败'); btn.disabled = false; btn.textContent = '开始导入'; }
      }).catch(function(){ toast('网络错误'); btn.disabled = false; btn.textContent = '开始导入'; });
  };
  fr.readAsText(f.files[0], 'utf-8');
};
</script>`;
  return pageShell({ user, role: 'admin', title: '数据导入', active: 'import', body, extraJs });
}

// ---------- Banner 图设置（持久化） ----------
function adminBanners(user) {
  const db = getDB();
  const items = db.prepare('SELECT * FROM banners ORDER BY sort, id').all();
  const grid = items.length ? items.map((b, i) => `<div class="card" style="text-align:center;padding:20px;">
    <div style="width:100%;height:80px;border-radius:10px;background:linear-gradient(135deg,#4f7cf7,#7b6cf0);display:flex;align-items:center;justify-content:center;color:#fff;margin-bottom:10px;overflow:hidden;">${b.image ? `<img src="${esc(b.image)}" style="width:100%;height:100%;object-fit:cover;">` : `<i class="fas fa-image" style="font-size:1.4rem;"></i>`}</div>
    <div style="font-weight:700;">${esc(b.title)}</div><div style="color:var(--text-mute);font-size:0.76rem;margin-top:4px;">Banner ${i + 1}</div>
    <div style="margin-top:10px;display:flex;gap:6px;justify-content:center;">
      <button class="btn btn-ghost btn-sm" onclick="editBanner(${b.id})"><i class="fas fa-pen"></i>编辑</button>
      <button class="btn btn-ghost btn-sm" onclick="deleteBanner(${b.id})"><i class="fas fa-trash"></i>删除</button>
    </div>
  </div>`).join('') : emptyState('暂无 Banner，点击右上角「新增」添加');
  const body = pageHead('Banner 图设置', '管理工作台顶部 Banner 图。', `<button class="btn btn-primary" onclick="addBanner()"><i class="fas fa-plus"></i>新增</button>`) + `<div class="grid-3">${grid}</div>`;
  const extraJs = `<script>
window.__BANNERS = ${JSON.stringify(items.map((b) => ({ id: b.id, title: b.title, image: b.image || '' }))).replace(/</g, '\\u003c')};
window.addBanner = function(){
  showModal('新增 Banner', '<div class="field"><label>Banner 标题</label><input id="bnTitle" placeholder="如 新学期宣传"></div><div class="field"><label>图片地址（可选）</label><input id="bnImage" placeholder="/images/features/1.jpg"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveBanner(0)"><i class="fas fa-check"></i>保存</button></div>');
};
window.editBanner = function(id){
  var b = (window.__BANNERS || []).filter(function(x){ return x.id === id; })[0] || {};
  showModal('编辑 Banner', '<div class="field"><label>Banner 标题</label><input id="bnTitle" value="' + (b.title || '').replace(/"/g, '&quot;') + '"></div><div class="field"><label>图片地址（可选）</label><input id="bnImage" value="' + (b.image || '').replace(/"/g, '&quot;') + '"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveBanner(' + id + ')"><i class="fas fa-check"></i>保存</button></div>');
};
window.saveBanner = function(id){
  var t = document.getElementById('bnTitle').value.trim();
  if (!t) { toast('请填写标题'); return; }
  fetch('/api/admin/banner/save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id, title: t, image: document.getElementById('bnImage').value.trim() }) })
    .then(function(r){ return r.json(); })
    .then(function(d){ if (d.success) { toast('已保存'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); } });
};
window.deleteBanner = function(id){
  if (!confirm('确定删除该 Banner？')) return;
  fetch('/api/admin/banner/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id }) })
    .then(function(r){ return r.json(); })
    .then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 400); } });
};
</script>`;
  return pageShell({ user, role: 'admin', title: 'Banner 图设置', active: 'workbench_banners', body, extraJs });
}

// ---------- 费用管理 ----------
function adminFinance(user) {
  const { getDashboardStats } = require('../admin_stats');
  const f = getDashboardStats().finance;
  const body = pageHead('费用管理', '学校套餐与费用使用情况（按批改次数计费）。') + `
  <div class="kpi-grid">
    ${kpiCard({ label: '套餐余额', value: f.balance, unit: '元', icon: 'fa-wallet', bg: '#4f7cf7' })}
    ${kpiCard({ label: '本月消耗', value: f.monthUsed, unit: '元', icon: 'fa-chart-line', bg: '#f08a3c' })}
    ${kpiCard({ label: '累计计费次数', value: f.billable, unit: '次', icon: 'fa-file-signature', bg: '#2fa978' })}
    ${kpiCard({ label: '套餐总额', value: f.totalPlan, unit: '元', icon: 'fa-box', bg: '#8b5cf6' })}
  </div>
  ${card('套餐信息', 'fa-box', `<div style="line-height:1.9;font-size:0.9rem;color:var(--text-sub);">
    <div>当前套餐总额：<b>¥${f.totalPlan}</b>；计费单价：<b>¥${f.unit}/次</b>；已用 <b>¥${f.used}</b>，余额 <b>¥${f.balance}</b>。</div>
    <div>计费口径：已批改作业份数 + AI 作业分析次数（批改 ${f.billable} 次）。</div>
  </div>`)}`;
  return pageShell({ user, role: 'admin', title: '费用管理', active: 'finance', body });
}

// ---------- 消息通知 ----------
function adminNotifications(user) {
  const body = pageHead('消息通知', '系统消息与通知。') + `
  ${card('通知列表', 'fa-bell', `<div class="empty"><i class="fas fa-bell-slash"></i><div>暂无未读通知</div></div>`)}`;
  return pageShell({ user, role: 'admin', title: '消息通知', active: 'notifications', body });
}

// ---------- 个人中心 ----------
function adminProfile(user) {
  const body = pageHead('个人中心', '管理员账号信息。') + `
  ${card('账号信息', 'fa-user', `<div style="display:flex;align-items:center;gap:16px;">
    ${avatar({ name: user.name, avatar_hue: user.avatar_hue }, 'lg')}
    <div><div style="font-weight:800;font-size:1.15rem;">${esc(user.name)}</div><div style="color:var(--text-sub);font-size:0.86rem;">学校管理员 · UID ${esc(user.uid)}</div></div>
  </div><div class="field" style="margin-top:16px;"><label>手机号</label><div>${esc(user.phone || '—')}</div></div>`)}`;
  return pageShell({ user, role: 'admin', title: '个人中心', active: 'profile', body });
}

// ---------- 学科管理 ----------
function adminSubjects(user) {
  const db = getDB();
  const rows = db.prepare('SELECT * FROM subjects ORDER BY id').all();
  const trs = rows.map((r) => `<tr>
    <td><span style="display:inline-flex;align-items:center;gap:8px;"><span style="width:12px;height:12px;border-radius:50%;background:${esc(r.color || '#6e6e73')};"></span>${esc(r.name)}</span></td>
    <td>${esc(r.color || '—')}</td>
    <td><button class="btn btn-danger btn-sm" onclick="delSubject(${r.id}, this)"><i class="fas fa-trash"></i>删除</button></td>
  </tr>`).join('');
  const body = pageHead('学科管理', '管理系统支持的学科。', `<button class="btn btn-primary" onclick="addSubject()"><i class="fas fa-plus"></i>新增学科</button>`) + `
  ${card('学科列表', 'fa-book', `<div class="table-wrap"><table class="tbl"><thead><tr><th>学科</th><th>色值</th><th>操作</th></tr></thead><tbody>${trs}</tbody></table></div>`)}`;
  const extraJs = `<script>
window.addSubject = function(){ showModal('新增学科', '<div class="field"><label>学科名称</label><input id="subjName" placeholder="如 生物"></div><div class="field"><label>色值（可选）</label><input id="subjColor" placeholder="#6e6e73"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveSubject(this)"><i class="fas fa-check"></i>保存</button></div>'); };
window.saveSubject = function(btn){ var n=document.getElementById('subjName').value.trim(); if(!n){ toast('请填写学科名称'); return; } btn.disabled=true; fetch('/api/subject/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n,color:document.getElementById('subjColor').value.trim()})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已新增学科 '+n); setTimeout(function(){location.reload();},600); } else { toast(d.error||'新增失败'); btn.disabled=false; } }); };
window.delSubject = function(id, btn){ if(!confirm('确定删除该学科？')) return; btn.disabled=true; fetch('/api/subject/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:id})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已删除'); setTimeout(function(){location.reload();},600); } else { toast(d.error||'删除失败'); btn.disabled=false; } }); };
</script>`;
  return pageShell({ user, role: 'admin', title: '学科管理', active: 'subjects', body, extraJs });
}

// ---------- 学校管理 ----------
function adminSchool(user) {
  const db = getDB();
  const school = db.prepare('SELECT * FROM schools WHERE id = ?').get(user.school_id || 1);
  const classes = db.prepare('SELECT COUNT(*) c FROM classes WHERE school_id = ?').get(user.school_id || 1).c;
  const teachers = db.prepare("SELECT COUNT(*) c FROM users WHERE role='teacher'").get().c;
  const students = db.prepare("SELECT COUNT(*) c FROM users WHERE role='student'").get().c;
  const body = pageHead('学校管理', '学校基本信息与配置。') + `
  <div class="kpi-grid">
    ${kpiCard({ label: '班级数', value: classes, unit: '个', icon: 'fa-school', bg: '#1d1d1f' })}
    ${kpiCard({ label: '教师数', value: teachers, unit: '人', icon: 'fa-chalkboard-user', bg: '#3a3a3c' })}
    ${kpiCard({ label: '学生数', value: students, unit: '人', icon: 'fa-user-graduate', bg: '#6e6e73' })}
  </div>
  <div class="card">
    <div class="card-title"><i class="fas fa-building"></i>学校信息</div>
    <div class="grid-2">
      <div class="field"><label>学校名称</label><input id="schName" value="${esc(school ? school.name : '')}"></div>
      <div class="field"><label>学校代码</label><input id="schCode" value="${esc(school ? (school.code || '') : '')}"></div>
    </div>
    <button class="btn btn-primary" onclick="saveSchool()"><i class="fas fa-floppy-disk"></i>保存修改</button>
  </div>`;
  const extraJs = `<script>
window.saveSchool = function(){ var n=document.getElementById('schName').value.trim(); if(!n){ toast('请填写学校名称'); return; } fetch('/api/school/update',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:n,code:document.getElementById('schCode').value.trim()})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('学校信息已保存'); setTimeout(function(){location.reload();},600); } else { toast(d.error||'保存失败'); } }); };
</script>`;
  return pageShell({ user, role: 'admin', title: '学校管理', active: 'school', body, extraJs });
}

// ---------- 系统设置 ----------
function adminSettings(user) {
  const db = getDB();
  const get = (k, d) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? r.value : d; };
  const term = get('term', ''), allowRegister = get('allow_register', '1'), notice = get('notice', '');
  const body = pageHead('系统设置', '系统级配置参数。') + `
  <div class="card">
    <div class="card-title"><i class="fas fa-gear"></i>基础设置</div>
    <div class="field"><label>当前学期</label><input id="setTerm" value="${esc(term)}" placeholder="如 2026 学年第二学期"></div>
    <div class="field"><label>系统公告</label><textarea id="setNotice" rows="3" placeholder="首页顶部公告">${esc(notice)}</textarea></div>
    <div class="field"><label style="display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer;"><input type="checkbox" id="setRegister" ${allowRegister === '1' ? 'checked' : ''}> 开放新用户注册</label></div>
    <button class="btn btn-primary" onclick="saveSettings()"><i class="fas fa-floppy-disk"></i>保存设置</button>
  </div>
  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-shield-alt"></i>数据与安全</div>
    <div style="line-height:1.9;color:var(--text-sub);font-size:0.88rem;">
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>全链路 HTTPS 加密传输</div>
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>数据加密存储，权限收敛到本人</div>
      <div><i class="fas fa-check" style="color:var(--green);margin-right:8px;"></i>操作日志留痕</div>
    </div>
  </div>`;
  const extraJs = `<script>
window.saveSettings = function(){ fetch('/api/settings/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({term:document.getElementById('setTerm').value.trim(),notice:document.getElementById('setNotice').value.trim(),allow_register:document.getElementById('setRegister').checked?'1':'0'})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('设置已保存'); } else { toast('保存失败'); } }); };
</script>`;
  return pageShell({ user, role: 'admin', title: '系统设置', active: 'settings', body, extraJs });
}

// ---------- AI API 设置（API Token / 连通性 / 实时余额） ----------
function adminAiSettings(user) {
  const ds = require('../deepseek');
  const cfg = ds.getConfig();
  const masked = ds.maskKey(cfg.apiKey);
  const modelOpts = ['deepseek-flash', 'deepseek-v4-pro'];
  if (!modelOpts.includes(cfg.model)) modelOpts.push(cfg.model);

  const body = pageHead('AI API 设置', '管理 DeepSeek 视觉大模型的 API Token、模型与连通性，实时查看可用余额。') + `
  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-robot"></i>当前 AI 配置</div>
      <div style="display:flex;gap:28px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
        <div><div style="font-size:0.74rem;color:var(--text-mute);">API 状态</div><div id="aiCfgStatus" style="font-weight:700;margin-top:4px;">${cfg.apiKey ? badge('已配置', 'green') : badge('未配置', 'red')}</div></div>
        <div><div style="font-size:0.74rem;color:var(--text-mute);">模型</div><div id="aiCfgModel" style="font-weight:700;margin-top:4px;">${esc(cfg.model)}</div></div>
        <div><div style="font-size:0.74rem;color:var(--text-mute);">API Key</div><div id="aiCfgKey" style="font-weight:700;margin-top:4px;font-family:monospace;">${esc(masked || '—')}</div></div>
      </div>
      <div style="font-size:0.82rem;color:var(--text-sub);">Base URL：<span id="aiCfgBase">${esc(cfg.baseUrl)}</span></div>
      <div style="margin-top:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <button class="btn btn-primary btn-sm" onclick="aiTest()"><i class="fas fa-plug"></i>测试连通性</button>
        <span id="aiTestResult" style="font-size:0.84rem;color:var(--text-sub);">尚未测试</span>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><i class="fas fa-wallet"></i>API 可用余额
        <button class="btn btn-ghost btn-sm" style="margin-left:auto;" onclick="aiLoadBalance()"><i class="fas fa-rotate"></i>刷新余额</button>
      </div>
      <div id="aiBalanceBox" style="min-height:66px;display:flex;align-items:center;color:var(--text-mute);font-size:0.86rem;">点击「刷新余额」查询</div>
      <div id="aiBalanceTime" style="font-size:0.76rem;color:var(--text-mute);margin-top:8px;"></div>
    </div>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-key"></i>修改 API 配置</div>
    <div class="grid-2">
      <div class="field"><label>API Token（DeepSeek API Key）</label>
        <input type="password" id="aiKeyInput" placeholder="留空表示不修改；当前：${esc(masked || '未配置')}" autocomplete="off">
      </div>
      <div class="field"><label>模型</label>
        <select id="aiModel">${modelOpts.map((m) => `<option value="${esc(m)}" ${m === cfg.model ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
      </div>
      <div class="field"><label>Base URL</label><input type="text" id="aiBase" value="${esc(cfg.baseUrl)}"></div>
      <div class="field"><label>&nbsp;</label>
        <button class="btn btn-primary" onclick="aiSave()"><i class="fas fa-floppy-disk"></i>保存并测试</button>
      </div>
    </div>
    <div id="aiSaveResult" style="font-size:0.86rem;margin-top:8px;"></div>
    <div style="margin-top:10px;padding:10px 12px;background:#f8fbff;border:1px solid #dbeafe;border-radius:10px;font-size:0.8rem;color:#475569;line-height:1.7;">
      <i class="fas fa-shield-halved" style="color:#2563eb;"></i> API Key 仅保存在服务器本地 <code>data/ai-config.json</code>（已加入 .gitignore，不会提交到仓库），页面只显示脱敏后的 Key。保存后立即生效，无需重启服务。
    </div>
  </div>`;

  const extraJs = `<script>
(function(){
  function escHtml(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }

  window.aiLoadBalance = function(){
    var box = document.getElementById('aiBalanceBox');
    box.innerHTML = '<span style="color:var(--text-mute);">查询中…</span>';
    fetch('/api/admin/ai-settings/balance', { method:'POST', headers:{'Content-Type':'application/json'}, body:'{}' })
      .then(function(r){ return r.json(); }).then(function(d){
        var b = d.balance || {};
        if (!b.ok) { box.innerHTML = '<span style="color:#dc2626;font-size:0.86rem;"><i class="fas fa-xmark"></i> ' + escHtml(b.error || '查询失败') + '</span>'; return; }
        var infos = b.balance_infos || [];
        var html = '';
        if (infos.length) {
          infos.forEach(function(x){
            html += '<div style="width:100%;"><div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;">' +
              '<span style="font-size:2rem;font-weight:800;color:#2563eb;">' + escHtml(x.total_balance) + '</span>' +
              '<span style="font-size:0.86rem;color:var(--text-sub);">' + escHtml(x.currency) + '</span>' +
              '<span class="badge ' + (b.is_available ? 'badge-green' : 'badge-red') + '">' + (b.is_available ? '可用' : '不可用') + '</span></div>' +
              '<div style="font-size:0.78rem;color:var(--text-mute);margin-top:4px;">充值余额 ' + escHtml(x.topped_up_balance) + ' · 赠送余额 ' + escHtml(x.granted_balance) + '</div></div>';
          });
        } else html = '<span style="color:var(--text-sub);">暂无余额信息</span>';
        box.innerHTML = html;
        document.getElementById('aiBalanceTime').textContent = '更新时间 ' + new Date().toLocaleTimeString() + '（每 30 秒自动刷新）';
      }).catch(function(){ box.innerHTML = '<span style="color:#dc2626;">网络错误</span>'; });
  };

  window.aiTest = function(){
    var el = document.getElementById('aiTestResult');
    el.textContent = '测试中…'; el.style.color = 'var(--text-sub)';
    fetch('/api/admin/ai-settings/test', { method:'POST', headers:{'Content-Type':'application/json'}, body:'{}' })
      .then(function(r){ return r.json(); }).then(function(d){
        var t = d.test || {};
        if (t.ok) { el.innerHTML = '<span style="color:#059669;"><i class="fas fa-circle-check"></i> 连通成功 · ' + escHtml(t.model) + ' · ' + t.ms + 'ms</span>'; }
        else { el.innerHTML = '<span style="color:#dc2626;"><i class="fas fa-xmark"></i> 连通失败：' + escHtml(t.error || '未知错误') + '</span>'; }
      }).catch(function(){ el.textContent = '网络错误'; });
  };

  window.aiSave = function(){
    var key = document.getElementById('aiKeyInput').value.trim();
    var model = document.getElementById('aiModel').value;
    var base = document.getElementById('aiBase').value.trim();
    var el = document.getElementById('aiSaveResult');
    el.textContent = '保存并测试中…'; el.style.color = 'var(--text-sub)';
    fetch('/api/admin/ai-settings/save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ api_key: key, model: model, base_url: base }) })
      .then(function(r){ return r.json(); }).then(function(d){
        if (!d.success) { el.textContent = '保存失败：' + (d.error || ''); el.style.color = '#dc2626'; return; }
        document.getElementById('aiKeyInput').value = '';
        document.getElementById('aiCfgKey').textContent = d.key_masked || '—';
        document.getElementById('aiCfgModel').textContent = d.model || '';
        document.getElementById('aiCfgBase').textContent = d.base_url || '';
        document.getElementById('aiCfgStatus').innerHTML = d.configured ? '<span class="badge badge-green">已配置</span>' : '<span class="badge badge-red">未配置</span>';
        var t = d.test || {};
        el.innerHTML = t.ok
          ? '<span style="color:#059669;"><i class="fas fa-circle-check"></i> 已保存，连通成功 · ' + escHtml(t.model) + ' · ' + t.ms + 'ms</span>'
          : '<span style="color:#b45309;"><i class="fas fa-triangle-exclamation"></i> 已保存，但连通测试失败：' + escHtml(t.error || '') + '</span>';
        aiLoadBalance();
      }).catch(function(){ el.textContent = '网络错误'; el.style.color = '#dc2626'; });
  };

  aiLoadBalance();
  setInterval(aiLoadBalance, 30000);
})();
</script>`;

  return pageShell({ user, role: 'admin', title: 'AI API 设置', active: 'ai_settings', body, extraJs });
}

function renderPage(user, pathname) {
  switch (pathname) {
    case '/school_admin/dashboard': return adminDashboard(user);
    case '/school_admin/students': return adminStudents(user);
    case '/school_admin/classes': return adminClasses(user);
    case '/school_admin/teachers': return adminTeachers(user);
    case '/school_admin/import': return adminImport(user);
    case '/school_admin/workbench_banners': return adminBanners(user);
    case '/school_admin/finance': return adminFinance(user);
    case '/school_admin/notifications': return adminNotifications(user);
    case '/school_admin/profile': return adminProfile(user);
    case '/school_admin/subjects': return adminSubjects(user);
    case '/school_admin/school': return adminSchool(user);
    case '/school_admin/settings': return adminSettings(user);
    case '/school_admin/ai_settings': return adminAiSettings(user);
    default: return null;
  }
}

module.exports = {
  adminDashboard, adminStudents, adminClasses, adminTeachers, adminImport,
  adminBanners, adminFinance, adminNotifications, adminProfile,
  adminSubjects, adminSchool, adminSettings, adminAiSettings, renderPage,
};
