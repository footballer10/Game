// Procedural audio: synthesized SFX and a synthwave music sequencer (Web Audio API).
import { Save } from './save.js';
// effects and audio keep the browser's own random numbers, so co-op's seeded simulation never depends on them
const NR = Math.random;

let ctx = null, master, musicBus, sfxBus, comp, noiseBuf, delay, delayFb, delayWet;
let voices = 0;
const MAX_VOICES = 36;
const lastPlayed = {};

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function init() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus = ctx.createGain();
  musicBus.connect(master); sfxBus.connect(master);
  master.connect(comp); comp.connect(ctx.destination);
  // shared delay for arps
  delay = ctx.createDelay(1); delay.delayTime.value = 0.375;
  delayFb = ctx.createGain(); delayFb.gain.value = 0.32;
  delayWet = ctx.createGain(); delayWet.gain.value = 0.35;
  delay.connect(delayFb); delayFb.connect(delay); delay.connect(delayWet); delayWet.connect(musicBus);
  // noise
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = NR() * 2 - 1;
  Audio.applySettings();
}

function env(g, t, a, peak, dcy, sus = 0.0001) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + dcy);
}

function voiceStart(node, stopAt) {
  voices++;
  node.onended = () => { voices--; };
  node.stop(stopAt);
}

function osc(type, freq, t, dur, vol, { bus = sfxBus, freqEnd = null, attack = 0.003, filter = null, q = 1, detune = 0 } = {}) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
  const g = ctx.createGain();
  env(g, t, attack, vol, dur);
  let out = o;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; f.Q.value = q; o.connect(f); out = f; }
  out.connect(g); g.connect(bus);
  o.start(t); voiceStart(o, t + attack + dur + 0.05);
  return g;
}

function noise(t, dur, vol, { bus = sfxBus, type = 'lowpass', freq = 2000, freqEnd = null, q = 0.8, attack = 0.002 } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.playbackRate.value = 0.8 + NR() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
  const g = ctx.createGain(); env(g, t, attack, vol, dur);
  s.connect(f); f.connect(g); g.connect(bus);
  s.start(t, NR() * 0.5); voiceStart(s, t + attack + dur + 0.05);
}

