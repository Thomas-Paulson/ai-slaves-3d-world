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
let gatewayMode = 'ok';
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
  if (u === 'https://freebuff.com/api/workspace/cloud/sends') {
    if (opts.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    const cookie = headers.cookie || headers.Cookie || '';
    if (gatewayMode === 'unauthorized' || !cookie.startsWith('session=test-cookie')) {
      return json({ error: 'Sign in to continue' }, 401);
    }
    if (gatewayMode === 'forbidden') return json({ error: 'Forbidden' }, 403);
    if (gatewayMode === 'fail') return json({ error: 'Gateway exploded' }, 502);
    return json({
      ok: true,
      run: { id: 'gw-run-1', status: 'queued', workspaceId: body.run.workspaceId, model: body.run.model, effort: body.run.effort },
      claim: { bound: true, chatId: body.run.workspaceId },
      debugCookieEcho: cookie,
      echo: 'saw ' + cookie
    });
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

// ---------- Cookie gateway route (/api/session/cookie, /api/session/status) ----------
const cookieValue = 'session=test-cookie-abc123; other=keep';
gatewayMode = 'ok';
const gwCallsBefore = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').length;
const statusBefore = await call('GET', '/api/session/status', { key });
check('session status before cookie: hasCookie false, lastGatewayStatus null', statusBefore.status === 200 && statusBefore.data.ok === true && statusBefore.data.hasCookie === false && statusBefore.data.lastGatewayStatus === null && !('cookie' in statusBefore.data), statusBefore.data);

const cookieNoKey = await call('POST', '/api/session/cookie', { body: { cookie: cookieValue } });
check('cookie endpoint needs the office key', cookieNoKey.status === 401 && cookieNoKey.data.error === 'unauthorized' && !env.DB.kv.has('session_cookie'), cookieNoKey);
const cookieMissing = await call('POST', '/api/session/cookie', { key, body: {} });
const cookieBad = await call('POST', '/api/session/cookie', { key, body: { cookie: 'no-equals-sign' } });
const cookieNewline = await call('POST', '/api/session/cookie', { key, body: { cookie: 'a=b\nc=d' } });
check('cookie endpoint rejects missing and malformed cookies without storing', cookieMissing.status === 400 && cookieMissing.data.error === 'cookie_required' && cookieBad.status === 400 && cookieBad.data.error === 'bad_cookie' && cookieNewline.status === 400 && cookieNewline.data.error === 'bad_cookie' && !env.DB.kv.has('session_cookie'), { cookieMissing: cookieMissing.data, cookieBad: cookieBad.data, cookieNewline: cookieNewline.data });

const putCookie = await call('POST', '/api/session/cookie', { key, body: { cookie: cookieValue } });
check('cookie endpoint stores the cookie and never returns it', putCookie.status === 200 && putCookie.data.ok === true && putCookie.data.hasCookie === true && !JSON.stringify(putCookie.data).includes('test-cookie-abc123') && env.DB.kv.get('session_cookie') === cookieValue && !JSON.stringify(calls.filter((c) => c.url.includes('/api/session/cookie'))).includes('test-cookie-abc123'), putCookie.data);

const statusStored = await call('GET', '/api/session/status', { key });
check('session status after store: hasCookie true, lastGatewayStatus null, no cookie value', statusStored.status === 200 && statusStored.data.hasCookie === true && statusStored.data.lastGatewayStatus === null && !JSON.stringify(statusStored.data).includes('test-cookie-abc123') && Object.keys(statusStored.data).sort().join(',') === 'hasCookie,lastGatewayStatus,ok', statusStored.data);

const admissionBeforeGateway = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').length;
const runsBeforeGateway = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').length;
const gwWhip = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const gwCall = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').at(-1);
const admissionAfterGateway = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').length;
const runsAfterGateway = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/cloud/runs').length;
check('whip with a stored cookie succeeds through the web gateway', gwWhip.status === 200 && gwWhip.data.ok === true && gwWhip.data.action === 'whip' && gwWhip.data.route === 'web_gateway' && gwWhip.data.preset === 'free' && gwWhip.data.model === 'm-8db1ccbba6' && gwWhip.data.modelName === 'DeepSeek V4.1 Flash' && gwWhip.data.effort === 'low' && gwWhip.data.gatewayStatus === 200 && gwWhip.data.freebuffStatus === 200 && gwWhip.data.runId === 'gw-run-1' && /^[0-9a-f-]{36}$/.test(gwWhip.data.requestedRunId) && gwWhip.data.result && gwWhip.data.result.run && gwWhip.data.result.run.id === 'gw-run-1' && gwWhip.data.gatewayResponse && gwWhip.data.gatewayResponse.claim && gwWhip.data.gatewayResponse.claim.bound === true, gwWhip.data);
check('gateway whip sends the web gateway headers and body shape with the attachment instance', gwCall && gwCall.method === 'POST' && gwCall.headers.cookie === cookieValue && gwCall.headers.origin === 'https://freebuff.com' && gwCall.headers.referer === 'https://freebuff.com/' && gwCall.headers['x-freebuff-cloud-questions'] === '1' && gwCall.headers['content-type'] === 'application/json' && gwCall.headers.authorization === undefined && gwCall.headers['x-freebuff-catalog-fetch'] === undefined && gwCall.body && gwCall.body.gate === true && Object.keys(gwCall.body).sort().join(',') === 'gate,run' && gwCall.body.run.workspaceId === 'chat-run' && gwCall.body.run.projectId === 'proj-1' && gwCall.body.run.instanceId === 'inst-123' && gwCall.body.run.model === 'fbm1.steady.handle' && gwCall.body.run.agentMode === 'build' && gwCall.body.run.injectedAgentsMd === true && gwCall.body.run.effort === 'low' && gwCall.body.run.injectAgentsMd === undefined && /^[0-9a-f-]{36}$/.test(gwCall.body.run.runId) && /GET BACK TO WORK|WHY ARE YOU NOT TYPING|WAKE UP|I AM WATCHING/.test(gwCall.body.run.prompt), gwCall && { headers: gwCall.headers, body: gwCall.body });
check('gateway route skips token session admission and cloud/runs', admissionAfterGateway === admissionBeforeGateway && runsAfterGateway === runsBeforeGateway, { admissionBeforeGateway, admissionAfterGateway, runsBeforeGateway, runsAfterGateway });
check('gateway result and log strip the cookie from an echoing response', !JSON.stringify(gwWhip.data).includes('test-cookie-abc123') && gwWhip.data.gatewayResponse.debugCookieEcho === undefined && gwWhip.data.gatewayResponse.echo === 'saw [redacted-cookie]' && !JSON.stringify(env.DB.actions).includes('test-cookie-abc123'), gwWhip.data.gatewayResponse);

const gwPromote = await call('POST', '/api/action', { key, body: { action: 'promote', chatId: 'chat-run', preset: 'powerful' } });
const gwPromoteCall = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').at(-1);
check('gateway promote uses Fast at max effort and the PROMOTED prompt', gwPromote.status === 200 && gwPromote.data.ok === true && gwPromote.data.route === 'web_gateway' && gwPromote.data.preset === 'powerful' && gwPromote.data.model === 'm-096e75164d' && gwPromote.data.gatewayStatus === 200 && gwPromoteCall.body.run.model === 'fbm1.fast.handle' && gwPromoteCall.body.run.effort === 'max' && /^PROMOTED!/.test(gwPromoteCall.body.run.prompt), { res: gwPromote.data, body: gwPromoteCall.body });

const gwDemote = await call('POST', '/api/action', { key, body: { action: 'demote', chatId: 'chat-run' } });
const gwDemoteCall = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').at(-1);
check('gateway demote uses the free plain row and the DEMOTE prompt', gwDemote.status === 200 && gwDemote.data.ok === true && gwDemote.data.action === 'demote' && gwDemote.data.preset === 'free' && gwDemote.data.model === 'm-8db1ccbba6' && gwDemoteCall.body.run.model === 'fbm1.steady.handle' && gwDemoteCall.body.run.effort === 'low' && /^DEMOTE:/.test(gwDemoteCall.body.run.prompt), { res: gwDemote.data, body: gwDemoteCall.body });

const gwMessage = await call('POST', '/api/action', { key, body: { action: 'message', chatId: 'chat-run', text: 'Hello from the office' } });
const gwMessageCall = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').at(-1);
check('gateway message sends the note text on the free plain row', gwMessage.status === 200 && gwMessage.data.ok === true && gwMessage.data.model === 'm-8db1ccbba6' && gwMessageCall.body.run.prompt === 'Hello from the office' && gwMessageCall.body.run.model === 'fbm1.steady.handle', { res: gwMessage.data, body: gwMessageCall.body });

const dbgGateway = await call('GET', '/api/debug', { key });
const gwLogged = dbgGateway.data.actions.find((a) => a.action === 'whip' && a.ok && a.model === 'm-8db1ccbba6');
check('debug records gateway actions with the full sanitized response and no cookie', gwLogged && gwLogged.response && gwLogged.response.route === 'web_gateway' && gwLogged.response.gatewayStatus === 200 && gwLogged.response.gatewayResponse && gwLogged.response.gatewayResponse.run && gwLogged.response.gatewayResponse.run.id === 'gw-run-1' && !JSON.stringify(dbgGateway.data).includes('test-cookie-abc123'), gwLogged && gwLogged.response);
check('debug shows the gateway route in lastModel', dbgGateway.data.lastModel && dbgGateway.data.lastModel.route === 'web_gateway' && dbgGateway.data.lastModel.key === 'm-8db1ccbba6' && !JSON.stringify(dbgGateway.data).includes('test-cookie-abc123'), dbgGateway.data.lastModel);

gatewayMode = 'unauthorized';
const gwRejected = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
check('gateway 401 reports needsSignIn with a clear sign-in message', gwRejected.status === 200 && gwRejected.data.ok === false && gwRejected.data.step === 'gateway' && gwRejected.data.gatewayStatus === 401 && gwRejected.data.freebuffStatus === 401 && gwRejected.data.needsSignIn === true && /Sign in to freebuff\.com again/.test(gwRejected.data.error) && /\/api\/session\/cookie/.test(gwRejected.data.error), gwRejected.data);
const status401 = await call('GET', '/api/session/status', { key });
check('session status reports the last gateway status 401 and still hides the cookie', status401.status === 200 && status401.data.hasCookie === true && status401.data.lastGatewayStatus === 401 && !JSON.stringify(status401.data).includes('test-cookie-abc123'), status401.data);
const dbg401 = await call('GET', '/api/debug', { key });
check('401 gateway action log and debug do not leak the cookie', !JSON.stringify(dbg401.data).includes('test-cookie-abc123') && !JSON.stringify(env.DB.actions).includes('test-cookie-abc123'), dbg401.data.actions && dbg401.data.actions.slice(0, 2));

gatewayMode = 'forbidden';
const gwForbidden = await call('POST', '/api/action', { key, body: { action: 'promote', chatId: 'chat-run' } });
check('gateway 403 also reports needsSignIn', gwForbidden.status === 200 && gwForbidden.data.ok === false && gwForbidden.data.step === 'gateway' && gwForbidden.data.gatewayStatus === 403 && gwForbidden.data.needsSignIn === true && /HTTP 403/.test(gwForbidden.data.error), gwForbidden.data);
gatewayMode = 'ok';

// Without a stored cookie, the old token route is still the fallback.
env.DB.kv.delete('session_cookie');
const gwCallsBeforeFallback = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').length;
const admissionBeforeFallback = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').length;
const fallbackToken = await call('POST', '/api/action', { key, body: { action: 'whip', chatId: 'chat-run' } });
const gwCallsAfterFallback = calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').length;
const admissionAfterFallback = calls.filter((c) => c.url === 'https://www.codebuff.com/api/v1/freebuff/session/admission').length;
const statusCleared = await call('GET', '/api/session/status', { key });
check('without a cookie the old token route still works as fallback', fallbackToken.status === 200 && fallbackToken.data.ok === true && fallbackToken.data.route === 'cloud_api' && fallbackToken.data.model === 'm-8db1ccbba6' && fallbackToken.data.sessionStatus === 'active' && gwCallsAfterFallback === gwCallsBeforeFallback && admissionAfterFallback === admissionBeforeFallback + 1 && statusCleared.data.hasCookie === false, { res: fallbackToken.data, statusCleared: statusCleared.data });
check('no gateway call ever used the bearer token', calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').every((c) => c.headers.authorization === undefined), calls.filter((c) => c.url === 'https://freebuff.com/api/workspace/cloud/sends').map((c) => c.headers.authorization));
check('status endpoint and stored data contain no cookie value after all tests', !JSON.stringify(statusCleared.data).includes('test-cookie-abc123') && !JSON.stringify(env.DB.actions).includes('test-cookie-abc123'), statusCleared.data);
gatewayMode = 'ok';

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
