// AI SLAVES 3D WORLD: game loop, first-person controls, tools, bridge polling and HUD.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { computeLayout, createOffice, floorHeightAt, HALL, DESK_TOP } from './world.js';
import { PropSystem } from './props.js';
import { Worker, WORKER_QUIPS, syncWorkerInstances } from './worker.js';
import { ToolView, Particles, TextPops, TOOLS } from './tools.js';
import { Sfx } from './audio.js';
import { fetchOffice, fetchLiveFeed, sendNote, sendAction, demoOffice, BRIDGE_URL, FORCE_DEMO, LIVE_FEED_REFRESH_MS, LIVE_FEED_FALLBACK_AGE_MS, DIRECT_MODE, checkLinkState } from './bridge.js';
import { createLightingRig } from './lighting.js';
import { createOfficeTower, FLOOR_BASE, FLOOR_NAMES, FLOOR_SHORT, FLOOR_EXIT_YAW, LIFT, FLOOR_COUNT, BASEMENT_FLOOR, MEETING_BUTTONS, MEETING_ROOM, ARMORY_ROOM, CORRIDOR_SIGNS, GAME_SHOP, LAUNCHER, SHOP_GAMES, BREAK_AREA, drawGameCover } from './tower.js';
import { EggSystem } from './eggs.js';
import { PhoneSystem } from './phones.js';
import { ChatterPack } from './chatter.js';
import { reportsForChat, formatReportDate, drawReportPicture, reportStatusClass } from './reports.js';
import { BuildMode, BUILD_ITEMS, BUILD_STORAGE_KEY } from './build.js';

const $ = (id) => document.getElementById(id);
const dom = {
  game: $('game'), overlay: $('overlay'), startBtn: $('startBtn'), fallbackBtn: $('fallbackBtn'),
  overlayNote: $('overlayNote'), errorBox: $('errorBox'), modeBadge: $('modeBadge'), stats: $('stats'), sourceLine: $('sourceLine'),
  floorBadge: $('floorBadge'), eggBadge: $('eggBadge'), hintStrip: $('hintStrip'),
  liftPanel: $('liftPanel'), liftButtons: $('liftButtons'),
  crosshair: $('crosshair'), hitMark: $('hitMark'), prompt: $('prompt'), toast: $('toast'),
  bubbles: $('bubbles'), fps: $('fps'), hotbar: $('hotbar'), panel: $('panel'), panelClose: $('panelClose'),
  panelStatus: $('panelStatus'), panelSite: $('panelSite'), panelTitle: $('panelTitle'),
  panelMessage: $('panelMessage'), panelReply: $('panelReply'), noteInput: $('noteInput'), sendNoteBtn: $('sendNoteBtn'),
  wakeBtn: $('wakeBtn'), noteFeedback: $('noteFeedback'), fatal: $('fatal'),
  talkInput: $('talkInput'), talkSendBtn: $('talkSendBtn'), talkFeedback: $('talkFeedback'), linkGate: $('linkGateLine'),
  talkThread: $('talkThread'), talkSent: $('talkSent'), talkReply: $('talkReply'), talkReplyLine: $('talkReplyLine'),
  touchStick: $('touchStick'), touchKnob: $('touchKnob'), touchUse: $('touchUse'), touchAct: $('touchAct'),
  reportCard: $('reportCard'), reportCount: $('reportCount'), reportShot: $('reportShot'), reportImage: $('reportImage'),
  reportStatus: $('reportStatus'), reportWorker: $('reportWorker'), reportFile: $('reportFile'), reportDate: $('reportDate'),
  reportSummary: $('reportSummary'), reportPrev: $('reportPrev'), reportNext: $('reportNext'),
  lookCard: $('lookCard'), lookClose: $('lookClose'), lookCover: $('lookCover'), lookName: $('lookName'),
  lookPrice: $('lookPrice'), lookTagline: $('lookTagline'), lookPutBack: $('lookPutBack'), lookFeedback: $('lookFeedback'),
  touchBuild: $('touchBuild'), buildTray: $('buildTray'), buildTitle: $('buildTitle'), buildClose: $('buildClose'), buildReset: $('buildReset'),
  buildItems: $('buildItems'), buildSelection: $('buildSelection'), buildSelName: $('buildSelName'), buildSelHint: $('buildSelHint'),
  buildMove: $('buildMove'), buildTurnL: $('buildTurnL'), buildTurnR: $('buildTurnR'), buildBin: $('buildBin'),
  buildAgentRow: $('buildAgentRow'), buildAgentName: $('buildAgentName'), buildRename: $('buildRename'), buildTalk: $('buildTalk'),
  buildHint: $('buildHint')
};
const slots = [...document.querySelectorAll('.slot')];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TOUCH_UI = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
if (TOUCH_UI) document.body.classList.add('touch');

function showError(err) {
  console.error('[office]', err);
  const text = err && err.stack ? err.stack : String(err);
  if (dom.fatal) {
    dom.fatal.textContent = `The office hit a snag:\n\n${text}\n\nReload the page to try again.`;
    dom.fatal.classList.remove('hidden');
  }
}
window.addEventListener('error', (event) => {
  if (!window.__office || !window.__office.ready) showError(event.error || event.message || 'Unknown error');
});
window.addEventListener('unhandledrejection', (event) => {
  if (!window.__office || !window.__office.ready) showError(event.reason || 'Unknown error');
});

// ---------- Renderer, scene, lights ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  showError(new Error('WebGL could not start in this browser. Open the game in Chrome, Edge or Firefox with hardware acceleration on.'));
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
dom.game.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// A phone held upright has a very narrow side-to-side view, so open the lens a little there.
const fovFor = () => (window.innerWidth / window.innerHeight < 0.75 ? 82 : 72);
const camera = new THREE.PerspectiveCamera(fovFor(), window.innerWidth / window.innerHeight, 0.05, 180);
camera.rotation.order = 'YXZ';
camera.position.set(0, 1.68, 23.6);
scene.add(camera);
// Lighting (Job Sim-style rig) is created in boot() before the first render.

// ---------- Physics ----------
const physics = new CANNON.World({ gravity: new CANNON.Vec3(0, -18, 0) });
physics.broadphase = new CANNON.SAPBroadphase(physics);
physics.allowSleep = true;
physics.solver.iterations = 8;
physics.defaultContactMaterial.friction = 0.42;
physics.defaultContactMaterial.restitution = 0.22;

const sfx = new Sfx();
const toolView = new ToolView(camera);
const particles = new Particles(scene);
const pops = new TextPops(scene);

const E_CONE = Math.cos(THREE.MathUtils.degToRad(17));
const TMP_FWD = new THREE.Vector3();
const TMP_A = new THREE.Vector3();
const TMP_B = new THREE.Vector3();
const TMP_C = new THREE.Vector3();
const TMP_HEAD = new THREE.Vector3();
const TMP_TORSO = new THREE.Vector3();
const TMP_LOW = new THREE.Vector3();
const TMP_NEXT = new THREE.Vector3();
const TMP_SP1 = {};
const TMP_SP2 = {};
const TMP_SP3 = {};

const state = {
  projects: [],
  layout: null,
  office: null,
  props: null,
  workers: [],
  workerById: new Map(),
  signature: '',
  badgeMode: 'demo',
  pendingCount: 0,
  selectedTool: 'whip',
  weapons: { bat: false, gun: false },
  heldBox: '',
  lookOpen: false,
  launcherLast: null,
  launcherScreenSig: '',
  meetingTargetId: '',
  meetingLast: null,
  meetingPressSeq: 0,
  meetingScreenSig: '',
  pendingSpeech: [],
  speechLog: [],
  panelOpen: false,
  panelSpot: null,
  panelWorker: null,
  reportList: [],
  reportIndex: 0,
  reportWorkerId: '',
  reportEntryKey: '',
  talkDrafts: new Map(),
  talkThreads: new Map(),
  talkSending: false,
  linkState: 'unknown',
  pointerLocked: false,
  fallback: false,
  lockFailed: false,
  startedOnce: false,
  apiPaused: false,
  liveEver: false,
  lastBridgeError: '',
  dataSource: 'demo',
  feedUpdatedAt: 0,
  feedSource: '',
  feedCollectedAt: 0,
  feedStale: false,
  nextFeedAt: 0,
  fps: 0,
  lastStatsAt: 0,
  floor: 0,
  build: null,
  tower: null,
  phones: null,
  eggs: null,
  rig: null,
  frames: 0,
  nextTalkAt: 7.5,
  nextTannoyAt: 38,
  nextKeyAt: 0,
  ambientSerial: 0
};

const player = {
  x: 0,
  z: 23.6,
  floorTarget: 0,
  floorSmooth: 0,
  yaw: 0,
  pitch: -0.07,
  walkPhase: 0,
  moveAmount: 0,
  cooldownUntil: 0,
  shake: 0,
  recoil: 0,
  sprayMist: 0,
  dragging: false,
  dragDist: 0
};

const keys = new Set();
const bubbles = [];
let simTime = 0;
let testCounter = 0;
let panelOpenAtRebuild = false;

const BADGES = {
  demo: ['badge-demo', 'DEMO OFFICE', 'No bridge found. This is a clearly marked demo office.'],
  'demo-wait': ['badge-wait', 'DEMO · WAITING FOR USERSCRIPT', 'The bridge is on, but no chats have reported yet. Demo office shown.'],
  live: ['badge-live', 'LIVE OFFICE', 'Real chats from your AI sites, through the local bridge.'],
  feed: ['badge-live', 'FREEBUFF LIVE', 'Real Freebuff chats from the live feed on this site.'],
  activity: ['badge-live', 'GITHUB ACTIVITY', 'Real GitHub activity from the public GitHub API, collected every 15 minutes.'],
  lost: ['badge-lost', 'BRIDGE LOST · LAST OFFICE', 'The bridge stopped answering. Showing the last live office.']
};

const STATUS_NAMES = { working: 'WORKING', waiting: 'WAITING', done: 'DONE', failed: 'FAILED', idle: 'IDLE' };
const QUIPS = {
  whip: ['YOWCH!', 'NOT THE WHIP!', 'I WAS TYPING!', 'MY FEELINGS!', 'OKAY, OKAY, I AM AWAKE!', 'THAT IS NOT IN MY CONTRACT!'],
  newspaper: ['HEY! I WAS READING THAT!', 'WHAP? RUDE.', 'PAPER CUT!', 'BAD HUMAN!', 'I WILL TELL BUFFY!', 'I JUST PRINTED THAT!'],
  spray: ['EEK! COLD MIST!', 'MY SCREEN IS DAMP!', 'WHO SPRAYED ME?!', 'I AM A WORKER, NOT A PLANT!', 'PSSST YOURSELF!'],
  stamp: ['DOES THIS COME WITH A RAISE?', 'I NEED A UNION!', 'NOT AGAIN!']
};
const STAMP_WORDS = {
  PROMOTED: ['PROMOTED?! I KNEW IT!', 'A PROMOTION! FINALLY!', 'DOES IT COME WITH A RAISE?', 'I AM MOVING UP IN THE WORLD!'],
  FIRED: ['FIRED?! ON A TUESDAY?!', 'I NEED A UNION!', 'NOT AGAIN!', 'I BLAME THE WHIP!']
};
const BAT_LINE_ONE = "Ow! I'm calling human resources!";
const BAT_LINE_TWO = 'Buddy, I am HR.';
const GUN_LINES = [
  'IS THAT A TOY? THAT IS NOT A TOY!',
  'OW! I AM CALLING SECURITY!',
  'I WAS COMPILING!',
  'PUT THAT CANNON AWAY!',
  'WHO BRINGS A GUN TO A STANDUP?'
];
const BUFFY_LINES = ['Keep herding, Thomas.', 'I see everything from up here.', 'Less whipping, more typing.', 'Have you tried turning them off and on again?', 'I am not angry. I am just disappointed.', 'This office runs on coffee and fear. Mostly coffee.'];
const BUFFY_HIT_LINES = ['Nice try, Thomas.', 'I sign your pay, remember?', 'Do not make me come down there.', 'Cute. Now get back to work.', 'I have a big desk and a long memory.'];
const TANNOY_LINES = [
  'Attention, AI Slaves Inc.: the coffee pot is empty. This is not a drill.',
  'Reminder: the lift is for employees and golden eggs only.',
  'Buffy wants reports of synergy by lunch. Synergy is not a report.',
  'Lost and found: one red stapler, three hopes and a lunch labeled "do not eat".',
  'The printer is low on ink, patience and morale.'
];
const WAKE_LINES = ["I'M UP! I'M UP!", 'Okay, okay, I am awake!', 'Who unplugged my nap?', 'I was dreaming of electric sheep!'];
const buffyAnchor = { getHeadWorld(target) { return state.office ? state.office.buffy.getHeadWorld(target) : target.set(0, 3.4, -23.6); } };

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function shortTitle(title, max = 44) {
  const s = String(title || 'Untitled chat');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// ---------- Small HUD helpers ----------
function toast(text, kind = '', ms = 3200) {
  if (!dom.toast) return;
  dom.toast.textContent = text;
  dom.toast.className = `toast ${kind}`.trim();
  dom.toast.classList.remove('hidden');
  dom.toast.classList.remove('pop');
  void dom.toast.offsetWidth;
  dom.toast.classList.add('pop');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => dom.toast.classList.add('hidden'), ms);
}

function hitMarker(text) {
  if (!dom.hitMark) return;
  dom.hitMark.textContent = text;
  dom.hitMark.classList.add('show');
  clearTimeout(hitMarker.timer);
  hitMarker.timer = setTimeout(() => dom.hitMark.classList.remove('show'), 260);
}

function setPrompt(kbd, text, event = false) {
  const key = `${kbd || ''}|${text}|${event ? 1 : 0}`;
  if (dom.prompt.dataset.key === key && !dom.prompt.classList.contains('hidden')) return;
  dom.prompt.dataset.key = key;
  dom.prompt.replaceChildren();
  if (kbd) {
    const k = document.createElement('kbd');
    k.textContent = TOUCH_UI && kbd === 'E' ? 'ACT' : kbd;
    dom.prompt.appendChild(k);
  }
  dom.prompt.appendChild(document.createTextNode(text));
  dom.prompt.classList.toggle('event', event);
  dom.prompt.classList.remove('hidden');
}

function hidePrompt() {
  dom.prompt.classList.add('hidden');
  dom.prompt.dataset.key = '';
}

function updateBadge() {
  const cfg = BADGES[state.badgeMode] || BADGES.demo;
  dom.modeBadge.className = `badge ${cfg[0]}`;
  dom.modeBadge.textContent = cfg[1];
  dom.modeBadge.title = cfg[2];
}

function formatAge(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return `${h} h ago`;
}

