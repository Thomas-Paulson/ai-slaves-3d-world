// 18 golden Easter eggs hidden around the office. Each egg is a small glowing golden egg
// you can spot from the floor and collect with E. The placement data lives in tower.js.
import * as THREE from 'three';
import { EGG_SPOTS, FLOOR_BASE, FLOOR_NAMES } from './tower.js';

const EGG_JOKES = [
  'It was behind you the whole time. Classic egg.',
  'This one was hiding in the lobby. It has seen things.',
  'Golden egg! The front wall delivers.',
  'An egg near the boss ramp. Brave egg.',
  'On Buffy\'s dais. She charges rent for eggs.',
  'A hard-boiled egg in the front aisle.',
  'Reception has an egg. It is handling the phones.',
  'The sofa ate an egg. The sofa is fine.',
  'Coffee table egg. It pairs well with coffee.',
  'A plant-side egg. The plant is not sharing.',
  'A high egg on a side table. Fancy egg.',
  'The entrance mat hides an egg. Wipe your feet.',
  'Break room egg. It called dibs on the coffee.',
  'A table egg. It did not bring lunch.',
  'An egg by the vending machine. It chose the healthy option.',
  'Big copier egg. It printed itself.',
  'Paper cabinet egg. It is filed under "E".',
  'An empty cubicle egg. It is "working from home".'
];

export class EggSystem {
  constructor({ scene, onFound = null } = {}) {
    this.scene = scene;
    this.onFound = onFound;
    this.root = new THREE.Group();
    this.root.name = 'golden-eggs';
    scene.add(this.root);
    this.eggs = [];
    this.visibleFloor = 0;

    const eggGeo = new THREE.SphereGeometry(0.22, 18, 14);
    eggGeo.scale(0.82, 1.14, 0.82);
    const shellMat = new THREE.MeshStandardMaterial({
      color: '#ffd23f',
      emissive: '#a85f00',
      emissiveIntensity: 0.38,
      roughness: 0.3,
      metalness: 0.28
    });
    const ringMat = new THREE.MeshBasicMaterial({ color: '#fff2a8', transparent: true, opacity: 0.72, toneMapped: false });
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
    const haloGeo = new THREE.TorusGeometry(0.3, 0.022, 6, 20);

    EGG_SPOTS.forEach((spot, i) => {
      const group = new THREE.Group();
      const baseY = FLOOR_BASE[spot.floor] || 0;
      group.position.set(spot.x, baseY + spot.y, spot.z);
      group.visible = spot.floor === 0;
      this.root.add(group);

      const shell = new THREE.Mesh(eggGeo, shellMat);
      shell.castShadow = true;
      shell.receiveShadow = true;
      group.add(shell);
      const halo = new THREE.Mesh(haloGeo, ringMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.y = -0.22;
      group.add(halo);
      // A tiny sparkle star that twinkles on the egg.
      const spark = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), sparkMat);
      spark.position.set(0.17, 0.22, 0.12);
      group.add(spark);
      // A soft point light is too expensive for 18 eggs; a small glow disc under each is enough.
      const glow = new THREE.Mesh(new THREE.CircleGeometry(0.34, 18), new THREE.MeshBasicMaterial({ color: '#ffe37a', transparent: true, opacity: 0.20, depthWrite: false, toneMapped: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = -0.2;
      group.add(glow);

      const egg = {
        index: i,
        id: `egg-${i + 1}`,
        floor: spot.floor,
        floorName: FLOOR_NAMES[spot.floor],
        found: false,
        group,
        shell,
        spark,
        halo,
        baseY: baseY + spot.y,
        x: spot.x,
        y: baseY + spot.y,
        z: spot.z,
        joke: EGG_JOKES[i % EGG_JOKES.length],
        anchor: {
          getHeadWorld(target) {
            return target.set(spot.x, baseY + spot.y + 0.55, spot.z);
          }
        },
        userData: {
          eggId: `egg-${i + 1}`,
          floor: spot.floor,
          found: false,
          tick(dt, time = 0) {
            if (egg.found) return;
            egg.group.rotation.y = time * 0.9 + i;
            egg.group.position.y = egg.baseY + Math.sin(time * 1.8 + i * 0.9) * 0.055;
            const twinkle = 0.75 + Math.sin(time * 4.2 + i * 1.7) * 0.25;
            egg.spark.scale.setScalar(twinkle);
            egg.spark.rotation.y = -time * 2.2;
            egg.halo.rotation.z = time * 0.7;
          }
        }
      };
      egg.userData.egg = egg;
      group.userData.eggId = egg.id;
      this.eggs.push(egg);
    });
  }

  get count() {
    return this.eggs.length;
  }

  get foundCount() {
    return this.eggs.reduce((n, egg) => n + (egg.found ? 1 : 0), 0);
  }

  setFloor(level) {
    this.visibleFloor = level;
    for (const egg of this.eggs) egg.group.visible = !egg.found && egg.floor === level;
  }

  getTargets(level = this.visibleFloor) {
    const out = [];
    for (const egg of this.eggs) {
      if (egg.found || egg.floor !== level) continue;
      out.push({ egg, point: new THREE.Vector3(egg.x, egg.y, egg.z), floor: egg.floor });
    }
    return out;
  }

  /** Collect an egg. Returns { found, total, egg, joke } or null if it was already found. */
  collect(indexOrEgg) {
    const egg = typeof indexOrEgg === 'number'
      ? this.eggs[indexOrEgg]
      : (indexOrEgg && typeof indexOrEgg === 'object' && 'found' in indexOrEgg ? indexOrEgg : this.eggs.find((e) => e.id === indexOrEgg || e.index === Number(indexOrEgg)));
    if (!egg || egg.found) return null;
    if (egg.floor !== this.visibleFloor) return null;
    egg.found = true;
    egg.userData.found = true;
    egg.group.visible = false;
    const found = this.foundCount;
    const result = { found, total: this.eggs.length, egg, joke: egg.joke, index: egg.index, floor: egg.floor };
    if (typeof this.onFound === 'function') this.onFound(result);
    return result;
  }

  /** Development/test helper: collect by index without the floor check. */
  forceCollect(index) {
    const egg = this.eggs[index];
    if (!egg || egg.found) return null;
    egg.found = true;
    egg.userData.found = true;
    egg.group.visible = false;
    return { found: this.foundCount, total: this.eggs.length, egg, joke: egg.joke };
  }

  reset() {
    for (const egg of this.eggs) {
      egg.found = false;
      egg.userData.found = false;
      egg.group.visible = egg.floor === this.visibleFloor;
    }
  }

  update(dt, time = performance.now() / 1000) {
    for (const egg of this.eggs) {
      if (egg.found || egg.floor !== this.visibleFloor) continue;
      egg.userData.tick(dt, time);
    }
  }

  list() {
    return this.eggs.map((egg) => ({
      index: egg.index,
      id: egg.id,
      floor: egg.floor,
      floorName: egg.floorName,
      x: egg.x,
      y: egg.y,
      z: egg.z,
      found: egg.found,
      joke: egg.joke
    }));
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
