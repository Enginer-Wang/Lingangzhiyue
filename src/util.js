'use strict';
// ---------- 通用工具 ----------
const crypto = require('node:crypto');

function escapeHtml(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function randomId(len = 16) {
  return crypto.randomBytes(len).toString('hex');
}

function hashPassword(pw) {
  return crypto.createHash('sha256').update('smartviso::' + pw).digest('hex');
}

function uid(prefix) {
  const n = crypto.randomInt(10000000, 99999999);
  return prefix + n;
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > 30 * 1024 * 1024) { tooLarge = true; chunks.length = 0; return; }
      if (!tooLarge) chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) {
        const e = new Error('请求内容过大（超过 30MB）。请压缩图片后再上传（系统会自动压缩，如仍失败请换一张更小的照片）');
        e.code = 'PAYLOAD_TOO_LARGE'; e.status = 413;
        reject(e);
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    req.on('error', () => resolve(null));
  });
}

async function parseFormBody(req) {
  const buf = await readBody(req);
  if (!buf) return {};
  const raw = buf.toString('utf8');
  const out = {};
  for (const pair of raw.split('&')) {
    const i = pair.indexOf('=');
    if (i < 0) continue;
    const k = decodeURIComponent(pair.slice(0, i).replace(/\+/g, ' '));
    const v = decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
    if (k) out[k] = v;
  }
  return out;
}

function parseJsonBody(req) {
  return readBody(req).then((buf) => {
    if (!buf) return {};
    try { return JSON.parse(buf.toString('utf8')); } catch { return {}; }
  });
}

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function redirect(res, location, status = 302) {
  res.writeHead(status, { Location: location });
  res.end();
}

function html(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
}

function fmtDate(d) {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`;
}

function todayStr() {
  const dt = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

// 相对时间
function timeAgo(d) {
  const t = new Date(d).getTime();
  const diff = Date.now() - t;
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return m + ' 分钟前';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' 小时前';
  const dd = Math.floor(h / 24);
  if (dd < 30) return dd + ' 天前';
  return fmtDate(d).slice(0, 10);
}

function avg(arr) {
  if (!arr.length) return 0;
  return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
}

// 清洗 AI 生成的 SVG（几何图形 / 辅助线 / 图象）：只保留 <svg> 本身，去掉脚本、事件、外链与危险标签
function sanitizeSvg(raw) {
  let s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  s = s.replace(/```[a-zA-Z]*/g, '').replace(/```/g, '');
  const m = s.match(/<svg[\s\S]*?<\/svg>/i);
  if (!m) return '';
  s = m[0];
  s = s.replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|link|meta|style|audio|video)[\s\S]*?<\/\1>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:href|href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
  return s;
}

// 估算逐题 AI 解析的「内容长度权重」，用于决定详情页用左右布局还是上下布局
function aiAnalysisWeight(qs, contentKey) {
  let n = 0;
  for (const q of (qs || [])) {
    n += String(q[contentKey || 'content'] || '').length;
    n += String(q.analysis || '').length;
    n += String(q.correct_answer || '').length;
    n += String(q.student_answer || '').length;
    try {
      const st = typeof q.steps === 'string' ? JSON.parse(q.steps) : q.steps;
      if (Array.isArray(st)) n += st.join('').length;
    } catch (e) { /* ignore */ }
    if (q.diagram) n += 500;
  }
  return n;
}

module.exports = {
  escapeHtml, randomId, hashPassword, uid, parseCookies, parseFormBody,
  parseJsonBody, json, redirect, html, fmtDate, todayStr, timeAgo, avg, sanitizeSvg, aiAnalysisWeight,
};
