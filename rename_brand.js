'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'src');
const replacements = [
  ['智鉴琢 Smarviso', '临港慧批'],
  ['智鉴琢', '临港慧批'],
  ['Smarviso', '慧批'],
  ['师小智', 'AI助手'],
];

function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.js')) {
      let s = fs.readFileSync(p, 'utf8');
      let changed = false;
      for (const [from, to] of replacements) {
        if (s.includes(from)) { s = s.split(from).join(to); changed = true; }
      }
      if (changed) { fs.writeFileSync(p, s, 'utf8'); console.log('updated', p); }
    }
  }
}
walk(ROOT);
console.log('DONE');
