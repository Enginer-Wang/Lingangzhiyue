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

// 低层调用：OpenAI 兼容 chat/completions（网络抖动 / 5xx / 429 自动重试）
async function chatCompletion(messages, opts = {}) {
  const cfg = getConfig();
  if (!cfg.apiKey) throw new Error('未配置 DeepSeek API Key（data/ai-config.json 或环境变量 DEEPSEEK_API_KEY）');
  const maxRetries = opts.retries == null ? 2 : opts.retries;
  let lastErr = null;
  let maxTokens = opts.max_tokens || 3000;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs || 120000);
    try {
      const r = await fetch(cfg.baseUrl + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + cfg.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: opts.model || cfg.model,
          messages,
          max_tokens: maxTokens,
          temperature: opts.temperature == null ? 0.1 : opts.temperature,
          response_format: opts.json ? { type: 'json_object' } : undefined,
        }),
        signal: controller.signal,
      });
      const text = await r.text();
      if (!r.ok) {
        const err = new Error('DeepSeek API ' + r.status + ': ' + text.slice(0, 400));
        err.status = r.status;
        throw err;
      }
      const data = JSON.parse(text);
      const msg = data.choices && data.choices[0] && data.choices[0].message;
      return {
        content: (msg && msg.content) || '',
        reasoning: (msg && msg.reasoning_content) || '',
        finish: data.choices && data.choices[0] && data.choices[0].finish_reason,
        usage: data.usage || null,
        model: data.model || cfg.model,
      };
    } catch (e) {
      lastErr = e;
      // max_tokens 超过模型上限（如要求 1,000,000 而 API 上限 393216）：按 API 返回的上限自动降级重试
      if (e.status === 400 && /max_tokens/i.test(e.message || '')) {
        const mm = /max_tokens is \[1,\s*(\d+)\]/.exec(e.message || '');
        const cap = mm ? Number(mm[1]) : 0;
        if (cap > 0 && maxTokens > cap && attempt < maxRetries) { maxTokens = cap; continue; }
      }
      const retriable = (e.name === 'TypeError' && /fetch failed/i.test(e.message || ''))
        || (e.status && (e.status >= 500 || e.status === 429));
      if (attempt < maxRetries && retriable) {
        await new Promise((res) => setTimeout(res, 1200 * (attempt + 1)));
        continue;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error('DeepSeek 调用失败');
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
      question_type: String(p.question_type || p.type || '').trim(),
      expression: String(p.expression || p.question || p.content || p.stem || '').trim(),
      student_answer: String(sa == null ? '' : sa).trim(),
      correct_answer: String(p.correct_answer || p.right_answer || p.answer_correct || '').trim(),
      is_correct: normBool(p.is_correct != null ? p.is_correct : p.correct),
      analysis: String(p.analysis || p.explanation || p.solution || '').trim(),
      steps: Array.isArray(p.steps) ? p.steps.map(String).slice(0, 15) : (typeof p.steps === 'string' && p.steps.trim() ? [p.steps.trim()] : []),
      diagram: String(p.diagram_svg || p.diagram || p.svg || '').trim(),
    });
  });
  return out;
}

// 各学科的批改要点（不局限于数学口算；任何学科都要能批改）
const SUBJECT_TIPS = {
  语文: '语文作业：看拼音写词语要核对字形、错别字；古诗文默写要检查错字、漏字；阅读理解按要点采意给分；作文/简答题按要点判断。',
  数学: '数学作业：核对计算过程与结果，注意单位、余数、符号；应用题要列式与答案都对。',
  英语: '英语作业：单词拼写、时态、单复数、大小写；选择题核对选项字母；句型与翻译按意思与语法判断。',
  物理: '物理作业：公式、单位、计算步骤与结论；实验题按要点判断。',
  化学: '化学作业：化学式、方程式配平、计算与实验现象要点。',
  生物: '生物作业：概念、结构与功能、实验要点。',
  历史: '历史作业：时间、事件、人物、原因与影响的要点。',
  地理: '地理作业：地名、数据、读图要点与因果关系。',
  道德与法治: '道法作业：观点与理由，按要点采意给分。',
  科学: '科学作业：概念、实验现象与结论要点。',
};

