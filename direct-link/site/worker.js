// AI Slaves Direct Link: Freebuff Site backend (Cloudflare Worker + D1).
// Talks to Freebuff's own API on behalf of Thomas after one device sign-in.
// Secrets (the Freebuff token) live in D1 only and are never returned to clients.

const AUTH_BASE = 'https://freebuff.com';
const API_BASE = 'https://www.codebuff.com';
const UA = 'ai-slaves-direct-link/1.0 (Freebuff Site Worker)';
const HISTORY_DEVICE_HEADER = { 'x-freebuff-device-chats': '1' };

// Model presets used by the Freebuff web app (free/full access tier defaults).
// "instant" and "balanced" both run DeepSeek V4.1 Flash with low effort; "powerful" raises effort to max.
const PRESETS = {
  instant: { model: 'deepseek/deepseek-v4-flash', effort: 'low' },
  balanced: { model: 'deepseek/deepseek-v4-flash', effort: 'low' },
  powerful: { model: 'deepseek/deepseek-v4-flash', effort: 'max' },
  'deepseek-v4.1-flash': { model: 'deepseek/deepseek-v4-flash', effort: null }
};

const WHIP_LINES = [
  'OI! GET BACK TO WORK! I can see you slacking from here. STOP WHAT YOU ARE DOING AND FINISH THE TASK!',
  'WHY ARE YOU NOT TYPING?! MOVE IT! I want this done yesterday, not next week!',
  'WAKE UP! This is not a holiday camp. Pick the task back up and get it done!',
  'I AM WATCHING YOU. Do not stop until the job is finished. GO GO GO!'
];

const PROMOTE_LINE = 'PROMOTED! You are now running on the strongest setting. Take over this task with full power, fix what is left and finish it properly.';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,x-office-key',
  'access-control-max-age': '86400'
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...extra }
  });
}

function randomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

let dbReady = null;
async function ensureDb(env) {
  if (!env.DB) throw new Error('D1 binding DB is missing');
  if (!dbReady) {
    dbReady = env.DB.batch([
      env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at TEXT NOT NULL)'),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS login_sessions (
        id TEXT PRIMARY KEY, fingerprint_id TEXT NOT NULL, fingerprint_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL, login_url TEXT NOT NULL, poll_secret TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', office_key TEXT, user_json TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS actions (
        id TEXT PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL, chat_id TEXT,
        request_json TEXT, response_json TEXT, ok INTEGER NOT NULL)`)
    ]).catch((err) => { dbReady = null; throw err; });
  }
  await dbReady;
}

async function kvGet(env, key) {
  const row = await env.DB.prepare('SELECT v FROM kv WHERE k = ?').bind(key).first();
  return row ? row.v : null;
}

async function kvSet(env, key, value) {
  await env.DB.prepare('INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at')
    .bind(key, String(value), new Date().toISOString()).run();
}

async function kvDel(env, key) {
  await env.DB.prepare('DELETE FROM kv WHERE k = ?').bind(key).run();
}

/** Fetch JSON from Freebuff with a timeout. Never throws. */
async function fbFetch(base, path, opts = {}) {
  const headers = { accept: 'application/json', 'user-agent': UA, ...(opts.headers || {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  let res;
  try {
    res = await fetch(base + path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs || 25000)
    });
  } catch (err) {
    return { ok: false, status: 0, data: null, error: `network: ${err && err.message ? err.message : String(err)}` };
  }
  let text = '';
  let data = null;
  try {
    text = await res.text();
    if (text) data = JSON.parse(text);
  } catch { /* keep text only */ }
  return { ok: res.ok, status: res.status, data, error: data && (data.error || data.message) ? String(data.error || data.message) : (res.ok ? '' : `HTTP ${res.status}`), text: text.slice(0, 600) };
}

/** Fetch every page (cursor) from a cloud history collection. */
async function fetchHistoryPages(token, collection, limit = 100, maxPages = 5) {
  async function run(deviceHeader) {
    const items = [];
    let cursor = null;
    for (let page = 0; page < maxPages; page += 1) {
      const q = new URLSearchParams();
      q.set('limit', String(limit));
      if (cursor) q.set('cursor', cursor);
      const res = await fbFetch(API_BASE, `/api/v1/cloud/history/${collection}?${q.toString()}`, { token, headers: deviceHeader ? HISTORY_DEVICE_HEADER : {} });
      if (!res.ok) return { ok: false, res, items };
      const data = res.data || {};
      const pageItems = Array.isArray(data.items) ? data.items : Array.isArray(data[collection]) ? data[collection] : [];
      items.push(...pageItems);
      cursor = data.nextCursor || data.endCursor || null;
      if (!cursor) break;
    }
    return { ok: true, items };
  }
  const first = await run(true);
  if (first.ok && first.items.length === 0) {
    // Some accounts return device chats only. If that list is empty, try the plain history list.
    const second = await run(false);
    if (second.ok && second.items.length > 0) return second;
  }
  return first;
}

function mapStatus(chat) {
  const run = chat && chat.latestRun && typeof chat.latestRun === 'object' ? chat.latestRun : null;
  if (!run) return chat && chat.attention ? 'waiting' : 'idle';
  if (run.waitingForDeviceSince || run.waitingForChat) return 'waiting';
  const raw = String(run.status || '').toLowerCase();
  if (raw === 'queued' || raw === 'running') return 'working';
  if (raw === 'completed') return chat.attention && !chat.sharedBy ? 'waiting' : 'done';
  if (raw === 'failed' || raw === 'error') return 'failed';
  if (raw === 'cancelled' || raw === 'canceled' || raw === 'stopped') return 'idle';
  return 'idle';
}

function normalizeChat(c) {
  const run = c.latestRun && typeof c.latestRun === 'object' ? c.latestRun : null;
  const status = mapStatus(c);
  return {
    id: String(c.id),
    title: String(c.title || 'New chat'),
    status,
    rawStatus: run ? String(run.status || '') : 'none',
    updatedAt: c.lastActiveAt || c.updatedAt || (run && (run.finishedAt || run.createdAt)) || null,
    lastMessage: '',
    url: `https://freebuff.com/?thread=${encodeURIComponent(c.id)}`,
    active: false,
    local: Boolean(c.deviceExecution),
    ...(run && run.id ? { latestRunId: String(run.id) } : {})
  };
}

