'use strict';
// ---------- 真实 AI 作业分析：上传照片 → DeepSeek 视觉识别 → 批改 → 学情分析（所有学科） ----------
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { getDB } = require('./db');
const { json, todayStr } = require('./util');
const ds = require('./deepseek');

const UPLOAD_ROOT = path.join(__dirname, '..', 'public', 'images', 'ai-uploads');

// 正在分析中的任务：teacherId → { scanId, at, inFlight }
// 用于「上一个任务没有分析完成，按钮不可再次点击」以及进度判断
// 最近 15 秒内还有分析活动（inFlight 请求中或刚完成）→ 视为「正在分析」
const STALE_MS = 15000;
const activeWork = new Map();

function nowStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// 解析 data URL → { buffer, mime, ext }
function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const m = /^data:(image\/(png|jpeg|jpg|webp));base64,([\s\S]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const ext = mime.includes('png') ? '.png' : (mime.includes('webp') ? '.webp' : '.jpg');
  return { buffer: Buffer.from(m[3], 'base64'), mime, ext };
}

function saveImage(dataUrl) {
  const p = parseDataUrl(dataUrl);
  if (!p) return null;
  const day = todayStr().replace(/-/g, '');
  const dir = path.join(UPLOAD_ROOT, day);
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(8).toString('hex') + p.ext;
  fs.writeFileSync(path.join(dir, name), p.buffer);
  return { url: '/images/ai-uploads/' + day + '/' + name, bytes: p.buffer.length };
}

// 当前是否有「正在分析」的任务（inFlight 请求中，或最近 8 秒内还有活动）
function liveScan(teacherId) {
  const a = activeWork.get(teacherId);
  if (!a) return null;
  if (a.inFlight > 0 || Date.now() - a.at < STALE_MS) {
    const s = getDB().prepare('SELECT * FROM ai_scans WHERE id = ?').get(a.scanId);
    if (s && (s.status === 'running' || s.status === 'pending')) return s;
  }
  return null;
}

// 把「状态是 running 但其实已没有分析请求在跑」的任务标记为 interrupted（页面刷新后可重新开始）
function sweepStale(teacherId) {
  const db = getDB();
  const rows = db.prepare("SELECT id FROM ai_scans WHERE teacher_id = ? AND status IN ('running', 'pending')").all(teacherId);
  let n = 0;
  for (const r of rows) {
    const a = activeWork.get(teacherId);
    const live = a && a.scanId === r.id && (a.inFlight > 0 || Date.now() - a.at < STALE_MS);
    if (!live) {
      db.prepare("UPDATE ai_scans SET status = 'interrupted', updated_at = ? WHERE id = ?").run(nowStr(), r.id);
      n++;
    }
  }
  return n;
}

// 给任务补上学科 / 任务名 / 班级上下文，让模型按学科与任务主题批改
function scanContext(db, scanId) {
  const s = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
  if (!s) return { subject: '', title: '', context: '' };
  const subj = s.subject_id ? db.prepare('SELECT name FROM subjects WHERE id = ?').get(s.subject_id) : null;
  const cls = s.class_id ? db.prepare('SELECT name FROM classes WHERE id = ?').get(s.class_id) : null;
  const subject = subj ? subj.name : '';
  const parts = [];
  if (subject) parts.push('学科：' + subject);
  if (s.title) parts.push('分析任务名称：' + s.title);
  if (cls) parts.push('班级：' + cls.name);
  return { subject, title: s.title || '', context: parts.join('；') };
}

// 新建一次 AI 作业分析任务
function handleScanCreate(req, res, body, user) {
  const db = getDB();
  // 上一个任务还没分析完成 → 不允许再点（返回同一个 scan_id 与提示）
  const live = liveScan(user.id);
  if (live) {
    json(res, 200, {
      success: false, busy: true, scan_id: live.id,
      error: '上一个分析任务还没完成（' + (live.processed_count || 0) + '/' + (live.total_files || 0) + ' 张），请等它分析完成后再试',
    });
    return;
  }
  sweepStale(user.id);
  const title = String(body.title || '').trim() || ('AI 作业分析 ' + todayStr());
  const subjectId = Number(body.subject_id) || user.subject_id || 2;
  const classId = Number(body.class_id) || 0;
  const totalFiles = Math.max(1, Number(body.total_files) || 1);
  const id = db.prepare(`INSERT INTO ai_scans (teacher_id, title, subject_id, class_id, status, image_count, model, created_at, total_files, processed_count, updated_at)
    VALUES (?, ?, ?, ?, 'running', 0, ?, ?, ?, 0, ?)`)
    .run(user.id, title, subjectId, classId, ds.getConfig().model, nowStr(), totalFiles, nowStr()).lastInsertRowid;
  activeWork.set(user.id, { scanId: id, at: Date.now(), inFlight: 0 });
  json(res, 200, { success: true, scan_id: id, model: ds.getConfig().model, total_files: totalFiles });
}

