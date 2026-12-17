'use strict';
// ---------- 家长端「作业分析」视图：自主上传 → AI 分析作答 → 记录 ----------
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, emptyState, pbar, KATEX_CSS, KATEX_JS } = require('../render');
const { escapeHtml, fmtDate, sanitizeSvg } = require('../util');

const esc = escapeHtml;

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

// 家长端作业分析详情：左原卷 / 右逐题 AI 批改（手机端自动上下堆叠）
const PA_DETAIL_CSS = KATEX_CSS + `<style>
.pa-detail-grid{display:grid;grid-template-columns:minmax(0,0.92fr) minmax(0,1.25fr);gap:16px;align-items:start;}
.pa-detail-left{position:sticky;top:74px;min-width:0;}
.pa-detail-left .card,.pa-detail-right .card{margin-bottom:16px;}
.pa-detail-right{min-width:0;}
.pa-photo-card img{width:100%;border-radius:12px;border:1px solid var(--border-subtle);display:block;}
.pa-detail-grid .ai-steps{margin-top:8px;background:#f8fafc;border:1px solid var(--border-subtle);border-radius:10px;padding:10px 14px;}
.pa-detail-grid .ai-steps ol{margin:0;padding-left:20px;font-size:0.84rem;line-height:1.85;color:#334155;}
.ai-sec-t{font-size:0.78rem;font-weight:700;color:#475569;margin-bottom:5px;}
.pa-detail-grid .ai-figure{margin-top:10px;border:1px solid var(--border-subtle);border-radius:10px;padding:10px 14px;background:#fff;}
.ai-diagram svg{max-width:100%;height:auto;display:block;margin:0 auto;}
.ai-diagram text{font-family:inherit;}
@media(max-width:900px){
  .pa-detail-grid{grid-template-columns:1fr;}
  .pa-detail-left{position:static;}
}
</style>`;

function childOf(user) {
  return getDB().prepare(`SELECT u.* FROM parent_children pc JOIN users u ON u.id = pc.student_id
    WHERE pc.parent_id = ? ORDER BY pc.id LIMIT 1`).get(user.id);
}

