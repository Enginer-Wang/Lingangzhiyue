'use strict';
// ---------- AI 输出规范化 hooks ----------
// 模型输出必须先经过这里，保证进入系统（以及入库 / 展示）的数据一定是规范、可分析的结构。
// 每个 hook：{ ...任意模型输出 } → 标准字段（不会抛异常，缺字段自动补默认值）。
const { sanitizeSvg } = require('./util');

function str(v) { return v == null ? '' : String(v).trim(); }

function bool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return ['true', '1', 'yes', 'y', '对', '正确', '√', '是', 't'].includes(s);
}

function arrOf(obj, keys) {
  for (const k of keys) {
    const v = obj ? obj[k] : undefined;
    if (Array.isArray(v)) return v;
    if (typeof v === 'string' && v.trim().startsWith('[')) {
      try { const p = JSON.parse(v); if (Array.isArray(p)) return p; } catch { /* ignore */ }
    }
  }
  return [];
}

function stepsOf(p) {
  const v = p.steps != null ? p.steps : (p.solution_steps != null ? p.solution_steps : p.step_by_step);
  if (Array.isArray(v)) return v.map((s) => str(s)).filter(Boolean).slice(0, 20);
  if (typeof v === 'string' && v.trim()) {
    return v.split(/\n+/).map((s) => s.replace(/^\s*(?:第?\s*\d+\s*[步.、):：]|[-*•])\s*/, '').trim()).filter(Boolean).slice(0, 20);
  }
  return [];
}

// 字迹无法辨认 / 未作答 → 一律判错（并在 analysis 里写明原因）
const ILLEGIBLE_RE = /无法辨认|看不清|难以辨认|字迹不清|字迹模糊|无法识别|无法看清|无法辨识|字迹过潦草|难以识别|辨认不出|字迹潦草/;

function isIllegible(a) {
  const t = str(a);
  return !t || t === '—' || t === '-' || t === '（未作答）' || t === '(未作答)' || ILLEGIBLE_RE.test(t);
}

function addIllegibleNote(analysis) {
  if (/无法辨认|看不清|难以辨认|字迹/.test(analysis)) return analysis;
  return (analysis ? analysis + ' ' : '') + '学生作答字迹无法辨认（或未作答），按错误计。';
}

function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }

function cmpText(s) { return str(s).replace(/\s+/g, '').toLowerCase(); }

// 单题归一（teacher: contentKey='expression'，parent: contentKey='content'）
function normalizeOneProblem(p, i, contentKey) {
  if (!p || typeof p !== 'object') return null;
  const key = contentKey || 'content';
  const content = str(p.content || p.expression || p.question || p.stem || p.question_text || p.title);
  const student = str(p.student_answer != null ? p.student_answer : (p.answer != null ? p.answer : ''));
  const correct = str(p.correct_answer || p.right_answer || p.answer_correct || p.correct_answer_text || '');
  let ok = p.is_correct != null ? bool(p.is_correct) : (p.correct != null ? bool(p.correct) : null);
  if (ok === null) ok = correct !== '' && cmpText(student) === cmpText(correct);
  let analysis = str(p.analysis || p.explanation || p.solution || p.comment || '');
  if (isIllegible(student)) {
    ok = false;
    analysis = addIllegibleNote(analysis);
  }
  const out = {
    no: num(p.no || p.index || i + 1, i + 1),
    question_type: str(p.question_type || p.type || ''),
    student_answer: student,
    correct_answer: correct,
    is_correct: ok,
    analysis,
    steps: stepsOf(p),
    diagram: sanitizeSvg(p.diagram_svg || p.diagram || p.svg || ''),
  };
  out[key] = content;
  return out;
}

function hookGrade(obj) {
  obj = obj && typeof obj === 'object' ? obj : {};
  const arr = arrOf(obj, ['problems', 'questions', 'items', 'results']);
  const problems = [];
  arr.forEach((p, i) => { const x = normalizeOneProblem(p, i, 'expression'); if (x) problems.push(x); });
  return {
    student_name: str(obj.student_name || obj.name),
    subject: str(obj.subject),
    problems,
    summary: str(obj.summary || obj.overall || obj.comment),
    knowledge_points: arrOf(obj, ['knowledge_points', 'knowledgePoints']).map(String).slice(0, 8),
  };
}

