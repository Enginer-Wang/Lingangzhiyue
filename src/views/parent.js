'use strict';
const { getDB } = require('../db');
const { pageShell, kpiCard, badge, pbar, emptyState, avatar, lineChart, donutChart } = require('../render');
const { escapeHtml, todayStr } = require('../util');

// 家长端：家长的孩子关系存于 parent_children(parent_id, student_id)
function childrenOf(user) {
  const db = getDB();
  return db.prepare(`
    SELECT u.*, c.name AS class_name, c.grade AS grade_name
    FROM parent_children pc
    JOIN users u ON u.id = pc.student_id
    LEFT JOIN classes c ON c.id = u.class_id
    WHERE pc.parent_id = ?
    ORDER BY pc.id`).all(user.id);
}

function levelOf(score) {
  if (score >= 90) return '优秀';
  if (score >= 80) return '良好';
  if (score >= 70) return '中等';
  if (score >= 60) return '合格';
  return '待提升';
}

function accOf(studentId) {
  const db = getDB();
  const r = db.prepare("SELECT AVG(score) a, COUNT(*) c FROM submissions WHERE student_id = ? AND status = 'graded'").get(studentId);
  return { count: r.c || 0, acc: Math.round(r.a || 0) };
}

// 各科表现（按 exam_records 聚合）
function subjectBars(studentId) {
  const db = getDB();
  const rows = db.prepare(`
    SELECT s.name AS subject_name, AVG(e.score) AS avg_score
    FROM exam_records e JOIN subjects s ON s.id = e.subject_id
    WHERE e.student_id = ? GROUP BY s.id, s.name ORDER BY s.id`).all(studentId);
  if (!rows.length) return emptyState('暂无科目成绩');
  return rows.map((r) => {
    const s = r.avg_score == null ? 0 : Math.round(r.avg_score);
    const color = s >= 85 ? 'green' : (s >= 70 ? '' : 'warn');
    return `<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
      <div style="width:52px;font-weight:600;">${escapeHtml(r.subject_name)}</div>
      <div style="flex:1;">${pbar(s, color)}</div>
      <div style="width:54px;text-align:right;font-size:0.82rem;color:var(--text-sub);">${s}分</div>
    </div>`;
  }).join('');
}

// ---------------- 首页 ----------------
function parentHome(user) {
  const children = childrenOf(user);
  let body;
  if (!children.length) {
    body = `<div class="card">${emptyState('尚未绑定孩子，请前往「个人中心」添加')}</div>
      <div style="text-align:center;margin-top:16px;"><a class="btn btn-primary" href="/parent/profile"><i class="fas fa-user-plus"></i>去添加孩子</a></div>`;
  } else {
    body = homeBody(user, children[0]);
  }
  return pageShell({ user, role: 'parent', title: '孩子学习情况', active: 'home', body });
}

