// sound-kit.js - procedural cartoon office sound kit.
// Everything is made in code with the Web Audio API. No audio files, no downloads.
// ES module. See README.md for the sound list and the call examples.

export const VERSION = '1.0.0';

export const SOUND_NAMES = Object.freeze([
  // keyboard and 90s computers
  'typing', 'carriageDing', 'errorBeep',
  // whip and slapstick
  'whipCrack', 'whoosh', 'paperThwack', 'yelp',
  // boss tools
  'newspaperBonk', 'sprayHiss', 'spraySquirt', 'stampThud', 'stampPromoted', 'stampFired',
  // ragdoll
  'ragdollThud', 'ragdollBounce', 'ragdollTumble', 'getUp',
  // desk phone
  'phoneRing', 'phonePickup', 'dialTone', 'holdMusic', 'phoneTransfer', 'phoneHangup', 'paChime',
  // elevator
  'elevatorDing', 'elevatorDoors', 'elevatorMotor', 'elevatorButton',
  // office room tone
  'roomTone', 'acHum', 'chatter', 'clockTick', 'fridgeBuzz', 'printer',
  // boss desk
  'bossHrrm', 'bossChord',
]);

// ---------------------------------------------------------------------------
// mixer state
// ---------------------------------------------------------------------------

let ctx = null;
let master = null;
let muteNode = null;
let limiter = null;
let volume = 0.8;
let muted = false;
let gestureHooked = false;
const listener = { x: 0, y: 0, z: 0 };
const spatial = { refDistance: 2, falloff: 1, maxDistance: 60, panWidth: 2 };
const active = new Set();

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function ensureContext() {
  if (ctx) return ctx;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) throw new Error('sound-kit: this browser has no Web Audio API');
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createGain();
  master.gain.value = volume;
  muteNode = ctx.createGain();
  muteNode.gain.value = muted ? 0 : 1;
  limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 8;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.15;
  master.connect(muteNode);
  muteNode.connect(limiter);
  limiter.connect(ctx.destination);
  return ctx;
}

function hookGesture(c) {
  if (gestureHooked || typeof window === 'undefined' || !window.addEventListener) return;
  gestureHooked = true;
  const events = ['pointerdown', 'keydown', 'touchstart'];
  const unhook = () => { for (const e of events) window.removeEventListener(e, tryResume, true); };
  function tryResume() {
    if (c.state === 'running') { unhook(); return; }
    try {
      const p = c.resume();
      if (p && typeof p.then === 'function') p.then(() => { if (c.state === 'running') unhook(); }).catch(() => {});
    } catch (_) {}
  }
  for (const e of events) window.addEventListener(e, tryResume, true);
}

// ---------------------------------------------------------------------------
// voice (one playing sound) and handle
// ---------------------------------------------------------------------------

class Voice {
  constructor(name, opts) {
    this.name = name;
    this.opts = opts || {};
    this.ctx = ensureContext();
    this.t0 = this.ctx.currentTime + 0.012 + Math.max(0, Number(this.opts.delay) || 0);
    this.timers = new Set();
    this.intervals = new Set();
    this.sources = new Set();
    this.ended = false;
    this.disposed = false;
    this.end = Infinity;      // natural end time, or Infinity for loops
    this.loop = false;
    this.stopFade = 0.05;
    // Small pitch step (1 = unchanged) so repeated sounds are not identical.
    this.pitch = clamp(Number(this.opts.pitch) || 1, 0.5, 2);

    const c = this.ctx;
    this.gain = c.createGain();
    this.gain.gain.value = 1;
    this.panner = c.createStereoPanner ? c.createStereoPanner() : null;
    this.out = this.gain;
    if (this.panner) { this.gain.connect(this.panner); this.panner.connect(master); }
    else { this.gain.connect(master); }

    const o = this.opts;
    const vol = clamp(Number(o.volume) === undefined || Number.isNaN(Number(o.volume)) ? 1 : Number(o.volume), 0, 4);
    let atten = 1, pan = 0;
    if (o.x !== undefined || o.y !== undefined || o.z !== undefined) {
      const px = Number(o.x) || 0, py = Number(o.y) || 0, pz = Number(o.z) || 0;
      const dx = px - listener.x, dy = py - listener.y, dz = pz - listener.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      atten = spatial.refDistance / (spatial.refDistance + spatial.falloff * d);
      const edge = spatial.maxDistance;
      if (d > edge * 0.7) atten *= clamp((edge - d) / (edge * 0.3), 0, 1);
      pan = clamp(dx / (d + spatial.panWidth), -1, 1) * 0.9;
      this.position = { x: px, y: py, z: pz };
      this.distance = d;
    } else {
      this.position = null;
      this.distance = 0;
    }
    this.atten = atten;
    this.pan = pan;
    this.gain.gain.value = vol * atten;
    if (this.panner) this.panner.pan.value = pan;
    active.add(this);
  }

  // start a one-shot source node at time "start", optional stop time
  play(node, start, stop) {
    this.sources.add(node);
    const s = Math.max(0, start === undefined ? this.ctx.currentTime : start);
    node.onended = () => {
      this.sources.delete(node);
      try { node.disconnect(); } catch (_) {}
    };
    node.start(s);
    if (stop !== undefined) node.stop(Math.max(s + 0.001, stop));
    return node;
  }

  after(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.ended) fn();
    }, Math.max(0, ms));
    this.timers.add(id);
    return id;
  }

  repeat(fn, ms) {
    const id = setInterval(() => { if (!this.ended) fn(); }, Math.max(10, ms));
    this.intervals.add(id);
    return id;
  }

  clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    for (const id of this.intervals) clearInterval(id);
    this.intervals.clear();
  }

  stop(fade) {
    if (this.ended) return this;
    this.ended = true;
    this.clearTimers();
    const f = Math.max(0.005, fade === undefined ? (this.stopFade || 0.05) : fade);
    const c = this.ctx, t = c.currentTime;
    try {
      const g = this.gain.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0.0001, t + f);
    } catch (_) {}
    const id = setTimeout(() => this.dispose(), f * 1000 + 70);
    this.timers.add(id);
    return this;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ended = true;
    this.clearTimers();
    for (const s of Array.from(this.sources)) {
      try { s.onended = null; } catch (_) {}
      try { s.stop(0); } catch (_) {}
      try { s.disconnect(); } catch (_) {}
    }
    this.sources.clear();
    try { this.gain.disconnect(); } catch (_) {}
    if (this.panner) { try { this.panner.disconnect(); } catch (_) {} }
    active.delete(this);
  }
}

// ---------------------------------------------------------------------------
// low level building helpers (all take the Voice so sources get tracked)
// ---------------------------------------------------------------------------

const noiseCache = new WeakMap();
function noiseBuffer(c) {
  let b = noiseCache.get(c);
  if (!b) {
    const len = Math.max(1, Math.floor(c.sampleRate * 2));
    b = c.createBuffer(1, len, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(c, b);
  }
  return b;
}

function softClip(v, amount) {
  const c = v.ctx;
  const ws = c.createWaveShaper();
  const n = 1024, curve = new Float32Array(n), k = amount || 2, tk = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / tk;
  }
  ws.curve = curve;
  ws.oversample = '2x';
  return ws;
}

function bq(v, type, freq, q) {
  const f = v.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q === undefined ? 1 : q;
  return f;
}

// Filtered noise burst with a percussive envelope.
function noiseHit(v, out, t, o) {
  const c = v.ctx;
  const a = o.a === undefined ? 0.002 : o.a;
  const d = o.d === undefined ? 0.08 : o.d;
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = o.type || 'bandpass';
  f.Q.value = o.q === undefined ? 1 : o.q;
  const kp = v.pitch || 1;
  const f0 = Math.max(20, (o.freq || 2000) * kp);
  f.frequency.setValueAtTime(f0, t);
  if (o.freqEnd && o.freqEnd !== f0) {
    f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd * kp), t + Math.max(a + d, o.dur || 0));
  }
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.peak === undefined ? 0.3 : o.peak), t + Math.max(0.0008, a));
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  s.connect(f);
  f.connect(g);
  g.connect(out);
  v.play(s, t, t + a + d + 0.04);
  return g;
}

// Single oscillator with an envelope and optional glide, lowpass or bandpass.
function sweep(v, out, t, o) {
  const c = v.ctx;
  const a = o.a === undefined ? 0.004 : o.a;
  const hold = o.hold || 0;
  const d = o.d === undefined ? 0.1 : o.d;
  const peak = Math.max(0.0002, o.peak === undefined ? 0.2 : o.peak);
  const total = Math.max(0.01, a + hold + d);
  const osc = c.createOscillator();
  osc.type = o.type || 'sine';
  const kp = v.pitch || 1;
  const f0 = Math.max(1, (o.f0 || 440) * kp);
  const f1 = Math.max(1, (o.f1 || o.f0 || 440) * kp);
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + total);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + Math.max(0.0008, a));
  if (hold > 0) g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + total);
  let node = osc;
  if (o.lp) { const f = bq(v, 'lowpass', o.lp * kp, o.q === undefined ? 0.7 : o.q); node.connect(f); node = f; }
  if (o.bp) { const f = bq(v, 'bandpass', o.bp * kp, o.q === undefined ? 1 : o.q); node.connect(f); node = f; }
  node.connect(g);
  g.connect(out);
  v.play(osc, t, t + total + 0.03);
  return g;
}