// —— 核心：AI 分析一张图片并写入 items / questions（同步接口 & 后台任务共用）——
async function analyzeImageCore(scanId, teacherId, dataUrl, studentNameOverride) {
  const db = getDB();
  let saved;
  try { saved = saveImage(dataUrl); } catch (e) { return { ok: false, code: 'SAVE_FAILED', error: '保存图片失败: ' + e.message }; }

  // 按「学科 + 分析任务名称 + 班级」来批改这张图片
  const ctx = scanContext(db, scanId);
  let result;
  try {
    result = await ds.analyzeHomeworkPhoto({
      dataUrl,
      subject: ctx.subject,
      taskTitle: ctx.title,
      subjectContext: ctx.context,
    });
  } catch (e) {
    const info = describeAiError(e);
    return { ok: false, code: info.code, error: info.message, image_path: saved.url };
  }

  const problems = result.problems || [];
  const correct = problems.filter((p) => p.is_correct).length;
  const wrong = problems.length - correct;
  const total = 100;
  const score = problems.length ? Math.round((correct / problems.length) * total) : 0;
  const studentName = String(studentNameOverride || result.student_name || '未识别姓名').trim() || '未识别姓名';
  const raw = JSON.stringify(result);

  const itemId = db.prepare(`INSERT INTO ai_scan_items
    (scan_id, teacher_id, image_path, student_name, score, total, correct_count, wrong_count, summary, model, raw_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(scanId, teacherId, saved.url, studentName, score, total, correct, wrong, result.summary || '', result.model || ds.getConfig().model, raw, nowStr()).lastInsertRowid;

  const insQ = db.prepare(`INSERT INTO ai_scan_questions
    (item_id, scan_id, no, question_type, expression, student_answer, correct_answer, is_correct, analysis, steps, diagram)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const q of problems) {
    insQ.run(itemId, scanId, q.no, q.question_type || '', q.expression, q.student_answer, q.correct_answer, q.is_correct ? 1 : 0, q.analysis || '',
      JSON.stringify(q.steps || []), q.diagram || '');
  }

  db.prepare('UPDATE ai_scans SET image_count = (SELECT COUNT(*) FROM ai_scan_items WHERE scan_id = ?) WHERE id = ?').run(scanId, scanId);

  return {
    ok: true, itemId, image_path: saved.url, student_name: studentName, score, total,
    correct_count: correct, wrong_count: wrong, summary: result.summary || '', problems, model: result.model, ms: result.ms,
  };
}

