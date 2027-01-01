// The rest of the office building, built in code.
// Floor 1: Operations (the original hall, plus a proper ceiling and the lift entrance).
// Floor 2: Lobby, reception desk, waiting lounge and lift.
// Floor 3: Break room, print room and empty cubicles.
//
// The lift is one movable cabin shared by all floors. Each floor has its own portal frame.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batchStatic } from './batch.js';

export const FLOOR_COUNT = 4;
export const FLOOR_BASE = [0, 7.4, 14.8, -6.6];
export const FLOOR_NAMES = ['Operations', 'Lobby & Reception', 'Break Room & Print', 'Basement'];
export const FLOOR_SHORT = ['1', '2', '3', 'B'];
export const FLOOR_EXIT_YAW = [0.55, 0.55, 0.22, 0.55];
export const BASEMENT_FLOOR = 3;
export const BASEMENT = { floor: 3, ceilingY: 4.2, wallH: 4.1 };

// Lift cabin and doorway. The car floor sits at y = FLOOR_BASE[level] + 0.04.
export const LIFT = {
  x: 23.4,
  doorZ: 22.25,
  centerZ: 23.675,
  halfW: 1.5,
  halfD: 1.425
};

// Desk phones on each floor. x / y / z are in that floor's local coordinates.
export const PHONE_SPOTS = [
  { floor: 0, x: -6.2, y: 1.02, z: 21.7, table: true, label: 'Lobby desk phone' },
  { floor: 1, x: 5.0, y: 1.37, z: -11.15, label: 'Reception phone' },
  { floor: 2, x: -13.4, y: 1.06, z: -23.0, label: 'Break room phone' },
  { floor: 2, x: 20.9, y: 1.06, z: -17.9, label: 'Print room fax phone' }
];