// Inharmonic bell: a set of decaying sine partials.
function bell(v, out, t, o) {
  const base = (o.base || 1000) * (v.pitch || 1);
  const partials = o.partials || [1, 2.0, 3.01, 4.2];
  const amps = o.amps || [1, 0.4, 0.2, 0.1];
  const decays = o.decays || [1.2, 0.8, 0.5, 0.35];
  const peak = o.peak === undefined ? 0.3 : o.peak;
  const attack = o.attack === undefined ? 0.003 : o.attack;
  const limit = v.ctx.sampleRate * 0.45;
  for (let i = 0; i < partials.length; i++) {
    const f = base * partials[i];
    if (f > limit) continue;
    sweep(v, out, t, { type: 'sine', f0: f, a: attack, d: decays[i] || 0.5, peak: peak * (amps[i] === undefined ? 0.2 : amps[i]) });
  }
}

// ---------------------------------------------------------------------------
// keyboard: clip-clop typing, carriage-return ding, error beep
// ---------------------------------------------------------------------------

function keyDownAt(v, t, amt) {
  const m = amt === undefined ? 1 : amt;
  const base = rand(165, 235) * (v.pitch || 1);
  noiseHit(v, v.out, t, { a: 0.001, d: 0.014, peak: 0.3 * m, freq: rand(1900, 3200), q: 1.1 });
  sweep(v, v.out, t, { type: 'triangle', f0: base, f1: base * 0.55, a: 0.002, d: 0.045, peak: 0.34 * m });
  sweep(v, v.out, t, { type: 'sine', f0: base * 0.5, f1: base * 0.36, a: 0.002, d: 0.045, peak: 0.16 * m });
}

function keyUpAt(v, t, amt) {
  noiseHit(v, v.out, t, { type: 'highpass', a: 0.001, d: 0.01, peak: 0.07 * (amt === undefined ? 1 : amt), freq: rand(2800, 4200), q: 0.7 });
}

function spaceBarAt(v, t, amt) {
  const m = amt === undefined ? 1 : amt;
  noiseHit(v, v.out, t, { a: 0.001, d: 0.02, peak: 0.36 * m, freq: rand(1300, 2000), q: 1.0 });
  sweep(v, v.out, t, { type: 'triangle', f0: 118, f1: 70, a: 0.002, d: 0.08, peak: 0.4 * m });
  sweep(v, v.out, t, { type: 'sine', f0: 66, f1: 48, a: 0.002, d: 0.08, peak: 0.2 * m });
}

function carriageDingAt(v, out, t) {
  bell(v, out, t, { base: 1568, partials: [1, 2.01, 2.76, 4.07], amps: [1, 0.35, 0.22, 0.08], decays: [0.75, 0.5, 0.35, 0.2], peak: 0.24 });
  noiseHit(v, out, t, { a: 0.001, d: 0.01, peak: 0.08, freq: 4200, q: 1.5 });
}

function errorBeepAt(v, out, t) {
  const c = v.ctx;
  const o = c.createOscillator();
  o.type = 'square';
  o.frequency.setValueAtTime(132, t);
  const lp = bq(v, 'lowpass', 1700, 1);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.1, t + 0.008);
  g.gain.setValueAtTime(0.1, t + 0.12);
  g.gain.linearRampToValueAtTime(0.0001, t + 0.14);
  g.gain.setValueAtTime(0.0001, t + 0.2);
  g.gain.linearRampToValueAtTime(0.1, t + 0.208);
  g.gain.setValueAtTime(0.1, t + 0.3);
  g.gain.linearRampToValueAtTime(0.0001, t + 0.32);
  o.connect(lp);
  lp.connect(g);
  g.connect(out);
  v.play(o, t, t + 0.36);
}

function buildTyping(v) {
  const o = v.opts;
  const step = o.rate !== undefined ? Math.max(0.03, Number(o.rate) || 0.105) : 0.105;
  const autoDing = o.autoDing !== false;
  const autoError = o.autoError !== false;
  let next = v.t0;
  let keys = 0;
  let dingAt = randInt(12, 28);
  const pump = () => {
    const horizon = v.ctx.currentTime + 0.3;
    while (next < horizon) {
      const t = next;
      if (Math.random() < 0.09) spaceBarAt(v, t, rand(0.85, 1.1));
      else keyDownAt(v, t, rand(0.82, 1.15));
      keyUpAt(v, t + rand(0.035, 0.075), rand(0.7, 1.1));
      keys++;
      if (keys >= dingAt) {
        if (autoDing) carriageDingAt(v, v.out, t + 0.14);
        if (autoError && Math.random() < 0.45) errorBeepAt(v, v.out, t + 0.6);
        keys = 0;
        dingAt = randInt(12, 28);
        next += rand(0.6, 1.0);
        continue;
      }
      if (autoError && Math.random() < 0.02) {
        errorBeepAt(v, v.out, t + 0.16);
        next += rand(0.5, 0.8);
        continue;
      }
      if (Math.random() < 0.12) next += rand(0.16, 0.5); // pause between words
      else next += step * rand(0.62, 1.45);
    }
  };
  pump();
  v.repeat(pump, 60);
  v.end = Infinity;
  v.stopFade = 0.03;
}

function buildCarriageDing(v) {
  carriageDingAt(v, v.out, v.t0);
  v.end = v.t0 + 0.95;
}

function buildErrorBeep(v) {
  errorBeepAt(v, v.out, v.t0);
  v.end = v.t0 + 0.42;
}

// ---------------------------------------------------------------------------
// whip and slapstick
// ---------------------------------------------------------------------------

function buildWhipCrack(v) {
  const t = v.t0, out = v.out;
  // arm swing: rising whirr
  noiseHit(v, out, t, { a: 0.12, d: 0.035, peak: 0.22, freq: 500, freqEnd: 3800, q: 1.8 });
  // the crack
  const tc = t + 0.17;
  noiseHit(v, out, tc, { type: 'highpass', a: 0.0008, d: 0.03, peak: 0.85, freq: 1500, q: 0.7 });
  noiseHit(v, out, tc, { a: 0.0008, d: 0.018, peak: 0.6, freq: 5200, q: 1.4 });
  sweep(v, out, tc, { type: 'sawtooth', f0: 2400, f1: 300, a: 0.0008, d: 0.03, peak: 0.2, lp: 6000 });
  // airy tail
  noiseHit(v, out, tc + 0.005, { a: 0.004, d: 0.16, peak: 0.08, freq: 1200, freqEnd: 500, q: 0.8 });
  v.end = tc + 0.32;
}

function buildWhoosh(v) {
  const t = v.t0, out = v.out, c = v.ctx, d = 0.5;
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  const bp = bq(v, 'bandpass', 260, 1.3);
  const kp = v.pitch || 1;
  bp.frequency.setValueAtTime(260 * kp, t);
  bp.frequency.exponentialRampToValueAtTime(2200 * kp, t + d * 0.55);
  bp.frequency.exponentialRampToValueAtTime(420 * kp, t + d);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.55, t + d * 0.5);
  g.gain.linearRampToValueAtTime(0.0001, t + d);
  s.connect(bp);
  bp.connect(g);
  g.connect(out);
  v.play(s, t, t + d + 0.05);
  noiseHit(v, out, t + 0.05, { type: 'highpass', a: 0.16, d: 0.2, peak: 0.12, freq: 3000, q: 0.7 });
  v.end = t + d + 0.12;
}

function buildPaperThwack(v) {
  const t = v.t0, out = v.out;
  noiseHit(v, out, t, { a: 0.0015, d: 0.055, peak: 0.6, freq: 1700, q: 0.7 });
  noiseHit(v, out, t, { type: 'lowpass', a: 0.002, d: 0.08, peak: 0.25, freq: 480, q: 0.8 });
  sweep(v, out, t, { type: 'sine', f0: 160, f1: 85, a: 0.002, d: 0.075, peak: 0.3 });
  for (let i = 0; i < 4; i++) {
    noiseHit(v, out, t + 0.03 + i * 0.028 + rand(0, 0.012), { type: 'highpass', a: 0.001, d: 0.02, peak: 0.16 - i * 0.03, freq: rand(2200, 4200), q: 0.8 });
  }
  v.end = t + 0.3;
}

