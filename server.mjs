// Tiny static file server for the game. No dependencies.
// Start with: npm start   (or: node server.mjs)
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8'
};

function sendText(res, status, text) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(text);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method not allowed. Use GET.');
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      sendText(res, 400, 'Bad path.');
      return;
    }
    if (pathname === '/') pathname = '/index.html';
    if (pathname === '/health') {
      sendText(res, 200, JSON.stringify({ ok: true, service: 'ai-slaves-3d-world', port: PORT }));
      return;
    }
    if (pathname.split('/').some((part) => part.startsWith('.') && part.length > 0)) {
      sendText(res, 403, 'Hidden files are not served.');
      return;
    }
    const filePath = path.resolve(ROOT, `.${pathname}`);
    if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
      sendText(res, 403, 'Outside the project folder.');
      return;
    }
    const info = await stat(filePath);
    if (!info.isFile()) {
      sendText(res, 404, 'Not found.');
      return;
    }
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': 'no-store'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(filePath);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      sendText(res, 404, 'Not found.');
    } else {
      console.error('[server] request failed:', err && err.message ? err.message : err);
      if (!res.headersSent) sendText(res, 500, 'Server error.');
      else res.destroy();
    }
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[server] Port ${PORT} is busy. Close the other game tab or set a different PORT.`);
  } else {
    console.error('[server] Failed to start:', err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  AI SLAVES 3D WORLD is open for business.');
  console.log(`  Open this address:  http://localhost:${PORT}`);
  console.log('');
  console.log('  For real chats, run the bridge too:  npm start  (starts the game and bridge together)');
  console.log('  Press Ctrl+C here to stop the game server.');
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