// 分析一张照片（真实调用 DeepSeek 视觉模型；任何学科）—— 兼容旧同步接口
async function handleAnalyzeImage(req, res, body, user) {
  const db = getDB();
  const dataUrl = body.dataUrl || body.image || body.image_data;
  if (!dataUrl) { json(res, 200, { success: false, error: '缺少图片数据 dataUrl', code: 'NO_IMAGE' }); return; }
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）', code: 'BAD_FORMAT' }); return; }
  if (parsed.buffer.length < 1024) { json(res, 200, { success: false, error: '图片太小，无法识别', code: 'TOO_SMALL' }); return; }

  let scanId = Number(body.scan_id) || 0;
  let scanRow = null;
  if (scanId) {
    scanRow = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(scanId, user.id);
    if (!scanRow) { json(res, 200, { success: false, error: '任务不存在' }); return; }
    if (scanRow.status === 'done') { json(res, 200, { success: false, error: '该分析任务已完成' }); return; }
  } else {
    const title = String(body.title || '').trim() || ('AI 作业分析 ' + todayStr());
    scanId = db.prepare(`INSERT INTO ai_scans (teacher_id, title, subject_id, class_id, status, image_count, model, created_at, total_files, processed_count, updated_at)
      VALUES (?, ?, ?, ?, 'running', 0, ?, ?, 1, 0, ?)`)
      .run(user.id, title, Number(body.subject_id) || user.subject_id || 2, Number(body.class_id) || 0, ds.getConfig().model, nowStr(), nowStr()).lastInsertRowid;
    scanRow = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
  }

  // 登记：这个老师有任务正在分析（按钮在此期间不可再次点击）
  let aw = activeWork.get(user.id);
  if (!aw || aw.scanId !== scanId) { aw = { scanId, at: Date.now(), inFlight: 0 }; activeWork.set(user.id, aw); }
  aw.inFlight = (aw.inFlight || 0) + 1;
  aw.at = Date.now();

  let attemptOk = false;
  try {
    const r = await analyzeImageCore(scanId, user.id, dataUrl, body.student_name);
    if (!r.ok) {
      json(res, 200, { success: false, error: r.error, code: r.code || 'AI_ERROR', retryable: true, image_path: r.image_path || '' });
      return;
    }
    attemptOk = true;
    json(res, 200, {
      success: true, scan_id: scanId, item_id: r.itemId, image_path: r.image_path,
      student_name: r.student_name, score: r.score, total: r.total,
      correct_count: r.correct_count, wrong_count: r.wrong_count,
      summary: r.summary, problems: r.problems, model: r.model, ms: r.ms,
    });
  } catch (e) {
    try { json(res, 200, { success: false, error: 'AI 分析异常: ' + e.message, code: 'ANALYZE_EXCEPTION', retryable: true }); } catch { /* already sent */ }
  } finally {
    // 注意：只有成功才给 processed_count +1 —— 失败不计数，客户端可对同一张图自动重试一次。
    aw.inFlight = Math.max(0, (aw.inFlight || 1) - 1);
    aw.at = Date.now();
    try {
      const cur = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
      if (attemptOk && cur && cur.status !== 'done' && cur.status !== 'interrupted') {
        const processed = (cur.processed_count || 0) + 1;
        const totalFiles = cur.total_files || 1;
        const finished = processed >= totalFiles;
        db.prepare('UPDATE ai_scans SET processed_count = ?, updated_at = ?, status = ? WHERE id = ?')
          .run(processed, nowStr(), finished ? 'done' : 'running', scanId);
        if (finished) activeWork.delete(user.id);
      }
    } catch { /* ignore */ }
  }
}

// —— 后台队列：图片上传入队 → 服务端后台逐张串行分析（切换页面不会中断）——
const runners = new Set();

function fileToDataUrl(urlPath) {
  try {
    const abs = path.join(__dirname, '..', 'public', String(urlPath).replace(/^\/+/, ''));
    const buf = fs.readFileSync(abs);
    const ext = path.extname(abs).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
    return 'data:' + mime + ';base64,' + buf.toString('base64');
  } catch (e) { return null; }
}

// 上传一张（已压缩的）图片 → 保存 + 入队（不立刻分析）
function handleScanAddImage(req, res, body, user) {
  const db = getDB();
  const scanId = Number(body.scan_id) || 0;
  const scan = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(scanId, user.id);
  if (!scan) { json(res, 200, { success: false, error: '任务不存在' }); return; }
  if (scan.status !== 'running' && scan.status !== 'pending') { json(res, 200, { success: false, error: '任务已结束，无法继续上传图片' }); return; }
  const dataUrl = body.dataUrl || body.image;
  const parsed = dataUrl ? parseDataUrl(dataUrl) : null;
  if (!parsed) { json(res, 200, { success: false, error: '图片格式不支持（需要 data:image/...;base64,...）', code: 'BAD_FORMAT' }); return; }
  if (parsed.buffer.length < 1024) { json(res, 200, { success: false, error: '图片太小，无法识别', code: 'TOO_SMALL' }); return; }
  let saved;
  try { saved = saveImage(dataUrl); } catch (e) { json(res, 200, { success: false, error: '保存图片失败: ' + e.message, code: 'SAVE_FAILED' }); return; }
  const qid = db.prepare(`INSERT INTO ai_scan_queue (scan_id, teacher_id, filename, image_path, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'pending', ?, ?)`).run(scanId, user.id, String(body.filename || '').slice(0, 200), saved.url, nowStr(), nowStr()).lastInsertRowid;
  const aw = activeWork.get(user.id);
  if (aw && aw.scanId === scanId) aw.at = Date.now();
  json(res, 200, { success: true, id: qid, image_path: saved.url });
}