function buildYelp(v) {
  const t = v.t0, out = v.out, c = v.ctx, dur = 0.2;
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(430, t);
  o.frequency.exponentialRampToValueAtTime(980, t + 0.06);
  o.frequency.exponentialRampToValueAtTime(660, t + dur);
  const vb = c.createOscillator();
  vb.type = 'sine';
  vb.frequency.value = 34;
  const vg = c.createGain();
  vg.gain.value = 26;
  vb.connect(vg);
  vg.connect(o.detune);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.42, t + 0.018);
  g.gain.setValueAtTime(0.42, t + 0.09);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
  const f1 = bq(v, 'bandpass', 900, 3.5);
  const f2 = bq(v, 'bandpass', 2050, 5);
  o.connect(f1);
  o.connect(f2);
  f1.connect(g);
  f2.connect(g);
  g.connect(out);
  v.play(o, t, t + dur + 0.08);
  v.play(vb, t, t + dur + 0.08);
  noiseHit(v, out, t, { type: 'highpass', a: 0.01, d: 0.12, peak: 0.05, freq: 2500, q: 0.7 });
  v.end = t + 0.32;
}

// ---------------------------------------------------------------------------
// boss tools: newspaper bonk, spray bottle, rubber stamp with a grunt
// ---------------------------------------------------------------------------

function buildNewspaperBonk(v) {
  const t = v.t0, out = v.out;
  // swing in
  noiseHit(v, out, t, { a: 0.1, d: 0.04, peak: 0.09, freq: 420, freqEnd: 1300, q: 1.0 });
  const th = t + 0.11;
  // hollow rolled paper: bop
  sweep(v, out, th, { type: 'sine', f0: 245, f1: 108, a: 0.002, d: 0.12, peak: 0.62 });
  sweep(v, out, th, { type: 'sine', f0: 540, f1: 420, a: 0.002, d: 0.055, peak: 0.13 });
  noiseHit(v, out, th, { a: 0.001, d: 0.035, peak: 0.4, freq: 2200, q: 0.7 });
  noiseHit(v, out, th + 0.004, { type: 'lowpass', a: 0.002, d: 0.06, peak: 0.2, freq: 380, q: 0.8 });
  v.end = th + 0.4;
}

function buildSprayHiss(v) {
  const t = v.t0, out = v.out, c = v.ctx, dur = 0.55;
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  const hp = bq(v, 'highpass', 3600, 0.7);
  const pk = bq(v, 'peaking', 6500, 0.9);
  pk.gain.value = 7;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.32, t + 0.025);
  g.gain.setValueAtTime(0.32, t + dur - 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const fl = c.createOscillator();
  fl.type = 'sine';
  fl.frequency.value = 23;
  const fg = c.createGain();
  fg.gain.value = 0.05;
  fl.connect(fg);
  fg.connect(g.gain);
  s.connect(hp);
  hp.connect(pk);
  pk.connect(g);
  g.connect(out);
  v.play(s, t, t + dur + 0.03);
  v.play(fl, t, t + dur + 0.03);
  v.end = t + dur + 0.08;
}

function buildSpraySquirt(v) {
  const t = v.t0, out = v.out;
  // trigger click
  noiseHit(v, out, t, { a: 0.001, d: 0.02, peak: 0.22, freq: 1500, q: 2 });
  sweep(v, out, t, { type: 'square', f0: 320, f1: 180, a: 0.001, d: 0.028, peak: 0.07, lp: 1200 });
  // two short squirts
  noiseHit(v, out, t + 0.02, { type: 'highpass', a: 0.006, d: 0.07, peak: 0.5, freq: 3600, freqEnd: 5200, q: 1.1 });
  noiseHit(v, out, t + 0.11, { type: 'highpass', a: 0.006, d: 0.06, peak: 0.36, freq: 4200, freqEnd: 5600, q: 1.1 });
  v.end = t + 0.28;
}

function stampHit(v, out, t, amt) {
  const m = amt === undefined ? 1 : amt;
  sweep(v, out, t, { type: 'sine', f0: 125, f1: 52, a: 0.004, d: 0.16, peak: 0.75 * m });
  sweep(v, out, t, { type: 'triangle', f0: 230, f1: 135, a: 0.002, d: 0.055, peak: 0.32 * m });
  noiseHit(v, out, t, { a: 0.001, d: 0.022, peak: 0.38 * m, freq: 1100, q: 0.8 });
  noiseHit(v, out, t + 0.025, { a: 0.002, d: 0.04, peak: 0.07 * m, freq: 2600, q: 2.5 });
}

function buildStampThud(v) {
  stampHit(v, v.out, v.t0, 1);
  v.end = v.t0 + 0.36;
}

// formant "voice": one syllable
function syllable(v, out, t, s) {
  const c = v.ctx;
  const o = c.createOscillator();
  o.type = 'sawtooth';
  const endF = s.pitchEnd === undefined ? s.pitch * 0.8 : s.pitchEnd;
  o.frequency.setValueAtTime(s.pitch * 1.14, t);
  o.frequency.exponentialRampToValueAtTime(s.pitch, t + 0.04);
  o.frequency.exponentialRampToValueAtTime(endF, t + s.dur);
  const g = c.createGain();
  const pk = s.gain === undefined ? 1 : s.gain;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(pk, t + 0.022);
  g.gain.setValueAtTime(pk, t + s.dur * 0.65);
  g.gain.exponentialRampToValueAtTime(0.0001, t + s.dur);
  g.connect(out);
  const og = c.createGain();
  og.gain.value = s.nasal ? 0.45 : 1;
  o.connect(og);
  for (const fv of s.vow) {
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = fv[1];
    f.frequency.setValueAtTime(fv[0], t);
    if (fv[3]) f.frequency.linearRampToValueAtTime(fv[3], t + s.dur);
    const fg = c.createGain();
    fg.gain.value = fv[2];
    og.connect(f);
    f.connect(fg);
    fg.connect(g);
  }
  if (s.nasal) {
    const lpn = bq(v, 'lowpass', 300, 0.8);
    const ng = c.createGain();
    ng.gain.value = 0.7;
    o.connect(lpn);
    lpn.connect(ng);
    ng.connect(g);
  }
  v.play(o, t, t + s.dur + 0.06);
  const on = s.onset;
  if (on === 'p') noiseHit(v, out, t - 0.012, { a: 0.002, d: 0.014, peak: 0.35, freq: 1100, q: 1.2 });
  else if (on === 't') noiseHit(v, out, t - 0.014, { type: 'highpass', a: 0.002, d: 0.016, peak: 0.42, freq: 3200, q: 0.8 });
  else if (on === 'f') noiseHit(v, out, t, { type: 'highpass', a: 0.012, d: 0.05, peak: 0.2, freq: 3600, q: 0.8 });
  else if (on === 'd') {
    noiseHit(v, out, t + s.dur - 0.03, { type: 'highpass', a: 0.002, d: 0.016, peak: 0.25, freq: 2500, q: 0.8 });
    sweep(v, out, t + s.dur - 0.04, { type: 'sine', f0: 160, f1: 90, a: 0.003, d: 0.045, peak: 0.3 });
  }
}

const GRUNTS = {
  promoted: [
    { dur: 0.17, pitch: 172, pitchEnd: 150, onset: 'p', gain: 1.0, vow: [[480, 5, 1], [830, 7, 0.55], [2450, 10, 0.16]] },
    { dur: 0.15, pitch: 156, pitchEnd: 166, onset: null, nasal: true, gain: 0.8, vow: [[430, 5, 0.9], [900, 7, 0.45], [2400, 10, 0.1]] },
    { dur: 0.28, pitch: 178, pitchEnd: 104, onset: 't', gain: 1.05, vow: [[550, 5, 1, 440], [1850, 8, 0.5, 1450], [2600, 10, 0.18]] },
  ],
  fired: [
    { dur: 0.18, pitch: 192, pitchEnd: 170, onset: 'f', gain: 0.95, vow: [[330, 5, 1], [2250, 9, 0.5], [3000, 10, 0.2]] },
    { dur: 0.34, pitch: 172, pitchEnd: 96, onset: 'd', gain: 1.05, vow: [[540, 5, 1, 420], [1600, 7, 0.55, 1200], [2500, 10, 0.15]] },
  ],
};

function grunt(v, out, t, word) {
  const c = v.ctx;
  const defs = GRUNTS[word] || GRUNTS.promoted;
  const mix = c.createGain();
  mix.gain.value = 0.42;
  const sh = softClip(v, 1.9);
  const lp = bq(v, 'lowpass', 3600, 0.7);
  mix.connect(sh);
  sh.connect(lp);
  lp.connect(out);
  let at = t, end = t;
  for (const s of defs) {
    syllable(v, mix, at, s);
    at += s.dur + 0.035;
    end = Math.max(end, at);
  }
  return end;
}

function buildStampVerdict(v, word) {
  const t = v.t0, out = v.out;
  stampHit(v, out, t, 1);
  const end = grunt(v, out, t + 0.07, word);
  v.end = end + 0.25;
}

// ---------------------------------------------------------------------------
// ragdoll: thud, bounce, tumble, grumbling get-up
// ---------------------------------------------------------------------------

