'use strict';
// ---------- AI 作业分析（真实上传 + DeepSeek 视觉批改）视图 ----------
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, pbar, emptyState, avatar, KATEX_CSS, KATEX_JS } = require('../render');
const { escapeHtml, fmtDate, sanitizeSvg, aiAnalysisWeight } = require('../util');
const ds = require('../deepseek');
const { analyzeScan, liveScan, sweepStale } = require('../ai_scan');

const esc = escapeHtml;

// AI 作业分析任务状态
const SCAN_STATUS = {
  done: ['已完成', 'green'],
  running: ['分析中', 'amber'],
  pending: ['待分析', 'amber'],
  interrupted: ['已中断', 'gray'],
  failed: ['分析失败', 'red'],
};

// 解题步骤（JSON 数组）→ 有序列表
function stepsHtml(raw) {
  let steps = [];
  try { steps = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { steps = []; }
  if (!Array.isArray(steps) || !steps.length) return '';
  return `<div class="ai-steps"><div class="ai-sec-t"><i class="fas fa-list-ol"></i> 解题步骤</div>
    <ol>${steps.map((s) => `<li>${esc(String(s))}</li>`).join('')}</ol></div>`;
}

// 图形 / 辅助线 SVG（清洗后）→ 视图
function diagramHtml(raw) {
  const svg = sanitizeSvg(raw);
  if (!svg) return '';
  return `<div class="ai-figure"><div class="ai-sec-t"><i class="fas fa-shapes"></i> 图形 / 辅助线示意</div><div class="ai-diagram">${svg}</div></div>`;
}

// 公式渲染（KaTeX）+ 步骤 / 图形样式
const AI_MATH_CSS = KATEX_CSS + `<style>
.ai-steps{margin-top:8px;background:#f8fafc;border:1px solid var(--border-subtle);border-radius:10px;padding:10px 14px;}
.ai-steps ol{margin:0;padding-left:20px;font-size:0.84rem;line-height:1.85;color:#334155;}
.ai-sec-t{font-size:0.78rem;font-weight:700;color:#475569;margin-bottom:5px;}
.ai-figure{margin-top:10px;border:1px solid var(--border-subtle);border-radius:10px;padding:10px 14px;background:#fff;}
.ai-diagram svg{max-width:100%;height:auto;display:block;margin:0 auto;}
.ai-diagram text{font-family:inherit;}
.tai-grid .tai-photo{position:sticky;top:74px;}
.tai-grid > div{min-width:0;}
.tai-grid.is-stacked{grid-template-columns:1fr;}
.tai-grid.is-stacked .tai-photo{position:static;}
.tai-progress{display:flex;align-items:center;gap:12px;flex-wrap:wrap;}
.tai-progress .pbar{flex:1;min-width:160px;}
</style>`;

// ---------- 上传页 ----------
function teacherAiCheck(user) {
  const db = getDB();
  const classes = db.prepare('SELECT * FROM classes ORDER BY id').all();
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY id').all();
  sweepStale(user.id); // 页面刷新 / 重进时：没有分析请求在跑的任务标记为「已中断」，可重新开始
  const live = liveScan(user.id);
  const scans = db.prepare('SELECT * FROM ai_scans WHERE teacher_id = ? ORDER BY id DESC LIMIT 20').all(user.id);
  const cfg = ds.getConfig();

  const classOpts = classes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  const subjOpts = subjects.map((s) => `<option value="${s.id}" ${s.id === (user.subject_id || 2) ? 'selected' : ''}>${esc(s.name)}</option>`).join('');

  const rows = scans.length ? scans.map((s) => {
    const it = db.prepare('SELECT COUNT(*) c, ROUND(AVG(score)) a FROM ai_scan_items WHERE scan_id = ?').get(s.id);
    const [stLabel, stColor] = SCAN_STATUS[s.status] || [s.status || '—', 'gray'];
    const subjName = (subjects.find((x) => x.id === s.subject_id) || {}).name || '';
    const total = s.total_files || 0;
    const done = s.processed_count || 0;
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : (s.status === 'done' ? 100 : 0);
    const prog = total ? `${done}/${total} 张${s.status === 'running' ? '（' + pct + '%）' : ''}` : (it.c ? it.c + ' 张' : '—');
    return `<tr>
      <td><a href="/teacher/ai-check/report?id=${s.id}" style="font-weight:600;color:var(--primary);">${esc(s.title)}</a>${subjName ? `<span class="badge badge-indigo" style="margin-left:6px;">${esc(subjName)}</span>` : ''}</td>
      <td>${it.c} 份</td>
      <td>${it.a == null ? '—' : Math.round(it.a)} 分</td>
      <td>${badge(stLabel, stColor)}</td>
      <td style="min-width:90px;font-size:0.8rem;color:var(--text-sub);">${esc(prog)}${s.status === 'running' ? '<div class="pbar" style="margin-top:4px;"><div class="pbar-fill" style="width:' + pct + '%"></div></div>' : ''}</td>
      <td style="color:var(--text-mute);font-size:0.82rem;">${esc(fmtDate(s.created_at || '').slice(5))}</td>
      <td><a class="btn btn-ghost btn-sm" href="/teacher/ai-check/report?id=${s.id}"><i class="fas fa-chart-bar"></i>分析报告</a></td>
    </tr>`;
  }).join('') : `<tr><td colspan="7">${emptyState('还没有 AI 作业分析记录，上传一份作业照片试试吧')}</td></tr>`;

  const legacyScans = db.prepare('SELECT * FROM scan_tasks WHERE teacher_id = ? ORDER BY id DESC LIMIT 10').all(user.id);
  const legacyRows = legacyScans.length ? legacyScans.map((t) => `<tr>
      <td><a href="/teacher/scan/class?id=${t.id}" style="font-weight:600;color:var(--primary);">${esc(t.title)}</a></td>
      <td>${t.image_count} 份</td>
      <td>${esc(String(t.created_at || '').slice(0, 10))}</td>
      <td><a class="btn btn-ghost btn-sm" href="/teacher/scan/class?id=${t.id}"><i class="fas fa-chart-bar"></i>班级分析</a></td>
    </tr>`).join('') : '';

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">AI 作业分析</div>
      <div class="ph-desc">上传学生的手写作业照片（语文 / 数学 / 英语 / 物理 / 化学 / 生物 / 历史 / 地理 / 道法 / 科学 等所有学科），AI 会按「学科 + 分析任务名称」自动识别、逐题批改并生成学情分析。</div>
    </div>
  </div>

  ${cfg.configured ? '' : `<div class="card" style="border-left:4px solid #ef4444;margin-bottom:16px;"><div style="color:#b91c1c;font-weight:600;"><i class="fas fa-triangle-exclamation"></i> 未配置 DeepSeek API Key：请在 data/ai-config.json 写入 api_key，或设置环境变量 DEEPSEEK_API_KEY。</div></div>`}

  <div class="card">
    <div class="card-title"><i class="fas fa-cloud-arrow-up"></i>上传作业照片 · 真实 AI 分析</div>
    <div class="grid-2">
      <div class="field"><label>分析任务名称<span style="color:#ef4444;">*</span></label><input type="text" id="aiTitle" placeholder="如：第三单元古诗默写 / Unit 3 单词默写 / 二年级口算小测"></div>
      <div class="field"><label>班级</label><select id="aiClass">${classOpts}</select></div>
      <div class="field"><label>学科</label><select id="aiSubject">${subjOpts}</select></div>
    </div>

    <div id="aiDrop" style="border:2px dashed #93c5fd;border-radius:16px;padding:26px;text-align:center;background:#f8fbff;cursor:pointer;transition:all .2s;">
      <i class="fas fa-images" style="font-size:2rem;color:#2563eb;"></i>
      <div style="font-weight:600;margin-top:8px;">点击选择，或把作业照片拖到这里</div>
      <div style="font-size:0.8rem;color:#94a3b8;margin-top:6px;">支持 jpg / png，可一次选择多张；系统会逐张调用 AI 识别并批改</div>
      <input type="file" id="aiFiles" accept="image/*" multiple style="display:none;">
    </div>

    <div style="display:flex;gap:10px;align-items:center;margin-top:14px;flex-wrap:wrap;">
      <button class="btn btn-primary" id="aiStartBtn"><i class="fas fa-wand-magic-sparkles"></i>开始 AI 分析</button>
      <span id="aiStatus" style="color:var(--text-sub);font-size:0.86rem;"></span>
    </div>

    <div id="aiProgress" style="margin-top:12px;display:none;">
      <div class="pbar"><div class="pbar-fill" id="aiBar" style="width:0%"></div></div>
      <div id="aiProgressText" style="margin-top:6px;font-size:0.82rem;color:var(--text-sub);"></div>
    </div>
    <div id="aiResults" style="margin-top:14px;"></div>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-clock-rotate-left"></i>AI 分析记录</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>任务</th><th>份数</th><th>平均分</th><th>状态</th><th>进度</th><th>日期</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </div>

  ${legacyRows ? `<div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-file-waveform"></i>历史扫描批改（演示）</div>
    <div class="table-wrap"><table class="tbl"><thead><tr><th>任务</th><th>份数</th><th>日期</th><th></th></tr></thead><tbody>${legacyRows}</tbody></table></div>
  </div>` : ''}`;

  const liveData = live ? { id: live.id, processed: live.processed_count || 0, total: live.total_files || 0 } : null;
  const extraJs = `<script>
  window.__LIVE_SCAN = ${liveData ? JSON.stringify(liveData).replace(/</g, '\\u003c') : 'null'};
  (function(){
    var files = [];
    var busy = false;
    var input = document.getElementById('aiFiles');
    var drop = document.getElementById('aiDrop');
    var list = document.getElementById('aiResults');

    function fmtSize(n){ return n > 1048576 ? (n/1048576).toFixed(1)+'MB' : Math.round(n/1024)+'KB'; }

    function renderList(){
      if (!files.length){ list.innerHTML=''; return; }
      list.innerHTML = files.map(function(f,i){
        return '<div class="ai-row" data-i="'+i+'" style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #eef2f7;">'
          + '<i class="fas fa-image" style="color:#94a3b8;"></i>'
          + '<span style="flex:1;min-width:0;font-size:0.86rem;word-break:break-all;">'+escHtml(f.name)+'</span>'
          + '<span style="font-size:0.76rem;color:#94a3b8;">'+fmtSize(f.size)+'</span>'
          + '<span class="ai-st" style="font-size:0.82rem;color:#64748b;">待分析</span>'
          + '<button type="button" class="ai-del" data-del="'+i+'" title="删除这张图片" style="border:1px solid #fecaca;background:#fef2f2;color:#dc2626;border-radius:8px;padding:3px 9px;cursor:pointer;font-size:0.78rem;white-space:nowrap;"><i class="fas fa-trash-can"></i> 删除</button>'
          + '</div>';
      }).join('');
      list.querySelectorAll('.ai-del').forEach(function(b){
        b.addEventListener('click', function(){
          if (busy){ alert('正在分析中，暂时不能删除图片'); return; }
          var idx = parseInt(b.getAttribute('data-del'), 10);
          if (isNaN(idx) || idx < 0 || idx >= files.length) return;
          files.splice(idx, 1);
          renderList();
        });
      });
    }
    function escHtml(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
    function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }

    drop.addEventListener('click', function(){ input.click(); });
    input.addEventListener('change', function(){ files = Array.from(input.files); renderList(); });
    drop.addEventListener('dragover', function(e){ e.preventDefault(); drop.style.borderColor='#2563eb'; drop.style.background='#eef4ff'; });
    drop.addEventListener('dragleave', function(){ drop.style.borderColor='#93c5fd'; drop.style.background='#f8fbff'; });
    drop.addEventListener('drop', function(e){ e.preventDefault(); drop.style.borderColor='#93c5fd'; drop.style.background='#f8fbff'; files = Array.from(e.dataTransfer.files).filter(function(f){return f.type.indexOf('image/')===0;}); renderList(); });

    function readAsDataUrl(file){ return new Promise(function(res, rej){ var fr = new FileReader(); fr.onload = function(){ res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(file); }); }

    var uploadedIdx = [];   // 本地已上传文件在 files 中的下标（与队列顺序一致）
    var pollTimer = null;

    function updateRowsFromQueue(queue){
      if (!queue || !queue.length) return;
      queue.forEach(function(q, j){
        var fi = uploadedIdx[j];
        if (fi == null) return;
        var rowEl = list.querySelector('.ai-row[data-i="'+fi+'"] .ai-st');
        if (!rowEl) return;
        if (q.status === 'done') {
          rowEl.textContent = (q.student_name || '未识别') + ' · ' + Math.round(q.score || 0) + ' 分 · 对' + (q.correct_count || 0) + '错' + (q.wrong_count || 0);
          rowEl.style.color = '#059669';
        } else if (q.status === 'failed') {
          rowEl.textContent = '失败：' + (q.error || '分析失败'); rowEl.style.color = '#dc2626';
        } else if (q.status === 'processing') {
          rowEl.textContent = 'AI 识别中…'; rowEl.style.color = '#2563eb';
        } else {
          rowEl.textContent = '等待分析…'; rowEl.style.color = '#64748b';
        }
      });
    }

    // 轮询后台分析进度（任务在服务端运行，切换页面不会中断）
    function pollProgress(scanId){
      if (pollTimer) clearTimeout(pollTimer);
      fetch('/api/ai/scan/progress', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ scan_id: scanId }) })
        .then(function(r){ return AIUpload.readJsonResponse(r); }).then(function(d){
          if (!d.success) return;
          var prog = document.getElementById('aiProgress'); prog.style.display = 'block';
          var bar = document.getElementById('aiBar');
          bar.style.width = (d.percent || 0) + '%';
          var pt = document.getElementById('aiProgressText');
          if (pt) pt.textContent = '分析进度：' + d.processed + ' / ' + d.total + ' 张（' + (d.percent || 0) + '%）';
          var status = document.getElementById('aiStatus');
          var btn = document.getElementById('aiStartBtn');
          updateRowsFromQueue(d.queue);
          if (d.status === 'running' || d.status === 'pending') {
            if (status) { status.style.color = '#2563eb'; status.textContent = '后台分析进行中（' + d.processed + ' / ' + d.total + ' 张）——可切换到其他页面，任务不会中断…'; }
            if (btn) btn.disabled = true;
            pollTimer = setTimeout(function(){ pollProgress(scanId); }, 2000);
          } else if (d.status === 'done') {
            if (status) { status.style.color = '#059669'; status.textContent = '分析完成，正在刷新…'; }
            pollTimer = setTimeout(function(){ location.reload(); }, 800);
          } else {
            if (status) status.textContent = '上一个分析任务已中断（' + d.processed + ' / ' + d.total + ' 张），可以重新开始分析';
            if (btn) btn.disabled = false;
            busy = false;
          }
        }).catch(function(){ pollTimer = setTimeout(function(){ pollProgress(scanId); }, 3000); });
    }

    if (window.__LIVE_SCAN) { busy = true; document.getElementById('aiStartBtn').disabled = true; pollProgress(window.__LIVE_SCAN.id); }

    document.getElementById('aiStartBtn').addEventListener('click', async function(){
      if (busy) return;
      if (!files.length){ alert('请先选择作业照片'); return; }
      var title = document.getElementById('aiTitle').value.trim();
      if (!title) { alert('请填写分析任务名称（如：第三单元古诗默写 / Unit 3 单词默写）'); return; }
      var btn = this; btn.disabled = true; busy = true;
      var status = document.getElementById('aiStatus');
      var prog = document.getElementById('aiProgress'); prog.style.display = 'block';
      var bar = document.getElementById('aiBar');
      var pt = document.getElementById('aiProgressText');
      bar.style.width = '0%'; if (pt) pt.textContent = '分析进度：0 / ' + files.length + ' 张（0%）';
      status.style.color = '#2563eb'; status.textContent = '正在创建分析任务…';

      var classId = parseInt(document.getElementById('aiClass').value, 10) || 0;
      var subjectId = parseInt(document.getElementById('aiSubject').value, 10) || 2;

      var scanId = 0;
      try {
        var cr = await fetch('/api/ai/scan/create', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ title: title, class_id: classId, subject_id: subjectId, total_files: files.length }) });
        var cd = await AIUpload.readJsonResponse(cr);
        if (!cd.success){
          if (cd.busy && cd.scan_id) { status.textContent = cd.error || '上一个分析任务还没完成'; pollProgress(cd.scan_id); return; }
          throw new Error(cd.error || '创建任务失败');
        }
        scanId = cd.scan_id;
      } catch(e){ alert('创建任务失败：' + AIUpload.describeError(e)); btn.disabled = false; busy = false; status.textContent = ''; return; }

      // 1) 逐张压缩 → 上传入队（上传完由服务端后台串行分析，切换页面不会中断）
      uploadedIdx = [];
      var uploadFail = 0;
      for (var i = 0; i < files.length; i++){
        var rowEl = list.querySelector('.ai-row[data-i="'+i+'"] .ai-st');
        var file = files[i];
        if (rowEl){ rowEl.textContent = '上传中…'; rowEl.style.color = '#2563eb'; }
        status.textContent = '正在上传第 ' + (i+1) + ' / ' + files.length + ' 张：' + file.name;
        try {
          var comp = await AIUpload.compressToDataUrl(file, { maxDim: 2200, maxBytes: 950 * 1024 });
          var ur = await fetch('/api/ai/scan/add-image', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ scan_id: scanId, dataUrl: comp.dataUrl, filename: file.name }) });
          var ud = await AIUpload.readJsonResponse(ur);
          if (!ud.success) throw new Error(ud.error || '上传失败');
          uploadedIdx.push(i);
          if (rowEl){ rowEl.textContent = '已上传，等待分析…'; rowEl.style.color = '#64748b'; }
        } catch (ce) {
          uploadFail++;
          if (rowEl){ rowEl.textContent = '上传失败：' + AIUpload.describeError(ce); rowEl.style.color = '#dc2626'; }
        }
        var upct = Math.round(((i+1)/files.length)*100);
        bar.style.width = upct + '%';
        if (pt) pt.textContent = '上传进度：' + (i+1) + ' / ' + files.length + ' 张（' + upct + '%）';
      }

      if (!uploadedIdx.length) {
        status.style.color = '#dc2626';
        status.textContent = '没有图片上传成功，无法开始分析：请检查网络后重试';
        btn.disabled = false; busy = false;
        return;
      }

      // 2) 启动服务端后台任务（后台串行分析；可切换到其他页面，任务不会中断）
      try {
        var sr = await fetch('/api/ai/scan/start', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ scan_id: scanId }) });
        var sd = await AIUpload.readJsonResponse(sr);
        if (!sd.success) throw new Error(sd.error || '启动分析失败');
      } catch (e2) {
        status.style.color = '#dc2626';
        status.textContent = '启动分析失败：' + AIUpload.describeError(e2);
        btn.disabled = false; busy = false;
        return;
      }
      status.style.color = '#2563eb';
      status.textContent = '已开始后台分析，可切换到其他页面（任务不会中断）…';
      pollProgress(scanId);
    });
  })();
  </script>`;

  return pageShell({ user, role: 'teacher', title: 'AI 作业分析', active: 'ai_check', body, extraJs });
}

// ---------- 分析报告 ----------
function teacherAiReport(user, id) {
  const db = getDB();
  sweepStale(user.id);
  const scan = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!scan) return null;
  const a = analyzeScan(scan.id);

  // 分析进度（教师端报告页也展示进度条；分析中每 2 秒自动刷新）
  const totalFiles = scan.total_files || 0;
  const processed = scan.processed_count || 0;
  const pct = totalFiles ? Math.min(100, Math.round(processed / totalFiles * 100)) : (scan.status === 'done' ? 100 : 0);
  const isRunning = scan.status === 'running' || scan.status === 'pending';
  const [stLabel, stColor] = SCAN_STATUS[scan.status] || [scan.status || '—', 'gray'];
  const progCard = `<div class="card" style="margin-bottom:16px;">
    <div class="tai-progress">
      <div style="font-weight:700;"><i class="fas fa-bars-progress"></i> 分析进度</div>
      <div class="pbar"><div class="pbar-fill" id="repBar" style="width:${pct}%"></div></div>
      <span id="repProgText" style="font-weight:600;font-size:0.86rem;">${processed} / ${totalFiles || '—'} 张（${pct}%）</span>
      ${badge(stLabel, stColor)}
    </div>
    ${isRunning ? `<div style="font-size:0.8rem;color:var(--text-sub);margin-top:6px;">分析进行中，本页每 2 秒自动刷新进度…</div>` : ''}
  </div>`;
  const pollJs = isRunning ? `<script>(function(){ var bar=document.getElementById('repBar'); var txt=document.getElementById('repProgText'); if(!bar) return; setInterval(function(){ fetch('/api/ai/scan/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scan_id:${scan.id}})}).then(function(r){return r.json();}).then(function(d){ if(!d.success) return; bar.style.width=(d.percent||0)+'%'; if(txt) txt.textContent=d.processed+' / '+d.total+' 张（'+(d.percent||0)+'%）'; if(d.status!=='running' && d.status!=='pending') location.reload(); }).catch(function(){}); }, 2000); })();</script>` : '';
  const items = a.items, questions = a.questions, s = a.summary;
  const subj = db.prepare('SELECT name FROM subjects WHERE id = ?').get(scan.subject_id || 0);
  const cls = db.prepare('SELECT name FROM classes WHERE id = ?').get(scan.class_id || 0);

  const qRows = questions.map((q) => `<tr>
    <td style="font-weight:600;">${esc(q.label || q.expression)}</td>
    <td>${q.wrong} / ${q.total}</td>
    <td style="min-width:140px;">${pbar(q.rate, q.rate >= 50 ? 'warn' : (q.rate >= 30 ? '' : 'green'))}</td>
    <td style="font-weight:700;color:${q.rate >= 50 ? '#dc2626' : '#2563eb'};">${q.rate}%</td>
    <td>${q.need_explain ? badge('需讲解', 'red') : badge('已掌握', 'green')}</td>
  </tr>`).join('') || `<tr><td colspan="5">${emptyState('暂无题目数据')}</td></tr>`;

  const itemRows = items.map((it) => `<tr>
    <td>${avatar({ name: it.student_name, avatar_hue: (it.id * 47) % 360 }, 'sm')}</td>
    <td style="font-weight:600;">${esc(it.student_name)}</td>
    <td><span style="font-weight:700;font-size:1.05rem;">${Math.round(it.score)}</span><span style="color:var(--text-mute);"> / ${it.total}</span></td>
    <td><span style="color:#059669;">✓ ${it.correct_count}</span> · <span style="color:#dc2626;">✗ ${it.wrong_count}</span></td>
    <td style="max-width:340px;color:var(--text-sub);font-size:0.82rem;">${esc(it.summary || '')}</td>
    <td><a class="btn btn-ghost btn-sm" href="/teacher/ai-check/item?id=${it.id}"><i class="fas fa-file-lines"></i>查看原卷</a></td>
  </tr>`).join('') || `<tr><td colspan="6">${emptyState('暂无学生数据')}</td></tr>`;

  const explain = s.need_explain.length ? s.need_explain.map((q) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #f1f5f9;">
      <span class="badge badge-red">${esc(q.label || q.expression)}</span>
      <span style="flex:1;color:var(--text-sub);font-size:0.86rem;">错误率 ${q.rate}% （${q.wrong}/${q.total}）</span>
      <span style="font-size:0.8rem;color:var(--text-mute);">建议课堂集中讲解</span>
    </div>`).join('') : `<div style="color:var(--text-sub);font-size:0.88rem;"><i class="fas fa-circle-check" style="color:#10b981;"></i> 暂无错误率≥50% 的题目，本套作业掌握情况良好。</div>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">${esc(scan.title)} · AI 分析报告</div>
      <div class="ph-desc">${esc(cls ? cls.name : '')} · ${esc(subj ? subj.name : '')} · ${esc(String(scan.created_at || '').slice(0, 16))}</div>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a class="btn btn-outline" href="/teacher/ai-check"><i class="fas fa-arrow-left"></i>返回 AI 作业分析</a>
    </div>
  </div>

  ${progCard}

  <div class="kpi-grid">
    ${kpiCard({ label: '分析份数', value: s.students, unit: '份', icon: 'fa-users', bg: '#2563eb' })}
    ${kpiCard({ label: '平均得分', value: s.avg_score, unit: '分', icon: 'fa-chart-line', bg: '#10b981' })}
    ${kpiCard({ label: '整体正确率', value: s.correct_rate, unit: '%', icon: 'fa-bullseye', bg: '#f59e0b' })}
    ${kpiCard({ label: '需讲解题目', value: s.need_explain.length, unit: '道', icon: 'fa-triangle-exclamation', bg: '#ef4444' })}
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-list-ol"></i>每题错误率</div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>题目</th><th>错题数</th><th>错误率</th><th>比例</th><th>状态</th></tr></thead>
        <tbody>${qRows}</tbody>
      </table></div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-lightbulb"></i>需讲解题目汇总</div>
      ${explain}
    </div>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-user-graduate"></i>学生批改结果</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th></th><th>学生</th><th>得分</th><th>对/错</th><th>AI 评语</th><th></th></tr></thead>
      <tbody>${itemRows}</tbody>
    </table></div>
  </div>`;

  return pageShell({ user, role: 'teacher', title: 'AI 分析报告', active: 'ai_check', body, extraCss: AI_MATH_CSS, extraJs: KATEX_JS + pollJs });
}

// ---------- 单个学生原卷 ----------
function teacherAiItem(user, id) {
  const db = getDB();
  const it = db.prepare('SELECT * FROM ai_scan_items WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!it) return null;
  const scan = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(it.scan_id) || {};
  const qs = db.prepare('SELECT * FROM ai_scan_questions WHERE item_id = ? ORDER BY no, id').all(it.id);
  // 自适应：解析内容过长时改为上下布局；否则左右（原卷 | 解析）更和谐
  const weight = aiAnalysisWeight(qs, 'expression');
  const autoStacked = weight > 1600;

  const qHtml = qs.map((q, i) => `
    <div style="padding:14px 0;border-bottom:1px solid var(--border-subtle);">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <div style="font-weight:600;font-size:1rem;">${i + 1}. ${q.question_type ? `<span class="badge badge-indigo" style="margin-right:6px;">${esc(q.question_type)}</span>` : ''}${esc(q.expression)}</div>
        <div>${q.is_correct ? badge('正确', 'green') : badge('错误', 'red')}</div>
      </div>
      <div style="display:flex;gap:12px;margin-top:10px;flex-wrap:wrap;">
        <div style="flex:1;min-width:150px;background:${q.is_correct ? '#d1fae5' : '#fef2f2'};border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:${q.is_correct ? '#065f46' : '#b91c1c'};">学生作答</div>
          <div style="font-weight:700;color:${q.is_correct ? '#065f46' : '#b91c1c'};">${esc(q.student_answer || '—')}</div>
        </div>
        <div style="flex:1;min-width:150px;background:#f1f5f9;border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:#475569;">正确答案</div>
          <div style="font-weight:700;">${esc(q.correct_answer || '—')}</div>
        </div>
      </div>
      ${q.analysis ? `<div style="margin-top:8px;background:#f8faff;border-left:3px solid var(--primary);border-radius:8px;padding:10px 14px;font-size:0.84rem;color:#374151;line-height:1.7;"><b style="color:var(--primary);">AI 解析</b>　${esc(q.analysis)}</div>` : ''}
      ${stepsHtml(q.steps)}
      ${diagramHtml(q.diagram)}
    </div>`).join('') || emptyState('暂无题目');

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">${esc(it.student_name)} · 原卷详情</div>
      <div class="ph-desc">${esc(scan.title || '')} · ${esc(String(it.created_at || '').slice(0, 16))}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button class="btn btn-ghost" type="button" id="taiLayoutToggle"><i class="fas fa-table-columns"></i>切换为${autoStacked ? '左右' : '上下'}布局</button>
      <a class="btn btn-outline" href="/teacher/ai-check/report?id=${it.scan_id}"><i class="fas fa-arrow-left"></i>返回分析报告</a>
    </div>
  </div>

  <div class="grid-2 tai-grid ${autoStacked ? 'is-stacked' : ''}" id="taiGrid">
    <div class="card tai-photo">
      <div class="card-title"><i class="fas fa-camera"></i>原始作业照片</div>
      ${it.image_path ? `<img src="${esc(it.image_path)}" alt="原始作业照片" style="width:100%;border-radius:12px;border:1px solid var(--border-subtle);">` : emptyState('暂无图片')}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-circle-check"></i>逐题 AI 批改</div>
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:14px;flex-wrap:wrap;">
        <div style="font-size:1.6rem;font-weight:800;">${Math.round(it.score)}<small style="font-size:0.95rem;color:#98a2b6;"> / ${it.total}</small></div>
        <div style="color:#6b7280;font-size:0.86rem;">对 ${it.correct_count} · 错 ${it.wrong_count}</div>
        ${badge('AI 批改', 'indigo')}
      </div>
      <div style="background:#f8faff;border-radius:12px;padding:12px 14px;font-size:0.86rem;color:#475569;margin-bottom:12px;">
        <i class="fas fa-quote-left" style="color:var(--primary);"></i> ${esc(it.summary || '—')}
      </div>
      ${qHtml}
    </div>
  </div>`;

  const toggleJs = `<script>(function(){ var g=document.getElementById('taiGrid'); var b=document.getElementById('taiLayoutToggle'); if(!g||!b) return; b.addEventListener('click', function(){ g.classList.toggle('is-stacked'); b.textContent = g.classList.contains('is-stacked') ? '切换为左右布局' : '切换为上下布局'; }); })();</script>`;
  return pageShell({ user, role: 'teacher', title: '原卷详情', active: 'ai_check', body, extraCss: AI_MATH_CSS, extraJs: KATEX_JS + toggleJs });
}

module.exports = { teacherAiCheck, teacherAiReport, teacherAiItem };
