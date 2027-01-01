// Instanced desks, CRTs, chairs, mugs and paper stacks. Every prop except the desk top
// is a real cannon-es body, so the whole desk can be knocked over by a tool.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DESK_TOP, MONITOR_DX, SEAT_BACK } from './world.js';
import { FLOOR_COUNT } from './tower.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const TICKERS = {
  working: [
    '> compiling vibes...',
    '> counting beans...',
    '> asking the rubber duck...',
    '> warming up the hamster...',
    '> renaming variables...',
    '> googling "how to center a div"...',
    '> pushing to main (brave)...',
    '> thinking really hard...'
  ],
  waiting: ['> zzz...', '> waiting for a human...', '> dreaming of electric sheep...', '> holding my breath...'],
  idle: ['> idle...', '> nothing to do...', '> waiting for a task...', '> staring at the wall...'],
  done: ['> task complete. coffee time.', '> shipped it. mostly.', '> done. do not ask again.', '> victory dance (seated)...'],
  failed: ['> ERROR: too much genius.', '> ERROR: context window fell out.', '> ERROR: task failed successfully.', '> ERROR: have you tried turning it off?']
};

const STATUS_COLORS = {
  working: '#8dff8d',
  waiting: '#ffe066',
  idle: '#ffb86b',
  done: '#7fd8ff',
  failed: '#ff7b7b'
};
const STATUS_LABELS = {
  working: 'WORKING',
  waiting: 'WAITING',
  idle: 'IDLE',
  done: 'DONE',
  failed: 'FAILED'
};

function rbox(w, h, d, radius = 0.06, seg = 2) {
  const r = Math.min(radius, Math.min(w, h, d) * 0.45);
  return r > 0.002 ? new RoundedBoxGeometry(w, h, d, seg, r) : new THREE.BoxGeometry(w, h, d);
}

function merge(geos) {
  const g = mergeGeometries(geos, false);
  for (const part of geos) part.dispose();
  if (!g) throw new Error('Could not merge prop geometry.');
  return g;
}

function fitLine(ctx, text, maxWidth) {
  let out = String(text || '');
  if (ctx.measureText(out).width <= maxWidth) return out;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

function wrapChars(ctx, text, maxWidth, maxLines) {
  const chars = [...String(text || '').replace(/\s+/g, ' ').trim()];
  const lines = [];
  let line = '';
  let consumed = 0;
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = chars[i];
      if (lines.length === maxLines) {
        consumed = i;
        break;
      }
    } else {
      line = test;
    }
    consumed = i + 1;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && consumed < chars.length) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

function drawScreen(screen, spot, info) {
  const { ctx, canvas } = screen;
  const w = canvas.width;
  const h = canvas.height;
  const mood = ['working', 'waiting', 'done', 'failed', 'idle'].includes(info.mood) ? info.mood : 'working';
  const color = STATUS_COLORS[mood];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // CRT background with a soft green glow.
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.5, w * 0.75);
  grad.addColorStop(0, mood === 'failed' ? '#2b0d10' : '#0d2a13');
  grad.addColorStop(1, '#030b05');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Status row.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(18, 20, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 15px ui-monospace, "Courier New", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const statusText = info.awake ? 'AWAKE!' : STATUS_LABELS[mood];
  ctx.fillStyle = color;
  ctx.fillText(fitLine(ctx, statusText, info.stamp ? 135 : 190), 30, 21);

  // Chat title: the important bit, big and green.
  ctx.fillStyle = '#c4ffbd';
  ctx.font = '700 24px ui-monospace, "Courier New", monospace';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const titleLines = wrapChars(ctx, info.title || 'Untitled chat', info.stamp ? w - 168 : w - 28, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, 14, 40 + i * 27));

  // Divider.
  ctx.fillStyle = 'rgba(110, 255, 130, 0.3)';
  ctx.fillRect(14, 98, w - 28, 2);

  // Animated ticker.
  ctx.font = '700 16px ui-monospace, "Courier New", monospace';
  ctx.fillStyle = '#68e77a';
  ctx.fillText(fitLine(ctx, info.ticker || '> working...', w - 28), 14, 109);

  // Last message snippet.
  ctx.font = '600 14px ui-monospace, "Courier New", monospace';
  ctx.fillStyle = '#4fc765';
  const snippet = info.lastMessage ? `"${info.lastMessage}"` : '> no gossip yet...';
  const snippetLines = wrapChars(ctx, snippet, w - 28, 2);
  snippetLines.forEach((line, i) => ctx.fillText(line, 14, 139 + i * 19));

  // Stamp ribbon.
  if (info.stamp) {
    ctx.save();
    ctx.translate(w - 78, 34);
    ctx.rotate(-0.09);
    ctx.fillStyle = info.stamp === 'PROMOTED' ? '#2fa95f' : '#d63545';
    ctx.strokeStyle = '#06130a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-68, -15, 136, 30, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 16px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.stamp, 0, 1);
    ctx.restore();
  }

  if (mood === 'failed' && !info.stamp) {
    ctx.fillStyle = 'rgba(255, 80, 80, 0.85)';
    ctx.font = '900 18px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('ERROR', w - 14, 14);
  } else if (mood === 'waiting' && !info.stamp) {
    ctx.fillStyle = 'rgba(180, 230, 255, 0.8)';
    ctx.font = '900 18px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('z z z', w - 14, 14);
  }

  // Scan lines and glass edge.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 2);
  ctx.strokeStyle = 'rgba(160, 255, 170, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  screen.texture.needsUpdate = true;
}