function thudAt(v, out, t, amt) {
  const m = amt === undefined ? 1 : amt;
  sweep(v, out, t, { type: 'sine', f0: 88, f1: 42, a: 0.004, d: 0.22, peak: 0.85 * m });
  sweep(v, out, t, { type: 'triangle', f0: 150, f1: 88, a: 0.003, d: 0.09, peak: 0.3 * m });
  noiseHit(v, out, t, { type: 'lowpass', a: 0.003, d: 0.12, peak: 0.42 * m, freq: 340, q: 0.8 });
  noiseHit(v, out, t + 0.01, { a: 0.002, d: 0.05, peak: 0.14 * m, freq: 900, q: 0.8 });
}

function bounceAt(v, out, t, amt, count) {
  let at = t, a = amt === undefined ? 1 : amt;
  const n = count === undefined ? 3 : count;
  let gap = 0.21;
  for (let i = 0; i < n; i++) {
    const f = 140 + i * 34;
    sweep(v, out, at, { type: 'sine', f0: f, f1: f * 0.55, a: 0.004, d: 0.095, peak: 0.55 * a });
    sweep(v, out, at, { type: 'triangle', f0: f * 1.6, f1: f * 0.9, a: 0.003, d: 0.045, peak: 0.18 * a });
    noiseHit(v, out, at, { type: 'lowpass', a: 0.002, d: 0.05, peak: 0.2 * a, freq: 420, q: 0.8 });
    at += gap;
    gap *= 0.74;
    a *= 0.62;
  }
  return at;
}

function buildRagdollThud(v) {
  thudAt(v, v.out, v.t0, 1);
  v.end = v.t0 + 0.5;
}

function buildRagdollBounce(v) {
  const end = bounceAt(v, v.out, v.t0, 1, v.opts.count === undefined ? 3 : Math.max(1, v.opts.count | 0));
  v.end = end + 0.15;
}

function buildRagdollTumble(v) {
  const t = v.t0, out = v.out;
  thudAt(v, out, t, 1);
  // floppy roll with a small flutter
  noiseHit(v, out, t + 0.1, { type: 'lowpass', a: 0.05, d: 0.16, peak: 0.16, freq: 260, q: 1.0 });
  const end = bounceAt(v, out, t + 0.32, 0.85, 4);
  // final flop
  sweep(v, out, end, { type: 'sine', f0: 130, f1: 70, a: 0.004, d: 0.1, peak: 0.2 });
  noiseHit(v, out, end, { type: 'lowpass', a: 0.003, d: 0.09, peak: 0.14, freq: 300, q: 0.8 });
  v.end = end + 0.3;
}

function buildGetUp(v) {
  const t = v.t0, out = v.out, c = v.ctx;
  // low grumbling voice with a wobble that rises at the end
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(92, t);
  o.frequency.linearRampToValueAtTime(104, t + 0.45);
  o.frequency.linearRampToValueAtTime(88, t + 0.8);
  o.frequency.linearRampToValueAtTime(118, t + 1.1);
  o.frequency.linearRampToValueAtTime(140, t + 1.3);
  const wob = c.createOscillator();
  wob.type = 'sine';
  wob.frequency.setValueAtTime(5.5, t);
  wob.frequency.linearRampToValueAtTime(8, t + 1.3);
  const wg = c.createGain();
  wg.gain.value = 22;
  wob.connect(wg);
  wg.connect(o.detune);
  const og = c.createGain();
  og.gain.value = 0.8;
  const fl = c.createOscillator();
  fl.type = 'sine';
  fl.frequency.value = 27;
  const fg = c.createGain();
  fg.gain.value = 0.18;
  fl.connect(fg);
  fg.connect(og.gain);
  o.connect(og);
  const g = c.createGain();
  const pulses = [[0, 0.22, 0.7], [0.28, 0.2, 1], [0.52, 0.26, 0.85], [0.84, 0.22, 0.9], [1.08, 0.25, 1]];
  g.gain.setValueAtTime(0.0001, t);
  for (const p of pulses) {
    const s = t + p[0];
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(p[2], s + 0.04);
    g.gain.setValueAtTime(p[2], s + p[1] * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, s + p[1]);
  }
  const f1 = bq(v, 'bandpass', 420, 4);
  f1.frequency.setValueAtTime(420, t);
  f1.frequency.linearRampToValueAtTime(520, t + 0.9);
  f1.frequency.linearRampToValueAtTime(680, t + 1.3);
  const f2 = bq(v, 'bandpass', 950, 6);
  f2.frequency.setValueAtTime(950, t);
  f2.frequency.linearRampToValueAtTime(1200, t + 1.1);
  f2.frequency.linearRampToValueAtTime(1700, t + 1.3);
  const lp = bq(v, 'lowpass', 2600, 0.7);
  const mix = c.createGain();
  mix.gain.value = 0.55;
  og.connect(f1);
  og.connect(f2);
  f1.connect(g);
  f2.connect(g);
  g.connect(lp);
  lp.connect(mix);
  mix.connect(out);
  // breath and a final huff
  noiseHit(v, out, t + 0.02, { a: 0.2, d: 0.9, peak: 0.05, freq: 700, q: 0.9 });
  noiseHit(v, out, t + 1.24, { a: 0.05, d: 0.22, peak: 0.14, freq: 1100, freqEnd: 600, q: 0.8 });
  v.play(o, t, t + 1.45);
  v.play(wob, t, t + 1.45);
  v.play(fl, t, t + 1.45);
  v.end = t + 1.6;
}

// ---------------------------------------------------------------------------
// desk phone: ring, pickup, dial tone, hold music, transfer, hang-up, PA chime
// ---------------------------------------------------------------------------

function ringAt(v, out, t, dur) {
  const c = v.ctx;
  const sum = c.createGain();
  sum.gain.value = 0.24;
  const oscs = [[784, 'sawtooth', 0.5], [1040, 'sawtooth', 0.45], [1560, 'triangle', 0.35], [2110, 'sine', 0.25], [2860, 'sine', 0.18]];
  for (const os of oscs) {
    const o = c.createOscillator();
    o.type = os[1];
    o.frequency.value = os[0] * rand(0.995, 1.005) * (v.pitch || 1);
    const og = c.createGain();
    og.gain.value = os[2] * 0.6;
    o.connect(og);
    og.connect(sum);
    v.play(o, t, t + dur + 0.05);
  }
  // bell hammer: 22 Hz on/off toggle
  const am = c.createGain();
  am.gain.value = 0.5;
  const lfo = c.createOscillator();
  lfo.type = 'square';
  lfo.frequency.value = 22;
  const ld = c.createGain();
  ld.gain.value = 0.5;
  lfo.connect(ld);
  ld.connect(am.gain);
  v.play(lfo, t, t + dur + 0.05);
  const clip = softClip(v, 2.2);
  const bp = bq(v, 'bandpass', 1700, 0.9);
  const hp = bq(v, 'highpass', 600, 0.7);
  const gate = c.createGain();
  gate.gain.setValueAtTime(0.0001, t);
  gate.gain.exponentialRampToValueAtTime(1, t + 0.02);
  gate.gain.setValueAtTime(1, t + dur - 0.05);
  gate.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  sum.connect(am);
  am.connect(clip);
  clip.connect(bp);
  bp.connect(hp);
  hp.connect(gate);
  gate.connect(out);
  // bell housing rattle
  noiseHit(v, out, t, { a: 0.02, d: dur - 0.02, peak: 0.035, freq: 2400, q: 1.5 });
}

function buildPhoneRing(v) {
  const o = v.opts;
  const rings = o.rings === undefined ? 3 : o.rings;
  const dur = o.ringLength === undefined ? 1.0 : Math.max(0.1, Number(o.ringLength) || 1.0);
  const gap = o.ringGap === undefined ? 1.5 : Math.max(0.05, Number(o.ringGap) || 1.5);
  if (rings === Infinity) {
    let next = v.t0;
    const pump = () => {
      const horizon = v.ctx.currentTime + 0.5;
      while (next < horizon) {
        ringAt(v, v.out, next, dur);
        next += dur + gap;
      }
    };
    pump();
    v.repeat(pump, 150);
    v.end = Infinity;
  } else {
    const n = Math.max(1, rings | 0);
    for (let i = 0; i < n; i++) ringAt(v, v.out, v.t0 + i * (dur + gap), dur);
    v.end = v.t0 + (n - 1) * (dur + gap) + dur + 0.25;
  }
  v.stopFade = 0.04;
}

function clickAt(v, out, t, amt, pitch) {
  const m = amt === undefined ? 1 : amt;
  const p = pitch === undefined ? 1 : pitch;
  noiseHit(v, out, t, { a: 0.001, d: 0.012, peak: 0.42 * m, freq: 2400 * p, q: 2.2 });
  sweep(v, out, t, { type: 'sine', f0: 520 * p, f1: 300 * p, a: 0.002, d: 0.04, peak: 0.34 * m });
  sweep(v, out, t, { type: 'sine', f0: 190 * p, f1: 120 * p, a: 0.003, d: 0.055, peak: 0.3 * m });
}

