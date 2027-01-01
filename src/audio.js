// All sounds are made in the browser with WebAudio. No audio files.
// start() is called after the first click: it builds the office room tone and resumes audio.
// play(name, pos) plays a named sound with a simple distance falloff from the listener.
// The wired game sounds come from the finished sound kit in soundkit.js, each with a
// small random pitch so repeats do not sound identical. Older built-in sounds stay
// as the fallback and for the remaining effects.
import * as soundKit from './soundkit.js';

const KIT_PITCH = 0.06; // plus or minus 6 percent on each kit sound
const KIT_SOUNDS = {
  whip: { kit: 'whipCrack', opts: { volume: 0.8 } },
  whipCrack: { kit: 'whipCrack', opts: { volume: 0.8 } },
  buildPlace: { kit: 'whoosh', opts: { volume: 0.5, duration: 0.4 } },
  buildBin: { kit: 'whoosh', opts: { volume: 0.45, duration: 0.35 } },
  pickup: { kit: 'whoosh', opts: { volume: 0.5, duration: 0.4 } },
  phoneRing: { kit: 'phoneRing', opts: { volume: 0.8, rings: 1 } },
  phoneAnswer: { kit: 'phonePickup', opts: { volume: 0.9 } },
  keyboard: { kit: 'typing', opts: { volume: 0.55, rate: 0.11, autoDing: false, autoError: false, duration: 0.34 } },
  liftDing: { kit: 'elevatorDing', opts: { volume: 0.7 } },
  liftDoor: { kit: 'elevatorDoors', opts: { volume: 0.6 } },
  liftMove: { kit: 'elevatorMotor', opts: { volume: 0.55, duration: 1.2 } },
};

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.started = false;
    this.roomTone = null;
    this.roomLevel = 0;
    this.gainScale = 1;
    this.played = [];
    this.kitCalls = [];
    this.kitReady = false;
    this.listener = { x: 0, y: 1.7, z: 23.6, yaw: 0 };
    this._ambientTimer = null;
  }

  resume() {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) {
          this.enabled = false;
          return;
        }
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.24;
        this.master.connect(this.ctx.destination);
        const length = Math.floor(this.ctx.sampleRate * 0.6);
        this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch {
      this.enabled = false;
    }
  }

  /** Call after the first real click. Starts the audio context and the office room tone. */
  start() {
    this.started = true;
    this.resume();
    this.startRoomTone(this.roomLevel || 0);
    this.startKit();
  }

  /** Start the sound kit mixer (its own small WebAudio graph) if it is not up yet. */
  startKit() {
    try {
      soundKit.setMasterVolume(0.35);
      soundKit.start();
      this.kitReady = true;
      return true;
    } catch {
      this.kitReady = false;
      return false;
    }
  }

  setListener(x, y, z, yaw = 0) {
    this.listener.x = x;
    this.listener.y = y;
    this.listener.z = z;
    this.listener.yaw = yaw;
    try { soundKit.setListener(x, y, z); } catch { /* sound is never critical */ }
  }

  longNoiseBuffer(seconds = 2) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      // Brown-ish noise is softer than white noise for an air-conditioning bed.
      const white = Math.random() * 2 - 1;
      last = (last + 0.035 * white) / 1.035;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  tone({ freq = 440, to = null, dur = 0.15, type = 'sine', gain = 0.3, delay = 0 }) {
    if (!this.enabled) return;
    this.resume();
    if (!this.ctx) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * this.gainScale), t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch { /* sound is never critical */ }
  }

  noise({ dur = 0.2, gain = 0.3, freq = 1200, q = 0.8, type = 'bandpass', delay = 0, sweepTo = null }) {
    if (!this.enabled) return;
    this.resume();
    if (!this.ctx || !this.noiseBuffer) return;
    try {
      const t0 = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(freq, t0);
      filter.Q.value = q;
      if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t0 + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * this.gainScale), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter).connect(g).connect(this.master);
      src.start(t0);
      src.stop(t0 + dur + 0.03);
    } catch { /* ignore */ }
  }

  // ---------- Office room tone ----------
  startRoomTone(level = 0) {
    this.roomLevel = level;
    if (!this.enabled) return;
    this.resume();
    if (!this.ctx) return;
    if (this.roomTone) {
      this.setRoomTone(level);
      return;
    }
    try {
      const ctx = this.ctx;
      const bus = ctx.createGain();
      bus.gain.value = 0.0001;
      bus.connect(this.master);

      const hum = ctx.createOscillator();
      hum.type = 'sine';
      hum.frequency.value = 55;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.018;
      hum.connect(humGain).connect(bus);
      hum.start();

      const hum2 = ctx.createOscillator();
      hum2.type = 'triangle';
      hum2.frequency.value = 110;
      const hum2Gain = ctx.createGain();
      hum2Gain.gain.value = 0.006;
      hum2.connect(hum2Gain).connect(bus);
      hum2.start();

      const air = ctx.createBufferSource();
      air.buffer = this.longNoiseBuffer(2);
      air.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.3;
      const airGain = ctx.createGain();
      airGain.gain.value = 0.03;
      air.connect(filter).connect(airGain).connect(bus);
      air.start();

      const now = ctx.currentTime;
      bus.gain.setValueAtTime(0.0001, now);
      bus.gain.exponentialRampToValueAtTime(1, now + 1.6);

      this.roomTone = { bus, hum, humGain, hum2, hum2Gain, air, filter, airGain, level };
      this.setRoomTone(level);
      this._ambientTimer = window.setInterval(() => this.ambientTick(), 900);
    } catch {
      this.roomTone = null;
    }
  }

  setRoomTone(level = 0) {
    this.roomLevel = level;
    const rt = this.roomTone;
    if (!rt || !this.ctx) return;
    rt.level = level;
    const cfg = level === 1
      ? { filter: 340, hum: 50, humGain: 0.011, hum2: 100, hum2Gain: 0.004, airGain: 0.02 }
      : level === 2
        ? { filter: 680, hum: 100, humGain: 0.015, hum2: 200, hum2Gain: 0.004, airGain: 0.026 }
        : level === 3
          // Basement: low cold hum from the boiler and fuse box, damp air.
          ? { filter: 260, hum: 48, humGain: 0.034, hum2: 96, hum2Gain: 0.011, airGain: 0.02 }
          : { filter: 540, hum: 55, humGain: 0.019, hum2: 110, hum2Gain: 0.006, airGain: 0.03 };
    const now = this.ctx.currentTime;
    const glide = (param, value) => {
      try { param.setTargetAtTime(value, now, 0.35); } catch { /* ignore */ }
    };
    glide(rt.filter.frequency, cfg.filter);
    glide(rt.hum.frequency, cfg.hum);
    glide(rt.humGain.gain, cfg.humGain);
    glide(rt.hum2.frequency, cfg.hum2);
    glide(rt.hum2Gain.gain, cfg.hum2Gain);
    glide(rt.airGain.gain, cfg.airGain);
  }

  ambientTick() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running' || !this.started) return;
    const level = this.roomTone?.level ?? this.roomLevel;
    const r = Math.random();
    try {
      if (level === 0) {
        if (r < 0.5) {
          // Far-away keyboards.
          const ticks = 1 + Math.floor(Math.random() * 3);
          for (let i = 0; i < ticks; i++) {
            this.noise({ dur: 0.022, gain: 0.035 + Math.random() * 0.035, freq: 2200 + Math.random() * 900, q: 0.6, type: 'bandpass', delay: i * 0.055 + Math.random() * 0.02 });
          }
        } else if (r < 0.62) {
          // A chair squeak or a distant mug.
          this.tone({ freq: 300 + Math.random() * 160, to: 220, dur: 0.09, type: 'triangle', gain: 0.035 });
        } else if (r < 0.7) {
          this.noise({ dur: 0.22, gain: 0.028, freq: 900, type: 'bandpass', q: 0.5 });
        }
      } else if (level === 1) {
        if (r < 0.22) {
          this.tone({ freq: 880, dur: 0.25, type: 'sine', gain: 0.045 });
          this.tone({ freq: 660, dur: 0.35, type: 'sine', gain: 0.035, delay: 0.14 });
        } else if (r < 0.4) {
          this.noise({ dur: 0.08, gain: 0.035, freq: 420, type: 'lowpass', q: 0.5 });
        }
      } else if (level === 3) {
        // Basement: a pipe drip and a low boiler wobble.
        if (r < 0.55) {
          this.tone({ freq: 760 + Math.random() * 120, to: 420, dur: 0.07, type: 'sine', gain: 0.05 });
          this.noise({ dur: 0.06, gain: 0.03, freq: 280, type: 'lowpass', q: 0.6, delay: 0.08 });
        } else if (r < 0.7) {
          this.tone({ freq: 120, to: 104, dur: 0.5, type: 'triangle', gain: 0.03 });
        }
      } else {
        if (r < 0.4) {
          this.tone({ freq: 170 + Math.random() * 50, to: 120, dur: 0.16, type: 'sine', gain: 0.06 });
          this.tone({ freq: 360, to: 250, dur: 0.1, type: 'sine', gain: 0.025, delay: 0.2 });
        } else if (r < 0.55) {
          this.noise({ dur: 0.32, gain: 0.045, freq: 800, q: 1.1, type: 'bandpass' });
          this.noise({ dur: 0.24, gain: 0.032, freq: 1400, q: 1.0, type: 'bandpass', delay: 0.2 });
        }
      }
    } catch { /* ignore */ }
  }

  // ---------- Tool sounds ----------
  // The whip action goes through play() so it records the kit call and gets a random pitch.
  whip() {
    this.play('whip');
  }

  // Older built-in crack, used only when the sound kit cannot start.
  whipSound() {
    this.noise({ dur: 0.07, gain: 0.5, freq: 900, sweepTo: 5200, type: 'bandpass', q: 1.2 });
    this.tone({ freq: 150, to: 48, dur: 0.16, type: 'triangle', gain: 0.55, delay: 0.035 });
    this.tone({ freq: 980, to: 180, dur: 0.11, type: 'square', gain: 0.13, delay: 0.04 });
  }

  // Every direct call below goes through play() so the cue is recorded and plays once.
  paper() { this.play('newspaper'); }
  spray() { this.play('spray'); }
  stamp() { this.play('stamp'); }
  bat() { this.play('bat'); }
  gun() { this.play('gun'); }
  boing() { this.play('boing'); }
  thump() { this.play('thump'); }
  wake() { this.play('wake'); }
  poke() { this.play('poke'); }
  click() { this.play('click'); }
  send() { this.play('send'); }
  error() { this.play('error'); }
  yelp() { this.play('yelp'); }

  paperSound() {
    this.noise({ dur: 0.11, gain: 0.45, freq: 1900, sweepTo: 500, type: 'lowpass', q: 0.5 });
    this.tone({ freq: 190, to: 80, dur: 0.12, type: 'triangle', gain: 0.4 });
  }

  spraySound() {
    this.noise({ dur: 0.32, gain: 0.2, freq: 3800, sweepTo: 6200, type: 'highpass', q: 0.4 });
    this.tone({ freq: 620, to: 410, dur: 0.1, type: 'sine', gain: 0.08 });
  }

  stampSound() {
    this.tone({ freq: 110, to: 52, dur: 0.16, type: 'sine', gain: 0.65 });
    this.noise({ dur: 0.06, gain: 0.3, freq: 700, type: 'lowpass', q: 0.4 });
    this.tone({ freq: 390, to: 520, dur: 0.08, type: 'square', gain: 0.08, delay: 0.05 });
  }

  // A wooden swat: short crack and a low knock.
  batSound() {
    this.noise({ dur: 0.07, gain: 0.45, freq: 760, sweepTo: 260, type: 'bandpass', q: 0.8 });
    this.tone({ freq: 130, to: 62, dur: 0.16, type: 'triangle', gain: 0.55 });
    this.tone({ freq: 520, to: 360, dur: 0.06, type: 'square', gain: 0.08 });
  }

  // A cartoon bang: noisy pop, low thump and a little ring.
  gunSound() {
    this.noise({ dur: 0.14, gain: 0.48, freq: 1600, sweepTo: 320, type: 'lowpass', q: 0.6 });
    this.tone({ freq: 210, to: 55, dur: 0.18, type: 'square', gain: 0.28 });
    this.tone({ freq: 1400, to: 520, dur: 0.09, type: 'sawtooth', gain: 0.08 });
  }

  boingSound() {
    this.tone({ freq: 170, to: 430, dur: 0.16, type: 'sine', gain: 0.35 });
    this.tone({ freq: 430, to: 210, dur: 0.22, type: 'sine', gain: 0.22, delay: 0.15 });
  }

  thumpSound() {
    this.tone({ freq: 75, to: 42, dur: 0.12, type: 'triangle', gain: 0.38 });
    this.noise({ dur: 0.06, gain: 0.18, freq: 420, type: 'lowpass', q: 0.4 });
  }

  wakeSound() {
    this.tone({ freq: 520, dur: 0.11, type: 'triangle', gain: 0.18 });
    this.tone({ freq: 700, dur: 0.13, type: 'triangle', gain: 0.18, delay: 0.1 });
    this.tone({ freq: 940, dur: 0.18, type: 'triangle', gain: 0.18, delay: 0.2 });
  }

  pokeSound() {
    this.tone({ freq: 680, to: 980, dur: 0.07, type: 'sine', gain: 0.2 });
  }

  clickSound() {
    this.tone({ freq: 520, to: 680, dur: 0.05, type: 'square', gain: 0.08 });
  }

  sendSound() {
    this.tone({ freq: 660, dur: 0.12, type: 'sine', gain: 0.2 });
    this.tone({ freq: 990, dur: 0.18, type: 'sine', gain: 0.18, delay: 0.1 });
  }

  errorSound() {
    this.tone({ freq: 180, to: 120, dur: 0.2, type: 'sawtooth', gain: 0.12 });
  }

  yelpSound() {
    this.tone({ freq: 740, to: 1120, dur: 0.13, type: 'sawtooth', gain: 0.09 });
    this.tone({ freq: 980, to: 620, dur: 0.16, type: 'sawtooth', gain: 0.07, delay: 0.11 });
  }

  // ---------- Building sounds ----------
  ring() {
    this.tone({ freq: 1380, dur: 0.15, type: 'sine', gain: 0.16 });
    this.tone({ freq: 1100, dur: 0.15, type: 'sine', gain: 0.14, delay: 0.17 });
    this.tone({ freq: 1380, dur: 0.15, type: 'sine', gain: 0.16, delay: 0.34 });
  }

  phonePickup() {
    this.tone({ freq: 420, to: 640, dur: 0.09, type: 'triangle', gain: 0.2 });
    this.noise({ dur: 0.05, gain: 0.1, freq: 1000, type: 'bandpass' });
  }

  phoneHangup() {
    this.tone({ freq: 520, to: 250, dur: 0.13, type: 'triangle', gain: 0.2 });
    this.noise({ dur: 0.05, gain: 0.14, freq: 850, type: 'bandpass', delay: 0.02 });
  }

  liftDing() {
    this.tone({ freq: 880, dur: 0.55, type: 'sine', gain: 0.2 });
    this.tone({ freq: 1320, dur: 0.42, type: 'sine', gain: 0.11, delay: 0.06 });
  }

  liftDoor() {
    this.noise({ dur: 0.5, gain: 0.13, freq: 300, sweepTo: 900, type: 'bandpass', q: 0.6 });
    this.tone({ freq: 90, to: 120, dur: 0.5, type: 'sine', gain: 0.11 });
  }

  liftMove() {
    this.tone({ freq: 70, to: 95, dur: 1.0, type: 'triangle', gain: 0.11 });
    this.noise({ dur: 0.9, gain: 0.06, freq: 220, type: 'lowpass' });
  }

  collect() {
    [660, 880, 1100, 1320].forEach((freq, i) => {
      this.tone({ freq, dur: 0.12, type: 'triangle', gain: 0.17, delay: i * 0.07 });
    });
  }

  tannoy() {
    this.tone({ freq: 660, dur: 0.35, type: 'sine', gain: 0.15 });
    this.tone({ freq: 880, dur: 0.45, type: 'sine', gain: 0.12, delay: 0.28 });
  }

  printer() {
    this.noise({ dur: 0.25, gain: 0.08, freq: 700, type: 'bandpass', q: 1.2 });
    this.noise({ dur: 0.2, gain: 0.055, freq: 1200, type: 'bandpass', delay: 0.28 });
  }

  keyTick() {
    this.noise({ dur: 0.025, gain: 0.05, freq: 2400, type: 'highpass', q: 0.5 });
  }

  blip() {
    this.tone({ freq: 520, to: 760, dur: 0.07, type: 'sine', gain: 0.1 });
  }

  // A small soft set-down when the build tray places a thing.
  buildPlace() {
    this.tone({ freq: 320, to: 440, dur: 0.08, type: 'triangle', gain: 0.16 });
    this.noise({ dur: 0.05, gain: 0.08, freq: 900, type: 'lowpass', q: 0.5, delay: 0.01 });
  }

  // A small downward swoosh when the build tray bins a thing.
  buildBin() {
    this.tone({ freq: 420, to: 180, dur: 0.12, type: 'triangle', gain: 0.14 });
    this.noise({ dur: 0.09, gain: 0.07, freq: 600, sweepTo: 260, type: 'bandpass', q: 0.7 });
  }

  /** Named sound, optionally positional relative to the listener. */
  play(name, pos = null) {
    this.played.push(name);
    if (this.played.length > 40) this.played.shift();
    // Wired sounds play from the finished sound kit, with a small random pitch.
    const wired = KIT_SOUNDS[name];
    if (wired) {
      const pitch = Number((1 + (Math.random() * 2 - 1) * KIT_PITCH).toFixed(3));
      this.kitCalls.push({ game: name, kit: wired.kit, pitch });
      if (this.kitCalls.length > 200) this.kitCalls.shift();
      if (this.enabled) {
        try {
          if (!this.kitReady) this.startKit();
          const opts = { ...(wired.opts || {}), pitch };
          if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
            opts.x = pos.x;
            opts.y = pos.y;
            opts.z = pos.z;
          }
          if (pos && pos.direction) opts.direction = pos.direction;
          if (pos && Number.isFinite(pos.duration)) opts.duration = pos.duration;
          soundKit.play(wired.kit, opts);
          return;
        } catch { /* fall through to the older built-in sound */ }
      } else {
        return;
      }
    }
    let scale = 1;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
      const dx = pos.x - this.listener.x;
      const dy = pos.y - this.listener.y;
      const dz = pos.z - this.listener.z;
      const dist = Math.hypot(dx, dy, dz);
      scale = Math.max(0.12, 1 / (1 + dist * 0.16));
    }
    const oldScale = this.gainScale;
    this.gainScale = oldScale * scale;
    try {
      switch (name) {
        case 'whipCrack': case 'whip': this.whipSound(); break;
        case 'newspaper': this.paperSound(); break;
        case 'spray': this.spraySound(); break;
        case 'stamp': this.stampSound(); break;
        case 'bat': this.batSound(); break;
        case 'gun': this.gunSound(); break;
        case 'yelp': this.yelpSound(); break;
        case 'boing': this.boingSound(); break;
        case 'thump': this.thumpSound(); break;
        case 'wake': this.wakeSound(); break;
        case 'poke': this.pokeSound(); break;
        case 'click': this.clickSound(); break;
        case 'pickup': this.clickSound(); break;
        case 'send': this.sendSound(); break;
        case 'error': this.errorSound(); break;
        case 'phoneRing': this.ring(); break;
        case 'phoneAnswer': this.phonePickup(); break;
        case 'phoneHangup': this.phoneHangup(); break;
        case 'liftDing': this.liftDing(); break;
        case 'liftDoor': this.liftDoor(); break;
        case 'liftMove': this.liftMove(); break;
        case 'egg': this.collect(); break;
        case 'tannoy': this.tannoy(); break;
        case 'printer': this.printer(); break;
        case 'keyboard': this.keyTick(); break;
        case 'chatter': this.blip(); break;
        case 'buildPlace': this.buildPlace(); break;
        case 'buildBin': this.buildBin(); break;
        default: break;
      }
    } catch { /* sound is never critical */ }
    this.gainScale = oldScale;
  }

  debugState() {
    return {
      enabled: this.enabled,
      started: this.started,
      ctx: this.ctx ? this.ctx.state : 'none',
      roomTone: Boolean(this.roomTone),
      roomLevel: this.roomLevel,
      played: this.played.slice(-24),
      kit: this.kitCalls.slice(-120),
    };
  }
}
