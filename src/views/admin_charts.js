'use strict';
// ---------- 管理员端图表（纯 SVG / CSS，无外部依赖） ----------
const { escapeHtml } = require('../util');
const esc = escapeHtml;

// 多序列折线图
function multiLineChart({ labels, series, width = 640, height = 230 }) {
  const padL = 34, padR = 14, padT = 16, padB = 26;
  const iw = width - padL - padR, ih = height - padT - padB;
  const max = Math.max(1, ...series.flatMap((s) => s.points));
  const niceMax = Math.ceil(max / 5) * 5 || 5;
  const x = (i) => padL + (labels.length <= 1 ? iw / 2 : (i / (labels.length - 1)) * iw);
  const y = (v) => padT + ih - (v / niceMax) * ih;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const yy = padT + f * ih;
    const val = Math.round(niceMax * (1 - f));
    return `<line x1="${padL}" x2="${width - padR}" y1="${yy}" y2="${yy}" stroke="rgba(148,163,184,0.22)"/>` +
      `<text x="${padL - 6}" y="${yy + 3}" text-anchor="end" font-size="9" fill="#94a3b8">${val}</text>`;
  }).join('');

  const xLabels = labels.map((l, i) =>
    `<text x="${x(i).toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="9" fill="#94a3b8">${esc(l)}</text>`).join('');

  const paths = series.map((s, si) => {
    const d = s.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ');
    const dots = s.points.map((p, i) =>
      `<circle cx="${x(i).toFixed(1)}" cy="${y(p).toFixed(1)}" r="3.2" fill="${s.color}"><title>${esc(s.name)} ${esc(labels[i] || '')}: ${p}</title></circle>`).join('');
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="chart-line" style="stroke-dasharray:2000;stroke-dashoffset:2000;animation:drawLine 1.2s ease forwards ${0.15 + si * 0.2}s;"/>${dots}`;
  }).join('');

  return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;">${grid}${xLabels}${paths}</svg>`;
}

// 多色饼图
function pieChart({ items, size = 148 }) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const cx = size / 2, cy = size / 2, r = size / 2 - 2;
  if (!items.length) return '';
  if (items.length === 1) {
    return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${items[0].color}"/></svg>`;
  }
  let start = -Math.PI / 2;
  const paths = items.map((it) => {
    const ang = (it.value / total) * Math.PI * 2;
    const x1 = cx + r * Math.cos(start), y1 = cy + r * Math.sin(start);
    const x2 = cx + r * Math.cos(start + ang), y2 = cy + r * Math.sin(start + ang);
    const large = ang > Math.PI ? 1 : 0;
    const d = `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
    start += ang;
    return `<path d="${d}" fill="${it.color}" stroke="#fff" stroke-width="1.5"><title>${esc(it.label)}: ${it.value}</title></path>`;
  }).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${paths}</svg>`;
}

// 等距 3D 柱状图（SVG 画顶面 / 正面 / 侧面）
function bar3D({ items, width = 640, height = 250 }) {
  const n = Math.max(1, items.length);
  const max = Math.max(1, ...items.map((i) => i.value));
  const baseY = height - 34;
  const skewX = 14, skewY = 12;
  const barW = Math.max(22, Math.min(58, (width - 60) / n - 30));
  const gap = (width - 60 - barW * n) / n;
  const maxH = height - 100;
  let out = '';

  out += `<line x1="16" y1="${baseY}" x2="${width - 12}" y2="${baseY}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>`;
  items.forEach((it, i) => {
    const h = Math.max(4, (it.value / max) * maxH);
    const x = 34 + i * (barW + gap);
    const top = baseY - h;
    out += `<polygon points="${x + barW},${top} ${x + barW + skewX},${top - skewY} ${x + barW + skewX},${baseY - skewY} ${x + barW},${baseY}" fill="#0f172a" opacity=".22"/>`;
    out += `<rect x="${x}" y="${top}" width="${barW}" height="${h}" rx="3" fill="${it.color}"/>`;
    out += `<polygon points="${x},${top} ${x + skewX},${top - skewY} ${x + barW + skewX},${top - skewY} ${x + barW},${top}" fill="${it.color}" opacity=".6"/>`;
    out += `<text x="${x + barW / 2}" y="${top - 20}" text-anchor="middle" font-size="12" font-weight="700" fill="#1e293b">${it.value}</text>`;
    out += `<text x="${x + barW / 2 + 4}" y="${baseY + 18}" text-anchor="middle" font-size="10" fill="#64748b">${esc(it.label)}</text>`;
  });
  return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;">${out}</svg>`;
}

function legend(items) {
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  return items.map((it) => `<div class="chart-legend-row">
    <span class="chart-dot" style="background:${it.color}"></span>
    <span class="chart-legend-label">${esc(it.label)}</span>
    <span class="chart-legend-val">${it.value} · ${Math.round(it.value / total * 100)}%</span>
  </div>`).join('');
}

module.exports = { multiLineChart, pieChart, bar3D, legend };
