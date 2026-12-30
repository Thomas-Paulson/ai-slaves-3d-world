// Tools, first-person tool view models, particle bursts and floating text pops.
// No external art or audio files: every shape is built here.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const deg = THREE.MathUtils.degToRad;

export const TOOLS = {
  whip: {
    key: 'whip',
    label: 'Whip',
    range: 5.4,
    cone: Math.cos(deg(13)),
    power: 1.0,
    cooldown: 0.42,
    anim: 0.38,
    hitWord: 'CRACK!',
    sfx: 'whip',
    colors: ['#ffd447', '#ff8a3d', '#ff5d8f', '#fff6df'],
    shake: 0.03
  },
  newspaper: {
    key: 'newspaper',
    label: 'Newspaper',
    range: 3.4,
    cone: Math.cos(deg(15)),
    power: 0.82,
    cooldown: 0.36,
    anim: 0.34,
    hitWord: 'WHAP!',
    sfx: 'paper',
    colors: ['#fff6df', '#ffd447', '#4b8dff', '#ff8a3d'],
    shake: 0.02
  },
  spray: {
    key: 'spray',
    label: 'Spray',
    range: 4.4,
    cone: Math.cos(deg(22)),
    power: 0.62,
    cooldown: 0.34,
    anim: 0.32,
    hitWord: 'PSSST!',
    sfx: 'spray',
    colors: ['#dff8ff', '#8fdcff', '#ffffff', '#b8f1ff'],
    shake: 0.008
  },
  stamp: {
    key: 'stamp',
    label: 'Rubber stamp',
    range: 3.0,
    cone: Math.cos(deg(15)),
    power: 0.95,
    cooldown: 0.5,
    anim: 0.4,
    hitWord: 'STAMP!',
    sfx: 'stamp',
    colors: ['#ef4455', '#ffd447', '#fff6df', '#ff8a3d'],
    shake: 0.028
  },
  bat: {
    key: 'bat',
    label: 'Baseball bat',
    weapon: true,
    range: 3.1,
    cone: Math.cos(deg(15)),
    power: 1.25,
    cooldown: 0.55,
    anim: 0.46,
    hitWord: 'BONK!',
    sfx: 'bat',
    colors: ['#fff6df', '#ffd447', '#ff8a3d', '#fffaf0'],
    shake: 0.04
  },
  gun: {
    key: 'gun',
    label: 'Gun',
    weapon: true,
    range: 11.0,
    cone: Math.cos(deg(6)),
    power: 1.15,
    cooldown: 0.6,
    anim: 0.34,
    hitWord: 'BANG!',
    sfx: 'gun',
    colors: ['#fff3c4', '#ffd447', '#ff8a3d', '#fffaf0'],
    shake: 0.045
  }
};

function flat(hex) {
  return new THREE.MeshLambertMaterial({ color: hex });
}

export class ToolView {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'tool-view';
    camera.add(this.root);
    this.groups = {};
    this.action = null;
    this.current = 'whip';

    const add = (group, geo, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = false;
      group.add(m);
      return m;
    };

