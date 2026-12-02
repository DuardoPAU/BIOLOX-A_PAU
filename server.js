import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt']);

function resolveTarget(urlPath) {
  let clean = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  if (clean.endsWith('/')) clean += 'index.html';
  const full = path.normalize(path.join(ROOT, clean));
  if (!full.startsWith(ROOT)) return null;
  return full;
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  const pathOnly = (String(req.url || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/');
  if (pathOnly === '/healthz' || pathOnly === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, service: 'xogo-pau', ts: Date.now() }));
    return;
  }

  const target = resolveTarget(req.url || '/');
  if (!target) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(target);
    if (stat.isDirectory()) {
      return serve(path.join(target, 'index.html'), req, res);
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>404</title><p>Non atopado. <a href="/">Volver ao xogo</a></p>');
    return;
  }
  return serve(target, req, res);
});

async function serve(file, req, res) {
  let data;
  try {
    data = await fsp.readFile(file);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const type = TYPES[ext] || 'application/octet-stream';
  const headers = {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  };

  const accept = String(req.headers['accept-encoding'] || '');
  if (COMPRESSIBLE.has(ext) && data.length > 1024 && accept.includes('gzip')) {
    try {
      data = zlib.gzipSync(data, { level: 6 });
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    } catch { /* serve uncompressed */ }
  }
  headers['Content-Length'] = data.length;

  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  res.end(data);
}

server.listen(PORT, HOST, () => {
  console.log(`XOGO PAU · servidor estático en http://${HOST}:${PORT}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
  });
}

export { server, fs };