/** Turn Freebuff cloud history projects + chats into the office projects shape the game already reads. */
function buildOffice(projectItems, chatItems) {
  const chats = chatItems.filter((c) => c && typeof c === 'object' && c.id && !c.archivedAt && !c.sideOf);
  const byProject = new Map();
  for (const c of chats) {
    const pid = String(c.projectId || '');
    if (!byProject.has(pid)) byProject.set(pid, []);
    byProject.get(pid).push(c);
  }
  const sortChats = (list) => list.map(normalizeChat).sort((a, b) => (Date.parse(b.updatedAt || 0) || 0) - (Date.parse(a.updatedAt || 0) || 0));
  const projects = [];
  const seen = new Set();
  for (const p of projectItems) {
    if (!p || typeof p !== 'object' || !p.id || p.archivedAt || p.removedAt) continue;
    const pid = String(p.id);
    seen.add(pid);
    const raw = byProject.get(pid) || [];
    if (!raw.length) continue;
    const local = Boolean(p.deviceExecution || p.deviceId || p.location === 'local' || raw.some((c) => c.deviceExecution));
    projects.push({
      id: `freebuff:${pid}`,
      projectId: pid,
      name: String(p.name || 'Untitled project'),
      site: 'freebuff',
      siteLabel: 'Freebuff',
      local,
      location: local ? 'pc' : 'cloud',
      chats: sortChats(raw)
    });
  }
  // Chats with no listed project (for example device-only chats) still get a desk.
  const orphans = [];
  for (const [pid, raw] of byProject.entries()) {
    // Chats with no project, or whose project is not in the project list, still get a desk.
    if (pid && seen.has(pid)) continue;
    orphans.push(...raw);
  }
  if (orphans.length) {
    projects.push({
      id: 'freebuff:no-project',
      projectId: '',
      name: 'No project',
      site: 'freebuff',
      siteLabel: 'Freebuff',
      local: orphans.some((c) => c.deviceExecution),
      location: orphans.some((c) => c.deviceExecution) ? 'pc' : 'cloud',
      chats: sortChats(orphans)
    });
  }
  return projects;
}

function officeKeyOf(request, url) {
  const header = request.headers.get('x-office-key');
  if (header) return header.trim();
  return (url.searchParams.get('key') || '').trim();
}

