// Build mode: a simple sandbox tray. Place things on the floor, select them, move them,
// turn them with Q and E, or bin them. Agent workers are real Worker instances that can be
// renamed, moved, turned, talked to with the desk panel and targeted by the meeting buttons.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Worker } from './worker.js';

export const BUILD_ITEMS = [
  { kind: 'chair', label: 'Chair' },
  { kind: 'desk', label: 'Desk' },
  { kind: 'plant', label: 'Plant' },
  { kind: 'box', label: 'Box' },
  { kind: 'pc', label: 'PC Tower' },
  { kind: 'couch', label: 'Couch' },
  { kind: 'agent', label: 'Agent Worker' }
];

const INK = '#1f2340';
const TURN_STEP = Math.PI / 4;
export const BUILD_STORAGE_KEY = 'aiSlaves3d.build.v1';
const FLOOR_MIN = 0;
const FLOOR_MAX = 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const lambertCache = new Map();
function lam(hex) {
  if (lambertCache.has(hex)) return lambertCache.get(hex);
  const m = new THREE.MeshLambertMaterial({ color: hex });
  lambertCache.set(hex, m);
  return m;
}

function addBox(group, w, h, d, color, x, y, z, opts = {}) {
  const radius = Math.min(opts.r ?? 0.06, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const geo = radius > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, radius) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, opts.mat || lam(color));
  mesh.position.set(x, y, z);
  if (opts.rotZ) mesh.rotation.z = opts.rotZ;
  mesh.castShadow = opts.shadow !== false;
  group.add(mesh);
  return mesh;
}