function homeBody(user, child) {
  const db = getDB();
  const { count: done, acc } = accOf(child.id);
  const pending = db.prepare(`
    SELECT COUNT(*) c FROM homework h
    WHERE h.class_id = ? AND h.status = 'published'
      AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.homework_id = h.id AND s.student_id = ?)`).get(child.class_id, child.id).c;
  const level = levelOf(acc);
  const exams = db.prepare(`
    SELECT e.*, s.name AS subject_name FROM exam_records e
    JOIN subjects s ON s.id = e.subject_id
    WHERE e.student_id = ? ORDER BY e.exam_date DESC, e.id DESC`).all(child.id);

  const examRows = exams.length ? exams.map((e) => `<tr>
      <td><div style="font-weight:600;">${escapeHtml(e.exam_name)}</div></td>
      <td>${badge(e.subject_name, 'indigo')}</td>
      <td><span style="font-weight:700;">${Math.round(e.score)}</span> / ${e.total}</td>
      <td style="color:var(--text-mute);">${escapeHtml(e.exam_date || '')}</td>
      <td><a class="btn btn-ghost btn-sm" href="/parent/paper"><i class="fas fa-file-lines"></i>查看原卷</a></td>
    </tr>`).join('') : `<tr><td colspan="5">${emptyState('暂无成绩记录')}</td></tr>`;

  const childCard = `
  <div class="card" style="margin-bottom:16px;">
    <div class="card-title"><i class="fas fa-child-reaching"></i>孩子信息</div>
    <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
      ${avatar({ name: child.name, avatar_hue: child.avatar_hue }, 'lg')}
      <div style="line-height:1.5;">
        <div style="font-weight:800;font-size:1.15rem;">${escapeHtml(child.name)}</div>
        <div style="color:var(--text-sub);font-size:0.86rem;">${escapeHtml(child.class_name || '未分班')} · 学号 ${escapeHtml(child.student_no || '—')}</div>
      </div>
      <div style="margin-left:auto;display:flex;gap:8px;">
        ${badge(child.grade_name || '—', 'blue')}
        ${badge('在读', 'green')}
      </div>
    </div>
  </div>`;

  return `
  <div class="page-head">
    <div>
      <div class="ph-title">孩子学习情况</div>
      <div class="ph-desc">${escapeHtml(child.name)}同学的学习概览，实时同步课堂数据。</div>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <a class="btn btn-primary" href="/parent/paper"><i class="fas fa-file-lines"></i>查看批改分析报告</a>
      <a class="btn btn-outline" href="/parent/report"><i class="fas fa-file-alt"></i>学情报告</a>
    </div>
  </div>

  ${childCard}

  <div class="kpi-grid">
    ${kpiCard({ label: '完成作业数', value: done, unit: '份', icon: 'fa-circle-check', bg: '#10b981' })}
    ${kpiCard({ label: '平均正确率', value: acc, unit: '%', icon: 'fa-bullseye', bg: '#667eea' })}
    ${kpiCard({ label: '待完成作业', value: pending, unit: '份', icon: 'fa-clock', bg: '#f59e0b' })}
    ${kpiCard({ label: '学习等级', value: level, icon: 'fa-medal', bg: '#8b5cf6' })}
  </div>

  <div class="grid-4" style="margin-top:16px;">
    <a class="card" href="/parent/homework" style="display:block;text-decoration:none;color:inherit;padding:16px 18px;"><i class="fas fa-pen-to-square" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">我的作业</div><div style="font-size:0.78rem;color:var(--text-sub);">替孩子作答提交</div></a>
    <a class="card" href="/parent/analysis" style="display:block;text-decoration:none;color:inherit;padding:16px 18px;"><i class="fas fa-wand-magic-sparkles" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">作业分析</div><div style="font-size:0.78rem;color:var(--text-sub);">自主上传作业照片分析</div></a>
    <a class="card" href="/parent/ai" style="display:block;text-decoration:none;color:inherit;padding:16px 18px;"><i class="fas fa-comments" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">AI 家长助手</div><div style="font-size:0.78rem;color:var(--text-sub);">学情 · 身心健康 · 亲子沟通</div></a>
    <a class="card" href="/parent/wrong" style="display:block;text-decoration:none;color:inherit;padding:16px 18px;"><i class="fas fa-book-open" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">错题本</div><div style="font-size:0.78rem;color:var(--text-sub);">错题复习与随机练习</div></a>
    <a class="card" href="/parent/report" style="display:block;text-decoration:none;color:inherit;padding:16px 18px;"><i class="fas fa-file-lines" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">学习报告</div><div style="font-size:0.78rem;color:var(--text-sub);">成绩趋势与学习建议</div></a>
    <a class="card" href="/parent/paper" style="display:block;text-decoration:none;color:inherit;padding:16px 18px;"><i class="fas fa-camera" style="color:#2563eb;"></i><div style="font-weight:700;margin-top:6px;">查看原卷</div><div style="font-size:0.78rem;color:var(--text-sub);">原卷图 + 逐题详解</div></a>
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-bar"></i>历史成绩列表<a class="ct-extra" href="/parent/paper">查看原卷分析 <i class="fas fa-arrow-right"></i></a></div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>考试名称</th><th>科目</th><th>成绩</th><th>日期</th><th></th></tr></thead>
        <tbody>${examRows}</tbody>
      </table></div>
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-layer-group"></i>各科表现</div>
      ${subjectBars(child.id)}
    </div>
  </div>`;
}

// ---------------- 学情报告 ----------------
function parentReport(user) {
  const children = childrenOf(user);
  let body;
  if (!children.length) {
    body = `<div class="card">${emptyState('尚未绑定孩子，暂无可查看的报告')}</div>`;
  } else {
    body = reportBody(user, children[0]);
  }
  return pageShell({ user, role: 'parent', title: '学情报告', active: 'report', body });
}

