import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const root = join(__dirname, '..');
const dist = join(root, 'dist');

const api = createApi({ filename: join(root, 'workspace.sqlite'), port: 3000 });

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
};

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://local');
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) {
    api.handler(req, res);
    return;
  }

  const filePath = join(dist, pathname === '/' || !pathname.includes('.') ? '/index.html' : pathname);
  try {
    const stream = createReadStream(filePath);
    const ext = pathname.slice(pathname.lastIndexOf('.'));
    const contentType = mime[ext] || (pathname === '/' || !ext ? 'text/html; charset=utf-8' : 'application/octet-stream');
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
    stream.pipe(res);
    stream.on('error', () => {
      if (!res.writableEnded) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
      }
    });
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
});

server.listen(3000, '127.0.0.1', () => {
  console.log('Kontext-Server läuft auf http://127.0.0.1:3000');
});