// 18 golden eggs: 6 per floor. Positions are local to the floor (y is above the floor surface).
export const EGG_SPOTS = [
  { floor: 0, x: -25.6, y: 1.25, z: 15.0 },
  { floor: 0, x: 25.2, y: 1.35, z: 19.2 },
  { floor: 0, x: 0.0, y: 1.25, z: 25.7 },
  { floor: 0, x: 3.2, y: 1.55, z: -14.8 },
  { floor: 0, x: 7.4, y: 1.95, z: -18.3 },
  { floor: 0, x: -3.6, y: 1.25, z: 20.4 },
  { floor: 1, x: 6.2, y: 1.62, z: -11.15 },
  { floor: 1, x: -13.0, y: 1.12, z: -1.35 },
  { floor: 1, x: -15.4, y: 0.82, z: 2.0 },
  { floor: 1, x: -22.2, y: 0.68, z: 10.2 },
  { floor: 1, x: 20.2, y: 1.62, z: 19.4 },
  { floor: 1, x: -1.0, y: 0.36, z: 21.0 },
  { floor: 2, x: -20.5, y: 1.24, z: -23.05 },
  { floor: 2, x: -11.0, y: 1.1, z: -8.0 },
  { floor: 2, x: -22.3, y: 1.3, z: -13.6 },
  { floor: 2, x: 14.5, y: 2.3, z: -17.7 },
  { floor: 2, x: 23.0, y: 1.12, z: -12.0 },
  { floor: 2, x: 14.8, y: 1.12, z: 9.4 }
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ===================== Canvas text and signs =====================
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

function fitText(ctx, text, maxWidth, startPx, weight = 900) {
  let size = startPx;
  while (size > 10) {
    ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
    if (ctx.measureText(String(text)).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function drawCard(ctx, w, h, o = {}) {
  const accent = o.accent || '#ffd447';
  ctx.fillStyle = o.bg || '#24306b';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  const bar = Math.max(6, Math.round(h * 0.05));
  ctx.fillRect(0, 0, w, bar);
  ctx.fillRect(0, h - bar, w, bar);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(3, Math.round(h * 0.018));
  ctx.strokeRect(h * 0.035, h * 0.07, w - h * 0.07, h * 0.86);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = h * (o.kicker ? 0.25 : 0.36);
  if (o.kicker) {
    const size = fitText(ctx, o.kicker.toUpperCase(), w * 0.8, Math.round(h * 0.12), 900);
    ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillStyle = accent;
    ctx.fillText(o.kicker.toUpperCase(), w / 2, y);
    y += h * 0.19;
  }
  if (o.title) {
    const size = fitText(ctx, o.title, w * 0.86, Math.round(h * 0.34), 900);
    ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, Math.round(h * 0.035));
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.strokeText(o.title, w / 2, y);
    ctx.fillStyle = o.color || '#fffaf0';
    ctx.fillText(o.title, w / 2, y);
    y += h * 0.235;
  }
  if (o.sub) {
    const size = fitText(ctx, o.sub, w * 0.84, Math.round(h * 0.15), 800);
    ctx.font = `800 ${size}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillStyle = o.subColor || '#ffe8b0';
    ctx.fillText(o.sub, w / 2, y);
    y += h * 0.15;
  }
  if (Array.isArray(o.lines)) {
    for (let i = 0; i < o.lines.length; i++) {
      const size = fitText(ctx, o.lines[i], w * 0.8, Math.round(h * 0.115), 700);
      ctx.font = `700 ${size}px "Trebuchet MS", Verdana, sans-serif`;
      ctx.fillStyle = o.lineColor || '#e7edff';
      ctx.fillText(o.lines[i], w / 2, y + i * h * 0.135);
    }
  }
}

function tileTexture(base, line, accent = null) {
  return makeTexture(256, 256, (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = line;
    ctx.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      const p = i * 64;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
    }
    if (accent) {
      ctx.fillStyle = accent;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          if ((i + j) % 2 === 0) {
            ctx.globalAlpha = 0.16;
            ctx.fillRect(i * 64 + 8, j * 64 + 8, 48, 48);
            ctx.globalAlpha = 1;
          }
        }
      }
    }
  });
}

// ===================== Small building toolkit =====================
function makeToolkit() {
  const lamCache = new Map();
  const basicCache = new Map();

  const lam = (color) => {
    if (lamCache.has(color)) return lamCache.get(color);
    const m = new THREE.MeshLambertMaterial({ color });
    lamCache.set(color, m);
    return m;
  };
  const basic = (color) => {
    if (basicCache.has(color)) return basicCache.get(color);
    const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    basicCache.set(color, m);
    return m;
  };
  const material = (mat) => (typeof mat === 'string' ? lam(mat) : mat);

  const place = (parent, mesh, x, y, z, o = {}) => {
    mesh.position.set(x, y, z);
    mesh.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    mesh.castShadow = o.cast === true;
    mesh.receiveShadow = o.receive === true;
    parent.add(mesh);
    return mesh;
  };

  const box = (parent, w, h, d, x, y, z, mat, o = {}) => {
    const radius = o.r ?? 0.06;
    const geometry = o.geo || (radius > 0.002
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, Math.min(w, h, d) * 0.45))
      : new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geometry, material(mat));
    return place(parent, mesh, x, y, z, { cast: o.cast ?? true, receive: o.receive ?? true, ry: o.ry, rx: o.rx, rz: o.rz });
  };

  const plane = (parent, w, h, x, y, z, mat, o = {}) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material(mat));
    return place(parent, mesh, x, y, z, { cast: false, receive: o.receive ?? false, rx: o.rx ?? 0, ry: o.ry ?? 0, rz: o.rz ?? 0 });
  };

  const cyl = (parent, rt, rb, h, seg, x, y, z, mat, o = {}) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material(mat));
    return place(parent, mesh, x, y, z, { cast: o.cast ?? true, receive: o.receive ?? false, rx: o.rx ?? 0, ry: o.ry ?? 0, rz: o.rz ?? 0 });
  };

  const sphere = (parent, r, x, y, z, mat, o = {}) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, o.seg || 14, o.rings || 10), material(mat));
    return place(parent, mesh, x, y, z, { cast: o.cast ?? true, receive: false, rx: o.rx, ry: o.ry, rz: o.rz });
  };

  const torus = (parent, r, tube, x, y, z, mat, o = {}) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, o.seg || 18, o.arc || Math.PI * 2), material(mat));
    return place(parent, mesh, x, y, z, { cast: o.cast ?? false, receive: false, rx: o.rx ?? 0, ry: o.ry ?? 0, rz: o.rz ?? 0 });
  };

  const capsule = (parent, r, len, x, y, z, mat, o = {}) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), material(mat));
    return place(parent, mesh, x, y, z, { cast: o.cast ?? true, receive: false, rx: o.rx ?? 0, ry: o.ry ?? 0, rz: o.rz ?? 0 });
  };

  const card = (opts, w = 768, h = 256) => new THREE.MeshBasicMaterial({
    map: makeTexture(w, h, (ctx) => drawCard(ctx, w, h, opts)),
    toneMapped: false
  });

  const sign = (parent, w, h, x, y, z, mat, o = {}) => plane(parent, w, h, x, y, z, mat, { ry: o.ry ?? 0, rx: o.rx ?? 0, rz: o.rz ?? 0 });

  const plant = (parent, x, z, scale = 1) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    parent.add(g);
    box(g, 0.86, 0.72, 0.86, 0, 0.36, 0, '#e07a45', { r: 0.16 });
    cyl(g, 0.48, 0.4, 0.14, 12, 0, 0.75, 0, '#b9532a');
    cyl(g, 0.09, 0.11, 1.5, 8, 0, 1.55, 0, '#678d38');
    const blobs = [[0, 2.55, 0, 0.74, '#2fb35f'], [-0.58, 2.2, 0.12, 0.52, '#48cd76'], [0.56, 2.28, -0.08, 0.54, '#1f8f4b'], [0.12, 3.0, 0.04, 0.52, '#48cd76'], [-0.3, 2.38, -0.5, 0.46, '#1f8f4b'], [0.32, 2.42, 0.5, 0.44, '#2fb35f']];
    for (const [bx, by, bz, br, color] of blobs) sphere(g, br, bx, by, bz, color, { cast: true });
    return g;
  };

  const point = (parent, x, y, z, intensity = 16, color = '#ffe3bb', distance = 26) => {
    const light = new THREE.PointLight(color, intensity, distance, 1.7);
    light.position.set(x, y, z);
    parent.add(light);
    return light;
  };

  const windowPane = (parent, w, h, x, y, z, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    parent.add(g);
    box(g, w + 0.36, h + 0.36, 0.1, 0, 0, 0, '#fffaf0', { r: 0.08, cast: false });
    plane(g, w, h, 0, 0, 0.06, basic('#9fdcff'));
    sphere(g, Math.min(w, h) * 0.09, -w * 0.2, h * 0.16, 0.08, basic('#ffffff'), { cast: false, seg: 12, rings: 8 });
    sphere(g, Math.min(w, h) * 0.065, -w * 0.08, h * 0.25, 0.08, basic('#ffffff'), { cast: false, seg: 12, rings: 8 });
    box(g, 0.1, h + 0.16, 0.07, 0, 0, 0.08, '#fffaf0', { r: 0.03, cast: false });
    box(g, w + 0.16, 0.1, 0.07, 0, 0, 0.08, '#fffaf0', { r: 0.03, cast: false });
  };

  return { lam, basic, box, plane, cyl, sphere, torus, capsule, card, sign, plant, point, windowPane };
}

// ===================== Lift portal frame (one per floor) =====================
function addLiftPortal(g, T, level) {
  const px = LIFT.x;
  const pz = LIFT.doorZ - 0.3;
  const frame = '#29346f';
  const gold = '#ffd447';
  const low = level === BASEMENT_FLOOR;
  T.box(g, 0.4, 3.25, 0.5, px - 1.72, 1.62, pz, frame, { r: 0.06 });
  T.box(g, 0.4, 3.25, 0.5, px + 1.72, 1.62, pz, frame, { r: 0.06 });
  T.box(g, 3.85, 2.65, 0.5, px, low ? 3.38 : 4.55, pz, frame, { r: 0.06, cast: false });
  T.box(g, 4.0, 0.16, 0.56, px, 3.24, pz, gold, { r: 0.04, cast: false });
  T.box(g, 4.0, 0.16, 0.56, px, low ? 4.02 : 5.84, pz, gold, { r: 0.04, cast: false });
  T.box(g, 0.1, 2.95, 0.54, px - 1.46, 1.58, pz, gold, { r: 0.03, cast: false });
  T.box(g, 0.1, 2.95, 0.54, px + 1.46, 1.58, pz, gold, { r: 0.03, cast: false });
  const mat = T.card({ bg: low ? '#16282a' : '#1b2452', accent: low ? '#8fe6dd' : gold, kicker: `FLOOR ${FLOOR_SHORT[level]}`, title: 'LIFT', sub: FLOOR_NAMES[level] }, 640, 420);
  T.sign(g, low ? 2.3 : 2.75, low ? 1.0 : 1.8, px, low ? 3.62 : 4.52, pz - 0.262, mat, { ry: Math.PI });
}

// ===================== Floor 1: Operations ceiling and extras =====================
function buildOperationsExtra(g, T, cols) {
  addLiftPortal(g, T, 0);

  // Ceiling and beams. This closes the old open sky and hides the levels above.
  T.box(g, 58.2, 0.24, 56.2, 0, 5.98, -0.35, '#fbf5ea', { r: 0.02, cast: false, receive: false });
  for (const x of [-22, -11, 0, 11, 22]) {
    T.box(g, 0.22, 0.24, 55.6, x, 5.8, -0.35, '#dfd0b8', { r: 0.02, cast: false, receive: false });
  }
  for (const z of [-21, -11, 0, 10, 20]) {
    T.box(g, 57.8, 0.22, 0.26, 0, 5.8, z, '#dfd0b8', { r: 0.02, cast: false, receive: false });
  }
  // Warm light panels in the ceiling.
  const panelMat = T.basic('#fff2c4');
  for (const z of [20, 10, 0, -10, -21]) {
    for (const x of [-17, 0, 17]) {
      T.box(g, 4.2, 0.06, 2.1, x, 5.71, z, panelMat, { r: 0.4, cast: false, receive: false });
    }
  }
  // Crown trim where the walls meet the new ceiling.
  const trim = '#eadbc2';
  T.box(g, 58.6, 0.34, 0.36, 0, 5.7, -27.72, trim, { r: 0.04, cast: false });
  T.box(g, 58.6, 0.34, 0.36, 0, 5.7, 27.02, trim, { r: 0.04, cast: false });
  T.box(g, 0.36, 0.34, 56.2, 28.62, 5.7, -0.35, trim, { r: 0.04, cast: false });
  T.box(g, 0.36, 0.34, 56.2, -28.62, 5.7, -0.35, trim, { r: 0.04, cast: false });

  // Carpet leading to the lift.
  T.plane(g, 5.4, 7.4, 22.8, 0.032, 18.6, T.lam('#2c3b7c'), { rx: -Math.PI / 2, receive: true });
  T.plane(g, 0.18, 7.4, 20.14, 0.036, 18.6, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 0.18, 7.4, 25.46, 0.036, 18.6, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 5.4, 0.18, 22.8, 0.036, 15.0, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 5.4, 0.18, 22.8, 0.036, 22.2, T.basic('#ffd447'), { rx: -Math.PI / 2 });

  // The phone table near the front doors, so phone 0 has a proper home.
  T.cyl(g, 0.13, 0.18, 0.9, 12, -6.2, 0.45, 21.7, '#3c3a56');
  T.box(g, 1.2, 0.09, 0.9, -6.2, 0.94, 21.7, '#2fa9a4', { r: 0.06, cast: true, receive: true });
  T.box(g, 1.3, 0.04, 1.0, -6.2, 0.03, 21.7, '#2c3b7c', { r: 0.02, cast: false });
  cols.push({ minX: -6.95, maxX: -5.45, minZ: 21.05, maxZ: 22.35 });

  // A welcome sign next to the lift.
  const welcome = T.card({ bg: '#24306b', accent: '#ffd447', kicker: 'AI SLAVES INC.', title: 'OPERATIONS FLOOR', sub: 'LIFT TO: LOBBY & RECEPTION  /  BREAK ROOM & PRINT' }, 1024, 280);
  T.box(g, 6.3, 1.5, 0.18, 17.3, 3.25, 21.9, '#1f2850', { r: 0.08 });
  T.sign(g, 6.0, 1.2, 17.3, 3.25, 22.005, welcome);
  T.cyl(g, 0.05, 0.05, 2.3, 8, 14.6, 4.55, 21.9, '#c9c2b5');
  T.cyl(g, 0.05, 0.05, 2.3, 8, 20.0, 4.55, 21.9, '#c9c2b5');

  // Ceiling lights help the new warm rig, without blowing out the original hall.
  T.point(g, 0, 5.1, 12, 10, '#ffe4bd', 26);
  T.point(g, 0, 5.1, -4, 10, '#ffe4bd', 26);
  T.point(g, 0, 5.1, -20, 9, '#ffe4bd', 24);
  T.point(g, 18, 5.1, 12, 9, '#ffe4bd', 24);
  T.point(g, -18, 5.1, 12, 9, '#ffe4bd', 24);
  T.point(g, 18, 5.1, -12, 9, '#ffe4bd', 24);
  T.point(g, -18, 5.1, -12, 9, '#ffe4bd', 24);
}

// ===================== Floor 2: Lobby & Reception =====================
function buildLobby(g, T, cols) {
  addLiftPortal(g, T, 1);

  // Floor: warm marble tiles, with a navy-and-gold runner.
  const marble = tileTexture('#f2e7d5', '#d9cbb3', '#fffaf0');
  marble.wrapS = marble.wrapT = THREE.RepeatWrapping;
  marble.repeat.set(13, 12);
  T.plane(g, 54, 52, 0, 0.02, 0, new THREE.MeshLambertMaterial({ map: marble }), { rx: -Math.PI / 2, receive: true });
  T.box(g, 54.6, 0.34, 52.6, 0, -0.17, 0, '#d6c8b2', { r: 0, cast: false, receive: false });

  // Walls and ceiling. The room sits above the operations floor, so it has its own shell.
  const wall = '#33427f';
  const wainscot = '#f4ead6';
  T.box(g, 54.6, 5.9, 0.4, 0, 2.95, -25.2, wall, { r: 0, cast: false });
  T.box(g, 54.6, 5.9, 0.4, 0, 2.95, 27.2, wall, { r: 0, cast: false });
  T.box(g, 0.4, 5.9, 52.8, -27.2, 2.95, 1.0, wall, { r: 0, cast: false });
  T.box(g, 0.4, 5.9, 52.8, 27.2, 2.95, 1.0, wall, { r: 0, cast: false });
  T.box(g, 54.0, 1.15, 0.1, 0, 0.58, -24.94, wainscot, { r: 0.03, cast: false });
  T.box(g, 54.0, 1.15, 0.1, 0, 0.58, 26.94, wainscot, { r: 0.03, cast: false });
  T.box(g, 0.1, 1.15, 52.2, -26.94, 0.58, 1.0, '#f0e4cd', { r: 0.03, cast: false });
  T.box(g, 0.1, 1.15, 52.2, 26.94, 0.58, 1.0, '#f0e4cd', { r: 0.03, cast: false });
  const trim = '#ffd447';
  T.box(g, 53.6, 0.1, 0.14, 0, 1.17, -24.9, trim, { r: 0.03, cast: false });
  T.box(g, 53.6, 0.1, 0.14, 0, 1.17, 26.9, trim, { r: 0.03, cast: false });
  T.box(g, 0.14, 0.1, 51.8, -26.9, 1.17, 1.0, trim, { r: 0.03, cast: false });
  T.box(g, 0.14, 0.1, 51.8, 26.9, 1.17, 1.0, trim, { r: 0.03, cast: false });
  T.box(g, 55.0, 0.26, 53.0, 0, 5.98, 1.0, '#fbf5ea', { r: 0.02, cast: false, receive: false });
  T.box(g, 54.7, 0.3, 0.36, 0, 5.7, -24.9, '#eadbc2', { r: 0.04, cast: false });
  T.box(g, 54.7, 0.3, 0.36, 0, 5.7, 26.9, '#eadbc2', { r: 0.04, cast: false });
  T.box(g, 0.36, 0.3, 52.0, -26.9, 5.7, 1.0, '#eadbc2', { r: 0.04, cast: false });
  T.box(g, 0.36, 0.3, 52.0, 26.9, 5.7, 1.0, '#eadbc2', { r: 0.04, cast: false });

  // Runner from the entrance to reception. Reception is at z = -11.6.
  T.plane(g, 3.6, 24.0, 0, 0.035, 9.0, '#8e2f4b', { rx: -Math.PI / 2, receive: true });
  for (const sx of [-1.72, 1.72]) {
    T.plane(g, 0.16, 24.0, sx, 0.04, 9.0, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  }
  T.plane(g, 3.6, 0.16, 0, 0.04, -2.8, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 3.6, 0.16, 0, 0.04, 21.0, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  // Round inlay in the lobby.
  T.cyl(g, 3.0, 3.0, 0.02, 36, 0, 0.042, 9.0, '#f7efd9', { cast: false, receive: true });
  T.torus(g, 2.55, 0.13, 0, 0.07, 9.0, '#ffd447', { rx: -Math.PI / 2 });
  T.torus(g, 1.5, 0.08, 0, 0.07, 9.0, '#2fa9a4', { rx: -Math.PI / 2 });

  // Windows on the side walls (painted bright so the lobby feels airy).
  T.windowPane(g, 4.4, 2.4, -26.96, 3.5, -9.0, Math.PI / 2);
  T.windowPane(g, 4.4, 2.4, -26.96, 3.5, 14.0, Math.PI / 2);
  T.windowPane(g, 4.4, 2.4, 26.96, 3.5, -7.0, -Math.PI / 2);

  // Main entrance: glass doors on the front wall.
  T.box(g, 6.4, 4.1, 0.14, -1.0, 2.05, 26.92, '#17204a', { r: 0.08, cast: false });
  T.plane(g, 2.7, 3.5, -2.45, 2.0, 26.83, T.lam('#a9e2ff'), { ry: Math.PI });
  T.plane(g, 2.7, 3.5, 0.45, 2.0, 26.83, T.lam('#a9e2ff'), { ry: Math.PI });
  for (const dx of [-3.95, -1.1, 1.95]) {
    T.box(g, 0.16, 3.7, 0.18, dx, 2.0, 26.82, '#ffd447', { r: 0.04, cast: false });
  }
  T.box(g, 6.0, 0.18, 0.2, -1.0, 3.82, 26.82, '#ffd447', { r: 0.04, cast: false });
  T.box(g, 0.12, 0.9, 0.12, -1.28, 1.85, 26.72, '#fffaf0', { r: 0.04, cast: false, ry: Math.PI });
  T.box(g, 0.12, 0.9, 0.12, -0.72, 1.85, 26.72, '#fffaf0', { r: 0.04, cast: false });
  const entryMat = T.card({ bg: '#24306b', accent: '#ffd447', kicker: 'MAIN ENTRANCE', title: 'WELCOME', sub: 'PLEASE WIPE YOUR FEET AND YOUR EXPECTATIONS' }, 900, 240);
  T.sign(g, 5.2, 1.35, -1.0, 4.62, 26.7, entryMat, { ry: Math.PI });

  // Company wall sign behind reception.
  const companyMat = T.card({
    bg: '#24306b', accent: '#ffd447', kicker: 'AI SLAVES INC.',
    title: 'WELCOME TO THE OFFICE',
    sub: 'WE PUT THE "AI" IN "UNPAID INTERNSHIPS"',
    lines: ['FLOOR 2  ·  LOBBY & RECEPTION']
  }, 1200, 420);
  T.box(g, 15.4, 3.1, 0.16, 2.5, 4.18, -24.92, '#19224f', { r: 0.08, cast: false });
  T.sign(g, 15.0, 2.8, 2.5, 4.18, -24.83, companyMat);

  // Reception desk: a long chunky counter with a teal front and gold top edge.
  T.box(g, 9.8, 1.24, 1.4, 2.5, 0.62, -11.6, '#f2e2c6', { r: 0.12, receive: true });
  T.box(g, 9.9, 0.12, 1.5, 2.5, 1.3, -11.6, '#ffd447', { r: 0.06 });
  T.box(g, 8.8, 0.72, 0.1, 2.5, 0.58, -10.86, '#2fa9a4', { r: 0.08, cast: false });
  T.box(g, 8.8, 0.14, 0.12, 2.5, 0.98, -10.85, '#ffd447', { r: 0.04, cast: false });
  // Drawers on the reception front.
  for (const dx of [-2.6, -1.5, 1.5, 2.6]) {
    T.box(g, 0.78, 0.44, 0.08, 2.5 + dx, 0.54, -10.8, '#f7f1e5', { r: 0.05, cast: false });
    T.box(g, 0.3, 0.06, 0.06, 2.5 + dx, 0.54, -10.74, '#33427f', { r: 0.03, cast: false });
  }
  cols.push({ minX: -2.5, maxX: 7.5, minZ: -12.4, maxZ: -10.8 });

  // Monitor, paper tray and flowers on the counter.
  T.box(g, 1.05, 0.66, 0.1, 0.3, 1.68, -12.0, '#2a2e4a', { r: 0.07 });
  T.box(g, 0.9, 0.5, 0.04, 0.3, 1.68, -11.94, T.basic('#8fe5ff'), { r: 0.02, cast: false });
  T.box(g, 0.16, 0.34, 0.16, 0.3, 1.38, -12.0, '#2a2e4a', { r: 0.05 });
  T.box(g, 0.78, 0.08, 0.52, -1.1, 1.4, -11.6, '#fffaf0', { r: 0.03, rz: 0.04 });
  T.box(g, 0.6, 0.05, 0.4, -1.1, 1.46, -11.6, '#d8d2c2', { r: 0.03, rz: -0.05 });
  T.cyl(g, 0.13, 0.18, 0.32, 10, 6.7, 1.52, -12.0, '#f28a4b');
  for (const [fx, fy, fz] of [[6.48, 1.82, -12.0], [6.8, 1.86, -11.95], [6.65, 1.98, -12.05]]) {
    T.sphere(g, 0.15, fx, fy, fz, fx > 6.7 ? '#ff5d8f' : '#ffd447', { cast: false });
  }

  // Receptionist: a friendly cartoon person behind the desk.
  T.box(g, 1.0, 1.12, 0.54, 2.8, 1.22, -13.35, '#ff7a59', { r: 0.22, receive: false });
  T.box(g, 0.28, 0.72, 0.08, 2.8, 1.38, -13.06, '#ffd447', { r: 0.05, cast: false });
  T.cyl(g, 0.16, 0.18, 0.24, 10, 2.8, 1.9, -13.35, '#ffd1a3');
  T.sphere(g, 0.39, 2.8, 2.22, -13.35, '#ffd1a3', { cast: true });
  T.sphere(g, 0.43, 2.8, 2.34, -13.42, '#e8b23a', { cast: false, seg: 16, rings: 10 });
  T.sphere(g, 0.25, 2.48, 2.48, -13.48, '#e8b23a', { cast: false });
  T.sphere(g, 0.24, 3.1, 2.46, -13.46, '#e8b23a', { cast: false });
  for (const ex of [2.66, 2.94]) {
    T.sphere(g, 0.05, ex, 2.27, -12.99, '#2b2340', { cast: false, seg: 8, rings: 6 });
  }
  T.torus(g, 0.085, 0.022, 2.8, 2.13, -13.0, '#8c2f45', { cast: false, arc: Math.PI });
  T.cyl(g, 0.3, 0.34, 0.12, 12, 2.8, 1.68, -13.38, '#2c3b7c');
  T.box(g, 0.22, 0.32, 0.06, 2.8, 1.52, -13.06, '#fffaf0', { r: 0.03, cast: false });

  // Hanging RECEPTION sign over the desk.
  const receptionMat = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'RECEPTION', sub: 'SMILE. IT IS IN THE CONTRACT.' }, 900, 300);
  T.box(g, 5.2, 1.25, 0.16, 2.5, 4.25, -12.0, '#19224f', { r: 0.08, cast: false });
  T.sign(g, 4.95, 1.0, 2.5, 4.25, -11.91, receptionMat);
  for (const sx of [-2.1, 2.1]) T.cyl(g, 0.045, 0.045, 1.55, 8, 2.5 + sx, 5.25, -12.0, '#c9c2b5', { cast: false });
  T.point(g, 2.5, 4.8, -14.5, 20, '#ffe2b8', 20);

  // Waiting lounge on the left: rug, two sofas, coffee table and a plant.
  T.plane(g, 10.2, 9.4, -14.5, 0.04, 2.0, '#e85a70', { rx: -Math.PI / 2, receive: true });
  T.plane(g, 9.4, 8.6, -14.5, 0.045, 2.0, '#f08a9a', { rx: -Math.PI / 2, receive: true });
  T.plane(g, 8.6, 7.8, -14.5, 0.05, 2.0, '#e85a70', { rx: -Math.PI / 2, receive: true });

  const sofa = (cx, cz, face, color, cushion) => {
    // face: -1 = faces -z (back at +z), 1 = faces +z (back at -z)
    const backZ = cz + (face === 1 ? -0.85 : 0.85);
    T.box(g, 5.7, 0.48, 1.7, cx, 0.42, cz, color, { r: 0.18, receive: true });
    T.box(g, 5.7, 1.02, 0.36, cx, 1.0, backZ, color, { r: 0.18, receive: true });
    for (const ax of [-2.9, 2.9]) T.box(g, 0.38, 0.92, 1.7, cx + ax, 0.76, cz, color, { r: 0.16, receive: true });
    for (const dx of [-1.35, 1.35]) T.box(g, 2.35, 0.18, 1.25, cx + dx, 0.76, cz - face * 0.06, cushion, { r: 0.12, receive: true });
    for (const [px, pz, col] of [[-1.9, -0.3, '#ffd447'], [1.9, -0.3, '#fffaf0']]) {
      T.box(g, 0.62, 0.52, 0.18, cx + px, 0.96, backZ - face * -0.33, col, { r: 0.12, rz: 0.14 * Math.sign(px) });
    }
  };
  sofa(-14.5, -1.6, 1, '#ff8a6b', '#ffd0bb');
  sofa(-14.5, 5.6, -1, '#2fb3aa', '#bdeee8');
  cols.push({ minX: -17.6, maxX: -11.4, minZ: -2.75, maxZ: -0.65 });
  cols.push({ minX: -17.6, maxX: -11.4, minZ: 4.55, maxZ: 6.65 });

  // Coffee table.
  T.box(g, 3.4, 0.14, 1.6, -14.5, 0.62, 2.0, '#ffd447', { r: 0.08, receive: true });
  for (const [lx, lz] of [[-1.4, -0.55], [1.4, -0.55], [-1.4, 0.55], [1.4, 0.55]]) {
    T.cyl(g, 0.07, 0.07, 0.56, 8, -14.5 + lx, 0.31, 2.0 + lz, '#7b4a2a');
  }
  T.box(g, 0.62, 0.08, 0.42, -15.1, 0.72, 2.05, '#fffaf0', { r: 0.04, rz: 0.1 });
  T.box(g, 0.5, 0.07, 0.34, -15.1, 0.77, 2.05, '#4b8dff', { r: 0.04, rz: -0.12 });
  T.cyl(g, 0.1, 0.1, 0.2, 12, -13.6, 0.8, 1.95, '#fffaf0');
  cols.push({ minX: -16.25, maxX: -12.75, minZ: 1.15, maxZ: 2.85 });

  // Plants and a side table near the lift.
  T.plant(g, -23.7, 11.2, 1.12);
  cols.push({ minX: -24.45, maxX: -22.95, minZ: 10.45, maxZ: 11.95 });
  T.plant(g, -24.8, -19.5, 1.0);
  cols.push({ minX: -25.45, maxX: -24.15, minZ: -20.15, maxZ: -18.85 });
  T.plant(g, 26.0, 18.4, 0.88);
  cols.push({ minX: 25.4, maxX: 26.6, minZ: 17.8, maxZ: 19.0 });

  T.cyl(g, 0.08, 0.12, 1.28, 10, 20.2, 0.64, 19.4, '#c9a43a');
  T.box(g, 1.1, 0.1, 0.86, 20.2, 1.3, 19.4, '#2fa9a4', { r: 0.06, receive: true });
  T.box(g, 1.18, 0.05, 0.94, 20.2, 1.25, 19.4, '#ffd447', { r: 0.03, cast: false });
  cols.push({ minX: 19.5, maxX: 20.9, minZ: 18.8, maxZ: 20.0 });

  // Entrance mat with an egg hiding on it.
  T.plane(g, 5.2, 3.2, -1.0, 0.055, 21.0, '#24306b', { rx: -Math.PI / 2, receive: true });
  T.plane(g, 4.7, 2.7, -1.0, 0.06, 21.0, '#33427f', { rx: -Math.PI / 2, receive: true });
  T.plane(g, 4.7, 0.14, -1.0, 0.065, 23.35, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 4.7, 0.14, -1.0, 0.065, 18.65, T.basic('#ffd447'), { rx: -Math.PI / 2 });

  // Wall directory on the left wall.
  const dirTex = makeTexture(640, 760, (ctx, w, h) => {
    ctx.fillStyle = '#24306b'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffd447'; ctx.lineWidth = 16; ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd447';
    ctx.font = '900 58px "Trebuchet MS", Verdana, sans-serif'; ctx.fillText('DIRECTORY', w / 2, 94);
    ctx.fillStyle = '#fffaf0'; ctx.font = '900 39px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('1   OPERATIONS', w / 2, 210);
    ctx.fillText('2   LOBBY & RECEPTION', w / 2, 320);
    ctx.fillText('3   BREAK ROOM & PRINT', w / 2, 430);
    ctx.fillStyle = '#ffe8b0'; ctx.font = '700 30px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('YOU ARE HERE: FLOOR 2', w / 2, 540);
    ctx.fillText('LIFT: USE THE BIG SHINY BOX', w / 2, 600);
    ctx.fillText('STAIRS: DO NOT BE RIDICULOUS', w / 2, 660);
  });
  T.sign(g, 4.0, 4.75, -26.9, 3.05, 7.0, new THREE.MeshBasicMaterial({ map: dirTex, toneMapped: false }), { ry: Math.PI / 2 });
  const posterLobby = T.card({ bg: '#ffd447', accent: '#ff5d8f', title: 'SYNERGY!', sub: 'NOW WITH MORE LOBBY.', lines: ['Please wait here.', 'Someone will forget you.'] }, 620, 440);
  T.sign(g, 2.7, 1.95, -26.9, 3.0, -5.0, posterLobby, { ry: Math.PI / 2 });
  const posterLobby2 = T.card({ bg: '#c8f4ef', accent: '#2fa9a4', title: 'BE A TEAM', sub: 'A TEAM IS LIKE A FAMILY.', lines: ['BUT WITH TIMESHEETS.'] }, 620, 440);
  T.sign(g, 2.7, 1.95, 26.9, 3.0, 8.0, posterLobby2, { ry: -Math.PI / 2 });

  // Gold chandelier ring over the centre of the lobby.
  T.torus(g, 1.55, 0.075, 0, 4.95, 9.0, '#ffd447', { rx: Math.PI / 2 });
  T.cyl(g, 0.035, 0.035, 1.0, 8, 0, 5.45, 9.0, '#c9c2b5', { cast: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    T.sphere(g, 0.11, Math.cos(a) * 1.55, 4.82, 9.0 + Math.sin(a) * 1.55, '#fff3c4', { cast: false, seg: 10, rings: 8 });
  }
  T.point(g, 0, 4.65, 9.0, 22, '#ffe2b8', 24);
  T.point(g, -14.5, 4.9, 2.0, 14, '#ffe2b8', 22);
  T.point(g, 17.0, 5.0, 17.0, 14, '#ffe2b8', 22);
  T.point(g, 2.5, 4.9, -19.0, 16, '#ffe2b8', 22);

  // Ceiling light panels.
  const panel = T.basic('#fff2c4');
  for (const [px, pz] of [[-15, 18], [0, 18], [15, 18], [-15, 10], [0, 0], [-15, -7], [12, -10], [-13, -18], [15, -18]]) {
    T.box(g, 3.2, 0.06, 1.6, px, 5.82, pz, panel, { r: 0.35, cast: false, receive: false });
  }

  // A tannoy speaker on the back wall (the PA system uses it).
  T.box(g, 0.5, 0.34, 0.32, 19.0, 4.95, -24.78, '#d7d2c8', { r: 0.06, cast: false });
  T.cyl(g, 0.24, 0.11, 0.4, 12, 19.0, 4.95, -24.5, '#8f96a8', { rx: Math.PI / 2, cast: false });
}

// ===================== Floor 3: Break room, print room and cubicles =====================
function buildBreakPrint(g, T, cols) {
  addLiftPortal(g, T, 2);

  // Floor: warm checker tiles in the break room, cool grey in print, cream in the front hall.
  const checker = tileTexture('#f7ecda', '#dccab0', '#2fa9a4');
  checker.wrapS = checker.wrapT = THREE.RepeatWrapping;
  checker.repeat.set(10, 4);
  T.plane(g, 32.5, 14.0, -10.8, 0.021, -17.5, new THREE.MeshLambertMaterial({ map: checker }), { rx: -Math.PI / 2, receive: true });
  const printTiles = tileTexture('#dfe8ef', '#c4d2dc', null);
  printTiles.wrapS = printTiles.wrapT = THREE.RepeatWrapping;
  printTiles.repeat.set(7, 5);
  T.plane(g, 21.4, 23.0, 16.2, 0.022, -13.0, new THREE.MeshLambertMaterial({ map: printTiles }), { rx: -Math.PI / 2, receive: true });
  const hallTiles = tileTexture('#fbf5ea', '#decfb8', null);
  hallTiles.wrapS = hallTiles.wrapT = THREE.RepeatWrapping;
  hallTiles.repeat.set(12, 5);
  T.plane(g, 54.0, 13.4, 0, 0.02, 19.8, new THREE.MeshLambertMaterial({ map: hallTiles }), { rx: -Math.PI / 2, receive: true });
  T.box(g, 54.6, 0.34, 52.6, 0, -0.17, 0, '#d8cbb6', { r: 0, cast: false, receive: false });

  // Shell.
  const warmWall = '#ffd98a';
  const printWall = '#b9ebe5';
  T.box(g, 25.5, 5.9, 0.4, -14.2, 2.95, -25.2, warmWall, { r: 0, cast: false });
  T.box(g, 28.9, 5.9, 0.4, 12.7, 2.95, -25.2, printWall, { r: 0, cast: false });
  T.box(g, 54.6, 5.9, 0.4, 0, 2.95, 27.2, '#f5e2be', { r: 0, cast: false });
  T.box(g, 0.4, 5.9, 52.8, -27.2, 2.95, 1.0, warmWall, { r: 0, cast: false });
  T.box(g, 0.4, 5.9, 52.8, 27.2, 2.95, 1.0, printWall, { r: 0, cast: false });
  // Wainscot and base trim.
  T.box(g, 54.0, 1.06, 0.1, 0, 0.55, 26.96, '#2fa9a4', { r: 0.03, cast: false });
  T.box(g, 54.0, 1.06, 0.1, 0, 0.55, -24.95, '#2fa9a4', { r: 0.03, cast: false });
  T.box(g, 0.1, 1.06, 52.2, -26.95, 0.55, 1.0, '#2fa9a4', { r: 0.03, cast: false });
  T.box(g, 0.1, 1.06, 52.2, 26.95, 0.55, 1.0, '#2fa9a4', { r: 0.03, cast: false });
  T.box(g, 54.0, 0.1, 0.13, 0, 1.11, 26.92, '#ffd447', { r: 0.03, cast: false });
  T.box(g, 54.0, 0.1, 0.13, 0, 1.11, -24.92, '#ffd447', { r: 0.03, cast: false });
  T.box(g, 0.13, 0.1, 51.8, -26.92, 1.11, 1.0, '#ffd447', { r: 0.03, cast: false });
  T.box(g, 0.13, 0.1, 51.8, 26.92, 1.11, 1.0, '#ffd447', { r: 0.03, cast: false });
  // Ceiling and light panels.
  T.box(g, 55.0, 0.26, 53.0, 0, 5.98, 1.0, '#fbf5ea', { r: 0.02, cast: false, receive: false });
  T.box(g, 54.7, 0.3, 0.36, 0, 5.7, -24.9, '#eadbc2', { r: 0.04, cast: false });
  T.box(g, 54.7, 0.3, 0.36, 0, 5.7, 26.9, '#eadbc2', { r: 0.04, cast: false });
  const panel = T.basic('#fff2c4');
  for (const [px, pz] of [[-18, -16], [-10, -16], [-18, -4], [-10, -4], [10, -15], [18, -15], [10, 3], [18, 3], [-10, 16], [10, 16]]) {
    T.box(g, 3.4, 0.06, 1.7, px, 5.82, pz, panel, { r: 0.35, cast: false, receive: false });
  }

  // Partition wall between the break room and the print room, with a doorway at z = -5..-1.
  const part = '#f2e4c8';
  T.box(g, 0.3, 3.35, 19.0, 5.5, 1.675, -14.7, part, { r: 0.04, receive: true });
  T.box(g, 0.3, 3.35, 11.3, 5.5, 1.675, 4.85, part, { r: 0.04, receive: true });
  T.box(g, 0.42, 0.22, 19.3, 5.5, 3.42, -14.7, '#2fa9a4', { r: 0.05, cast: false });
  T.box(g, 0.42, 0.22, 11.6, 5.5, 3.42, 4.85, '#2fa9a4', { r: 0.05, cast: false });
  T.box(g, 0.44, 3.3, 0.28, 5.5, 1.65, -5.2, '#ffd447', { r: 0.05 });
  T.box(g, 0.44, 3.3, 0.28, 5.5, 1.65, -0.8, '#ffd447', { r: 0.05 });
  T.box(g, 0.44, 0.28, 4.7, 5.5, 3.28, -3.0, '#ffd447', { r: 0.05 });
  cols.push({ minX: 5.3, maxX: 5.7, minZ: -24.3, maxZ: -5.3 });
  cols.push({ minX: 5.3, maxX: 5.7, minZ: -0.7, maxZ: 10.6 });
  const partSign = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'BREAK ROOM  ←   →  PRINT ROOM', sub: 'THE DOORWAY IS RIGHT THERE. YOU CAN DO IT.' }, 1400, 280);
  T.box(g, 9.6, 1.5, 0.16, 0.0, 4.25, 11.2, '#19224f', { r: 0.08, cast: false });
  T.sign(g, 9.3, 1.22, 0.0, 4.25, 10.99, partSign, { ry: Math.PI });
  for (const sx of [-2.0, 2.0]) T.cyl(g, 0.045, 0.045, 1.6, 8, sx, 5.05, 11.2, '#c9c2b5', { cast: false });

  // ---------- Break room ----------
  const counterZ = -23.1;
  // Base cabinets and counter along the back wall.
  T.box(g, 15.8, 0.9, 1.36, -15.6, 0.45, counterZ, '#fbf5ea', { r: 0.08, receive: true });
  T.box(g, 16.1, 0.1, 1.5, -15.6, 0.96, counterZ, '#ffd447', { r: 0.05, receive: true });
  T.box(g, 15.8, 0.9, 0.3, -15.6, 2.7, -23.88, '#f7eedc', { r: 0.08, receive: true });
  cols.push({ minX: -23.65, maxX: -7.55, minZ: -24.0, maxZ: -22.35 });
  // Cabinet doors and handles.
  for (let i = 0; i < 7; i++) {
    const dx = -22.5 + i * 2.3;
    T.box(g, 1.9, 0.7, 0.08, dx, 0.45, -22.4, i % 2 ? '#f0a25e' : '#f7f1e5', { r: 0.04, cast: false });
    T.box(g, 0.3, 0.06, 0.06, dx, 0.62, -22.34, '#33427f', { r: 0.03, cast: false });
    T.box(g, 1.9, 0.65, 0.08, dx, 2.7, -23.72, i % 2 ? '#f0a25e' : '#f7f1e5', { r: 0.04, cast: false });
  }
  // Sink and faucet.
  T.box(g, 2.0, 0.08, 0.95, -9.4, 1.01, counterZ, '#aeb8c4', { r: 0.08, cast: false });
  T.box(g, 1.55, 0.05, 0.62, -9.4, 1.045, counterZ, '#6d7c8c', { r: 0.06, cast: false });
  T.cyl(g, 0.04, 0.05, 0.5, 8, -9.4, 1.28, -23.45, '#c9d2dc');
  T.torus(g, 0.2, 0.04, -9.4, 1.52, -23.25, '#c9d2dc', { rx: 0, seg: 12, arc: Math.PI });
  // Coffee machine with a glowing little pot.
  T.box(g, 0.95, 1.0, 0.8, -19.2, 1.5, -23.1, '#3a3a52', { r: 0.1 });
  T.box(g, 0.7, 0.38, 0.1, -19.2, 1.68, -22.68, T.basic('#ffb347'), { r: 0.05, cast: false });
  T.cyl(g, 0.2, 0.17, 0.34, 12, -19.2, 1.18, -22.62, '#8a5a2b');
  T.box(g, 0.22, 0.22, 0.06, -19.2, 1.24, -22.42, '#5a3a1c', { r: 0.04, cast: false });
  T.sphere(g, 0.07, -19.5, 2.06, -23.0, '#ff5d8f', { cast: false });
  // Microwave.
  T.box(g, 1.25, 0.72, 0.9, -11.3, 1.38, -23.2, '#e8e4dc', { r: 0.08 });
  T.box(g, 0.76, 0.48, 0.06, -11.46, 1.38, -22.73, '#2a2e42', { r: 0.04, cast: false });
  T.box(g, 0.24, 0.2, 0.06, -10.88, 1.42, -22.73, T.basic('#8fe5ff'), { r: 0.03, cast: false });
  // Kettle, mugs and a fruit bowl.
  T.cyl(g, 0.17, 0.2, 0.34, 12, -15.4, 1.18, -22.95, '#e9574f');
  T.torus(g, 0.15, 0.045, -15.16, 1.2, -22.95, '#e9574f', { seg: 12 });
  for (const mx of [-21.2, -21.75, -14.6]) T.cyl(g, 0.1, 0.09, 0.2, 10, mx, 1.11, -22.65, mx === -14.6 ? '#fffaf0' : '#2fa9a4');
  T.cyl(g, 0.3, 0.2, 0.18, 14, -16.9, 1.1, -23.0, '#fffaf0');
  for (const [fx, fy, fz, col] of [[-17.05, 1.24, -23.0, '#ff8a3d'], [-16.85, 1.22, -23.08, '#ef4455'], [-16.75, 1.26, -22.92, '#ffd447']]) {
    T.sphere(g, 0.11, fx, fy, fz, col, { cast: false });
  }

  // Fridge with two doors and notes.
  T.box(g, 1.75, 2.45, 1.45, -5.8, 1.225, -23.1, '#d8e2ea', { r: 0.12, receive: true });
  T.box(g, 0.82, 2.2, 0.08, -6.24, 1.26, -22.34, '#eef3f7', { r: 0.05, cast: false });
  T.box(g, 0.82, 2.2, 0.08, -5.36, 1.26, -22.34, '#eef3f7', { r: 0.05, cast: false });
  T.box(g, 0.06, 0.9, 0.08, -5.86, 1.45, -22.27, '#37466f', { r: 0.03, cast: false });
  T.box(g, 0.06, 0.9, 0.08, -5.74, 1.45, -22.27, '#37466f', { r: 0.03, cast: false });
  for (const [nx, ny, rz, col] of [[-6.32, 1.95, 0.1, '#ffd447'], [-6.1, 1.6, -0.12, '#ff9ab8'], [-5.3, 1.85, 0.06, '#8fe5ff']]) {
    T.box(g, 0.24, 0.28, 0.03, nx, ny, -22.29, col, { r: 0.02, cast: false, rz });
  }
  cols.push({ minX: -6.8, maxX: -4.8, minZ: -24.0, maxZ: -22.25 });

  // Vending machine.
  T.box(g, 1.6, 2.4, 1.05, -24.6, 1.2, -11.0, '#3a7bd5', { r: 0.12, receive: true });
  T.box(g, 0.5, 2.4, 1.1, -23.95, 1.2, -11.0, '#ff5d8f', { r: 0.08, receive: true });
  T.box(g, 1.0, 1.5, 0.08, -24.68, 1.55, -10.44, T.basic('#d6f4ff'), { r: 0.06, cast: false });
  const snacks = ['#ffd447', '#ef4455', '#45c96b', '#ff8a3d', '#8c63ff', '#fffaf0', '#2fa9a4', '#ff5d8f', '#4b8dff'];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      T.box(g, 0.2, 0.28, 0.06, -24.94 + c * 0.29, 2.02 - r * 0.42, -10.38, snacks[r * 3 + c], { r: 0.04, cast: false });
    }
    T.box(g, 1.0, 0.05, 0.1, -24.68, 1.82 - r * 0.42, -10.42, '#33427f', { r: 0.02, cast: false });
  }
  T.box(g, 0.5, 0.3, 0.08, -24.68, 0.58, -10.43, '#17204a', { r: 0.04, cast: false });
  cols.push({ minX: -25.5, maxX: -23.55, minZ: -11.65, maxZ: -10.35 });

  // Crate table by the vending machine (with an egg on it).
  T.box(g, 1.0, 1.06, 0.82, -22.3, 0.53, -13.6, '#c98d52', { r: 0.06, receive: true });
  T.box(g, 1.08, 0.08, 0.9, -22.3, 1.1, -13.6, '#ffd447', { r: 0.04 });
  cols.push({ minX: -22.95, maxX: -21.65, minZ: -14.15, maxZ: -13.05 });

  // Water cooler.
  T.box(g, 0.8, 1.1, 0.8, -24.3, 0.55, 2.6, '#fffaf0', { r: 0.12, receive: true });
  T.cyl(g, 0.3, 0.3, 0.72, 14, -24.3, 1.5, 2.6, '#8fdcff');
  T.sphere(g, 0.3, -24.3, 1.86, 2.6, '#8fdcff', { cast: false });
  T.box(g, 0.18, 0.1, 0.18, -24.3, 0.84, 2.18, '#1db7b0', { r: 0.04 });
  cols.push({ minX: -24.8, maxX: -23.8, minZ: 2.1, maxZ: 3.1 });

  // ---------- Break area lounge ----------
  // A rug, a couch, a coffee table and a sign, between the break tables and the fridge.
  const lounge = BREAK_AREA.couch;
  T.plane(g, 5.2, 4.2, lounge.x, 0.027, lounge.z + 1.1, '#2c3b7c', { rx: -Math.PI / 2, receive: true });
  T.plane(g, 4.6, 3.6, lounge.x, 0.031, lounge.z + 1.1, '#33427f', { rx: -Math.PI / 2, receive: true });
  for (const gz of [lounge.z - 0.66, lounge.z + 2.86]) T.plane(g, 4.6, 0.12, lounge.x, 0.035, gz, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  for (const gx of [lounge.x - 2.24, lounge.x + 2.24]) T.plane(g, 0.12, 3.6, gx, 0.035, lounge.z + 1.1, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  const couchColor = '#2fb3aa';
  const cushion = '#bdeee8';
  const backZ = lounge.z - 0.85;
  T.box(g, lounge.w, 0.48, 1.7, lounge.x, 0.42, lounge.z, couchColor, { r: 0.18, receive: true });
  T.box(g, lounge.w, 1.0, 0.36, lounge.x, 1.0, backZ, couchColor, { r: 0.18, receive: true });
  for (const ax of [-1.48, 1.48]) T.box(g, 0.36, 0.9, 1.7, lounge.x + ax, 0.76, lounge.z, couchColor, { r: 0.16, receive: true });
  for (const dx of [-0.7, 0.7]) T.box(g, 1.2, 0.18, 1.25, lounge.x + dx, 0.76, lounge.z + 0.06, cushion, { r: 0.12, receive: true });
  T.box(g, 0.55, 0.48, 0.18, lounge.x - 1.0, 0.98, backZ + 0.33, '#ffd447', { r: 0.12, rz: 0.14 });
  T.box(g, 0.55, 0.48, 0.18, lounge.x + 1.0, 0.98, backZ + 0.33, '#fffaf0', { r: 0.12, rz: -0.14 });
  cols.push({ minX: lounge.x - 1.75, maxX: lounge.x + 1.75, minZ: backZ - 0.2, maxZ: lounge.z + 0.88 });
  // Low coffee table with a mug and a magazine.
  const tableZ = lounge.z + 1.45;
  T.box(g, 1.7, 0.1, 0.8, lounge.x, 0.54, tableZ, '#ffd447', { r: 0.08, receive: true });
  for (const [lx, lz] of [[-0.7, -0.28], [0.7, -0.28], [-0.7, 0.28], [0.7, 0.28]]) T.cyl(g, 0.06, 0.06, 0.5, 8, lounge.x + lx, 0.25, tableZ + lz, '#7b4a2a');
  T.cyl(g, 0.09, 0.08, 0.18, 10, lounge.x - 0.5, 0.68, tableZ + 0.05, '#fffaf0');
  T.box(g, 0.5, 0.06, 0.34, lounge.x + 0.35, 0.62, tableZ - 0.02, '#4b8dff', { r: 0.03, rz: -0.1 });
  cols.push({ minX: lounge.x - 0.95, maxX: lounge.x + 0.95, minZ: tableZ - 0.5, maxZ: tableZ + 0.5 });
  const breakAreaSign = T.card({ bg: '#1b2452', accent: '#ffd447', kicker: 'BREAK AREA', title: 'SIT. SIP. STARE.', sub: 'COUCH  ·  VENDING MACHINE  ·  WATER COOLER' }, 960, 260);
  T.box(g, 4.9, 1.35, 0.14, 5.32, 3.1, -14.0, '#19224f', { r: 0.08, cast: false, ry: Math.PI / 2 });
  T.sign(g, 4.6, 1.08, 5.24, 3.1, -14.0, breakAreaSign, { ry: -Math.PI / 2 });

  // Break tables and chairs.
  const breakTable = (tx, tz, color) => {
    T.cyl(g, 1.25, 1.25, 0.1, 24, tx, 0.92, tz, color, { receive: true });
    T.cyl(g, 0.12, 0.24, 0.86, 12, tx, 0.44, tz, '#3d3b57');
    T.cyl(g, 0.48, 0.54, 0.06, 16, tx, 0.04, tz, '#3d3b57', { cast: false });
    cols.push({ minX: tx - 1.05, maxX: tx + 1.05, minZ: tz - 1.05, maxZ: tz + 1.05 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const cx = tx + Math.cos(a) * 1.75;
      const cz = tz + Math.sin(a) * 1.75;
      T.box(g, 0.62, 0.1, 0.62, cx, 0.55, cz, '#fffaf0', { r: 0.14, ry: -a + Math.PI / 2, receive: true });
      T.box(g, 0.62, 0.62, 0.1, cx + Math.cos(a) * 0.28, 0.88, cz + Math.sin(a) * 0.28, ['#ff8a6b', '#2fa9a4', '#ffd447', '#4b8dff'][i], { r: 0.12, ry: -a + Math.PI / 2 });
      T.cyl(g, 0.05, 0.08, 0.5, 8, cx, 0.27, cz, '#3d3b57');
      cols.push({ minX: cx - 0.42, maxX: cx + 0.42, minZ: cz - 0.42, maxZ: cz + 0.42 });
    }
    // A mug and a plate on each table.
    T.cyl(g, 0.09, 0.08, 0.18, 10, tx - 0.38, 1.08, tz - 0.3, '#fffaf0');
    T.cyl(g, 0.3, 0.28, 0.04, 16, tx + 0.35, 0.99, tz + 0.32, '#fffaf0', { cast: false });
    T.box(g, 0.3, 0.09, 0.22, tx + 0.35, 1.06, tz + 0.32, '#ffb347', { r: 0.06, rz: 0.08 });
  };
  breakTable(-11.0, -8.0, '#ff9d6c');
  breakTable(-17.2, 1.0, '#2fb3aa');

  // Staff noticeboard on the left wall.
  T.box(g, 0.12, 2.7, 4.4, -26.9, 2.9, -7.5, '#c98d52', { r: 0.06, cast: false });
  const noticeTex = T.card({ bg: '#f2dfb8', accent: '#c98d52', kicker: 'STAFF NOTICES', title: 'DO NOT FEED THE AIs', sub: 'THEY GET CRUMBS IN THE KEYBOARDS', lines: ['Lost: one red stapler. Last seen: everywhere.', 'Found: one fridge. Please clean it. Or move.'] }, 700, 440);
  cols.push({ minX: -27.0, maxX: -26.7, minZ: -9.8, maxZ: -5.2 });
  T.sign(g, 4.0, 2.4, -26.82, 2.9, -7.5, noticeTex, { ry: Math.PI / 2 });
  const breakSign = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'BREAK ROOM', sub: 'TAKE A BREAK. TAKE TWO. TAKE THE WHOLE FRIDGE.' }, 960, 280);
  T.box(g, 6.2, 1.25, 0.16, -13.0, 4.35, -24.92, '#19224f', { r: 0.08, cast: false });
  T.sign(g, 5.9, 1.0, -13.0, 4.35, -24.82, breakSign);

  // ---------- Print room ----------
  // Big copier / printer.
  T.box(g, 3.6, 1.55, 1.85, 14.5, 0.775, -18.0, '#e9eef2', { r: 0.14, receive: true });
  T.box(g, 3.2, 0.34, 1.55, 14.5, 1.72, -18.1, '#f7f9fb', { r: 0.1, receive: true });
  T.box(g, 2.6, 0.08, 1.3, 14.5, 1.92, -18.2, '#c8d2dc', { r: 0.05, cast: false });
  T.box(g, 1.5, 0.06, 0.95, 14.5, 1.98, -17.6, '#fffaf0', { r: 0.04, cast: false, rx: 0.1 });
  T.box(g, 4.1, 0.42, 0.14, 14.5, 1.25, -17.03, '#2fa9a4', { r: 0.08, cast: false });
  T.box(g, 0.9, 0.5, 0.06, 13.1, 1.62, -17.0, T.basic('#8fe5ff'), { r: 0.05, cast: false });
  T.box(g, 0.55, 0.55, 1.1, 15.95, 0.72, -18.0, '#d3dae1', { r: 0.08, receive: true });
  T.box(g, 0.3, 0.26, 0.5, 16.5, 0.5, -17.9, '#fffaf0', { r: 0.04, cast: false });
  T.sphere(g, 0.06, 12.95, 1.9, -17.06, '#45c96b', { cast: false });
  T.sphere(g, 0.06, 13.2, 1.9, -17.06, '#ff5d8f', { cast: false });
  const copierSign = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'BIG COPIER', sub: 'IT COPIES. IT JAMS. IT DREAMS.' }, 720, 250);
  T.sign(g, 2.6, 0.9, 14.5, 1.28, -16.955, copierSign);
  cols.push({ minX: 12.5, maxX: 16.55, minZ: -19.15, maxZ: -16.85 });

  // Second printer.
  T.box(g, 2.1, 1.2, 1.45, 18.7, 0.6, -18.2, '#f7f7f2', { r: 0.1, receive: true });
  T.box(g, 2.0, 0.2, 1.3, 18.7, 1.28, -18.25, '#d9dfe5', { r: 0.06, receive: true });
  T.box(g, 1.3, 0.06, 0.85, 18.7, 1.41, -17.75, '#fffaf0', { r: 0.03, cast: false, rx: 0.08 });
  T.box(g, 0.7, 0.28, 0.05, 18.1, 0.78, -17.45, T.basic('#8fe5ff'), { r: 0.04, cast: false });
  T.sphere(g, 0.055, 19.35, 1.02, -17.45, '#45c96b', { cast: false });
  const printerSign = T.card({ bg: '#2fa9a4', accent: '#fffaf0', title: 'PRINTER 2', sub: 'SMALLER. STILL JAMMED.' }, 640, 240);
  T.sign(g, 2.0, 0.72, 18.7, 1.36, -17.46, printerSign);
  cols.push({ minX: 17.6, maxX: 19.8, minZ: -19.0, maxZ: -17.4 });

  // Fax cabinet with drawers and the fax phone on top.
  T.box(g, 1.15, 1.0, 0.86, 20.9, 0.5, -18.0, '#c98d52', { r: 0.08, receive: true });
  for (const dy of [0.22, 0.5, 0.78]) {
    T.box(g, 0.95, 0.22, 0.06, 20.9, dy, -17.55, '#e7b277', { r: 0.04, cast: false });
    T.box(g, 0.3, 0.05, 0.05, 20.9, dy, -17.5, '#33427f', { r: 0.02, cast: false });
  }
  const faxLabel = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'FAX', sub: 'YES, IT STILL EXISTS.' }, 420, 180);
  T.sign(g, 1.05, 0.45, 20.9, 0.56, -17.505, faxLabel);
  cols.push({ minX: 20.25, maxX: 21.55, minZ: -18.5, maxZ: -17.5 });
  // PHONE_SPOTS[3] and its fax machine are built in phones.js. A small paper tray sits beside it.
  T.box(g, 0.55, 0.12, 0.4, 21.75, 1.03, -18.0, '#fffaf0', { r: 0.03, cast: false });

  // Low cabinet with an egg, along the right wall.
  T.box(g, 1.6, 0.95, 0.82, 23.0, 0.475, -12.0, '#d9a566', { r: 0.08, receive: true });
  for (const dy of [0.26, 0.62]) {
    T.box(g, 1.35, 0.26, 0.06, 23.0, dy, -11.56, '#f0c58c', { r: 0.04, cast: false });
    T.box(g, 0.3, 0.05, 0.05, 23.0, dy, -11.51, '#33427f', { r: 0.02, cast: false });
  }
  T.box(g, 0.5, 0.07, 0.36, 22.6, 0.99, -12.0, '#fffaf0', { r: 0.03, rz: 0.08, cast: false });
  cols.push({ minX: 22.15, maxX: 23.85, minZ: -12.5, maxZ: -11.55 });

  // Paper shelves along the right wall.
  T.box(g, 1.5, 2.35, 6.6, 25.35, 1.175, -5.2, '#b9c5d1', { r: 0.08, receive: true });
  for (const sy of [0.5, 1.2, 1.9]) {
    T.box(g, 1.3, 0.08, 6.2, 25.28, sy, -5.2, '#eef2f5', { r: 0.03, cast: false });
    for (let i = 0; i < 7; i++) {
      T.box(g, 0.85, 0.22, 0.66, 25.2, sy + 0.16, -8.0 + i * 0.9, ['#fffaf0', '#ffd447', '#ffb6c9', '#8fe5ff'][(i + Math.round(sy * 2)) % 4], { r: 0.04, cast: false });
    }
  }
  cols.push({ minX: 24.5, maxX: 26.2, minZ: -8.6, maxZ: -1.8 });

  // Worktable in the print room.
  T.box(g, 3.7, 0.1, 1.45, 12.5, 0.88, -8.0, '#ffd447', { r: 0.08, receive: true });
  for (const [lx, lz] of [[-1.55, -0.55], [1.55, -0.55], [-1.55, 0.55], [1.55, 0.55]]) {
    T.cyl(g, 0.07, 0.07, 0.84, 8, 12.5 + lx, 0.42, -8.0 + lz, '#3d3b57');
  }
  cols.push({ minX: 10.5, maxX: 14.5, minZ: -8.9, maxZ: -7.1 });
  for (const [sx, sy, col, rz] of [[11.3, 0.97, '#fffaf0', 0.05], [11.35, 1.05, '#fffaf0', -0.06], [12.2, 0.97, '#ffd6e2', 0.12], [13.4, 0.98, '#fffaf0', -0.04], [13.5, 1.06, '#d6f4ff', 0.07]]) {
    T.box(g, 0.85, 0.07, 0.6, sx, sy, -8.05 + (sx - 12.5) * 0.12, col, { r: 0.03, cast: false, rz });
  }
  T.box(g, 0.24, 0.18, 0.32, 12.7, 1.04, -7.65, '#ef4455', { r: 0.06, cast: false });
  T.cyl(g, 0.1, 0.08, 0.27, 10, 12.05, 1.08, -8.35, '#2fa9a4');

  // Print room signs.
  const printWallSign = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'PRINT ROOM', sub: 'PRINT. SHRED. FORGET. REPEAT.' }, 900, 280);
  T.box(g, 7.0, 1.3, 0.16, 15.8, 4.35, -24.92, '#19224f', { r: 0.08, cast: false });
  T.sign(g, 6.7, 1.05, 15.8, 4.35, -24.82, printWallSign);
  const posterPrint = T.card({ bg: '#ffd447', accent: '#ff5d8f', title: 'THINK BEFORE', sub: 'YOU PRINT.', lines: ['Then print anyway.', 'It is 40 pages.'] }, 620, 440);
  T.sign(g, 2.9, 2.05, 26.92, 3.0, -21.0, posterPrint, { ry: -Math.PI / 2 });
  const noticePrint = T.card({ bg: '#fffaf0', accent: '#2fa9a4', kicker: 'NOTICE', title: 'THE PRINTER IS NOT BROKEN', sub: 'IT IS JUST ON A BREAK.', lines: ['Please do not make eye contact.', 'Please do not feed it paper.'] }, 620, 440);
  T.sign(g, 2.7, 1.95, 5.66, 2.45, -20.0, noticePrint, { ry: Math.PI / 2 });
  // Tannoy horn on the print room wall.
  T.box(g, 0.34, 0.5, 0.32, 26.9, 4.9, -14.0, '#d7d2c8', { r: 0.06, cast: false });
  T.cyl(g, 0.24, 0.11, 0.4, 12, 26.62, 4.9, -14.0, '#8f96a8', { rx: 0, rz: Math.PI / 2, cast: false });

  // ---------- Empty cubicles in the front hall ----------
  const cubicle = (cx, cz, index) => {
    const colors = [['#ff8a6b', '#ffd0bb'], ['#2fa9a4', '#bdeee8'], ['#4b8dff', '#cfe0ff'], ['#ffd447', '#fff0bf']];
    const [color, light] = colors[index % colors.length];
    const halfW = 1.95;
    const halfD = 1.8;
    // Back partition and two side partitions (low, so the player can see over them).
    T.box(g, halfW * 2, 1.3, 0.12, cx, 0.65, cz - halfD, color, { r: 0.05, receive: true });
    T.box(g, 0.12, 1.3, halfD * 1.2, cx - halfW, 0.65, cz - halfD + (halfD * 1.2) / 2, color, { r: 0.05, receive: true });
    T.box(g, 0.12, 1.3, halfD * 1.2, cx + halfW, 0.65, cz - halfD + (halfD * 1.2) / 2, color, { r: 0.05, receive: true });
    T.box(g, halfW * 2 + 0.12, 0.1, 0.2, cx, 1.34, cz - halfD, light, { r: 0.04, cast: false });
    T.box(g, 0.2, 0.1, halfD * 1.2 + 0.08, cx - halfW, 1.34, cz - halfD + (halfD * 1.2) / 2, light, { r: 0.04, cast: false });
    T.box(g, 0.2, 0.1, halfD * 1.2 + 0.08, cx + halfW, 1.34, cz - halfD + (halfD * 1.2) / 2, light, { r: 0.04, cast: false });
    // Desk, monitor, keyboard and a lonely mug.
    T.box(g, 2.8, 0.1, 1.05, cx, 0.9, cz + 0.85, '#fbf5ea', { r: 0.06, receive: true });
    T.box(g, 2.9, 0.5, 0.12, cx, 0.68, cz + 1.3, '#c98d52', { r: 0.04, receive: true });
    T.box(g, 1.15, 0.72, 0.1, cx, 1.45, cz + 0.55, '#2a2e4a', { r: 0.07 });
    T.box(g, 0.98, 0.56, 0.04, cx, 1.45, cz + 0.61, T.basic(index % 2 ? '#8fe5ff' : '#ffe6a6'), { r: 0.03, cast: false });
    T.box(g, 0.18, 0.34, 0.18, cx, 1.16, cz + 0.55, '#2a2e4a', { r: 0.05 });
    T.box(g, 0.9, 0.06, 0.32, cx, 0.99, cz + 1.05, '#fffaf0', { r: 0.04 });
    T.cyl(g, 0.1, 0.09, 0.2, 10, cx + 1.05, 1.05, cz + 1.0, color);
    for (const dx of [-0.34, 0.34]) T.cyl(g, 0.06, 0.06, 0.15, 8, cx + dx, 1.04, cz + 1.05, '#33427f');
    cols.push({ minX: cx - halfW - 0.08, maxX: cx - halfW + 0.1, minZ: cz - halfD, maxZ: cz + 0.25 });
    cols.push({ minX: cx + halfW - 0.1, maxX: cx + halfW + 0.08, minZ: cz - halfD, maxZ: cz + 0.25 });
    cols.push({ minX: cx - halfW, maxX: cx + halfW, minZ: cz - halfD - 0.08, maxZ: cz - halfD + 0.1 });
    cols.push({ minX: cx - 1.5, maxX: cx + 1.5, minZ: cz + 0.28, maxZ: cz + 1.42 });
  };
  cubicle(8.8, 2.6, 0);
  cubicle(14.8, 2.6, 1);
  cubicle(8.8, 8.6, 2);
  cubicle(14.8, 8.6, 3);

  // A few plants in the front hall and by the break room.
  T.plant(g, -25.2, 18.0, 0.95);
  cols.push({ minX: -25.9, maxX: -24.5, minZ: 17.35, maxZ: 18.65 });
  T.plant(g, 6.4, 16.6, 0.8);
  cols.push({ minX: 5.8, maxX: 7.0, minZ: 16.0, maxZ: 17.2 });

  // Lift lobby rug on this floor.
  T.plane(g, 5.2, 5.8, 22.6, 0.035, 19.0, '#2c3b7c', { rx: -Math.PI / 2, receive: true });
  T.plane(g, 4.6, 0.14, 22.6, 0.04, 21.7, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 4.6, 0.14, 22.6, 0.04, 16.3, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 0.14, 5.4, 20.3, 0.04, 19.0, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  T.plane(g, 0.14, 5.4, 24.9, 0.04, 19.0, T.basic('#ffd447'), { rx: -Math.PI / 2 });

  // Warm ceiling lights.
  T.point(g, -15.0, 5.05, -15.0, 16, '#ffe2b8', 24);
  T.point(g, -13.0, 5.05, 3.0, 15, '#ffe2b8', 24);
  T.point(g, 15.0, 5.05, -14.0, 16, '#e8f4ff', 24);
  T.point(g, 12.0, 5.05, 2.0, 14, '#fff0d2', 24);
  T.point(g, 22.0, 5.05, 18.0, 16, '#ffe2b8', 24);
}

// ===================== The lift cabin =====================
function createLift(scene, sfx, api) {
  const gold = '#ffd447';
  const metal = '#c7d2db';
  const frame = '#29346f';

  const car = new THREE.Group();
  car.name = 'lift-car';
  car.position.set(LIFT.x, FLOOR_BASE[0], LIFT.centerZ);
  scene.add(car);

  const liftMats = new Map();
  const liftMat = (color) => {
    if (!liftMats.has(color)) liftMats.set(color, new THREE.MeshLambertMaterial({ color }));
    return liftMats.get(color);
  };
  const add = (w, h, d, x, y, z, color, r = 0.05, cast = true) => {
    const geo = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.45));
    const m = new THREE.Mesh(geo, liftMat(color));
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    car.add(m);
    return m;
  };

  // Car floor and walls.
  add(3.0, 0.08, 2.86, 0, 0.02, 0, '#d9c9a8', 0.03, false);
  add(3.0, 0.04, 2.86, 0, 0.065, 0, '#b9a37e', 0.02, false);
  add(3.1, 2.75, 0.14, 0, 1.4, 1.43, metal, 0.05);
  add(0.14, 2.75, 2.86, -1.53, 1.4, 0, metal, 0.05);
  add(0.14, 2.75, 2.86, 1.53, 1.4, 0, metal, 0.05);
  add(3.1, 0.14, 2.86, 0, 2.8, 0, '#2b2f4c', 0.04, false);
  // Solid front header and door jambs keep the shaft sealed while the car travels.
  add(3.1, 0.5, 0.14, 0, 2.66, -1.41, metal, 0.04);
  add(0.18, 2.5, 0.12, -1.39, 1.25, -1.42, frame, 0.03);
  add(0.18, 2.5, 0.12, 1.39, 1.25, -1.42, frame, 0.03);
  // Back mirror strip and gold handrail.
  add(2.1, 1.5, 0.05, 0, 1.62, 1.35, '#bfe7f7', 0.03, false);
  add(2.4, 0.08, 0.08, 0, 1.12, 1.3, gold, 0.04, false);
  for (const sx of [-1.0, 1.0]) add(0.08, 0.5, 0.08, sx, 1.34, 1.33, gold, 0.03, false);
  // Ceiling light.
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4, toneMapped: false });
  const ceilingLamp = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.8), lightMat);
  ceilingLamp.rotation.x = Math.PI / 2;
  ceilingLamp.position.set(0, 2.72, 0);
  car.add(ceilingLamp);
  const carLight = new THREE.PointLight(0xffe8c2, 14, 8, 1.6);
  carLight.position.set(0, 2.45, 0);
  car.add(carLight);

  // Outer door frame and digital indicator (part of the moving car).
  add(0.24, 3.05, 0.34, -1.63, 1.52, -1.43, frame, 0.05);
  add(0.24, 3.05, 0.34, 1.63, 1.52, -1.43, frame, 0.05);
  add(3.5, 0.3, 0.34, 0, 3.02, -1.43, frame, 0.05);
  add(0.07, 2.8, 0.36, -1.45, 1.48, -1.44, gold, 0.03, false);
  add(0.07, 2.8, 0.36, 1.45, 1.48, -1.44, gold, 0.03, false);

  // Indicator display: 3 small lamps above the door plus a canvas readout.
  const indCanvas = document.createElement('canvas');
  indCanvas.width = 256;
  indCanvas.height = 112;
  const indCtx = indCanvas.getContext('2d');
  const indTex = new THREE.CanvasTexture(indCanvas);
  indTex.colorSpace = THREE.SRGBColorSpace;
  function drawIndicator(text, arrow = '') {
    indCtx.fillStyle = '#121a36';
    indCtx.fillRect(0, 0, 256, 112);
    indCtx.strokeStyle = '#ffd447';
    indCtx.lineWidth = 8;
    indCtx.strokeRect(4, 4, 248, 104);
    indCtx.fillStyle = '#ffd447';
    indCtx.textAlign = 'center';
    indCtx.textBaseline = 'middle';
    indCtx.font = '900 62px "Trebuchet MS", Verdana, sans-serif';
    indCtx.fillText(`${arrow}${text}`, 128, 60);
    indTex.needsUpdate = true;
  }
  drawIndicator('1');
  const indMat = new THREE.MeshBasicMaterial({ map: indTex, toneMapped: false });
  const ind = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.52), indMat);
  ind.position.set(0, 2.86, -1.615);
  ind.rotation.y = Math.PI;
  car.add(ind);

  // Sliding doors. Local z = -1.5, in front of the floor plate.
  const doorMatL = new THREE.MeshLambertMaterial({ color: '#6c7b95' });
  const doorMatR = new THREE.MeshLambertMaterial({ color: '#6c7b95' });
  const doorGeo = new RoundedBoxGeometry(1.34, 2.45, 0.08, 2, 0.05);
  const doorL = new THREE.Mesh(doorGeo, doorMatL);
  const doorR = new THREE.Mesh(doorGeo, doorMatR);
  doorL.castShadow = true; doorR.castShadow = true;
  doorL.userData.noBatch = true; doorR.userData.noBatch = true;
  doorL.position.set(-0.7, 1.27, -1.5);
  doorR.position.set(0.7, 1.27, -1.5);
  car.add(doorL, doorR);
  // Gold edge strips on the door seam.
  for (const [mesh, side] of [[doorL, -1], [doorR, 1]]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.3, 0.09), new THREE.MeshLambertMaterial({ color: gold }));
    strip.position.set(side * 0.62, 0, 0);
    mesh.add(strip);
  }

  // The car body never moves inside the cabin, so merge its repeated metal and gold parts.
  batchStatic(car);

  const floorPos = () => FLOOR_BASE[lift.currentFloor];
  // The lift rides the three office floors in a loop and treats the basement as a spur:
  // from the basement the next stop is Operations. The floor panel can pick any floor.
  const nextFloor = () => (lift.currentFloor === BASEMENT_FLOOR ? 0 : (lift.currentFloor + 1) % 3);
  const inside = (px, pz) => Math.abs(px - LIFT.x) < 1.42 && pz > LIFT.doorZ + 0.1 && pz < LIFT.centerZ + 1.45;
  const atDoor = (px, pz) => Math.abs(px - LIFT.x) < 2.0 && pz > 20.1 && pz <= LIFT.doorZ + 0.15;

  const lift = {
    currentFloor: 0,
    targetFloor: 0,
    phase: 'idle', // idle | opening | closing | moving
    wantOpen: false,
    doorT: 0,
    carY: FLOOR_BASE[0],
    moveT: 0,
    moveDur: 1,
    fromY: 0,
    toY: 0,
    playerInside: false,
    riding: false,
    get moving() { return this.phase === 'moving' || this.phase === 'closing'; },
    get doorsOpen() { return this.wantOpen && this.doorT > 0.82; },

    snapshot() {
      return {
        currentFloor: this.currentFloor,
        targetFloor: this.targetFloor,
        phase: this.phase,
        moving: this.moving,
        doorsOpen: this.doorsOpen,
        doorT: Number(this.doorT.toFixed(3)),
        doorOpen: this.wantOpen,
        carY: Number(this.carY.toFixed(3)),
        riding: this.riding,
        nextFloor: nextFloor(),
        nextFloorName: FLOOR_NAMES[nextFloor()]
      };
    },

    openDoors() {
      if (this.phase === 'moving') return false;
      if (this.phase === 'closing') this.phase = 'opening';
      this.wantOpen = true;
      sfx?.play('liftDing', { x: LIFT.x, y: floorPos() + 2.0, z: LIFT.centerZ });
      return true;
    },

    closeDoors() {
      if (this.phase === 'moving') return false;
      if (this.phase === 'closing') return true;
      this.wantOpen = false;
      this.targetFloor = this.currentFloor;
      this.riding = false;
      this.playerInside = false;
      this.phase = this.doorT > 0 ? 'closing' : 'idle';
      if (this.phase === 'closing') startClosing();
      return true;
    },

    callTo(level) {
      return this.goTo(level, { playerInside: false });
    },

    goTo(level, opts = {}) {
      const target = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
      if (this.phase === 'moving' || this.phase === 'closing') return false;
      this.playerInside = Boolean(opts.playerInside);
      if (target === this.currentFloor) {
        this.targetFloor = target;
        this.riding = false;
        this.openDoors();
        return true;
      }
      this.targetFloor = target;
      this.wantOpen = false;
      this.riding = this.playerInside;
      this.phase = this.doorT > 0.01 ? 'closing' : 'moving';
      sfx?.play('liftDoor', { x: LIFT.x, y: floorPos() + 1.0, z: LIFT.doorZ });
      if (this.phase === 'moving') startMoving();
      return true;
    },

    nextFloor() {
      return this.goTo(nextFloor(), { playerInside: true });
    },

    isInside(px, pz) {
      return inside(px, pz);
    },

    panel() {
      return {
        floors: FLOOR_NAMES.map((name, level) => ({ level, short: FLOOR_SHORT[level], name })),
        currentFloor: this.currentFloor,
        targetFloor: this.targetFloor,
        phase: this.phase
      };
    },

    tryInteract(px, pz) {
      if (this.phase === 'moving' || this.phase === 'closing') return false;
      const inCar = inside(px, pz);
      const byDoor = atDoor(px, pz);
      if (!inCar && !byDoor) return false;
      if (!this.wantOpen || this.doorT < 0.82) {
        this.openDoors();
        return true;
      }
      if (inCar) {
        return this.goTo(nextFloor(), { playerInside: true });
      }
      return false;
    },

    getPrompt(px, pz) {
      if (this.phase === 'moving' || this.phase === 'closing') return null;
      const inCar = inside(px, pz);
      const byDoor = atDoor(px, pz);
      if (!inCar && !byDoor) return null;
      if (!this.wantOpen || this.doorT < 0.82) return 'Open the lift doors';
      if (inCar) return `Take the lift to ${FLOOR_NAMES[nextFloor()]}`;
      return null;
    },

    blocksAt(px, pz) {
      const closed = this.phase === 'moving' || this.phase === 'closing' || (!this.wantOpen && this.doorT < 0.55) || (this.wantOpen && this.doorT < 0.55);
      return closed && Math.abs(px - LIFT.x) < 1.36 && pz > LIFT.doorZ - 0.5 && pz < LIFT.doorZ + 0.45;
    },

    /** Force the car to a floor with no animation. Used by tests and on first boot. */
    snapTo(level) {
      const target = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
      this.currentFloor = target;
      this.targetFloor = target;
      this.phase = 'idle';
      this.wantOpen = true;
      this.doorT = 1;
      this.carY = FLOOR_BASE[target];
      this.riding = false;
      this.playerInside = false;
      drawIndicator(FLOOR_SHORT[target]);
      updateCar();
    }
  };

  function updateCar() {
    car.position.y = lift.carY;
    const smooth = lift.doorT * lift.doorT * (3 - 2 * lift.doorT);
    const dx = 0.65 + (1.9 - 0.65) * smooth;
    doorL.position.x = -dx;
    doorR.position.x = dx;
  }

  function startClosing() {
    sfx?.play('liftDoor', { x: LIFT.x, y: floorPos() + 1.0, z: LIFT.doorZ });
  }

  function startMoving() {
    if (lift.targetFloor === lift.currentFloor) {
      lift.phase = 'idle';
      lift.riding = false;
      return;
    }
    lift.phase = 'moving';
    lift.moveT = 0;
    lift.moveDur = 1.15 * Math.max(1, Math.abs(lift.targetFloor - lift.currentFloor));
    lift.fromY = lift.carY;
    lift.toY = FLOOR_BASE[lift.targetFloor];
    drawIndicator(FLOOR_SHORT[lift.targetFloor], lift.targetFloor > lift.currentFloor ? '↑ ' : '↓ ');
    sfx?.play('liftMove', {
      x: LIFT.x, y: lift.carY + 1.0, z: LIFT.centerZ,
      direction: lift.targetFloor > lift.currentFloor ? 'up' : 'down',
      duration: lift.moveDur
    });
  }

  function arrive() {
    lift.currentFloor = lift.targetFloor;
    lift.carY = FLOOR_BASE[lift.currentFloor];
    lift.phase = 'opening';
    lift.wantOpen = true;
    lift.riding = false;
    drawIndicator(FLOOR_SHORT[lift.currentFloor]);
    const rider = lift.playerInside;
    lift.playerInside = false;
    sfx?.play('liftDing', { x: LIFT.x, y: lift.carY + 2.0, z: LIFT.centerZ });
    updateCar();
    api.onFloorChange?.(lift.currentFloor, { playerInside: rider });
  }

  lift.snapTo(0);

  // The lift owns its animation: doors, travel between floors, the car lamp and arrival.
  lift.tick = (dt, time = 0) => {
    if (lift.phase === 'idle') {
      if (lift.wantOpen) lift.doorT = Math.min(1, lift.doorT + dt * 2.9);
      else lift.doorT = Math.max(0, lift.doorT - dt * 2.9);
      if (!lift.wantOpen && lift.doorT <= 0 && lift.targetFloor !== lift.currentFloor) startMoving();
    } else if (lift.phase === 'opening') {
      lift.doorT = Math.min(1, lift.doorT + dt * 2.9);
      if (lift.doorT >= 1) lift.phase = 'idle';
    } else if (lift.phase === 'closing') {
      lift.doorT = Math.max(0, lift.doorT - dt * 2.9);
      if (lift.doorT <= 0) {
        if (lift.targetFloor !== lift.currentFloor) startMoving();
        else {
          lift.phase = 'idle';
          lift.riding = false;
        }
      }
    } else if (lift.phase === 'moving') {
      lift.moveT = Math.min(1, lift.moveT + dt / lift.moveDur);
      const t = lift.moveT;
      const e = t * t * (3 - 2 * t);
      lift.carY = lift.fromY + (lift.toY - lift.fromY) * e;
      if (t >= 1) arrive();
    }
    updateCar();
    // The lift lamp breathes gently so the cabin feels alive while idle.
    carLight.intensity = 14 + Math.sin(time * 1.7) * 0.8;
  };
  return lift;
}

// ===================== Meeting room and armory =====================
// Two extra rooms that never take a project slot: a meeting room on the Lobby floor
// and an armory on the Break Room floor.
export const MEETING_ROOM = { floor: 1, cx: -16.8, cz: 18.7, halfW: 7.6, halfD: 4.5 };
export const ARMORY_ROOM = { floor: 2, cx: 13.6, cz: 17.0, halfW: 5.2, halfD: 3.6 };

export const MEETING_BUTTONS = [
  { key: 'progress', label: 'Progress', color: '#2fa95f', text: '#ffffff' },
  { key: 'blockers', label: 'Blockers', color: '#ef4455', text: '#ffffff' },
  { key: 'code-review', label: 'Code review', color: '#4b8dff', text: '#ffffff' },
  { key: 'challenge', label: 'Challenge', color: '#8c63ff', text: '#ffffff' },
  { key: 'praise', label: 'Praise', color: '#ffd447', text: '#24306b' }
];

function makeGlassMat() {
  return new THREE.MeshLambertMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
}

function drawMeetingScreenInto(ctx, w, h, info) {
  ctx.fillStyle = '#17172e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd447';
  ctx.fillRect(0, 0, w, 14);
  ctx.fillRect(0, h - 14, w, 14);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 5;
  ctx.strokeRect(14, 24, w - 28, h - 48);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd447';
  ctx.font = '900 30px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('MEETING ROOM  ·  MESSAGE BOARD', 44, 62);
  const name = info.targetName ? `TO: ${info.targetName}` : 'TO: NO WORKER SELECTED';
  ctx.fillStyle = '#fffaf0';
  const size = fitText(ctx, name, w - 92, 60, 900);
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(name, 44, 132);
  const line = info.targetName
    ? `${info.targetJob || 'AI Worker'}${info.lastMessage ? `  ·  LAST SENT: "${info.lastMessage}"` : ''}`
    : 'OPEN A DESK OR POKE A WORKER TO PICK THE TARGET';
  ctx.fillStyle = '#ffe8b0';
  const lineSize = fitText(ctx, line, w - 92, 32, 800);
  ctx.font = `800 ${lineSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(line, 44, 196);
  const pillW = 178;
  const gap = 14;
  const total = MEETING_BUTTONS.length * pillW + (MEETING_BUTTONS.length - 1) * gap;
  let px = (w - total) / 2;
  for (const b of MEETING_BUTTONS) {
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.roundRect(px, 246, pillW, 78, 20);
    ctx.fill();
    ctx.strokeStyle = '#1f2340';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = b.text;
    ctx.textAlign = 'center';
    const label = b.label.toUpperCase();
    const ps = fitText(ctx, label, pillW - 26, 30, 900);
    ctx.font = `900 ${ps}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText(label, px + pillW / 2, 246 + 42);
    px += pillW + gap;
  }
}

function buildGlassSideWalls(g, T, cols, room, kick, frame) {
  const { cx, cz, halfW, halfD } = room;
  const backZ = cz - halfD;
  const frontZ = cz + halfD;
  const leftX = cx - halfW;
  const rightX = cx + halfW;
  const partH = 1.16;
  const wallH = 3.0;
  const glass = makeGlassMat();
  for (const sx of [-1, 1]) {
    const wx = cx + sx * (halfW - 0.08);
    T.box(g, 0.16, partH, halfD * 2 - 0.16, wx, partH / 2, cz, kick, { r: 0.04, cast: true, receive: true });
    T.box(g, 0.23, 0.1, halfD * 2 - 0.12, wx, partH + 0.03, cz, frame, { r: 0.04, cast: false });
    const pane = T.box(g, 0.05, wallH - partH - 0.08, halfD * 2 - 0.3, wx, partH + (wallH - partH) / 2, cz, glass, { r: 0.02, cast: false, receive: false });
    pane.name = 'glass-wall';
    pane.renderOrder = 2;
    T.box(g, 0.22, 0.12, halfD * 2 - 0.02, wx, wallH + 0.06, cz, frame, { r: 0.04, cast: false });
    T.box(g, 0.1, wallH - partH - 0.08, 0.14, wx, partH + (wallH - partH) / 2, cz, frame, { r: 0.03, cast: false });
  }
  cols.push({ minX: leftX, maxX: rightX, minZ: backZ - 0.14, maxZ: backZ + 0.04 });
  cols.push({ minX: leftX, maxX: leftX + 0.2, minZ: backZ, maxZ: frontZ });
  cols.push({ minX: rightX - 0.2, maxX: rightX, minZ: backZ, maxZ: frontZ });
  for (const sx of [-1, 1]) {
    for (const z of [backZ, frontZ]) {
      const px = cx + sx * (halfW - 0.1);
      T.cyl(g, 0.15, 0.17, wallH + 0.34, 10, px, (wallH + 0.34) / 2, z, frame);
      T.sphere(g, 0.23, px, wallH + 0.5, z, '#ffd447');
    }
  }
}

function buildRoomShell(g, T, cols, room, { wallColor, kick, frame, floorMain, floorLight, signW, signCard }) {
  const { cx, cz, halfW, halfD } = room;
  const backZ = cz - halfD;
  const frontZ = cz + halfD;
  T.plane(g, halfW * 2 - 0.3, halfD * 2 - 0.3, cx, 0.028, cz, T.lam(floorMain), { rx: -Math.PI / 2, receive: true });
  T.plane(g, halfW * 2 - 1.1, halfD * 2 - 1.1, cx, 0.034, cz, T.lam(floorLight), { rx: -Math.PI / 2, receive: true });
  // Solid back wall with a gold cap, matching the project rooms.
  T.box(g, halfW * 2, 3.0, 0.16, cx, 1.5, backZ, wallColor, { r: 0.04, cast: false, receive: true });
  T.box(g, halfW * 2 + 0.1, 0.14, 0.24, cx, 3.06, backZ, '#ffd447', { r: 0.04, cast: false });
  T.box(g, halfW * 2, 0.12, 0.2, cx, 0.06, backZ, frame, { r: 0.03, cast: false });
  buildGlassSideWalls(g, T, cols, room, kick, frame);
  // Overhead sign on two posts over the open front.
  const postX = Math.min(signW / 2 + 0.12, halfW - 0.2);
  for (const dir of [-1, 1]) {
    T.cyl(g, 0.13, 0.15, 4.1, 10, cx + dir * postX, 2.05, frontZ, frame);
    T.cyl(g, 0.27, 0.3, 0.16, 12, cx + dir * postX, 0.08, frontZ, frame);
    T.sphere(g, 0.25, cx + dir * postX, 4.22, frontZ, '#ffd447');
  }
  T.box(g, signW + 0.1, 1.14, 0.16, cx, 3.5, frontZ, '#1b2452', { r: 0.1, cast: true });
  T.sign(g, signW - 0.16, 0.94, cx, 3.5, frontZ + 0.086, T.card(signCard, 1024, 280));
}

function buildMeetingRoom(g, T, cols, baseY) {
  const room = MEETING_ROOM;
  const { cx, cz, halfW, halfD } = room;
  const backZ = cz - halfD;
  buildRoomShell(g, T, cols, room, {
    wallColor: '#24306b', kick: '#2fa9a4', frame: '#0b6e72', floorMain: '#2fa9a4', floorLight: '#c8f4ef',
    signW: 5.8,
    signCard: { bg: '#1b2452', accent: '#ffd447', kicker: 'AI SLAVES INC.', title: 'MEETING ROOM', sub: 'SAY IT IN A CHAT. NOT OUT LOUD.' }
  });

  // Live screen on the back wall: target worker, last message and the five buttons.
  const screenW = 5.6;
  const screenH = 2.02;
  const screenY = 1.84;
  T.box(g, screenW + 0.28, screenH + 0.24, 0.12, cx, screenY, backZ + 0.06, '#17172e', { r: 0.08, cast: false });
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 368;
  const screenCtx = screenCanvas.getContext('2d');
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;
  const screenInfo = { targetName: '', targetJob: '', lastMessage: '', lastWorker: '' };
  drawMeetingScreenInto(screenCtx, screenCanvas.width, screenCanvas.height, screenInfo);
  screenTex.needsUpdate = true;
  // The frame box ends at backZ + 0.12, so the screen sits a little in front of it to avoid z-fighting.
  const screenMesh = T.plane(g, screenW, screenH, cx, screenY, backZ + 0.14, new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  screenMesh.name = 'meeting-screen';

  // Big conference table.
  const tableZ = backZ + 3.35;
  const tableW = 5.2;
  const tableD = 2.2;
  T.box(g, tableW, 0.14, tableD, cx, 0.9, tableZ, '#24306b', { r: 0.14, receive: true });
  T.box(g, tableW + 0.12, 0.06, tableD + 0.12, cx, 0.8, tableZ, '#ffd447', { r: 0.08, cast: false });
  for (const [lx, lz] of [[-2.2, -0.72], [2.2, -0.72], [-2.2, 0.72], [2.2, 0.72]]) {
    T.cyl(g, 0.09, 0.11, 0.78, 10, cx + lx, 0.4, tableZ + lz, '#1b2452');
  }
  // A paper pad, a mug and a tiny plant on the table.
  T.box(g, 0.5, 0.05, 0.66, cx - 0.4, 0.995, tableZ - 0.25, '#fffaf0', { r: 0.03, cast: false, ry: 0.18 });
  T.box(g, 0.4, 0.04, 0.54, cx - 0.4, 1.04, tableZ - 0.25, '#4b8dff', { r: 0.03, cast: false, ry: 0.12 });
  T.cyl(g, 0.1, 0.09, 0.2, 10, cx + 0.5, 1.07, tableZ - 0.35, '#fffaf0');
  T.cyl(g, 0.12, 0.15, 0.22, 10, cx + 1.6, 1.07, tableZ - 0.65, '#e07a45');
  T.sphere(g, 0.16, cx + 1.6, 1.28, tableZ - 0.65, '#2fb35f', { cast: false });

  // Button console along the front edge of the table, tilted toward the player.
  const conZ = tableZ + tableD / 2 + 0.05;
  T.box(g, 4.4, 0.16, 0.56, cx, 0.98, conZ, '#1b2452', { r: 0.08, receive: true });
  T.box(g, 4.52, 0.05, 0.62, cx, 0.89, conZ, '#ffd447', { r: 0.05, cast: false });
  cols.push({ minX: cx - tableW / 2, maxX: cx + tableW / 2, minZ: tableZ - tableD / 2 - 0.06, maxZ: conZ + 0.32 });

  const meetingButtons = [];
  const pressables = [];
  MEETING_BUTTONS.forEach((btn, i) => {
    const bx = cx + (i - 2) * 0.78;
    const bz = conZ + 0.04;
    const group = new THREE.Group();
    group.name = `meeting-button-${btn.key}`;
    group.userData.noBatch = true;
    group.position.set(bx, 1.07, bz);
    group.rotation.x = 0.55;
    g.add(group);
    T.box(group, 0.66, 0.13, 0.44, 0, 0, 0, btn.color, { r: 0.07, cast: true, receive: true });
    const labelTex = makeTexture(512, 212, (ctx, w, h) => {
      ctx.fillStyle = btn.color;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1f2340';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.roundRect(7, 7, w - 14, h - 14, 26);
      ctx.stroke();
      ctx.fillStyle = btn.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const size = fitText(ctx, btn.label.toUpperCase(), w - 64, 78, 900);
      ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
      ctx.fillText(btn.label.toUpperCase(), w / 2, h / 2 + 4);
    });
    T.plane(group, 0.58, 0.24, 0, 0.088, 0.03, new THREE.MeshBasicMaterial({ map: labelTex, toneMapped: false }), { rx: -Math.PI / 2 });
    // A chunky dark base under each key, so it reads as a button on the console.
    T.box(g, 0.74, 0.06, 0.5, bx, 1.0, bz - 0.01, '#10173a', { r: 0.05, cast: false });
    const point = new THREE.Vector3(bx, baseY + 1.15, bz + 0.05);
    const entry = { key: btn.key, label: btn.label, color: btn.color, point, group, baseY: 1.07, pressT: 0 };
    meetingButtons.push(entry);
    pressables.push(entry);
  });

  // Chairs on the far side and at both ends.
  const chair = (x, z, ry, color) => {
    const c = new THREE.Group();
    c.position.set(x, 0, z);
    c.rotation.y = ry;
    g.add(c);
    T.box(c, 0.66, 0.11, 0.62, 0, 0.56, 0, color, { r: 0.14, receive: true });
    T.box(c, 0.66, 0.68, 0.11, 0, 0.92, -0.28, color, { r: 0.12, receive: true });
    T.box(c, 0.68, 0.08, 0.13, 0, 1.26, -0.28, '#ffd447', { r: 0.04, cast: false });
    T.cyl(c, 0.055, 0.08, 0.5, 8, 0, 0.28, 0, '#3d3b57');
    T.cyl(c, 0.26, 0.3, 0.05, 12, 0, 0.03, 0, '#3d3b57', { cast: false });
  };
  chair(cx - 1.7, tableZ - 1.5, 0, '#ff8a6b');
  chair(cx, tableZ - 1.5, 0, '#2fa9a4');
  chair(cx + 1.7, tableZ - 1.5, 0, '#ffd447');
  chair(cx - tableW / 2 - 0.62, tableZ, Math.PI / 2, '#4b8dff');
  chair(cx + tableW / 2 + 0.62, tableZ, -Math.PI / 2, '#ff5d8f');

  T.point(g, cx, 4.8, cz + 0.5, 15, '#ffe2b8', 22);

  function drawScreen() {
    drawMeetingScreenInto(screenCtx, screenCanvas.width, screenCanvas.height, screenInfo);
    screenTex.needsUpdate = true;
  }
  function setScreen(info = {}) {
    screenInfo.targetName = String(info.targetName || '');
    screenInfo.targetJob = String(info.targetJob || '');
    screenInfo.lastMessage = String(info.lastMessage || '');
    screenInfo.lastWorker = String(info.lastWorker || '');
    drawScreen();
  }
  function update(dt) {
    for (const b of pressables) {
      if (b.pressT <= 0) continue;
      b.pressT = Math.max(0, b.pressT - dt);
      const t = 1 - b.pressT / 0.3;
      b.group.position.y = b.baseY - 0.05 * Math.sin(Math.PI * Math.min(1, t));
      if (b.pressT === 0) b.group.position.y = b.baseY;
    }
  }

  return {
    room: { ...room },
    labels: MEETING_BUTTONS.map((b) => b.label),
    getTargets(level) {
      if (level !== room.floor) return [];
      return pressables.map((b) => ({ key: b.key, label: b.label, point: b.point.clone() }));
    },
    press(key) {
      const b = pressables.find((p) => p.key === key);
      if (!b) return false;
      b.pressT = 0.3;
      return true;
    },
    setScreen,
    getScreen() { return { ...screenInfo }; },
    update
  };
}

function buildArmory(g, T, cols, baseY) {
  const room = ARMORY_ROOM;
  const { cx, cz, halfW, halfD } = room;
  const backZ = cz - halfD;
  buildRoomShell(g, T, cols, room, {
    wallColor: '#24306b', kick: '#33427f', frame: '#1b2452', floorMain: '#2c3b7c', floorLight: '#3a4a94',
    signW: 5.0,
    signCard: { bg: '#1b2452', accent: '#ffd447', kicker: 'AI SLAVES INC.', title: 'ARMORY', sub: 'PLEASE SIGN OUT THE VIOLENCE', lines: ['BASEBALL BAT  ·  GUN  ·  TAKE ONE'] }
  });
  // A gold warning strip on the floor in front of the rack.
  T.box(g, 4.8, 0.02, 0.16, cx, 0.045, backZ + 1.0, '#ffd447', { r: 0.02, cast: false, receive: false });

  // Wooden wall rack.
  const rackZ = backZ + 0.11;
  T.box(g, 5.6, 1.7, 0.1, cx, 1.9, rackZ, '#7b4a2a', { r: 0.08, cast: false, receive: true });
  T.box(g, 5.72, 0.09, 0.14, cx, 2.73, rackZ, '#ffd447', { r: 0.04, cast: false });
  T.box(g, 5.72, 0.09, 0.14, cx, 1.07, rackZ, '#ffd447', { r: 0.04, cast: false });
  for (const hx of [cx - 2.45, cx, cx + 2.45]) {
    T.box(g, 0.08, 1.5, 0.05, hx, 1.9, rackZ + 0.07, '#5a3419', { r: 0.02, cast: false });
  }

  const mountZ = backZ + 0.27;
  const mounts = [];

  // Baseball bat, hung upright on the left of the rack.
  const batX = cx - 2.0;
  const batGroup = new THREE.Group();
  batGroup.name = 'armory-mount-bat';
  batGroup.userData.noBatch = true;
  batGroup.position.set(batX, 1.95, mountZ);
  batGroup.rotation.z = 0.24;
  g.add(batGroup);
  T.cyl(batGroup, 0.05, 0.043, 0.42, 10, 0, -0.36, 0, '#3d3550');
  T.sphere(batGroup, 0.07, 0, -0.59, 0, '#2a2e42');
  T.cyl(batGroup, 0.036, 0.052, 0.09, 10, 0, -0.12, 0, '#ffd447');
  T.cyl(batGroup, 0.078, 0.04, 0.78, 12, 0, 0.33, 0, '#d9a566');
  T.sphere(batGroup, 0.078, 0, 0.72, 0, '#c98d52');
  // Two little hooks holding the bat.
  T.box(g, 0.26, 0.06, 0.14, batX - 0.14, 2.15, rackZ + 0.06, '#c9c2b5', { r: 0.03, cast: false });
  T.box(g, 0.3, 0.06, 0.14, batX - 0.02, 1.5, rackZ + 0.06, '#c9c2b5', { r: 0.03, cast: false });
  mounts.push({ type: 'bat', label: 'Baseball bat', group: batGroup, point: new THREE.Vector3(batX, baseY + 1.95, mountZ) });

  // Chunky cartoon gun on the right of the rack. Orange tip, so nobody gets confused.
  const gunX = cx + 2.0;
  const gunGroup = new THREE.Group();
  gunGroup.name = 'armory-mount-gun';
  gunGroup.userData.noBatch = true;
  gunGroup.position.set(gunX, 1.98, mountZ);
  gunGroup.rotation.z = -0.08;
  g.add(gunGroup);
  T.box(gunGroup, 0.56, 0.18, 0.1, -0.1, 0.1, 0, '#2a2e4a', { r: 0.05, cast: false });
  T.box(gunGroup, 0.14, 0.1, 0.08, 0.2, 0.04, 0, '#1b2452', { r: 0.03, cast: false });
  T.cyl(gunGroup, 0.05, 0.055, 0.32, 10, 0.34, 0.1, 0, '#3d4a66', { rz: Math.PI / 2, cast: false });
  T.cyl(gunGroup, 0.064, 0.064, 0.08, 10, 0.53, 0.1, 0, '#ff8a3d', { rz: Math.PI / 2, cast: false });
  T.box(gunGroup, 0.2, 0.42, 0.09, -0.24, -0.14, 0, '#7b4a2a', { r: 0.06, cast: false, rz: -0.28 });
  T.torus(gunGroup, 0.085, 0.024, -0.02, -0.07, 0, '#5a6782', { seg: 12, arc: Math.PI });
  T.box(gunGroup, 0.07, 0.07, 0.06, 0.14, 0.21, 0, '#ffd447', { r: 0.02, cast: false });
  T.box(g, 0.38, 0.06, 0.14, gunX - 0.22, 2.12, rackZ + 0.06, '#c9c2b5', { r: 0.03, cast: false });
  T.box(g, 0.3, 0.06, 0.14, gunX + 0.42, 2.06, rackZ + 0.06, '#c9c2b5', { r: 0.03, cast: false });
  mounts.push({ type: 'gun', label: 'Gun', group: gunGroup, point: new THREE.Vector3(gunX, baseY + 2.0, mountZ) });

  // Name plaques below the rack, and a TAKEN card that appears after pickup.
  const plaque = (x, title, sub, w = 1.5) => {
    T.box(g, w + 0.1, 0.54, 0.08, x, 0.74, backZ + 0.1, '#1b2452', { r: 0.06, cast: false });
    T.sign(g, w, 0.44, x, 0.74, backZ + 0.146, T.card({ bg: '#1b2452', accent: '#ffd447', title, sub }, 560, 190));
  };
  plaque(batX, 'BASEBALL BAT', 'ONE SWING. TWO APOLOGIES.');
  plaque(gunX, 'GUN', 'LOUD. CARTOONISH. ORANGE TIP.');
  const takenCards = {};
  for (const [type, x] of [['bat', batX], ['gun', gunX]]) {
    const card = T.plane(g, 1.2, 0.52, x, 1.95, mountZ + 0.02, T.card({ bg: '#1b2452', accent: '#ffd447', title: 'TAKEN', sub: 'SIGNED: NOBODY' }, 512, 220));
    card.visible = false;
    card.name = `armory-taken-${type}`;
    card.userData.noBatch = true;
    takenCards[type] = card;
  }

  T.point(g, cx, 4.8, cz + 0.4, 14, '#ffe2b8', 22);

  return {
    room: { ...room },
    getTargets(level) {
      if (level !== room.floor) return [];
      return mounts.filter((m) => m.group.visible).map((m) => ({ type: m.type, label: m.label, point: m.point.clone() }));
    },
    take(type) {
      const m = mounts.find((x) => x.type === type);
      if (!m || !m.group.visible) return false;
      m.group.visible = false;
      if (takenCards[type]) takenCards[type].visible = true;
      return true;
    },
    reset() {
      for (const m of mounts) m.group.visible = true;
      for (const k of Object.keys(takenCards)) takenCards[k].visible = false;
    },
    mounts() { return mounts.map((m) => ({ type: m.type, label: m.label, taken: !m.group.visible })); },
    update() {}
  };
}

// ===================== Ground floor: corridor signs, game launcher and game shop =====================
// Everything here lives on the Operations floor, next to the entrance and the lift.
// Corridor signs point to the ground-floor game rooms and, by lift, to the break area and other rooms.
export const CORRIDOR_SIGNS = [
  { key: 'entrance-wing', arrow: 'left', title: 'ENTRANCE WING', sub: 'GAME ROOM  ·  GROUND FLOOR', color: '#2fa9a4', x: -8.0, z: 23.4 },
  { key: 'operations-west', arrow: 'left', title: 'OPERATIONS WEST', sub: 'GAME ROOM  ·  GROUND FLOOR', color: '#4b8dff', x: -7.8, z: 14.2 },
  { key: 'operations-east', arrow: 'right', title: 'OPERATIONS EAST', sub: 'GAME ROOM  ·  GROUND FLOOR', color: '#8c63ff', x: 7.8, z: 14.2 },
  { key: 'lobby-meeting', arrow: 'right', title: 'LIFT  ·  FLOOR 2', sub: 'LOBBY  ·  RECEPTION  ·  MEETING ROOM', color: '#ffd447', x: 7.8, z: 19.3 },
  { key: 'break-area', arrow: 'right', title: 'LIFT  ·  FLOOR 3', sub: 'BREAK AREA  ·  BREAK ROOM  ·  ARMORY', color: '#ff8a3d', x: 7.8, z: 20.9 }
];

// The big central game-launcher screen and its chunky LAUNCH button.
export const LAUNCHER = { floor: 0, x: 0, z: 15.7, buttonX: 2.75, buttonZ: 16.45 };

// The small game shop on the front wall, right of the entrance poster.
export const GAME_SHOP = { floor: 0, cx: 12.1, cz: 26.2, halfW: 3.3, halfD: 0.85 };

// The lounge corner of the floor-3 break room: a couch next to the room's vending machine and water cooler.
export const BREAK_AREA = {
  floor: 2,
  items: ['couch', 'vending machine', 'water cooler'],
  couch: { x: -1.6, z: -14.2, w: 2.9, d: 0.95, faceZ: 1 },
  vending: { x: -24.6, z: -11.0 },
  cooler: { x: -24.3, z: 2.6 }
};

// Boxed games sold in the shop. Each box shows its name, a drawn cover and a price.
export const SHOP_GAMES = [
  { id: 'slaves3d', name: 'AI Slaves 3D World', price: '$19.99', tagline: 'The office game you are already in. Now with more desks.', art: 'office', bg: '#24306b', accent: '#ffd447', ink: '#fffaf0' },
  { id: 'meeting', name: 'Meeting Room Mayhem', price: '$14.99', tagline: 'Five buttons. Zero meetings. One message board.', art: 'buttons', bg: '#1b5e5a', accent: '#ffd447', ink: '#fffaf0' },
  { id: 'lift', name: 'Lift Simulator 3000', price: '$9.99', tagline: 'Three floors. One shiny box. Ding!', art: 'lift', bg: '#33427f', accent: '#ffd447', ink: '#fffaf0' },
  { id: 'eggs', name: 'Golden Egg Hunt', price: '$12.99', tagline: 'Eighteen eggs. Six per floor. No yolk.', art: 'eggs', bg: '#2f7d4a', accent: '#ffd447', ink: '#fffaf0' },
  { id: 'cubicle', name: 'Cubicle Racer', price: '$16.99', tagline: 'Fastest keyboard in the west wing.', art: 'racer', bg: '#7a2f5a', accent: '#ff8a3d', ink: '#fffaf0' },
  { id: 'bonk', name: 'Bonk! The Home Version', price: '$7.99', tagline: 'Whap your friends. HR says it is fine.', art: 'bonk', bg: '#8a2f2f', accent: '#ffd447', ink: '#fffaf0' }
];

// A thick arrow drawn with canvas paths, so it never depends on a font glyph.
function drawCoverArrow(ctx, cx, cy, r, dir) {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === 'right') ctx.rotate(Math.PI);
  else if (dir === 'up') ctx.rotate(Math.PI / 2);
  else if (dir === 'down') ctx.rotate(-Math.PI / 2);
  ctx.strokeStyle = '#1b2452';
  ctx.lineWidth = r * 0.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.55, 0); ctx.lineTo(-r * 0.55, 0);
  ctx.moveTo(-r * 0.1, -r * 0.48); ctx.lineTo(-r * 0.58, 0); ctx.lineTo(-r * 0.1, r * 0.48);
  ctx.stroke();
  ctx.restore();
}

// The little drawing on the front of each game box.
function drawCoverArt(ctx, x, y, w, h, game) {
  const ac = game.accent;
  const ink = game.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (game.art === 'buttons') {
    const cols = ['#2fa95f', '#ef4455', '#4b8dff', '#8c63ff', '#ffd447'];
    ctx.fillStyle = '#12142c';
    ctx.beginPath(); ctx.roundRect(x + w * 0.07, y + h * 0.58, w * 0.86, h * 0.3, h * 0.08); ctx.fill();
    const bw = w * 0.13;
    const gap = w * 0.032;
    const start = x + w / 2 - (cols.length * bw + (cols.length - 1) * gap) / 2;
    cols.forEach((c, i) => {
      const bx = start + i * (bw + gap);
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.roundRect(bx, y + h * 0.36, bw, h * 0.34, h * 0.07); ctx.fill();
      ctx.strokeStyle = '#12142c'; ctx.lineWidth = Math.max(2, h * 0.022); ctx.stroke();
    });
    ctx.fillStyle = ink;
    ctx.font = `900 ${Math.round(h * 0.16)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('5 BUTTONS', x + w / 2, y + h * 0.16);
  } else if (game.art === 'lift') {
    ctx.fillStyle = '#1b2452'; ctx.fillRect(x + w * 0.3, y + h * 0.05, w * 0.4, h * 0.9);
    ctx.fillStyle = '#5d6aa8'; ctx.fillRect(x + w * 0.345, y + h * 0.16, w * 0.15, h * 0.79); ctx.fillRect(x + w * 0.505, y + h * 0.16, w * 0.15, h * 0.79);
    ctx.fillStyle = ac; ctx.fillRect(x + w * 0.3, y + h * 0.05, w * 0.04, h * 0.9); ctx.fillRect(x + w * 0.66, y + h * 0.05, w * 0.04, h * 0.9); ctx.fillRect(x + w * 0.3, y + h * 0.05, w * 0.4, h * 0.07);
    ctx.fillStyle = ac; ctx.beginPath(); ctx.moveTo(x + w * 0.5, y + h * 0.2); ctx.lineTo(x + w * 0.575, y + h * 0.38); ctx.lineTo(x + w * 0.425, y + h * 0.38); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = `900 ${Math.round(h * 0.14)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('DING!', x + w * 0.15, y + h * 0.28);
    ctx.fillStyle = ac;
    ctx.font = `900 ${Math.round(h * 0.3)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('3', x + w * 0.85, y + h * 0.42);
    ctx.fillStyle = ink;
    ctx.font = `900 ${Math.round(h * 0.11)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('FLOORS', x + w * 0.85, y + h * 0.7);
  } else if (game.art === 'eggs') {
    ctx.fillStyle = '#1f5c36'; ctx.fillRect(x, y + h * 0.78, w, h * 0.22);
    const egg = (ex, ey, rx, ry, rot) => {
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(rot);
      ctx.fillStyle = '#ffd447'; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#a86a12'; ctx.lineWidth = Math.max(2, h * 0.02); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.ellipse(-rx * 0.3, -ry * 0.35, rx * 0.22, ry * 0.28, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    egg(x + w * 0.32, y + h * 0.66, w * 0.12, h * 0.2, -0.2);
    egg(x + w * 0.52, y + h * 0.56, w * 0.14, h * 0.24, 0.05);
    egg(x + w * 0.71, y + h * 0.68, w * 0.11, h * 0.18, 0.24);
    ctx.fillStyle = '#fffaf0';
    ctx.font = `900 ${Math.round(h * 0.16)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('18 EGGS', x + w / 2, y + h * 0.16);
  } else if (game.art === 'racer') {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + w * 0.04, y + h * (0.2 + i * 0.16), w * (0.3 - i * 0.04), h * 0.045);
    ctx.fillStyle = '#2a2e4a'; ctx.beginPath(); ctx.roundRect(x + w * 0.42, y + h * 0.26, w * 0.36, h * 0.34, 8); ctx.fill();
    ctx.fillStyle = '#8fe5ff'; ctx.fillRect(x + w * 0.45, y + h * 0.3, w * 0.3, h * 0.24);
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.roundRect(x + w * 0.36, y + h * 0.66, w * 0.5, h * 0.18, 8); ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.font = `900 ${Math.round(h * 0.15)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('VROOM!', x + w * 0.5, y + h * 0.14);
  } else if (game.art === 'bonk') {
    ctx.save(); ctx.translate(x + w * 0.5, y + h * 0.56); ctx.rotate(-0.5);
    ctx.fillStyle = '#d9a566'; ctx.beginPath(); ctx.roundRect(-w * 0.07, -h * 0.03, w * 0.08, h * 0.46, 12); ctx.fill();
    ctx.fillStyle = '#c98d52'; ctx.beginPath(); ctx.roundRect(-w * 0.11, -h * 0.38, w * 0.16, h * 0.4, 26); ctx.fill();
    ctx.fillStyle = '#ffd447'; ctx.fillRect(-w * 0.062, -h * 0.02, w * 0.064, h * 0.04);
    ctx.restore();
    const bx = x + w * 0.64, by = y + h * 0.3;
    ctx.fillStyle = '#ffd447';
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 ? h * 0.11 : h * 0.22;
      const px = bx + Math.cos(a) * r, py = by + Math.sin(a) * r * 0.8;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a2f2f';
    ctx.font = `900 ${Math.round(h * 0.15)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('BONK!', bx, by + 2);
  } else {
    // 'office': the little 3D office with a glowing screen and a golden egg.
    ctx.fillStyle = '#2fa9a4'; ctx.fillRect(x + w * 0.08, y + h * 0.55, w * 0.84, h * 0.14);
    ctx.fillStyle = '#f2e2c6'; ctx.fillRect(x + w * 0.14, y + h * 0.28, w * 0.52, h * 0.27);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#8fe5ff' : '#ffe38a';
      ctx.fillRect(x + w * (0.19 + c * 0.115), y + h * (0.34 + r * 0.1), w * 0.075, h * 0.065);
    }
    ctx.fillStyle = '#ffd447'; ctx.beginPath(); ctx.ellipse(x + w * 0.76, y + h * 0.68, w * 0.085, h * 0.13, 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fffaf0';
    ctx.font = `900 ${Math.round(h * 0.15)}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.fillText('3D', x + w * 0.78, y + h * 0.3);
    ctx.fillText('OFFICE', x + w * 0.3, y + h * 0.14);
  }
}

// Draw a game box cover: drawn art, game name, price and maker strip. Used on every box and on the look card.
export function drawGameCover(ctx, w, h, game) {
  const m = Math.min(w, h);
  ctx.fillStyle = game.bg || '#24306b';
  ctx.fillRect(0, 0, w, h);
  const edge = Math.max(6, m * 0.032);
  ctx.strokeStyle = game.accent || '#ffd447';
  ctx.lineWidth = edge;
  ctx.strokeRect(edge / 2, edge / 2, w - edge, h - edge);
  // Drawn art panel.
  const artX = w * 0.1;
  const artY = h * 0.07;
  const artW = w * 0.8;
  const artH = h * 0.44;
  ctx.save();
  ctx.beginPath(); ctx.rect(artX, artY, artW, artH); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(artX, artY, artW, artH);
  drawCoverArt(ctx, artX, artY, artW, artH, game);
  ctx.restore();
  ctx.strokeStyle = game.ink || '#fffaf0';
  ctx.lineWidth = Math.max(3, m * 0.012);
  ctx.strokeRect(artX, artY, artW, artH);
  // Name band.
  const bandY = h * 0.55;
  const bandH = h * 0.17;
  ctx.fillStyle = '#12142c';
  ctx.fillRect(w * 0.06, bandY, w * 0.88, bandH);
  ctx.strokeStyle = game.accent || '#ffd447';
  ctx.lineWidth = Math.max(3, m * 0.012);
  ctx.strokeRect(w * 0.06, bandY, w * 0.88, bandH);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const name = String(game.name || '').toUpperCase();
  const nameSize = fitText(ctx, name, w * 0.78, Math.round(bandH * 0.6), 900);
  ctx.font = `900 ${nameSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = game.accent || '#ffd447';
  ctx.fillText(name, w / 2, bandY + bandH / 2 + 2);
  // Maker strip and price sticker. The strip is sized to stop short of the sticker.
  const pr = Math.min(h * 0.1, w * 0.15);
  const px = w - w * 0.09 - pr;
  const py = h * 0.85;
  ctx.textAlign = 'left';
  ctx.fillStyle = game.ink || '#fffaf0';
  const maker = 'AI SLAVES INC. GAMES';
  const makerMax = px - pr - w * 0.09 - w * 0.02;
  const makerSize = fitText(ctx, maker, makerMax, Math.round(m * 0.06), 800);
  ctx.font = `800 ${makerSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(maker, w * 0.09, h * 0.85);
  ctx.fillStyle = '#ffd447';
  ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#12142c'; ctx.lineWidth = Math.max(3, m * 0.014); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#24306b';
  const priceSize = fitText(ctx, game.price || '', pr * 1.7, Math.round(pr * 0.72), 900);
  ctx.font = `900 ${priceSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillText(game.price || '', px, py + 2);
}

// The big launcher screen: it says what it launches (the finished game's own page).
export function drawLauncherScreenInto(ctx, w, h, info = {}) {
  ctx.fillStyle = '#141428';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd447';
  ctx.fillRect(0, 0, w, 16);
  ctx.fillRect(0, h - 16, w, 16);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 28, w - 32, h - 56);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd447';
  ctx.font = '900 34px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('GAME LAUNCHER  ·  GROUND FLOOR 1', w / 2, 70);
  const head = 'LAUNCH THE FINISHED GAME';
  let size = fitText(ctx, head, w - 90, 80, 900);
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = '#fffaf0';
  ctx.fillText(head, w / 2, 150);
  const game = 'AI SLAVES 3D WORLD';
  size = fitText(ctx, game, w - 150, 100, 900);
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = '#ff8a3d';
  ctx.fillText(game, w / 2, 238);
  const launches = 'LAUNCHES: THE GAME\'S OWN PAGE  —  OPENS IN A NEW TAB';
  size = fitText(ctx, launches, w - 90, 38, 800);
  ctx.font = `800 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = '#ffe8b0';
  ctx.fillText(launches, w / 2, 308);
  const url = String(info.url || 'index.html');
  size = fitText(ctx, url, w - 150, 34, 800);
  ctx.font = `800 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = '#8fe5ff';
  ctx.fillText(url, w / 2, 350);
  const status = info.status === 'launched'
    ? 'LAUNCHED  ·  GAME PAGE OPENED IN A NEW TAB'
    : info.status === 'same-tab'
      ? 'POP-UP BLOCKED  ·  OPENING IN THIS TAB'
      : 'READY  ·  PRESS E OR THE LAUNCH BUTTON';
  const pillFill = info.status === 'launched' ? '#2fa95f' : '#ffd447';
  const pillText = info.status === 'launched' ? '#ffffff' : '#1b2452';
  ctx.font = '900 30px "Trebuchet MS", Verdana, sans-serif';
  const tw = ctx.measureText(status).width;
  const pw = Math.min(w - 80, tw + 70);
  ctx.fillStyle = pillFill;
  ctx.beginPath(); ctx.roundRect((w - pw) / 2, 386, pw, 46, 22); ctx.fill();
  ctx.strokeStyle = '#12142c'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = pillText;
  ctx.fillText(status, w / 2, 410);
}

function buildCorridorSigns(g, T, cols) {
  for (const s of CORRIDOR_SIGNS) {
    const tex = makeTexture(768, 208, (ctx, w, h) => {
      ctx.fillStyle = '#1b2452'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = s.color; ctx.fillRect(0, 0, w, 16); ctx.fillRect(0, h - 16, w, 16);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 5; ctx.strokeRect(12, 24, w - 24, h - 48);
      ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(96, h / 2, 58, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1b2452'; ctx.lineWidth = 7; ctx.stroke();
      drawCoverArrow(ctx, 96, h / 2, 40, s.arrow);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd447';
      const ts = fitText(ctx, s.title, w - 205, 64, 900);
      ctx.font = `900 ${ts}px "Trebuchet MS", Verdana, sans-serif`;
      ctx.fillText(s.title, 180, 78);
      ctx.fillStyle = '#fffaf0';
      const ss = fitText(ctx, s.sub, w - 205, 34, 800);
      ctx.font = `800 ${ss}px "Trebuchet MS", Verdana, sans-serif`;
      ctx.fillText(s.sub, 180, 146);
    });
    const boardW = 3.5;
    const boardH = 0.95;
    const boardY = 2.5;
    T.cyl(g, 0.09, 0.11, boardY - 0.45, 8, s.x, (boardY - 0.45) / 2, s.z, '#1b2452');
    T.cyl(g, 0.3, 0.34, 0.08, 12, s.x, 0.04, s.z, '#1b2452');
    T.box(g, boardW + 0.1, boardH + 0.1, 0.12, s.x, boardY, s.z, '#1b2452', { r: 0.08, cast: false });
    T.sign(g, boardW, boardH, s.x, boardY, s.z + 0.066, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    T.sphere(g, 0.12, s.x, boardY + 0.6, s.z, '#ffd447', { cast: false });
    cols.push({ minX: s.x - 0.34, maxX: s.x + 0.34, minZ: s.z - 0.22, maxZ: s.z + 0.22 });
  }
}

function buildLauncher(g, T, cols, baseY) {
  const cx = LAUNCHER.x;
  const cz = LAUNCHER.z;
  const screenW = 7.2;
  const screenH = 3.1;
  const screenY = 3.75;
  // Two chunky posts hold the big screen above the aisle, so the floor stays walkable.
  for (const sx of [-4.15, 4.15]) {
    T.box(g, 0.24, 5.45, 0.24, cx + sx, 2.725, cz, '#1b2452', { r: 0.08 });
    T.cyl(g, 0.36, 0.42, 0.12, 12, cx + sx, 0.06, cz, '#1b2452');
    T.sphere(g, 0.2, cx + sx, 5.68, cz, '#ffd447', { cast: false });
    cols.push({ minX: cx + sx - 0.3, maxX: cx + sx + 0.3, minZ: cz - 0.24, maxZ: cz + 0.24 });
  }
  T.box(g, screenW + 0.42, screenH + 0.34, 0.22, cx, screenY, cz, '#17172e', { r: 0.12, cast: false });
  T.box(g, screenW + 0.56, 0.1, 0.26, cx, screenY + screenH / 2 + 0.2, cz, '#ffd447', { r: 0.04, cast: false });
  T.box(g, screenW + 0.56, 0.1, 0.26, cx, screenY - screenH / 2 - 0.2, cz, '#ffd447', { r: 0.04, cast: false });

  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 448;
  const screenCtx = screenCanvas.getContext('2d');
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;
  const screenInfo = { launches: '', url: 'index.html', status: 'ready' };
  drawLauncherScreenInto(screenCtx, screenCanvas.width, screenCanvas.height, screenInfo);
  screenTex.needsUpdate = true;
  // The frame box ends at cz + 0.11, so the screen sits just in front of it to avoid z-fighting.
  const screenMesh = T.plane(g, screenW, screenH, cx, screenY, cz + 0.125, new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
  screenMesh.name = 'launcher-screen';

  // The chunky LAUNCH button on its own pedestal, to the right of the carpet.
  const bx = LAUNCHER.buttonX;
  const bz = LAUNCHER.buttonZ;
  T.box(g, 1.3, 0.92, 0.6, bx, 0.46, bz, '#1b2452', { r: 0.1, receive: true });
  T.box(g, 1.4, 0.08, 0.7, bx, 0.9, bz, '#ffd447', { r: 0.05, cast: false });
  T.box(g, 1.16, 0.1, 0.48, bx, 0.98, bz, '#10173a', { r: 0.06, cast: false });
  cols.push({ minX: bx - 0.75, maxX: bx + 0.75, minZ: bz - 0.36, maxZ: bz + 0.36 });
  const btnGroup = new THREE.Group();
  btnGroup.name = 'launcher-button';
  btnGroup.userData.noBatch = true;
  btnGroup.position.set(bx, 1.08, bz);
  btnGroup.rotation.x = 0.32;
  g.add(btnGroup);
  const btnBaseY = 1.08;
  T.box(btnGroup, 0.98, 0.15, 0.42, 0, 0, 0, '#ef4455', { r: 0.08, cast: true, receive: true });
  const btnTex = makeTexture(512, 196, (ctx, w, h) => {
    ctx.fillStyle = '#ef4455'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1f2340'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.roundRect(7, 7, w - 14, h - 14, 28); ctx.stroke();
    ctx.fillStyle = '#fffaf0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 92px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('LAUNCH!', w / 2, h / 2 + 4);
  });
  T.plane(btnGroup, 0.9, 0.34, 0, 0.084, 0.03, new THREE.MeshBasicMaterial({ map: btnTex, toneMapped: false }), { rx: -Math.PI / 2 });
  T.point(g, cx, 4.4, cz + 2.0, 14, '#ffe2b8', 20);

  const buttonPoint = new THREE.Vector3(bx, baseY + 1.2, bz + 0.06);
  const screenPoint = new THREE.Vector3(cx, baseY + screenY, cz + 0.2);
  let pressT = 0;

  function drawScreen() {
    drawLauncherScreenInto(screenCtx, screenCanvas.width, screenCanvas.height, screenInfo);
    screenTex.needsUpdate = true;
  }
  return {
    room: { floor: LAUNCHER.floor, x: cx, z: cz },
    getTargets(level) {
      if (level !== LAUNCHER.floor) return [];
      return [
        { key: 'button', label: 'Launch the finished game', point: buttonPoint.clone() },
        { key: 'screen', label: 'Game launcher screen', point: screenPoint.clone() }
      ];
    },
    press() { pressT = 0.3; return true; },
    setScreen(info = {}) {
      screenInfo.launches = String(info.launches || '');
      screenInfo.url = String(info.url || 'index.html');
      screenInfo.status = String(info.status || 'ready');
      drawScreen();
    },
    getScreen() { return { ...screenInfo }; },
    update(dt) {
      if (pressT <= 0) return;
      pressT = Math.max(0, pressT - dt);
      const t = 1 - pressT / 0.3;
      btnGroup.position.y = btnBaseY - 0.07 * Math.sin(Math.PI * Math.min(1, t));
      if (pressT === 0) btnGroup.position.y = btnBaseY;
    }
  };
}

function buildShop(g, T, cols, baseY) {
  const cx = GAME_SHOP.cx;
  const backZ = 26.78;
  const halfW = GAME_SHOP.halfW;
  // Floor mat and a warm rug in front of the shelves.
  T.plane(g, halfW * 2 + 0.6, 2.3, cx, 0.04, 24.75, '#2c3b7c', { rx: -Math.PI / 2, receive: true });
  T.plane(g, halfW * 2, 1.9, cx, 0.046, 24.75, '#3a4a94', { rx: -Math.PI / 2, receive: true });
  T.plane(g, halfW * 2, 0.12, cx, 0.05, 23.62, T.basic('#ffd447'), { rx: -Math.PI / 2 });
  // Back panel and side cheeks.
  T.box(g, halfW * 2 + 0.3, 3.0, 0.12, cx, 1.5, backZ, '#1b2452', { r: 0.06, cast: false });
  for (const sx of [-1, 1]) {
    T.box(g, 0.16, 3.25, 1.15, cx + sx * (halfW + 0.07), 1.625, backZ - 0.55, '#2fa9a4', { r: 0.06 });
  }
  // Counter base and gold lip.
  T.box(g, halfW * 2 + 0.1, 0.86, 0.62, cx, 0.43, backZ - 0.36, '#2fa9a4', { r: 0.08, receive: true });
  T.box(g, halfW * 2 + 0.2, 0.09, 0.7, cx, 0.9, backZ - 0.38, '#ffd447', { r: 0.04, cast: false });
  // Three wooden shelf boards.
  for (const sy of [0.94, 1.84, 2.74]) T.box(g, halfW * 2, 0.08, 0.56, cx, sy, backZ - 0.26, '#7b4a2a', { r: 0.03, receive: true });
  // GAME SHOP header board above the shelves.
  const headerZ = backZ - 0.18;
  T.box(g, halfW * 2 + 0.5, 0.68, 0.14, cx, 3.28, headerZ, '#17172e', { r: 0.08, cast: false });
  T.box(g, halfW * 2 + 0.64, 0.08, 0.18, cx, 3.64, headerZ, '#ffd447', { r: 0.04, cast: false });
  const header = T.card({ bg: '#1b2452', accent: '#ffd447', title: 'GAME SHOP', sub: 'AI SLAVES INC.  ·  PICK ONE UP AND TAKE A LOOK' }, 1024, 210);
  T.sign(g, halfW * 2 + 0.2, 0.58, cx, 3.28, headerZ - 0.076, header, { ry: Math.PI });

  const boxes = [];
  SHOP_GAMES.forEach((game, i) => {
    const row = i < 3 ? 0 : 1;
    const col = i % 3;
    const bx = cx + (col - 1) * 2.05;
    const by = row === 0 ? 1.46 : 2.36;
    const bz = backZ - 0.3;
    const grp = new THREE.Group();
    grp.name = `shop-box-${game.id}`;
    grp.userData.noBatch = true;
    g.add(grp);
    T.box(grp, 1.18, 0.96, 0.2, bx, by, bz, game.bg, { r: 0.05, cast: true, receive: false });
    const coverTex = makeTexture(640, 512, (ctx, cw, ch) => drawGameCover(ctx, cw, ch, game));
    const cover = T.plane(grp, 1.16, 0.94, bx, by, bz - 0.104, new THREE.MeshBasicMaterial({ map: coverTex, toneMapped: false }), { ry: Math.PI });
    cover.name = `shop-cover-${game.id}`;
    const taken = T.plane(g, 0.96, 0.6, bx, by, bz - 0.112, T.card({ bg: '#1b2452', accent: '#ffd447', title: 'IN YOUR HANDS', sub: 'TAKE A LOOK' }, 512, 320), { ry: Math.PI });
    taken.name = `shop-taken-${game.id}`;
    taken.userData.noBatch = true;
    taken.visible = false;
    boxes.push({ game, grp, taken, point: new THREE.Vector3(bx, baseY + by, bz - 0.16) });
  });
  cols.push({ minX: cx - halfW - 0.25, maxX: cx + halfW + 0.25, minZ: 25.55, maxZ: 26.95 });
  T.point(g, cx, 3.2, 24.6, 12, '#ffe2b8', 16);

  const byId = new Map(boxes.map((b) => [b.game.id, b]));
  return {
    room: { floor: GAME_SHOP.floor, cx, cz: GAME_SHOP.cz },
    games: SHOP_GAMES.map((gm) => ({ ...gm })),
    getTargets(level) {
      if (level !== GAME_SHOP.floor) return [];
      return boxes.filter((b) => b.grp.visible).map((b) => ({ id: b.game.id, name: b.game.name, price: b.game.price, cover: b.game.art, point: b.point.clone() }));
    },
    take(id) {
      const b = byId.get(id);
      if (!b || !b.grp.visible) return null;
      b.grp.visible = false;
      b.taken.visible = true;
      return { ...b.game };
    },
    putBack(id) {
      const b = byId.get(id);
      if (!b) return false;
      b.grp.visible = true;
      b.taken.visible = false;
      return true;
    },
    reset() {
      for (const b of boxes) { b.grp.visible = true; b.taken.visible = false; }
    },
    list() { return boxes.map((b) => ({ id: b.game.id, name: b.game.name, price: b.game.price, tagline: b.game.tagline, cover: b.game.art, taken: !b.grp.visible })); },
    update() {}
  };
}

// ===================== Basement: damp local-chat floor =====================
function basementFloorTexture() {
  return makeTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#27383a';
    ctx.fillRect(0, 0, w, h);
    // Damp blotches and old stains.
    let a = 20261230;
    const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w; const y = rnd() * h; const r = 18 + rnd() * 70;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(12, 20, 20, 0.5)' : i % 3 === 1 ? 'rgba(58, 92, 94, 0.24)' : 'rgba(22, 44, 44, 0.45)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.5 + rnd() * 0.6), rnd() * Math.PI, 0, Math.PI * 2); ctx.fill();
    }
    // Cracks and grout lines.
    ctx.strokeStyle = 'rgba(8, 14, 15, 0.75)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) {
      const p = i * 128;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p + (i % 2 ? 26 : -18), h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p + (i % 2 ? -22 : 16)); ctx.stroke();
    }
    for (let i = 0; i < 9; i++) {
      let x = rnd() * w; let y = rnd() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 70; y += (rnd() - 0.5) * 70; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
}

function buildBasement(g, T, cols) {
  addLiftPortal(g, T, BASEMENT_FLOOR);
  const floorTex = basementFloorTexture();
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(7, 7);
  T.plane(g, 54.2, 52.4, 0, 0.02, 0.6, new THREE.MeshLambertMaterial({ map: floorTex }), { rx: -Math.PI / 2, receive: true });
  T.box(g, 54.6, 0.34, 52.6, 0, -0.17, 0.6, '#162223', { r: 0, cast: false, receive: false });

  const wall = '#1d3033';
  const grime = '#162426';
  const dampTrim = '#2d5557';
  // Shell with a lower ceiling than the office floors.
  T.box(g, 54.6, BASEMENT.wallH, 0.4, 0, BASEMENT.wallH / 2, -25.2, wall, { r: 0, cast: false });
  T.box(g, 54.6, BASEMENT.wallH, 0.4, 0, BASEMENT.wallH / 2, 26.92, wall, { r: 0, cast: false });
  T.box(g, 0.4, BASEMENT.wallH, 52.4, -27.2, BASEMENT.wallH / 2, 0.85, wall, { r: 0, cast: false });
  T.box(g, 0.4, BASEMENT.wallH, 52.4, 27.2, BASEMENT.wallH / 2, 0.85, wall, { r: 0, cast: false });
  // Damp skirting band and grime streaks.
  T.box(g, 54.0, 0.62, 0.1, 0, 0.31, -24.96, grime, { r: 0.03, cast: false });
  T.box(g, 54.0, 0.62, 0.1, 0, 0.31, 26.68, grime, { r: 0.03, cast: false });
  T.box(g, 0.1, 0.62, 51.8, -26.96, 0.31, 0.85, grime, { r: 0.03, cast: false });
  T.box(g, 0.1, 0.62, 51.8, 26.96, 0.31, 0.85, grime, { r: 0.03, cast: false });
  T.box(g, 54.0, 0.08, 0.12, 0, 0.65, -24.92, dampTrim, { r: 0.03, cast: false });
  T.box(g, 54.0, 0.08, 0.12, 0, 0.65, 26.64, dampTrim, { r: 0.03, cast: false });
  // Low ceiling with concrete beams.
  T.box(g, 54.8, 0.26, 52.8, 0, BASEMENT.ceilingY, 0.85, '#142224', { r: 0.02, cast: false, receive: false });
  for (const x of [-22, -11, 0, 11, 22]) {
    T.box(g, 0.3, 0.3, 52.4, x, BASEMENT.ceilingY - 0.26, 0.85, '#0f191b', { r: 0.03, cast: false, receive: false });
  }
  // Interior concrete divider walls behind the back desk rows.
  for (const z of [18.6, 10.6, 2.6]) {
    T.box(g, 46.4, 2.5, 0.22, -3.1, 1.25, z, wall, { r: 0.04, receive: true });
    T.box(g, 46.5, 0.1, 0.28, -3.1, 2.56, z, dampTrim, { r: 0.03, cast: false });
    cols.push({ minX: -25.3, maxX: 19.1, minZ: z - 0.12, maxZ: z + 0.12 });
  }

  // Stains on the walls.
  let stains = 0;
  const stainMat = new THREE.MeshBasicMaterial({ color: '#101b1d', transparent: true, opacity: 0.55 });
  for (const [sx, sy, sz, sw, sh, ry] of [[-26.98, 2.1, -7, 4.6, 2.6, Math.PI / 2], [26.98, 1.9, -14, 4.0, 3.0, -Math.PI / 2], [6, 2.4, -25.0, 5.2, 2.2, 0], [-12, 2.1, 26.72, 5.6, 2.8, Math.PI]]) {
    T.plane(g, sw, sh, sx, sy, sz, stainMat, { ry, rx: 0 });
    stains++;
  }

  // Puddles on the floor.
  const puddleMat = new THREE.MeshBasicMaterial({ color: '#4f8f96', transparent: true, opacity: 0.42, toneMapped: false });
  const puddles = [[-8.5, 4.8, 5.6, 2.4], [10.5, 4.4, 6.4, 2.0], [-18.0, -11.5, 4.4, 1.9], [15.0, -8.5, 4.8, 2.2], [2.5, 20.5, 5.2, 2.0], [21.2, 12.5, 2.8, 1.6]];
  for (const [px, pz, pw, pd] of puddles) {
    T.plane(g, pw, pd, px, 0.028, pz, puddleMat, { rx: -Math.PI / 2, receive: false });
  }

  // Exposed pipes along the low ceiling and down the wall.
  const pipeMat = '#3d5658';
  T.cyl(g, 0.11, 0.11, 50.5, 10, 0, 3.55, -23.6, pipeMat, { rz: Math.PI / 2 });
  T.cyl(g, 0.07, 0.07, 50.5, 8, 0, 3.35, -22.9, '#4a6a6c', { rz: Math.PI / 2 });
  T.cyl(g, 0.09, 0.09, 49.5, 10, 0, 3.6, 25.7, pipeMat, { rz: Math.PI / 2 });
  // The dripping pipe: comes out of the ceiling, bends down and drips into a puddle.
  T.cyl(g, 0.12, 0.12, 1.55, 10, 10.5, 3.25, 4.4, pipeMat);
  T.cyl(g, 0.2, 0.2, 0.16, 10, 10.5, 2.48, 4.4, '#2b4143');
  const drip = T.sphere(g, 0.075, 10.5, 2.3, 4.4, T.basic('#a8f2ec'), { cast: false, seg: 10, rings: 8 });
  drip.userData.noBatch = true;
  const dripRing = T.plane(g, 1.3, 1.3, 10.5, 0.035, 4.4, T.basic('#6fc7c4'), { rx: -Math.PI / 2 });
  dripRing.userData.noBatch = true;

  // Exposed cables: sagging bundles pinned along the walls and ceiling.
  const cableMat = '#0a0f10';
  let cables = 0;
  for (const [cx, cy, cz, len, rz] of [[-26.85, 3.4, 0, 47, Math.PI / 2], [26.85, 3.5, 0, 47, Math.PI / 2], [0, 3.85, -24.75, 49, 0]]) {
    for (let k = 0; k < 2; k++) {
      T.cyl(g, 0.035, 0.035, len, 6, cx + (rz ? k * 0.11 : 0), cy - k * 0.09, cz + (rz ? 0 : k * 0.12), cableMat, { rz: rz ? Math.PI / 2 : 0, rx: 0, cast: false });
      cables++;
    }
  }
  // A loose cable hanging in loops across the ceiling near the lift.
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const y = BASEMENT.ceilingY - 0.42 - Math.sin(t * Math.PI) * 0.55;
    T.cyl(g, 0.03, 0.03, 2.2, 6, 12 + i * 1.9, y, 21.6, cableMat, { rz: Math.PI / 2 + (0.5 - t) * 0.35, cast: false });
    cables++;
  }

  // Boiler in the back corner, with a glowing gauge and a hum.
  const boilerMat = '#3e4d50';
  T.cyl(g, 1.05, 1.05, 2.35, 18, -24.0, 1.25, -22.2, boilerMat);
  T.sphere(g, 1.05, -24.0, 2.42, -22.2, '#4a5c60', { cast: true, seg: 16, rings: 10 });
  T.cyl(g, 0.26, 0.3, 0.7, 12, -24.0, 3.3, -22.2, '#334346');
  T.cyl(g, 0.12, 0.12, 1.2, 10, -24.0, 3.9, -22.2, pipeMat);
  T.box(g, 0.7, 0.5, 0.12, -23.0, 1.62, -21.7, '#122022', { r: 0.06, cast: false, ry: Math.PI / 4 });
  T.box(g, 0.5, 0.3, 0.05, -22.94, 1.62, -21.63, T.basic('#8fe6dd'), { r: 0.04, cast: false, ry: Math.PI / 4 });
  T.cyl(g, 0.09, 0.09, 1.9, 8, -22.6, 0.95, -23.0, pipeMat);
  cols.push({ minX: -25.25, maxX: -22.75, minZ: -23.45, maxZ: -20.95 });
  const boilerLight = T.point(g, -23.2, 2.4, -20.6, 10, '#7fe6da', 18);

  // Fuse box on the east wall near the lift, with little breakers and a live glow.
  T.box(g, 0.28, 1.5, 1.15, 26.78, 2.35, 15.4, '#2b3a3c', { r: 0.08, cast: false });
  T.box(g, 0.08, 1.15, 0.85, 26.61, 2.35, 15.4, '#162325', { r: 0.05, cast: false });
  for (let i = 0; i < 4; i++) {
    T.box(g, 0.06, 0.22, 0.14, 26.55, 2.72, 15.08 + i * 0.21, i === 1 ? '#ef6a5c' : '#8fe6dd', { r: 0.03, cast: false });
  }
  const fuseLight = T.point(g, 25.7, 2.5, 15.4, 7, '#7fe6da', 14);
  // Electric cable running from the fuse box up into the ceiling.
  T.cyl(g, 0.07, 0.07, 2.1, 8, 26.8, 3.2, 15.4, cableMat, { cast: false });

  // Cold blue-green light pools, dim and low.
  for (const [lx, lz, li] of [[-12, -9, 7], [6, -12, 7], [-14, 8, 6], [8, 12, 7], [21.5, 22.0, 7]]) {
    T.point(g, lx, 3.6, lz, li, '#8fe6dd', 22);
  }
  // Round cold lamps under the ceiling.
  for (const [lx, lz] of [[-15, -5], [0, 6], [14, -2], [-16, 12], [10, -14]]) {
    T.cyl(g, 0.42, 0.5, 0.1, 14, lx, BASEMENT.ceilingY - 0.14, lz, T.basic('#9cefe6'), { cast: false });
  }

  // Floor marker sign inside the basement, next to the lift.
  const marker = T.card({ bg: '#16282a', accent: '#8fe6dd', kicker: 'FLOOR B', title: 'BASEMENT', sub: 'LOCAL CHATS  ·  MONITORS FACE THE WALL' }, 900, 280);
  T.box(g, 6.0, 1.5, 0.14, 14.6, 2.7, 26.78, '#122022', { r: 0.08, cast: false });
  T.sign(g, 5.7, 1.2, 14.6, 2.7, 26.7, marker, { ry: Math.PI });

  // A glugging drip animation and a gentle boiler/fuse hum flicker.
  function update(dt, time) {
    const cyc = (time % 2.4) / 2.4;
    const fall = Math.min(1, cyc / 0.7);
    drip.position.y = 2.3 - fall * 2.14;
    drip.scale.setScalar(0.7 + fall * 0.5);
    const ring = Math.max(0, (cyc - 0.7) / 0.3);
    dripRing.scale.setScalar(0.25 + ring * 1.2);
    dripRing.material.color.setHex(0x6fc7c4);
    dripRing.material.opacity = 1;
    const pulse = 0.85 + 0.15 * Math.sin(time * 7.5);
    boilerLight.intensity = 10 * pulse;
    fuseLight.intensity = 7 * (0.85 + 0.15 * Math.sin(time * 11 + 1));
  }

  return {
    update,
    info: {
      floor: BASEMENT_FLOOR,
      ceilingY: BASEMENT.ceilingY,
      wallH: BASEMENT.wallH,
      cold: true,
      puddles: puddles.length,
      stains,
      pipes: 3,
      drip: { x: 10.5, z: 4.4, animated: true },
      cables,
      boiler: { x: -24.0, z: -22.2, hum: true },
      fuseBox: { x: 26.7, z: 15.4, hum: true },
      lights: 6
    }
  };
}

// ===================== Public factory =====================
export function createOfficeTower({ scene, sfx = null }) {
  const root = new THREE.Group();
  root.name = 'office-tower';
  scene.add(root);
  const T = makeToolkit();

  const floors = [];
  for (let level = 0; level < FLOOR_COUNT; level++) {
    const g = new THREE.Group();
    g.name = `tower-floor-${level}`;
    g.position.set(0, FLOOR_BASE[level], 0);
    root.add(g);
    floors.push(g);
  }

  const colliders = Array.from({ length: FLOOR_COUNT }, () => []);
  buildOperationsExtra(floors[0], T, colliders[0]);
  buildCorridorSigns(floors[0], T, colliders[0]);
  const launcher = buildLauncher(floors[0], T, colliders[0], FLOOR_BASE[0]);
  const shop = buildShop(floors[0], T, colliders[0], FLOOR_BASE[0]);
  buildLobby(floors[1], T, colliders[1]);
  buildBreakPrint(floors[2], T, colliders[2]);
  const basement = buildBasement(floors[BASEMENT_FLOOR], T, colliders[BASEMENT_FLOOR]);
  const meeting = buildMeetingRoom(floors[MEETING_ROOM.floor], T, colliders[MEETING_ROOM.floor], FLOOR_BASE[MEETING_ROOM.floor]);
  const armory = buildArmory(floors[ARMORY_ROOM.floor], T, colliders[ARMORY_ROOM.floor], FLOOR_BASE[ARMORY_ROOM.floor]);

  // Lift portal columns are solid on every floor, so the only way in is through the doors.
  const portalCols = [
    { minX: LIFT.x - 1.98, maxX: LIFT.x - 1.44, minZ: 21.56, maxZ: 22.3 },
    { minX: LIFT.x + 1.44, maxX: LIFT.x + 1.98, minZ: 21.56, maxZ: 22.3 },
    // The lift cabin walls are solid on every floor; only the doorway strip opens.
    { minX: LIFT.x - 1.82, maxX: LIFT.x - 1.44, minZ: LIFT.doorZ - 0.05, maxZ: 25.3 },
    { minX: LIFT.x + 1.44, maxX: LIFT.x + 1.82, minZ: LIFT.doorZ - 0.05, maxZ: 25.3 },
    { minX: LIFT.x - 1.82, maxX: LIFT.x + 1.82, minZ: 25.06, maxZ: 25.36 }
  ];
  for (const c of portalCols) {
    for (const list of colliders) list.push(c);
  }

  const api = { onFloorChange: null };
  const lift = createLift(scene, sfx, api);

  const talkAnchors = {
    1: { x: 2.8, y: FLOOR_BASE[1] + 2.75, z: -13.3 },
    2: { x: -13.6, y: FLOOR_BASE[2] + 2.5, z: -21.4 }
  };
  const anchors = {};
  for (const [level, p] of Object.entries(talkAnchors)) {
    anchors[level] = {
      getHeadWorld(target) { return target.set(p.x, p.y + Math.sin(performance.now() / 900) * 0.02, p.z); }
    };
  }

  let visibleFloor = 0;
  let time = 0;

  function showFloor(level) {
    visibleFloor = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
    floors.forEach((g, i) => { g.visible = i === visibleFloor; });
    root.visible = true;
  }

  function update(dt) {
    time += dt;
    lift.tick(dt, time);
    basement.update(dt, time);
    meeting.update(dt);
    armory.update(dt);
    launcher.update(dt);
    shop.update(dt);
  }

  /** Walk collision for floors 2 and 3 (local x/z, with the lift doorway handled by lift.blocksAt). */
  function collidesAt(level, x, z, R = 0.36) {
    if (level === 0) return false;
    if (x < -26.1 || x > 26.1 || z < -24.2 || z > 25.9) return true;
    const list = colliders[level] || [];
    for (const o of list) {
      if (x > o.minX - R && x < o.maxX + R && z > o.minZ - R && z < o.maxZ + R) return true;
    }
    return false;
  }

  function getTalkAnchor(level) {
    return anchors[level] || null;
  }

  // Add a walk collider to a floor (used for the live departments placed in the rooms).
  function addCollider(level, rect) {
    const l = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
    if (!rect) return;
    colliders[l].push(rect);
  }

  function dispose() {
    scene.remove(root);
    scene.remove(liftCarRoot);
  }

  // Merge repeated static floor geometry into shared meshes, one floor at a time.
  for (const g of floors) batchStatic(g);

  // Keep a reference to the lift car so dispose can remove it too.
  let liftCarRoot = null;
  scene.traverse((obj) => { if (obj.name === 'lift-car') liftCarRoot = obj; });

  showFloor(0);
  return {
    root,
    floors,
    lift,
    floor0Obstacles: colliders[0],
    meeting,
    armory,
    launcher,
    shop,
    basementInfo: { ...basement.info },
    breakArea: {
      floor: BREAK_AREA.floor,
      items: [...BREAK_AREA.items],
      couch: { ...BREAK_AREA.couch },
      vending: { ...BREAK_AREA.vending },
      cooler: { ...BREAK_AREA.cooler }
    },
    signs: CORRIDOR_SIGNS.map((s) => ({ ...s })),
    addCollider,
    collidesAt,
    showFloor,
    update,
    getTalkAnchor,
    dispose,
    get onFloorChange() { return api.onFloorChange; },
    set onFloorChange(fn) { api.onFloorChange = typeof fn === 'function' ? fn : null; },
    get floorsInfo() { return FLOOR_NAMES.map((name, level) => ({ level, name, short: FLOOR_SHORT[level], baseY: FLOOR_BASE[level] })); }
  };
}