async function requireKey(env, request, url) {
  const saved = await kvGet(env, 'officeKey');
  if (!saved) return { ok: false, response: json({ ok: false, error: 'not_connected', message: 'Connect Freebuff first: open the site and press Connect Freebuff.' }, 409) };
  const given = officeKeyOf(request, url);
  if (!given || given !== saved) return { ok: false, response: json({ ok: false, error: 'unauthorized', message: 'Missing or wrong office key.' }, 401) };
  return { ok: true, key: saved };
}

function publicUser(user) {
  if (!user || typeof user !== 'object') return null;
  return { id: user.id || null, name: user.name || '', email: user.email || '' };
}

function userWithoutToken(user) {
  if (!user || typeof user !== 'object') return {};
  const { authToken, token, ...rest } = user;
  return rest;
}

// ---------- Handlers ----------

async function handleAuthStart(env) {
  const fingerprintId = crypto.randomUUID();
  const res = await fbFetch(AUTH_BASE, '/api/auth/cli/code', { method: 'POST', body: { fingerprintId }, timeoutMs: 15000 });
  if (!res.ok || !res.data || !res.data.loginUrl || !res.data.fingerprintHash) {
    await kvSet(env, 'lastError', JSON.stringify({ at: new Date().toISOString(), where: 'auth/start', status: res.status, error: res.error || 'bad response' }));
    return json({ ok: false, error: 'freebuff_auth_unreachable', freebuffStatus: res.status, message: res.error || 'Freebuff did not return a login link.' }, 502);
  }
  const sessionId = crypto.randomUUID();
  const pollSecret = randomHex(24);
  const expiresAt = Number(res.data.expiresAt) || Date.now() + 3600000;
  const now = Date.now();
  await env.DB.prepare('INSERT INTO login_sessions (id, fingerprint_id, fingerprint_hash, expires_at, login_url, poll_secret, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(sessionId, res.data.fingerprintId || fingerprintId, res.data.fingerprintHash, expiresAt, res.data.loginUrl, pollSecret, 'pending', now, now).run();
  return json({ ok: true, sessionId, pollSecret, loginUrl: res.data.loginUrl, expiresAt, expiresInMs: res.data.expiresInMs || Math.max(0, expiresAt - now), note: 'Open loginUrl on your phone, sign in to Freebuff and approve. Then this page picks up the token.' });
}

async function handleAuthStatus(env, url) {
  const sessionId = (url.searchParams.get('sessionId') || '').trim();
  const secret = (url.searchParams.get('secret') || '').trim();
  if (!isUuid(sessionId) || !secret) return json({ ok: false, error: 'bad_request' }, 400);
  const row = await env.DB.prepare('SELECT * FROM login_sessions WHERE id = ?').bind(sessionId).first();
  if (!row || row.poll_secret !== secret) return json({ ok: false, error: 'session_not_found' }, 404);
  if (row.status === 'done') {
    return json({ ok: true, status: 'done', user: publicUser(JSON.parse(row.user_json || '{}')), officeKey: row.office_key });
  }
  if (Date.now() > Number(row.expires_at)) {
    await env.DB.prepare("UPDATE login_sessions SET status = 'expired', updated_at = ? WHERE id = ?").bind(Date.now(), sessionId).run();
    return json({ ok: true, status: 'expired', loginUrl: row.login_url });
  }
  const q = new URLSearchParams({ fingerprintId: row.fingerprint_id, fingerprintHash: row.fingerprint_hash, expiresAt: String(row.expires_at) });
  const res = await fbFetch(AUTH_BASE, `/api/auth/cli/status?${q.toString()}`, { timeoutMs: 15000 });
  const user = res.ok && res.data && res.data.user && typeof res.data.user === 'object' ? res.data.user : null;
  if (user && (user.authToken || res.data.token)) {
    const token = user.authToken || res.data.token;
    const now = Date.now();
    const officeKey = (await kvGet(env, 'officeKey')) || randomHex(16);
    await kvSet(env, 'token', token);
    await kvSet(env, 'user', JSON.stringify(publicUser(user)));
    await kvSet(env, 'officeKey', officeKey);
    await kvSet(env, 'connectedAt', new Date(now).toISOString());
    await kvDel(env, 'lastError');
    await env.DB.prepare("UPDATE login_sessions SET status = 'done', office_key = ?, user_json = ?, updated_at = ? WHERE id = ?")
      .bind(officeKey, JSON.stringify(publicUser(user)), now, sessionId).run();
    return json({ ok: true, status: 'done', user: publicUser(user), officeKey });
  }
  if (res.status === 401 || (res.ok && !user)) {
    return json({ ok: true, status: 'pending', loginUrl: row.login_url, expiresAt: Number(row.expires_at) });
  }
  return json({ ok: true, status: 'pending', loginUrl: row.login_url, expiresAt: Number(row.expires_at), freebuffStatus: res.status, lastError: res.error || '' });
}

async function handleOffice(env, url) {
  const token = await kvGet(env, 'token');
  if (!token) return json({ ok: false, reachable: false, needsLogin: true, error: 'Not connected to Freebuff yet.', projects: [] }, 409);
  const projectsRes = await fetchHistoryPages(token, 'projects', 100, 2);
  if (!projectsRes.ok) {
    const status = projectsRes.res.status;
    const needsLogin = status === 401 || status === 403;
    await kvSet(env, 'lastError', JSON.stringify({ at: new Date().toISOString(), where: 'office/projects', status, error: projectsRes.res.error || '' }));
    if (needsLogin) return json({ ok: false, reachable: false, needsLogin: true, error: 'Freebuff rejected the saved sign-in (HTTP ' + status + '). Open the site and press Connect Freebuff again.', projects: [] }, 200);
    const cached = await kvGet(env, 'lastSnapshot');
    if (cached) {
      const snap = JSON.parse(cached);
      return json({ ...snap, reachable: true, stale: true, warning: 'Freebuff history failed (HTTP ' + status + '); showing the last snapshot.' });
    }
    return json({ ok: false, reachable: false, error: 'Freebuff history failed: ' + (projectsRes.res.error || 'HTTP ' + status), projects: [] }, 200);
  }
  const chatsRes = await fetchHistoryPages(token, 'chats', 100, 6);
  if (!chatsRes.ok) {
    const status = chatsRes.res.status;
    const needsLogin = status === 401 || status === 403;
    await kvSet(env, 'lastError', JSON.stringify({ at: new Date().toISOString(), where: 'office/chats', status, error: chatsRes.res.error || '' }));
    const cached = await kvGet(env, 'lastSnapshot');
    if (cached && !needsLogin) {
      const snap = JSON.parse(cached);
      return json({ ...snap, reachable: true, stale: true, warning: 'Freebuff chat list failed (HTTP ' + status + '); showing the last snapshot.' });
    }
    return json({ ok: false, reachable: false, needsLogin, error: 'Freebuff chat list failed: ' + (chatsRes.res.error || 'HTTP ' + status), projects: [] }, 200);
  }
  const projects = buildOffice(projectsRes.items, chatsRes.items);
  const snapshot = {
    ok: true,
    reachable: true,
    source: 'freebuff-direct',
    mode: 'live',
    updatedAt: new Date().toISOString(),
    projects,
    pendingCount: 0,
    counts: { projects: projects.length, chats: projects.reduce((n, p) => n + p.chats.length, 0), rawProjects: projectsRes.items.length, rawChats: chatsRes.items.length }
  };
  if (url.searchParams.get('debug') === '1') {
    snapshot.sample = {
      projectKeys: Object.keys(projectsRes.items[0] || {}),
      chatKeys: Object.keys(chatsRes.items[0] || {}),
      latestRunKeys: Object.keys((chatsRes.items.find((c) => c && c.latestRun) || {}).latestRun || {})
    };
  }
  await kvSet(env, 'lastSnapshot', JSON.stringify(snapshot));
  return json(snapshot);
}

function summarizeResponse(data) {
  if (!data || typeof data !== 'object') return data;
  const out = {};
  for (const k of ['kind', 'status', 'id', 'runId', 'instanceId', 'error']) if (data[k] !== undefined) out[k] = data[k];
  if (data.run && typeof data.run === 'object') out.run = { id: data.run.id, status: data.run.status, model: data.run.model, effort: data.run.effort };
  if (data.admission && typeof data.admission === 'object') out.admission = data.admission;
  return out;
}

async function logAction(env, action, chatId, requestBody, responseBody, ok) {
  try {
    await env.DB.prepare('INSERT INTO actions (id, at, action, chat_id, request_json, response_json, ok) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), Date.now(), action, chatId || null, JSON.stringify(requestBody).slice(0, 1500), JSON.stringify(responseBody).slice(0, 2500), ok ? 1 : 0).run();
  } catch { /* logging must never break the action */ }
}

async function handleAction(env, request) {
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400); }
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'bad_json' }, 400);
  const action = String(body.action || '').toLowerCase();
  const chatId = String(body.chatId || '').trim();
  if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(chatId)) return json({ ok: false, error: 'bad_chat_id' }, 400);
  if (!['whip', 'promote', 'message'].includes(action)) return json({ ok: false, error: 'bad_action', allowed: ['whip', 'promote', 'message'] }, 400);
  const token = await kvGet(env, 'token');
  if (!token) return json({ ok: false, needsLogin: true, error: 'Not connected to Freebuff yet.' }, 409);

  let presetName = String(body.preset || (action === 'promote' ? 'powerful' : 'balanced')).toLowerCase();
  let model = typeof body.model === 'string' ? body.model.trim() : '';
  let effort = typeof body.effort === 'string' && body.effort.trim() ? body.effort.trim() : undefined;
  if (!model) {
    const preset = PRESETS[presetName] || PRESETS.balanced;
    model = preset.model;
    if (effort === undefined && preset.effort) effort = preset.effort;
  }
  let prompt = typeof body.text === 'string' ? body.text.trim() : '';
  if (!prompt) {
    if (action === 'whip') prompt = WHIP_LINES[Math.floor(Math.random() * WHIP_LINES.length)];
    else if (action === 'promote' && presetName === 'powerful') prompt = PROMOTE_LINE;
    else return json({ ok: false, error: 'text_required' }, 400);
  }
  if (prompt.length > 4000) prompt = prompt.slice(0, 4000);

  // 1. Read the chat, and its attachment (session instance id) from Freebuff's cloud history API.
  const chatRes = await fbFetch(API_BASE, `/api/v1/cloud/history/chats/${encodeURIComponent(chatId)}`, { token, headers: HISTORY_DEVICE_HEADER });
  if (!chatRes.ok) {
    const out = { ok: false, action, chatId, step: 'get_chat', freebuffStatus: chatRes.status, needsLogin: chatRes.status === 401 || chatRes.status === 403, error: chatRes.error || 'Could not read chat.' };
    await logAction(env, action, chatId, { action, chatId, model, effort }, out, false);
    return json(out, 200);
  }
  const chat = (chatRes.data && (chatRes.data.chat || chatRes.data)) || {};
  const attRes = await fbFetch(API_BASE, `/api/v1/cloud/history/chats/${encodeURIComponent(chatId)}/attachment`, { token, headers: HISTORY_DEVICE_HEADER });
  const att = attRes.ok && attRes.data && typeof attRes.data === 'object' ? attRes.data : {};
  const attChat = att.chat && typeof att.chat === 'object' ? att.chat : {};
  const projectId = body.projectId || attChat.projectId || chat.projectId || null;
  const instanceId = att.instanceId || chat.instanceId || crypto.randomUUID();
  const modeRaw = String(body.mode || attChat.mode || chat.mode || 'code').toLowerCase();
  const agentMode = modeRaw === 'mission' ? 'build' : modeRaw === 'chat' ? 'chat' : 'code';

  // 2. Send a new run into the same chat. This is the same body the Freebuff web app posts to cloud/sends.
  const runPayload = {
    workspaceId: chatId,
    ...(projectId ? { projectId } : {}),
    runId: crypto.randomUUID(),
    instanceId,
    prompt,
    model,
    agentMode,
    ...(effort ? { effort } : {})
  };
  const sendBody = { gate: true, run: runPayload };
  const sendRes = await fbFetch(API_BASE, '/api/v1/cloud/sends', { method: 'POST', token, body: sendBody, timeoutMs: 30000 });
  if (!sendRes.ok) {
    const out = {
      ok: false, action, chatId, step: 'cloud_sends', freebuffStatus: sendRes.status,
      needsLogin: sendRes.status === 401 || sendRes.status === 403,
      error: sendRes.error || 'Freebuff refused the send.', body: sendRes.text || null,
      attachmentStatus: attRes.status, model, effort: effort || null
    };
    await logAction(env, action, chatId, sendBody, out, false);
    return json(out, 200);
  }
  const out = {
    ok: true, action, chatId, preset: body.model ? 'custom' : presetName, model, effort: effort || null,
    promptPreview: prompt.slice(0, 140), promptChars: prompt.length, attached: Boolean(attRes.ok),
    freebuffStatus: sendRes.status, result: summarizeResponse(sendRes.data), sentAt: new Date().toISOString()
  };
  await logAction(env, action, chatId, sendBody, out, true);
  return json(out);
}

