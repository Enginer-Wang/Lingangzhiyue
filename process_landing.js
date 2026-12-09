'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;
let html = fs.readFileSync(path.join(root, 'landing_raw.html'), 'utf8');

const V = 'https://zjz-photos-01a167eb3f04732c9c53425a609025b5-tosalias.tos-cn-shanghai.volces.com';
html = html.split(V + '/site/images/').join('/images/');
html = html.split(V + '/site/uploads/').join('/uploads/');
// 视频保持外链（离线时降级，不影响主体）
// 后端管理入口指向本地管理员端
html = html.split('href="#" id="adminEntry"').join('href="/school_admin/dashboard" id="adminEntry"');

fs.writeFileSync(path.join(root, 'public', 'index.html'), html, 'utf8');
console.log('Wrote public/index.html, size =', html.length);
console.log('remaining volces refs:', (html.match(/volces\.com/g) || []).length);