function reportBody(user, child) {
  const db = getDB();
  const { count: subCount, acc } = accOf(child.id);
  const best = db.prepare('SELECT MAX(score) b FROM exam_records WHERE student_id = ?').get(child.id).b || 0;
  const exams = db.prepare('SELECT * FROM exam_records WHERE student_id = ? ORDER BY exam_date ASC, id ASC').all(child.id);
  const points = exams.map((e) => Math.round(e.score));
  const labels = exams.map((e) => (e.exam_date || '').slice(5));
  const chart = points.length >= 2
    ? lineChart({ points, labels, id: 'parentTrend' })
    : emptyState('成绩趋势数据不足');

  const qtypes = [['选择题', 92], ['填空题', 85], ['解答题', 78]];
  const qtypeBars = qtypes.map(([n, p]) => `<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
      <div style="width:56px;font-weight:600;">${escapeHtml(n)}</div>
      <div style="flex:1;">${pbar(p, p >= 85 ? 'green' : (p >= 75 ? '' : 'warn'))}</div>
      <div style="width:54px;text-align:right;font-size:0.82rem;color:var(--text-sub);">${p}%</div>
    </div>`).join('');

  const advice = `
  <div class="card" style="background:#f8faff;border-left:4px solid var(--primary);">
    <div class="card-title" style="margin-bottom:8px;"><i class="fas fa-lightbulb"></i>学习建议</div>
    <ul style="margin:0;padding-left:18px;color:var(--text-sub);line-height:1.9;font-size:0.9rem;">
      <li>数学成绩稳步上升，建议坚持每日 20 分钟计算练习，巩固有理数运算与方程基础。</li>
      <li>语文阅读与解答题得分率偏低，建议每周精读 1-2 篇散文，积累赏析术语与答题规范。</li>
      <li>英语基础扎实，可适当增加听力与口语训练，培养语感与应试节奏。</li>
    </ul>
  </div>`;

  return `
  <div class="page-head">
    <div>
      <div class="ph-title">学情报告</div>
      <div class="ph-desc">${escapeHtml(child.name)}同学的综合学情分析，帮助您了解孩子的学习状态。</div>
    </div>
    <a class="btn btn-outline" href="/parent/home"><i class="fas fa-arrow-left"></i>返回首页</a>
  </div>

  <div class="kpi-grid">
    ${kpiCard({ label: '作业次数', value: subCount, unit: '次', icon: 'fa-pen-to-square', bg: '#667eea' })}
    ${kpiCard({ label: '平均正确率', value: acc, unit: '%', icon: 'fa-bullseye', bg: '#10b981' })}
    ${kpiCard({ label: '最佳成绩', value: Math.round(best), unit: '分', icon: 'fa-trophy', bg: '#f59e0b' })}
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title"><i class="fas fa-chart-line"></i>成绩趋势</div>
      ${chart}
    </div>
    <div class="card">
      <div class="card-title"><i class="fas fa-list-check"></i>题型得分率</div>
      ${qtypeBars}
    </div>
  </div>

  <div class="grid-2" style="margin-top:16px;">
    <div class="card">
      <div class="card-title"><i class="fas fa-layer-group"></i>各科表现</div>
      ${subjectBars(child.id)}
    </div>
    ${advice}
  </div>`;
}