function buildPhonePickup(v) {
  const t = v.t0, out = v.out;
  clickAt(v, out, t, 1, 1);
  clickAt(v, out, t + 0.075, 0.6, 1.25);
  noiseHit(v, out, t + 0.05, { a: 0.01, d: 0.08, peak: 0.05, freq: 3200, q: 1.2 });
  v.end = t + 0.3;
}

function buildDialTone(v) {
  const t = v.t0, out = v.out, c = v.ctx;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.16, t + 0.03);
  const lp = bq(v, 'lowpass', 1400, 0.7);
  for (const f of [350, 440]) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const og = c.createGain();
    og.gain.value = 0.5;
    o.connect(og);
    og.connect(g);
    v.play(o, t);
  }
  g.connect(lp);
  lp.connect(out);
  v.end = Infinity;
  v.stopFade = 0.04;
}

// --- awful telephone hold music -------------------------------------------

const HOLD_ROOTS = [48, 45, 41, 43]; // C3, A2, F2, G2
const HOLD_CHORDS = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
const HOLD_BASS = [[0, 0, 1.4], [2, 7, 1.4], [4, 12, 1.4], [6, 7, 1.4]];
const HOLD_MELODY = [
  [0, 76, 1], [1, 79, 1], [2, 76, 0.5], [3, 74, 1], [4, 72, 1.5], [6, 67, 1], [7, 69, 1],
  [8, 72, 1], [9, 76, 1], [10, 69, 1.5], [12, 72, 0.5], [13, 71, 1], [14, 69, 1], [15, 68, 1],
  [16, 69, 1], [17, 72, 1], [18, 77, 1], [19, 74, 0.5], [20, 72, 1.5], [22, 69, 1], [23, 65, 1],
  [24, 71, 1], [25, 74, 1], [26, 79, 1.5], [28, 77, 0.5], [29, 74, 1], [30, 71, 1], [31, 67, 1],
];

function holdNote(v, dest, vib, t, midi, dur, kind) {
  const c = v.ctx;
  const o = c.createOscillator();
  const g = c.createGain();
  let peak = 0.2, a = 0.012, rel = 0.05;
  if (kind === 'lead') { o.type = 'square'; peak = 0.2; if (vib) vib.connect(o.detune); }
  else if (kind === 'bass') { o.type = 'triangle'; peak = 0.4; }
  else { o.type = 'square'; peak = 0.075; a = 0.008; rel = 0.035; }
  o.frequency.setValueAtTime(mtof(midi), t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + Math.max(a, dur * 0.7));
  g.gain.linearRampToValueAtTime(0.0001, t + dur + rel);
  o.connect(g);
  g.connect(dest);
  v.play(o, t, t + dur + rel + 0.03);
}

function buildHoldMusic(v) {
  const t0 = v.t0, c = v.ctx, out = v.out;
  // cheap telephone line: hiss + narrow band + soft clipping
  const hiss = c.createBufferSource();
  hiss.buffer = noiseBuffer(c);
  hiss.loop = true;
  const hbp = bq(v, 'highpass', 1800, 0.6);
  const hg = c.createGain();
  hg.gain.value = 0.014;
  hiss.connect(hbp);
  hbp.connect(hg);
  hg.connect(out);
  v.play(hiss, t0);
  const sum = c.createGain();
  sum.gain.value = 0.34;
  const clip = softClip(v, 2.0);
  const hp = bq(v, 'highpass', 330, 0.7);
  const lp = bq(v, 'lowpass', 2700, 0.9);
  sum.connect(clip);
  clip.connect(hp);
  hp.connect(lp);
  lp.connect(out);
  // shared warble
  const vib = c.createOscillator();
  vib.type = 'sine';
  vib.frequency.value = 5.6;
  v.play(vib, t0);
  const vibG = c.createGain();
  vibG.gain.value = 14;
  vib.connect(vibG);
  const e8 = 30 / 126; // one eighth note at 126 bpm
  const loopLength = 32 * e8;
  let nextLoop = t0;
  const pump = () => {
    const horizon = v.ctx.currentTime + 0.8;
    while (nextLoop < horizon) {
      const base = nextLoop;
      for (const m of HOLD_MELODY) holdNote(v, sum, vibG, base + m[0] * e8, m[1], m[2] * e8 * 0.9, 'lead');
      for (let b = 0; b < 4; b++) {
        for (const bs of HOLD_BASS) holdNote(v, sum, null, base + (b * 8 + bs[0]) * e8, HOLD_ROOTS[b] + bs[1], bs[2] * e8 * 0.85, 'bass');
        for (const p of [1, 3, 5, 7]) for (const m of HOLD_CHORDS[b]) holdNote(v, sum, null, base + (b * 8 + p) * e8, m, e8 * 0.45, 'stab');
        for (const p of [0, 2, 4, 6]) noiseHit(v, sum, base + (b * 8 + p) * e8, { a: 0.001, d: 0.02, peak: 0.06, freq: 1700, q: 1.3 });
      }
      nextLoop += loopLength;
    }
  };
  pump();
  v.repeat(pump, 200);
  v.end = Infinity;
  v.stopFade = 0.07;
}

function buildPhoneTransfer(v) {
  const t = v.t0, out = v.out;
  clickAt(v, out, t, 0.9, 1.1);
  clickAt(v, out, t + 0.12, 0.7, 1.35);
  sweep(v, out, t + 0.12, { type: 'triangle', f0: 1250, f1: 950, a: 0.004, d: 0.05, peak: 0.08 });
  noiseHit(v, out, t + 0.1, { a: 0.01, d: 0.07, peak: 0.04, freq: 2800, q: 1.2 });
  v.end = t + 0.36;
}

function buildPhoneHangup(v) {
  const t = v.t0, out = v.out;
  // main clunk
  sweep(v, out, t, { type: 'sine', f0: 210, f1: 92, a: 0.003, d: 0.1, peak: 0.6 });
  sweep(v, out, t, { type: 'triangle', f0: 420, f1: 200, a: 0.002, d: 0.05, peak: 0.22 });
  noiseHit(v, out, t, { a: 0.001, d: 0.025, peak: 0.34, freq: 1500, q: 0.9 });
  sweep(v, out, t, { type: 'sine', f0: 95, f1: 60, a: 0.004, d: 0.18, peak: 0.3 });
  // second bounce of the handset on the cradle
  const tb = t + 0.095;
  sweep(v, out, tb, { type: 'sine', f0: 280, f1: 130, a: 0.003, d: 0.07, peak: 0.32 });
  noiseHit(v, out, tb, { a: 0.001, d: 0.02, peak: 0.16, freq: 2100, q: 1.2 });
  bell(v, out, tb + 0.02, { base: 2350, partials: [1, 1.6], amps: [1, 0.5], decays: [0.28, 0.18], peak: 0.045 });
  v.end = t + 0.55;
}

function buildPaChime(v) {
  const t = v.t0, out = v.out, c = v.ctx;
  const bus = c.createGain();
  bus.gain.value = 0.85;
  const clip = softClip(v, 1.7);
  const honk = bq(v, 'peaking', 1500, 1.0);
  honk.gain.value = 5;
  const hp = bq(v, 'highpass', 360, 0.7);
  const lp = bq(v, 'lowpass', 4200, 0.7);
  bus.connect(clip);
  clip.connect(honk);
  honk.connect(hp);
  hp.connect(lp);
  lp.connect(out);
  // tannoy echo
  const dly = c.createDelay(0.6);
  dly.delayTime.value = 0.17;
  const fb = c.createGain();
  fb.gain.value = 0.24;
  const wet = c.createGain();
  wet.gain.value = 0.35;
  const dlp = bq(v, 'lowpass', 1800, 0.7);
  lp.connect(dly);
  dly.connect(dlp);
  dlp.connect(fb);
  fb.connect(dly);
  dlp.connect(wet);
  wet.connect(out);
  // "ding-dong"
  bell(v, bus, t, { base: 784, partials: [1, 2.0, 3.0, 4.2], amps: [1, 0.4, 0.2, 0.08], decays: [1.3, 0.9, 0.6, 0.4], peak: 0.42 });
  bell(v, bus, t + 0.55, { base: 659.25, partials: [1, 2.0, 3.0, 4.2], amps: [1, 0.4, 0.2, 0.08], decays: [1.7, 1.1, 0.7, 0.45], peak: 0.45 });
  v.end = t + 2.9;
}

// ---------------------------------------------------------------------------
// elevator: ding, doors sliding, motor hum, button beep
// ---------------------------------------------------------------------------

function buildElevatorDing(v) {
  const t = v.t0;
  bell(v, v.out, t, { base: 1046.5, partials: [1, 2.0, 3.01, 4.2, 5.4], amps: [1, 0.4, 0.22, 0.12, 0.06], decays: [1.6, 1.1, 0.8, 0.5, 0.35], peak: 0.34 });
  noiseHit(v, v.out, t, { a: 0.001, d: 0.012, peak: 0.06, freq: 4500, q: 1.5 });
  v.end = t + 1.85;
}