function makeScreen(spot, root) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 208;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.429), material);
  mesh.renderOrder = 3;
  root.add(mesh);
  const screen = {
    mesh,
    canvas,
    ctx,
    texture,
    paint(info) {
      drawScreen(screen, spot, info);
    },
    setFlicker(v) {
      material.color.setRGB(v, v, v);
    }
  };
  return screen;
}

function staleHoursFrom(updated) {
  const t = Date.parse(updated || '');
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 3600000));
}

function staleText(hours) {
  if (hours === null || hours === undefined) return 'no move time';
  if (hours < 1) return 'under 1 h since last move';
  return `${hours} h since last move`;
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 180;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 96, 8, 128, 96, 120);
  g.addColorStop(0, 'rgba(150, 245, 235, 0.9)');
  g.addColorStop(0.45, 'rgba(80, 180, 176, 0.42)');
  g.addColorStop(1, 'rgba(20, 60, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 180);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStaleTag(spot, root) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.21), material);
  const baseY = Number(spot.baseY) || 0;
  mesh.position.set(spot.x, DESK_TOP - 0.2 + baseY, spot.deskZ + 0.44);
  mesh.renderOrder = 2;
  mesh.name = `stale-tag-${spot.index}`;
  root.add(mesh);
  const state = { hours: staleHoursFrom(spot.chat.updated), text: '' };
  function paint(hours) {
    state.hours = hours;
    state.text = staleText(hours);
    ctx.fillStyle = '#102224';
    ctx.fillRect(0, 0, 512, 144);
    ctx.strokeStyle = '#5fbdb6';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 502, 134);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const big = hours === null ? '?' : hours < 1 ? '<1' : String(hours);
    ctx.fillStyle = '#9cefe6';
    ctx.font = '900 64px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(big, 116, 74);
    ctx.fillStyle = '#d9f7f3';
    ctx.font = '900 30px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(hours !== null && hours < 1 ? 'HOUR' : 'HOURS', 116, 118);
    ctx.textAlign = 'left';
    ctx.font = '800 28px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText('SINCE LAST', 224, 54);
    ctx.fillText('MOVE', 224, 94);
    texture.needsUpdate = true;
  }
  paint(state.hours);
  return { mesh, texture, material, state, paint };
}

function makePlate(spot, root) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath();
  ctx.roundRect(4, 4, w - 8, h - 8, 22);
  ctx.fill();
  ctx.strokeStyle = '#1f2340';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.fillStyle = spot.style.main;
  ctx.beginPath();
  ctx.roundRect(18, 18, 20, h - 36, 8);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Worker name on the top line, job on the line below it.
  const name = String(spot.workerName || 'Office Worker');
  const job = String(spot.job || spot.chat.title || 'AI Worker');
  let size = 46;
  while (size > 22) {
    ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
    if (ctx.measureText(name).width <= w - 110) break;
    size -= 2;
  }
  ctx.font = `900 ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = '#1f2340';
  ctx.fillText(fitLine(ctx, name, w - 110), w / 2 + 16, 46);
  let jobSize = 26;
  while (jobSize > 15) {
    ctx.font = `800 ${jobSize}px "Trebuchet MS", Verdana, sans-serif`;
    if (ctx.measureText(job).width <= w - 110) break;
    jobSize -= 1;
  }
  ctx.font = `800 ${jobSize}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.fillStyle = '#4a4560';
  ctx.fillText(fitLine(ctx, job, w - 110), w / 2 + 16, 94);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.27), material);
  mesh.position.set(spot.x, DESK_TOP + 0.155 + (Number(spot.baseY) || 0), spot.deskZ + 0.47);
  mesh.rotation.x = -0.5;
  mesh.renderOrder = 2;
  mesh.name = `desk-sign-${spot.index}`;
  root.add(mesh);
  return { mesh, texture, material };
}