function buildGradePrompt({ subject, taskTitle } = {}) {
  const subj = String(subject || '').trim();
  const tip = subj ? (SUBJECT_TIPS[subj] || '') : '';
  return `你是一位经验丰富的中小学老师，正在批改学生的作业照片（学科不限：语文、数学、英语、物理、化学、生物、历史、地理、道德与法治、科学等）。

${subj ? '本任务的学科是：' + subj + '。' : '请先根据图片内容判断这份作业的学科。'}
${taskTitle ? '分析任务名称是：「' + taskTitle + '」。请按这个任务的主题与题型来批改。' : ''}
${tip ? '学科批改要点：' + tip : ''}

请逐题识别学生的作答并判断对错，严格输出 JSON（不要输出 JSON 以外的任何文字）：
{
  "subject": "学科（如 语文 / 数学 / 英语）",
  "student_name": "学生姓名（看作业本顶部；辨认不出则填空字符串）",
  "problems": [
    {
      "no": 1,
      "question_type": "题型（如 选择 / 填空 / 判断 / 计算 / 解答 / 证明 / 默写 / 阅读 / 简答 / 实验 / 材料分析）",
      "expression": "完整题干（不含学生手写答案）；数学算式如 24÷8；语文如 床前明月光，________。",
      "student_answer": "学生写下的答案",
      "correct_answer": "正确答案",
      "is_correct": true,
      "analysis": "一句简短的解题思路或错因（中文）",
      "steps": ["第 1 步……", "第 2 步……"],
      "diagram_svg": "可选：题目含几何图形 / 函数图象 / 物理示意图 / 电路图 / 需要辅助线时，给出一段简洁的 SVG（只有 <svg>…</svg>，viewBox=0 0 320 220），用 line / path / circle / polygon / text 等画出图形并标注字母与条件，辅助线用虚线；没有图形就留空字符串",
      "diagram_desc": "可选：图形或辅助线的文字说明"
    }
  ],
  "summary": "一句总体评价",
  "knowledge_points": ["本页考查的知识点"]
}
规则：
1. expression 只写题干，不要包含学生答案。
2. student_answer 按原样抄录学生的作答（如 "6……3"、"疑是地上霜"、"hospitel"）。
3. correct_answer 是正确答案。
4. is_correct 表示学生答案是否正确（true / false）。
5. 若某题字迹无法辨认，student_answer 填 "无法辨认"，is_correct 填 false。
6. 只批改学生实际写了作答的题目，空白题不要列。
7. 这是任何学科的作业都要认真批改：语文、英语、物理、化学、生物、历史、地理、道法、科学等都要逐题给出结果，不要因为不是数学口算就拒绝批改。
8. 不论题型（选择 / 填空 / 判断 / 计算 / 解答 / 证明 / 阅读理解 / 作文 / 实验 / 材料分析 / 识图题）与难度（基础题 / 提高题 / 压轴题），都要逐题分析并给出答案与解析；难题给出完整解题步骤。
9. 数学、物理、化学等学科的公式请用 LaTeX 写在 $...$ 中（如 $x^2$、$\\frac{a}{b}$、$\\sqrt{2}$、$\\mathrm{H_2SO_4}$、$v=\\frac{s}{t}$）；化学式也可用 Unicode 下标。
10. steps 是解题步骤（证明题/几何题要写清推理或作辅助线的说明）；diagram_svg 仅在题目含图形/图象/装置/需要辅助线时给出，必须是合法 SVG，没有则 ""。
11. 确实没有任何可批改题目时，problems 返回 []，并在 summary 里说明原因。
12. 必须输出合法 JSON。`;
}

