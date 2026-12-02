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

/* ------------------------------------------------------------------
   Entrega: ZIP co xogo completo, xerado no servidor (sen dependencias).
   Usa o método "store" de ZIP: rápido, compatible con calquera sistema.
   ------------------------------------------------------------------ */
const BUNDLE_ROUTE = '/descargar/xogo-pau.zip';
const BUNDLE_ALIAS = '/download/xogo-pau.zip';
const BUNDLE_FILES = [
  'index.html', 'mundo3d.css', 'mundo3d.js', 'mundos3d.js', 'dudu3d.js',
  'audio3d.js', 'server.js', 'package.json', 'Dockerfile', 'README.md'
];
const BUNDLE_DIRS = ['vendor', 'assets', 'tests', 'respaldo'];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = entry.data;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([Buffer.concat(locals), centralBuf, end]);
}

async function walkFiles(absDir, relDir, out) {
  let entries;
  try { entries = await fsp.readdir(absDir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const abs = path.join(absDir, entry.name);
    const rel = relDir + '/' + entry.name;
    if (entry.isDirectory()) { await walkFiles(abs, rel, out); }
    else if (entry.isFile()) {
      try { out.push({ name: rel, data: await fsp.readFile(abs) }); } catch { /* ignorado */ }
    }
  }
}

let bundleCache = null;
async function buildBundle() {
  if (bundleCache) return bundleCache;
  const files = [];
  for (const rel of BUNDLE_FILES) {
    try { files.push({ name: rel, data: await fsp.readFile(path.join(ROOT, rel)) }); } catch { /* opcional */ }
  }
  for (const dir of BUNDLE_DIRS) { await walkFiles(path.join(ROOT, dir), dir, files); }
  bundleCache = zipStore(files);
  return bundleCache;
}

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

  if (pathOnly === BUNDLE_ROUTE || pathOnly === BUNDLE_ALIAS) {
    try {
      const zip = await buildBundle();
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': zip.length,
        'Content-Disposition': 'attachment; filename="xogo-pau.zip"',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(zip);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Non se puido preparar o paquete do xogo');
    }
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
