// A worker is a chunky cartoon person at a desk. While working they are animated by hand.
// When hit, they become a small articulated cannon-es ragdoll: torso, head, two arms, two legs
// held together with PointToPoint joints. After a moment they get up and waddle back.
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TICKERS } from './props.js';
import { workerIdentity } from './reports.js';

const SHIRTS = ['#ff7a59', '#23b5d3', '#ffc145', '#8c63ff', '#ff5d8f', '#3ecf8e', '#f26b4a', '#57a7ff'];
const SKINS = ['#ffd7a8', '#f2b98b', '#c98f65', '#8f5b3d', '#ffe0bd'];
const HAIRS = ['#3a2a24', '#6b3e26', '#f2c14e', '#22223b', '#b5482a', '#7c5cff'];
const PANTS = ['#39406b', '#42365c', '#2e5361', '#5a3c33'];

const GRUMBLES = ['Ow. Ow. Ow.', 'I am telling Buffy.', 'That is not in my job description.', 'I was typing there!', 'Rude. Very rude.', 'I need a little lie-down.'];
const POKES = ['Hey! I am working.', 'Boop accepted.', 'Do not poke the worker.', 'Tickles. Please stop.', 'Five more minutes?'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const G = {};
let faceMaterialRef = null;
const materialCache = new Map();

function mat(hex) {
  if (materialCache.has(hex)) return materialCache.get(hex);
  const m = new THREE.MeshLambertMaterial({ color: hex });
  materialCache.set(hex, m);
  return m;
}

function drawFace(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  // Eyes.
  ctx.fillStyle = '#231b2f';
  ctx.beginPath();
  ctx.ellipse(88, 70, 15, 21, 0, 0, Math.PI * 2);
  ctx.ellipse(168, 70, 15, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(93, 62, 5.5, 0, Math.PI * 2);
  ctx.arc(173, 62, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Eyebrows.
  ctx.strokeStyle = '#3a2a2f';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(68, 38);
  ctx.quadraticCurveTo(88, 30, 108, 38);
  ctx.moveTo(148, 38);
  ctx.quadraticCurveTo(168, 30, 188, 38);
  ctx.stroke();
  // Cheeks.
  ctx.fillStyle = 'rgba(255, 110, 120, 0.28)';
  ctx.beginPath();
  ctx.arc(52, 105, 16, 0, Math.PI * 2);
  ctx.arc(204, 105, 16, 0, Math.PI * 2);
  ctx.fill();
  // Friendly smile.
  ctx.strokeStyle = '#6f2d3f';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 96, 34, 0.18 * Math.PI, 0.82 * Math.PI);
  ctx.stroke();
}

function geometries() {
  if (G.ready) return G;
  G.torso = new RoundedBoxGeometry(0.5, 0.62, 0.34, 3, 0.1);
  G.head = new THREE.SphereGeometry(0.27, 16, 12);
  G.hair = new THREE.SphereGeometry(0.282, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  G.bun = new THREE.SphereGeometry(0.115, 10, 8);
  G.face = new THREE.SphereGeometry(0.273, 14, 8, Math.PI / 2 - 0.5, 1.0, Math.PI / 2 - 0.33, 0.66);
  G.arm = new THREE.CapsuleGeometry(0.1, 0.36, 4, 10);
  G.armPivot = G.arm.clone().translate(0, -0.28, 0);
  G.leg = new THREE.CapsuleGeometry(0.12, 0.42, 4, 10);
  G.legPivot = G.leg.clone().translate(0, -0.33, 0);
  G.cup = new THREE.CylinderGeometry(0.052, 0.042, 0.11, 10);
  G.ready = true;
  return G;
}

function faceMaterial() {
  if (faceMaterialRef) return faceMaterialRef;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  drawFace(canvas.getContext('2d'), 256, 160);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  faceMaterialRef = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false });
  return faceMaterialRef;
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// One shared bank of instanced worker parts per scene. Every worker still keeps its
// normal group hierarchy for animation, aiming and ragdolls; the visible body parts
// are written into one set of InstancedMesh draws instead of hundreds of small draws.
const banks = new WeakMap();
const bankCapacity = 256;

function getBank(scene) {
  if (banks.has(scene)) return banks.get(scene);
  const g = geometries();
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const root = new THREE.Group();
  root.name = 'worker-bank';
  scene.add(root);
  const defs = [
    { key: 'torso', geo: g.torso, mat: white, cast: true, color: 'shirt' },
    { key: 'head', geo: g.head, mat: white, cast: true, color: 'skin' },
    { key: 'hair', geo: g.hair, mat: white, cast: true, color: 'hair' },
    { key: 'bun', geo: g.bun, mat: white, cast: true, color: 'hair' },
    { key: 'face', geo: g.face, mat: faceMaterial(), cast: false, renderOrder: 1 },
    { key: 'armL', geo: g.armPivot, mat: white, cast: true, color: 'shirt' },
    { key: 'armR', geo: g.armPivot, mat: white, cast: true, color: 'shirt' },
    { key: 'legL', geo: g.legPivot, mat: white, cast: true, color: 'pants' },
    { key: 'legR', geo: g.legPivot, mat: white, cast: true, color: 'pants' }
  ];
  const ims = {};
  for (const d of defs) {
    const im = new THREE.InstancedMesh(d.geo, d.mat, bankCapacity);
    im.name = `worker-bank-${d.key}`;
    im.castShadow = d.cast;
    im.receiveShadow = false;
    im.renderOrder = d.renderOrder || 0;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.count = 0;
    root.add(im);
    ims[d.key] = im;
  }
  const bank = {
    root,
    defs,
    ims,
    workers: [],
    tmpColor: new THREE.Color(),
    zero: new THREE.Matrix4().makeScale(0, 0, 0),
    update() {
      let n = 0;
      for (const w of this.workers) {
        if (!w.root.parent || !w.root.visible || w.state === 'ragdoll') continue;
        w.root.updateMatrixWorld(true);
        for (const d of defs) {
          const im = ims[d.key];
          const anchor = w.parts[d.key];
          if (anchor) im.setMatrixAt(n, anchor.matrixWorld);
          else im.setMatrixAt(n, this.zero);
          if (d.color) im.setColorAt(n, this.tmpColor.set(w.colors[d.color]));
        }
        n++;
      }
      for (const d of defs) {
        const im = ims[d.key];
        im.count = n;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
  };
  banks.set(scene, bank);
  return bank;
}

function registerWorker(w) {
  const bank = getBank(w.scene);
  if (bank.workers.includes(w)) return;
  bank.workers.push(w);
  w.bank = bank;
  for (const key of Object.keys(w.parts)) {
    const anchor = w.parts[key];
    if (anchor) anchor.visible = false;
  }
}

function unregisterWorker(w) {
  const bank = w.bank;
  if (!bank) return;
  const i = bank.workers.indexOf(w);
  if (i >= 0) bank.workers.splice(i, 1);
  w.bank = null;
}

export function syncWorkerInstances(scene) {
  const bank = banks.get(scene);
  if (bank) bank.update();
}

export class Worker {
  constructor({ scene, world, spot, index = 0, onSay = null, onSit = null, findFreeSpot = null }) {
    this.scene = scene;
    this.world = world;
    this.spot = spot;
    this.index = index;
    this.onSay = onSay;
    this.onSit = onSit;
    this.findFreeSpot = findFreeSpot;

    this.id = spot.key;
    this.chatId = spot.chat.id;
    this.title = spot.chat.title;
    this.status = spot.chat.status;
    this.lastMessage = spot.chat.lastMessage || '';
    const ident = workerIdentity(spot.chat, spot.project);
    this.workerName = spot.workerName || ident.name;
    this.job = spot.job || ident.job;

    this.state = 'desk';
    this.awake = false;
    this.awakeLeft = 0;
    this.pokeT = 0;
    this.stampWord = '';
    this.stampLeft = 0;
    this.ragdollTimeLeft = 0;
    this.ragdoll = null;
    this.ragdollMeshes = [];
    this.returnT = 0;
    this.returnDuration = 1;
    this.returnFromX = 0;
    this.returnFromZ = 0;
    this.returnHop = 0;
    this.phase = (index * 1.73) % (Math.PI * 2);
    this.sayTimer = 8 + ((index * 5) % 11) + Math.random() * 4;
    this.screenClock = 0;
    this.screenTicker = 0;
    this.lastScreenMood = null;
    this.screenDirty = true;
    this.hitCount = 0;

    const g = geometries();
    this.colors = {
      shirt: SHIRTS[(index * 5 + 1) % SHIRTS.length],
      skin: SKINS[(index * 3 + 2) % SKINS.length],
      hair: HAIRS[(index * 2 + 1) % HAIRS.length],
      pants: PANTS[index % PANTS.length]
    };
    this.hairStyle = index % 6 === 1 ? 'bun' : index % 7 === 3 ? 'tuft' : 'cap';
    this.shirtMat = mat(this.colors.shirt);
    this.skinMat = mat(this.colors.skin);
    this.hairMat = mat(this.colors.hair);
    this.pantsMat = mat(this.colors.pants);

    // A floating stamp mark on the torso after the rubber stamp is used.
    this.markSprite = null;
    this.markPhoto = null;

    this.root = new THREE.Group();
    this.root.name = `worker-${index}`;
    this.baseY = Number(spot.baseY) || 0;
    this.root.position.set(spot.seatX, this.baseY, spot.seatZ);
    scene.add(this.root);

    const makePart = (geo, material) => {
      const m = new THREE.Mesh(geo, material);
      m.castShadow = true;
      return m;
    };

    this.torsoMesh = makePart(g.torso, this.shirtMat);
    this.root.add(this.torsoMesh);

    this.headGroup = this.makeHead();
    this.headGroup.position.set(0, 1.58, 0.04);
    this.root.add(this.headGroup);

    this.armL = new THREE.Group();
    this.armL.add(makePart(g.armPivot, this.shirtMat));
    this.root.add(this.armL);
    this.armR = new THREE.Group();
    this.armR.add(makePart(g.armPivot, this.shirtMat));
    this.root.add(this.armR);
    // A little coffee cup that appears in the right hand during a coffee break.
    this.sipCup = new THREE.Mesh(g.cup, mat('#fffaf0'));
    this.sipCup.position.set(0, -0.55, 0.04);
    this.sipCup.rotation.x = 0.3;
    this.sipCup.visible = false;
    this.armR.add(this.sipCup);
    this.sipAmount = 0;
    this.typing = false;
    this.sipCycle = 8.5 + (index % 3) * 1.0;
    this.sipOffset = (index * 2.7) % this.sipCycle;

    this.legL = new THREE.Group();
    this.legL.add(makePart(g.legPivot, this.pantsMat));
    this.root.add(this.legL);
    this.legR = new THREE.Group();
    this.legR.add(makePart(g.legPivot, this.pantsMat));
    this.root.add(this.legR);

    this.parts = {
      torso: this.torsoMesh,
      head: this.headGroup.userData.parts.head,
      hair: this.headGroup.userData.parts.hair,
      bun: this.headGroup.userData.parts.bun,
      face: this.headGroup.userData.parts.face,
      armL: this.armL.children[0],
      armR: this.armR.children[0],
      legL: this.legL.children[0],
      legR: this.legR.children[0]
    };
    registerWorker(this);

    this.applyDeskPose('working', 0);
    this.spot.paperActive = this.effectiveMood() === 'working';
    this.paintNow();
  }

  makeHead() {
    const g = geometries();
    const group = new THREE.Group();
    const head = new THREE.Mesh(g.head, this.skinMat);
    head.castShadow = true;
    group.add(head);
    const hair = new THREE.Mesh(g.hair, this.hairMat);
    hair.position.set(0, 0.018, -0.018);
    hair.castShadow = true;
    group.add(hair);
    let bunMesh = null;
    if (this.hairStyle === 'bun') {
      const bun = new THREE.Mesh(g.bun, this.hairMat);
      bun.position.set(0, 0.25, -0.13);
      bun.castShadow = true;
      group.add(bun);
      bunMesh = bun;
    } else if (this.hairStyle === 'tuft') {
      const tuft = new THREE.Mesh(g.bun, this.hairMat);
      tuft.scale.set(0.9, 1.25, 0.9);
      tuft.position.set(0.02, 0.3, -0.02);
      tuft.castShadow = true;
      group.add(tuft);
      bunMesh = tuft;
    }
    const face = new THREE.Mesh(g.face, faceMaterial());
    face.renderOrder = 1;
    group.add(face);
    group.userData.parts = { head, hair, bun: bunMesh, face };
    return group;
  }

  effectiveMood() {
    return this.awake ? 'working' : this.status;
  }

  isSleepy() {
    return this.state === 'desk' && !this.awake && this.status !== 'working';
  }

  setData(chat) {
    const statusChanged = chat.status !== this.status;
    if (chat.title !== this.title) {
      this.title = chat.title;
      this.job = workerIdentity(chat, this.spot.project).job;
    }
    this.status = chat.status;
    this.lastMessage = chat.lastMessage || '';
    if (statusChanged) {
      this.awake = false;
      this.awakeLeft = 0;
    }
    this.screenDirty = true;
  }

  wake() {
    if (this.state !== 'desk' || this.awake || this.status === 'working') return false;
    this.awake = true;
    this.awakeLeft = 22 + Math.random() * 8;
    this.pokeT = 0.38;
    this.screenDirty = true;
    this.paintNow();
    return true;
  }

  poke() {
    if (this.state === 'ragdoll') return false;
    this.pokeT = 0.38;
    return true;
  }

  say(text, kind = '') {
    if (typeof this.onSay === 'function') this.onSay(this, text, kind);
  }

  tickerLine(mood, tick) {
    const list = TICKERS[mood] || TICKERS.waiting;
    return list[(this.index + Math.floor(tick)) % list.length];
  }

  paintNow() {
    const mood = this.effectiveMood();
    const screen = this.spot.screen;
    if (screen) {
      screen.paint({
        title: this.title,
        mood,
        awake: this.awake,
        stamp: this.stampLeft > 0 ? this.stampWord : '',
        ticker: this.tickerLine(mood, this.screenTicker),
        lastMessage: this.lastMessage
      });
    }
    this.lastScreenMood = mood;
    this.screenDirty = false;
    this.screenClock = 0;
  }

  // ---------- Desk animation ----------
  // A smooth 0..1..0 wave while this worker takes a sip of coffee, every 8.5 to 10.5 seconds.
  sipWave(time) {
    const cyc = ((time + this.sipOffset) % this.sipCycle + this.sipCycle) % this.sipCycle;
    const dur = 1.7;
    if (cyc >= dur) return 0;
    return Math.sin((cyc / dur) * Math.PI);
  }

  applyDeskPose(mood, time) {
    const t = time + this.phase;
    const poke = this.pokeT > 0 ? Math.sin((1 - this.pokeT / 0.38) * Math.PI) : 0;
    const sip = this.state === 'desk' ? this.sipWave(time) : 0;
    this.sipAmount = Number(sip.toFixed(3));
    this.typing = mood === 'working' && this.state === 'desk' && sip < 0.05;
    this.sipCup.visible = sip > 0.12;
    // Sandbox agents placed in build mode stand upright instead of sitting at a desk.
    const standing = Boolean(this.spot && this.spot.buildAgent && this.spot.standing);
    let torsoX = 0.07;
    let torsoZ = 0;
    let torsoY = 1.0;
    let headX = 0;
    let headY = 0;
    let headZ = 0;
    let headYPos = 1.58;
    let aLx = -1.25;
    let aRx = -1.25;
    let aLz = -0.08;
    let aRz = 0.08;
    let aLy = 1.24;
    let aRy = 1.24;

    if (standing) {
      this.typing = false;
      torsoX = 0.015;
      torsoY = 1.0 + Math.sin(t * 1.8) * 0.008;
      torsoZ = Math.sin(t * 1.1) * 0.025;
      headX = Math.sin(t * 0.9) * 0.05;
      headY = Math.sin(t * 0.55) * 0.36;
      headYPos = 1.58 + Math.sin(t * 1.8) * 0.006;
      aLx = 0.06 + Math.sin(t * 1.5) * 0.08;
      aRx = 0.06 + Math.sin(t * 1.5 + Math.PI) * 0.08;
      aLz = -0.14;
      aRz = 0.14;
      aLy = 1.24;
      aRy = 1.24;
    } else if (mood === 'working') {
      const sp = 13 + (this.index % 4);
      aLx = -1.24 + Math.sin(t * sp) * 0.2;
      aRx = -1.24 + Math.sin(t * sp + Math.PI) * 0.2;
      headX = 0.07 + Math.sin(t * 3.2) * 0.035 + Math.sin(t * sp * 0.5) * 0.018;
      headY = Math.sin(t * 1.25) * 0.08;
      torsoX = 0.07;
      torsoY = 1.0 + Math.abs(Math.sin(t * sp * 0.5)) * 0.009;
    } else if (mood === 'waiting' || mood === 'idle') {
      torsoX = 0.15;
      headX = 0.38 + Math.sin(t * 1.15) * 0.06;
      headY = 0.1;
      headYPos = 1.58 + Math.sin(t * 1.15) * 0.01;
      aLx = -0.95;
      aRx = -0.95;
      aLz = -0.2;
      aRz = 0.2;
    } else if (mood === 'done') {
      torsoX = -0.08;
      headX = -0.05 + Math.sin(t * 1.4) * 0.06;
      headY = Math.sin(t * 0.65) * 0.16;
      aLx = -0.6;
      aRx = -0.6;
      aLz = -0.28;
      aRz = 0.28;
    } else if (mood === 'failed') {
      torsoX = 0.2 + Math.sin(t * 7) * 0.015;
      headX = 0.36 + Math.sin(t * 9) * 0.035;
      headY = Math.sin(t * 8.5) * 0.08;
      aLx = -2.3 + Math.sin(t * 9) * 0.06;
      aRx = -2.3 + Math.sin(t * 9 + 1) * 0.06;
      aLz = -0.36;
      aRz = 0.36;
    }

    // Gentle breathing for every mood, so nobody at a desk is ever fully still.
    torsoY += Math.sin(t * 1.9) * 0.007;

    // Coffee sip: the right arm lifts the cup to the mouth and the head tips back.
    if (sip > 0) {
      const s = sip;
      aRx = aRx * (1 - s) + -2.44 * s;
      aRz = aRz * (1 - s) + -0.5 * s;
      aRy = aRy * (1 - s) + 1.3 * s;
      headX = headX * (1 - s) + -0.16 * s;
      headZ += 0.07 * s;
      headYPos += 0.015 * s;
    }

    // Little poke wiggle.
    headX -= poke * 0.28;
    torsoZ += poke * 0.1 * Math.sin(t * 22);
    headYPos -= poke * 0.025;

    this.torsoMesh.position.set(0, torsoY, 0);
    this.torsoMesh.rotation.set(torsoX, 0, torsoZ);
    this.headGroup.position.set(0, headYPos, 0.04);
    this.headGroup.rotation.set(headX, headY, headZ);
    this.armL.position.set(-0.31, aLy, 0.02);
    this.armL.rotation.set(aLx, 0, aLz);
    this.armR.position.set(0.31, aRy, 0.02);
    this.armR.rotation.set(aRx, 0, aRz);
    this.legL.position.set(-0.13, standing ? 0.68 : 0.7, 0);
    this.legL.rotation.set(standing ? 0 : -1.35, 0, 0);
    this.legR.position.set(0.13, standing ? 0.68 : 0.7, 0);
    this.legR.rotation.set(standing ? 0 : -1.35, 0, 0);
  }

  applyReturnPose(time, hop) {
    this.sipAmount = 0;
    this.typing = false;
    this.sipCup.visible = false;
    const swing = Math.sin(time * 14 + this.phase) * 0.55;
    this.torsoMesh.position.set(0, 1.0, 0);
    this.torsoMesh.rotation.set(0.05, 0, Math.sin(time * 14 + this.phase) * 0.04);
    this.headGroup.position.set(0, 1.58, 0.04);
    this.headGroup.rotation.set(0.08, 0, Math.sin(time * 7 + this.phase) * 0.05);
    this.armL.position.set(-0.31, 1.24, 0.02);
    this.armL.rotation.set(swing, 0, -0.06);
    this.armR.position.set(0.31, 1.24, 0.02);
    this.armR.rotation.set(-swing, 0, 0.06);
    this.legL.position.set(-0.13, 0.7, 0);
    this.legL.rotation.set(swing * 0.8, 0, 0);
    this.legR.position.set(0.13, 0.7, 0);
    this.legR.rotation.set(-swing * 0.8, 0, 0);
    this.root.position.y = this.baseY + hop;
  }

  // ---------- Ragdoll ----------
  createRagdoll() {
    if (this.ragdoll) return;
    const yaw = this.state === 'returning' ? this.root.rotation.y : 0;
    const rootX = this.root.position.x;
    const rootY = this.baseY;
    const rootZ = this.root.position.z;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const wp = (lx, ly, lz) => new CANNON.Vec3(rootX + lx * cy + lz * sy, rootY + ly, rootZ - lx * sy + lz * cy);
    const yq = new CANNON.Quaternion();
    yq.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
    const qx = (angle) => {
      const q = new CANNON.Quaternion();
      q.setFromEuler(angle, 0, 0);
      return q;
    };
    const qmul = (a, b) => {
      const out = new CANNON.Quaternion();
      a.mult(b, out);
      return out;
    };

    const makeBody = (name, shape, mass, pos, quat) => {
      const body = new CANNON.Body({
        mass,
        shape,
        linearDamping: 0.07,
        angularDamping: 0.34
      });
      body.position.copy(pos);
      body.quaternion.copy(quat);
      body.allowSleep = true;
      body.sleepSpeedLimit = 0.24;
      body.sleepTimeLimit = 0.85;
      this.world.addBody(body);
      return body;
    };

    const torso = makeBody('torso', new CANNON.Box(new CANNON.Vec3(0.25, 0.31, 0.17)), 3.2, wp(0, 1.0, 0), yq);
    const head = makeBody('head', new CANNON.Sphere(0.27), 1.1, wp(0, 1.58, 0.04), yq);
    const armL = makeBody('armL', new CANNON.Box(new CANNON.Vec3(0.09, 0.28, 0.09)), 0.62, wp(-0.31, 1.1517, 0.2856), qmul(yq, qx(-1.25)));
    const armR = makeBody('armR', new CANNON.Box(new CANNON.Vec3(0.09, 0.28, 0.09)), 0.62, wp(0.31, 1.1517, 0.2856), qmul(yq, qx(-1.25)));
    const legL = makeBody('legL', new CANNON.Box(new CANNON.Vec3(0.11, 0.33, 0.11)), 0.95, wp(-0.13, 0.6276, 0.322), qmul(yq, qx(-1.35)));
    const legR = makeBody('legR', new CANNON.Box(new CANNON.Vec3(0.11, 0.33, 0.11)), 0.95, wp(0.13, 0.6276, 0.322), qmul(yq, qx(-1.35)));

    const constraints = [];
    const joint = (bodyA, pivotA, bodyB, pivotB) => {
      const c = new CANNON.PointToPointConstraint(bodyA, pivotA, bodyB, pivotB);
      c.collideConnected = false;
      this.world.addConstraint(c);
      constraints.push(c);
    };
    joint(torso, new CANNON.Vec3(0, 0.31, 0), head, new CANNON.Vec3(0, -0.27, -0.04));
    joint(torso, new CANNON.Vec3(-0.31, 0.24, 0.02), armL, new CANNON.Vec3(0, 0.28, 0));
    joint(torso, new CANNON.Vec3(0.31, 0.24, 0.02), armR, new CANNON.Vec3(0, 0.28, 0));
    joint(torso, new CANNON.Vec3(-0.13, -0.31, 0), legL, new CANNON.Vec3(0, 0.33, 0));
    joint(torso, new CANNON.Vec3(0.13, -0.31, 0), legR, new CANNON.Vec3(0, 0.33, 0));

    const g = geometries();
    const addMesh = (geo, material) => {
      const m = new THREE.Mesh(geo, material);
      m.castShadow = true;
      this.scene.add(m);
      this.ragdollMeshes.push(m);
      return m;
    };
    const torsoMesh = addMesh(g.torso, this.shirtMat);
    const armLMesh = addMesh(g.arm, this.shirtMat);
    const armRMesh = addMesh(g.arm, this.shirtMat);
    const legLMesh = addMesh(g.leg, this.pantsMat);
    const legRMesh = addMesh(g.leg, this.pantsMat);
    const headGroup = this.makeHead();
    this.scene.add(headGroup);
    this.ragdollMeshes.push(headGroup);

    this.ragdoll = {
      bodies: { torso, head, armL, armR, legL, legR },
      constraints,
      meshes: { torso: torsoMesh, head: headGroup, armL: armLMesh, armR: armRMesh, legL: legLMesh, legR: legRMesh }
    };
    this.root.visible = false;
    this.state = 'ragdoll';
    this.spot.paperActive = false;
    this.hitCount++;
    this.syncRagdoll();
  }

  syncRagdoll() {
    if (!this.ragdoll) return;
    const { bodies, meshes } = this.ragdoll;
    for (const key of Object.keys(bodies)) {
      const body = bodies[key];
      const mesh = meshes[key];
      if (!mesh) continue;
      mesh.position.set(body.position.x, body.position.y, body.position.z);
      mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    }
  }

  applyHitImpulse(dx, dz, k) {
    if (!this.ragdoll) return;
    const b = this.ragdoll.bodies;
    const r = (n) => (Math.random() - 0.5) * n;
    const impulse = (body, ix, iy, iz, px = 0, py = 0, pz = 0) => {
      body.wakeUp();
      body.applyImpulse(new CANNON.Vec3(ix, iy, iz), new CANNON.Vec3(px, py, pz));
    };
    impulse(b.torso, dx * 4.8 * k, 2.9 * k, dz * 4.8 * k, r(0.14), 0.18, r(0.12));
    impulse(b.head, dx * 2.0 * k + r(1.2), 2.5 * k, dz * 2.0 * k + r(1.2), 0, 0.1, 0);
    impulse(b.armL, (r(1.2) - 0.35) * k, 1.0 * k, (0.9 + r(1.0)) * k, 0, r(0.1), 0);
    impulse(b.armR, (r(1.2) + 0.35) * k, 1.0 * k, (-0.9 + r(1.0)) * k, 0, r(0.1), 0);
    impulse(b.legL, r(1.0) * k, 0.8 * k, r(1.0) * k, 0, r(0.1), 0);
    impulse(b.legR, r(1.0) * k, 0.8 * k, r(1.0) * k, 0, r(0.1), 0);
  }

  /** Apply a tool hit. Creates (or adds to) the ragdoll. Returns true when a new ragdoll was made. */
  knock({ dir, power = 1 } = {}) {
    let dx = dir ? dir.x : 0;
    let dz = dir ? dir.z : -1;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) {
      dx = 0;
      dz = -1;
    } else {
      dx /= len;
      dz /= len;
    }
    const k = clamp(power, 0.3, 1.35);
    let fresh = false;
    if (!this.ragdoll) {
      this.createRagdoll();
      fresh = true;
    }
    this.ragdollTimeLeft = Math.max(this.ragdollTimeLeft, (fresh ? 3.3 : 3.6) + Math.random() * 0.9);
    this.applyHitImpulse(dx, dz, k);
    return fresh;
  }

  removeRagdoll() {
    if (!this.ragdoll) return;
    const { bodies, constraints, meshes } = this.ragdoll;
    for (const c of constraints) this.world.removeConstraint(c);
    for (const body of Object.values(bodies)) this.world.removeBody(body);
    for (const mesh of Object.values(meshes)) this.scene.remove(mesh);
    this.ragdoll = null;
    this.ragdollMeshes = [];
  }

  startReturn() {
    if (!this.ragdoll) return;
    const torso = this.ragdoll.bodies.torso;
    let free;
    if (typeof this.findFreeSpot === 'function') {
      free = this.findFreeSpot(torso.position.x, torso.position.z, this.spot.floor || 0);
    } else {
      free = { x: clamp(torso.position.x, -26, 26), z: clamp(torso.position.z, -16, 25) };
    }
    this.removeRagdoll();
    this.root.visible = true;
    this.root.position.set(free.x, this.baseY, free.z);
    const dx = this.spot.seatX - free.x;
    const dz = this.spot.seatZ - free.z;
    const dist = Math.hypot(dx, dz);
    this.returnYaw = dist > 0.15 ? Math.atan2(dx, dz) : 0;
    this.root.rotation.set(0, this.returnYaw, 0);
    this.returnFromX = free.x;
    this.returnFromZ = free.z;
    this.returnT = 0;
    this.returnDuration = clamp(dist / 3.2, 0.65, 2.5);
    this.state = 'returning';
    this.applyReturnPose(0, 0);
    this.say(pick(GRUMBLES), 'angry');
  }

  update(dt, time) {
    if (dt > 0.1) dt = 0.1;
    if (this.pokeT > 0) this.pokeT = Math.max(0, this.pokeT - dt);
    if (this.stampLeft > 0) {
      this.stampLeft = Math.max(0, this.stampLeft - dt);
      if (this.stampLeft === 0) {
        this.stampWord = '';
        this.screenDirty = true;
      }
    }

    if (this.state === 'ragdoll') {
      this.syncRagdoll();
      this.ragdollTimeLeft -= dt;
      this.spot.paperActive = false;
      this.sipAmount = 0;
      this.typing = false;
      this.sipCup.visible = false;
      if (this.ragdollTimeLeft <= 0) this.startReturn();
      return;
    }

    if (this.state === 'returning') {
      this.spot.paperActive = false;
      this.returnT = Math.min(1, this.returnT + dt / this.returnDuration);
      const u = this.returnT;
      const x = this.returnFromX + (this.spot.seatX - this.returnFromX) * u;
      const z = this.returnFromZ + (this.spot.seatZ - this.returnFromZ) * u;
      const targetYaw = Math.abs(u - 1) < 0.02 ? 0 : this.returnYaw;
      this.root.position.set(x, this.baseY, z);
      this.root.rotation.y += (targetYaw - this.root.rotation.y) * Math.min(1, dt * 10);
      const hop = Math.abs(Math.sin(u * Math.PI * 5)) * 0.1 * (1 - u * 0.35);
      this.applyReturnPose(time, hop);
      if (u >= 1) {
        this.root.position.set(this.spot.seatX, this.baseY, this.spot.seatZ);
        this.root.rotation.set(0, 0, 0);
        this.state = 'desk';
        this.root.visible = true;
        this.screenDirty = true;
        if (typeof this.onSit === 'function') this.onSit(this);
        this.applyDeskPose(this.effectiveMood(), time);
      }
      return;
    }

    // At the desk.
    this.root.position.x = this.spot.seatX;
    this.root.position.z = this.spot.seatZ;
    this.root.position.y = this.baseY;
    this.root.rotation.set(0, 0, 0);

    if (this.awake) {
      this.awakeLeft -= dt;
      if (this.awakeLeft <= 0) {
        this.awake = false;
        this.awakeLeft = 0;
        this.screenDirty = true;
        this.say('Okay. Back to sleep.', 'zzz');
      }
    }

    let mood = this.effectiveMood();
    if (mood !== this.lastScreenMood) this.screenDirty = true;
    this.spot.paperActive = mood === 'working';
    this.applyDeskPose(mood, time);

    // Occasional sleepy chatter.
    if ((this.status === 'waiting' || this.status === 'idle') && !this.awake) {
      this.sayTimer -= dt;
      if (this.sayTimer <= 0) {
        this.sayTimer = 14 + Math.random() * 16;
        this.say(pick(['Zzz…', 'Five more minutes…', 'Is it coffee o\'clock yet?', 'Dreaming of electric sheep…']), 'zzz');
      }
    }

    // Screen refresh and CRT flicker.
    const screen = this.spot.screen;
    if (screen) {
      this.screenClock += dt;
      const interval = mood === 'working' ? 0.8 : 2.4;
      if (this.screenDirty || this.screenClock >= interval) {
        this.screenTicker++;
        this.paintNow();
      }
      let flicker = 1;
      if (mood === 'working') flicker = 0.91 + 0.09 * Math.sin(time * 34 + this.phase);
      else if (mood === 'failed') flicker = 0.84 + 0.14 * Math.abs(Math.sin(time * 23 + this.phase));
      if (typeof screen.setFlicker === 'function') screen.setFlicker(flicker);
    }
  }

  getAimPoint(target = new THREE.Vector3()) {
    if (this.ragdoll) {
      const b = this.ragdoll.bodies.torso;
      return target.set(b.position.x, b.position.y, b.position.z);
    }
    return target.set(this.root.position.x, this.root.position.y + 1.24, this.root.position.z);
  }

  getTorsoWorld(target = new THREE.Vector3()) {
    if (this.ragdoll) {
      const b = this.ragdoll.bodies.torso;
      return target.set(b.position.x, b.position.y, b.position.z);
    }
    return target.set(this.root.position.x, this.root.position.y + 1.0, this.root.position.z);
  }

  getHeadWorld(target = new THREE.Vector3()) {
    if (this.ragdoll) {
      const b = this.ragdoll.bodies.head;
      return target.set(b.position.x, b.position.y + 0.3, b.position.z);
    }
    return target.set(this.root.position.x, this.root.position.y + 2.0, this.root.position.z);
  }

  dispose() {
    unregisterWorker(this);
    this.removeRagdoll();
    this.scene.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) obj.geometry = null;
    });
    // Shared geometries and materials stay alive for the next worker.
    if (this.onSay) this.onSay = null;
    if (this.onSit) this.onSit = null;
  }
}

export const WORKER_QUIPS = { GRUMBLES, POKES };
