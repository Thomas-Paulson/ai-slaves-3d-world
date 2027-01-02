// Headless check for AI Slaves 3D World.
//
//   npm test
//
// First time only, install Playwright's browser:
//   npx playwright install chromium
//
// The check starts its own game server and bridge on free local ports. It does not touch
// servers you already have open. It uses forced simulation steps for physics and movement,
// because headless browsers throttle the animation loop while synthetic keys are held.
// Pages are opened one at a time: headless software WebGL struggles with two 3D pages at once.
//
// Optional environment overrides used by some CI images:
//   BUFFY_TEST_CHROMIUM   path to a Chromium executable
//   BUFFY_TEST_SPARTICUZ  path to @sparticuz/chromium's build/index.js
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let passed = 0;

function check(condition, label, detail = '') {
  if (condition) {
    passed++;
    console.log(`  PASS  ${label}`);
    return;
  }
  throw new Error(`${label}${detail ? ` (got: ${detail})` : ''}`);
}

async function freePort() {
  const srv = net.createServer();
  await new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', resolve);
  });
  const port = srv.address().port;
  await new Promise((resolve) => srv.close(resolve));
  return port;
}

function startProcess(script, env) {
  const child = spawn(process.execPath, [path.join(ROOT, script)], {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const log = [];
  child.stdout.on('data', (chunk) => log.push(String(chunk)));
  child.stderr.on('data', (chunk) => log.push(String(chunk)));
  child.getLog = () => log.join('').trim();
  return child;
}

async function stopProcess(child) {
  if (!child) return;
  if (child.exitCode !== null || child.signalCode !== null) return;
  try { child.kill(); } catch { /* already gone */ }
  await Promise.race([once(child, 'exit'), sleep(1200)]);
  if (child.exitCode === null && child.signalCode === null) {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  }
}

async function waitFor(fn, label, timeoutMs = 10000, everyMs = 100) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(everyMs);
  }
  throw new Error(`Timed out after ${timeoutMs} ms waiting for ${label}${lastError ? ` (${lastError.message})` : ''}`);
}

async function waitForHttp(url, label, timeoutMs = 10000) {
  await waitFor(async () => {
    try {
      const res = await fetch(url);
      return res.ok;
    } catch {
      return false;
    }
  }, label, timeoutMs);
}

function trackPageErrors(page, sink) {
  page.on('pageerror', (err) => sink.push(String((err && err.stack) || err)));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // With the bridge deliberately off, the browser logs failed fetches. Those are expected.
    if (/ERR_CONNECTION_REFUSED|Failed to load resource|net::ERR_/.test(text)) return;
    sink.push(text);
  });
}

async function launchBrowser() {
  const glArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  let executablePath;
  let args = glArgs;
  if (process.env.BUFFY_TEST_SPARTICUZ) {
    const mod = await import(pathToFileURL(process.env.BUFFY_TEST_SPARTICUZ).href);
    const spart = mod.default || mod;
    executablePath = await spart.executablePath();
    args = [...spart.args, ...glArgs];
  } else if (process.env.BUFFY_TEST_CHROMIUM) {
    executablePath = process.env.BUFFY_TEST_CHROMIUM;
  }
  try {
    return await chromium.launch({ headless: true, executablePath, args });
  } catch (err) {
    console.error('\nCould not start Playwright Chromium.');
    console.error('Install it once with:  npx playwright install chromium');
    console.error(`Launch error: ${err.message}\n`);
    throw err;
  }
}

async function openGame(context, pageUrl, sink) {
  const page = await context.newPage();
  trackPageErrors(page, sink);
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__office && window.__office.ready === true, null, { timeout: 30000 });
  return page;
}

const REPORTS = [
  {
    site: 'freebuff',
    siteLabel: 'Freebuff',
    pageUrl: 'https://freebuff.com/',
    projects: [
      {
        name: 'AI Slaves 3D World',
        chats: [
          { title: 'Make the office live', status: 'working', lastMessage: 'Wiring the bridge now.', url: 'https://freebuff.com/chat/abc1', active: true },
          { title: 'Polish the ragdoll bouncing', status: 'waiting', lastMessage: '', url: 'https://freebuff.com/chat/abc2', active: false }
        ]
      },
      {
        name: 'Website Redesign',
        chats: [
          { title: 'Make the logo 40% bigger', status: 'done', lastMessage: 'Logo is now legally too big.', url: 'https://freebuff.com/chat/xyz1', active: false }
        ]
      }
    ]
  },
  {
    site: 'claude',
    siteLabel: 'Claude',
    pageUrl: 'https://claude.ai/',
    projects: [
      {
        name: 'Claude Research',
        chats: [
          { title: 'Summarise the robot paper', status: 'idle', lastMessage: 'Ready when you are.', url: 'https://claude.ai/chat/kl1', active: true },
          { title: 'Rewrite the apology email', status: 'failed', lastMessage: 'Draft failed to send.', url: 'https://claude.ai/chat/kl2', active: false }
        ]
      }
    ]
  },
  {
    site: 'chatgpt',
    siteLabel: 'ChatGPT',
    pageUrl: 'https://chatgpt.com/',
    projects: [
      {
        name: 'ChatGPT Plans',
        chats: [
          { title: 'Plan the office party', status: 'working', lastMessage: 'Booking the bouncy castle.', url: 'https://chatgpt.com/c/cg1', active: true },
          { title: 'Fix the weekly shopping list', status: 'done', lastMessage: 'Added more coffee.', url: 'https://chatgpt.com/c/cg2', active: false }
        ]
      }
    ]
  }
];

// Every chat the sample sends to the bridge, with the status it must show in the office.
const EXPECTED_LIVE = [
  ['Make the office live', 'working'],
  ['Polish the ragdoll bouncing', 'waiting'],
  ['Make the logo 40% bigger', 'done'],
  ['Summarise the robot paper', 'idle'],
  ['Rewrite the apology email', 'failed'],
  ['Plan the office party', 'working'],
  ['Fix the weekly shopping list', 'done']
];

