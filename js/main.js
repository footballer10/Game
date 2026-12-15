// Entry point: game loop, app state, menu backdrop, end-of-run processing.
import { MouseLock, toggleFullscreen } from './screen.js';
import { Save } from './save.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Run } from './game.js';
import { Lockstep, seeded } from './net.js';
import { Coop } from './coop.js';
import { drawHUD } from './hud.js';
import { UI, parseChallenge } from './ui.js';
import { WarpGrid, View, Particles, setRenderScale, GFX, clearSprites } from './fx.js';
import { enemySprite, shipSprite } from './art.js';
import { drawStars, Bloom, vignette } from './backdrop.js';
import { ACHIEVEMENTS, SHIPS, ENEMIES, BOSSES, PASSIVES, MODIFIERS, arenaById , ENDLESS_MARKS, masteryXpFor, masteryLevel, masteryPrestige, HEAT_SKINS, heatKey } from './data.js';
import { WEAPONS } from './weapons.js';
import { boardKey } from './leaderboard.js';
import { Missions } from './missions.js';
import { AI_LEVELS, aiLoadout, cleanLoadout } from './duel.js';
import { localProfile } from './game.js';
import { featFlags, newlyUnlocked } from './unlocks.js';
import { TAU, rand, pick } from './util.js';

Save.load();
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
let dpr = 1, cw = 0, ch = 0;
// ---- Render resolution / adaptive quality ----
// "dpr" is the render scale: canvas pixels per CSS pixel. Lower = faster on weak GPUs.
const SCALES = [2, 1.5, 1.25, 1, 0.85, 0.7, 0.6];
const Quality = {
  autoIdx: -1,          // index into SCALES chosen by the auto system
  goodT: 0, badT: 0,
  winT: 0, winN: 0,
  maxScale() { return Math.min(window.devicePixelRatio || 1, 2); },
  scale() {
    const q = Save.data.settings.quality;
    if (q === 'high') return this.maxScale();
    if (q === 'medium') return Math.min(this.maxScale(), 1.5); // sharp on high-density screens, at about half the pixels of High
    if (q === 'low') return 0.7;
    if (this.autoIdx < 0) this.autoIdx = SCALES.findIndex((s) => s <= Math.min(this.maxScale(), 1.5));
    return Math.min(SCALES[this.autoIdx], this.maxScale());
  },
  // Load governor, active at every quality setting. When frames run long it sheds the costly
  // extras step by step (the vignette, then fewer particles and damage numbers) and brings them back
  // once the game is smooth again. The canvas resolution never changes mid-run: Auto applies a lower
  // one at the start of the next run if the governor had to work hard.
  level: 0, badT: 0, goodT: 0, winT: 0, winN: 0,
  sample(dt) {
    if (dt > 0.25) return;
    this.winT += dt; this.winN++;
    if (this.winT < 0.5) return;
    const fps = this.winN / this.winT;
    this.winT = 0; this.winN = 0;
    if (fps < 50) { this.badT += 0.5; this.goodT = 0; } else if (fps > 57) { this.goodT += 0.5; this.badT = 0; } else { this.badT = 0; this.goodT = 0; }
    if (this.badT >= 1 && this.level < 3) { this.level++; this.badT = 0; this.applyLevel(); if (this.level >= 2 && Save.data.settings.quality === 'auto') this.wantIdx = Math.min(SCALES.length - 1, Math.max(this.wantIdx ?? -1, this.autoIdx) + 1); }
    else if (this.goodT >= 6 && this.level > 0) { this.level--; this.goodT = 0; this.applyLevel(); }
  },
  // the glow is what makes the weapons look right, so it is never shed: the governor trims the
  // background extras and the volume of sparks and damage numbers instead
  applyLevel() {
    GFX.bloom = this.baseBloom;
    GFX.vignette = this.baseVig && this.level < 1;
  },
  textCap() { return [999, 50, 30, 18][this.level]; },
  // between runs: apply any resolution change auto asked for during the last run
  between() {
    this.level = 0; this.badT = 0; this.goodT = 0;
    if (Save.data.settings.quality === 'auto' && this.wantIdx != null && this.wantIdx !== this.autoIdx) { this.autoIdx = this.wantIdx; this.wantIdx = null; }
    resize();
  },
  particleMult() {
    const q = Save.data.settings.quality;
    const base = q === 'low' ? 0.5 : q === 'auto' && SCALES[this.autoIdx] <= 0.7 ? 0.6 : 1;
    return base * [1, 0.75, 0.55, 0.4][this.level];
  },
};
function resize() {
  dpr = Quality.scale();
  cw = Math.floor(window.innerWidth * dpr); ch = Math.floor(window.innerHeight * dpr);
  canvas.width = cw; canvas.height = ch;
  dpr = cw / window.innerWidth;
  const q = Save.data.settings.quality;
  Quality.baseBloom = q !== 'low' && !(q === 'auto' && SCALES[Quality.autoIdx] <= 0.7);
  Quality.baseVig = q !== 'low';
  Quality.applyLevel();
  clearSprites(); // a resized canvas can come back blank on some GPUs: rebuild sprites cleanly
}
window.addEventListener('resize', resize);
// If the browser drops the canvas (GPU reset, memory pressure), rebuild everything when it comes back
canvas.addEventListener('contextlost', (e) => e.preventDefault());
canvas.addEventListener('contextrestored', () => { clearSprites(); if (App.run) { App.run.floor = null; App.run.bloom = null; } resize(); });
resize();
Input.init(canvas);
MouseLock.init(canvas,
  () => !!(App.run && App.run.state === 'play' && Save.data.settings.lockMouse !== false && Input.lastDevice === 'mouse'),
  () => { if (App.run && App.run.state === 'play') App.pause(); });