// ---------------- 个人中心 ----------------
function parentProfile(user) {
  const children = childrenOf(user);
  const db = getDB();
  const school = db.prepare('SELECT * FROM schools ORDER BY id LIMIT 1').get();

  const infoCard = `
  <div class="card">
    <div class="card-title"><i class="fas fa-id-card"></i>家长信息</div>
    <div style="display:flex;align-items:center;gap:16px;">
      ${avatar(user, 'lg')}
      <div style="line-height:1.6;">
        <div style="font-weight:800;font-size:1.1rem;">${escapeHtml(user.name)}</div>
        <div style="color:var(--text-mute);font-size:0.82rem;">账号 ${escapeHtml(user.username || '—')} · ${escapeHtml(user.phone || '—')}</div>
        <div style="color:var(--text-mute);font-size:0.82rem;">所属学校 ${escapeHtml(school ? school.name : '—')}</div>
      </div>
      ${badge('家长', 'amber')}
    </div>
  </div>`;

  const addCard = `
  <div class="card">
    <div class="card-title"><i class="fas fa-user-plus"></i>添加孩子</div>
    <form onsubmit="event.preventDefault(); bindChild(this); return false;">
      <div class="field"><label>孩子姓名</label><input id="bindName" placeholder="请输入孩子姓名" required></div>
      <div class="field"><label>学号</label><input id="bindNo" placeholder="请输入学号" required></div>
      <div class="field"><label>验证方式</label>
        <select><option>通过学号验证</option><option>通过手机号验证</option></select>
      </div>
      <button class="btn btn-primary" type="submit"><i class="fas fa-user-plus"></i>添加孩子</button>
    </form>
  </div>`;

  const childrenRows = children.length ? children.map((c, i) => `
    <div class="child-row" data-name="${escapeHtml(c.name)}" style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--border-subtle);">
      ${avatar({ name: c.name, avatar_hue: c.avatar_hue }, 'sm')}
      <div style="flex:1;min-width:0;">
        <div style="font-weight:600;">${escapeHtml(c.name)}</div>
        <div style="color:var(--text-mute);font-size:0.78rem;">${escapeHtml(c.class_name || '未分班')} · 学号 ${escapeHtml(c.student_no || '—')}</div>
      </div>
      <span class="cur-badge" style="${i === 0 ? '' : 'display:none;'}">${badge('当前', 'green')}</span>
      <button class="btn btn-ghost btn-sm" onclick="setCurrentChild(this)">切换</button>
    </div>`).join('') : emptyState('尚未绑定孩子');

  const childrenCard = `
  <div class="card">
    <div class="card-title"><i class="fas fa-children"></i>我的孩子 <span class="ct-extra" id="curChildName">当前：${children.length ? escapeHtml(children[0].name) : '无'}</span></div>
    ${childrenRows}
  </div>`;

  const accountCard = `
  <div class="card">
    <div class="card-title"><i class="fas fa-key"></i>账号设置</div>
    <form onsubmit="event.preventDefault(); changePwd(this); return false;">
      <div class="field"><label>当前密码</label><input type="password" id="oldPwd" placeholder="请输入当前密码" required></div>
      <div class="field"><label>新密码</label><input type="password" id="newPwd" placeholder="请输入新密码" required></div>
      <div class="field"><label>确认新密码</label><input type="password" id="newPwd2" placeholder="再次输入新密码" required></div>
      <button class="btn btn-primary" type="submit"><i class="fas fa-floppy-disk"></i>保存修改</button>
    </form>
  </div>`;

  const extraJs = `<script>
window.bindChild = function(form){
  var name = document.getElementById('bindName').value.trim(), no = document.getElementById('bindNo').value.trim();
  if(!name || !no){ toast('请填写姓名与学号'); return; }
  fetch('/api/parent/bind',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:name,student_no:no})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('已绑定孩子 '+d.name); setTimeout(function(){location.reload();},600); } else { toast(d.error||'绑定失败'); } });
};
window.changePwd = function(form){
  var oldPwd=document.getElementById('oldPwd').value, newPwd=document.getElementById('newPwd').value, newPwd2=document.getElementById('newPwd2').value;
  if(newPwd !== newPwd2){ toast('两次新密码不一致'); return; }
  fetch('/api/parent/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({old_password:oldPwd,new_password:newPwd})}).then(function(r){return r.json();}).then(function(d){ if(d.success){ toast('密码修改成功'); form.reset(); } else { toast(d.error||'修改失败'); } });
};
function setCurrentChild(btn) {
  document.querySelectorAll('.child-row .cur-badge').forEach(function (b) { b.style.display = 'none'; });
  var row = btn.closest('.child-row');
  row.querySelector('.cur-badge').style.display = 'inline-flex';
  var name = row.getAttribute('data-name');
  var label = document.getElementById('curChildName');
  if (label) label.textContent = '当前：' + name;
}
</script>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">个人中心</div>
      <div class="ph-desc">管理您的个人信息与孩子绑定关系。</div>
    </div>
  </div>

  <div class="grid-2">
    <div>
      ${infoCard}
      ${addCard}
    </div>
    <div>
      ${childrenCard}
      ${accountCard}
    </div>
  </div>`;

  return pageShell({ user, role: 'parent', title: '个人中心', active: 'profile', body, extraJs });
}