function buildElevatorDoors(v) {
  const t = v.t0, out = v.out, c = v.ctx;
  // sliding panels
  noiseHit(v, out, t, { a: 0.25, d: 0.6, peak: 0.22, freq: 420, freqEnd: 700, q: 0.9 });
  noiseHit(v, out, t + 0.05, { a: 0.2, d: 0.6, peak: 0.07, freq: 1900, freqEnd: 1400, q: 1.5 });
  // roller rumble
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  const lp = bq(v, 'lowpass', 160, 1.2);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.3, t + 0.2);
  g.gain.setValueAtTime(0.3, t + 0.7);
  g.gain.linearRampToValueAtTime(0.0001, t + 1.0);
  s.connect(lp);
  lp.connect(g);
  g.connect(out);
  v.play(s, t, t + 1.05);
  // little squeak
  sweep(v, out, t + 0.42, { type: 'sine', f0: 2300, f1: 2950, a: 0.03, d: 0.08, peak: 0.035 });
  // soft end thunk
  sweep(v, out, t + 1.02, { type: 'sine', f0: 120, f1: 62, a: 0.004, d: 0.13, peak: 0.34 });
  noiseHit(v, out, t + 1.02, { type: 'lowpass', a: 0.002, d: 0.06, peak: 0.16, freq: 450, q: 0.8 });
  v.end = t + 1.35;
}

function buildElevatorMotor(v) {
  const o = v.opts;
  const dir = o.direction === 'down' ? -1 : 1;
  const t = v.t0, out = v.out, c = v.ctx;
  const base = (dir > 0 ? 56 : 46) * (v.pitch || 1);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.34, t + 0.15);
  const lp = bq(v, 'lowpass', dir > 0 ? 420 : 360, 3.5);
  lp.frequency.setValueAtTime(dir > 0 ? 420 : 360, t);
  lp.frequency.linearRampToValueAtTime(dir > 0 ? 560 : 300, t + 6);
  const glide = [dir > 0 ? 0.94 : 1.08, dir > 0 ? 1.1 : 0.9];
  const s1 = c.createOscillator();
  s1.type = 'sawtooth';
  s1.frequency.setValueAtTime(base * glide[0], t);
  s1.frequency.linearRampToValueAtTime(base * glide[1], t + 6);
  const s2 = c.createOscillator();
  s2.type = 'square';
  s2.frequency.setValueAtTime(base * 2 * glide[0], t);
  s2.frequency.linearRampToValueAtTime(base * 2 * glide[1], t + 6);
  const s2g = c.createGain();
  s2g.gain.value = 0.35;
  const whine = c.createOscillator();
  whine.type = 'triangle';
  whine.frequency.setValueAtTime(base * 6 * glide[0], t);
  whine.frequency.linearRampToValueAtTime(base * 6 * glide[1], t + 6);
  const wg = c.createGain();
  wg.gain.value = 0.06;
  // judder
  const jl = c.createOscillator();
  jl.type = 'sine';
  jl.frequency.value = 11;
  const jg = c.createGain();
  jg.gain.value = 0.05;
  jl.connect(jg);
  jg.connect(g.gain);
  // rumble
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c);
  n.loop = true;
  const nlp = bq(v, 'lowpass', 140, 0.8);
  const ng = c.createGain();
  ng.gain.value = 0.5;
  s1.connect(lp);
  s2.connect(s2g);
  s2g.connect(lp);
  lp.connect(g);
  whine.connect(wg);
  wg.connect(g);
  n.connect(nlp);
  nlp.connect(ng);
  ng.connect(g);
  g.connect(out);
  for (const x of [s1, s2, whine, jl]) v.play(x, t);
  v.play(n, t);
  v.end = Infinity;
  v.stopFade = 0.18;
}

function buildElevatorButton(v) {
  const t = v.t0, out = v.out;
  sweep(v, out, t, { type: 'triangle', f0: 1175, a: 0.004, d: 0.09, peak: 0.3 });
  sweep(v, out, t, { type: 'sine', f0: 2350, a: 0.003, d: 0.05, peak: 0.07 });
  v.end = t + 0.16;
}

// ---------------------------------------------------------------------------
// office room tone layers
// ---------------------------------------------------------------------------

// low air conditioner hum (loop)
function acLayer(v, out) {
  const t = v.t0, c = v.ctx;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(1, t + 0.6);
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c);
  n.loop = true;
  const nl = bq(v, 'lowpass', 420, 0.6);
  const ng = c.createGain();
  ng.gain.value = 1.2;
  n.connect(nl);
  nl.connect(ng);
  ng.connect(g);
  v.play(n, t);
  for (const h of [[60, 0.1], [120, 0.05], [180, 0.02]]) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = h[0];
    const og = c.createGain();
    og.gain.value = h[1];
    o.connect(og);
    og.connect(g);
    v.play(o, t);
  }
  // slow breathing
  const br = c.createOscillator();
  br.type = 'sine';
  br.frequency.value = 0.13;
  const bg = c.createGain();
  bg.gain.value = 0.07;
  br.connect(bg);
  bg.connect(g.gain);
  v.play(br, t);
  g.connect(out);
}

// distant muffled chatter (loop): several soft "voices" murmuring
function chatterLayer(v, out) {
  const t = v.t0, c = v.ctx;
  const lp = bq(v, 'lowpass', 1300, 0.6);
  lp.connect(out);
  const defs = [
    { f: 440, q: 2.4, lvl: 0.26 }, { f: 600, q: 2.2, lvl: 0.22 }, { f: 780, q: 2.6, lvl: 0.19 },
    { f: 950, q: 2.3, lvl: 0.15 }, { f: 520, q: 2.8, lvl: 0.22 },
  ];
  const state = [];
  for (const def of defs) {
    const n = c.createBufferSource();
    n.buffer = noiseBuffer(c);
    n.loop = true;
    const bp = bq(v, 'bandpass', def.f, def.q);
    const g = c.createGain();
    g.gain.value = 0.0001;
    n.connect(bp);
    bp.connect(g);
    g.connect(lp);
    v.play(n, t);
    state.push({ def, bp, g, active: false, next: t + rand(0, 1.5) });
  }
  const pump = () => {
    const now = v.ctx.currentTime;
    for (const s of state) {
      if (now < s.next) continue;
      s.active = !s.active;
      if (s.active) {
        s.g.gain.setTargetAtTime(s.def.lvl * rand(0.55, 1.1), now, 0.05);
        s.bp.frequency.setTargetAtTime(s.def.f * rand(0.82, 1.22), now, 0.06);
        s.next = now + rand(0.1, 0.26);
      } else {
        s.g.gain.setTargetAtTime(0.0001, now, 0.07);
        s.bp.frequency.setTargetAtTime(s.def.f, now, 0.12);
        s.next = now + (Math.random() < 0.22 ? rand(0.7, 2.4) : rand(0.05, 0.28));
      }
    }
  };
  pump();
  v.repeat(pump, 60);
}

function tickAt(v, out, t, high) {
  noiseHit(v, out, t, { a: 0.0008, d: 0.012, peak: high ? 0.16 : 0.11, freq: high ? 3300 : 2500, q: 5 });
  noiseHit(v, out, t, { a: 0.0008, d: 0.015, peak: 0.06, freq: 1300, q: 3 });
}

// ticking clock (loop)
function clockLayer(v, out) {
  let next = v.t0, high = true;
  const pump = () => {
    const h = v.ctx.currentTime + 0.3;
    while (next < h) {
      tickAt(v, out, next, high);
      high = !high;
      next += 1.0;
    }
  };
  pump();
  v.repeat(pump, 120);
}

// fridge buzz with a compressor cycling on and off (loop)
function fridgeLayer(v, out) {
  const t = v.t0, c = v.ctx;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.setTargetAtTime(0.08, t + 0.1, 0.4);
  const bp = bq(v, 'bandpass', 360, 1.8);
  const lp = bq(v, 'lowpass', 1100, 0.8);
  for (const h of [[100, 'sawtooth', 0.5], [50, 'square', 0.25], [200, 'triangle', 0.15], [300, 'sawtooth', 0.06]]) {
    const o = c.createOscillator();
    o.type = h[1];
    o.frequency.value = h[0];
    o.detune.value = rand(-8, 8);
    const og = c.createGain();
    og.gain.value = h[2];
    o.connect(og);
    og.connect(bp);
    v.play(o, t);
  }
  const rl = c.createOscillator();
  rl.type = 'sine';
  rl.frequency.value = 24.7;
  const rg = c.createGain();
  rg.gain.value = 0.25;
  const rag = c.createGain();
  rag.gain.value = 0.75;
  rl.connect(rg);
  rg.connect(rag.gain);
  bp.connect(rag);
  rag.connect(lp);
  lp.connect(g);
  g.connect(out);
  v.play(rl, t);
  let on = true, next = t + 6;
  const pump = () => {
    const now = v.ctx.currentTime;
    if (now < next) return;
    on = !on;
    g.gain.setTargetAtTime(on ? 0.08 : 0.0001, now, on ? 0.25 : 0.15);
    if (on) sweep(v, out, now, { type: 'sine', f0: 150, f1: 80, a: 0.003, d: 0.045, peak: 0.1 });
    next = now + (on ? rand(5, 9) : rand(2.5, 4.5));
  };
  v.repeat(pump, 250);
}