// 所有图片上传完毕 → 启动服务端后台任务（HTTP 立即返回，不等分析结束）
function handleScanStart(req, res, body, user) {
  const db = getDB();
  const scanId = Number(body.scan_id) || 0;
  const scan = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(scanId, user.id);
  if (!scan) { json(res, 200, { success: false, error: '任务不存在' }); return; }
  if (scan.status === 'done') { json(res, 200, { success: false, error: '该分析任务已完成' }); return; }
  if (scan.status === 'interrupted') { json(res, 200, { success: false, error: '该分析任务已中断，请重新创建任务' }); return; }
  const total = db.prepare('SELECT COUNT(*) c FROM ai_scan_queue WHERE scan_id = ?').get(scanId).c;
  if (!total) { json(res, 200, { success: false, error: '还没有上传任何图片' }); return; }
  db.prepare("UPDATE ai_scans SET total_files = ?, status = 'running', updated_at = ? WHERE id = ?").run(total, nowStr(), scanId);
  startRunner(scanId);
  json(res, 200, { success: true, scan_id: scanId, total, started: true });
}

function startRunner(scanId) {
  if (runners.has(scanId)) return;
  runners.add(scanId);
  setImmediate(async () => {
    try { await runScan(scanId); }
    catch (e) { console.error('[ai_scan runner]', e && e.message); }
    finally { runners.delete(scanId); }
  });
}

