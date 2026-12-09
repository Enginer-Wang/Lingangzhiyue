'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { initDB } = require('./src/db');
const { handle } = require('./src/router');

const PORT = process.env.PORT || 8787;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
};

initDB();

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) return false;
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://' + req.headers.host);
  const pathname = u.pathname;
  console.log(`[req] ${req.method} ${pathname} content-length=${req.headers['content-length'] || 0} expect=${req.headers['expect'] || '-'}`);

  // 静态资源优先
  if (pathname.startsWith('/assets/') || pathname.startsWith('/images/') || pathname.startsWith('/site/')) {
    if (serveStatic(req, res, pathname)) return;
  }

  handle(req, res, pathname, u).catch((err) => {
    console.error('[ERROR]', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('服务器内部错误: ' + err.message);
  });
});

server.listen(PORT, HOST, () => {
  console.log('智鉴琢 Smarviso 本地还原版已启动:');
  console.log(`  http://${HOST}:${PORT}/`);
  console.log('  演示账号: teacher / student / parent / admin （密码均为 123456）');
});