// ---------------- SFX ----------------
const SFX = {
  shoot(t, p = 1) { osc('square', 880 * p, t, 0.06, 0.05, { freqEnd: 300 * p, filter: 3000 }); },
  shotgun(t) { noise(t, 0.12, 0.14, { freq: 3000, freqEnd: 400 }); osc('square', 220, t, 0.08, 0.06, { freqEnd: 80 }); },
  rail(t) { osc('sawtooth', 1800, t, 0.25, 0.09, { freqEnd: 120, filter: 5000 }); noise(t, 0.18, 0.1, { type: 'highpass', freq: 3000 }); },
  laser(t) { osc('sawtooth', 600, t, 0.12, 0.035, { freqEnd: 900, filter: 2500 }); },
  zap(t) { noise(t, 0.09, 0.1, { type: 'bandpass', freq: 5000, q: 2 }); osc('sawtooth', 1400 + NR() * 800, t, 0.06, 0.04, { freqEnd: 400 }); },
  missile(t) { noise(t, 0.25, 0.05, { type: 'bandpass', freq: 900, freqEnd: 2500, q: 1.5 }); },
  flame(t) { noise(t, 0.12, 0.05, { type: 'bandpass', freq: 700, q: 0.7 }); },
  hit(t, p = 1) { osc('triangle', 300 * p, t, 0.04, 0.05, { freqEnd: 140 }); },
  crit(t) { osc('square', 1300, t, 0.07, 0.06, { freqEnd: 500, filter: 4000 }); },
  explode(t, size = 1) {
    noise(t, 0.25 + size * 0.25, 0.16 + size * 0.08, { freq: 1600 + size * 400, freqEnd: 120 });
    osc('sine', 120, t, 0.25 + size * 0.15, 0.22 * Math.min(1.5, size), { freqEnd: 35 });
  },
  bigboom(t) {
    noise(t, 1.4, 0.4, { freq: 3000, freqEnd: 60 });
    osc('sine', 90, t, 1.2, 0.5, { freqEnd: 25 });
    osc('sawtooth', 60, t, 0.9, 0.12, { freqEnd: 20, filter: 400 });
  },
  xp(t, p = 0) { osc('sine', mtof(84 + Math.min(p, 24)), t, 0.07, 0.045); },
  coin(t) { osc('square', 1320, t, 0.06, 0.04, { filter: 5000 }); osc('square', 1760, t + 0.06, 0.1, 0.04, { filter: 5000 }); },
  crate(t) { noise(t, 0.14, 0.16, { type: 'bandpass', freq: 900, freqEnd: 300, q: 0.8 }); osc('triangle', 330, t, 0.1, 0.07, { freqEnd: 160 }); [0, 7, 12].forEach((n, i) => osc('square', mtof(76 + n), t + 0.06 + i * 0.05, 0.12, 0.04, { filter: 4000 })); },
  heal(t) { [0, 4, 7, 12].forEach((n, i) => osc('sine', mtof(72 + n), t + i * 0.05, 0.18, 0.06)); },
  levelup(t) { [0, 4, 7, 12, 16, 19].forEach((n, i) => osc('square', mtof(67 + n), t + i * 0.045, 0.2, 0.05, { filter: 4000 })); },
  select(t) { osc('square', 660, t, 0.05, 0.05, { filter: 3000 }); osc('square', 990, t + 0.05, 0.12, 0.05, { filter: 3000 }); },
  hover(t) { osc('sine', 1200, t, 0.03, 0.025); },
  back(t) { osc('square', 500, t, 0.08, 0.04, { freqEnd: 300, filter: 2000 }); },
  dash(t) { noise(t, 0.2, 0.12, { type: 'bandpass', freq: 600, freqEnd: 3500, q: 1.2 }); },
  hurt(t) { osc('sawtooth', 220, t, 0.25, 0.18, { freqEnd: 50, filter: 1200 }); noise(t, 0.15, 0.15, { freq: 1200 }); },
  shield(t) { osc('triangle', 500, t, 0.15, 0.08, { freqEnd: 900 }); },
  ult(t) {
    osc('sawtooth', 80, t, 1.0, 0.18, { freqEnd: 900, filter: 2500, attack: 0.3 });
    noise(t, 1.2, 0.25, { freq: 400, freqEnd: 6000, attack: 0.4 });
    SFX.bigboom(t + 0.45);
  },
  evolve(t) {
    [0, 7, 12, 16, 19, 24].forEach((n, i) => osc('sawtooth', mtof(60 + n), t + i * 0.07, 0.6, 0.05, { filter: 3500 }));
    noise(t, 1.0, 0.12, { type: 'highpass', freq: 4000, attack: 0.2 });
  },
  chest(t) { [0, 5, 9, 12, 17].forEach((n, i) => osc('triangle', mtof(72 + n), t + i * 0.08, 0.3, 0.07)); },
  warning(t) {
    for (let i = 0; i < 3; i++) {
      osc('sawtooth', 440, t + i * 0.6, 0.28, 0.12, { freqEnd: 660, filter: 2000 });
      osc('sawtooth', 660, t + i * 0.6 + 0.3, 0.28, 0.12, { freqEnd: 440, filter: 2000 });
    }
  },
  bossdie(t) { SFX.bigboom(t); SFX.bigboom(t + 0.35); [0, 3, 7, 12].forEach((n, i) => osc('square', mtof(60 + n), t + 0.6 + i * 0.1, 0.5, 0.06, { filter: 3000 })); },
  victory(t) { [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => osc('square', mtof(60 + n), t + i * 0.11, 0.3, 0.06, { filter: 3500 })); },
  defeat(t) { [12, 7, 3, 0, -5].forEach((n, i) => osc('sawtooth', mtof(57 + n), t + i * 0.18, 0.4, 0.07, { filter: 1500 })); },
  telegraph(t) { osc('sine', 1500, t, 0.1, 0.04); },
  enemyshot(t) { osc('triangle', 520, t, 0.05, 0.025, { freqEnd: 260 }); },
  freeze(t) { osc('sine', 2400, t, 0.6, 0.06, { freqEnd: 200 }); noise(t, 0.6, 0.08, { type: 'highpass', freq: 5000 }); },
};