// 服务端后台串行分析：一次只分析一张（一个老师同时只有一个任务），全部完成才置 done
async function runScan(scanId) {
  const db = getDB();
  const scan0 = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
  if (!scan0) return;
  const teacherId = scan0.teacher_id;
  activeWork.set(teacherId, { scanId, at: Date.now(), inFlight: 0 });
  try {
    for (;;) {
      const q = db.prepare("SELECT * FROM ai_scan_queue WHERE scan_id = ? AND status = 'pending' ORDER BY id LIMIT 1").get(scanId);
      if (!q) break;
      db.prepare("UPDATE ai_scan_queue SET status = 'processing', updated_at = ? WHERE id = ?").run(nowStr(), q.id);
      const aw = activeWork.get(teacherId);
      if (aw) { aw.inFlight = 1; aw.at = Date.now(); }
      const dataUrl = fileToDataUrl(q.image_path);
      let r;
      try {
        r = dataUrl ? await analyzeImageCore(scanId, teacherId, dataUrl, null) : { ok: false, code: 'NO_FILE', error: '图片文件已丢失，无法分析' };
        if (!r.ok) {    // 服务端自动重试一次（客户端切走页面也不会丢）
          await new Promise((rs) => setTimeout(rs, 800));
          if (dataUrl) r = await analyzeImageCore(scanId, teacherId, dataUrl, null);
        }
      } catch (e) {
        r = { ok: false, error: '分析异常：' + (e && e.message || e) };
      }
      if (aw) { aw.inFlight = 0; aw.at = Date.now(); }

      if (r.ok) db.prepare("UPDATE ai_scan_queue SET status = 'done', item_id = ?, error = '', updated_at = ? WHERE id = ?").run(r.itemId, nowStr(), q.id);
      else db.prepare("UPDATE ai_scan_queue SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(String(r.error || '分析失败').slice(0, 300), nowStr(), q.id);

      const cur = db.prepare('SELECT processed_count FROM ai_scans WHERE id = ?').get(scanId);
      db.prepare('UPDATE ai_scans SET processed_count = ?, updated_at = ? WHERE id = ?').run((cur ? cur.processed_count || 0 : 0) + 1, nowStr(), scanId);
    }
  } finally {
    const cur = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
    if (cur && cur.status !== 'interrupted') {
      const total = cur.total_files || cur.processed_count || 0;
      db.prepare("UPDATE ai_scans SET status = 'done', processed_count = ?, updated_at = ? WHERE id = ?").run(total, nowStr(), scanId);
    }
    const aw = activeWork.get(teacherId);
    if (aw && aw.scanId === scanId) activeWork.delete(teacherId);
  }
}

// 把底层错误翻译成用户看得懂的失败原因（供前端提示）
function describeAiError(e) {
  const msg = String((e && e.message) || e || '');
  const st = e && e.status;
  if (e && (e.name === 'AbortError' || /abort|timed? ?out|超时/i.test(msg))) {
    return { code: 'AI_TIMEOUT', message: 'AI 分析超时（图片较大或题目较多）：请重试，或换一张更小更清楚的照片' };
  }
  if (st === 401 || st === 403) return { code: 'AI_AUTH', message: 'AI 服务鉴权失败：请系统管理员在「AI API 设置」检查 API Key' };
  if (st === 402) return { code: 'AI_BALANCE', message: 'AI 服务余额不足：请联系系统管理员充值' };
  if (st === 429) return { code: 'AI_RATE', message: 'AI 服务请求过于频繁（限流）：请稍等片刻再试' };
  if (st === 400) return { code: 'AI_BAD_REQUEST', message: 'AI 服务拒绝了这次请求：' + msg.replace(/^DeepSeek API \d+:\s*/, '').slice(0, 160) };
  if (e && e.html) return { code: 'AI_BAD_RESPONSE', message: 'AI 服务返回了 HTML 错误页（网关异常），已自动重试；如仍失败请稍后再试' };
  if (st && st >= 500) return { code: 'AI_SERVICE', message: 'AI 服务暂时不可用（HTTP ' + st + '）：请稍后重试' };
  if (/fetch failed|ECONN|ETIMEDOUT|socket|network/i.test(msg)) return { code: 'AI_NETWORK', message: '连接 AI 服务失败（网络异常）：请检查网络后重试' };
  if (/JSON|Unexpected token/i.test(msg)) return { code: 'AI_FORMAT', message: 'AI 返回的内容不是合法 JSON（格式异常）：已自动重试；如仍失败请再试一次' };
  return { code: 'AI_ERROR', message: 'AI 识别失败：' + msg };
}

// 客户端一轮批量分析结束后调用：收尾（失败重试后仍失败的也把进度补齐 → 任务 done）
function handleScanFinish(req, res, body, user) {
  const db = getDB();
  const id = Number(body.scan_id || body.id || 0);
  const s = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!s) { json(res, 404, { success: false, error: '任务不存在' }); return; }
  const total = Math.max(s.total_files || 0, s.processed_count || 0, s.image_count || 0);
  db.prepare("UPDATE ai_scans SET status = 'done', processed_count = ?, updated_at = ? WHERE id = ?").run(total, nowStr(), id);
  const a = activeWork.get(user.id);
  if (a && a.scanId === id) activeWork.delete(user.id);
  json(res, 200, { success: true, scan_id: id, processed: total, total });
}

// 分析进度（用于页面刷新后恢复进度显示 / 判断是否仍在分析）
function handleScanProgress(req, res, body, user) {
  const db = getDB();
  const id = Number(body.scan_id || body.id || 0);
  const s = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!s) { json(res, 404, { success: false, error: '任务不存在' }); return; }
  let status = s.status;
  const a = activeWork.get(user.id);
  const live = a && a.scanId === s.id && (a.inFlight > 0 || Date.now() - a.at < STALE_MS);
  if ((status === 'running' || status === 'pending') && !live) {
    db.prepare("UPDATE ai_scans SET status = 'interrupted', updated_at = ? WHERE id = ?").run(nowStr(), s.id);
    status = 'interrupted';
    if (a && a.scanId === s.id) activeWork.delete(user.id);
  }
  const total = s.total_files || 0;
  const processed = s.processed_count || 0;
  let queue = [];
  try {
    queue = db.prepare(`SELECT q.id, q.filename, q.status, q.error, q.item_id, i.student_name, i.score, i.correct_count, i.wrong_count
      FROM ai_scan_queue q LEFT JOIN ai_scan_items i ON i.id = q.item_id WHERE q.scan_id = ? ORDER BY q.id`).all(s.id);
  } catch (e) { queue = []; }
  json(res, 200, {
    success: true, scan_id: s.id, status, live,
    processed, total,
    percent: total ? Math.min(100, Math.round(processed / total * 100)) : (status === 'done' ? 100 : 0),
    queue,
  });
}

