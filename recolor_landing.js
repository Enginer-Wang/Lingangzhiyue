'use strict';
const fs = require('fs');
const p = 'D:/Code/smart guide/smartviso/public/index.html';
let s = fs.readFileSync(p, 'utf8');
const map = {
  '#3b82f6': '#1d1d1f',
  '#60a5fa': '#3a3a3c',
  '59,130,246': '29,29,31',
  '#8b5cf6': '#6e6e73',
  '#bfdbfe': '#d1d1d6',
  '#ddd6fe': '#e5e5ea',
  '#10b981': '#1d1d1f',
  '#34d399': '#3a3a3c',
  '#f59e0b': '#6e6e73',
  '#fbbf24': '#8e8e93',
  '#a78bfa': '#8e8e93',
  '#eef4ff': '#f0f0f2',
  '#f4efff': '#e8e8ea',
};
for (const [k, v] of Object.entries(map)) s = s.split(k).join(v);
fs.writeFileSync(p, s, 'utf8');
console.log('index.html recolored (monochrome)');