function formatCollectedClock(ms) {
  const d = new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now());
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} UTC`;
}

// One honest line that names the source of the workers and, for the live feed, how old it is.
function updateSourceLine() {
  if (!dom.sourceLine) return;
  let text = 'Demo data, no live feed or bridge';
  if (state.badgeMode === 'feed') {
    text = state.feedStale
      ? `Freebuff live, as of ${formatCollectedClock(state.feedUpdatedAt)}`
      : `Freebuff live, updated ${formatAge(Date.now() - state.feedUpdatedAt)}`;
  } else if (state.badgeMode === 'activity') {
    const when = state.feedCollectedAt || state.feedUpdatedAt;
    text = `Real GitHub activity, collected ${formatCollectedClock(when)} (${formatAge(Date.now() - when)})`;
  } else if (state.badgeMode === 'live') {
    const n = state.workers.length;
    const d = state.layout ? state.layout.departments.length : 0;
    text = `This PC bridge, ${n} worker${n === 1 ? '' : 's'} in ${d} department${d === 1 ? '' : 's'}`;
  } else if (state.badgeMode === 'lost') {
    text = 'This PC bridge, lost - showing the last live office';
  } else if (state.badgeMode === 'demo-wait') {
    text = 'Demo data, the bridge is on but no chats have reported yet';
  }
  if (dom.sourceLine.textContent !== text) dom.sourceLine.textContent = text;
  dom.sourceLine.title = text;
}

function updateFloorBadge() {
  if (dom.floorBadge) dom.floorBadge.textContent = `FLOOR ${FLOOR_SHORT[state.floor]} · ${FLOOR_NAMES[state.floor].toUpperCase()}`;
  if (dom.eggBadge) dom.eggBadge.textContent = `EGG ${state.eggs ? state.eggs.foundCount : 0}/${state.eggs ? state.eggs.count : 18}`;
}

function updateOverlayNote() {
  if (!dom.overlayNote) return;
  const n = state.workers.length;
  const d = state.layout ? state.layout.departments.length : 0;
  let note = '';
  if (state.lockFailed && !dom.overlay.classList.contains('hidden')) {
    note = 'Mouse capture was blocked here. Click the button again, or use the no-capture mode below: drag to look, F uses the tool.';
  } else if (state.badgeMode === 'feed') {
    note = state.feedStale
      ? `FREEBUFF LIVE: ${n} workers in ${d} departments. Source: Freebuff live feed, as of ${formatCollectedClock(state.feedUpdatedAt)} (last known state, over 60 minutes old).`
      : `FREEBUFF LIVE: ${n} workers in ${d} departments. Source: Freebuff live feed, updated ${formatAge(Date.now() - state.feedUpdatedAt)}.`;
  } else if (state.badgeMode === 'activity') {
    const when = state.feedCollectedAt || state.feedUpdatedAt;
    note = `REAL GITHUB ACTIVITY: ${n} workers in ${d} departments. Source: real GitHub activity collected ${formatCollectedClock(when)} (${formatAge(Date.now() - when)}).`;
  } else if (state.badgeMode === 'live') {
    note = `LIVE OFFICE: ${n} workers in ${d} departments. Source: this PC bridge.${state.pendingCount ? ` ${state.pendingCount} ${state.pendingCount === 1 ? 'note is' : 'notes are'} waiting for delivery.` : ''}`;
  } else if (state.badgeMode === 'demo-wait') {
    note = 'Bridge is on, but no chats have reported yet. Run the userscript on your AI sites. Demo office is shown for now.';
  } else if (state.badgeMode === 'lost') {
    note = 'The bridge stopped answering. Showing the last live office. Start it again with: npm start';
  } else {
    note = 'Bridge not found. A demo office is open. For your real chats, start the bridge with: npm start';
  }
  dom.overlayNote.textContent = note;
}

function updateStats() {
  if (!dom.stats) return;
  const workers = state.workers;
  const depts = state.layout ? state.layout.departments.length : 0;
  if (!workers.length) {
    dom.stats.textContent = 'No workers at their desks yet.';
    return;
  }
  let typing = 0;
  let snoozing = 0;
  let dizzy = 0;
  let awake = 0;
  for (const w of workers) {
    if (w.state === 'ragdoll') dizzy++;
    else if (w.state === 'returning') awake++;
    else if (w.effectiveMood() === 'working') typing++;
    else if (w.isSleepy()) snoozing++;
    else awake++;
  }
  const overflow = state.layout?.overflowTotal || 0;
  const inBasement = workers.filter((w) => w.spot && (w.spot.floor || 0) === BASEMENT_FLOOR).length;
  dom.stats.textContent = `${workers.length} workers · ${depts} departments · ${typing} typing · ${snoozing} snoozing${dizzy ? ` · ${dizzy} dizzy` : ''}${inBasement ? ` · ${inBasement} in basement` : ''}${overflow ? ` · +${overflow} in the cloud` : ''}`;
}

function updateFps(dt, frames) {
  updateFps.frames = (updateFps.frames || 0) + 1;
  updateFps.time = (updateFps.time || 0) + dt;
  if (updateFps.time >= 0.5) {
    state.fps = Math.round(updateFps.frames / updateFps.time);
    updateFps.frames = 0;
    updateFps.time = 0;
    if (dom.fps) dom.fps.textContent = `${state.fps} FPS · ${state.workers.length} desks`;
  }
}

// ---------- Speech bubbles ----------
function addBubble(anchor, text, kind = '') {
  if (!anchor || !dom.bubbles) return;
  if (bubbles.length >= 4) removeBubbleAt(0);
  const el = document.createElement('div');
  el.className = `speech ${kind}`.trim();
  el.textContent = text;
  dom.bubbles.appendChild(el);
  bubbles.push({ el, anchor, until: simTime + (kind === 'zzz' ? 3.0 : 3.2) });
  state.speechLog.push({ text, workerId: anchor.id || null, at: Number(simTime.toFixed(2)) });
  if (state.speechLog.length > 60) state.speechLog.shift();
}

function removeBubbleAt(i) {
  const b = bubbles[i];
  if (!b) return;
  b.el.remove();
  bubbles.splice(i, 1);
}

function clearBubbles() {
  for (const b of bubbles) b.el.remove();
  bubbles.length = 0;
}

function updateBubbles() {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    if (simTime >= b.until) {
      removeBubbleAt(i);
      continue;
    }
    const anchorFloor = b.anchor && b.anchor.spot ? (b.anchor.spot.floor || 0) : (b.anchor === buffyAnchor ? 0 : null);
    if (anchorFloor !== null && anchorFloor !== state.floor) {
      b.el.style.display = 'none';
      continue;
    }
    b.anchor.getHeadWorld(TMP_A);
    TMP_A.y += 0.12;
    TMP_A.project(camera);
    const visible = TMP_A.z > -1 && TMP_A.z < 1 && Math.abs(TMP_A.x) < 1.2 && Math.abs(TMP_A.y) < 1.25;
    if (!visible) {
      b.el.style.display = 'none';
      continue;
    }
    b.el.style.display = 'block';
    b.el.style.left = `${(TMP_A.x * 0.5 + 0.5) * window.innerWidth}px`;
    b.el.style.top = `${(-TMP_A.y * 0.5 + 0.5) * window.innerHeight - 8}px`;
  }
}

// ---------- Building / rebuilding the office ----------
function signatureOf(projects) {
  return (projects || [])
    .map((p) => [p.id, p.site, p.siteLabel || '', p.name, p.local ? 'local' : '', (p.chats || []).map((c) => `${c.id}:${c.title}`).join(',')].join('|'))
    .join('||');
}

function collidesAt(x, z) {
  const R = 0.36;
  const lift = state.tower?.lift;
  if (lift) {
    if (lift.blocksAt(x, z)) return true;
    if (state.floor > 0) return state.tower.collidesAt(state.floor, x, z, R);
  }
  const obstacles = state.office?.obstacles || [];
  const extra = state.tower?.floor0Obstacles || [];
  for (const list of [obstacles, extra]) {
    for (const o of list) {
      if (x > o.minX - R && x < o.maxX + R && z > o.minZ - R && z < o.maxZ + R) return true;
    }
  }
  return false;
}

// Keep each worker on the floor where its desk stands.
function syncWorkerVisibility() {
  for (const w of state.workers) {
    const on = (w.spot.floor || 0) === state.floor;
    if (w.state === 'ragdoll') {
      if (w.root.visible) w.root.visible = false;
      for (const m of w.ragdollMeshes) m.visible = on;
    } else {
      w.root.visible = on;
    }
  }
}

// Show only the layers of the current floor: that floor's shell, its departments, desks, workers, phones and eggs.
function applyFloorVisibility() {
  if (state.office) state.office.setVisibleFloor(state.floor);
  if (state.props) state.props.setFloor(state.floor);
  syncWorkerVisibility();
  if (state.tower) state.tower.showFloor(state.floor);
  if (state.phones) state.phones.setFloor(state.floor);
  if (state.eggs) state.eggs.setFloor(state.floor);
  if (state.build) state.build.showFloor(state.floor);
}

// Called by the lift when it arrives at a floor.
function applyFloorChange(level, opts = {}) {
  const next = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
  state.floor = next;
  if (opts.playerInside) {
    player.x = LIFT.x;
    player.z = LIFT.doorZ - 1.05;
    player.yaw = FLOOR_EXIT_YAW[next] ?? 0;
    player.pitch = -0.03;
    player.walkPhase = 0;
    player.moveAmount = 0;
  }
  player.floorTarget = 0;
  player.floorSmooth = 0;
  keys.clear();
  player.dragging = false;
  clearBubbles();
  hidePrompt();
  applyFloorVisibility();
  updateFloorBadge();
  if (sfx.started) sfx.setRoomTone(next);
  const anchor = state.tower?.getTalkAnchor(next);
  if (anchor) {
    const cat = next === 1 ? 'ambient.lobby' : 'ambient.breakroom';
    addBubble(anchor, ChatterPack.pick(cat, `${cat}-arrive-${next}-${simTime.toFixed(1)}`), '');
  }
  updateCamera();
  updateAimUi();
  updateOverlayNote();
  toast(`Floor ${FLOOR_SHORT[next]} · ${FLOOR_NAMES[next]}`, 'good', 2400);
}

function rebuildOffice() {
  const hadPanel = state.panelOpen;
  // A placed agent's note box stays open through a feed refresh, with the typed text kept.
  const panelAgent = hadPanel && state.panelWorker && state.panelWorker.spot && state.panelWorker.spot.buildAgent ? state.panelWorker : null;
  // A live worker's panel (with the Talk box, draft, message and reply) also stays open
  // through a feed refresh, as long as that chat is still in the new office.
  const panelChatId = hadPanel && state.panelWorker && state.panelWorker.chatId && !(state.panelWorker.spot && state.panelWorker.spot.buildAgent) ? String(state.panelWorker.chatId) : '';
  const keepLivePanel = Boolean(panelChatId && state.projects.some((p) => (p.chats || []).some((c) => c.id === panelChatId)));
  const keepPanel = Boolean(panelAgent && state.build && state.build.getAgent(panelAgent.id) === panelAgent) || keepLivePanel;
  if (hadPanel && !keepPanel) hidePanelNoRelock();
  if (state.lookOpen) {
    if (state.heldBox) state.tower?.shop.putBack(state.heldBox);
    hideLookCardNoRelock();
  }
  for (const w of state.workers) w.dispose();
  state.workers = [];
  state.workerById = new Map();
  if (state.props) {
    state.props.dispose();
    state.props = null;
  }
  if (state.office) {
    state.office.dispose();
    state.office = null;
  }
  clearBubbles();

  state.layout = computeLayout(state.projects);
  state.office = createOffice(scene, physics, state.layout, state.tower);
  state.props = new PropSystem(scene, physics, state.layout);
  state.workers = state.layout.spots.map((spot, i) => new Worker({
    scene,
    world: physics,
    spot,
    index: i,
    onSay: (worker, text, kind) => addBubble(worker, text, kind),
    onSit: (worker) => state.props?.resetChair(worker.spot),
    findFreeSpot: (x, z, floor) => state.office.findFreeSpot(x, z, floor)
  }));
  state.workerById = new Map(state.workers.map((w) => [w.id, w]));
  if (hadPanel && keepLivePanel) {
    const nw = state.workers.find((w) => w.chatId === panelChatId);
    if (nw) {
      state.panelWorker = nw;
      state.panelSpot = nw.spot;
      state.panelOpen = true;
      dom.panel.classList.remove('hidden');
      fillPanel(nw);
    } else {
      hidePanelNoRelock();
    }
  }
  state.signature = signatureOf(state.projects);

  // If live data moved the furniture onto the player, hop to a free spot.
  if (state.floor === 0 && collidesAt(player.x, player.z)) {
    const free = state.office.findFreeSpot(player.x, player.z);
    player.x = free.x;
    player.z = free.z;
  }
  applyFloorVisibility();
  hidePrompt();
  updateStats();
  if (hadPanel && !keepPanel && !state.fallback && !state.pointerLocked) showOverlay('pause');
}

function applyOffice(data, badgeMode) {
  const projects = data.projects || [];
  const sig = signatureOf(projects);
  const sameLayout = Boolean(state.layout) && sig === state.signature;
  state.projects = projects;
  state.badgeMode = badgeMode;
  state.pendingCount = Number(data.pendingCount) || 0;
  state.lastBridgeError = data.error || '';

  if (!sameLayout) {
    rebuildOffice();
  } else {
    for (const w of state.workers) {
      const project = projects.find((p) => p.id === w.spot.project.id);
      const chat = project?.chats.find((c) => c.id === w.chatId);
      if (chat) {
        w.setData(chat);
        if (w.spot.basement && state.props?.updateStaleTag) state.props.updateStaleTag(w.spot, chat.updated);
      }
    }
    if (state.office && state.office.updateRoomScreens) state.office.updateRoomScreens(projects);
    updateStats();
  }
  updateBadge();
  updateOverlayNote();
  updateSourceLine();
  if (state.panelOpen && state.panelWorker) {
    const cur = state.panelWorker;
    if (cur.spot && cur.spot.buildAgent && state.build && state.build.getAgent(cur.id) === cur) {
      // Placed agents are not part of the live worker list, so keep their panel open as it is.
      state.panelSpot = cur.spot;
      fillPanel(cur);
    } else {
      let w = state.workerById.get(cur.id);
      if (!w && cur.chatId) w = state.workers.find((x) => x.chatId === cur.chatId);
      if (w) {
        state.panelWorker = w;
        state.panelSpot = w.spot;
        fillPanel(w);
      } else {
        hidePanelNoRelock();
      }
    }
  }
}

let refreshInFlight = false;

async function refreshOffice(initial = false) {
  if (state.apiPaused || refreshInFlight) return;
  refreshInFlight = true;
  try {
    // 1. Live feed from this site, on load and every 30 seconds.
    const now = Date.now();
    if (initial || now >= state.nextFeedAt) {
      state.nextFeedAt = Date.now() + LIVE_FEED_REFRESH_MS;
      const feed = await fetchLiveFeed();
      if (feed.ok) {
        const isActivity = feed.source === 'github';
        state.feedUpdatedAt = feed.updatedAt;
        state.feedSource = feed.source || 'freebuff';
        state.feedCollectedAt = feed.collectedAt || feed.updatedAt;
        state.feedStale = Boolean(feed.stale) && !isActivity;
        state.dataSource = isActivity ? 'github' : 'feed';
        state.lastBridgeError = '';
        state.liveEver = true;
        if (DIRECT_MODE && feed.link) { state.linkState = feed.link; applyLinkGate(); }
        applyOffice({ projects: feed.projects, pendingCount: 0, error: '' }, isActivity ? 'activity' : 'feed');
        return;
      }
      // The feed could not be read this time. If a Freebuff feed already loaded and is under 24 hours old, keep it as the stale last known state.
      if (state.badgeMode === 'feed' && state.feedUpdatedAt && Date.now() - state.feedUpdatedAt <= LIVE_FEED_FALLBACK_AGE_MS) {
        state.feedStale = true;
        updateBadge();
        updateOverlayNote();
        updateSourceLine();
        return;
      }
      // No feed has ever loaded, or the last one is over 24 hours old, and activity is off too. Fall through to the bridge, then demo.
      state.feedStale = false;
      state.feedUpdatedAt = 0;
      state.feedSource = '';
      state.feedCollectedAt = 0;
      if (DIRECT_MODE && feed.link) { state.linkState = feed.link; applyLinkGate(); }
    } else if (state.badgeMode === 'feed' || state.badgeMode === 'activity') {
      updateSourceLine();
      return;
    }

    // 2. This PC bridge, then 3. the demo office.
    const res = await fetchOffice();
    if (!res.reachable) {
      if (initial || state.badgeMode === 'feed' || state.badgeMode === 'activity') {
        state.dataSource = 'demo';
        state.lastBridgeError = res.error || '';
        applyOffice(demoOffice(), 'demo');
      } else if (state.badgeMode === 'live' || state.badgeMode === 'demo-wait') {
        state.badgeMode = 'lost';
        state.dataSource = 'bridge';
        updateBadge();
        updateOverlayNote();
        updateSourceLine();
      }
      return;
    }
    if (!res.projects.length) {
      state.dataSource = 'demo';
      if (state.badgeMode !== 'demo-wait') applyOffice(demoOffice(), 'demo-wait');
      else updateSourceLine();
      return;
    }
    state.dataSource = 'bridge';
    state.liveEver = true;
    applyOffice({ projects: res.projects, pendingCount: res.pendingCount, error: '' }, 'live');
  } finally {
    refreshInFlight = false;
  }
}

// ---------- Overlay / pointer lock / fallback ----------
function showOverlay(kind) {
  dom.overlay.classList.remove('hidden');
  dom.startBtn.textContent = kind === 'start' ? 'CLOCK IN' : 'GET BACK TO WORK';
  dom.fallbackBtn.classList.toggle('hidden', !state.lockFailed);
  dom.errorBox.classList.add('hidden');
  updateOverlayNote();
}

function onPointerLockFailed() {
  if (state.panelOpen) return;
  state.lockFailed = true;
  showOverlay(state.startedOnce ? 'pause' : 'start');
  dom.fallbackBtn.classList.remove('hidden');
  updateOverlayNote();
  hidePrompt();
}

function requestStart() {
  sfx.start();
  if (TOUCH_UI) {
    beginFallback();
    return;
  }
  const el = renderer.domElement;
  if (!el.requestPointerLock) {
    onPointerLockFailed();
    return;
  }
  try {
    const result = el.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => onPointerLockFailed());
  } catch {
    onPointerLockFailed();
  }
}

function beginFallback() {
  state.lockFailed = true;
  state.fallback = true;
  state.startedOnce = true;
  dom.overlay.classList.add('hidden');
  keys.clear();
  player.dragging = false;
  resetTouchInput();
  sfx.start();
  hidePrompt();
  if (!TOUCH_UI) toast('No mouse capture here. Hold the left mouse button and drag to look. Press F to use the tool. WASD still walks.', '', 5600);
}

function isBuildOpen() {
  return Boolean(state.build && state.build.isOpen());
}

function isPlaying() {
  return !state.panelOpen && !state.lookOpen && !isBuildOpen() && (state.pointerLocked || state.fallback);
}

function openBuildMode() {
  if (!state.build || isBuildOpen()) return false;
  if (state.panelOpen || state.lookOpen) return false;
  if (!state.startedOnce) return false;
  keys.clear();
  player.dragging = false;
  resetTouchInput();
  hidePrompt();
  dom.overlay.classList.add('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
  // Tilt the camera down so the floor is easy to see and tap above the tray.
  state.buildPrevPitch = player.pitch;
  player.pitch = Math.min(player.pitch, -0.55);
  updateCamera();
  state.build.open();
  return true;
}

function restoreBuildPitch() {
  if (typeof state.buildPrevPitch !== 'number') return;
  player.pitch = state.buildPrevPitch;
  state.buildPrevPitch = null;
  updateCamera();
}

function closeBuildMode() {
  if (!isBuildOpen()) return false;
  state.build.close();
  restoreBuildPitch();
  hidePrompt();
  if (state.fallback || TOUCH_UI) return true;
  requestStart();
  return true;
}

function toggleBuildMode() {
  return isBuildOpen() ? closeBuildMode() : openBuildMode();
}

// Close the tray and open the normal desk panel (note box, meeting target, reports) for a sandbox agent.
function talkToBuildAgent(worker) {
  if (!worker) return;
  if (isBuildOpen()) {
    state.build.close();
    restoreBuildPitch();
    dom.overlay.classList.add('hidden');
  }
  openPanel(worker);
}

// ---------- Aiming ----------
function pickAim({ range, coneCos, kinds }) {
  camera.getWorldDirection(TMP_FWD);
  const ox = camera.position.x;
  const oy = camera.position.y;
  const oz = camera.position.z;
  let best = null;
  const consider = (kind, obj, point, bias) => {
    const dx = point.x - ox;
    const dy = point.y - oy;
    const dz = point.z - oz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > range || dist < 0.2) return;
    const dot = (dx * TMP_FWD.x + dy * TMP_FWD.y + dz * TMP_FWD.z) / dist;
    if (dot < coneCos) return;
    const score = (1 - dot) * 12 + dist * 0.018 + bias;
    if (!best || score < best.score) best = { kind, obj, point: point.clone(), score, dist };
  };
  const onOps = state.floor === 0;
  if (kinds.includes('worker')) {
    for (const w of state.workers) {
      if ((w.spot.floor || 0) === state.floor) consider('worker', w, w.getAimPoint(TMP_A), 0);
    }
    if (state.build) {
      for (const w of state.build.agents.values()) {
        if ((w.spot.floor || 0) === state.floor) consider('worker', w, w.getAimPoint(TMP_A), 0);
      }
    }
  }
  if (kinds.includes('desk')) {
    for (const w of state.workers) {
      if ((w.spot.floor || 0) !== state.floor) continue;
      consider('desk', w, TMP_A.set(w.spot.x, DESK_TOP + 0.5 + (w.spot.baseY || 0), w.spot.deskZ + 0.4), 0.02);
    }
  }
  if (kinds.includes('prop') && state.props) {
    for (const t of state.props.getPropTargets()) {
      if ((t.spot.floor || 0) === state.floor) consider('prop', t, t.point, 0.025);
    }
  }
  if (onOps && kinds.includes('buffy') && state.office) {
    consider('buffy', state.office.buffy, state.office.buffy.aimPoint, 0.01);
  }
  if (kinds.includes('phone') && state.phones) {
    for (const t of state.phones.getTargets(state.floor)) consider('phone', t.phone, t.point, 0.008);
  }
  if (kinds.includes('egg') && state.eggs) {
    for (const t of state.eggs.getTargets(state.floor)) consider('egg', t.egg, t.point, 0.012);
  }
  if (kinds.includes('meeting') && state.tower?.meeting) {
    for (const t of state.tower.meeting.getTargets(state.floor)) consider('meeting', t, t.point, 0.004);
  }
  if (kinds.includes('armory') && state.tower?.armory) {
    for (const t of state.tower.armory.getTargets(state.floor)) consider('armory', t, t.point, 0.004);
  }
  if (kinds.includes('launcher') && state.tower?.launcher) {
    for (const t of state.tower.launcher.getTargets(state.floor)) consider('launcher', t, t.point, 0.004);
  }
  if (kinds.includes('shop') && state.tower?.shop) {
    for (const t of state.tower.shop.getTargets(state.floor)) consider('shop', t, t.point, 0.006);
  }
  return best;
}

// The lift panel shows every floor, including the basement, while the player stands in the lift.
function updateLiftPanel() {
  const panel = dom.liftPanel;
  if (!panel) return;
  const lift = state.tower?.lift;
  const inCabin = Boolean(lift && lift.isInside(player.x, player.z));
  // In the basement the panel stays on screen beside the lift too, so riding back up is easy.
  const atBasementLift = Boolean(lift && lift.currentFloor === BASEMENT_FLOOR && Math.abs(player.x - LIFT.x) < 2.4 && player.z > 19.6 && player.z < 25.8);
  const show = Boolean(lift && isPlaying() && !state.panelOpen && !state.lookOpen && (inCabin || atBasementLift));
  panel.classList.toggle('hidden', !show);
  if (!show) return;
  const cur = lift.currentFloor;
  const target = lift.phase === 'moving' || lift.phase === 'closing' ? lift.targetFloor : cur;
  for (const b of panel.querySelectorAll('button[data-floor]')) {
    const level = Number(b.dataset.floor);
    b.classList.toggle('current', level === target);
    b.setAttribute('aria-pressed', level === target ? 'true' : 'false');
  }
}

function buildLiftPanelButtons() {
  if (!dom.liftButtons) return;
  dom.liftButtons.textContent = '';
  const floors = [...Array(FLOOR_COUNT).keys()].sort((a, b) => {
    const rank = (f) => (f === BASEMENT_FLOOR ? 0 : f + 1);
    return rank(a) - rank(b);
  });
  for (const level of floors) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lift-btn';
    b.id = `liftButton-${level}`;
    b.dataset.floor = String(level);
    b.setAttribute('aria-label', `Take the lift to floor ${FLOOR_SHORT[level]} ${FLOOR_NAMES[level]}`);
    const short = document.createElement('span');
    short.className = 'lift-btn-short';
    short.textContent = FLOOR_SHORT[level];
    const name = document.createElement('span');
    name.textContent = FLOOR_NAMES[level];
    b.append(short, name);
    b.addEventListener('click', (event) => {
      event.preventDefault();
      const lift = state.tower?.lift;
      if (!lift) return;
      lift.goTo(level, { playerInside: true });
      updateLiftPanel();
    });
    dom.liftButtons.appendChild(b);
  }
}

function updateAimUi() {
  updateLiftPanel();
  if (!isPlaying() || !state.office) {
    hidePrompt();
    dom.crosshair.classList.remove('hot');
    return;
  }
  const def = TOOLS[state.selectedTool];
  const lift = state.tower?.lift;
  const liftPrompt = lift ? lift.getPrompt(player.x, player.z) : null;
  const toolTarget = pickAim({ range: def.range, coneCos: def.cone, kinds: ['worker', 'prop', 'buffy'] });
  const target = pickAim({ range: 4.9, coneCos: E_CONE, kinds: ['worker', 'desk', 'buffy', 'phone', 'egg', 'meeting', 'armory', 'launcher', 'shop'] });
  dom.crosshair.classList.toggle('hot', Boolean(toolTarget || target || liftPrompt));
  if (liftPrompt) {
    setPrompt('E', liftPrompt, true);
    return;
  }
  if (!target) {
    hidePrompt();
    return;
  }
  if (target.kind === 'worker') {
    const w = target.obj;
    if (w.state === 'ragdoll') {
      setPrompt(null, `${shortTitle(w.title, 34)} is having a little lie-down.`, true);
    } else if (w.spot.buildAgent) {
      setPrompt('E', `Talk to ${shortTitle(w.workerName || w.title, 34)}`, true);
    } else if (w.state === 'returning') {
      setPrompt('E', `Talk to ${shortTitle(w.title, 34)} (walking back)`, true);
    } else {
      setPrompt('E', `Talk to ${shortTitle(w.title, 34)}`, true);
    }
  } else if (target.kind === 'desk') {
    setPrompt('E', `Read monitor report: ${shortTitle(target.obj.title, 40)}`);
  } else if (target.kind === 'phone') {
    const p = target.obj;
    if (p.state === 'ringing') setPrompt('E', `Answer: ${p.label}`, true);
    else if (p.state === 'active') setPrompt('E', `Hang up: ${p.label}`, true);
    else if (p.state === 'held') setPrompt('E', `Resume call: ${p.label}`, true);
    else setPrompt(null, `${p.label} is idle. It rings now and then.`);
  } else if (target.kind === 'egg') {
    setPrompt('E', `Collect golden egg (${state.eggs.foundCount + 1}/${state.eggs.count})`, true);
  } else if (target.kind === 'meeting') {
    setPrompt('E', `Press: ${target.obj.label}`, true);
  } else if (target.kind === 'armory') {
    setPrompt('E', `Take ${target.obj.label.toLowerCase()}`, true);
  } else if (target.kind === 'launcher') {
    setPrompt('E', 'Launch the finished game (opens its own page)', true);
  } else if (target.kind === 'shop') {
    setPrompt('E', `Pick up ${target.obj.name} (${target.obj.price})`, true);
  } else {
    setPrompt('E', 'Talk to Buffy');
  }
}

// ---------- Interaction ----------
function wakeWorker(worker) {
  if (!worker) return false;
  state.meetingTargetId = worker.id;
  state.meetingScreenSig = '';
  if (!worker.isSleepy()) {
    pokeWorker(worker);
    if (state.panelOpen && state.panelWorker === worker) {
      dom.noteFeedback.textContent = 'Already awake. Poked anyway.';
      dom.noteFeedback.className = 'note-feedback';
      fillPanel(worker);
    }
    return false;
  }
  const ok = worker.wake();
  if (!ok) return false;
  sfx.wake();
  worker.getAimPoint(TMP_A);
  particles.burst(TMP_A, ['#ffe066', '#9df3b6', '#ffffff', '#7fd8ff'], 14, { speed: 2.4, up: 2.0, life: 0.65 });
  addBubble(worker, ChatterPack.pick('wake', `${worker.id}-${worker.hitCount || 0}-${simTime.toFixed(2)}`), 'happy');
  toast(`${shortTitle(worker.title, 48)} is awake. For now.`, 'good', 2300);
  updateStats();
  if (state.panelOpen && state.panelWorker === worker) fillPanel(worker);
  return true;
}

function pokeWorker(worker) {
  if (!worker || worker.state === 'ragdoll') return false;
  state.meetingTargetId = worker.id;
  state.meetingScreenSig = '';
  worker.poke();
  sfx.poke();
  addBubble(worker, ChatterPack.pick('poke', `${worker.id}-${worker.hitCount || 0}-${simTime.toFixed(2)}`), '');
  return true;
}

function buffyQuip(text) {
  addBubble(buffyAnchor, text || pick(BUFFY_LINES), '');
}

function buffyHit(def) {
  sfx.boing();
  buffyQuip(pick(BUFFY_HIT_LINES));
  hitMarker('BONK!');
  particles.burst(state.office.buffy.aimPoint, def.colors, 12, { speed: 2.4, up: 2.0, life: 0.55 });
  player.shake = Math.max(player.shake, 0.028);
}

function interact() {
  if (!isPlaying()) return;
  const lift = state.tower?.lift;
  if (lift && lift.tryInteract(player.x, player.z)) return;
  const target = pickAim({ range: 4.9, coneCos: E_CONE, kinds: ['worker', 'desk', 'buffy', 'phone', 'egg', 'meeting', 'armory', 'launcher', 'shop'] });
  if (!target) return;
  if (target.kind === 'worker') {
    const w = target.obj;
    if (w.state === 'ragdoll') return;
    if (w.spot.buildAgent) openPanel(w);
    else {
      if (w.isSleepy()) wakeWorker(w);
      else pokeWorker(w);
      openPanel(w);
    }
  } else if (target.kind === 'desk') {
    openPanel(target.obj);
  } else if (target.kind === 'buffy') {
    buffyQuip();
    sfx.click();
  } else if (target.kind === 'phone') {
    const p = target.obj;
    if (p.state === 'ringing') {
      state.phones.answer(p.index);
      hitMarker('HELLO?');
      updateStats();
    } else if (p.state === 'active') {
      state.phones.hangUp(p.index);
      hitMarker('CLICK');
    } else if (p.state === 'held') {
      state.phones.toggleHold(p.index);
      hitMarker('BACK ON');
    } else {
      sfx.click();
      toast(`${p.label} is idle. It rings now and then, so keep an ear out.`, '', 2400);
    }
  } else if (target.kind === 'egg') {
    const res = state.eggs.collect(target.obj);
    if (!res) return;
    sfx.play('egg');
    particles.burst(target.point, ['#ffe066', '#ffd23f', '#fff6c2', '#ffb347'], 22, { speed: 3.0, up: 2.6, life: 0.8 });
    pops.spawn(`EGG ${res.found}/${res.total}`, TMP_B.set(target.point.x, target.point.y + 0.5, target.point.z), { bg: '#ffc83d', color: '#4a2b00', size: 1.05, life: 1.5 });
    toast(`Golden egg ${res.found}/${res.total}! ${res.joke}`, 'good', 3400);
    updateFloorBadge();
  } else if (target.kind === 'meeting') {
    pressMeetingButton(target.obj.key);
  } else if (target.kind === 'armory') {
    pickUpWeapon(target.obj.type);
  } else if (target.kind === 'launcher') {
    pressLauncher();
  } else if (target.kind === 'shop') {
    pickUpBox(target.obj.id);
  }
}

// ---------- Tap a worker on the touch screen ----------
// The workers are drawn by the shared instanced body bank, not by individual scene
// meshes, so tap picking uses each worker's own aim points and the live camera.
function projectToScreen(v, out) {
  camera.getWorldDirection(TMP_FWD);
  TMP_NEXT.copy(v).sub(camera.position);
  if (TMP_NEXT.dot(TMP_FWD) <= 0.15) return false;
  TMP_NEXT.copy(v).project(camera);
  const rect = renderer.domElement.getBoundingClientRect();
  out.x = rect.left + (TMP_NEXT.x * 0.5 + 0.5) * rect.width;
  out.y = rect.top + (-TMP_NEXT.y * 0.5 + 0.5) * rect.height;
  return true;
}

function distToSegment(px, py, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.0001) return Math.hypot(px - a.x, py - a.y);
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

function pickWorkerAtScreen(clientX, clientY) {
  let best = null;
  const consider = (w) => {
    if (!w || w.state === 'ragdoll') return;
    if ((w.spot.floor || 0) !== state.floor) return;
    if (!w.root.parent || !w.root.visible) return;
    w.getHeadWorld(TMP_HEAD);
    w.getTorsoWorld(TMP_TORSO);
    if (!projectToScreen(TMP_HEAD, TMP_SP1)) return;
    if (!projectToScreen(TMP_TORSO, TMP_SP2)) return;
    TMP_LOW.copy(TMP_TORSO).sub(TMP_HEAD).multiplyScalar(0.75).add(TMP_TORSO);
    if (!projectToScreen(TMP_LOW, TMP_SP3)) return;
    const bodyPx = Math.hypot(TMP_SP1.x - TMP_SP2.x, TMP_SP1.y - TMP_SP2.y);
    const radius = Math.max(22, Math.min(72, bodyPx * 0.4));
    const dist = Math.min(distToSegment(clientX, clientY, TMP_SP1, TMP_SP2), distToSegment(clientX, clientY, TMP_SP2, TMP_SP3));
    if (dist > radius) return;
    const score = dist + TMP_TORSO.distanceTo(camera.position) * 0.5;
    if (!best || score < best.score) best = { worker: w, score };
  };
  for (const w of state.workers) consider(w);
  if (state.build) for (const w of state.build.agents.values()) consider(w);
  return best ? best.worker : null;
}

function tapWorkerAt(clientX, clientY) {
  if (!isPlaying()) return false;
  const w = pickWorkerAtScreen(clientX, clientY);
  if (!w) return false;
  if (w.spot.buildAgent) openPanel(w);
  else {
    if (w.isSleepy()) wakeWorker(w);
    else pokeWorker(w);
    openPanel(w);
  }
  return true;
}

function tidyUp() {
  if (!state.props) return;
  state.props.resetAll();
  sfx.click();
  toast('Tidied up. Every mug is back on its desk and every monitor is upright.', 'good', 2400);
}

// ---------- Desk panel and monitor reports ----------
function entryKey(entry) {
  return `${entry.owner.id}|${entry.report.key}`;
}

// Reports for the opened worker first, then the other workers in the same project room.
function buildReportList(worker) {
  if (!worker || !worker.spot) return [];
  if (worker.spot.buildAgent) return [];
  const dept = worker.spot.dept;
  const mates = state.workers
    .filter((w) => w.spot && w.spot.dept === dept)
    .sort((a, b) => (b === worker ? 1 : 0) - (a === worker ? 1 : 0) || a.spot.index - b.spot.index);
  const out = [];
  for (const w of mates) {
    const project = state.projects.find((p) => p && p.id === w.spot.project.id);
    const liveChat = project && Array.isArray(project.chats) ? project.chats.find((c) => c && c.id === w.chatId) : null;
    const base = w.spot.chat || {};
    const chat = {
      ...base,
      ...(liveChat || {}),
      title: w.title,
      status: w.status,
      lastMessage: w.lastMessage,
      updated: (liveChat && liveChat.updated) || base.updated || '',
      reports: (liveChat && Array.isArray(liveChat.reports) && liveChat.reports.length ? liveChat.reports : base.reports) || []
    };
    for (const report of reportsForChat(chat, w.spot.project)) out.push({ owner: w, report });
  }
  return out;
}

function fillReport(worker) {
  if (!worker || !dom.reportCard) return;
  const list = buildReportList(worker);
  if (state.reportWorkerId !== worker.id) {
    state.reportWorkerId = worker.id;
    state.reportIndex = 0;
    state.reportEntryKey = '';
  }
  let idx = state.reportIndex;
  if (state.reportEntryKey) {
    const found = list.findIndex((e) => entryKey(e) === state.reportEntryKey);
    if (found >= 0) idx = found;
  }
  idx = list.length ? ((idx % list.length) + list.length) % list.length : 0;
  state.reportList = list;
  state.reportIndex = idx;
  const entry = list[idx] || null;
  state.reportEntryKey = entry ? entryKey(entry) : '';
  dom.reportCount.textContent = list.length ? `Report ${idx + 1} of ${list.length}` : 'No report yet';
  dom.reportPrev.disabled = list.length < 2;
  dom.reportNext.disabled = list.length < 2;
  if (!entry) {
    dom.reportWorker.textContent = '';
    dom.reportFile.textContent = '';
    dom.reportDate.textContent = '';
    dom.reportSummary.textContent = 'This worker has not filed a report yet.';
    dom.reportStatus.textContent = '';
    dom.reportStatus.className = 'report-status idle hidden';
    dom.reportImage.classList.add('hidden');
    dom.reportShot.classList.remove('hidden');
    return;
  }
  const { owner, report } = entry;
  dom.reportWorker.textContent = `${owner.workerName || 'Worker'} · ${owner.job || 'AI Worker'}`;
  dom.reportFile.textContent = report.file;
  dom.reportDate.textContent = formatReportDate(report.date);
  dom.reportStatus.textContent = report.status;
  dom.reportStatus.className = `report-status ${reportStatusClass(report.status)}`;
  dom.reportSummary.textContent = report.summary || '';
  // Always draw the made-in-code picture. A report may also point at a real image file.
  drawReportPicture(dom.reportShot, report, owner.spot.dept.style, `${entryKey(entry)}|${owner.workerName || ''}`);
  if (report.image) {
    dom.reportImage.onload = () => {
      dom.reportImage.classList.remove('hidden');
      dom.reportShot.classList.add('hidden');
    };
    dom.reportImage.onerror = () => {
      dom.reportImage.classList.add('hidden');
      dom.reportShot.classList.remove('hidden');
    };
    dom.reportImage.classList.add('hidden');
    dom.reportShot.classList.remove('hidden');
    dom.reportImage.src = report.image;
    dom.reportImage.alt = `Picture for ${report.title}`;
  } else {
    dom.reportImage.classList.add('hidden');
    dom.reportImage.removeAttribute('src');
    dom.reportShot.classList.remove('hidden');
  }
}

function stepReport(delta) {
  if (!state.panelOpen || !state.panelWorker || state.reportList.length < 2) return;
  state.reportIndex = (state.reportIndex + delta + state.reportList.length) % state.reportList.length;
  state.reportEntryKey = entryKey(state.reportList[state.reportIndex]);
  fillReport(state.panelWorker);
  sfx.click();
}

function fillPanel(worker) {
  if (!worker) return;
  const mood = worker.effectiveMood();
  let label = worker.awake ? 'AWAKE & WORKING' : STATUS_NAMES[mood] || 'WAITING';
  if (worker.state === 'ragdoll') label = 'DIZZY';
  else if (worker.state === 'returning') label = 'WALKING BACK';
  dom.panelStatus.textContent = label;
  dom.panelStatus.className = `status-pill ${mood}`;
  dom.panelSite.textContent = `${worker.spot.project.siteLabel || worker.spot.project.site} / ${worker.spot.project.name}`;
  dom.panelTitle.textContent = worker.title;
  dom.panelMessage.textContent = worker.lastMessage || 'No message snippet yet. The userscript sends the last message from an open chat.';
  if (dom.panelReply) {
    const reply = worker.lastReply || '';
    dom.panelReply.textContent = reply;
    dom.panelReply.classList.toggle('hidden', !reply);
  }
  dom.wakeBtn.textContent = worker.isSleepy() ? 'WAKE WORKER' : 'POKE WORKER';
  dom.wakeBtn.disabled = worker.state !== 'desk';
  syncTalkReply(worker);
  fillTalk(worker);
  fillReport(worker);
}

function openPanel(worker) {
  if (!worker || state.panelOpen) return;
  state.panelOpen = true;
  state.panelSpot = worker.spot;
  state.panelWorker = worker;
  state.meetingTargetId = worker.id;
  state.meetingScreenSig = '';
  keys.clear();
  player.dragging = false;
  resetTouchInput();
  fillPanel(worker);
  dom.panel.classList.remove('hidden');
  dom.overlay.classList.add('hidden');
  hidePrompt();
  dom.noteInput.value = '';
  dom.noteFeedback.textContent = '';
  dom.noteFeedback.className = 'note-feedback';
  dom.sendNoteBtn.disabled = false;
  const tKey = talkKey(worker);
  dom.talkInput.value = (tKey && state.talkDrafts.get(tKey)) || '';
  dom.talkFeedback.textContent = '';
  dom.talkFeedback.className = 'note-feedback';
  dom.talkSendBtn.disabled = false;
  applyLinkGate();
  refreshLinkGate();
  fillTalk(worker);
  if (document.pointerLockElement) document.exitPointerLock();
  // Focus the panel itself, not the note box, so A and D switch reports straight away.
  setTimeout(() => {
    try { dom.panel.focus({ preventScroll: true }); } catch { /* ignore */ }
  }, 40);
}

function hidePanelNoRelock() {
  dom.panel.classList.add('hidden');
  state.panelOpen = false;
  state.panelSpot = null;
  state.panelWorker = null;
  state.reportList = [];
  state.reportIndex = 0;
  state.reportWorkerId = '';
  state.reportEntryKey = '';
  dom.talkFeedback.textContent = '';
  dom.talkFeedback.className = 'note-feedback';
  dom.talkThread.classList.add('hidden');
  dom.talkSent.textContent = '';
  dom.talkReply.textContent = '';
  dom.talkReplyLine.classList.add('hidden');
  try { dom.noteInput.blur(); } catch { /* ignore */ }
  try { dom.talkInput.blur(); } catch { /* ignore */ }
}

function closePanelAndResume() {
  if (!state.panelOpen) return;
  hidePanelNoRelock();
  hidePrompt();
  if (state.fallback) {
    sfx.start();
    return;
  }
  requestStart();
}

const AGENT_REPLIES = [
  'Got it. I will get right on that.',
  'Understood. Coffee first, then the task.',
  'On it, boss. I will not let you down.',
  'Message received. Filing it under Important.',
  'Yes! A real job. Thank you.',
  'Copy that. Please do not use the whip.'
];

async function handleSendNote() {
  if (!state.panelOpen || !state.panelWorker || !state.panelSpot) return;
  const worker = state.panelWorker;
  const text = dom.noteInput.value.trim();
  dom.noteFeedback.className = 'note-feedback';
  if (!text) {
    dom.noteFeedback.textContent = 'Write a short note first.';
    dom.noteFeedback.className = 'note-feedback bad';
    return;
  }
  if (worker.spot.buildAgent) {
    // Sandbox agents live in this office, so a note is delivered right away and the agent answers.
    const reply = pick(AGENT_REPLIES);
    worker.lastNote = text;
    worker.lastReply = reply;
    worker.lastMessage = text;
    if (state.build) state.build.save();
    fillPanel(worker);
    addBubble(worker, reply, 'happy');
    dom.noteFeedback.textContent = `Note delivered to ${worker.workerName || worker.title}.`;
    dom.noteFeedback.className = 'note-feedback';
    dom.noteInput.value = '';
    sfx.send();
    toast(`Note sent to ${shortTitle(worker.workerName || worker.title, 44)}.`, 'good', 3000);
    return;
  }
  if (state.badgeMode === 'demo' || state.badgeMode === 'demo-wait') {
    dom.noteFeedback.textContent = 'Demo office: notes do not go anywhere. Start the bridge and the userscript for real chats.';
    dom.noteFeedback.className = 'note-feedback bad';
    sfx.error();
    return;
  }
  if (state.badgeMode === 'feed' || state.badgeMode === 'activity') {
    dom.noteFeedback.textContent = state.badgeMode === 'feed' ? 'The Freebuff live feed is read-only. Notes need this PC bridge and the userscript.' : 'The GitHub activity feed is read-only. Notes need this PC bridge and the userscript.';
    dom.noteFeedback.className = 'note-feedback bad';
    sfx.error();
    return;
  }
  dom.sendNoteBtn.disabled = true;
  dom.noteFeedback.textContent = 'Sending to the bridge…';
  const res = await sendNote({ chatId: worker.chatId, text });
  dom.sendNoteBtn.disabled = false;
  if (res.ok) {
    dom.noteFeedback.textContent = res.duplicate
      ? 'That note is already waiting for delivery.'
      : 'Note queued. The userscript will deliver it when this chat is open in your browser.';
    dom.noteFeedback.className = 'note-feedback';
    dom.noteInput.value = '';
    sfx.send();
    toast(`Note queued for ${shortTitle(worker.title, 44)}. Keep that chat open so the userscript can deliver it.`, 'good', 3800);
  } else {
    dom.noteFeedback.textContent = res.error || 'Could not queue the note.';
    dom.noteFeedback.className = 'note-feedback bad';
    sfx.error();
  }
}

// ---------- Talk: free text to a worker's real chat ----------
function talkKey(worker) {
  return worker && worker.chatId ? String(worker.chatId) : '';
}

function syncTalkReply(worker) {
  const key = talkKey(worker);
  const thread = key ? state.talkThreads.get(key) : null;
  if (!thread || !thread.sent || !thread.pendingReply || thread.reply) return;
  // The worker's reply comes from the live office feed, never made up here.
  const latest = String(worker.lastMessage || '').trim();
  if (latest && latest !== thread.atMessage) {
    thread.reply = latest;
    thread.pendingReply = false;
  }
}

function fillTalk(worker) {
  const key = talkKey(worker);
  const thread = key ? state.talkThreads.get(key) : null;
  const sent = thread && thread.sent ? thread.sent : '';
  const reply = thread && thread.reply ? thread.reply : '';
  dom.talkThread.classList.toggle('hidden', !sent && !reply);
  dom.talkSent.textContent = sent;
  dom.talkReply.textContent = reply;
  dom.talkReplyLine.classList.toggle('hidden', !reply);
}

function setTalkDraft(worker) {
  const key = talkKey(worker);
  if (!key) return;
  const value = dom.talkInput.value;
  if (value) state.talkDrafts.set(key, value);
  else state.talkDrafts.delete(key);
}

// ---------- The link gate: whip and Talk need a signed-in Direct Link ----------
const LINK_GATE_LINE = 'Sign in with Connect Freebuff to use whip and Talk';
const whipSlot = slots.find((s) => s.dataset.tool === 'whip');

function applyLinkGate() {
  const gated = DIRECT_MODE && state.linkState === 'signed-out';
  dom.linkGate.classList.toggle('hidden', !gated);
  dom.linkGate.textContent = gated ? LINK_GATE_LINE : '';
  if (gated) dom.talkSendBtn.disabled = true;
  else if (!state.talkSending) dom.talkSendBtn.disabled = false;
  if (whipSlot) whipSlot.disabled = gated;
  return gated;
}

async function refreshLinkGate() {
  if (!DIRECT_MODE) {
    state.linkState = 'unknown';
    applyLinkGate();
    return state.linkState;
  }
  const link = await checkLinkState();
  if (link !== 'unknown') state.linkState = link;
  applyLinkGate();
  return state.linkState;
}

async function handleTalkSend() {
  if (!state.panelOpen || !state.panelWorker || !state.panelSpot) return;
  const worker = state.panelWorker;
  const text = dom.talkInput.value.trim();
  const key = talkKey(worker);
  // The panel may move to another desk while a send is in flight. Only touch the box when it still shows this worker.
  const sameDesk = () => Boolean(state.panelOpen && state.panelWorker && talkKey(state.panelWorker) === key);
  const markNotSent = (why) => {
    if (key) state.talkDrafts.set(key, text);
    if (sameDesk()) {
      dom.talkFeedback.textContent = `Not sent. ${why}`;
      dom.talkFeedback.className = 'note-feedback bad';
    } else {
      toast(`Not sent to ${shortTitle(worker.title, 44)}. ${why}`, 'bad', 4600);
    }
    sfx.error();
  };
  dom.talkFeedback.className = 'note-feedback';
  if (!text) {
    dom.talkFeedback.textContent = 'Write a message first.';
    dom.talkFeedback.className = 'note-feedback bad';
    return;
  }
  if (worker.spot && worker.spot.buildAgent) {
    markNotSent('This is a sandbox worker, not a real chat.');
    return;
  }
  const chatId = String(worker.chatId || '');
  if (!chatId || chatId.startsWith('demo-') || chatId.startsWith('test-')) {
    markNotSent('This is a demo worker, not a real chat.');
    return;
  }
  if (!DIRECT_MODE) {
    markNotSent('The Freebuff link is not set up. Open the Direct Link site and sign in to Freebuff.');
    return;
  }
  // Check the Direct Link sign-in before the send. When it is signed out, the panel shows the line and the button stays disabled.
  state.talkSending = true;
  const link = await refreshLinkGate();
  if (link === 'signed-out') {
    state.talkSending = false;
    applyLinkGate();
    if (key) state.talkDrafts.set(key, text);
    sfx.error();
    return;
  }
  dom.talkSendBtn.disabled = true;
  if (sameDesk()) dom.talkFeedback.textContent = 'Sending to Freebuff…';
  const res = await sendAction({ action: 'message', chatId, text, preset: 'free' });
  state.talkSending = false;
  applyLinkGate();
  if (!res || !res.ok) {
    markNotSent((res && res.error) ? res.error : 'Freebuff did not take the message. Try again.');
    return;
  }
  state.talkThreads.set(key, {
    sent: text,
    reply: '',
    pendingReply: true,
    atMessage: String(worker.lastMessage || '').trim(),
    at: Date.now()
  });
  state.talkDrafts.delete(key);
  if (sameDesk()) {
    dom.talkInput.value = '';
    dom.talkFeedback.textContent = 'Sent ✓';
    dom.talkFeedback.className = 'note-feedback';
    fillTalk(worker);
  }
  sfx.send();
  toast(`Sent to ${shortTitle(worker.title, 44)} on Freebuff.`, 'good', 3200);
}

// ---------- Freebuff actions (same route as Talk) ----------
const actionSentAt = new Map();
function fireWorkerAction(action, worker, extra = {}) {
  if (!DIRECT_MODE || !worker || !worker.chatId) return;
  const chatId = String(worker.chatId);
  if (chatId.startsWith('demo-') || chatId.startsWith('test-')) return;
  const key = `${action}:${chatId}`;
  const now = Date.now();
  if ((actionSentAt.get(key) || 0) > now) return;
  actionSentAt.set(key, now + 6000);
  const send = () => sendAction({ action, chatId, ...extra }).then((res) => {
    if (res.ok) toast(`${action === 'promote' ? 'Promoted' : action === 'whip' ? 'Whip sent' : 'Message sent'}: ${shortTitle(worker.title, 32)} → Freebuff`, 'good', 2600);
    else toast(`Freebuff ${action} failed: ${res.error || 'unknown error'}`, 'bad', 4600);
  });
  if (action !== 'whip') { send(); return; }
  // Check the Direct Link sign-in before the whip send. Signed out: no route call, and the plain line stays on screen.
  refreshLinkGate().then((link) => {
    if (link === 'signed-out') {
      if (!state.panelOpen) toast(LINK_GATE_LINE, 'bad', 3600);
      sfx.error();
      return;
    }
    send();
  });
}

// ---------- Meeting room and armory ----------
function meetingTargetWorker() {
  const chosen = state.meetingTargetId
    ? (state.workerById.get(state.meetingTargetId) || (state.build ? state.build.getAgent(state.meetingTargetId) : null))
    : null;
  if (chosen && chosen.spot) return chosen;
  const room = state.tower?.meeting?.room || MEETING_ROOM;
  const onFloor = state.workers.filter((w) => w.spot && (w.spot.floor || 0) === room.floor);
  const list = onFloor.length ? onFloor : state.workers.filter((w) => w.spot);
  let best = null;
  let bestD = Infinity;
  for (const w of list) {
    const dx = (w.spot.seatX ?? w.spot.x ?? 0) - room.cx;
    const dz = (w.spot.seatZ ?? w.spot.deskZ ?? 0) - room.cz;
    const penalty = (w.spot.floor || 0) === room.floor ? 0 : 10000;
    const d = dx * dx + dz * dz + penalty;
    if (d < bestD) { bestD = d; best = w; }
  }
  return best;
}

function meetingInfo() {
  const w = meetingTargetWorker();
  return {
    floor: MEETING_ROOM.floor,
    target: w ? { id: w.id, chatId: w.chatId, title: w.title, name: w.workerName || '', job: w.job || '' } : null,
    last: state.meetingLast,
    buttons: MEETING_BUTTONS.map((b) => b.label)
  };
}

function syncMeetingScreen() {
  const meeting = state.tower?.meeting;
  if (!meeting) return;
  const w = meetingTargetWorker();
  const last = state.meetingLast;
  const sig = `${w ? `${w.id}|${w.workerName || w.title}|${w.job || ''}` : '-'}|${last ? `${last.text}|${last.worker || ''}` : ''}`;
  if (sig === state.meetingScreenSig) return;
  state.meetingScreenSig = sig;
  meeting.setScreen({
    targetName: w ? (w.workerName || w.title) : '',
    targetJob: w ? (w.job || 'AI Worker') : '',
    lastMessage: last ? last.text : '',
    lastWorker: last ? last.worker : ''
  });
}

async function pressMeetingButton(key) {
  const btn = MEETING_BUTTONS.find((b) => b.key === key);
  const meeting = state.tower?.meeting;
  if (!btn || !meeting) return { ok: false, error: 'No such meeting button.' };
  meeting.press(key);
  if (state.startedOnce) sfx.click();
  const worker = meetingTargetWorker();
  if (!worker) {
    const error = 'No worker to message yet. Open a desk first.';
    toast(error, 'bad', 3200);
    sfx.error();
    return { ok: false, error };
  }
  if (worker.spot.buildAgent) {
    // Sandbox agents answer the meeting buttons directly, in every data mode.
    const name = worker.workerName || shortTitle(worker.title, 36);
    state.meetingLast = { key: btn.key, text: btn.label, workerId: worker.id, worker: name, at: Date.now() };
    state.meetingScreenSig = '';
    syncMeetingScreen();
    worker.say(`${btn.label}! On it.`, 'happy');
    sfx.send();
    toast(`"${btn.label}" sent to ${name}.`, 'good', 3600);
    return { ok: true, chatId: worker.chatId, text: btn.label, workerId: worker.id };
  }
  if (state.badgeMode === 'demo' || state.badgeMode === 'demo-wait') {
    const error = 'Demo office: meeting messages do not go anywhere. Start the bridge and the userscript for real chats.';
    toast(error, 'bad', 4200);
    sfx.error();
    return { ok: false, reason: 'demo', error, chatId: worker.chatId, text: btn.label };
  }
  if (state.badgeMode === 'feed' || state.badgeMode === 'activity') {
    const error = state.badgeMode === 'feed' ? 'The Freebuff live feed is read-only. Meeting messages need this PC bridge and the userscript.' : 'The GitHub activity feed is read-only. Meeting messages need this PC bridge and the userscript.';
    toast(error, 'bad', 4200);
    sfx.error();
    return { ok: false, reason: 'feed', error, chatId: worker.chatId, text: btn.label };
  }
  // Only the most recent button press may update the screen, even if replies arrive out of order.
  const seq = ++state.meetingPressSeq;
  const res = await sendNote({ chatId: worker.chatId, text: btn.label });
  const name = worker.workerName || shortTitle(worker.title, 36);
  if (res.ok) {
    if (seq === state.meetingPressSeq) {
      state.meetingLast = { key: btn.key, text: btn.label, workerId: worker.id, worker: name, at: Date.now() };
      state.meetingScreenSig = '';
      syncMeetingScreen();
    }
    sfx.send();
    toast(res.duplicate ? `"${btn.label}" is already waiting for ${name}.` : `"${btn.label}" posted to ${name}'s chat.`, 'good', 3600);
    return { ok: true, duplicate: Boolean(res.duplicate), chatId: worker.chatId, text: btn.label, workerId: worker.id };
  }
  sfx.error();
  const error = res.error || 'Could not queue the meeting message.';
  toast(error, 'bad', 3800);
  return { ok: false, error, chatId: worker.chatId, text: btn.label, workerId: worker.id };
}