const MIN_GAP = { shoot: 0.045, hit: 0.03, xp: 0.025, laser: 0.08, zap: 0.05, flame: 0.08, enemyshot: 0.06, explode: 0.04, crit: 0.05, missile: 0.08, telegraph: 0.1 };

// ---------------- Music ----------------
const PROG = {
  menu: { root: 45, bpm: 96, chords: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']] },
  grid: { root: 45, bpm: 118, chords: [[0, 'm'], [8, 'M'], [3, 'M'], [10, 'M']] },
  rift: { root: 40, bpm: 124, chords: [[0, 'm'], [5, 'm'], [8, 'M'], [7, 'M']] },
  cryo: { root: 47, bpm: 112, chords: [[0, 'm'], [3, 'M'], [10, 'M'], [8, 'M']] },
  void: { root: 42, bpm: 116, chords: [[0, 'm'], [1, 'M'], [8, 'M'], [7, 'm']] },
  mainframe: { root: 43, bpm: 128, chords: [[0, 'm'], [10, 'M'], [8, 'M'], [10, 'M']] },
  core: { root: 41, bpm: 134, chords: [[0, 'm'], [8, 'M'], [10, 'M'], [7, 'M']] },
  boss: { root: 40, bpm: 140, chords: [[0, 'm'], [0, 'm'], [1, 'M'], [10, 'M']] },
  omega: { root: 38, bpm: 146, chords: [[0, 'm'], [1, 'M'], [5, 'm'], [3, 'M']] },
};

const Music = {
  track: null, prog: null, step: 0, nextTime: 0, timer: null, intensity: 0, boss: false, phase: 0, danger: false,
  start(name) {
    if (!ctx) return;
    if (this.track === name) return;
    this.stop();
    this.track = name;
    this.prog = PROG[name] || PROG.grid;
    this.step = 0; this.phase = 0;
    this.nextTime = ctx.currentTime + 0.08;
    this.timer = setInterval(() => this.tick(), 25);
  },
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; this.track = null; },
  setIntensity(i) { this.intensity = i; },
  tick() {
    if (!ctx || ctx.state !== 'running') return;
    const stepDur = 60 / (this.prog.bpm + (this.phase || 0) * 6) / 4;
    delay.delayTime.setTargetAtTime(stepDur * 3, ctx.currentTime, 0.1);
    while (this.nextTime < ctx.currentTime + 0.15) {
      this.play(this.step, this.nextTime, stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  },
  play(step, t, sd) {
    const p = this.prog, I = this.track === 'menu' ? -1 : this.intensity;
    const isBoss = this.track === 'boss' || this.track === 'omega';
    const ph = isBoss ? this.phase : 0;
    const bar = Math.floor(step / 16) % p.chords.length;
    const s = step % 16;
    const [deg, q] = p.chords[bar];
    const root = p.root + deg + ph * 2; // each boss phase lifts the key
    const tri = q === 'm' ? [0, 3, 7] : [0, 4, 7];
    const mb = musicBus;
    // Pad (every bar)
    if (s === 0) {
      for (const n of tri) {
        for (const dt of [-8, 8]) osc('sawtooth', mtof(root + 24 + n), t, sd * 16, 0.018, { bus: mb, attack: sd * 4, filter: 1100, detune: dt });
      }
    }
    // Arp
    const arpNotes = [tri[0], tri[1], tri[2], tri[0] + 12, tri[2], tri[1] + 12, tri[2] + 12, tri[1]];
    const arpEvery = I >= 3 || isBoss ? 1 : 2;
    if (s % arpEvery === 0) {
      const n = arpNotes[(s / arpEvery) % arpNotes.length];
      const o = osc(isBoss ? 'sawtooth' : 'square', mtof(root + 36 + n), t, sd * 0.9, I < 0 ? 0.022 : 0.026, { bus: mb, filter: isBoss ? 2600 : 2000 });
      // send arp to delay
      if (o && delay) o.connect(delay); // envelope output also feeds the echo
    }
    if (I < 0) {
      if (s === 0 || s === 8) osc('sine', mtof(root + 12), t, sd * 6, 0.07, { bus: mb, attack: 0.02 });
      return;
    }
    // Bass
    if (I >= 1 || isBoss) {
      const bassPattern = isBoss ? [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] : [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1];
      if (bassPattern[s]) {
        const oct = (s % 4 === 2 && !isBoss) ? 12 : 0;
        osc('sawtooth', mtof(root + oct), t, sd * 0.85, 0.07, { bus: mb, filter: 380 + I * 120 + (isBoss ? 300 : 0), q: 4 });
      }
    } else if (s === 0) {
      osc('sawtooth', mtof(root), t, sd * 14, 0.05, { bus: mb, filter: 300, attack: 0.05 });
    }
    // Drums
    if (I >= 1 || isBoss) {
      if (s % 4 === 0) { osc('sine', 150, t, 0.28, 0.32, { bus: mb, freqEnd: 40 }); }
    }
    if (I >= 2 || isBoss) {
      if (s === 4 || s === 12) { noise(t, 0.16, 0.14, { bus: mb, type: 'bandpass', freq: 1800, q: 0.7 }); osc('triangle', 190, t, 0.1, 0.08, { bus: mb, freqEnd: 120 }); }
      if (s % 2 === 1 || (I >= 3 && s % 1 === 0)) noise(t, 0.035, s % 4 === 2 ? 0.05 : 0.03, { bus: mb, type: 'highpass', freq: 7500 });
    } else if (I >= 1 && s % 4 === 2) {
      noise(t, 0.03, 0.03, { bus: mb, type: 'highpass', freq: 8000 });
    }
    // low hull: heartbeat under everything
    if (this.danger && (s === 0 || s === 3)) osc('sine', s === 0 ? 62 : 52, t, 0.22, 0.22, { bus: mb, freqEnd: 34 });
    // boss phases add layers: counter-melody, then double-time kick and crash
    if (ph >= 2 && s % 2 === 0) osc('triangle', mtof(root + 48 + arpNotes[(s / 2 + 3) % arpNotes.length]), t, sd * 0.8, 0.014, { bus: mb, filter: 4200 });
    if (ph >= 3) { if (s % 2 === 0) osc('sine', 140, t, 0.18, 0.24, { bus: mb, freqEnd: 42 }); if (s === 0) noise(t, 0.5, 0.06, { bus: mb, type: 'highpass', freq: 5000 }); }
    // Lead hook at top intensity
    if ((I >= 3 || isBoss) && (s === 0 || s === 3 || s === 6 || s === 10)) {
      const leadSeq = [tri[2] + 12, tri[1] + 12, tri[0] + 12, tri[1] + 12];
      const idx = [0, 3, 6, 10].indexOf(s);
      osc('square', mtof(root + 36 + leadSeq[idx]), t, sd * 2.5, 0.022, { bus: mb, filter: 3000 });
    }
  },
};

export const Audio = {
  init,
  get ready() { return !!ctx; },
  resume() { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); },
  play(name, param) {
    if (!ctx || ctx.state !== 'running') return;
    const s = Save.data.settings;
    if (s.muted || s.sfx <= 0) return;
    if (voices > MAX_VOICES && !['hurt', 'levelup', 'ult', 'bossdie', 'warning', 'evolve', 'victory', 'defeat', 'select'].includes(name)) return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[name] || 0.02;
    if (lastPlayed[name] && now - lastPlayed[name] < gap) return;
    lastPlayed[name] = now;
    const fn = SFX[name];
    if (fn) fn(now + 0.005, param);
  },
  music(name) { init(); Music.start(name); },
  stopMusic() { Music.stop(); },
  setIntensity(i) { Music.setIntensity(i); },
  setBossPhase(n) { Music.phase = n; },
  setDanger(on) { Music.danger = on; },
  get track() { return Music.track; },
  applySettings() {
    if (!ctx) return;
    const s = Save.data.settings;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(s.muted ? 0 : 1, t, 0.05);
    musicBus.gain.setTargetAtTime(s.music * 0.75, t, 0.05);
    sfxBus.gain.setTargetAtTime(s.sfx, t, 0.05);
  },
  // Duck music briefly (e.g. level-up screen)
  muffle(on) {
    if (!ctx) return;
    const s = Save.data.settings;
    musicBus.gain.setTargetAtTime(on ? s.music * 0.3 : s.music * 0.75, ctx.currentTime, 0.1);
  },
};