    // ---------- Whip ----------
    {
      const g = new THREE.Group();
      g.position.set(0.42, -0.33, -0.6);
      g.rotation.set(0.2, 0.0, -0.4);
      g.scale.setScalar(0.66);
      const handle = add(g, new THREE.CylinderGeometry(0.034, 0.046, 0.34, 8), flat('#8b4a20'), 0, 0, 0, 0, 0, -0.22);
      add(g, new THREE.CylinderGeometry(0.052, 0.052, 0.06, 8), flat('#ffd447'), 0.038, 0.165, 0, 0, 0, -0.22);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.04, 0.18, 0),
        new THREE.Vector3(0.03, 0.33, 0.0),
        new THREE.Vector3(-0.09, 0.43, 0.01),
        new THREE.Vector3(-0.27, 0.4, 0.02),
        new THREE.Vector3(-0.36, 0.26, 0.01),
        new THREE.Vector3(-0.27, 0.12, 0.0),
        new THREE.Vector3(-0.16, 0.16, 0.0)
      ]);
      const lash = add(g, new THREE.TubeGeometry(curve, 28, 0.017, 6, false), flat('#5a2d14'), 0, 0, 0);
      add(g, new THREE.SphereGeometry(0.03, 8, 6), flat('#fff6df'), -0.16, 0.16, 0);
      this.groups.whip = { g, base: g.position.clone(), baseRot: g.rotation.clone(), lash, handle };
      this.root.add(g);
    }

    // ---------- Rolled newspaper ----------
    {
      const g = new THREE.Group();
      g.position.set(0.38, -0.31, -0.52);
      g.rotation.set(-0.25, 0.18, -0.92);
      add(g, new THREE.CylinderGeometry(0.056, 0.068, 0.58, 10), flat('#fff6df'), 0, 0, 0);
      add(g, new THREE.CylinderGeometry(0.071, 0.071, 0.05, 10), flat('#ff8a3d'), 0, 0.15, 0);
      add(g, new THREE.CylinderGeometry(0.063, 0.063, 0.04, 10), flat('#4b8dff'), 0, -0.16, 0);
      add(g, new THREE.CylinderGeometry(0.058, 0.058, 0.02, 10), flat('#3d3550'), 0, 0.295, 0);
      this.groups.newspaper = { g, base: g.position.clone(), baseRot: g.rotation.clone() };
      this.root.add(g);
    }

    // ---------- Spray bottle ----------
    {
      const g = new THREE.Group();
      g.position.set(0.35, -0.39, -0.5);
      g.rotation.set(0.0, -0.18, 0.0);
      add(g, new RoundedBoxGeometry(0.15, 0.25, 0.11, 3, 0.045), flat('#1db7b0'), 0, 0.01, 0);
      add(g, new RoundedBoxGeometry(0.17, 0.09, 0.14, 2, 0.035), flat('#ffd447'), 0, 0.18, 0);
      add(g, new THREE.CylinderGeometry(0.028, 0.034, 0.09, 8), flat('#3d3550'), 0, 0.19, -0.1, Math.PI / 2, 0, 0);
      add(g, new RoundedBoxGeometry(0.045, 0.13, 0.05, 2, 0.02), flat('#ff5d8f'), -0.09, 0.1, 0.04, 0, 0, -0.4);
      add(g, new RoundedBoxGeometry(0.09, 0.12, 0.025, 2, 0.012), flat('#fff6df'), 0, 0.01, 0.06);
      this.groups.spray = { g, base: g.position.clone(), baseRot: g.rotation.clone() };
      this.root.add(g);
    }

    // ---------- Rubber stamp ----------
    {
      const g = new THREE.Group();
      g.position.set(0.35, -0.33, -0.5);
      g.rotation.set(-0.1, 0.28, 0.08);
      add(g, new RoundedBoxGeometry(0.23, 0.09, 0.19, 2, 0.035), flat('#ef4455'), 0, -0.14, 0);
      add(g, new RoundedBoxGeometry(0.25, 0.035, 0.21, 2, 0.015), flat('#3d3550'), 0, -0.2, 0);
      add(g, new THREE.CylinderGeometry(0.05, 0.065, 0.25, 10), flat('#b56a36'), 0, 0.03, 0);
      add(g, new THREE.SphereGeometry(0.085, 12, 10), flat('#ffd447'), 0, 0.19, 0);
      add(g, new RoundedBoxGeometry(0.15, 0.04, 0.03, 2, 0.012), flat('#fff6df'), 0, -0.12, 0.1);
      this.groups.stamp = { g, base: g.position.clone(), baseRot: g.rotation.clone() };
      this.root.add(g);
    }

    // ---------- Baseball bat (from the armory) ----------
    {
      const g = new THREE.Group();
      g.position.set(0.4, -0.37, -0.58);
      g.rotation.set(0.15, 0.1, -0.72);
      g.scale.setScalar(0.86);
      add(g, new THREE.CylinderGeometry(0.045, 0.036, 0.42, 10), flat('#3d3550'), 0, -0.36, 0);
      add(g, new THREE.SphereGeometry(0.06, 10, 8), flat('#2a2e42'), 0, -0.59, 0);
      add(g, new THREE.CylinderGeometry(0.04, 0.046, 0.09, 10), flat('#ffd447'), 0, -0.12, 0);
      add(g, new THREE.CylinderGeometry(0.076, 0.042, 0.78, 12), flat('#d9a566'), 0, 0.32, 0);
      add(g, new THREE.SphereGeometry(0.076, 12, 10), flat('#c98d52'), 0, 0.72, 0);
      this.groups.bat = { g, base: g.position.clone(), baseRot: g.rotation.clone() };
      this.root.add(g);
    }

    // ---------- Cartoon gun (from the armory) ----------
    {
      const g = new THREE.Group();
      g.position.set(0.34, -0.3, -0.56);
      g.rotation.set(0.02, -0.08, 0.02);
      add(g, new RoundedBoxGeometry(0.15, 0.17, 0.38, 2, 0.04), flat('#2a2e4a'), 0, 0.02, -0.06);
      add(g, new THREE.CylinderGeometry(0.05, 0.055, 0.3, 10), flat('#3d4a66'), 0, 0.07, -0.34, Math.PI / 2, 0, 0);
      add(g, new THREE.CylinderGeometry(0.062, 0.062, 0.06, 10), flat('#ff8a3d'), 0, 0.07, -0.5, Math.PI / 2, 0, 0);
      add(g, new RoundedBoxGeometry(0.12, 0.3, 0.14, 2, 0.04), flat('#7b4a2a'), 0, -0.18, 0.06, 0.24, 0, 0);
      add(g, new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI), flat('#5a6782'), 0, -0.05, -0.02, 0, Math.PI / 2, 0);
      add(g, new THREE.BoxGeometry(0.05, 0.06, 0.06), flat('#ffd447'), 0, 0.12, 0.1);
      this.groups.gun = { g, base: g.position.clone(), baseRot: g.rotation.clone() };
      this.root.add(g);
    }

    this.select('whip');
  }

  select(key) {
    if (!this.groups[key]) return;
    this.current = key;
    for (const [k, item] of Object.entries(this.groups)) item.g.visible = k === key;
    this.action = null;
  }

  play(key, duration) {
    if (key !== this.current) this.select(key);
    this.action = { key, t: 0, dur: Math.max(0.16, duration || 0.35) };
  }

  update(dt, time, walkBob = 0) {
    const item = this.groups[this.current];
    if (!item) return;
    if (this.action) {
      this.action.t += dt;
      if (this.action.t >= this.action.dur) this.action = null;
    }
    const active = this.action && this.action.key === this.current;
    const u = active ? this.action.t / this.action.dur : 0;
    const s = active ? Math.sin(Math.PI * Math.min(1, Math.max(0, u))) : 0;
    const sFast = active ? Math.sin(Math.PI * Math.min(1, Math.max(0, u * 1.35))) : 0;
    const idleX = Math.sin(time * 1.3) * 0.007 + Math.sin(time * 8.5) * 0.01 * walkBob;
    const idleY = Math.sin(time * 2.1) * 0.007 + Math.cos(time * 9.2) * 0.012 * walkBob;
    const g = item.g;
    g.position.set(item.base.x + idleX, item.base.y + idleY, item.base.z);
    g.rotation.set(item.baseRot.x, item.baseRot.y, item.baseRot.z + Math.sin(time * 1.6) * 0.02);

    if (this.current === 'whip') {
      g.rotation.x += -1.05 * s;
      g.rotation.z += 0.55 * s;
      g.position.y += 0.1 * s;
      g.position.z += -0.1 * s;
      if (item.lash) {
        item.lash.rotation.z = -0.45 * sFast;
        item.lash.scale.setScalar(1 + 0.2 * sFast);
      }
    } else if (this.current === 'newspaper') {
      g.rotation.z += -1.45 * s;
      g.rotation.x += 0.35 * s;
      g.position.z += -0.12 * s;
      g.position.x += -0.06 * s;
    } else if (this.current === 'spray') {
      g.rotation.x += -0.18 * sFast;
      g.position.z += 0.07 * sFast;
      g.position.y += 0.025 * sFast;
    } else if (this.current === 'stamp') {
      g.rotation.x += -0.62 * s;
      g.position.y += -0.13 * s;
      g.position.z += -0.1 * s;
    } else if (this.current === 'bat') {
      g.rotation.x += -1.15 * s;
      g.rotation.z += -0.55 * s;
      g.position.z += -0.14 * s;
      g.position.x += -0.04 * s;
      g.position.y += 0.04 * s;
    } else if (this.current === 'gun') {
      g.rotation.x += 0.42 * sFast;
      g.position.z += 0.09 * sFast;
      g.position.y += 0.025 * sFast;
    }
  }

  getMuzzleWorld(target) {
    target.set(0.33, -0.23, -0.72);
    return this.camera.localToWorld(target);
  }

  dispose() {
    this.camera.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      }
    });
  }
}