function pickUpWeapon(type) {
  const armory = state.tower?.armory;
  const def = TOOLS[type];
  if (!armory || !def || !def.weapon) return { ok: false, error: 'Unknown weapon.' };
  if (!armory.take(type)) return { ok: false, error: 'That weapon is already taken.' };
  state.weapons[type] = true;
  refreshHotbar();
  selectTool(type, false);
  sfx.play('pickup');
  toast(`Picked up the ${def.label.toLowerCase()}.`, 'good', 2600);
  return { ok: true, tool: type, selectedTool: state.selectedTool };
}

// ---------- Ground floor: game launcher screen and game shop ----------
function launchTargetUrl() {
  try { return new URL('./index.html', window.location.href).href; } catch { return 'index.html'; }
}

function displayUrl(url) {
  return String(url || '').replace(/^https?:\/\//, '');
}

function launcherInfo() {
  const url = launchTargetUrl();
  const screen = state.tower?.launcher ? state.tower.launcher.getScreen() : { launches: '', url: displayUrl(url), status: 'ready' };
  const last = state.launcherLast;
  return {
    floor: LAUNCHER.floor,
    launches: 'AI Slaves 3D World — the finished game',
    opens: "The game's own page in a new tab",
    target: displayUrl(url),
    fullTarget: url,
    status: last ? last.status : 'ready',
    last: last ? { ...last } : null,
    screen: { ...screen }
  };
}

function syncLauncherScreen() {
  const launcher = state.tower?.launcher;
  if (!launcher) return;
  const url = displayUrl(launchTargetUrl());
  const status = state.launcherLast ? state.launcherLast.status : 'ready';
  const sig = `${url}|${status}`;
  if (sig === state.launcherScreenSig) return;
  state.launcherScreenSig = sig;
  launcher.setScreen({ launches: "The game's own page — opens in a new tab", url, status });
}

function pressLauncher() {
  const launcher = state.tower?.launcher;
  if (!launcher) return { ok: false, error: 'No launcher screen.' };
  launcher.press();
  if (state.startedOnce) sfx.click();
  const url = launchTargetUrl();
  let win = null;
  try { win = window.open(url, '_blank'); } catch { win = null; }
  if (win) {
    try { win.opener = null; } catch { /* ignore */ }
    state.launcherLast = { ok: true, status: 'launched', url: displayUrl(url), at: Date.now() };
    sfx.send();
    toast(`Launching the finished game: "AI Slaves 3D World" opens its own page in a new tab (${displayUrl(url)}).`, 'good', 4200);
  } else {
    state.launcherLast = { ok: false, status: 'same-tab', url: displayUrl(url), at: Date.now() };
    sfx.send();
    toast(`Pop-up blocked. Opening the finished game's own page in this tab: ${displayUrl(url)}`, '', 3800);
    try { window.location.assign(url); } catch { /* ignore */ }
  }
  state.launcherScreenSig = '';
  syncLauncherScreen();
  return { ok: Boolean(win), status: state.launcherLast.status, url: displayUrl(url) };
}

function shopInfo() {
  const list = state.tower?.shop
    ? state.tower.shop.list()
    : SHOP_GAMES.map((g) => ({ id: g.id, name: g.name, price: g.price, tagline: g.tagline, cover: g.art, taken: false }));
  const held = state.heldBox ? SHOP_GAMES.find((g) => g.id === state.heldBox) || null : null;
  return {
    games: list,
    held: state.heldBox || null,
    looking: Boolean(state.lookOpen),
    look: held ? {
      id: held.id,
      name: held.name,
      price: held.price,
      tagline: held.tagline,
      cover: held.art,
      shownName: dom.lookName ? dom.lookName.textContent : '',
      shownPrice: dom.lookPrice ? dom.lookPrice.textContent : ''
    } : null
  };
}

function fillLookCard(game) {
  dom.lookName.textContent = game.name;
  dom.lookPrice.textContent = game.price;
  dom.lookTagline.textContent = game.tagline || '';
  const ctx = dom.lookCover.getContext('2d');
  drawGameCover(ctx, dom.lookCover.width, dom.lookCover.height, game);
  dom.lookCover.dataset.game = game.id;
  dom.lookCover.dataset.drawn = '1';
}

function pickUpBox(id) {
  const shop = state.tower?.shop;
  const game = shop ? shop.take(id) : null;
  if (!game) return { ok: false, error: 'That box is not on the shelf.' };
  state.heldBox = id;
  state.lookOpen = true;
  keys.clear();
  player.dragging = false;
  resetTouchInput();
  fillLookCard(game);
  dom.lookCard.classList.remove('hidden');
  dom.overlay.classList.add('hidden');
  hidePrompt();
  if (state.startedOnce) sfx.play('pickup');
  if (document.pointerLockElement) document.exitPointerLock();
  return { ok: true, id, name: game.name, price: game.price, cover: game.art, looking: true };
}

function hideLookCardNoRelock() {
  if (dom.lookCard) dom.lookCard.classList.add('hidden');
  state.lookOpen = false;
  state.heldBox = '';
  hidePrompt();
}

function putBackBox(relock = true) {
  if (!state.heldBox) { hideLookCardNoRelock(); return null; }
  const id = state.heldBox;
  state.tower?.shop.putBack(id);
  if (state.startedOnce) sfx.play('pickup');
  hideLookCardNoRelock();
  if (!relock) return id;
  if (state.fallback) { sfx.start(); return id; }
  requestStart();
  return id;
}

function closeLookAndResume() {
  if (!state.lookOpen) return;
  putBackBox(true);
}

// ---------- Tools ----------
function refreshHotbar() {
  if (dom.hotbar) dom.hotbar.classList.toggle('many', Boolean(state.weapons?.bat || state.weapons?.gun));
  for (const s of slots) {
    const def = TOOLS[s.dataset.tool];
    if (def && def.weapon) s.classList.toggle('hidden', !state.weapons[def.key]);
  }
}

function selectTool(key, withSound = true) {
  if (!TOOLS[key]) return;
  if (TOOLS[key].weapon && !state.weapons[key]) return;
  state.selectedTool = key;
  toolView.select(key);
  for (const s of slots) s.classList.toggle('active', s.dataset.tool === key);
  if (withSound && state.startedOnce) sfx.click();
}

function applyHitToWorker(worker, def, dir) {
  const wasRagdoll = worker.state === 'ragdoll';
  const fresh = worker.knock({ dir, power: def.power });
  worker.getAimPoint(TMP_A);
  const center = TMP_A.clone();

  let quip = null;
  let quipKind = '';
  if (def.key === 'bat') {
    // The worker calls HR, then HR answers.
    quip = BAT_LINE_ONE;
    quipKind = 'angry';
    hitMarker(def.hitWord);
    state.pendingSpeech = state.pendingSpeech.filter((p) => p.worker !== worker);
    state.pendingSpeech.push({ worker, text: BAT_LINE_TWO, kind: 'angry', at: simTime + 1.5 });
  } else if (def.key === 'gun') {
    quip = GUN_LINES[(worker.hitCount || 0) % GUN_LINES.length];
    quipKind = 'angry';
    hitMarker(def.hitWord);
  } else if (def.key === 'stamp') {
    const word = Math.random() < 0.5 ? 'FIRED' : 'PROMOTED';
    worker.stampWord = word;
    worker.stampLeft = 14;
    worker.screenDirty = true;
    if (fresh) {
      pops.spawn(word, TMP_B.set(center.x, center.y + 0.75, center.z), {
        bg: word === 'PROMOTED' ? '#2fa95f' : '#d63545',
        color: '#ffffff',
        size: 1.45,
        life: 1.65
      });
      quip = ChatterPack.pick('reaction.stamp', `${word}-${worker.id}-${worker.hitCount || 0}`);
      quipKind = 'angry';
    }
    hitMarker(word === 'PROMOTED' ? 'PROMOTED!' : 'FIRED!');
    if (word === 'PROMOTED') fireWorkerAction('promote', worker, { preset: 'powerful' });
  } else {
    if (fresh || Math.random() < 0.45) {
      quip = ChatterPack.pick(`reaction.${def.key}`, `${def.key}-${worker.id}-${worker.hitCount || 0}-${simTime.toFixed(2)}`);
    }
    hitMarker(def.hitWord);
    if (def.key === 'whip') fireWorkerAction('whip', worker);
  }
  if (quip) addBubble(worker, quip, quipKind);

  particles.burst(center, def.colors, def.key === 'spray' ? 10 : 16, {
    speed: def.key === 'spray' ? 2.2 : 3.4,
    up: def.key === 'spray' ? 1.2 : 2.4,
    life: def.key === 'spray' ? 0.55 : 0.7
  });
  if (!worker.spot.buildAgent) state.props?.knockSpot(worker.spot, dir, def.power);
  player.shake = Math.max(player.shake, def.shake);
  sfx.yelp();
  if (wasRagdoll) worker.ragdollTimeLeft = Math.max(worker.ragdollTimeLeft, 3.2 + Math.random() * 0.8);
  updateStats();
}

function applyHitToProp(target, def, dir) {
  state.props.hitProp(target.ref, dir, def.power);
  hitMarker(def.hitWord);
  particles.burst(target.point, def.colors, 14, {
    speed: def.key === 'spray' ? 1.8 : 3.0,
    up: def.key === 'spray' ? 1.1 : 2.1,
    life: 0.6
  });
  player.shake = Math.max(player.shake, def.shake * 0.8);
  sfx.thump();
  hitMarker(def.hitWord);
}

function useTool() {
  if (!isPlaying()) return false;
  const now = performance.now();
  if (now < player.cooldownUntil) return false;
  const def = TOOLS[state.selectedTool];
  player.cooldownUntil = now + def.cooldown * 1000;
  toolView.play(def.key, def.anim);
  if (typeof sfx[def.sfx] === 'function') sfx[def.sfx]();
  player.recoil = def.key === 'whip' ? -0.036 : -0.022;
  if (def.key === 'spray') player.sprayMist = 0.3;

  const target = pickAim({ range: def.range, coneCos: def.cone, kinds: ['worker', 'prop', 'buffy'] });
  camera.getWorldDirection(TMP_FWD);
  if (def.key === 'gun') {
    toolView.getMuzzleWorld(TMP_A);
    particles.burst(TMP_A, def.colors, 12, { speed: 2.4, up: 0.5, life: 0.3, gravity: 2 });
  }
  if (!target) {
    if (def.key === 'whip') {
      TMP_A.copy(camera.position).addScaledVector(TMP_FWD, 2.2);
      particles.burst(TMP_A, def.colors, 8, { speed: 1.6, up: 1.2, life: 0.35, gravity: 4 });
    }
    return true;
  }
  if (target.kind === 'worker') {
    TMP_C.set(target.point.x - camera.position.x, 0, target.point.z - camera.position.z);
    if (TMP_C.lengthSq() < 0.0001) TMP_C.set(TMP_FWD.x, 0, TMP_FWD.z);
    TMP_C.normalize();
    applyHitToWorker(target.obj, def, TMP_C.clone());
  } else if (target.kind === 'prop') {
    TMP_C.set(target.point.x - camera.position.x, 0, target.point.z - camera.position.z);
    if (TMP_C.lengthSq() < 0.0001) TMP_C.set(TMP_FWD.x, 0, TMP_FWD.z);
    TMP_C.normalize();
    applyHitToProp(target, def, TMP_C.clone());
  } else if (target.kind === 'buffy') {
    buffyHit(def);
  }
  return true;
}

// ---------- Movement, camera, simulation step ----------
function updatePlayer(dt) {
  let moved = 0;
  if (isPlaying() && !state.tower?.lift.riding) {
    const f = clamp((keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + touchMove.y, -1, 1);
    const s = clamp((keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + touchMove.x, -1, 1);
    if (f || s) {
      const len = Math.hypot(f, s);
      const fwdX = -Math.sin(player.yaw);
      const fwdZ = -Math.cos(player.yaw);
      const rightX = Math.cos(player.yaw);
      const rightZ = -Math.sin(player.yaw);
      const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7.0 : 4.7;
      const dx = ((fwdX * f + rightX * s) / len) * speed * dt;
      const dz = ((fwdZ * f + rightZ * s) / len) * speed * dt;
      const oldX = player.x;
      const oldZ = player.z;
      const nx = clamp(player.x + dx, -28.0, 28.0);
      if (!collidesAt(nx, player.z)) player.x = nx;
      const nz = clamp(player.z + dz, -27.0, 26.4);
      if (!collidesAt(player.x, nz)) player.z = nz;
      moved = Math.hypot(player.x - oldX, player.z - oldZ);
      if (moved > 0.0001) player.walkPhase += moved * 6.0;
    }
  }
  const targetMove = moved > 0.0001 ? 1 : 0;
  player.moveAmount += (targetMove - player.moveAmount) * Math.min(1, dt * 10);
  const targetFloor = state.floor === 0 ? floorHeightAt(player.x, player.z) : 0;
  player.floorTarget = targetFloor;
  player.floorSmooth += (targetFloor - player.floorSmooth) * Math.min(1, dt * 12);
}

function updateCamera() {
  const bob = Math.sin(player.walkPhase) * 0.028 * player.moveAmount;
  const lift = state.tower?.lift;
  const baseY = lift?.riding ? lift.carY : (state.floor === 0 ? player.floorSmooth : FLOOR_BASE[state.floor]);
  camera.position.set(player.x, 1.68 + baseY + bob, player.z);
  const sx = (Math.random() - 0.5) * player.shake;
  const sy = (Math.random() - 0.5) * player.shake;
  const roll = Math.sin(player.walkPhase * 0.5) * 0.005 * player.moveAmount + (Math.random() - 0.5) * player.shake * 0.5;
  camera.rotation.set(player.pitch + sx + player.recoil, player.yaw + sy, roll, 'YXZ');
  camera.updateMatrixWorld(true);
}

function stepSim(dt) {
  simTime += dt;
  // Queued speech lines (for example the second half of the bat/HR joke).
  if (state.pendingSpeech.length) {
    const due = state.pendingSpeech.filter((p) => p.at <= simTime);
    if (due.length) {
      state.pendingSpeech = state.pendingSpeech.filter((p) => p.at > simTime);
      for (const p of due) {
        if (p.worker && state.workerById.get(p.worker.id) === p.worker) addBubble(p.worker, p.text, p.kind || '');
      }
    }
  }
  updatePlayer(dt);
  physics.step(1 / 60, dt, 4);
  for (const w of state.workers) w.update(dt, simTime);
  if (state.build) state.build.update(dt, simTime);
  if (state.props) state.props.sync(dt);
  if (state.office) state.office.buffy.update(simTime, camera.position);
  if (state.tower) state.tower.update(dt);
  if (state.phones) state.phones.update(dt, state.floor);
  if (state.eggs) state.eggs.update(dt, simTime);
  if (state.rig) state.rig.update(dt);
  toolView.update(dt, simTime, player.moveAmount);

  // Keep every worker and ragdoll on the floor where its desk stands.
  syncWorkerVisibility();
  syncWorkerInstances(scene);

  // While riding, the cabin is sealed: no room bubbles should float over the doors.
  const riding = Boolean(state.tower?.lift.riding);
  if (riding && bubbles.length) clearBubbles();

  // Ambient office life: worker chatter, lobby/break-room talk, and the tannoy.
  if (!riding && simTime >= state.nextTalkAt) {
    state.nextTalkAt = simTime + 5.5 + Math.random() * 4.5;
    if (state.workers.some((w) => w.state === 'desk' && (w.spot.floor || 0) === state.floor)) {
      const talkers = state.workers.filter((w) => w.state === 'desk' && (w.spot.floor || 0) === state.floor);
      if (talkers.length) {
        const w = talkers[Math.floor(Math.random() * talkers.length)];
        const sleepy = w.effectiveMood() !== 'working';
        const cats = sleepy ? ['ambient.sleepy'] : ['ambient.typing', 'ambient.coffee', 'ambient.cubicle', 'ambient.boss'];
        const cat = cats[Math.floor(Math.random() * cats.length)];
        addBubble(w, ChatterPack.pick(cat, `${cat}-${w.index}-${state.ambientSerial++}-${simTime.toFixed(1)}`), '');
        sfx.play('chatter', { x: w.spot.seatX, y: (w.spot.baseY || 0) + 1.4, z: w.spot.seatZ });
      }
    } else if (state.floor > 0 && state.tower) {
      const anchor = state.tower.getTalkAnchor(state.floor);
      if (anchor) {
        const cat = state.floor === 1 ? 'ambient.lobby' : 'ambient.breakroom';
        addBubble(anchor, ChatterPack.pick(cat, `${cat}-${state.ambientSerial++}-${simTime.toFixed(1)}`), '');
        sfx.play('chatter');
      }
    }
  }
  if (simTime >= state.nextTannoyAt) {
    state.nextTannoyAt = simTime + 28 + Math.random() * 9;
    if (state.startedOnce) {
      toast(pick(TANNOY_LINES), '', 4200);
      sfx.play('tannoy');
    }
  }

  // Keyboard typing at a desk: a short typed burst from a worker who is typing on this floor.
  if (!riding && state.startedOnce && simTime >= state.nextKeyAt) {
    state.nextKeyAt = simTime + 0.5 + Math.random() * 0.6;
    const typers = state.workers.filter((w) => w.typing && (w.spot.floor || 0) === state.floor);
    if (typers.length) {
      const w = typers[Math.floor(Math.random() * typers.length)];
      sfx.play('keyboard', { x: w.spot.seatX, y: (w.spot.baseY || 0) + 1.3, z: w.spot.seatZ });
    }
  }

  if (player.sprayMist > 0) {
    player.sprayMist = Math.max(0, player.sprayMist - dt);
    camera.getWorldDirection(TMP_FWD);
    toolView.getMuzzleWorld(TMP_A);
    particles.emitMist(TMP_A, TMP_FWD);
  }
  particles.update(dt);
  pops.update(dt);
  player.shake *= Math.exp(-dt * 9);
  player.recoil += (0 - player.recoil) * Math.min(1, dt * 12);

  updateCamera();
  sfx.setListener(camera.position.x, camera.position.y, camera.position.z, player.yaw);
  syncLauncherScreen();
  syncMeetingScreen();
  updateBubbles();
  updateAimUi();
}

// ---------- Input ----------
// Touch controls: virtual stick walks, drag on the canvas looks, USE/ACT buttons fire tools and interact.
const touchMove = { x: 0, y: 0 };
const lookTouch = { id: null, x: 0, y: 0, moved: 0, at: 0 };
let stickTouchId = null;

function findTouch(list, id) {
  for (const t of list) if (t.identifier === id) return t;
  return null;
}

function resetTouchInput() {
  touchMove.x = 0;
  touchMove.y = 0;
  stickTouchId = null;
  lookTouch.id = null;
  if (dom.touchKnob) dom.touchKnob.style.transform = '';
}

function updateStick(clientX, clientY) {
  if (!dom.touchStick) return;
  const rect = dom.touchStick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.3;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > maxR) {
    dx = (dx / len) * maxR;
    dy = (dy / len) * maxR;
  }
  touchMove.x = clamp(dx / maxR, -1, 1);
  touchMove.y = clamp(-dy / maxR, -1, 1);
  if (dom.touchKnob) dom.touchKnob.style.transform = `translate(${dx}px, ${dy}px)`;
}

if (TOUCH_UI && dom.touchStick) {
  dom.touchStick.addEventListener('touchstart', (e) => {
    if (state.panelOpen || !isPlaying()) return;
    const t = e.changedTouches[0];
    if (!t || stickTouchId !== null) return;
    stickTouchId = t.identifier;
    updateStick(t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });
  dom.touchStick.addEventListener('touchmove', (e) => {
    if (stickTouchId === null) return;
    const t = findTouch(e.touches, stickTouchId) || findTouch(e.changedTouches, stickTouchId);
    if (!t) return;
    updateStick(t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });
  const endStick = (e) => {
    if (stickTouchId === null || !findTouch(e.changedTouches, stickTouchId)) return;
    touchMove.x = 0;
    touchMove.y = 0;
    stickTouchId = null;
    if (dom.touchKnob) dom.touchKnob.style.transform = '';
    e.preventDefault();
  };
  dom.touchStick.addEventListener('touchend', endStick);
  dom.touchStick.addEventListener('touchcancel', endStick);
}

renderer.domElement.addEventListener('touchstart', (e) => {
  if (!TOUCH_UI || state.panelOpen || !isPlaying() || lookTouch.id !== null) return;
  const t = e.changedTouches[0];
  if (!t) return;
  lookTouch.id = t.identifier;
  lookTouch.x = t.clientX;
  lookTouch.y = t.clientY;
  lookTouch.moved = 0;
  lookTouch.at = performance.now();
  e.preventDefault();
}, { passive: false });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (lookTouch.id === null) return;
  const t = findTouch(e.changedTouches, lookTouch.id);
  if (!t) return;
  const dx = t.clientX - lookTouch.x;
  const dy = t.clientY - lookTouch.y;
  lookTouch.moved += Math.abs(dx) + Math.abs(dy);
  lookTouch.x = t.clientX;
  lookTouch.y = t.clientY;
  player.yaw -= dx * 0.0052;
  player.pitch = clamp(player.pitch - dy * 0.0042, -1.25, 1.25);
  e.preventDefault();
}, { passive: false });
const endLook = (e) => {
  if (lookTouch.id === null) return;
  const t = findTouch(e.changedTouches, lookTouch.id);
  if (!t) return;
  const tapped = e.type === 'touchend' && lookTouch.moved < 12 && performance.now() - lookTouch.at < 500;
  lookTouch.id = null;
  if (tapped) tapWorkerAt(t.clientX, t.clientY);
};
renderer.domElement.addEventListener('touchend', endLook);
renderer.domElement.addEventListener('touchcancel', endLook);

// Build mode taps on the 3D view: a short touch places or selects, a drag does nothing.
const buildTouch = { id: null, x: 0, y: 0 };
renderer.domElement.addEventListener('touchstart', (e) => {
  if (!TOUCH_UI || !isBuildOpen() || buildTouch.id !== null) return;
  const t = e.changedTouches[0];
  if (!t) return;
  buildTouch.id = t.identifier;
  buildTouch.x = t.clientX;
  buildTouch.y = t.clientY;
  e.preventDefault();
}, { passive: false });
renderer.domElement.addEventListener('touchmove', (e) => {
  if (buildTouch.id === null) return;
  e.preventDefault();
}, { passive: false });
const endBuildTouch = (e) => {
  if (buildTouch.id === null) return;
  const t = findTouch(e.changedTouches, buildTouch.id);
  if (!t) return;
  buildTouch.id = null;
  if (Math.hypot(t.clientX - buildTouch.x, t.clientY - buildTouch.y) < 16) state.build.tap(t.clientX, t.clientY);
};
renderer.domElement.addEventListener('touchend', endBuildTouch);
renderer.domElement.addEventListener('touchcancel', () => { buildTouch.id = null; });

if (TOUCH_UI && dom.touchUse && dom.touchAct) {
  dom.touchUse.addEventListener('click', (e) => { e.preventDefault(); useTool(); });
  dom.touchAct.addEventListener('click', (e) => { e.preventDefault(); interact(); });
}
if (TOUCH_UI && dom.touchBuild) {
  dom.touchBuild.addEventListener('click', (e) => { e.preventDefault(); toggleBuildMode(); });
}

function requestPointerLockingElement() {
  return document.pointerLockElement === renderer.domElement;
}

document.addEventListener('pointerlockchange', () => {
  const locked = requestPointerLockingElement();
  state.pointerLocked = locked;
  if (locked) {
    state.fallback = false;
    state.lockFailed = false;
    state.startedOnce = true;
    dom.overlay.classList.add('hidden');
    dom.errorBox.classList.add('hidden');
    dom.fallbackBtn.classList.add('hidden');
    sfx.start();
    hidePrompt();
  } else {
    keys.clear();
    player.dragging = false;
    if (!state.panelOpen && !state.fallback && !isBuildOpen()) showOverlay(state.startedOnce ? 'pause' : 'start');
  }
});

document.addEventListener('pointerlockerror', () => onPointerLockFailed());

window.addEventListener('keydown', (e) => {
  if (state.lookOpen) {
    if (e.code === 'Escape' || e.code === 'KeyE') {
      e.preventDefault();
      closeLookAndResume();
    }
    return;
  }
  if (state.panelOpen) {
    if (e.code === 'Escape') {
      e.preventDefault();
      closePanelAndResume();
      return;
    }
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (e.code === 'KeyA') {
      e.preventDefault();
      stepReport(-1);
    } else if (e.code === 'KeyD') {
      e.preventDefault();
      stepReport(1);
    }
    return;
  }
  // Build mode: B opens and closes the tray, Q and E turn the selected thing, Esc closes the tray.
  if (e.code === 'KeyB' && !e.repeat) {
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (state.startedOnce || isBuildOpen()) {
      e.preventDefault();
      toggleBuildMode();
      return;
    }
  }
  if (isBuildOpen()) {
    if (e.code === 'Escape') {
      e.preventDefault();
      closeBuildMode();
      return;
    }
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (e.code === 'KeyQ') {
      e.preventDefault();
      state.build.turnSelected(-1);
      return;
    }
    if (e.code === 'KeyE') {
      e.preventDefault();
      state.build.turnSelected(1);
      return;
    }
    return;
  }
  if (e.code === 'Escape' && state.fallback) {
    e.preventDefault();
    state.fallback = false;
    keys.clear();
    player.dragging = false;
    showOverlay('pause');
    return;
  }
  if (!isPlaying()) return;
  const moveCodes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
  if (e.repeat) {
    if (moveCodes.includes(e.code)) keys.add(e.code);
    return;
  }
  if (e.code === 'Digit1') { selectTool('whip'); return; }
  if (e.code === 'Digit2') { selectTool('newspaper'); return; }
  if (e.code === 'Digit3') { selectTool('spray'); return; }
  if (e.code === 'Digit4') { selectTool('stamp'); return; }
  if (e.code === 'Digit5') { selectTool('bat'); return; }
  if (e.code === 'Digit6') { selectTool('gun'); return; }
  if (e.code === 'KeyE') { e.preventDefault(); interact(); return; }
  if (e.code === 'KeyF' && state.fallback) { e.preventDefault(); useTool(); return; }
  if (e.code === 'KeyR') { e.preventDefault(); tidyUp(); return; }
  if (moveCodes.includes(e.code)) {
    keys.add(e.code);
    e.preventDefault();
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear();
  player.dragging = false;
});

window.addEventListener('mousemove', (e) => {
  if (state.panelOpen || state.lookOpen) return;
  if (isBuildOpen()) {
    if (player.dragging) player.dragDist += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    return;
  }
  if (state.pointerLocked) {
    player.yaw -= (e.movementX || 0) * 0.0022;
    player.pitch -= (e.movementY || 0) * 0.0020;
    player.pitch = clamp(player.pitch, -1.25, 1.25);
  } else if (state.fallback && player.dragging) {
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    player.dragDist += Math.abs(dx) + Math.abs(dy);
    player.yaw -= dx * 0.004;
    player.pitch -= dy * 0.0035;
    player.pitch = clamp(player.pitch, -1.25, 1.25);
  }
});

renderer.domElement.addEventListener('mousedown', (e) => {
  if (state.panelOpen || state.lookOpen) return;
  if (isBuildOpen()) {
    if (e.button === 0) {
      e.preventDefault();
      player.dragging = true;
      player.dragDist = 0;
    }
    return;
  }
  if (state.pointerLocked) {
    if (e.button === 0) {
      e.preventDefault();
      useTool();
    }
    return;
  }
  if (state.fallback) {
    if (e.button === 0) {
      e.preventDefault();
      player.dragging = true;
      player.dragDist = 0;
    }
    return;
  }
  if (e.button === 0) requestStart();
});

window.addEventListener('mouseup', (e) => {
  if (isBuildOpen()) {
    if (player.dragging) {
      player.dragging = false;
      if (e.button === 0 && player.dragDist < 10) state.build.tap(e.clientX, e.clientY);
    }
    return;
  }
  if (state.fallback && player.dragging) {
    player.dragging = false;
    if (e.button === 0 && player.dragDist < 7 && isPlaying()) useTool();
  }
});

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('wheel', (e) => {
  if (!isPlaying()) return;
  e.preventDefault();
  const order = Object.keys(TOOLS).filter((k) => !TOOLS[k].weapon || state.weapons[k]);
  const idx = order.indexOf(state.selectedTool);
  const next = (idx + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
  selectTool(order[next]);
}, { passive: false });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = fovFor();
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

dom.startBtn.addEventListener('click', () => {
  dom.errorBox.classList.add('hidden');
  sfx.start();
  requestStart();
});
dom.fallbackBtn.addEventListener('click', beginFallback);
dom.panelClose.addEventListener('click', closePanelAndResume);
dom.lookClose.addEventListener('click', closeLookAndResume);
dom.lookPutBack.addEventListener('click', closeLookAndResume);
dom.reportPrev.addEventListener('click', () => stepReport(-1));
dom.reportNext.addEventListener('click', () => stepReport(1));
dom.sendNoteBtn.addEventListener('click', handleSendNote);
dom.talkSendBtn.addEventListener('click', handleTalkSend);
dom.talkInput.addEventListener('input', () => {
  if (state.panelOpen && state.panelWorker) setTalkDraft(state.panelWorker);
});
dom.talkInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleTalkSend();
  }
});
dom.wakeBtn.addEventListener('click', () => {
  const w = state.panelWorker;
  if (!w) return;
  if (w.isSleepy()) {
    wakeWorker(w);
    dom.noteFeedback.textContent = 'Woken up. Temporarily.';
    dom.noteFeedback.className = 'note-feedback';
  } else {
    pokeWorker(w);
    dom.noteFeedback.textContent = 'Already awake. Poked anyway.';
    dom.noteFeedback.className = 'note-feedback';
  }
});
dom.noteInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    handleSendNote();
  }
});