function addBall(group, radius, color, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), lam(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function addLeg(group, radius, height, color, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 8), lam(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

function boundsFor(floor) {
  return floor === 0
    ? { minX: -26.5, maxX: 26.5, minZ: -25.5, maxZ: 25.5 }
    : { minX: -25.8, maxX: 25.8, minZ: -23.8, maxZ: 24.8 };
}

// ---------- Tray pictograms (drawn in the same chunky ink-and-paper style as the HUD) ----------
function drawIcon(canvas, kind) {
  const ctx = canvas.getContext('2d');
  const S = canvas.width;
  ctx.clearRect(0, 0, S, S);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  const rr = (x, y, w, h, r, fill, stroke = true) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) ctx.stroke();
  };
  const circ = (x, y, r, fill, stroke = true) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) ctx.stroke();
  };
  const line = (x1, y1, x2, y2, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
  };
  if (kind === 'chair') {
    rr(38, 14, 52, 50, 12, '#ff8a3d');
    rr(28, 60, 72, 18, 8, '#ffb072');
    rr(36, 78, 10, 34, 4, '#4a4560');
    rr(82, 78, 10, 34, 4, '#4a4560');
  } else if (kind === 'desk') {
    rr(20, 62, 12, 46, 4, '#4a4560');
    rr(96, 62, 12, 46, 4, '#4a4560');
    rr(12, 46, 104, 18, 7, '#edc98f');
    rr(64, 64, 44, 34, 6, '#c99b5f');
    rr(72, 74, 28, 5, 2, '#ffd447', false);
    rr(72, 86, 28, 5, 2, '#ffd447', false);
  } else if (kind === 'plant') {
    rr(42, 76, 44, 34, 7, '#e07a45');
    line(64, 78, 64, 50, '#2f8f5b', 9);
    circ(44, 50, 16, '#3ecf8e');
    circ(84, 50, 16, '#2fa95f');
    circ(64, 30, 17, '#57c98f');
    circ(64, 58, 14, '#3ecf8e');
  } else if (kind === 'box') {
    rr(22, 38, 84, 68, 7, '#c98d52');
    rr(57, 38, 14, 68, 0, '#e7b277', false);
    rr(34, 62, 26, 20, 4, '#fffaf0');
  } else if (kind === 'pc') {
    rr(38, 16, 52, 96, 8, '#2c3050');
    rr(47, 30, 34, 9, 3, '#61f4ff', false);
    rr(47, 45, 22, 7, 3, '#ff7ad9', false);
    circ(64, 90, 6, '#ffd447');
  } else if (kind === 'couch') {
    rr(16, 24, 96, 36, 12, '#1c96b0');
    rr(12, 48, 104, 40, 10, '#23b5d3');
    rr(6, 42, 18, 48, 7, '#23b5d3');
    rr(104, 42, 18, 48, 7, '#23b5d3');
    rr(52, 34, 24, 20, 5, '#ffd447');
    line(64, 70, 64, 88, INK, 6);
  } else if (kind === 'agent') {
    rr(32, 64, 64, 46, 15, '#ff7a59');
    rr(12, 70, 18, 34, 8, '#ff7a59');
    rr(98, 70, 18, 34, 8, '#ff7a59');
    circ(64, 40, 24, '#ffd7a8');
    ctx.beginPath();
    ctx.arc(64, 38, 25, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#3a2a24';
    ctx.fill();
    ctx.stroke();
    circ(55, 44, 3.4, '#231b2f', false);
    circ(73, 44, 3.4, '#231b2f', false);
    ctx.strokeStyle = '#6f2d3f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(64, 48, 9, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
}

export class BuildMode {
  constructor({ scene, camera, renderer, physics, sfx, dom, getFloor, groundY, baseY, onSay, onTalk, onDeselect, onSelectAgent }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.world = physics;
    this.sfx = sfx;
    this.dom = dom;
    this.getFloor = getFloor;
    this.groundY = groundY;
    this.baseY = baseY;
    this.onSay = onSay;
    this.onTalk = onTalk;
    this.onDeselect = onDeselect;
    this.onSelectAgent = onSelectAgent;

    this.openFlag = false;
    this.placeKind = '';
    this.selectedId = '';
    this.moveMode = false;
    this.items = [];
    this.byId = new Map();
    this.agents = new Map();
    this.serial = 0;
    this.agentSerial = 0;
    this.clock = 0;
    this.loading = false;

    this.root = new THREE.Group();
    this.root.name = 'build-mode';
    scene.add(this.root);

    const ringGeo = new THREE.TorusGeometry(1, 0.055, 8, 40);
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#ffd447', transparent: true, opacity: 0.85, depthWrite: false });
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.ring.renderOrder = 2;
    this.root.add(this.ring);

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this.buildTray();
    this.bindUi();
  }

  // ---------- Tray DOM ----------
  buildTray() {
    const wrap = this.dom.items;
    if (!wrap) return;
    for (const def of BUILD_ITEMS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'build-item';
      btn.dataset.kind = def.kind;
      btn.setAttribute('aria-label', `Place ${def.label}`);
      btn.setAttribute('aria-pressed', 'false');
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      canvas.setAttribute('aria-hidden', 'true');
      drawIcon(canvas, def.kind);
      const label = document.createElement('span');
      label.className = 'build-item-label';
      label.textContent = def.label;
      btn.appendChild(canvas);
      btn.appendChild(label);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        this.choose(def.kind);
      });
      wrap.appendChild(btn);
    }
  }

  bindUi() {
    const d = this.dom;
    const on = (el, fn) => { if (el) el.addEventListener('click', (e) => { e.preventDefault(); fn(); }); };
    on(d.close, () => this.requestClose());
    on(d.reset, () => this.requestReset());
    on(d.move, () => this.toggleMoveMode());
    on(d.turnL, () => this.turnSelected(-1));
    on(d.turnR, () => this.turnSelected(1));
    on(d.bin, () => this.binSelected());
    on(d.talk, () => this.talkSelected());
    on(d.rename, () => {
      const res = this.renameSelected(d.agentName ? d.agentName.value : '');
      if (res && res.ok) {
        if (this.sfx && this.sfx.send) this.sfx.send();
        if (d.agentName) { try { d.agentName.blur(); } catch { /* ignore */ } }
      }
    });
    if (d.agentName) {
      d.agentName.addEventListener('input', () => this.renameSelected(d.agentName.value));
      d.agentName.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const res = this.renameSelected(d.agentName.value);
          if (res && res.ok) {
            if (this.sfx && this.sfx.send) this.sfx.send();
            try { d.agentName.blur(); } catch { /* ignore */ }
          }
        }
      });
    }
  }

  // The close button asks main to resume play, so pointer lock and overlays behave like the desk panel.
  requestClose() {
    if (typeof this.onCloseRequest === 'function') this.onCloseRequest();
    else this.close();
  }

  isOpen() { return this.openFlag; }

  open() {
    if (this.openFlag) return;
    this.openFlag = true;
    this.placeKind = '';
    this.moveMode = false;
    document.body.classList.add('build-open');
    if (this.dom.tray) this.dom.tray.classList.remove('hidden');
    if (this.sfx && this.sfx.click) this.sfx.click();
    this.showFloor(this.getFloor());
    this.refreshUi();
  }

  close() {
    if (!this.openFlag) return;
    this.openFlag = false;
    this.placeKind = '';
    this.moveMode = false;
    document.body.classList.remove('build-open');
    if (this.dom.tray) this.dom.tray.classList.add('hidden');
    this.updateRing();
  }

  // ---------- Item meshes ----------
  makeMesh(kind) {
    const g = new THREE.Group();
    const v = this.serial;
    let ringRx = 0.58;
    let ringRz = 0.58;
    let glowMat = null;
    let glowBase = null;
    if (kind === 'chair') {
      const colors = ['#ff8a3d', '#23b5d3', '#8c63ff', '#ffc145', '#3ecf8e'];
      const col = colors[v % colors.length];
      addBox(g, 0.62, 0.11, 0.62, col, 0, 0.52, 0, { r: 0.05 });
      addBox(g, 0.62, 0.58, 0.11, col, 0, 0.86, -0.28, { r: 0.05 });
      addBox(g, 0.5, 0.05, 0.5, '#fffaf0', 0, 0.585, 0, { r: 0.02 });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) addLeg(g, 0.035, 0.46, '#4a4560', sx * 0.24, 0.23, sz * 0.24);
      }
    } else if (kind === 'desk') {
      ringRx = 1.05;
      ringRz = 0.66;
      addBox(g, 1.55, 0.09, 0.78, '#edc98f', 0, 0.85, 0, { r: 0.04 });
      addBox(g, 1.45, 0.08, 0.68, '#c99b5f', 0, 0.78, 0, { r: 0.03 });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) addBox(g, 0.09, 0.78, 0.09, '#4a4560', sx * 0.66, 0.39, sz * 0.3, { r: 0.02 });
      }
      addBox(g, 0.42, 0.54, 0.62, '#c99b5f', 0.42, 0.5, 0, { r: 0.03 });
      addBox(g, 0.18, 0.045, 0.04, '#ffd447', 0.42, 0.64, 0.33, { r: 0.01 });
      addBox(g, 0.18, 0.045, 0.04, '#ffd447', 0.42, 0.46, 0.33, { r: 0.01 });
    } else if (kind === 'plant') {
      ringRx = 0.48;
      ringRz = 0.48;
      addBox(g, 0.5, 0.46, 0.5, '#e07a45', 0, 0.25, 0, { r: 0.1 });
      addBox(g, 0.56, 0.09, 0.56, '#c9632f', 0, 0.47, 0, { r: 0.04 });
      addBox(g, 0.44, 0.05, 0.44, '#5a3c33', 0, 0.515, 0, { r: 0.01 });
      addBox(g, 0.08, 0.6, 0.08, '#2f8f5b', 0, 0.82, 0, { r: 0.02 });
      addBall(g, 0.3, '#3ecf8e', 0, 1.15, 0);
      addBall(g, 0.22, '#2fa95f', -0.22, 1.02, 0.05);
      addBall(g, 0.22, '#57c98f', 0.24, 1.04, -0.04);
      addBall(g, 0.2, '#3ecf8e', 0.02, 1.37, 0.02);
      addBall(g, 0.18, '#2fa95f', -0.1, 0.95, -0.18);
    } else if (kind === 'box') {
      ringRx = 0.56;
      ringRz = 0.56;
      addBox(g, 0.72, 0.6, 0.72, '#c98d52', 0, 0.31, 0, { r: 0.05 });
      addBox(g, 0.14, 0.62, 0.73, '#e7b277', 0, 0.31, 0, { r: 0.01 });
      addBox(g, 0.26, 0.2, 0.02, '#fffaf0', -0.14, 0.36, 0.365, { r: 0.01 });
    } else if (kind === 'pc') {
      ringRx = 0.55;
      ringRz = 0.55;
      const colors = ['#61f4ff', '#ff7ad9', '#9dff7a', '#ffd447'];
      glowBase = new THREE.Color(colors[v % colors.length]);
      glowMat = new THREE.MeshBasicMaterial({ color: glowBase.clone() });
      addBox(g, 0.46, 0.9, 0.72, '#2c3050', 0, 0.47, 0, { r: 0.06 });
      addBox(g, 0.38, 0.78, 0.03, '#3a3f66', 0, 0.47, 0.365, { r: 0.02 });
      addBox(g, 0.26, 0.055, 0.02, null, 0, 0.78, 0.385, { mat: glowMat, r: 0.01, shadow: false });
      addBox(g, 0.17, 0.045, 0.02, null, 0, 0.68, 0.385, { mat: glowMat, r: 0.01, shadow: false });
      addBox(g, 0.07, 0.07, 0.02, '#ffd447', 0, 0.2, 0.385, { r: 0.02, shadow: false });
      addBox(g, 0.42, 0.06, 0.68, '#1c1f33', 0, 0.03, 0, { r: 0.02 });
    } else if (kind === 'couch') {
      ringRx = 1.55;
      ringRz = 0.72;
      addBox(g, 2.5, 0.42, 0.95, '#23b5d3', 0, 0.4, 0, { r: 0.12 });
      addBox(g, 2.5, 0.85, 0.3, '#1c96b0', 0, 0.95, -0.36, { r: 0.12 });
      addBox(g, 0.36, 0.72, 0.95, '#23b5d3', -1.25, 0.72, 0, { r: 0.12 });
      addBox(g, 0.36, 0.72, 0.95, '#23b5d3', 1.25, 0.72, 0, { r: 0.12 });
      addBox(g, 1.05, 0.16, 0.72, '#39c6e0', -0.56, 0.66, 0.08, { r: 0.07 });
      addBox(g, 1.05, 0.16, 0.72, '#39c6e0', 0.56, 0.66, 0.08, { r: 0.07 });
      addBox(g, 0.42, 0.36, 0.14, '#ffd447', -0.8, 0.94, -0.16, { r: 0.06, rotZ: 0.2 });
      addBox(g, 0.42, 0.36, 0.14, '#fffaf0', 0.82, 0.94, -0.16, { r: 0.06, rotZ: -0.18 });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) addBox(g, 0.14, 0.16, 0.14, '#3a2a24', sx * 1.08, 0.08, sz * 0.34, { r: 0.03 });
      }
    }
    return { group: g, ringRx, ringRz, glowMat, glowBase };
  }

  makeAgent(id, name, floor, x, z, rot) {
    const chat = { id: `build:${id}`, title: name, status: 'working', lastMessage: 'Ready for a task.', url: '', active: false };
    const project = { id: 'build-mode', name: 'Build Mode', site: 'office', siteLabel: 'Sandbox', chats: [chat] };
    const spot = {
      key: id,
      buildAgent: true,
      standing: true,
      floor,
      index: this.serial,
      x,
      z,
      deskX: x,
      deskZ: z + 0.5,
      seatX: x,
      seatZ: z,
      baseY: this.baseY(floor, x, z),
      workerName: name,
      job: 'Office Agent',
      chat,
      project,
      screen: null
    };
    const worker = new Worker({
      scene: this.scene,
      world: this.world,
      spot,
      index: this.serial * 2 + 3,
      onSay: (w, text, kind) => { if (typeof this.onSay === 'function') this.onSay(w, text, kind); }
    });
    worker.root.rotation.y = rot || 0;
    worker.root.visible = floor === this.getFloor();
    worker.lastNote = '';
    worker.lastReply = '';
    return worker;
  }

  // ---------- Placing, selecting, moving ----------
  place(kind, x, z, opts = {}) {
    const def = BUILD_ITEMS.find((i) => i.kind === kind);
    if (!def) return null;
    const floor = clamp(Math.round(Number(opts.floor ?? this.getFloor()) || 0), FLOOR_MIN, FLOOR_MAX);
    const b = boundsFor(floor);
    const px = clamp(Number(x) || 0, b.minX, b.maxX);
    const pz = clamp(Number(z) || 0, b.minZ, b.maxZ);
    const rot = (((Number(opts.rot) || 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    this.serial++;
    const id = `${kind}-${this.serial}`;
    const item = {
      id,
      kind,
      label: def.label,
      floor,
      x: px,
      z: pz,
      rot,
      group: null,
      worker: null,
      glowMat: null,
      glowBase: null,
      phase: this.serial * 1.37,
      ringRx: 0.58,
      ringRz: 0.58
    };
    if (kind === 'agent') {
      this.agentSerial++;
      const name = `Agent ${this.agentSerial}`;
      const worker = this.makeAgent(id, name, floor, px, pz, rot);
      item.worker = worker;
      item.label = 'Agent Worker';
      item.ringRx = 0.56;
      item.ringRz = 0.56;
      worker.root.userData.buildItemId = id;
      if (opts.name !== undefined) this.applyAgentName(item, opts.name);
      if (typeof opts.note === 'string') worker.lastNote = opts.note;
      if (typeof opts.reply === 'string') worker.lastReply = opts.reply;
      if (worker.lastNote) worker.lastMessage = worker.lastNote;
      if (Number.isFinite(Number(opts.deskX))) worker.spot.deskX = Number(opts.deskX);
      if (Number.isFinite(Number(opts.deskZ))) worker.spot.deskZ = Number(opts.deskZ);
      this.agents.set(worker.id, worker);
    } else {
      const made = this.makeMesh(kind);
      item.group = made.group;
      item.ringRx = made.ringRx;
      item.ringRz = made.ringRz;
      item.glowMat = made.glowMat;
      item.glowBase = made.glowBase;
      item.group.userData.buildItemId = id;
      item.group.rotation.y = rot;
      item.group.position.set(px, this.groundY(floor, px, pz), pz);
      item.group.visible = floor === this.getFloor();
      this.root.add(item.group);
    }
    this.items.push(item);
    this.byId.set(id, item);
    if (opts.select !== false) this.select(id, true);
    if (!opts.silent) {
      if (this.sfx && this.sfx.play) this.sfx.play('buildPlace');
      else if (this.sfx && this.sfx.send) this.sfx.send();
    }
    if (!this.loading) this.save();
    if (typeof this.onPlace === 'function') this.onPlace(item);
    return item;
  }

  choose(kind) {
    const def = BUILD_ITEMS.find((i) => i.kind === kind);
    if (!def) return false;
    this.placeKind = this.placeKind === kind ? '' : kind;
    this.moveMode = false;
    if (this.sfx && this.sfx.click) this.sfx.click();
    this.refreshUi();
    return true;
  }

  selectTarget(id) {
    const item = this.byId.get(id);
    if (!item) return false;
    const changed = this.selectedId !== id;
    this.selectedId = id;
    this.placeKind = '';
    if (changed) this.moveMode = false;
    if (item.worker) {
      if (typeof this.onSelectAgent === 'function') this.onSelectAgent(item.worker);
    } else if (typeof this.onDeselect === 'function') {
      this.onDeselect();
    }
    this.updateRing();
    this.refreshUi();
    return true;
  }

  select(id, quiet = false) {
    const ok = this.selectTarget(id);
    if (ok && !quiet && this.sfx && this.sfx.click) this.sfx.click();
    return ok;
  }

  deselect() {
    this.selectedId = '';
    this.moveMode = false;
    this.updateRing();
    this.refreshUi();
  }

  selectedItem() {
    return this.selectedId ? this.byId.get(this.selectedId) || null : null;
  }

  toggleMoveMode() {
    if (!this.selectedItem()) return false;
    this.moveMode = !this.moveMode;
    this.placeKind = '';
    if (this.sfx && this.sfx.click) this.sfx.click();
    this.refreshUi();
    return true;
  }

  moveSelected(x, z) {
    const item = this.selectedItem();
    if (!item) return null;
    const b = boundsFor(item.floor);
    const px = clamp(Number(x) || 0, b.minX, b.maxX);
    const pz = clamp(Number(z) || 0, b.minZ, b.maxZ);
    item.x = px;
    item.z = pz;
    if (item.worker) {
      const w = item.worker;
      const base = this.baseY(item.floor, px, pz);
      w.spot.x = px;
      w.spot.z = pz;
      w.spot.deskX = px;
      w.spot.deskZ = pz + 0.5;
      w.spot.seatX = px;
      w.spot.seatZ = pz;
      w.spot.baseY = base;
      w.baseY = base;
      if (w.state === 'desk') w.root.position.set(px, base, pz);
    } else if (item.group) {
      item.group.position.set(px, this.groundY(item.floor, px, pz), pz);
    }
    this.moveMode = false;
    this.updateRing();
    if (this.sfx && this.sfx.click) this.sfx.click();
    this.save();
    this.refreshUi();
    return { x: px, z: pz };
  }

  turnSelected(dir = 1) {
    const item = this.selectedItem();
    if (!item) return null;
    const step = (Number(dir) < 0 ? -1 : 1) * TURN_STEP;
    item.rot = (item.rot + step + Math.PI * 2) % (Math.PI * 2);
    if (item.worker) {
      if (item.worker.state === 'desk') item.worker.root.rotation.y = item.rot;
    } else if (item.group) {
      item.group.rotation.y = item.rot;
    }
    if (this.sfx && this.sfx.click) this.sfx.click();
    this.save();
    return item.rot;
  }

  binSelected() {
    const item = this.selectedItem();
    if (!item) return null;
    if (item.worker) {
      const w = item.worker;
      this.agents.delete(w.id);
      try { w.dispose(); } catch { /* ignore */ }
    } else if (item.group) {
      this.root.remove(item.group);
      item.group.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
      if (item.glowMat) item.glowMat.dispose();
    }
    this.items = this.items.filter((i) => i !== item);
    this.byId.delete(item.id);
    this.selectedId = '';
    this.moveMode = false;
    if (typeof this.onBin === 'function') this.onBin(item);
    this.updateRing();
    if (this.sfx && this.sfx.play) this.sfx.play('buildBin');
    else if (this.sfx && this.sfx.click) this.sfx.click();
    this.save();
    this.refreshUi();
    return { ok: true, id: item.id, kind: item.kind };
  }

  applyAgentName(item, newName) {
    const w = item && item.worker;
    if (!w) return '';
    const name = String(newName ?? '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!name) return '';
    if (name !== w.workerName) {
      w.workerName = name;
      w.title = name;
      w.job = 'Office Agent';
      w.spot.workerName = name;
      w.spot.chat.title = name;
    }
    return name;
  }

  renameSelected(newName) {
    const item = this.selectedItem();
    const w = item && item.worker;
    if (!w) return { ok: false, error: 'Select an agent worker first.' };
    const name = this.applyAgentName(item, newName);
    if (!name) return { ok: false, error: 'Type a name first.' };
    this.save();
    this.refreshUi();
    return { ok: true, id: w.id, name };
  }

  talkSelected() {
    const item = this.selectedItem();
    const w = item && item.worker;
    if (!w) return false;
    if (typeof this.onTalk === 'function') {
      this.onTalk(w);
      return true;
    }
    return false;
  }

  // ---------- Pointer taps on the 3D view ----------
  pointerNdc(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return this.ndc;
  }

  rayAtY(y) {
    const ray = this.raycaster.ray;
    const o = ray.origin;
    const d = ray.direction;
    if (Math.abs(d.y) < 0.0001) return null;
    const t = (y - o.y) / d.y;
    if (t <= 0) return null;
    return new THREE.Vector3(o.x + d.x * t, y, o.z + d.z * t);
  }

  floorPoint() {
    const floor = this.getFloor();
    const base = floor === 0 ? 0.04 : this.baseY(floor, 0, 0) + 0.04;
    let p = this.rayAtY(base);
    if (!p) return null;
    if (floor === 0) {
      const gy = this.groundY(0, p.x, p.z);
      if (gy > base + 0.06) {
        const p2 = this.rayAtY(gy + 0.01);
        if (p2) p = p2;
      }
    }
    const b = boundsFor(floor);
    if (p.x < b.minX - 2 || p.x > b.maxX + 2 || p.z < b.minZ - 2 || p.z > b.maxZ + 2) return null;
    return p;
  }

  hitItem() {
    const floor = this.getFloor();
    const objs = [];
    for (const item of this.items) {
      if (item.floor !== floor) continue;
      if (item.worker) {
        if (item.worker.state !== 'ragdoll' && item.worker.root.visible) objs.push(item.worker.root);
      } else if (item.group && item.group.visible) {
        objs.push(item.group);
      }
    }
    if (!objs.length) return null;
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const hit of hits) {
      let obj = hit.object;
      while (obj) {
        const id = obj.userData && obj.userData.buildItemId;
        if (id && this.byId.has(id)) return { item: this.byId.get(id), distance: hit.distance };
        obj = obj.parent;
      }
    }
    return null;
  }

  tap(clientX, clientY) {
    if (!this.openFlag) return { ok: false, error: 'Build tray is closed.' };
    this.pointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (this.placeKind) {
      // In place mode every tap on the view puts the chosen thing on the floor, even on top of old things.
      const p = this.floorPoint();
      if (!p) return { ok: false, error: 'Tap the office floor.' };
      const kind = this.placeKind;
      this.placeKind = '';
      const item = this.place(kind, p.x, p.z);
      this.refreshUi();
      return { ok: true, placed: item ? item.id : null, kind };
    }
    // In move mode the next floor tap moves the selected thing, even if the ray grazes another thing.
    if (this.selectedId && this.moveMode) {
      const p = this.floorPoint();
      if (p) {
        this.moveSelected(p.x, p.z);
        return { ok: true, moved: this.selectedId };
      }
      return { ok: false, error: 'Tap the office floor.' };
    }
    const hit = this.hitItem();
    if (hit) {
      this.select(hit.item.id);
      return { ok: true, selected: hit.item.id };
    }
    if (this.selectedId) {
      this.deselect();
      if (this.sfx && this.sfx.click) this.sfx.click();
      return { ok: true, deselected: true };
    }
    return { ok: false };
  }

  // Screen point (CSS pixels) for a floor spot, for tests and previews.
  projectFloor(x, z) {
    const floor = this.getFloor();
    const v = new THREE.Vector3(x, this.groundY(floor, x, z) + 0.08, z);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      visible: v.z > -1 && v.z < 1
    };
  }

  // ---------- Floor visibility, ring, animation ----------
  showFloor(floor) {
    for (const item of this.items) {
      if (item.group) item.group.visible = item.floor === floor;
    }
    const sel = this.selectedItem();
    if (sel && sel.floor !== floor) {
      this.selectedId = '';
      this.moveMode = false;
      if (typeof this.onDeselect === 'function') this.onDeselect();
    }
    this.placeKind = '';
    this.syncAgents();
    this.updateRing();
    if (this.openFlag) this.refreshUi();
  }

  syncAgents() {
    const floor = this.getFloor();
    for (const item of this.items) {
      const w = item.worker;
      if (!w) continue;
      const on = item.floor === floor;
      if (w.state === 'ragdoll') {
        if (w.root.visible) w.root.visible = false;
        for (const m of w.ragdollMeshes) m.visible = on;
      } else {
        w.root.visible = on;
      }
    }
  }

  updateRing() {
    const item = this.selectedItem();
    if (!this.openFlag || !item || item.floor !== this.getFloor()) {
      this.ring.visible = false;
      return;
    }
    this.ring.visible = true;
    this.ring.position.set(item.x, this.groundY(item.floor, item.x, item.z) + 0.035, item.z);
    this.ring.scale.set(item.ringRx, item.ringRz, 1);
  }

  update(dt, time) {
    this.clock += dt;
    for (const item of this.items) {
      if (item.glowMat && item.glowBase) {
        const pulse = 0.7 + 0.3 * Math.sin(time * 2.6 + item.phase);
        item.glowMat.color.copy(item.glowBase).multiplyScalar(pulse);
      }
      const w = item.worker;
      if (w) {
        w.update(dt, time);
        if (w.state === 'desk') w.root.rotation.y = item.rot;
      }
    }
    this.syncAgents();
    if (this.ring.visible) {
      this.ringMat.opacity = 0.68 + 0.24 * Math.sin(time * 4.2);
    }
  }

  // ---------- Tray UI ----------
  refreshUi() {
    const d = this.dom;
    const item = this.selectedItem();
    const placing = this.placeKind ? BUILD_ITEMS.find((i) => i.kind === this.placeKind) : null;
    if (d.items) {
      for (const btn of d.items.querySelectorAll('.build-item')) {
        const on = btn.dataset.kind === this.placeKind;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }
    if (d.title) {
      d.title.textContent = this.moveMode ? 'Move it' : placing ? `Placing: ${placing.label}` : 'Pick a thing to place';
    }
    if (d.tray) d.tray.classList.toggle('moving', this.moveMode);
    const showSel = Boolean(item && !placing);
    if (d.selection) d.selection.classList.toggle('hidden', !showSel);
    if (showSel) {
      const w = item.worker;
      if (d.selName) d.selName.textContent = w ? w.workerName : item.label;
      if (d.selHint) {
        d.selHint.textContent = this.moveMode
          ? 'Tap the floor where it should go.'
          : w ? 'Tap Move, turn with Q / E, bin it, or talk.' : 'Tap Move, turn with Q / E, or bin it.';
      }
      if (d.move) {
        d.move.textContent = this.moveMode ? 'Tap the floor…' : 'Move';
        d.move.classList.toggle('active', this.moveMode);
      }
      if (d.agentRow) d.agentRow.classList.toggle('hidden', !w);
      if (w && d.agentName) {
        const focused = document.activeElement === d.agentName;
        if (!focused && d.agentName.value !== w.workerName) d.agentName.value = w.workerName;
      }
    }
    if (d.hint) {
      if (placing) d.hint.textContent = `Tap the floor to place a ${placing.label.toLowerCase()}.`;
      else if (this.moveMode) d.hint.textContent = 'Tap the floor to move it.';
      else if (item) d.hint.textContent = 'Tap another thing to select it, or tap the floor to deselect.';
      else d.hint.textContent = 'Tap a thing above, then tap the floor to place it.';
    }
  }

  // ---------- Save, load and reset (browser storage) ----------
  snapshot() {
    return {
      version: 1,
      items: this.items.map((item) => {
        const w = item.worker;
        const out = {
          kind: item.kind,
          floor: item.floor,
          x: Number(item.x.toFixed(4)),
          z: Number(item.z.toFixed(4)),
          rot: Number(item.rot.toFixed(5))
        };
        if (w) {
          out.name = w.workerName;
          out.deskX = Number((Number(w.spot.deskX) || item.x).toFixed(4));
          out.deskZ = Number((Number(w.spot.deskZ) || item.z + 0.5).toFixed(4));
          out.note = w.lastNote || '';
          out.reply = w.lastReply || '';
        }
        return out;
      })
    };
  }

  save() {
    if (this.loading) return false;
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(BUILD_STORAGE_KEY, JSON.stringify(this.snapshot()));
      return true;
    } catch {
      return false;
    }
  }

  saved() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(BUILD_STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && Array.isArray(data.items) ? data : null;
    } catch {
      return null;
    }
  }

  clearSaved() {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(BUILD_STORAGE_KEY);
    } catch { /* ignore */ }
  }

  // Load placed things and agents from the browser. Bad or old entries are skipped.
  load() {
    const data = this.saved();
    if (!data) return 0;
    this.loading = true;
    let loaded = 0;
    try {
      for (const entry of data.items) {
        if (!entry || typeof entry !== 'object') continue;
        if (!BUILD_ITEMS.some((i) => i.kind === entry.kind)) continue;
        const x = Number(entry.x);
        const z = Number(entry.z);
        if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
        const floor = clamp(Math.round(Number(entry.floor) || 0), FLOOR_MIN, FLOOR_MAX);
        const rot = Number.isFinite(Number(entry.rot)) ? Number(entry.rot) : 0;
        const item = this.place(entry.kind, x, z, {
          floor, rot, name: entry.name, deskX: entry.deskX, deskZ: entry.deskZ,
          note: entry.note, reply: entry.reply, select: false, silent: true
        });
        if (item) loaded++;
      }
    } finally {
      this.loading = false;
    }
    this.refreshUi();
    return loaded;
  }

  // Remove every placed thing and agent, put the office back to how it started, and forget the save.
  reset() {
    for (const item of [...this.items]) {
      if (item.worker) {
        this.agents.delete(item.worker.id);
        try { item.worker.dispose(); } catch { /* ignore */ }
      } else if (item.group) {
        this.root.remove(item.group);
        item.group.traverse((obj) => {
          if (obj.isMesh && obj.geometry) obj.geometry.dispose();
        });
        if (item.glowMat) item.glowMat.dispose();
      }
    }
    this.items = [];
    this.byId.clear();
    this.selectedId = '';
    this.moveMode = false;
    this.placeKind = '';
    this.serial = 0;
    this.agentSerial = 0;
    this.clearSaved();
    if (typeof this.onReset === 'function') this.onReset();
    this.updateRing();
    this.refreshUi();
    return { ok: true };
  }

  // Ask once before the reset clears anything.
  requestReset() {
    const message = 'Reset the office to how it started? This removes every thing and agent you placed.';
    let ok = false;
    if (typeof this.confirmReset === 'function') ok = Boolean(this.confirmReset(message));
    else if (typeof window !== 'undefined' && typeof window.confirm === 'function') ok = window.confirm(message);
    if (!ok) return false;
    if (this.sfx && this.sfx.click) this.sfx.click();
    this.reset();
    return true;
  }

  // ---------- Inspection ----------
  getAgent(id) {
    return this.agents.get(id) || null;
  }

  itemInfo(item) {
    const w = item.worker;
    return {
      id: item.id,
      kind: item.kind,
      label: item.label,
      name: w ? w.workerName : '',
      agentId: w ? w.id : null,
      floor: item.floor,
      x: Number(item.x.toFixed(2)),
      z: Number(item.z.toFixed(2)),
      rot: Number(item.rot.toFixed(3)),
      deskX: w ? Number((Number(w.spot.deskX) || item.x).toFixed(2)) : null,
      deskZ: w ? Number((Number(w.spot.deskZ) || item.z + 0.5).toFixed(2)) : null,
      note: w ? (w.lastNote || '') : '',
      reply: w ? (w.lastReply || '') : '',
      visible: w ? (w.state === 'ragdoll' ? false : Boolean(w.root.visible)) : Boolean(item.group && item.group.visible),
      selected: item.id === this.selectedId,
      state: w ? w.state : ''
    };
  }

  info() {
    const selected = this.selectedItem();
    const placing = this.placeKind ? BUILD_ITEMS.find((i) => i.kind === this.placeKind) : null;
    return {
      open: this.openFlag,
      placeKind: this.placeKind,
      placeLabel: placing ? placing.label : '',
      moveMode: this.moveMode,
      selectedId: this.selectedId,
      selected: selected ? this.itemInfo(selected) : null,
      count: this.items.length,
      items: this.items.map((i) => this.itemInfo(i))
    };
  }

  itemList() {
    return this.items.map((i) => this.itemInfo(i));
  }

  agentInfo() {
    return this.items.filter((i) => i.worker).map((i) => this.itemInfo(i));
  }
}