// ---------- Menu backdrop ("attract mode") ----------
class Attract {
  constructor() { this.reset(); }
  reset() {
    this.W = 2400; this.H = 1500;
    this.grid = new WarpGrid(this.W, this.H, 64);
    this.parts = new Particles();
    this.view = null;
    this.t = 0;
    this.shapes = [];
    const types = Object.keys(ENEMIES);
    for (let i = 0; i < 34; i++) {
      const type = pick(types), d = ENEMIES[type];
      this.shapes.push({ x: rand(0, this.W), y: rand(0, this.H), vx: rand(-40, 40), vy: rand(-40, 40), a: rand(0, TAU), va: rand(-0.6, 0.6), d, type });
    }
    this.bloom = new Bloom();
    this.boom = 1;
  }
  frame(dt) {
    this.t += dt;
    this.boom -= dt;
    if (this.boom <= 0) {
      this.boom = rand(0.6, 1.6);
      const x = rand(300, this.W - 300), y = rand(200, this.H - 200);
      this.grid.impulse(x, y, rand(600, 1400), rand(200, 400));
      this.parts.burst(x, y, pick(['#00f0ff', '#ff2bd6', '#ffe23d', '#3dff9e']), 24, 400, 0.8, 4);
    }
    for (const s of this.shapes) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.va * dt;
      if (s.x < 0 || s.x > this.W) s.vx *= -1;
      if (s.y < 0 || s.y > this.H) s.vy *= -1;
    }
    this.grid.update(dt);
    this.parts.update(dt);
    if (!this.view) this.view = new View(ctx);
    const z = Math.max(cw / (this.W - 200), ch / (this.H - 200));
    const cx = this.W / 2 + Math.sin(this.t * 0.07) * 80, cy = this.H / 2 + Math.cos(this.t * 0.05) * 50;
    this.view.ctx = ctx;
    this.view.set(cx, cy, z, cw, ch);
    setRenderScale(z);
    drawStars(ctx, cw, ch, cx * 3, cy * 3, z, '#9fc8ff', '#03030a');
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.5;
    this.grid.draw(this.view, '#14306a', '#ff2bd6', 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.6;
    for (const s of this.shapes) this.view.sprite(enemySprite(s.type, s.d.color, s.d.r), s.x, s.y, s.a);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter';
    this.parts.draw(this.view);
    ctx.globalCompositeOperation = 'source-over';
    if (GFX.bloom) this.bloom.apply(ctx, canvas, cw, ch, 0.5);
    vignette(ctx, cw, ch, 0.8);
  }
}
const attract = new Attract();