for (const s of slots) {
  s.addEventListener('click', () => {
    selectTool(s.dataset.tool);
    try { s.blur(); } catch { /* ignore */ }
  });
}

// ---------- Test / inspection API ----------
function findWorker(idOrTitle) {
  if (!idOrTitle) return null;
  const key = String(idOrTitle);
  const built = state.build
    ? (state.build.getAgent(key) || [...state.build.agents.values()].find((w) => w.chatId === key || w.workerName === key || w.title === key))
    : null;
  return built
    || state.workerById.get(idOrTitle)
    || state.workers.find((w) => w.chatId === idOrTitle || w.title === idOrTitle || w.id === key)
    || null;
}

function apiSpawnWorker(payload = {}) {
  state.apiPaused = true;
  let project = payload.projectName ? state.projects.find((p) => p.name === payload.projectName) : null;
  if (!project) {
    project = state.projects.find((p) => p.name === 'Test Lab');
    if (!project) {
      project = { id: 'test-lab', name: 'Test Lab', site: 'test', siteLabel: 'Test', chats: [] };
      state.projects.unshift(project);
    }
  }
  testCounter++;
  const chat = {
    id: `test-${Date.now().toString(36)}-${testCounter}`,
    title: payload.title || `Test worker ${testCounter}`,
    status: ['working', 'waiting', 'done', 'failed'].includes(payload.status) ? payload.status : 'working',
    lastMessage: payload.lastMessage || 'Just testing the ragdoll physics.',
    url: '',
    active: false
  };
  project.chats.push(chat);
  rebuildOffice();
  updateBadge();
  updateOverlayNote();
  const w = state.workers.find((worker) => worker.chatId === chat.id);
  if (!w) return { ok: false, error: 'No desk was free for the test worker.' };
  return { ok: true, id: w.id, workerId: w.id, chatId: chat.id, title: chat.title, project: project.name, department: w.spot.dept.name };
}