// ---------------- 查看原卷 ----------------
function parentPaper(user, id, q = {}) {
  const children = childrenOf(user);
  if (!children.length) {
    return pageShell({ user, role: 'parent', title: '查看原卷', active: 'paper', body: `<div class="card">${emptyState('尚未绑定孩子')}</div>` });
  }
  const child = children[0];
  const db = getDB();

  // 单份原卷详情
  if (id) {
    const hw = db.prepare('SELECT * FROM homework WHERE id = ?').get(id);
    if (!hw || hw.class_id !== child.class_id) return null;
    const sub = db.prepare('SELECT * FROM submissions WHERE homework_id = ? AND student_id = ?').get(id, child.id);
    if (!sub) return null;
    const subj = db.prepare('SELECT name FROM subjects WHERE id = ?').get(hw.subject_id);
    const questions = db.prepare('SELECT * FROM questions WHERE homework_id = ? ORDER BY idx').all(id);
    const answers = db.prepare('SELECT * FROM submission_answers WHERE submission_id = ?').all(sub.id);
    const am = {}; for (const a of answers) am[a.question_id] = a;
    const typeLabel = { choice: '选择题', judge: '判断题', fill: '填空题', short: '简答题' };
    const pct = hw.total_score ? Math.round(sub.score / hw.total_score * 100) : 0;

    const qItems = questions.length ? questions.map((q, i) => {
      const a = am[q.id];
      const my = a ? (a.answer || '（未作答）') : '（未作答）';
      const correct = a ? a.correct === 1 : 0;
      const st = correct ? '<span class="badge badge-green"><i class="fas fa-check"></i>正确</span>' : '<span class="badge badge-red"><i class="fas fa-xmark"></i>错误</span>';
      return `<div style="padding:14px 0;border-bottom:1px solid var(--border-subtle);">
        <div style="font-weight:600;line-height:1.6;">${i + 1}. [${typeLabel[q.type] || q.type}] ${escapeHtml(q.content)}</div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:8px;">${st}<span style="color:var(--text-mute);font-size:0.8rem;">${a ? a.score : 0}/${q.score} 分</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:10px;">
          <div style="flex:1;min-width:170px;background:${correct ? '#d1fae5' : '#fef2f2'};border-radius:10px;padding:9px 12px;">
            <div style="font-size:0.72rem;color:${correct ? '#065f46' : '#b91c1c'};margin-bottom:3px;">${escapeHtml(child.name)}的答案</div>
            <div style="font-weight:600;color:${correct ? '#065f46' : '#b91c1c'};">${escapeHtml(my)}</div>
          </div>
          <div style="flex:1;min-width:170px;background:#f1f5f9;border-radius:10px;padding:9px 12px;">
            <div style="font-size:0.72rem;color:#475569;margin-bottom:3px;">正确答案</div>
            <div style="font-weight:600;">${escapeHtml(q.answer || '—')}</div>
          </div>
        </div>
      </div>`;
    }).join('') : emptyState('暂无题目');

    const body = `
    <div class="page-head">
      <div>
        <div class="ph-title">${escapeHtml(hw.title)} · 原卷</div>
        <div class="ph-desc">${escapeHtml(child.name)} · ${escapeHtml(subj ? subj.name : '')} · 提交于 ${escapeHtml(sub.submitted_at || '')}</div>
      </div>
      <a class="btn btn-outline" href="/parent/paper"><i class="fas fa-arrow-left"></i>返回原卷列表</a>
    </div>
    <div class="card" style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:16px;">
      ${donutChart({ value: Math.round(sub.score), max: hw.total_score, size: 110, color: pct >= 85 ? '#10b981' : (pct < 60 ? '#ef4444' : '#667eea'), label: '得分' })}
      <div>
        <div style="font-size:1.6rem;font-weight:800;">${sub.score} <small style="font-size:0.95rem;color:var(--text-mute);">/ ${hw.total_score}</small></div>
        <div style="color:var(--text-sub);font-size:0.86rem;margin-top:4px;">正确率 ${pct}%</div>
        <div style="margin-top:8px;">${badge('已批改', 'green')}</div>
      </div>
    </div>
    <div class="card"><div class="card-title"><i class="fas fa-circle-question"></i>逐题批改详情</div>${qItems}</div>`;
    return pageShell({ user, role: 'parent', title: '原卷详情', active: 'paper', body });
  }

  // 原卷列表（支持日期 / 学科 / 类型筛选；默认只看今天）
  const today = todayStr();
  const dateSel = (q && q.date) ? String(q.date) : '';
  const isAll = dateSel === 'all';
  const sel = isAll ? '' : (dateSel || today);
  const subjectId = Number((q && q.subject) || 0) || 0;
  const source = (q && q.source) ? String(q.source) : '';

  const where = [];
  const args = [child.id, child.class_id];
  if (!isAll) { where.push('substr(sub.submitted_at, 1, 10) = ?'); args.push(sel); }
  if (subjectId) { where.push('s.id = ?'); args.push(subjectId); }
  if (source) { where.push('sub.source = ?'); args.push(source); }

  const papers = db.prepare(`
    SELECT h.id, h.title, h.total_score, s.name AS subject_name, sub.score, sub.submitted_at,
           sub.id AS sub_id, sub.source, sub.image_path
    FROM homework h
    JOIN submissions sub ON sub.homework_id = h.id AND sub.student_id = ?
    JOIN subjects s ON s.id = h.subject_id
    WHERE h.class_id = ? AND sub.status = 'graded'
      ${where.length ? 'AND ' + where.join(' AND ') : ''}
    ORDER BY sub.submitted_at DESC`).all(...args);

  const subjects = db.prepare('SELECT id, name FROM subjects ORDER BY id').all();
  const subjOpts = subjects.map((s) => `<option value="${s.id}" ${s.id === subjectId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
  const srcLabel = { online: '在线作答', scan: '扫描批改', photo: '拍照提交' };
  const srcOpts = Object.entries(srcLabel).map(([k, v]) => `<option value="${k}" ${source === k ? 'selected' : ''}>${v}</option>`).join('');
  const subjName = (subjects.find((s) => s.id === subjectId) || {}).name || '';
  const keepQS = (subjectId ? '&subject=' + subjectId : '') + (source ? '&source=' + encodeURIComponent(source) : '');

  const filterCard = `<form method="get" action="/parent/paper" class="card" style="padding:12px 16px;margin-bottom:12px;">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span style="font-weight:600;font-size:0.88rem;"><i class="fas fa-filter" style="color:#2563eb;"></i> 筛选</span>
      <label style="font-size:0.82rem;color:var(--text-sub);">日期</label>
      <input type="date" name="date" value="${isAll ? today : sel}" onchange="this.form.submit()" style="border:1.5px solid #e2e8f0;border-radius:10px;padding:7px 10px;font-family:inherit;font-size:0.86rem;">
      <label style="font-size:0.82rem;color:var(--text-sub);">学科</label>
      <select name="subject" onchange="this.form.submit()" style="border:1.5px solid #e2e8f0;border-radius:10px;padding:7px 10px;font-family:inherit;font-size:0.86rem;">
        <option value="">全部学科</option>${subjOpts}
      </select>
      <label style="font-size:0.82rem;color:var(--text-sub);">类型</label>
      <select name="source" onchange="this.form.submit()" style="border:1.5px solid #e2e8f0;border-radius:10px;padding:7px 10px;font-family:inherit;font-size:0.86rem;">
        <option value="">全部类型</option>${srcOpts}
      </select>
      <button class="btn btn-primary btn-sm" type="submit"><i class="fas fa-magnifying-glass"></i>筛选</button>
      <a class="btn btn-ghost btn-sm" href="/parent/paper?date=${today}${keepQS}" style="${!isAll && sel === today ? 'border-color:#2563eb;color:#2563eb;' : ''}">今天</a>
      <a class="btn btn-ghost btn-sm" href="/parent/paper?date=all${keepQS}" style="${isAll ? 'border-color:#2563eb;color:#2563eb;' : ''}">全部历史</a>
      <span style="color:var(--text-mute);font-size:0.8rem;">当前：${isAll ? '全部日期' : sel}${subjName ? ' · ' + escapeHtml(subjName) : ''}${source ? ' · ' + escapeHtml(srcLabel[source] || source) : ''} · 共 ${papers.length} 份</span>
    </div>
  </form>`;

  const rows = papers.length ? papers.map((p) => {
    const pct = p.total_score ? Math.round(p.score / p.total_score * 100) : 0;
    return `<tr>
      <td><div style="font-weight:600;">${escapeHtml(p.title)}</div><div style="color:var(--text-mute);font-size:0.74rem;margin-top:2px;">${p.source === 'photo' ? '拍照提交' : p.source === 'scan' ? '扫描批改' : '在线作答'}</div></td>
      <td>${badge(p.subject_name, 'indigo')}</td>
      <td><span style="font-weight:700;">${p.score}</span> / ${p.total_score}</td>
      <td style="min-width:120px;">${pbar(pct, pct >= 85 ? 'green' : (pct < 60 ? 'warn' : ''))}</td>
      <td style="color:var(--text-mute);">${escapeHtml(p.submitted_at ? String(p.submitted_at).slice(0, 10) : '')}</td>
      <td style="white-space:nowrap;">
        <a class="btn btn-ghost btn-sm" href="/parent/scan/detail?id=${p.sub_id}"><i class="fas fa-file-lines"></i>查看原卷</a>
        <a class="btn btn-ghost btn-sm" href="/parent/homework/detail?id=${p.id}"><i class="fas fa-eye"></i>查看详情</a>
      </td>
    </tr>`;
  }).join('') : `<tr><td colspan="6">${emptyState(isAll && !subjectId && !source ? '暂无已批改的原卷' : '当前筛选条件下暂无原卷，可切换日期 / 学科 / 类型或点「全部历史」')}</td></tr>`;

  const body = `
  <div class="page-head">
    <div>
      <div class="ph-title">查看原卷</div>
      <div class="ph-desc">${escapeHtml(child.name)}同学已批改作业的原卷与逐题得分。默认展示今天的原卷，可按日期 / 学科 / 类型筛选查看历史。</div>
    </div>
  </div>
  ${filterCard}
  <div class="card">
    <div class="card-title"><i class="fas fa-file-lines"></i>原卷列表</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>作业</th><th>科目</th><th>得分</th><th>正确率</th><th>批改日期</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </div>`;
  return pageShell({ user, role: 'parent', title: '查看原卷', active: 'paper', body });
}

// ---------------- 学生功能并入家长端（以孩子的数据渲染） ----------------
const studentViews = require('./student');

function withChild(user, render) {
  const children = childrenOf(user);
  if (!children.length) {
    const body = `<div class="card">${emptyState('尚未绑定孩子，请前往「个人中心」添加')}</div>
      <div style="text-align:center;margin-top:16px;"><a class="btn btn-primary" href="/parent/profile"><i class="fas fa-user-plus"></i>去添加孩子</a></div>`;
    return pageShell({ user, role: 'parent', title: '学习中心', active: 'home', body });
  }
  const child = children[0];
  studentViews.setParentContext({ parent: user, child });
  try {
    const out = render(child);
    return out ? String(out).replace(/\/student\//g, '/parent/') : null;
  } finally {
    studentViews.clearParentContext();
  }
}

const parentHomework = (user, dateSel) => withChild(user, (c) => studentViews.studentHomework(c, dateSel));
const parentHomeworkDetail = (user, id) => withChild(user, (c) => studentViews.studentHomeworkDetail(c, id));
const parentGrades = (user) => withChild(user, (c) => studentViews.studentGrades(c));
const parentWrong = (user) => withChild(user, (c) => studentViews.studentWrong(c));
const parentStudyReport = (user) => withChild(user, (c) => studentViews.studentReport(c));
const parentVideo = (user) => withChild(user, (c) => studentViews.studentVideo(c));

// ---------------- 分发器 ----------------
function renderPage(user, pathname) {
  switch (pathname) {
    case '/parent/home':
    case '/parent': return parentHome(user);
    case '/parent/report': return parentStudyReport(user);
    case '/parent/profile': return parentProfile(user);
    case '/parent/paper': return parentPaper(user);
    case '/parent/homework': return parentHomework(user);
    case '/parent/grades': return parentGrades(user);
    case '/parent/wrong': return parentWrong(user);
    case '/parent/video': return parentVideo(user);
    default: return null;
  }
}

module.exports = {
  parentHome, parentReport, parentProfile, parentPaper, renderPage,
  parentHomework, parentHomeworkDetail, parentGrades, parentWrong, parentStudyReport, parentVideo, withChild,
};