// 班级/整体分析：每题错误率 + 需讲解题目
function analyzeScan(scanId) {
  const db = getDB();
  const scan = db.prepare('SELECT * FROM ai_scans WHERE id = ?').get(scanId);
  if (!scan) return null;
  const items = db.prepare('SELECT * FROM ai_scan_items WHERE scan_id = ? ORDER BY id').all(scanId);
  const qs = db.prepare('SELECT * FROM ai_scan_questions WHERE scan_id = ? ORDER BY no, id').all(scanId);

  // 不同学生拿到的题面可能不同（同题号、不同算式），按题号聚合才符合「第 N 题错误率」
  const groups = new Map();
  for (const q of qs) {
    const key = String(q.no || 0);
    if (!groups.has(key)) groups.set(key, { no: q.no, total: 0, wrong: 0, exprs: new Map(), answers: [], types: new Map() });
    const g = groups.get(key);
    g.total += 1;
    if (!q.is_correct) g.wrong += 1;
    const ex = String(q.expression || '').trim();
    g.exprs.set(ex, (g.exprs.get(ex) || 0) + 1);
    const ty = String(q.question_type || '').trim();
    if (ty) g.types.set(ty, (g.types.get(ty) || 0) + 1);
    g.answers.push(q.student_answer);
  }
  const questions = [...groups.values()].map((g) => {
    const exprs = [...g.exprs.entries()].sort((a, b) => b[1] - a[1]);
    const single = exprs.length === 1;
    const rate = g.total ? Math.round((g.wrong / g.total) * 100) : 0;
    return {
      no: g.no,
      expression: single ? exprs[0][0] : '',
      label: single ? exprs[0][0] : ('第 ' + g.no + ' 题（' + exprs.length + ' 种题面）'),
      total: g.total, wrong: g.wrong, rate,
      need_explain: g.total > 0 && rate >= 50,
    };
  }).sort((a, b) => a.no - b.no);

  const avg = items.length ? Math.round(items.reduce((s, i) => s + i.score, 0) / items.length) : 0;
  const totalCorrect = items.reduce((s, i) => s + i.correct_count, 0);
  const totalQ = items.reduce((s, i) => s + i.correct_count + i.wrong_count, 0);
  return {
    scan, items, questions,
    summary: {
      students: items.length,
      avg_score: avg,
      total_questions: totalQ,
      correct_rate: totalQ ? Math.round((totalCorrect / totalQ) * 100) : 0,
      need_explain: questions.filter((q) => q.need_explain),
    },
  };
}

// GET/POST 读取任务分析数据
function handleScanSummary(req, res, body, user) {
  const id = Number(body.scan_id || body.id);
  const a = analyzeScan(id);
  if (!a) { json(res, 404, { success: false, error: '任务不存在' }); return; }
  json(res, 200, { success: true, scan: a.scan, items: a.items, questions: a.questions, summary: a.summary });
}

// 删除 AI 任务
function handleScanDelete(req, res, body, user) {
  const db = getDB();
  const id = Number(body.id);
  const s = db.prepare('SELECT * FROM ai_scans WHERE id = ? AND teacher_id = ?').get(id, user.id);
  if (!s) { json(res, 200, { success: false, error: '任务不存在' }); return; }
  db.prepare('DELETE FROM ai_scan_questions WHERE scan_id = ?').run(id);
  db.prepare('DELETE FROM ai_scan_items WHERE scan_id = ?').run(id);
  db.prepare('DELETE FROM ai_scans WHERE id = ?').run(id);
  const a = activeWork.get(user.id);
  if (a && a.scanId === id) activeWork.delete(user.id);
  json(res, 200, { success: true });
}

module.exports = {
  handleScanCreate, handleAnalyzeImage, handleScanSummary, handleScanDelete, analyzeScan, parseDataUrl, saveImage,
  handleScanProgress, liveScan, sweepStale, handleScanFinish, describeAiError,
  handleScanAddImage, handleScanStart,
};