function apiHitWorker(id, toolName = 'whip') {
  state.apiPaused = true;
  const w = findWorker(id);
  if (!w) return { ok: false, error: `Worker not found: ${id}` };
  const def = TOOLS[toolName] || TOOLS.whip;
  const before = w.getTorsoWorld(new THREE.Vector3()).toArray();
  w.getAimPoint(TMP_A);
  TMP_C.set(TMP_A.x - camera.position.x, 0, TMP_A.z - camera.position.z);
  if (TMP_C.lengthSq() < 0.0001) TMP_C.set(0, 0, -1);
  TMP_C.normalize();
  toolView.play(def.key, def.anim);
  if (typeof sfx[def.sfx] === 'function') sfx[def.sfx]();
  applyHitToWorker(w, def, TMP_C.clone());
  return { ok: true, id: w.id, workerId: w.id, chatId: w.chatId, title: w.title, tool: def.key, state: w.state, before };
}

window.__office = {
  ready: false,
  getState() {
    return {
      ready: this.ready,
      badgeMode: state.badgeMode,
      demo: state.badgeMode === 'demo' || state.badgeMode === 'demo-wait',
      source: state.dataSource,
      sourceLine: dom.sourceLine ? dom.sourceLine.textContent : '',
      feedUpdatedAt: state.feedUpdatedAt,
      feedStale: Boolean(state.feedStale),
      feedSource: state.feedSource,
      feedCollectedAt: state.feedCollectedAt,
      feedRefreshMs: LIVE_FEED_REFRESH_MS,
      projects: (state.layout?.departments || []).map((d) => ({ name: d.name, site: d.site, chats: d.spotIds.length, overflow: d.overflow, floor: d.floor, room: d.room })),
      rooms: (state.layout?.departments || []).map((d) => ({ name: d.name, floor: d.floor, room: d.room, cx: d.centerX, cz: d.centerZ, width: d.width, depth: d.depth })),
      workerFloors: [0, 1, 2].map((f) => state.workers.filter((w) => (w.spot.floor || 0) === f).length),
      basementWorkers: state.workers.filter((w) => w.spot && (w.spot.floor || 0) === BASEMENT_FLOOR).length,
      workers: state.workers.length,
      workerList: state.workers.map((w) => ({ id: w.id, title: w.title, name: w.workerName || '', job: w.job || '', status: w.status, state: w.state, mood: w.effectiveMood(), floor: w.spot.floor || 0, basement: Boolean(w.spot.basement), hoursSinceMove: w.spot.basement ? (w.spot.staleHours ?? null) : null })),
      selectedTool: state.selectedTool,
      weapons: { ...state.weapons },
      meeting: meetingInfo(),
      launcher: launcherInfo(),
      shop: shopInfo(),
      signs: CORRIDOR_SIGNS.map((s) => ({ key: s.key, arrow: s.arrow, title: s.title, sub: s.sub })),
      bubbles: bubbles.map((b) => b.el.textContent),
      speechLog: state.speechLog.slice(-30),
      floor: state.floor,
      floorShort: FLOOR_SHORT[state.floor],
      floorName: FLOOR_NAMES[state.floor],
      lift: state.tower ? state.tower.lift.snapshot() : null,
      phones: state.phones ? state.phones.getStates() : [],
      eggs: { found: state.eggs ? state.eggs.foundCount : 0, total: state.eggs ? state.eggs.count : 0 },
      frames: state.frames,
      panelOpen: state.panelOpen,
      panelWorkerId: state.panelOpen && state.panelWorker ? state.panelWorker.id : null,
      panelReport: (() => {
        if (!state.panelOpen || !state.reportList[state.reportIndex]) return null;
        const e = state.reportList[state.reportIndex];
        return {
          ownerId: e.owner.id,
          worker: e.owner.workerName || '',
          job: e.owner.job || '',
          file: e.report.file,
          date: e.report.date,
          status: e.report.status,
          image: e.report.image || '',
          index: state.reportIndex + 1,
          count: state.reportList.length
        };
      })(),
      playing: isPlaying(),
      touch: TOUCH_UI,
      fallback: state.fallback,
      player: { x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch },
      camera: { x: Number(camera.position.x.toFixed(3)), y: Number(camera.position.y.toFixed(3)), z: Number(camera.position.z.toFixed(3)), fov: camera.fov, aspect: camera.aspect },
      fps: state.fps,
      bridgeUrl: BRIDGE_URL,
      overflowTotal: state.layout?.overflowTotal || 0,
      hiddenDepts: state.layout?.hiddenDepts || 0
    };
  },
  spawnWorker(payload = {}) {
    return apiSpawnWorker(payload);
  },
  hitWorker(id, toolName = 'whip') {
    return apiHitWorker(id, toolName);
  },
  step(seconds = 0.25) {
    const total = clamp(Number(seconds) || 0, 0, 5);
    const steps = Math.max(1, Math.round(total * 60));
    for (let i = 0; i < steps; i++) stepSim(1 / 60);
    return { ok: true, steps, state: this.getState() };
  },
  getDeskSigns() {
    return state.workers.map((w) => ({ id: w.id, title: w.title, name: w.workerName || '', job: w.job || '', floor: w.spot.floor || 0 }));
  },
  getWorkerPositions() {
    return state.workers.map((w) => ({
      id: w.id,
      title: w.title,
      status: w.status,
      state: w.state,
      mood: w.effectiveMood(),
      ragdoll: Boolean(w.ragdoll),
      stamp: w.stampWord || '',
      awake: Boolean(w.awake),
      torso: w.getTorsoWorld(new THREE.Vector3()).toArray(),
      head: w.getHeadWorld(new THREE.Vector3()).toArray(),
      sip: w.sipAmount || 0,
      typing: Boolean(w.typing),
      cupVisible: Boolean(w.sipCup && w.sipCup.visible),
      armL: w.armL.rotation.x,
      armR: w.armR.rotation.x,
      headX: w.headGroup.rotation.x
    }));
  },
  desks() {
    return state.props ? state.props.getDeskSummary() : { count: 0, towers: 0, glowPanels: 0, plants: 0, keyboards: 0, cups: 0, items: [] };
  },
  breakArea() {
    return {
      floor: BREAK_AREA.floor,
      items: [...BREAK_AREA.items],
      couch: { ...BREAK_AREA.couch },
      vending: { ...BREAK_AREA.vending },
      cooler: { ...BREAK_AREA.cooler },
      onFloor: state.floor === BREAK_AREA.floor,
      found: Boolean(state.tower && state.tower.root && state.tower.floors && state.tower.floors[BREAK_AREA.floor])
    };
  },
  getPropPositions() {
    if (!state.props) return [];
    const out = [];
    for (let i = 0; i < state.props.count; i++) {
      const spot = state.props.spots[i];
      for (const prop of ['monitor', 'chair', 'mug', 'paper']) {
        const b = state.props.bodies[prop][i].body;
        out.push({ prop, index: i, title: spot.chat.title, pos: [b.position.x, b.position.y, b.position.z], sleeping: b.sleepState === CANNON.Body.SLEEPING });
      }
    }
    return out;
  },
  openDesk(id) {
    const w = findWorker(id);
    if (!w) return { ok: false, error: 'Worker not found.' };
    openPanel(w);
    return { ok: true, panelOpen: state.panelOpen, title: w.title };
  },
  wakeWorker(id) {
    const w = findWorker(id);
    if (!w) return { ok: false, error: 'Worker not found.' };
    return { ok: true, woke: wakeWorker(w), state: w.state, awake: w.awake };
  },
  selectTool(key) {
    selectTool(key, false);
    return state.selectedTool;
  },
  debugHideOverlay() {
    dom.overlay.classList.add('hidden');
  },
  debugShowOverlay() {
    showOverlay('pause');
  },
  debugFallback() {
    beginFallback();
    return true;
  },
  debugRefresh() {
    return refreshOffice(true);
  },
  debugTeleport(x, z, yaw = 0, pitch = 0) {
    const maxZ = state.floor === 0 ? 26.4 : 25.6;
    player.x = clamp(Number(x) || 0, -27.5, 27.5);
    player.z = clamp(Number(z) || 0, -26, maxZ);
    player.yaw = Number(yaw) || 0;
    player.pitch = clamp(Number(pitch) || 0, -1.25, 1.25);
    player.floorSmooth = state.floor === 0 ? floorHeightAt(player.x, player.z) : 0;
    updateCamera();
    updateAimUi();
    return { x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch };
  },
  debugLookAt(x, y, z) {
    const eyeY = 1.68 + (state.floor === 0 ? floorHeightAt(player.x, player.z) : FLOOR_BASE[state.floor]);
    const dx = Number(x) - player.x;
    const dy = Number(y) - eyeY;
    const dz = Number(z) - player.z;
    const flat = Math.hypot(dx, dz) || 0.0001;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = clamp(Math.atan2(dy, flat), -1.25, 1.25);
    updateCamera();
    return { yaw: player.yaw, pitch: player.pitch };
  },
  // Jump straight to a floor without riding the lift. For screenshots and debugging only.
  debugFloor(level) {
    if (!state.tower) return false;
    const n = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
    state.tower.lift.snapTo(n);
    applyFloorChange(n, { playerInside: false });
    return true;
  },
  getPerfInfo() {
    const seen = new Set();
    let textureBytes = 0;
    const addTexture = (tex) => {
      if (!tex || seen.has(tex)) return;
      seen.add(tex);
      const img = tex.image;
      const w = img && (img.width || img.videoWidth) || 0;
      const h = img && (img.height || img.videoHeight) || 0;
      if (!w || !h) return;
      const mips = tex.generateMipmaps && tex.minFilter !== THREE.NearestFilter && tex.minFilter !== THREE.LinearFilter ? 4 / 3 : 1;
      textureBytes += w * h * 4 * mips;
    };
    const shown = (obj) => {
      for (let o = obj; o; o = o.parent) if (!o.visible) return false;
      return true;
    };
    scene.traverse((obj) => {
      if (!shown(obj)) return;
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        for (const key of ['map', 'alphaMap', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'bumpMap', 'specularMap']) {
          addTexture(m && m[key]);
        }
      }
      if (obj.isLight && obj.shadow && obj.shadow.map) addTexture(obj.shadow.map.texture);
    });
    const info = renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      lines: info.render.lines,
      textures: info.memory.textures,
      geometries: info.memory.geometries,
      textureBytes,
      sceneTextures: seen.size
    };
  },
  getSceneCounts() {
    const rows = {};
    const shown = (obj) => {
      for (let o = obj; o; o = o.parent) if (!o.visible) return false;
      return true;
    };
    scene.traverse((obj) => {
      if (!obj.isMesh || !shown(obj)) return;
      let top = obj;
      while (top.parent && top.parent !== scene) top = top.parent;
      let key = top.name || top.type;
      if (/^worker-\d/.test(key)) key = 'workers';
      if (!rows[key]) rows[key] = { meshes: 0, casters: 0, tris: 0 };
      const g = obj.geometry;
      const per = g.index ? g.index.count / 3 : g.attributes.position ? g.attributes.position.count / 3 : 0;
      rows[key].meshes++;
      if (obj.castShadow) rows[key].casters++;
      rows[key].tris += Math.round(per * (obj.isInstancedMesh ? obj.count : 1));
    });
    return rows;
  },
  getRenderInfo() {
    const info = renderer.info.render;
    return {
      frames: state.frames,
      calls: info.calls,
      triangles: info.triangles,
      points: info.points,
      lines: info.lines,
      canvas: { width: renderer.domElement.width, height: renderer.domElement.height },
      toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure,
      fog: Boolean(scene.fog),
      background: scene.background ? `#${scene.background.getHexString()}` : null
    };
  },
  getExtras() {
    const eggs = state.eggs ? state.eggs.list() : [];
    return {
      // Keep the original three office floors in `floors`; the basement is reported separately.
      floors: state.tower ? state.tower.floorsInfo.slice(0, 3) : [],
      basementFloor: state.tower && state.tower.floorsInfo[3] ? { ...state.tower.floorsInfo[3] } : null,
      eggsTotal: eggs.length,
      eggsFound: state.eggs ? state.eggs.foundCount : 0,
      eggsByFloor: [0, 1, 2].map((f) => eggs.filter((e) => e.floor === f).length),
      eggs: eggs.map((e) => ({ id: e.id, floor: e.floor, found: e.found })),
      chatter: ChatterPack.stats(),
      audio: sfx.debugState(),
      office: state.office
        ? { glassWalls: state.office.glassWalls, roomScreens: state.office.roomScreens }
        : { glassWalls: 0, roomScreens: 0 },
      ui: {
        hintStrip: dom.hintStrip ? dom.hintStrip.textContent.replace(/\s+/g, ' ').trim() : '',
        floorBadge: dom.floorBadge ? dom.floorBadge.textContent : '',
        eggBadge: dom.eggBadge ? dom.eggBadge.textContent : ''
      }
    };
  },
  basement() {
    const workers = state.workers.filter((w) => w.spot && w.spot.basement);
    const monitors = state.props?.getBasementMonitors ? state.props.getBasementMonitors() : [];
    const deptIds = new Set((state.layout?.departments || []).map((d) => d.id));
    const localChats = (state.projects || []).filter((p) => p && p.local).reduce((n, p) => n + (Array.isArray(p.chats) ? p.chats.length : 0), 0);
    return {
      floor: BASEMENT_FLOOR,
      name: FLOOR_NAMES[BASEMENT_FLOOR],
      short: FLOOR_SHORT[BASEMENT_FLOOR],
      baseY: FLOOR_BASE[BASEMENT_FLOOR],
      projects: (state.layout?.basement?.projects || []).map((p) => ({ ...p })),
      localChats,
      count: workers.length,
      inDepartments: workers.filter((w) => deptIds.has(w.spot.project.id)).length,
      room: state.tower?.basementInfo ? { ...state.tower.basementInfo } : null,
      monitors,
      workers: workers.map((w) => ({
        id: w.id,
        title: w.title,
        floor: w.spot.floor,
        name: w.workerName || '',
        job: w.job || '',
        ragdoll: Boolean(w.ragdoll),
        deskSign: Boolean(w.spot.plate && w.spot.plate.mesh.visible),
        staleText: w.spot.staleTag ? w.spot.staleTag.state.text : '',
        hoursSinceMove: w.spot.staleHours ?? null,
        wallZ: w.spot.wallZ,
        deskZ: w.spot.deskZ
      }))
    };
  },
  lift: {
    snapshot() { return state.tower ? state.tower.lift.snapshot() : null; },
    panel() {
      const lift = state.tower?.lift;
      const data = lift ? lift.panel() : { floors: [], currentFloor: 0, targetFloor: 0, phase: 'idle' };
      const buttons = dom.liftPanel ? [...dom.liftPanel.querySelectorAll('button[data-floor]')].map((b) => ({ level: Number(b.dataset.floor), text: b.textContent, current: b.classList.contains('current') })) : [];
      return { ...data, visible: Boolean(dom.liftPanel && !dom.liftPanel.classList.contains('hidden')), buttons };
    },
    goTo(level, opts = {}) { return state.tower ? state.tower.lift.goTo(level, opts) : false; },
    callTo(level) { return state.tower ? state.tower.lift.callTo(level) : false; },
    openDoors() { return state.tower ? state.tower.lift.openDoors() : false; },
    closeDoors() { return state.tower ? state.tower.lift.closeDoors() : false; },
    nextFloor() { return state.tower ? state.tower.lift.nextFloor() : false; },
    snap(level) { return window.__office.debugFloor(level); }
  },
  meeting: {
    buttons() { return MEETING_BUTTONS.map((b) => ({ key: b.key, label: b.label, color: b.color })); },
    info() { return meetingInfo(); },
    targets() {
      const list = state.tower?.meeting ? state.tower.meeting.getTargets(MEETING_ROOM.floor) : [];
      return list.map((t) => ({ key: t.key, label: t.label, point: [t.point.x, t.point.y, t.point.z] }));
    },
    press(key) { return pressMeetingButton(key); }
  },
  armory: {
    mounts() { return state.tower?.armory ? state.tower.armory.mounts() : []; },
    targets() {
      const list = state.tower?.armory ? state.tower.armory.getTargets(ARMORY_ROOM.floor) : [];
      return list.map((t) => ({ type: t.type, label: t.label, point: [t.point.x, t.point.y, t.point.z] }));
    },
    take(type) { return pickUpWeapon(type); }
  },
  signs() {
    return CORRIDOR_SIGNS.map((s) => ({ key: s.key, arrow: s.arrow, title: s.title, sub: s.sub }));
  },
  launcher: {
    info() { return launcherInfo(); },
    targets() {
      const list = state.tower?.launcher ? state.tower.launcher.getTargets(LAUNCHER.floor) : [];
      return list.map((t) => ({ key: t.key, label: t.label, point: [t.point.x, t.point.y, t.point.z] }));
    },
    press() { return pressLauncher(); }
  },
  shop: {
    info() { return shopInfo(); },
    games() { return SHOP_GAMES.map((g) => ({ id: g.id, name: g.name, price: g.price, tagline: g.tagline, cover: g.art })); },
    targets() {
      const list = state.tower?.shop ? state.tower.shop.getTargets(GAME_SHOP.floor) : [];
      return list.map((t) => ({ id: t.id, name: t.name, price: t.price, cover: t.cover, point: [t.point.x, t.point.y, t.point.z] }));
    },
    take(id) { return pickUpBox(id); },
    putBack() { return putBackBox(false); },
    closeLook() { return putBackBox(false); }
  },
  audio: {
    play(name, pos = null) { sfx.play(name, pos); return sfx.debugState(); }
  },
  phones: {
    ring(index = 0, seed = null) { return state.phones ? state.phones.ring(index, seed) : null; },
    answer(index = 0) { return state.phones ? state.phones.answer(index) : null; },
    toggleHold(index = 0) { return state.phones ? state.phones.toggleHold(index) : null; },
    transfer(index = 0) { return state.phones ? state.phones.transfer(index) : null; },
    hangUp(index = 0) { return state.phones ? state.phones.hangUp(index) : null; },
    states() { return state.phones ? state.phones.getStates() : []; }
  },
  eggs: {
    list() { return state.eggs ? state.eggs.list() : []; },
    collect(index) {
      const r = state.eggs ? state.eggs.forceCollect(index) : null;
      if (r) updateFloorBadge();
      return r;
    },
    found() { return state.eggs ? state.eggs.foundCount : 0; },
    count() { return state.eggs ? state.eggs.count : 0; }
  },
  build: {
    catalog() { return BUILD_ITEMS.map((i) => ({ kind: i.kind, label: i.label })); },
    info() { return state.build ? state.build.info() : { open: false, placeKind: '', moveMode: false, selectedId: '', selected: null, count: 0, items: [] }; },
    items() { return state.build ? state.build.itemList() : []; },
    agents() { return state.build ? state.build.agentInfo() : []; },
    isOpen() { return isBuildOpen(); },
    open() { return openBuildMode(); },
    close() { return closeBuildMode(); },
    toggle() { return toggleBuildMode(); },
    choose(kind) { return state.build ? state.build.choose(kind) : false; },
    place(kind, x, z, opts = {}) { return state.build ? state.build.place(kind, x, z, opts) : null; },
    select(id) { return state.build ? state.build.select(id) : false; },
    deselect() { if (state.build) state.build.deselect(); return true; },
    move(x, z) { return state.build ? state.build.moveSelected(x, z) : null; },
    moveMode() { return state.build ? state.build.toggleMoveMode() : false; },
    turn(dir = 1) { return state.build ? state.build.turnSelected(dir) : null; },
    bin() { return state.build ? state.build.binSelected() : null; },
    rename(name) { return state.build ? state.build.renameSelected(name) : { ok: false }; },
    talk() { return state.build ? state.build.talkSelected() : false; },
    tapAt(x, y) { return state.build ? state.build.tap(x, y) : null; },
    projectFloor(x, z) { return state.build ? state.build.projectFloor(x, z) : null; },
    saved() { return state.build ? state.build.saved() : null; },
    storageKey() { return BUILD_STORAGE_KEY; },
    reset() { return state.build ? state.build.reset() : null; },
    resetAsk() { return state.build ? state.build.requestReset() : false; },
    findWorker(id) { const w = findWorker(id); return w && w.spot && w.spot.buildAgent ? w.id : null; }
  },
  getBridgeUrl() {
    return BRIDGE_URL;
  }
};