// 识别并批改一张学生作业照片（subject/taskTitle 用于按学科与分析任务名称批改）
async function analyzeHomeworkPhoto({ dataUrl, subjectContext, subject, taskTitle, extraPrompt, timeoutMs }) {
  const prompt = extraPrompt || buildGradePrompt({ subject, taskTitle });
  const messages = [
    { role: 'system', content: '你是严谨、专业的中小学作业批改助手，任何学科都能批改。只输出 JSON。' },
    {
      role: 'user',
      content: [
        { type: 'text', text: prompt + (subjectContext ? '\n\n补充信息：' + subjectContext : '') },
        { type: 'image_url', image_url: { url: dataUrl } },
      ],
    },
  ];
  const t0 = Date.now();
  const r = await chatCompletion(messages, { max_tokens: 1000000, json: true, timeoutMs });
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

const PARSE_PROMPT = `你是一位资深教研员，正在把一张「试卷 / 练习题」照片转换成可发布的结构化作业。严格输出 JSON：
{
  "title": "作业标题（优先取图片上的标题；没有则根据内容概括，例如「二年级口算小测」）",
  "subject": "学科（如 数学）",
  "grade": "年级（如 二年级）",
  "homework_type": "作业类型描述（如 口算练习 / 单元测试 / 课后练习）",
  "total_score": 100,
  "questions": [
    {
      "no": 1,
      "type": "fill",
      "content": "24÷8 = ____",
      "options": [],
      "answer": "3",
      "score": 20,
      "analysis": "用乘法口诀三八二十四，24÷8=3。"
    }
  ],
  "summary": "一句话说明这份作业考查什么"
}
规则：
1. type 只能是 choice(选择题)、judge(判断题)、fill(填空题)、short(解答/应用题) 之一。
2. content 是完整题干（不含学生手写答案）；若图片上已有学生作答，请忽略手写答案，只取原始题目。
3. answer 是正确答案（由你计算得出）；带余数的除法写成 "6……3" 这样的形式。
4. score 是该题分值；如果原卷未标注分值，按总分 100 平均分配（四舍五入到整数）。
5. options 仅选择题填写（["A. xxx","B. xxx"]）；其他题型为空数组。
6. analysis 是简明的解题步骤或解析。
7. 只输出 JSON。`;

function normalizeParsed(obj) {
  const out = { title: '', subject: '', grade: '', homework_type: '', total_score: 100, questions: [], summary: '' };
  if (!obj || typeof obj !== 'object') return out;
  out.title = String(obj.title || '').trim();
  out.subject = String(obj.subject || '').trim();
  out.grade = String(obj.grade || '').trim();
  out.homework_type = String(obj.homework_type || obj.type_name || '').trim();
  out.summary = String(obj.summary || '').trim();
  out.total_score = Number(obj.total_score) || 100;
  const arr = Array.isArray(obj.questions) ? obj.questions : (Array.isArray(obj.problems) ? obj.problems : []);
  out.questions = arr.map((q, i) => {
    if (!q || typeof q !== 'object') return null;
    const rawType = String(q.type || '').toLowerCase();
    const type = ['choice', 'judge', 'fill', 'short'].includes(rawType) ? rawType : 'fill';
    let options = q.options;
    if (typeof options === 'string') options = [options];
    if (!Array.isArray(options)) options = [];
    return {
      no: Number(q.no || q.index || i + 1) || i + 1,
      type,
      content: String(q.content || q.question || '').trim(),
      options: options.map(String).map((s) => s.trim()).filter(Boolean),
      answer: String(q.answer != null ? q.answer : (q.correct_answer || '')).trim(),
      score: Number(q.score) || 0,
      analysis: String(q.analysis || q.solution || q.explanation || '').trim(),
    };
  }).filter((q) => q && q.content);
  return out;
}

// 试卷/练习题照片 → 结构化作业题目
async function parseHomeworkImage({ dataUrl, timeoutMs }) {
  const messages = [
    { role: 'system', content: '你是教研员兼作业结构化助手。只输出 JSON。' },
    { role: 'user', content: [{ type: 'text', text: PARSE_PROMPT }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  const t0 = Date.now();
  const r = await chatCompletion(messages, { max_tokens: 1000000, json: true, timeoutMs: timeoutMs || 180000 });
  const parsed = extractJson(r.content);
  if (!parsed) throw new Error('AI 返回内容不是合法 JSON');
  const out = normalizeParsed(parsed);
  if (!out.questions.length) throw new Error('AI 未识别到任何题目');
  // 若分值缺失，按总分平均分配
  const missing = out.questions.every((q) => !q.score);
  if (missing) {
    const per = Math.round(out.total_score / out.questions.length);
    out.questions.forEach((q) => { q.score = per; });
  }
  out.model = r.model; out.ms = Date.now() - t0;
  return out;
}

const PHOTO_GRADE_HEAD = `下面是一份作业的题目列表（含正确答案与分值）。请阅读学生作业照片，逐题识别学生作答并判断对错。严格输出 JSON：
{
  "student_name": "",
  "answers": [
    {"no": 1, "student_answer": "3", "is_correct": true, "analysis": "答对了，思路正确"}
  ],
  "summary": "一句总体评价"
}
规则：
1. no 必须与题目列表编号一致，逐题都给出。
2. student_answer 照抄学生写在等号后 / 答题处的答案。
3. is_correct 按数学等价判断（"6……3" 与 "6余3" 都算对）。
4. 学生未作答的题：student_answer 填空字符串，is_correct=false。
5. analysis 一句话点评。
6. 只输出 JSON。
题目列表：`;

function questionLine(q, i) {
  const t = { choice: '选择题', judge: '判断题', fill: '填空题', short: '解答题' }[q.type] || q.type;
  const opts = q.options ? ' 选项：' + (Array.isArray(q.options) ? q.options.join(' / ') : q.options) : '';
  return `${i + 1}. [${t}] ${q.content}${opts} ｜正确答案：${q.answer || '—'} ｜满分 ${q.score} ｜解析：${q.analysis || q.solution || '—'}`;
}

// 按题目列表批改学生上传的作业照片
async function gradePhotoSubmission({ dataUrl, questions, timeoutMs }) {
  const list = (questions || []).map((q, i) => questionLine(q, i)).join('\n');
  const messages = [
    { role: 'system', content: '你是严谨的作业批改助手。只输出 JSON。' },
    { role: 'user', content: [{ type: 'text', text: PHOTO_GRADE_HEAD + '\n' + list }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  const t0 = Date.now();
  const r = await chatCompletion(messages, { max_tokens: 1000000, json: true, timeoutMs: timeoutMs || 180000 });
  const parsed = extractJson(r.content);
  if (!parsed) throw new Error('AI 返回内容不是合法 JSON');
  const answers = (Array.isArray(parsed.answers) ? parsed.answers : []).map((a, i) => ({
    no: Number(a.no || i + 1) || i + 1,
    student_answer: String(a.student_answer != null ? a.student_answer : '').trim(),
    is_correct: normBool(a.is_correct != null ? a.is_correct : a.correct),
    analysis: String(a.analysis || '').trim(),
  }));
  return { student_name: String(parsed.student_name || '').trim(), answers, summary: String(parsed.summary || '').trim(), model: r.model, ms: Date.now() - t0 };
}

function maskKey(k) {
  if (!k) return '';
  const s = String(k);
  if (s.length <= 8) return '••••••••';
  return s.slice(0, 4) + '••••••••' + s.slice(-4);
}

// 管理员保存配置：写入 data/ai-config.json（getConfig 每次调用都会重新读文件，保存后立即生效）
function saveConfig(patch = {}) {
  const p = configPath();
  let cur = {};
  try { if (fs.existsSync(p)) cur = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { cur = {}; }
  if (patch.api_key != null && String(patch.api_key).trim()) cur.api_key = String(patch.api_key).trim();
  if (patch.model != null && String(patch.model).trim()) cur.model = String(patch.model).trim();
  if (patch.base_url != null && String(patch.base_url).trim()) cur.base_url = String(patch.base_url).trim().replace(/\/+$/, '');
  if (!cur.base_url) cur.base_url = DEFAULT_BASE;
  if (!cur.model) cur.model = DEFAULT_MODEL;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(cur, null, 2), 'utf8');
  return getConfig();
}

// 查询 DeepSeek 账户可用余额
async function getBalance(timeoutMs = 20000) {
  const cfg = getConfig();
  if (!cfg.apiKey) return { ok: false, error: '未配置 API Key' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetch(cfg.baseUrl + '/user/balance', { headers: { Authorization: 'Bearer ' + cfg.apiKey }, signal: controller.signal });
    const text = await r.text();
    if (!r.ok) return { ok: false, status: r.status, error: 'HTTP ' + r.status + ' ' + text.slice(0, 200) };
    const j = JSON.parse(text);
    return { ok: true, is_available: Boolean(j.is_available), balance_infos: Array.isArray(j.balance_infos) ? j.balance_infos : [], checked_at: new Date().toISOString() };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally { clearTimeout(timer); }
}

// 连通性测试：真实调用一次极小 chat 请求
async function testConnection(timeoutMs = 30000) {
  const cfg = getConfig();
  if (!cfg.apiKey) return { ok: false, error: '未配置 API Key' };
  const t0 = Date.now();
  try {
    const r = await chatCompletion([{ role: 'user', content: '只回复 OK' }], { max_tokens: 8, timeoutMs });
    return { ok: true, ms: Date.now() - t0, model: r.model, reply: String(r.content || '').slice(0, 40) };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: e.message };
  }
}

// 通用作业照片分析（家长自主上传：任何学科 / 任何类型的作业）
const FREE_ANALYZE_PROMPT = `你是一位有耐心、经验丰富的中小学老师，正在批改学生上传的作业照片（学科不限：语文、数学、英语、物理、化学、生物、历史、地理、道德与法治、科学等；可能是口算、练习册、试卷、默写、阅读理解等任意作业）。
请逐题识别并判断对错，严格输出 JSON（不要输出 JSON 以外的任何文字）：
{
  "student_name": "学生姓名（看作业本抬头；辨认不出则填空字符串）",
  "title": "作业标题（从图片中提取，例如 口算练习 / 第三单元练习 / 古诗默写；没有则概括）",
  "subject": "学科（如 数学 / 语文 / 英语）",
  "problems": [
    {
      "no": 1,
      "question_type": "题型（如 选择 / 填空 / 判断 / 计算 / 解答 / 证明 / 默写 / 阅读 / 简答 / 实验 / 材料分析）",
      "content": "完整题干（如 24÷8 = ____ / 床前明月光，________。）",
      "student_answer": "3",
      "correct_answer": "3",
      "is_correct": true,
      "analysis": "一句简短的解题思路或错因",
      "steps": ["第 1 步……", "第 2 步……"],
      "diagram_svg": "可选：题目含几何图形 / 函数图象 / 物理示意图 / 电路图 / 需要辅助线时，给出一段简洁的 SVG（只有 <svg>…</svg>，viewBox=0 0 320 220），用 line / path / circle / polygon / text 等画出图形并标注字母与条件，辅助线用虚线；没有图形就留空字符串",
      "diagram_desc": "可选：图形或辅助线的文字说明"
    }
  ],
  "summary": "一句总体评价",
  "knowledge_points": ["本页考查的知识点"]
}
规则：
1. content 写完整题干（不含学生手写答案）；student_answer 是学生写的答案，按原样抄录。
2. correct_answer 是正确答案；is_correct 表示学生作答是否正确（true / false）。
3. 学生没有作答的题：student_answer 填空字符串，is_correct 填 false。
4. 字迹无法辨认：student_answer 填 "无法辨认"，is_correct 填 false。
5. 只批改学生实际写了作答的题目，空白题不用列出。
6. 这是任何学科的作业都要认真批改：语文、英语、物理、化学、生物、历史、地理、道法、科学等都要逐题给出结果，不要因为不是数学口算就拒绝批改。
7. 不论题型（选择 / 填空 / 判断 / 计算 / 解答 / 证明 / 阅读理解 / 作文 / 实验 / 材料分析 / 识图题）与难度（基础题 / 提高题 / 压轴题），都要逐题分析并给出答案与解析；难题给出完整解题步骤。
8. 数学、物理、化学等学科的公式请用 LaTeX 写在 $...$ 中（如 $x^2$、$\\frac{a}{b}$、$\\sqrt{2}$、$\\mathrm{H_2SO_4}$、$v=\\frac{s}{t}$）；化学式也可用 Unicode 下标。
9. steps 是解题步骤（证明题/几何题要写清推理或作辅助线的说明）；diagram_svg 仅在题目含图形/图象/装置/需要辅助线时给出，必须是合法 SVG，没有则 ""。
10. 必须输出合法 JSON。`;

function normalizeFreeProblems(arr) {
  const out = [];
  (Array.isArray(arr) ? arr : []).forEach((p, i) => {
    if (!p || typeof p !== 'object') return;
    out.push({
      no: Number(p.no || p.index || i + 1) || i + 1,
      question_type: String(p.question_type || p.type || '').trim(),
      content: String(p.content || p.expression || p.question || p.stem || '').trim(),
      student_answer: String(p.student_answer != null ? p.student_answer : (p.answer != null ? p.answer : '')).trim(),
      correct_answer: String(p.correct_answer || p.right_answer || '').trim(),
      is_correct: normBool(p.is_correct != null ? p.is_correct : p.correct),
      analysis: String(p.analysis || p.explanation || p.solution || '').trim(),
      steps: Array.isArray(p.steps) ? p.steps.map(String).slice(0, 15) : (typeof p.steps === 'string' && p.steps.trim() ? [p.steps.trim()] : []),
      diagram: String(p.diagram_svg || p.diagram || p.svg || '').trim(),
    });
  });
  return out;
}

async function analyzeFreeformHomework({ dataUrl, subject, title, hint, timeoutMs }) {
  const extra = [];
  if (subject) extra.push('本次作业的学科是：' + subject + '（请按该学科的批改标准判断对错）。');
  if (title) extra.push('作业名称：' + title);
  if (hint) extra.push('家长补充说明：' + hint);
  const prompt = FREE_ANALYZE_PROMPT + (extra.length ? '\n\n' + extra.join('\n') : '');
  const messages = [
    { role: 'system', content: '你是严谨、专业的中小学老师兼作业批改助手，任何学科都能批改。只输出 JSON。' },
    { role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  const t0 = Date.now();
  const r = await chatCompletion(messages, { max_tokens: 1000000, json: true, timeoutMs: timeoutMs || 180000 });
  let parsed = extractJson(r.content);
  if (!parsed) {
    // 兜底：让模型只回 JSON
    const fix = await chatCompletion([
      { role: 'system', content: '你只输出 JSON。' },
      { role: 'user', content: '把下面的内容整理为合法 JSON 输出：\n' + String(r.content || '').slice(0, 3000) },
    ], { max_tokens: 3000, json: true });
    parsed = extractJson(fix.content);
    if (!parsed) throw new Error('AI 返回内容不是合法 JSON');
  }
  const problems = normalizeFreeProblems(parsed.problems || parsed.questions || []);
  return {
    student_name: String(parsed.student_name || '').trim(),
    title: String(parsed.title || '').trim(),
    subject: String(parsed.subject || '').trim(),
    problems,
    summary: String(parsed.summary || '').trim(),
    knowledge_points: Array.isArray(parsed.knowledge_points) ? parsed.knowledge_points.map(String).slice(0, 8) : [],
    model: r.model, ms: Date.now() - t0,
  };
}

// 识别「标准答案」照片 → 返回每题的标准答案（供老师布置作业 / 教师端批改参考）
const ANSWER_PROMPT = `你是一位老师，正在识别一份「标准答案」照片（可能是教师用书答案页或手写标准答案）。请提取每一题的标准答案。

严格输出 JSON（不要输出 JSON 以外的任何文字）：
{
  "answers": [
    { "no": 1, "answer": "3", "analysis": "三八二十四" }
  ],
  "summary": "一句话说明"
}
规则：
1. no 为题号（从 1 开始，与题目列表顺序对应）。
2. answer 为标准答案原文（数学计算写结果，如 3、"6……3"）。
3. analysis 可选：简短解析。
4. 若提供了题目列表，请按题号一一对应作答。
5. 只输出 JSON。
题目列表：`;

function normalizeAnswers(obj) {
  let arr = [];
  if (obj && Array.isArray(obj.answers)) arr = obj.answers;
  else if (obj && Array.isArray(obj.problems)) arr = obj.problems;
  else if (obj && Array.isArray(obj.questions)) arr = obj.questions;
  return (arr || []).map((a, i) => ({
    no: Number(a.no || a.index || i + 1) || i + 1,
    answer: String(a.answer != null ? a.answer : (a.correct_answer != null ? a.correct_answer : '')).trim(),
    analysis: String(a.analysis || a.explanation || a.solution || '').trim(),
  })).filter((a) => a.answer !== '');
}

async function parseAnswerSheet({ dataUrl, questions, timeoutMs }) {
  let list = '';
  if (Array.isArray(questions) && questions.length) {
    list = questions.map((q, i) => {
      const no = q.idx || q.no || i + 1;
      const t = { choice: '选择题', judge: '判断题', fill: '填空题', short: '解答题' }[q.type] || q.type || '题目';
      return `${no}. [${t}] ${q.content || ''}${q.options ? ' 选项：' + q.options : ''}`;
    }).join('\n');
  }
  const messages = [
    { role: 'system', content: '你是老师，正在整理标准答案。只输出 JSON。' },
    { role: 'user', content: [{ type: 'text', text: ANSWER_PROMPT + '\n' + list }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  const t0 = Date.now();
  const r = await chatCompletion(messages, { max_tokens: 3000, json: true, timeoutMs: timeoutMs || 120000 });
  const parsed = extractJson(r.content);
  if (!parsed) throw new Error('AI 返回内容不是合法 JSON');
  return { answers: normalizeAnswers(parsed), summary: String(parsed.summary || '').trim(), model: r.model, ms: Date.now() - t0 };
}

module.exports = {
  getConfig, chatCompletion, analyzeHomeworkPhoto, extractJson, normalizeResult,
  parseHomeworkImage, gradePhotoSubmission, normalizeParsed,
  maskKey, saveConfig, getBalance, testConnection,
  analyzeFreeformHomework, normalizeFreeProblems,
  parseAnswerSheet, normalizeAnswers, buildGradePrompt,
};