export class Particles {
  constructor(scene, count = 240) {
    this.scene = scene;
    this.count = count;
    this.cursor = 0;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.grav = new Float32Array(count);
    this.drag = new Float32Array(count);
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3);
    this.colAttr = new THREE.BufferAttribute(this.col, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    const mat = new THREE.PointsMaterial({
      size: 0.145,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.tmpColor = new THREE.Color();
  }

  spawn(x, y, z, vx, vy, vz, colorHex, life, gravity = 8, drag = 0.7) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.tmpColor.set(colorHex);
    // convert to linear for the vertex color attribute
    this.tmpColor.convertSRGBToLinear();
    this.col[i * 3] = this.tmpColor.r;
    this.col[i * 3 + 1] = this.tmpColor.g;
    this.col[i * 3 + 2] = this.tmpColor.b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = gravity;
    this.drag[i] = drag;
  }

  burst(point, colors, count = 16, { speed = 3.2, up = 2.4, life = 0.65, gravity = 9, spread = 1 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = Math.random() * 1.2 - 0.15;
      const sp = speed * (0.45 + Math.random() * 0.7);
      const vx = Math.cos(a) * Math.cos(elev) * sp * spread;
      const vz = Math.sin(a) * Math.cos(elev) * sp * spread;
      const vy = (Math.sin(elev) * sp + up * Math.random()) * 0.9;
      this.spawn(
        point.x + (Math.random() - 0.5) * 0.25,
        point.y + (Math.random() - 0.5) * 0.25,
        point.z + (Math.random() - 0.5) * 0.25,
        vx,
        vy,
        vz,
        colors[i % colors.length],
        life * (0.7 + Math.random() * 0.6),
        gravity,
        0.8
      );
    }
  }

  emitMist(origin, forward) {
    for (let i = 0; i < 2; i++) {
      const rightX = forward.z;
      const rightZ = -forward.x;
      const side = (Math.random() - 0.5) * 0.2;
      const up = (Math.random() - 0.5) * 0.16;
      const sp = 2.2 + Math.random() * 1.4;
      this.spawn(
        origin.x + rightX * side + (Math.random() - 0.5) * 0.08,
        origin.y + up,
        origin.z + rightZ * side + (Math.random() - 0.5) * 0.08,
        forward.x * sp + (Math.random() - 0.5) * 0.5,
        forward.y * sp + 0.22 + (Math.random() - 0.5) * 0.3,
        forward.z * sp + (Math.random() - 0.5) * 0.5,
        ['#dff8ff', '#a9ecff', '#ffffff'][i % 3],
        0.38 + Math.random() * 0.25,
        -0.6,
        1.5
      );
    }
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.pos[i3 + 1] = -999;
        continue;
      }
      const drag = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= drag;
      this.vel[i3 + 1] = this.vel[i3 + 1] * drag - this.grav[i] * dt;
      this.vel[i3 + 2] *= drag;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.035 && this.grav[i] > 0) {
        this.pos[i3 + 1] = 0.035;
        this.vel[i3 + 1] *= -0.35;
        this.vel[i3] *= 0.55;
        this.vel[i3 + 2] *= 0.55;
      }
    }
    if (any || this.wasAny) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
    }
    this.wasAny = any;
  }

  dispose() {
    this.scene.remove(this.points);
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

export class TextPops {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
  }

  spawn(text, position, { bg = '#ef4455', color = '#ffffff', size = 1.35, life = 1.5, rise = 0.95, wobble = true } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 192);
    ctx.fillStyle = bg;
    ctx.strokeStyle = '#1f2340';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.roundRect(16, 24, 480, 140, 42);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let px = 92;
    while (px > 30) {
      ctx.font = `900 ${px}px "Trebuchet MS", Verdana, sans-serif`;
      if (ctx.measureText(text).width <= 420) break;
      px -= 4;
    }
    ctx.fillText(text, 256, 98);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(position);
    sprite.position.y += 0.25;
    sprite.renderOrder = 20;
    const baseScale = new THREE.Vector3(size * 2.35, size * 0.88, 1);
    sprite.scale.copy(baseScale);
    this.scene.add(sprite);
    this.items.push({
      sprite,
      mat,
      tex,
      life,
      maxLife: life,
      baseY: sprite.position.y,
      rise,
      baseScale,
      wobble,
      seed: Math.random() * 6
    });
    if (this.items.length > 8) this.remove(this.items[0]);
  }

  remove(item) {
    const i = this.items.indexOf(item);
    if (i >= 0) this.items.splice(i, 1);
    this.scene.remove(item.sprite);
    item.mat.dispose();
    item.tex.dispose();
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      item.life -= dt;
      if (item.life <= 0) {
        this.remove(item);
        continue;
      }
      const elapsed = item.maxLife - item.life;
      const p = Math.min(1, elapsed / 0.16);
      item.sprite.position.y = item.baseY + item.rise * Math.sqrt(elapsed / item.maxLife);
      item.mat.opacity = Math.min(1, item.life / 0.35);
      item.mat.rotation = item.wobble ? Math.sin(elapsed * 9 + item.seed) * 0.12 : 0;
      const pop = 0.55 + 0.45 * Math.sin(p * Math.PI * 0.5);
      item.sprite.scale.copy(item.baseScale).multiplyScalar(pop);
    }
  }

  dispose() {
    for (let i = this.items.length - 1; i >= 0; i--) this.remove(this.items[i]);
  }
}
