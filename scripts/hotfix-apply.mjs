// Applies the feed refresh and the whip/Talk link gate to the game branch checkout.
// Run from the repo root. Fails loudly if any expected old text is missing.
import { readFileSync, writeFileSync } from 'node:fs';

const FEED_JSON = `{
  "updatedAt": "2027-01-01T18:57:00Z",
  "source": "freebuff",
  "note": "Live Freebuff chat state, read by Buffy and written here on every wake. local true means the project runs on Thomas's own PC.",
  "projects": [
    {
      "name": "RM Pocket Lua Finder",
      "local": false,
      "chats": [
        {
          "id": "8217cafd",
          "title": "ELRS finder sandbox: virtual field test",
          "status": "done",
          "updated": "2027-01-01T18:57:04.738Z"
        }
      ]
    },
    {
      "name": "Liftoff Drone Lyrics Placer",
      "local": true,
      "chats": [
        {
          "id": "74652d89",
          "title": "Install Plugin to Liftoff Directory",
          "status": "done",
          "updated": "2027-01-01T18:50:36.819Z"
        }
      ]
    },
    {
      "name": "AI slaves 3d world",
      "local": false,
      "chats": [
        {
          "id": "5bafa62e",
          "title": "Direct Freebuff link: live read and send",
          "status": "done",
          "updated": "2027-01-01T18:08:59.810Z"
        },
        {
          "id": "c5dfec8c",
          "title": "AI slave office game",
          "status": "done",
          "updated": "2027-01-01T18:03:47.370Z"
        },
        {
          "id": "7afdd129",
          "title": "Office sound kit: whip, phones, typing, lift",
          "status": "done",
          "updated": "2027-01-01T09:21:57.716Z"
        },
        {
          "id": "08a41452",
          "title": "Worker ragdoll kit: stylised people, hits, get-up",
          "status": "done",
          "updated": "2027-01-01T07:51:58.957Z"
        },
        {
          "id": "ef32c40c",
          "title": "Publish the office game and prove it runs",
          "status": "done",
          "updated": "2027-01-01T07:10:57.665Z"
        },
        {
          "id": "f4890bfd",
          "title": "Office building kit: elevator, phones, floors",
          "status": "done",
          "updated": "2027-01-01T07:10:56.225Z"
        },
        {
          "id": "c4e03ac4",
          "title": "Job Sim look and Easter eggs kit",
          "status": "done",
          "updated": "2027-01-01T06:58:32.839Z"
        },
        {
          "id": "3591ed3a",
          "title": "Office chatter pack: worker, phone and boss lines",
          "status": "done",
          "updated": "2027-01-01T06:31:05.831Z"
        },
        {
          "id": "a56613b3",
          "title": "AI office bridge: Freebuff, Claude, ChatGPT link",
          "status": "done",
          "updated": "2027-01-01T06:28:42.705Z"
        }
      ]
    },
    {
      "name": "SoftlySim helpers",
      "local": false,
      "chats": [
        {
          "id": "1dc2fc6c",
          "title": "Hair physics helper: real-time strands",
          "status": "done",
          "updated": "2027-01-01T09:48:10.458Z"
        },
        {
          "id": "c23b579c",
          "title": "Plaid skirt helper: pleated mesh and shader",
          "status": "done",
          "updated": "2027-01-01T09:33:36.069Z"
        }
      ]
    },
    {
      "name": "Fixing the elrs rx",
      "local": false,
      "chats": [
        {
          "id": "12f0a6da",
          "title": "RX repair: step by step guide to read tomorrow",
          "status": "done",
          "updated": "2027-01-01T05:52:07.505Z"
        },
        {
          "id": "d5036522",
          "title": "Troubleshooting Dead ExpressLRS Receiver Board",
          "status": "done",
          "updated": "2027-01-01T04:04:51.546Z"
        }
      ]
    },
    {
      "name": "Sand Sim",
      "local": true,
      "chats": [
        {
          "id": "1bc43ae4",
          "title": "Physically Simulated Chladni Plate App",
          "status": "done",
          "updated": "2027-01-01T04:13:15.878Z"
        }
      ]
    },
    {
      "name": "FPV Tuning",
      "local": true,
      "chats": [
        {
          "id": "a9addbc2",
          "title": "Betaflight CLI configuration dump",
          "status": "done",
          "updated": "2027-01-01T02:42:11.224Z"
        }
      ]
    },
    {
      "name": "Everything lua script EdgeTX",
      "local": true,
      "chats": [
        {
          "id": "ef204942",
          "title": "EdgeTX Virtual Switch Engine Build",
          "status": "done",
          "updated": "2026-12-31T21:30:34.209Z"
        }
      ]
    },
    {
      "name": "not so SoftlySim",
      "local": true,
      "chats": [
        {
          "id": "e6f61d11",
          "title": "Unlocking Locked Game Demo Features",
          "status": "done",
          "updated": "2026-12-31T15:00:08.433Z"
        },
        {
          "id": "924e054f",
          "title": "Unlocking Paid Features In Demo",
          "status": "done",
          "updated": "2026-12-31T00:40:10.310Z"
        }
      ]
    },
    {
      "name": "Wanker engine",
      "local": true,
      "chats": [
        {
          "id": "45e96109",
          "title": "Agent Office: Freebuff custom worker setup",
          "status": "done",
          "updated": "2026-12-30T18:43:16.597Z"
        }
      ]
    }
  ]
}
`;