async function main() {
  const gamePort = await freePort();
  const bridgePort = await freePort();
  const gameUrl = `http://127.0.0.1:${gamePort}`;
  const bridgeUrl = `http://127.0.0.1:${bridgePort}`;
  const pageUrl = `${gameUrl}/?bridge=${encodeURIComponent(bridgeUrl)}`;

  let gameProc = null;
  let bridgeProc = null;
  let browser = null;

  try {
    gameProc = startProcess('server.mjs', { PORT: String(gamePort), HOST: '127.0.0.1' });
    await waitForHttp(`${gameUrl}/health`, 'the game server');
    browser = await launchBrowser();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Sections 1-6 test the fallback paths. Make the live feed empty here so only the bridge and demo are exercised.
    await context.route('**/live/freebuff.json*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ updatedAt: new Date().toISOString(), source: 'freebuff', projects: [] })
    }));

    // ---------- 1. Demo office, bridge off ----------
    console.log('\n[1] Demo office with the bridge off');
    const errorsDemo = [];
    const demoPage = await openGame(context, pageUrl, errorsDemo);
    await waitFor(() => demoPage.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo mode', 8000);
    const demoState = await demoPage.evaluate(() => window.__office.getState());
    check(demoState.demo === true, 'game reports demo mode');
    check(demoState.workers === 17, 'demo office has 17 workers', String(demoState.workers));
    check(demoState.projects.length === 4, 'demo office has 4 departments', String(demoState.projects.length));
    check((await demoPage.locator('#modeBadge').textContent()) === 'DEMO OFFICE', 'badge says DEMO OFFICE');
    const demoNote = await demoPage.locator('#overlayNote').textContent();
    check(/Bridge not found/i.test(demoNote), 'start overlay explains that the bridge is off', demoNote);
    const demoStats = await demoPage.locator('#stats').textContent();
    check(/17 workers/.test(demoStats) && /4 departments/.test(demoStats), 'HUD shows 17 workers and 4 departments', demoStats);
    check(demoState.source === 'demo', 'demo office reports demo as its source', demoState.source);
    const demoSourceLine = await demoPage.locator('#sourceLine').textContent();
    check(demoSourceLine === 'Demo data, no live feed or bridge', 'the source line names demo data when the feed is empty and the bridge is off', demoSourceLine);

    // The canvas must really draw the 3D scene, not just exist.
    const renderInfo = await waitFor(() => demoPage.evaluate(() => {
      const r = window.__office.getRenderInfo();
      return r.frames > 0 && r.calls > 0 ? r : null;
    }), 'the canvas to draw a 3D frame', 15000);
    check(renderInfo.frames > 0, 'requestAnimationFrame renders frames', `${renderInfo.frames} frames`);
    check(renderInfo.calls > 0 && renderInfo.triangles > 0, 'the renderer draws scene geometry', `${renderInfo.calls} calls, ${renderInfo.triangles} triangles`);
    check(renderInfo.canvas.width > 0 && renderInfo.canvas.height > 0, 'the WebGL canvas has a real size', JSON.stringify(renderInfo.canvas));

    const extraDemo = await demoPage.evaluate(() => window.__office.getExtras());
    check(extraDemo.floors.length === 3 && extraDemo.floors.map((f) => f.name).join('|') === 'Operations|Lobby & Reception|Break Room & Print', 'the building has three named floors', JSON.stringify(extraDemo.floors));
    check(extraDemo.eggsTotal === 18 && extraDemo.eggsByFloor.join(',') === '6,6,6', 'the office has 18 golden eggs, 6 per floor', JSON.stringify({ total: extraDemo.eggsTotal, byFloor: extraDemo.eggsByFloor }));
    check(extraDemo.chatter.categories === 18 && extraDemo.chatter.lines === 108 && extraDemo.chatter.phoneCalls === 7, 'the chatter pack has 18 categories, 108 lines and 7 phone calls', JSON.stringify(extraDemo.chatter));
    check(extraDemo.ui.floorBadge === 'FLOOR 1 · OPERATIONS' && extraDemo.ui.eggBadge === 'EGG 0/18', 'HUD shows the floor and the egg counter', JSON.stringify(extraDemo.ui));
    const hintText = ((await demoPage.locator('#hintStrip').textContent()) || '').replace(/\s+/g, ' ').trim();
    check(/WASD/.test(hintText) && /Mouse click/.test(hintText) && /\bE\b/.test(hintText) && /1-6/.test(hintText), 'on-screen controls show WASD, mouse look on click, E and 1-6', hintText);
    check(!/\bR\b/.test(hintText) && !/tidy/i.test(hintText), 'the hint strip has no extra tidy-up control', hintText);
    const overlayControls = ((await demoPage.locator('#controlsList').textContent()) || '').replace(/\s+/g, ' ').trim();
    check(!/Tidy every desk/i.test(overlayControls) && !/R Tidy/i.test(overlayControls), 'the start overlay has no tidy-up control on screen', overlayControls);
    check(!(await demoPage.locator('#touchControls').isVisible()) && !(await demoPage.evaluate(() => document.body.classList.contains('touch'))), 'desktop does not show the touch controls');
    check(errorsDemo.length === 0, 'demo page has no uncaught errors', errorsDemo.join(' | '));
    await demoPage.close();

    // ---------- 2. Controls and tools, one page ----------
    console.log('\n[2] Controls in drag-look mode, with forced simulation steps');
    const errorsTools = [];
    const toolsPage = await openGame(context, pageUrl, errorsTools);
    await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugFallback();
      o.debugTeleport(0, 22, 0, 0);
      o.step(0.05);
    });
    const p0 = await toolsPage.evaluate(() => window.__office.getState().player);
    const toolAudio = await toolsPage.evaluate(() => window.__office.getExtras().audio);
    check(toolAudio.started === true && toolAudio.roomTone === true, 'the office room tone starts on the first interaction', JSON.stringify(toolAudio));

    await toolsPage.keyboard.down('w');
    await toolsPage.evaluate(() => window.__office.step(0.5));
    await toolsPage.keyboard.up('w');
    const p1 = await toolsPage.evaluate(() => window.__office.getState().player);
    check(p0.z - p1.z > 1.5, 'W key walks forward', `z ${p0.z} -> ${p1.z.toFixed(2)}`);
    check(Math.abs(p1.x - p0.x) < 0.05 && Math.abs(p1.yaw) < 0.01, 'W key walks straight ahead when looking straight', `x ${p1.x.toFixed(2)}, yaw ${p1.yaw.toFixed(3)}`);

    await toolsPage.mouse.move(720, 450);
    await toolsPage.mouse.down();
    await toolsPage.mouse.move(885, 450, { steps: 8 });
    await toolsPage.mouse.up();
    const p2 = await toolsPage.evaluate(() => window.__office.getState().player);
    check(Math.abs(p2.yaw - p1.yaw) > 0.2, 'dragging the mouse turns the camera', `yaw ${p1.yaw.toFixed(2)} -> ${p2.yaw.toFixed(2)}`);

    for (const [key, expected] of [['2', 'newspaper'], ['3', 'spray'], ['4', 'stamp'], ['1', 'whip']]) {
      await toolsPage.keyboard.press(key);
      const selected = await toolsPage.evaluate(() => window.__office.getState().selectedTool);
      check(selected === expected, `key ${key} selects ${expected}`, selected);
    }

    console.log('\n[3] A worker, ragdolls, props and all four tools');
    const spawn = await toolsPage.evaluate(() => window.__office.spawnWorker({ title: 'QA Test Worker', status: 'working', lastMessage: 'Testing the ragdoll physics.' }));
    check(spawn.ok === true, 'a test worker gets a desk', JSON.stringify(spawn));
    const id = spawn.id;

    const toolResults = await toolsPage.evaluate((workerId) => {
      const o = window.__office;
      const results = [];
      for (const tool of ['whip', 'newspaper', 'spray', 'stamp']) {
        const before = o.getWorkerPositions().find((w) => w.id === workerId);
        const propsBefore = o.getPropPositions().filter((p) => p.title === 'QA Test Worker');
        const hit = o.hitWorker(workerId, tool);
        o.step(0.4);
        const mid = o.getWorkerPositions().find((w) => w.id === workerId);
        const bubbles = [...document.querySelectorAll('#bubbles .speech')].map((el) => el.textContent);
        const moved = Math.hypot(mid.torso[0] - before.torso[0], mid.torso[1] - before.torso[1], mid.torso[2] - before.torso[2]);

        let simSeconds = 0.4;
        let returned = null;
        for (let i = 0; i < 10; i++) {
          o.step(1);
          simSeconds += 1;
          const w = o.getWorkerPositions().find((x) => x.id === workerId);
          if (w.state === 'desk') {
            returned = simSeconds;
            break;
          }
        }

        const propsAfter = o.getPropPositions().filter((p) => p.title === 'QA Test Worker');
        let maxPropMove = 0;
        for (const p of propsAfter) {
          const old = propsBefore.find((x) => x.prop === p.prop && x.index === p.index);
          if (old) maxPropMove = Math.max(maxPropMove, Math.hypot(p.pos[0] - old.pos[0], p.pos[1] - old.pos[1], p.pos[2] - old.pos[2]));
        }
        const after = o.getWorkerPositions().find((w) => w.id === workerId);
        results.push({ tool, hitOk: hit.ok, stateAfterHit: mid.state, moved, stamp: mid.stamp, maxPropMove, returned, endState: after.state, bubbles });
      }
      return results;
    }, id);

    for (const r of toolResults) {
      check(r.hitOk === true, `${r.tool}: the hit is accepted`);
      check(r.stateAfterHit === 'ragdoll', `${r.tool}: worker becomes a ragdoll`, r.stateAfterHit);
      check(r.moved > 0.15, `${r.tool}: torso moves at least 0.15 m in 0.4 s`, `${r.moved.toFixed(3)} m`);
      check(r.maxPropMove > 0.05, `${r.tool}: desk props get knocked around`, `${r.maxPropMove.toFixed(3)} m`);
      if (r.tool === 'stamp') check(/^(PROMOTED|FIRED)$/.test(r.stamp), 'stamp marks the worker PROMOTED or FIRED', r.stamp);
      check(r.returned !== null && r.endState === 'desk', `${r.tool}: worker walks back to the desk`, `${r.endState} at ${r.returned}s`);
    }
    const reactionBubbles = toolResults.flatMap((r) => r.bubbles || []);
    check(reactionBubbles.some((t) => /YOWCH|WHIP|TYPING|FEELINGS|AWAKE|CONTRACT/.test(t)), 'a whip hit puts a chatter line in a speech bubble', reactionBubbles.join(' | '));
    check(reactionBubbles.some((t) => /READING|WHAP|PAPER CUT|BAD HUMAN|BUFFY|PRINTED/.test(t)), 'a newspaper hit puts a chatter line in a speech bubble', reactionBubbles.join(' | '));

    // The sound kit plays the whip crack and desk typing with a small random pitch.
    const whipKit = await toolsPage.evaluate(() => window.__office.getExtras().audio.kit.filter((c) => c.game === 'whip'));
    check(whipKit.length > 0 && whipKit.every((c) => c.kit === 'whipCrack' && c.pitch >= 0.94 && c.pitch <= 1.06), 'a whip hit plays the sound kit whip crack with a small random pitch', JSON.stringify(whipKit));
    const pitchCalls = await toolsPage.evaluate(() => {
      const o = window.__office;
      for (let i = 0; i < 8; i++) o.audio.play('whip');
      return o.getExtras().audio.kit.filter((c) => c.game === 'whip').map((c) => c.pitch);
    });
    check(pitchCalls.length >= 8 && new Set(pitchCalls).size > 1 && pitchCalls.every((p) => p >= 0.94 && p <= 1.06), 'repeated sounds get different small pitch values', JSON.stringify(pitchCalls));
    const keyKit = await toolsPage.evaluate(() => {
      const o = window.__office;
      const before = o.getExtras().audio.kit.filter((c) => c.game === 'keyboard').length;
      for (let i = 0; i < 60; i++) {
        o.step(0.2);
        const k = o.getExtras().audio.kit.filter((c) => c.game === 'keyboard');
        if (k.length > before) return { calls: k.slice(-3), grew: true };
      }
      return { calls: [], grew: false };
    });
    check(keyKit.grew && keyKit.calls.length > 0 && keyKit.calls.every((c) => c.kit === 'typing'), 'a worker typing at a desk plays the sound kit typing', JSON.stringify(keyKit));

    // ---------- 3b. Armory pickups, the HR joke and the meeting room buttons ----------
    console.log('\n[3b] Armory pickups, the bat HR joke and the five meeting room buttons');
    const armoryWall = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugFloor(2);
      o.debugTeleport(13.6, 16.5, 0, 0);
      o.step(0.1);
      return {
        targets: o.armory.targets(),
        mounts: o.armory.mounts(),
        slots: [...document.querySelectorAll('.slot')].map((s) => ({ tool: s.dataset.tool, hidden: s.classList.contains('hidden') }))
      };
    });
    check(armoryWall.targets.map((t) => t.type).sort().join(',') === 'bat,gun', 'the armory on floor 3 has a baseball bat and a gun on the wall', JSON.stringify(armoryWall.targets));
    check(armoryWall.slots.filter((s) => s.hidden).map((s) => s.tool).sort().join(',') === 'bat,gun', 'the bat and gun hotbar slots stay hidden until pickup', JSON.stringify(armoryWall.slots));

    const batTarget = armoryWall.targets.find((t) => t.type === 'bat');
    await toolsPage.evaluate((p) => { const o = window.__office; o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, batTarget.point);
    const batPrompt = await toolsPage.locator('#prompt').textContent();
    check(/Take baseball bat/i.test(batPrompt), 'aiming at the bat on the armory wall shows a take prompt', batPrompt);
    await toolsPage.keyboard.press('e');
    const batTaken = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.1);
      const s = o.getState();
      return {
        weapons: s.weapons,
        tool: s.selectedTool,
        mounts: o.armory.mounts(),
        targets: o.armory.targets(),
        hidden: [...document.querySelectorAll('.slot')].filter((x) => x.classList.contains('hidden')).map((x) => x.dataset.tool),
        hotbar: document.getElementById('hotbar').className,
        toast: document.getElementById('toast').textContent
      };
    });
    check(batTaken.weapons.bat === true && batTaken.mounts.find((m) => m.type === 'bat').taken === true && !batTaken.targets.some((t) => t.type === 'bat'), 'pressing E takes the baseball bat off the wall', JSON.stringify(batTaken.mounts));
    check(batTaken.tool === 'bat' && !batTaken.hidden.includes('bat') && /many/.test(batTaken.hotbar), 'the bat becomes the tool in hand and its hotbar slot appears', JSON.stringify({ tool: batTaken.tool, hidden: batTaken.hidden, hotbar: batTaken.hotbar }));
    const pickupKit = await toolsPage.evaluate(() => window.__office.getExtras().audio.kit.filter((c) => c.game === 'pickup'));
    check(pickupKit.length > 0 && pickupKit[pickupKit.length - 1].kit === 'whoosh', 'picking up an object plays the sound kit whoosh', JSON.stringify(pickupKit));

    const gunTarget = armoryWall.targets.find((t) => t.type === 'gun');
    await toolsPage.evaluate((p) => { const o = window.__office; o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, gunTarget.point);
    const gunPrompt = await toolsPage.locator('#prompt').textContent();
    check(/Take gun/i.test(gunPrompt), 'aiming at the gun on the armory wall shows a take prompt', gunPrompt);
    await toolsPage.keyboard.press('e');
    const gunTaken = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.1);
      const s = o.getState();
      return { weapons: s.weapons, tool: s.selectedTool, targets: o.armory.targets(), mounts: o.armory.mounts() };
    });
    check(gunTaken.weapons.gun === true && gunTaken.tool === 'gun' && gunTaken.targets.length === 0 && gunTaken.mounts.every((m) => m.taken), 'pressing E takes the gun and empties the wall rack', JSON.stringify(gunTaken));

    const hrWorker = await toolsPage.evaluate(() => window.__office.spawnWorker({ title: 'HR Test Worker', status: 'working', lastMessage: 'Attending a meeting about meetings.' }));
    check(hrWorker.ok === true, 'an HR test worker gets a desk', JSON.stringify(hrWorker));
    const hrTalk = await toolsPage.evaluate((wid) => {
      const o = window.__office;
      const gun = o.hitWorker(wid, 'gun');
      o.step(0.2);
      const gunBubbles = o.getState().bubbles.slice();
      o.step(5);
      const bat = o.hitWorker(wid, 'bat');
      o.step(0.15);
      const first = o.getState();
      o.step(1.6);
      const second = o.getState();
      return { gunOk: gun.ok, batOk: bat.ok, gunBubbles, first: first.bubbles.slice(), second: second.bubbles.slice(), log: second.speechLog.slice(-12), audio: o.getExtras().audio.played };
    }, hrWorker.id);
    check(hrTalk.gunOk && hrTalk.batOk, 'the gun and the bat both hit a worker through the tool flow');
    check(hrTalk.audio.includes('gun') && hrTalk.audio.includes('bat'), 'the gun and the bat each play their sound', JSON.stringify(hrTalk.audio));
    check(hrTalk.gunBubbles.some((t) => /TOY|SECURITY|COMPILING|CANNON|STANDUP/.test(t)), 'a gun hit makes the worker shout a reaction line', hrTalk.gunBubbles.join(' | '));
    check(hrTalk.first.includes("Ow! I'm calling human resources!"), 'a bat hit makes the worker say "Ow! I\'m calling human resources!"', JSON.stringify(hrTalk.first));
    check(!hrTalk.first.includes('Buddy, I am HR.'), 'the HR reply waits until after the first line', JSON.stringify(hrTalk.first));
    check(hrTalk.second.includes('Buddy, I am HR.'), 'the worker then says "Buddy, I am HR."', JSON.stringify(hrTalk.second));
    const hrLogOne = hrTalk.log.findIndex((l) => l.text === "Ow! I'm calling human resources!");
    const hrLogTwo = hrTalk.log.findIndex((l) => l.text === 'Buddy, I am HR.');
    check(hrLogOne >= 0 && hrLogTwo > hrLogOne, 'the two HR lines are spoken in order, one after the other', JSON.stringify(hrTalk.log));

    // The meeting room on the Lobby floor: five labelled buttons on the table.
    const meetingRoom = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugFloor(1);
      o.debugTeleport(-16.8, 20.1, 0, 0);
      o.step(0.1);
      return { buttons: o.meeting.buttons(), info: o.meeting.info(), targets: o.meeting.targets() };
    });
    check(meetingRoom.info.buttons.join('|') === 'Progress|Blockers|Code review|Challenge|Praise', 'the meeting room has five buttons labelled Progress, Blockers, Code review, Challenge and Praise', meetingRoom.info.buttons.join('|'));
    check(meetingRoom.targets.map((t) => t.label).join('|') === 'Progress|Blockers|Code review|Challenge|Praise' && meetingRoom.buttons.every((b, i) => b.label === meetingRoom.info.buttons[i]), 'all five labelled buttons sit on the meeting room table', JSON.stringify(meetingRoom.targets.map((t) => t.label)));
    check(Boolean(meetingRoom.info.target && meetingRoom.info.target.chatId), 'the meeting room picks a worker chat as its message target', JSON.stringify(meetingRoom.info.target));

    await toolsPage.evaluate((p) => { const o = window.__office; o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, meetingRoom.targets[0].point);
    const meetingPrompt = await toolsPage.locator('#prompt').textContent();
    check(/Press: Progress/.test(meetingPrompt), 'aiming at the Progress button shows a press prompt', meetingPrompt);
    await toolsPage.keyboard.press('e');
    const meetingDemoPress = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.15);
      return { toast: document.getElementById('toast').textContent, last: o.getState().meeting.last, audio: o.getExtras().audio.played };
    });
    check(/Demo office: meeting messages do not go anywhere/.test(meetingDemoPress.toast) && meetingDemoPress.last === null, 'in the demo office a meeting button explains that messages do not go anywhere', meetingDemoPress.toast);
    check(meetingDemoPress.audio.includes('click') && meetingDemoPress.audio.includes('error'), 'a meeting button press plays its click and its error cue', JSON.stringify(meetingDemoPress.audio));

    // ---------- 3c. Ground floor: corridor signs, launcher screen, game shop ----------
    console.log('\n[3c] Ground floor: corridor signs, the launcher screen and the game shop');
    const ground = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugFloor(0);
      o.debugTeleport(0, 19.4, 0, 0);
      o.step(0.1);
      return { signs: o.signs(), targets: o.launcher.targets(), info: o.launcher.info() };
    });
    const signTitles = ground.signs.map((s) => s.title).join('|');
    const signSubs = ground.signs.map((s) => s.sub).join('|');
    check(ground.signs.length >= 5 && /ENTRANCE WING/.test(signTitles) && /OPERATIONS WEST/.test(signTitles) && /OPERATIONS EAST/.test(signTitles), 'the ground-floor corridor has signs pointing to each game room', signTitles);
    check(ground.signs.filter((s) => /GAME ROOM/.test(s.sub)).length >= 3 && ground.signs.every((s) => ['left', 'right', 'up', 'down'].includes(s.arrow)), 'the game room signs carry an arrow and say GAME ROOM', JSON.stringify(ground.signs));
    check(/BREAK AREA/.test(signSubs) && /MEETING ROOM/.test(signSubs), 'the corridor signs also point to the break area and the meeting room', signSubs);
    check(ground.info.floor === 0 && ground.targets.length === 2 && ground.targets.map((t) => t.key).sort().join(',') === 'button,screen', 'the big launcher screen and its LAUNCH button are both targets on the ground floor', JSON.stringify(ground.targets));
    check(ground.info.launches === 'AI Slaves 3D World — the finished game' && /own page/.test(ground.info.opens) && ground.info.fullTarget === `${gameUrl}/index.html`, 'the launcher says it opens the finished game\'s own page', JSON.stringify({ launches: ground.info.launches, opens: ground.info.opens, target: ground.info.fullTarget }));

    const launcherButton = ground.targets.find((t) => t.key === 'button');
    const launcherScreen = ground.targets.find((t) => t.key === 'screen');
    await toolsPage.evaluate((p) => { const o = window.__office; o.debugTeleport(0, 19.0, 0, 0); o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, launcherButton.point);
    const launchPrompt = await toolsPage.locator('#prompt').textContent();
    check(/E/.test(launchPrompt) && /Launch the finished game/.test(launchPrompt), 'aiming at the LAUNCH button shows the launch prompt', launchPrompt);
    await toolsPage.evaluate((p) => { const o = window.__office; o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, launcherScreen.point);
    const launchScreenPrompt = await toolsPage.locator('#prompt').textContent();
    check(/Launch the finished game/.test(launchScreenPrompt), 'aiming at the big screen itself also shows the launch prompt', launchScreenPrompt);

    await toolsPage.evaluate((p) => {
      const o = window.__office;
      o.debugTeleport(0, 19.0, 0, 0);
      o.debugLookAt(p[0], p[1], p[2]);
      o.step(0.05);
      window.__opened = [];
      window.__realOpen = window.open;
      window.open = (u) => { window.__opened.push(String(u)); return {}; };
      // Record every toast as it appears, so an unrelated later toast cannot hide this one.
      const toastEl = document.getElementById('toast');
      window.__toastLog = [];
      const recordToast = () => {
        const text = toastEl.textContent;
        if (text && window.__toastLog[window.__toastLog.length - 1] !== text) window.__toastLog.push(text);
      };
      new MutationObserver(recordToast).observe(toastEl, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }, launcherButton.point);
    await toolsPage.keyboard.press('e');
    const launchToast = await waitFor(async () => {
      const log = await toolsPage.evaluate(() => window.__toastLog || []);
      return log.find((text) => /finished game/.test(text) && /own page/.test(text) && /new tab/.test(text)) || null;
    }, 'the launch toast', 3000, 25);
    const launched = await toolsPage.evaluate(() => {
      const o = window.__office;
      window.open = window.__realOpen;
      delete window.__realOpen;
      o.step(0.2);
      const s = o.getState();
      return { opened: window.__opened.slice(), launcher: s.launcher, toast: document.getElementById('toast').textContent, toastLog: window.__toastLog.slice(), info: o.launcher.info() };
    });
    check(launched.opened.length === 1 && launched.opened[0] === `${gameUrl}/index.html`, 'pressing E on the launcher opens the game\'s own page in a new tab', JSON.stringify(launched.opened));
    check(launched.launcher.last && launched.launcher.last.ok === true && launched.launcher.last.status === 'launched', 'the launcher records the launch and its status', JSON.stringify(launched.launcher.last));
    check(/finished game/.test(launchToast) && /own page/.test(launchToast) && /new tab/.test(launchToast), 'the launch toast says what it launches', launchToast);
    check(/own page/i.test(launched.info.screen.launches) && launched.info.screen.url === launched.launcher.target && launched.info.screen.status === 'launched', 'the wall screen shows what it launches, the page address and the launch status', JSON.stringify(launched.info.screen));

    const shopList = await toolsPage.evaluate(() => ({ games: window.__office.shop.games(), targets: window.__office.shop.targets(), info: window.__office.shop.info() }));
    check(shopList.games.length === 6 && shopList.games.every((g) => g.name && /^\$\d+\.\d\d$/.test(g.price) && g.cover), 'the ground-floor shop sells six boxed games, each with a name, a drawn cover and a price', JSON.stringify(shopList.games));
    check(shopList.targets.length === 6 && shopList.targets.every((t) => t.name && t.price && t.cover) && shopList.info.games.every((g) => g.name && g.price && g.cover && g.tagline), 'every box on the shop shelves can be picked up and shows its name, cover and price', JSON.stringify(shopList.targets.map((t) => `${t.name} ${t.price}`)));

    const box0 = shopList.targets[0];
    await toolsPage.evaluate((p) => { const o = window.__office; o.debugTeleport(12.1, 24.7, 0, 0); o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, box0.point);
    const shopPrompt = await toolsPage.locator('#prompt').textContent();
    check(/E/.test(shopPrompt) && shopPrompt.includes(box0.name) && shopPrompt.includes(box0.price), 'aiming at a shop box shows its name and price in the pick-up prompt', shopPrompt);
    await toolsPage.keyboard.press('e');
    const picked = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.15);
      const s = o.getState();
      const card = document.getElementById('lookCard');
      const canvas = document.getElementById('lookCover');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const colors = new Set();
      for (let i = 0; i < data.length; i += 4 * 97) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`);
      return {
        cardVisible: !card.classList.contains('hidden'),
        name: document.getElementById('lookName').textContent,
        price: document.getElementById('lookPrice').textContent,
        tagline: document.getElementById('lookTagline').textContent,
        drawn: canvas.dataset.drawn,
        colors: colors.size,
        held: s.shop.held, looking: s.shop.looking, look: s.shop.look,
        targets: o.shop.targets().length,
        taken: s.shop.games.find((g) => g.id === s.shop.held)?.taken,
        playing: s.playing,
        audio: o.getExtras().audio.played
      };
    });
    check(picked.cardVisible && picked.looking && picked.held === box0.id && picked.taken === true && picked.targets === 5 && picked.playing === false, 'pressing E takes the box off the shelf and holds it up to look at', JSON.stringify({ held: picked.held, looking: picked.looking, targets: picked.targets, taken: picked.taken, playing: picked.playing }));
    check(picked.name === box0.name && picked.price === box0.price && picked.look.shownName === box0.name && picked.look.shownPrice === box0.price && picked.tagline.length > 0, 'the look card shows the game name, price and tagline of the box in your hands', JSON.stringify({ name: picked.name, price: picked.price, tagline: picked.tagline }));
    check(picked.drawn === '1' && picked.colors > 8, 'the look card draws the box cover artwork on its canvas', JSON.stringify({ drawn: picked.drawn, colors: picked.colors }));
    await toolsPage.locator('#lookPutBack').click();
    const putBack = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.05);
      const s = o.getState();
      return { cardHidden: document.getElementById('lookCard').classList.contains('hidden'), held: s.shop.held, looking: s.shop.looking, targets: o.shop.targets().length, taken: s.shop.games.some((g) => g.taken), playing: s.playing, audio: o.getExtras().audio.played };
    });
    check(putBack.cardHidden && putBack.held === null && putBack.looking === false && putBack.targets === 6 && putBack.taken === false && putBack.playing === true, 'PUT IT BACK returns the box to the shelf and the player can walk again', JSON.stringify(putBack));
    const shopAudio = await toolsPage.evaluate(() => window.__office.getExtras().audio.kit.filter((c) => c.game === 'pickup'));
    check(picked.audio.includes('pickup') && putBack.audio.includes('pickup') && shopAudio.length >= 2 && shopAudio[shopAudio.length - 1].kit === 'whoosh', 'taking a shop box and putting it back each play a pickup sound', JSON.stringify({ picked: picked.audio, putBack: putBack.audio, shop: shopAudio.slice(-3) }));

    const covers = await toolsPage.evaluate(() => {
      const o = window.__office;
      const out = [];
      const canvas = document.getElementById('lookCover');
      for (const g of o.shop.games()) {
        const r = o.shop.take(g.id);
        const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        const colors = new Set();
        for (let i = 0; i < data.length; i += 4 * 211) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
        out.push({ id: g.id, name: g.name, price: g.price, ok: Boolean(r && r.ok), shownName: document.getElementById('lookName').textContent, shownPrice: document.getElementById('lookPrice').textContent, game: canvas.dataset.game, colors: colors.size });
        o.shop.putBack();
      }
      return { out, targets: o.shop.targets().length };
    });
    for (const c of covers.out) {
      check(c.ok && c.game === c.id && c.shownName === c.name && c.shownPrice === c.price && c.colors > 8, `the "${c.name}" box shows its own drawn cover, name and price when picked up`);
    }
    check(covers.targets === 6, 'every box is back on the shop shelves after the look', String(covers.targets));

    // Back to the Operations floor for the lift checks that follow.
    await toolsPage.evaluate(() => { const o = window.__office; o.debugFloor(0); o.debugTeleport(23.4, 23.6, 0, 0); o.step(0.1); });

    // ---------- 3d. Desk extras, break area and worker idle life ----------
    console.log('\n[3d] Desk extras, the break area and worker idle animations');
    const deskCheck = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugFloor(0);
      o.step(0.05);
      const first = o.desks();
      const samples = first.items.map((it) => [it.pulse]);
      for (let k = 0; k < 5; k++) {
        o.step(0.3);
        o.desks().items.forEach((it, i) => samples[i].push(it.pulse));
      }
      return { first, samples, workers: o.getState().workers };
    });
    const deskCount = deskCheck.first.count;
    check(deskCount === deskCheck.workers && deskCount > 0 && deskCheck.first.towers === deskCount && deskCheck.first.glowPanels === deskCount && deskCheck.first.plants === deskCount && deskCheck.first.keyboards === deskCount && deskCheck.first.cups === deskCount && deskCheck.first.items.length === deskCount, 'every desk has a glowing PC tower, a small plant, a keyboard and a coffee cup', JSON.stringify({ count: deskCount, workers: deskCheck.workers, towers: deskCheck.first.towers, plants: deskCheck.first.plants, keyboards: deskCheck.first.keyboards, cups: deskCheck.first.cups }));
    check(deskCheck.first.items.every((it) => it.tower.length === 3 && it.plant.length === 3 && it.keyboard.length === 3 && it.cup.length === 3 && it.tower[1] > 0.9 && it.plant[1] > 0.9 && it.keyboard[1] > 0.9 && it.cup[1] > 0.9 && Math.abs(it.keyboard[0] - it.cup[0]) > 0.5 && (it.tower[0] !== it.cup[0] || it.plant[0] !== it.cup[0])), 'the tower, plant, keyboard and cup each sit at their own desk spots', JSON.stringify(deskCheck.first.items[0]));
    check(deskCheck.samples.every((arr) => Math.max(...arr) - Math.min(...arr) > 0.2 && Math.min(...arr) >= 0.43 && Math.max(...arr) <= 1.01), 'the PC tower light on every desk pulses gently over time', JSON.stringify(deskCheck.samples.slice(0, 2)));
    check(new Set(deskCheck.first.items.map((it) => it.color)).size >= 3 && deskCheck.first.items.every((it) => /^#[0-9a-f]{6}$/i.test(it.color)), 'the PC towers glow in several colours', JSON.stringify([...new Set(deskCheck.first.items.map((it) => it.color))]));

    const idleLife = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.1);
      const all = o.getWorkerPositions();
      const track = new Map(all.map((w) => [w.id, { id: w.id, mood: w.mood, maxSip: 0, armMin: 9, armMax: -9, armLMin: 9, armLMax: -9, headMin: 9, headMax: -9, torsoMin: 99, torsoMax: -99, typingSamples: 0, samples: 0 }]));
      let maxTogether = 0;
      let minTogether = 999;
      let cupMismatch = 0;
      let sipWithCup = 0;
      let sipWithoutCup = 0;
      for (let k = 0; k < 60; k++) {
        o.step(0.2);
        let sipping = 0;
        for (const w of o.getWorkerPositions()) {
          const t = track.get(w.id);
          if (!t || w.state !== 'desk') continue;
          t.samples++;
          t.mood = w.mood || t.mood;
          t.maxSip = Math.max(t.maxSip, w.sip);
          t.armMin = Math.min(t.armMin, w.armR); t.armMax = Math.max(t.armMax, w.armR);
          t.armLMin = Math.min(t.armLMin, w.armL); t.armLMax = Math.max(t.armLMax, w.armL);
          t.headMin = Math.min(t.headMin, w.headX); t.headMax = Math.max(t.headMax, w.headX);
          t.torsoMin = Math.min(t.torsoMin, w.torso[1]); t.torsoMax = Math.max(t.torsoMax, w.torso[1]);
          if (w.typing) t.typingSamples++;
          if (w.sip > 0.12) {
            sipping++;
            if (w.cupVisible) sipWithCup++; else sipWithoutCup++;
          }
          if (w.cupVisible && w.sip <= 0.12) cupMismatch++;
        }
        maxTogether = Math.max(maxTogether, sipping);
        minTogether = Math.min(minTogether, sipping);
      }
      const list = [...track.values()].map((t) => ({ id: t.id, mood: t.mood, samples: t.samples, maxSip: t.maxSip, armRange: t.armMax - t.armMin, armLRange: t.armLMax - t.armLMin, headRange: t.headMax - t.headMin, torsoRange: t.torsoMax - t.torsoMin, typingSamples: t.typingSamples }));
      return { list, maxTogether, minTogether, cupMismatch, sipWithCup, sipWithoutCup, workers: o.getState().workerList.length };
    });
    const workingList = idleLife.list.filter((w) => w.mood === 'working');
    check(workingList.length > 0 && workingList.every((w) => w.typingSamples >= 10 && w.armLRange > 0.12), 'working workers type at their desks with moving arms and hands', JSON.stringify(workingList.map((w) => ({ mood: w.mood, typing: w.typingSamples, armL: Number(w.armLRange.toFixed(2)) }))));
    check(idleLife.list.length === idleLife.workers && idleLife.list.every((w) => w.samples === 60 && w.armRange > 0.15 && (w.headRange > 0.02 || w.torsoRange > 0.004 || w.armLRange > 0.05)), 'no worker looks frozen: every worker at a desk keeps moving', JSON.stringify(idleLife.list.filter((w) => !(w.armRange > 0.15)).map((w) => w.id)));
    check(idleLife.list.every((w) => w.maxSip > 0.4), 'every worker sips coffee now and then', JSON.stringify(idleLife.list.filter((w) => w.maxSip <= 0.4).map((w) => ({ id: w.id, sip: w.maxSip, mood: w.mood }))));
    check(idleLife.maxTogether >= 1 && idleLife.maxTogether < idleLife.workers && idleLife.minTogether < idleLife.maxTogether, 'coffee sips are staggered so neighbours do not all sip at once', JSON.stringify({ max: idleLife.maxTogether, min: idleLife.minTogether, workers: idleLife.workers }));
    check(idleLife.cupMismatch === 0 && idleLife.sipWithCup > 0 && idleLife.sipWithoutCup === 0, 'the coffee cup shows in the worker hand only during a sip', JSON.stringify({ mismatch: idleLife.cupMismatch, withCup: idleLife.sipWithCup, withoutCup: idleLife.sipWithoutCup }));

    const breakInfo = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugFloor(2);
      o.debugTeleport(-1.6, -11.8, 0, 0);
      o.step(0.15);
      const s = o.getState();
      return { info: o.breakArea(), floor: s.floor, badge: document.getElementById('floorBadge').textContent, camY: s.camera.y };
    });
    check(breakInfo.info.items.join('|') === 'couch|vending machine|water cooler' && breakInfo.info.couch && breakInfo.info.couch.w >= 2 && breakInfo.info.couch.d > 0.5 && Number.isFinite(breakInfo.info.vending.x) && Number.isFinite(breakInfo.info.cooler.x) && breakInfo.info.found === true, 'the break area has a couch, a vending machine and a water cooler', JSON.stringify(breakInfo.info));
    check(breakInfo.info.floor === 2 && breakInfo.floor === 2 && breakInfo.info.onFloor === true && breakInfo.badge === 'FLOOR 3 · BREAK ROOM & PRINT' && Math.abs(breakInfo.camY - 16.48) < 0.25, 'the break area sits on the Break Room & Print floor', JSON.stringify({ floor: breakInfo.floor, badge: breakInfo.badge, camY: breakInfo.camY }));
    await toolsPage.evaluate(() => { const o = window.__office; o.debugFloor(0); o.debugTeleport(23.4, 23.6, 0, 0); o.step(0.1); });

    // ---------- 4. The proper building: lift, ringing phones, golden eggs ----------
    console.log('\n[4] Multi-floor office: lift, phones and golden eggs');
    const liftStart = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugTeleport(23.4, 23.6, 0, 0);
      o.step(0.1);
      return { prompt: document.getElementById('prompt').textContent, snap: o.lift.snapshot(), floor: o.getState().floor };
    });
    check(liftStart.floor === 0 && /Take the lift to Lobby & Reception/.test(liftStart.prompt), 'standing inside the open lift shows the prompt for the next floor', liftStart.prompt);

    await toolsPage.keyboard.press('e');
    const rideUp = await toolsPage.evaluate(() => {
      const o = window.__office;
      let sawMoving = false;
      let sawRiding = false;
      let maxCamY = 0;
      for (let i = 0; i < 48; i++) {
        o.step(0.25);
        const s = o.getState();
        if (s.lift.phase === 'moving') sawMoving = true;
        if (s.lift.riding) sawRiding = true;
        maxCamY = Math.max(maxCamY, s.camera.y);
        if (s.floor === 1) break;
      }
      o.step(0.5);
      const s = o.getState();
      return { sawMoving, sawRiding, maxCamY, state: s, extras: o.getExtras(), prompt: document.getElementById('prompt').textContent };
    });
    check(rideUp.sawMoving && rideUp.sawRiding, 'E starts the lift and the player rides in the cabin', JSON.stringify({ moving: rideUp.sawMoving, riding: rideUp.sawRiding }));
    check(rideUp.maxCamY > 4, 'the camera rises with the lift cabin', rideUp.maxCamY.toFixed(2));
    check(rideUp.state.floor === 1 && rideUp.state.floorName === 'Lobby & Reception', 'the lift arrives on floor 2, Lobby & Reception', `${rideUp.state.floor} ${rideUp.state.floorName}`);
    check(rideUp.state.lift.currentFloor === 1 && rideUp.state.lift.doorsOpen === true, 'the lift car is on floor 2 with its doors open', JSON.stringify(rideUp.state.lift));
    check(Math.abs(rideUp.state.player.x - 23.4) < 0.05 && Math.abs(rideUp.state.player.z - 21.2) < 0.05, 'the player steps out in front of the lift doors on the new floor', JSON.stringify(rideUp.state.player));
    check(Math.abs(rideUp.state.camera.y - 9.08) < 0.25, 'the camera sits at the lobby floor height', rideUp.state.camera.y.toFixed(2));
    check(rideUp.extras.ui.floorBadge === 'FLOOR 2 · LOBBY & RECEPTION', 'floor badge updates to the lobby', rideUp.extras.ui.floorBadge);
    check(rideUp.extras.audio.roomLevel === 1, 'room tone switches to the lobby bed', JSON.stringify(rideUp.extras.audio));
    const rideKit = rideUp.extras.audio.kit;
    const rideHas = (game, kit) => rideKit.some((c) => c.game === game && c.kit === kit);
    check(rideHas('liftDoor', 'elevatorDoors') && rideHas('liftMove', 'elevatorMotor') && rideHas('liftDing', 'elevatorDing'), 'the lift depart and arrive play the sound kit elevator sounds', JSON.stringify(rideKit.filter((c) => c.game.startsWith('lift'))));

    const prep2 = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.4);
      o.debugTeleport(23.4, 23.6, 0, 0);
      o.step(0.1);
      return { prompt: document.getElementById('prompt').textContent, snap: o.lift.snapshot() };
    });
    check(/Take the lift to Break Room & Print/.test(prep2.prompt) && prep2.snap.doorsOpen === true, 'the lift prompt names Break Room & Print on floor 2', prep2.prompt);
    await toolsPage.keyboard.press('e');
    const rideUp2 = await toolsPage.evaluate(() => {
      const o = window.__office;
      for (let i = 0; i < 48; i++) {
        o.step(0.25);
        if (o.getState().floor === 2) break;
      }
      o.step(0.5);
      return { state: o.getState(), extras: o.getExtras() };
    });
    check(rideUp2.state.floor === 2 && rideUp2.state.floorName === 'Break Room & Print', 'the lift arrives on floor 3, Break Room & Print', `${rideUp2.state.floor} ${rideUp2.state.floorName}`);
    check(Math.abs(rideUp2.state.camera.y - 16.48) < 0.25 && rideUp2.extras.ui.floorBadge === 'FLOOR 3 · BREAK ROOM & PRINT', 'floor 3 camera height and badge are correct', `${rideUp2.state.camera.y} / ${rideUp2.extras.ui.floorBadge}`);

    const prep0 = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.4);
      o.debugTeleport(23.4, 23.6, 0, 0);
      o.step(0.1);
      return { prompt: document.getElementById('prompt').textContent };
    });
    check(/Take the lift to Operations/.test(prep0.prompt), 'the lift wraps around to Operations from the top floor', prep0.prompt);
    await toolsPage.keyboard.press('e');
    const rideDown = await toolsPage.evaluate(() => {
      const o = window.__office;
      for (let i = 0; i < 48; i++) {
        o.step(0.25);
        if (o.getState().floor === 0) break;
      }
      o.step(0.5);
      return { state: o.getState(), extras: o.getExtras() };
    });
    check(rideDown.state.floor === 0 && rideDown.state.floorName === 'Operations' && rideDown.state.lift.currentFloor === 0, 'the lift returns to floor 1, Operations', `${rideDown.state.floor} ${rideDown.state.floorName}`);
    check(Math.abs(rideDown.state.camera.y - 1.68) < 0.25 && rideDown.extras.ui.floorBadge === 'FLOOR 1 · OPERATIONS' && rideDown.extras.audio.roomLevel === 0, 'back on the operations floor: camera height, badge and room tone reset', `${rideDown.state.camera.y} / ${rideDown.extras.ui.floorBadge}`);

    // A phone rings and is answered and hung up with the real E key.
    const phoneRing = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugTeleport(-6.2, 19.8, 0, 0);
      const p = o.phones.states().find((x) => x.index === 0);
      o.phones.ring(0, 1234);
      o.step(0.25);
      o.debugLookAt(p.at.x, p.at.y + 0.13, p.at.z);
      o.step(0.05);
      const s = o.getState().phones.find((x) => x.index === 0);
      return { state: s.state, lcd: s.lcd, prompt: document.getElementById('prompt').textContent, audio: o.getExtras().audio.kit };
    });
    check(phoneRing.state === 'ringing', 'a phone on the operations floor rings', JSON.stringify(phoneRing));
    const ringKit = phoneRing.audio.filter((c) => c.game === 'phoneRing');
    check(ringKit.length > 0 && ringKit[ringKit.length - 1].kit === 'phoneRing', 'a ringing desk phone plays the sound kit bell', JSON.stringify(ringKit));
    check(/Answer/.test(phoneRing.prompt), 'aiming at the ringing phone shows the Answer prompt', phoneRing.prompt);
    await toolsPage.keyboard.press('e');
    const phoneAnswered = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.15);
      const s = o.getState().phones.find((x) => x.index === 0);
      return { state: s.state, lcd: s.lcd, bubbles: [...document.querySelectorAll('#bubbles .speech')].map((el) => el.textContent), prompt: document.getElementById('prompt').textContent, audio: o.getExtras().audio.kit };
    });
    check(phoneAnswered.state === 'active', 'pressing E answers the ringing phone', JSON.stringify(phoneAnswered));
    const answerKit = phoneAnswered.audio.filter((c) => c.game === 'phoneAnswer');
    check(answerKit.length > 0 && answerKit[answerKit.length - 1].kit === 'phonePickup', 'answering the phone plays the sound kit pickup click', JSON.stringify(answerKit));
    check(/Hang up/.test(phoneAnswered.prompt), 'after answering, the prompt offers to hang up', phoneAnswered.prompt);
    check(phoneAnswered.bubbles.length > 0, 'the caller speaks in a speech bubble', phoneAnswered.bubbles.join(' | '));
    await toolsPage.keyboard.press('e');
    const phoneHungUp = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.1);
      return o.getState().phones.find((x) => x.index === 0).state;
    });
    check(phoneHungUp === 'idle', 'pressing E again hangs up the phone', phoneHungUp);

    const phoneFlows = await toolsPage.evaluate(() => {
      const o = window.__office;
      const out = {};
      o.phones.ring(0, 555);
      out.ringing = o.phones.states()[0].state;
      o.phones.answer(0);
      out.answered = o.phones.states()[0].state;
      o.phones.toggleHold(0);
      out.held = o.phones.states()[0].state;
      o.phones.toggleHold(0);
      out.resumed = o.phones.states()[0].state;
      o.phones.transfer(0);
      out.transferred = o.phones.states()[0].state;
      o.step(2.5);
      out.afterTransfer = o.phones.states()[0].state;
      o.phones.hangUp(0);
      out.hungUp = o.phones.states()[0].state;
      return out;
    });
    check(phoneFlows.ringing === 'ringing' && phoneFlows.answered === 'active' && phoneFlows.held === 'held' && phoneFlows.resumed === 'active' && phoneFlows.transferred === 'held' && phoneFlows.afterTransfer === 'active' && phoneFlows.hungUp === 'idle', 'phone hold, resume, transfer and hang-up all work', JSON.stringify(phoneFlows));

    // A golden egg is collected with the real E key.
    const eggAim = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.debugTeleport(0, 23.8, 0, 0);
      o.debugLookAt(0, 1.3, 25.7);
      o.step(0.05);
      return { prompt: document.getElementById('prompt').textContent, before: o.getState().eggs };
    });
    check(/Collect golden egg \(1\/18\)/.test(eggAim.prompt) && eggAim.before.total === 18, 'aiming at a golden egg shows the Collect prompt', eggAim.prompt);
    await toolsPage.keyboard.press('e');
    const eggTaken = await toolsPage.evaluate(() => {
      const o = window.__office;
      o.step(0.1);
      const list = o.eggs.list();
      return {
        eggs: o.getState().eggs,
        badge: document.getElementById('eggBadge').textContent,
        toast: document.getElementById('toast').textContent,
        collected: list.filter((e) => e.found).map((e) => e.id)
      };
    });
    check(eggTaken.eggs.found === 1 && eggTaken.eggs.total === 18 && eggTaken.collected.length === 1, 'pressing E collects one of the 18 golden eggs', JSON.stringify(eggTaken));
    check(eggTaken.badge === 'EGG 1/18' && /Golden egg 1\/18/.test(eggTaken.toast), 'the egg counter and toast update when an egg is collected', `${eggTaken.badge} / ${eggTaken.toast}`);

    check(errorsTools.length === 0, 'controls, tools, lift and phone page has no uncaught errors', errorsTools.join(' | '));
    await toolsPage.close();

    // ---------- 5. Bridge: waiting -> live (3 sites) -> note -> result -> lost -> demo ----------
    console.log('\n[5] Bridge: waiting -> live (3 sites) -> note -> result -> lost -> demo fallback');
    bridgeProc = startProcess('bridge.mjs', { BRIDGE_PORT: String(bridgePort), BRIDGE_HOST: '127.0.0.1' });
    await waitForHttp(`${bridgeUrl}/health`, 'the bridge');

    const emptyStatus = await (await fetch(`${bridgeUrl}/`)).text();
    check(/<html/i.test(emptyStatus) && /Freebuff/.test(emptyStatus) && /Claude/.test(emptyStatus) && /ChatGPT/.test(emptyStatus), 'bridge status page is HTML and lists the three sites');
    check((emptyStatus.match(/data-connected="0"/g) || []).length === 3, 'status page shows all three sites as not connected before any report');

    const errorsLive = [];
    const livePage = await openGame(context, pageUrl, errorsLive);
    await waitFor(() => livePage.evaluate(() => window.__office.getState().badgeMode === 'demo-wait'), 'demo-wait badge with an empty bridge', 10000);
    check((await livePage.locator('#modeBadge').textContent()).includes('WAITING FOR USERSCRIPT'), 'a bridge with no reports is labelled waiting for the userscript');

    for (const report of REPORTS) {
      const res = await fetch(`${bridgeUrl}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report)
      });
      check(res.ok, `bridge accepts /ingest from ${report.site}`, `HTTP ${res.status}`);
    }

    const stateRes = await (await fetch(`${bridgeUrl}/state`)).json();
    check(stateRes.ok === true && stateRes.projects.length === 4, '/state returns the four projects from the three sites', JSON.stringify(stateRes.projects && stateRes.projects.map((p) => p.name)));
    check(stateRes.projects.map((p) => p.site).sort().join(',') === 'chatgpt,claude,freebuff,freebuff', '/state keeps each project with its source site', stateRes.projects.map((p) => p.site).join(','));

    await waitFor(() => livePage.evaluate(() => window.__office.getState().badgeMode === 'live'), 'live mode', 10000);

    const live = await livePage.evaluate(() => window.__office.getState());
    check(live.demo === false, 'live mode is not demo data');
    check(live.workers === 7, 'live office has one worker per real chat from all three sites', String(live.workers));
    check(live.projects.length === 4, 'each reported project becomes a department', String(live.projects.length));
    check(live.projects.map((p) => p.name).join('|') === 'AI Slaves 3D World|Website Redesign|Claude Research|ChatGPT Plans', 'department names come from the reported projects', live.projects.map((p) => p.name).join('|'));
    check(live.projects.map((p) => p.site).join('|') === 'freebuff|freebuff|claude|chatgpt', 'departments are grouped under their real site', live.projects.map((p) => p.site).join('|'));
    for (const [title, status] of EXPECTED_LIVE) {
      check(live.workerList.some((w) => w.title === title && w.status === status), `real chat "${title}" appears with status ${status}`, JSON.stringify(live.workerList.find((w) => w.title === title)));
    }
    const demoOnlyTitles = ['Build the 3D office game', 'Make the ragdolls wobble', 'Meal plan for one tired man'];
    check(!live.workerList.some((w) => demoOnlyTitles.includes(w.title)), 'no demo worker names are left in the live office');
    check((await livePage.locator('#modeBadge').textContent()) === 'LIVE OFFICE', 'badge says LIVE OFFICE');
    const liveNote = await livePage.locator('#overlayNote').textContent();
    check(/LIVE OFFICE: 7 workers in 4 departments/.test(liveNote), 'start overlay describes the live office', liveNote);
    const liveStats = await livePage.locator('#stats').textContent();
    check(/7 workers/.test(liveStats) && /4 departments/.test(liveStats), 'HUD updates to live worker and department counts', liveStats);
    check(live.source === 'bridge', 'bridge office reports the PC bridge as its source', live.source);
    const bridgeSourceLine = await livePage.locator('#sourceLine').textContent();
    check(bridgeSourceLine === 'This PC bridge, 7 workers in 4 departments', 'the source line names the PC bridge', bridgeSourceLine);

    const connectedStatus = await (await fetch(`${bridgeUrl}/`)).text();
    check((connectedStatus.match(/data-connected="1"/g) || []).length === 3, 'status page shows all three sites connected after ingest');
    check(/Connected/.test(connectedStatus) && /7 chats/.test(connectedStatus), 'status page shows connected text and the live chat count');

    const bridgeHealth = await (await fetch(`${bridgeUrl}/health`)).json();
    check(Array.isArray(bridgeHealth.sites) && bridgeHealth.sites.length === 3 && bridgeHealth.sites.every((s) => s.connected), '/health reports the three sites connected', JSON.stringify(bridgeHealth.sites));
    check(bridgeHealth.sites.find((s) => s.site === 'claude').chats === 2 && bridgeHealth.sites.find((s) => s.site === 'chatgpt').chats === 2, '/health counts chats per site', JSON.stringify(bridgeHealth.sites.map((s) => [s.site, s.chats])));

    const claudeWorker = live.workerList.find((w) => w.title === 'Summarise the robot paper');
    const claudeOpened = await livePage.evaluate((workerId) => window.__office.openDesk(workerId), claudeWorker.id);
    check(claudeOpened.ok === true, 'desk panel opens for a Claude worker');
    check((await livePage.locator('#panelSite').textContent()) === 'Claude / Claude Research', 'Claude desk panel shows the site and project');
    check((await livePage.locator('#panelStatus').textContent()) === 'IDLE', 'Claude idle chat shows IDLE on the desk panel');
    await livePage.locator('#panelClose').click();
    await sleep(120);

    const freebuffState = stateRes.projects.find((p) => p.name === 'AI Slaves 3D World');
    const targetChat = freebuffState.chats.find((c) => c.title === 'Make the office live');
    const liveWorker = live.workerList.find((w) => w.title === 'Make the office live' && w.status === 'working' && w.state === 'desk');
    check(Boolean(liveWorker), 'the working live chat has a worker at a desk');
    const opened = await livePage.evaluate((workerId) => window.__office.openDesk(workerId), liveWorker.id);
    check(opened.ok === true && opened.panelOpen === true, 'desk panel opens for the live worker');
    check((await livePage.locator('#panelTitle').textContent()) === 'Make the office live', 'desk panel shows the CRT chat title');
    check((await livePage.locator('#panelMessage').textContent()) === 'Wiring the bridge now.', 'desk panel shows the last message');
    check((await livePage.locator('#panelSite').textContent()) === 'Freebuff / AI Slaves 3D World', 'desk panel shows site and project');

    const noteText = 'Ship the thing and stop polishing the ragdoll.';
    await livePage.locator('#noteInput').fill(noteText);
    await livePage.locator('#sendNoteBtn').click();
    await waitFor(async () => (await livePage.locator('#noteFeedback').textContent()).includes('Note queued'), 'the "Note queued" message', 5000);

    const notesRes = await (await fetch(`${bridgeUrl}/notes?site=freebuff&chatId=${encodeURIComponent(targetChat.id)}`)).json();
    const entry = (notesRes.notes || []).find((n) => n.text === noteText);
    check(Boolean(entry), 'the note typed at the desk reaches /notes');
    check(entry.chatId === targetChat.id && entry.chatTitle === 'Make the office live' && entry.projectName === 'AI Slaves 3D World' && entry.site === 'freebuff', 'the queued note targets the right chat, project and site', JSON.stringify({ id: entry.chatId, title: entry.chatTitle, project: entry.projectName, site: entry.site }));
    check(entry.status === 'pending', 'the queued note starts as pending', entry.status);

    const chatNotes = await (await fetch(`${bridgeUrl}/notes?chatId=${encodeURIComponent(targetChat.id)}`)).json();
    check(chatNotes.notes.length === 1 && chatNotes.notes[0].id === entry.id, '/notes can be filtered by chat');
    const claudeChat = stateRes.projects.find((p) => p.name === 'Claude Research').chats[0];
    const claudeNotes = await (await fetch(`${bridgeUrl}/notes?site=claude&chatId=${encodeURIComponent(claudeChat.id)}`)).json();
    check(claudeNotes.notes.length === 0, '/notes for a different chat does not include the note');

    const healthAfterNote = await (await fetch(`${bridgeUrl}/health`)).json();
    check(healthAfterNote.pendingNotes === 1, 'bridge health counts the pending note', String(healthAfterNote.pendingNotes));

    const failedResult = await (await fetch(`${bridgeUrl}/note-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: entry.id, status: 'failed', error: 'Message box has a draft.' })
    })).json();
    check(failedResult.ok && failedResult.note.status === 'pending' && failedResult.note.attempts === 1 && /draft/.test(failedResult.note.lastError), '/note-result failed keeps the note pending with the error', JSON.stringify(failedResult.note));

    const sentResult = await (await fetch(`${bridgeUrl}/note-result`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: entry.id, status: 'sent' })
    })).json();
    check(sentResult.ok && sentResult.note.status === 'sent', '/note-result sent marks the note as delivered', JSON.stringify(sentResult.note));
    const notesAfterSent = await (await fetch(`${bridgeUrl}/notes?site=freebuff`)).json();
    check(!notesAfterSent.notes.some((n) => n.id === entry.id), 'a delivered note leaves the pending /notes list');
    const healthAfterSent = await (await fetch(`${bridgeUrl}/health`)).json();
    check(healthAfterSent.pendingNotes === 0 && healthAfterSent.notesSent === 1, 'bridge health counts the sent note', JSON.stringify({ pending: healthAfterSent.pendingNotes, sent: healthAfterSent.notesSent }));

    // Meeting room: each of the five buttons posts its label to the target worker's chat, like the note box.
    await livePage.evaluate(() => {
      const o = window.__office;
      // The desk panel from the note check is still open: close it, then play in drag-look mode.
      const closeBtn = document.getElementById('panelClose');
      if (closeBtn) closeBtn.click();
      o.debugFallback();
      o.debugFloor(1);
      o.debugTeleport(-16.8, 20.1, 0, 0);
      o.step(0.1);
    });
    const liveMeetingInfo = await livePage.evaluate(() => window.__office.meeting.info());
    check(liveMeetingInfo.target && liveMeetingInfo.target.chatId === targetChat.id, 'the desk worker last opened is the meeting room message target', JSON.stringify(liveMeetingInfo.target));
    const liveMeetingTargets = await livePage.evaluate(() => window.__office.meeting.targets());
    const meetingPosted = [];
    for (const t of liveMeetingTargets) {
      await livePage.evaluate((p) => { const o = window.__office; o.debugLookAt(p[0], p[1], p[2]); o.step(0.05); }, t.point);
      const prompt = await livePage.locator('#prompt').textContent();
      await livePage.keyboard.press('e');
      let ok = false;
      try {
        await waitFor(async () => {
          const res = await (await fetch(`${bridgeUrl}/notes?site=freebuff&chatId=${encodeURIComponent(targetChat.id)}`)).json();
          return (res.notes || []).some((n) => n.text === t.label && n.chatId === targetChat.id);
        }, `the meeting message "${t.label}" to reach /notes`, 5000);
        ok = true;
      } catch { ok = false; }
      meetingPosted.push({ label: t.label, prompt, ok });
    }
    for (const m of meetingPosted) {
      check(m.ok === true, `the ${m.label} button posts "${m.label}" to the target worker's chat`, JSON.stringify(m));
      check(m.prompt.includes(m.label), `the ${m.label} button shows its own label in the press prompt`, m.prompt);
    }
    const promptLabels = meetingPosted.map((m) => m.prompt.replace(/^E/, '').replace(/^\s*Press:\s*/, '').trim()).join('|');
    check(promptLabels === 'Progress|Blockers|Code review|Challenge|Praise', 'the five press prompts name all five buttons', promptLabels);
    // The note can reach the bridge just before the browser's POST promise settles, so wait for the screen state.
    const liveMeetingAfter = await waitFor(() => livePage.evaluate(() => {
      window.__office.step(0.2);
      const m = window.__office.getState().meeting;
      return m.last && m.last.text === 'Praise' ? { last: m.last, screen: m.target } : null;
    }), 'the meeting screen to remember the last press', 4000);
    check(liveMeetingAfter.last && liveMeetingAfter.last.text === 'Praise' && liveMeetingAfter.last.workerId === liveWorker.id, 'the meeting screen remembers the last message and the worker', JSON.stringify(liveMeetingAfter.last));
    const meetingNotesAfter = await (await fetch(`${bridgeUrl}/notes?site=freebuff&chatId=${encodeURIComponent(targetChat.id)}`)).json();
    const meetingTexts = (meetingNotesAfter.notes || []).filter((n) => n.chatId === targetChat.id).map((n) => n.text).sort().join('|');
    check(meetingTexts === 'Blockers|Challenge|Code review|Praise|Progress', 'all five meeting messages are queued for the same worker chat', meetingTexts);

    await stopProcess(bridgeProc);
    bridgeProc = null;
    await waitFor(() => livePage.evaluate(() => window.__office.getState().badgeMode === 'lost'), 'the bridge-lost badge', 12000);
    check((await livePage.locator('#modeBadge').textContent()).includes('BRIDGE LOST'), 'badge says the bridge was lost');
    const lostNote = await livePage.locator('#overlayNote').textContent();
    check(/Bridge stopped answering/i.test(lostNote), 'overlay note explains that the bridge stopped', lostNote);
    const lostSourceLine = await livePage.locator('#sourceLine').textContent();
    check(lostSourceLine === 'This PC bridge, lost - showing the last live office', 'the source line says the PC bridge was lost', lostSourceLine);

    await livePage.reload({ waitUntil: 'domcontentloaded' });
    await livePage.waitForFunction(() => window.__office && window.__office.ready === true, null, { timeout: 30000 });
    await waitFor(() => livePage.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo mode after reload with the bridge off', 8000);
    check((await livePage.locator('#modeBadge').textContent()) === 'DEMO OFFICE', 'reloading with the bridge off shows the clearly labelled demo office');
    check((await livePage.locator('#sourceLine').textContent()) === 'Demo data, no live feed or bridge', 'the reloaded fallback page names demo data as its source');
    check(errorsLive.length === 0, 'bridge page has no uncaught errors', errorsLive.join(' | '));
    await livePage.close();

    // ---------- 6. Touch play on a phone viewport ----------
    console.log('\n[6] Touch controls on a phone viewport (390x844 portrait, 844x390 landscape)');
    const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const errorsTouch = [];
    const phonePage = await openGame(phoneContext, pageUrl, errorsTouch);
    const cdp = await phoneContext.newCDPSession(phonePage);
    const touchDrag = async (x1, y1, x2, y2, steps = 8) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] });
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / steps, y: y1 + ((y2 - y1) * i) / steps }] });
        await sleep(12);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const tapEl = async (sel) => {
      const b = await phonePage.locator(sel).boundingBox();
      await phonePage.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };

    check(await phonePage.evaluate(() => document.body.classList.contains('touch') && window.__office.getState().touch === true), 'phone viewport enables touch mode');
    check(await phonePage.locator('#touchStick').isVisible() && await phonePage.locator('#touchUse').isVisible() && await phonePage.locator('#touchAct').isVisible(), 'touch stick, USE and ACT controls are visible on the phone');

    await tapEl('#startBtn');
    await waitFor(() => phonePage.evaluate(() => window.__office.getState().playing === true), 'touch play mode after CLOCK IN', 4000);
    const touchStart = await phonePage.evaluate(() => ({ overlayHidden: document.getElementById('overlay').classList.contains('hidden'), fallbackVisible: !document.getElementById('fallbackBtn').classList.contains('hidden'), state: window.__office.getState() }));
    check(touchStart.overlayHidden && touchStart.state.playing && touchStart.state.fallback && !touchStart.fallbackVisible, 'tapping CLOCK IN starts play on touch without mouse capture', JSON.stringify(touchStart));

    await phonePage.evaluate(() => { const o = window.__office; o.debugTeleport(0, 22, 0, 0); o.step(0.05); });
    const stickBox = await phonePage.locator('#touchStick').boundingBox();
    const stickCx = stickBox.x + stickBox.width / 2;
    const stickCy = stickBox.y + stickBox.height / 2;
    const pStart = await phonePage.evaluate(() => window.__office.getState().player);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: stickCx, y: stickCy }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: stickCx, y: stickBox.y + 8 }] });
    await phonePage.evaluate(() => window.__office.step(0.5));
    const pMoved = await phonePage.evaluate(() => window.__office.getState().player);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await waitFor(() => phonePage.evaluate(() => document.getElementById('touchKnob').style.transform === ''), 'the touch stick to reset', 2000);
    const pStop0 = await phonePage.evaluate(() => window.__office.getState().player);
    await phonePage.evaluate(() => window.__office.step(0.3));
    const pStop = await phonePage.evaluate(() => window.__office.getState().player);
    check(pStart.z - pMoved.z > 1.5, 'dragging the touch stick up walks forward', `z ${pStart.z} -> ${pMoved.z.toFixed(2)}`);
    check(Math.abs(pStop.z - pStop0.z) < 0.05, 'releasing the touch stick stops walking', `z ${pStop0.z.toFixed(2)} -> ${pStop.z.toFixed(2)}`);

    const pLook0 = await phonePage.evaluate(() => window.__office.getState().player);
    await touchDrag(195, 380, 305, 380, 8);
    const pLook1 = await phonePage.evaluate(() => window.__office.getState().player);
    check(Math.abs(pLook1.yaw - pLook0.yaw) > 0.2, 'dragging on the canvas turns the camera', `yaw ${pLook0.yaw.toFixed(2)} -> ${pLook1.yaw.toFixed(2)}`);
    await touchDrag(195, 380, 195, 460, 8);
    const pLook2 = await phonePage.evaluate(() => window.__office.getState().player);
    check(Math.abs(pLook2.pitch - pLook1.pitch) > 0.1, 'dragging on the canvas tilts the camera', `pitch ${pLook1.pitch.toFixed(2)} -> ${pLook2.pitch.toFixed(2)}`);

    await tapEl('.slot[data-tool="stamp"]');
    check(await phonePage.evaluate(() => window.__office.getState().selectedTool) === 'stamp', 'tapping a hotbar slot picks that tool on touch');
    await tapEl('.slot[data-tool="whip"]');

    const touchSpawn = await phonePage.evaluate(() => window.__office.spawnWorker({ title: 'Touch Test Worker', status: 'working', lastMessage: 'Touch me.' }));
    check(touchSpawn.ok === true, 'a test worker gets a desk on the phone page', JSON.stringify(touchSpawn));
    await phonePage.evaluate((workerId) => {
      const o = window.__office;
      const w = o.getWorkerPositions().find((x) => x.id === workerId);
      o.debugTeleport(w.torso[0], w.torso[2] + 2.6, 0, 0);
      o.debugLookAt(w.torso[0], w.torso[1], w.torso[2]);
      o.step(0.05);
    }, touchSpawn.id);
    await tapEl('#touchUse');
    const touched = await phonePage.evaluate((workerId) => {
      const o = window.__office;
      o.step(0.3);
      return o.getWorkerPositions().find((x) => x.id === workerId);
    }, touchSpawn.id);
    check(touched.state === 'ragdoll', 'tapping USE hits the worker with the selected tool', touched.state);

    const liftPrep = await phonePage.evaluate(() => {
      const o = window.__office;
      o.step(0.4);
      o.debugTeleport(23.4, 23.6, 0, 0);
      o.step(0.1);
      return { prompt: document.getElementById('prompt').textContent, floor: o.getState().floor };
    });
    check(liftPrep.floor === 0 && /Take the lift to Lobby & Reception/.test(liftPrep.prompt), 'touch player standing in the lift sees the next-floor prompt', liftPrep.prompt);
    check(/ACT/.test(liftPrep.prompt), 'the prompt shows the ACT touch button instead of the E key', liftPrep.prompt);
    await tapEl('#touchAct');
    const touchRide = await phonePage.evaluate(() => {
      const o = window.__office;
      for (let i = 0; i < 48; i++) {
        o.step(0.25);
        if (o.getState().floor === 1) break;
      }
      o.step(0.5);
      return o.getState();
    });
    check(touchRide.floor === 1 && touchRide.floorName === 'Lobby & Reception', 'tapping ACT takes the lift to Lobby & Reception', `${touchRide.floor} ${touchRide.floorName}`);

    const phonePrep = await phonePage.evaluate(() => {
      const o = window.__office;
      o.debugFloor(0);
      o.step(0.2);
      o.debugTeleport(-6.2, 19.8, 0, 0);
      const p = o.phones.states().find((x) => x.index === 0);
      o.phones.ring(0, 1234);
      o.step(0.25);
      o.debugLookAt(p.at.x, p.at.y + 0.13, p.at.z);
      o.step(0.05);
      return { state: o.getState().phones.find((x) => x.index === 0).state, prompt: document.getElementById('prompt').textContent };
    });
    check(phonePrep.state === 'ringing' && /Answer/.test(phonePrep.prompt), 'aiming at a ringing phone shows the Answer prompt on touch', phonePrep.prompt);
    await tapEl('#touchAct');
    const phoneTouchAnswer = await phonePage.evaluate(() => {
      const o = window.__office;
      o.step(0.15);
      return { state: o.getState().phones.find((x) => x.index === 0).state, prompt: document.getElementById('prompt').textContent };
    });
    check(phoneTouchAnswer.state === 'active', 'tapping ACT answers the ringing phone', JSON.stringify(phoneTouchAnswer));
    await tapEl('#touchAct');
    const phoneTouchEnd = await phonePage.evaluate(() => {
      const o = window.__office;
      o.step(0.1);
      return o.getState().phones.find((x) => x.index === 0).state;
    });
    check(phoneTouchEnd === 'idle', 'tapping ACT again hangs up the phone', phoneTouchEnd);

    await phonePage.setViewportSize({ width: 844, height: 390 });
    await sleep(250);
    const land = await phonePage.evaluate(() => {
      const b = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      return { w: innerWidth, h: innerHeight, stick: b('touchStick'), act: b('touchAct'), use: b('touchUse'), hotbar: b('hotbar'), display: getComputedStyle(document.getElementById('touchControls')).display };
    });
    const hits = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    const inView = (r) => r.l >= 0 && r.t >= 0 && r.r <= land.w && r.b <= land.h;
    check(land.display !== 'none' && inView(land.stick) && inView(land.act) && inView(land.use), 'landscape phone keeps the touch controls on screen', JSON.stringify(land));
    check(!hits(land.stick, land.hotbar) && !hits(land.act, land.hotbar) && !hits(land.use, land.hotbar), 'landscape touch controls do not cover the hotbar', JSON.stringify({ stick: land.stick, act: land.act, hotbar: land.hotbar }));
    const l0 = await phonePage.evaluate(() => window.__office.getState().player);
    await touchDrag(422, 180, 522, 180, 8);
    const l1 = await phonePage.evaluate(() => window.__office.getState().player);
    check(Math.abs(l1.yaw - l0.yaw) > 0.2, 'canvas drag still turns the camera in landscape', `yaw ${l0.yaw.toFixed(2)} -> ${l1.yaw.toFixed(2)}`);
    await tapEl('.slot[data-tool="spray"]');
    check(await phonePage.evaluate(() => window.__office.getState().selectedTool) === 'spray', 'hotbar slots still work by tap in landscape');

    check(errorsTouch.length === 0, 'phone page has no uncaught errors', errorsTouch.join(' | '));
    await phonePage.close();
    await phoneContext.close();

    // ---------- 7. Userscript: parses, starts, and has one ADAPTERS object ----------
    console.log('\n[7] Userscript parses and uses the ADAPTERS object');
    const userscriptSource = await readFile(path.join(ROOT, 'userscript', 'buffy-office-bridge.user.js'), 'utf8');
    let userScript = null;
    let parseError = null;
    try {
      userScript = new vm.Script(userscriptSource, { filename: 'buffy-office-bridge.user.js' });
    } catch (err) {
      parseError = err;
    }
    check(Boolean(userScript) && !parseError, 'the userscript parses as JavaScript', parseError && parseError.message);
    for (const match of ['https://freebuff.com/*', 'https://claude.ai/*', 'https://chatgpt.com/*']) {
      check(userscriptSource.includes(`// @match        ${match}`), `the userscript @match includes ${match}`);
    }
    const adapterStart = userscriptSource.indexOf('const ADAPTERS = {');
    const iifeStart = userscriptSource.indexOf('(function () {');
    check(adapterStart > 0 && adapterStart < iifeStart && adapterStart < 2500, 'one ADAPTERS object sits at the top of the userscript');
    const adapterBlock = userscriptSource.slice(adapterStart, iifeStart);
    check(['freebuff: {', 'claude: {', 'chatgpt: {'].every((key) => adapterBlock.includes(key)), 'ADAPTERS holds one entry per site');
    check((adapterBlock.match(/rootSelectors:/g) || []).length === 3 && (adapterBlock.match(/workingSelectors:/g) || []).length === 3 && (adapterBlock.match(/composerSelectors:/g) || []).length === 3 && (adapterBlock.match(/chatHref:/g) || []).length === 3, 'ADAPTERS holds the sidebar, status, chat-link and composer selectors for each site');
    check(userscriptSource.includes("const BRIDGE = 'http://localhost:7777';") && userscriptSource.includes("'/ingest'") && userscriptSource.includes('/notes?site=') && userscriptSource.includes("'/note-result'"), 'the userscript talks to the bridge on port 7777 through /ingest, /notes and /note-result');

    function stubElement() {
      return {
        style: {}, children: [], textContent: '', className: '', id: '',
        setAttribute() {}, append(...items) { this.children.push(...items); }, appendChild(child) { this.children.push(child); return child; },
        attachShadow() { return stubElement(); }
      };
    }
    const sandbox = {
      location: { hostname: 'claude.ai', href: 'https://claude.ai/chat/kl1', origin: 'https://claude.ai', pathname: '/chat/kl1' },
      document: { title: 'Claude', createElement: () => stubElement(), querySelectorAll: () => [], body: stubElement(), documentElement: stubElement() },
      window: { addEventListener() {} },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      setTimeout: () => 0,
      setInterval: () => 0,
      fetch: () => Promise.reject(new Error('bridge is off')),
      console: { info() {}, log() {}, warn() {} },
      URL
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    let started = false;
    let startError = null;
    try {
      userScript.runInContext(sandbox, { timeout: 2000 });
      started = true;
    } catch (err) {
      startError = err;
    }
    check(started, 'the userscript starts without throwing on a stubbed claude.ai page', startError && startError.message);
    check(Boolean(sandbox.__buffyOfficeBridge) && sandbox.__buffyOfficeBridge.config.key === 'claude', 'the userscript picks the claude adapter from ADAPTERS at start');
    check(typeof sandbox.__buffyOfficeBridge.scrape === 'function' && typeof sandbox.__buffyOfficeBridge.reportNow === 'function' && typeof sandbox.__buffyOfficeBridge.checkOutbox === 'function', 'the userscript exposes its debug helpers');

    // ---------- 8. Live Freebuff feed from live/freebuff.json ----------
    console.log('\n[8] Live Freebuff feed: real chats, age line, empty and missing fallbacks');
    const liveFeed = JSON.parse(await readFile(path.join(ROOT, 'live', 'freebuff.json'), 'utf8'));
    const expectedChats = [];
    for (const project of liveFeed.projects) {
      for (const chat of project.chats) expectedChats.push({ project: project.name, id: chat.id, title: chat.title, status: chat.status });
    }
    const normalProjects = liveFeed.projects.filter((p) => p.local !== true);
    const localChats = liveFeed.projects.filter((p) => p.local === true).reduce((n, p) => n + p.chats.length, 0);
    check(expectedChats.length === 22, 'live/freebuff.json holds 22 real chats', String(expectedChats.length));
    check(liveFeed.projects.length === 11, 'live/freebuff.json groups them into 11 projects', String(liveFeed.projects.length));

    // The real file, fetched from the local game server with no interception.
    const feedContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const errorsFeed = [];
    // The repo file is old; keep the same real 21 chats with a fresh updatedAt so the
    // 60-minute freshness rule still uses live/freebuff.json first.
    await feedContext.route('**/live/freebuff.json*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...liveFeed, updatedAt: new Date().toISOString() })
    }));
    const feedPage = await openGame(feedContext, pageUrl, errorsFeed);
    await waitFor(() => feedPage.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'the Freebuff live feed to load', 12000);
    const feedState = await feedPage.evaluate(() => window.__office.getState());
    check(feedState.source === 'feed' && feedState.demo === false, 'the office reports the live feed as its source', JSON.stringify({ source: feedState.source, demo: feedState.demo }));
    check(feedState.workers === expectedChats.length, `all ${expectedChats.length} real chats from live/freebuff.json sit at desks`, String(feedState.workers));
    check(feedState.projects.length === normalProjects.length, `the ${normalProjects.length} non-local projects become departments`, String(feedState.projects.length));
    check(feedState.hiddenDepts === 0 && feedState.overflowTotal === 0, 'no live project or chat is pushed out of the office', JSON.stringify({ hiddenDepts: feedState.hiddenDepts, overflowTotal: feedState.overflowTotal }));
    check(feedState.projects.map((p) => p.name).join('|') === normalProjects.map((p) => p.name).join('|'), 'departments use the real non-local project names in file order', feedState.projects.map((p) => p.name).join('|'));
    for (const project of normalProjects) {
      const got = feedState.projects.find((p) => p.name === project.name);
      check(Boolean(got) && got.chats === project.chats.length && got.site === 'freebuff', `project "${project.name}" has its ${project.chats.length} chat(s) at desks`, JSON.stringify(got));
    }
    const basementInfo = await feedPage.evaluate(() => window.__office.basement());
    check(basementInfo.count === localChats && basementInfo.localChats === localChats, `the ${localChats} local chats sit in the basement`, JSON.stringify({ count: basementInfo.count, localChats: basementInfo.localChats }));
    for (const chat of expectedChats) {
      const got = feedState.workerList.find((w) => w.title === chat.title);
      check(Boolean(got) && got.status === chat.status, `real chat "${chat.title}" shows status ${chat.status}`, JSON.stringify(got));
      if (got) check(got.id.includes(chat.project) && got.id.endsWith(`::${chat.id}`), `chat "${chat.title}" is grouped under project "${chat.project}"`, got.id);
    }
    check(!feedState.workerList.some((w) => w.title === 'Build the 3D office game' || w.title === 'Meal plan for one tired man'), 'no demo workers appear while the live feed is on');
    check((await feedPage.locator('#modeBadge').textContent()) === 'FREEBUFF LIVE', 'badge says FREEBUFF LIVE');
    const feedLine = await feedPage.locator('#sourceLine').textContent();
    check(/^Freebuff live, updated (just now|\d+ (s|min|h) ago)$/.test(feedLine), 'the source line says Freebuff live and shows the age', feedLine);
    const feedStats = await feedPage.locator('#stats').textContent();
    check(new RegExp(`${expectedChats.length} workers`).test(feedStats) && new RegExp(`${normalProjects.length} departments`).test(feedStats) && new RegExp(`${localChats} in basement`).test(feedStats), `the HUD counts ${expectedChats.length} workers in ${normalProjects.length} departments and ${localChats} in the basement`, feedStats);
    const feedOverlay = await feedPage.locator('#overlayNote').textContent();
    check(new RegExp(`FREEBUFF LIVE: ${expectedChats.length} workers in ${normalProjects.length} departments`).test(feedOverlay) && /Freebuff live feed/.test(feedOverlay), 'the start overlay names the live feed', feedOverlay);
    check(feedState.feedRefreshMs === 30000, 'the live feed is set to refresh every 30 seconds', String(feedState.feedRefreshMs));

    // The live departments sit in the rooms of the three-floor office, not on one huge board grid.
    const roomFloors = feedState.rooms.map((r) => r.floor).sort().join(',');
    check(feedState.rooms.length === normalProjects.length && roomFloors === '0,0,0,1' && new Set(feedState.rooms.map((r) => r.room)).size === normalProjects.length, `the ${normalProjects.length} live departments use rooms on the lower floors`, roomFloors);
    check(feedState.workerFloors.reduce((a, b) => a + b, 0) + feedState.basementWorkers === feedState.workers && feedState.workerFloors.join(',') === '13,1,0' && feedState.basementWorkers === localChats, 'live workers sit at desks on the Operations and Lobby floors, with local chats in the basement', JSON.stringify({ floors: feedState.workerFloors, basement: feedState.basementWorkers }));
    const upperFloors = await feedPage.evaluate(() => {
      const o = window.__office;
      const s = o.getState();
      const pos = o.getWorkerPositions();
      const w1 = s.workerList.find((w) => w.floor === 1);
      const w2 = s.workerList.find((w) => w.floor === 2);
      return {
        floor: s.floor,
        floorBadge: document.getElementById('floorBadge').textContent,
        y1: w1 ? pos.find((w) => w.id === w1.id).torso[1] : null,
        y2: w2 ? pos.find((w) => w.id === w2.id).torso[1] : null,
        atDesks: s.workerList.filter((w) => w.state === 'desk').length
      };
    });
    check(upperFloors.floor === 0 && upperFloors.floorBadge === 'FLOOR 1 · OPERATIONS', 'the player starts on the Operations floor, looking at the office', `${upperFloors.floor} ${upperFloors.floorBadge}`);
    check(upperFloors.y1 !== null && Math.abs(upperFloors.y1 - 8.4) < 0.05 && (upperFloors.y2 === null || Math.abs(upperFloors.y2 - 15.8) < 0.05), 'upper-floor workers stand at their own floor height', JSON.stringify({ y1: upperFloors.y1, y2: upperFloors.y2 }));
    check(upperFloors.atDesks === feedState.workers, `all ${feedState.workers} live workers are at desks in the office`, String(upperFloors.atDesks));
    const signExtras = await feedPage.evaluate(() => {
      const office = window.__office.getExtras().office;
      const signs = window.__office.getDeskSigns();
      return { office, signs };
    });
    check(signExtras.office.roomScreens === normalProjects.length && signExtras.office.glassWalls >= normalProjects.length * 3, `all ${normalProjects.length} project rooms have glass walls and a big wall screen`, JSON.stringify(signExtras.office));
    check(signExtras.signs.length === feedState.workers && signExtras.signs.every((s) => typeof s.name === 'string' && s.name.trim().length > 2 && typeof s.job === 'string' && s.job.trim().length > 2), 'every desk has a sign with a worker name and job', JSON.stringify(signExtras.signs.slice(0, 2)));
    check(new Set(signExtras.signs.map((s) => s.name)).size === feedState.workers, 'each live worker gets its own name', String(new Set(signExtras.signs.map((s) => s.name)).size));
    const feedDomText = await feedPage.evaluate(() => document.body.textContent || '');
    const listedTitles = expectedChats.map((c) => c.title).filter((t) => feedDomText.includes(t));
    check(listedTitles.length === 0, 'the page shows no flat list of chat titles, only the 3D office', listedTitles.join(' | '));

    const realWorker = feedState.workerList.find((w) => w.title === 'AI slave office game');
    const realOpened = await feedPage.evaluate((workerId) => window.__office.openDesk(workerId), realWorker.id);
    check(realOpened.ok === true, 'desk panel opens for a live feed worker');
    check((await feedPage.locator('#panelTitle').textContent()) === 'AI slave office game', 'desk panel shows the real chat title');
    check((await feedPage.locator('#panelSite').textContent()) === 'Freebuff / AI slaves 3d world', 'desk panel shows the Freebuff site and real project name');
    check((await feedPage.locator('#panelStatus').textContent()) === 'DONE', 'desk panel shows the real chat status', await feedPage.locator('#panelStatus').textContent());
    const reportCard = await feedPage.evaluate(() => {
      const c = document.getElementById('reportShot');
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let painted = 0;
      for (let i = 3; i < data.length; i += 40) if (data[i] > 0) painted++;
      return {
        worker: document.getElementById('reportWorker').textContent,
        file: document.getElementById('reportFile').textContent,
        date: document.getElementById('reportDate').textContent,
        status: document.getElementById('reportStatus').textContent,
        count: document.getElementById('reportCount').textContent,
        summary: document.getElementById('reportSummary').textContent,
        painted,
        canvasW: c.width,
        canvasH: c.height,
        report: window.__office.getState().panelReport
      };
    });
    check(/^reports\/\d{4}-\d{2}-\d{2}-ai-slave-office-game\.html$/.test(reportCard.file), 'the monitor shows the report file name', reportCard.file);
    check(reportCard.status === 'Verified', 'a done chat report shows status Verified', reportCard.status);
    check(/^\d{2} [A-Z][a-z]{2} \d{4} · \d{2}:\d{2}$/.test(reportCard.date), 'the report shows a date', reportCard.date);
    check(reportCard.worker.includes(realWorker.name) && reportCard.worker.includes(realWorker.job), 'the report names the worker and job from the desk sign', reportCard.worker);
    check(reportCard.painted > 40 && reportCard.canvasW === 480 && reportCard.canvasH === 270, 'the report shows a drawn picture', JSON.stringify({ painted: reportCard.painted, w: reportCard.canvasW, h: reportCard.canvasH }));
    check(reportCard.summary.length > 5 && /Report 1 of \d+/.test(reportCard.count), 'the report card opens the worker latest report first', `${reportCard.count} / ${reportCard.summary}`);
    await feedPage.keyboard.press('d');
    const reportNext = await feedPage.evaluate(() => ({
      count: document.getElementById('reportCount').textContent,
      worker: document.getElementById('reportWorker').textContent,
      file: document.getElementById('reportFile').textContent,
      report: window.__office.getState().panelReport
    }));
    check(/Report 2 of \d+/.test(reportNext.count) && reportNext.file !== reportCard.file && reportNext.report && reportNext.report.index === 2, 'D switches to the next report', JSON.stringify(reportNext));
    await feedPage.keyboard.press('a');
    const reportBack = await feedPage.evaluate(() => ({
      count: document.getElementById('reportCount').textContent,
      file: document.getElementById('reportFile').textContent,
      worker: document.getElementById('reportWorker').textContent
    }));
    check(/Report 1 of \d+/.test(reportBack.count) && reportBack.file === reportCard.file && reportBack.worker === reportCard.worker, 'A switches back to the previous report', JSON.stringify(reportBack));
    await feedPage.locator('#noteInput').fill('A note for the live feed');
    await feedPage.locator('#sendNoteBtn').click();
    const feedNoteFeedback = await feedPage.locator('#noteFeedback').textContent();
    check(/read-only/i.test(feedNoteFeedback), 'the live feed desk says notes are read-only here', feedNoteFeedback);
    const feedMeeting = await feedPage.evaluate(async () => {
      const o = window.__office;
      const res = await o.meeting.press('praise');
      return { res, toast: document.getElementById('toast').textContent, last: o.getState().meeting.last };
    });
    check(feedMeeting.res.ok === false && feedMeeting.res.reason === 'feed' && /read-only/i.test(feedMeeting.toast) && feedMeeting.last === null, 'in the live feed a meeting button also says messages are read-only', JSON.stringify(feedMeeting));
    check(errorsFeed.length === 0, 'live feed page has no uncaught errors', errorsFeed.join(' | '));
    await feedPage.close();
    await feedContext.close();

    // A synthetic feed with all five statuses and an updatedAt 4 minutes old.
    const statusFeed = {
      updatedAt: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
      source: 'freebuff',
      projects: [{
        name: 'Status Test',
        chats: [
          { id: 'sf1', title: 'Feed working chat', status: 'working' },
          { id: 'sf2', title: 'Feed waiting chat', status: 'waiting' },
          {
            id: 'sf3', title: 'Feed done chat', status: 'done', updated: '2026-12-29T09:15:00Z',
            reports: [
              { file: 'reports/2026-12-29-feed-done-chat.html', date: '2026-12-29T09:15:00Z', status: 'Verified', summary: 'All good. Shipped.' },
              { file: 'reports/2026-12-28-feed-done-chat-early.html', date: '2026-12-28T18:02:00Z', status: 'Stopped early', summary: 'Stopped after the first pass.' }
            ]
          },
          { id: 'sf4', title: 'Feed failed chat', status: 'failed' },
          { id: 'sf5', title: 'Feed idle chat', status: 'idle' }
        ]
      }]
    };
    const statusContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await statusContext.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(statusFeed) }));
    const errorsStatusFeed = [];
    const statusPage = await openGame(statusContext, pageUrl, errorsStatusFeed);
    await waitFor(() => statusPage.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'the status test feed', 12000);
    const statusState = await statusPage.evaluate(() => window.__office.getState());
    for (const status of ['working', 'waiting', 'done', 'failed', 'idle']) {
      const title = `Feed ${status} chat`;
      check(statusState.workerList.some((w) => w.title === title && w.status === status), `feed status ${status} maps to a ${status} worker`, JSON.stringify(statusState.workerList.find((w) => w.title === title)));
    }
    const ageLine = await statusPage.locator('#sourceLine').textContent();
    check(ageLine === 'Freebuff live, updated 4 min ago', 'the age line shows minutes for an older feed', ageLine);
    check(statusState.feedUpdatedAt === Date.parse(statusFeed.updatedAt), 'the office keeps the file updatedAt time', String(statusState.feedUpdatedAt));
    const sfWorker = statusState.workerList.find((w) => w.title === 'Feed done chat');
    const sfOpened = await statusPage.evaluate((workerId) => window.__office.openDesk(workerId), sfWorker.id);
    check(sfOpened.ok === true, 'the monitor opens for a done chat with two reports');
    const sfFirst = await statusPage.evaluate(() => ({
      file: document.getElementById('reportFile').textContent,
      status: document.getElementById('reportStatus').textContent,
      count: document.getElementById('reportCount').textContent,
      date: document.getElementById('reportDate').textContent,
      summary: document.getElementById('reportSummary').textContent
    }));
    check(sfFirst.file === 'reports/2026-12-29-feed-done-chat.html' && sfFirst.status === 'Verified' && /Report 1 of 6/.test(sfFirst.count) && /2026/.test(sfFirst.date) && /Shipped/.test(sfFirst.summary), 'the monitor opens the latest report first', JSON.stringify(sfFirst));
    await statusPage.keyboard.press('d');
    const sfSecond = await statusPage.evaluate(() => ({
      file: document.getElementById('reportFile').textContent,
      status: document.getElementById('reportStatus').textContent,
      count: document.getElementById('reportCount').textContent,
      date: document.getElementById('reportDate').textContent
    }));
    check(sfSecond.file === 'reports/2026-12-28-feed-done-chat-early.html' && sfSecond.status === 'Stopped early' && /Report 2 of 6/.test(sfSecond.count) && /2026/.test(sfSecond.date), 'D shows the older report with its own file, date and Stopped early status', JSON.stringify(sfSecond));
    await statusPage.keyboard.press('a');
    check((await statusPage.evaluate(() => document.getElementById('reportFile').textContent)) === 'reports/2026-12-29-feed-done-chat.html', 'A returns to the latest report');
    await statusPage.locator('#noteInput').focus();
    await statusPage.keyboard.type('ad');
    const sfTyped = await statusPage.evaluate(() => ({ value: document.getElementById('noteInput').value, file: document.getElementById('reportFile').textContent }));
    check(sfTyped.value === 'ad' && sfTyped.file === 'reports/2026-12-29-feed-done-chat.html', 'typing A and D in the note box does not switch reports', JSON.stringify(sfTyped));
    check(errorsStatusFeed.length === 0, 'status test feed page has no uncaught errors', errorsStatusFeed.join(' | '));
    await statusPage.close();
    await statusContext.close();

    // More projects than rooms: rooms are reused (two departments per room), nothing is pushed out.
    const manyFeed = {
      updatedAt: new Date().toISOString(),
      source: 'freebuff',
      projects: Array.from({ length: 12 }, (_, i) => ({
        name: `Many Project ${i + 1}`,
        chats: [
          { id: `m${i}a`, title: `Many chat ${i + 1} A`, status: 'done' },
          { id: `m${i}b`, title: `Many chat ${i + 1} B`, status: 'waiting' }
        ]
      }))
    };
    const manyContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await manyContext.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(manyFeed) }));
    const errorsMany = [];
    const manyPage = await openGame(manyContext, pageUrl, errorsMany);
    await waitFor(() => manyPage.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'the 12-project feed', 12000);
    const manyState = await manyPage.evaluate(() => window.__office.getState());
    const manyRooms = new Set(manyState.rooms.map((r) => r.room));
    check(manyState.projects.length === 12 && manyState.workers === 24, 'a 12-project feed puts 12 departments and 24 workers in the building', JSON.stringify({ depts: manyState.projects.length, workers: manyState.workers }));
    check(manyState.overflowTotal === 0 && manyState.hiddenDepts === 0, 'no chat or project is pushed out when projects outnumber rooms', JSON.stringify({ overflow: manyState.overflowTotal, hidden: manyState.hiddenDepts }));
    check(manyRooms.size === 9 && manyState.rooms.every((r) => [0, 1, 2].includes(r.floor)), 'rooms are reused across the floors when there are more projects than rooms', JSON.stringify(manyState.rooms.map((r) => `${r.room}@${r.floor}`)));
    check(manyState.workerFloors.every((n) => n > 0), 'the 12-project feed keeps workers on all three floors', manyState.workerFloors.join(','));
    check(errorsMany.length === 0, '12-project feed page has no uncaught errors', errorsMany.join(' | '));
    await manyPage.close();
    await manyContext.close();

    // Empty file: falls back to demo when the bridge is off.
    const emptyContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await emptyContext.route('**/live/freebuff.json*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ updatedAt: new Date().toISOString(), source: 'freebuff', projects: [] })
    }));
    const errorsEmpty = [];
    const emptyPage = await openGame(emptyContext, pageUrl, errorsEmpty);
    await waitFor(() => emptyPage.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo fallback for an empty feed', 8000);
    check((await emptyPage.locator('#modeBadge').textContent()) === 'DEMO OFFICE', 'an empty live feed falls back to the DEMO OFFICE label');
    check((await emptyPage.locator('#sourceLine').textContent()) === 'Demo data, no live feed or bridge', 'the source line names demo data for an empty feed');
    const emptyState = await emptyPage.evaluate(() => window.__office.getState());
    check(emptyState.workers === 17 && emptyState.workerList.some((w) => w.title === 'Build the 3D office game'), 'an empty live feed shows the 17 demo workers');
    check(errorsEmpty.length === 0, 'empty feed page has no uncaught errors', errorsEmpty.join(' | '));
    await emptyPage.close();
    await emptyContext.close();

    // Missing file: falls back to demo when the bridge is off.
    const missingContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await missingContext.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' }));
    const errorsMissing = [];
    const missingPage = await openGame(missingContext, pageUrl, errorsMissing);
    await waitFor(() => missingPage.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo fallback for a missing feed', 8000);
    check((await missingPage.locator('#modeBadge').textContent()) === 'DEMO OFFICE', 'a missing live feed falls back to the DEMO OFFICE label');
    check((await missingPage.locator('#sourceLine').textContent()) === 'Demo data, no live feed or bridge', 'the source line names demo data for a missing feed');
    const missingState = await missingPage.evaluate(() => window.__office.getState());
    check(missingState.workers === 17 && missingState.source === 'demo', 'a missing live feed shows the 17 demo workers', String(missingState.workers));
    check(errorsMissing.length === 0, 'missing feed page has no uncaught errors', errorsMissing.join(' | '));
    await missingPage.close();
    await missingContext.close();

    // ---------- 9. Phone size with the real live feed ----------
    console.log('\n[9] Phone size (390x844) with the real live feed: CLOCK IN, office, lift, no chat list');
    const livePhoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await livePhoneCtx.route('**/live/freebuff.json*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...liveFeed, updatedAt: new Date().toISOString() })
    }));
    const errorsLivePhone = [];
    const livePhone = await openGame(livePhoneCtx, pageUrl, errorsLivePhone);
    await waitFor(() => livePhone.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'the live feed on a phone page', 12000);
    const liveStartBox = await livePhone.locator('#startBtn').boundingBox();
    await livePhone.touchscreen.tap(liveStartBox.x + liveStartBox.width / 2, liveStartBox.y + liveStartBox.height / 2);
    await waitFor(() => livePhone.evaluate(() => window.__office.getState().playing === true), 'touch play after CLOCK IN on the live feed', 4000);
    await waitFor(() => livePhone.evaluate(() => { const r = window.__office.getRenderInfo(); return r.frames > 0 && r.calls > 0 && r.triangles > 0; }), 'a rendered 3D frame on the live phone page', 15000);
    const livePhoneInfo = await livePhone.evaluate(() => {
      const o = window.__office;
      const s = o.getState();
      const r = o.getRenderInfo();
      const texts = document.body.textContent || '';
      return {
        overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
        playing: s.playing,
        floor: s.floor,
        floorBadge: document.getElementById('floorBadge').textContent,
        badge: document.getElementById('modeBadge').textContent,
        sourceLine: document.getElementById('sourceLine').textContent,
        workers: s.workers,
        workerFloors: s.workerFloors,
        basementWorkers: s.basementWorkers,
        atDesks: s.workerList.filter((w) => w.state === 'desk').length,
        rooms: s.rooms.map((x) => x.floor).join(','),
        frames: r.frames,
        calls: r.calls,
        triangles: r.triangles,
        canvas: r.canvas,
        texts
      };
    });
    check(livePhoneInfo.overlayHidden && livePhoneInfo.playing, 'tapping CLOCK IN starts play on the phone with the live feed');
    check(livePhoneInfo.badge === 'FREEBUFF LIVE' && /^Freebuff live, updated (just now|\d+ (s|min|h) ago)$/.test(livePhoneInfo.sourceLine), 'the phone keeps the FREEBUFF LIVE badge and the age line', `${livePhoneInfo.badge} / ${livePhoneInfo.sourceLine}`);
    check(livePhoneInfo.frames > 0 && livePhoneInfo.calls > 0 && livePhoneInfo.triangles > 0 && livePhoneInfo.canvas.width > 0, 'the 3D office is drawn on the phone canvas', JSON.stringify({ frames: livePhoneInfo.frames, calls: livePhoneInfo.calls, triangles: livePhoneInfo.triangles, canvas: livePhoneInfo.canvas }));
    check(livePhoneInfo.workers === expectedChats.length && livePhoneInfo.atDesks === livePhoneInfo.workers && livePhoneInfo.workerFloors.reduce((a, b) => a + b, 0) + livePhoneInfo.basementWorkers === livePhoneInfo.workers && livePhoneInfo.workerFloors.join(',') === '13,1,0', `the phone page has all ${expectedChats.length} live workers at desks, with local chats in the basement`, JSON.stringify({ workers: livePhoneInfo.workers, atDesks: livePhoneInfo.atDesks, floors: livePhoneInfo.workerFloors, basement: livePhoneInfo.basementWorkers }));
    check(livePhoneInfo.floor === 0 && livePhoneInfo.floorBadge === 'FLOOR 1 · OPERATIONS', 'the phone player starts in the Operations hall', `${livePhoneInfo.floor} ${livePhoneInfo.floorBadge}`);
    const phoneTitles = expectedChats.map((c) => c.title).filter((t) => livePhoneInfo.texts.includes(t));
    check(phoneTitles.length === 0, 'the phone page has no flat list of chat titles', phoneTitles.join(' | '));

    const livePhoneLift = await livePhone.evaluate(() => {
      const o = window.__office;
      o.debugTeleport(23.4, 23.6, 0, 0);
      o.step(0.2);
      return { prompt: document.getElementById('prompt').textContent, floor: o.getState().floor };
    });
    check(livePhoneLift.floor === 0 && /ACT/.test(livePhoneLift.prompt) && /Take the lift to Lobby & Reception/.test(livePhoneLift.prompt), 'the phone player in the lift sees the ACT prompt for Lobby & Reception', livePhoneLift.prompt);
    const liveActBox = await livePhone.locator('#touchAct').boundingBox();
    await livePhone.touchscreen.tap(liveActBox.x + liveActBox.width / 2, liveActBox.y + liveActBox.height / 2);
    const livePhoneRide = await livePhone.evaluate(() => {
      const o = window.__office;
      let sawMoving = false;
      for (let i = 0; i < 48; i++) {
        o.step(0.25);
        if (o.getState().lift.phase === 'moving') sawMoving = true;
        if (o.getState().floor === 1) break;
      }
      o.step(0.5);
      const s = o.getState();
      return { sawMoving, floor: s.floor, floorName: s.floorName, camY: s.camera.y, floorBadge: document.getElementById('floorBadge').textContent };
    });
    check(livePhoneRide.sawMoving && livePhoneRide.floor === 1 && livePhoneRide.floorName === 'Lobby & Reception' && Math.abs(livePhoneRide.camY - 9.08) < 0.25, 'the lift works on the phone with the live feed and arrives in the lobby', JSON.stringify(livePhoneRide));
    check(livePhoneRide.floorBadge === 'FLOOR 2 · LOBBY & RECEPTION', 'the phone floor badge follows the lift to the lobby', livePhoneRide.floorBadge);
    check(errorsLivePhone.length === 0, 'live feed phone page has no uncaught errors', errorsLivePhone.join(' | '));
    await livePhone.close();
    await livePhoneCtx.close();

    // ---------- 10. Build mode: tray, placing, selecting, moving, turning, binning and agent workers ----------
    console.log('\n[10] Build mode: tray, placing, moving, turning, binning and agent workers');
    const buildCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await buildCtx.route('**/live/freebuff.json*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ updatedAt: new Date().toISOString(), source: 'freebuff', projects: [] })
    }));
    const errorsBuild = [];
    const bp = await openGame(buildCtx, pageUrl, errorsBuild);
    await waitFor(() => bp.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo mode for build tests', 8000);
    const hintBuild = ((await bp.locator('#hintStrip').textContent()) || '').replace(/\s+/g, ' ').trim();
    check(/\bB\b/.test(hintBuild) && /build/i.test(hintBuild), 'the hint strip mentions B for build mode', hintBuild);
    const overlayBuild = ((await bp.locator('#controlsList').textContent()) || '').replace(/\s+/g, ' ').trim();
    check(/BBuild mode/.test(overlayBuild) && /Q ETurn the selected thing in build mode/.test(overlayBuild), 'the start overlay explains build mode and Q / E turning', overlayBuild);
    await bp.evaluate(() => { const o = window.__office; o.debugFallback(); o.debugTeleport(0, 22, 0, 0); o.step(0.1); });
    const buildBefore = await bp.evaluate(() => { const s = window.__office.getState(); return { workers: s.workers, floors: s.workerFloors.join(','), count: window.__office.build.items().length }; });
    const catalog = await bp.evaluate(() => window.__office.build.catalog());
    check(catalog.map((c) => c.kind).join(',') === 'chair,desk,plant,box,pc,couch,agent' && catalog.map((c) => c.label).join('|') === 'Chair|Desk|Plant|Box|PC Tower|Couch|Agent Worker', 'the build catalog lists chairs, desks, plants, boxes, PC towers, the couch and agent workers', JSON.stringify(catalog));

    await bp.keyboard.press('b');
    const openedB = await bp.evaluate(() => { const o = window.__office; return { open: o.build.isOpen(), playing: o.getState().playing, body: document.body.classList.contains('build-open'), overlayHidden: document.getElementById('overlay').classList.contains('hidden'), trayHidden: document.getElementById('buildTray').classList.contains('hidden'), pitch: o.getState().player.pitch, trayButtons: [...document.querySelectorAll('.build-item')].map((b) => b.textContent.trim()), icons: [...document.querySelectorAll('.build-item canvas')].length }; });
    check(openedB.open && !openedB.playing && openedB.body && openedB.overlayHidden && !openedB.trayHidden, 'pressing B opens the build tray and pauses walking', JSON.stringify(openedB));
    check(openedB.trayButtons.join('|') === 'Chair|Desk|Plant|Box|PC Tower|Couch|Agent Worker' && openedB.icons === 7, 'the tray shows all seven things with drawn icons', JSON.stringify(openedB.trayButtons));
    check(openedB.pitch < -0.4, 'opening build mode tilts the camera down so the floor is in view', String(openedB.pitch));
    await bp.keyboard.press('b');
    const closedB = await bp.evaluate(() => { const o = window.__office; return { open: o.build.isOpen(), playing: o.getState().playing, trayHidden: document.getElementById('buildTray').classList.contains('hidden'), pitch: o.getState().player.pitch, body: document.body.classList.contains('build-open') }; });
    check(!closedB.open && closedB.playing && closedB.trayHidden && !closedB.body && Math.abs(closedB.pitch) < 0.02, 'pressing B again closes the tray and resumes walking', JSON.stringify(closedB));
    await bp.keyboard.press('b');

    const spots = { chair: [-7, 16], desk: [-4.5, 16], plant: [-2, 16], box: [0.5, 16], pc: [3, 16], couch: [5.5, 16], agent: [-3, 18] };
    let placedCount = 0;
    for (const def of catalog) {
      const [sx, sz] = spots[def.kind];
      if (!(await bp.evaluate(() => window.__office.build.isOpen()))) await bp.keyboard.press('b');
      await bp.click(`.build-item[data-kind="${def.kind}"]`);
      const bdPicked = await bp.evaluate(() => { const i = window.__office.build.info(); const b = document.querySelector('.build-item.active'); return { kind: i.placeKind, label: i.placeLabel, activeKind: b ? b.dataset.kind : '', pressed: b ? b.getAttribute('aria-pressed') : '', title: document.getElementById('buildTitle').textContent }; });
      check(bdPicked.kind === def.kind && bdPicked.activeKind === def.kind && bdPicked.pressed === 'true' && bdPicked.title.includes(def.label), `tapping the ${def.label} tile arms it for placing`, JSON.stringify(bdPicked));
      const pt = await bp.evaluate(({ sx, sz }) => { const o = window.__office; o.debugLookAt(sx, 0.2, sz); o.step(0.02); return o.build.projectFloor(sx, sz); }, { sx, sz });
      await bp.mouse.click(pt.x, pt.y);
      const bdAfter = await bp.evaluate(() => { const o = window.__office; const i = o.build.info(); return { count: i.count, selected: i.selected, placeKind: i.placeKind, selRow: !document.getElementById('buildSelection').classList.contains('hidden'), selName: document.getElementById('buildSelName').textContent }; });
      placedCount++;
      check(bdAfter.count === placedCount && bdAfter.selected && bdAfter.selected.kind === def.kind && bdAfter.selected.floor === 0 && bdAfter.placeKind === '' && bdAfter.selRow && bdAfter.selName.length > 0, `tapping the floor places the ${def.label} and selects it`, JSON.stringify(bdAfter));
    }
    const afterCatalog = await bp.evaluate(() => { const o = window.__office; const s = o.getState(); return { workers: s.workers, floors: s.workerFloors.join(','), count: o.build.items().length, agents: o.build.agents().length, kinds: o.build.items().map((i) => i.kind).join(',') }; });
    check(afterCatalog.count === 7 && afterCatalog.kinds === 'chair,desk,plant,box,pc,couch,agent' && afterCatalog.agents === 1 && afterCatalog.workers === buildBefore.workers && afterCatalog.floors === buildBefore.floors, 'all seven things sit in the office, and sandbox agents do not change the desk worker counts', JSON.stringify(afterCatalog));

    await bp.keyboard.press('Escape');
    const escClosed = await bp.evaluate(() => { const o = window.__office; return { open: o.build.isOpen(), playing: o.getState().playing, trayHidden: document.getElementById('buildTray').classList.contains('hidden') }; });
    check(!escClosed.open && escClosed.playing && escClosed.trayHidden, 'Esc closes the tray and resumes play', JSON.stringify(escClosed));
    await bp.keyboard.press('b');
    await bp.evaluate(() => window.__office.build.deselect());
    const pcItem = await bp.evaluate(() => window.__office.build.items().find((i) => i.kind === 'pc'));
    await bp.evaluate((pc) => { const o = window.__office; o.debugLookAt(pc.x, 0.55, pc.z); o.step(0.02); }, pcItem);
    await bp.mouse.click(720, 450);
    const selPc = await bp.evaluate(() => window.__office.build.info());
    check(selPc.selected && selPc.selected.id === pcItem.id && selPc.selected.kind === 'pc', 'tapping a placed PC tower selects it', JSON.stringify(selPc.selected));

    await bp.evaluate(() => { const o = window.__office; const c = o.build.items().find((i) => i.kind === 'chair'); o.build.select(c.id); });
    check((await bp.locator('#buildSelName').textContent()) === 'Chair', 'selecting a chair shows its action row');
    await bp.click('#buildMove');
    const movingChair = await bp.evaluate(() => { const i = window.__office.build.info(); return { moveMode: i.moveMode, cls: document.getElementById('buildTray').classList.contains('moving'), moveText: document.getElementById('buildMove').textContent, itemsHidden: getComputedStyle(document.getElementById('buildItems')).display === 'none' }; });
    check(movingChair.moveMode && movingChair.cls && movingChair.itemsHidden && /floor/i.test(movingChair.moveText), 'Move folds the item grid away and waits for a floor tap', JSON.stringify(movingChair));
    const mpt = await bp.evaluate(() => { const o = window.__office; o.debugLookAt(4, 0.2, 14); o.step(0.02); return o.build.projectFloor(4, 14); });
    await bp.mouse.click(mpt.x, mpt.y);
    const movedChair = await bp.evaluate(() => { const o = window.__office; const i = o.build.info(); return { x: i.selected.x, z: i.selected.z, kind: i.selected.kind, moveMode: i.moveMode, cls: document.getElementById('buildTray').classList.contains('moving') }; });
    check(movedChair.kind === 'chair' && movedChair.moveMode === false && !movedChair.cls && Math.abs(movedChair.x - 4) < 1.2 && Math.abs(movedChair.z - 14) < 1.2, 'tapping the floor moves the selected chair there', JSON.stringify(movedChair));

    await bp.click('#buildTurnR');
    const rotA = await bp.evaluate(() => window.__office.build.info().selected.rot);
    await bp.keyboard.press('q');
    const rotB = await bp.evaluate(() => window.__office.build.info().selected.rot);
    await bp.keyboard.press('e');
    await bp.keyboard.press('e');
    const rotC = await bp.evaluate(() => window.__office.build.info().selected.rot);
    check(Math.abs(rotA - Math.PI / 4) < 0.01 && Math.abs(rotB) < 0.01 && Math.abs(rotC - Math.PI / 2) < 0.01, 'Q turns the selected thing left and E turns it right', JSON.stringify({ rotA, rotB, rotC }));

    const countBeforeBin = await bp.evaluate(() => { const o = window.__office; const b = o.build.items().find((i) => i.kind === 'box'); o.build.select(b.id); return o.build.info().count; });
    await bp.click('#buildBin');
    const binned = await bp.evaluate(() => { const o = window.__office; const i = o.build.info(); return { count: i.count, selectedId: i.selectedId, selHidden: document.getElementById('buildSelection').classList.contains('hidden'), hasBox: o.build.items().some((x) => x.kind === 'box'), open: i.open }; });
    check(binned.count === countBeforeBin - 1 && !binned.selectedId && binned.selHidden && !binned.hasBox && binned.open, 'Bin it removes the selected thing and keeps the tray open', JSON.stringify(binned));
    const buildAudio = await bp.evaluate(() => window.__office.getExtras().audio.played);
    check(buildAudio.includes('buildPlace') && buildAudio.includes('buildBin'), 'placing and binning a thing each play a small procedural sound', JSON.stringify(buildAudio));
    const placeKit = await bp.evaluate(() => window.__office.getExtras().audio.kit);
    const placeCall = [...placeKit].reverse().find((c) => c.game === 'buildPlace');
    check(Boolean(placeCall) && placeCall.kit === 'whoosh' && placeCall.pitch >= 0.94 && placeCall.pitch <= 1.06, 'placing an object plays the sound kit whoosh', JSON.stringify(placeKit.slice(-6)));

    const agentItem = await bp.evaluate(() => { const o = window.__office; const a = o.build.agents()[0]; o.build.select(a.id); return a; });
    const agentSelUi = await bp.evaluate(() => ({ row: !document.getElementById('buildAgentRow').classList.contains('hidden'), input: document.getElementById('buildAgentName').value, name: document.getElementById('buildSelName').textContent, target: window.__office.getState().meeting.target }));
    check(agentSelUi.row && agentSelUi.input === 'Agent 1' && agentSelUi.name === 'Agent 1' && agentSelUi.target && agentSelUi.target.id === agentItem.agentId, 'selecting an agent shows its name box and makes it the meeting target', JSON.stringify(agentSelUi));
    await bp.click('#buildAgentName');
    await bp.keyboard.press('Control+a');
    await bp.keyboard.type('Terry');
    const typedName = await bp.evaluate(() => { const o = window.__office; return { name: o.build.info().selected.name, input: document.getElementById('buildAgentName').value, open: o.build.isOpen(), target: o.getState().meeting.target.name, agent: o.build.agents()[0] }; });
    check(typedName.name === 'Terry' && typedName.input === 'Terry' && typedName.open && typedName.target === 'Terry' && typedName.agent.name === 'Terry', 'typing a name renames the agent as you type', JSON.stringify(typedName));
    await bp.fill('#buildAgentName', 'Terry Two');
    await bp.click('#buildRename');
    const savedName = await bp.evaluate(() => ({ name: window.__office.build.info().selected.name, input: document.getElementById('buildAgentName').value, focused: document.activeElement === document.getElementById('buildAgentName'), open: window.__office.build.isOpen() }));
    check(savedName.name === 'Terry Two' && savedName.input === 'Terry Two' && !savedName.focused && savedName.open, 'Save name keeps the typed name and leaves the name box', JSON.stringify(savedName));
    await bp.fill('#buildAgentName', 'Terry');
    await bp.click('#buildRename');
    check((await bp.evaluate(() => window.__office.build.agents()[0].name)) === 'Terry', 'the agent keeps the new name Terry');

    await bp.click('#buildMove');
    const apt = await bp.evaluate(() => { const o = window.__office; o.debugLookAt(-5, 0.2, 15); o.step(0.02); return o.build.projectFloor(-5, 15); });
    await bp.mouse.click(apt.x, apt.y);
    const movedAgent = await bp.evaluate(() => { const o = window.__office; const s = o.build.info().selected; const a = o.build.agents()[0]; return { x: s.x, z: s.z, name: s.name, ax: a.x, az: a.z }; });
    check(Math.abs(movedAgent.x + 5) < 1.3 && Math.abs(movedAgent.z - 15) < 1.3 && Math.abs(movedAgent.ax - movedAgent.x) < 0.01 && movedAgent.name === 'Terry', 'an agent moves to the tapped floor spot like any other thing', JSON.stringify(movedAgent));
    await bp.keyboard.press('e');
    const agentTurned = await bp.evaluate(() => { const o = window.__office; const r = o.build.info().selected.rot; o.step(0.05); return { rot: r, name: o.build.agents()[0].name }; });
    await bp.keyboard.press('q');
    check(Math.abs(agentTurned.rot - Math.PI / 4) < 0.01 && agentTurned.name === 'Terry', 'an agent turns with Q and E too', JSON.stringify(agentTurned));

    await bp.click('#buildTalk');
    const talkOpen = await bp.evaluate(() => { const o = window.__office; const s = o.getState(); return { panelOpen: s.panelOpen, trayOpen: o.build.isOpen(), playing: s.playing, title: document.getElementById('panelTitle').textContent, report: document.getElementById('reportCount').textContent, meeting: s.meeting.target }; });
    check(talkOpen.panelOpen && !talkOpen.trayOpen && !talkOpen.playing && talkOpen.title === 'Terry' && /No report yet/.test(talkOpen.report) && talkOpen.meeting && talkOpen.meeting.name === 'Terry', 'Talk closes the tray and opens the existing note box for the agent', JSON.stringify(talkOpen));
    await bp.fill('#noteInput', 'Please water the plants.');
    await bp.click('#sendNoteBtn');
    const noteRes = await bp.evaluate(() => { const o = window.__office; return { feedback: document.getElementById('noteFeedback').textContent, bubbles: o.getState().bubbles, message: document.getElementById('panelMessage').textContent }; });
    check(/Note delivered to Terry\./.test(noteRes.feedback) && noteRes.bubbles.length > 0 && noteRes.message === 'Please water the plants.', 'the note box delivers a note and the agent answers with a speech bubble', JSON.stringify(noteRes));
    await bp.keyboard.press('Escape');
    const afterPanel = await bp.evaluate(() => { const s = window.__office.getState(); return { panelOpen: s.panelOpen, playing: s.playing, trayOpen: window.__office.build.isOpen() }; });
    check(!afterPanel.panelOpen && afterPanel.playing && !afterPanel.trayOpen, 'closing the note box resumes normal play', JSON.stringify(afterPanel));
    const meetingAgent = await bp.evaluate(() => window.__office.meeting.press('praise'));
    const meetingRes = await bp.evaluate(() => ({ info: window.__office.meeting.info(), state: window.__office.getState().meeting, bubbles: window.__office.getState().bubbles }));
    check(meetingAgent.ok === true && meetingAgent.workerId === agentItem.agentId && meetingRes.state.target && meetingRes.state.target.name === 'Terry' && meetingRes.state.last && meetingRes.state.last.text === 'Praise' && meetingRes.bubbles.some((b) => /Praise! On it\./.test(b)), 'the meeting buttons message the selected agent and the agent answers', JSON.stringify({ press: meetingAgent, last: meetingRes.state.last, bubbles: meetingRes.bubbles }));

    await bp.evaluate(() => { const o = window.__office; o.debugTeleport(0, 22, 0, 0); o.step(0.05); });
    const wz0 = await bp.evaluate(() => window.__office.getState().player.z);
    await bp.keyboard.down('w');
    await bp.evaluate(() => window.__office.step(0.4));
    await bp.keyboard.up('w');
    const wz1 = await bp.evaluate(() => window.__office.getState().player.z);
    check(wz0 - wz1 > 1.2, 'walking still works after using build mode', `z ${wz0} -> ${wz1.toFixed(2)}`);
    await bp.evaluate(() => { const o = window.__office; o.step(0.2); const a = o.build.agents()[0]; o.debugTeleport(a.x, a.z + 2.3, 0, 0); o.debugLookAt(a.x, 1.0, a.z); o.step(0.05); });
    const aimPrompt = await bp.evaluate(() => ({ prompt: document.getElementById('prompt').textContent, hot: document.getElementById('crosshair').classList.contains('hot') }));
    check(/Talk to Terry/.test(aimPrompt.prompt) && aimPrompt.hot, 'aiming at an agent shows a Talk prompt with E', JSON.stringify(aimPrompt));
    await bp.keyboard.press('e');
    const talkByE = await bp.evaluate(() => { const s = window.__office.getState(); return { panelOpen: s.panelOpen, title: document.getElementById('panelTitle').textContent }; });
    check(talkByE.panelOpen && talkByE.title === 'Terry', 'pressing E at an agent opens its note box', JSON.stringify(talkByE));
    await bp.keyboard.press('Escape');

    await bp.evaluate(() => { const o = window.__office; o.debugTeleport(0, 22, 0, 0); o.step(0.1); });
    const reportPrep = await bp.evaluate(() => { const o = window.__office; const w = o.getState().workerList.find((x) => x.state === 'desk'); o.openDesk(w.id); return { ok: o.getState().panelOpen, count: document.getElementById('reportCount').textContent }; });
    await bp.keyboard.press('d');
    const reportAfterD = await bp.evaluate(() => document.getElementById('reportCount').textContent);
    await bp.keyboard.press('a');
    const reportAfterA = await bp.evaluate(() => document.getElementById('reportCount').textContent);
    check(/^Report 1 of [2-9]/.test(reportPrep.count) && /^Report 2 of/.test(reportAfterD) && reportAfterA === reportPrep.count, 'reports still switch with D and A at a monitor', JSON.stringify({ start: reportPrep.count, next: reportAfterD, prev: reportAfterA }));
    await bp.keyboard.press('Escape');
    await bp.keyboard.press('2');
    const toolTwo = await bp.evaluate(() => window.__office.getState().selectedTool);
    await bp.keyboard.press('1');
    const toolOne = await bp.evaluate(() => window.__office.getState().selectedTool);
    check(toolTwo === 'newspaper' && toolOne === 'whip', 'tool keys 1-6 still select tools after build mode', JSON.stringify({ toolTwo, toolOne }));

    const whipAgent = await bp.evaluate(() => { const o = window.__office; const a = o.build.agents()[0]; const res = o.hitWorker(a.id, 'whip'); o.step(0.2); const hit = o.build.agents()[0]; o.step(4); o.step(3); const back = o.build.agents()[0]; return { res, hitState: hit.state, backState: back.state, x: back.x, z: back.z, count: o.build.agents().length }; });
    check(whipAgent.res && whipAgent.res.ok === true && whipAgent.hitState === 'ragdoll' && whipAgent.backState === 'desk' && Math.abs(whipAgent.x - movedAgent.x) < 0.01 && Math.abs(whipAgent.z - movedAgent.z) < 0.01 && whipAgent.count === 1, 'a whip hit knocks a sandbox agent over and it walks back to its own spot', JSON.stringify(whipAgent));

    const lobbyBuild = await bp.evaluate(() => { const o = window.__office; o.debugFloor(1); o.debugTeleport(0, 14, 0, 0); const before = o.build.items().length; const r = o.build.place('plant', 1.5, 10, { select: false }); o.step(0.05); const after = o.build.items(); return { floor: o.getState().floor, placedFloor: r.floor, item: after.find((i) => i.kind === 'plant' && i.floor === 1), before, count: after.length, workers: o.getState().workers, agents: o.build.agents().length, floor0: after.filter((i) => i.floor === 0).length }; });
    check(lobbyBuild.floor === 1 && lobbyBuild.placedFloor === 1 && lobbyBuild.item && lobbyBuild.count === lobbyBuild.before + 1 && lobbyBuild.floor0 === 6 && lobbyBuild.workers === buildBefore.workers && lobbyBuild.agents === 1, 'things placed on the lobby floor stay on that floor and desk worker counts stay the same', JSON.stringify(lobbyBuild));

    // Floor 2 (Lobby): the tray opens where you stand and a tap places on that floor.
    await bp.evaluate(() => { const o = window.__office; o.debugTeleport(0, 14, 0, 0); o.step(0.05); });
    await bp.keyboard.press('b');
    const f2Open = await bp.evaluate(() => { const o = window.__office; return { open: o.build.isOpen(), floor: o.getState().floor, trayHidden: document.getElementById('buildTray').classList.contains('hidden') }; });
    check(f2Open.open && f2Open.floor === 1 && !f2Open.trayHidden, 'the build tray opens on floor 2 where you stand', JSON.stringify(f2Open));
    await bp.click('.build-item[data-kind="chair"]');
    const f2pt = await bp.evaluate(() => { const o = window.__office; o.debugLookAt(1.2, 7.6, 12); o.step(0.02); return o.build.projectFloor(1.2, 12); });
    await bp.mouse.click(f2pt.x, f2pt.y);
    const f2Placed = await bp.evaluate(() => { const o = window.__office; const i = o.build.info(); return { selected: i.selected, floor: o.getState().floor, count: i.count, open: i.open }; });
    check(f2Placed.selected && f2Placed.selected.kind === 'chair' && f2Placed.selected.floor === 1 && f2Placed.open && f2Placed.count === lobbyBuild.count + 1, 'tapping the floor on floor 2 places the chair on floor 2', JSON.stringify(f2Placed));

    await bp.keyboard.press('Escape');
    const floor2Stay = await bp.evaluate(() => { const o = window.__office; const f1 = o.build.items().filter((i) => i.floor === 1); o.debugFloor(0); o.step(0.05); const down = { sel: o.build.info().selectedId, f1Visible: f1.every((i) => !o.build.items().find((x) => x.id === i.id).visible), f0Visible: o.build.items().filter((i) => i.floor === 0).every((i) => i.visible) }; o.debugFloor(1); o.step(0.05); return { floor: o.getState().floor, down, f1After: o.build.items().filter((i) => i.floor === 1).length, f1Before: f1.length }; });
    check(floor2Stay.f1Before === 2 && floor2Stay.f1After === 2 && floor2Stay.down.sel === '' && floor2Stay.down.f1Visible && floor2Stay.down.f0Visible, 'floor 2 things stay on floor 2 when the lift goes down and back up', JSON.stringify(floor2Stay));

    // Floor 3 (Break Room & Print): the tray opens there and a tap places on floor 3, while floor 2 things hide.
    await bp.evaluate(() => { const o = window.__office; o.debugFloor(2); o.debugTeleport(0, 14, 0, 0); o.step(0.05); });
    await bp.keyboard.press('b');
    const f3Open = await bp.evaluate(() => { const o = window.__office; return { open: o.build.isOpen(), floor: o.getState().floor, trayHidden: document.getElementById('buildTray').classList.contains('hidden') }; });
    await bp.click('.build-item[data-kind="pc"]');
    const f3pt = await bp.evaluate(() => { const o = window.__office; o.debugLookAt(1.2, 15.0, 12); o.step(0.02); return o.build.projectFloor(1.2, 12); });
    await bp.mouse.click(f3pt.x, f3pt.y);
    const f3Placed = await bp.evaluate(() => { const o = window.__office; const i = o.build.info(); return { open: i.open, selected: i.selected, floor: o.getState().floor, floor1Hidden: o.build.items().filter((x) => x.floor === 1).every((x) => !x.visible) }; });
    check(f3Open.open && f3Open.floor === 2 && !f3Open.trayHidden && f3Placed.selected && f3Placed.selected.kind === 'pc' && f3Placed.selected.floor === 2 && f3Placed.floor1Hidden, 'the tray opens on floor 3, the PC tower goes down on floor 3 and floor 2 things hide', JSON.stringify({ f3Open, f3Placed }));

    // Save: every placed thing and agent is kept in the browser.
    const beforeReload = await bp.evaluate(() => { const o = window.__office; return { items: o.build.items(), saved: o.build.saved(), key: o.build.storageKey(), workers: o.getState().workers }; });
    const savedAgent = beforeReload.saved && beforeReload.saved.items.find((i) => i.kind === 'agent');
    const savedFloors = beforeReload.saved ? [...new Set(beforeReload.saved.items.map((i) => i.floor))].sort().join(',') : '';
    const saveSig = (list) => list.map((i) => `${i.kind}@${i.floor}:${i.x.toFixed(2)},${i.z.toFixed(2)}:${i.rot.toFixed(2)}:${i.name}`).sort().join('|');
    const sameItems = (a, b) => a.length === b.length && a.every((x, i) => {
      const y = b[i];
      return Boolean(y) && y.kind === x.kind && y.floor === x.floor && y.name === x.name && Math.abs(y.x - x.x) < 0.02 && Math.abs(y.z - x.z) < 0.02 && Math.abs(y.rot - x.rot) < 0.02;
    });
    check(beforeReload.key === 'aiSlaves3d.build.v1' && beforeReload.saved && beforeReload.saved.version === 1 && beforeReload.saved.items.length === beforeReload.items.length && savedAgent && savedAgent.name === 'Terry' && Number.isFinite(savedAgent.deskX) && Number.isFinite(savedAgent.deskZ) && savedFloors === '0,1,2' && beforeReload.saved.items.some((i) => i.kind === 'chair' && i.floor === 1) && beforeReload.saved.items.some((i) => i.kind === 'pc' && i.floor === 2), 'the browser save keeps every placed thing and agent with its floor, spot, turn, name and desk', JSON.stringify({ key: beforeReload.key, count: beforeReload.saved && beforeReload.saved.items.length, agent: savedAgent, savedFloors }));

    // Load: reload the page and get everything back.
    await bp.reload({ waitUntil: 'domcontentloaded' });
    await bp.waitForFunction(() => window.__office && window.__office.ready === true, null, { timeout: 30000 });
    await waitFor(() => bp.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo mode after build reload', 8000);
    await bp.evaluate(() => window.__office.step(0.05));
    const reloaded = await bp.evaluate(() => { const o = window.__office; return { items: o.build.items(), saved: o.build.saved(), agents: o.build.agents().length, workers: o.getState().workers, open: o.build.isOpen() }; });
    const loadedAgent = reloaded.items.find((i) => i.kind === 'agent');
    check(sameItems(reloaded.items, beforeReload.items) && reloaded.agents === 1 && reloaded.workers === beforeReload.workers && !reloaded.open && loadedAgent && loadedAgent.name === 'Terry' && loadedAgent.floor === savedAgent.floor, 'reloading the page loads back every saved thing and agent with its floor, spot, turn and name', JSON.stringify({ want: saveSig(beforeReload.items), got: saveSig(reloaded.items) }));
    check(loadedAgent && Math.abs(loadedAgent.x - savedAgent.x) < 0.02 && Math.abs(loadedAgent.z - savedAgent.z) < 0.02 && Math.abs(loadedAgent.deskX - savedAgent.deskX) < 0.02 && Math.abs(loadedAgent.deskZ - savedAgent.deskZ) < 0.02 && Math.abs(loadedAgent.rot - savedAgent.rot) < 0.02, 'the reloaded agent keeps its name and the desk it sits at', JSON.stringify({ loaded: loadedAgent, saved: savedAgent }));

    // Reset: a small button asks once, keeps things on Cancel, and clears everything on OK.
    await bp.evaluate(() => { const o = window.__office; o.debugFallback(); o.debugTeleport(0, 22, 0, 0); o.step(0.05); });
    await bp.keyboard.press('b');
    const resetBtn = await bp.evaluate(() => { const o = window.__office; const r = document.getElementById('buildReset').getBoundingClientRect(); return { open: o.build.isOpen(), text: document.getElementById('buildReset').textContent.trim(), w: r.width, h: r.height }; });
    check(resetBtn.open && resetBtn.text === 'RESET' && resetBtn.w > 20 && resetBtn.h >= 30, 'the build tray has a small RESET button', JSON.stringify(resetBtn));
    let resetAskText = '';
    bp.once('dialog', (d) => { resetAskText = d.message(); d.dismiss(); });
    await bp.click('#buildReset');
    const afterDismiss = await bp.evaluate(() => { const o = window.__office; const s = o.build.saved(); return { count: o.build.items().length, saved: s ? s.items.length : 0, open: o.build.isOpen(), agents: o.build.agents().length }; });
    check(/Reset the office/.test(resetAskText) && afterDismiss.count === reloaded.items.length && afterDismiss.saved === reloaded.items.length && afterDismiss.agents === 1 && afterDismiss.open, 'RESET asks first, and Cancel keeps everything', JSON.stringify({ resetAskText, afterDismiss }));
    let resetAsks = 0;
    bp.once('dialog', (d) => { resetAsks++; d.accept(); });
    await bp.click('#buildReset');
    const afterReset = await bp.evaluate(() => { const o = window.__office; return { count: o.build.items().length, agents: o.build.agents().length, saved: o.build.saved(), open: o.build.isOpen(), selHidden: document.getElementById('buildSelection').classList.contains('hidden'), workers: o.getState().workers, audio: o.getExtras().audio.played }; });
    check(resetAsks === 1 && afterReset.count === 0 && afterReset.agents === 0 && afterReset.saved === null && afterReset.open && afterReset.selHidden && afterReset.workers === reloaded.workers, 'RESET asks once, clears every placed thing and agent, and keeps the tray open', JSON.stringify({ asks: resetAsks, afterReset }));
    check(afterReset.audio.includes('click'), 'RESET plays its click cue', JSON.stringify(afterReset.audio));
    await bp.reload({ waitUntil: 'domcontentloaded' });
    await bp.waitForFunction(() => window.__office && window.__office.ready === true, null, { timeout: 30000 });
    const afterResetReload = await bp.evaluate(() => { const o = window.__office; return { count: o.build.items().length, agents: o.build.agents().length, saved: o.build.saved(), workers: o.getState().workers }; });
    check(afterResetReload.count === 0 && afterResetReload.agents === 0 && afterResetReload.saved === null && afterResetReload.workers === reloaded.workers, 'after RESET, a reload starts with the office how it started', JSON.stringify(afterResetReload));
    check(errorsBuild.length === 0, 'desktop build page has no uncaught errors', errorsBuild.join(' | '));
    await bp.close();
    await buildCtx.close();

    // ---------- 10a. Placed agent note box across a live feed refresh ----------
    console.log('\n[10a] Placed agent note box stays open across a live feed refresh');
    const feedBuild = {
      updatedAt: new Date().toISOString(),
      source: 'freebuff',
      projects: [{ name: 'Feed Build A', chats: [{ id: 'fb1', title: 'Feed chat one', status: 'working' }] }]
    };
    const feedBuildCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await feedBuildCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(feedBuild) }));
    const errorsFeedBuild = [];
    const fbp = await openGame(feedBuildCtx, pageUrl, errorsFeedBuild);
    await waitFor(() => fbp.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'feed mode for build agent refresh test', 8000);
    await fbp.evaluate(() => { const o = window.__office; o.debugFallback(); o.debugTeleport(0, 22, 0, 0); o.step(0.05); });
    const fAgent = await fbp.evaluate(() => { const o = window.__office; const a = o.build.place('agent', -3, 18, { name: 'Remy' }); o.step(0.05); return { id: a.id, agentId: a.worker.id, workers: o.getState().workers }; });
    await fbp.evaluate((id) => { window.__office.build.select(id); window.__office.build.talk(); }, fAgent.id);
    await fbp.fill('#noteInput', 'Half typed mess');
    const fOpen = await fbp.evaluate(() => ({ panelOpen: window.__office.getState().panelOpen, typed: document.getElementById('noteInput').value }));
    feedBuild.projects = [{ name: 'Feed Build B', chats: [{ id: 'fb2', title: 'Feed chat two', status: 'done' }, { id: 'fb3', title: 'Feed chat three', status: 'waiting' }] }];
    await fbp.evaluate(() => window.__office.debugRefresh());
    const keptNew = await fbp.evaluate(() => { const o = window.__office; const s = o.getState(); return { panelOpen: s.panelOpen, title: document.getElementById('panelTitle').textContent, typed: document.getElementById('noteInput').value, workers: s.workers, agents: o.build.agents().length, before: s.workers }; });
    await fbp.evaluate(() => window.__office.debugRefresh());
    const keptSame = await fbp.evaluate(() => { const o = window.__office; const s = o.getState(); return { panelOpen: s.panelOpen, title: document.getElementById('panelTitle').textContent, typed: document.getElementById('noteInput').value, agents: o.build.agents().length }; });
    check(fOpen.panelOpen && keptNew.panelOpen && keptNew.title === 'Remy' && keptNew.typed === 'Half typed mess' && keptNew.agents === 1 && keptNew.workers !== fAgent.workers, 'a live feed refresh with a new layout keeps the placed agent note box open and keeps the typed text', JSON.stringify({ fOpen, keptNew }));
    check(keptSame.panelOpen && keptSame.title === 'Remy' && keptSame.typed === 'Half typed mess' && keptSame.agents === 1, 'a second live feed refresh with the same layout also keeps the placed agent note box open', JSON.stringify(keptSame));
    await fbp.click('#sendNoteBtn');
    const fSent = await fbp.evaluate(() => { const o = window.__office; const a = o.build.agents()[0]; const s = o.build.saved(); const sa = s && s.items.find((i) => i.kind === 'agent'); return { feedback: document.getElementById('noteFeedback').textContent, message: document.getElementById('panelMessage').textContent, reply: document.getElementById('panelReply').textContent, replyHidden: document.getElementById('panelReply').classList.contains('hidden'), agentNote: a.note, agentReply: a.reply, saved: sa }; });
    check(/Note delivered to Remy\./.test(fSent.feedback) && fSent.message === 'Half typed mess' && fSent.reply.length > 0 && !fSent.replyHidden && fSent.agentNote === fSent.message && fSent.agentReply === fSent.reply && fSent.saved && fSent.saved.note === fSent.message && fSent.saved.reply === fSent.reply, 'the placed agent keeps its last note and reply in the panel and in the browser save', JSON.stringify(fSent));
    await fbp.reload({ waitUntil: 'domcontentloaded' });
    await fbp.waitForFunction(() => window.__office && window.__office.ready === true, null, { timeout: 30000 });
    await waitFor(() => fbp.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'feed mode after build agent reload', 8000);
    await fbp.evaluate(() => window.__office.step(0.05));
    const fReload = await fbp.evaluate(() => { const o = window.__office; const a = o.build.agents()[0]; o.openDesk(a && a.agentId); const s = o.getState(); return { agent: a, panelOpen: s.panelOpen, title: document.getElementById('panelTitle').textContent, message: document.getElementById('panelMessage').textContent, reply: document.getElementById('panelReply').textContent, replyHidden: document.getElementById('panelReply').classList.contains('hidden') }; });
    check(fReload.agent && fReload.agent.note === 'Half typed mess' && fReload.agent.reply === fSent.reply && fReload.panelOpen && fReload.title === 'Remy' && fReload.message === 'Half typed mess' && fReload.reply === fSent.reply && !fReload.replyHidden, 'after a reload the placed agent still shows its last note and reply', JSON.stringify(fReload));
    check(errorsFeedBuild.length === 0, 'feed build page with a placed agent has no uncaught errors', errorsFeedBuild.join(' | '));
    await fbp.close();
    await feedBuildCtx.close();

    // ---------- 10b. Build tray on a phone viewport ----------
    console.log('\n[10b] Build tray on a phone (390x844 portrait, 844x390 landscape)');
    const buildPhoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await buildPhoneCtx.route('**/live/freebuff.json*', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ updatedAt: new Date().toISOString(), source: 'freebuff', projects: [] })
    }));
    const errorsBuildPhone = [];
    const pp = await openGame(buildPhoneCtx, pageUrl, errorsBuildPhone);
    await waitFor(() => pp.evaluate(() => window.__office.getState().badgeMode === 'demo'), 'demo mode for phone build tests', 8000);
    const tapSel = async (sel) => { const b = await pp.locator(sel).boundingBox(); await pp.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    const touchLayout = await pp.evaluate(() => { const b = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, text: document.getElementById(id).textContent.trim() }; }; return { build: b('touchBuild'), stick: b('touchStick'), use: b('touchUse'), act: b('touchAct'), vw: innerWidth, vh: innerHeight, visible: getComputedStyle(document.getElementById('touchControls')).display !== 'none' }; });
    const hitsP = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    check(touchLayout.visible && touchLayout.build.text === 'BUILD' && touchLayout.build.w >= 44 && touchLayout.build.h >= 44 && touchLayout.build.l >= 0 && touchLayout.build.r <= touchLayout.vw && touchLayout.build.t >= 0 && touchLayout.build.b <= touchLayout.vh && !hitsP(touchLayout.build, touchLayout.stick) && !hitsP(touchLayout.build, touchLayout.use), 'the phone shows a clear BUILD button next to USE and ACT', JSON.stringify(touchLayout.build));
    const pStartBox = await pp.locator('#startBtn').boundingBox();
    await pp.touchscreen.tap(pStartBox.x + pStartBox.width / 2, pStartBox.y + pStartBox.height / 2);
    await waitFor(() => pp.evaluate(() => window.__office.getState().playing === true), 'touch play after CLOCK IN for build tests', 4000);
    await pp.evaluate(() => { const o = window.__office; o.debugTeleport(0, 22, 0, 0); o.step(0.05); });
    const pitchBeforeBuild = await pp.evaluate(() => window.__office.getState().player.pitch);
    await tapSel('#touchBuild');
    const pOpen = await pp.evaluate(() => { const o = window.__office; const tray = document.getElementById('buildTray'); const tr = tray.getBoundingClientRect(); const close = document.getElementById('buildClose').getBoundingClientRect(); const items = [...document.querySelectorAll('.build-item')].map((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); const cv = b.querySelector('canvas').getBoundingClientRect(); return { kind: b.dataset.kind, text: b.textContent.trim(), w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right, fs: parseFloat(cs.fontSize), icon: cv.width }; }); return { open: o.build.isOpen(), playing: o.getState().playing, body: document.body.classList.contains('build-open'), touchDisplay: getComputedStyle(document.getElementById('touchControls')).display, pitch: o.getState().player.pitch, tray: { top: tr.top, bottom: tr.bottom, h: tr.height, left: tr.left, right: tr.right, scrollH: tray.scrollHeight, clientH: tray.clientHeight }, close: { w: close.width, h: close.height, top: close.top, bottom: close.bottom, text: document.getElementById('buildClose').textContent.trim() }, items, vw: innerWidth, vh: innerHeight }; });
    check(pOpen.open && !pOpen.playing && pOpen.body && pOpen.touchDisplay === 'none' && pOpen.pitch < -0.4, 'tapping BUILD on the phone opens the tray, pauses walking and folds the touch controls away', JSON.stringify({ open: pOpen.open, playing: pOpen.playing, touchDisplay: pOpen.touchDisplay, pitch: pOpen.pitch }));
    check(pOpen.items.length === 7 && pOpen.items.every((it, i) => it.text === ['Chair', 'Desk', 'Plant', 'Box', 'PC Tower', 'Couch', 'Agent Worker'][i] && it.w >= 100 && it.h >= 56 && it.fs >= 15 && it.icon >= 40 && it.top >= 0 && it.bottom <= pOpen.vh && it.left >= 0 && it.right <= pOpen.vw), 'the phone tray shows seven big items with big labels, all on screen', JSON.stringify(pOpen.items.map((it) => ({ t: it.text, w: Math.round(it.w), h: Math.round(it.h), fs: it.fs, icon: Math.round(it.icon) }))));
    check(pOpen.close.text === 'DONE' && pOpen.close.w >= 80 && pOpen.close.h >= 48 && pOpen.close.top >= 0 && pOpen.close.bottom <= pOpen.vh, 'the phone tray has one big DONE button to close it', JSON.stringify(pOpen.close));
    check(pOpen.tray.scrollH <= pOpen.tray.clientH + 1 && pOpen.tray.top >= pOpen.vh * 0.4 && pOpen.tray.left >= 4 && pOpen.tray.right <= pOpen.vw - 4, 'the phone tray has no clutter or scrolling and leaves the top of the view clear', JSON.stringify(pOpen.tray));
    const pReset = await pp.evaluate(() => { const r = document.getElementById('buildReset').getBoundingClientRect(); const d = document.getElementById('buildClose').getBoundingClientRect(); return { text: document.getElementById('buildReset').textContent.trim(), w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right, gap: d.left - r.right, vh: innerHeight, vw: innerWidth }; });
    check(pReset.text === 'RESET' && pReset.h >= 44 && pReset.w >= 56 && pReset.top >= 0 && pReset.bottom <= pReset.vh && pReset.left >= 0 && pReset.right <= pReset.vw && pReset.gap >= 4, 'the phone tray has a small RESET button next to DONE', JSON.stringify(pReset));
    await tapSel('.build-item[data-kind="plant"]');
    const pFloorPt = await pp.evaluate(() => { const o = window.__office; o.step(0.05); return o.build.projectFloor(0, 16); });
    const plantTapClear = pFloorPt.y < pOpen.tray.top;
    await pp.touchscreen.tap(pFloorPt.x, pFloorPt.y);
    const pPlaced = await pp.evaluate(() => { const o = window.__office; const i = o.build.info(); return { count: i.count, selected: i.selected, row: !document.getElementById('buildSelection').classList.contains('hidden'), selName: document.getElementById('buildSelName').textContent }; });
    check(plantTapClear && pPlaced.count === 1 && pPlaced.selected && pPlaced.selected.kind === 'plant' && pPlaced.selected.floor === 0 && Math.abs(pPlaced.selected.z - 16) < 1.5 && pPlaced.row && pPlaced.selName === 'Plant', 'tapping a tray item and then the floor places the plant on the phone', JSON.stringify(pPlaced));
    await tapSel('#buildClose');
    const pClosed = await pp.evaluate(() => { const o = window.__office; return { open: o.build.isOpen(), playing: o.getState().playing, body: document.body.classList.contains('build-open'), touchDisplay: getComputedStyle(document.getElementById('touchControls')).display, trayHidden: document.getElementById('buildTray').classList.contains('hidden'), pitch: o.getState().player.pitch }; });
    check(!pClosed.open && pClosed.playing && !pClosed.body && pClosed.touchDisplay !== 'none' && pClosed.trayHidden && Math.abs(pClosed.pitch - pitchBeforeBuild) < 0.02, 'one tap on DONE closes the tray and returns to play on the phone', JSON.stringify(pClosed));

    await tapSel('#touchBuild');
    await pp.evaluate(() => { const o = window.__office; const p = o.build.items()[0]; o.build.select(p.id); });
    await tapSel('#buildMove');
    const pMoving = await pp.evaluate(() => { const o = window.__office; const tray = document.getElementById('buildTray').getBoundingClientRect(); return { moveMode: o.build.info().moveMode, cls: document.getElementById('buildTray').classList.contains('moving'), trayTop: tray.top, itemsDisplay: getComputedStyle(document.getElementById('buildItems')).display }; });
    check(pMoving.moveMode && pMoving.cls && pMoving.itemsDisplay === 'none' && pMoving.trayTop >= 430, 'on a phone, Move folds the tray to a small bar so the floor is easy to tap', JSON.stringify(pMoving));
    const pMovePt = await pp.evaluate(() => { const o = window.__office; o.step(0.05); return o.build.projectFloor(2.5, 15); });
    await pp.touchscreen.tap(pMovePt.x, pMovePt.y);
    const phMoved = await pp.evaluate(() => { const o = window.__office; const s = o.build.info().selected; return { kind: s.kind, x: s.x, z: s.z, moveMode: o.build.info().moveMode }; });
    check(phMoved.kind === 'plant' && !phMoved.moveMode && Math.abs(phMoved.x - 2.5) < 1.3 && Math.abs(phMoved.z - 15) < 1.3, 'tapping the floor moves the plant on the phone', JSON.stringify(phMoved));
    await tapSel('.build-item[data-kind="agent"]');
    const pAgentPt = await pp.evaluate(() => { const o = window.__office; o.step(0.05); return o.build.projectFloor(-2, 17); });
    await pp.touchscreen.tap(pAgentPt.x, pAgentPt.y);
    const pAgent = await pp.evaluate(() => { const o = window.__office; const i = o.build.info(); const input = document.getElementById('buildAgentName'); const talk = document.getElementById('buildTalk').getBoundingClientRect(); const ir = input.getBoundingClientRect(); return { selected: i.selected, agents: o.build.agents().length, workers: o.getState().workers, row: !document.getElementById('buildAgentRow').classList.contains('hidden'), inputVal: input.value, inputRect: { w: ir.width, h: ir.height }, talk: { w: talk.width, h: talk.height, bottom: talk.bottom, top: talk.top }, vh: innerHeight }; });
    check(pAgent.selected && pAgent.selected.kind === 'agent' && pAgent.agents === 1 && pAgent.workers === 17 && pAgent.row && pAgent.inputVal === 'Agent 1', 'placing an agent on the phone adds one sandbox worker, not a desk worker', JSON.stringify({ selected: pAgent.selected, agents: pAgent.agents, workers: pAgent.workers }));
    check(pAgent.inputRect.h >= 44 && pAgent.inputRect.w >= 200 && pAgent.talk.h >= 48 && pAgent.talk.w >= 100 && pAgent.talk.top >= 0 && pAgent.talk.bottom <= pAgent.vh, 'the phone shows a big name box and Talk button for the selected agent', JSON.stringify({ input: pAgent.inputRect, talk: pAgent.talk }));
    await pp.fill('#buildAgentName', 'Sam');
    const pNamed = await pp.evaluate(() => { const o = window.__office; return { name: o.build.info().selected.name, agent: o.build.agents()[0].name, selName: document.getElementById('buildSelName').textContent }; });
    check(pNamed.name === 'Sam' && pNamed.agent === 'Sam' && pNamed.selName === 'Sam', 'typing a name on the phone renames the agent', JSON.stringify(pNamed));
    await tapSel('#buildTalk');
    const pTalk = await pp.evaluate(() => { const o = window.__office; const s = o.getState(); return { panelOpen: s.panelOpen, trayOpen: o.build.isOpen(), title: document.getElementById('panelTitle').textContent, meeting: s.meeting.target, panelVisible: !document.getElementById('panel').classList.contains('hidden') }; });
    check(pTalk.panelOpen && !pTalk.trayOpen && pTalk.title === 'Sam' && pTalk.meeting && pTalk.meeting.name === 'Sam' && pTalk.panelVisible, 'Talk on the phone opens the existing note box for the agent', JSON.stringify(pTalk));
    await pp.fill('#noteInput', 'Say hello to the office.');
    await tapSel('#sendNoteBtn');
    const pNote = await pp.evaluate(() => ({ feedback: document.getElementById('noteFeedback').textContent, bubbles: window.__office.getState().bubbles }));
    check(/Note delivered to Sam\./.test(pNote.feedback) && pNote.bubbles.length > 0, 'the phone note box delivers a note and the agent answers', JSON.stringify(pNote));
    await tapSel('#panelClose');
    await waitFor(() => pp.evaluate(() => window.__office.getState().playing === true && !window.__office.getState().panelOpen), 'phone play after closing the agent note box', 3000);

    await pp.setViewportSize({ width: 844, height: 390 });
    await sleep(250);
    await tapSel('#touchBuild');
    const landTray = await pp.evaluate(() => { const tray = document.getElementById('buildTray'); const r = tray.getBoundingClientRect(); const c = document.getElementById('buildClose').getBoundingClientRect(); const items = [...document.querySelectorAll('.build-item')]; const visibleItems = items.filter((b) => { const q = b.getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight && q.left >= 0 && q.right <= innerWidth && q.height >= 44; }).length; return { open: window.__office.build.isOpen(), tray: { top: r.top, bottom: r.bottom, h: r.height, left: r.left, right: r.right, scrollH: tray.scrollHeight, clientH: tray.clientHeight }, close: { top: c.top, bottom: c.bottom, h: c.height, w: c.width }, visibleItems, totalItems: items.length, vw: innerWidth, vh: innerHeight }; });
    check(landTray.open && landTray.tray.top >= 0 && landTray.tray.bottom <= landTray.vh + 1 && landTray.close.top >= 0 && landTray.close.bottom <= landTray.vh && landTray.close.h >= 44 && landTray.visibleItems === 7 && landTray.tray.scrollH <= landTray.tray.clientH + 1, 'the phone tray still fits in landscape with all seven items and DONE on screen', JSON.stringify(landTray));
    await tapSel('#buildClose');
    const landClosed = await pp.evaluate(() => ({ open: window.__office.build.isOpen(), playing: window.__office.getState().playing }));
    check(!landClosed.open && landClosed.playing, 'one tap on DONE closes the tray in landscape too', JSON.stringify(landClosed));
    check(errorsBuildPhone.length === 0, 'phone build page has no uncaught errors', errorsBuildPhone.join(' | '));
    await pp.close();
    await buildPhoneCtx.close();

    // ---------- 11. Talk: free text to a worker through the Freebuff action route ----------
    console.log('\n[11] Talk: free text to a worker through the same action route as the whip');
    const talkText = 'Please finish the report and send it to me.';
    const talkReply = 'On it, boss. The report is coming now.';
    const talkFeed = {
      updatedAt: new Date().toISOString(),
      source: 'freebuff',
      projects: [{ name: 'Talk Project', chats: [
        { id: 'talk-1', title: 'Talk chat one', status: 'working', lastMessage: 'Ready for a message.' },
        { id: 'talk-2', title: 'Talk chat two', status: 'waiting', lastMessage: 'Still waiting.' }
      ] }]
    };
    const talkRequests = [];
    let talkMode = 'ok';
    const talkCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await talkCtx.route('**/api/office*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, projects: talkFeed.projects, updatedAt: talkFeed.updatedAt }) }));
    await talkCtx.route('**/api/action', async (route) => {
      const req = route.request();
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { body = {}; }
      talkRequests.push({ method: req.method(), key: req.headers()['x-office-key'] || '', body });
      if (talkMode === 'needsSignIn') {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, step: 'gateway', needsSignIn: true, error: 'Freebuff rejected the saved sign-in cookie (HTTP 401). Sign in to freebuff.com again.' }) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: body.action, chatId: body.chatId, preset: 'free', modelName: 'DeepSeek V4.1 Flash' }) });
    });
    const errorsTalk = [];
    const talkPageUrl = `${gameUrl}/?direct=${encodeURIComponent(gameUrl)}&directkey=talkkey`;
    const tp = await openGame(talkCtx, talkPageUrl, errorsTalk);
    await waitFor(() => tp.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().workers === 2), 'the Talk office from the action site', 12000);
    const talkWorker = await tp.evaluate(() => window.__office.getState().workerList.find((w) => w.title === 'Talk chat one'));
    await tp.evaluate((id) => window.__office.openDesk(id), talkWorker.id);
    const talkPanel = await tp.evaluate(() => { const i = document.getElementById('talkInput'); const b = document.getElementById('talkSendBtn'); const r = i.getBoundingClientRect(); const br = b.getBoundingClientRect(); return { panelOpen: window.__office.getState().panelOpen, label: document.querySelector('#talkBox label').textContent, button: b.textContent.trim(), inputShown: r.width > 100 && r.height >= 64, btnShown: br.width >= 80 && br.height >= 40 }; });
    check(talkPanel.panelOpen && /Talk to this worker/.test(talkPanel.label) && talkPanel.button === 'SEND' && talkPanel.inputShown && talkPanel.btnShown, 'the worker panel has a Talk text box and a Send button', JSON.stringify(talkPanel));

    // A send that cannot happen: sign-in needed. Words stay, no tick.
    talkMode = 'needsSignIn';
    const failText = 'Do not lose these words.';
    await tp.locator('#talkInput').fill(failText);
    const failCallsBefore = talkRequests.length;
    await tp.locator('#talkSendBtn').click();
    await waitFor(() => tp.evaluate(() => document.getElementById('talkFeedback').textContent.includes('Not sent')), 'the Talk not-sent line', 5000);
    const talkFail = await tp.evaluate(() => ({ feedback: document.getElementById('talkFeedback').textContent, cls: document.getElementById('talkFeedback').className, input: document.getElementById('talkInput').value, tick: document.getElementById('talkFeedback').textContent.includes('✓'), sent: document.getElementById('talkSent').textContent, panelOpen: window.__office.getState().panelOpen }));
    check(talkRequests.length === failCallsBefore + 1 && talkFail.feedback.startsWith('Not sent.') && /sign-in cookie/.test(talkFail.feedback) && /bad/.test(talkFail.cls) && !talkFail.tick && talkFail.input === failText && talkFail.sent === '' && talkFail.panelOpen, 'a failed send shows the not-sent line, keeps his words in the box and shows no sent tick', JSON.stringify(talkFail));

    // A real send: exact text, free model, same route as the whip.
    talkMode = 'ok';
    await tp.locator('#talkInput').fill(talkText);
    await tp.locator('#talkSendBtn').click();
    await waitFor(() => tp.evaluate(() => document.getElementById('talkFeedback').textContent.includes('Sent')), 'the Talk sent tick', 5000);
    const talkSendReq = talkRequests.find((r) => r.body.action === 'message' && r.body.text === talkText);
    check(Boolean(talkSendReq) && talkSendReq.method === 'POST' && talkSendReq.body.chatId === 'talk-1' && talkSendReq.body.text === talkText && talkSendReq.body.preset === 'free', 'pressing Send posts the exact typed words to the action route on the free model', JSON.stringify(talkSendReq));
    check(Boolean(talkSendReq) && talkSendReq.key === 'talkkey', 'the action route call carries the office key', String(talkSendReq && talkSendReq.key));
    const talkSentState = await tp.evaluate(() => ({ feedback: document.getElementById('talkFeedback').textContent, cls: document.getElementById('talkFeedback').className, sent: document.getElementById('talkSent').textContent, threadHidden: document.getElementById('talkThread').classList.contains('hidden'), input: document.getElementById('talkInput').value }));
    check(talkSentState.feedback.includes('✓') && !/bad/.test(talkSentState.cls) && talkSentState.sent === talkText && !talkSentState.threadHidden && talkSentState.input === '', 'a successful send shows the sent tick and keeps his words in the panel', JSON.stringify(talkSentState));

    // The worker's reply arrives in the live office feed; a refresh must keep the panel, message and draft.
    const halfDraft = 'A second message, half typed.';
    await tp.locator('#talkInput').fill(halfDraft);
    talkFeed.projects[0].chats[0].lastMessage = talkReply;
    talkFeed.projects[0].chats.push({ id: 'talk-3', title: 'Talk chat three', status: 'done', lastMessage: 'New chat from the feed.' });
    talkFeed.projects[0].chats[1].status = 'done';
    await tp.evaluate(() => window.__office.debugRefresh());
    const afterRefresh = await tp.evaluate(() => { const s = window.__office.getState(); return { panelOpen: s.panelOpen, title: document.getElementById('panelTitle').textContent, workers: s.workers, sent: document.getElementById('talkSent').textContent, reply: document.getElementById('talkReply').textContent, replyHidden: document.getElementById('talkReplyLine').classList.contains('hidden'), draft: document.getElementById('talkInput').value, message: document.getElementById('panelMessage').textContent }; });
    check(afterRefresh.panelOpen && afterRefresh.title === 'Talk chat one' && afterRefresh.workers === 3 && afterRefresh.sent === talkText && afterRefresh.reply === talkReply && !afterRefresh.replyHidden && afterRefresh.message === talkReply, 'a feed refresh keeps the panel open and shows the worker reply from the feed next to his message', JSON.stringify(afterRefresh));
    check(afterRefresh.panelOpen && afterRefresh.draft === halfDraft, 'a feed refresh keeps the half-typed Talk words in the box', afterRefresh.draft);
    await tp.evaluate(() => window.__office.debugRefresh());
    const afterSameRefresh = await tp.evaluate(() => { const s = window.__office.getState(); return { panelOpen: s.panelOpen, title: document.getElementById('panelTitle').textContent, sent: document.getElementById('talkSent').textContent, reply: document.getElementById('talkReply').textContent, draft: document.getElementById('talkInput').value }; });
    check(afterSameRefresh.panelOpen && afterSameRefresh.title === 'Talk chat one' && afterSameRefresh.sent === talkText && afterSameRefresh.reply === talkReply && afterSameRefresh.draft === halfDraft, 'a second refresh with the same layout keeps the Talk words, message, reply and draft on screen', JSON.stringify(afterSameRefresh));

    // The existing whip and promote actions still use the same route.
    const curTalkWorker = await tp.evaluate(() => window.__office.getState().workerList.find((w) => w.title === 'Talk chat one'));
    await tp.evaluate((id) => window.__office.hitWorker(id, 'whip'), curTalkWorker.id);
    await waitFor(() => talkRequests.some((r) => r.body.action === 'whip'), 'the whip action on the same route', 5000);
    const whipReq = talkRequests.find((r) => r.body.action === 'whip');
    check(Boolean(whipReq) && whipReq.method === 'POST' && whipReq.body.chatId === 'talk-1', 'a whip still posts action "whip" through the same action route', JSON.stringify(whipReq));
    await tp.evaluate((id) => { const orig = Math.random; Math.random = () => 0.9; try { return window.__office.hitWorker(id, 'stamp'); } finally { Math.random = orig; } }, curTalkWorker.id);
    await waitFor(() => talkRequests.some((r) => r.body.action === 'promote'), 'the promote action on the same route', 5000);
    const promoteReq = talkRequests.find((r) => r.body.action === 'promote');
    check(Boolean(promoteReq) && promoteReq.method === 'POST' && promoteReq.body.chatId === 'talk-1' && promoteReq.body.preset === 'powerful', 'a PROMOTED stamp still posts action "promote" with the powerful preset through the same action route', JSON.stringify(promoteReq));
    await tp.close();
    await talkCtx.close();

    // With no Freebuff link, Talk stays honest: no route call, a not-sent line, words kept.
    const noLinkFeed = { updatedAt: new Date().toISOString(), source: 'freebuff', projects: [{ name: 'No Link', chats: [{ id: 'nl-1', title: 'No link chat', status: 'working', lastMessage: 'No link here.' }] }] };
    const noLinkActionCalls = [];
    const noLinkCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await noLinkCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(noLinkFeed) }));
    await noLinkCtx.route('**/api/action*', (route) => { noLinkActionCalls.push(route.request().url()); return route.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false}' }); });
    const errorsNoLink = [];
    const nlp = await openGame(noLinkCtx, pageUrl, errorsNoLink);
    await waitFor(() => nlp.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'the no-link feed', 10000);
    await nlp.evaluate(() => { const o = window.__office; o.openDesk(o.getState().workerList[0].id); });
    const nlText = 'Anyone there?';
    await nlp.locator('#talkInput').fill(nlText);
    await nlp.locator('#talkSendBtn').click();
    await waitFor(() => nlp.evaluate(() => document.getElementById('talkFeedback').textContent.includes('Not sent')), 'the no-link not-sent line', 3000);
    const noLinkRes = await nlp.evaluate(() => ({ feedback: document.getElementById('talkFeedback').textContent, cls: document.getElementById('talkFeedback').className, input: document.getElementById('talkInput').value, sent: document.getElementById('talkSent').textContent, tick: document.getElementById('talkFeedback').textContent.includes('✓'), panelOpen: window.__office.getState().panelOpen }));
    check(/^Not sent\./.test(noLinkRes.feedback) && /link is not set up/.test(noLinkRes.feedback) && /bad/.test(noLinkRes.cls) && noLinkRes.input === nlText && noLinkRes.sent === '' && !noLinkRes.tick && noLinkRes.panelOpen && noLinkActionCalls.length === 0, 'with no Freebuff link the Talk box says it did not send, keeps his words and calls no route', JSON.stringify({ noLinkRes, calls: noLinkActionCalls.length }));
    await nlp.close();
    await noLinkCtx.close();

    // ---------- 11b. Link gate: whip and Talk print a plain line and disable their buttons when Direct Link is signed out ----------
    console.log('\n[11b] Link gate: whip and Talk need a signed-in Direct Link');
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
    const gp = await openGame(gateCtx, `${gameUrl}/?direct=${encodeURIComponent(gameUrl)}&directkey=gatekey`, errorsGate);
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
    const sp = await openGame(signedCtx, `${gameUrl}/?direct=${encodeURIComponent(gameUrl)}&directkey=signedkey`, errorsSignedIn);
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

    // Phone layout: big Talk box and Send button, touch send, reply after refresh.
    const phoneFeed = { updatedAt: new Date().toISOString(), source: 'freebuff', projects: [{ name: 'Talk Phone', chats: [{ id: 'tp-1', title: 'Phone talk chat', status: 'working', lastMessage: 'Ready on the phone.' }] }] };
    const phoneRequests = [];
    const errorsTalkPhone = [];
    const talkPhoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await talkPhoneCtx.route('**/api/office*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, projects: phoneFeed.projects, updatedAt: phoneFeed.updatedAt }) }));
    await talkPhoneCtx.route('**/api/action', async (route) => {
      const req = route.request();
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { body = {}; }
      phoneRequests.push({ method: req.method(), key: req.headers()['x-office-key'] || '', body });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: body.action, chatId: body.chatId, preset: 'free' }) });
    });
    const talkPhoneUrl = `${gameUrl}/?direct=${encodeURIComponent(gameUrl)}&directkey=phonekey`;
    const tpp = await openGame(talkPhoneCtx, talkPhoneUrl, errorsTalkPhone);
    await waitFor(() => tpp.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().workers === 1), 'the phone Talk office from the action site', 12000);
    await tpp.evaluate(() => { const o = window.__office; o.openDesk(o.getState().workerList[0].id); document.getElementById('talkBox').scrollIntoView({ block: 'end' }); });
    await sleep(150);
    const talkPhoneBox = await tpp.evaluate(() => { const i = document.getElementById('talkInput'); const b = document.getElementById('talkSendBtn'); const ir = i.getBoundingClientRect(); const br = b.getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(i).fontSize), iw: ir.width, ih: ir.height, bw: br.width, bh: br.height, itop: ir.top, bbottom: br.bottom, vw: innerWidth, vh: innerHeight }; });
    check(talkPhoneBox.fs >= 16 && talkPhoneBox.iw >= 280 && talkPhoneBox.ih >= 80 && talkPhoneBox.bw >= 120 && talkPhoneBox.bh >= 48 && talkPhoneBox.itop >= 0 && talkPhoneBox.bbottom <= talkPhoneBox.vh, 'the phone Talk box has big touch-friendly text and a big Send button, on screen', JSON.stringify(talkPhoneBox));
    const phoneText = 'Call me when the report is ready.';
    await tpp.locator('#talkInput').fill(phoneText);
    await tpp.locator('#talkSendBtn').scrollIntoViewIfNeeded();
    const phoneSendBox = await tpp.locator('#talkSendBtn').boundingBox();
    await tpp.touchscreen.tap(phoneSendBox.x + phoneSendBox.width / 2, phoneSendBox.y + phoneSendBox.height / 2);
    await waitFor(() => tpp.evaluate(() => document.getElementById('talkFeedback').textContent.includes('✓')), 'the phone Talk sent tick', 5000);
    const phoneReq = phoneRequests.find((r) => r.body.action === 'message');
    check(Boolean(phoneReq) && phoneReq.body.chatId === 'tp-1' && phoneReq.body.text === phoneText && phoneReq.body.preset === 'free' && phoneReq.key === 'phonekey', 'tapping Send on the phone posts the exact words to the action route', JSON.stringify(phoneReq));
    phoneFeed.projects[0].chats[0].lastMessage = 'Will do, boss.';
    await tpp.evaluate(() => window.__office.debugRefresh());
    const phoneAfter = await tpp.evaluate(() => ({ panelOpen: window.__office.getState().panelOpen, title: document.getElementById('panelTitle').textContent, sent: document.getElementById('talkSent').textContent, reply: document.getElementById('talkReply').textContent }));
    check(phoneAfter.panelOpen && phoneAfter.title === 'Phone talk chat' && phoneAfter.sent === phoneText && phoneAfter.reply === 'Will do, boss.', 'the phone keeps the sent words and shows the worker reply after a feed refresh', JSON.stringify(phoneAfter));
    await tpp.close();
    await talkPhoneCtx.close();

    // A slow Talk send to one worker must not show on another desk or clear that desk's draft.
    const crossFeed = { updatedAt: new Date().toISOString(), source: 'freebuff', projects: [{ name: 'Cross Desk', chats: [
      { id: 'cx-1', title: 'Cross chat one', status: 'working', lastMessage: 'Ready one.' },
      { id: 'cx-2', title: 'Cross chat two', status: 'working', lastMessage: 'Ready two.' }
    ] }] };
    const crossCalls = [];
    let releaseCrossSend = null;
    const errorsCross = [];
    const crossCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await crossCtx.route('**/api/office*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, projects: crossFeed.projects, updatedAt: crossFeed.updatedAt }) }));
    await crossCtx.route('**/api/action', async (route) => {
      const req = route.request();
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { body = {}; }
      crossCalls.push(body);
      await new Promise((resolve) => { releaseCrossSend = resolve; });
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: body.action, chatId: body.chatId, preset: 'free' }) });
    });
    const crossPage = await openGame(crossCtx, talkPhoneUrl, errorsCross);
    await waitFor(() => crossPage.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().workers === 2), 'the cross-desk Talk office', 12000);
    const crossIds = await crossPage.evaluate(() => window.__office.getState().workerList.map((w) => ({ id: w.id, title: w.title })));
    const crossOne = crossIds.find((w) => w.title === 'Cross chat one');
    const crossTwo = crossIds.find((w) => w.title === 'Cross chat two');
    await crossPage.evaluate((id) => window.__office.openDesk(id), crossOne.id);
    await waitFor(() => crossPage.evaluate(() => window.__office.getState().panelOpen === true), 'the first cross-desk worker panel', 3000);
    const crossWords = 'This message is for chat one.';
    await crossPage.locator('#talkInput').fill(crossWords);
    await crossPage.locator('#talkSendBtn').scrollIntoViewIfNeeded();
    const crossSendBox = await crossPage.locator('#talkSendBtn').boundingBox();
    await crossPage.touchscreen.tap(crossSendBox.x + crossSendBox.width / 2, crossSendBox.y + crossSendBox.height / 2);
    await waitFor(() => crossCalls.length === 1, 'the slow Talk send to start', 5000);
    await crossPage.evaluate(() => { document.getElementById('panelClose').click(); });
    await waitFor(() => crossPage.evaluate(() => window.__office.getState().panelOpen === false), 'the panel to close during the slow send', 3000);
    await crossPage.evaluate((id) => window.__office.openDesk(id), crossTwo.id);
    await waitFor(() => crossPage.evaluate(() => window.__office.getState().panelOpen === true), 'the second cross-desk worker panel', 3000);
    const crossDraft = 'Half-typed words for chat two.';
    await crossPage.locator('#talkInput').fill(crossDraft);
    if (releaseCrossSend) releaseCrossSend();
    await sleep(500);
    const crossAfter = await crossPage.evaluate(() => ({
      title: document.getElementById('panelTitle').textContent,
      input: document.getElementById('talkInput').value,
      feedback: document.getElementById('talkFeedback').textContent,
      sent: document.getElementById('talkSent').textContent,
      threadHidden: document.getElementById('talkThread').classList.contains('hidden')
    }));
    check(crossCalls.length === 1 && crossCalls[0].chatId === 'cx-1' && crossAfter.title === 'Cross chat two' && crossAfter.threadHidden && crossAfter.sent === '' && crossAfter.input === crossDraft && crossAfter.feedback === '', 'a slow Talk send to one worker does not show on another desk or clear its draft', JSON.stringify({ calls: crossCalls.map((c) => c.chatId), crossAfter }));
    await crossPage.evaluate((id) => { document.getElementById('panelClose').click(); window.__office.openDesk(id); }, crossOne.id);
    await waitFor(() => crossPage.evaluate(() => window.__office.getState().panelOpen === true && document.getElementById('panelTitle').textContent === 'Cross chat one'), 'the first cross-desk worker panel again', 3000);
    const crossBack = await crossPage.evaluate(() => ({ title: document.getElementById('panelTitle').textContent, sent: document.getElementById('talkSent').textContent, threadHidden: document.getElementById('talkThread').classList.contains('hidden') }));
    check(crossBack.title === 'Cross chat one' && crossBack.sent === crossWords && !crossBack.threadHidden, 'the slow Talk message is still shown on the worker it was sent to', JSON.stringify(crossBack));
    await crossPage.close();
    await crossCtx.close();
    check(errorsTalk.length === 0 && errorsNoLink.length === 0 && errorsTalkPhone.length === 0 && errorsGate.length === 0 && errorsSignedIn.length === 0 && errorsCross.length === 0, 'the Talk pages have no uncaught errors', [...errorsTalk, ...errorsNoLink, ...errorsTalkPhone, ...errorsGate, ...errorsSignedIn, ...errorsCross].join(' | '));

    // ---------- 12. Basement: local (on-computer) chats in a damp basement ----------
    console.log('\n[12] Basement: local chats on a damp floor below the office');
    const bNow = Date.now();
    const hrsAgo = (h) => new Date(bNow - h * 3600000).toISOString();
    const basementFeed = {
      updatedAt: new Date().toISOString(),
      source: 'freebuff',
      projects: [
        { name: 'Above Ground', chats: [{ id: 'ag-1', title: 'Above ground chat', status: 'working', lastMessage: 'Upstairs.', updated: hrsAgo(0.2) }] },
        { name: 'On-Computer Notes', project: { local: true }, chats: [
          { id: 'loc-1', title: 'Local chat one', status: 'working', lastMessage: 'In the basement.', updated: hrsAgo(5.2) },
          { id: 'loc-2', title: 'Local chat two', status: 'done', lastMessage: 'Down here.', updated: hrsAgo(26.1) },
          { id: 'loc-3', title: 'Local chat three', status: 'waiting', lastMessage: 'Damp.', updated: hrsAgo(0.4) }
        ] }
      ]
    };
    const localChatsInFeed = basementFeed.projects.filter((p) => p.project && p.project.local === true).reduce((n, p) => n + p.chats.length, 0);
    const errorsBasement = [];
    const basementCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await basementCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(basementFeed) }));
    const bpg = await openGame(basementCtx, pageUrl, errorsBasement);
    await waitFor(() => bpg.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().workers === 4), 'the basement feed office', 12000);
    await bpg.evaluate(() => { const o = window.__office; o.debugFallback(); o.step(0.05); });

    const baseInfo = await bpg.evaluate(() => {
      const o = window.__office;
      const s = o.getState();
      const b = o.basement();
      return { state: s, basement: b, signs: o.getDeskSigns(), extras: o.getExtras() };
    });
    const localTitles = ['Local chat one', 'Local chat two', 'Local chat three'];
    const localWorkers = baseInfo.state.workerList.filter((w) => localTitles.includes(w.title));
    check(localWorkers.length === 3 && localWorkers.every((w) => w.floor === 3 && w.basement === true), 'every local chat worker stands on the basement floor', JSON.stringify(localWorkers));
    check(!baseInfo.state.projects.some((p) => p.name === 'On-Computer Notes') && !baseInfo.state.rooms.some((r) => r.name === 'On-Computer Notes') && baseInfo.basement.inDepartments === 0, 'local chats sit in the basement and not in a department room', JSON.stringify({ projects: baseInfo.state.projects.map((p) => p.name), inDepts: baseInfo.basement.inDepartments }));
    check(baseInfo.state.projects.length === 1 && baseInfo.state.projects[0].name === 'Above Ground' && baseInfo.state.workerList.find((w) => w.title === 'Above ground chat').floor !== 3, 'the upstairs project still uses its department room', JSON.stringify(baseInfo.state.projects));
    check(baseInfo.basement.count === localChatsInFeed && baseInfo.basement.localChats === localChatsInFeed && baseInfo.state.basementWorkers === localChatsInFeed, 'the basement worker count matches the local chats in the feed', JSON.stringify({ count: baseInfo.basement.count, localChats: baseInfo.basement.localChats, feed: localChatsInFeed }));
    check(baseInfo.extras.basementFloor && baseInfo.extras.basementFloor.level === 3 && baseInfo.extras.basementFloor.name === 'Basement' && baseInfo.extras.basementFloor.short === 'B' && baseInfo.extras.basementFloor.baseY < 0 && baseInfo.extras.floors.length === 3, 'the basement is a fourth floor below the office, reported beside the original three floors', JSON.stringify({ basement: baseInfo.extras.basementFloor, floors: baseInfo.extras.floors.length }));
    check(baseInfo.signs.filter((s) => s.floor === 3).length === 3 && baseInfo.basement.workers.every((w) => w.deskSign && w.name.trim().length > 2 && w.job.trim().length > 2), 'every basement worker keeps a desk sign with a name and a job', JSON.stringify(baseInfo.basement.workers.map((w) => w.name)));
    const staleByTitle = Object.fromEntries(baseInfo.basement.workers.map((w) => [w.title, { hours: w.hoursSinceMove, text: w.staleText }]));
    check(staleByTitle['Local chat one'].hours === 5 && staleByTitle['Local chat two'].hours === 26 && staleByTitle['Local chat three'].hours === 0 && /5 h since last move/.test(staleByTitle['Local chat one'].text) && /26 h since last move/.test(staleByTitle['Local chat two'].text) && /under 1 h/.test(staleByTitle['Local chat three'].text), 'each basement desk shows how many hours since that chat last moved', JSON.stringify(staleByTitle));
    const mon = baseInfo.basement.monitors;
    check(mon.length === 3 && mon.every((m) => m.dot < -0.8 && m.facing[2] > 0.9 && m.worker[2] < m.screen[2]), 'every basement monitor faces away from its worker', JSON.stringify(mon.map((m) => ({ t: m.title, dot: Number(m.dot.toFixed(2)), f: m.facing[2] }))));
    check(mon.every((m) => m.glow && m.glowPos && m.wallZ > m.screen[2] && Math.abs(m.glowPos[2] - m.wallZ) < 0.2 && m.deskSign), 'the monitor glow lands on the wall behind each basement desk', JSON.stringify(mon.map((m) => ({ glow: m.glow, wallZ: m.wallZ, screenZ: Number(m.screen[2].toFixed(2)) }))));
    const room = baseInfo.basement.room;
    check(room && room.ceilingY < 4.5 && room.cold === true && room.puddles >= 3 && room.stains >= 2 && room.pipes >= 2 && room.drip && room.drip.animated && room.cables >= 4 && room.boiler && room.boiler.hum && room.fuseBox && room.fuseBox.hum && room.lights >= 4, 'the basement is damp, dirty and dim: low ceiling, puddles, stains, pipes, drip, cable, boiler and fuse box', JSON.stringify(room));

    // Ride the lift down to the basement with the lift panel, then ride back up.
    await bpg.evaluate(() => { const o = window.__office; o.debugFloor(0); o.debugTeleport(23.4, 23.6, 0, 0); o.step(0.1); });
    const panelAtStart = await bpg.evaluate(() => ({ panel: window.__office.lift.panel(), badge: document.getElementById('floorBadge').textContent }));
    check(panelAtStart.panel.visible && panelAtStart.panel.buttons.length === 4 && panelAtStart.panel.buttons.map((b) => b.level).join(',') === '3,0,1,2' && panelAtStart.panel.buttons.some((b) => /Basement/.test(b.text)), 'standing in the lift shows a lift panel with all four floors, including the basement', JSON.stringify(panelAtStart.panel.buttons));
    await bpg.evaluate(() => document.getElementById('liftButton-3').click());
    const rideToBasement = await bpg.evaluate(() => {
      const o = window.__office;
      let sawMoving = false;
      let minCamY = 0;
      for (let i = 0; i < 60; i++) {
        o.step(0.25);
        const s = o.getState();
        if (s.lift.phase === 'moving') sawMoving = true;
        minCamY = Math.min(minCamY, s.camera.y);
        if (s.floor === 3) break;
      }
      o.step(0.5);
      const s = o.getState();
      return { sawMoving, minCamY, state: s, badge: document.getElementById('floorBadge').textContent, prompt: document.getElementById('prompt').textContent, extras: o.getExtras(), panel: o.lift.panel() };
    });
    check(rideToBasement.sawMoving && rideToBasement.state.floor === 3 && rideToBasement.state.floorName === 'Basement' && rideToBasement.badge === 'FLOOR B · BASEMENT' && rideToBasement.state.lift.currentFloor === 3 && rideToBasement.state.lift.doorsOpen === true, 'the lift panel takes the player down to the basement floor', JSON.stringify({ floor: rideToBasement.state.floor, badge: rideToBasement.badge, lift: rideToBasement.state.lift }));
    check(Math.abs(rideToBasement.state.camera.y + 4.92) < 0.25 && rideToBasement.minCamY < -3, 'the camera goes down below the office to the basement floor height', JSON.stringify({ camY: rideToBasement.state.camera.y, minCamY: rideToBasement.minCamY }));
    check(rideToBasement.panel.visible && rideToBasement.panel.buttons.length === 4 && rideToBasement.panel.currentFloor === 3 && rideToBasement.panel.buttons.some((b) => b.level === 3 && b.current), 'the lift panel on the basement shows all floors with the basement button lit', JSON.stringify(rideToBasement.panel.buttons));
    await bpg.evaluate(() => { const o = window.__office; o.debugTeleport(23.4, 23.6, 0, 0); o.step(0.1); });
    const basementLiftPrep = await bpg.evaluate(() => ({ prompt: document.getElementById('prompt').textContent, panel: window.__office.lift.panel() }));
    check(/Take the lift to Operations/.test(basementLiftPrep.prompt) && basementLiftPrep.panel.visible && basementLiftPrep.panel.buttons.length === 4, 'in the basement the lift prompt offers the ride back up and the panel still shows every floor', basementLiftPrep.prompt);
    await bpg.evaluate(() => document.getElementById('liftButton-0').click());
    const rideUpFromBasement = await bpg.evaluate(() => {
      const o = window.__office;
      for (let i = 0; i < 60; i++) {
        o.step(0.25);
        if (o.getState().floor === 0) break;
      }
      o.step(0.5);
      const s = o.getState();
      return { state: s, badge: document.getElementById('floorBadge').textContent, extras: o.getExtras(), panel: o.lift.panel() };
    });
    check(rideUpFromBasement.state.floor === 0 && rideUpFromBasement.state.floorName === 'Operations' && rideUpFromBasement.state.lift.currentFloor === 0 && rideUpFromBasement.badge === 'FLOOR 1 · OPERATIONS' && rideUpFromBasement.extras.audio.roomLevel === 0, 'the basement lift panel rides back up to Operations', JSON.stringify({ floor: rideUpFromBasement.state.floor, badge: rideUpFromBasement.badge, roomLevel: rideUpFromBasement.extras.audio.roomLevel }));

    // Same worker model and ragdoll in the basement: a whip works down there too.
    await bpg.evaluate(() => { const o = window.__office; o.debugFloor(3); o.step(0.05); });
    const basementWhip = await bpg.evaluate(() => {
      const o = window.__office;
      const w = o.getState().workerList.find((x) => x.title === 'Local chat one');
      const hit = o.hitWorker(w.id, 'whip');
      o.step(0.2);
      const pos = o.getWorkerPositions().find((p) => p.id === w.id);
      return { hit, ragdoll: Boolean(pos.ragdoll), state: pos.state, floor: o.getState().floor, y: pos.torso[1] };
    });
    check(basementWhip.hit.ok && basementWhip.ragdoll && basementWhip.state === 'ragdoll' && basementWhip.y < 0, 'a whip in the basement works on the same worker model and ragdoll', JSON.stringify(basementWhip));
    await bpg.evaluate(() => { const o = window.__office; o.step(5); o.step(3); });
    const basementBack = await bpg.evaluate(() => {
      const o = window.__office;
      const w = o.getState().workerList.find((x) => x.title === 'Local chat one');
      const pos = o.getWorkerPositions().find((p) => p.id === w.id);
      const b = o.basement();
      return { state: pos.state, ragdoll: Boolean(pos.ragdoll), floor: w.floor, count: b.count, signs: b.workers.every((x) => x.deskSign) };
    });
    check(basementBack.state === 'desk' && !basementBack.ragdoll && basementBack.floor === 3 && basementBack.count === 3 && basementBack.signs, 'the basement worker gets back up to the same desk with the sign and name plate', JSON.stringify(basementBack));
    check(errorsBasement.length === 0, 'the basement page has no uncaught errors', errorsBasement.join(' | '));
    await bpg.close();
    await basementCtx.close();

    // ---------- 13. Real GitHub activity fallback, stale Freebuff feed, workflow files ----------
    console.log('\n[13] Real GitHub activity fallback and the github-activity workflow');
    const workflowText = await readFile(path.join(ROOT, '.github', 'workflows', 'github-activity.yml'), 'utf8');
    const collectScriptText = await readFile(path.join(ROOT, 'scripts', 'collect-activity.mjs'), 'utf8');
    check(workflowText.includes("cron: '*/15 * * * *'") && workflowText.includes('workflow_dispatch:'), 'the github-activity workflow runs every 15 minutes and has workflow_dispatch');
    check(workflowText.includes('contents: write') && workflowText.includes('secrets.GITHUB_TOKEN') && workflowText.includes('scripts/collect-activity.mjs'), 'the workflow uses the workflow token and writes real GitHub activity');
    check(!workflowText.includes('\t') && /^name: github-activity$/m.test(workflowText) && /^jobs:$/m.test(workflowText), 'the workflow file has clean top-level YAML structure and no tabs');
    check(collectScriptText.includes('https://api.github.com') && collectScriptText.includes("'ai-slaves-3d-world'") && collectScriptText.includes('pull_request'), 'the collection script reads commits, issues and pull requests from the GitHub API');

    const nowIso = new Date().toISOString();
    const staleIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const expiredIso = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const feedBase = JSON.parse(await readFile(path.join(ROOT, 'live', 'freebuff.json'), 'utf8'));
    const staleFeed = { ...feedBase, updatedAt: staleIso };
    const expiredFeed = { ...feedBase, updatedAt: expiredIso };
    const pad2 = (n) => String(n).padStart(2, '0');
    const staleDate = new Date(staleIso);
    const staleClock = `${pad2(staleDate.getUTCHours())}:${pad2(staleDate.getUTCMinutes())} UTC`;
    const activityJson = {
      updatedAt: nowIso,
      collectedAt: nowIso,
      source: 'github',
      entries: [
        { repo: 'ai-slaves-3d-world', kind: 'commit', title: 'Finish the basement lift', author: 'Thomas-Paulson', timestamp: new Date(Date.now() - 10 * 60000).toISOString(), sha: '1111111111111111111111111111111111111111', url: 'https://github.com/Thomas-Paulson/ai-slaves-3d-world/commit/1111111111111111111111111111111111111111' },
        { repo: 'ai-slaves-3d-world', kind: 'pr', title: 'Add GitHub activity workflow', author: 'Thomas-Paulson', timestamp: new Date(Date.now() - 5 * 60000).toISOString(), number: 12, url: 'https://github.com/Thomas-Paulson/ai-slaves-3d-world/pull/12' },
        { repo: 'RangeLab', kind: 'issue', title: 'Fix the antenna gain chart', author: 'Thomas-Paulson', timestamp: new Date(Date.now() - 7 * 60000).toISOString(), number: 7, url: 'https://github.com/Thomas-Paulson/RangeLab/issues/7' },
        { repo: 'betaflight-esp', kind: 'commit', title: 'Update telemetry parser', author: 'Thomas-Paulson', timestamp: new Date(Date.now() - 20 * 60000).toISOString(), sha: '2222222222222222222222222222222222222222', url: 'https://github.com/Thomas-Paulson/betaflight-esp/commit/2222222222222222222222222222222222222222' }
      ]
    };
    // A feed that is 2 hours old stays on screen as the last known Freebuff state, with an as-of note, and ignores GitHub activity.
    const staleCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await staleCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(staleFeed) }));
    await staleCtx.route('**/live/activity.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activityJson) }));
    const errorsStale = [];
    const stalePage = await openGame(staleCtx, pageUrl, errorsStale);
    await waitFor(() => stalePage.evaluate(() => window.__office.getState().badgeMode === 'feed' && window.__office.getState().feedStale === true), 'the stale Freebuff feed to stay on screen', 12000);
    const staleState = await stalePage.evaluate(() => window.__office.getState());
    check(staleState.source === 'feed' && staleState.feedSource === 'freebuff' && staleState.feedStale === true && staleState.workers === expectedChats.length && staleState.projects.length === normalProjects.length, `a feed 2 hours old keeps all ${expectedChats.length} Freebuff workers in ${normalProjects.length} departments`, JSON.stringify({ source: staleState.source, stale: staleState.feedStale, workers: staleState.workers }));
    check(staleState.feedUpdatedAt === Date.parse(staleIso), 'the stale page keeps the real feed time', String(staleState.feedUpdatedAt));
    check(!staleState.workerList.some((w) => w.title === 'Finish the basement lift'), 'the stale Freebuff page does not use the GitHub activity workers');
    check((await stalePage.locator('#modeBadge').textContent()) === 'FREEBUFF LIVE', 'the stale Freebuff page keeps the FREEBUFF LIVE badge');
    const staleLine = await stalePage.locator('#sourceLine').textContent();
    check(staleLine === `Freebuff live, as of ${staleClock}`, 'the stale header line carries the as-of time', staleLine);
    const staleOverlay = await stalePage.locator('#overlayNote').textContent();
    check(new RegExp(`FREEBUFF LIVE: ${expectedChats.length} workers in ${normalProjects.length} departments`).test(staleOverlay) && staleOverlay.includes(`as of ${staleClock}`) && /over 60 minutes old/i.test(staleOverlay), 'the stale start overlay names the last known feed and its as-of time', staleOverlay);
    check(errorsStale.length === 0, 'the stale Freebuff page has no console errors', errorsStale.join(' | '));
    await stalePage.close();
    await staleCtx.close();

    // A feed older than 24 hours falls back to real GitHub activity.
    const expiredCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await expiredCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(expiredFeed) }));
    await expiredCtx.route('**/live/activity.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activityJson) }));
    const errorsActivity = [];
    const activityPage = await openGame(expiredCtx, pageUrl, errorsActivity);
    await waitFor(() => activityPage.evaluate(() => window.__office.getState().badgeMode === 'activity'), 'the GitHub activity fallback for a feed over 24 hours old', 12000);
    const activityState = await activityPage.evaluate(() => window.__office.getState());
    check(activityState.source === 'github' && activityState.feedSource === 'github' && activityState.workers === 4, 'a Freebuff feed over 24 hours old falls back to 4 real GitHub activity workers', JSON.stringify({ source: activityState.source, workers: activityState.workers }));
    check(activityState.projects.map((p) => p.name).sort().join('|') === 'RangeLab|ai-slaves-3d-world|betaflight-esp', 'each repo becomes its own department', activityState.projects.map((p) => p.name).join('|'));
    const commitWorker = activityState.workerList.find((w) => w.title === 'Finish the basement lift');
    const prWorker = activityState.workerList.find((w) => w.title === 'Add GitHub activity workflow');
    const issueWorker = activityState.workerList.find((w) => w.title === 'Fix the antenna gain chart');
    check(Boolean(commitWorker) && commitWorker.status === 'done', 'a commit is a done worker with the real commit message on the desk', JSON.stringify(commitWorker));
    check(Boolean(prWorker) && prWorker.status === 'working' && prWorker.job, 'a pull request is a working worker with the real title', JSON.stringify(prWorker));
    check(Boolean(issueWorker) && issueWorker.status === 'working', 'an open issue is a working worker with the real title', JSON.stringify(issueWorker));
    check(!activityState.workerList.some((w) => w.title === expectedChats[0].title), 'the expired Freebuff chats are not shown');
    check((await activityPage.locator('#modeBadge').textContent()) === 'GITHUB ACTIVITY', 'the badge says GITHUB ACTIVITY');
    const activityLine = await activityPage.locator('#sourceLine').textContent();
    check(/^Real GitHub activity, collected \d\d:\d\d UTC \(.*\)$/.test(activityLine), 'the header line says real GitHub activity with the collection time', activityLine);
    const activityOverlay = await activityPage.locator('#overlayNote').textContent();
    check(/REAL GITHUB ACTIVITY: 4 workers in 3 departments/.test(activityOverlay) && /real GitHub activity collected \d\d:\d\d UTC/.test(activityOverlay), 'the start overlay says the data is real GitHub activity with the time', activityOverlay);
    check(errorsActivity.length === 0, 'the GitHub activity page has no console errors', errorsActivity.join(' | '));
    await activityPage.close();
    await expiredCtx.close();

    // No feed has ever loaded: the GitHub activity fallback still works.
    const noFeedCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await noFeedCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' }));
    await noFeedCtx.route('**/live/activity.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activityJson) }));
    const errorsNoFeedCheck = [];
    const noFeedPage = await openGame(noFeedCtx, pageUrl, errorsNoFeedCheck);
    await waitFor(() => noFeedPage.evaluate(() => window.__office.getState().badgeMode === 'activity'), 'the GitHub activity fallback when no feed ever loaded', 12000);
    const noFeedState = await noFeedPage.evaluate(() => window.__office.getState());
    check(noFeedState.source === 'github' && noFeedState.workers === 4 && !noFeedState.feedStale && (await noFeedPage.locator('#modeBadge').textContent()) === 'GITHUB ACTIVITY', 'with no Freebuff feed ever loaded, GitHub activity is still the fallback', JSON.stringify({ source: noFeedState.source, workers: noFeedState.workers }));
    check(errorsNoFeedCheck.length === 0, 'the missing-feed activity page has no console errors', errorsNoFeedCheck.join(' | '));
    await noFeedPage.close();
    await noFeedCtx.close();

    // A fresh Freebuff feed must win over a fresh activity file and look exactly as before.
    const freshCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await freshCtx.route('**/live/freebuff.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...staleFeed, updatedAt: nowIso }) }));
    await freshCtx.route('**/live/activity.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...activityJson, entries: [{ repo: 'RangeLab', kind: 'issue', title: 'MUST NOT SHOW', author: 'Thomas-Paulson', timestamp: nowIso, number: 99 }] }) }));
    const errorsFresh = [];
    const freshPage = await openGame(freshCtx, pageUrl, errorsFresh);
    await waitFor(() => freshPage.evaluate(() => window.__office.getState().badgeMode === 'feed'), 'the fresh Freebuff feed', 12000);
    const freshState = await freshPage.evaluate(() => window.__office.getState());
    check(freshState.source === 'feed' && freshState.feedSource === 'freebuff' && freshState.workers === expectedChats.length && freshState.projects.length === normalProjects.length, `a fresh Freebuff feed wins and shows all ${expectedChats.length} chats in ${normalProjects.length} departments`, JSON.stringify({ source: freshState.source, workers: freshState.workers }));
    check((await freshPage.locator('#modeBadge').textContent()) === 'FREEBUFF LIVE', 'the fresh Freebuff page keeps the FREEBUFF LIVE badge');
    const freshLine = await freshPage.locator('#sourceLine').textContent();
    check(/^Freebuff live, updated (just now|\d+ (s|min|h) ago)$/.test(freshLine), 'the fresh Freebuff header line is unchanged', freshLine);
    check(!freshState.workerList.some((w) => w.title === 'MUST NOT SHOW'), 'fresh Freebuff data ignores the activity file');
    check(errorsFresh.length === 0, 'the fresh Freebuff page has no console errors', errorsFresh.join(' | '));
    await freshPage.close();
    await freshCtx.close();

    // ---------- 14. Small screen: phone 390x844 (touch) and desktop 1280x800 ----------
    console.log('\n[14] Phone 390x844 (touch) and desktop 1280x800: layout edges, tap selection, E actions, floor view');
    const screenUrl = process.env.BUFFY_TEST_LIVE_URL || pageUrl;
    const screenAudit = async (page) => page.evaluate(() => {
      const EDGE = 8;
      const vw = innerWidth;
      const vh = innerHeight;
      const clipRect = (el) => {
        const r = el.getBoundingClientRect();
        let l = r.left;
        let t = r.top;
        let rr = r.right;
        let b = r.bottom;
        for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (!/(hidden|auto|scroll|clip)/.test(`${cs.overflowX} ${cs.overflowY}`)) continue;
          const ar = a.getBoundingClientRect();
          l = Math.max(l, ar.left);
          t = Math.max(t, ar.top);
          rr = Math.min(rr, ar.right);
          b = Math.min(b, ar.bottom);
        }
        l = Math.max(l, 0);
        t = Math.max(t, 0);
        rr = Math.min(rr, vw);
        b = Math.min(b, vh);
        return { l, t, r: rr, b, w: rr - l, h: b - t };
      };
      const shown = (el) => {
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) !== 0;
      };
      const close = [];
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('#bubbles')) continue;
        if (!shown(el)) continue;
        const tag = el.tagName.toLowerCase();
        const isControl = ['button', 'a', 'input', 'textarea', 'select'].includes(tag);
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
        if (!isControl && !ownText) continue;
        const r = clipRect(el);
        if (r.w <= 0 || r.h <= 0) continue;
        const min = Math.min(r.l, r.t, vw - r.r, vh - r.b);
        if (min < EDGE) close.push({ tag, id: el.id, cls: String(el.className || '').slice(0, 40), text: (el.textContent || '').trim().slice(0, 30), min: Number(min.toFixed(1)), r });
      }
      const beforeX = scrollX;
      window.scrollTo(500, 0);
      const scrolledX = scrollX;
      window.scrollTo(beforeX, scrollY);
      return { vw, vh, docScrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth, scrolledX, close };
    });
    const checkScreen = async (label, viewport, touch) => {
      const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
      await ctx.route('**/live/freebuff.json*', (route) => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ updatedAt: new Date().toISOString(), source: 'freebuff', projects: [] })
      }));
      const errs = [];
      const page = await openGame(ctx, screenUrl, errs);
      await waitFor(() => page.evaluate(() => {
        const s = window.__office.getState();
        return s.workers > 0 && s.floor === 0;
      }), `workers on the ${label} screen`, 15000);
      await waitFor(() => page.evaluate(() => {
        const r = window.__office.getRenderInfo();
        return r.frames > 0 && r.calls > 0;
      }), `a rendered frame on the ${label} screen`, 20000);
      await sleep(250);

      const overlayLay = await screenAudit(page);
      check(overlayLay.docScrollW <= overlayLay.vw && overlayLay.bodyScrollW <= overlayLay.vw && overlayLay.scrolledX === 0, `${label}: the start screen never scrolls sideways`, JSON.stringify({ doc: overlayLay.docScrollW, body: overlayLay.bodyScrollW, scrolledX: overlayLay.scrolledX, vw: overlayLay.vw }));
      check(overlayLay.close.length === 0, `${label}: no control or text on the start screen sits under 8 px from the screen edge`, JSON.stringify(overlayLay.close));

      if (touch) {
        const startBox = await page.locator('#startBtn').boundingBox();
        await page.touchscreen.tap(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
      } else {
        await page.locator('#startBtn').click();
      }
      await waitFor(() => page.evaluate(() => window.__office.getState().playing === true), `play mode on the ${label} screen`, 5000);
      await sleep(250);

      const playLay = await screenAudit(page);
      check(playLay.docScrollW <= playLay.vw && playLay.bodyScrollW <= playLay.vw && playLay.scrolledX === 0, `${label}: the office never scrolls sideways`, JSON.stringify({ doc: playLay.docScrollW, body: playLay.bodyScrollW, scrolledX: playLay.scrolledX, vw: playLay.vw }));
      check(playLay.close.length === 0, `${label}: no control or text on the office screen sits under 8 px from the screen edge`, JSON.stringify(playLay.close));

      const view = await page.evaluate((point) => {
        const o = window.__office;
        const s = o.getState();
        const r = o.getRenderInfo();
        const vw = innerWidth;
        const vh = innerHeight;
        return {
          vw, vh, fov: s.camera.fov, aspect: s.camera.aspect, expectedFov: vw / vh < 0.75 ? 82 : 72,
          canvas: r.canvas, cssW: document.getElementById('game').clientWidth, cssH: document.getElementById('game').clientHeight,
          ahead: window.__projectPoint(point),
          onScreen: window.__floorSamples.filter((q) => q && q.x >= 0 && q.x <= vw && q.y >= 0 && q.y <= vh).length,
          floorTotal: window.__floorSamples.length
        };
      }, await page.evaluate(() => {
        const s = window.__office.getState();
        const cam = s.camera;
        const yaw = s.player.yaw;
        const floorY = cam.y - 1.68 + 0.05;
        const point = [s.player.x - Math.sin(yaw) * 2.5, floorY, s.player.z - Math.cos(yaw) * 2.5];
        const samples = [];
        for (let d = 2.5; d <= 5.5; d += 1) {
          for (let a = -0.4; a <= 0.401; a += 0.2) {
            const ang = yaw + a;
            samples.push([s.player.x - Math.sin(ang) * d, floorY, s.player.z - Math.cos(ang) * d]);
          }
        }
        window.__projectPoint = (p) => {
          const st = window.__office.getState();
          const vw = innerWidth;
          const vh = innerHeight;
          const tan = Math.tan((st.camera.fov * Math.PI) / 360);
          const y = st.player.yaw;
          const pt = st.player.pitch;
          const c = st.camera;
          const fwd = [-Math.sin(y) * Math.cos(pt), Math.sin(pt), -Math.cos(y) * Math.cos(pt)];
          const right = [Math.cos(y), 0, -Math.sin(y)];
          const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
          const v = [p[0] - c.x, p[1] - c.y, p[2] - c.z];
          const xc = v[0] * right[0] + v[1] * right[1] + v[2] * right[2];
          const yc = v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
          const zc = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2];
          if (zc <= 0.01) return null;
          return { x: ((xc / (zc * tan * st.camera.aspect) + 1) / 2) * vw, y: ((1 - yc / (zc * tan)) / 2) * vh };
        };
        window.__floorSamples = samples.map((p) => window.__projectPoint(p));
        return point;
      }));
      check(view.fov === view.expectedFov && Math.abs(view.aspect - view.vw / view.vh) < 0.001, `${label}: the camera keeps a full field of view for the screen shape`, JSON.stringify({ fov: view.fov, aspect: view.aspect }));
      check(view.canvas.width > 0 && view.canvas.height > 0 && view.cssW === view.vw && view.cssH === view.vh, `${label}: the 3D canvas fills the screen with no crop`, JSON.stringify({ canvas: view.canvas, css: [view.cssW, view.cssH] }));
      check(view.ahead && view.ahead.x >= 0 && view.ahead.x <= view.vw && view.ahead.y > view.vh * 0.35 && view.ahead.y < view.vh && view.onScreen >= 3, `${label}: the floor stays in view ahead of the player`, JSON.stringify({ ahead: view.ahead, onScreen: view.onScreen, total: view.floorTotal }));

      const worker = await page.evaluate(() => {
        const o = window.__office;
        const s = o.getState();
        const desks = o.getWorkerPositions().filter((x) => x.state === 'desk' && s.workerList.find((y) => y.id === x.id).floor === 0);
        for (const desk of desks) {
          o.debugTeleport(desk.torso[0], desk.torso[2] + 2.0, 0, 0);
          o.debugLookAt(desk.torso[0], desk.torso[1], desk.torso[2]);
          o.step(0.03);
          const prompt = document.getElementById('prompt').textContent;
          if (!/Talk to /.test(prompt)) continue;
          const st = o.getState();
          const wl = st.workerList.find((y) => y.id === desk.id);
          return { id: desk.id, title: wl.title, prompt, rows: o.getSceneCounts(), screen: (() => {
            const vw = innerWidth;
            const vh = innerHeight;
            const tan = Math.tan((st.camera.fov * Math.PI) / 360);
            const yaw = st.player.yaw;
            const pitch = st.player.pitch;
            const cam = st.camera;
            const fwd = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
            const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
            const up = [right[1] * fwd[2] - right[2] * fwd[1], right[2] * fwd[0] - right[0] * fwd[2], right[0] * fwd[1] - right[1] * fwd[0]];
            const v = [desk.torso[0] - cam.x, desk.torso[1] - cam.y, desk.torso[2] - cam.z];
            const xc = v[0] * right[0] + v[1] * right[1] + v[2] * right[2];
            const yc = v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
            const zc = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2];
            return { x: ((xc / (zc * tan * st.camera.aspect) + 1) / 2) * vw, y: ((1 - yc / (zc * tan)) / 2) * vh };
          })() };
        }
        return null;
      });
      check(Boolean(worker), `${label}: a desk worker stands in clear view on the ground floor`);
      check(worker.rows && worker.rows['worker-bank'] && worker.rows['worker-bank'].meshes >= 9 && worker.rows['worker-bank'].tris > 0, `${label}: workers are drawn from the shared instanced body bank`, JSON.stringify(worker.rows['worker-bank']));

      if (touch) {
        await page.touchscreen.tap(worker.screen.x, worker.screen.y);
        await waitFor(() => page.evaluate(() => window.__office.getState().panelOpen === true), `the note box from a tap on the ${label} worker`, 2000, 25);
        const sel = await page.evaluate(() => {
          const s = window.__office.getState();
          const p = document.getElementById('panel');
          const ni = document.getElementById('noteInput');
          const tb = document.getElementById('talkBox');
          const ts = document.getElementById('talkSendBtn');
          const nir = ni.getBoundingClientRect();
          const tbr = tb.getBoundingClientRect();
          const tsr = ts.getBoundingClientRect();
          return { panelOpen: s.panelOpen, workerId: s.panelWorkerId, title: document.getElementById('panelTitle').textContent, panelVisible: !p.classList.contains('hidden'), noteShown: nir.width > 0 && nir.height > 0, talkShown: !tb.classList.contains('hidden') && tbr.width > 0 && tbr.height > 0, talkBtnText: ts.textContent.trim(), talkBtnBox: tsr.width > 0 && tsr.height > 0 };
        });
        check(sel.panelOpen && sel.panelVisible && sel.workerId === worker.id, `${label}: a tap on the worker from the batched path selects that exact worker`, JSON.stringify({ got: sel.workerId, want: worker.id }));
        check(sel.title === worker.title, `${label}: the note box belongs to the tapped worker`, sel.title);
        check(sel.noteShown && sel.talkShown && sel.talkBtnText === 'SEND' && sel.talkBtnBox, `${label}: the tap opens the note box and the Talk button`, JSON.stringify({ noteShown: sel.noteShown, talkShown: sel.talkShown, btn: sel.talkBtnText }));
        await page.evaluate(() => document.getElementById('talkSendBtn').scrollIntoView({ block: 'end' }));
        await sleep(150);
        const talkBox = await page.evaluate(() => {
          const r = document.getElementById('talkSendBtn').getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight };
        });
        check(talkBox.l >= 8 && talkBox.r <= talkBox.vw - 8 && talkBox.t >= 0 && talkBox.b <= talkBox.vh - 8, `${label}: the Talk button sits clear of the screen edges`, JSON.stringify(talkBox));
        const panelLay = await screenAudit(page);
        check(panelLay.close.length === 0, `${label}: no control or text in the note box sits under 8 px from the screen edge`, JSON.stringify(panelLay.close));
        await page.locator('#panelClose').scrollIntoViewIfNeeded();
        const closeBox = await page.locator('#panelClose').boundingBox();
        await page.touchscreen.tap(closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2);
        await waitFor(() => page.evaluate(() => window.__office.getState().panelOpen === false && window.__office.getState().playing === true), `play after closing the ${label} worker note box`, 3000);
      } else {
        check(worker.prompt.startsWith('E') && /Talk to /.test(worker.prompt), `${label}: aiming at the worker shows the E Talk prompt`, worker.prompt);
        await page.keyboard.press('e');
        await waitFor(() => page.evaluate(() => window.__office.getState().panelOpen === true), `the note box from E on the ${label} worker`, 2000, 25);
        const sel = await page.evaluate(() => {
          const s = window.__office.getState();
          const ni = document.getElementById('noteInput');
          const tb = document.getElementById('talkBox');
          const ts = document.getElementById('talkSendBtn');
          const nir = ni.getBoundingClientRect();
          const tbr = tb.getBoundingClientRect();
          const tsr = ts.getBoundingClientRect();
          return { panelOpen: s.panelOpen, workerId: s.panelWorkerId, title: document.getElementById('panelTitle').textContent, noteShown: nir.width > 0 && nir.height > 0, talkShown: !tb.classList.contains('hidden') && tbr.width > 0 && tbr.height > 0, talkBtnText: ts.textContent.trim(), talkBtnBox: tsr.width > 0 && tsr.height > 0 };
        });
        check(sel.panelOpen && sel.workerId === worker.id && sel.title === worker.title, `${label}: E on the worker from the batched path opens that exact worker's note box`, JSON.stringify({ got: sel.workerId, want: worker.id }));
        check(sel.noteShown && sel.talkShown && sel.talkBtnText === 'SEND' && sel.talkBtnBox, `${label}: E opens the note box and the Talk button`, JSON.stringify({ noteShown: sel.noteShown, talkShown: sel.talkShown, btn: sel.talkBtnText }));
        const panelLay = await screenAudit(page);
        check(panelLay.close.length === 0, `${label}: no control or text in the note box sits under 8 px from the screen edge`, JSON.stringify(panelLay.close));
        await page.locator('#panelClose').click();
        await waitFor(() => page.evaluate(() => window.__office.getState().panelOpen === false && window.__office.getState().playing === true), `play after closing the ${label} worker note box`, 3000);
      }

      const liftPrep = await page.evaluate(() => {
        const o = window.__office;
        if (o.getState().floor !== 0) o.debugFloor(0);
        o.step(0.2);
        o.debugTeleport(23.4, 23.6, 0, 0);
        o.step(0.1);
        return { floor: o.getState().floor, prompt: document.getElementById('prompt').textContent };
      });
      check(liftPrep.floor === 0 && /Take the lift to Lobby & Reception/.test(liftPrep.prompt), `${label}: the lift shows its action prompt`, liftPrep.prompt);
      if (touch) {
        check(/ACT/.test(liftPrep.prompt), `${label}: the prompt shows the ACT touch button`, liftPrep.prompt);
        const actBox = await page.locator('#touchAct').boundingBox();
        await page.touchscreen.tap(actBox.x + actBox.width / 2, actBox.y + actBox.height / 2);
      } else {
        await page.keyboard.press('e');
      }
      const ride = await page.evaluate(() => {
        const o = window.__office;
        for (let i = 0; i < 48; i++) {
          o.step(0.25);
          if (o.getState().floor === 1) break;
        }
        o.step(0.5);
        const s = o.getState();
        return { floor: s.floor, name: s.floorName };
      });
      check(ride.floor === 1 && ride.name === 'Lobby & Reception', `${label}: ${touch ? 'tapping ACT' : 'pressing E'} takes the lift to the lobby`, JSON.stringify(ride));

      if (touch) {
        const phonePrep = await page.evaluate(() => {
          const o = window.__office;
          o.debugFloor(0);
          o.step(0.2);
          o.debugTeleport(-6.2, 19.8, 0, 0);
          const p = o.phones.states().find((x) => x.index === 0);
          o.phones.ring(0, 1234);
          o.step(0.25);
          o.debugLookAt(p.at.x, p.at.y + 0.13, p.at.z);
          o.step(0.05);
          return { state: o.getState().phones.find((x) => x.index === 0).state, prompt: document.getElementById('prompt').textContent };
        });
        check(phonePrep.state === 'ringing' && /Answer/.test(phonePrep.prompt), `${label}: a ringing phone shows the Answer prompt`, phonePrep.prompt);
        const actBox = await page.locator('#touchAct').boundingBox();
        await page.touchscreen.tap(actBox.x + actBox.width / 2, actBox.y + actBox.height / 2);
        const answered = await page.evaluate(() => {
          const o = window.__office;
          o.step(0.15);
          return o.getState().phones.find((x) => x.index === 0).state;
        });
        check(answered === 'active', `${label}: tapping ACT answers the ringing phone`, answered);

        await page.evaluate(() => { const o = window.__office; o.debugFloor(0); o.step(0.1); });
        const buildBox = await page.locator('#touchBuild').boundingBox();
        await page.touchscreen.tap(buildBox.x + buildBox.width / 2, buildBox.y + buildBox.height / 2);
        await waitFor(() => page.evaluate(() => window.__office.build.isOpen() === true), `the build tray on the ${label} screen`, 2000, 25);
        const buildLay = await screenAudit(page);
        check(buildLay.close.length === 0, `${label}: no control or text in the build tray sits under 8 px from the screen edge`, JSON.stringify(buildLay.close));
        const doneBox = await page.locator('#buildClose').boundingBox();
        await page.touchscreen.tap(doneBox.x + doneBox.width / 2, doneBox.y + doneBox.height / 2);
        await waitFor(() => page.evaluate(() => window.__office.build.isOpen() === false), `the build tray to close on the ${label} screen`, 2000, 25);
      }

      check(errs.length === 0, `${label}: the page has no uncaught errors`, errs.join(' | '));
      await page.close();
      await ctx.close();
    };
    await checkScreen('phone 390x844', { width: 390, height: 844 }, true);
    await checkScreen('desktop 1280x800', { width: 1280, height: 800 }, false);

    console.log(`\nAll ${passed} checks passed.`);
  } catch (err) {
    console.error(`\nFAILED: ${(err && err.stack) || err}`);
    if (bridgeProc && bridgeProc.getLog) console.error(`--- bridge log ---\n${bridgeProc.getLog()}`);
    if (gameProc && gameProc.getLog && gameProc.exitCode !== null) console.error(`--- game server log ---\n${gameProc.getLog()}`);
    process.exitCode = 1;
  } finally {
    await stopProcess(bridgeProc);
    await stopProcess(gameProc);
    if (browser) {
      try { await browser.close(); } catch { /* ignore */ }
    }
  }
}

main().catch((err) => {
  console.error('FAILED:', (err && err.stack) || err);
  process.exitCode = 1;
});