// one dot-matrix / fax print burst, then the carriage zips back
function printBurstAt(v, out, t, dur) {
  const c = v.ctx;
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.value = 88;
  const o2 = c.createOscillator();
  o2.type = 'square';
  o2.frequency.value = 176;
  const og1 = c.createGain();
  og1.gain.value = 0.5;
  const og2 = c.createGain();
  og2.gain.value = 0.22;
  const sum = c.createGain();
  sum.gain.value = 0.5;
  o.connect(og1);
  o2.connect(og2);
  og1.connect(sum);
  og2.connect(sum);
  const bp = bq(v, 'bandpass', 1050, 2.2);
  const dot = c.createGain();
  dot.gain.value = 0.5;
  const dl = c.createOscillator();
  dl.type = 'square';
  dl.frequency.value = rand(520, 700);
  const dg = c.createGain();
  dg.gain.value = 0.5;
  dl.connect(dg);
  dg.connect(dot.gain);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.09, t + 0.03);
  g.gain.setValueAtTime(0.09, t + dur - 0.04);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  sum.connect(bp);
  bp.connect(dot);
  dot.connect(g);
  g.connect(out);
  v.play(o, t, t + dur + 0.04);
  v.play(o2, t, t + dur + 0.04);
  v.play(dl, t, t + dur + 0.04);
  noiseHit(v, out, t, { type: 'highpass', a: 0.04, d: dur - 0.02, peak: 0.04, freq: 2600, q: 0.7 });
  const z = t + dur + 0.04;
  noiseHit(v, out, z, { a: 0.02, d: 0.13, peak: 0.07, freq: 900, freqEnd: 3200, q: 1.2 });
  return z + 0.2;
}

function printerLoop(v, out, first, minGap, maxGap) {
  let next = first;
  const pump = () => {
    const h = v.ctx.currentTime + 0.5;
    while (next < h) {
      const dur = rand(0.5, 1.1);
      const end = printBurstAt(v, out, next, dur);
      next = end + rand(minGap, maxGap);
    }
  };
  pump();
  v.repeat(pump, 200);
}

// ---------------------------------------------------------------------------
// boss desk: big "hrrrm" and the stamp-of-approval chord
// ---------------------------------------------------------------------------

function buildBossHrrm(v) {
  const t = v.t0, out = v.out, c = v.ctx, dur = 1.0;
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(64, t);
  o.frequency.linearRampToValueAtTime(76, t + 0.1);
  o.frequency.linearRampToValueAtTime(68, t + 0.6);
  o.frequency.linearRampToValueAtTime(52, t + dur);
  const o2 = c.createOscillator();
  o2.type = 'sawtooth';
  o2.frequency.setValueAtTime(128, t);
  o2.frequency.linearRampToValueAtTime(152, t + 0.1);
  o2.frequency.linearRampToValueAtTime(136, t + 0.6);
  o2.frequency.linearRampToValueAtTime(104, t + dur);
  const o2g = c.createGain();
  o2g.gain.value = 0.3;
  const sub = c.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(52, t);
  sub.frequency.linearRampToValueAtTime(44, t + dur);
  const subg = c.createGain();
  subg.gain.value = 0.5;
  // throat roll
  const tr = c.createOscillator();
  tr.type = 'sine';
  tr.frequency.value = 25;
  const trg = c.createGain();
  trg.gain.value = 0.28;
  const og = c.createGain();
  og.gain.value = 0.72;
  tr.connect(trg);
  trg.connect(og.gain);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.9, t + 0.12);
  g.gain.setValueAtTime(0.9, t + 0.55);
  g.gain.linearRampToValueAtTime(0.55, t + 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(og);
  o2.connect(o2g);
  o2g.connect(og);
  const lp = bq(v, 'lowpass', 320, 1.6);
  const f1 = bq(v, 'bandpass', 240, 4.5);
  f1.frequency.setValueAtTime(240, t);
  f1.frequency.linearRampToValueAtTime(300, t + 0.5);
  f1.frequency.linearRampToValueAtTime(210, t + dur);
  const f2 = bq(v, 'bandpass', 760, 6);
  f2.frequency.setValueAtTime(760, t);
  f2.frequency.linearRampToValueAtTime(880, t + 0.45);
  f2.frequency.linearRampToValueAtTime(640, t + dur);
  const mix = c.createGain();
  mix.gain.value = 0.8;
  og.connect(lp);
  lp.connect(g);
  og.connect(f1);
  f1.connect(g);
  og.connect(f2);
  f2.connect(g);
  sub.connect(subg);
  subg.connect(g);
  g.connect(mix);
  mix.connect(out);
  noiseHit(v, out, t + 0.02, { a: 0.15, d: 0.75, peak: 0.06, freq: 320, q: 1.0 });
  for (const x of [o, o2, sub, tr]) v.play(x, t, t + dur + 0.06);
  v.end = t + dur + 0.15;
}

function buildBossChord(v) {
  const t = v.t0, out = v.out, c = v.ctx;
  stampHit(v, out, t, 0.55);
  const tt = t + 0.06;
  const bus = c.createGain();
  bus.gain.value = 0.9;
  const lp = bq(v, 'lowpass', 5200, 0.6);
  bus.connect(lp);
  lp.connect(out);
  // bright C major spread chord with bell edges
  const notes = [60, 64, 67, 72, 76, 79];
  notes.forEach((m, i) => {
    const st = tt + i * 0.022;
    const f = mtof(m);
    const dur = 1.9 - i * 0.08;
    sweep(v, bus, st, { type: 'triangle', f0: f, a: 0.03, hold: 0.45, d: dur - 0.45, peak: 0.13 });
    sweep(v, bus, st, { type: 'sine', f0: f * 2, a: 0.03, hold: 0.3, d: dur * 0.75 - 0.3, peak: 0.05 });
    sweep(v, bus, st, { type: 'sine', f0: f * 3.01, a: 0.008, d: dur * 0.45, peak: 0.025 });
  });
  // approving sparkle arpeggio
  for (const sp of [[0.42, 84], [0.5, 88], [0.58, 91], [0.66, 96]]) {
    bell(v, bus, tt + sp[0], { base: mtof(sp[1]), partials: [1, 2.0, 3.0], amps: [1, 0.25, 0.1], decays: [0.7, 0.45, 0.3], peak: 0.075 });
  }
  v.end = tt + 2.05;
}

// ---------------------------------------------------------------------------
// room tone and its single layers
// ---------------------------------------------------------------------------

function buildRoomTone(v) {
  const o = v.opts, c = v.ctx, t = v.t0;
  const layer = (gain) => {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.8);
    g.connect(v.out);
    return g;
  };
  if (o.ac !== false) acLayer(v, layer(o.acLevel === undefined ? 0.35 : o.acLevel));
  if (o.chatter !== false) chatterLayer(v, layer(o.chatterLevel === undefined ? 0.5 : o.chatterLevel));
  if (o.clock !== false) clockLayer(v, layer(o.clockLevel === undefined ? 0.55 : o.clockLevel));
  if (o.fridge !== false) fridgeLayer(v, layer(o.fridgeLevel === undefined ? 0.8 : o.fridgeLevel));
  if (o.printer !== false) printerLoop(v, layer(o.printerLevel === undefined ? 0.5 : o.printerLevel), t + rand(2, 5), 9, 20);
  v.end = Infinity;
  v.stopFade = 0.4;
}

function buildAcHum(v) {
  acLayer(v, v.out);
  v.end = Infinity;
  v.stopFade = 0.4;
}

function buildChatter(v) {
  const g = v.ctx.createGain();
  g.gain.value = 0.55;
  g.connect(v.out);
  chatterLayer(v, g);
  v.end = Infinity;
  v.stopFade = 0.4;
}

function buildClockTick(v) {
  tickAt(v, v.out, v.t0, true);
  v.end = v.t0 + 0.1;
}

function buildFridgeBuzz(v) {
  const g = v.ctx.createGain();
  g.gain.value = 0.9;
  g.connect(v.out);
  fridgeLayer(v, g);
  v.end = Infinity;
  v.stopFade = 0.3;
}

function buildPrinter(v) {
  printerLoop(v, v.out, v.t0 + 0.05, 0.8, 2.4);
  v.end = Infinity;
  v.stopFade = 0.08;
}

// ---------------------------------------------------------------------------
// builders table
// ---------------------------------------------------------------------------