const GATE_TEST_BLOCK = `    // ---------- 11b. Link gate: whip and Talk print a plain line and disable their buttons when Direct Link is signed out ----------
    console.log('\\n[11b] Link gate: whip and Talk need a signed-in Direct Link');
    const gateLineText = 'Sign in with Connect Freebuff to use whip and Talk';

    // Signed out: the feed loads once, then every later office call says the link is not signed in.
    const gateFeed = { updatedAt: new Date().toISOString(), source: 'freebuff', projects: [{ name: 'Gate Project', chats: [{ id: 'gate-1', title: 'Gate chat', status: 'working', lastMessage: 'Ready.' }] }] };
    const gateActionCalls = [];
    let gateOfficeCalls = 0;
    const gateCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await gateCtx.route('**/api/office*', (route) => {
      gateOfficeCalls++;
      if (gateOfficeCalls === 1) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, projects: gateFeed.projects, updatedAt: gateFeed.updatedAt }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, reachable: false, needsLogin: true, error: 'Not connected to Freebuff yet.', projects: [] }) });
    });
    await gateCtx.route('**/api/action*', (route) => { gateActionCalls.push(route.request().postData() || ''); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
    const errorsGate = [];
    const gp = await openGame(gateCtx, \`\${gameUrl}/?direct=\${encodeURIComponent(gameUrl)}&directkey=gatekey\`, errorsGate);
    await waitFor(() => gp.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().workers === 1), 'the gate office from the action site', 12000);
    const gateWorkerId = await gp.evaluate(() => window.__office.getState().workerList[0].id);
    await gp.evaluate((id) => window.__office.openDesk(id), gateWorkerId);
    await waitFor(() => gp.evaluate(() => !document.getElementById('linkGateLine').classList.contains('hidden')), 'the signed-out sign-in line on the panel', 5000);
    const gateOut = await gp.evaluate(() => {
      const line = document.getElementById('linkGateLine');
      const send = document.getElementById('talkSendBtn');
      const whip = document.querySelector('.slot[data-tool="whip"]');
      const lr = line.getBoundingClientRect();
      return {
        text: line.textContent.trim(),
        shown: !line.classList.contains('hidden') && lr.width > 0 && lr.height > 0,
        sameRow: line.parentElement === send.parentElement,
        sendDisabled: send.disabled,
        whipDisabled: whip.disabled
      };
    });
    check(gateOut.shown && gateOut.text === gateLineText && gateOut.sameRow, 'signed out: the panel shows the plain sign-in line with the Talk and whip buttons', JSON.stringify(gateOut));
    check(gateOut.sendDisabled && gateOut.whipDisabled, 'signed out: the Talk button and the whip button stay disabled', JSON.stringify({ send: gateOut.sendDisabled, whip: gateOut.whipDisabled }));
    const gateSend = await gp.evaluate(() => { const b = document.getElementById('talkSendBtn'); b.click(); return { disabled: b.disabled, feedback: document.getElementById('talkFeedback').textContent }; });
    await gp.evaluate((id) => window.__office.hitWorker(id, 'whip'), gateWorkerId);
    await sleep(600);
    const gateAttempts = await gp.evaluate(() => ({ line: document.getElementById('linkGateLine').textContent.trim(), shown: !document.getElementById('linkGateLine').classList.contains('hidden') }));
    check(gateActionCalls.length === 0 && gateSend.disabled && gateAttempts.shown && gateAttempts.line === gateLineText, 'signed out: a Talk click and a whip tap call no action route and keep the line on screen', JSON.stringify({ calls: gateActionCalls.length, send: gateSend, line: gateAttempts }));
    await gp.close();
    await gateCtx.close();

    // Signed in: the line stays hidden and both buttons stay enabled and working.
    const signedFeed = { updatedAt: new Date().toISOString(), source: 'freebuff', projects: [{ name: 'Signed In Project', chats: [{ id: 'si-1', title: 'Signed in chat', status: 'working', lastMessage: 'Hello.' }] }] };
    const signedActionCalls = [];
    const signedCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await signedCtx.route('**/api/office*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, projects: signedFeed.projects, updatedAt: signedFeed.updatedAt }) }));
    await signedCtx.route('**/api/action*', async (route) => {
      const req = route.request();
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { body = {}; }
      signedActionCalls.push(body.action);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: body.action, chatId: body.chatId, preset: 'free' }) });
    });
    const errorsSignedIn = [];
    const sp = await openGame(signedCtx, \`\${gameUrl}/?direct=\${encodeURIComponent(gameUrl)}&directkey=signedkey\`, errorsSignedIn);
    await waitFor(() => sp.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().workers === 1), 'the signed-in office', 12000);
    const signedWorkerId = await sp.evaluate(() => window.__office.getState().workerList[0].id);
    await sp.evaluate((id) => window.__office.openDesk(id), signedWorkerId);
    await waitFor(() => sp.evaluate(() => window.__office.getState().panelOpen === true), 'the signed-in desk panel', 3000);
    await sleep(400);
    const signedGate = await sp.evaluate(() => ({
      lineHidden: document.getElementById('linkGateLine').classList.contains('hidden'),
      sendDisabled: document.getElementById('talkSendBtn').disabled,
      whipDisabled: document.querySelector('.slot[data-tool="whip"]').disabled
    }));
    check(signedGate.lineHidden && !signedGate.sendDisabled && !signedGate.whipDisabled, 'signed in: the sign-in line stays hidden and the Talk and whip buttons stay enabled', JSON.stringify(signedGate));
    await sp.locator('#talkInput').fill('Signed in talk.');
    await sp.locator('#talkSendBtn').click();
    await waitFor(() => sp.evaluate(() => document.getElementById('talkFeedback').textContent.includes('✓')), 'the signed-in Talk send', 5000);
    await sp.evaluate((id) => window.__office.hitWorker(id, 'whip'), signedWorkerId);
    await waitFor(() => signedActionCalls.includes('whip'), 'the signed-in whip send', 5000);
    check(signedActionCalls.includes('message') && signedActionCalls.includes('whip'), 'signed in: Talk and whip still post to the action route', JSON.stringify(signedActionCalls));
    await sp.close();
    await signedCtx.close();

`;

