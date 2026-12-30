// Buffy's Office Bridge: a tiny local server that holds the live office state.
// No dependencies. Start with: npm run bridge   (or: node bridge.mjs)
//
// Endpoints (all return JSON):
//   GET  /health                         -> bridge stats
//   GET  /api/office                     -> projects + chats for the game
//   POST /api/report                     -> userscript sends visible chats
//   POST /api/message                    -> game sends a note to a worker
//   GET  /api/outbox?site=...            -> userscript reads pending notes
//   POST /api/outbox/:id                 -> userscript marks a note sent / pending
//   GET  /buffy-office-bridge.user.js    -> the userscript file (for easy install)
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.BRIDGE_PORT || 4317);
const HOST = process.env.BRIDGE_HOST || '127.0.0.1';
const STALE_MS = 90_000;          // A site with no report for this long leaves the office. 90 s also covers background-tab timer throttling.
const OUTBOX_MAX_AGE_MS = 15 * 60_000;
const BODY_LIMIT = 256 * 1024;

const STATUSES = new Set(['working', 'waiting', 'done', 'failed']);
const SITE_LABELS = { freebuff: 'Freebuff', claude: 'Claude', chatgpt: 'ChatGPT' };
const SITE_ORDER = { freebuff: 0, claude: 1, chatgpt: 2 };

/** @type {Map<string, any>} */
const sites = new Map();
/** @type {Array<any>} */
const outbox = [];
const stats = { reports: 0, messages: 0, sent: 0, startedAt: Date.now() };
const lastLog = new Map();

function logEvery(key, ms, ...args) {
  const now = Date.now();
  if (now - (lastLog.get(key) || 0) < ms) return;
  lastLog.set(key, now);
  console.log(...args);
}

function clean(value, max = 200) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function multiLine(value, max = 400) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function safeSiteKey(value) {
  return clean(value, 32).toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function slug(value) {
  return clean(value, 80).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 44) || 'group';
}

function safeStatus(value) {
  const s = clean(value, 16).toLowerCase();
  return STATUSES.has(s) ? s : 'waiting';
}

function safeUrl(value) {
  const raw = clean(value, 600);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    url.hash = '';
    return url.href.slice(0, 500);
  } catch {
    return '';
  }
}

function chatIdFor(site, projectName, url, title) {
  return createHash('sha1').update(`${site}|${projectName}|${url || title}`).digest('hex').slice(0, 12);
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  // Let a page on a public site call this loopback bridge directly from the console,
  // even in browsers that send a Private Network Access / Local Network Access preflight.
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Local-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '600');
}

