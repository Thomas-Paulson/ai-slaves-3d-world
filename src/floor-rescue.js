// Free the player when a live feed rebuild drops new rooms or desks onto them on an upper floor.
// The colliders are rebuilt from the current layout, the same way world.js builds them.
import { computeLayout } from './world.js';

const R = 0.36;
const BOUNDS = { minX: -26.1, maxX: 26.1, minZ: -24.2, maxZ: 25.9 };

function collidersFor(state) {
  const projects = (state.projects || []).map((d, i) => {
    const chats = [];
    for (let k = 0; k < (d.chats || 0); k++) chats.push({ id: `rescue-${i}-${k}`, title: `rescue-${i}-${k}`, status: 'working', lastMessage: '', url: '', active: false });
    return { id: `rescue-${i}`, name: d.name, site: 'feed', siteLabel: '', local: false, chats };
  });
  const layout = computeLayout(projects);
  const out = {};
  for (const dept of layout.departments) {
    const f = dept.floor || 0;
    if (f === 0) continue;
    if (!out[f]) out[f] = [];
    const { centerX: cx, centerZ: cz, frontZ, backZ, halfW, width } = dept;
    const backW = width - 0.12;
    out[f].push({ minX: cx - backW / 2, maxX: cx + backW / 2, minZ: backZ - 0.17, maxZ: backZ + 0.01 });
    out[f].push({ minX: cx - halfW, maxX: cx - halfW + 0.17, minZ: backZ, maxZ: frontZ });
    out[f].push({ minX: cx + halfW - 0.17, maxX: cx + halfW, minZ: backZ, maxZ: frontZ });
    const byKey = new Map(layout.spots.filter((s) => s.floor === f).map((s) => [s.key, s]));
    for (const key of dept.spotIds) {
      const spot = byKey.get(key);
      if (!spot) continue;
      out[f].push({ minX: spot.x - 0.88, maxX: spot.x + 0.88, minZ: spot.deskZ - 0.46, maxZ: spot.deskZ + 0.46 });
    }
  }
  return out;
}

function blocked(rects, x, z) {
  if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) return true;
  for (const o of rects) {
    if (x > o.minX - R && x < o.maxX + R && z > o.minZ - R && z < o.maxZ + R) return true;
  }
  return false;
}

function freeSpot(rects, x, z) {
  if (!blocked(rects, x, z)) return { x, z };
  for (let radius = 0.55; radius <= 8.0; radius += 0.55) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const nx = Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x + Math.cos(a) * radius));
      const nz = Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, z + Math.sin(a) * radius));
      if (!blocked(rects, nx, nz)) return { x: nx, z: nz };
    }
  }
  return null;
}

let lastSig = '';
let colliders = {};

function tick() {
  const api = window.__office;
  if (!api || !api.ready || typeof api.getState !== 'function') return;
  const st = api.getState();
  if (!st || !st.player) return;
  if (st.floor === 0) {
    lastSig = '';
    colliders = {};
    return;
  }
  const sig = JSON.stringify((st.projects || []).map((d) => [d.name, d.floor, d.room, d.chats]));
  if (sig !== lastSig) {
    lastSig = sig;
    try {
      colliders = collidersFor(st);
    } catch {
      colliders = {};
    }
  }
  const rects = colliders[st.floor];
  if (!rects) return;
  const px = st.player.x;
  const pz = st.player.z;
  if (!blocked(rects, px, pz)) return;
  const free = freeSpot(rects, px, pz);
  if (free) api.debugTeleport(free.x, free.z, st.player.yaw, st.player.pitch);
}

if (typeof window !== 'undefined') setInterval(tick, 250);
