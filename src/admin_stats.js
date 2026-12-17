'use strict';
// ---------- 管理员端数据概览：真实聚合数据（作业批改 / 用户活跃 / 费用使用） ----------
const { getDB } = require('./db');

function pad2(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }

function getDashboardStats() {
  const db = getDB();
  const one = (sql, ...args) => db.prepare(sql).get(...args) || {};
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  const teachers = one("SELECT COUNT(*) c FROM users WHERE role = 'teacher'").c;
  const students = one("SELECT COUNT(*) c FROM users WHERE role = 'student'").c;
  const parents = one("SELECT COUNT(*) c FROM users WHERE role = 'parent'").c;
  const classes = one('SELECT COUNT(*) c FROM classes').c;
  const exams = one('SELECT COUNT(*) c FROM exam_records').c;
  const homeworkCount = one('SELECT COUNT(*) c FROM homework').c;
  const subs = one('SELECT COUNT(*) c FROM submissions').c;
  const graded = one("SELECT COUNT(*) c FROM submissions WHERE status = 'graded'").c;
  const pendingSubs = subs - graded;
  const ans = one('SELECT COUNT(*) t, SUM(CASE WHEN correct = 1 THEN 1 ELSE 0 END) c FROM submission_answers');
  const correctRate = ans.t ? Math.round((ans.c || 0) / ans.t * 100) : 0;
  const aiItems = one('SELECT COUNT(*) c FROM ai_scan_items').c;
  const parentAnalyses = one('SELECT COUNT(*) c FROM parent_analyses').c;
  const wrongTotal = one('SELECT COUNT(*) c FROM wrong_questions').c;
  const pendingTasks = one("SELECT COUNT(*) c FROM tasks WHERE status IN ('pending','grading')").c;

  // 每月作业提交 / 考试次数（当前年份）
  const year = new Date().getFullYear();
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const ym = year + '-' + pad2(m);
    months.push({
      label: m + '月',
      submissions: one('SELECT COUNT(*) c FROM submissions WHERE substr(submitted_at, 1, 7) = ?', ym).c,
      exams: one('SELECT COUNT(*) c FROM exam_records WHERE substr(exam_date, 1, 7) = ?', ym).c,
    });
  }

  // 近 7 天用户活跃度（登录会话去重用户数）
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = ymd(d);
    const active = one("SELECT COUNT(DISTINCT user_id) c FROM sessions WHERE date(created_at/1000, 'unixepoch', 'localtime') = ?", key).c;
    const sub = one('SELECT COUNT(*) c FROM submissions WHERE substr(submitted_at, 1, 10) = ?', key).c;
    days.push({ label: key.slice(5), active, submissions: sub });
  }

  const rolePie = [
    { label: '学生', value: students, color: '#2563eb' },
    { label: '教师', value: teachers, color: '#10b981' },
    { label: '家长', value: parents, color: '#f59e0b' },
    { label: '管理员', value: one("SELECT COUNT(*) c FROM users WHERE role = 'admin'").c, color: '#8b5cf6' },
  ].filter((x) => x.value > 0);

  const statusPie = [
    { label: '已批改', value: graded, color: '#10b981' },
    { label: '待批改', value: pendingSubs, color: '#f59e0b' },
  ].filter((x) => x.value > 0);

  const classBars = all(`SELECT c.name, COUNT(u.id) n FROM classes c LEFT JOIN users u ON u.class_id = c.id AND u.role = 'student'
    GROUP BY c.id ORDER BY n DESC`).map((r, i) => ({ label: r.name, value: r.n, color: ['#2563eb', '#3b82f6', '#60a5fa', '#818cf8', '#22d3ee', '#0ea5e9'][i % 6] }));

  const subjectBars = all(`SELECT s.name, COUNT(e.id) n FROM subjects s LEFT JOIN exam_records e ON e.subject_id = s.id
    GROUP BY s.id ORDER BY n DESC LIMIT 6`).map((r, i) => ({ label: r.name, value: r.n, color: ['#2563eb', '#3b82f6', '#60a5fa', '#818cf8', '#22d3ee', '#0ea5e9'][i % 6] }));

  // 费用使用情况（按 AI 批改次数计费）
  const totalPlan = Number(one("SELECT value FROM settings WHERE key = 'finance_total'").value || 1000);
  const unit = Number(one("SELECT value FROM settings WHERE key = 'finance_unit'").value || 0.5);
  const billable = graded + aiItems + parentAnalyses;
  const used = Math.round(billable * unit * 100) / 100;
  const thisMonthKey = `${year}-${pad2(new Date().getMonth() + 1)}`;
  const monthGraded = one("SELECT COUNT(*) c FROM submissions WHERE status = 'graded' AND substr(submitted_at, 1, 7) = ?", thisMonthKey).c;
  const monthUsed = Math.round((monthGraded + aiItems + parentAnalyses) * unit * 100) / 100;
  const finance = { totalPlan, unit, billable, used, balance: Math.max(0, Math.round((totalPlan - used) * 100) / 100), monthUsed };

  return {
    generated_at: new Date().toISOString(),
    kpi: { teachers, students, parents, classes, exams, homeworkCount, subs, graded, pendingSubs, correctRate, aiItems, parentAnalyses, wrongTotal, pendingTasks },
    months, days, rolePie, statusPie, classBars, subjectBars, finance,
  };
}

module.exports = { getDashboardStats };
