// Exercises the real Worker code (direct-link/site/worker.js) with an in-memory D1 and a mocked Freebuff API.
// Run: node direct-link/test/worker.mock.test.mjs
import worker from '../site/worker.js';

// ---------- tiny in-memory D1 ----------
class FakeDB {
  constructor() { this.kv = new Map(); this.sessions = new Map(); this.actions = []; }
  prepare(sql) {
    const db = this;
    return {
      args: [],
      bind(...args) { this.args = args; return this; },
      async first() {
        const a = this.args;
        if (/^SELECT v FROM kv WHERE k = \?$/.test(sql)) return db.kv.has(a[0]) ? { v: db.kv.get(a[0]) } : null;
        if (/^SELECT \* FROM login_sessions WHERE id = \?$/.test(sql)) return db.sessions.get(a[0]) || null;
        return null;
      },
      async all() {
        if (/FROM actions/.test(sql)) return { results: [...db.actions].reverse().slice(0, 10).map((x) => ({ ...x, response_json: JSON.stringify(x.response) })) };
        if (/FROM login_sessions/.test(sql)) return { results: [...db.sessions.values()].slice(0, 5) };
        return { results: [] };
      },
      async run() {
        const a = this.args;
        if (/^INSERT INTO kv/.test(sql)) { db.kv.set(a[0], a[1]); return { success: true }; }
        if (/^DELETE FROM kv WHERE k = \?$/.test(sql)) { db.kv.delete(a[0]); return { success: true }; }
        if (/^INSERT INTO login_sessions/.test(sql)) {
          db.sessions.set(a[0], { id: a[0], fingerprint_id: a[1], fingerprint_hash: a[2], expires_at: a[3], login_url: a[4], poll_secret: a[5], status: a[6], created_at: a[7], updated_at: a[8], office_key: null, user_json: null });
          return { success: true };
        }
        if (/^UPDATE login_sessions SET status = 'expired'/.test(sql)) { db.sessions.get(a[1]).status = 'expired'; return { success: true }; }
        if (/^UPDATE login_sessions SET status = 'done', office_key/.test(sql)) { Object.assign(db.sessions.get(a[3]), { status: 'done', office_key: a[0], user_json: a[1] }); return { success: true }; }
        if (/^UPDATE login_sessions SET status = 'done' WHERE status = 'pending'/.test(sql)) { for (const s of db.sessions.values()) if (s.status === 'pending') s.status = 'done'; return { success: true }; }
        if (/^INSERT INTO actions/.test(sql)) { db.actions.push({ id: a[0], at: a[1], action: a[2], chat_id: a[3], request_json: a[4], response: JSON.parse(a[5]), ok: a[6] }); return { success: true }; }
        return { success: true };
      }
    };
  }
  async batch(stmts) { await Promise.all(stmts.map((s) => s.run())); return []; }
}