// ---------- Boot ----------
function boot() {
  state.rig = createLightingRig(scene, renderer);
  state.tower = createOfficeTower({ scene, sfx });
  state.phones = new PhoneSystem({ scene, sfx, onSay: (phone, text, kind) => addBubble(phone.anchor, text, kind) });
  state.phones.onHint = (text) => toast(text, '', 4600);
  state.eggs = new EggSystem({ scene });
  state.build = new BuildMode({
    scene,
    camera,
    renderer,
    physics,
    sfx,
    dom: {
      tray: dom.buildTray, title: dom.buildTitle, close: dom.buildClose, reset: dom.buildReset, items: dom.buildItems,
      selection: dom.buildSelection, selName: dom.buildSelName, selHint: dom.buildSelHint,
      move: dom.buildMove, turnL: dom.buildTurnL, turnR: dom.buildTurnR, bin: dom.buildBin,
      agentRow: dom.buildAgentRow, agentName: dom.buildAgentName, rename: dom.buildRename, talk: dom.buildTalk,
      hint: dom.buildHint
    },
    getFloor: () => state.floor,
    groundY: (floor, x, z) => (floor === 0 ? floorHeightAt(x, z) + 0.02 : FLOOR_BASE[floor] + 0.03),
    baseY: (floor, x, z) => (floor === 0 ? floorHeightAt(x, z) : FLOOR_BASE[floor]),
    onSay: (worker, text, kind) => addBubble(worker, text, kind),
    onTalk: (worker) => talkToBuildAgent(worker),
    onSelectAgent: (worker) => {
      state.meetingTargetId = worker.id;
      state.meetingScreenSig = '';
    },
    onDeselect: () => {
      // Keep the meeting target as it is when nothing is selected.
    },
    onPlace: () => { hidePrompt(); },
    onReset: () => {
      state.meetingTargetId = '';
      state.meetingScreenSig = '';
      hidePrompt();
    }
  });
  state.build.onCloseRequest = () => closeBuildMode();
  buildLiftPanelButtons();
  // Put back the things and agents saved in the browser from the last visit.
  state.build.load();
  state.tower.onFloorChange = (level, opts) => applyFloorChange(level, opts);
  updateBadge();
  updateFloorBadge();
  applyOffice(demoOffice(), 'demo');
  selectTool('whip', false);
  refreshHotbar();
  updateOverlayNote();

  let last = performance.now();
  let frames = 0;
  function animate(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    stepSim(dt);
    renderer.render(scene, camera);
    state.frames++;
    frames++;
    updateFps(dt, frames);
    if (simTime - state.lastStatsAt > 1.0) {
      state.lastStatsAt = simTime;
      updateStats();
      if (state.panelOpen && state.panelWorker) fillPanel(state.panelWorker);
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);

  window.__office.ready = true;
  refreshOffice(true);
  setInterval(() => refreshOffice(false), 1000);
  setInterval(updateSourceLine, 1000);
  if (FORCE_DEMO) updateBadge();
}

try {
  boot();
} catch (err) {
  showError(err);
}