// ---------- App ----------
const MAX_SAVES = 8;
const App = {
  run: null,
  lastOpts: null,
  startRun(opts) {
    if (opts.coop && !opts.duelAI) return this.startCoop(opts);
    Audio.resume();
    UI.clear();
    this.lastOpts = opts;
    Quality.between();
    const run = new Run(opts, {
      onLevelUp: (offers) => UI.levelUp(offers),
      onChest: (items) => UI.chest(items),
      onRelic: (opts) => UI.relics(opts),
      onEnd: (summary) => this.onEnd(summary),
    });
    if (run.mod) run.modName = (MODIFIERS.find((m) => m.id === opts.mod) || {}).name;
    run.tutorial = !Save.data.seenTutorial && opts.mode !== 'duel';
    run.saveId = opts.resume ? opts.resume.id : null;
    this.run = run;
    document.body.classList.add('in-run');
  },
  // duel against the computer: a fresh random opponent each time
  startDuelAI(level, lo) {
    const s = Save.data, me = cleanLoadout(lo), foe = aiLoadout();
    const names = { easy: 'ROOKIE AI', normal: 'VETERAN AI', hard: 'ACE AI' };
    this.startRun({
      mode: 'duel', arena: 'grid', difficulty: 'normal', duelAI: level, ship: me.ship,
      coop: { local: 0, players: [{ name: (s.name || 'PILOT').slice(0, 12), ship: me.ship, prof: localProfile(me.ship), duel: me }, { name: names[level] || 'AI', ship: foe.ship, prof: { lab: {}, mastery: 0, loadout: {}, paints: {} }, duel: foe }] },
    });
  },
  onDuelEnd(r) {
    const d = Save.data.duel || (Save.data.duel = { loadout: null, wins: 0, losses: 0, aiWins: {} });
    document.body.classList.remove('in-run');
    r.shards = 0;
    if (r.winner !== null && r.reason !== 'abandoned') {
      if (r.won) d.wins++; else d.losses++;
      if (r.won && r.ai) {
        const L = AI_LEVELS[r.ai];
        r.firstWin = !(d.aiWins || {})[r.ai];
        r.shards = L.reward * (r.firstWin ? 3 : 1);
        d.aiWins = { ...(d.aiWins || {}), [r.ai]: ((d.aiWins || {})[r.ai] || 0) + 1 };
      } else if (r.won && r.online) r.shards = 25;
      Save.data.shards += r.shards; Save.data.totalShards += r.shards;
    }
    Save.save();
    Audio.music('menu');
    Audio.play(r.won ? 'victory' : 'defeat');
    UI.duelResults(r);
  },
  // co-op: both machines build the same run from the same seed, then advance it in lockstep
  startCoop(opts) {
    Audio.resume();
    UI.clear();
    this.coopMenu = false;
    const nat = Math.random;
    Math.random = seeded(opts.seed);
    let run;
    try {
      run = new Run(opts, {
        onLevelUp: (offers) => UI.levelUp(offers),
        onRelic: (o) => UI.relics(o),
        onCoopWait: () => UI.coopWait(),
        onCoopClear: () => UI.clear(),
        onResume: () => { if (this.coopMenu) UI.pause(); },
        onEnd: (summary) => this.onEnd(summary),
      });
    } finally { Math.random = nat; }
    const ls = new Lockstep(run, Coop.link);
    Coop.onRunMsg = (m) => ls.receive(m);
    run.tutorial = false;
    this.run = run;
    document.body.classList.add('in-run');
  },
  // the partner dropped mid-run: end it here with what was earned so far
  coopLost(why) {
    const r = this.run;
    UI.toast('CO-OP', why || 'Connection lost.');
    if (!r || !r.net || ['ended'].includes(r.state)) return;
    UI.clear();
    r.reason = 'disconnected';
    r.finish();
  },
  retry() { if (this.lastOpts) this.startRun(this.lastOpts); },
  pause() {
    const r = this.run;
    if (r && r.net) {
      // co-op never stops the shared clock: the menu opens over the live game and your ship idles
      if (r.state !== 'play' || this.coopMenu || performance.now() - (this.coopShut || 0) < 250) return;
      this.coopMenu = true;
      UI.pause();
      return;
    }
    if (!r || r.state !== 'play') return;
    r.state = 'paused';
    Audio.muffle(true);
    document.body.classList.remove('in-run');
    UI.pause();
  },
  resume() {
    const r = this.run;
    if (r && r.net) { if (this.coopMenu) { this.coopMenu = false; this.coopShut = performance.now(); if (r.state === 'play') UI.clear(); } return; }
    if (!r || r.state !== 'paused') return;
    UI.clear();
    r.state = 'play';
    r.player.invuln = Math.max(r.player.invuln, 0.4);
    Audio.muffle(false);
    Audio.applySettings();
    document.body.classList.add('in-run');
  },
  // Any solo run (not co-op or duels) can be saved and picked up later from the title screen.
  canSave(r = this.run) { return !!r && !r.net && !r.duel && !['ended', 'dying', 'victory'].includes(r.state); },
  storeRun(r) {
    const snap = r.snapshot();
    snap.id = r.saveId || 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    r.saveId = snap.id;
    const list = (Save.data.saves || []).filter((x) => x.id !== snap.id);
    list.unshift(snap);
    let dropped = 0;
    while (list.length > MAX_SAVES) { list.pop(); dropped++; }
    Save.data.saves = list;
    Save.save();
    return dropped;
  },
  saveQuit() {
    const r = this.run;
    if (!this.canSave(r)) return;
    const dropped = this.storeRun(r);
    r.state = 'ended';
    UI.clear();
    this.toMenu();
    UI.title();
    UI.toast('RUN SAVED', dropped ? `Saved runs are full, so the oldest one was removed` : 'Continue it from Saved Runs on the title screen');
  },
  resumeSaved(id) {
    const list = Save.data.saves || [];
    const snap = id ? list.find((x) => x.id === id) : list[0];
    if (!snap) return;
    // the save stays in its slot until the run ends, so closing the tab mid-run never loses it
    this.startRun({ ...snap.opts, ship: snap.opts.ship || snap.ship, resume: snap });
  },
  deleteSave(id) { Save.data.saves = (Save.data.saves || []).filter((x) => x.id !== id); Save.save(); },
  suspendOnExit() {
    const r = this.run;
    if (this.canSave(r)) this.storeRun(r);
  },
  abandon() {
    const r = this.run;
    if (!r) return;
    UI.clear();
    r.reason = 'abandoned';
    if (r.net) Coop.leave(true); // quitting a co-op run leaves the session; the partner's run ends too
    r.finish();
  },
  toMenu() {
    if (this.run && this.run.net) Coop.onRunMsg = null;
    this.coopMenu = false;
    this.run = null;
    document.body.classList.remove('in-run');
    Audio.muffle(false);
    Audio.music('menu');
  },
  checkAchievements(r) {
    const s = Save.data;
    const fresh = [];
    for (const a of ACHIEVEMENTS) {
      if (s.achievements[a.id]) continue;
      let ok = false;
      try { ok = a.check(s, r); } catch (e) { ok = false; }
      if (ok) {
        s.achievements[a.id] = Date.now();
        s.shards += a.reward; s.totalShards += a.reward;
        fresh.push(a);
      }
    }
    const ships = [];
    for (const sh of SHIPS) {
      if (sh.unlock.type === 'ach' && !s.ships[sh.id] && s.achievements[sh.unlock.id]) { s.ships[sh.id] = true; ships.push(sh); }
    }
    // a second pass catches awards that depend on the first (e.g. Collector)
    if (fresh.length) for (const a of ACHIEVEMENTS) {
      if (s.achievements[a.id]) continue;
      try { if (a.check(s, r)) { s.achievements[a.id] = Date.now(); s.shards += a.reward; s.totalShards += a.reward; fresh.push(a); } } catch { /* ignore */ }
    }
    Save.save();
    if (!r) {
      for (const a of fresh) UI.toast('AWARD EARNED', `${a.name} (+${a.reward} shards)`);
      for (const sh of ships) UI.toast('SHIP UNLOCKED', sh.name);
    }
    return { fresh, ships };
  },
  onEnd(r) {
    if (r.duel) return this.onDuelEnd(r);
    if (this.run && this.run.saveId) this.deleteSave(this.run.saveId); // a finished run leaves its save slot
    const s = Save.data, st = s.stats;
    const featBefore = featFlags(s);
    document.body.classList.remove('in-run');
    st.runs++;
    st.kills += r.kills;
    st.timePlayed += r.time;
    st.bossKills += r.bossesKilled;
    st.eliteKills += r.eliteKills;
    st.damageDealt += r.damage;
    st.shipRuns[r.ship] = (st.shipRuns[r.ship] || 0) + 1;
    {
      const before = s.mastery[r.ship] || 0;
      r.masteryXp = masteryXpFor(r);
      s.mastery[r.ship] = before + r.masteryXp;
      r.masteryFrom = masteryLevel(before); r.masteryTo = masteryLevel(s.mastery[r.ship]);
      const p0 = masteryPrestige(before), p1 = masteryPrestige(s.mastery[r.ship]);
      if (p1 > p0) { r.prestigeTo = p1; r.prestigeShards = (p1 - p0) * 100; s.shards += r.prestigeShards; s.totalShards += r.prestigeShards; }
    }
    st.bestCombo = Math.max(st.bestCombo, r.maxCombo);
    if (r.won) {
      st.wins++;
      st.shipWins[r.ship] = (st.shipWins[r.ship] || 0) + 1;
      if (r.mode === 'main' || r.mode === 'daily') {
        (s.beaten[r.arena] || (s.beaten[r.arena] = {}))[r.difficulty] = true;
      }
      if (r.mode === 'bossrush') {
        st.bossRushDone = true;
        r.rushFirst = !s.rush[r.difficulty];
        r.rushBest = !s.rush[r.difficulty] || r.time < s.rush[r.difficulty];
        if (r.rushBest) s.rush[r.difficulty] = r.time;
      }
    }
    if (r.mode === 'gauntlet') {
      if (!r.coop) s.suspended = null;
      const g = s.gauntlet || (s.gauntlet = {});
      const prev = g[r.difficulty] || 0;
      r.gStageReached = r.gStage + (r.won ? 1 : 0);
      if (r.gStageReached > prev) g[r.difficulty] = r.gStageReached;
    }
    if (r.mode === 'endless') {
      if (!r.coop) s.suspended = null;
      st.endlessBest = Math.max(st.endlessBest || 0, r.time);
      const prev = s.endless[r.difficulty] || 0;
      r.newMarks = ENDLESS_MARKS.filter(([t]) => r.time >= t && prev < t);
      const bonus = r.newMarks.reduce((a, m) => a + m[1], 0);
      r.shards += bonus; r.markBonus = bonus;
      s.endless[r.difficulty] = Math.max(prev, r.time);
    }
    // Heat: a Nightmare clear (win, or 10:00 in Endless) unlocks Heat and sets records per mode/arena
    const cleared = r.won || (r.mode === 'endless' && r.time >= 600);
    if (cleared && r.difficulty === 'nightmare' && r.mode !== 'daily') {
      if (!s.heatOn) { s.heatOn = true; r.heatUnlocked = true; }
      const hk = heatKey(r.mode, r.arena), prev = (s.heatBest || (s.heatBest = {}))[hk] || 0;
      const ht = s.heatTime || (s.heatTime = {}), hs = s.heatShip || (s.heatShip = {});
      // the same Heat again counts as a new record if it was cleared faster (or survived longer in Endless)
      const better = r.mode === 'endless' ? r.time > (ht[hk] || 0) : !ht[hk] || r.time < ht[hk];
      if (r.heat > 0 && r.heat >= prev && (r.heat > prev || better)) { ht[hk] = r.time; hs[hk] = r.ship; r.heatPost = true; }
      if (r.heat > prev) {
        s.heatBest[hk] = r.heat;
        r.heatRecord = { prev, now: r.heat, bonus: 40 * (r.heat - prev) };
        r.shards += r.heatRecord.bonus;
      }
      const hm = s.heatMax || 0;
      if (r.heat > hm) { s.heatMax = r.heat; r.heatSkins = HEAT_SKINS.filter(([n]) => n > hm && n <= r.heat).map(([, id]) => id); }
    }
    if (r.mode === 'daily') s.dailyDone[r.daily] = Math.max(s.dailyDone[r.daily] || 0, r.score);
    const key = boardKey(r.mode, r.arena, r.difficulty, r.daily);
    r.prevBest = s.best[key] || 0;
    r.newBest = !r.coop && r.score > r.prevBest; // co-op scores stay off the solo boards
    if (r.newBest) s.best[key] = r.score;
    s.shards += r.shards; s.totalShards += r.shards;
    s.history.unshift({ at: Date.now(), mode: r.mode, arena: r.arena, ship: r.ship, difficulty: r.difficulty, won: r.won, time: r.time, score: r.score, kills: r.kills, level: r.level, board: key });
    s.history.length = Math.min(s.history.length, 30);
    s.seenTutorial = true;
    // discovered codex names
    r.discoveredNames = r.discovered.map((k) => {
      const [kind, id] = k.split(':');
      if (kind === 'weapons') return WEAPONS[id] && WEAPONS[id].name;
      if (kind === 'evolutions') return WEAPONS[id] && WEAPONS[id].evo.name;
      if (kind === 'passives') return PASSIVES[id] && PASSIVES[id].name;
      if (kind === 'enemies') return ENEMIES[id] && ENEMIES[id].name;
      if (kind === 'bosses') return BOSSES[id] && BOSSES[id].name;
      return null;
    }).filter(Boolean);
    r.newFeatures = newlyUnlocked(featBefore, s);
    r.missions = Missions.apply(r);
    const { fresh, ships } = this.checkAchievements(r);
    Save.save();
    if (r.won) Audio.music('menu'); else setTimeout(() => { if (!this.run || this.run.state === 'ended') Audio.music('menu'); }, 1200);
    if (!r.won && r.reason !== 'abandoned') Audio.play('defeat');
    UI.results(r, fresh, ships);
  },
};
UI.init(App);
window.__app = App; // handy for debugging
window.addEventListener('pagehide', () => { App.suspendOnExit(); if (Coop.link) Coop.leave(true); });
App.applyQuality = () => { Quality.autoIdx = -1; resize(); };
App.quality = Quality;