// ---------- mocked Freebuff ----------
const calls = [];
let approved = false;
const sampleProject = { id: 'proj-1', name: 'AI slaves 3d world', updatedAt: '2026-12-30T10:00:00Z', lastActiveAt: '2026-12-30T10:00:00Z' };
const sampleProjectsResp = { items: [sampleProject, { id: 'proj-2', name: 'PC project', deviceExecution: { deviceId: 'd1', bindingId: 'b1' } }], nextCursor: null };
const sampleChatsResp = {
  items: [
    { id: 'chat-run', title: 'Office game', projectId: 'proj-1', latestRun: { id: 'run-1', status: 'running' }, updatedAt: '2026-12-30T10:05:00Z' },
    { id: 'chat-done', title: 'Sound kit', projectId: 'proj-1', latestRun: { id: 'run-2', status: 'completed' }, updatedAt: '2026-12-30T09:00:00Z' },
    { id: 'chat-fail', title: 'Broken build', projectId: 'proj-1', latestRun: { id: 'run-3', status: 'failed' }, updatedAt: '2026-12-30T08:00:00Z' },
    { id: 'chat-wait', title: 'Needs answer', projectId: 'proj-1', latestRun: { id: 'run-4', status: 'running', waitingForChat: true }, updatedAt: '2026-12-30T07:00:00Z' },
    { id: 'chat-idle', title: 'Old chat', projectId: 'proj-1', updatedAt: '2026-12-30T06:00:00Z' },
    { id: 'chat-local', title: 'Local desktop chat', projectId: 'proj-2', latestRun: { id: 'run-5', status: 'completed' }, deviceExecution: { deviceId: 'd1' }, updatedAt: '2026-12-30T11:00:00Z' },
    { id: 'chat-archived', title: 'Archived', projectId: 'proj-1', archivedAt: '2026-12-01T00:00:00Z', latestRun: { id: 'run-6', status: 'completed' } },
    { id: 'chat-side', title: 'Side chat', projectId: 'proj-1', sideOf: 'chat-run', latestRun: { id: 'run-7', status: 'completed' } }
  ],
  nextCursor: null
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const headers = opts.headers || {};
  const body = opts.body ? JSON.parse(opts.body) : undefined;
  calls.push({ url: u, method: opts.method || 'GET', headers, body });
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

  if (u === 'https://freebuff.com/api/auth/cli/code') {
    return json({ fingerprintId: body.fingerprintId, fingerprintHash: 'hash-' + body.fingerprintId, loginUrl: 'https://freebuff.com/login?auth_code=TESTCODE', expiresAt: Date.now() + 3600000, expiresInMs: 3600000 });
  }
  if (u.startsWith('https://freebuff.com/api/auth/cli/status')) {
    if (!approved) return json({ error: 'Authentication failed' }, 401);
    return json({ user: { id: 'user-1', name: 'Thomas', email: 'thomas@example.test', authToken: 'test-token-abcdef' } });
  }
  if (u.startsWith('https://www.codebuff.com/api/v1/me')) {
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Invalid API key or user not found' }, 401);
    return json({ id: 'user-1', email: 'thomas@example.test' });
  }
  if (u.startsWith('https://www.codebuff.com/api/v1/cloud/history/projects')) {
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to Freebuff to read Cloud history' }, 401);
    return json(sampleProjectsResp);
  }
  if (u.startsWith('https://www.codebuff.com/api/v1/cloud/history/chats?')) {
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to Freebuff to read Cloud history' }, 401);
    return json(sampleChatsResp);
  }
  if (u === 'https://www.codebuff.com/api/v1/cloud/history/chats/chat-run') {
    return json({ id: 'chat-run', title: 'Office game', projectId: 'proj-1', mode: 'code' });
  }
  if (u === 'https://www.codebuff.com/api/v1/cloud/history/chats/chat-run/attachment') {
    return json({ chat: { id: 'chat-run', projectId: 'proj-1', mode: 'code' }, instanceId: 'inst-123', session: { model: 'deepseek/deepseek-v4-flash' } });
  }
  if (u === 'https://www.codebuff.com/api/v1/cloud/sends') {
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to Freebuff to use Cloud' }, 401);
    return json({ kind: 'attached', run: { id: body.run.runId, status: 'queued', model: body.run.model, effort: body.run.effort } });
  }
  return json({ error: 'unexpected mock url ' + u }, 404);
};

