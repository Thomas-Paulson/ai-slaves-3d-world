// Builds the whole cartoon office: hall, departments, signs, Buffy and static physics.
// All geometry and textures are made in code. Nothing is downloaded.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FLOOR_BASE, FLOOR_COUNT, BASEMENT_FLOOR } from './tower.js';
import { workerIdentity } from './reports.js';
import { batchStatic } from './batch.js';

export const DESK_TOP = 1.02;
// The worker sits beside the CRT (not hidden behind it), so faces and typing are easy to see.
export const SEAT_DX = 0.54;
export const SEAT_BACK = 0.92;
export const MONITOR_DX = -0.08;
export const HALL = { minX: -27.3, maxX: 27.3, minZ: -26.2, maxZ: 25.4, wallX: 28.8, backZ: -27.9, frontZ: 27.2, wallH: 5.6 };
export const DAIS = { minX: -9, maxX: 9, minZ: -27.0, maxZ: -17.2, height: 0.38, rampHalfW: 2.5, rampEndZ: -15.85 };
export const MAX_DEPTS = 18;
export const MAX_PER_DEPT = 15;
export const MAX_WORKERS = 48;
export const BASEMENT_ROWS = 4;
export const BASEMENT_COLS = 16;
export const BASEMENT_STYLE = { main: '#3a8f8a', dark: '#17393b', light: '#b8e6e0' };

export function isLocalProject(project) {
  if (!project || typeof project !== 'object') return false;
  return project.local === true || project.project === 'local' || Boolean(project.project && typeof project.project === 'object' && project.project.local === true) || project.kind === 'local' || project.onComputer === true;
}