function hookFree(obj) {
  const g = hookGrade(obj);
  return {
    student_name: g.student_name,
    title: str(obj.title),
    subject: str(obj.subject),
    problems: g.problems.map((p) => {
      const o = Object.assign({}, p);
      o.content = p.expression || p.content || '';
      delete o.expression;
      return o;
    }),
    summary: g.summary,
    knowledge_points: g.knowledge_points,
  };
}

// 「图片作业按题目列表批改」的答案列表 hook
function hookPhotoGrade(obj) {
  obj = obj && typeof obj === 'object' ? obj : {};
  const arr = arrOf(obj, ['answers', 'problems', 'questions', 'items']);
  const answers = [];
  arr.forEach((a, i) => {
    if (!a || typeof a !== 'object') return;
    const student = str(a.student_answer != null ? a.student_answer : (a.answer != null ? a.answer : ''));
    let ok = bool(a.is_correct != null ? a.is_correct : a.correct);
    let analysis = str(a.analysis || a.explanation || '');
    if (isIllegible(student)) { ok = false; analysis = addIllegibleNote(analysis); }
    answers.push({ no: num(a.no || a.index || i + 1, i + 1), student_answer: student, is_correct: ok, analysis });
  });
  return { student_name: str(obj.student_name), answers, summary: str(obj.summary) };
}

// 「试卷 → 结构化作业」hook
function hookParsed(obj) {
  obj = obj && typeof obj === 'object' ? obj : {};
  const raw = arrOf(obj, ['questions', 'problems', 'items']);
  const questions = raw.map((q, i) => {
    if (!q || typeof q !== 'object') return null;
    const rawType = String(q.type || '').toLowerCase();
    const type = ['choice', 'judge', 'fill', 'short'].includes(rawType) ? rawType : 'fill';
    let options = q.options;
    if (typeof options === 'string') options = options.split(/[,\n，]/);
    if (!Array.isArray(options)) options = [];
    return {
      no: num(q.no || q.index || i + 1, i + 1),
      type,
      content: str(q.content || q.question || q.stem || q.expression),
      options: options.map((s) => str(s)).filter(Boolean),
      answer: str(q.answer != null ? q.answer : (q.correct_answer || '')),
      score: num(q.score, 0),
      analysis: str(q.analysis || q.solution || q.explanation),
    };
  }).filter((q) => q && q.content);
  return {
    title: str(obj.title),
    subject: str(obj.subject),
    grade: str(obj.grade),
    homework_type: str(obj.homework_type || obj.type_name),
    total_score: num(obj.total_score, 100) || 100,
    summary: str(obj.summary),
    questions,
  };
}

// 「标准答案」hook
function hookAnswers(obj) {
  obj = obj && typeof obj === 'object' ? obj : {};
  const arr = arrOf(obj, ['answers', 'problems', 'questions']);
  return arr.map((a, i) => {
    if (!a || typeof a !== 'object') return null;
    return {
      no: num(a.no || a.index || i + 1, i + 1),
      answer: str(a.answer != null ? a.answer : (a.correct_answer != null ? a.correct_answer : '')),
      analysis: str(a.analysis || a.explanation || a.solution),
    };
  }).filter((a) => a && a.answer !== '');
}

const HOOKS = { grade: hookGrade, free: hookFree, photoGrade: hookPhotoGrade, parse: hookParsed, answers: hookAnswers };

// 统一入口：applyHooks('grade'|'free'|'photoGrade'|'parse'|'answers', rawObj)
function applyHooks(kind, obj) {
  const fn = HOOKS[kind];
  return fn ? fn(obj) : obj;
}

module.exports = { applyHooks, hookGrade, hookFree, hookPhotoGrade, hookParsed, hookAnswers, normalizeOneProblem, isIllegible };