function sendJson(res, status, data) {
  cors(res);
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        const error = new Error('Request body is too large.');
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        const error = new Error('Body is not valid JSON.');
        error.statusCode = 400;
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function normalizeReport(body) {
  const site = safeSiteKey(body.site);
  if (!site) throw Object.assign(new Error('Missing site.'), { statusCode: 400 });
  const siteLabel = clean(body.siteLabel, 40) || SITE_LABELS[site] || site;
  const projectsIn = Array.isArray(body.projects) ? body.projects.slice(0, 18) : [];
  const projects = [];
  for (const projectIn of projectsIn) {
    if (!projectIn || typeof projectIn !== 'object') continue;
    const name = clean(projectIn.name, 64);
    if (!name) continue;
    const chats = [];
    const seen = new Set();
    for (const chatIn of Array.isArray(projectIn.chats) ? projectIn.chats.slice(0, 30) : []) {
      if (!chatIn || typeof chatIn !== 'object') continue;
      const title = clean(chatIn.title, 120);
      if (title.length < 2) continue;
      const url = safeUrl(chatIn.url);
      const id = chatIdFor(site, name, url, title);
      if (seen.has(id)) continue;
      seen.add(id);
      chats.push({
        id,
        title,
        status: safeStatus(chatIn.status),
        lastMessage: multiLine(chatIn.lastMessage, 360),
        url,
        active: Boolean(chatIn.active)
      });
    }
    if (chats.length) projects.push({ id: `${slug(site)}:${slug(name)}`, name, chats });
  }
  return {
    site,
    siteLabel,
    pageUrl: safeUrl(body.pageUrl),
    projects,
    updatedAt: Date.now(),
    reportCount: (sites.get(site)?.reportCount || 0) + 1
  };
}

function freshSites(now = Date.now()) {
  return [...sites.values()].filter((entry) => now - entry.updatedAt <= STALE_MS);
}

function buildOffice() {
  const now = Date.now();
  const projects = [];
  const fresh = freshSites(now).sort((a, b) => {
    const ao = SITE_ORDER[a.site] ?? 50;
    const bo = SITE_ORDER[b.site] ?? 50;
    return ao - bo || a.site.localeCompare(b.site);
  });
  for (const entry of fresh) {
    for (const project of entry.projects) {
      for (const chat of project.chats) {
        chat.lastMessage = chat.lastMessage || '';
      }
      projects.push({
        id: `${entry.site}:${project.id}`,
        name: project.name,
        site: entry.site,
        siteLabel: entry.siteLabel,
        updatedAt: entry.updatedAt,
        chats: project.chats
      });
    }
  }
  return {
    ok: true,
    connected: true,
    updatedAt: now,
    expiresInMs: STALE_MS,
    projects,
    pendingCount: outbox.filter((entry) => entry.status === 'pending').length
  };
}

function findChat(chatId) {
  const office = buildOffice();
  for (const project of office.projects) {
    for (const chat of project.chats) {
      if (chat.id === chatId) {
        return { project, chat, site: sites.get(project.site) };
      }
    }
  }
  return null;
}

function pruneOutbox() {
  const now = Date.now();
  for (let i = outbox.length - 1; i >= 0; i--) {
    const entry = outbox[i];
    if (entry.status === 'pending' && now - entry.createdAt > OUTBOX_MAX_AGE_MS) {
      outbox.splice(i, 1);
    }
  }
  let sentKept = 0;
  for (let i = outbox.length - 1; i >= 0; i--) {
    if (outbox[i].status === 'sent') {
      sentKept++;
      if (sentKept > 50) outbox.splice(i, 1);
    }
  }
}

function publicOutbox(entry) {
  return {
    id: entry.id,
    site: entry.site,
    chatId: entry.chatId,
    chatTitle: entry.chatTitle,
    chatUrl: entry.chatUrl,
    projectName: entry.projectName,
    text: entry.text,
    status: entry.status,
    createdAt: entry.createdAt,
    attempts: entry.attempts || 0,
    lastError: entry.lastError || ''
  };
}

async function handle(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
    const office = buildOffice();
    sendJson(res, 200, {
      ok: true,
      service: "Buffy's Office Bridge",
      now: Date.now(),
      freshSites: freshSites().map((s) => ({
        site: s.site,
        siteLabel: s.siteLabel,
        projects: s.projects.length,
        chats: s.projects.reduce((n, p) => n + p.chats.length, 0),
        ageSeconds: Math.round((Date.now() - s.updatedAt) / 1000)
      })),
      staleSites: [...sites.values()].filter((s) => Date.now() - s.updatedAt > STALE_MS).map((s) => s.site),
      projects: office.projects.length,
      chats: office.projects.reduce((n, p) => n + p.chats.length, 0),
      pendingNotes: office.pendingCount,
      ...stats
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/buffy-office-bridge.user.js') {
    try {
      const script = await readFile(path.join(ROOT, 'userscript', 'buffy-office-bridge.user.js'), 'utf8');
      cors(res);
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Length': Buffer.byteLength(script),
        'Cache-Control': 'no-store'
      });
      res.end(script);
    } catch {
      sendJson(res, 404, { ok: false, error: 'Userscript file not found.' });
    }
    return;
  }

  if (req.method === 'GET' && pathname === '/api/office') {
    sendJson(res, 200, buildOffice());
    return;
  }

  if (req.method === 'GET' && pathname === '/api/outbox') {
    const site = safeSiteKey(url.searchParams.get('site') || '');
    pruneOutbox();
    const entries = outbox
      .filter((entry) => entry.status === 'pending' && (!site || entry.site === site))
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, 12)
      .map(publicOutbox);
    sendJson(res, 200, { ok: true, entries });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/report') {
    const body = await readBody(req);
    const entry = normalizeReport(body);
    sites.set(entry.site, entry);
    stats.reports++;
    logEvery(
      `report:${entry.site}`,
      15_000,
      `[bridge] ${entry.siteLabel}: ${entry.projects.length} project(s), ${entry.projects.reduce((n, p) => n + p.chats.length, 0)} chat(s) at their desks.`
    );
    sendJson(res, 200, {
      ok: true,
      site: entry.site,
      projects: entry.projects.length,
      chats: entry.projects.reduce((n, p) => n + p.chats.length, 0),
      now: entry.updatedAt
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/api/message') {
    const body = await readBody(req);
    const chatId = clean(body.chatId, 40);
    const text = multiLine(body.text, 500);
    if (!chatId) {
      sendJson(res, 400, { ok: false, error: 'Missing chatId.' });
      return;
    }
    if (!text) {
      sendJson(res, 400, { ok: false, error: 'Write a short note first.' });
      return;
    }
    const found = findChat(chatId);
    if (!found) {
      sendJson(res, 404, { ok: false, error: 'That chat is not at its desk right now. Wait for the next report.' });
      return;
    }
    const duplicate = outbox.find(
      (entry) => entry.status === 'pending' && entry.chatId === chatId && entry.text === text
    );
    if (duplicate) {
      sendJson(res, 200, { ok: true, entry: publicOutbox(duplicate), duplicate: true });
      return;
    }
    const entry = {
      id: randomUUID(),
      site: found.project.site,
      siteLabel: found.project.siteLabel,
      projectName: found.project.name,
      chatId,
      chatTitle: found.chat.title,
      chatUrl: found.chat.url || '',
      text,
      status: 'pending',
      createdAt: Date.now(),
      attempts: 0,
      lastError: ''
    };
    outbox.push(entry);
    stats.messages++;
    pruneOutbox();
    console.log(`[bridge] Note queued for "${entry.chatTitle}" on ${entry.siteLabel}: ${text.slice(0, 80)}`);
    sendJson(res, 201, { ok: true, entry: publicOutbox(entry) });
    return;
  }

  const outboxMatch = pathname.match(/^\/api\/outbox\/([a-zA-Z0-9-]+)$/);
  if (req.method === 'POST' && outboxMatch) {
    const body = await readBody(req);
    const entry = outbox.find((item) => item.id === outboxMatch[1]);
    if (!entry) {
      sendJson(res, 404, { ok: false, error: 'Note not found.' });
      return;
    }
    const status = clean(body.status, 12).toLowerCase();
    if (status === 'sent') {
      if (entry.status !== 'sent') stats.sent++;
      entry.status = 'sent';
      entry.sentAt = Date.now();
      entry.lastError = '';
      console.log(`[bridge] Note delivered to "${entry.chatTitle}" on ${entry.site}: ${entry.text.slice(0, 80)}`);
    } else if (status === 'pending') {
      entry.status = 'pending';
      entry.attempts = (entry.attempts || 0) + 1;
      entry.lastError = clean(body.error, 220);
      entry.lastAttemptAt = Date.now();
      logEvery(`note-fail:${entry.id}`, 10_000, `[bridge] Note for "${entry.chatTitle}" is still pending: ${entry.lastError || 'not attempted yet'}`);
    } else {
      sendJson(res, 400, { ok: false, error: 'status must be sent or pending.' });
      return;
    }
    sendJson(res, 200, { ok: true, entry: publicOutbox(entry) });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Unknown bridge endpoint.' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const status = err && err.statusCode ? err.statusCode : 500;
    if (status >= 500) console.error('[bridge] request failed:', err);
    sendJson(res, status, { ok: false, error: err && err.message ? err.message : 'Bridge error.' });
  });
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[bridge] Port ${PORT} is busy. Another bridge may already be running.`);
  } else {
    console.error('[bridge] Failed to start:', err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log("  Buffy's Office Bridge is listening.");
  console.log(`  Address for the userscript:  http://localhost:${PORT}`);
  console.log('');
  console.log(`  Userscript file:  http://localhost:${PORT}/buffy-office-bridge.user.js`);
  console.log('  Or install the local file:  userscript/buffy-office-bridge.user.js');
  console.log('');
  console.log('  Open the game with:  npm start   ->  http://localhost:3000');
  console.log('  Press Ctrl+C here to stop the bridge.');
  console.log('');
});

// Keep the bridge from holding a terminal open forever during accidental double starts.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
