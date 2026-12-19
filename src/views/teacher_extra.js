'use strict';
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, chips, pbar, emptyState, avatar } = require('../render');
const { escapeHtml, fmtDate, timeAgo, todayStr } = require('../util');

// 晨读静态单词库
const WORDS = [
  { w: 'apple', m: '苹果', e: 'I like apples.' },
  { w: 'teacher', m: '老师', e: 'My teacher is kind.' },
  { w: 'school', m: '学校', e: 'We go to school every day.' },
  { w: 'student', m: '学生', e: 'He is a good student.' },
];

// 状态 / 类型映射
const TASK_STATUS = { pending: ['待批改', 'amber'], grading: ['批改中', 'blue'], done: ['已完成', 'green'], closed: ['已关闭', 'gray'] };
const TASK_TYPE = { ai: ['AI批改', 'indigo'], essay: ['作文', 'amber'], manual: ['手动导入', 'blue'] };
const HW_STATUS = { published: ['已发布', 'green'], draft: ['草稿', 'gray'], closed: ['已截止', 'gray'] };
const SUB_STATUS = { graded: ['已批改', 'green'], pending: ['待批改', 'amber'] };

// ---------- 任务中心 ----------
function teacherTasks(user) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT t.*, s.name AS subj_name, c.name AS class_name
    FROM tasks t
    LEFT JOIN subjects s ON s.id = t.subject_id
    LEFT JOIN classes c ON c.id = t.class_id
    WHERE t.teacher_id = ?
    ORDER BY t.created_at DESC`).all(user.id);

  const filterChips = [
    { key: 'all', label: '全部' },
    { key: 'pending', label: '待批改' },
    { key: 'grading', label: '批改中' },
    { key: 'done', label: '已完成' },
    { key: 'closed', label: '已关闭' },
  ];

  const trs = rows.length ? rows.map((t) => {
    const [sLabel, sColor] = TASK_STATUS[t.status] || [t.status, 'gray'];
    const [tyLabel, tyColor] = TASK_TYPE[t.type] || [t.type || 'ai', 'gray'];
    const pct = t.total ? Math.round(t.graded / t.total * 100) : 0;
    const pColor = t.status === 'done' ? 'green' : (t.status === 'pending' ? 'warn' : '');
    const actions = [];
    if (t.status === 'pending' || t.status === 'grading') {
      actions.push(`<a class="btn btn-ghost btn-sm" href="/teacher/scan"><i class="fas fa-camera"></i>扫描上传</a>`);
      actions.push(`<button class="btn btn-ghost btn-sm" onclick="completeTask(${t.id}, this)"><i class="fas fa-check"></i>完成任务</button>`);
    }
    actions.push(`<a class="btn btn-ghost btn-sm" href="/teacher/scan/class"><i class="fas fa-eye"></i>查看结果</a>`);
    actions.push(`<button class="btn btn-danger btn-sm" onclick="deleteTask(${t.id}, this)"><i class="fas fa-trash"></i>删除</button>`);
    return `<tr data-status="${escapeHtml(t.status)}">
      <td><div style="font-weight:600;">${escapeHtml(t.title)}</div><div style="color:var(--text-mute);font-size:0.76rem;">${escapeHtml(fmtDate(t.created_at).slice(0, 10))}</div></td>
      <td>${escapeHtml(t.subj_name || '—')}</td>
      <td>${escapeHtml(t.class_name || '—')}</td>
      <td>${badge(tyLabel, tyColor)}</td>
      <td>${badge(sLabel, sColor)}</td>
      <td style="min-width:130px;">${pbar(pct, pColor)}<div style="font-size:0.72rem;color:var(--text-mute);margin-top:4px;">${t.graded}/${t.total} 份</div></td>
      <td><div style="display:flex;gap:6px;flex-wrap:wrap;">${actions.join('')}</div></td>
    </tr>`;
  }).join('') : `<tr><td colspan="7">${emptyState('暂无批改任务')}</td></tr>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">任务中心</div>
      <div class="ph-desc">管理您的批改任务与扫描作业。</div>
    </div>
    <a class="btn btn-primary" id="newTaskBtn" href="javascript:void(0)"><i class="fas fa-plus"></i>新建批改任务</a>
  </div>
  <div class="card hidden" id="newTaskPanel" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-plus"></i>新建批改任务</div>
    <div class="grid-2">
      <div class="field"><label>任务名称</label><input type="text" id="taskTitle" placeholder="如：第七单元数学测验"></div>
      <div class="field"><label>任务类型</label><select id="taskType"><option value="ai">AI批改</option><option value="manual">手动导入</option><option value="essay">作文</option></select></div>
      <div class="field"><label>科目</label><select id="taskSubject">${db.prepare('SELECT id,name FROM subjects ORDER BY id').all().map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('')}</select></div>
      <div class="field"><label>班级</label><select id="taskClass">${db.prepare('SELECT id,name FROM classes WHERE school_id = ? ORDER BY id').all(user.school_id || 1).map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
    </div>
    <button class="btn btn-primary" id="taskSubmit"><i class="fas fa-paper-plane"></i>创建任务</button>
  </div>
  <div class="card">
    <div class="card-title"><i class="fas fa-filter"></i>任务筛选</div>
    ${chips(filterChips, 'all')}
    <div class="table-wrap" style="margin-top:16px;"><table class="tbl">
      <thead><tr><th>任务名称</th><th>科目</th><th>班级</th><th>类型</th><th>状态</th><th>进度</th><th>操作</th></tr></thead>
      <tbody id="taskRows">${trs}</tbody>
    </table></div>
  </div>`;

  const extraJs = `<script>
window.completeTask = function(id, btn){ btn.disabled = true; fetch('/api/task/complete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({id:id}) }).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('任务已完成'); setTimeout(function(){location.reload();},600); } else { toast(d.error||'操作失败'); btn.disabled=false; } }); };
window.deleteTask = function(id, btn){ if(!confirm('确定删除该任务吗？')) return; btn.disabled = true; fetch('/api/task/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({id:id}) }).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已删除'); setTimeout(function(){location.reload();},600); } else { toast(d.error||'操作失败'); btn.disabled=false; } }); };
(function(){
  var rows = Array.prototype.slice.call(document.querySelectorAll('#taskRows tr[data-status]'));
  var chips = document.querySelectorAll('.chips .chip[data-chip]');
  function apply(key){
    rows.forEach(function(r){ r.style.display = (key === 'all' || r.getAttribute('data-status') === key) ? '' : 'none'; });
  }
  chips.forEach(function(c){ c.addEventListener('click', function(){ apply(c.getAttribute('data-chip')); }); });

  var open = document.getElementById('newTaskBtn');
  var panel = document.getElementById('newTaskPanel');
  if (open && panel) open.addEventListener('click', function(){ panel.classList.toggle('hidden'); });
  var submit = document.getElementById('taskSubmit');
  if (submit) submit.addEventListener('click', function(){
    var title = document.getElementById('taskTitle').value.trim();
    if (!title) { toast('请填写任务名称'); return; }
    submit.disabled = true; submit.textContent = '创建中…';
    fetch('/api/task/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title,
        type: document.getElementById('taskType').value,
        subject_id: document.getElementById('taskSubject').value,
        class_id: document.getElementById('taskClass').value,
      }),
    }).then(function(r){ return r.json(); }).then(function(d){
      if (d.success) location.reload();
      else { toast(d.error || '创建失败'); submit.disabled = false; submit.textContent = '创建任务'; }
    }).catch(function(){ toast('网络错误'); submit.disabled = false; submit.textContent = '创建任务'; });
  });
})();
</script>`;

  return pageShell({ user, role: 'teacher', title: '任务中心', active: 'tasks', body, extraCss: '<style>.hidden{display:none!important;}</style>', extraJs });
}

// ---------- 在线作业 ----------
function teacherHomework(user, dateSel) {
  const db = getDB();
  const today = todayStr();
  const isAll = dateSel === 'all';
  const sel = dateSel || today;
  const rows = db.prepare(`
    SELECT h.*, s.name AS subj_name, c.name AS class_name
    FROM homework h
    LEFT JOIN subjects s ON s.id = h.subject_id
    LEFT JOIN classes c ON c.id = h.class_id
    WHERE h.teacher_id = ?${isAll ? '' : ' AND substr(h.created_at, 1, 10) = ?'}
    ORDER BY h.created_at DESC`).all(...(isAll ? [user.id] : [user.id, sel]));
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY id').all();
  const classes = db.prepare('SELECT * FROM classes WHERE school_id = ? ORDER BY id').all(user.school_id || 1);

  const trs = rows.length ? rows.map((h) => {
    const [sLabel, sColor] = HW_STATUS[h.status] || [h.status, 'gray'];
    return `<tr>
      <td><div style="font-weight:600;">${escapeHtml(h.title)}</div><div style="color:var(--text-mute);font-size:0.76rem;">${h.kind ? escapeHtml(h.kind) + ' · ' : ''}${escapeHtml(h.type === 'photo' ? '拍照上传' : '在线作答')}</div></td>
      <td>${escapeHtml(h.subj_name || '—')}</td>
      <td>${escapeHtml(h.class_name || '—')}</td>
      <td>${escapeHtml(fmtDate(h.deadline))}</td>
      <td>${badge(sLabel, sColor)}</td>
      <td><a class="btn btn-ghost btn-sm" href="/teacher/homework/detail?id=${h.id}"><i class="fas fa-eye"></i>查看</a></td>
    </tr>`;
  }).join('') : `<tr><td colspan="6">${emptyState('暂无已发布作业')}</td></tr>`;

  const subjOpts = subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  const classOpts = classes.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  const form = `
  <div class="card hidden" id="createPanel" style="margin-top:16px;">
    <div class="hw-cr-head">
      <div class="ic"><i class="fas fa-pen-to-square"></i></div>
      <div>
        <div class="t">创建作业</div>
        <div class="s">填写作业信息并设置题目，发布后学生端 / 家长端即可看到</div>
      </div>
    </div>

    <div class="hw-upload-grid">
      <label class="hw-upload">
        <span class="ico"><i class="fas fa-wand-magic-sparkles"></i></span>
        <span style="flex:1;min-width:0;">
          <span class="tt">AI 识别试卷 / 练习题</span><span class="hw-tag">可选</span>
          <span class="dd">上传试卷或练习题照片，DeepSeek 自动识别作业类型 / 题目 / 答案 / 解析并填入下方表单。</span>
          <span class="go"><i class="fas fa-cloud-arrow-up"></i>选择图片</span>
          <span class="st" id="hwAiStatus"></span>
        </span>
        <input type="file" id="hwAiFile" accept="image/*">
      </label>
      <label class="hw-upload ans">
        <span class="ico"><i class="fas fa-check-double"></i></span>
        <span style="flex:1;min-width:0;">
          <span class="tt">上传标准答案</span><span class="hw-tag">AI 记录参考</span>
          <span class="dd">上传教师用书答案 / 手写标准答案照片，AI 回填每题「正确答案」与解析，批改家长上传的学生作业时作参考。</span>
          <span class="go"><i class="fas fa-cloud-arrow-up"></i>选择图片</span>
          <span class="st" id="hwAnsStatus"></span>
        </span>
        <input type="file" id="hwAnsFile" accept="image/*">
      </label>
    </div>
    <div id="hwAiResult" style="margin-bottom:14px;display:none;"></div>
    <input type="hidden" id="hwPaperImage" value="">
    <input type="hidden" id="hwAnsImage" value="">

    <div class="grid-2">
      <div class="field"><label>作业标题<span class="hw-req">*</span></label><input type="text" id="hwTitle" placeholder="如：Unit 3 词汇巩固练习"></div>
      <div class="field"><label>截止时间<span class="hw-req">*</span></label><input type="datetime-local" id="hwDeadline"></div>
      <div class="field"><label>学科<span class="hw-req">*</span></label><select id="hwSubject">${subjOpts}</select></div>
      <div class="field"><label>班级<span class="hw-req">*</span></label><select id="hwClass">${classOpts}</select></div>
      <div class="field"><label>满分</label><input type="number" id="hwScore" value="100" min="1"></div>
      <div class="field"><label>预计用时</label><input type="text" id="hwDuration" placeholder="如：30 分钟"></div>
      <div class="field"><label>作业类型</label><input type="text" id="hwKind" list="hwKindList" placeholder="如：口算练习 / 单元测试"><datalist id="hwKindList"><option value="日常作业"><option value="口算练习"><option value="单元测试"><option value="期中考试"><option value="期末考试"><option value="假期作业"><option value="作文"><option value="实践作业"></datalist></div>
    </div>
    <div class="field"><label>提交方式<span class="hw-req">*</span></label>
      <div class="hw-mode">
        <label><input type="radio" name="hwMode" value="online" checked><span class="hw-rdot"></span><span class="md"><span>在线作答</span><span class="mdc">学生在系统内逐题作答，自动批改</span></span></label>
        <label><input type="radio" name="hwMode" value="photo"><span class="hw-rdot"></span><span class="md"><span>图片作业（家长拍照上传）</span><span class="mdc">家长拍照提交，AI 按标准答案逐题批改</span></span></label>
      </div>
    </div>
    <div class="field"><label>题目设置<span class="hw-req">*</span> <span style="font-weight:400;color:var(--text-mute);font-size:0.76rem;">可编辑：题型 / 题干 / 答案 / 分值 / 选项 / 解析</span></label>
      <div id="qList" style="display:flex;flex-direction:column;gap:10px;"></div>
      <button type="button" class="btn btn-ghost btn-sm hw-addq" id="addQ" style="margin-top:10px;"><i class="fas fa-plus"></i>添加题目</button>
      <div style="font-size:0.76rem;color:var(--text-mute);margin-top:6px;">选择题/判断题的「正确答案」填写选项字母或「正确/错误」；选项用逗号分隔，如 <code>A. 1,B. 2,C. 3</code>。</div>
    </div>
    <div class="hw-cr-actions">
      <button type="button" class="btn btn-ghost" id="hwCancel">取消</button>
      <button type="button" class="btn btn-primary" id="hwSubmit"><i class="fas fa-paper-plane"></i>发布作业</button>
    </div>
  </div>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">在线作业</div>
      <div class="ph-desc">发布并管理班级在线作业。</div>
    </div>
    <button class="btn btn-primary" id="toggleCreate"><i class="fas fa-plus"></i>发布在线作业</button>
  </div>
  <div class="card" style="padding:12px 16px;margin-bottom:12px;">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span style="font-weight:600;font-size:0.88rem;"><i class="fas fa-calendar-day" style="color:#2563eb;"></i> 作业日期</span>
      <input type="date" class="hw-date-input" value="${escapeHtml(isAll ? today : sel)}" onchange="location.href='/teacher/homework?date='+this.value">
      <a class="btn btn-ghost btn-sm" href="/teacher/homework?date=${today}" style="${!isAll && sel === today ? 'border-color:#2563eb;color:#2563eb;' : ''}">今天</a>
      <a class="btn btn-ghost btn-sm" href="/teacher/homework?date=all" style="${isAll ? 'border-color:#2563eb;color:#2563eb;' : ''}">全部历史</a>
      <span style="color:var(--text-mute);font-size:0.8rem;">当前显示：${isAll ? '全部历史作业' : (sel === today ? '今天的作业' : sel + ' 的作业')}（共 ${rows.length} 份）</span>
    </div>
  </div>
  <div class="card">
    <div class="card-title"><i class="fas fa-list"></i>作业列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>标题</th><th>科目</th><th>班级</th><th>截止时间</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>
  </div>
  ${form}`;

  const extraCss = `<style>
  .hidden{display:none!important;}
  .hw-cr-head{display:flex;align-items:center;gap:12px;margin-bottom:16px;}
  .hw-cr-head .ic{width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#4f7cf7,#667eea);color:#fff;display:flex;align-items:center;justify-content:center;font-size:1rem;box-shadow:0 10px 20px -10px rgba(79,124,247,.6);flex:none;}
  .hw-cr-head .t{font-weight:800;font-size:1.05rem;color:var(--text-dark,#1e293b);}
  .hw-cr-head .s{font-size:0.78rem;color:var(--text-mute);margin-top:2px;}
  .hw-upload-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px;}
  @media(max-width:860px){.hw-upload-grid{grid-template-columns:1fr;}}
  .hw-upload{position:relative;display:flex;gap:12px;align-items:flex-start;padding:14px 16px;border:1.5px dashed #cbd5e1;border-radius:14px;background:#f8fafc;cursor:pointer;transition:all .2s;margin:0;}
  .hw-upload:hover{border-color:var(--primary,#4f7cf7);background:#f3f7ff;box-shadow:0 12px 26px -20px rgba(79,124,247,.65);}
  .hw-upload input[type=file]{display:none;}
  .hw-upload .ico{width:40px;height:40px;flex:none;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:1rem;background:#dbeafe;color:#2563eb;}
  .hw-upload.ans .ico{background:#fef3c7;color:#b45309;}
  .hw-upload .tt{font-weight:700;font-size:0.88rem;color:#1e293b;}
  .hw-upload .hw-tag{font-size:0.68rem;font-weight:600;color:#2563eb;background:#e0ecff;border-radius:999px;padding:2px 8px;margin-left:6px;vertical-align:1px;}
  .hw-upload.ans .hw-tag{color:#b45309;background:#fef3c7;}
  .hw-upload .dd{display:block;font-size:0.76rem;color:var(--text-mute);line-height:1.6;margin-top:4px;}
  .hw-upload .go{display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:0.8rem;font-weight:700;color:var(--primary,#4f7cf7);}
  .hw-upload.ans .go{color:#b45309;}
  .hw-upload .st{display:block;font-size:0.78rem;color:var(--text-sub);margin-top:5px;}
  .hw-upload.has-file{border-style:solid;border-color:#c7d2fe;background:#f5f8ff;}
  .hw-req{color:#ef4444;margin-left:3px;}
  .hw-mode{display:flex;gap:12px;flex-wrap:wrap;}
  .hw-mode label{flex:1;min-width:190px;display:flex;align-items:center;gap:10px;padding:12px 14px;border:1.5px solid #e2e8f0;border-radius:12px;background:#f8fafc;cursor:pointer;margin:0;font-weight:600;font-size:0.86rem;color:var(--text-medium,#475569);transition:all .2s;}
  .hw-mode label:hover{border-color:#c7d2fe;}
  .hw-mode input{position:absolute;opacity:0;pointer-events:none;width:0;height:0;padding:0;border:0;}
  .hw-mode label:has(input:checked){border-color:var(--primary,#4f7cf7);background:#eef4ff;color:#1e40af;box-shadow:0 10px 20px -16px rgba(79,124,247,.6);}
  .hw-mode .hw-rdot{width:16px;height:16px;border-radius:50%;border:2px solid #cbd5e1;display:inline-flex;align-items:center;justify-content:center;flex:none;background:#fff;position:static;top:auto;right:auto;}
  .hw-mode label:has(input:checked) .hw-rdot{border-color:var(--primary,#4f7cf7);}
  .hw-mode label:has(input:checked) .hw-rdot:after{content:'';width:8px;height:8px;border-radius:50%;background:var(--primary,#4f7cf7);display:block;}
  .hw-mode .md{display:flex;flex-direction:column;line-height:1.35;}
  .hw-mode .mdc{font-size:0.72rem;font-weight:500;color:var(--text-mute);display:block;margin-top:3px;}
  .hw-q-row{background:#f8fafc;border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;transition:all .2s;}
  .hw-q-row:focus-within{border-color:#c7d2fe;background:#fff;box-shadow:0 10px 24px -20px rgba(79,124,247,.75);}
  .hw-q-line{display:flex;gap:8px;align-items:center;flex-wrap:wrap;width:100%;}
  .hw-q-row input,.hw-q-row select{border:1.5px solid #e2e8f0;border-radius:10px;padding:8px 11px;font-size:0.82rem;font-family:inherit;background:#fff;outline:none;transition:border-color .15s,box-shadow .15s;color:var(--text-dark,#1e293b);}
  .hw-q-row input:focus,.hw-q-row select:focus{border-color:var(--primary,#4f7cf7);box-shadow:0 0 0 3px rgba(79,124,247,.14);}
  .hw-q-row select{appearance:none;-webkit-appearance:none;padding-right:26px;background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 8px center;background-size:14px;}
  .field .hw-q-type{width:92px;flex:none;}
  .field .hw-q-content{flex:1;min-width:200px;width:auto;}
  .field .hw-q-answer{width:110px;flex:none;}
  .field .hw-q-score{width:62px;flex:none;}
  .hw-q-unit{font-size:0.76rem;color:var(--text-mute);margin-left:-3px;}
  .field .hw-q-options{flex:1;min-width:180px;width:auto;}
  .field .hw-q-analysis{flex:2;min-width:240px;width:auto;}
  .hw-addq{flex:1;justify-content:center;border:1.5px dashed #c7d2fe;background:#f8faff;color:#4f7cf7;border-radius:12px;font-weight:600;}
  .hw-addq:hover{background:#eef4ff;border-color:#4f7cf7;color:#4f7cf7;}
  .hw-cr-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:6px;padding-top:16px;border-top:1px solid var(--border-subtle,#eef1f7);}
  .hw-cr-actions .btn{padding:11px 22px;}
  .hw-date-input{border:1.5px solid var(--border,#e2e8f0);border-radius:12px;padding:7px 12px;font-family:inherit;font-size:0.86rem;background:#f8fafc;color:var(--text-dark,#1e293b);outline:none;}
  .hw-date-input:focus{border-color:var(--primary,#4f7cf7);box-shadow:0 0 0 3px rgba(79,124,247,.14);background:#fff;}
  </style>`;
  const extraJs = `<script>
(function(){
  var btn = document.getElementById('toggleCreate');
  var panel = document.getElementById('createPanel');
  if (btn && panel) btn.addEventListener('click', function(){
    panel.classList.toggle('hidden');
    var dl = document.getElementById('hwDeadline');
    if (dl && !dl.value) {
      var d = new Date(); d.setHours(23, 0, 0, 0);
      var p = function(n){ return (n < 10 ? '0' : '') + n; };
      dl.value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    if (!panel.classList.contains('hidden')) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  if (panel && location.search.indexOf('ai=1') >= 0) { panel.classList.remove('hidden'); setTimeout(function(){ panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 100); }
  var cancelBtn = document.getElementById('hwCancel');
  if (cancelBtn) cancelBtn.addEventListener('click', function(){ panel.classList.add('hidden'); window.scrollTo({ top: 0, behavior: 'smooth' }); });

  // 题目编辑器
  var qList = document.getElementById('qList');
  var TYPE_LABEL = { choice: '选择题', fill: '填空题', judge: '判断题', short: '简答题' };
  function qRow(q){
    q = q || {};
    var div = document.createElement('div');
    div.className = 'q-row hw-q-row';
    var line1 = document.createElement('div');
    line1.className = 'hw-q-line';
    var optHtml = ['choice','fill','judge','short'].map(function(t){
      return '<option value="' + t + '"' + (q.type === t ? ' selected' : '') + '>' + TYPE_LABEL[t] + '</option>';
    }).join('');
    line1.innerHTML = '<select class="q-type hw-q-type">' + optHtml + '</select>' +
      '<input class="q-content hw-q-content" placeholder="题目内容（题干）">' +
      '<input class="q-answer hw-q-answer" placeholder="正确答案">' +
      '<input class="q-score hw-q-score" type="number" min="1" value="' + (q.score || 5) + '">' +
      '<span class="hw-q-unit">分</span>' +
      '<button type="button" class="btn btn-danger btn-sm q-del" title="删除此题"><i class="fas fa-xmark"></i></button>';
    div.appendChild(line1);
    var line2 = document.createElement('div');
    line2.className = 'hw-q-line';
    line2.innerHTML = '<input class="q-options hw-q-options" placeholder="选项（选择题用，逗号分隔，如 A. 1,B. 2,C. 3）">' +
      '<input class="q-analysis hw-q-analysis" placeholder="解析 / 解题步骤（可选）">';
    div.appendChild(line2);
    if (q.content) div.querySelector('.q-content').value = q.content;
    if (q.answer) div.querySelector('.q-answer').value = q.answer;
    if (q.analysis) div.querySelector('.q-analysis').value = q.analysis;
    if (q.options) div.querySelector('.q-options').value = Array.isArray(q.options) ? q.options.join(',') : q.options;
    div.querySelector('.q-del').addEventListener('click', function(){ div.remove(); });
    return div;
  }
  qList.appendChild(qRow());
  var addQ = document.getElementById('addQ');
  if (addQ) addQ.addEventListener('click', function(){ qList.appendChild(qRow()); });

  // AI 识别试卷 / 练习题 → 填充表单
  var aiFile = document.getElementById('hwAiFile');
  if (aiFile) aiFile.addEventListener('change', function(){
    var f = aiFile.files && aiFile.files[0];
    if (!f) return;
    if (aiFile.parentNode) aiFile.parentNode.classList.add('has-file');
    var st = document.getElementById('hwAiStatus');
    st.textContent = 'AI 识别中… 正在解析试卷，请稍候'; st.style.color = '#2563eb';
    var fr = { onload: null, result: null, readAsDataURL: function(){ var self = this; AIUpload.compressToDataUrl(f, {maxDim:2200,maxBytes:950*1024}).then(function(c){ self.result = c.dataUrl; if (self.onload) self.onload(); }).catch(function(e){ try { st.textContent = '图片处理失败：' + AIUpload.describeError(e); st.style.color = '#dc2626'; } catch(_) {} }); } };
    fr.onload = function(){
      fetch('/api/homework/ai-parse', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ dataUrl: fr.result }) })
      .then(function(r){ return r.json(); }).then(function(d){
        if (!d.success) { st.textContent = '识别失败：' + (d.error || ''); st.style.color = '#dc2626'; return; }
        var dr = d.draft || {};
        document.getElementById('hwTitle').value = dr.title || document.getElementById('hwTitle').value;
        document.getElementById('hwKind').value = dr.homework_type || '';
        document.getElementById('hwScore').value = dr.total_score || 100;
        if (dr.subject_id) document.getElementById('hwSubject').value = dr.subject_id;
        var mode = document.querySelector('input[name=hwMode][value=photo]'); if (mode) mode.checked = true;
        if (d.image_path) document.getElementById('hwPaperImage').value = d.image_path;
        qList.innerHTML = '';
        (dr.questions || []).forEach(function(q){ qList.appendChild(qRow(q)); });
        var box = document.getElementById('hwAiResult');
        box.style.display = 'block';
        box.innerHTML = '<div style="background:#eef6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 12px;font-size:0.84rem;color:#1e40af;line-height:1.7;">' +
          '<b>AI 识别完成：</b>' + (dr.homework_type || '—') + ' · ' + (dr.grade || '—') + ' · ' + (dr.subject || '—') + ' · 共 ' + (dr.questions || []).length + ' 题 · ' + (dr.total_score || 100) + ' 分' +
          (dr.summary ? '<br>' + dr.summary : '') +
          '<br><span style="color:#64748b;">已自动填入表单（含作业类型、题目、答案、解析），请逐项检查，可修改后发布。</span></div>';
        st.textContent = '已识别 ' + (dr.questions || []).length + ' 题，请检查后发布'; st.style.color = '#059669';
      }).catch(function(){ st.textContent = '网络错误'; st.style.color = '#dc2626'; });
    };
    fr.readAsDataURL(f);
  });

  // 上传「标准答案」→ AI 识别 → 回填每道题的答案与解析（作为家长拍照作业的批改参考）
  var ansFile = document.getElementById('hwAnsFile');
  if (ansFile) ansFile.addEventListener('change', function(){
    var f = ansFile.files && ansFile.files[0];
    if (!f) return;
    if (ansFile.parentNode) ansFile.parentNode.classList.add('has-file');
    var st = document.getElementById('hwAnsStatus');
    st.textContent = 'AI 识别标准答案中… 请稍候'; st.style.color = '#2563eb';
    var qs = [];
    qList.querySelectorAll('.q-row').forEach(function(r){
      var c = r.querySelector('.q-content').value.trim();
      if (c) qs.push({ type: r.querySelector('.q-type').value, content: c, options: r.querySelector('.q-options') ? r.querySelector('.q-options').value.trim() : '' });
    });
    var fr = { onload: null, result: null, readAsDataURL: function(){ var self = this; AIUpload.compressToDataUrl(f, {maxDim:2200,maxBytes:950*1024}).then(function(c){ self.result = c.dataUrl; if (self.onload) self.onload(); }).catch(function(e){ try { st.textContent = '图片处理失败：' + AIUpload.describeError(e); st.style.color = '#dc2626'; } catch(_) {} }); } };
    fr.onload = function(){
      fetch('/api/homework/ai-answers', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ dataUrl: fr.result, questions: qs }) })
      .then(function(r){ return r.json(); }).then(function(d){
        if (!d.success) { st.textContent = '识别失败：' + (d.error || ''); st.style.color = '#dc2626'; return; }
        var rows = qList.querySelectorAll('.q-row');
        var filled = 0;
        (d.answers || []).forEach(function(a){
          var i = Number(a.no) - 1;
          var r = rows[i]; if (!r) return;
          var an = r.querySelector('.q-answer');
          if (an && a.answer) { an.value = a.answer; filled++; }
          var al = r.querySelector('.q-analysis');
          if (al && a.analysis && !al.value.trim()) al.value = a.analysis;
        });
        if (d.image_path) document.getElementById('hwAnsImage').value = d.image_path;
        st.textContent = '已识别标准答案 ' + (d.answers || []).length + ' 题，回填 ' + filled + ' 题' + (d.summary ? '（' + d.summary + '）' : '');
        st.style.color = '#059669';
      }).catch(function(){ st.textContent = '网络错误'; st.style.color = '#dc2626'; });
    };
    fr.readAsDataURL(f);
  });

  // 发布作业
  var sub = document.getElementById('hwSubmit');
  if (sub) sub.addEventListener('click', function(){
    var title = document.getElementById('hwTitle').value.trim();
    if (!title) { alert('请填写作业标题'); return; }
    if (!document.getElementById('hwDeadline').value) { alert('请选择截止时间'); return; }
    if (!document.getElementById('hwSubject').value) { alert('请选择学科'); return; }
    if (!document.getElementById('hwClass').value) { alert('请选择班级'); return; }
    var questions = [];
    qList.querySelectorAll('.q-row').forEach(function(r){
      var content = r.querySelector('.q-content').value.trim();
      var answer = r.querySelector('.q-answer').value.trim();
      if (!content) return;
      var optRaw = r.querySelector('.q-options') ? r.querySelector('.q-options').value.trim() : '';
      var options = optRaw ? optRaw.split(/[,，\\n]/).map(function(s){ return s.trim(); }).filter(Boolean) : [];
      questions.push({
        type: r.querySelector('.q-type').value,
        content: content,
        answer: answer,
        score: parseInt(r.querySelector('.q-score').value || '5', 10),
        options: options,
        analysis: r.querySelector('.q-analysis') ? r.querySelector('.q-analysis').value.trim() : '',
      });
    });
    if (!questions.length) { alert('请至少添加一道题目'); return; }
    var modeEl = document.querySelector('input[name=hwMode]:checked');
    var payload = {
      title: title,
      subject_id: document.getElementById('hwSubject').value,
      class_id: document.getElementById('hwClass').value,
      deadline: document.getElementById('hwDeadline').value || '',
      total_score: document.getElementById('hwScore').value || 100,
      mode: modeEl ? modeEl.value : 'online',
      paper_image: document.getElementById('hwPaperImage').value || '',
      answer_image: document.getElementById('hwAnsImage').value || '',
      kind: document.getElementById('hwKind').value.trim(),
      questions: questions,
    };
    sub.disabled = true; sub.textContent = '发布中…';
    fetch('/api/homework/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(function(r){ return r.json(); }).then(function(d){
      if (d.success) { location.href = '/teacher/homework/detail?id=' + d.id; }
      else { alert('发布失败：' + (d.error || '请重试')); sub.disabled = false; sub.textContent = '发布作业'; }
    }).catch(function(){ alert('网络错误'); sub.disabled = false; sub.textContent = '发布作业'; });
  });
})();
</script>`;

  return pageShell({ user, role: 'teacher', title: '在线作业', active: 'homework', body, extraCss, extraJs });
}

// ---------- 扫描上传 ----------
function teacherScan(user) {
  const db = getDB();
  const tasks = db.prepare(`SELECT * FROM tasks WHERE teacher_id = ? AND status IN ('pending','grading') ORDER BY created_at DESC`).all(user.id);
  const classes = db.prepare('SELECT * FROM classes WHERE school_id = ? ORDER BY id').all(user.school_id || 1);

  const taskOpts = tasks.length
    ? tasks.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`).join('')
    : `<option value="">暂无待批改任务</option>`;
  const classOpts = classes.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  const body = `
  <div class="page-head">
    <div><div class="ph-title">扫描上传</div><div class="ph-desc">扫描或上传学生答题卡，AI 自动批改。</div></div>
  </div>
  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-sliders"></i>批改设置</div>
      <div class="field"><label>选择任务</label><select id="scanTask">${taskOpts}</select></div>
      <div class="field"><label>选择班级</label><select id="scanClass">${classOpts}</select></div>
      <div class="field"><label>扫描模式</label>
        <div style="display:flex;gap:20px;">
          <label style="font-weight:500;"><input type="radio" name="scanMode" checked> 自动识别答题卡</label>
          <label style="font-weight:500;"><input type="radio" name="scanMode"> 手动框选题目</label>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-cloud-arrow-up"></i>上传答题卡</div>
      <div style="border:2px dashed var(--accent-light);border-radius:14px;padding:40px 20px;text-align:center;color:var(--text-sub);">
        <i class="fas fa-file-image" style="font-size:2rem;color:var(--accent);display:block;margin-bottom:10px;"></i>
        <div style="font-weight:600;">支持拖拽上传或使用扫描仪</div>
        <div style="font-size:0.8rem;color:var(--text-mute);margin-top:6px;">支持 JPG / PNG / PDF，单次最多 50 张</div>
        <button class="btn btn-outline btn-sm" style="margin-top:14px;"><i class="fas fa-folder-open"></i>选择文件</button>
      </div>
    </div>
  </div>
  <div class="card" style="margin-top:16px;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
      <button class="btn btn-primary" id="startScan"><i class="fas fa-wand-magic-sparkles"></i>开始批改</button>
      <div style="flex:1;min-width:220px;">
        <div class="pbar"><div class="pbar-fill" id="scanProgress" style="width:0%"></div></div>
        <div id="scanText" style="font-size:0.8rem;color:var(--text-mute);margin-top:6px;">等待开始…</div>
      </div>
    </div>
  </div>`;

  const extraJs = `<script>
(function(){
  var btn = document.getElementById('startScan');
  var bar = document.getElementById('scanProgress');
  var txt = document.getElementById('scanText');
  if (!btn) return;
  btn.addEventListener('click', function(){
    btn.disabled = true; var p = 0;
    txt.textContent = '正在上传答题卡… 0%';
    var timer = setInterval(function(){
      p += Math.floor(Math.random() * 12) + 6;
      if (p >= 100) { p = 100; clearInterval(timer); txt.textContent = 'AI 批改完成(演示)'; btn.disabled = false; }
      else { txt.textContent = '正在 AI 批改… ' + p + '%'; }
      bar.style.width = p + '%';
    }, 260);
  });
})();
</script>`;

  return pageShell({ user, role: 'teacher', title: '扫描上传', active: 'scan', body, extraJs });
}

// ---------- 答题卡模板 ----------
function teacherCards(user) {
  const db = getDB();
  const templates = db.prepare('SELECT * FROM card_templates ORDER BY id').all();

  const cards = templates.map((t) => `
    <div class="card" style="display:flex;gap:14px;align-items:flex-start;">
      <div style="width:46px;height:46px;border-radius:12px;background:${t.color || '#64748b'};color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.2rem;flex-shrink:0;"><i class="fas ${t.icon || 'fa-table-cells'}"></i></div>
      <div style="flex:1;">
        <div style="font-weight:700;">${escapeHtml(t.name)}</div>
        <div style="font-size:0.8rem;color:var(--text-sub);margin:4px 0;">${escapeHtml(t.description || '')}</div>
        <div style="display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap;">${badge(t.size || 'A4', 'gray')}<span style="margin-left:auto;"><button class="btn btn-ghost btn-sm" onclick="editTpl(${t.id})"><i class="fas fa-pen"></i>编辑</button><button class="btn btn-outline btn-sm" style="margin-left:6px;" onclick="downloadTpl('${escapeHtml(t.name)}')"><i class="fas fa-download"></i>下载</button><button class="btn btn-ghost btn-sm" style="margin-left:6px;" onclick="delTpl(${t.id})" title="删除模板"><i class="fas fa-trash"></i></button></span></div>
      </div>
    </div>`).join('');

  const body = `
  <div class="page-head">
    <div><div class="ph-title">答题卡模板</div><div class="ph-desc">管理各科目答题卡模板，扫描批改时自动套用。</div></div>
    <button class="btn btn-primary" onclick="addTpl()"><i class="fas fa-plus"></i>新建模板</button>
  </div>
  <div class="grid-3">${cards || emptyState('暂无模板')}</div>`;

  const extraJs = `<script>
window.__TPL = ${JSON.stringify(templates.map((t) => ({ id: t.id, name: t.name, description: t.description || '', size: t.size || 'A4' }))).replace(/</g, '\\u003c')};
window.addTpl = function(){ showModal('新建答题卡模板', '<div class="field"><label>模板名称</label><input id="tplName" placeholder="如 生物答题卡"></div><div class="field"><label>适用说明</label><input id="tplDesc" placeholder="选择 + 填空 + 简答"></div><div class="field"><label>纸张规格</label><input id="tplSize" value="A4"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveTpl(0)"><i class="fas fa-check"></i>保存</button></div>'); };
window.editTpl = function(id){ var t = (window.__TPL || []).filter(function(x){ return x.id === id; })[0] || {}; showModal('编辑模板', '<div class="field"><label>模板名称</label><input id="tplName" value="' + (t.name || '').replace(/"/g, '&quot;') + '"></div><div class="field"><label>适用说明</label><input id="tplDesc" value="' + (t.description || '').replace(/"/g, '&quot;') + '"></div><div class="field"><label>纸张规格</label><input id="tplSize" value="' + (t.size || 'A4') + '"></div><div style="text-align:right;"><button class="btn btn-primary" onclick="saveTpl(' + id + ')"><i class="fas fa-check"></i>保存</button></div>'); };
window.saveTpl = function(id){ var n = document.getElementById('tplName').value.trim(); if (!n) { toast('请填写模板名称'); return; } fetch('/api/template/save', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id, name: n, description: document.getElementById('tplDesc').value.trim(), size: document.getElementById('tplSize').value.trim() || 'A4' }) }).then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已保存模板'); setTimeout(function(){ location.reload(); }, 500); } else { toast(d.error || '保存失败'); } }); };
window.delTpl = function(id){ if (!confirm('确定删除该模板？')) return; fetch('/api/template/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id }) }).then(function(r){ return r.json(); }).then(function(d){ if (d.success) { toast('已删除'); setTimeout(function(){ location.reload(); }, 400); } }); };
window.downloadTpl = function(name){ var text = '临港慧批 · ' + name + '\\n================================\\n一、选择题（每题 5 分）\\n1. ______\\n2. ______\\n3. ______\\n二、填空题（每题 5 分）\\n4. ______\\n5. ______\\n三、解答题\\n6. 解：\\n'; var blob = new Blob([text], {type:'text/plain;charset=utf-8'}); var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.txt'; a.click(); toast('已下载「'+name+'」模板'); };
</script>`;

  return pageShell({ user, role: 'teacher', title: '答题卡模板', active: 'cards', body, extraJs });
}

// ---------- 作文智批 ----------
function teacherEssay(user) {
  const db = getDB();
  const essayCount = db.prepare('SELECT COUNT(*) c FROM essays WHERE teacher_id = ?').get(user.id).c;
  const avgRow = db.prepare('SELECT AVG(es.score) AS a FROM essay_submissions es JOIN essays e ON e.id = es.essay_id WHERE e.teacher_id = ?').get(user.id);
  const avgScore = avgRow && avgRow.a != null ? Math.round(avgRow.a * 10) / 10 : 0;
  const pendingCount = db.prepare(`SELECT COUNT(*) c FROM essay_submissions es JOIN essays e ON e.id = es.essay_id WHERE e.teacher_id = ? AND es.status != 'graded'`).get(user.id).c;
  const acc = 96;

  const subs = db.prepare(`
    SELECT es.*, u.name AS sname, u.avatar_hue, e.title AS essay_title
    FROM essay_submissions es
    JOIN essays e ON e.id = es.essay_id
    JOIN users u ON u.id = es.student_id
    WHERE e.teacher_id = ?
    ORDER BY es.score DESC`).all(user.id);

  const trs = subs.length ? subs.map((s) => {
    const [stLabel, stColor] = SUB_STATUS[s.status] || [s.status, 'gray'];
    return `<tr>
      <td><div style="display:flex;align-items:center;gap:10px;">${avatar({ name: s.sname, avatar_hue: s.avatar_hue }, 'sm')}<span style="font-weight:600;">${escapeHtml(s.sname)}</span></div></td>
      <td>${escapeHtml(s.essay_title || '—')}</td>
      <td><span style="font-weight:700;color:var(--primary);">${s.score}</span><span style="color:var(--text-mute);"> / ${s.total}</span></td>
      <td style="max-width:320px;"><span style="color:var(--text-sub);">${escapeHtml(s.comment || '—')}</span></td>
      <td>${badge(stLabel, stColor)}</td>
      <td><button class="btn btn-ghost btn-sm view-comment" data-comment="${escapeHtml(s.comment || '暂无评语')}"><i class="fas fa-comment-dots"></i>查看评语</button></td>
    </tr>`;
  }).join('') : `<tr><td colspan="6">${emptyState('暂无作文提交')}</td></tr>`;

  const body = `
  <div class="page-head">
    <div><div class="ph-title">作文智批</div><div class="ph-desc">AI 自动批改作文，生成评分与个性化评语。</div></div>
    <button class="btn btn-primary" id="newEssayBtn"><i class="fas fa-plus"></i>布置作文</button>
  </div>
  <div class="card hidden" id="newEssayPanel" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-pen-nib"></i>布置作文</div>
    <div class="grid-2">
      <div class="field"><label>作文题目</label><input type="text" id="essayTitle" placeholder="如：我的老师"></div>
      <div class="field"><label>班级</label><select id="essayClass">${db.prepare('SELECT id,name FROM classes WHERE school_id = ? ORDER BY id').all(user.school_id || 1).map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
    </div>
    <button class="btn btn-primary" id="essaySubmit"><i class="fas fa-paper-plane"></i>发布作文任务</button>
  </div>
  <div class="kpi-grid">
    ${kpiCard({ label: '批改任务数', value: essayCount, icon: 'fa-pen-nib', bg: '#667eea' })}
    ${kpiCard({ label: '班级均分', value: avgScore, icon: 'fa-chart-line', bg: '#10b981' })}
    ${kpiCard({ label: '待批改数', value: pendingCount, icon: 'fa-clock', bg: '#f59e0b' })}
    ${kpiCard({ label: 'AI评分准确率', value: acc, unit: '%', icon: 'fa-robot', bg: '#8b5cf6' })}
  </div>
  <div class="card">
    <div class="card-title"><i class="fas fa-file-lines"></i>作文批改列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>学生</th><th>作文标题</th><th>得分</th><th>总评</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${trs}</tbody>
    </table></div>
  </div>`;

  const extraJs = `<script>
(function(){
  var btns = document.querySelectorAll('.view-comment');
  btns.forEach(function(b){ b.addEventListener('click', function(){ showModal('作文评语', '<div style="line-height:1.8;color:#374151;font-size:0.9rem;">' + b.getAttribute('data-comment') + '</div>'); }); });

  var open = document.getElementById('newEssayBtn');
  var panel = document.getElementById('newEssayPanel');
  if (open && panel) open.addEventListener('click', function(){ panel.classList.toggle('hidden'); });
  var submit = document.getElementById('essaySubmit');
  if (submit) submit.addEventListener('click', function(){
    var title = document.getElementById('essayTitle').value.trim();
    if (!title) { alert('请填写作文题目'); return; }
    submit.disabled = true; submit.textContent = '发布中…';
    fetch('/api/essay/create', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title, class_id: document.getElementById('essayClass').value, subject_id: 1 }),
    }).then(function(r){ return r.json(); }).then(function(d){
      if (d.success) location.reload();
      else { alert('发布失败：' + (d.error || '请重试')); submit.disabled = false; submit.textContent = '发布作文任务'; }
    }).catch(function(){ alert('网络错误'); submit.disabled = false; submit.textContent = '发布作文任务'; });
  });
})();
</script>`;

  return pageShell({ user, role: 'teacher', title: '作文智批', active: 'essay', body, extraCss: '<style>.hidden{display:none!important;}</style>', extraJs });
}

// ---------- AI晨读 ----------
function teacherReading(user) {
  const db = getDB();
  const recs = db.prepare(`
    SELECT r.*, u.name AS sname, c.name AS class_name
    FROM reading_records r
    JOIN users u ON u.id = r.student_id
    LEFT JOIN classes c ON c.id = u.class_id
    WHERE u.class_id IN (
      SELECT class_id FROM tasks WHERE teacher_id = ? AND class_id IS NOT NULL
      UNION SELECT class_id FROM homework WHERE teacher_id = ? AND class_id IS NOT NULL
      UNION SELECT class_id FROM essays WHERE teacher_id = ? AND class_id IS NOT NULL
    )
    ORDER BY r.date DESC, r.id DESC LIMIT 20`).all(user.id, user.id, user.id);

  const recRows = recs.length ? recs.map((r) => `
    <tr>
      <td><div style="font-weight:600;">${escapeHtml(r.sname)}</div><div style="color:var(--text-mute);font-size:0.76rem;">${escapeHtml(r.class_name || '')}</div></td>
      <td>${escapeHtml(fmtDate(r.date).slice(0, 10))}</td>
      <td>${r.words}</td>
      <td>${r.minutes}</td>
    </tr>`).join('') : `<tr><td colspan="4">${emptyState('暂无晨读记录')}</td></tr>`;

  const body = `
  <div class="page-head">
    <div><div class="ph-title">AI晨读</div><div class="ph-desc">跟读单词，提升口语与词汇量。</div></div>
  </div>
  <div class="grid-2">
    <div class="card" style="text-align:center;">
      <div class="card-title" style="justify-content:center;"><i class="fas fa-book-open"></i>今日单词</div>
      <div class="word-card">
        <div style="display:flex;align-items:center;justify-content:center;gap:14px;">
          <div id="rdWord" style="font-size:2.4rem;font-weight:800;">apple</div>
          <button class="tb-icon-btn" id="rdPronounce" title="发音"><i class="fas fa-volume-high"></i></button>
        </div>
        <div id="rdMean" style="font-size:1.1rem;color:var(--text-sub);margin-top:6px;">苹果</div>
        <div id="rdEx" style="color:var(--text-mute);font-style:italic;margin-top:10px;">I like apples.</div>
        <div id="rdIdx" style="color:var(--text-mute);font-size:0.8rem;margin-top:14px;">1 / ${WORDS.length}</div>
      </div>
      <div style="margin-top:16px;">
        <div style="font-size:0.82rem;font-weight:600;color:#475569;margin-bottom:8px;">语速</div>
        <div class="chips" style="justify-content:center;">
          <span class="chip rd-speed" data-rate="0.5">0.5x</span>
          <span class="chip active rd-speed" data-rate="1">1.0x</span>
          <span class="chip rd-speed" data-rate="1.5">1.5x</span>
        </div>
      </div>
      <div style="display:flex;gap:10px;justify-content:center;margin-top:18px;">
        <button class="btn btn-outline" id="rdPrev"><i class="fas fa-arrow-left"></i>上一词</button>
        <button class="btn btn-primary" id="rdRead"><i class="fas fa-microphone"></i>开始跟读</button>
        <button class="btn btn-outline" id="rdNext">下一词<i class="fas fa-arrow-right"></i></button>
      </div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-clock-rotate-left"></i>历史记录</div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>学生</th><th>日期</th><th>朗读单词(个)</th><th>时长(分钟)</th></tr></thead>
        <tbody>${recRows}</tbody>
      </table></div>
    </div>
  </div>`;

  const extraJs = `<script>
(function(){
  var WORDS = ${JSON.stringify(WORDS)};
  var i = 0, rate = 1.0;
  var elWord = document.getElementById('rdWord'), elMean = document.getElementById('rdMean'),
      elEx = document.getElementById('rdEx'), elIdx = document.getElementById('rdIdx');
  function render(){
    var w = WORDS[i];
    elWord.textContent = w.w; elMean.textContent = w.m; elEx.textContent = w.e;
    elIdx.textContent = (i + 1) + ' / ' + WORDS.length;
  }
  function speak(){
    if (!('speechSynthesis' in window)) { alert('当前浏览器不支持语音朗读'); return; }
    var u = new SpeechSynthesisUtterance(WORDS[i].w);
    u.lang = 'en-US'; u.rate = rate;
    window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
  }
  document.getElementById('rdPronounce').addEventListener('click', speak);
  document.getElementById('rdPrev').addEventListener('click', function(){ i = (i - 1 + WORDS.length) % WORDS.length; render(); speak(); });
  document.getElementById('rdNext').addEventListener('click', function(){ i = (i + 1) % WORDS.length; render(); speak(); });
  document.getElementById('rdRead').addEventListener('click', function(){
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      try {
        var rec = new SR(); rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
        var target = WORDS[i].w;
        rec.onresult = function(e){ var said = e.results[0][0].transcript.toLowerCase().replace(/[^a-z]/g,''); var ok = said === target.toLowerCase(); showModal('跟读结果', '<div style="text-align:center;padding:8px 0;"><i class="fas ' + (ok ? 'fa-circle-check' : 'fa-circle-xmark') + '" style="font-size:2.4rem;color:' + (ok ? '#10b981' : '#e53e3e') + ';"></i><div style="margin-top:10px;font-size:1rem;">目标单词：<b>' + target + '</b></div><div style="color:#6b7280;margin-top:4px;">识别结果：' + (said || '（未识别）') + '</div><div style="margin-top:10px;font-weight:600;color:' + (ok ? '#10b981' : '#e53e3e') + ';">' + (ok ? '发音正确！' : '再试一次') + '</div></div>'); };
        rec.onerror = function(){ showModal('跟读', '<div style="text-align:center;color:#6b7280;">未获取到麦克风权限，请允许后重试。</div>'); };
        rec.onend = function(){};
        rec.start();
        toast('请朗读单词：' + target);
      } catch(e) { showModal('跟读', '<div style="color:#6b7280;">当前浏览器不支持语音识别。</div>'); }
    } else {
      showModal('跟读', '<div style="color:#6b7280;line-height:1.8;">请朗读单词 <b>' + WORDS[i].w + '</b>（' + WORDS[i].m + '），然后点击发音图标对比标准发音。</div>');
    }
  });
  var speedChips = document.querySelectorAll('.rd-speed');
  speedChips.forEach(function(c){
    c.addEventListener('click', function(){
      speedChips.forEach(function(x){ x.classList.remove('active'); });
      c.classList.add('active'); rate = parseFloat(c.getAttribute('data-rate'));
    });
  });
  render();
})();
</script>`;

  return pageShell({ user, role: 'teacher', title: 'AI晨读', active: 'reading', body, extraJs });
}

// ---------- 随机抽选器 ----------
function teacherPicker(user) {
  const db = getDB();
  const classes = db.prepare('SELECT * FROM classes WHERE school_id = ? ORDER BY id').all(user.school_id || 1);
  const students = db.prepare(`SELECT * FROM users WHERE role = 'student' AND school_id = ? ORDER BY class_id, student_no`).all(user.school_id || 1);

  const classOpts = classes.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  const cellHtml = students.map((s) => `
    <div class="picker-cell" data-class="${s.class_id}" data-id="${s.id}" data-name="${escapeHtml(s.name)}">
      ${avatar({ name: s.name, avatar_hue: s.avatar_hue }, 'lg')}
      <div class="pc-name">${escapeHtml(s.name)}</div>
      <div class="pc-no">${escapeHtml(s.student_no || '')}</div>
    </div>`).join('');

  const body = `
  <div class="page-head">
    <div><div class="ph-title">随机抽选器</div><div class="ph-desc">课堂互动随机抽选学生回答问题。</div></div>
  </div>
  <div class="card">
    <div style="display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap;">
      <div class="field" style="margin-bottom:0;min-width:200px;"><label>选择班级</label><select id="pickerClass">${classOpts}</select></div>
      <div class="field" style="margin-bottom:0;"><label>抽选模式</label>
        <div style="display:flex;gap:16px;">
          <label style="font-weight:500;"><input type="radio" name="pickMode" value="single" checked> 单个抽选</label>
          <label style="font-weight:500;"><input type="radio" name="pickMode" value="multi"> 多个抽选</label>
        </div>
      </div>
      <div class="field" style="margin-bottom:0;width:110px;"><label>抽选人数</label><input type="number" id="pickNum" value="1" min="1"></div>
      <div class="field" style="margin-bottom:0;"><label style="display:flex;align-items:center;gap:6px;font-weight:500;"><input type="checkbox" id="noRepeat" checked> 抽选过的不再抽选</label></div>
      <button class="btn btn-primary" id="pickBtn"><i class="fas fa-shuffle"></i>开始抽选</button>
    </div>
    <div id="pickerBoard" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:14px;margin-top:18px;">${cellHtml}</div>
  </div>
  <div class="card">
    <div class="card-title"><i class="fas fa-list-check"></i>抽选记录</div>
    <div id="pickHistory"></div>
  </div>`;

  const extraCss = `<style>
.picker-cell{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 8px;border:1px solid var(--border);border-radius:14px;background:#fbfcfe;transition:all .2s;}
.picker-cell .pc-name{font-weight:600;font-size:0.85rem;}
.picker-cell .pc-no{font-size:0.72rem;color:var(--text-mute);}
.picker-cell.picked{border-color:var(--primary);background:#eef2ff;box-shadow:0 8px 20px -8px rgba(102,126,234,0.6);animation:pickPop .9s ease;}
@keyframes pickPop{0%{transform:scale(1)}35%{transform:scale(1.12)}100%{transform:scale(1)}}
.pick-rec{display:flex;align-items:center;gap:12px;padding:10px 6px;border-bottom:1px solid var(--border-subtle);}
.pick-rec:last-child{border-bottom:none;}
.pick-rec .pr-no{width:22px;height:22px;border-radius:7px;background:var(--primary);color:#fff;font-size:0.72rem;display:flex;align-items:center;justify-content:center;font-weight:700;}
.pick-rec .pr-name{font-weight:600;}
.pick-rec .pr-time{margin-left:auto;font-size:0.76rem;color:var(--text-mute);}
</style>`;

  const extraJs = `<script>
(function(){
  var sel = document.getElementById('pickerClass');
  var cells = Array.prototype.slice.call(document.querySelectorAll('.picker-cell'));
  var pickedIds = {};
  var history = [];
  var historyEl = document.getElementById('pickHistory');
  function applyClass(){
    var cls = sel.value;
    cells.forEach(function(c){ c.style.display = (c.getAttribute('data-class') === cls) ? '' : 'none'; });
  }
  function available(){
    var noRepeat = document.getElementById('noRepeat').checked;
    return cells.filter(function(c){
      return c.getAttribute('data-class') === sel.value && !noRepeat ? !pickedIds[c.getAttribute('data-id')] : c.getAttribute('data-class') === sel.value;
    });
  }
  function renderHistory(){
    if (!history.length) { historyEl.innerHTML = '<div class="empty"><i class="fas fa-inbox"></i><div>暂无抽选记录</div></div>'; return; }
    historyEl.innerHTML = history.map(function(h, idx){
      return '<div class="pick-rec"><span class="pr-no">' + (idx + 1) + '</span><span class="pr-name">' + h.names + '</span><span class="pr-time">' + h.time + '</span></div>';
    }).join('');
  }
  function pick(){
    var modeEl = document.querySelector('input[name=pickMode]:checked');
    var multi = modeEl ? modeEl.value === 'multi' : false;
    var n = multi ? parseInt(document.getElementById('pickNum').value || '1', 10) : 1;
    var pool = available();
    if (!pool.length) { alert('没有可抽选的学生'); return; }
    n = Math.max(1, Math.min(n, pool.length));
    var copy = pool.slice();
    for (var i = copy.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = copy[i]; copy[i] = copy[j]; copy[j] = t; }
    var chosen = copy.slice(0, n);
    chosen.forEach(function(c){
      c.classList.remove('picked'); void c.offsetWidth; c.classList.add('picked');
      pickedIds[c.getAttribute('data-id')] = true;
    });
    var names = chosen.map(function(c){ return c.getAttribute('data-name'); }).join('、');
    var time = new Date().toLocaleTimeString();
    history.unshift({ names: names, time: time });
    renderHistory();
  }
  sel.addEventListener('change', applyClass);
  document.getElementById('pickBtn').addEventListener('click', pick);
  applyClass();
  renderHistory();
})();
</script>`;

  return pageShell({ user, role: 'teacher', title: '随机抽选器', active: 'picker', body, extraCss, extraJs });
}

// ---------- 在线作业详情（查看学生作答与成绩） ----------
function teacherHomeworkDetail(user, id) {
  const db = getDB();
  const hw = db.prepare('SELECT * FROM homework WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!hw) return null;
  const subj = db.prepare('SELECT name FROM subjects WHERE id = ?').get(hw.subject_id);
  const cls = db.prepare('SELECT name FROM classes WHERE id = ?').get(hw.class_id);

  const questions = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(hw.id);
  const subs = db.prepare(`
    SELECT sub.*, u.name AS sname, u.avatar_hue, u.student_no
    FROM submissions sub JOIN users u ON u.id = sub.student_id
    WHERE sub.homework_id = ? ORDER BY sub.submitted_at DESC`).all(hw.id);
  const studentsInClass = db.prepare("SELECT COUNT(*) c FROM users WHERE role = 'student' AND class_id = ?").get(hw.class_id).c;

  const qCount = questions.length;
  const submitted = subs.length;
  const gradedSubs = subs.filter((s) => s.status === 'graded');
  const avgScore = gradedSubs.length ? Math.round(gradedSubs.reduce((s, x) => s + (x.score || 0), 0) / gradedSubs.length * 10) / 10 : 0;

  const qCards = questions.length ? questions.map((q, i) => {
    const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' }[q.type] || q.type;
    let opts = '';
    if (q.options) { try { opts = JSON.parse(q.options).map((o) => escapeHtml(o)).join(' / '); } catch {} }
    return `<div style="padding:12px 0;border-bottom:1px solid var(--border-subtle);">
      <div style="font-weight:600;">${i + 1}. [${typeLabel}] ${escapeHtml(q.content)} <span style="color:var(--text-mute);font-weight:500;font-size:0.78rem;">(${q.score} 分)</span></div>
      ${opts ? `<div style="color:var(--text-sub);font-size:0.82rem;margin-top:4px;">选项：${escapeHtml(opts)}</div>` : ''}
      <div style="color:var(--green);font-size:0.8rem;margin-top:4px;">参考答案：${escapeHtml(q.answer || '—')}</div>
      ${q.analysis || q.solution ? `<div style="color:var(--text-sub);font-size:0.8rem;margin-top:2px;">解析：${escapeHtml(q.analysis || q.solution)}</div>` : ''}
    </div>`;
  }).join('') : emptyState('暂无题目');

  const subRows = subs.length ? subs.map((s) => {
    const pct = hw.total_score ? Math.round(s.score / hw.total_score * 100) : 0;
    const [stLabel, stColor] = SUB_STATUS[s.status] || [s.status, 'gray'];
    return `<tr>
      <td><div style="display:flex;align-items:center;gap:10px;">${avatar({ name: s.sname, avatar_hue: s.avatar_hue }, 'sm')}<span style="font-weight:600;">${escapeHtml(s.sname)}</span></div></td>
      <td style="color:var(--text-mute);">${escapeHtml(s.student_no || '—')}</td>
      <td><span style="font-weight:700;color:var(--primary);">${s.score}</span><span style="color:var(--text-mute);"> / ${hw.total_score}</span></td>
      <td style="min-width:120px;">${pbar(pct, pct >= 85 ? 'green' : (pct < 60 ? 'warn' : ''))}</td>
      <td>${badge(stLabel, stColor)}</td>
      <td style="color:var(--text-mute);">${escapeHtml(fmtDate(s.submitted_at))}</td>
      <td><a class="btn btn-ghost btn-sm" href="/teacher/scan/student?id=${s.id}"><i class="fas fa-eye"></i>查看原卷</a></td>
    </tr>`;
  }).join('') : `<tr><td colspan="7">${emptyState('暂无学生提交')}</td></tr>`;

  const submittedIds = new Set(subs.map((s) => s.student_id));
  const pendingStudents = db.prepare("SELECT id, name FROM users WHERE role = 'student' AND class_id = ? ORDER BY student_no").all(hw.class_id).filter((s) => !submittedIds.has(s.id));
  const pendingHtml = pendingStudents.length
    ? pendingStudents.map((s) => `<span class="badge badge-amber" style="margin:4px 6px 0 0;">${escapeHtml(s.name)}</span>`).join('')
    : `<span style="color:var(--green);font-size:0.86rem;"><i class="fas fa-circle-check"></i> 全班已提交</span>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">${escapeHtml(hw.title)}</div>
      <div class="ph-desc">${hw.kind ? escapeHtml(hw.kind) + ' · ' : ''}${escapeHtml(subj ? subj.name : '—')} · ${escapeHtml(cls ? cls.name : '—')} · 截止 ${escapeHtml(fmtDate(hw.deadline))} · ${escapeHtml(hw.type === 'photo' ? '图片作业（家长拍照上传）' : '在线作答')}</div>
    </div>
    <a class="btn btn-outline" href="/teacher/homework"><i class="fas fa-arrow-left"></i>返回列表</a>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '题目数量', value: qCount, unit: '道', icon: 'fa-list-ul', bg: '#667eea' })}
    ${kpiCard({ label: '班级人数', value: studentsInClass, unit: '人', icon: 'fa-users', bg: '#8b5cf6' })}
    ${kpiCard({ label: '已提交', value: submitted, unit: '人', icon: 'fa-paper-plane', bg: '#10b981' })}
    ${kpiCard({ label: '平均分', value: avgScore, icon: 'fa-chart-line', bg: '#f59e0b' })}
  </div>

  <div class="card" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-bolt" style="color:#10b981;"></i> 完成情况（每 5 秒自动同步） <span id="hwSyncTip" style="font-weight:400;font-size:0.76rem;color:var(--text-mute);margin-left:8px;">刚刚同步</span></div>
    <div style="font-size:0.9rem;color:var(--text-sub);">已提交 <b id="hwDoneNum">${submitted}</b> / ${studentsInClass} 人 · 未提交 <b id="hwPendingNum">${pendingStudents.length}</b> 人</div>
    <div id="hwPendingList" style="margin-top:8px;">${pendingHtml}</div>
  </div>

  ${hw.paper_image ? `<div class="card" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-image"></i>作业原卷（教师上传的试卷 / 练习题）</div>
    <img src="${escapeHtml(hw.paper_image)}" alt="作业原卷" style="max-width:520px;width:100%;border-radius:12px;border:1px solid var(--border-subtle);display:block;">
  </div>` : ''}

  <div class="card" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-check-double"></i>标准答案（AI 记录参考）
      <label class="btn btn-primary btn-sm" style="font-weight:500;cursor:pointer;margin-left:10px;"><i class="fas fa-upload"></i>${hw.answer_image ? '重新上传标准答案' : '上传标准答案'}<input type="file" id="hwAnsReFile" accept="image/*" style="display:none;"></label>
      <span id="hwAnsReStatus" style="font-weight:400;font-size:0.78rem;color:var(--text-mute);margin-left:8px;"></span>
    </div>
    ${hw.answer_image ? `<img src="${escapeHtml(hw.answer_image)}" alt="标准答案" style="max-width:520px;width:100%;border-radius:12px;border:1px solid var(--border-subtle);display:block;margin-bottom:8px;">` : ''}
    <div style="font-size:0.82rem;color:var(--text-sub);">上传教师用书答案 / 手写标准答案照片 → AI 识别 → 自动回填每题「参考答案」与解析 → 家长上传孩子当天作业照片时，AI 按此标准答案逐题批改。</div>
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-circle-question"></i>题目列表</div>
      ${qCards}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-user-check"></i>学生提交</div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>学生</th><th>学号</th><th>得分</th><th>正确率</th><th>状态</th><th>提交时间</th><th>操作</th></tr></thead>
        <tbody>${subRows}</tbody>
      </table></div>
    </div>
  </div>`;

  const extraJs = `<script>
  (function(){
    var last = ${submitted};
    function refresh(){
      fetch('/api/homework/progress', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ homework_id: ${hw.id} }) })
        .then(function(r){ return r.json(); })
        .then(function(d){
          if (!d.success) return;
          var tip = document.getElementById('hwSyncTip');
          if (tip) tip.textContent = '刚刚同步 ' + new Date().toTimeString().slice(0,8);
          if (d.submitted !== last) { location.reload(); }
        }).catch(function(){});
    }
    setInterval(refresh, 5000);

    // 上传标准答案 → AI 识别 → 回填每题参考答案
    var ansRe = document.getElementById('hwAnsReFile');
    if (ansRe) ansRe.addEventListener('change', function(){
      var f = ansRe.files && ansRe.files[0]; if (!f) return;
      var st = document.getElementById('hwAnsReStatus'); st.textContent = 'AI 识别标准答案中…'; st.style.color = '#2563eb';
      var fr = { onload: null, result: null, readAsDataURL: function(){ var self = this; AIUpload.compressToDataUrl(f, {maxDim:2200,maxBytes:950*1024}).then(function(c){ self.result = c.dataUrl; if (self.onload) self.onload(); }).catch(function(e){ try { st.textContent = '图片处理失败：' + AIUpload.describeError(e); st.style.color = '#dc2626'; } catch(_) {} }); } };
      fr.onload = function(){
        fetch('/api/homework/ai-answers', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ dataUrl: fr.result, homework_id: ${hw.id} }) })
          .then(function(r){ return r.json(); }).then(function(d){
            if (!d.success) { st.textContent = '识别失败：' + (d.error || ''); st.style.color = '#dc2626'; return; }
            st.textContent = '已识别 ' + (d.answers || []).length + ' 题，正在保存…';
            return fetch('/api/homework/save-answers', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ homework_id: ${hw.id}, answers: d.answers || [], image_path: d.image_path || '' }) })
              .then(function(r){ return r.json(); }).then(function(s){
                if (s.success) { st.textContent = '已写入 ' + s.updated + ' 题参考答案'; setTimeout(function(){ location.reload(); }, 700); }
                else { st.textContent = '保存失败：' + (s.error || ''); st.style.color = '#dc2626'; }
              });
          }).catch(function(){ st.textContent = '网络错误'; st.style.color = '#dc2626'; });
      };
      fr.readAsDataURL(f);
    });
  })();
  </script>`;

  return pageShell({ user, role: 'teacher', title: hw.title, active: 'homework', body, extraJs });
}

// ---------- 分发器 ----------
function renderPage(user, pathname) {
  switch (pathname) {
    case '/teacher/tasks': return teacherTasks(user);
    case '/teacher/homework': return teacherHomework(user);
    case '/teacher/scan': return teacherScan(user);
    case '/teacher/cards': return teacherCards(user);
    case '/teacher/essay': return teacherEssay(user);
    case '/teacher/reading': return teacherReading(user);
    case '/teacher/picker': return teacherPicker(user);
    default: return null;
  }
}

module.exports = {
  teacherTasks, teacherHomework, teacherScan, teacherCards,
  teacherEssay, teacherReading, teacherPicker, teacherHomeworkDetail, renderPage,
};