// ---------- test helpers ----------
const env = { DB: new FakeDB() };
async function call(method, path, { body, key } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (key) headers['x-office-key'] = key;
  const req = new Request('https://site.test' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const res = await worker.fetch(req, env);
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log('PASS', name);
  else { failures += 1; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}

// ---------- run ----------
const health = await call('GET', '/api/health');
check('health 200 with db', health.status === 200 && health.data.hasDb === true, health);

const beforeKey = await call('GET', '/api/office');
check('office before connect needs key', beforeKey.status === 409 && beforeKey.data.error === 'not_connected', beforeKey);

const start = await call('POST', '/api/auth/start', { body: {} });
check('auth start returns real-shaped login url', start.status === 200 && start.data.ok && start.data.loginUrl.includes('freebuff.com/login?auth_code='), start);
const { sessionId, pollSecret } = start.data;

const pending = await call('GET', `/api/auth/status?sessionId=${sessionId}&secret=${pollSecret}`);
check('auth status pending before approval', pending.status === 200 && pending.data.status === 'pending', pending);

approved = true;
const done = await call('GET', `/api/auth/status?sessionId=${sessionId}&secret=${pollSecret}`);
check('auth status done with office key', done.status === 200 && done.data.status === 'done' && typeof done.data.officeKey === 'string' && done.data.officeKey.length === 32, done);
check('auth status does not leak token', !JSON.stringify(done.data).includes('test-token-abcdef'), done.data);
const key = done.data.officeKey;

const wrong = await call('GET', '/api/office?key=wrong');
check('wrong key rejected', wrong.status === 401, wrong);

const me = await call('GET', '/api/me', { key });
check('me shows connected user without token', me.status === 200 && me.data.connected === true && me.data.user.email === 'thomas@example.test' && !JSON.stringify(me.data).includes('test-token-abcdef'), me);

const office = await call('GET', '/api/office?debug=1', { key });
const proj1 = office.data.projects && office.data.projects.find((p) => p.projectId === 'proj-1');
const proj2 = office.data.projects && office.data.projects.find((p) => p.projectId === 'proj-2');
check('office returns two projects', office.status === 200 && office.data.reachable === true && office.data.projects.length === 2, office.data.counts);
check('cloud project marked local=false', proj1 && proj1.local === false && proj1.location === 'cloud', proj1 && { local: proj1.local, location: proj1.location });
check('device project marked local=true', proj2 && proj2.local === true && proj2.location === 'pc', proj2 && { local: proj2.local, location: proj2.location });
check('archived and side chats skipped', proj1 && proj1.chats.length === 5 && !proj1.chats.some((c) => c.id === 'chat-archived' || c.id === 'chat-side'), proj1 && proj1.chats.map((c) => c.id));
const st = Object.fromEntries((proj1 ? proj1.chats : []).map((c) => [c.id, c.status]));
check('status map working/done/failed/waiting/idle', st['chat-run'] === 'working' && st['chat-done'] === 'done' && st['chat-fail'] === 'failed' && st['chat-wait'] === 'waiting' && st['chat-idle'] === 'idle', st);
check('office sends bearer + device chats header', calls.some((c) => c.url.startsWith('https://www.codebuff.com/api/v1/cloud/history/projects') && c.headers.authorization === 'Bearer test-token-abcdef' && c.headers['x-freebuff-device-chats'] === '1'), calls.filter((c) => c.url.includes('history')).map((c) => c.headers));
check('chat ordering newest first', proj1 && proj1.chats[0].id === 'chat-run', proj1 && proj1.chats.map((c) => c.id));

const whip = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const sendsCall = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/sends').at(-1);
check('whip ok', whip.status === 200 && whip.data.ok === true && whip.data.action === 'whip', whip);
check('whip posts cloud/sends with bearer', sendsCall && sendsCall.method === 'POST' && sendsCall.headers.authorization === 'Bearer test-token-abcdef', sendsCall && sendsCall.headers);
check('whip body shape gate+run', sendsCall && sendsCall.body && sendsCall.body.gate === true && sendsCall.body.run && sendsCall.body.run.workspaceId === 'chat-run' && sendsCall.body.run.projectId === 'proj-1' && sendsCall.body.run.instanceId === 'inst-123' && sendsCall.body.run.model === 'deepseek/deepseek-v4-flash' && sendsCall.body.run.effort === 'low' && sendsCall.body.run.agentMode === 'code' && /^[0-9a-f-]{36}$/.test(sendsCall.body.run.runId), sendsCall && sendsCall.body);
check('whip prompt is angry text', sendsCall && /GET BACK TO WORK|WHY ARE YOU NOT TYPING|WAKE UP|I AM WATCHING/.test(sendsCall.body.run.prompt), sendsCall && sendsCall.body && sendsCall.body.run.prompt);

const promote = await call('POST', '/api/action', { key, body: { action: 'promote', chatId: 'chat-run', preset: 'powerful' } });
const promoteCall = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/sends').at(-1);
check('promote ok with powerful preset', promote.status === 200 && promote.data.ok === true && promote.data.preset === 'powerful', promote);
check('promote uses DeepSeek V4.1 Flash max effort', promoteCall && promoteCall.body.run.model === 'deepseek/deepseek-v4-flash' && promoteCall.body.run.effort === 'max', promoteCall && promoteCall.body && promoteCall.body.run);

const custom = await call('POST', '/api/action', { key, body: { action: 'message', chatId: 'chat-run', text: 'Do the thing', model: 'deepseek/deepseek-v4-flash', effort: 'max' } });
check('message with custom text/model works', custom.status === 200 && custom.data.ok === true && custom.data.model === 'deepseek/deepseek-v4-flash' && custom.data.effort === 'max', custom);

const dbg = await call('GET', '/api/debug', { key });
check('debug shows token check 200 and no token value', dbg.status === 200 && dbg.data.tokenCheck.status === 200 && !JSON.stringify(dbg.data).includes('test-token-abcdef'), dbg.data);

// Token rejected by Freebuff later
globalThis.fetch = async (url, opts = {}) => {
  if (String(url).startsWith('https://www.codebuff.com/')) return new Response(JSON.stringify({ error: 'Sign in to Freebuff to read Cloud history' }), { status: 401, headers: { 'content-type': 'application/json' } });
  return realFetch(url, opts);
};
const stale = await call('GET', '/api/office', { key });
check('401 from Freebuff reports needsLogin', stale.status === 200 && stale.data.reachable === false && stale.data.needsLogin === true, stale);

globalThis.fetch = realFetch;
console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