// Auto-pause when the tab loses focus
document.addEventListener('visibilitychange', () => { if (document.hidden) App.pause(); });
window.addEventListener('blur', () => App.pause());
Coop.onStart = (opts) => App.startRun(opts);
Coop.listeners.add((kind, why) => { if (kind === 'lost' && App.run && App.run.net) App.coopLost(why); });

// Resume audio on first interaction
const unlockAudio = () => { Audio.resume(); Audio.applySettings(); };
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

// ---------- Main loop ----------
let last = performance.now();
let fps = 60, fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc >= 0.5) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  Input.pollPad();
  Input.pollTouch();
  Input.touch.inRun = !!(App.run && App.run.state === 'play');
  if (!Input.touch.inRun) Input.releaseTouch();
  if (Input.hit('KeyF')) toggleFullscreen();
  if (MouseLock.locked() && !(App.run && App.run.state === 'play')) MouseLock.release();
  if (Input.hit('KeyM')) { Save.data.settings.muted = !Save.data.settings.muted; Audio.applySettings(); Save.save(); UI.toast('AUDIO', Save.data.settings.muted ? 'Muted' : 'Unmuted'); }
  const run = App.run;
  if (run) {
    if ((Input.hit('Escape') || Input.hit('KeyP') || Input.pad.pause || Input.touch.pause) && run.state === 'play' && !App.coopMenu) App.pause();
    else if (Input.pad.pause && (run.state === 'paused' || App.coopMenu)) App.resume();
    if (run.state === 'play') Quality.sample(dt);
    // heavy late-game crowds thin out the particle effects so the frame rate holds up
    const load = Math.min(1, Math.max(0.3, 1 - (run.enemies.length - 180) / 450));
    run.fx.particles.quality = Save.data.settings.particles * Math.max(0.35, Quality.particleMult() * load);
    run.fx.texts.cap = Quality.textCap();
    if (run.net) {
      const menu = App.coopMenu || run.state !== 'play' || run.players[run.local].down;
      run.net.frame(dt, () => run.sampleLocalInput(menu));
      if (run.net.stallT > 12 && run.state !== 'ended') { run.net.stallT = 0; Coop.lost('Your partner stopped responding.'); }
    } else run.update(dt);
    run.render(ctx, cw, ch, dpr);
    if (run.state !== 'ended') drawHUD(run, ctx, cw, ch, dpr, fps);
  } else {
    attract.frame(dt);
  }
  UI.padNav();
  Input.endFrame();
  requestAnimationFrame(frame);
}

// Boot
function boot() {
  const b = document.getElementById('boot');
  b.classList.add('hide');
  setTimeout(() => b.remove(), 600);
  const code = new URLSearchParams(location.search).get('c');
  const ch = code && parseChallenge(code);
  if (code) history.replaceState(null, '', location.pathname);
  if (ch) UI.challenge(ch); else UI.title();
  requestAnimationFrame(frame);
}
if (document.fonts && document.fonts.ready) {
  // Canvas text needs the web fonts loaded explicitly before first use.
  const want = ['700 20px "Chakra Petch"', '600 20px "Chakra Petch"', '500 20px "Barlow Semi Condensed"', '700 20px "JetBrains Mono"', '500 20px "JetBrains Mono"'];
  Promise.race([Promise.all(want.map((f) => document.fonts.load(f).catch(() => null))), new Promise((r) => setTimeout(r, 1500))]).then(boot);
} else boot();