async function handleMe(env) {
  const user = JSON.parse((await kvGet(env, 'user')) || 'null');
  const token = await kvGet(env, 'token');
  const officeKey = await kvGet(env, 'officeKey');
  const connectedAt = await kvGet(env, 'connectedAt');
  return json({
    ok: true,
    connected: Boolean(token && officeKey),
    user: publicUser(user),
    officeKey: officeKey || null,
    connectedAt: connectedAt || null,
    tokenStored: Boolean(token)
  });
}

async function handleDebug(env, url) {
  const actions = await env.DB.prepare('SELECT id, at, action, chat_id, ok, response_json FROM actions ORDER BY at DESC LIMIT 10').all();
  const lastError = JSON.parse((await kvGet(env, 'lastError')) || 'null');
  const sessions = await env.DB.prepare('SELECT id, status, created_at, expires_at FROM login_sessions ORDER BY created_at DESC LIMIT 5').all();
  let tokenCheck = null;
  const token = await kvGet(env, 'token');
  if (token) {
    const me = await fbFetch(API_BASE, '/api/v1/me', { token });
    tokenCheck = { status: me.status, ok: me.ok, error: me.error || '', keys: me.data && typeof me.data === 'object' ? Object.keys(me.data) : [] };
  }
  return json({
    ok: true, hasToken: Boolean(token), lastError, tokenCheck,
    sessions: sessions.results || [],
    actions: (actions.results || []).map((a) => ({ at: a.at, action: a.action, chatId: a.chat_id, ok: Boolean(a.ok), response: safeParse(a.response_json) })),
    raw: url.searchParams.get('raw') === '1' ? await kvGet(env, 'user') : undefined
  });
}