const BUILDERS = {
  typing: buildTyping,
  carriageDing: buildCarriageDing,
  errorBeep: buildErrorBeep,
  whipCrack: buildWhipCrack,
  whoosh: buildWhoosh,
  paperThwack: buildPaperThwack,
  yelp: buildYelp,
  newspaperBonk: buildNewspaperBonk,
  sprayHiss: buildSprayHiss,
  spraySquirt: buildSpraySquirt,
  stampThud: buildStampThud,
  stampPromoted: (v) => buildStampVerdict(v, 'promoted'),
  stampFired: (v) => buildStampVerdict(v, 'fired'),
  ragdollThud: buildRagdollThud,
  ragdollBounce: buildRagdollBounce,
  ragdollTumble: buildRagdollTumble,
  getUp: buildGetUp,
  phoneRing: buildPhoneRing,
  phonePickup: buildPhonePickup,
  dialTone: buildDialTone,
  holdMusic: buildHoldMusic,
  phoneTransfer: buildPhoneTransfer,
  phoneHangup: buildPhoneHangup,
  paChime: buildPaChime,
  elevatorDing: buildElevatorDing,
  elevatorDoors: buildElevatorDoors,
  elevatorMotor: buildElevatorMotor,
  elevatorButton: buildElevatorButton,
  roomTone: buildRoomTone,
  acHum: buildAcHum,
  chatter: buildChatter,
  clockTick: buildClockTick,
  fridgeBuzz: buildFridgeBuzz,
  printer: buildPrinter,
  bossHrrm: buildBossHrrm,
  bossChord: buildBossChord,
};

// ---------------------------------------------------------------------------
// public mixer API
// ---------------------------------------------------------------------------

// Call after the first click or key press. Returns the AudioContext.
export function start() {
  const c = ensureContext();
  hookGesture(c);
  if (c.state !== 'running') {
    try {
      const p = c.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {}
  }
  return c;
}

export function isRunning() {
  return !!ctx && ctx.state === 'running';
}

// Play a named sound. opts: { x, y, z, volume, delay, duration, ...sound options }.
// Returns a handle: { name, loop, end, ended, stop(fade), gain, panner }.
export function play(name, opts) {
  const build = BUILDERS[name];
  if (!build) throw new Error('sound-kit: unknown sound "' + String(name) + '"');
  const o = opts || {};
  const v = new Voice(name, o);
  try {
    build(v);
  } catch (err) {
    v.dispose();
    throw err;
  }
  const natural = v.end;
  let until = natural;
  if (o.duration !== undefined && o.duration !== null) {
    until = Math.min(until, v.t0 + Math.max(0, Number(o.duration) || 0));
  }
  v.loop = !Number.isFinite(natural);
  v.end = until;
  if (Number.isFinite(until)) {
    const now = v.ctx.currentTime;
    if (until === natural) {
      v.after(() => v.dispose(), Math.max(0, (until - now) * 1000) + 300);
    } else {
      v.after(() => v.stop(0.07), Math.max(0, (until - now) * 1000));
    }
  }
  return v;
}

export function stopAll(fade) {
  for (const v of Array.from(active)) v.stop(fade);
}

export function getActiveCount() {
  return active.size;
}

export function setMasterVolume(value) {
  const n = Number(value);
  volume = clamp(Number.isFinite(n) ? n : volume, 0, 1);
  if (master && ctx) {
    const t = ctx.currentTime;
    try { master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(volume, t, 0.015); }
    catch (_) { master.gain.value = volume; }
  }
  return volume;
}

export function getMasterVolume() {
  return volume;
}

export function setMuted(value) {
  muted = !!value;
  if (muteNode && ctx) {
    const t = ctx.currentTime;
    try { muteNode.gain.cancelScheduledValues(t); muteNode.gain.setTargetAtTime(muted ? 0 : 1, t, 0.015); }
    catch (_) { muteNode.gain.value = muted ? 0 : 1; }
  }
  return muted;
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  return setMuted(!muted);
}

// Mute key: press M to toggle mute. Ignores typing in form fields and key repeats.
export function bindMuteKey(options) {
  const o = options || {};
  const target = o.target || (typeof window !== 'undefined' ? window : null);
  if (!target || !target.addEventListener) return () => {};
  const key = String(o.key || 'm').toLowerCase();
  const handler = (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === undefined || String(e.key).toLowerCase() !== key) return;
    const el = e.target;
    if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName || ''))) return;
    toggleMute();
    if (typeof o.onChange === 'function') o.onChange(muted);
  };
  target.addEventListener('keydown', handler);
  return () => target.removeEventListener('keydown', handler);
}

// Listener position for positional one-shots. Accepts setListener(x, y, z) or setListener({x, y, z}).
export function setListener(x, y, z) {
  if (x && typeof x === 'object') {
    listener.x = Number(x.x) || 0;
    listener.y = Number(x.y) || 0;
    listener.z = Number(x.z) || 0;
  } else {
    listener.x = Number(x) || 0;
    listener.y = Number(y) || 0;
    listener.z = Number(z) || 0;
  }
  return { x: listener.x, y: listener.y, z: listener.z };
}

export function getListener() {
  return { x: listener.x, y: listener.y, z: listener.z };
}

// Distance and pan settings. Defaults: refDistance 2, falloff 1, maxDistance 60, panWidth 2.
export function setSpatial(options) {
  const o = options || {};
  if (Number.isFinite(Number(o.refDistance))) spatial.refDistance = Math.max(0.01, Number(o.refDistance));
  if (Number.isFinite(Number(o.falloff))) spatial.falloff = Math.max(0, Number(o.falloff));
  if (Number.isFinite(Number(o.maxDistance))) spatial.maxDistance = Math.max(1, Number(o.maxDistance));
  if (Number.isFinite(Number(o.panWidth))) spatial.panWidth = Math.max(0, Number(o.panWidth));
  return { ...spatial };
}

// ---------------------------------------------------------------------------
// named sound functions: each plays on demand and returns a stoppable handle
// ---------------------------------------------------------------------------

export const typing = (opts) => play('typing', opts);
export const carriageDing = (opts) => play('carriageDing', opts);
export const errorBeep = (opts) => play('errorBeep', opts);
export const whipCrack = (opts) => play('whipCrack', opts);
export const whoosh = (opts) => play('whoosh', opts);
export const paperThwack = (opts) => play('paperThwack', opts);
export const yelp = (opts) => play('yelp', opts);
export const newspaperBonk = (opts) => play('newspaperBonk', opts);
export const sprayHiss = (opts) => play('sprayHiss', opts);
export const spraySquirt = (opts) => play('spraySquirt', opts);
export const stampThud = (opts) => play('stampThud', opts);
export const stampPromoted = (opts) => play('stampPromoted', opts);
export const stampFired = (opts) => play('stampFired', opts);
export const ragdollThud = (opts) => play('ragdollThud', opts);
export const ragdollBounce = (opts) => play('ragdollBounce', opts);
export const ragdollTumble = (opts) => play('ragdollTumble', opts);
export const getUp = (opts) => play('getUp', opts);
export const phoneRing = (opts) => play('phoneRing', opts);
export const phonePickup = (opts) => play('phonePickup', opts);
export const dialTone = (opts) => play('dialTone', opts);
export const holdMusic = (opts) => play('holdMusic', opts);
export const phoneTransfer = (opts) => play('phoneTransfer', opts);
export const phoneHangup = (opts) => play('phoneHangup', opts);
export const paChime = (opts) => play('paChime', opts);
export const elevatorDing = (opts) => play('elevatorDing', opts);
export const elevatorDoors = (opts) => play('elevatorDoors', opts);
export const elevatorMotor = (opts) => play('elevatorMotor', opts);
export const elevatorButton = (opts) => play('elevatorButton', opts);
export const roomTone = (opts) => play('roomTone', opts);
export const acHum = (opts) => play('acHum', opts);
export const chatter = (opts) => play('chatter', opts);
export const clockTick = (opts) => play('clockTick', opts);
export const fridgeBuzz = (opts) => play('fridgeBuzz', opts);
export const printer = (opts) => play('printer', opts);
export const bossHrrm = (opts) => play('bossHrrm', opts);
export const bossChord = (opts) => play('bossChord', opts);

export const Sounds = Object.freeze({
  typing, carriageDing, errorBeep, whipCrack, whoosh, paperThwack, yelp,
  newspaperBonk, sprayHiss, spraySquirt, stampThud, stampPromoted, stampFired,
  ragdollThud, ragdollBounce, ragdollTumble, getUp,
  phoneRing, phonePickup, dialTone, holdMusic, phoneTransfer, phoneHangup, paChime,
  elevatorDing, elevatorDoors, elevatorMotor, elevatorButton,
  roomTone, acHum, chatter, clockTick, fridgeBuzz, printer,
  bossHrrm, bossChord,
});

const api = {
  VERSION, SOUND_NAMES, Sounds,
  start, play, stopAll, isRunning, getActiveCount,
  setMasterVolume, getMasterVolume, setMuted, isMuted, toggleMute, bindMuteKey,
  setListener, getListener, setSpatial,
};
export default api;
