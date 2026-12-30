// Buffy's Office Bridge: a tiny local server that holds the live office state.
// No dependencies. Normally started together with the game by: npm start
// (or alone with: npm run bridge  /  node bridge.mjs)
//
// Endpoints (all JSON unless noted):
//   GET  /                  -> status page (HTML): which sites are connected
//   GET  /health            -> bridge stats and per-site status
//   GET  /state             -> projects + chats for the game
//   POST /ingest            -> userscript sends the visible sidebar chats of one site
//   POST /note              -> the game queues a note for one chat
//   GET  /notes?site=...    -> userscript reads pending notes (optional &chatId=...)
//   POST /note-result       -> userscript marks a note sent / failed / still pending
//   GET  /buffy-office-bridge.user.js -> the userscript file (for easy install)
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.BRIDGE_PORT || 7777);
const HOST = process.env.BRIDGE_HOST || '127.0.0.1';
const STALE_MS = 90_000;          // A site with no report for this long leaves the office. 90 s also covers background-tab timer throttling.
const NOTE_MAX_AGE_MS = 15 * 60_000;
const BODY_LIMIT = 256 * 1024;

const STATUSES = new Set(['working', 'waiting', 'done', 'failed', 'idle']);
const SITE_LABELS = { freebuff: 'Freebuff', claude: 'Claude', chatgpt: 'ChatGPT' };
const KNOWN_SITES = ['freebuff', 'claude', 'chatgpt'];
const SITE_ORDER = { freebuff: 0, claude: 1, chatgpt: 2 };

/** @type {Map<string, any>} */
const sites = new Map();
/** @type {Array<any>} */
const notes = [];
const stats = { reports: 0, notesQueued: 0, notesSent: 0, startedAt: Date.now() };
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
  if (s === 'idle') return 'idle';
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

function sendHtml(res, status, html) {
  cors(res);
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store'
  });
  res.end(html);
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