const DEPT_STYLES = [
  { main: '#ff8a3d', dark: '#b34a12', light: '#ffe0c2' },
  { main: '#ff5d8f', dark: '#a52a56', light: '#ffd7e4' },
  { main: '#18b6ad', dark: '#0b6e72', light: '#c8f4ef' },
  { main: '#4b8dff', dark: '#244fae', light: '#d4e4ff' },
  { main: '#8c63ff', dark: '#4d2fa8', light: '#e2d8ff' },
  { main: '#45c96b', dark: '#1d7a3b', light: '#d5f8dd' },
  { main: '#f5b82e', dark: '#996a07', light: '#fff0c2' },
  { main: '#ff6b6b', dark: '#9e2a32', light: '#ffe0e0' },
  { main: '#22c1c3', dark: '#0d6b73', light: '#ccf5f5' },
  { main: '#d977ff', dark: '#74359c', light: '#f0d8ff' },
  { main: '#ffa94d', dark: '#9c5511', light: '#ffe8cc' },
  { main: '#5ec8ff', dark: '#1c6b96', light: '#d6f1ff' }
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function floorHeightAt(x, z) {
  if (x >= DAIS.minX && x <= DAIS.maxX && z >= DAIS.minZ && z <= DAIS.maxZ) return DAIS.height;
  if (Math.abs(x) <= DAIS.rampHalfW && z > DAIS.maxZ && z < DAIS.rampEndZ) {
    const t = (DAIS.rampEndZ - z) / (DAIS.rampEndZ - DAIS.maxZ);
    return clamp(t, 0, 1) * DAIS.height;
  }
  return 0;
}

// Rooms that already exist in the building. Floor 0 is the Operations hall, floor 1 is
// Lobby & Reception, floor 2 is Break Room & Print. Each room takes one department, and
// two when the feed brings more projects than the building has rooms.
export const ROOM_DEFS = [
  { floor: 0, name: 'Operations West', cx: -16.6, cz: 4.0, halfW: 8.0, halfD: 9.0 },
  { floor: 0, name: 'Operations East', cx: 16.6, cz: 1.0, halfW: 8.0, halfD: 10.0 },
  { floor: 0, name: 'Entrance Wing', cx: -16.6, cz: 20.2, halfW: 8.0, halfD: 3.9 },
  { floor: 1, name: 'Lobby West', cx: -14.75, cz: -14.6, halfW: 8.8, halfD: 6.6 },
  { floor: 1, name: 'Mezzanine', cx: 17.2, cz: -6.5, halfW: 7.2, halfD: 8.0 },
  { floor: 1, name: 'Lobby East', cx: 17.2, cz: 9.5, halfW: 7.2, halfD: 5.0 },
  { floor: 2, name: 'Break Room Wing', cx: -16.4, cz: 15.0, halfW: 7.6, halfD: 7.6 },
  { floor: 2, name: 'Front Hall', cx: 0.6, cz: 18.6, halfW: 5.2, halfD: 5.2 },
  { floor: 2, name: 'Print Room', cx: 16.5, cz: -22.0, halfW: 8.0, halfD: 2.1 }
];
const ROOM_GAP = 1.8;
const COL_MIN = 2.45;
const ROW_MIN = 2.45;

function zoneCapacity(halfW, halfD) {
  if (halfW * 2 < 4.4 || halfD * 2 < 3.0) return 0;
  const usableW = halfW * 2 - 2.3;
  const usableD = halfD * 2 - 2.4;
  let cap = 0;
  for (let cols = 1; cols <= 6; cols++) {
    if (usableW / cols < COL_MIN) break;
    for (let rows = 1; rows <= 4; rows++) {
      if (rows > 1 && usableD / rows < ROW_MIN) break;
      cap = Math.max(cap, cols * rows);
    }
  }
  return Math.min(cap, MAX_PER_DEPT);
}

// Cut a room in two, along the axis that keeps the most desks.
function splitSlots(room) {
  const zHalfD = (room.halfD * 2 - ROOM_GAP) / 4;
  const zCap = zoneCapacity(room.halfW, zHalfD);
  const xHalfW = (room.halfW * 2 - ROOM_GAP) / 4;
  const xCap = zoneCapacity(xHalfW, room.halfD);
  if (xCap >= zCap && xCap > 0) {
    return [
      { floor: room.floor, room: room.name, cx: room.cx - room.halfW + xHalfW, cz: room.cz, halfW: xHalfW, halfD: room.halfD, capacity: xCap },
      { floor: room.floor, room: room.name, cx: room.cx + room.halfW - xHalfW, cz: room.cz, halfW: xHalfW, halfD: room.halfD, capacity: xCap }
    ];
  }
  return [
    { floor: room.floor, room: room.name, cx: room.cx, cz: room.cz - room.halfD + zHalfD, halfW: room.halfW, halfD: zHalfD, capacity: zCap },
    { floor: room.floor, room: room.name, cx: room.cx, cz: room.cz + room.halfD - zHalfD, halfW: room.halfW, halfD: zHalfD, capacity: zCap }
  ];
}

function packDesks(zone, k) {
  const { cx, cz, halfW, halfD } = zone;
  const usableW = halfW * 2 - 2.3;
  const usableD = halfD * 2 - 2.4;
  let best = null;
  for (let cols = 1; cols <= 6; cols++) {
    const sx = usableW / cols;
    if (sx < COL_MIN) break;
    const rows = Math.ceil(k / cols);
    if (rows > 4) continue;
    const sz = usableD / rows;
    if (rows > 1 && sz < ROW_MIN) continue;
    const spacingX = Math.min(3.15, sx);
    const spacingZ = rows > 1 ? Math.min(3.35, sz) : 0;
    const cells = cols * rows;
    const quality = Math.min(sx, 3.15) + Math.min(rows > 1 ? sz : 3.35, 3.35);
    const better = !best
      || cells < best.cells
      || (cells === best.cells && (quality > best.quality + 0.02 || (Math.abs(quality - best.quality) <= 0.02 && cols > best.cols)));
    if (better) best = { cols, rows, spacingX, spacingZ, cells, quality };
  }
  if (!best) return null;
  const { cols, rows, spacingX, spacingZ } = best;
  const frontDeskZ = cz + ((rows - 1) * spacingZ) / 2;
  const out = [];
  for (let ci = 0; ci < k; ci++) {
    const r = Math.floor(ci / cols);
    const c = ci % cols;
    const countInRow = Math.min(cols, k - r * cols);
    const rowStartX = cx - ((countInRow - 1) * spacingX) / 2;
    out.push({ x: rowStartX + c * spacingX, deskZ: frontDeskZ - r * spacingZ });
  }
  return out;
}

/** Lay out departments (one per project) in the rooms of the three floors, and one spot per chat.
 *  Projects marked local (on-computer chats) go to the basement floor instead of a room. */
export function computeLayout(projects) {
  const allProjects = Array.isArray(projects) ? projects : [];
  const normalProjects = allProjects.filter((p) => !isLocalProject(p));
  const localProjects = allProjects.filter((p) => isLocalProject(p));
  const list = normalProjects.slice(0, MAX_DEPTS);
  const hiddenDepts = Math.max(0, normalProjects.length - list.length);
  const counts = list.map((p) => (Array.isArray(p?.chats) ? p.chats.length : 0));

  // Build room slots: every room once, plus a second slot in the rooms that split best
  // when there are more projects than rooms.
  const slots = [];
  const splitCount = Math.max(0, list.length - ROOM_DEFS.length);
  const splitGain = (room) => splitSlots(room).reduce((sum, x) => sum + x.capacity, 0) - zoneCapacity(room.halfW, room.halfD);
  const toSplit = new Set([...ROOM_DEFS].sort((a, b) => splitGain(b) - splitGain(a)).slice(0, splitCount));
  for (const room of ROOM_DEFS) {
    if (toSplit.has(room)) slots.push(...splitSlots(room));
    else slots.push({ floor: room.floor, room: room.name, cx: room.cx, cz: room.cz, halfW: room.halfW, halfD: room.halfD, capacity: zoneCapacity(room.halfW, room.halfD) });
  }

  // Biggest projects get the roomiest slots, starting on the ground floor and going up.
  const slotList = slots.map((slot, i) => ({ ...slot, order: i })).sort((a, b) => a.floor - b.floor || b.capacity - a.capacity || a.order - b.order);
  const deptOrder = list.map((_, i) => i).sort((a, b) => counts[b] - counts[a] || a - b);
  const assigned = new Array(list.length);
  deptOrder.forEach((di, k) => { if (slotList[k]) assigned[di] = slotList[k]; });

  // The test project must sit on the ground floor, where the test player stands.
  const testIdx = list.findIndex((p) => p && (p.id === 'test-lab' || p.name === 'Test Lab'));
  if (testIdx >= 0 && assigned[testIdx] && assigned[testIdx].floor !== 0) {
    let pick = -1;
    for (let i = 0; i < list.length; i++) {
      const sl = assigned[i];
      if (!sl || sl.floor !== 0 || i === testIdx) continue;
      if (counts[i] > assigned[testIdx].capacity || counts[testIdx] > sl.capacity) continue;
      if (pick < 0 || sl.capacity < assigned[pick].capacity) pick = i;
    }
    if (pick >= 0) {
      const tmp = assigned[pick];
      assigned[pick] = assigned[testIdx];
      assigned[testIdx] = tmp;
    }
  }

  const departments = [];
  const spots = [];
  let overflowTotal = 0;
  list.forEach((project, di) => {
    const room = assigned[di] || slotList[slotList.length - 1];
    const style = DEPT_STYLES[di % DEPT_STYLES.length];
    const halfW = room.halfW;
    const halfD = room.halfD;
    const floor = room.floor;
    const baseY = FLOOR_BASE[floor];
    const dept = {
      index: di,
      id: project.id,
      name: project.name,
      site: project.site,
      siteLabel: project.siteLabel || project.site || '',
      style,
      floor,
      baseY,
      room: room.room,
      centerX: room.cx,
      centerZ: room.cz,
      frontZ: room.cz + halfD,
      backZ: room.cz - halfD,
      halfW,
      width: halfW * 2,
      depth: halfD * 2,
      capacity: room.capacity,
      spotIds: [],
      overflow: 0
    };
    const allChats = Array.isArray(project.chats) ? project.chats : [];
    const roomLeft = Math.max(0, MAX_WORKERS - spots.length);
    const take = Math.min(allChats.length, MAX_PER_DEPT, room.capacity, roomLeft);
    const chats = allChats.slice(0, take);
    const placed = packDesks(room, chats.length) || [];
    chats.forEach((chat, ci) => {
      const pos = placed[ci];
      if (!pos) return;
      const ident = workerIdentity(chat, project);
      const spot = {
        key: `${project.id}::${chat.id}`,
        id: `${project.id}::${chat.id}`,
        chat,
        project: { id: project.id, name: project.name, site: project.site, siteLabel: project.siteLabel },
        workerName: ident.name,
        job: ident.job,
        dept,
        floor,
        baseY,
        indexInDept: ci,
        index: spots.length,
        x: pos.x,
        deskZ: pos.deskZ,
        seatX: pos.x + SEAT_DX,
        seatZ: pos.deskZ - SEAT_BACK,
        chairZ: pos.deskZ - SEAT_BACK,
        style,
        paperActive: false,
        screen: null,
        plate: null
      };
      spots.push(spot);
      dept.spotIds.push(spot.key);
    });
    dept.overflow = allChats.length - dept.spotIds.length;
    overflowTotal += dept.overflow;
    departments.push(dept);
  });

  // ---------- Basement: every chat in a local (on-computer) project ----------
  const basementDepartments = [];
  const basementSpots = [];
  let basementOverflow = 0;
  const LOCAL_PER_PROJECT = 15;
  let localIndex = 0;
  localProjects.forEach((project, li) => {
    const style = BASEMENT_STYLE;
    const baseY = FLOOR_BASE[BASEMENT_FLOOR];
    const dept = {
      index: 100 + li,
      id: project.id,
      name: project.name,
      site: project.site,
      siteLabel: project.siteLabel || project.site || '',
      style,
      floor: BASEMENT_FLOOR,
      baseY,
      room: 'Basement',
      basement: true,
      centerX: 0,
      centerZ: 0,
      frontZ: 26.5,
      backZ: -24.8,
      halfW: 26,
      width: 52,
      depth: 51,
      capacity: BASEMENT_ROWS * BASEMENT_COLS,
      spotIds: [],
      overflow: 0
    };
    const allChats = Array.isArray(project.chats) ? project.chats : [];
    const roomLeft = Math.max(0, MAX_WORKERS - spots.length - basementSpots.length);
    const take = Math.min(allChats.length, LOCAL_PER_PROJECT, roomLeft);
    const chats = allChats.slice(0, take);
    chats.forEach((chat, ci) => {
      const row = Math.floor(localIndex / BASEMENT_COLS);
      const col = localIndex % BASEMENT_COLS;
      if (row >= BASEMENT_ROWS) return;
      const ident = workerIdentity(chat, project);
      const x = -24.35 + col * 2.92;
      const deskZ = 25.55 - row * 8.0;
      const wallZ = row === 0 ? 26.68 : deskZ + 1.05;
      const spot = {
        key: `${project.id}::${chat.id}`,
        id: `${project.id}::${chat.id}`,
        chat,
        project: { id: project.id, name: project.name, site: project.site, siteLabel: project.siteLabel },
        workerName: ident.name,
        job: ident.job,
        dept,
        floor: BASEMENT_FLOOR,
        baseY,
        basement: true,
        wallZ,
        indexInDept: ci,
        index: spots.length + basementSpots.length,
        x,
        deskZ,
        seatX: x + SEAT_DX,
        seatZ: deskZ - SEAT_BACK,
        chairZ: deskZ - SEAT_BACK,
        style,
        paperActive: false,
        screen: null,
        plate: null
      };
      basementSpots.push(spot);
      dept.spotIds.push(spot.key);
      localIndex++;
    });
    dept.overflow = allChats.length - dept.spotIds.length;
    basementOverflow += Math.max(0, dept.overflow);
    basementDepartments.push(dept);
  });
  for (const sp of basementSpots) spots.push(sp);

  return {
    departments,
    basementDepartments,
    basementSpots,
    basement: {
      floor: BASEMENT_FLOOR,
      projects: basementDepartments.map((d) => ({ id: d.id, name: d.name, chats: d.spotIds.length, overflow: d.overflow })),
      spots: basementSpots.length,
      localChats: localProjects.reduce((n, p) => n + (Array.isArray(p.chats) ? p.chats.length : 0), 0)
    },
    spots,
    overflowTotal: overflowTotal + basementOverflow,
    hiddenDepts,
    bossPoint: new THREE.Vector3(0, 2.05, -23.35)
  };
}

function makeTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function fitText(ctx, text, maxWidth, startPx, weight = 900, family = '"Trebuchet MS", Verdana, sans-serif') {
  let size = startPx;
  while (size > 14) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function drawSignTexture(dept, signW) {
  const aspect = signW / 1.12;
  return makeTexture(1024, 144, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, dept.style.dark);
    g.addColorStop(1, '#17172e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Left color block and bullets.
    ctx.fillStyle = dept.style.main;
    ctx.fillRect(0, 0, 26, h);
    ctx.fillStyle = '#ffd447';
    ctx.beginPath();
    ctx.arc(48, 28, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(48, h - 28, 7, 0, Math.PI * 2);
    ctx.fill();
    // Striped ends.
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? dept.style.main : '#ffd447';
      ctx.fillRect(w - 58 + i * 12, 0, 9, h);
    }
    // Site label.
    const site = String(dept.siteLabel || dept.site || 'OFFICE').toUpperCase();
    ctx.font = '900 22px "Trebuchet MS", Verdana, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const siteW = ctx.measureText(site).width;
    ctx.fillStyle = dept.style.main;
    ctx.beginPath();
    ctx.roundRect(72, 16, siteW + 26, 30, 15);
    ctx.fill();
    ctx.fillStyle = '#17172e';
    ctx.fillText(site, 85, 32);
    // Project name.
    let name = String(dept.name || 'Department');
    let size = fitText(ctx, name, w - 220, 64);
    if (ctx.measureText(name).width > w - 220) {
      while (name.length > 4 && ctx.measureText(`${name}…`).width > w - 220) name = name.slice(0, -1);
      name = `${name}…`;
    }
    ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.strokeText(name, w / 2 - 12, 92);
    ctx.fillStyle = '#fff9e8';
    ctx.fillText(name, w / 2 - 12, 92);
    if (dept.overflow > 0) {
      ctx.font = '900 20px "Trebuchet MS", Verdana, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffd447';
      ctx.fillText(`+${dept.overflow} more`, w - 82, h - 18);
    }
    // Subtle shine line.
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(26, 0, w - 84, 10);
  });
}

function drawPoster(ctx, w, h, { bg, accent, title, subtitle, lines = [] }) {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, w - 22, h - 22);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(w - 92, 86, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1f2340';
  ctx.beginPath();
  ctx.arc(w - 112, 74, 8, 0, Math.PI * 2);
  ctx.arc(w - 72, 74, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(w - 92, 88, 26, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = '#1f2340';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const tSize = fitText(ctx, title, w - 220, 72);
  ctx.font = `900 ${tSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(title, 42, 42);
  ctx.font = '900 26px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillStyle = accent === '#ffd447' ? '#ffe98a' : accent;
  ctx.fillText(subtitle, 44, 148);
  ctx.fillStyle = '#fff9e8';
  ctx.font = '800 28px "Trebuchet MS", Verdana, sans-serif';
  lines.forEach((line, i) => ctx.fillText(line, 44, 212 + i * 40));
}

function drawFloorTexture(ctx, w, h) {
  ctx.fillStyle = '#f6e6b6';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f0dba2';
  ctx.fillRect(0, 0, w / 2, h / 2);
  ctx.fillRect(w / 2, h / 2, w / 2, h / 2);
  ctx.strokeStyle = 'rgba(155, 117, 51, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w / 2 - 4, h / 2 - 4);
  ctx.strokeRect(w / 2 + 2, 2, w / 2 - 4, h / 2 - 4);
  ctx.strokeRect(2, h / 2 + 2, w / 2 - 4, h / 2 - 4);
  ctx.strokeRect(w / 2 + 2, h / 2 + 2, w / 2 - 4, h / 2 - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let y = 16; y < h; y += 32) {
    for (let x = 16; x < w; x += 32) {
      ctx.beginPath();
      ctx.arc(x + ((y / 32) % 2) * 16, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBossWallSign(ctx, w, h) {
  ctx.fillStyle = '#3b1d77';
  ctx.fillRect(0, 0, w, h);
  // Sunburst rays.
  ctx.save();
  ctx.translate(w / 2, h * 0.62);
  for (let i = 0; i < 24; i++) {
    ctx.rotate((Math.PI * 2) / 24);
    ctx.fillStyle = i % 2 ? 'rgba(255, 212, 71, 0.20)' : 'rgba(255, 93, 143, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 300);
    ctx.lineTo(w, 430);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd447';
  ctx.lineWidth = 14;
  ctx.strokeRect(16, 16, w - 32, h - 32);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 148px "Trebuchet MS", Verdana, sans-serif';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#1f123f';
  ctx.strokeText('BUFFY', w / 2, h * 0.47);
  const grad = ctx.createLinearGradient(0, 50, 0, 190);
  grad.addColorStop(0, '#fff3a6');
  grad.addColorStop(0.55, '#ffd447');
  grad.addColorStop(1, '#ff9c2b');
  ctx.fillStyle = grad;
  ctx.fillText('BUFFY', w / 2, h * 0.47);
  ctx.font = '900 34px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillStyle = '#fff9e8';
  ctx.fillText('BIG BOSS OF HERDING  ★  PLEASE DO NOT PET', w / 2, h * 0.86);
  // Stars.
  const star = (cx, cy, r) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? r : r * 0.45;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  };
  ctx.fillStyle = '#ffd447';
  star(112, 74, 34);
  star(w - 112, 74, 34);
}

function drawBuffyFace(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  // Cat-eye glasses.
  ctx.strokeStyle = '#231b2f';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.roundRect(30, 42, 82, 60, 24);
  ctx.roundRect(144, 42, 82, 60, 24);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(112, 68);
  ctx.lineTo(144, 68);
  ctx.stroke();
  // Eyes.
  ctx.fillStyle = '#231b2f';
  ctx.beginPath();
  ctx.ellipse(72, 72, 10, 16, 0, 0, Math.PI * 2);
  ctx.ellipse(184, 72, 10, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(76, 65, 4, 0, Math.PI * 2);
  ctx.arc(188, 65, 4, 0, Math.PI * 2);
  ctx.fill();
  // Brows.
  ctx.strokeStyle = '#3d214c';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(42, 28);
  ctx.lineTo(100, 36);
  ctx.moveTo(214, 28);
  ctx.lineTo(158, 36);
  ctx.stroke();
  // Confident smile.
  ctx.strokeStyle = '#8b2d52';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(128, 108, 38, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Cheek blush.
  ctx.fillStyle = 'rgba(255, 93, 143, 0.35)';
  ctx.beginPath();
  ctx.arc(48, 116, 16, 0, Math.PI * 2);
  ctx.arc(208, 116, 16, 0, Math.PI * 2);
  ctx.fill();
}

// The big wall screen in each project room: that project's "game" art, its name, its site and
// the live count of what its workers are doing.
function drawRoomScreenInto(ctx, w, h, dept, chats) {
  const s = dept.style;
  const list = Array.isArray(chats) ? chats : [];
  // Dark back wall with a colour haze.
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#141428');
  g.addColorStop(0.55, s.dark);
  g.addColorStop(1, '#0d0d1c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Speed stripes on the right.
  ctx.save();
  ctx.globalAlpha = 0.16;
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 ? s.main : '#ffffff';
    const x = w - 150 - i * 46;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 22, 0);
    ctx.lineTo(x - 74, h);
    ctx.lineTo(x - 96, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // "Game" art: jump blocks and a hero, seeded by the project name so each room is its own game.
  let seed = 2166136261;
  for (let i = 0; i < dept.name.length; i++) { seed ^= dept.name.charCodeAt(i); seed = Math.imul(seed, 16777619); }
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const cols = [s.main, '#ffd447', '#ff5d8f', '#4b8dff', '#45c96b', s.light];
  for (let i = 0; i < 14; i++) {
    const size = 26 + Math.floor(rnd() * 34);
    const bx = w * 0.44 + rnd() * (w * 0.34);
    const by = 26 + rnd() * (h * 0.44);
    ctx.fillStyle = 'rgba(12, 12, 28, 0.55)';
    ctx.beginPath();
    ctx.roundRect(bx - 4, by - 4, size + 8, size + 8, 9);
    ctx.fill();
    ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
    ctx.beginPath();
    ctx.roundRect(bx, by, size, size, 7);
    ctx.fill();
  }
  const hx = w * 0.855;
  const hy = h * 0.63;
  ctx.fillStyle = '#1f2340';
  ctx.beginPath();
  ctx.roundRect(hx - 42, hy - 18, 84, 108, 22);
  ctx.fill();
  ctx.fillStyle = s.main;
  ctx.beginPath();
  ctx.roundRect(hx - 32, hy - 8, 64, 88, 18);
  ctx.fill();
  ctx.fillStyle = '#ffd447';
  ctx.beginPath();
  ctx.arc(hx + 18, hy + 30, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd1a3';
  ctx.beginPath();
  ctx.arc(hx, hy - 62, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.fillStyle = ['#3a2a24', '#6b3e26', '#f2c14e', '#22223b'][dept.index % 4];
  ctx.beginPath();
  ctx.arc(hx, hy - 78, 46, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#1f2340';
  ctx.beginPath();
  ctx.arc(hx - 15, hy - 64, 7, 0, Math.PI * 2);
  ctx.arc(hx + 15, hy - 64, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6f2d3f';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(hx, hy - 52, 18, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Site pill and project name on the left.
  const textMax = w * 0.5;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const site = String(dept.siteLabel || dept.site || 'OFFICE').toUpperCase();
  ctx.font = '900 24px "Trebuchet MS", Verdana, sans-serif';
  const siteW = ctx.measureText(site).width;
  ctx.fillStyle = s.main;
  ctx.beginPath();
  ctx.roundRect(44, 34, siteW + 30, 38, 19);
  ctx.fill();
  ctx.fillStyle = '#17172e';
  ctx.fillText(site, 59, 54);
  let name = String(dept.name || 'Department');
  let size = fitText(ctx, name, textMax, 92);
  if (ctx.measureText(name).width > textMax) {
    while (name.length > 4 && ctx.measureText(`${name}…`).width > textMax) name = name.slice(0, -1);
    name = `${name}…`;
  }
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.strokeText(name, 46, h * 0.56);
  ctx.fillStyle = '#fff9e8';
  ctx.fillText(name, 46, h * 0.56);

  // Live status row: one chip per status that has workers in this room.
  const counts = { working: 0, waiting: 0, done: 0, failed: 0, idle: 0 };
  for (const c of list) {
    const st = ['working', 'waiting', 'done', 'failed', 'idle'].includes(c?.status) ? c.status : 'waiting';
    counts[st]++;
  }
  const chipCols = { working: '#8dff8d', waiting: '#ffe066', done: '#7fd8ff', failed: '#ff7b7b', idle: '#ffb86b' };
  ctx.font = '900 24px "Trebuchet MS", Verdana, sans-serif';
  let cx0 = 46;
  const rowY = h - 34;
  for (const key of ['working', 'waiting', 'done', 'failed', 'idle']) {
    if (!counts[key]) continue;
    const label = `${counts[key]} ${key.toUpperCase()}`;
    const tw = ctx.measureText(label).width;
    const chipW = tw + 54;
    if (cx0 + chipW > w - 30) break;
    ctx.fillStyle = 'rgba(12, 12, 28, 0.68)';
    ctx.beginPath();
    ctx.roundRect(cx0, rowY - 20, chipW, 40, 20);
    ctx.fill();
    ctx.fillStyle = chipCols[key];
    ctx.beginPath();
    ctx.arc(cx0 + 20, rowY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9e8';
    ctx.fillText(label, cx0 + 36, rowY + 1);
    cx0 += chipW + 12;
  }
}

function drawGoldPlaque(ctx, w, h, text, sub) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#fff2a8');
  g.addColorStop(0.5, '#ffd447');
  g.addColorStop(1, '#e9a41f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#5d3a10';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, w - 18, h - 18);
  ctx.fillStyle = '#3b2410';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const size = fitText(ctx, text, w - 120, sub ? 128 : 150);
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(text, w / 2, sub ? h * 0.42 : h * 0.52);
  if (sub) {
    ctx.font = '900 30px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(sub, w / 2, h * 0.82);
  }
}

/** Build the static office. Returns player obstacles, Buffy and a dispose function. */
export function createOffice(scene, physicsWorld, layout, tower = null) {
  const root = new THREE.Group();
  root.name = 'office';
  scene.add(root);
  const staticBodies = [];
  const obstacles = [];
  const matCache = new Map();

  const mat = (color, opts = {}) => {
    const key = `${color}|${opts.basic ? 'b' : 'l'}|${opts.side || 'f'}|${opts.opacity ?? 1}|${opts.transparent ? 1 : 0}|${opts.depthWrite === false ? 0 : 1}`;
    if (matCache.has(key)) return matCache.get(key);
    const common = {
      transparent: Boolean(opts.transparent),
      opacity: opts.opacity ?? 1,
      side: opts.side || THREE.FrontSide,
      depthWrite: opts.depthWrite !== false
    };
    const material = opts.basic
      ? new THREE.MeshBasicMaterial({ color, toneMapped: false, ...common })
      : new THREE.MeshLambertMaterial({ color, ...common });
    matCache.set(key, material);
    return material;
  };
  // Clear glass for the project room walls. Shared by every room.
  const glassMat = mat('#c8f1ff', { transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  let glassWallCount = 0;

  const rounded = (w, h, d, radius = 0.06, seg = 2) => {
    const r = Math.min(radius, Math.min(w, h, d) * 0.45);
    return r > 0.002 ? new RoundedBoxGeometry(w, h, d, seg, r) : new THREE.BoxGeometry(w, h, d);
  };

  const addMesh = (geometry, material, x, y, z, { cast = false, receive = false, rx = 0, ry = 0, rz = 0, parent = root } = {}) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  };

  const addBox = (w, h, d, x, y, z, material, opts = {}) => {
    const geo = opts.geo || rounded(w, h, d, opts.radius ?? 0.06);
    return addMesh(geo, material, x, y, z, opts);
  };

  const addStaticBox = (hx, hy, hz, x, y, z, rx = 0) => {
    const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)) });
    body.position.set(x, y, z);
    if (rx) body.quaternion.setFromEuler(rx, 0, 0);
    physicsWorld.addBody(body);
    staticBodies.push(body);
    return body;
  };

  // ---------- Hall, floor, walls ----------
  const floorTex = makeTexture(256, 256, drawFloorTexture);
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(16, 15);
  const floorMat = new THREE.MeshLambertMaterial({ map: floorTex });
  const floor = addMesh(new THREE.PlaneGeometry(58.5, 55.8), floorMat, 0, 0, -0.35, { rx: -Math.PI / 2, receive: true });
  floor.name = 'floor';

  // Ground for physics props and ragdolls.
  addStaticBox(HALL.wallX + 2, 0.5, 30, 0, -0.5, 0);

  // Outer bounds so ragdolls cannot leave the building.
  addStaticBox(0.3, 3, 28, HALL.wallX, 3, 0);
  addStaticBox(0.3, 3, 28, -HALL.wallX, 3, 0);
  addStaticBox(30, 3, 0.3, 0, 3, HALL.backZ + 0.1);
  addStaticBox(30, 3, 0.3, 0, 3, HALL.frontZ - 0.1);

  // Walls.
  const wallColor = '#4fc4c8';
  const wainscot = '#2b9da4';
  addBox(59.2, HALL.wallH, 0.4, 0, HALL.wallH / 2, HALL.backZ, mat(wallColor));
  addBox(59.2, HALL.wallH, 0.4, 0, HALL.wallH / 2, HALL.frontZ, mat(wallColor));
  addBox(0.4, HALL.wallH, 56, HALL.wallX, HALL.wallH / 2, -0.35, mat(wallColor));
  addBox(0.4, HALL.wallH, 56, -HALL.wallX, HALL.wallH / 2, -0.35, mat(wallColor));
  // Wainscot and trim.
  addBox(58.9, 0.95, 0.1, 0, 0.52, HALL.backZ + 0.23, mat(wainscot));
  addBox(58.9, 0.95, 0.1, 0, 0.52, HALL.frontZ - 0.23, mat(wainscot));
  addBox(0.1, 0.95, 55.7, HALL.wallX - 0.23, 0.52, -0.35, mat(wainscot));
  addBox(0.1, 0.95, 55.7, -HALL.wallX + 0.23, 0.52, -0.35, mat(wainscot));
  const trim = mat('#ffd447');
  addBox(58.9, 0.11, 0.14, 0, 1.04, HALL.backZ + 0.25, trim, { radius: 0.03 });
  addBox(58.9, 0.11, 0.14, 0, 1.04, HALL.frontZ - 0.25, trim, { radius: 0.03 });
  addBox(0.14, 0.11, 55.7, HALL.wallX - 0.25, 1.04, -0.35, trim, { radius: 0.03 });
  addBox(0.14, 0.11, 55.7, -HALL.wallX + 0.25, 1.04, -0.35, trim, { radius: 0.03 });
  // Skirting board.
  addBox(58.9, 0.22, 0.16, 0, 0.11, HALL.backZ + 0.28, mat('#1f6f78'));
  addBox(58.9, 0.22, 0.16, 0, 0.11, HALL.frontZ - 0.28, mat('#1f6f78'));

  // Windows.
  const makeWindow = (x, y, z, w, h, ry) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    root.add(g);
    addMesh(rounded(w + 0.38, h + 0.38, 0.1, 0.09), mat('#fffaf0'), 0, 0, 0, { parent: g });
    addMesh(new THREE.PlaneGeometry(w, h), mat('#aee8ff', { basic: true }), 0, 0, 0.061, { parent: g });
    // Simple painted clouds in the glass.
    addMesh(new THREE.CircleGeometry(0.36, 18), mat('#ffffff', { basic: true }), -w * 0.16, h * 0.12, 0.065, { parent: g });
    addMesh(new THREE.CircleGeometry(0.25, 18), mat('#ffffff', { basic: true }), -w * 0.05, h * 0.2, 0.066, { parent: g });
    addMesh(rounded(0.11, h + 0.16, 0.07, 0.03), mat('#fffaf0'), 0, 0, 0.08, { parent: g });
    addMesh(rounded(w + 0.16, 0.11, 0.07, 0.03), mat('#fffaf0'), 0, 0, 0.08, { parent: g });
    addMesh(rounded(w + 0.62, 0.16, 0.32, 0.06), mat('#f2e7cd'), 0, -h / 2 - 0.27, 0.12, { parent: g });
  };
  makeWindow(-18.2, 4.25, HALL.backZ + 0.26, 4.2, 2.2, 0);
  makeWindow(18.2, 4.25, HALL.backZ + 0.26, 4.2, 2.2, 0);
  makeWindow(HALL.wallX - 0.26, 4.15, -9, 4.0, 2.1, -Math.PI / 2);
  makeWindow(HALL.wallX - 0.26, 4.15, 7.5, 4.0, 2.1, -Math.PI / 2);
  makeWindow(-HALL.wallX + 0.26, 4.15, -9, 4.0, 2.1, Math.PI / 2);
  makeWindow(-HALL.wallX + 0.26, 4.15, 7.5, 4.0, 2.1, Math.PI / 2);

  // Red carpet runner down the middle aisle to Buffy.
  addMesh(new THREE.PlaneGeometry(2.4, 40.35), mat('#e8485f'), 0, 0.022, 4.325, { rx: -Math.PI / 2, receive: true });
  addMesh(new THREE.PlaneGeometry(0.12, 40.35), mat('#ffd447', { basic: true }), -1.12, 0.028, 4.325, { rx: -Math.PI / 2 });
  addMesh(new THREE.PlaneGeometry(0.12, 40.35), mat('#ffd447', { basic: true }), 1.12, 0.028, 4.325, { rx: -Math.PI / 2 });

  // ---------- Posters and plants ----------
  const poster = (opts, x, y, z, ry, w = 4.2, h = 2.8) => {
    const tex = makeTexture(512, 340, (ctx, cw, ch) => drawPoster(ctx, cw, ch, opts));
    const m = addMesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), x, y, z, { ry });
    m.material.polygonOffset = true;
    return m;
  };
  poster({ bg: '#ffd447', accent: '#ff7a3d', title: 'SYNERGY!', subtitle: 'It means nothing. Keep typing.', lines: ['TEAMWORK MAKES', 'THE DREAM WORK.', '(please stop)'] }, -HALL.wallX + 0.33, 3.0, 11.5, Math.PI / 2);
  poster({ bg: '#ff8fb3', accent: '#4b8dff', title: 'EMPLOYEE', subtitle: 'OF THE MONTH. AGAIN.', lines: ['BUFFY.', 'FOREVER.'] }, HALL.wallX - 0.33, 3.0, 11.5, -Math.PI / 2, 4.2, 2.8);
  poster({ bg: '#c8f4ef', accent: '#ff5d8f', title: 'DO NOT FEED', subtitle: 'THE AIs. SERIOUSLY.', lines: ['They get crumbs', 'in the keyboards.'] }, -HALL.wallX + 0.33, 3.0, -15.5, Math.PI / 2, 3.6, 2.5);
  poster({ bg: '#e2d8ff', accent: '#ffd447', title: 'EXIT', subtitle: 'NICE TRY.', lines: ['Back to work, Thomas.', 'The AIs missed you.'] }, 0, 3.15, HALL.frontZ - 0.22, Math.PI, 5.0, 3.2);

  const plantPotMat = mat('#d66b3d');
  const leafMats = [mat('#2fb35f'), mat('#48cd76'), mat('#1f8f4b')];
  const addPlant = (x, z, scale = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    root.add(g);
    addMesh(new THREE.CylinderGeometry(0.42, 0.32, 0.72, 12), plantPotMat, 0, 0.36, 0, { cast: true, parent: g });
    addMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 12), mat('#b2532b'), 0, 0.72, 0, { parent: g });
    addMesh(new THREE.CylinderGeometry(0.08, 0.1, 1.55, 8), mat('#6b8f3a'), 0, 1.55, 0, { cast: true, parent: g });
    const blobs = [[0, 2.55, 0, 0.72, 0], [-0.55, 2.2, 0.1, 0.5, 1], [0.55, 2.25, -0.08, 0.52, 2], [0.1, 2.95, 0.05, 0.5, 1], [-0.25, 2.35, -0.5, 0.46, 2], [0.3, 2.4, 0.48, 0.44, 0]];
    for (const [bx, by, bz, br, mi] of blobs) {
      addMesh(new THREE.SphereGeometry(br, 12, 9), leafMats[mi % leafMats.length], bx, by, bz, { cast: true, parent: g });
    }
  };
  addPlant(-26.7, 24.2, 1.05);
  addPlant(26.7, 24.2, 1.05);
  addPlant(-26.7, -26.2, 0.95);
  addPlant(26.7, -26.2, 0.95);

  // A water cooler for office flavour.
  {
    const g = new THREE.Group();
    g.position.set(26.9, 0, 1.0);
    root.add(g);
    addMesh(rounded(0.8, 1.15, 0.8, 0.12), mat('#fffaf0'), 0, 0.575, 0, { cast: true, parent: g });
    addMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.72, 14), mat('#8fdcff', { transparent: true, opacity: 0.8 }), 0, 1.55, 0, { parent: g });
    addMesh(new THREE.SphereGeometry(0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#8fdcff', { transparent: true, opacity: 0.8 }), 0, 1.91, 0, { parent: g });
    addMesh(rounded(0.18, 0.1, 0.18, 0.04), mat('#1db7b0'), -0.14, 0.88, 0.43, { parent: g });
    addMesh(rounded(0.18, 0.1, 0.18, 0.04), mat('#ef4455'), 0.14, 0.88, 0.43, { parent: g });
  }

  // ---------- Departments: one room per project, spread over the three floors ----------
  const floorGroups = [root];
  for (let f = 1; f < FLOOR_COUNT; f++) {
    const fg = new THREE.Group();
    fg.name = `dept-floor-${f}`;
    fg.position.y = FLOOR_BASE[f];
    scene.add(fg);
    floorGroups.push(fg);
    // Ragdolls and loose props on the other floors need a solid floor too.
    addStaticBox(30, 0.5, 28, 0, FLOOR_BASE[f] - 0.5, 0);
  }
  const floorObstacles = Array.from({ length: FLOOR_COUNT }, () => []);
  const spotByKey = new Map(layout.spots.map((sp) => [sp.key, sp]));
  const roomScreens = [];

  for (const dept of layout.departments) {
    const s = dept.style;
    const { centerX: cx, centerZ: cz, frontZ, backZ, halfW, width, depth } = dept;
    const floor = dept.floor || 0;
    const g = floorGroups[floor];
    const by = dept.baseY || 0;
    const matY = floor === 0 ? 0 : 0.08;
    const zoneW = width;
    const obs = floorObstacles[floor];
    const pushObs = (r) => {
      obs.push(r);
      if (floor > 0 && tower) tower.addCollider(floor, r);
    };

    // Floor mat with border.
    addMesh(new THREE.PlaneGeometry(zoneW - 0.42, depth - 0.28), mat(s.main), cx, 0.006 + matY, cz, { rx: -Math.PI / 2, receive: true, parent: g });
    addMesh(new THREE.PlaneGeometry(zoneW - 1.15, depth - 0.95), mat(s.light), cx, 0.012 + matY, cz, { rx: -Math.PI / 2, receive: true, parent: g });
    // Dot pattern on the mat.
    const dotMat = mat(s.main, { basic: true });
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < Math.max(2, Math.round(depth / 3.2)); j++) {
        const dx = cx + (i - 2) * Math.min(3.2, (zoneW - 3.2) / 4);
        const dz = backZ + 1.4 + j * Math.min(2.9, (depth - 2.8) / Math.max(1, Math.max(2, Math.round(depth / 3.2)) - 1));
        if (Math.abs(dx - cx) > zoneW / 2 - 0.7) continue;
        if (dz > frontZ - 0.6) continue;
        addMesh(new THREE.CircleGeometry(0.09, 10), dotMat, dx, 0.016 + matY, dz, { rx: -Math.PI / 2, parent: g });
      }
    }

    // Glass walls: a coloured kick panel, clear glass above it and a coloured frame on top.
    const partMat = mat(s.main);
    const partH = 1.16;
    const wallH = 3.0;
    const glassH = wallH - partH;
    const backW = zoneW - 0.12;
    addBox(backW, partH, 0.16, cx, partH / 2, backZ - 0.08, partMat, { cast: true, receive: true, parent: g });
    addBox(0.16, partH, depth - 0.14, cx - halfW + 0.08, partH / 2, cz, partMat, { cast: true, receive: true, parent: g });
    addBox(0.16, partH, depth - 0.14, cx + halfW - 0.08, partH / 2, cz, partMat, { cast: true, receive: true, parent: g });
    // Light cap strip on the kick panels.
    addBox(backW + 0.04, 0.1, 0.23, cx, partH + 0.03, backZ - 0.08, mat(s.dark), { radius: 0.04, parent: g });
    addBox(0.23, 0.1, depth - 0.1, cx - halfW + 0.08, partH + 0.03, cz, mat(s.dark), { radius: 0.04, parent: g });
    addBox(0.23, 0.1, depth - 0.1, cx + halfW - 0.08, partH + 0.03, cz, mat(s.dark), { radius: 0.04, parent: g });
    // Glass sheets from the kick panel up to the frame.
    const glassY = partH + 0.08 + glassH / 2;
    for (const [gw, gh, gd, gx, gy, gz] of [
      [backW - 0.14, glassH, 0.05, cx, glassY, backZ - 0.08],
      [0.05, glassH, depth - 0.3, cx - halfW + 0.08, glassY, cz],
      [0.05, glassH, depth - 0.3, cx + halfW - 0.08, glassY, cz]
    ]) {
      const pane = addBox(gw, gh, gd, gx, gy, gz, glassMat, { radius: 0.02, parent: g });
      pane.name = 'glass-wall';
      pane.renderOrder = 2;
      glassWallCount++;
    }
    // Frame rails along the top of the glass.
    addBox(backW + 0.04, 0.12, 0.22, cx, wallH + 0.06, backZ - 0.08, mat(s.dark), { radius: 0.04, parent: g });
    addBox(0.22, 0.12, depth + 0.02, cx - halfW + 0.08, wallH + 0.06, cz, mat(s.dark), { radius: 0.04, parent: g });
    addBox(0.22, 0.12, depth + 0.02, cx + halfW - 0.08, wallH + 0.06, cz, mat(s.dark), { radius: 0.04, parent: g });
    // Vertical mullions so the walls read as glass panes, not one clear sheet.
    const frameMat = mat(s.dark);
    for (const fx of (zoneW > 9 ? [-1 / 3, 1 / 3] : [0])) {
      addBox(0.1, glassH, 0.14, cx + fx * (backW - 0.3), glassY, backZ - 0.08, frameMat, { radius: 0.03, parent: g });
    }
    for (const fz of (depth > 9 ? [-1 / 3, 1 / 3] : [0])) {
      for (const sx of [-1, 1]) {
        addBox(0.14, glassH, 0.1, cx + sx * (halfW - 0.08), glassY, cz + fz * (depth - 0.4), frameMat, { radius: 0.03, parent: g });
      }
    }

    addStaticBox(backW / 2, wallH / 2, 0.09, cx, by + wallH / 2, backZ - 0.08);
    addStaticBox(0.09, wallH / 2, (depth - 0.14) / 2, cx - halfW + 0.08, by + wallH / 2, cz);
    addStaticBox(0.09, wallH / 2, (depth - 0.14) / 2, cx + halfW - 0.08, by + wallH / 2, cz);
    pushObs({ minX: cx - backW / 2, maxX: cx + backW / 2, minZ: backZ - 0.17, maxZ: backZ + 0.01 });
    pushObs({ minX: cx - halfW, maxX: cx - halfW + 0.17, minZ: backZ, maxZ: frontZ });
    pushObs({ minX: cx + halfW - 0.17, maxX: cx + halfW, minZ: backZ, maxZ: frontZ });

    // Player cannot walk through desks.
    for (const key of dept.spotIds) {
      const spot = spotByKey.get(key);
      if (!spot) continue;
      pushObs({ minX: spot.x - 0.88, maxX: spot.x + 0.88, minZ: spot.deskZ - 0.46, maxZ: spot.deskZ + 0.46 });
    }

    // Corner posts with round finials.
    for (const sx of [-1, 1]) {
      for (const z of [frontZ, backZ]) {
        const px = cx + sx * (halfW - 0.1);
        addMesh(new THREE.CylinderGeometry(0.15, 0.17, wallH + 0.34, 10), mat(s.dark), px, (wallH + 0.34) / 2, z, { cast: true, parent: g });
        addMesh(new THREE.SphereGeometry(0.23, 12, 10), mat('#ffd447'), px, wallH + 0.5, z, { cast: true, parent: g });
      }
    }

    // Big wall screen on the back wall of the room, showing this project's game.
    {
      const screenW = clamp(zoneW - 2.2, 3.0, 7.4);
      const screenH = clamp(screenW * 0.34, 1.3, 2.2);
      const screenY = partH + 0.3 + screenH / 2;
      addBox(screenW + 0.26, screenH + 0.22, 0.12, cx, screenY, backZ - 0.02, mat('#17172e'), { radius: 0.08, parent: g });
      const deptChats = dept.spotIds.map((key) => spotByKey.get(key)?.chat).filter(Boolean);
      const screenTex = makeTexture(1024, 360, (sctx, sw, sh) => drawRoomScreenInto(sctx, sw, sh, dept, deptChats));
      const screenMesh = addMesh(new THREE.PlaneGeometry(screenW, screenH), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }), cx, screenY, backZ + 0.046, { parent: g });
      screenMesh.name = `room-screen-${dept.index}`;
      roomScreens.push({ dept, texture: screenTex, ctx: screenTex.image.getContext('2d'), width: 1024, height: 360, sig: deptChats.map((c) => c.status).join(',') });
    }

    // Overhead sign over the "door". It never grows wider than the room it stands in.
    const maxSignW = Math.max(4.0, Math.min(14.2, zoneW - 0.8));
    const signW = clamp(3.4 + String(dept.name).length * 0.42, Math.min(5.6, maxSignW), maxSignW);
    const postX = Math.min(signW / 2 + 0.12, halfW - 0.2);
    for (const dir of [-1, 1]) {
      addMesh(new THREE.CylinderGeometry(0.13, 0.15, 4.1, 10), mat(s.dark), cx + dir * postX, 2.05, frontZ, { cast: true, parent: g });
      addMesh(new THREE.CylinderGeometry(0.27, 0.3, 0.16, 12), mat(s.dark), cx + dir * postX, 0.08, frontZ, { cast: true, parent: g });
      addMesh(new THREE.SphereGeometry(0.25, 12, 10), mat('#ffd447'), cx + dir * postX, 4.22, frontZ, { cast: true, parent: g });
    }
    // The sign board hangs between the posts.
    addBox(signW + 0.1, 1.14, 0.16, cx, 3.5, frontZ, mat(s.dark), { cast: true, radius: 0.1, parent: g });
    const signTex = drawSignTexture(dept, signW);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
    addMesh(new THREE.PlaneGeometry(signW - 0.18, 0.98), signMat, cx, 3.5, frontZ + 0.086, { parent: g });
    // Little hanging lights under the sign.
    for (const lx of [-signW * 0.28, signW * 0.28]) {
      addMesh(new THREE.SphereGeometry(0.1, 10, 8), mat('#fff3a6', { basic: true }), cx + lx, 2.86, frontZ + 0.15, { parent: g });
    }
  }

  // Basement desks are solid for the player, like the department desks.
  for (const spot of layout.spots) {
    if (spot.floor !== BASEMENT_FLOOR) continue;
    const rect = { minX: spot.x - 0.88, maxX: spot.x + 0.88, minZ: spot.deskZ - 0.46, maxZ: spot.deskZ + 0.46 };
    floorObstacles[BASEMENT_FLOOR].push(rect);
    if (tower) tower.addCollider(BASEMENT_FLOOR, rect);
  }

  // Small hanging bunting between the front row areas, just for colour.
  {
    const colors = ['#ffd447', '#ff5d8f', '#4b8dff', '#45c96b', '#ff8a3d'];
    for (let i = 0; i < 11; i++) {
      addMesh(new THREE.ConeGeometry(0.16, 0.34, 3), mat(colors[i % colors.length], { basic: true }), -8 + i * 1.6, 4.9 - Math.abs(i - 5) * 0.08, 20.5, { rx: Math.PI });
    }
  }

  // ---------- Buffy's raised boss area ----------
  const daisMat = mat('#5c2b9a');
  addBox(18, DAIS.height, 9.8, 0, DAIS.height / 2, -22.1, daisMat, { cast: true, receive: true, radius: 0.14 });
  addMesh(new THREE.PlaneGeometry(17.5, 9.3), mat('#d94b8f'), 0, DAIS.height + 0.008, -22.1, { rx: -Math.PI / 2, receive: true });
  addMesh(new THREE.PlaneGeometry(16.8, 8.6), mat('#e05c9b'), 0, DAIS.height + 0.013, -22.1, { rx: -Math.PI / 2, receive: true });
  addBox(18.1, 0.1, 0.16, 0, 0.33, -17.2, mat('#ffd447'), { radius: 0.04 });
  addStaticBox(9, DAIS.height / 2, 4.9, 0, DAIS.height / 2, -22.1);

  // Ramp to the dais.
  const rampLen = Math.hypot(DAIS.rampEndZ - DAIS.maxZ, DAIS.height);
  const rampAngle = Math.atan2(DAIS.height, DAIS.rampEndZ - DAIS.maxZ);
  const rampGeo = new THREE.BoxGeometry(DAIS.rampHalfW * 2, 0.1, rampLen);
  addMesh(rampGeo, mat('#d94b8f'), 0, DAIS.height / 2 - 0.05, (DAIS.rampEndZ + DAIS.maxZ) / 2, { rx: rampAngle, cast: true, receive: true });
  addStaticBox(DAIS.rampHalfW, 0.05, rampLen / 2, 0, DAIS.height / 2 - 0.05, (DAIS.rampEndZ + DAIS.maxZ) / 2, rampAngle);
  for (const sx of [-1, 1]) {
    addMesh(new THREE.BoxGeometry(0.14, 0.14, rampLen), mat('#ffd447'), sx * (DAIS.rampHalfW - 0.08), DAIS.height / 2 + 0.01, (DAIS.rampEndZ + DAIS.maxZ) / 2, { rx: rampAngle });
  }

  // Boss wall sign.
  {
    const bossTex = makeTexture(1024, 220, drawBossWallSign);
    addBox(15.2, 3.0, 0.16, 0, 4.12, HALL.backZ + 0.34, mat('#2a1557'), { cast: false, radius: 0.12 });
    addMesh(new THREE.PlaneGeometry(14.8, 2.62), new THREE.MeshBasicMaterial({ map: bossTex, toneMapped: false }), 0, 4.12, HALL.backZ + 0.43);
  }

  // Buffy herself.
  const buffy = buildBuffy(root, mat, rounded, addMesh, addBox, addStaticBox);
  obstacles.push({ minX: -2.15, maxX: 2.15, minZ: -23.15, maxZ: -21.56 });

  // ---------- Helpers for other systems ----------
  const OCC_MARGIN = 0.55;
  const isFreeOn = (floor, x, z, margin = OCC_MARGIN) => {
    if (floor === 0) {
      if (x < HALL.minX + 0.7 || x > HALL.maxX - 0.7 || z < -16.6 || z > HALL.maxZ - 0.7) return false;
      for (const o of obstacles) {
        if (x > o.minX - margin && x < o.maxX + margin && z > o.minZ - margin && z < o.maxZ + margin) return false;
      }
      return true;
    }
    if (x < -26.1 || x > 26.1 || z < -24.2 || z > 25.6) return false;
    if (tower && tower.collidesAt(floor, x, z, margin + 0.1)) return false;
    for (const o of floorObstacles[floor] || []) {
      if (x > o.minX - margin && x < o.maxX + margin && z > o.minZ - margin && z < o.maxZ + margin) return false;
    }
    return true;
  };

  const isFree = (x, z, margin) => isFreeOn(0, x, z, margin);

  const findFreeSpot = (x, z, floor = 0) => {
    const f = clamp(Math.round(Number(floor) || 0), 0, FLOOR_COUNT - 1);
    const margin = f === 0 ? OCC_MARGIN : 0.5;
    const bounds = f === 0 ? { minX: HALL.minX + 0.8, maxX: HALL.maxX - 0.8, minZ: -16.4, maxZ: HALL.maxZ - 0.8 } : { minX: -25.8, maxX: 25.8, minZ: -23.8, maxZ: 25.2 };
    const cx = clamp(x, bounds.minX, bounds.maxX);
    const cz = clamp(z, bounds.minZ, bounds.maxZ);
    if (isFreeOn(f, cx, cz, margin)) return { x: cx, z: cz };
    for (let radius = 0.7; radius <= 7.5; radius += 0.55) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const nx = clamp(cx + Math.cos(a) * radius, bounds.minX, bounds.maxX);
        const nz = clamp(cz + Math.sin(a) * radius, bounds.minZ, bounds.maxZ);
        if (isFreeOn(f, nx, nz, margin)) return { x: nx, z: nz };
      }
    }
    return f === 0 ? { x: 0, z: 22 } : { x: cx, z: cz };
  };

  const setVisibleFloor = (level) => {
    const f = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
    floorGroups.forEach((g, i) => { g.visible = i === f; });
  };

  // Repaint the wall screens when a worker's status changes (for example working -> done).
  const updateRoomScreens = (projects) => {
    if (!Array.isArray(projects)) return;
    for (const scr of roomScreens) {
      const project = projects.find((p) => p && (p.id === scr.dept.id || p.name === scr.dept.name));
      if (!project) continue;
      const chats = scr.dept.spotIds
        .map((key) => {
          const sp = spotByKey.get(key);
          return sp ? (project.chats || []).find((c) => c && c.id === sp.chat.id) || sp.chat : null;
        })
        .filter(Boolean);
      const sig = chats.map((c) => c.status).join(',');
      if (sig === scr.sig) continue;
      scr.sig = sig;
      drawRoomScreenInto(scr.ctx, scr.width, scr.height, scr.dept, chats);
      scr.texture.needsUpdate = true;
    }
  };

  // Merge repeated floor geometry that never moves into shared meshes, one floor at a time.
  batchStatic(floorGroups[0], { skip: floorGroups.slice(1) });
  for (let f = 1; f < floorGroups.length; f++) batchStatic(floorGroups[f]);

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const body of staticBodies) physicsWorld.removeBody(body);
    for (const g of floorGroups) {
      scene.remove(g);
      g.traverse((obj) => {
        if (obj.isMesh) {
          if (obj.geometry) obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.map) m.map.dispose();
            m.dispose();
          }
        }
      });
    }
    for (const m of matCache.values()) m.dispose();
    matCache.clear();
  };

  return { root, obstacles, floorObstacles, staticBodies, buffy, findFreeSpot, setVisibleFloor, updateRoomScreens, dispose, layout, glassWalls: glassWallCount, roomScreens: roomScreens.length };
}

function buildBuffy(root, mat, rounded, addMesh, addBox, addStaticBox) {
  const g = new THREE.Group();
  g.position.set(0, DAIS.height, -23.55);
  g.name = 'buffy';
  root.add(g);

  // Boss chair.
  addBox(1.78, 2.8, 0.36, 0, 1.58, -0.62, mat('#5d2a9e'), { cast: true, radius: 0.16, parent: g });
  addBox(1.96, 2.98, 0.18, 0, 1.585, -0.84, mat('#ffd447'), { cast: true, radius: 0.1, parent: g });
  for (const bx of [-0.46, 0.46]) {
    for (const by of [1.75, 2.2, 2.65]) {
      addMesh(new THREE.SphereGeometry(0.09, 10, 8), mat('#ffd447'), bx, by, -0.4, { parent: g });
    }
  }

  // Boss desk.
  addBox(3.7, 0.17, 1.18, 0, 1.12, 1.16, mat('#7a3d8f'), { cast: true, receive: true, radius: 0.08, parent: g });
  addBox(3.42, 0.95, 0.16, 0, 0.6, 1.66, mat('#632f78'), { cast: true, receive: true, radius: 0.08, parent: g });
  addBox(0.34, 0.92, 1.0, -1.58, 0.55, 1.16, mat('#55276a'), { cast: true, radius: 0.07, parent: g });
  addBox(0.34, 0.92, 1.0, 1.58, 0.55, 1.16, mat('#55276a'), { cast: true, radius: 0.07, parent: g });
  addBox(3.78, 0.1, 0.18, 0, 1.07, 1.74, mat('#ffd447'), { radius: 0.04, parent: g });
  addBox(3.78, 0.1, 0.18, 0, 1.07, 0.58, mat('#ffd447'), { radius: 0.04, parent: g });
  // Gold plaque on the front panel.
  const plaqueTex = makeTexture(512, 160, (ctx, w, h) => drawGoldPlaque(ctx, w, h, 'BUFFY', 'BIG BOSS'));
  addMesh(new THREE.PlaneGeometry(1.9, 0.6), new THREE.MeshBasicMaterial({ map: plaqueTex, toneMapped: false }), 0, 0.58, 1.746, { parent: g });
  // Desk name plate on top.
  const plateTex = makeTexture(512, 128, (ctx, w, h) => drawGoldPlaque(ctx, w, h, 'BUFFY', ''));
  addBox(1.36, 0.38, 0.08, 0, 1.39, 1.43, mat('#3b2410'), { rx: -0.2, radius: 0.04, parent: g });
  addMesh(new THREE.PlaneGeometry(1.24, 0.29), new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false }), 0, 1.39, 1.476, { rx: -0.2, parent: g });
  // Giant boss mug.
  addMesh(new THREE.CylinderGeometry(0.2, 0.18, 0.38, 14), mat('#1db7b0'), 1.23, 1.4, 1.2, { cast: true, parent: g });
  addMesh(new THREE.TorusGeometry(0.14, 0.055, 8, 12, Math.PI * 1.25), mat('#1db7b0'), 1.41, 1.4, 1.2, { rz: -Math.PI / 2, parent: g });
  addMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14), mat('#6b3a1e'), 1.23, 1.6, 1.2, { parent: g });
  // Boss tablet / paper stack.
  addBox(0.56, 0.06, 0.42, -1.12, 1.235, 1.16, mat('#e8e2d2'), { rx: 0, rz: 0.04, radius: 0.03, parent: g });
  addBox(0.4, 0.05, 0.32, -1.12, 1.29, 1.16, mat('#54d7ff'), { rx: 0, rz: -0.05, radius: 0.025, parent: g });

  // Buffy body.
  const torso = addBox(1.08, 1.08, 0.64, 0, 1.44, -0.08, mat('#ffc83d'), { cast: true, radius: 0.22, parent: g });
  torso.userData.noBatch = true;
  // Purple lapels and gold buttons.
  addBox(0.28, 0.8, 0.08, -0.2, 1.48, 0.255, mat('#6d3bd1'), { rz: 0.22, radius: 0.04, parent: g });
  addBox(0.28, 0.8, 0.08, 0.2, 1.48, 0.255, mat('#6d3bd1'), { rz: -0.22, radius: 0.04, parent: g });
  addMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 14), mat('#ff5d8f'), 0, 1.32, 0.32, { rx: Math.PI / 2, parent: g });
  addMesh(new THREE.SphereGeometry(0.09, 10, 8), mat('#ffd447'), 0, 1.14, 0.33, { parent: g });
  addMesh(new THREE.SphereGeometry(0.09, 10, 8), mat('#ffd447'), 0, 0.96, 0.33, { parent: g });

  const head = new THREE.Group();
  head.position.set(0, 2.25, 0.0);
  head.userData.noBatch = true;
  g.add(head);
  addMesh(new THREE.SphereGeometry(0.45, 20, 16), mat('#ffd1a3'), 0, 0, 0, { cast: true, parent: head });
  // Big purple bouffant hair.
  addMesh(new THREE.SphereGeometry(0.475, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), mat('#4b2a6b'), 0, 0.07, -0.02, { cast: true, parent: head });
  addMesh(new THREE.SphereGeometry(0.32, 16, 12), mat('#4b2a6b'), 0, 0.5, -0.16, { cast: true, parent: head });
  addMesh(new THREE.SphereGeometry(0.22, 12, 10), mat('#5a3482'), -0.36, 0.22, -0.18, { cast: true, parent: head });
  addMesh(new THREE.SphereGeometry(0.22, 12, 10), mat('#5a3482'), 0.36, 0.22, -0.18, { cast: true, parent: head });
  // Face.
  const faceTex = makeTexture(256, 160, drawBuffyFace);
  const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, toneMapped: false, depthWrite: false });
  addMesh(new THREE.PlaneGeometry(0.53, 0.33), faceMat, 0, 0.0, 0.442, { parent: head });
  // Crown.
  addMesh(new THREE.CylinderGeometry(0.24, 0.3, 0.16, 12), mat('#ffd447'), 0, 0.79, -0.04, { cast: true, parent: head });
  for (const cx of [-0.17, 0, 0.17]) {
    addMesh(new THREE.ConeGeometry(0.085, 0.22, 8), mat('#ffd447'), cx, 0.95, -0.04, { cast: true, parent: head });
  }
  addMesh(new THREE.SphereGeometry(0.055, 9, 8), mat('#ff5d8f'), 0, 0.82, 0.225, { parent: head });

  // Arms resting on the desk.
  const armGeo = new THREE.CapsuleGeometry(0.15, 0.66, 4, 10);
  const armPivotGeo = armGeo.clone().translate(0, -0.48, 0);
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.userData.noBatch = true;
    pivot.position.set(side * 0.61, 1.78, -0.02);
    const arm = new THREE.Mesh(armPivotGeo, mat('#ffc83d'));
    arm.castShadow = true;
    pivot.add(arm);
    g.add(pivot);
    arms.push({ pivot, side });
  }

  // A pawn for physics so ragdolls do not go through the boss desk.
  addStaticBox(1.95, 0.7, 0.72, 0, DAIS.height + 0.68, -22.38);

  // Neck connecting blob (hidden mostly).
  addMesh(new THREE.CylinderGeometry(0.2, 0.26, 0.22, 10), mat('#ffd1a3'), 0, 1.94, -0.02, { parent: g });

  const aimPoint = new THREE.Vector3(0, DAIS.height + 1.62, -23.25);
  const headWorld = new THREE.Vector3(0, DAIS.height + 3.15, -23.6);

  const update = (time, playerPos) => {
    // Turn her head toward the player, within reason.
    let lookYaw = 0;
    if (playerPos) {
      const dx = playerPos.x - 0.0;
      const dz = playerPos.z - (-23.55);
      lookYaw = clamp(Math.atan2(dx, dz), -0.62, 0.62);
    }
    head.rotation.y += (lookYaw * 0.78 - head.rotation.y) * 0.08;
    head.rotation.x = Math.sin(time * 1.1) * 0.035 + 0.03;
    head.rotation.z = Math.sin(time * 0.7) * 0.03;
    torso.rotation.z = Math.sin(time * 0.8) * 0.018;
    torso.position.y = 1.44 + Math.sin(time * 1.6) * 0.012;
    for (const { pivot, side } of arms) {
      const tap = Math.sin(time * 2.2 + (side > 0 ? 0.4 : 0)) * 0.035;
      pivot.rotation.x = -1.05 + tap + (side > 0 ? Math.max(0, Math.sin(time * 0.5)) * 0.03 : 0);
      pivot.rotation.z = side * 0.14;
    }
    headWorld.set(0, DAIS.height + 3.2 + Math.sin(time * 1.6) * 0.02, -23.6);
  };

  return {
    root: g,
    aimPoint,
    head,
    update,
    getHeadWorld(target) {
      return target.copy(headWorld);
    }
  };
}