const edits = [
  {
    file: 'index.html',
    pairs: [[
      `        <button id="talkSendBtn" class="big-btn small" type="button">SEND</button>\n        <span id="talkFeedback" class="note-feedback"></span>`,
      `        <button id="talkSendBtn" class="big-btn small" type="button">SEND</button>\n        <span id="linkGateLine" class="link-gate hidden">Sign in with Connect Freebuff to use whip and Talk</span>\n        <span id="talkFeedback" class="note-feedback"></span>`
    ]]
  },
  {
    file: 'src/style.css',
    pairs: [[
      `.note-feedback.bad { color: #a9283b; }`,
      `.note-feedback.bad { color: #a9283b; }\n.link-gate { font-size: 12px; font-weight: 800; color: #a9283b; flex: 1 1 160px; }`
    ]]
  },
  {
    file: 'src/bridge.js',
    pairs: [
      [`` + `    if (data && data.needsLogin) return { ok: false, projects: [], updatedAt: 0, error: data.error || 'Direct Link needs a Freebuff sign-in.' };\n    if (data && data.reachable === false) return { ok: false, projects: [], updatedAt: 0, error: data.error || 'Direct Link could not read Freebuff.' };\n    if (data && data.error === 'unauthorized') return { ok: false, projects: [], updatedAt: 0, error: 'Office key missing or wrong. Open /control on this site, connect Freebuff, then open the game again.' };\n    if (!res.ok && !Array.isArray(data.projects)) throw new Error(data.message || data.error || \`Direct Link answered \${res.status}\`);\n    const projects = normalizeProjects((Array.isArray(data.projects) ? data.projects : []).map((p) => ({\n      ...p,\n      site: (p && p.site) || 'freebuff',\n      siteLabel: (p && p.siteLabel) || 'Freebuff'\n    })));\n    if (!projects.length) return { ok: false, projects: [], updatedAt: 0, error: 'Direct Link has no chats.' };\n    const parsed = Date.parse(data.updatedAt || '');\n    return { ok: true, source: 'freebuff', label: 'Freebuff', projects, updatedAt: Number.isFinite(parsed) ? parsed : Date.now(), error: '' };`,
        `    if (data && (data.needsLogin || data.needsSignIn)) return { ok: false, projects: [], updatedAt: 0, link: 'signed-out', error: data.error || 'Direct Link needs a Freebuff sign-in.' };\n    if (data && data.reachable === false) return { ok: false, projects: [], updatedAt: 0, error: data.error || 'Direct Link could not read Freebuff.' };\n    if (data && data.error === 'unauthorized') return { ok: false, projects: [], updatedAt: 0, link: 'signed-out', error: 'Office key missing or wrong. Open /control on this site, connect Freebuff, then open the game again.' };\n    if (!res.ok && !Array.isArray(data.projects)) throw new Error(data.message || data.error || \`Direct Link answered \${res.status}\`);\n    const projects = normalizeProjects((Array.isArray(data.projects) ? data.projects : []).map((p) => ({\n      ...p,\n      site: (p && p.site) || 'freebuff',\n      siteLabel: (p && p.siteLabel) || 'Freebuff'\n    })));\n    if (!projects.length) return { ok: false, projects: [], updatedAt: 0, link: 'signed-in', error: 'Direct Link has no chats.' };\n    const parsed = Date.parse(data.updatedAt || '');\n    return { ok: true, source: 'freebuff', label: 'Freebuff', projects, updatedAt: Number.isFinite(parsed) ? parsed : Date.now(), link: 'signed-in', error: '' };`],
      [`/** Send a real action (whip, promote or message) to a Freebuff chat through Direct Link. Never throws. */`,
        `/** Check the Direct Link sign-in state before a whip or a Talk send. Returns 'signed-in', 'signed-out' or 'unknown'. Never throws. */\nexport async function checkLinkState() {\n  if (FORCE_DEMO || !DIRECT_MODE) return 'unknown';\n  try {\n    const res = await directRequest('/api/office', {}, 8000);\n    const data = await res.json().catch(() => null);\n    if (!data || typeof data !== 'object') return 'unknown';\n    if (data.needsLogin || data.needsSignIn) return 'signed-out';\n    if (data.error === 'unauthorized') return 'signed-out';\n    if (res.ok && (data.ok === true || Array.isArray(data.projects))) return 'signed-in';\n    return 'unknown';\n  } catch {\n    return 'unknown';\n  }\n}\n\n/** Send a real action (whip, promote or message) to a Freebuff chat through Direct Link. Never throws. */`]
    ]
  },
  {
    file: 'src/main.js',
    pairs: [
      [`import { fetchOffice, fetchLiveFeed, sendNote, sendAction, demoOffice, BRIDGE_URL, FORCE_DEMO, LIVE_FEED_REFRESH_MS, DIRECT_MODE } from './bridge.js';`,
        `import { fetchOffice, fetchLiveFeed, sendNote, sendAction, demoOffice, BRIDGE_URL, FORCE_DEMO, LIVE_FEED_REFRESH_MS, DIRECT_MODE, checkLinkState } from './bridge.js';`],
      [`  talkInput: $('talkInput'), talkSendBtn: $('talkSendBtn'), talkFeedback: $('talkFeedback'),`,
        `  talkInput: $('talkInput'), talkSendBtn: $('talkSendBtn'), talkFeedback: $('talkFeedback'), linkGate: $('linkGateLine'),`],
      [`  talkDrafts: new Map(),\n  talkThreads: new Map(),`,
        `  talkDrafts: new Map(),\n  talkThreads: new Map(),\n  linkState: 'unknown',`],
      [`  talkThreads: new Map(),\n  linkState: 'unknown',`,
        `  talkThreads: new Map(),\n  talkSending: false,\n  linkState: 'unknown',`],
      [`        state.dataSource = isActivity ? 'github' : 'feed';\n        state.lastBridgeError = '';\n        state.liveEver = true;`,
        `        state.dataSource = isActivity ? 'github' : 'feed';\n        state.lastBridgeError = '';\n        state.liveEver = true;\n        if (DIRECT_MODE && feed.link) { state.linkState = feed.link; applyLinkGate(); }`],
      [`      // The feed is off, stale, missing or empty, and activity is off too. Fall through to the bridge, then demo.\n      state.feedUpdatedAt = 0;\n      state.feedSource = '';\n      state.feedCollectedAt = 0;`,
        `      // The feed is off, stale, missing or empty, and activity is off too. Fall through to the bridge, then demo.\n      state.feedUpdatedAt = 0;\n      state.feedSource = '';\n      state.feedCollectedAt = 0;\n      if (DIRECT_MODE && feed.link) { state.linkState = feed.link; applyLinkGate(); }`],
      [`  dom.talkFeedback.textContent = '';\n  dom.talkFeedback.className = 'note-feedback';\n  dom.talkSendBtn.disabled = false;\n  fillTalk(worker);`,
        `  dom.talkFeedback.textContent = '';\n  dom.talkFeedback.className = 'note-feedback';\n  dom.talkSendBtn.disabled = false;\n  applyLinkGate();\n  refreshLinkGate();\n  fillTalk(worker);`],
      [`async function handleTalkSend() {\n  if (!state.panelOpen || !state.panelWorker || !state.panelSpot) return;\n  const worker = state.panelWorker;`,
        `// ---------- The link gate: whip and Talk need a signed-in Direct Link ----------\nconst LINK_GATE_LINE = 'Sign in with Connect Freebuff to use whip and Talk';\nconst whipSlot = slots.find((s) => s.dataset.tool === 'whip');\n\nfunction applyLinkGate() {\n  const gated = DIRECT_MODE && state.linkState === 'signed-out';\n  dom.linkGate.classList.toggle('hidden', !gated);\n  dom.linkGate.textContent = gated ? LINK_GATE_LINE : '';\n  if (gated) dom.talkSendBtn.disabled = true;\n  else if (!state.talkSending) dom.talkSendBtn.disabled = false;\n  if (whipSlot) whipSlot.disabled = gated;\n  return gated;\n}\n\nasync function refreshLinkGate() {\n  if (!DIRECT_MODE) {\n    state.linkState = 'unknown';\n    applyLinkGate();\n    return state.linkState;\n  }\n  const link = await checkLinkState();\n  if (link !== 'unknown') state.linkState = link;\n  applyLinkGate();\n  return state.linkState;\n}\n\nasync function handleTalkSend() {\n  if (!state.panelOpen || !state.panelWorker || !state.panelSpot) return;\n  const worker = state.panelWorker;`],
      [`  if (!DIRECT_MODE) {\n    markNotSent('The Freebuff link is not set up. Open the Direct Link site and sign in to Freebuff.');\n    return;\n  }\n  dom.talkSendBtn.disabled = true;\n  dom.talkFeedback.textContent = 'Sending to Freebuff…';\n  const res = await sendAction({ action: 'message', chatId, text, preset: 'free' });\n  dom.talkSendBtn.disabled = false;`,
        `  if (!DIRECT_MODE) {\n    markNotSent('The Freebuff link is not set up. Open the Direct Link site and sign in to Freebuff.');\n    return;\n  }\n  // Check the Direct Link sign-in before the send. When it is signed out, the panel shows the line and the button stays disabled.\n  state.talkSending = true;\n  const link = await refreshLinkGate();\n  if (link === 'signed-out') {\n    state.talkSending = false;\n    applyLinkGate();\n    if (key) state.talkDrafts.set(key, dom.talkInput.value);\n    sfx.error();\n    return;\n  }\n  dom.talkSendBtn.disabled = true;\n  dom.talkFeedback.textContent = 'Sending to Freebuff…';\n  const res = await sendAction({ action: 'message', chatId, text, preset: 'free' });\n  state.talkSending = false;\n  applyLinkGate();`],
      [`function fireWorkerAction(action, worker, extra = {}) {\n  if (!DIRECT_MODE || !worker || !worker.chatId) return;\n  const chatId = String(worker.chatId);\n  if (chatId.startsWith('demo-') || chatId.startsWith('test-')) return;\n  const key = \`\${action}:\${chatId}\`;\n  const now = Date.now();\n  if ((actionSentAt.get(key) || 0) > now) return;\n  actionSentAt.set(key, now + 6000);\n  sendAction({ action, chatId, ...extra }).then((res) => {\n    if (res.ok) toast(\`\${action === 'promote' ? 'Promoted' : action === 'whip' ? 'Whip sent' : 'Message sent'}: \${shortTitle(worker.title, 32)} → Freebuff\`, 'good', 2600);\n    else toast(\`Freebuff \${action} failed: \${res.error || 'unknown error'}\`, 'bad', 4600);\n  });\n}`,
        `function fireWorkerAction(action, worker, extra = {}) {\n  if (!DIRECT_MODE || !worker || !worker.chatId) return;\n  const chatId = String(worker.chatId);\n  if (chatId.startsWith('demo-') || chatId.startsWith('test-')) return;\n  const key = \`\${action}:\${chatId}\`;\n  const now = Date.now();\n  if ((actionSentAt.get(key) || 0) > now) return;\n  actionSentAt.set(key, now + 6000);\n  const send = () => sendAction({ action, chatId, ...extra }).then((res) => {\n    if (res.ok) toast(\`\${action === 'promote' ? 'Promoted' : action === 'whip' ? 'Whip sent' : 'Message sent'}: \${shortTitle(worker.title, 32)} → Freebuff\`, 'good', 2600);\n    else toast(\`Freebuff \${action} failed: \${res.error || 'unknown error'}\`, 'bad', 4600);\n  });\n  if (action !== 'whip') { send(); return; }\n  // Check the Direct Link sign-in before the whip send. Signed out: no route call, and the plain line stays on screen.\n  refreshLinkGate().then((link) => {\n    if (link === 'signed-out') {\n      if (!state.panelOpen) toast(LINK_GATE_LINE, 'bad', 3600);\n      sfx.error();\n      return;\n    }\n    send();\n  });\n}`]
    ]
  },
  {
    file: 'test/ragecheck.mjs',
    pairs: [
      [`    // Phone layout: big Talk box and Send button, touch send, reply after refresh.\n    const phoneFeed =`,
        GATE_TEST_BLOCK + `    // Phone layout: big Talk box and Send button, touch send, reply after refresh.\n    const phoneFeed =`],
      [`    check(errorsTalk.length === 0 && errorsNoLink.length === 0 && errorsTalkPhone.length === 0, 'the Talk pages have no uncaught errors', [...errorsTalk, ...errorsNoLink, ...errorsTalkPhone].join(' | '));`,
        `    check(errorsTalk.length === 0 && errorsNoLink.length === 0 && errorsTalkPhone.length === 0 && errorsGate.length === 0 && errorsSignedIn.length === 0, 'the Talk pages have no uncaught errors', [...errorsTalk, ...errorsNoLink, ...errorsTalkPhone, ...errorsGate, ...errorsSignedIn].join(' | '));`]
    ]
  }
];

for (const { file, pairs } of edits) {
  let text = readFileSync(file, 'utf8');
  for (const [oldS, newS] of pairs) {
    if (!text.includes(oldS)) {
      console.error(`MISSING old text in ${file}: ${oldS.slice(0, 90).replace(/\n/g, '\\n')}`);
      process.exit(1);
    }
    text = text.split(oldS).join(newS);
  }
  writeFileSync(file, text);
}
writeFileSync('live/freebuff.json', FEED_JSON);
console.log('Applied the feed refresh and the link gate.');