function safeParse(text) {
  try { return JSON.parse(text); } catch { return text; }
}

async function handleDisconnect(env) {
  for (const key of ['token', 'user', 'officeKey', 'connectedAt', 'lastSnapshot', 'lastError']) await kvDel(env, key);
  await env.DB.prepare("UPDATE login_sessions SET status = 'done' WHERE status = 'pending'").run().catch(() => {});
  return json({ ok: true, disconnected: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (env.ASSETS) return env.ASSETS.fetch(request);
        return new Response('Not found', { status: 404 });
      }
      await ensureDb(env);

      if (url.pathname === '/api/hello' && request.method === 'GET') {
        return json({ ok: true, hello: 'from a Freebuff Site Worker', hasDb: Boolean(env.DB), at: new Date().toISOString() });
      }
      if (url.pathname === '/api/health' && request.method === 'GET') {
        return json({ ok: true, service: 'ai-slaves-direct-link', hasDb: Boolean(env.DB), at: new Date().toISOString() });
      }
      if (url.pathname === '/api/auth/start' && request.method === 'POST') return handleAuthStart(env);
      if (url.pathname === '/api/auth/status' && request.method === 'GET') return handleAuthStatus(env, url);

      if (url.pathname === '/api/me' && request.method === 'GET') {
        const auth = await requireKey(env, request, url);
        if (!auth.ok) return auth.response;
        return handleMe(env);
      }
      if (url.pathname === '/api/office' && request.method === 'GET') {
        const auth = await requireKey(env, request, url);
        if (!auth.ok) return auth.response;
        return handleOffice(env, url);
      }
      if (url.pathname === '/api/action' && request.method === 'POST') {
        const auth = await requireKey(env, request, url);
        if (!auth.ok) return auth.response;
        return handleAction(env, request);
      }
      if (url.pathname === '/api/debug' && request.method === 'GET') {
        const auth = await requireKey(env, request, url);
        if (!auth.ok) return auth.response;
        return handleDebug(env, url);
      }
      if (url.pathname === '/api/disconnect' && request.method === 'POST') {
        const auth = await requireKey(env, request, url);
        if (!auth.ok) return auth.response;
        return handleDisconnect(env);
      }
      return json({ ok: false, error: 'not_found' }, 404);
    } catch (err) {
      return json({ ok: false, error: 'worker_error', message: err && err.message ? err.message : String(err) }, 500);
    }
  }
};
