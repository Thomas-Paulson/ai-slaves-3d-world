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
let admissionMode = 'active';
let runMode = 'ok';
const sessionState = { status: 'none', model: null };
const catalog = {
  protocol: 1, version: 'test', issuedAt: Date.now(), refreshAt: Date.now() + 600000, fetchId: 'fetch-1',
  recommendedKey: 'm-096e75164d', fallbackKey: 'm-096e75164d',
  rows: [
    { key: 'm-096e75164d', handle: 'fbm1.fast.handle', displayName: 'DeepSeek V4.1 Flash Fast', efforts: ['minimal', 'low', 'high', 'max'], defaultEffort: 'low' },
    { key: 'm-8db1ccbba6', handle: 'fbm1.steady.handle', displayName: 'DeepSeek V4.1 Flash', efforts: ['minimal', 'low', 'high'], defaultEffort: 'low' },
    { key: 'm-61c26317cc', handle: 'fbm1.slow.handle', displayName: 'DeepSeek V4.1 Flash Slow', efforts: ['low'], defaultEffort: 'low' },
    { key: 'm-9877f4d3ee', handle: 'fbm1.beam.handle', displayName: 'Beam 1.0', efforts: [] },
    { key: 'm-02244092cb', handle: 'fbm1.glyph.handle', displayName: 'Glyph Cluster', efforts: [] }
  ]
};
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
    return json({ chat: { id: 'chat-run', projectId: 'proj-1', mode: 'code' }, instanceId: 'inst-123', session: null });
  }
  if (u === 'https://www.codebuff.com/api/v1/freebuff/models') {
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to continue' }, 401);
    return json(catalog);
  }
  if (u === 'https://www.codebuff.com/api/v1/freebuff/session') {
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to continue' }, 401);
    if (opts.method === 'DELETE') return json({ status: 'none' });
    return json({
      status: sessionState.status, model: sessionState.model,
      freebucks: { balance: 0, daily: { limit: 105, spent: 105, remaining: 0, resetAt: '2026-12-31T00:00:00.000Z' },
        prices: { 'fbc/deepseek-flash': 10, 'fbc/beam-free': 0, 'fbc/glyph-cluster': 0, 'fbc/nemotron-3.5-lightning': 0, 'fbc/flint-v1.0': 0, 'upstage/solar-mini4': 0, 'upstage/solar-pro4': 0 } },
      freeWindows: { dayUsed: 0, dayLimit: 6 }
    });
  }
  if (u === 'https://www.codebuff.com/api/v1/freebuff/session/admission') {
    if (opts.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to continue' }, 401);
    const isBeam = headers['x-freebuff-model'] === 'fbm1.beam.handle';
    if (admissionMode === 'rate_limited_all' || (admissionMode === 'rate_limited' && !isBeam)) {
      return json({ status: 'rate_limited', model: headers['x-freebuff-model'], pool: 'freebucks', poolLabel: 'Freebucks', limit: 105, recentCount: 105, resetAt: '2026-12-31T00:00:00.000Z', freebucksShortfall: { price: 10, balance: 0 } }, 429);
    }
    if (admissionMode === 'model_locked' && !isBeam) {
      return json({ status: 'model_locked', currentModel: 'm-9877f4d3ee', requestedModel: 'm-8db1ccbba6', accessTier: 'full' }, 409);
    }
    return json({ status: 'active', instanceId: 'sess-' + headers['x-freebuff-model'], model: headers['x-freebuff-model'], expiresAt: '2026-12-30T16:51:00.000Z', admittedAt: '2026-12-30T13:06:00.000Z' });
  }
  if (u === 'https://www.codebuff.com/api/v1/cloud/runs') {
    if (opts.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (headers.authorization !== 'Bearer test-token-abcdef') return json({ error: 'Sign in to continue' }, 401);
    if (runMode === 'no_session') return json({ error: 'Start a session before running in the cloud.' }, 409);
    return json({ kind: 'attached', run: { id: body.runId, status: 'queued', model: body.model, effort: body.effort } });
  }
  return json({ error: 'unexpected mock url ' + u }, 404);
};

// ---------- test helpers ----------
const env = {
  DB: new FakeDB(),
  ASSETS: {
    fetch: async (req) => {
      const u = String(req && req.url ? req.url : req);
      if (u.endsWith('/control.html')) return new Response('<html>control page</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response('<html>game page</html>', { status: 200, headers: { 'content-type': 'text/html' } });
    }
  }
};
async function call(method, path, { body, key, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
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

const control = await worker.fetch(new Request('https://site.test/control'), env);
const controlText = await control.text();
check('/control serves the control page asset', control.status === 200 && controlText.includes('control page'), controlText);
const root = await worker.fetch(new Request('https://site.test/'), env);
const rootText = await root.text();
check('/ serves the game asset', root.status === 200 && rootText.includes('game page'), rootText);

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

const ownerKey = await call('GET', '/api/owner-key', { headers: { 'x-owner-secret': 'owner-test-secret' } });
const ownerProbe = await call('POST', '/api/owner-probe', { headers: { 'x-owner-secret': 'owner-test-secret' }, body: {} });
check('owner debug routes are gone', ownerKey.status === 404 && ownerProbe.status === 404, [ownerKey.status, ownerProbe.status]);

// Free row missing from the catalog: whip must fail loudly and never fall back to the paid Fast row.
// Uses a fresh Worker instance so its catalog cache starts empty.
const freshWorker = (await import('../site/worker.js?free-row-missing=1')).default;
const freshEnv = { DB: new FakeDB(), ASSETS: env.ASSETS };
freshEnv.DB.kv.set('token', 'test-token-abcdef');
freshEnv.DB.kv.set('officeKey', key);
const savedRows = catalog.rows;
catalog.rows = catalog.rows.filter((r) => r.displayName !== 'DeepSeek V4.1 Flash');
const admissionBeforeMissing = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').length;
const runsBeforeMissing = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').length;
const missingFreeRes = await freshWorker.fetch(new Request('https://site.test/api/action', { method: 'POST', headers: { 'content-type': 'application/json', 'x-office-key': key }, body: JSON.stringify({ action: 'whip', chatId: 'chat-run' }) }), freshEnv);
const missingFree = { status: missingFreeRes.status, data: await missingFreeRes.json() };
const admissionAfterMissing = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').length;
const runsAfterMissing = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').length;
check('missing free Flash row fails at catalog and never uses the Fast row', missingFree.status === 200 && missingFree.data.ok === false && missingFree.data.step === 'catalog' && missingFree.data.model === null && missingFree.data.modelName === null && missingFree.data.modelSelector === 'free-deepseek-v4.1-flash' && /no free plain "DeepSeek V4\.1 Flash" row/.test(missingFree.data.error) && admissionAfterMissing === admissionBeforeMissing && runsAfterMissing === runsBeforeMissing, missingFree.data);
catalog.rows = savedRows;

const whip = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const admissionCall = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').at(-1);
const runCall = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('whip ok', whip.status === 200 && whip.data.ok === true && whip.data.action === 'whip' && whip.data.sessionStatus === 'active', whip);
check('whip admits a session with the chat instance and the FREE catalog handle', admissionCall && admissionCall.method === 'POST' && admissionCall.headers.authorization === 'Bearer test-token-abcdef' && admissionCall.headers['x-freebuff-instance-id'] === 'inst-123' && admissionCall.headers['x-freebuff-model'] === 'fbm1.steady.handle' && admissionCall.headers['x-freebuff-wallet-spend-limit'] === 'session' && admissionCall.headers['x-freebuff-catalog-fetch'] === 'fetch-1' && admissionCall.headers['x-freebuff-client-version'] === '0.2.39', admissionCall && admissionCall.headers);
check('whip admission carries the connected user as the web acting user (plain Flash free path)', admissionCall && admissionCall.headers['x-freebuff-acting-user-id'] === 'user-1', admissionCall && admissionCall.headers);
check('whip runs on cloud/runs with the free catalog handle, the admission session instance and run body', runCall && runCall.method === 'POST' && runCall.headers.authorization === 'Bearer test-token-abcdef' && runCall.headers['x-freebuff-cloud-questions'] === '1' && runCall.headers['x-freebuff-catalog-fetch'] === 'fetch-1' && runCall.body.workspaceId === 'chat-run' && runCall.body.projectId === 'proj-1' && runCall.body.instanceId === 'sess-fbm1.steady.handle' && runCall.body.model === 'fbm1.steady.handle' && runCall.body.effort === 'low' && runCall.body.agentMode === 'build' && runCall.body.injectAgentsMd === true && /^[0-9a-f-]{36}$/.test(runCall.body.runId), runCall && { headers: runCall.headers, body: runCall.body });
check('whip prompt is angry text', runCall && /GET BACK TO WORK|WHY ARE YOU NOT TYPING|WAKE UP|I AM WATCHING/.test(runCall.body.prompt), runCall && runCall.body && runCall.body.prompt);
check('whip uses plain DeepSeek V4.1 Flash (not Fast, not Slow) and reports key and name', whip.data.model === 'm-8db1ccbba6' && whip.data.modelName === 'DeepSeek V4.1 Flash' && whip.data.effort === 'low' && whip.data.preset === 'free' && whip.data.modelSelector === 'free-deepseek-v4.1-flash', whip.data);
check('no call to the web-only freebuff.com sends route', !calls.some((c) => c.url.startsWith('https://freebuff.com/api/workspace/cloud/sends')), calls.filter((c) => c.url.includes('freebuff.com/api/workspace')).map((c) => c.url));

for (const preset of ['instant', 'balanced']) {
  const p = await call('POST', '/api/action', { key, body: { action: 'message', chatId: 'chat-run', preset, text: 'Preset check ' + preset } });
  check('message + ' + preset + ' preset uses the free Flash row', p.status === 200 && p.data.ok === true && p.data.model === 'm-8db1ccbba6' && p.data.modelName === 'DeepSeek V4.1 Flash' && p.data.preset === preset, p.data);
}

const promote = await call('POST', '/api/action', { key, body: { action: 'promote', chatId: 'chat-run', preset: 'powerful' } });
const promoteAdmission = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').at(-1);
const promoteCall = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('promote ok with powerful preset', promote.status === 200 && promote.data.ok === true && promote.data.preset === 'powerful', promote);
check('promote uses DeepSeek V4.1 Flash Fast at max effort', promoteAdmission && promoteAdmission.headers['x-freebuff-model'] === 'fbm1.fast.handle' && promoteCall && promoteCall.body.model === 'fbm1.fast.handle' && promoteCall.body.effort === 'max' && /^PROMOTED!/.test(promoteCall.body.prompt), promoteCall && promoteCall.body);

const custom = await call('POST', '/api/action', { key, body: { action: 'message', chatId: 'chat-run', text: 'Do the thing', model: 'm-8db1ccbba6', effort: 'max' } });
const customAdmission = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').at(-1);
const customRun = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('message with custom catalog model works and clamps effort', custom.status === 200 && custom.data.ok === true && custom.data.model === 'm-8db1ccbba6' && custom.data.modelName === 'DeepSeek V4.1 Flash' && custom.data.effort === 'high' && customAdmission.headers['x-freebuff-model'] === 'fbm1.steady.handle' && customRun.body.model === 'fbm1.steady.handle' && customRun.body.effort === 'high' && customRun.body.prompt === 'Do the thing', custom);

const legacy = await call('POST', '/api/action', { key, body: { action: 'message', chatId: 'chat-run', text: 'Legacy alias', model: 'deepseek/deepseek-v4-flash', effort: 'low' } });
const legacyRun = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('legacy deepseek model id is mapped to the FREE live catalog handle', legacy.status === 200 && legacy.data.ok === true && legacy.data.model === 'm-8db1ccbba6' && legacyRun.body.model === 'fbm1.steady.handle', legacy);

const demote = await call('POST', '/api/action', { key, body: { action: 'demote', chatId: 'chat-run' } });
const demoteAdmission = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').at(-1);
const demoteRun = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('demote action works on the free Flash row with a short continue message', demote.status === 200 && demote.data.ok === true && demote.data.action === 'demote' && demote.data.preset === 'free' && demote.data.model === 'm-8db1ccbba6' && demote.data.modelName === 'DeepSeek V4.1 Flash' && demoteAdmission.headers['x-freebuff-model'] === 'fbm1.steady.handle' && demoteRun.body.model === 'fbm1.steady.handle' && /continue this task on the free DeepSeek V4\.1 Flash model/i.test(demoteRun.body.prompt), demote.data);

const demoteByPromote = await call('POST', '/api/action', { key, body: { action: 'promote', chatId: 'chat-run', preset: 'free' } });
const demoteByPromoteRun = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('promote with preset free is a demote on the free row', demoteByPromote.status === 200 && demoteByPromote.data.ok === true && demoteByPromote.data.preset === 'free' && demoteByPromote.data.model === 'm-8db1ccbba6' && demoteByPromoteRun.body.model === 'fbm1.steady.handle' && /^DEMOTE:/.test(demoteByPromoteRun.body.prompt), demoteByPromote.data);

admissionMode = 'rate_limited';
sessionState.status = 'none'; sessionState.model = null;
const fallbackWhip = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const fallbackRun = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('whip falls back to a 0-Freebucks catalog row when plain Flash is refused for Freebucks', fallbackWhip.status === 200 && fallbackWhip.data.ok === true && fallbackWhip.data.model === 'm-9877f4d3ee' && fallbackWhip.data.modelName === 'Beam 1.0' && fallbackWhip.data.modelSelector === 'free-zero-price-fallback' && fallbackWhip.data.modelRequested === 'm-8db1ccbba6' && fallbackWhip.data.modelRequestedName === 'DeepSeek V4.1 Flash' && fallbackWhip.data.fallback && fallbackWhip.data.fallback.reason === 'rate_limited' && fallbackWhip.data.fallback.from.key === 'm-8db1ccbba6' && fallbackWhip.data.fallback.to.key === 'm-9877f4d3ee' && fallbackRun.body.model === 'fbm1.beam.handle' && !JSON.stringify(fallbackWhip.data.fallback).includes('m-096e75164d'), fallbackWhip.data);

admissionMode = 'model_locked';
sessionState.status = 'active'; sessionState.model = 'fbc/beam-free';
const lockedWhip = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const lockedRun = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').at(-1);
check('whip follows an active free-model session when Freebuff answers model_locked', lockedWhip.status === 200 && lockedWhip.data.ok === true && lockedWhip.data.model === 'm-9877f4d3ee' && lockedWhip.data.modelName === 'Beam 1.0' && lockedWhip.data.fallback && lockedWhip.data.fallback.reason === 'model_locked' && lockedRun.body.model === 'fbm1.beam.handle', lockedWhip.data);

admissionMode = 'rate_limited_all';
sessionState.status = 'none'; sessionState.model = null;
const runsBefore = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').length;
const limited = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const runsAfter = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').length;
check('exhausted Freebucks with no free row reports a clear session_admission error for the free row', limited.status === 200 && limited.data.ok === false && limited.data.step === 'session_admission' && limited.data.freebuffStatus === 429 && limited.data.sessionStatus === 'rate_limited' && /no Freebucks left for DeepSeek V4\.1 Flash /.test(limited.data.error) && !/Flash Fast/.test(limited.data.error) && limited.data.model === 'm-8db1ccbba6' && limited.data.resetAt === '2026-12-31T00:00:00.000Z' && limited.data.shortfall && limited.data.shortfall.price === 10 && Array.isArray(limited.data.fallbackTried) && limited.data.fallbackTried.some((t) => t.key === 'm-9877f4d3ee'), limited.data);
check('no cloud run is attempted when session admission fails', runsAfter === runsBefore, { runsBefore, runsAfter });
admissionMode = 'active';

const dbg = await call('GET', '/api/debug', { key });
const dbgRun = dbg.data.actions.find((a) => a.action === 'message' && a.ok && a.model === 'm-8db1ccbba6' && a.preset === 'instant');
check('debug shows token check 200 and no token value', dbg.status === 200 && dbg.data.tokenCheck.status === 200 && !JSON.stringify(dbg.data).includes('test-token-abcdef'), dbg.data);
check('debug shows the free model picked from the live catalog', dbg.data.models && dbg.data.models.freeModel && dbg.data.models.freeModel.key === 'm-8db1ccbba6' && dbg.data.models.freeModel.displayName === 'DeepSeek V4.1 Flash' && dbg.data.models.paidFastModel.key === 'm-096e75164d', dbg.data.models);
check('debug records the chosen model key and name for each action', dbgRun && dbgRun.model === 'm-8db1ccbba6' && dbgRun.modelName === 'DeepSeek V4.1 Flash' && dbgRun.modelSelector === 'free-deepseek-v4.1-flash' && dbg.data.lastModel && typeof dbg.data.lastModel.key === 'string', dbg.data.actions && dbg.data.actions.slice(0, 3));
const dbgFallback = dbg.data.actions.find((a) => a.action === 'whip' && a.ok && a.model === 'm-9877f4d3ee' && a.fallback && a.fallback.reason === 'rate_limited');
check('debug records the 0-Freebucks fallback row with its key, name and reason', dbgFallback && dbgFallback.modelName === 'Beam 1.0' && dbgFallback.modelRequested === 'm-8db1ccbba6' && dbgFallback.fallback && dbgFallback.fallback.reason === 'rate_limited', dbgFallback);

// Cloud run refused: the Whip must report the real refusal on the free row and give the session slot back.
runMode = 'no_session';
const refusedWhip = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const releaseCall = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session' && c.method === 'DELETE').at(-1);
check('refused cloud run reports cloud_run on the plain free row and releases the session slot', refusedWhip.status === 200 && refusedWhip.data.ok === false && refusedWhip.data.step === 'cloud_run' && refusedWhip.data.freebuffStatus === 409 && refusedWhip.data.model === 'm-8db1ccbba6' && refusedWhip.data.modelName === 'DeepSeek V4.1 Flash' && refusedWhip.data.runId && releaseCall && releaseCall.headers.authorization === 'Bearer test-token-abcdef' && releaseCall.headers['x-freebuff-instance-id'] === 'sess-fbm1.steady.handle', { refusedWhip: refusedWhip.data, releaseCall });
runMode = 'ok';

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
