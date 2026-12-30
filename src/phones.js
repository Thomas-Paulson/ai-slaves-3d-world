// Four desk phones with real state: idle, ringing, active (on a call) and held.
// Phones ring on their own every so often on the current floor. Answer with E (or the
// phones.answer API), press E again to hang up. Hold and transfer are available to the
// phone API and through the same call state machine.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PHONE_SPOTS, FLOOR_BASE, LIFT } from './tower.js';
import { ChatterPack } from './chatter.js';

const FONT = '"Trebuchet MS", Verdana, sans-serif';

function makeLcdMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const draw = (text, bg = '#163b3a', fg = '#9ff5d8') => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 248, 120);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 46px ${FONT}`;
    ctx.fillText(String(text).slice(0, 9), 128, 66);
    tex.needsUpdate = true;
  };
  draw('READY');
  return { material, draw };
}

export class PhoneSystem {
  constructor({ scene, sfx = null, onSay = null } = {}) {
    this.scene = scene;
    this.sfx = sfx;
    this.onSay = onSay;
    this.root = new THREE.Group();
    this.root.name = 'phones';
    scene.add(this.root);
    this.visibleFloor = 0;
    this.phones = [];
    this.currentFloor = 0;
    this.ambientTimer = 6.5;
    this.ambientReady = true;
    this.onChange = null;
    this.serial = 0;
    this.greenMat = new THREE.MeshBasicMaterial({ color: '#45c96b', toneMapped: false });
    this.redMat = new THREE.MeshBasicMaterial({ color: '#ff5d6c', toneMapped: false });

    PHONE_SPOTS.forEach((spot, i) => this.phones.push(this.buildPhone(spot, i)));

    // A couple of extra call events for the user to hear about from E prompts.
    this._lastRingSound = 0;
  }

  buildPhone(spot, index) {
    const baseY = FLOOR_BASE[spot.floor] || 0;
    const g = new THREE.Group();
    g.name = `phone-${index}`;
    g.position.set(spot.x, baseY + spot.y, spot.z);
    // Phones on the left side of the room face into the room (towards +z), while the print
    // room phone sits on the right wall facing -x. All are close enough for E prompts from
    // the front, and the LCD is duplicated on the slope so it reads from any side.
    g.rotation.y = index === 3 ? -Math.PI / 2 : 0;
    this.root.add(g);
    g.visible = spot.floor === 0;

    const dark = new THREE.MeshLambertMaterial({ color: '#2d3046' });
    const mid = new THREE.MeshLambertMaterial({ color: '#464b69' });
    const cream = new THREE.MeshLambertMaterial({ color: '#f2ede0' });
    const red = this.redMat;
    const green = this.greenMat;

    const add = (mesh, x, y, z, rx = 0, ry = 0, rz = 0) => {
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return mesh;
    };
    const box = (w, h, d, x, y, z, mat, r = 0.04, rx = 0) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.45)), mat);
      return add(m, x, y, z, rx);
    };

    // Optional little phone table on the operations floor.
    if (spot.table) {
      const tableMat = new THREE.MeshLambertMaterial({ color: '#2fa9a4' });
      const legMat = new THREE.MeshLambertMaterial({ color: '#3c3a56' });
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.9, 12), legMat);
      leg.position.set(0, -spot.y + 0.45, 0);
      leg.castShadow = true;
      g.add(leg);
      const top = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.09, 0.9, 2, 0.06), tableMat);
      top.position.set(0, -spot.y + 0.94, 0);
      top.castShadow = true;
      top.receiveShadow = true;
      g.add(top);
    }

    // Phone body: a chunky wedge base with a sloped keypad.
    box(0.48, 0.085, 0.34, 0, 0.045, 0, dark, 0.05);
    box(0.42, 0.05, 0.22, 0, 0.105, -0.055, mid, 0.035, -0.16);
    // Keypad buttons (3 x 4).
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.02, 0.036), cream);
        m.position.set(-0.105 + c * 0.066, 0.143 - r * 0.004, 0.015 - r * 0.054);
        m.rotation.x = -0.16;
        g.add(m);
      }
    }
    // Handset on its cradle, left side.
    const handset = new THREE.Group();
    const hsBar = new THREE.Mesh(new RoundedBoxGeometry(0.115, 0.07, 0.36, 2, 0.035), dark);
    hsBar.castShadow = true;
    handset.add(hsBar);
    for (const ez of [-0.13, 0.13]) {
      const end = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.085, 0.105, 2, 0.04), mid);
      end.position.set(0, 0.018, ez);
      end.castShadow = true;
      handset.add(end);
    }
    handset.position.set(-0.3, 0.115, 0.05);
    handset.rotation.x = 0.0;
    g.add(handset);

    // LCD display on the sloped top and a small status LED strip.
    const lcd = makeLcdMaterial();
    const lcdMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), lcd.material);
    lcdMesh.position.set(0.055, 0.148, -0.135);
    lcdMesh.rotation.set(-0.16, 0, 0);
    g.add(lcdMesh);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), green);
    led.position.set(0.16, 0.172, -0.165);
    g.add(led);
    const led2 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), red);
    led2.position.set(0.11, 0.172, -0.165);
    g.add(led2);

    // Ring ripples. Three little arcs that pulse while the phone rings.
    const ripples = [];
    for (let r = 0; r < 3; r++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2 + r * 0.085, 0.014, 6, 22, Math.PI * 1.25), new THREE.MeshBasicMaterial({ color: '#ffd447', transparent: true, opacity: 0, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.rotation.z = r * 1.3;
      ring.position.set(0.24, 0.05, 0);
      g.add(ring);
      ripples.push(ring);
    }

    const phone = {
      index,
      label: spot.label,
      floor: spot.floor,
      floorName: ['Operations', 'Lobby & Reception', 'Break Room & Print'][spot.floor],
      localX: spot.x,
      localY: spot.y,
      localZ: spot.z,
      x: spot.x,
      y: baseY + spot.y,
      z: spot.z,
      group: g,
      handset,
      lcd,
      led,
      ripples,
      seatPoint: new THREE.Vector3(),
      state: 'idle', // idle | ringing | active | held
      ringLeft: 0,
      ringEvery: 0,
      cycle: 0,
      call: null,
      callLine: 0,
      callTimer: 0,
      transferLeft: 0,
      lcdText: 'READY',
      flash: 0,
      anchor: {
        getHeadWorld: (target) => target.set(phone.x, phone.y + 0.62, phone.z)
      }
    };
    phone.phone = phone;
    return phone;
  }

  setFloor(level) {
    this.visibleFloor = level;
    for (const phone of this.phones) phone.group.visible = phone.floor === level;
  }

  getTargets(level = this.visibleFloor) {
    const out = [];
    for (const phone of this.phones) {
      if (phone.floor !== level) continue;
      out.push({ phone, point: new THREE.Vector3(phone.x, phone.y + 0.13, phone.z) });
    }
    return out;
  }

  setLcd(phone, text, bg = '#163b3a', fg = '#9ff5d8') {
    phone.lcdText = text;
    try { phone.lcd.draw(text, bg, fg); } catch { /* ignore */ }
  }

  say(phone, text, kind = '') {
    if (typeof this.onSay === 'function') {
      try { this.onSay(phone, text, kind); } catch { /* ignore */ }
    }
  }

  sfxPlay(name, phone) {
    this.sfx?.play?.(name, { x: phone.x, y: phone.y + 0.2, z: phone.z });
  }

  /** Start a phone ringing. Seed picks the phone call; pass no seed for a random one. */
  ring(index = 0, seed = null) {
    const phone = this.phones[index];
    if (!phone) return null;
    if (phone.state === 'active' || phone.state === 'held') return this.describe(phone);
    const callSeed = seed == null ? Math.random() * 100000 : seed;
    phone.state = 'ringing';
    phone.ringLeft = 14;
    phone.ringEvery = 0.05;
    phone.cycle = 0;
    phone.call = ChatterPack.phoneCall(callSeed);
    phone.callLine = 0;
    phone.callTimer = 0;
    phone.transferLeft = 0;
    this.setLcd(phone, 'RINGING', '#3b2a12', '#ffe37a');
    phone.led.material = this.redMat;
    this._notify();
    return this.describe(phone);
  }

  answer(index = 0) {
    const phone = this.phones[index];
    if (!phone) return null;
    if (phone.state === 'ringing') {
      phone.state = 'active';
      phone.ringLeft = 0;
      phone.callTimer = 2.8;
      phone.callLine = 0;
      this.setLcd(phone, 'ON CALL', '#123326', '#9dffb0');
      phone.led.material = this.greenMat;
      this.sfxPlay('phoneAnswer', phone);
      const line = phone.call?.lines?.[0] || ChatterPack.pick('phone.greeting', index + Date.now());
      this.say(phone, line, 'phone');
      this._notify();
    } else if (phone.state === 'held') {
      phone.state = 'active';
      phone.transferLeft = 0;
      this.setLcd(phone, 'ON CALL', '#123326', '#9dffb0');
      this.sfxPlay('phoneAnswer', phone);
      this.say(phone, ChatterPack.pick('phone.transfer', index + Date.now()), 'phone');
      this._notify();
    }
    return this.describe(phone);
  }

  toggleHold(index = 0) {
    const phone = this.phones[index];
    if (!phone) return null;
    if (phone.state === 'active') {
      phone.state = 'held';
      phone.transferLeft = 0;
      this.setLcd(phone, 'HOLD', '#3b2a12', '#ffe37a');
      this.sfxPlay('phoneAnswer', phone);
      this.say(phone, ChatterPack.pick('phone.transfer', index + 11), 'phone');
      this._notify();
    } else if (phone.state === 'held') {
      phone.state = 'active';
      this.setLcd(phone, 'ON CALL', '#123326', '#9dffb0');
      this.sfxPlay('phoneAnswer', phone);
      this._notify();
    }
    return this.describe(phone);
  }

  /** Send the call up the chain to Buffy. The caller is "on hold" until she picks up. */
  transfer(index = 0) {
    const phone = this.phones[index];
    if (!phone) return null;
    if (phone.state === 'active' || phone.state === 'held') {
      phone.state = 'held';
      phone.transferLeft = 2.2;
      this.setLcd(phone, 'TRANSFER', '#2c1f4f', '#e7d4ff');
      this.sfxPlay('phoneAnswer', phone);
      this.say(phone, ChatterPack.pick('phone.transfer', index + 23), 'phone');
      this._notify();
    }
    return this.describe(phone);
  }

  hangUp(index = 0) {
    const phone = this.phones[index];
    if (!phone) return null;
    if (phone.state !== 'idle') {
      phone.state = 'idle';
      phone.call = null;
      phone.ringLeft = 0;
      phone.transferLeft = 0;
      this.setLcd(phone, 'READY');
      phone.led.material = this.greenMat;
      this.sfxPlay('phoneHangup', phone);
      this._notify();
    }
    return this.describe(phone);
  }

  describe(phone) {
    return { index: phone.index, floor: phone.floor, label: phone.label, state: phone.state, lcd: phone.lcdText };
  }

  getStates() {
    return this.phones.map((phone) => ({
      index: phone.index,
      floor: phone.floor,
      floorName: phone.floorName,
      label: phone.label,
      state: phone.state,
      lcd: phone.lcdText,
      at: { x: phone.x, y: phone.y, z: phone.z }
    }));
  }

  phoneAtPoint(point, level = this.visibleFloor) {
    let best = null;
    let bestDist = 0.85;
    for (const phone of this.phones) {
      if (phone.floor !== level) continue;
      const d = Math.hypot(phone.x - point.x, phone.y - point.y, phone.z - point.z);
      if (d < bestDist) {
        best = phone;
        bestDist = d;
      }
    }
    return best;
  }

  nearest(level, x, z) {
    let best = null;
    let bestDist = Infinity;
    for (const phone of this.phones) {
      if (phone.floor !== level) continue;
      const d = Math.hypot(phone.x - x, phone.z - z);
      if (d < bestDist) { best = phone; bestDist = d; }
    }
    return best;
  }

  update(dt, floor = this.visibleFloor) {
    this.currentFloor = floor;
    // Ambient ring timer: one phone on the current floor rings every 22-34 seconds.
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0 && floor === this.currentFloor) {
      const onFloor = this.phones.filter((p) => p.floor === floor);
      const free = onFloor.filter((p) => p.state === 'idle');
      const anyBusy = onFloor.some((p) => p.state === 'ringing' || p.state === 'active' || p.state === 'held');
      if (free.length && !anyBusy) {
        // On the operations floor, phone 0 near the spawn point rings first so it is easy to find.
        const target = floor === 0 && free.some((p) => p.index === 0) && !this._firstRingDone
          ? free.find((p) => p.index === 0)
          : free[Math.floor(Math.random() * free.length)];
        this._firstRingDone = true;
        this.ring(target.index);
        if (floor === 0) {
          // Mention the ringing phone once in a speech bubble so the player knows to look around.
          try { this.onHint?.('A phone is ringing somewhere on this floor. Follow the sound and press E to answer.'); } catch { /* ignore */ }
        }
      }
      this.ambientTimer = 22 + Math.random() * 12;
    }

    for (const phone of this.phones) {
      const visible = phone.floor === floor;
      if (phone.group.visible !== visible) phone.group.visible = visible;
      const t = performance.now() / 1000;

      if (phone.state === 'ringing') {
        phone.ringLeft -= dt;
        phone.ringEvery -= dt;
        phone.cycle += dt;
        // Shake the handset and flash the red LED.
        const shake = Math.sin(phone.cycle * 38) * 0.018;
        phone.handset.position.x = -0.3 + shake;
        phone.handset.position.y = 0.115 + Math.abs(Math.sin(phone.cycle * 19)) * 0.012;
        phone.handset.rotation.z = shake * 1.4;
        phone.flash += dt;
        phone.led.visible = Math.sin(phone.flash * 10) > 0;
        for (let i = 0; i < phone.ripples.length; i++) {
          const phase = ((phone.cycle * 1.15 + i / 3) % 1);
          const ring = phone.ripples[i];
          ring.material.opacity = (1 - phase) * 0.65;
          const scale = 0.7 + phase * 0.9;
          ring.scale.setScalar(scale);
        }
        if (phone.ringEvery <= 0) {
          phone.ringEvery = 1.35;
          this.sfxPlay('phoneRing', phone);
        }
        if (phone.ringLeft <= 0) {
          phone.state = 'idle';
          this.setLcd(phone, 'MISSED', '#3b1a1a', '#ffb0b0');
          phone.handset.position.set(-0.3, 0.115, 0.05);
          phone.handset.rotation.z = 0;
          for (const ring of phone.ripples) ring.material.opacity = 0;
          this._notify();
        }
      } else if (phone.state === 'active') {
        phone.handset.position.set(-0.3, 0.115, 0.05);
        phone.handset.rotation.z = 0;
        phone.led.material = this.greenMat;
        phone.led.visible = true;
        for (const ring of phone.ripples) ring.material.opacity = 0;
        if (phone.call) {
          phone.callTimer -= dt;
          if (phone.callTimer <= 0) {
            phone.callTimer = 4.2;
            phone.callLine += 1;
            const lines = phone.call.lines || [];
            if (phone.callLine >= lines.length) phone.callLine = 0;
            if (lines.length) this.say(phone, lines[phone.callLine], 'phone');
          }
        }
      } else if (phone.state === 'held') {
        phone.handset.position.set(-0.3, 0.115, 0.05);
        phone.handset.rotation.z = 0;
        phone.led.material = this.redMat;
        phone.led.visible = Math.sin(t * 6) > 0;
        for (const ring of phone.ripples) ring.material.opacity = 0;
        if (phone.transferLeft > 0) {
          phone.transferLeft -= dt;
          if (phone.transferLeft <= 0) {
            phone.transferLeft = 0;
            phone.state = 'active';
            phone.callTimer = 3.2;
            this.setLcd(phone, 'ON CALL', '#123326', '#9dffb0');
            this.sfxPlay('phoneAnswer', phone);
            this.say(phone, 'Buffy took the call. She says she is "thrilled" and wants coffee.', 'phone');
            this._notify();
          }
        }
      } else {
        // idle
        phone.led.material = phone.lcdText === 'MISSED' ? this.redMat : this.greenMat;
        phone.led.visible = phone.lcdText === 'MISSED' ? Math.sin(t * 3) > 0.2 : phone.lcdText === 'READY';
        phone.handset.position.set(-0.3, 0.115, 0.05);
        phone.handset.rotation.z = 0;
        for (const ring of phone.ripples) ring.material.opacity = 0;
      }
    }
  }

  _notify() {
    if (typeof this.onChange === 'function') {
      try { this.onChange(); } catch { /* ignore */ }
    }
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material?.dispose();
      }
    });
  }
}