// ---------- 作业分析（列表 + 上传） ----------
function parentAnalysis(user) {
  const db = getDB();
  const child = childOf(user);
  const rows = db.prepare('SELECT * FROM parent_analyses WHERE parent_id = ? ORDER BY id DESC LIMIT 50').all(user.id);
  const total = rows.length;
  const avg = total ? Math.round(rows.reduce((s, r) => s + (r.score || 0), 0) / total) : 0;
  const totalWrong = rows.reduce((s, r) => s + (r.wrong_count || 0), 0);

  const cards = rows.length ? rows.map((r) => `
    <div class="card" style="padding:14px 16px;margin-bottom:12px;">
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;">
        ${r.image_path ? `<img src="${esc(r.image_path)}" alt="作业照片" style="width:68px;height:68px;object-fit:cover;border-radius:12px;border:1px solid var(--border-subtle);">` : ''}
        <div style="flex:1;min-width:180px;">
          <div style="font-weight:700;">${esc(r.title || '自主作业分析')}</div>
          <div style="color:var(--text-mute);font-size:0.78rem;margin-top:4px;">${esc(r.student_name || '')}${r.subject ? ' · ' + esc(r.subject) : ''} · ${esc(String(r.created_at || '').slice(0, 16))}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:1.35rem;font-weight:800;color:var(--primary);">${Math.round(r.score)}</div>
          <div style="font-size:0.72rem;color:var(--text-mute);">对 ${r.correct_count} · 错 ${r.wrong_count}</div>
        </div>
        <a class="btn btn-ghost btn-sm" href="/parent/analysis/detail?id=${r.id}"><i class="fas fa-eye"></i>查看详情</a>
      </div>
    </div>`).join('') : emptyState('还没有自主作业分析记录 —— 上传一张孩子的作业照片试试');

  const subjects = db.prepare('SELECT id, name FROM subjects ORDER BY id').all();
  const subjOpts = subjects.map((s) => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">作业分析</div>
      <div class="ph-desc">${child ? esc(child.name) + '同学' : ''} · 不用等老师布置，随时上传作业照片（语文 / 数学 / 英语 / 物理 / 化学 / 生物 / 历史 / 地理 / 道法 / 科学 等所有学科），AI 自动识别作答并逐题分析对错。</div>
    </div>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '分析记录', value: total, unit: '次', icon: 'fa-file-lines', bg: '#2563eb' })}
    ${kpiCard({ label: '平均正确率', value: avg, unit: '%', icon: 'fa-bullseye', bg: '#10b981' })}
    ${kpiCard({ label: '累计错题', value: totalWrong, unit: '道', icon: 'fa-triangle-exclamation', bg: '#f59e0b' })}
  </div>

  <div class="card">
    <div class="card-title"><i class="fas fa-cloud-arrow-up"></i>上传作业照片 · 自助分析</div>
    <div class="grid-2">
      <div class="field"><label>作业名称（可选）</label><input type="text" id="paTitle" placeholder="如：口算练习 / 第三单元古诗默写 / Unit 3 单词默写"></div>
      <div class="field"><label>学科（可选）</label><select id="paSubject"><option value="">自动识别</option>${subjOpts}</select></div>
      <div class="field"><label>选择作业照片</label><input type="file" id="paFile" accept="image/*"></div>
      <div class="field"><label>补充说明（可选）</label><input type="text" id="paHint" placeholder="如：第三单元古诗词默写 / 英语单词默写"></div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
      <button class="btn btn-primary" id="paStart"><i class="fas fa-wand-magic-sparkles"></i>开始 AI 分析</button>
      <span id="paStatus" style="font-size:0.86rem;color:var(--text-sub);"></span>
    </div>
    <div id="paProgress" style="display:none;margin-top:12px;">
      <div class="pbar"><div class="pbar-fill" id="paBar" style="width:0%"></div></div>
      <div id="paProgressText" style="font-size:0.82rem;color:var(--text-sub);margin-top:6px;"></div>
    </div>
    <div id="paResult" style="margin-top:12px;"></div>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-clock-rotate-left"></i>我的分析记录</div>
    ${cards}
  </div>`;

  const extraJs = `<script>
  (function(){
    var btn = document.getElementById('paStart');
    var statusEl = document.getElementById('paStatus');
    var resultEl = document.getElementById('paResult');
    var prog = document.getElementById('paProgress');
    var bar = document.getElementById('paBar');
    var pt = document.getElementById('paProgressText');
    if (!btn) return;
    var busy = false, timer = null;
    function stopTimer(){ if (timer) { clearInterval(timer); timer = null; } }
    function reset(){ stopTimer(); busy = false; btn.disabled = false; }
    function fail(msg){ statusEl.textContent = msg; statusEl.style.color = '#dc2626'; reset(); }

    btn.addEventListener('click', function(){
      if (busy) return;                       // 上一个任务没分析完成，按钮不可再次点击
      var f = document.getElementById('paFile').files[0];
      if (!f) { statusEl.textContent = '请先选择作业照片'; statusEl.style.color = '#dc2626'; return; }
      busy = true; btn.disabled = true;
      var t0 = Date.now();
      statusEl.textContent = '正在上传作业照片…'; statusEl.style.color = '#2563eb';
      prog.style.display = 'block'; bar.style.width = '8%';
      pt.textContent = '正在上传照片…';
      timer = setInterval(function(){
        var s = Math.round((Date.now() - t0) / 1000);
        bar.style.width = Math.min(90, 8 + Math.round(s * 2.2)) + '%';
        pt.textContent = 'AI 正在分析（已用 ' + s + ' 秒，通常需要 5～60 秒，请勿关闭页面）…';
      }, 900);

      var fr = new FileReader();
      fr.onerror = function(){ fail('读取图片失败，请重新选择照片'); };
      fr.onload = function(){
        fetch('/api/parent/analysis', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({
          dataUrl: fr.result,
          title: document.getElementById('paTitle').value.trim(),
          subject: document.getElementById('paSubject').value,
          hint: document.getElementById('paHint').value.trim()
        }) })
          .then(function(r){ return r.json(); })
          .then(function(d){
            stopTimer();
            if (d.success) {
              bar.style.width = '100%';
              pt.textContent = '分析完成：共 ' + (d.correct_count + d.wrong_count) + ' 题，对 ' + d.correct_count + ' · 错 ' + d.wrong_count;
              statusEl.textContent = '分析完成：' + d.score + ' 分 · 对 ' + d.correct_count + ' 错 ' + d.wrong_count;
              statusEl.style.color = '#059669';
              resultEl.innerHTML = '<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:12px 14px;font-size:0.86rem;color:#065f46;">' +
                '<b>' + (d.student_name || '') + '</b> · ' + (d.title || '') + ' · ' + d.score + ' 分<br>' + (d.summary || '') + '</div>';
              setTimeout(function(){ location.href = '/parent/analysis/detail?id=' + d.id; }, 1200);
            } else {
              fail('分析失败：' + (d.error || '请重试'));
            }
          }).catch(function(){ fail('网络错误，请重试'); });
      };
      fr.readAsDataURL(f);
    });
  })();
  </script>`;

  return pageShell({ user, role: 'parent', title: '作业分析', active: 'analysis', body, extraJs });
}

// ---------- 作业分析详情 ----------
function parentAnalysisDetail(user, id) {
  const db = getDB();
  const rec = db.prepare('SELECT * FROM parent_analyses WHERE id = ? AND parent_id = ?').get(id, user.id);
  if (!rec) return null;
  const qs = db.prepare('SELECT * FROM parent_analysis_questions WHERE analysis_id = ? ORDER BY no, id').all(rec.id);
  let kps = [];
  try { kps = JSON.parse(rec.knowledge_points || '[]'); } catch { kps = []; }

  const qHtml = qs.length ? qs.map((q, i) => `
    <div style="padding:14px 0;border-bottom:1px solid var(--border-subtle);">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <div style="font-weight:600;line-height:1.6;flex:1;min-width:200px;">${i + 1}. ${q.question_type ? `<span class="badge badge-indigo" style="margin-right:6px;">${esc(q.question_type)}</span>` : ''}${esc(q.content || '')}</div>
        <div>${q.is_correct ? badge('正确', 'green') : badge('错误', 'red')}</div>
      </div>
      <div style="display:flex;gap:12px;margin-top:10px;flex-wrap:wrap;">
        <div style="flex:1;min-width:150px;background:${q.is_correct ? '#d1fae5' : '#fef2f2'};border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:${q.is_correct ? '#065f46' : '#b91c1c'};">孩子的作答</div>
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
    </div>`).join('') : emptyState('暂无题目');

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">${esc(rec.title || '作业分析')}</div>
      <div class="ph-desc">${esc(rec.student_name || '')}${rec.subject ? ' · ' + esc(rec.subject) : ''} · ${esc(String(rec.created_at || '').slice(0, 16))} · 模型 ${esc(rec.model || 'deepseek-flash')}</div>
    </div>
    <a class="btn btn-outline" href="/parent/analysis"><i class="fas fa-arrow-left"></i>返回作业分析</a>
  </div>

  <div class="pa-detail-grid">
    <div class="pa-detail-left">
      <div class="card pa-photo-card">
        <div class="card-title"><i class="fas fa-camera"></i>原始作业照片</div>
        ${rec.image_path ? `<img src="${esc(rec.image_path)}" alt="作业照片">` : emptyState('暂无图片')}
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-chart-simple"></i>分析结果</div>
        <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:12px;">
          <div style="font-size:2rem;font-weight:800;color:var(--primary);">${Math.round(rec.score)}<small style="font-size:0.9rem;color:var(--text-mute);"> / ${rec.total}</small></div>
          <div style="color:var(--text-sub);font-size:0.86rem;">对 ${rec.correct_count} 题 · 错 ${rec.wrong_count} 题</div>
        </div>
        <div style="background:#f8faff;border-radius:12px;padding:12px 14px;font-size:0.86rem;color:#475569;">
          <i class="fas fa-quote-left" style="color:var(--primary);"></i> ${esc(rec.summary || '—')}
        </div>
        ${kps.length ? `<div style="margin-top:12px;font-size:0.82rem;color:var(--text-sub);">知识点：${kps.map((k) => `<span class="badge badge-indigo" style="margin:2px 4px 0 0;">${esc(k)}</span>`).join('')}</div>` : ''}
        ${rec.wrong_count > 0 ? `<div style="margin-top:14px;font-size:0.83rem;color:var(--text-sub);"><i class="fas fa-lightbulb" style="color:#f59e0b;"></i> 有 ${rec.wrong_count} 道错题，请结合右侧「AI 解析」给孩子讲清楚。</div>` : ''}
      </div>
    </div>

    <div class="pa-detail-right">
      <div class="card">
        <div class="card-title"><i class="fas fa-circle-check"></i>逐题 AI 批改 <span style="font-weight:400;font-size:0.78rem;color:var(--text-mute);margin-left:6px;">共 ${qs.length} 题 · 对 ${rec.correct_count} · 错 ${rec.wrong_count}</span></div>
        ${qHtml}
      </div>
    </div>
  </div>`;

  return pageShell({ user, role: 'parent', title: '作业分析详情', active: 'analysis', body, extraCss: PA_DETAIL_CSS, extraJs: KATEX_JS });
}

module.exports = { parentAnalysis, parentAnalysisDetail };