export class PropSystem {
  constructor(scene, physicsWorld, layout) {
    this.scene = scene;
    this.world = physicsWorld;
    this.layout = layout;
    this.spots = layout.spots;
    this.root = new THREE.Group();
    this.root.name = 'props';
    scene.add(this.root);
    this.staticBodies = [];
    this.bodies = { monitor: [], chair: [], mug: [], paper: [] };
    this.initial = { monitor: [], chair: [], mug: [], paper: [] };
    this.screenMeshes = [];
    this.plateMeshes = [];
    this.paperHeights = [];
    this.tmp = new THREE.Object3D();
    this.tmpMat = new THREE.Matrix4();
    this.tmpMat2 = new THREE.Matrix4();
    this.tmpPos = new THREE.Vector3();
    this.tmpQuat = new THREE.Quaternion();
    this.tmpScale = new THREE.Vector3();
    this.disposed = false;

    const count = this.spots.length;
    this.count = count;
    // Props live in one group per floor, so only the current floor is drawn.
    this.floorRoots = [];
    for (let f = 0; f < FLOOR_COUNT; f++) {
      const fg = new THREE.Group();
      fg.name = `props-floor-${f}`;
      this.root.add(fg);
      this.floorRoots.push(fg);
    }
    this.floorCounts = Array.from({ length: FLOOR_COUNT }, (_, f) => this.spots.filter((s) => (s.floor || 0) === f).length);
    this.floorCursor = Array.from({ length: FLOOR_COUNT }, () => 0);
    this.localIndex = new Array(count).fill(0);
    this.shownFloor = 0;

    // ---------- Geometries ----------
    const deskGeo = merge([
      rbox(1.72, 0.12, 0.84, 0.045).translate(0, 0, 0),
      rbox(0.15, 0.94, 0.7, 0.035).translate(-0.71, -0.53, 0),
      rbox(0.15, 0.94, 0.7, 0.035).translate(0.71, -0.53, 0),
      rbox(1.26, 0.32, 0.06, 0.03).translate(0, -0.3, -0.36)
    ]);
    const kbBaseGeo = rbox(0.86, 0.06, 0.3, 0.025);
    const keyParts = [];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 9; col++) {
        keyParts.push(new THREE.BoxGeometry(0.078, 0.035, 0.068).translate(-0.36 + col * 0.09, 0, -0.082 + row * 0.082));
      }
    }
    const kbKeysGeo = merge(keyParts);
    const monitorGeo = merge([
      rbox(0.84, 0.62, 0.5, 0.075, 3),
      rbox(0.52, 0.08, 0.38, 0.035).translate(0, -0.345, 0.02),
      rbox(0.5, 0.38, 0.25, 0.065).translate(0, 0.02, -0.3)
    ]);
    const chairGeo = merge([
      rbox(0.68, 0.14, 0.66, 0.06).translate(0, 0.12, 0),
      rbox(0.68, 0.58, 0.14, 0.06).translate(0, 0.44, -0.29),
      rbox(0.13, 0.4, 0.13, 0.03).translate(0, -0.24, 0),
      rbox(0.6, 0.09, 0.6, 0.04).translate(0, -0.46, 0)
    ]);
    const mugGeo = merge([
      new THREE.CylinderGeometry(0.13, 0.11, 0.24, 12),
      new THREE.TorusGeometry(0.085, 0.032, 6, 10, Math.PI).rotateZ(-Math.PI / 2).translate(0.145, 0, 0)
    ]);
    const paperGeo = rbox(0.34, 1.0, 0.46, 0.035).translate(0, 0.5, 0);
    // xQc-style desk extras: a glowing PC tower and a small plant at every desk.
    const towerCaseGeo = merge([
      rbox(0.26, 0.46, 0.36, 0.035),
      rbox(0.3, 0.05, 0.4, 0.02).translate(0, -0.14, 0)
    ]);
    const towerGlowGeo = merge([
      rbox(0.16, 0.28, 0.025, 0.012).translate(0, 0.02, -0.181),
      rbox(0.025, 0.32, 0.24, 0.012).translate(0.132, 0, 0),
      rbox(0.16, 0.025, 0.28, 0.012).translate(0, 0.232, 0)
    ]);
    const plantPotGeo = new THREE.CylinderGeometry(0.08, 0.06, 0.11, 12);
    const plantLeafGeo = merge([
      new THREE.SphereGeometry(0.085, 10, 8).translate(0, 0.14, 0),
      new THREE.SphereGeometry(0.06, 10, 8).translate(-0.075, 0.105, 0.02),
      new THREE.SphereGeometry(0.06, 10, 8).translate(0.07, 0.11, -0.02),
      new THREE.SphereGeometry(0.055, 10, 8).translate(0.01, 0.195, 0.03)
    ]);

    this.geometries = [deskGeo, kbBaseGeo, kbKeysGeo, monitorGeo, chairGeo, mugGeo, paperGeo, towerCaseGeo, towerGlowGeo, plantPotGeo, plantLeafGeo];
    this.materials = {};

    const lambert = (color) => new THREE.MeshLambertMaterial({ color });
    const matWhite = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.materials = {
      desk: lambert('#edc98f'),
      kbBase: lambert('#3d3550'),
      kbKeys: lambert('#fff1c9'),
      monitor: lambert('#eadcc0'),
      chairTint: matWhite,
      mugTint: matWhite,
      paperTint: matWhite,
      towerCase: lambert('#262a44'),
      towerGlow: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      deskTint: new THREE.MeshLambertMaterial({ color: 0xffffff })
    };

    const makeInstanced = (floor, geo, material, name, { cast = true, receive = false, dynamic = true } = {}) => {
      const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, this.floorCounts[floor]));
      mesh.count = this.floorCounts[floor];
      mesh.name = `${name}-floor-${floor}`;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      mesh.frustumCulled = false;
      if (dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.floorRoots[floor].add(mesh);
      return mesh;
    };
    const makeFloorSet = (geo, material, name, opts) => Array.from({ length: FLOOR_COUNT }, (_, f) => makeInstanced(f, geo, material, name, opts));

    this.deskIM = makeFloorSet(deskGeo, this.materials.desk, 'desks', { receive: true, dynamic: false });
    this.kbBaseIM = makeFloorSet(kbBaseGeo, this.materials.kbBase, 'keyboardBases', { cast: false, dynamic: false });
    this.kbKeysIM = makeFloorSet(kbKeysGeo, this.materials.kbKeys, 'keyboardKeys', { cast: false, dynamic: false });
    this.monitorsIM = makeFloorSet(monitorGeo, this.materials.monitor, 'monitors');
    this.chairsIM = makeFloorSet(chairGeo, this.materials.chairTint, 'chairs');
    this.mugsIM = makeFloorSet(mugGeo, this.materials.mugTint, 'mugs');
    this.papersIM = makeFloorSet(paperGeo, this.materials.paperTint, 'papers');
    this.towersIM = makeFloorSet(towerCaseGeo, this.materials.towerCase, 'pcTowers', { dynamic: false });
    this.towerGlowsIM = makeFloorSet(towerGlowGeo, this.materials.towerGlow, 'pcTowerGlows', { cast: false, dynamic: false });
    this.plantPotsIM = makeFloorSet(plantPotGeo, this.materials.deskTint, 'deskPlantPots', { dynamic: false });
    this.plantLeavesIM = makeFloorSet(plantLeafGeo, this.materials.deskTint, 'deskPlants', { dynamic: false });

    const chairColors = ['#ef4455', '#ff9f43', '#4b8dff', '#18b6ad', '#8458ff', '#ff5d8f'];
    const mugColors = ['#ef4455', '#ffd447', '#4b8dff', '#18b6ad', '#ff8a3d', '#8458ff'];
    const paperColors = ['#fff6df', '#f9efd4', '#fff9e8', '#f4e8ca'];
    const towerColors = ['#39e6ff', '#ff4fd8', '#ffb347', '#57ff8a', '#9b7bff', '#ff7a59'];
    const potColors = ['#e07a45', '#2fa9a4', '#ffd447', '#fffaf0', '#8c63ff'];
    const leafColors = ['#3fbf6b', '#2fa95f', '#57d68a', '#1f8f4b'];
    this.deskExtras = [];
    this.pulseT = 0;
    this.tmpColor = new THREE.Color();

    // ---------- Per-desk setup ----------
    for (let i = 0; i < count; i++) {
      const spot = this.spots[i];
      const f = spot.floor || 0;
      const li = this.floorCursor[f]++;
      this.localIndex[i] = li;
      const { x, deskZ } = spot;
      const baseY = Number(spot.baseY) || 0;
      const chairZ = deskZ - SEAT_BACK;
      const monitorX = x + MONITOR_DX;

      // Desk visual (static) and collision slab.
      this.tmp.position.set(x, DESK_TOP - 0.06 + baseY, deskZ);
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.updateMatrix();
      this.deskIM[f].setMatrixAt(li, this.tmp.matrix);
      this.tmp.position.set(x + 0.38, DESK_TOP + 0.03 + baseY, deskZ - 0.27);
      this.tmp.updateMatrix();
      this.kbBaseIM[f].setMatrixAt(li, this.tmp.matrix);
      this.tmp.position.set(x + 0.38, DESK_TOP + 0.082 + baseY, deskZ - 0.27);
      this.tmp.updateMatrix();
      this.kbKeysIM[f].setMatrixAt(li, this.tmp.matrix);

      // Glowing PC tower (right side of the desk) and a small plant by it.
      const towerX = x + 0.67;
      const towerY = DESK_TOP + 0.23 + baseY;
      const towerZ = deskZ + 0.09;
      const plantX = x + 0.66;
      const plantY = DESK_TOP + 0.056 + baseY;
      const plantZ = deskZ + 0.34;
      this.tmp.position.set(towerX, towerY, towerZ);
      this.tmp.updateMatrix();
      this.towersIM[f].setMatrixAt(li, this.tmp.matrix);
      this.towerGlowsIM[f].setMatrixAt(li, this.tmp.matrix);
      this.tmp.position.set(plantX, plantY, plantZ);
      this.tmp.updateMatrix();
      this.plantPotsIM[f].setMatrixAt(li, this.tmp.matrix);
      this.plantLeavesIM[f].setMatrixAt(li, this.tmp.matrix);
      const glowColor = towerColors[i % towerColors.length];
      this.towerGlowsIM[f].setColorAt(li, this.tmpColor.set(glowColor));
      this.plantPotsIM[f].setColorAt(li, new THREE.Color(potColors[(i + spot.dept.index) % potColors.length]));
      this.plantLeavesIM[f].setColorAt(li, new THREE.Color(leafColors[(i * 2 + 1) % leafColors.length]));
      this.deskExtras.push({
        index: i,
        title: spot.chat.title,
        floor: spot.floor || 0,
        tower: [towerX, towerY, towerZ],
        glow: [towerX, towerY, towerZ - 0.181],
        plant: [plantX, plantY, plantZ],
        keyboard: [x + 0.38, DESK_TOP + 0.082 + baseY, deskZ - 0.27],
        cup: [x - 0.64, DESK_TOP + 0.12 + baseY, deskZ + 0.18],
        color: glowColor,
        pulse: 1
      });

      const slab = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(0.86, 0.06, 0.42)) });
      slab.position.set(x, DESK_TOP - 0.06 + baseY, deskZ);
      this.world.addBody(slab);
      this.staticBodies.push(slab);

      // Screen and plate.
      const floorRoot = this.floorRoots[f] || this.root;
      spot.screen = makeScreen(spot, floorRoot);
      this.screenMeshes.push(spot.screen.mesh);
      spot.plate = makePlate(spot, floorRoot);
      this.plateMeshes.push(spot.plate.mesh);

      // Basement desks: the monitor faces the wall away from the worker, and its glow
      // lands on the wall behind the desk. A tag shows how many hours since the chat moved.
      if (spot.basement) {
        if (!this.glowTexture) this.glowTexture = makeGlowTexture();
        const glow = new THREE.Mesh(
          new THREE.PlaneGeometry(2.5, 1.75),
          new THREE.MeshBasicMaterial({ map: this.glowTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
        );
        glow.position.set(spot.x, baseY + 1.42, spot.wallZ - 0.015);
        glow.rotation.y = Math.PI;
        glow.name = `wall-glow-${i}`;
        glow.renderOrder = 1;
        floorRoot.add(glow);
        spot.wallGlow = glow;
        const tag = makeStaleTag(spot, floorRoot);
        spot.staleTag = tag;
        spot.staleHours = tag.state.hours;
        if (!this.basementMonitors) this.basementMonitors = [];
        this.basementMonitors.push(i);
      }

      // Paper stack progress.
      spot.paperInitial = 0.14 + ((i * 7) % 6) * 0.045;
      spot.paperProgress = spot.paperInitial;
      spot.paperHeight = 0.12 + spot.paperProgress * 0.58;

      // Monitor body.
      const monitor = this.makeBody({
        type: 'monitor',
        half: [0.43, 0.39, 0.32],
        mass: 8.5,
        pos: [monitorX, DESK_TOP + 0.39 + baseY, deskZ + 0.12],
        linDamp: 0.12,
        angDamp: 0.3
      });
      this.bodies.monitor.push(monitor);

      // Chair body.
      const chair = this.makeBody({
        type: 'chair',
        half: [0.36, 0.5, 0.36],
        mass: 5,
        pos: [spot.seatX, 0.5 + baseY, chairZ],
        linDamp: 0.16,
        angDamp: 0.42
      });
      this.bodies.chair.push(chair);
      this.chairsIM[f].setColorAt(li, new THREE.Color(chairColors[(i + spot.dept.index) % chairColors.length]));

      // Mug body.
      const mug = this.makeBody({
        type: 'mug',
        half: [0.12, 0.12, 0.12],
        mass: 0.38,
        pos: [x - 0.64, DESK_TOP + 0.12 + baseY, deskZ + 0.18],
        linDamp: 0.08,
        angDamp: 0.2
      });
      this.bodies.mug.push(mug);
      this.mugsIM[f].setColorAt(li, new THREE.Color(mugColors[(i * 3 + 1) % mugColors.length]));

      // Paper stack body (taller than the visual pile so it tips like a chunky block).
      const paper = this.makeBody({
        type: 'paper',
        half: [0.17, 0.35, 0.23],
        mass: 0.42,
        pos: [x - 0.69, DESK_TOP + 0.35 + baseY, deskZ - 0.22],
        linDamp: 0.09,
        angDamp: 0.34
      });
      this.bodies.paper.push(paper);
      this.papersIM[f].setColorAt(li, new THREE.Color(paperColors[i % paperColors.length]));
    }

    const flat = (arr) => arr.flatMap((im) => (Array.isArray(im) ? im : [im]));
    for (const im of flat([this.chairsIM, this.mugsIM, this.papersIM, this.towerGlowsIM, this.plantPotsIM, this.plantLeavesIM])) {
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    for (const im of flat([this.deskIM, this.kbBaseIM, this.kbKeysIM, this.towersIM, this.towerGlowsIM, this.plantPotsIM, this.plantLeavesIM])) {
      im.instanceMatrix.needsUpdate = true;
    }
    this.setFloor(0);
    this.sync(0);
  }

  makeBody({ type, half, mass, pos, linDamp, angDamp }) {
    const body = new CANNON.Body({
      mass,
      shape: new CANNON.Box(new CANNON.Vec3(half[0], half[1], half[2])),
      linearDamping: linDamp,
      angularDamping: angDamp
    });
    body.position.set(pos[0], pos[1], pos[2]);
    body.allowSleep = true;
    body.sleepSpeedLimit = 0.16;
    body.sleepTimeLimit = 0.5;
    body.updateMassProperties();
    this.world.addBody(body);
    body.sleep();
    const rec = {
      type,
      body,
      initial: { pos: new CANNON.Vec3(pos[0], pos[1], pos[2]), quat: new CANNON.Quaternion(0, 0, 0, 1) },
      half
    };
    if (type === 'monitor') this.initial.monitor.push(rec.initial);
    return rec;
  }

  /** Paint a worker's CRT screen. */
  paintScreen(index, info) {
    const screen = this.spots[index]?.screen;
    if (!screen) return;
    screen.paint(info);
  }

  tickerFor(index, mood, tick = 0) {
    const list = TICKERS[mood] || TICKERS.waiting;
    return list[(index + Math.floor(tick)) % list.length];
  }

  sync(dt) {
    if (this.disposed) return;
    const count = this.count;
    if (!count) return;
    const ONE = new THREE.Vector3(1, 1, 1);
    const regular = [
      ['monitor', this.monitorsIM],
      ['chair', this.chairsIM],
      ['mug', this.mugsIM]
    ];
    for (const [type, ims] of regular) {
      const list = this.bodies[type];
      for (let i = 0; i < count; i++) {
        const body = list[i].body;
        const f = this.spots[i].floor || 0;
        this.tmpPos.set(body.position.x, body.position.y, body.position.z);
        this.tmpQuat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, ONE);
        ims[f].setMatrixAt(this.localIndex[i], this.tmpMat);
      }
      for (const im of ims) im.instanceMatrix.needsUpdate = true;
    }

    // Paper piles grow while their worker types.
    const papers = this.bodies.paper;
    for (let i = 0; i < count; i++) {
      const spot = this.spots[i];
      if (dt > 0 && spot.paperActive && spot.paperProgress < 1) {
        spot.paperProgress = Math.min(1, spot.paperProgress + dt * 0.028);
        spot.paperHeight = 0.12 + spot.paperProgress * 0.58;
      } else if (!spot.paperHeight) {
        spot.paperHeight = 0.12 + spot.paperProgress * 0.58;
      }
      const body = papers[i].body;
      this.tmpPos.set(body.position.x, body.position.y, body.position.z);
      this.tmpQuat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, ONE);
      this.tmpMat2.makeScale(1, spot.paperHeight, 1);
      this.tmpMat2.setPosition(0, -0.35, 0);
      this.tmpMat.multiply(this.tmpMat2);
      this.papersIM[spot.floor || 0].setMatrixAt(this.localIndex[i], this.tmpMat);
    }
    for (const im of this.papersIM) im.instanceMatrix.needsUpdate = true;

    // PC tower lights pulse gently, each desk on its own soft phase.
    this.pulseT += Math.max(0, Number(dt) || 0);
    for (let i = 0; i < count; i++) {
      const extra = this.deskExtras[i];
      const f = this.spots[i].floor || 0;
      const li = this.localIndex[i];
      const pulse = 0.72 + 0.28 * Math.sin(this.pulseT * 2.1 + i * 0.83);
      extra.pulse = Number(pulse.toFixed(3));
      this.towerGlowsIM[f].setColorAt(li, this.tmpColor.set(extra.color).multiplyScalar(0.45 + 0.55 * pulse));
    }
    for (const im of this.towerGlowsIM) if (im.instanceColor) im.instanceColor.needsUpdate = true;

    // Screens ride on their monitor bodies.
    for (let i = 0; i < count; i++) {
      const screen = this.spots[i].screen;
      if (!screen) continue;
      const body = this.bodies.monitor[i].body;
      this.tmpQuat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      this.tmpPos.set(0, 0.03, 0.258).applyQuaternion(this.tmpQuat);
      screen.mesh.position.set(body.position.x + this.tmpPos.x, body.position.y + this.tmpPos.y, body.position.z + this.tmpPos.z);
      screen.mesh.quaternion.copy(this.tmpQuat);
    }
  }

  /** Show only the prop group for the current floor. */
  setFloor(level) {
    const f = clamp(Math.round(Number(level) || 0), 0, FLOOR_COUNT - 1);
    this.shownFloor = f;
    for (let i = 0; i < this.floorRoots.length; i++) this.floorRoots[i].visible = i === f;
  }

  /** Update the hours-since-move tag on a basement desk from the fresh chat data. */
  updateStaleTag(spot, updated) {
    if (!spot || !spot.staleTag) return;
    const hours = staleHoursFrom(updated);
    spot.staleTag.paint(hours);
    spot.staleHours = hours;
  }

  /** Basement monitor facing and wall glow data, for the headless checks. */
  getBasementMonitors() {
    const out = [];
    const indices = this.basementMonitors || [];
    const normal = new THREE.Vector3();
    const toWorker = new THREE.Vector3();
    for (const i of indices) {
      const spot = this.spots[i];
      if (!spot || !spot.screen) continue;
      const monitor = this.bodies.monitor[i].body;
      normal.set(0, 0, 1).applyQuaternion(spot.screen.mesh.quaternion);
      toWorker.set(spot.seatX - monitor.position.x, 0, spot.seatZ - monitor.position.z);
      const len = toWorker.length() || 1;
      const dot = (normal.x * toWorker.x + normal.y * toWorker.y + normal.z * toWorker.z) / len;
      out.push({
        index: i,
        id: spot.key,
        title: spot.chat.title,
        monitor: [monitor.position.x, monitor.position.y, monitor.position.z],
        screen: [spot.screen.mesh.position.x, spot.screen.mesh.position.y, spot.screen.mesh.position.z],
        facing: [normal.x, normal.y, normal.z],
        worker: [spot.seatX, (Number(spot.baseY) || 0) + 1.24, spot.seatZ],
        dot,
        wallZ: spot.wallZ,
        glow: Boolean(spot.wallGlow && spot.wallGlow.visible),
        glowPos: spot.wallGlow ? [spot.wallGlow.position.x, spot.wallGlow.position.y, spot.wallGlow.position.z] : null,
        deskSign: Boolean(spot.plate && spot.plate.mesh.visible),
        hours: spot.staleTag ? spot.staleTag.state.hours : null,
        staleText: spot.staleTag ? spot.staleTag.state.text : '',
        floor: spot.floor
      });
    }
    return out;
  }

  wakeBody(body) {
    if (body.sleepState !== CANNON.Body.AWAKE) body.wakeUp();
  }

  hitProp(ref, dir, power) {
    const k = clamp(power, 0.5, 1.2);
    const d = dir || new THREE.Vector3(0, 0, 1);
    const r = (n) => (Math.random() - 0.5) * n;
    const body = ref.body;
    this.wakeBody(body);
    const imp = new CANNON.Vec3();
    const rel = new CANNON.Vec3(r(0.16), 0.12, r(0.16));
    if (ref.prop === 'monitor') {
      imp.set(d.x * 8 * k + r(2), 2.2 * k, d.z * 7 * k + r(2));
    } else if (ref.prop === 'chair') {
      imp.set(d.x * 5.6 * k + r(1.2), 2.2 * k, d.z * 5.6 * k + r(1.2));
    } else if (ref.prop === 'mug') {
      imp.set(d.x * 1.8 * k + r(0.8), 1.9 * k, d.z * 1.8 * k + r(0.8));
    } else {
      imp.set(d.x * 1.5 * k + r(0.9), 1.8 * k, d.z * 1.5 * k + r(0.9));
      this.resetPaperProgress(ref.index);
    }
    body.applyImpulse(imp, rel);
  }

  /** Knock over all four props at a desk when its worker gets hit. */
  knockSpot(spot, dir, power) {
    const i = spot.index;
    const k = clamp(power, 0.25, 1.25);
    const d = dir || new THREE.Vector3(0, 0, 1);
    const r = (n) => (Math.random() - 0.5) * n;
    const apply = (body, ix, iy, iz, rx = 0.12, ry = 0.14, rz = 0.12) => {
      this.wakeBody(body);
      body.applyImpulse(new CANNON.Vec3(ix, iy, iz), new CANNON.Vec3(r(rx), ry, r(rz)));
    };
    // Chair shoots out behind the worker.
    const chair = this.bodies.chair[i].body;
    apply(chair, -d.x * 5.4 * k + r(0.8), 2.0 * k, -d.z * 5.4 * k + r(0.8), 0.14, 0.3, 0.14);
    // Monitor tips over the back of the desk.
    const monitor = this.bodies.monitor[i].body;
    apply(monitor, d.x * 7.8 * k + r(2.4), 2.0 * k + 0.4, d.z * 5.5 * k + r(2.0), 0.16, 0.32, 0.16);
    // Mug pops into the air.
    const mug = this.bodies.mug[i].body;
    apply(mug, d.x * 1.6 * k + r(1.1), 2.0 * k + 0.3, d.z * 1.4 * k + r(1.1), 0.12, 0.12, 0.12);
    // Paper pile bursts into a confetti of sheets.
    const paper = this.bodies.paper[i].body;
    apply(paper, d.x * 1.5 * k + r(1.3), 2.1 * k + 0.2, d.z * 1.2 * k + r(1.3), 0.12, 0.12, 0.12);
    this.resetPaperProgress(i);
  }

  resetPaperProgress(i) {
    const spot = this.spots[i];
    if (!spot) return;
    spot.paperProgress = spot.paperInitial;
    spot.paperHeight = 0.12 + spot.paperProgress * 0.58;
  }

  resetBody(type, i) {
    const rec = this.bodies[type]?.[i];
    if (!rec) return;
    const body = rec.body;
    body.position.copy(rec.initial.pos);
    body.quaternion.copy(rec.initial.quat);
    body.velocity.set(0, 0, 0);
    body.angularVelocity.set(0, 0, 0);
    body.force.set(0, 0, 0);
    body.torque.set(0, 0, 0);
    body.aabbNeedsUpdate = true;
    body.sleep();
    if (type === 'paper') this.resetPaperProgress(i);
  }

  resetChair(spot) {
    if (!spot) return;
    this.resetBody('chair', spot.index);
  }

  resetAll() {
    for (const type of ['monitor', 'chair', 'mug', 'paper']) {
      for (let i = 0; i < this.count; i++) this.resetBody(type, i);
    }
    this.sync(0);
  }

  /** Aim points for every physical prop, for tool targeting. */
  getPropTargets() {
    const out = [];
    for (let i = 0; i < this.count; i++) {
      const spot = this.spots[i];
      for (const type of ['monitor', 'chair', 'mug', 'paper']) {
        const rec = this.bodies[type][i];
        const b = rec.body;
        let y = b.position.y;
        if (type === 'paper') y = b.position.y - 0.35 + spot.paperHeight * 0.55;
        if (type === 'chair') y = b.position.y + 0.2;
        out.push({
          kind: 'prop',
          prop: type,
          index: i,
          spot,
          body: b,
          ref: { prop: type, body: b, index: i },
          point: new THREE.Vector3(b.position.x, y, b.position.z)
        });
      }
    }
    return out;
  }

  /** Every desk's extras: glowing PC tower, small plant, keyboard and coffee cup. */
  getDeskSummary() {
    const total = (arr) => (arr ? arr.reduce((n, im) => n + im.count, 0) : 0);
    return {
      count: this.count,
      towers: total(this.towersIM),
      glowPanels: total(this.towerGlowsIM),
      plants: total(this.plantLeavesIM),
      keyboards: total(this.kbBaseIM),
      cups: total(this.mugsIM),
      items: this.deskExtras.map((d) => ({ ...d, tower: [...d.tower], glow: [...d.glow], plant: [...d.plant], keyboard: [...d.keyboard], cup: [...d.cup] }))
    };
  }

  getPropWorld(prop, i, target = new THREE.Vector3()) {
    const rec = this.bodies[prop]?.[i];
    if (!rec) return target.set(this.spots[i].x, 1.2, this.spots[i].deskZ);
    const b = rec.body;
    if (prop === 'paper') return target.set(b.position.x, b.position.y - 0.35 + this.spots[i].paperHeight * 0.55, b.position.z);
    return target.set(b.position.x, b.position.y + (prop === 'chair' ? 0.2 : 0), b.position.z);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const type of ['monitor', 'chair', 'mug', 'paper']) {
      for (const rec of this.bodies[type]) this.world.removeBody(rec.body);
    }
    for (const body of this.staticBodies) this.world.removeBody(body);
    this.scene.remove(this.root);
    this.root.traverse((obj) => {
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
    this.staticBodies.length = 0;
    this.deskExtras = [];
    for (const key of Object.keys(this.bodies)) this.bodies[key].length = 0;
    this.spots = [];
  }
}