function normalizeIngest(body) {
  if (!body || typeof body !== 'object') throw Object.assign(new Error('Body must be a JSON object.'), { statusCode: 400 });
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

function buildState() {
  const now = Date.now();
  const projects = [];
  const fresh = freshSites(now).sort((a, b) => {
    const ao = SITE_ORDER[a.site] ?? 50;
    const bo = SITE_ORDER[b.site] ?? 50;
    return ao - bo || a.site.localeCompare(b.site);
  });
  for (const entry of fresh) {
    for (const project of entry.projects) {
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
    pendingCount: notes.filter((entry) => entry.status === 'pending').length
  };
}

function siteStatusList(now = Date.now()) {
  const keys = [...new Set([...KNOWN_SITES, ...sites.keys()])];
  keys.sort((a, b) => (SITE_ORDER[a] ?? 50) - (SITE_ORDER[b] ?? 50) || a.localeCompare(b));
  return keys.map((key) => {
    const entry = sites.get(key);
    const ageMs = entry ? now - entry.updatedAt : null;
    const connected = Boolean(entry) && ageMs <= STALE_MS;
    const projectCount = entry ? entry.projects.length : 0;
    const chatCount = entry ? entry.projects.reduce((n, p) => n + p.chats.length, 0) : 0;
    return {
      site: key,
      siteLabel: entry?.siteLabel || SITE_LABELS[key] || key,
      connected,
      stale: Boolean(entry) && !connected,
      chats: chatCount,
      projects: projectCount,
      ageSeconds: entry ? Math.round(ageMs / 1000) : null,
      lastReportAt: entry ? entry.updatedAt : null
    };
  });
}

function buildHealth() {
  const now = Date.now();
  const listed = siteStatusList(now);
  return {
    ok: true,
    service: "Buffy's Office Bridge",
    port: PORT,
    now,
    sites: listed,
    freshSites: listed.filter((s) => s.connected),
    staleSites: listed.filter((s) => s.stale).map((s) => s.site),
    projects: freshSites(now).reduce((n, s) => n + s.projects.length, 0),
    chats: freshSites(now).reduce((n, s) => n + s.projects.reduce((m, p) => m + p.chats.length, 0), 0),
    pendingNotes: notes.filter((entry) => entry.status === 'pending').length,
    ...stats
  };
}

function findChat(chatId) {
  const state = buildState();
  for (const project of state.projects) {
    for (const chat of project.chats) {
      if (chat.id === chatId) {
        return { project, chat };
      }
    }
  }
  return null;
}

function pruneNotes() {
  const now = Date.now();
  for (let i = notes.length - 1; i >= 0; i--) {
    const entry = notes[i];
    if (entry.status === 'pending' && now - entry.createdAt > NOTE_MAX_AGE_MS) {
      notes.splice(i, 1);
    }
  }
  let sentKept = 0;
  for (let i = notes.length - 1; i >= 0; i--) {
    if (notes[i].status === 'sent') {
      sentKept++;
      if (sentKept > 50) notes.splice(i, 1);
    }
  }
}

function publicNote(entry) {
  return {
    id: entry.id,
    site: entry.site,
    siteLabel: entry.siteLabel,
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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function statusPage(health) {
  const rows = health.sites.map((s) => {
    const state = s.connected ? 'Connected' : (s.stale ? 'Stale report' : 'Not connected');
    const css = s.connected ? 'ok' : (s.stale ? 'warn' : 'off');
    const age = s.ageSeconds === null ? '—' : `${s.ageSeconds} s ago`;
    return `<tr data-site="${escapeHtml(s.site)}" data-connected="${s.connected ? '1' : '0'}">
        <td>${escapeHtml(s.siteLabel)}</td>
        <td class="${css}">${escapeHtml(state)}</td>
        <td>${s.chats} chat${s.chats === 1 ? '' : 's'} in ${s.projects} project${s.projects === 1 ? '' : 's'}</td>
        <td>${escapeHtml(age)}</td>
      </tr>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Buffy's Office Bridge</title>
<style>
  body { margin: 0; padding: 28px 18px; font-family: "Trebuchet MS", Verdana, system-ui, sans-serif; background: #1f2340; color: #fff; }
  main { max-width: 760px; margin: 0 auto; }
  h1 { font-size: 26px; margin: 0 0 4px; color: #ffd447; }
  p { line-height: 1.45; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; background: #2a2f55; border-radius: 12px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #3a4070; font-size: 14px; }
  th { font-size: 11px; letter-spacing: 1px; text-transform: uppercase; color: #c9d4ff; }
  tr:last-child td { border-bottom: none; }
  .ok { color: #8dff8d; font-weight: 800; }
  .warn { color: #ffe066; font-weight: 800; }
  .off { color: #ff9b9b; font-weight: 800; }
  code { background: #141731; padding: 2px 6px; border-radius: 6px; }
  a { color: #ffd447; }
  .foot { font-size: 13px; color: #bfc8e6; }
</style>
</head>
<body>
<main>
  <h1>Buffy's Office Bridge</h1>
  <p>This page shows which AI sites have sent their sidebar chats to the 3D office. It refreshes on its own.</p>
  <table>
    <thead><tr><th>Site</th><th>Status</th><th>Chats at their desks</th><th>Last report</th></tr></thead>
    <tbody id="siteRows">
      ${rows}
    </tbody>
  </table>
  <p id="summary">${health.chats} chats in ${health.projects} projects · ${health.pendingNotes} pending note${health.pendingNotes === 1 ? '' : 's'}</p>
  <p>Game: <a href="http://localhost:3000/">http://localhost:3000/</a><br>
     Userscript: <a href="/buffy-office-bridge.user.js">http://localhost:${PORT}/buffy-office-bridge.user.js</a><br>
     Health (JSON): <a href="/health">http://localhost:${PORT}/health</a></p>
  <p class="foot">A site shows <b>Connected</b> when its tab is open and the userscript has posted to <code>/ingest</code> in the last 90 seconds. No connection? Reload that site's tab and check that the userscript is enabled in Tampermonkey.</p>
</main>
<script>
(function () {
  var tbody = document.getElementById('siteRows');
  var summary = document.getElementById('summary');
  function labelOf(s) { return s.connected ? 'Connected' : (s.stale ? 'Stale report' : 'Not connected'); }
  function clsOf(s) { return s.connected ? 'ok' : (s.stale ? 'warn' : 'off'); }
  function refresh() {
    fetch('/health', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (h) {
      if (!h || !Array.isArray(h.sites)) return;
      tbody.textContent = '';
      h.sites.forEach(function (s) {
        var tr = document.createElement('tr');
        tr.setAttribute('data-site', s.site);
        tr.setAttribute('data-connected', s.connected ? '1' : '0');
        var cells = [s.siteLabel, labelOf(s), s.chats + ' chat' + (s.chats === 1 ? '' : 's') + ' in ' + s.projects + ' project' + (s.projects === 1 ? '' : 's'), s.ageSeconds === null ? '—' : s.ageSeconds + ' s ago'];
        cells.forEach(function (text, i) {
          var td = document.createElement('td');
          td.textContent = text;
          if (i === 1) td.className = clsOf(s);
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      summary.textContent = h.chats + ' chats in ' + h.projects + ' projects · ' + h.pendingNotes + ' pending note' + (h.pendingNotes === 1 ? '' : 's');
    }).catch(function () { /* bridge stopped; keep the last table */ });
  }
  setInterval(refresh, 3000);
})();
</script>
</body>
</html>`;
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

  if (req.method === 'GET' && pathname === '/') {
    sendHtml(res, 200, statusPage(buildHealth()));
    return;
  }

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(res, 200, buildHealth());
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

  if (req.method === 'GET' && pathname === '/state') {
    sendJson(res, 200, buildState());
    return;
  }

  if (req.method === 'GET' && pathname === '/notes') {
    const site = safeSiteKey(url.searchParams.get('site') || '');
    const chatId = clean(url.searchParams.get('chatId') || '', 40);
    pruneNotes();
    const pending = notes
      .filter((entry) => entry.status === 'pending' && (!site || entry.site === site) && (!chatId || entry.chatId === chatId))
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, 12)
      .map(publicNote);
    sendJson(res, 200, { ok: true, notes: pending });
    return;
  }

  if (req.method === 'POST' && pathname === '/ingest') {
    const body = await readBody(req);
    const entry = normalizeIngest(body);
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

  if (req.method === 'POST' && pathname === '/note') {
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
    const duplicate = notes.find(
      (entry) => entry.status === 'pending' && entry.chatId === chatId && entry.text === text
    );
    if (duplicate) {
      sendJson(res, 200, { ok: true, note: publicNote(duplicate), duplicate: true });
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
    notes.push(entry);
    stats.notesQueued++;
    pruneNotes();
    console.log(`[bridge] Note queued for "${entry.chatTitle}" on ${entry.siteLabel}: ${text.slice(0, 80)}`);
    sendJson(res, 201, { ok: true, note: publicNote(entry) });
    return;
  }

  if (req.method === 'POST' && pathname === '/note-result') {
    const body = await readBody(req);
    const id = clean(body.id || body.noteId, 64);
    const entry = notes.find((item) => item.id === id);
    if (!entry) {
      sendJson(res, 404, { ok: false, error: 'Note not found.' });
      return;
    }
    const status = clean(body.status, 12).toLowerCase();
    if (status === 'sent') {
      if (entry.status !== 'sent') stats.notesSent++;
      entry.status = 'sent';
      entry.sentAt = Date.now();
      entry.lastError = '';
      console.log(`[bridge] Note delivered to "${entry.chatTitle}" on ${entry.site}: ${entry.text.slice(0, 80)}`);
    } else if (status === 'pending' || status === 'failed') {
      entry.status = 'pending';
      entry.attempts = (entry.attempts || 0) + 1;
      entry.lastError = clean(body.error, 220) || (status === 'failed' ? 'Delivery failed.' : '');
      entry.lastAttemptAt = Date.now();
      logEvery(`note-fail:${entry.id}`, 10_000, `[bridge] Note for "${entry.chatTitle}" is still pending: ${entry.lastError || 'not attempted yet'}`);
    } else {
      sendJson(res, 400, { ok: false, error: 'status must be sent, failed or pending.' });
      return;
    }
    sendJson(res, 200, { ok: true, note: publicNote(entry) });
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
    console.error(`[bridge] Port ${PORT} is busy. Close the other game or bridge window and run "npm start" again.`);
  } else {
    console.error('[bridge] Failed to start:', err);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log("  Buffy's Office Bridge is listening on port " + PORT + '.');
  console.log(`  Status page:     http://localhost:${PORT}/`);
  console.log(`  Userscript file: http://localhost:${PORT}/buffy-office-bridge.user.js`);
  console.log(`  Game:            http://localhost:3000/`);
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
