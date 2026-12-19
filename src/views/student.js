'use strict';
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, chips, pbar, emptyState, lineChart, donutChart } = require('../render');
const { escapeHtml, fmtDate, avg, todayStr } = require('../util');

const esc = escapeHtml;

// ---------- 家长端复用：以「家长查看孩子」身份渲染这些学习视图 ----------
let PT_CTX = null;
function setParentContext(ctx) { PT_CTX = ctx; }
function clearParentContext() { PT_CTX = null; }
const PT_ACTIVE = { dashboard: 'home' };
function shell(user, opts) {
  if (PT_CTX) {
    // 家长端：侧栏/顶栏都用家长账号，内容仍用孩子的数据
    return pageShell({ ...opts, user: PT_CTX.parent, role: 'parent', active: PT_ACTIVE[opts.active] || opts.active });
  }
  return pageShell({ ...opts, user, role: 'student' });
}

// ---------- 小工具 ----------
function parseOptions(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

// 学科名称 + 彩色圆点
function subjTag(name, color) {
  return `<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap;">` +
    `<span style="width:9px;height:9px;border-radius:50%;background:${color};display:inline-block;flex-shrink:0;"></span>${esc(name)}</span>`;
}

function subjectChips(db, activeKey) {
  const subjects = db.prepare('SELECT id, name FROM subjects ORDER BY id').all();
  const items = [{ key: 'all', label: '全部' }].concat(subjects.map((s) => ({ key: String(s.id), label: s.name })));
  return chips(items, activeKey);
}

function subjectSelect(db, id) {
  const subjects = db.prepare('SELECT id, name FROM subjects ORDER BY id').all();
  return `<select id="${id}" style="border:1.5px solid #e2e8f0;border-radius:12px;padding:8px 12px;font-size:0.85rem;background:#fff;font-family:inherit;outline:none;">` +
    `<option value="all">全部科目</option>` +
    subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('') +
    `</select>`;
}

function pctColor(p) {
  if (p >= 85) return 'green';
  if (p < 60) return 'warn';
  return '';
}

function levelOf(score) {
  if (score >= 90) return ['优秀', 'green'];
  if (score >= 80) return ['良好', 'blue'];
  if (score >= 70) return ['中等', 'indigo'];
  if (score >= 60) return ['及格', 'amber'];
  return ['不及格', 'red'];
}

function trendChart(rows, id) {
  if (!rows || rows.length < 2) return emptyState('成绩记录不足，暂无法绘制趋势图');
  const points = rows.map((r) => Math.round(r.score));
  const labels = rows.map((r) => String(r.exam_date || '').slice(5));
  return lineChart({ points, labels, id, width: 560, height: 220 });
}

function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

// ---------- 1. 学习仪表盘 ----------
function studentDashboard(user) {
  const db = getDB();

  const todoCount = db.prepare(`
    SELECT COUNT(*) c FROM homework h
    WHERE h.class_id = ? AND NOT EXISTS (
      SELECT 1 FROM submissions sub WHERE sub.homework_id = h.id AND sub.student_id = ? AND sub.status = 'graded'
    )`).get(user.class_id, user.id).c;

  const exams = db.prepare('SELECT * FROM exam_records WHERE student_id = ? ORDER BY exam_date ASC').all(user.id);
  const avgScore = avg(exams.map((r) => r.score));
  const wrongCount = db.prepare('SELECT COUNT(*) c FROM wrong_questions WHERE student_id = ?').get(user.id).c;
  const today = todayStr();
  const todayMinutes = db.prepare('SELECT COALESCE(SUM(minutes),0) m FROM reading_records WHERE student_id = ? AND date = ?').get(user.id, today).m;

  const todoHw = db.prepare(`
    SELECT h.*, s.name AS subject_name, s.color AS subject_color,
      (SELECT sub.status FROM submissions sub WHERE sub.homework_id = h.id AND sub.student_id = ?) AS sub_status
    FROM homework h JOIN subjects s ON s.id = h.subject_id
    WHERE h.class_id = ? AND NOT EXISTS (
      SELECT 1 FROM submissions sub2 WHERE sub2.homework_id = h.id AND sub2.student_id = ? AND sub2.status = 'graded'
    )
    ORDER BY h.deadline ASC LIMIT 5`).all(user.id, user.class_id, user.id);

  const subjectStats = db.prepare(`
    SELECT r.subject_id, s.name, s.color, COUNT(*) cnt, AVG(r.score) avg_score, MAX(r.score) max_score
    FROM exam_records r JOIN subjects s ON s.id = r.subject_id
    WHERE r.student_id = ? GROUP BY r.subject_id ORDER BY avg_score DESC`).all(user.id);

  const recentExams = db.prepare(`
    SELECT r.*, s.name AS subject_name, s.color AS subject_color
    FROM exam_records r JOIN subjects s ON s.id = r.subject_id
    WHERE r.student_id = ? ORDER BY r.exam_date DESC LIMIT 5`).all(user.id);

  const todoList = todoHw.length ? todoHw.map((h) => {
    const st = h.sub_status === 'pending' ? badge('待批改', 'blue') : badge('未完成', 'amber');
    return `<div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--border-subtle);">
      <div style="flex:1;min-width:0;">
        <div style="font-weight:600;">${esc(h.title)}</div>
        <div style="color:var(--text-mute);font-size:0.76rem;margin-top:2px;">${subjTag(h.subject_name, h.subject_color)} · 截止 ${esc(fmtDate(h.deadline).slice(0, 16))}</div>
      </div>
      ${st}
      <a class="btn btn-primary btn-sm" href="/student/homework">去完成</a>
    </div>`;
  }).join('') : emptyState('太棒了，所有作业都已完成并批改');

  const subjRows = subjectStats.length ? subjectStats.map((s) => {
    const pct = Math.round(s.avg_score);
    return `<div style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-weight:600;font-size:0.88rem;">${subjTag(s.name, s.color)}</span>
        <span style="color:var(--text-sub);font-size:0.82rem;">${Math.round(s.avg_score)} 分 · ${s.cnt} 次</span>
      </div>
      ${pbar(pct, pctColor(pct))}
    </div>`;
  }).join('') : emptyState('暂无成绩数据');

  const recentRows = recentExams.length ? recentExams.map((r) => {
    const [lv, lc] = levelOf(r.score);
    return `<tr>
      <td>${subjTag(r.subject_name, r.subject_color)}</td>
      <td>${esc(r.exam_name)}</td>
      <td><span style="font-weight:700;">${r.score}</span><span style="color:var(--text-mute);">/${r.total}</span></td>
      <td>${badge(lv, lc)}</td>
      <td style="color:var(--text-mute);">${esc(String(r.exam_date || '').slice(0, 10))}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="5">${emptyState('暂无成绩')}</td></tr>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">学习仪表盘</div>
      <div class="ph-desc">你好，${esc(user.name)}。这里是你的学习数据概览。</div>
    </div>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '待完成作业', value: todoCount, unit: '份', icon: 'fa-clock', bg: '#f59e0b' })}
    ${kpiCard({ label: '平均成绩', value: avgScore, unit: '分', icon: 'fa-chart-line', bg: '#667eea', trend: exams.length >= 2 && exams[exams.length - 1].score >= exams[exams.length - 2].score ? '较上次提升' : '', trendDir: exams.length >= 2 && exams[exams.length - 1].score >= exams[exams.length - 2].score ? 'up' : 'down' })}
    ${kpiCard({ label: '错题数量', value: wrongCount, unit: '道', icon: 'fa-triangle-exclamation', bg: '#ef4444' })}
    ${kpiCard({ label: '今日学习时长', value: todayMinutes, unit: '分钟', icon: 'fa-clock-rotate-left', bg: '#10b981' })}
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-pen-to-square"></i>待完成作业<a class="ct-extra" href="/student/homework">全部作业 <i class="fas fa-arrow-right"></i></a></div>
      ${todoList}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-simple"></i>各科成绩进度</div>
      ${subjRows}
    </div>
  </div>

  <div class="grid-2" style="margin-top:16px;">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-line"></i>成绩趋势</div>
      ${trendChart(exams, 'dashTrend')}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-medal"></i>最近成绩<a class="ct-extra" href="/student/grades">成绩查询 <i class="fas fa-arrow-right"></i></a></div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>科目</th><th>考试</th><th>分数</th><th>等级</th><th>日期</th></tr></thead>
        <tbody>${recentRows}</tbody>
      </table></div>
    </div>
  </div>`;

  return shell(user, { title: '学习仪表盘', active: 'dashboard', body });
}

// ---------- 2. 我的作业 ----------
function renderQuestion(q, no) {
  const opts = parseOptions(q.options);
  let inputHtml = '';
  if (q.type === 'choice' || q.type === 'judge') {
    inputHtml = `<div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
      ${opts.map((o) => `
        <label style="display:flex;align-items:center;gap:8px;font-weight:400;cursor:pointer;color:var(--text-sub);margin:0;">
          <input type="radio" name="q_${q.id}" value="${esc(o)}" style="accent-color:var(--primary);"> ${esc(o)}
        </label>`).join('')}
    </div>`;
  } else if (q.type === 'fill') {
    inputHtml = `<input name="q_${q.id}" placeholder="请填写答案" style="margin-top:10px;width:100%;border:1.5px solid #e2e8f0;border-radius:12px;padding:9px 12px;font-size:0.88rem;font-family:inherit;outline:none;">`;
  } else {
    inputHtml = `<textarea name="q_${q.id}" placeholder="请输入答案" rows="3" style="margin-top:10px;width:100%;border:1.5px solid #e2e8f0;border-radius:12px;padding:9px 12px;font-size:0.88rem;font-family:inherit;resize:vertical;outline:none;"></textarea>`;
  }
  const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' }[q.type] || q.type;
  return `<div style="padding:14px 0;border-bottom:1px solid var(--border-subtle);">
    <div style="font-weight:600;line-height:1.6;">${badge(typeLabel, 'indigo')} <span style="margin-left:4px;">${no}. ${esc(q.content)}</span></div>
    ${inputHtml}
  </div>`;
}

function answerPanel(hw, qs) {
  return `<div class="ans-panel" data-ans="${hw.id}" style="display:none;margin-top:14px;">
    <div class="card" style="background:#f8fafc;">
      <div class="card-title"><i class="fas fa-edit"></i>作答：${esc(hw.title)}</div>
      ${qs.map((q, i) => renderQuestion(q, i + 1)).join('')}
      <div style="margin-top:14px;display:flex;gap:10px;justify-content:flex-end;">
        <button class="btn btn-outline btn-sm" data-close-ans="${hw.id}">取消</button>
        <button class="btn btn-primary btn-sm" data-submit-hw="${hw.id}"><i class="fas fa-paper-plane"></i>提交作业</button>
      </div>
    </div>
  </div>`;
}

function studentHomework(user, dateSel) {
  const db = getDB();
  const today = todayStr();
  const isAll = dateSel === 'all';
  const sel = dateSel || today;

  const hwRows = db.prepare(`
    SELECT h.*, s.name AS subject_name, s.color AS subject_color,
      sub.id AS sub_id, sub.status AS sub_status, sub.score AS sub_score
    FROM homework h
    JOIN subjects s ON s.id = h.subject_id
    LEFT JOIN submissions sub ON sub.homework_id = h.id AND sub.student_id = ?
    WHERE h.class_id = ?${isAll ? '' : " AND substr(h.created_at, 1, 10) = ?"}
    ORDER BY h.deadline ASC`).all(...(isAll ? [user.id, user.class_id] : [user.id, user.class_id, sel]));

  const todoIds = hwRows.filter((h) => !h.sub_id).map((h) => h.id);
  const questionsByHw = {};
  for (const id of todoIds) {
    questionsByHw[id] = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(id);
  }

  const statusMeta = {
    todo: ['待完成', 'amber'],
    pending: ['待批改', 'blue'],
    graded: ['已批改', 'green'],
  };

  const cards = hwRows.length ? hwRows.map((h) => {
    const status = !h.sub_id ? 'todo' : (h.sub_status === 'graded' ? 'graded' : 'pending');
    const [label, color] = statusMeta[status];
    const isPhoto = h.type === 'photo';
    const scoreHtml = status === 'graded'
      ? `<div style="text-align:right;"><div style="font-size:1.4rem;font-weight:800;color:var(--primary);">${h.sub_score}</div><div style="font-size:0.72rem;color:var(--text-mute);">得分 / ${h.total_score}</div></div>`
      : '';
    const actionHtml = status === 'todo'
      ? (isPhoto
        ? `<label class="btn btn-primary btn-sm" style="cursor:pointer;margin:0;"><i class="fas fa-camera"></i>拍照上传<input type="file" accept="image/*" class="hw-photo-input" data-hw="${h.id}" style="display:none;"></label>`
        : `<button class="btn btn-primary btn-sm" data-open-ans="${h.id}"><i class="fas fa-play"></i>开始作答</button>`)
      : `<a class="btn btn-ghost btn-sm" href="/student/homework/detail?id=${h.id}"><i class="fas fa-eye"></i>查看详情</a>`;

    return `<div class="hw-item" data-status="${status}" data-subject="${h.subject_id}" style="background:#fff;border:1px solid var(--border);border-radius:16px;padding:16px 18px;display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
      <div style="flex:1;min-width:220px;">
        <div style="font-weight:700;font-size:0.95rem;">${esc(h.title)} ${isPhoto ? badge('图片作业', 'blue') : ''}</div>
        <div style="color:var(--text-mute);font-size:0.78rem;margin-top:4px;">${subjTag(h.subject_name, h.subject_color)} · 截止 ${esc(fmtDate(h.deadline).slice(0, 16))}${isPhoto ? ' · 拍照上传孩子的作答' : ''}</div>
      </div>
      ${badge(label, color)}
      ${scoreHtml}
      <div style="display:flex;gap:8px;align-items:center;">${actionHtml}</div>
      <div class="hw-photo-status" style="width:100%;font-size:0.82rem;"></div>
      ${status === 'todo' && !isPhoto ? answerPanel(h, questionsByHw[h.id] || []) : ''}
    </div>`;
  }).join('') : emptyState(isAll ? '暂无作业' : '该日期暂无作业，可切换日期或点「全部历史」查看');

  const dateFilterHtml = `<div class="card" style="padding:12px 16px;margin-bottom:12px;">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span style="font-weight:600;font-size:0.88rem;"><i class="fas fa-calendar-day" style="color:#2563eb;"></i> 作业日期</span>
      <input type="date" id="hwDateSel" value="${esc(isAll ? today : sel)}" onchange="location.href='?date='+this.value" style="border:1.5px solid #e2e8f0;border-radius:10px;padding:7px 10px;font-family:inherit;font-size:0.86rem;">
      <a class="btn btn-ghost btn-sm" href="?date=${today}" style="${!isAll && sel === today ? 'border-color:#2563eb;color:#2563eb;' : ''}">今天</a>
      <a class="btn btn-ghost btn-sm" href="?date=all" style="${isAll ? 'border-color:#2563eb;color:#2563eb;' : ''}">全部历史</a>
      <span style="color:var(--text-mute);font-size:0.8rem;">当前显示：${isAll ? '全部历史作业' : (sel === today ? '今天的作业' : sel + ' 的作业')}（共 ${hwRows.length} 份）</span>
    </div>
  </div>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">我的作业</div>
      <div class="ph-desc">默认展示今天的作业；可通过日期选择查看历史日期的作业。</div>
    </div>
  </div>

  ${dateFilterHtml}

  <div class="card" style="padding:16px 20px;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div class="chips" id="hwChips">${chips([{ key: 'all', label: '全部' }, { key: 'todo', label: '待完成' }, { key: 'pending', label: '待批改' }, { key: 'graded', label: '已批改' }], 'all')}</div>
      <div style="display:flex;align-items:center;gap:8px;"><i class="fas fa-filter" style="color:var(--text-mute);"></i>${subjectSelect(db, 'hwSubjectSelect')}</div>
    </div>
  </div>

  <div id="hwList" style="display:flex;flex-direction:column;gap:14px;margin-top:16px;">${cards}</div>`;

  const extraJs = `<script>
  (function () {
    function applyFilter() {
      var active = document.querySelector('#hwChips .chip.active');
      var status = active ? active.getAttribute('data-chip') : 'all';
      var subj = document.getElementById('hwSubjectSelect').value;
      document.querySelectorAll('#hwList .hw-item').forEach(function (el) {
        var okStatus = status === 'all' || el.getAttribute('data-status') === status;
        var okSubj = subj === 'all' || el.getAttribute('data-subject') === subj;
        el.style.display = (okStatus && okSubj) ? '' : 'none';
      });
    }
    var chipsBox = document.getElementById('hwChips');
    if (chipsBox) chipsBox.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-chip]');
      if (!chip) return;
      chipsBox.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      chip.classList.add('active');
      applyFilter();
    });
    var sel = document.getElementById('hwSubjectSelect');
    if (sel) sel.addEventListener('change', applyFilter);
    document.querySelectorAll('[data-open-ans]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var panel = document.querySelector('.ans-panel[data-ans="' + btn.getAttribute('data-open-ans') + '"]');
        if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
      });
    });
    document.querySelectorAll('[data-close-ans]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var panel = document.querySelector('.ans-panel[data-ans="' + btn.getAttribute('data-close-ans') + '"]');
        if (panel) panel.style.display = 'none';
      });
    });
    document.querySelectorAll('[data-submit-hw]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var hwId = btn.getAttribute('data-submit-hw');
        var panel = document.querySelector('.ans-panel[data-ans="' + hwId + '"]');
        if (!panel) return;
        var answers = [];
        var seen = {};
        panel.querySelectorAll('[name^="q_"]').forEach(function (el) {
          if (el.type === 'radio') { if (!el.checked) return; }
          var qid = el.name.replace('q_', '');
          if (seen[qid]) return;
          seen[qid] = 1;
          answers.push({ question_id: parseInt(qid, 10), answer: el.value });
        });
        if (!answers.length) { alert('请先完成作答再提交'); return; }
        btn.disabled = true; btn.textContent = '批改中…';
        fetch('/api/homework/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ homework_id: parseInt(hwId, 10), answers: answers })
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (d.success) {
            var panel = document.querySelector('.ans-panel[data-ans="' + hwId + '"]');
            if (panel) {
              panel.innerHTML = '<div style="background:#d1fae5;border:1px solid #a7f3d0;border-radius:14px;padding:18px 20px;text-align:center;">' +
                '<div style="font-size:1rem;color:#065f46;font-weight:700;"><i class="fas fa-circle-check" style="margin-right:6px;"></i>AI 批改完成</div>' +
                '<div style="font-size:1.6rem;font-weight:800;color:#065f46;margin:6px 0;">' + d.score + ' <small style="font-size:0.9rem;">/ ' + d.total + '</small></div>' +
                '<div style="color:#065f46;font-size:0.82rem;">正在刷新，请稍候…</div></div>';
            }
            setTimeout(function () { location.reload(); }, 1500);
          } else {
            alert('提交失败：' + (d.error || '请重试'));
            btn.disabled = false; btn.textContent = '提交作业';
          }
        }).catch(function () { alert('网络错误，请重试'); btn.disabled = false; btn.textContent = '提交作业'; });
      });
    });

    // 图片作业：家长/学生拍照上传 → AI 按题目批改
    document.querySelectorAll('.hw-photo-input').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        var hwId = inp.getAttribute('data-hw');
        var holder = inp.closest('.hw-item');
        var statusEl = holder ? holder.querySelector('.hw-photo-status') : null;
        if (statusEl) { statusEl.textContent = '正在上传并 AI 批改，请稍候…'; statusEl.style.color = '#2563eb'; }
        (async function () {
          try {
            var comp = await AIUpload.compressToDataUrl(f, { maxDim: 2200, maxBytes: 950 * 1024 });
            if (statusEl) statusEl.textContent = '照片已压缩 ' + Math.round(comp.originalBytes / 1024) + 'KB → ' + Math.round(comp.bytes / 1024) + 'KB，正在 AI 批改…';
            var resp = await fetch('/api/homework/photo-submit', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ homework_id: parseInt(hwId, 10), dataUrl: comp.dataUrl })
            });
            var d = await AIUpload.readJsonResponse(resp);
            if (d.success) {
              if (statusEl) { statusEl.textContent = '批改完成：' + d.score + ' / ' + d.total + ' 分，正在刷新…'; statusEl.style.color = '#059669'; }
              setTimeout(function () { location.reload(); }, 1200);
            } else {
              if (statusEl) { statusEl.textContent = '提交失败：' + (d.error || '请重试'); statusEl.style.color = '#dc2626'; }
              inp.value = '';
            }
          } catch (err) {
            if (statusEl) statusEl.textContent = '提交失败：' + AIUpload.describeError(err);
            inp.value = '';
          }
        })();
      });
    });
  })();
  </script>`;

  return shell(user, { title: '我的作业', active: 'homework', body, extraJs });
}

// ---------- 我的作业详情（查看已批改结果） ----------
function studentHomeworkDetail(user, id) {
  const db = getDB();
  const hw = db.prepare('SELECT * FROM homework WHERE id = ?').get(id);
  if (!hw || hw.class_id !== user.class_id) return null;
  const sub = db.prepare('SELECT * FROM submissions WHERE homework_id = ? AND student_id = ?').get(hw.id, user.id);
  if (!sub) return null;

  const subj = db.prepare('SELECT * FROM subjects WHERE id = ?').get(hw.subject_id);
  const questions = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(hw.id);
  const answers = db.prepare('SELECT * FROM submission_answers WHERE submission_id = ?').all(sub.id);
  const answerMap = {};
  for (const a of answers) answerMap[a.question_id] = a;

  const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' };
  const pct = hw.total_score ? Math.round(sub.score / hw.total_score * 100) : 0;

  const qItems = questions.length ? questions.map((q, i) => {
    const a = answerMap[q.id];
    const myAnswer = a ? (a.answer || '（未作答）') : '（未作答）';
    const correct = a ? a.correct === 1 : 0;
    const gotScore = a ? a.score : 0;
    const statusBadge = correct
      ? `<span class="badge badge-green"><i class="fas fa-check"></i>正确</span>`
      : `<span class="badge badge-red"><i class="fas fa-xmark"></i>错误</span>`;
    let opts = '';
    if (q.options) { try { opts = JSON.parse(q.options).map((o) => esc(o)).join(' / '); } catch {} }
    return `<div style="padding:14px 0;border-bottom:1px solid var(--border-subtle);">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
        <div style="font-weight:600;line-height:1.6;flex:1;min-width:200px;">${badge(typeLabel[q.type] || q.type, 'indigo')} <span style="margin-left:4px;">${i + 1}. ${esc(q.content)}</span></div>
        <div style="display:flex;align-items:center;gap:8px;">${statusBadge}<span style="color:var(--text-mute);font-size:0.8rem;">${gotScore}/${q.score} 分</span></div>
      </div>
      ${opts ? `<div style="color:var(--text-sub);font-size:0.82rem;margin-top:6px;">选项：${esc(opts)}</div>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:10px;">
        <div style="flex:1;min-width:180px;background:${correct ? '#d1fae5' : '#fef2f2'};border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:${correct ? '#065f46' : '#b91c1c'};margin-bottom:3px;">我的答案</div>
          <div style="font-weight:600;color:${correct ? '#065f46' : '#b91c1c'};">${esc(myAnswer)}</div>
        </div>
        <div style="flex:1;min-width:180px;background:#f1f5f9;border-radius:10px;padding:9px 12px;">
          <div style="font-size:0.72rem;color:#475569;margin-bottom:3px;">正确答案</div>
          <div style="font-weight:600;color:#0f172a;">${esc(q.answer || '—')}</div>
        </div>
      </div>
      ${q.analysis ? `<div style="margin-top:8px;color:var(--text-sub);font-size:0.8rem;line-height:1.6;"><i class="fas fa-lightbulb" style="color:var(--amber);margin-right:5px;"></i>${esc(q.analysis)}</div>` : ''}
    </div>`;
  }).join('') : emptyState('暂无题目');

  const photoHtml = sub.image_path ? `<div class="card" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-camera"></i>上传的作业照片</div>
    <img src="${esc(sub.image_path)}" alt="作业照片" style="max-width:520px;width:100%;border-radius:12px;border:1px solid var(--border-subtle);display:block;">
  </div>` : '';

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">${esc(hw.title)}</div>
      <div class="ph-desc">${esc(subj ? subj.name : '')} · 提交于 ${esc(fmtDate(sub.submitted_at))}</div>
    </div>
    <a class="btn btn-outline" href="/student/homework"><i class="fas fa-arrow-left"></i>返回作业</a>
  </div>

  <div class="card" style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:16px;">
    ${donutChart({ value: Math.round(sub.score), max: hw.total_score, size: 110, color: pct >= 85 ? '#10b981' : (pct < 60 ? '#ef4444' : '#667eea'), label: '得分' })}
    <div>
      <div style="font-size:1.6rem;font-weight:800;">${sub.score} <small style="font-size:0.95rem;color:var(--text-mute);">/ ${hw.total_score}</small></div>
      <div style="color:var(--text-sub);font-size:0.86rem;margin-top:4px;">正确率 ${pct}%</div>
      <div style="margin-top:8px;">${badge(sub.status === 'graded' ? '已批改' : '待批改', sub.status === 'graded' ? 'green' : 'blue')}</div>
    </div>
  </div>

  ${photoHtml}

  <div class="card">
    <div class="card-title"><i class="fas fa-circle-question"></i>作答详情</div>
    ${qItems}
  </div>`;

  return shell(user, { title: hw.title, active: 'homework', body });
}

// ---------- 3. 成绩查询 ----------
function studentGrades(user) {
  const db = getDB();
  const exams = db.prepare('SELECT * FROM exam_records WHERE student_id = ? ORDER BY exam_date ASC').all(user.id);
  const examCount = exams.length;
  const avgScore = avg(exams.map((r) => r.score));
  const bestScore = exams.length ? Math.max(...exams.map((r) => r.score)) : 0;
  const [level, levelColor] = levelOf(avgScore);

  const subjectStats = db.prepare(`
    SELECT r.subject_id, s.name, s.color, COUNT(*) cnt, AVG(r.score) avg_score, MAX(r.score) max_score
    FROM exam_records r JOIN subjects s ON s.id = r.subject_id
    WHERE r.student_id = ? GROUP BY r.subject_id ORDER BY avg_score DESC`).all(user.id);

  const allExams = db.prepare(`
    SELECT r.*, s.name AS subject_name, s.color AS subject_color
    FROM exam_records r JOIN subjects s ON s.id = r.subject_id
    WHERE r.student_id = ? ORDER BY r.exam_date DESC`).all(user.id);

  const subjectRows = subjectStats.length ? subjectStats.map((s) => {
    const pct = Math.round(s.avg_score);
    return `<tr>
      <td>${subjTag(s.name, s.color)}</td>
      <td>${s.cnt}</td>
      <td><span style="font-weight:700;">${s.max_score}</span></td>
      <td style="min-width:140px;">${pbar(pct, pctColor(pct))}<div style="font-size:0.72rem;color:var(--text-mute);margin-top:4px;">掌握度 ${Math.round(s.avg_score)}%</div></td>
    </tr>`;
  }).join('') : `<tr><td colspan="4">${emptyState('暂无成绩')}</td></tr>`;

  const listRows = allExams.length ? allExams.map((r) => {
    const [lv, lc] = levelOf(r.score);
    return `<tr>
      <td style="color:var(--text-mute);">${esc(String(r.exam_date || '').slice(0, 10))}</td>
      <td>${subjTag(r.subject_name, r.subject_color)}</td>
      <td>${esc(r.exam_name)}</td>
      <td><span style="font-weight:700;">${r.score}</span><span style="color:var(--text-mute);">/${r.total}</span></td>
      <td>${badge(lv, lc)}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="5">${emptyState('暂无成绩')}</td></tr>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">成绩查询</div>
      <div class="ph-desc">查看历次考试成绩与各科掌握情况。</div>
    </div>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '考试次数', value: examCount, unit: '次', icon: 'fa-file-signature', bg: '#667eea' })}
    ${kpiCard({ label: '平均成绩', value: avgScore, unit: '分', icon: 'fa-chart-line', bg: '#10b981' })}
    ${kpiCard({ label: '最佳成绩', value: bestScore, unit: '分', icon: 'fa-trophy', bg: '#f59e0b' })}
    ${kpiCard({ label: '学习等级', value: level, icon: 'fa-graduation-cap', bg: '#8b5cf6' })}
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-line"></i>成绩趋势</div>
      ${trendChart(exams, 'gradeTrend')}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-magnifying-glass-chart"></i>各科分析</div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>科目</th><th>考试次数</th><th>最高分</th><th>掌握程度</th></tr></thead>
        <tbody>${subjectRows}</tbody>
      </table></div>
    </div>
  </div>

  <div class="card" style="margin-top:16px;">
    <div class="card-title"><i class="fas fa-list"></i>成绩列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>日期</th><th>科目</th><th>考试名称</th><th>成绩</th><th>等级</th></tr></thead>
      <tbody>${listRows}</tbody>
    </table></div>
  </div>`;

  return shell(user, { title: '成绩查询', active: 'grades', body });
}

// ---------- 4. 错题本 ----------
function studentWrong(user) {
  const db = getDB();
  const wrongTotal = db.prepare('SELECT COUNT(*) c FROM wrong_questions WHERE student_id = ?').get(user.id).c;
  const todayNew = db.prepare('SELECT COUNT(*) c FROM wrong_questions WHERE student_id = ? AND created_at = ?').get(user.id, todayStr()).c;
  const subjectCount = db.prepare('SELECT COUNT(DISTINCT subject_id) c FROM wrong_questions WHERE student_id = ?').get(user.id).c;

  const wrongRows = db.prepare(`
    SELECT wq.*, q.content, q.answer AS correct_answer, q.type, q.analysis,
      s.name AS subject_name, s.color AS subject_color,
      (SELECT sa.answer FROM submission_answers sa
         JOIN submissions sub ON sub.id = sa.submission_id
         WHERE sa.question_id = wq.question_id AND sub.student_id = wq.student_id LIMIT 1) AS my_answer
    FROM wrong_questions wq
    LEFT JOIN questions q ON q.id = wq.question_id
    LEFT JOIN subjects s ON s.id = wq.subject_id
    WHERE wq.student_id = ?
    ORDER BY wq.created_at DESC, wq.id DESC`).all(user.id);

  const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' };

  const items = wrongRows.length ? wrongRows.map((w, i) => {
    const myAns = w.my_answer || '（未记录）';
    return `<div class="wrong-item" data-subject="${w.subject_id || '0'}" style="background:#fff;border:1px solid var(--border);border-radius:16px;padding:16px 18px;margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:8px;">${subjTag(w.subject_name || '综合', w.subject_color || '#94a3b8')}${w.type ? badge(typeLabel[w.type] || w.type, 'indigo') : ''}</div>
        <span style="color:var(--text-mute);font-size:0.76rem;">来源：${esc(w.source || '—')} · ${esc(String(w.created_at || '').slice(0, 10))}</span>
      </div>
      <div style="font-weight:600;line-height:1.6;margin-bottom:12px;">${i + 1}. ${esc(w.content || '（题干缺失）')}</div>
      <div style="display:flex;flex-wrap:wrap;gap:16px;">
        <div style="flex:1;min-width:160px;background:#fef2f2;border-radius:12px;padding:10px 14px;">
          <div style="font-size:0.72rem;color:#b91c1c;margin-bottom:4px;"><i class="fas fa-xmark" style="margin-right:4px;"></i>我的答案</div>
          <div style="color:#b91c1c;font-weight:600;">${esc(myAns)}</div>
        </div>
        <div style="flex:1;min-width:160px;background:#d1fae5;border-radius:12px;padding:10px 14px;">
          <div style="font-size:0.72rem;color:#065f46;margin-bottom:4px;"><i class="fas fa-check" style="margin-right:4px;"></i>正确答案</div>
          <div style="color:#065f46;font-weight:600;">${esc(w.correct_answer || '—')}</div>
        </div>
      </div>
      ${w.analysis ? `<div style="margin-top:10px;color:var(--text-sub);font-size:0.82rem;line-height:1.6;"><i class="fas fa-lightbulb" style="color:var(--amber);margin-right:6px;"></i>解析：${esc(w.analysis)}</div>` : ''}
    </div>`;
  }).join('') : emptyState('暂无错题，继续保持！');

  // 随机练习所需数据
  const practiceData = wrongRows.map((w) => ({
    content: w.content || '（题干缺失）',
    answer: w.correct_answer || '—',
    source: w.source || '—',
  }));

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">错题本</div>
      <div class="ph-desc">收录你的错题，查漏补缺、精准提分。</div>
    </div>
    <button class="btn btn-primary" id="randomBtn"><i class="fas fa-shuffle"></i>随机练习</button>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '错题总数', value: wrongTotal, unit: '道', icon: 'fa-triangle-exclamation', bg: '#ef4444' })}
    ${kpiCard({ label: '今日新增', value: todayNew, unit: '道', icon: 'fa-plus', bg: '#f59e0b' })}
    ${kpiCard({ label: '涉及科目', value: subjectCount, unit: '科', icon: 'fa-layer-group', bg: '#8b5cf6' })}
  </div>

  <div class="card" id="practicePanel" style="display:none;margin-bottom:16px;border-left:4px solid var(--primary);">
    <div class="card-title"><i class="fas fa-shuffle"></i>随机练习</div>
    <div id="prContent" style="font-weight:600;line-height:1.6;"></div>
    <div id="prSource" style="color:var(--text-mute);font-size:0.78rem;margin-top:4px;"></div>
    <div id="prAnswer" style="display:none;margin-top:10px;background:#d1fae5;border-radius:12px;padding:10px 14px;color:#065f46;font-weight:600;"></div>
    <div style="margin-top:14px;display:flex;gap:10px;">
      <button class="btn btn-outline btn-sm" id="showAnsBtn"><i class="fas fa-eye"></i>显示答案</button>
      <button class="btn btn-ghost btn-sm" id="nextBtn"><i class="fas fa-arrow-rotate-right"></i>下一题</button>
    </div>
  </div>

  <div class="card" style="padding:16px 20px;">
    <div class="chips" id="wrongChips">${subjectChips(db, 'all')}</div>
  </div>

  <div id="wrongList" style="margin-top:16px;">${items}</div>`;

  const extraJs = `<script>
  (function () {
    var WRONG = ${safeJson(practiceData)};
    function pick() {
      if (!WRONG.length) { alert('暂无错题'); return; }
      var idx = Math.floor(Math.random() * WRONG.length);
      var q = WRONG[idx];
      document.getElementById('prContent').textContent = q.content;
      document.getElementById('prSource').textContent = '来源：' + q.source;
      var ans = document.getElementById('prAnswer');
      ans.textContent = '正确答案：' + q.answer;
      ans.style.display = 'none';
      document.getElementById('practicePanel').style.display = 'block';
    }
    document.getElementById('randomBtn').addEventListener('click', pick);
    document.getElementById('showAnsBtn').addEventListener('click', function () {
      document.getElementById('prAnswer').style.display = '';
    });
    document.getElementById('nextBtn').addEventListener('click', pick);
    var box = document.getElementById('wrongChips');
    box.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-chip]');
      if (!chip) return;
      box.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      chip.classList.add('active');
      var subj = chip.getAttribute('data-chip');
      document.querySelectorAll('#wrongList .wrong-item').forEach(function (el) {
        var ok = subj === 'all' || el.getAttribute('data-subject') === subj;
        el.style.display = ok ? '' : 'none';
      });
    });
  })();
  </script>`;

  return shell(user, { title: '错题本', active: 'wrong', body, extraJs });
}

// ---------- 5. 学习报告 ----------
function studentReport(user) {
  const db = getDB();
  const doneHw = db.prepare("SELECT COUNT(*) c FROM submissions WHERE student_id = ? AND status = 'graded'").get(user.id).c;
  const studyMinutes = db.prepare('SELECT COALESCE(SUM(minutes),0) m FROM reading_records WHERE student_id = ?').get(user.id).m;
  const wrongCount = db.prepare('SELECT COUNT(*) c FROM wrong_questions WHERE student_id = ?').get(user.id).c;
  const exams = db.prepare('SELECT * FROM exam_records WHERE student_id = ? ORDER BY exam_date ASC').all(user.id);
  const avgScore = avg(exams.map((r) => r.score));
  const [level, levelColor] = levelOf(avgScore);

  const subjectStats = db.prepare(`
    SELECT r.subject_id, s.name, s.color, COUNT(*) cnt, AVG(r.score) avg_score
    FROM exam_records r JOIN subjects s ON s.id = r.subject_id
    WHERE r.student_id = ? GROUP BY r.subject_id ORDER BY avg_score DESC`).all(user.id);

  const subjRows = subjectStats.length ? subjectStats.map((s) => {
    const pct = Math.round(s.avg_score);
    return `<div style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span style="font-weight:600;font-size:0.88rem;">${subjTag(s.name, s.color)}</span>
        <span style="color:var(--text-sub);font-size:0.82rem;">${Math.round(s.avg_score)} 分</span>
      </div>
      ${pbar(pct, pctColor(pct))}
    </div>`;
  }).join('') : emptyState('暂无成绩数据');

  // 依据数据生成学习建议
  const suggestions = ['坚持每日错题复盘，考前重点复习错题本中的薄弱知识点。'];
  if (subjectStats.length) {
    const weakest = subjectStats[subjectStats.length - 1];
    if (weakest.avg_score < 80) suggestions.unshift(`「${weakest.name}」当前掌握度偏低，建议加强基础概念与典型题训练。`);
  }
  if (wrongCount > 3) suggestions.push('错题数量偏多，建议建立错题归因习惯，标注错误类型并定期重做。');
  suggestions.push('合理规划学习时间，保持每天固定的晨读与练习时段，稳步提升。');

  const adviceHtml = suggestions.map((s) => `<li style="margin-bottom:6px;">${esc(s)}</li>`).join('');

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">学习报告</div>
      <div class="ph-desc">基于你的学习数据生成的个性化诊断报告。</div>
    </div>
    <button class="btn btn-primary" id="genReportBtn"><i class="fas fa-file-export"></i>生成报告</button>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '完成作业', value: doneHw, unit: '份', icon: 'fa-circle-check', bg: '#10b981' })}
    ${kpiCard({ label: '学习时长', value: studyMinutes, unit: '分钟', icon: 'fa-clock', bg: '#667eea' })}
    ${kpiCard({ label: '错题数量', value: wrongCount, unit: '道', icon: 'fa-triangle-exclamation', bg: '#ef4444' })}
    ${kpiCard({ label: '学习等级', value: level, icon: 'fa-graduation-cap', bg: '#8b5cf6' })}
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-line"></i>成绩趋势</div>
      ${trendChart(exams, 'reportTrend')}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-pie"></i>综合得分</div>
      <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
        ${donutChart({ value: avgScore, max: 100, size: 130, color: '#667eea', label: '平均分 / 100' })}
        <div>
          <div style="font-size:0.86rem;color:var(--text-sub);margin-bottom:6px;">当前等级</div>
          <div style="font-size:1.5rem;font-weight:800;">${badge(level, levelColor)}</div>
          <div style="color:var(--text-mute);font-size:0.8rem;margin-top:8px;">${esc(user.name)} · 共 ${exams.length} 次考试</div>
        </div>
      </div>
    </div>
  </div>

  <div class="grid-2" style="margin-top:16px;">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-simple"></i>各科表现</div>
      ${subjRows}
    </div>
    <div class="card">
      <div style="background:#eef2ff;border-left:4px solid var(--primary);border-radius:12px;padding:16px 18px;">
        <div style="font-weight:700;margin-bottom:10px;"><i class="fas fa-lightbulb" style="color:var(--primary);margin-right:6px;"></i>学习建议</div>
        <ul style="margin:0;padding-left:18px;color:var(--text-sub);line-height:1.8;font-size:0.88rem;">${adviceHtml}</ul>
      </div>
    </div>
  </div>`;

  const extraJs = `<script>
  document.getElementById('genReportBtn').addEventListener('click', function () { toast('学习报告已生成，可点击浏览器「打印」导出 PDF'); window.print(); });
  </script>`;

  return shell(user, { title: '学习报告', active: 'report', body, extraJs });
}

// ---------- 6. 视频课程 ----------
function studentVideo(user) {
  const db = getDB();
  const courses = db.prepare(`
    SELECT v.*, s.name AS subject_name, s.color AS subject_color
    FROM video_courses v LEFT JOIN subjects s ON s.id = v.subject_id
    ORDER BY v.hot DESC, v.plays DESC`).all();

  const cards = courses.length ? courses.map((c) => `
    <div class="video-card" data-subject="${c.subject_id || '0'}" data-hot="${c.hot ? '1' : '0'}" style="background:#fff;border:1px solid var(--border);border-radius:16px;overflow:hidden;box-shadow:var(--shadow-sm);">
      <div class="cover" data-play="${esc(c.title)}" style="position:relative;cursor:pointer;">
        <img src="${esc(c.cover || '')}" alt="${esc(c.title)}" style="width:100%;height:140px;object-fit:cover;display:block;">
        <div class="cover-mask" style="position:absolute;inset:0;background:rgba(15,23,42,0.25);display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .2s;">
          <span style="width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,0.92);display:flex;align-items:center;justify-content:center;color:var(--primary);"><i class="fas fa-play" style="margin-left:3px;"></i></span>
        </div>
        <span style="position:absolute;right:10px;bottom:10px;background:rgba(15,23,42,0.75);color:#fff;font-size:0.72rem;padding:3px 8px;border-radius:8px;">${esc(c.duration || '')}</span>
        ${c.hot ? `<span style="position:absolute;left:10px;top:10px;">${badge('热门', 'red')}</span>` : ''}
      </div>
      <div style="padding:14px 16px;">
        <div style="font-weight:700;font-size:0.92rem;line-height:1.4;min-height:40px;">${esc(c.title)}</div>
        <div style="color:var(--text-mute);font-size:0.78rem;margin-top:6px;">${subjTag(c.subject_name || '综合', c.subject_color || '#94a3b8')} · ${esc(c.teacher || '')}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;">
          <span style="color:var(--text-mute);font-size:0.76rem;"><i class="fas fa-play" style="margin-right:4px;"></i>${c.plays} 次播放</span>
          <button class="btn btn-ghost btn-sm" data-fav="${c.id}"><i class="far fa-heart"></i>收藏</button>
        </div>
      </div>
    </div>`).join('') : emptyState('暂无视频课程');

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">视频课程</div>
      <div class="ph-desc">精选名师课程，随时随地点开学习。</div>
    </div>
  </div>

  <div class="card" style="padding:16px 20px;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div class="chips" id="videoChips">${subjectChips(db, 'all')}</div>
      <div class="form-check form-switch" style="display:flex;align-items:center;gap:8px;margin:0;">
        <input class="form-check-input" type="checkbox" role="switch" id="hotSwitch" style="cursor:pointer;">
        <label class="form-check-label" for="hotSwitch" style="font-size:0.85rem;color:var(--text-sub);cursor:pointer;">热门推荐</label>
      </div>
    </div>
  </div>

  <div id="videoGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px;margin-top:16px;">${cards}</div>`;

  const extraJs = `<script>
  (function () {
    var hot = document.getElementById('hotSwitch');
    function applyFilter() {
      var active = document.querySelector('#videoChips .chip.active');
      var subj = active ? active.getAttribute('data-chip') : 'all';
      var onlyHot = hot.checked;
      document.querySelectorAll('#videoGrid .video-card').forEach(function (el) {
        var okS = subj === 'all' || el.getAttribute('data-subject') === subj;
        var okH = !onlyHot || el.getAttribute('data-hot') === '1';
        el.style.display = (okS && okH) ? '' : 'none';
      });
    }
    var box = document.getElementById('videoChips');
    box.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-chip]');
      if (!chip) return;
      box.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('active'); });
      chip.classList.add('active');
      applyFilter();
    });
    hot.addEventListener('change', applyFilter);
    document.querySelectorAll('[data-play]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showModal(btn.getAttribute('data-play'), '<div style="text-align:center;"><div style="background:#0f172a;border-radius:12px;padding:60px 20px;color:#fff;"><i class="fas fa-play-circle" style="font-size:3rem;color:#4f7cf7;"></i><div style="margin-top:14px;font-weight:600;">' + btn.getAttribute('data-play') + '</div><div style="color:#94a3b8;font-size:0.8rem;margin-top:6px;">课程视频播放（本地版未内置真实视频流）</div></div></div>');
      });
      btn.addEventListener('mouseenter', function () { btn.querySelector('.cover-mask').style.opacity = '1'; });
      btn.addEventListener('mouseleave', function () { btn.querySelector('.cover-mask').style.opacity = '0'; });
    });
    document.querySelectorAll('[data-fav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var isFav = btn.getAttribute('data-faved') === '1';
        btn.setAttribute('data-faved', isFav ? '0' : '1');
        btn.innerHTML = isFav ? '<i class="far fa-heart"></i>收藏' : '<i class="fas fa-heart"></i>已收藏';
        if (!isFav) btn.style.color = 'var(--red)';
        else btn.style.color = '';
      });
    });
  })();
  </script>`;

  return shell(user, { title: '视频课程', active: 'video', body, extraJs });
}

// ---------- 分发器 ----------
function renderPage(user, pathname) {
  switch (pathname) {
    case '/student/dashboard': return studentDashboard(user);
    case '/student/homework': return studentHomework(user);
    case '/student/grades': return studentGrades(user);
    case '/student/wrong': return studentWrong(user);
    case '/student/report': return studentReport(user);
    case '/student/video': return studentVideo(user);
    default: return null;
  }
}

module.exports = {
  studentDashboard, studentHomework, studentGrades,
  studentWrong, studentReport, studentVideo, studentHomeworkDetail, renderPage,
  setParentContext, clearParentContext,
};
