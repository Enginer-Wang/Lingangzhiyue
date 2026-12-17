'use strict';
// ---------- DeepSeek 视觉大模型客户端 ----------
// 配置优先级：环境变量 > data/ai-config.json（本地、不入库）
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_BASE = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-flash';

function configPath() {
  return path.join(__dirname, '..', 'data', 'ai-config.json');
}

function getConfig() {
  let file = {};
  try {
    const p = configPath();
    if (fs.existsSync(p)) file = JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch { file = {}; }
  return {
    apiKey: process.env.DEEPSEEK_API_KEY || file.api_key || '',
    baseUrl: (process.env.DEEPSEEK_BASE_URL || file.base_url || DEFAULT_BASE).replace(/\/+$/, ''),
    model: process.env.DEEPSEEK_MODEL || file.model || DEFAULT_MODEL,
    configured: Boolean(process.env.DEEPSEEK_API_KEY || file.api_key),
  };
}

// 低层调用：OpenAI 兼容 chat/completions
async function chatCompletion(messages, opts = {}) {
  const cfg = getConfig();
  if (!cfg.apiKey) throw new Error('未配置 DeepSeek API Key（data/ai-config.json 或环境变量 DEEPSEEK_API_KEY）');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 120000);
  try {
    const r = await fetch(cfg.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + cfg.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: opts.model || cfg.model,
        messages,
        max_tokens: opts.max_tokens || 3000,
        temperature: opts.temperature == null ? 0.1 : opts.temperature,
        response_format: opts.json ? { type: 'json_object' } : undefined,
      }),
      signal: controller.signal,
    });
    const text = await r.text();
    if (!r.ok) throw new Error('DeepSeek API ' + r.status + ': ' + text.slice(0, 400));
    const data = JSON.parse(text);
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    return {
      content: (msg && msg.content) || '',
      reasoning: (msg && msg.reasoning_content) || '',
      finish: data.choices && data.choices[0] && data.choices[0].finish_reason,
      usage: data.usage || null,
      model: data.model || cfg.model,
    };
  } finally {
    clearTimeout(timer);
  }
}

// 从模型输出里稳健地抠出 JSON 对象
function extractJson(s) {
  if (!s) return null;
  const cleaned = String(s).replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try { return JSON.parse(cleaned); } catch { /* fallthrough */ }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* fallthrough */ }
  }
  return null;
}

// 数值/布尔归一
function normBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return ['true', '1', 'yes', 'y', '对', '正确', '√', '是'].includes(s);
}

function normalizeResult(obj) {
  const out = { student_name: '', problems: [], summary: '', knowledge_points: [] };
  if (!obj || typeof obj !== 'object') return out;
  out.student_name = String(obj.student_name || obj.name || '').trim();
  out.summary = String(obj.summary || obj.overall || '').trim();
  if (Array.isArray(obj.knowledge_points)) out.knowledge_points = obj.knowledge_points.map(String).slice(0, 8);
  const arr = Array.isArray(obj.problems) ? obj.problems : (Array.isArray(obj.questions) ? obj.questions : []);
  arr.forEach((p, i) => {
    if (!p || typeof p !== 'object') return;
    const sa = p.student_answer != null ? p.student_answer : (p.answer != null ? p.answer : '');
    out.problems.push({
      no: Number(p.no || p.index || i + 1) || i + 1,
      expression: String(p.expression || p.question || p.content || '').trim(),
      student_answer: String(sa == null ? '' : sa).trim(),
      correct_answer: String(p.correct_answer || p.right_answer || p.answer_correct || '').trim(),
      is_correct: normBool(p.is_correct != null ? p.is_correct : p.correct),
      analysis: String(p.analysis || p.explanation || p.solution || '').trim(),
    });
  });
  return out;
}

const GRADE_PROMPT = `你是一位小学数学老师，正在批改学生的手写口算作业照片。
请逐题识别并批改，严格输出 JSON（不要输出 JSON 以外的任何文字）：
{
  "student_name": "学生姓名（看作业本顶部；辨认不出则填空字符串）",
  "problems": [
    {
      "no": 1,
      "expression": "24÷8",
      "student_answer": "3",
      "correct_answer": "3",
      "is_correct": true,
      "analysis": "一句简短的解题思路或错因（中文）"
    }
  ],
  "summary": "一句总体评价",
  "knowledge_points": ["本页考查的知识点"]
}
规则：
1. expression 只写题干算式，不要包含等号和学生答案。
2. student_answer 是学生写在等号后面的答案，按原样抄录（如 "6……3"）。
3. correct_answer 是你计算出的正确结果。
4. is_correct 表示学生答案是否正确（true / false）。
5. 若某题字迹无法辨认，student_answer 填 "无法辨认"，is_correct 填 false。
6. 只批改学生实际写了作答的题目，空白行不要列。
7. 必须输出合法 JSON。`;

// 识别并批改一张学生作业照片
async function analyzeHomeworkPhoto({ dataUrl, subjectContext, extraPrompt, timeoutMs }) {
  const messages = [
    { role: 'system', content: '你是严谨的小学数学作业批改助手。只输出 JSON。' },
    {
      role: 'user',
      content: [
        { type: 'text', text: (extraPrompt || GRADE_PROMPT) + (subjectContext ? '\n\n补充信息：' + subjectContext : '') },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    },
  ];
  const t0 = Date.now();
  const r = await chatCompletion(messages, { max_tokens: 4000, json: true, timeoutMs });
  const parsed = extractJson(r.content);
  if (!parsed) {
    // 兜底：让模型只回 JSON（不带思考）
    const fix = await chatCompletion([
      { role: 'system', content: '你只输出 JSON。' },
      { role: 'user', content: '把下面的内容整理为合法 JSON 输出：\n' + r.content.slice(0, 3000) },
    ], { max_tokens: 3000, json: true });
    const p2 = extractJson(fix.content);
    if (!p2) throw new Error('AI 返回内容不是合法 JSON');
    return { ...normalizeResult(p2), model: r.model, usage: r.usage, ms: Date.now() - t0 };
  }
  return { ...normalizeResult(parsed), model: r.model, usage: r.usage, ms: Date.now() - t0 };
}

module.exports = { getConfig, chatCompletion, analyzeHomeworkPhoto, extractJson, normalizeResult };
