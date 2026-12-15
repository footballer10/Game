// The Run: one play session of NEON ONSLAUGHT.
import { TAU, clamp, lerp, rand, dist2, segDist2, angleTo, RNG, hashString, SpatialHash, pick } from './util.js';
import { APEX, W_AFFIXES, FACTION_TRAITS, ARENA_FACTION, factionName, MUTATIONS, ENEMIES, ARENAS, arenaById, shipById, DIFFICULTIES, PASSIVES, BOSSES, LAB, SHIPS, ENDLESS_MARKS, MODULES, RELICS, SKINS, ALT_ULT, ALT_ULT_LEVEL, ultById, masteryLevel, masteryPrestige, prestigeShardBonus, skinOk, labLevel, heatScore, heatShards, HEAT_RULES, heatOf } from './data.js';
import { WEAPONS, WEAPON_IDS, ULTS, buildOffers, THREAT_MAX, LB_MAX, LB_PER, lbBonus } from './weapons.js';
import { FUSIONS, FUSION_EVO } from './fusions.js';
import { elementCounts, passiveElement, synMul } from './elements.js';
import { featFlags } from './unlocks.js';
import { ASCENDED } from './ascended.js';
import { DUEL_W, DUEL_H, DUEL_HP, DUEL_ROUNDS, DuelBot, cleanLoadout, loadoutFusion, evolvesIn } from './duel.js';
import { AI, initEnemy, Director } from './enemies.js';
import { BOSS_AI, shardAI, applyVariant, variantUpdate, VARIANT_NAMES } from './bosses.js';
import { drawBoss, prewarmBoss } from './bossart.js';
import { Hazards } from './hazards.js';
import { Particles, Texts, WarpGrid, View, glowSprite, dotSprite, setRenderScale, GFX } from './fx.js';
import { enemySprite, enemyCore, hasEnemyArt, shipSprite, shipEngines, gemSprite, enemyBulletSprite, boltSprite, pickupSprite, crateSprite } from './art.js';
import { Floor, drawStars, Bloom, vignette } from './backdrop.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Save } from './save.js';
import { NATIVE_RANDOM } from './net.js';

let EID = 1;
// ---- world-state save helpers: plain-data copies of live objects ----
// Functions are dropped, links to other entities become {__ref: id} and are relinked on load.
const SKIP_KEYS = new Set(['def', 'hitT', 'parts', 'ai', 'run']);
function isEntity(v) { return v && typeof v === 'object' && typeof v.id === 'number' && 'hp' in v && 'def' in v; }
function plainOf(v, root, depth = 0) {
  if (v === null || v === undefined) return v;
  const t = typeof v;
  if (t === 'number') return Number.isFinite(v) ? v : (v > 0 ? 1e12 : v < 0 ? -1e12 : 0);
  if (t === 'string' || t === 'boolean') return v;
  if (t !== 'object' || depth > 5) return undefined;
  if (v !== root && isEntity(v)) return { __ref: v.id };
  if (Array.isArray(v)) return v.map((x) => plainOf(x, root, depth + 1)).filter((x) => x !== undefined);
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const o = {};
  for (const k in v) {
    if (depth === 0 && SKIP_KEYS.has(k)) continue;
    const x = plainOf(v[k], root, depth + 1);
    if (x !== undefined) o[k] = x;
  }
  return o;
}
function relink(v, byId, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 5) return v;
  if (typeof v.__ref === 'number') return byId.get(v.__ref) || null;
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = relink(v[i], byId, depth + 1); return v; }
  for (const k in v) v[k] = relink(v[k], byId, depth + 1);
  return v;
}
const saveList = (arr, cap) => arr.filter((x) => !x.dead).slice(-cap).map((x) => plainOf(x, x));
// Ultimate pacing: no charging for ULT_LOCK seconds after use, then a full bar takes at least
// ULT_MIN_FILL seconds (ULT_BURST lets an elite kill still give a satisfying chunk).
export const SIG_BONUS = 1.5;
// Gauntlet: your build carries over, so each later stage scales enemies up on top of the arena's own step
// Threat: rises while you dominate (barely hit, enemies melting), eases off when you struggle
const THREAT_WINDOW = 20;
const gHp = (g) => 1 + 0.3 * g + 0.25 * g * g, gDmg = (g) => 1 + 0.15 * g + 0.05 * g * g;
const ULT_LOCK = 15, ULT_MIN_FILL = 25, ULT_BURST = 14;
const BOSS_HP_FINAL_DIFF = (d) => d.bossHp || 1;

// Elite affixes: each elite gets one, and it changes how you should fight it.
export const AFFIXES = {
  volatile: { name: 'VOLATILE', color: '#ff7b1c', desc: 'Explodes shortly after death.' },
  swift: { name: 'SWIFT', color: '#22e4ff', desc: 'Much faster, a little frailer.' },
  warden: { name: 'WARDEN', color: '#3dfff2', desc: 'Raises a shield every few seconds.' },
  splinter: { name: 'SPLINTER', color: '#c08bff', desc: 'Bursts into a ring of bullets on death.' },
};
const AFFIX_IDS = Object.keys(AFFIXES);
const hasAffix = (e, a) => e.affix === a || e.affix2 === a;
const MUT_IDS = Object.keys(MUTATIONS);

export const OVERTIME_AT = 1200, OT_HP = 1.18, OT_DMG = 1.1;
// compact damage numbers once they get huge (12.3K, 4.5M, 2.1B)
const shortNum = (v) => v < 1e4 ? String(v) : v < 1e6 ? (v / 1e3).toFixed(v < 1e5 ? 1 : 0) + 'K' : v < 1e9 ? (v / 1e6).toFixed(v < 1e8 ? 1 : 0) + 'M' : v < 1e12 ? (v / 1e9).toFixed(v < 1e11 ? 1 : 0) + 'B' : (v / 1e12).toFixed(1) + 'T';
const COMBO_MILESTONES = { 25: ['KILLING SPREE', '#3dff9e'], 50: ['RAMPAGE', '#ffe23d'], 100: ['UNSTOPPABLE', '#ffae00'], 200: ['GODLIKE', '#ff2b55'], 400: ['NEON LEGEND', '#ff2bd6'], 800: ['BEYOND LEGEND', '#00f0ff'] };

// A pilot's persistent progress (Lab, mastery, paint). Co-op partners send theirs over the network,
// so every number that feeds the simulation comes from here, never straight from the local save.
export function localProfile(shipId) {
  const s = Save.data;
  return { lab: { ...s.lab }, labOC: { ...(s.labOC || {}) }, mastery: (s.mastery || {})[shipId] || 0, loadout: { ...((s.loadout || {})[shipId] || {}) }, paints: { ...(s.paints || {}) }, heatMax: s.heatMax || 0, fmast: { ...(s.fmast || {}) }, trail: s.trail || null, feat: featFlags(s) };
}
// the ship as this pilot flies it: mastery paint colour and (from mastery 5) the alternate ultimate
function shipFor(id, prof) {
  const base = shipById(id), lo = prof.loadout || {}, ml = masteryLevel(prof.mastery || 0);
  const skin = SKINS.find((k) => k.id === lo.skin && skinOk(k, ml, prof.paints || {}, prof.heatMax || 0));
  const alt = lo.ult === 'alt' && ml >= ALT_ULT_LEVEL ? ultById(ALT_ULT[base.id]) : null;
  return skin && skin.color || alt ? { ...base, color: skin && skin.color ? skin.color : base.color, ult: alt || base.ult } : base;
}
const NOIN = { mx: 0, my: 0, aim: 0, ax: 0, ay: 0, focus: false, dash: false, ult: false };
export const COOP_COLORS = ['#00f0ff', '#ff9a3d'];

export class Run {
  constructor(opts, hooks = {}) {
    this.opts = opts;
    this.hooks = hooks;
    this.mode = opts.mode;
    // Gauntlet: all arenas back to back, build carried over (gStage = current arena index)
    this.gStage = opts.mode === 'gauntlet' ? Math.max(0, Math.min(ARENAS.length - 1, opts.gStage | 0)) : 0;
    this.gTime = opts.mode === 'gauntlet' ? opts.gTime || 0 : 0;
    this.arena = opts.mode === 'gauntlet' ? ARENAS[this.gStage] : arenaById(opts.arena);
    // pilots: one locally, or two in co-op (opts.coop = { local, players: [{ ship, name, prof }] })
    this.pilots = opts.coop ? opts.coop.players : [{ ship: opts.ship, name: Save.data.name || 'PILOT', prof: localProfile(opts.ship) }];
    // daily and challenge runs must offer everyone the same upgrades, so every feature is on for them
    if (opts.daily || opts.challenge) this.pilots = this.pilots.map((p) => ({ ...p, prof: { ...p.prof, feat: null } }));
    this.local = opts.coop ? opts.coop.local : 0;
    this.multi = this.pilots.length > 1;
    this.diff = DIFFICULTIES[opts.difficulty] || DIFFICULTIES.normal;
    // Heat: chosen rule ranks (Nightmare only, never in the Daily)
    this.heatCfg = {};
    if (opts.difficulty === 'nightmare' && opts.mode !== 'daily' && opts.heatCfg) for (const r of HEAT_RULES) { const k = Math.max(0, Math.min(r.pts.length, opts.heatCfg[r.id] | 0)); if (k) this.heatCfg[r.id] = k; }
    this.heat = heatOf(this.heatCfg);
    this.mod = opts.mode === 'daily' ? opts.mod || null : null; // modifiers belong to the Daily Challenge only
    this.W = this.arena.w; this.H = this.arena.h;
    // Duels: two pilots in a compact arena, no enemies, no levelling
    this.duel = opts.mode === 'duel';
    if (this.duel) { this.W = DUEL_W; this.H = DUEL_H; }
    const seed = opts.seed !== undefined ? opts.seed : (Math.random() * 2 ** 32) >>> 0;
    this.seed = seed;
    this.offerRng = new RNG(seed ^ 0x9e3779b9);
    this.time = 0;
    this.realTime = 0;
    this.state = 'play';
    this.fx = { particles: new Particles(), texts: new Texts() };
    this.fx.particles.quality = Save.data.settings.particles;
    this.grid = new WarpGrid(this.W, this.H, 64);
    this.floor = null; // painted lazily on first render
    this.hash = new SpatialHash(80);
    this.enemies = []; this.bullets = []; this.enemyBullets = []; this.pickups = []; this.objs = []; this.crates = []; this.crateT = 14;
    this.beams = []; this.lightnings = []; this.lasers = []; this.warnZones = []; this.warnLines = [];
    this.bosses = []; this.boss = null;
    this.banners = [];
    this.maxEnemies = 420;
    this.shakeT = 0; this.hitstopT = 0; this.slowmo = 0; this.timestop = 0;
    this.flashC = null; this.flashA = 0; this.hurtA = 0;
    this.score = 0; this.kills = 0; this.combo = 0; this.comboT = 0; this.maxCombo = 0; this.maxComboMult = 1;
    this.coins = 0; this.eliteKills = 0; this.bossKills = 0; this.finalKilled = false;
    this.evolutions = 0; this.epics = 0; this.dashCount = 0; this.ultCount = 0; this.flawlessBoss = false; this.fastFinal = false;
    this.breakdown = { kills: 0, bosses: 0, victory: 0, time: 0, health: 0 };
    this.warning = 0; this.pendingBoss = null;
    this.levelQueue = 0;
    this.threat = 0; this.maxThreat = 0; this.thT = THREAT_WINDOW; this.thHits = 0; this.thTtk = 0; this.thN = 0;
    this.camX = this.W / 2; this.camY = this.H / 2;
    this.hpScale = 1;
    // each arena further along the campaign is a step tougher (Neon Grid is the baseline)
    this.arenaTier = this.mode === 'bossrush' ? 1 : 1 + Math.max(0, ARENAS.findIndex((a) => a.id === this.arena.id)) * 0.06;
    this.damageDealt = 0;
    this.dmgBySrc = {}; this.dmgBoss = {}; this.dmgTime = []; this.dmgSnapT = 0; this.src = 'other';
    this.surge = null; // { kind, t, max, name, color }
    this.discovered = new Set();
    // Overtime rules belong to the run, so a saved run keeps the rules it started under
    this.otAt = OVERTIME_AT; this.otHp = OT_HP;
    this.timeline = this.buildTimeline();
    this.hazards = new Hazards(this);
    this.director = new Director(this);
    this.players = this.pilots.map((c, i) => this.createPlayer(c, i));
    this.player = this.players[this.local];
    if (this.duel) this.setupDuel(opts);
    this.view = null;
    this.endless = { next: 120, idx: 0, ev: 180, evIdx: Math.floor(Math.random() * 4) };
    Audio.music(this.mode === 'bossrush' || this.duel ? 'boss' : this.arena.music);
    Audio.setIntensity(0);
    if (this.mode === 'bossrush') {
      this.levelQueue = 15;
      this.rushIdx = 0;
      this.rushOrder = ['overseer', 'hydra', 'crystal', 'singularity', 'architect'];
      this.rushGap = 2.5;
    }
    if (opts.resume) this.applySnapshot(opts.resume);
  }

  // ---------------- Duels ----------------
  applyLoadout(P, lo) {
    P.weapons = []; P.passives = [];
    this.sigWeapon = null; this.sigFusion = null;
    for (const id of lo.weapons) { const w = this.addWeapon(id); w.level = 5; w.evo = evolvesIn(lo, id); }
    P.passives = lo.passives.map((id) => ({ id, level: PASSIVES[id].max }));
    const fu = lo.fuse ? loadoutFusion(lo) : null;
    if (fu) {
      const a = P.weapons.find((w) => w.id === fu.a), bi = P.weapons.findIndex((w) => w.id === fu.b);
      const bw = P.weapons.splice(bi, 1)[0];
      a.fused = fu.b; a.fusion = fu.f; a.fname = FUSIONS[fu.f].name; a.evo = !!(a.evo || bw.evo);
    }
    P.loadout = lo;
    this.updateLb();
    this.recompute(true);
    P.hp = P.st.maxHp; P.dashCharges = P.st.dashMax;
  }
  setupDuel(opts) {
    this.duelWins = [0, 0]; this.round = 0; this.duelOver = 0; this.duelCount = 0;
    if (opts.duelAI) this.duelBot = new DuelBot(opts.duelAI);
    this.duelAI = opts.duelAI || null;
    // each pilot has a body the other pilot's weapons can hit (it follows the ship every tick)
    this.avatars = this.players.map((P) => ({
      id: EID++, avatar: true, owner: P.idx, type: 'avatar', def: { name: P.name, score: 0, xp: 0 }, x: P.x, y: P.y, vx: 0, vy: 0, kx: 0, ky: 0,
      r: P.r + 3, hp: 1, maxHp: 1, color: P.ship.color, heavy: true, hitT: {}, flash: 0, shield: 0, burn: 0, burnT: 0, burnAcc: 0, stun: 0, spawnT: 0, fade: 1, dmg: 0, xp: 0, score: 0, dead: false,
    }));
    // queries made while a pilot's weapons act never see that pilot's own body
    const q = this.hash.query.bind(this.hash);
    this.hash.query = (x, y, r, fn) => q(x, y, r, (e) => (e.avatar && e.owner === this.player.idx ? undefined : fn(e)));
    this.dmgTo = [0, 0];
    this.startRound();
  }
  startRound() {
    this.round++;
    this.bullets = []; this.objs = []; this.beams = []; this.lightnings = []; this.warnZones = [];
    this.enemies = this.avatars.slice();
    const keep = this.player;
    this.players.forEach((P, i) => {
      this.player = P;
      P.buffs = {}; this.recompute(true);
      P.x = this.W / 2 + (i ? 1 : -1) * this.W * 0.3; P.y = this.H / 2; P.vx = P.vy = 0; P.kickX = P.kickY = 0; P.trail = [];
      P.aim = i ? Math.PI : 0;
      P.hp = P.st.maxHp; P.ult = 0; P.ultLock = 0; P.ultBudget = 14; P.dashCharges = P.st.dashMax; P.invuln = 0; P.stunT = 0; P.slowT = 0; P.chill = 0;
      for (const w of P.weapons) { w.t = 0.4; w.st = 1.5; }
    });
    this.player = keep;
    for (const a of this.avatars) { a.burn = 0; a.burnT = 0; a.burnAcc = 0; a.dead = false; a.hitT = {}; }
    this.duelCount = 2.4;
    this.banners.push({ text: 'ROUND ' + this.round, sub: `${this.players[0].name} ${this.duelWins[0]} – ${this.duelWins[1]} ${this.players[1].name}`, color: '#ffffff', t: 0, life: 2.2 });
    Audio.play('warning');
  }
  updateDuel(dt) {
    if (this.duelCount > 0) { const before = Math.ceil(this.duelCount); this.duelCount -= dt; if (this.duelCount <= 0) { this.banners.push({ text: 'FIGHT', color: '#ff2b55', t: 0, life: 1, small: true }); Audio.play('levelup'); } else if (Math.ceil(this.duelCount) !== before) Audio.play('select'); }
    if (this.duelOver > 0) {
      this.duelOver -= dt;
      if (this.duelOver <= 0) {
        const w = this.duelWins.findIndex((n) => n >= DUEL_ROUNDS);
        if (w >= 0) { this.duelWinner = w; this.won = w === this.local; this.finish(); }
        else this.startRound();
      }
    }
  }
  // one pilot's weapons hit the other pilot
  duelHit(e, amt, crit, o, af) {
    const Q = this.players[e.owner], P = this.player;
    if (Q.invuln > 0 || this.duelCount > 0 || this.duelOver > 0 || (Q.buffs && Q.buffs.aegis > 0)) return 0;
    // armour shaves a share off each hit instead of a flat amount, since weapons hit pilots very differently
    amt *= (1 - Math.min(0.45, Math.max(0, Q.st.armor) * 0.03)) * (Q.st.dmgTaken || 1);
    Q.hp -= amt / DUEL_HP;
    Q.hurtT = 0.12;
    this.dmgTo[e.owner] += amt;
    P.dmgDealt = (P.dmgDealt || 0) + amt;
    (P.dmgBy || (P.dmgBy = {}))[this.src] = ((P.dmgBy || {})[this.src] || 0) + amt;
    if (P.idx === this.local) { this.damageDealt += amt; this.dmgBySrc[this.src] = (this.dmgBySrc[this.src] || 0) + amt; }
    e.flash = 0.08;
    if (o.burn) { e.burn = Math.max(e.burn, o.burn); e.burnT = 2.5; e.burnSrc = this.src; e.burnOwner = P; }
    if (af === 'freeze') Q.chill = 1;
    if (o.knock) { const k = Math.min(260, o.knock) * 0.6; let kx = o.kx, ky = o.ky; if (kx === undefined) { const a = angleTo(P.x, P.y, Q.x, Q.y); kx = Math.cos(a); ky = Math.sin(a); } Q.kickX += kx * k; Q.kickY += ky * k; }
    if (Save.data.settings.dmgNumbers && !o.noText) { const v = Math.round(amt); if (v >= 1) this.fx.texts.add(Q.x, Q.y - 22, crit ? v + '!' : String(v), crit ? '#ffe23d' : (o.color || '#ffffff'), crit ? 16 : 12, crit ? 0.7 : 0.5); }
    // dealing damage charges your ultimate: about two thirds of a full hull fills it
    if (this.src !== 'ult') this.gainUlt(amt / (Q.st.maxHp * DUEL_HP) * 150 * P.st.ultRate);
    if (Q.idx === this.local) { this.hurtA = Math.min(0.5, this.hurtA + 0.05); }
    Audio.play(crit ? 'crit' : 'hit', 1 + Math.random() * 0.3);
    if (Q.hp <= 0 && !(this.duelOver > 0)) this.endRound(P.idx);
    return amt;
  }
  endRound(w) {
    const L = this.players[1 - w];
    L.hp = 0;
    this.duelWins[w]++;
    this.duelOver = 2.6;
    this.bullets = []; this.objs = [];
    this.fx.particles.burst(L.x, L.y, L.ship.color, 90, 700, 1.2, 5);
    this.fx.particles.ring(L.x, L.y, '#ffffff', 420, 0.8, 18);
    this.grid.impulse(L.x, L.y, 2200, 700);
    this.shake(0.7); this.flash('#ffffff', 0.5);
    Audio.play('bossdie');
    const last = this.duelWins[w] >= DUEL_ROUNDS;
    this.banners.push({ text: last ? this.players[w].name + ' WINS' : 'ROUND TO ' + this.players[w].name, sub: `${this.duelWins[0]} – ${this.duelWins[1]}`, color: this.players[w].ship.color, t: 0, life: 2.4 });
  }
  duelSummary() {
    const P = this.players[this.local];
    return {
      mode: 'duel', duel: true, won: !!this.won, reason: this.reason || (this.won ? 'victory' : 'destroyed'), time: this.time, ship: P.ship.id, arena: this.arena.id, difficulty: 'normal',
      ai: this.duelAI, online: !!this.net, wins: [...(this.duelWins || [0, 0])], winner: this.duelWinner ?? null, local: this.local, rounds: this.round,
      players: this.players.map((Q) => ({ name: Q.name, ship: Q.ship.id, color: Q.ship.color, damage: Math.round(Q.dmgDealt || 0), dmgBy: { ...(Q.dmgBy || {}) }, loadout: Q.loadout, weapons: Q.weapons.map((w) => ({ id: w.id, evo: w.evo, fusion: w.fusion, fused: w.fused })) })),
      dmgBySrc: this.dmgBySrc, damage: Math.round(this.damageDealt), kills: 0, score: 0, shards: 0,
    };
  }

  // ---------------- Suspend / resume (Endless) ----------------
  snapshot() {
    const P = this.player;
    const o = this.opts;
    return {
      v: 1, at: Date.now(),
      gStage: this.gStage, gTime: this.gTime,
      opts: { ...JSON.parse(JSON.stringify({ ...o, resume: undefined })), mode: o.mode, arena: this.arena.id, gStage: this.gStage, gTime: this.gTime, ship: o.ship, difficulty: o.difficulty, heatCfg: { ...this.heatCfg }, seed: this.seed },
      ship: this.player.ship.id, timeline: this.timeline.map((e) => ({ ...e })), finalKilled: !!this.finalKilled,
      rushIdx: this.rushIdx, rushGap: this.rushGap, stageT: this.stageT, otAt: this.otAt, otHp: this.otHp,
      time: this.time, realTime: this.realTime, score: this.score, kills: this.kills, maxCombo: this.maxCombo, maxComboMult: this.maxComboMult,
      coins: this.coins, eliteKills: this.eliteKills, bossKills: this.bossKills, evolutions: this.evolutions, epics: this.epics,
      dashCount: this.dashCount, ultCount: this.ultCount, fusions: this.fusions || 0, ascensions: this.ascensions || 0, rerolls: this.rerolls, threat: this.threat, maxThreat: this.maxThreat,
      mut: { ...(this.mut || {}) }, mutCount: this.mutCount || 0, apexTotal: this.apexTotal || 0,
      levelQueue: this.levelQueue + (this.state === 'levelup' ? 1 : 0),
      relicQueue: (this.relicQueue || 0) + (this.state === 'relic' ? 1 : 0),
      breakdown: { ...this.breakdown }, damageDealt: this.damageDealt, dmgBySrc: { ...this.dmgBySrc }, dmgBoss: { ...this.dmgBoss }, dmgTime: this.dmgTime.slice(-90),
      endless: { ...this.endless },
      bosses: this.bosses.filter((b) => b.hp > 0).map((b) => ({ id: b.bossId, final: b.final, f: b.hp / b.maxHp })),
      pendingBoss: this.pendingBoss ? { ...this.pendingBoss } : null,
      world: this.worldSnapshot(),
      sig: this.sigWeapon,
      player: {
        hp: P.hp, level: P.level, xp: P.xp, xpNext: P.xpNext, ult: P.ult, revives: P.revives,
        weapons: P.weapons.map((w) => ({ id: w.id, level: w.level, evo: !!w.evo, fused: w.fused || null, fusion: w.fusion || null, lb: w.lb || 0, affix: w.affix || null, asc: w.asc || null })),
        passives: P.passives.map((p) => ({ id: p.id, level: p.level })), mods: { ...P.mods }, relics: [...P.relics], apex: { ...P.apex },
      },
    };
  }
  // everything on the field: enemies, bosses (full AI state), pickups, bullets, lasers, hazards, spawner timers
  worldSnapshot() {
    try {
      const enemies = this.enemies.filter((e) => !e.dead && e.hp > 0 && !e.avatar).map((e) => {
        const o = plainOf(e, e);
        if (!e.boss && e.def !== ENEMIES[e.type]) o.def = plainOf(e.def, null);
        if (e.boss) o.parts = (e.parts || []).map((p) => ({ x: p.x, y: p.y }));
        return o;
      });
      const hz = this.hazards;
      return {
        enemies, pickups: saveList(this.pickups, 600), enemyBullets: saveList(this.enemyBullets, 700), lasers: saveList(this.lasers, 40),
        crates: saveList(this.crates, 20), crateT: this.crateT,
        hazards: { t: hz.t, next: hz.next, chaosN: hz.chaosN, frost: plainOf(hz.frost, null), holes: plainOf(hz.holes, null), walls: plainOf(hz.walls, null) },
        director: { acc: this.director.acc, eventT: this.director.eventT, eliteT: this.director.eliteT },
        px: this.player.x, py: this.player.y,
      };
    } catch (err) { console.warn('world snapshot failed', err); return null; }
  }
  applyWorld(w) {
    const byId = new Map();
    let maxId = 0;
    const music = [];
    for (const d of w.enemies || []) {
      maxId = Math.max(maxId, d.id || 0);
      if (d.boss) {
        if (!BOSSES[d.bossId] || !BOSS_AI[d.bossId]) continue;
        const nb = this.spawnBoss(d.bossId, d.final, { quiet: true });
        const parts = d.parts; delete d.parts;
        Object.assign(nb, d);
        if (nb.parts && parts) nb.parts.forEach((p, i) => { if (parts[i]) { p.x = parts[i].x; p.y = parts[i].y; } });
        nb.def.score = nb.score;
        byId.set(nb.id, nb);
        if (nb.final) music.push(nb.bossId);
      } else {
        const def = d.def || ENEMIES[d.type];
        if (!def) continue;
        const e = { ...d, def, hitT: {} };
        this.enemies.push(e);
        byId.set(e.id, e);
      }
    }
    if (EID <= maxId) EID = maxId + 1;
    for (const e of this.enemies) for (const k in e) if (!SKIP_KEYS.has(k)) e[k] = relink(e[k], byId);
    this.pickups = (w.pickups || []).map((g) => relink(g, byId));
    this.enemyBullets = (w.enemyBullets || []).map((b) => relink(b, byId));
    this.lasers = (w.lasers || []).map((l) => relink(l, byId)).filter((l) => !('owner' in l) || l.owner);
    this.crates = w.crates || [];
    if (w.crateT !== undefined) this.crateT = w.crateT;
    const hz = w.hazards;
    if (hz) for (const k of ['t', 'next', 'chaosN', 'frost', 'holes', 'walls']) if (hz[k] !== undefined) this.hazards[k] = hz[k];
    if (w.director) Object.assign(this.director, w.director);
    if (w.px !== undefined) { this.player.x = w.px; this.player.y = w.py; }
    this.boss = this.bosses[this.bosses.length - 1] || null;
    if (music.length) Audio.music(music.some((id) => id === 'omega' || id === 'architect') ? 'omega' : 'boss');
  }
  applySnapshot(s) {
    const P = this.player;
    for (const k of ['time', 'realTime', 'score', 'kills', 'maxCombo', 'maxComboMult', 'coins', 'eliteKills', 'bossKills', 'evolutions', 'epics', 'dashCount', 'ultCount', 'fusions', 'ascensions', 'rerolls', 'levelQueue', 'damageDealt', 'threat', 'maxThreat', 'mutCount', 'apexTotal']) if (s[k] !== undefined) this[k] = s[k];
    this.mut = { ...(s.mut || {}) };
    if (s.breakdown) this.breakdown = { ...this.breakdown, ...s.breakdown };
    this.dmgBySrc = s.dmgBySrc || {}; this.dmgBoss = s.dmgBoss || {}; this.dmgTime = s.dmgTime || [];
    this.dmgSnapT = this.time;
    if (s.endless) this.endless = { ...s.endless };
    // runs saved before Overtime moved to 20:00 keep the old rules (30:00, +16% a minute)
    if (s.otAt) { this.otAt = s.otAt; this.otHp = s.otHp; } else { this.otAt = 1800; this.otHp = 1.16; }
    // boss schedule: keep only what has not happened yet (older saves had no timeline)
    this.timeline = s.timeline ? s.timeline.map((e) => ({ ...e })) : this.timeline.filter((e) => e.t > this.time);
    if (s.finalKilled) this.finalKilled = true;
    if (s.stageT !== undefined) this.stageT = s.stageT;
    if (this.mode === 'bossrush' && s.rushIdx !== undefined) { this.rushIdx = s.rushIdx; this.rushGap = (s.bosses || []).length || s.pendingBoss ? 1e9 : Math.min(s.rushGap ?? 2.5, 3); }
    if (s.sig) this.sigWeapon = s.sig;
    const sp = s.player;
    P.weapons = sp.weapons.map((w) => {
      const x = { id: w.id, level: w.level, t: 0.5, evo: w.evo, lb: w.lb || 0 };
      if (w.affix) x.affix = w.affix;
      if (w.fusion && FUSIONS[w.fusion]) { x.fused = w.fused; x.fusion = w.fusion; x.fname = FUSIONS[w.fusion].name; if (w.id === this.sigWeapon || w.fused === this.sigWeapon) this.sigFusion = w.fusion; }
      if (w.asc && ASCENDED[w.asc] && x.fusion) { x.asc = w.asc; x.absorbed = ASCENDED[w.asc].third; }
      return x;
    });
    P.passives = sp.passives.map((p) => ({ ...p }));
    P.mods = { ...sp.mods };
    P.relics = [...sp.relics];
    P.apex = { ...(sp.apex || {}) };
    this.updateLb();
    P.level = sp.level; P.xp = sp.xp; P.xpNext = sp.xpNext; P.ult = sp.ult; P.revives = sp.revives;
    this.recompute();
    P.hp = Math.min(P.st.maxHp, Math.max(1, sp.hp));
    P.dashCharges = P.st.dashMax;
    P.invuln = 3;
    let world = false;
    if (s.world) { try { this.applyWorld(s.world); world = true; } catch (err) { console.warn('world restore failed', err); this.enemies = []; this.bosses = []; this.boss = null; } }
    if (!world) for (const b of s.bosses || []) {
      this.spawnBoss(b.id, b.final);
      const nb = this.bosses[this.bosses.length - 1];
      if (nb) nb.hp = Math.max(1, nb.maxHp * b.f);
    }
    if (s.pendingBoss) this.startBossWarning(s.pendingBoss.id, s.pendingBoss.final);
    if (s.relicQueue) { this.relicQueue = s.relicQueue; this.relicT = 1.2; }
    this.resumed = true;
    this.banners.push({ text: 'RUN RESUMED', sub: `${({ main: 'MAIN RUN', endless: 'ENDLESS', bossrush: 'BOSS RUSH', daily: 'DAILY CHALLENGE', gauntlet: 'GAUNTLET' })[this.mode] || 'RUN'} · ${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, '0')}`, color: '#3df2ff', t: 0, life: 2.4 });
  }

  buildTimeline() {
    if (this.mode === 'main' || this.mode === 'daily' || this.mode === 'gauntlet') {
      return [
        { t: 90, boss: this.arena.minis[0] },
        { t: 180, boss: this.arena.minis[1] },
        { t: 240, boss: this.arena.boss, final: true },
      ];
    }
    return [];
  }

  // ---------------- Player ----------------
  // per-pilot state lives on the player; these read whichever player is acting right now
  get ship() { return this.player.ship; }
  get sigWeapon() { return this.player.sig; }
  set sigWeapon(v) { this.player.sig = v; }
  get sigFusion() { return this.player.sigF; }
  set sigFusion(v) { this.player.sigF = v; }
  get lbMul() { return this.player.lbMul; }
  set lbMul(v) { this.player.lbMul = v; }
  get rerolls() { return this.player.rerolls; }
  set rerolls(v) { this.player.rerolls = v; }
  alive() { return this.players.filter((p) => !p.down); }
  nearestPlayer(x, y) {
    if (!this.multi) return this.player;
    let best = null, bd = Infinity;
    for (const p of this.players) { if (p.down) continue; const d = dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = p; } }
    return best || this.players[0];
  }
  // run fn once per player with that player as the acting one
  eachPlayer(fn, aliveOnly = true) {
    const keep = this.player;
    for (const p of this.players) { if (aliveOnly && p.down) continue; this.player = p; fn(p); }
    this.player = keep;
  }
  // call a UI hook as the local pilot (the screens read run.player)
  hook(name, ...args) {
    const keep = this.player, rnd = Math.random;
    this.player = this.players[this.local];
    Math.random = NATIVE_RANDOM; // screens may roll dice; keep them off the shared sim stream
    try { this.hooks[name] && this.hooks[name](...args); } catch (e) { console.error(e); } finally { this.player = keep; Math.random = rnd; }
  }
  // fingerprint of the shared simulation, compared between co-op machines
  stateHash() {
    let h = 0;
    const mix = (v) => { h = (Math.imul(h ^ Math.round(v * 100), 0x01000193) + 0x9e37) | 0; };
    mix(this.time); mix(this.score); mix(this.kills); mix(this.enemies.length); mix(this.bullets.length); mix(this.enemyBullets.length); mix(this.pickups.length);
    for (const P of this.players) { mix(P.x); mix(P.y); mix(P.hp); mix(P.xp); mix(P.level); mix(P.weapons.length); mix(P.down ? 1 : 0); }
    for (const e of this.enemies) { mix(e.x); mix(e.y); mix(e.hp); }
    return (h >>> 0).toString(36) + '.' + this.state;
  }
  createPlayer(cfg, idx) {
    // duels are even: no Lab upgrades or fusion mastery, only cosmetics carry over
    if (this.duel) { const lo = cleanLoadout(cfg.duel); cfg = { ...cfg, ship: lo.ship, duel: lo, prof: { ...cfg.prof, lab: {}, labOC: {}, fmast: {}, feat: null } }; }
    const s = shipFor(cfg.ship, cfg.prof);
    const off = this.multi ? (idx ? 45 : -45) : 0;
    const P = {
      idx, name: String(cfg.name || 'PILOT').slice(0, 16), prof: cfg.prof, sig: null, sigF: null, lbMul: {}, input: NOIN, down: false, reviveT: 0,
      x: this.W / 2 + off, y: this.H / 2, vx: 0, vy: 0, r: 13, ship: s, aim: 0, mx: this.W / 2 + 100, my: this.H / 2,
      weapons: [], passives: [], mods: {}, level: 1, xp: 0, xpNext: 0, ult: 0, invuln: 1.0, dashing: 0, dashVx: 0, dashVy: 0,
      dashT: 0, fireMult: 1, buffs: {}, ex: 0, ey: 0, kickX: 0, kickY: 0, trail: [], hurtT: 0, focus: false,
      relics: [], apex: {}, revives: (cfg.prof.lab || {}).revive ? 1 : 0, hp: 1, st: {}, tilt: 0,
    };
    // engine trail from a mastered fusion (cosmetic)
    { const tr = cfg.prof && cfg.prof.trail; P.trailC = tr && FUSIONS[tr] && (cfg.prof.fmast || {})[tr] ? FUSIONS[tr].color : null; }
    P.rerolls = this.hx('fate') ? 0 : ((cfg.prof.lab || {}).reroll || 0) + 1;
    // weapon recoil is only a visual jolt of the ship sprite: firing never pushes you around
    P.kick = (amt) => { P.recoil = Math.min(1, (P.recoil || 0) + amt / 140); };
    P.buff = (id, dur) => { P.buffs[id] = dur; this.recompute(); };
    this.player = P;
    this.recompute(true);
    P.hp = P.st.maxHp;
    P.dashCharges = P.st.dashMax;
    P.xpNext = this.xpFor(1);
    let wid = s.weapon;
    if (wid === 'random') wid = WEAPON_IDS[Math.floor(this.offerRng.next() * WEAPON_IDS.length)];
    this.addWeapon(wid);
    this.sigWeapon = wid; // the ship's own weapon hits harder for the whole run
    if (this.duel) this.applyLoadout(P, cfg.duel);
    return P;
  }
  gainUlt(amt) {
    const P = this.player;
    if (P.ultLock > 0 || P.ult >= 100) return;
    const g = Math.min(amt, P.ultBudget ?? ULT_BURST);
    P.ultBudget = (P.ultBudget ?? ULT_BURST) - g;
    P.ult = Math.min(100, P.ult + g);
  }
  // past level 50 each level costs 4.5% more on top, so a finished build still levels up, just less often
  xpFor(L) { return Math.round((6 + L * 5 + L * L * 0.75) * (L > 50 ? Math.pow(1.045, L - 50) : 1)); }
  hx(id) { return (this.heatCfg && this.heatCfg[id]) || 0; }
  mutRank(id) { return (this.mut && this.mut[id]) || 0; }
  // Endless and Gauntlet enemies get a little tougher for every Apex rank taken, so they keep pace (about half of what you gain)
  get apexPressure() { return this.mode === 'endless' || this.mode === 'gauntlet' ? 1 + 0.006 * (this.apexTotal || 0) / this.players.length : 1; }
  // Endless and Gauntlet: enemies keep evolving. New mutations first, then existing ones rank up.
  addMutation() {
    this.mut = this.mut || {};
    const fresh = MUT_IDS.filter((id) => !this.mut[id]);
    const pool = fresh.length ? fresh : MUT_IDS;
    const id = pool[Math.floor(this.offerRng.next() * pool.length)];
    this.mut[id] = (this.mut[id] || 0) + 1;
    this.mutCount = (this.mutCount || 0) + 1;
    const M = MUTATIONS[id], rk = this.mut[id];
    this.banners.push({ text: 'MUTATION · ' + M.name + (rk > 1 ? ' · RANK ' + rk : ''), sub: M.desc.toUpperCase(), color: M.color, t: 0, life: 3, small: true });
    this.flash(M.color, 0.25);
    Audio.play('warning');
  }
  updateMutations() {
    // Overtime: announced when it starts and every 5 minutes after
    if (this.overtime > 0) {
      const step = Math.floor(this.overtime / 5);
      if ((this.otShown ?? -1) < step) {
        this.otShown = step;
        const m = this.overtime;
        this.banners.push({ text: step ? 'OVERTIME · ' + (this.otAt / 60 + step * 5) + ':00' : 'OVERTIME', sub: step ? `ENEMY HEALTH ×${shortNum(Math.round(Math.pow(this.otHp, m)))} · ENEMY DAMAGE ×${Math.pow(OT_DMG, m).toFixed(1)}` : `ENEMIES GROW +${Math.round((this.otHp - 1) * 100)}% TOUGHER AND HIT +${Math.round((OT_DMG - 1) * 100)}% HARDER EVERY MINUTE`, color: '#ff2b55', t: 0, life: 3.2, warn: true });
        this.flash('#ff2b55', 0.25);
      }
    }
    // Endless: the first mutation at 7:00, then one every 90 seconds
    if (this.mode === 'endless') {
      const due = this.time >= 420 ? 1 + Math.floor((this.time - 420) / 90) : 0;
      while ((this.mutCount || 0) < due) this.addMutation();
    } else if (this.mode === 'gauntlet') {
      // Gauntlet: one at the start of each stage from stage 3, plus one 2:30 into each stage from stage 4
      const due = Math.max(0, this.gStage - 1) + Math.max(0, this.gStage - 3) + (this.gStage >= 3 && this.time >= 150 ? 1 : 0);
      while ((this.mutCount || 0) < due) this.addMutation();
    }
  }
  plv(id) { const p = this.player.passives.find((q) => q.id === id); return p ? p.level : 0; }
  recompute(initial = false) {
    const P = this.player, sh = this.ship.stats, L = (id) => labLevel(P.prof, id);
    const b = P.buffs;
    // element synergy: linked passives grow stronger with two or more weapons of the same element
    const ec = this.feat('synergy') ? elementCounts(P.weapons) : {}, pl = (id) => { const e = passiveElement(id); return this.plv(id) * (e ? synMul(ec[e] || 0) : 1); };
    P.syn = ec;
    const st = {};
    const glass = this.mod === 'glass';
    st.dmg = (sh.dmg || 1) * (1 + 0.1 * pl('power')) * (1 + 0.05 * L('dmg')) * (glass ? 2 : 1);
    st.fireRate = (sh.fireRate || 1) * (1 + 0.08 * pl('overclock')) * (b.overdrive > 0 ? 3 : 1) * (b.surge > 0 ? 1.4 : 1);
    st.cdr = (sh.cdr || 1) * (1 - 0.03 * pl('capacitor'));
    st.speed = sh.speed * (1 + 0.07 * pl('thrusters')) * (1 + 0.03 * L('speed')) * (this.mod === 'speed' ? 1.3 : 1) * (b.overdrive > 0 ? 1.5 : 1);
    st.maxHp = Math.round((sh.hp + 15 * pl('plating') + 10 * L('hp')) * (glass ? 0.5 : 1) * (1 - 0.15 * this.hx('fragile')));
    st.armor = (sh.armor || 0) + Math.round(pl('plating')) + L('armor');
    st.pickup = 115 * (sh.pickup || 1) * (1 + 0.3 * pl('magnet')) * (1 + 0.12 * L('pickup'));
    st.crit = 0.05 + (sh.crit || 0) + 0.05 * pl('lens');
    st.critDmg = 1.75 + 0.15 * pl('lens');
    st.area = (sh.area || 1) * (1 + 0.1 * pl('amp'));
    st.dashCd = 1.7 * (sh.dashCd || 1) * Math.max(0.4, 1 - 0.1 * pl('capacitor')) * (this.hx('sluggish') ? 1.3 : 1);
    st.dashMax = 1 + L('dash');
    st.ultRate = (1 + 0.15 * pl('capacitor')) * (1 + 0.1 * L('ult')) * (this.mod === 'overcharge' ? 2 : 1);
    st.regen = this.mod === 'vampire' ? 0 : 0.35 * pl('nanobots') + (this.diff.regen || 0);
    const M = (id) => P.mods[id] || 0;
    st.dmg *= (1 + 0.08 * M('m_dmg')) * (1 + 0.25 * M('m_glass')) * (1 - 0.06 * M('m_bulwark'));
    st.fireRate *= 1 + 0.07 * M('m_rate');
    st.maxHp = Math.max(20, Math.round((st.maxHp + 20 * M('m_hull') + 35 * M('m_bulwark')) * (1 - 0.15 * M('m_glass'))));
    st.armor += M('m_armor') + M('m_bulwark');
    st.area *= 1 + 0.07 * M('m_area');
    st.crit += 0.04 * M('m_crit'); st.critDmg += 0.1 * M('m_crit');
    st.speed *= 1 + 0.05 * M('m_speed'); st.dashCd *= 1 - 0.08 * M('m_speed');
    st.leech = 0.08 * M('m_leech');
    const R = (id) => (P.relics || []).includes(id);
    if (R('r_glass')) st.dmg *= 1.4;
    if (R('r_overclock')) { st.fireRate *= 1.3; st.speed *= 0.85; }
    if (R('r_blood')) { st.regen = 0; st.leech += 0.3; }
    if (R('r_spikes')) { st.armor += 2; st.speed *= 0.9; }
    if (R('r_phoenix')) st.maxHp = Math.round(st.maxHp * 0.8);
    if (R('r_battery')) { st.ultRate *= 1.4; st.dmg *= 0.9; }
    if (R('r_magnet')) { st.pickup *= 2.5; st.armor -= 1; }
    if (R('r_berserk')) st.maxHp = Math.round(st.maxHp * 0.85);
    if (R('r_phase')) { st.dashMax += 1; st.maxHp = Math.round(st.maxHp * 0.9); }
    if (R('r_reaper')) st.fireRate *= 0.9;
    if (R('r_titan')) { st.maxHp += 60; st.armor += 1; st.speed *= 0.88; st.area *= 0.9; }
    st.projSpeed = 1 + 0.12 * pl('velocity');
    st.duration = 1 + 0.1 * pl('velocity');
    st.extra = pl('splitter');
    st.pierce = pl('conductor');
    st.chain = 2 * pl('conductor');
    st.luck = (sh.luck || 0) + 0.1 * L('luck');
    st.xp = (1 + 0.06 * L('xp')) * ((P.relics || []).includes('r_magnet') ? 1.2 : 1) * (this.hx('starved') ? 0.85 : 1);
    st.burn = sh.burn || 1;
    st.ram = sh.ram || ((P.relics || []).includes('r_spikes') ? 1 : 0);
    st.dmgTaken = 1;
    for (const id in P.apex || {}) if (APEX[id] && P.apex[id] > 0) APEX[id].apply(st, P.apex[id]);
    // soft caps: past these, area and duration grow at a third of the rate and cooldowns stop shrinking,
    // so late builds keep growing without effects covering the whole arena
    const soft = (v, cap) => v > cap ? cap + (v - cap) / 3 : v;
    st.area = soft(st.area, 2.5); st.duration = soft(st.duration, 2.5); st.cdr = Math.max(0.35, st.cdr);
    // crit chance past 100% turns into crit damage
    if (st.crit > 1) { st.critDmg += (st.crit - 1) * 2; st.crit = 1; }
    st.maxHp = Math.round(st.maxHp);
    const oldMax = P.st.maxHp || st.maxHp;
    P.st = st;
    if (!initial && st.maxHp > oldMax) P.hp += st.maxHp - oldMax;
    P.hp = Math.min(P.hp, st.maxHp);
  }
  // Exact before/after numbers for a level-up card. Returns [[label, from, to], ...].
  previewOffer(o) {
    const P = this.player, out = [];
    const f = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString();
    if (o.type === 'weapon' || o.type === 'evo') {
      if (o.type === 'evo') return out;
      const W = WEAPONS[o.id], w = P.weapons.find((x) => x.id === o.id);
      const from = o.current ? 0 : w ? w.level : 0, to = o.current ? (w ? w.level : 1) : Math.min(5, from + (o.levels || 1));
      const sig = this.sigWeapon === o.id ? SIG_BONUS : 1, m = P.st.dmg * sig;
      const a = from ? W.stats(from) : null, b = W.stats(to);
      const LBL = { dmg: ['Damage', (v) => f(v * m)], dps: ['Damage/sec', (v) => f(v * m)], cd: ['Cooldown', (v) => f(v * P.st.cdr / P.st.fireRate, 2) + 's'], n: ['Count', (v) => f(v + (P.st.extra || 0))], chains: ['Chains', f], bolts: ['Bolts', f], pierce: ['Pierce', f], rad: ['Radius', (v) => f(v * P.st.area)], width: ['Width', (v) => f(v * P.st.area)], range: ['Range', (v) => f(v * P.st.area)], len: ['Length', f], dur: ['Duration', (v) => f(v, 1) + 's'], burn: ['Burn', (v) => f(v * m)], max: ['Max mines', f], pulses: ['Pulses', f], spd: ['Spin', (v) => f(v, 1)] };
      for (const k of Object.keys(b)) {
        if (!LBL[k]) continue;
        const [lab, fmt] = LBL[k], x = a ? fmt(a[k]) : null, y = fmt(b[k]);
        if (x !== y && !(o.current && y === '0')) out.push([lab, x, y]);
      }
      return o.current ? out : out.slice(0, 4);
    }
    if (o.type !== 'passive' && o.type !== 'mod' && o.type !== 'apex') return out;
    const saveSt = P.st, saveHp = P.hp, savePass = P.passives.map((p) => ({ ...p })), saveMods = { ...P.mods }, saveApex = { ...P.apex };
    if (o.type === 'passive') { const p = P.passives.find((x) => x.id === o.id); if (p) p.level = Math.min(5, p.level + (o.levels || 1)); else P.passives.push({ id: o.id, level: o.levels || 1 }); }
    else if (o.type === 'apex') P.apex[o.id] = (P.apex[o.id] || 0) + (o.levels || 1);
    else P.mods[o.id] = (P.mods[o.id] || 0) + 1;
    this.recompute(true);
    const nx = P.st;
    P.st = saveSt; P.hp = saveHp; P.passives = savePass; P.mods = saveMods; P.apex = saveApex;
    const rows = [['dmg', 'Damage', (v) => '×' + f(v, 2)], ['fireRate', 'Fire rate', (v) => '×' + f(v, 2)], ['maxHp', 'Max hull', f], ['armor', 'Armor', f], ['speed', 'Speed', f], ['pickup', 'Pickup range', f], ['crit', 'Crit chance', (v) => f(v * 100) + '%'], ['critDmg', 'Crit damage', (v) => '×' + f(v, 2)], ['area', 'Area', (v) => '×' + f(v, 2)], ['dashCd', 'Dash recharge', (v) => f(v, 2) + 's'], ['ultRate', 'Ult charge', (v) => '×' + f(v, 2)], ['regen', 'Regen', (v) => f(v, 2) + '/s'], ['cdr', 'Cooldowns', (v) => '×' + f(v, 2)], ['projSpeed', 'Projectile speed', (v) => '×' + f(v, 2)], ['duration', 'Duration', (v) => '×' + f(v, 2)], ['extra', 'Extra projectiles', (v) => '+' + f(v)], ['pierce', 'Pierce', (v) => '+' + f(v)], ['chain', 'Chains', (v) => '+' + f(v)], ['leech', 'HP per kill', (v) => f(v, 2)], ['dmgTaken', 'Damage taken', (v) => Math.round(v * 100) + '%']];
    for (const [k, lab, fmt] of rows) { const x = fmt(saveSt[k] || 0), y = fmt(nx[k] || 0); if (x !== y) out.push([lab, x, y]); }
    return out.slice(0, 4);
  }
  addWeapon(id) {
    const P = this.player;
    const w = { id, level: 1, t: 0.2, evo: false };
    P.weapons.push(w);
    this.discover('weapons', id);
    return w;
  }
  discover(kind, id) {
    const c = Save.data.codex[kind];
    if (c && !c[id]) { c[id] = true; this.discovered.add(kind + ':' + id); }
  }

  // ---------------- Spawning ----------------
  // Endless Overtime: from 20:00 enemies grow tougher and hit harder every minute, compounding, so even a
  // finished build eventually meets something it cannot outlast
  get overtime() { return this.mode === 'endless' && !this.duel ? Math.max(0, this.time - this.otAt) / 60 : 0; }
  get otMul() { return Math.pow(this.otHp, this.overtime); }
  get hpScaleNow() {
    const t = this.time;
    // later arenas and harder difficulties ramp enemy toughness faster over time
    const ramp = (this.diff.ramp || 1) * this.arenaTier - 1, late = Math.max(0, t - 90) / 60;
    let m = (1 + t / 60 * 0.55 + Math.pow(t / 60, 2) * 0.16 + ramp * 0.35 * late * late) * this.diff.hp;
    if (this.mode === 'endless' && t > 300) m *= 1 + Math.pow((t - 300) / 120, 1.5) * 0.5;
    m *= 1 + 0.2 * this.hx('hp');
    if (this.mode === 'gauntlet') m *= gHp(this.gStage);
    m *= 1 + 0.2 * this.threat;
    if (this.multi) m *= 1.5;
    m *= (1 + 0.3 * this.mutRank('hardened')) * (1 + 0.2 * this.mutRank('colossal'));
    m *= this.apexPressure;
    if (this.mod === 'swarm') m *= 0.7;
    if (this.mod === 'giants') m *= 1.6;
    if (this.overtime) m *= Math.pow(this.otHp, this.overtime);
    return m;
  }
  spawnPoint() {
    const al = this.alive();
    const P = this.multi && al.length ? al[Math.floor(Math.random() * al.length)] : this.player;
    const v = this.multi ? null : this.view;
    const R = v ? Math.hypot(v.x1 - v.x0, v.y1 - v.y0) / 2 + 30 : 900;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const d = R + Math.random() * 160;
      const x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
      if (x > 30 && y > 30 && x < this.W - 30 && y < this.H - 30) return { x, y };
    }
    for (let i = 0; i < 10; i++) {
      const x = rand(40, this.W - 40), y = rand(40, this.H - 40);
      if (dist2(x, y, P.x, P.y) > 500 * 500) return { x, y };
    }
    return { x: rand(40, this.W - 40), y: rand(40, this.H - 40) };
  }
  spawnEnemy(type, x, y, o = {}) {
    const def = o.def || ENEMIES[type];
    if (!def) return null;
    const elite = !!o.elite;
    const giants = this.mod === 'giants';
    const sz = (elite ? 1.5 : 1) * (giants ? 1.45 : 1) * (o.scale || 1) * (1 + 0.12 * Math.min(4, this.mutRank('colossal')));
    const hp = def.hp * this.hpScale * (elite ? 6 : 1) * (o.hpMult || 1) * (this.hasRelic('r_idol') ? 1.15 : 1);
    const e = {
      id: EID++, type, def, x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: def.r * sz, hp, maxHp: hp,
      speed: def.speed * (1 + Math.min(this.time, 400) / 900) * (1 + 0.1 * Math.min(6, this.mutRank('frenzied'))) * (this.mod === 'speed' ? 1.3 : 1) * (elite ? 0.9 : 1) * (this.hx('swift') ? 1.12 : 1) * rand(0.92, 1.08),
      dmg: def.dmg * (elite ? 1.5 : 1), color: def.color, shape: def.shape, angle: Math.random() * TAU, flash: 0,
      elite, shield: 0, burn: 0, burnT: 0, burnAcc: 0, stun: 0, hitT: {}, spawnT: o.extra && o.extra.noSpawnAnim ? 0 : 0.45,
      seed: Math.random(), fade: 1, xp: def.xp * (elite ? 8 : 1) * (giants ? 1.5 : 1), score: def.score * (elite ? 10 : 1),
      dead: false, gen: o.gen || 0, child: !!o.child,
    };
    if (o.extra) Object.assign(e, o.extra);
    if (elite) {
      e.affix = o.affix || pick(AFFIX_IDS);
      // Champions mutation: every elite carries a second affix
      if (this.mutRank('champions')) e.affix2 = pick(AFFIX_IDS.filter((a) => a !== e.affix));
      if (hasAffix(e, 'swift')) { e.speed *= 1.6; e.hp = e.maxHp = e.hp * 0.7; }
      if (hasAffix(e, 'warden')) e.wardT = 1.5;
    }
    if (this.mutCount && !e.child) {
      const sr = this.mutRank('shielded');
      if (sr) e.shield = e.maxHp * 0.2 * sr;
      const gr = this.mutRank('gunners');
      if (gr && type !== 'shard' && Math.random() < Math.min(0.5, 0.08 * gr)) { e.gunner = true; e.gunT = rand(1.5, 3.5); }
    }
    // arena faction trait on a share of ordinary enemies
    const fac = !elite && !e.child && !o.child && type !== 'shard' && !this.duel ? ARENA_FACTION[this.arena.id] : null;
    if (fac && Math.random() < Math.min(0.45, 0.15 + this.time / 600)) {
      e.fac = fac === 'all' ? pick(Object.keys(FACTION_TRAITS)) : fac;
      if (e.fac === 'phase') e.ck = rand(1.5, 4);
      if (e.fac === 'merge') { e.merges = 0; e.mt = rand(0.2, 0.6); }
    }
    initEnemy(e);
    if (type === 'shard') e.t = rand(0.8, 1.6);
    this.enemies.push(e);
    this.discover('enemies', type);
    return e;
  }
  spawnBoss(id, final, opt = {}) {
    const def = BOSSES[id];
    const ai = BOSS_AI[id];
    const P = this.player;
    let x, y;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * TAU;
      x = clamp(P.x + Math.cos(a) * 480, 120, this.W - 120); y = clamp(P.y + Math.sin(a) * 480, 120, this.H - 120);
      if (dist2(x, y, P.x, P.y) > 380 * 380) break;
    }
    // mini-bosses keep a gentler difficulty multiplier; the final boss gets the full one
    let hp = def.hp * (def.final ? BOSS_HP_FINAL_DIFF(this.diff) : 1 + (BOSS_HP_FINAL_DIFF(this.diff) - 1) * 0.5);
    if (!def.final && this.mode !== 'bossrush') hp *= (0.75 + this.time / 220);
    if (this.mode === 'endless') hp *= (1 + this.endless.idx * 0.45) * Math.pow(this.otHp, this.overtime);
    hp *= 1 + 0.25 * this.hx('tyrant');
    if (this.mode === 'bossrush') hp *= 0.3 + this.rushIdx * 0.2;
    if (this.mod === 'glass') hp *= 1.3;
    if (this.mode === 'gauntlet') hp *= gHp(this.gStage);
    hp *= 1 + 0.12 * this.threat;
    if (this.multi) hp *= 1.6;
    hp *= (1 + 0.3 * this.mutRank('hardened')) * this.apexPressure;
    const vt = this.variantTier();
    if (vt) hp *= vt >= 2 ? 1.35 : 1.15;
    const b = {
      id: EID++, type: 'boss', bossId: id, def: { ...def, score: final ? 25000 : 5000, xp: final ? 0 : 60 }, boss: true, final: !!final,
      x, y, vx: 0, vy: 0, kx: 0, ky: 0, r: ai.r, hp, maxHp: hp, color: def.color, heavy: true, hitT: {}, flash: 0, shield: 0,
      burn: 0, burnT: 0, burnAcc: 0, stun: 0, spawnT: 1.0, fade: 1, dmg: final ? 22 : 18, angle: 0, gap: 1.2, cur: null, ct: 0, mem: {},
      xp: final ? 0 : 60, score: final ? 25000 : 5000, nm: this.diff.id === 'nightmare', p2: false, startT: this.time, hurtDuring: false, dead: false,
    };
    ai.init(this, b);
    if (vt) { applyVariant(this, b, vt); b.score = Math.round(b.score * (vt >= 2 ? 2 : 1.5)); b.def.score = b.score; }
    this.enemies.push(b);
    this.bosses.push(b);
    this.boss = b;
    this.discover('bosses', id);
    if (opt.quiet) return b;
    this.banners.push({ text: (vt ? VARIANT_NAMES[vt] + ' ' : '') + def.name, sub: vt ? (vt >= 2 ? 'APEX VARIANT · STOLEN ATTACKS · BULLET AURA · OVERDRIVE AT 30%' : 'ASCENDANT VARIANT · A STOLEN ATTACK · BULLET AURA · OVERDRIVE AT 30%') : final ? def.title : def.desc, color: def.color, color2: def.color2, t: 0, life: 3.2, intro: true, bossId: id, tag: final ? (id === 'omega' ? 'TRUE FINAL BOSS' : 'FINAL BOSS') : this.mode === 'bossrush' ? 'BOSS ' + ((this.rushIdx || 0) + 1) : 'MINI-BOSS' });
    this.grid.impulse(x, y, 1600, 600);
    this.shake(0.5);
    if (final) Audio.music(id === 'omega' || id === 'architect' ? 'omega' : 'boss');
    return b;
  }
  // boss variants: tier 1 (Ascendant) and tier 2 (Apex) from Threat, Heat, Gauntlet depth, Endless bosses and mutations
  variantTier() {
    if (this.duel) return 0;
    const lvl = Math.max(this.threat || 0, this.heat || 0, this.mode === 'gauntlet' ? (this.gStage - 1) * 3 : 0, this.mode === 'endless' ? this.endless.idx * 1.5 : 0) + (this.mutCount || 0);
    return lvl >= 12 ? 2 : lvl >= 6 ? 1 : 0;
  }
  startBossWarning(id, final) {
    this.warning = 2.6;
    this.pendingBoss = { id, final };
    prewarmBoss(id, BOSSES[id].color);
    this.banners.push({ text: 'WARNING', sub: final ? 'MASSIVE ENERGY SIGNATURE DETECTED' : 'HOSTILE COMMANDER INBOUND', color: '#ff2b55', t: 0, life: 2.6, warn: true });
    Audio.play('warning');
  }
  bossPhase(b, text) {
    b.musicPhase = (b.musicPhase || 0) + 1;
    if (b.final || this.mode === 'bossrush') Audio.setBossPhase(Math.min(3, b.musicPhase));
    this.banners.push({ text, sub: BOSSES[b.bossId].name, color: b.color, t: 0, life: 2 });
    b.invulnT = 1.2;
    this.clearBullets(b.x, b.y, 2000);
    this.grid.impulse(b.x, b.y, 2000, 800);
    this.shake(0.6);
    this.fx.particles.ring(b.x, b.y, b.color, 400, 0.6, 20);
    Audio.play('explode', 2);
    this.hitstopT = 0.15;
  }

  // ---------------- Combat API ----------------
  addBullet(o) {
    const st = this.player.st;
    const sp = o.speed * st.projSpeed;
    const b = {
      x: o.x, y: o.y, vx: Math.cos(o.a) * sp + (o.inheritVx || 0), vy: Math.sin(o.a) * sp + (o.inheritVy || 0), r: o.r, dmg: o.dmg,
      pierce: o.pierce || 0, life: (o.life || 1) * st.duration, max: (o.life || 1) * st.duration, color: o.color, shape: o.shape || 'dot',
      size: o.size || 5, hit: null, drag: o.drag || 1, homing: o.homing || 0, accel: o.accel || 0, maxSpeed: o.maxSpeed || 0,
      explode: o.explode || null, onEnd: o.onEnd || null, onHit: o.onHit || null, grow: o.grow || 0, r0: o.r, burn: o.burn || 0, plasma: o.plasma,
      trail: o.trail, delay: o.delay || 0, target: null, dead: false, a: o.a, src: o.src || this.src, owner: this.player,
    };
    this.bullets.push(b);
    return b;
  }
  enemyShot(x, y, a, speed, o = {}) {
    const sp = speed * this.diff.bullet * (this.mod === 'bullethell' ? 0.8 : 1) * (this.mod === 'speed' ? 1.2 : 1) * (1 + 0.15 * this.hx('bullets'));
    const b = { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: o.r || 7, dmg: o.dmg || 12, color: o.color || '#ff3d5a', life: o.life || 6, shape: o.shape || 'orb', len: o.len || 0, homing: o.homing || 0, orbit: o.orbit || null, dead: false, a };
    this.enemyBullets.push(b);
    return b;
  }
  addLaser(o) {
    const l = { t: 0, a: 0, rot: 0, len: 1000, w: 20, warn: 1, dur: 2, dmg: 20, color: '#fff', ...o, dead: false };
    this.lasers.push(l);
    return l;
  }
  addWarnZone(x, y, r, delay, dmg, color, hurtEnemies = 0) { this.warnZones.push({ x, y, r, delay, t: 0, dmg, color, hurtEnemies }); }
  startSurge(kind) {
    const defs = {
      gold: { name: 'GOLD RUSH', sub: 'ENEMIES DROP SHARDS', color: '#ffd23b', dur: 12 },
      xp: { name: 'XP SURGE', sub: 'DOUBLE XP', color: '#3dc8ff', dur: 14 },
      power: { name: 'POWER SURGE', sub: '+40% FIRE RATE', color: '#ff2bd6', dur: 12 },
      meteor: { name: 'METEOR SHOWER', sub: 'METEORS HIT EVERYTHING. DODGE!', color: '#ff9a3d', dur: 10 },
    };
    const d = defs[kind];
    this.surge = { kind, t: d.dur, max: d.dur, name: d.name, color: d.color, acc: 0 };
    this.banners.push({ text: d.name, sub: d.sub, color: d.color, t: 0, life: 2.2 });
    if (kind === 'power') this.eachPlayer((P) => { P.buffs.surge = d.dur; this.recompute(); });
    Audio.play('evolve');
    this.grid.impulse(this.player.x, this.player.y, 900, 600);
  }
  updateSurge(dt) {
    const S = this.surge;
    if (!S) return;
    S.t -= dt;
    if (S.kind === 'meteor') {
      S.acc += dt;
      while (S.acc > 0.28) {
        S.acc -= 0.28;
        const P = this.player;
        const near = Math.random() < 0.35;
        const x = clamp(near ? P.x + rand(-160, 160) : P.x + rand(-700, 700), 60, this.W - 60);
        const y = clamp(near ? P.y + rand(-160, 160) : P.y + rand(-450, 450), 60, this.H - 60);
        this.addWarnZone(x, y, rand(70, 110), 1.1, 16, '#ff9a3d', 1);
      }
    }
    if (S.t <= 0) this.surge = null;
  }
  addWarnLine(x1, y1, x2, y2, w, delay, dmg, color, hurtEnemies = false) { this.warnLines.push({ x1, y1, x2, y2, w, delay, t: 0, dmg, color, hurtEnemies }); }
  addBlackHole(x, y, life, str) { this.hazards.addHole(x, y, life, str, false); }
  spawnLaserWall(n) { this.hazards.spawnWall(n); }
  addObj(o) { if (!o.src) o.src = this.src; o.owner = this.player; this.objs.push(o); }
  // big glowing fields are drawn additively, so many large overlapping ones would wash the screen out
  // white: each one dims as it grows past a normal size and as more of its kind share the screen
  fieldAlpha(kind, rad) {
    if (this.fieldFrame !== this.frameNo) { this.fieldFrame = this.frameNo; this.fieldN = {}; for (const o of this.objs) this.fieldN[o.kind] = (this.fieldN[o.kind] || 0) + 1; }
    const n = this.fieldN[kind] || 1;
    return Math.min(1, Math.pow(300 / Math.max(1, rad), 0.7)) / Math.sqrt(Math.max(1, n / 2));
  }
  countObjs(kind) { let n = 0; for (const o of this.objs) if (o.kind === kind) n++; return n; }
  addBeam(x1, y1, x2, y2, color, w, life) { this.beams.push({ x1, y1, x2, y2, color, w, life, max: life }); }
  addLightning(pts, color, life = 0.18) {
    const jag = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const segs = Math.max(2, Math.floor(Math.hypot(bx - ax, by - ay) / 28));
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const off = s === 0 ? 0 : rand(-16, 16);
        const nx = -(by - ay), ny = bx - ax, nl = Math.hypot(nx, ny) || 1;
        jag.push([ax + (bx - ax) * t + nx / nl * off, ay + (by - ay) * t + ny / nl * off]);
      }
    }
    jag.push(pts[pts.length - 1]);
    this.lightnings.push({ pts: jag, color, life, max: life });
  }
  shake(a) { this.shakeT = Math.min(1, this.shakeT + a * Save.data.settings.shake); }
  flash(color, a) { if (!Save.data.settings.flashes) a *= 0.3; this.flashC = color; this.flashA = Math.max(this.flashA, a); }
  // a repeat of a banner already on screen refreshes it instead of stacking a copy
  announce(text, color) { const old = this.banners.find((b) => b.small && b.text === text); if (old) { old.t = Math.min(old.t, 0.3); return; } this.banners.push({ text, color, t: 0, life: 1.8, small: true }); }
  dropReady(type, cd) { const L = this.dropAt || (this.dropAt = {}); if (L[type] > this.time - cd) return false; L[type] = this.time; return true; }

  queryEnemies(x, y, r, fn) { this.hash.query(x, y, r, fn); }
  nearestEnemy(x, y, maxR, exclude) {
    let best = null, bd = maxR * maxR;
    this.hash.query(x, y, maxR, (e) => {
      const tg = e.parent || e;
      if (tg.dead || tg.spawnT > 0 || tg.hidden || tg.cloaked || (exclude && exclude.has(tg))) return;
      const d = dist2(x, y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    });
    return best;
  }
  beamHit(x1, y1, x2, y2, width, dmg, o = {}) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, R = Math.hypot(x2 - x1, y2 - y1) / 2 + width + 40;
    const seen = new Set();
    this.hash.query(mx, my, R, (e) => {
      const tg = e.parent || e;
      if (seen.has(tg)) return;
      const lim = width / 2 + e.r;
      if (segDist2(e.x, e.y, x1, y1, x2, y2) < lim * lim) {
        seen.add(tg);
        const a = Math.atan2(y2 - y1, x2 - x1);
        this.damage(e, dmg, { ...o, kx: Math.cos(a), ky: Math.sin(a) });
      }
    });
    return seen;
  }
  damage(target, amount, o = {}) {
    const e = target.parent || target;
    if (e.dead || e.spawnT > 0 || e.invuln || e.invulnT > 0 || e.hidden) return 0;
    if (e.avatar && e.owner === this.player.idx) return 0; // your own weapons never hit you
    const P = this.player, st = P.st;
    const af = (P.affixBy && P.affixBy[this.src]) || null;
    const crit = o.crit !== undefined ? o.crit : (P.buffs.phase > 0 || Math.random() < st.crit + (af === 'keen' ? 0.15 : 0));
    let amt = amount * (crit ? st.critDmg : 1) * (e.dazed ? 1.5 : 1) * (this.src === this.sigWeapon || this.src === this.sigFusion ? SIG_BONUS : 1);
    { const F = FUSIONS[this.src] || ASCENDED[this.src]; if (F) amt *= F.pow * (this.duel ? 0.6 : 1); } // in duels a fusion is a sidegrade, not a power spike
    amt *= this.lbMul[this.src] || 1;
    if (af === 'heavy') { amt *= 1.2; if (o.knock) o = { ...o, knock: o.knock * 2 }; }
    else if (af === 'execute' && e.hp < e.maxHp * 0.3) amt *= 1.6;
    if (!e.boss && e.hitAt === undefined) e.hitAt = this.time;
    if (this.hasRelic('r_berserk')) amt *= 1 + 0.6 * clamp(1 - P.hp / st.maxHp, 0, 1);
    if (e.boss) {
      // leaky-bucket damage cap so huge builds cannot delete bosses instantly
      const cap = e.maxHp * (e.bossId === 'omega' ? 0.032 : e.final ? 0.04 : 0.07) * (e.final ? this.diff.bossCap || 1 : 1);
      if (e.bucket > cap * 1.5) { amt *= 0.25; e.resist = 0.15; }
      e.bucket = (e.bucket || 0) + amt;
    }
    if (e.avatar) return this.duelHit(e, amt, crit, o, af);
    if (e.shield > 0) {
      const ab = Math.min(e.shield, amt);
      e.shield -= ab; amt -= ab;
      if (amt <= 0) { e.flash = 0.05; return 0; }
    }
    e.hp -= amt;
    if (e.type === 'mirror') e.reflect = (e.reflect || 0) + 1;
    if (!e.boss && e.hp > 0 && e.hp < e.maxHp * 0.15 && this.hasRelic('r_reaper')) { amt += e.hp; e.hp = 0; }
    e.flash = 0.08;
    this.damageDealt += amt;
    P.dmgDealt = (P.dmgDealt || 0) + amt;
    this.dmgBySrc[this.src] = (this.dmgBySrc[this.src] || 0) + amt;
    if (e.boss) this.dmgBoss[this.src] = (this.dmgBoss[this.src] || 0) + amt;
    if (o.burn) { e.burn = Math.max(e.burn, o.burn); e.burnT = 2.5; e.burnSrc = this.src; e.burnOwner = this.player; if (o.plasma) e.plasma = true; }
    if (o.stun) e.stun = Math.max(e.stun, o.stun);
    if (o.knock && !e.boss) {
      const k = o.knock * (e.heavy ? 0.3 : 1) * (e.elite ? 0.5 : 1);
      let kx = o.kx, ky = o.ky;
      if (kx === undefined) { const a = angleTo(P.x, P.y, e.x, e.y); kx = Math.cos(a); ky = Math.sin(a); }
      e.kx += kx * k; e.ky += ky * k;
    }
    if (Save.data.settings.dmgNumbers && !o.noText) {
      const v = Math.round(amt);
      if (v >= 1 && this.fx.texts.list.length < (crit ? 100 : 70)) this.fx.texts.add(target.x, target.y - e.r * 0.4, crit ? shortNum(v) + '!' : shortNum(v), crit ? '#ffe23d' : (o.color || '#ffffff'), crit ? 17 : 12.5, crit ? 0.75 : 0.55);
    }
    if (e.boss && this.src !== 'ult') {
      this.gainUlt(amt * 0.0025 * st.ultRate);
    }
    if (crit) Audio.play('crit'); else Audio.play('hit', 1 + Math.random() * 0.3);
    if (af) this.affixHit(af, e, amt);
    if (e.hp <= 0) { if (af && !e.boss) this.affixKill(af, e, amt); this.killEnemy(e); }
    return amt;
  }
  // faction traits that run every tick
  updateFaction(e, dt) {
    if (e.rage > 0) e.rage -= dt;
    if (e.fac === 'phase' && e.spawnT <= 0) {
      e.ck -= dt;
      if (e.ck <= 0) {
        e.cloaked = !e.cloaked;
        e.ck = e.cloaked ? 1.6 : rand(3, 5.5);
        if (!e.cloaked) {
          // blink closer on reappearing
          const T = this.nearestPlayer(e.x, e.y);
          if (T) { const a = angleTo(e.x, e.y, T.x, T.y), d = Math.min(140, Math.max(0, Math.hypot(T.x - e.x, T.y - e.y) - 90)); e.x += Math.cos(a) * d; e.y += Math.sin(a) * d; }
          this.fx.particles.burst(e.x, e.y, '#c86bff', 8, 220, 0.3, 3);
        }
      }
    } else if (e.fac === 'merge' && e.merges < 3) {
      e.mt -= dt;
      if (e.mt > 0) return;
      e.mt = 0.4;
      let other = null;
      this.hash.query(e.x, e.y, e.r + 30, (q) => {
        if (other || q === e || q.dead || q.fac !== 'merge' || q.merges >= 3 || q.spawnT > 0 || q.parent) return;
        if (dist2(e.x, e.y, q.x, q.y) < (e.r + q.r) ** 2) other = q;
      });
      if (!other) return;
      e.hp += other.hp; e.maxHp += other.maxHp; e.r = Math.min(60, e.r * 1.2); e.dmg *= 1.2;
      e.xp += other.xp; e.score += other.score; e.merges += 1 + (other.merges || 0);
      other.dead = true;
      this.fx.particles.burst(e.x, e.y, '#39ff88', 14, 260, 0.4, 3.5);
      this.fx.particles.ring(e.x, e.y, '#39ff88', e.r * 2.4, 0.35, 6);
    }
  }
  // weapon affixes: extra effects on hits and kills, credited to 'affix' so they never chain into each other
  affixHit(af, e, amt) {
    if (af === 'freeze') e.chill = 1.5;
    else if (af === 'ignite') { e.burn = Math.max(e.burn, amt * 0.5 + 4); e.burnT = 2.5; e.burnSrc = 'affix'; e.burnOwner = this.player; }
    else if (af === 'chain' && !e.dead && Math.random() < 0.2) {
      const src = this.src, seen = new Set([e]), pts = [[e.x, e.y]];
      this.src = 'affix';
      let cx = e.x, cy = e.y;
      for (let i = 0; i < 2; i++) {
        const n = this.nearestEnemy(cx, cy, 220, seen);
        if (!n) break;
        seen.add(n.parent || n); pts.push([n.x, n.y]);
        this.damage(n, amt * 0.4, { color: '#9ab0ff', noText: true });
        cx = n.x; cy = n.y;
      }
      if (pts.length > 1) this.addLightning(pts, '#9ab0ff', 0.14);
      this.src = src;
    }
  }
  affixKill(af, e, amt) {
    if (af === 'leech') this.heal(0.25, true);
    else if (af === 'split') {
      const src = this.src, a0 = Math.random() * TAU;
      this.src = 'affix';
      for (let i = 0; i < 4; i++) this.addBullet({ x: e.x, y: e.y, a: a0 + i * TAU / 4, speed: 640, dmg: Math.max(4, amt * 0.35), r: 5, pierce: 2, life: 0.4, color: '#ffffff', shape: 'bolt', size: 7 });
      this.src = src;
    }
  }
  explode(x, y, r, dmg, color, o = {}) {
    for (const c of this.crates) if (!c.dead && dist2(x, y, c.x, c.y) < (r + 18) ** 2) this.hitCrate(c, 3);
    this.queryEnemies(x, y, r, (e) => {
      if (dist2(x, y, e.x, e.y) > (r + e.r) ** 2) return;
      const a = angleTo(x, y, e.x, e.y);
      this.damage(e, dmg, { knock: o.knock || 220, kx: Math.cos(a), ky: Math.sin(a), color, stun: o.stun });
    });
    this.fx.particles.burst(x, y, color, o.big ? 40 : 16, o.big ? 600 : 360, o.big ? 0.8 : 0.45, o.big ? 5 : 3.5);
    this.fx.particles.ring(x, y, color, r, 0.35, o.big ? 16 : 7);
    this.grid.impulse(x, y, o.big ? 1200 : 420, r * 1.6);
    if (o.big) { this.shake(0.35); }
    if (!o.noSound) Audio.play(o.big ? 'bigboom' : 'explode', o.big ? 1.5 : 0.7);
  }
  explodeHostile(x, y, r, dmg, color) {
    this.eachPlayer((P) => { if (dist2(x, y, P.x, P.y) < (r + P.r) ** 2) this.hurtPlayer(dmg, x, y); });
    this.fx.particles.burst(x, y, color, 20, 420, 0.5, 4);
    this.fx.particles.ring(x, y, color, r, 0.35, 8);
    this.grid.impulse(x, y, 500, r * 2);
    Audio.play('explode', 1);
  }
  clearBullets(x, y, r) {
    for (const b of this.enemyBullets) if (!b.dead && dist2(x, y, b.x, b.y) < r * r) { b.dead = true; if (Math.random() < 0.3) this.fx.particles.add(b.x, b.y, 0, 0, 0.3, 4, b.color, 0); }
  }
  heal(amt, silent) {
    const P = this.player;
    const before = P.hp;
    P.hp = Math.min(P.st.maxHp, P.hp + amt);
    if (!silent && P.hp > before) { this.fx.texts.add(P.x, P.y - 24, '+' + Math.round(P.hp - before), '#3dff9e', 15, 0.9); Audio.play('heal'); }
  }
  hurtPlayer(dmg, sx, sy) {
    const P = this.player;
    if (this.state !== 'play') return;
    if (P.invuln > 0 || P.dashing > 0 || P.down) return;
    if (P.buffs.aegis > 0) return;
    const tt = Math.min(this.time, 600);
    // the extra late-run damage only kicks in as the clock climbs (ramp is 1 on Normal)
    const late = Math.max(0, tt - 90) / 210;
    // Endless keeps getting meaner past 10:00 instead of flatlining
    const heatD = (1 + 0.2 * this.hx('dmg')) * (this.mode === 'gauntlet' ? gDmg(this.gStage) : 1) * (1 + 0.04 * this.threat) * (this.mode === 'endless' ? 1 + Math.max(0, this.time - 600) / 900 : 1);
    const scale = this.diff.dmg * (1 + (this.arenaTier - 1) * 0.5) * (1 + tt / 400 + ((this.diff.ramp || 1) * this.arenaTier - 1) * 0.6 * late * late) * heatD;
    const raw = dmg * scale * (this.hasRelic('r_glass') ? 1.25 : 1) * (1 + 0.25 * this.mutRank('brutal')) * Math.pow(OT_DMG, this.overtime);
    // damage reduction stacks toward a floor: at least 20% of every hit gets through, armour included
    const d = Math.max(1, Math.round(Math.max(raw * Math.max(0.2, P.st.dmgTaken || 1) - P.st.armor, raw * 0.2)));
    P.hp -= d;
    this.thHits++;
    P.invuln = 0.75;
    P.hurtT = 0.3;
    this.combo = 0; this.comboT = 0;
    for (const b of this.bosses) b.hurtDuring = true;
    this.hurtA = 0.6;
    this.shake(0.35);
    this.hitstopT = 0.06;
    this.fx.particles.burst(P.x, P.y, '#ff2b55', 18, 380, 0.45, 3.5);
    this.fx.texts.add(P.x, P.y - 20, '-' + d, '#ff2b55', 18, 0.8);
    this.grid.impulse(P.x, P.y, 500, 220);
    Audio.play('hurt');
    if (sx !== undefined) { const a = angleTo(sx, sy, P.x, P.y); P.vx += Math.cos(a) * 260; P.vy += Math.sin(a) * 260; }
    // brief bullet clear around player for fairness
    this.clearBullets(P.x, P.y, 70);
    if (P.hp <= 0) {
      if (P.revives > 0) {
        P.revives--;
        P.hp = Math.round(P.st.maxHp * 0.5);
        P.invuln = 2.5;
        this.clearBullets(P.x, P.y, 2000);
        this.explode(P.x, P.y, 400, P.st.dmg * 200, '#ffd23b', { big: true, knock: 600 });
        this.banners.push({ text: 'PHOENIX PROTOCOL', sub: 'REVIVED', color: '#ffd23b', t: 0, life: 2 });
        this.flash('#ffd23b', 0.6);
        return;
      }
      P.hp = 0;
      // co-op: go down and wait for a revive while a partner is still flying
      if (this.multi && this.players.some((q) => q !== P && !q.down)) {
        P.down = true; P.reviveT = 0; P.dashing = 0;
        this.banners.push({ text: P.name + ' IS DOWN', sub: 'FLY TO THEM TO REVIVE', color: '#ff2b55', t: 0, life: 2.4 });
        this.fx.particles.burst(P.x, P.y, this.ship.color, 50, 500, 1, 4);
        Audio.play('bigboom');
        return;
      }
      for (const q of this.players) q.down = true;
      this.die();
    }
  }
  killEnemy(e, silent = false) {
    if (e.dead) return;
    e.dead = true;
    const P = this.player;
    if (e.boss) { this.onBossKilled(e); return; }
    if (silent) {
      this.fx.particles.burst(e.x, e.y, e.color, 8, 200, 0.35, 3);
      return;
    }
    this.kills++;
    P.kills = (P.kills || 0) + 1;
    if (e.elite) this.eliteKills++;
    if (e.hitAt !== undefined && !e.elite) { this.thTtk += this.time - e.hitAt; this.thN++; }
    // high Threat: some enemies spit a parting shot when they die
    if (this.threat >= 4 && !e.child && e.type !== 'swarmer' && Math.random() < Math.min(0.45, 0.05 * (this.threat - 3)) && dist2(e.x, e.y, P.x, P.y) > 170 * 170) {
      this.enemyShot(e.x, e.y, angleTo(e.x, e.y, P.x, P.y), 190, { dmg: e.dmg * 0.8, color: e.color, r: 6 });
    }
    this.combo++;
    this.comboT = 1.6;
    const MS = COMBO_MILESTONES[this.combo];
    if (MS && !((this.msAt || (this.msAt = {}))[this.combo] > this.time - 45)) {
      this.msAt[this.combo] = this.time;
      this.banners.push({ text: MS[0], sub: `${this.combo} COMBO`, color: MS[1], t: 0, life: 1.6, small: true });
      Audio.play('levelup');
      this.fx.particles.ring(P.x, P.y, MS[1], 260, 0.5, 10);
      this.grid.impulse(P.x, P.y, 700, 380);
    }
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const cm = this.comboMult;
    if (cm > this.maxComboMult) this.maxComboMult = cm;
    const pts = Math.round(e.score * cm * this.diff.score * (this.hasRelic('r_idol') ? 1.5 : 1) * heatScore(this.heat) * (1 + 0.1 * this.threat));
    this.score += pts; this.breakdown.kills += pts;
    // kills made by your ultimate (including its burn) do not charge the next one
    if (this.src !== 'ult') this.gainUlt(0.9 * P.st.ultRate * (e.elite ? 5 : 1));
    if (this.mod === 'vampire') this.heal(0.35, true);
    else if (P.st.leech) this.heal(P.st.leech, true);
    // effects
    const big = e.r > 22 || e.elite;
    this.fx.particles.burst(e.x, e.y, e.color, big ? 26 : 11, big ? 460 : 300, big ? 0.6 : 0.42, big ? 4.5 : 3);
    this.fx.particles.debris(e.x, e.y, e.color, big ? 8 : 3 + (e.r > 14 ? 2 : 0), big ? 380 : 260, Math.min(16, e.r * 0.6));
    if (big) this.fx.particles.ring(e.x, e.y, e.color, e.r * 3, 0.35, 6);
    this.grid.impulse(e.x, e.y, big ? 380 : 160, big ? 200 : 110);
    Audio.play('explode', big ? 0.8 : 0.3);
    if (e.elite) {
      this.shake(0.2); this.dropPickup('chest', e.x, e.y);
      if (hasAffix(e, 'volatile')) this.addWarnZone(e.x, e.y, 150, 0.75, e.dmg * 1.2, '#ff7b1c', 'volatile');
      if (hasAffix(e, 'splinter')) {
        const n = this.diff.id === 'normal' ? 10 : 14, a0 = Math.random() * TAU;
        for (let i = 0; i < n; i++) this.enemyShot(e.x, e.y, a0 + (i / n) * TAU, 175, { dmg: e.dmg * 0.6, color: '#c08bff', r: 7 });
      }
    }
    // faction deaths: the Bloodpack enrages, the Frost Legion bursts into a chilling cloud
    if (e.fac === 'pack') this.queryEnemies(e.x, e.y, 230, (q) => { const tg = q.parent || q; if (tg.fac === 'pack' && !tg.dead) tg.rage = 3; });
    else if (e.fac === 'frost') {
      this.fx.particles.ring(e.x, e.y, '#9feaff', 120, 0.4, 6);
      this.eachPlayer((Q) => { if (dist2(Q.x, Q.y, e.x, e.y) < 120 * 120) Q.chill = Math.max(Q.chill || 0, 1.5); });
    }
    // Unstable mutation: some enemies leave a blast zone
    if (!e.elite && !e.boss && !e.child && this.mutRank('volatile') && Math.random() < Math.min(0.3, 0.06 * this.mutRank('volatile'))) this.addWarnZone(e.x, e.y, 70, 0.9, e.dmg * 0.8, '#ff7b1c', 'volatile');
    // XP drop
    const xpv = e.xp * (1 + Math.min(this.time, 900) / 240) * P.st.xp * (this.diff.xp || 1) * (this.surge && this.surge.kind === 'xp' ? 2 : 1);
    if (xpv > 0) this.dropXp(e.x, e.y, xpv);
    // random drops
    const luck = 1 + P.st.luck;
    const r = Math.random();
    if (r < 0.006 * luck && this.mod !== 'vampire') this.dropPickup('heal', e.x, e.y);
    else if (r < 0.009 * luck) { if (this.dropReady('magnet', 12)) this.dropPickup('magnet', e.x, e.y); }
    else if (r < 0.0115 * luck) { if (this.dropReady('bomb', 15)) this.dropPickup('bomb', e.x, e.y); }
    else if (r < 0.0235 * luck * (this.surge && this.surge.kind === 'gold' ? 7 : 1)) this.dropPickup('coin', e.x, e.y);
    // special deaths
    if (e.type === 'splitter' && e.gen < 2) {
      for (let i = 0; i < 2; i++) {
        const c = this.spawnEnemy('splitter', e.x + rand(-10, 10), e.y + rand(-10, 10), { gen: e.gen + 1, scale: 0.68 * (e.r / e.def.r), hpMult: Math.pow(0.42, e.gen + 1), extra: { noSpawnAnim: true } });
        if (c) { c.xp = 1; c.score = 10; const a = rand(0, TAU); c.kx = Math.cos(a) * 250; c.ky = Math.sin(a) * 250; }
      }
    }
    if (e.type === 'bomber' && !e.selfDestruct) this.explode(e.x, e.y, 80, 30 * this.hpScale * 0.5, e.color, { noSound: true });
    if (e.plasma && e.burn > 0) {
      this.queryEnemies(e.x, e.y, 110, (o) => { const tg = o.parent || o; if (!tg.dead && tg !== e) { tg.burn = Math.max(tg.burn, e.burn); tg.burnT = 2.5; tg.plasma = true; } });
      this.fx.particles.burst(e.x, e.y, '#4bd2ff', 10, 260, 0.4, 4);
    }
    if (e.shardOf) {
      const b = e.shardOf;
      if (!b.dead) { b.hp -= b.maxHp * 0.05; b.flash = 0.15; this.fx.texts.add(b.x, b.y - 60, 'SHARD BROKEN', '#bff6ff', 14, 1); if (b.hp <= 0) { b.hidden = false; b.invuln = false; this.killEnemy(b); } }
    }
  }
  get comboMult() { return 1 + Math.min(this.combo, 200) / 50; }
  onBossKilled(b) {
    const P = this.player;
    this.bossKills++;
    this.bosses = this.bosses.filter((x) => x !== b);
    this.boss = this.bosses[this.bosses.length - 1] || null;
    if (BOSS_AI[b.bossId].onDeath) BOSS_AI[b.bossId].onDeath(this, b);
    for (const l of this.lasers) if (l.owner === b) l.dead = true;
    // kill boss minions
    for (const e of this.enemies) if (e.shardOf === b) e.dead = true;
    let pts = b.final ? 25000 : 6000;
    const fightT = this.time - b.startT;
    if (b.final && this.mode !== 'endless') {
      pts += Math.round(Math.max(0, 60 - fightT) / 60 * 15000);
      if (fightT <= 30) this.fastFinal = true;
    }
    if (!b.hurtDuring) { pts = Math.round(pts * 1.5); this.flawlessBoss = true; this.banners.push({ text: 'FLAWLESS', sub: 'NO DAMAGE TAKEN  ×1.5', color: '#ffe23d', t: 0, life: 2, small: true }); }
    pts = Math.round(pts * this.diff.score * heatScore(this.heat));
    this.score += pts; this.breakdown.bosses += pts;
    this.fx.texts.add(b.x, b.y - 80, '+' + pts.toLocaleString(), '#ffe23d', 28, 2, -40);
    // big death fx
    for (let i = 0; i < 5; i++) this.fx.particles.burst(b.x + rand(-60, 60), b.y + rand(-60, 60), i % 2 ? b.color : '#ffffff', 40, 700, 1.1, 6);
    this.fx.particles.ring(b.x, b.y, b.color, 700, 0.9, 30);
    this.fx.particles.ring(b.x, b.y, '#ffffff', 450, 0.7, 20);
    this.grid.impulse(b.x, b.y, 3000, 1200);
    this.shake(1);
    this.hitstopT = 0.25;
    this.slowmoFx = 1.2;
    this.flash(b.color, 0.6);
    this.clearBullets(b.x, b.y, 3000);
    Audio.play('bossdie');
    // rewards
    if (!b.final || this.mode === 'endless' || this.mode === 'bossrush' || (this.mode === 'gauntlet' && this.gStage < ARENAS.length - 1)) {
      this.dropPickup('chest', b.x, b.y, { big: true });
      if (this.mod !== 'vampire') this.dropPickup('heal', b.x + rand(-40, 40), b.y + rand(-40, 40), { life: 40 });
      this.dropXp(b.x, b.y, b.xp * (1 + Math.min(this.time, 900) / 240) * P.st.xp + 40, 12);
      if (this.feat('relics') && Object.keys(RELICS).some((id) => !P.relics.includes(id))) { this.relicQueue = (this.relicQueue || 0) + 1; this.relicT = 1.6; }
    }
    for (let i = 0; i < (b.final ? 20 : 8); i++) this.dropPickup('coin', b.x + rand(-80, 80), b.y + rand(-80, 80));
    if (b.final && this.mode === 'gauntlet') {
      this.finalKilled = true;
      if (this.gStage >= ARENAS.length - 1) this.victory(); else this.stageClear();
    }
    if (b.final && (this.mode === 'main' || this.mode === 'daily')) {
      this.finalKilled = true;
      this.victory();
    }
    if (this.mode === 'bossrush') {
      this.rushIdx++;
      if (this.rushIdx >= this.rushOrder.length) this.victory();
      else { this.rushGap = 3; this.levelQueue += 5; this.heal(P.st.maxHp * 0.4); }
    }
    if (b.final || this.mode === 'bossrush') Audio.setBossPhase(0);
    if (b.final || this.mode === 'bossrush') Audio.music(this.mode === 'bossrush' ? 'boss' : this.arena.music);
  }
  dropXp(x, y, v, n = 1) {
    for (let i = 0; i < n; i++) {
      const val = v / n;
      const tier = val < 3 ? 0 : val < 10 ? 1 : val < 30 ? 2 : 3;
      const a = rand(0, TAU), s = n > 1 ? rand(80, 260) : 0;
      this.pickups.push({ type: 'xp', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, value: val, tier, mag: false, t: 0 });
    }
  }
  dropPickup(type, x, y, o = {}) {
    const a = rand(0, TAU);
    this.pickups.push({ type, x, y, vx: Math.cos(a) * (o.speed ?? 120), vy: Math.sin(a) * (o.speed ?? 120), mag: false, t: 0, big: o.big, n: o.n, life: type === 'chest' ? 1e9 : (o.life || 25) });
  }

  // ---------------- Level up / upgrades ----------------
  // XP is shared in co-op: one team level, and every level-up gives each pilot a pick
  gainXp(v) {
    const P = this.players[0];
    P.xp += v;
    while (P.xp >= P.xpNext) {
      P.xp -= P.xpNext;
      P.level++;
      P.xpNext = this.xpFor(P.level);
      this.levelQueue++;
    }
    for (const Q of this.players) if (Q !== P) { Q.xp = P.xp; Q.level = P.level; Q.xpNext = P.xpNext; }
  }
  offerCount() { return this.ship.id === 'glitch' ? 4 : 3; }
  openLevelUp() {
    this.state = 'levelup';
    this.levelQueue--;
    if (this.multi) {
      // co-op: each pilot gets their own cards; play resumes once both have picked
      const keep = this.player;
      this.pOffers = this.players.map((P) => { this.player = P; return buildOffers(this, this.offerCount(), this.offerRng, PASSIVES); });
      this.player = keep;
      this.pPick = this.players.map(() => null);
      this.menuSeq = (this.menuSeq || 0) + 1;
      this.currentOffers = this.pOffers[this.local];
      Audio.play('levelup'); Audio.muffle(true);
      this.hook('onLevelUp', this.currentOffers);
      return;
    }
    this.currentOffers = buildOffers(this, this.offerCount(), this.offerRng, PASSIVES);
    Audio.play('levelup');
    Audio.muffle(true);
    this.fx.particles.ring(this.player.x, this.player.y, '#ffe23d', 160, 0.5, 10);
    this.hook('onLevelUp', this.currentOffers);
  }
  reroll() {
    if (this.multi) { const P = this.players[this.local]; if (P.rerolls > 0 && this.state === 'levelup' && this.pPick[this.local] === null) this.net.send({ t: 'reroll', s: this.menuSeq }); return null; }
    if (this.rerolls <= 0 || this.state !== 'levelup') return null;
    this.rerolls--;
    this.currentOffers = buildOffers(this, this.offerCount(), this.offerRng, PASSIVES);
    return this.currentOffers;
  }
  applyOffer(o) {
    const P = this.player;
    if (o.type === 'fusion') {
      const a = P.weapons.find((x) => x.id === o.id), bi = P.weapons.findIndex((x) => x.id === o.b);
      const F = FUSIONS[o.fusion];
      if (a && bi >= 0 && !a.fusion && F) {
        const bw = P.weapons.splice(bi, 1)[0];
        a.lb = Math.max(a.lb || 0, bw.lb || 0);
        a.affix = a.affix || bw.affix;
        const evolved = !!(a.evo || bw.evo); // evolved if either weapon was evolved before fusing
        a.fused = o.b; a.fusion = o.fusion; a.fname = F.name; a.t = 0; a.evo = evolved; a.level = 5;
        if (a.id === this.sigWeapon || o.b === this.sigWeapon) this.sigFusion = o.fusion;
        this.updateLb();
        this.recompute();
        this.fusions = (this.fusions || 0) + 1;
        this.discover('fusions', o.fusion);
        if (evolved) this.masterFusion(o.fusion, 1);
        this.banners.push({ text: F.name, sub: evolved ? 'EVOLVED FUSION · +40% DAMAGE · SLOT FREED' : 'WEAPONS FUSED · SLOT FREED', color: F.color, t: 0, life: 2.8, big: true });
        this.fx.particles.ring(P.x, P.y, F.color, 600, 0.8, 24);
        this.flash(F.color, 0.35);
        Audio.play('evolve');
      }
      return;
    }
    if (o.type === 'ascend') {
      const w = P.weapons.find((x) => x.fusion === o.fusion), ti = P.weapons.findIndex((x) => x.id === o.b && !x.fusion);
      const A = ASCENDED[o.asc];
      if (w && !w.asc && ti >= 0 && A) {
        const tw = P.weapons.splice(ti, 1)[0];
        w.asc = o.asc; w.absorbed = o.b; w.t = 0.3; w.st = 0.5;
        w.lb = Math.max(w.lb || 0, tw.lb || 0);
        w.affix = w.affix || tw.affix;
        this.updateLb();
        this.recompute();
        this.ascensions = (this.ascensions || 0) + 1;
        this.discover('ascended', o.asc);
        this.masterFusion(w.fusion, 2);
        this.banners.push({ text: A.name, sub: 'ASCENDED WEAPON · SLOT FREED', color: '#ffd23b', t: 0, life: 3, big: true });
        this.fx.particles.ring(P.x, P.y, A.color, 800, 1, 30);
        this.fx.particles.burst(P.x, P.y, '#ffd23b', 80, 700, 1, 5);
        this.grid.impulse(P.x, P.y, 2000, 800);
        this.flash('#ffd23b', 0.5);
        this.shake(0.4);
        Audio.play('evolve');
      }
      return;
    }
    if (o.type === 'weapon') {
      let w = P.weapons.find((x) => x.id === o.id);
      if (!w) { w = this.addWeapon(o.id); w.level = Math.min(5, o.levels); this.recompute(); }
      else w.level = Math.min(5, w.level + o.levels);
    } else if (o.type === 'passive') {
      let p = P.passives.find((x) => x.id === o.id);
      if (!p) { p = { id: o.id, level: 0 }; P.passives.push(p); this.discover('passives', o.id); }
      p.level = Math.min(PASSIVES[o.id].max, p.level + o.levels);
      this.recompute();
    } else if (o.type === 'evo' && o.fusion) {
      const w = P.weapons.find((x) => x.fusion === o.fusion);
      if (w && !w.evo) {
        const F = FUSIONS[o.fusion];
        w.evo = true; w.t = 0;
        this.evolutions++;
        Save.data.stats.evolutions++;
        this.masterFusion(o.fusion, 1);
        this.updateLb();
        Audio.play('evolve');
        this.flash(F.color, 0.5);
        this.banners.push({ text: F.name, sub: 'FUSION EVOLVED · +40% DAMAGE', color: F.color, t: 0, life: 2.4 });
        this.grid.impulse(P.x, P.y, 1500, 600);
        this.fx.particles.burst(P.x, P.y, F.color, 60, 600, 0.9, 5);
      }
    } else if (o.type === 'evo') {
      const w = P.weapons.find((x) => x.id === o.id);
      if (w) {
        w.evo = true; w.t = 0;
        this.evolutions++;
        Save.data.stats.evolutions++;
        this.discover('evolutions', o.id);
        Audio.play('evolve');
        this.flash(WEAPONS[o.id].color, 0.5);
        this.banners.push({ text: WEAPONS[o.id].evo.name, sub: 'WEAPON EVOLVED', color: WEAPONS[o.id].color, t: 0, life: 2.4 });
        this.grid.impulse(P.x, P.y, 1500, 600);
        this.fx.particles.burst(P.x, P.y, WEAPONS[o.id].color, 60, 600, 0.9, 5);
      }
    } else if (o.type === 'mod') {
      P.mods[o.id] = Math.min(MODULES[o.id].max, (P.mods[o.id] || 0) + 1);
      this.recompute();
      if (o.id === 'm_hull') this.heal(20);
      if (P.hp > P.st.maxHp) P.hp = P.st.maxHp;
    } else if (o.type === 'limit') {
      const w = P.weapons.find((x) => x.id === o.id);
      if (w) { w.lb = (w.lb || 0) + 1; this.updateLb(); this.flash('#ff2b55', 0.25); Audio.play('evolve'); }
    } else if (o.type === 'apex') {
      P.apex[o.id] = (P.apex[o.id] || 0) + (o.levels || 1);
      this.apexTotal = (this.apexTotal || 0) + (o.levels || 1);
      this.recompute();
      if (o.id === 'a_hull') this.heal(15 * (o.levels || 1));
      this.flash(APEX[o.id].color, 0.2);
      Audio.play('evolve');
    } else if (o.type === 'provoke') {
      if (this.threat < THREAT_MAX) { this.threat++; this.maxThreat = Math.max(this.maxThreat, this.threat); this.thT = THREAT_WINDOW; }
      const b = Math.round(5000 * this.diff.score * this.threat);
      this.score += b; this.breakdown.kills += b; this.coins += 25;
      this.banners.push({ text: 'THREAT ' + this.threat, sub: 'PROVOKED · +' + b.toLocaleString('en-US') + ' SCORE', color: '#ff2b55', t: 0, life: 1.8, small: true });
    } else if (o.type === 'heal') this.heal(P.st.maxHp * 0.3);
    else if (o.type === 'shards') { this.coins += 15; Audio.play('coin'); }
    if (o.rarity === 'epic') this.epics++;
  }
  chooseOffer(i) {
    if (this.multi) { if (this.state === 'levelup' && this.pPick[this.local] === null && this.currentOffers[i] && this.sentSeq !== this.menuSeq) { this.sentSeq = this.menuSeq; this.net.send({ t: 'pick', i, s: this.menuSeq }); } return; }
    const o = this.currentOffers && this.currentOffers[i];
    if (!o) return;
    this.applyOffer(o);
    Audio.play('select');
    this.currentOffers = null;
    this.resumeAfterMenu();
  }
  hasRelic(id) { return this.player.relics.includes(id); }
  // co-op: a choice made on either machine arrives here on both, at the same tick
  applyEvent(pi, ev) {
    const P = this.players[pi];
    if (!P || !ev || ev.s !== this.menuSeq) return;
    const keep = this.player;
    this.player = P;
    try {
      if (ev.t === 'pick' && this.state === 'levelup' && this.pPick && this.pPick[pi] === null && this.pOffers[pi][ev.i]) {
        this.pPick[pi] = ev.i;
        if (this.pPick.every((x) => x !== null)) {
          this.players.forEach((Q, k) => { this.player = Q; this.applyOffer(this.pOffers[k][this.pPick[k]]); });
          this.player = this.players[0];
          Audio.play('select');
          this.currentOffers = null; this.pOffers = null; this.pPick = null;
          this.hook('onCoopClear');
          this.resumeAfterMenu();
        } else this.hook('onCoopWait');
      } else if (ev.t === 'reroll' && this.state === 'levelup' && this.pPick && this.pPick[pi] === null && P.rerolls > 0) {
        P.rerolls--;
        this.pOffers[pi] = buildOffers(this, this.offerCount(), this.offerRng, PASSIVES);
        if (pi === this.local) { this.currentOffers = this.pOffers[pi]; Audio.play('select'); this.hook('onLevelUp', this.currentOffers); }
      } else if (ev.t === 'relic' && this.state === 'relic' && this.pRelicPick && this.pRelicPick[pi] === null) {
        this.pRelicPick[pi] = ev.i;
        if (this.pRelicPick.every((x) => x !== null)) {
          this.players.forEach((Q, k) => { this.player = Q; this.takeRelic(this.pRelics[k][this.pRelicPick[k]], this.pRelicPick[k]); });
          this.player = this.players[0];
          this.relicOffers = null; this.pRelics = null; this.pRelicPick = null;
          this.hook('onCoopClear');
          this.resumeAfterMenu();
        } else this.hook('onCoopWait');
      }
    } finally { this.player = keep; }
  }
  // which pilots still have to choose (for the waiting screen)
  coopWaiting() {
    const picks = this.state === 'relic' ? this.pRelicPick : this.pPick;
    return picks ? this.players.filter((P, k) => picks[k] === null) : [];
  }
  takeRelic(id, i) {
    if (i === -1) { this.heal(this.player.st.maxHp * 0.25); this.coins += 20; Audio.play('coin'); }
    if (id) {
      this.player.relics.push(id);
      if (id === 'r_phoenix') this.player.revives++;
      this.recompute();
      Audio.play('select');
    }
  }
  openRelics() {
    if (this.multi) {
      this.relicQueue--;
      this.pRelics = this.players.map((P) => {
        const pool = Object.keys(RELICS).filter((id) => !P.relics.includes(id)), o = [];
        while (o.length < 3 && pool.length) o.push(pool.splice(Math.floor(this.offerRng.next() * pool.length), 1)[0]);
        return o;
      });
      this.pRelicPick = this.players.map(() => null);
      this.menuSeq = (this.menuSeq || 0) + 1;
      this.relicOffers = this.pRelics[this.local];
      this.state = 'relic';
      Audio.play('evolve'); Audio.muffle(true);
      this.hook('onRelic', this.relicOffers);
      return;
    }
    const P = this.player;
    this.relicQueue--;
    const pool = Object.keys(RELICS).filter((id) => !P.relics.includes(id));
    const opts = [];
    while (opts.length < 3 && pool.length) opts.push(pool.splice(Math.floor(this.offerRng.next() * pool.length), 1)[0]);
    this.relicOffers = opts;
    this.state = 'relic';
    Audio.play('evolve'); Audio.muffle(true);
    this.hook('onRelic', opts);
  }
  chooseRelic(i) {
    if (this.multi) { if (this.state === 'relic' && this.pRelicPick[this.local] === null && this.sentSeq !== this.menuSeq) { this.sentSeq = this.menuSeq; this.net.send({ t: 'relic', i, s: this.menuSeq }); } return; }
    const id = this.relicOffers && this.relicOffers[i];
    if (i === -1) { this.heal(this.player.st.maxHp * 0.25); this.coins += 20; Audio.play('coin'); }
    if (id) {
      this.player.relics.push(id);
      if (id === 'r_phoenix') this.player.revives++;
      this.recompute();
      Audio.play('select');
    }
    this.relicOffers = null;
    this.resumeAfterMenu();
  }
  resumeAfterMenu() {
    if (this.levelQueue > 0) { this.openLevelUp(); return; }
    this.state = 'play';
    Audio.muffle(false);
    for (const P of this.players) P.invuln = Math.max(P.invuln, 0.5);
    this.hook('onResume');
  }
  openChest(big) {
    const P = this.player;
    const jackpot = Math.random() < 0.15 * (1 + P.st.luck);
    // once a build is complete, caches give one upgrade (two for a jackpot or a boss cache) so levels stay the main source of growth
    const finished = !buildOffers(this, 3, new RNG(1), PASSIVES, { ownedOnly: true }).some((o) => o.type === 'weapon' || o.type === 'passive' || o.type === 'evo');
    const n = finished ? (big || jackpot ? 2 : 1) : (big || jackpot ? 3 : 1);
    const items = [], used = new Set();
    // each item in one chest is a different upgrade (evolutions first, then weapon/passive levels, then modules)
    const rank = (o) => (o.type === 'evo' ? 0 : o.type === 'mod' ? 2 : o.type === 'heal' || o.type === 'shards' ? 3 : 1);
    for (let i = 0; i < n; i++) {
      const offers = buildOffers(this, 8, this.offerRng, PASSIVES, { ownedOnly: true })
        .filter((o) => !used.has(o.type + ':' + o.id)).sort((x, y) => rank(x) - rank(y));
      const pick1 = offers[0];
      if (!pick1) break;
      used.add(pick1.type + ':' + pick1.id);
      const lvOf = () => pick1.type === 'mod' ? (P.mods[pick1.id] || 0) : pick1.type === 'apex' ? (P.apex[pick1.id] || 0) : pick1.type === 'limit' ? ((P.weapons.find((x) => x.id === pick1.id) || {}).lb || 0) : ((pick1.type === 'weapon' ? P.weapons : P.passives).find((x) => x.id === pick1.id) || { level: 0 }).level;
      if (pick1.type === 'apex') pick1.levels = 1;
      pick1.from = lvOf();
      this.applyOffer(pick1);
      pick1.to = lvOf();
      items.push(pick1);
    }
    // a chest can also roll an affix onto a weapon that has none (always for a boss chest)
    const bare = P.weapons.filter((w) => !w.affix);
    if (bare.length && this.feat('affixes') && Math.random() < (big ? 1 : 0.3) * (1 + P.st.luck * 0.5)) {
      const w = bare[Math.floor(Math.random() * bare.length)];
      const used = new Set(P.weapons.map((x) => x.affix).filter(Boolean));
      const fresh = Object.keys(W_AFFIXES).filter((a) => !used.has(a));
      const pool = fresh.length ? fresh : Object.keys(W_AFFIXES);
      w.affix = pool[Math.floor(Math.random() * pool.length)];
      this.updateLb();
      items.push({ type: 'affix', id: w.id, fusion: w.fusion || null, asc: w.asc || null, affix: w.affix, rarity: 'affix' });
    }
    if (this.multi) {
      // co-op: chests never stop the action; the opener's upgrades are announced instead
      const name = (o) => o.type === 'weapon' ? WEAPONS[o.id].name : o.type === 'passive' ? PASSIVES[o.id].name : o.type === 'evo' ? (o.fusion ? FUSIONS[o.fusion].name + ' evolved' : WEAPONS[o.id].evo.name) : o.type === 'mod' ? MODULES[o.id].name : o.type === 'limit' ? 'Limit Break' : o.type === 'apex' ? APEX[o.id].name : o.type === 'affix' ? W_AFFIXES[o.affix].name + ' ' + this.weaponName(o) : o.type === 'heal' ? 'Repair' : 'Shards';
      this.banners.push({ text: P.name + ' OPENED A CHEST', sub: items.map(name).join(' · ').toUpperCase(), color: COOP_COLORS[P.idx], t: 0, life: 2.6, small: true });
      Audio.play('chest');
      return;
    }
    this.state = 'chest';
    Audio.play('chest');
    Audio.muffle(true);
    this.hook('onChest', items);
  }

  // ---------------- End states ----------------
  die() {
    this.state = 'dying';
    this.endT = 1.8;
    const P = this.player;
    this.fx.particles.burst(P.x, P.y, this.ship.color, 80, 700, 1.4, 5);
    this.fx.particles.burst(P.x, P.y, '#ffffff', 40, 400, 1, 4);
    this.fx.particles.ring(P.x, P.y, this.ship.color, 500, 1, 20);
    this.grid.impulse(P.x, P.y, 2500, 900);
    this.shake(1);
    this.flash('#ff2b55', 0.6);
    Audio.play('bigboom');
    Audio.stopMusic();
  }
  // Gauntlet: arena cleared, the swarm collapses and the next arena loads a few seconds later
  stageClear() {
    this.stageT = 5;
    for (const e of this.enemies) if (!e.boss) { e.dead = true; this.fx.particles.burst(e.x, e.y, e.color || '#fff', 4, 200, 0.4, 2); }
    this.enemyBullets.length = 0;
    this.heal(this.player.st.maxHp * 0.4);
    const nx = ARENAS[this.gStage + 1];
    this.banners.push({ text: this.arena.name + ' CLEARED', sub: `STAGE ${this.gStage + 1}/${ARENAS.length} · NEXT: ${nx.name}`, color: '#ffe23d', t: 0, life: 3.5, big: true });
    Audio.play('victory');
  }
  nextStage() {
    const P = this.player;
    // bank any XP left on the floor
    let xp = 0;
    for (const g of this.pickups) if (g.type === 'xp') xp += g.value || 0;
    this.gTime += this.time;
    this.gStage++;
    this.arena = ARENAS[this.gStage];
    this.W = this.arena.w; this.H = this.arena.h;
    this.arenaTier = 1 + this.gStage * 0.06;
    this.floor = null;
    this.grid = new WarpGrid(this.W, this.H, 64);
    this.enemies = []; this.bullets = []; this.enemyBullets = []; this.pickups = []; this.objs = []; this.crates = []; this.crateT = 14;
    this.beams = []; this.lightnings = []; this.lasers = []; this.warnZones = []; this.warnLines = [];
    this.bosses = []; this.boss = null; this.warning = 0; this.pendingBoss = null; this.finalKilled = false;
    this.time = 0; this.dmgSnapT = 0; this.stageT = 0; this.swarmT = 0; this.darkT = 0;
    this.timeline = this.buildTimeline();
    this.hazards = new Hazards(this);
    this.director = new Director(this);
    for (const Q of this.players) {
      Q.x = this.W / 2 + (this.multi ? (Q.idx ? 45 : -45) : 0); Q.y = this.H / 2; Q.vx = Q.vy = 0; Q.invuln = 2;
      // co-op: a downed pilot rejoins at the next arena with 40% hull
      if (Q.down) { Q.down = false; Q.reviveT = 0; Q.hp = Q.st.maxHp * 0.4; }
      for (const w of Q.weapons) { w.t = 0.3; delete w.blades; delete w.d; delete w.pts; }
    }
    { const L = this.players[this.local]; this.camX = L.x; this.camY = L.y; }
    if (xp) this.gainXp(xp);
    Audio.music(this.arena.music);
    this.banners.push({ text: this.arena.name, sub: `GAUNTLET · STAGE ${this.gStage + 1}/${ARENAS.length}`, color: this.arena.c1, t: 0, life: 3, big: true });
  }
  victory() {
    if (this.state === 'victory') return;
    this.state = 'victory';
    this.endT = 3;
    this.won = true;
    this.banners.push({ text: 'VICTORY', sub: this.mode === 'bossrush' ? 'ALL BOSSES DESTROYED' : this.arena.name + ' CLEARED', color: '#ffe23d', t: 0, life: 3, big: true });
    Audio.stopMusic();
    setTimeout(() => Audio.play('victory'), 600);
  }
  overload() {
    this.state = 'dying';
    this.endT = 2.2;
    this.reason = 'overload';
    this.banners.push({ text: 'CORE OVERLOAD', sub: 'THE BOSS OUTLASTED YOU', color: '#ff2b55', t: 0, life: 2.2, big: true });
    this.flash('#ff2b55', 0.8);
    this.shake(1);
    Audio.play('bigboom');
    Audio.stopMusic();
  }
  finish() {
    this.state = 'ended';
    if (this.duel) { this.player = this.players[this.local]; this.hook('onEnd', this.duelSummary()); return; }
    const P = this.player = this.players[this.local];
    const won = !!this.won;
    if (won) {
      const vb = Math.round(20000 * this.diff.score);
      const hb = Math.round(this.players.reduce((a, Q) => a + (Q.down ? 0 : Q.hp / Q.st.maxHp), 0) / this.players.length * 10000 * this.diff.score); // team average in co-op
      this.score += vb + hb; this.breakdown.victory = vb; this.breakdown.health = hb;
    }
    if (this.mode === 'endless') { const tb = Math.round(this.time * 40 * this.diff.score); this.score += tb; this.breakdown.time = tb; }
    let score = Math.round(this.score);
    if (this.mode === 'bossrush') {
      score = won ? Math.max(1000, Math.round(600000 - this.time * 1000)) : 0;
      this.breakdown = { rushTime: this.time };
    }
    const labS = (1 + 0.1 * labLevel(P.prof, 'shards')) * (1 + prestigeShardBonus(masteryPrestige(P.prof.mastery || 0)));
    let shards = this.kills / 40 + this.bossKills * 20 + (this.finalKilled ? 50 : 0) + (won ? 80 : 0) + this.coins + (this.mode === 'endless' ? this.time / 8 : 0);
    shards *= this.diff.shards * labS * (this.mode === 'daily' ? 1.5 : 1) * (this.hasRelic('r_idol') ? 1.5 : 1) * heatShards(this.heat);
    shards = Math.round(shards);
    const summary = {
      mode: this.mode, arena: this.arena.id, ship: this.ship.id, difficulty: this.diff.id, mod: this.mod, heat: this.heat, heatCfg: { ...this.heatCfg }, won, reason: this.reason || (won ? 'victory' : 'destroyed'),
      time: this.time + this.gTime, gStage: this.gStage, maxThreat: this.maxThreat, score, kills: this.kills, level: P.level, maxCombo: this.maxCombo, maxComboMult: this.maxComboMult, evolutions: this.evolutions,
      weapons: P.weapons.length, weaponList: P.weapons.map((w) => ({ id: w.id, level: w.level, evo: w.evo, fused: w.fused, fusion: w.fusion, fname: w.fname, asc: w.asc || null })), newMastery: this.newMastery || [], ascensions: this.ascensions || 0, passiveList: P.passives.map((p) => ({ ...p })), modList: Object.entries(P.mods).map(([id, n]) => ({ id, n })), relics: [...P.relics],
      bossesKilled: this.bossKills, flawlessBoss: this.flawlessBoss, fastFinal: this.fastFinal, hpFrac: P.hp / P.st.maxHp, epics: this.epics,
      shards, damage: Math.round(this.damageDealt), dmgBySrc: this.dmgBySrc, dmgBoss: this.dmgBoss, dmgTime: [...this.dmgTime, { t: Math.round(this.time), d: { ...this.dmgBySrc } }], ultName: this.ship.ult.name, eliteKills: this.eliteKills, breakdown: this.breakdown, seed: this.seed, daily: this.opts.daily || null,
      discovered: [...this.discovered], challenge: this.opts.challenge || null, dashes: this.dashCount, ults: this.ultCount,
      apex: { ...(P.apex || {}) }, mutations: { ...(this.mut || {}) },
      coop: this.multi ? { local: this.local, players: this.players.map((Q) => ({ name: Q.name, ship: Q.ship.id, color: Q.ship.color, damage: Math.round(Q.dmgDealt || 0), kills: Q.kills || 0, weapons: Q.weapons.map((w) => ({ id: w.id, evo: w.evo, fusion: w.fusion, fname: w.fname })) })) } : null,
    };
    this.hook('onEnd', summary);
  }

  // ---------------- Main update ----------------
  update(rawDt) {
    // single player reads the devices directly; co-op inputs are fed in by the lockstep before each tick
    if (!this.net) this.player.input = this.sampleLocalInput();
    if (this.duelBot && this.state === 'play') { const me = this.players[1 - this.local]; me.input = this.duelBot.input(this, me, this.players[this.local]); }
    // co-op: every tick starts from the same acting player on both machines, and ends on the local one for drawing
    this.player = this.players[0];
    try { this.step(rawDt); } finally { this.player = this.players[this.local]; }
  }
  step(rawDt) {
    const dt = Math.min(rawDt, 1 / 30);
    this.realTime += dt;
    if (this.state === 'paused' || this.state === 'levelup' || this.state === 'chest' || this.state === 'relic' || this.state === 'ended') {
      this.fx.texts.update(0);
      return;
    }
    if (this.hitstopT > 0) { this.hitstopT -= dt; return; }
    let gdt = dt;
    if (this.slowmoFx > 0) { this.slowmoFx -= dt; gdt *= 0.35; }
    if (this.state === 'dying') { gdt *= 0.35; this.endT -= dt; if (this.endT <= 0) { this.finish(); return; } }
    if (this.state === 'victory') { this.endT -= dt; if (this.endT <= 0) { this.finish(); return; } }
    this.hpScale = this.hpScaleNow;
    const playing = this.state === 'play';
    if (playing) this.time += gdt;
    this.eachPlayer(() => this.updatePlayer(gdt, playing), false);
    if (this.multi && playing) this.updateRevives(gdt);
    if (this.duel && playing) this.updateDuel(dt);
    if (playing && !(this.stageT > 0) && !this.duel) this.updateTimeline(gdt);
    // cumulative damage snapshot every 10s for the results chart
    if (playing && this.time >= this.dmgSnapT) { this.dmgTime.push({ t: Math.round(this.time + this.gTime), d: { ...this.dmgBySrc } }); this.dmgSnapT += 10; }
    if (playing && this.mode === 'endless') {
      for (const [t] of ENDLESS_MARKS) if (this.time >= t && (this.markT || 0) < t) {
        const best = (Save.data.endless || {})[this.diff.id] || 0;
        this.banners.push({ text: 'MILESTONE ' + Math.round(t / 60) + ':00', sub: best < t ? 'NEW MARK REACHED · BONUS SHARDS' : 'SURVIVED ' + Math.round(t / 60) + ' MINUTES', color: '#3dff9e', t: 0, life: 2.4, small: true });
        Audio.play('levelup');
      }
      this.markT = this.time;
    }
    if (this.stageT > 0 && this.state === 'play' && !this.relicQueue && !this.levelQueue) { this.stageT -= dt; if (this.stageT <= 0) this.nextStage(); }
    if (playing && !(this.stageT > 0) && !this.duel) { this.director.update(gdt, this.time); this.updateThreat(gdt); this.updateMutations(); }
    // announce the arena's faction once its first members are about
    if (playing && !this.duel && this.time > 4 && this.facShown !== this.arena.id) {
      this.facShown = this.arena.id;
      const f = ARENA_FACTION[this.arena.id];
      if (f) this.banners.push({ text: 'FACTION · ' + factionName(this.arena.id), sub: (f === 'all' ? 'ALL FOUR FACTIONS FIGHT HERE' : FACTION_TRAITS[f].desc).toUpperCase(), color: f === 'all' ? '#ff2bd6' : FACTION_TRAITS[f].color, t: 0, life: 3.4, small: true });
    }
    if (playing && !this.duel) this.updateSurge(gdt);
    this.hazards.update(gdt);
    // world time scale for enemies
    let edt = gdt;
    if (this.slowmo > 0) { this.slowmo -= dt; edt *= 0.3; }
    if (this.timestop > 0) { this.timestop -= dt; edt = 0; }
    this.updateEnemies(edt, gdt);
    this.player = this.players[0];
    this.updateBullets(gdt);
    this.src = 'other';
    this.updateEnemyBullets(edt);
    this.updateHazardsObjs(edt);
    // objects (player-owned)
    this.objs = this.objs.filter((o) => { this.src = o.src || 'other'; if (this.multi && o.owner) this.player = o.owner; return o.update(gdt) !== false; });
    this.src = 'other';
    this.player = this.players[0];
    if (playing && !this.duel) this.updateCrates(gdt);
    this.updatePickups(gdt);
    // effects
    for (const b of this.beams) b.life -= gdt;
    this.beams = this.beams.filter((b) => b.life > 0);
    for (const l of this.lightnings) l.life -= gdt;
    this.lightnings = this.lightnings.filter((l) => l.life > 0);
    this.fx.particles.update(gdt);
    this.fx.texts.update(dt);
    this.grid.update(dt);
    for (const b of this.banners) b.t += dt;
    this.banners = this.banners.filter((b) => b.t < b.life);
    // combo
    if (this.comboT > 0) { this.comboT -= gdt; if (this.comboT <= 0) this.combo = 0; }
    this.shakeT = Math.max(0, this.shakeT - dt * 1.6);
    this.flashA = Math.max(0, this.flashA - dt * 1.8);
    this.hurtA = Math.max(0, this.hurtA - dt * 1.5);
    // music intensity
    const t = this.time;
    // music follows the action: crowd size, combo and bosses can push it above the clock-based level
    const byTime = t < 20 ? 0 : t < 75 ? 1 : t < 150 ? 2 : 3;
    const byAction = this.bosses.length ? 3 : this.enemies.length > 160 || this.combo > 100 ? 3 : this.enemies.length > 80 || this.combo > 40 ? 2 : this.enemies.length > 25 ? 1 : 0;
    Audio.setIntensity(this.mode === 'bossrush' || this.duel ? 3 : Math.max(byTime, byAction));
    Audio.setDanger(this.state === 'play' && this.player.hp < this.player.st.maxHp * 0.3);
    // level up
    if (playing && this.levelQueue > 0 && !this.warning) this.openLevelUp();
    else if (playing && this.relicQueue > 0 && !this.warning && (this.relicT -= dt) <= 0) this.openRelics();
  }

  // co-op: a downed pilot is brought back by a partner hovering next to them for 3 seconds
  updateRevives(dt) {
    for (const P of this.players) {
      if (!P.down) continue;
      const helper = this.players.find((q) => !q.down && dist2(q.x, q.y, P.x, P.y) < 110 * 110);
      if (helper) P.reviveT += dt; else P.reviveT = Math.max(0, P.reviveT - dt * 0.5);
      if (P.reviveT >= 3) {
        P.down = false; P.reviveT = 0;
        P.hp = Math.round(P.st.maxHp * 0.4); P.invuln = 2.5;
        this.banners.push({ text: P.name + ' IS BACK', sub: 'REVIVED BY ' + helper.name, color: COOP_COLORS[P.idx], t: 0, life: 2, small: true });
        this.fx.particles.ring(P.x, P.y, '#3dff9e', 160, 0.5, 12);
        Audio.play('heal');
      }
    }
  }
  updateThreat(dt) {
    // only the long modes, and only once your build has come together (3+ evolved or fused weapons)
    if (this.mode !== 'endless' && this.mode !== 'gauntlet') return;
    const P = this.player;
    if (P.weapons.filter((w) => w.evo || w.fusion).length < 3) { this.thT = THREAT_WINDOW; this.thHits = 0; this.thTtk = 0; this.thN = 0; return; }
    if ((this.thT -= dt) > 0) return;
    this.thT = THREAT_WINDOW;
    const hpF = P.hp / P.st.maxHp, ttk = this.thN >= 15 ? this.thTtk / this.thN : 99;
    // two dominant windows in a row (40s) per step, never in the soft opening of a stage
    const dom = this.thHits <= 1 && hpF >= 0.7 && ttk < 0.5 && !this.bosses.length && !this.warning && this.time >= 120;
    this.thStreak = dom ? (this.thStreak || 0) + 1 : 0;
    if (dom && this.thStreak >= 2 && this.threat < THREAT_MAX) {
      this.thStreak = 0;
      this.threat++;
      this.maxThreat = Math.max(this.maxThreat, this.threat);
      this.banners.push({ text: 'THREAT ' + this.threat, sub: 'ENEMIES ADAPT · +' + this.threat * 10 + '% SCORE' + (this.threat === 4 ? ' · THEY SHOOT BACK' : ''), color: '#ff2b55', t: 0, life: 1.8, small: true });
      Audio.play('warning');
    } else if ((this.thHits >= 4 || hpF < 0.4) && this.threat > 0) {
      this.threat--;
      this.announce('THREAT EASING', '#ffae00');
    }
    this.thHits = 0; this.thTtk = 0; this.thN = 0;
  }
  weaponName(w) { return w.asc && ASCENDED[w.asc] ? ASCENDED[w.asc].name : w.fusion ? FUSIONS[w.fusion].name : WEAPONS[w.id].name; }
  // Fusion mastery (from the pilot's profile, so co-op partners agree): +10% for a mastered fusion, +10% more once ascended
  // whether a feature is unlocked for the acting pilot (missing flags: everything is on)
  feat(id) { const f = this.player && this.player.prof && this.player.prof.feat; return !f || f[id] !== false; }
  fusionMastery(f) { const m = f && this.player.prof && this.player.prof.fmast ? this.player.prof.fmast[f] || 0 : 0; return 1 + 0.1 * Math.min(2, m); }
  // record mastery in the save; the bonus starts from the next run (the profile is fixed for this one)
  masterFusion(f, tier) {
    if (!f || this.player.idx !== this.local || this.duel) return;
    const fm = Save.data.fmast || (Save.data.fmast = {});
    if ((fm[f] || 0) >= tier) return;
    fm[f] = tier;
    (this.newMastery = this.newMastery || []).push({ f, tier });
    this.banners.push({ text: (tier === 2 ? 'ASCENDED MASTERY · ' : 'FUSION MASTERED · ') + FUSIONS[f].name, sub: 'PERMANENT +10% DAMAGE WITH THIS FUSION · NEW ENGINE TRAIL', color: '#ffd23b', t: 0, life: 3, small: true });
  }
  updateLb() {
    const P = this.player;
    P.affixBy = {};
    for (const w of P.weapons) if (w.affix) { P.affixBy[w.fusion || w.id] = w.affix; if (w.asc) P.affixBy[w.asc] = w.affix; }
    this.lbMul = {};
    for (const w of this.player.weapons) {
      const lb = 1 + lbBonus(w.lb || 0), mast = this.fusionMastery(w.fusion);
      const m = lb * (w.fusion && w.evo && !this.duel ? FUSION_EVO : 1) * mast;
      if (m !== 1) this.lbMul[w.fusion || w.id] = m;
      if (w.asc) this.lbMul[w.asc] = lb * (this.duel ? 1 : FUSION_EVO) * mast;
    }
  }
  updateTimeline(dt) {
    if (this.warning > 0) {
      this.warning -= dt;
      if (this.warning <= 0) { this.spawnBoss(this.pendingBoss.id, this.pendingBoss.final); this.pendingBoss = null; this.warning = 0; }
    }
    if (this.timeline.length && this.time >= this.timeline[0].t) {
      const ev = this.timeline.shift();
      this.startBossWarning(ev.boss, ev.final);
    }
    if ((this.mode === 'main' || this.mode === 'daily' || this.mode === 'gauntlet') && this.time >= 300 && !this.finalKilled && this.state === 'play') {
      this.overload();
    }
    if (this.mode === 'endless' && this.time >= this.endless.next) {
      const i = this.endless.idx;
      const finals = ['overseer', 'hydra', 'crystal', 'singularity', 'architect', 'omega'];
      const minis = ['juggernaut', 'carrier', 'weaver', 'sentinels'];
      const final = i % 2 === 1;
      const id = final ? finals[Math.floor(i / 2) % finals.length] : minis[Math.floor(i / 2) % minis.length];
      this.startBossWarning(id, false);
      this.endless.idx++;
      this.endless.next += 120;
    }
    // Endless events: a special phase every 2 minutes from 3:00, between the boss arrivals
    if (this.mode === 'endless' && this.time >= this.endless.ev && !this.warning) {
      this.endless.ev += 120;
      const kind = ['elites', 'twin', 'dark', 'swarm'][this.endless.evIdx++ % 4];
      const P = this.player;
      if (kind === 'elites') {
        const pool = this.director.available(this.time).filter((t) => t !== 'swarmer' && t !== 'spawner');
        for (let k = 0; k < 6 + Math.floor(this.time / 300); k++) { const p = this.spawnPoint(); this.spawnEnemy(pool[k % pool.length], p.x, p.y, { elite: true }); }
        this.banners.push({ text: 'ELITE WAVE', sub: 'ELITES INBOUND · THEY DROP CHESTS', color: '#ffe23d', t: 0, life: 2.6 });
      } else if (kind === 'twin') {
        const minis = ['juggernaut', 'carrier', 'weaver', 'sentinels'];
        const a = Math.floor(Math.random() * 4), b = (a + 1 + Math.floor(Math.random() * 3)) % 4;
        this.spawnBoss(minis[a], false); this.spawnBoss(minis[b], false);
        this.banners.push({ text: 'TWIN THREAT', sub: 'TWO MINI-BOSSES AT ONCE', color: '#ff2b55', t: 0, life: 2.6 });
      } else if (kind === 'dark') {
        this.darkT = 25;
        this.banners.push({ text: 'BLACKOUT', sub: 'THE LIGHTS ARE OUT FOR 25 SECONDS', color: '#9aa6c0', t: 0, life: 2.6 });
      } else {
        this.swarmT = 20;
        this.banners.push({ text: 'SWARM', sub: 'SPAWN RATE TRIPLED FOR 20 SECONDS', color: '#ff3df2', t: 0, life: 2.6 });
      }
      Audio.play('warning');
    }
    if (this.darkT > 0) this.darkT -= dt;
    if (this.swarmT > 0) this.swarmT -= dt;
    if (this.mode === 'bossrush' && !this.boss && !this.warning && this.state === 'play' && this.rushIdx < this.rushOrder.length) {
      this.rushGap -= dt;
      if (this.rushGap <= 0 && this.levelQueue === 0) { this.startBossWarning(this.rushOrder[this.rushIdx], true); this.rushGap = 1e9; }
    }
  }

  // read this device's controls into an input record (the same shape a co-op partner sends)
  sampleLocalInput(paused = false) {
    if (paused) return NOIN;
    const pad = Input.pad, touch = Input.touch, P = this.players[this.local];
    const mv = Input.moveVector();
    const I = { mx: mv.x, my: mv.y, aim: 0, ax: 0, ay: 0, focus: false, dash: false, ult: false };
    if (touch.aimMag > 0.25) { I.aim = 1; I.ax = touch.ax; I.ay = touch.ay; }
    else if (Input.lastDevice === 'touch') I.aim = 2;
    else if (pad.connected && (Math.abs(pad.ax) + Math.abs(pad.ay) > 0.3)) { I.aim = 1; I.ax = pad.ax; I.ay = pad.ay; }
    else if (Input.lastDevice === 'pad') I.aim = 2;
    else if (this.view) { const dpr = this.dpr || 1; const [wx, wy] = this.view.toWorld(Input.mouse.x * dpr, Input.mouse.y * dpr); I.aim = 3; I.ax = wx; I.ay = wy; }
    else { I.aim = 3; I.ax = P.mx; I.ay = P.my; }
    I.focus = !!(Input.mouse.left || pad.focus || touch.aimMag > 0.92);
    I.dash = !!(Input.anyHit('Space', 'ShiftLeft', 'ShiftRight') || pad.dash || touch.dash);
    I.ult = !!(Input.mouse.rightPressed || Input.hit('KeyE') || pad.ult || touch.ult);
    return I;
  }
  updatePlayer(dt, playing) {
    const P = this.player, st = P.st;
    // buffs
    let changed = false;
    for (const k of Object.keys(P.buffs)) {
      if (P.buffs[k] > 0) { P.buffs[k] -= dt; if (P.buffs[k] <= 0) { P.buffs[k] = 0; changed = true; } }
    }
    if (changed) this.recompute();
    P.invuln = Math.max(0, P.invuln - dt);
    P.hurtT = Math.max(0, P.hurtT - dt);
    if ((!playing && this.state !== 'victory') || P.down) { P.vx *= 0.9; P.vy *= 0.9; return; }
    // duels: nobody moves during the round count-in, and Time Stop freezes the other pilot
    if (this.duel) {
      if (P.slowT > 0) P.slowT -= dt;
      if (P.stunT > 0) P.stunT -= dt;
      if (this.duelCount > 0 || this.duelOver > 0 || P.stunT > 0) { P.vx *= 0.85; P.vy *= 0.85; P.x = clamp(P.x + P.vx * dt, P.r, this.W - P.r); P.y = clamp(P.y + P.vy * dt, P.r, this.H - P.r); return; }
    }
    // aim (from this pilot's input: 1 = stick direction, 2 = auto-aim, 3 = world point)
    const I = P.input || NOIN;
    if (I.aim === 1) {
      P.aim = Math.atan2(I.ay, I.ax);
      P.mx = P.x + Math.cos(P.aim) * 320; P.my = P.y + Math.sin(P.aim) * 320;
    } else if (I.aim === 2) {
      const e = this.nearestEnemy(P.x, P.y, 700);
      if (e) { P.aim = Math.atan2(e.y - P.y, e.x - P.x); P.mx = e.x; P.my = e.y; }
    } else if (I.aim === 3) {
      P.mx = I.ax; P.my = I.ay;
      P.aim = Math.atan2(I.ay - P.y, I.ax - P.x);
    }
    // focus fire
    P.focus = !!I.focus && this.state === 'play';
    P.fireMult = (P.focus ? 1.35 : 1) * (P.slowT > 0 ? 0.6 : 1);
    // movement
    const mv = { x: I.mx || 0, y: I.my || 0 };
    if (P.chill > 0) P.chill -= dt;
    const sp = st.speed * (P.focus ? 0.62 : 1) * (P.slowT > 0 ? 0.55 : 1) * this.hazards.speedFactorAt(P.x, P.y) ** 0.5 * (P.chill > 0 ? 0.7 : 1);
    const ice = this.hazards.onIce(P.x, P.y);
    const traction = ice ? 2.2 : 14;
    P.vx += (mv.x * sp - P.vx) * Math.min(1, dt * traction);
    P.vy += (mv.y * sp - P.vy) * Math.min(1, dt * traction);
    P.tilt += ((mv.x * 0.3) - P.tilt) * Math.min(1, dt * 8);
    // dash
    if (P.dashCharges < st.dashMax) {
      P.dashT += dt;
      if (P.dashT >= st.dashCd) { P.dashT = 0; P.dashCharges++; }
    }
    if (I.dash && P.dashCharges > 0 && P.dashing <= 0 && this.state === 'play') {
      let dx = mv.x, dy = mv.y;
      if (!dx && !dy) { dx = Math.cos(P.aim); dy = Math.sin(P.aim); }
      const l = Math.hypot(dx, dy) || 1;
      P.dashVx = dx / l * 1150; P.dashVy = dy / l * 1150;
      P.dashing = 0.17; P.invuln = Math.max(P.invuln, 0.3);
      P.dashCharges--;
      if (this.hasRelic('r_phase')) { this.src = 'relic'; this.explode(P.x, P.y, 150 * P.st.area, P.st.dmg * 45, '#22e4ff', { knock: 500, noSound: true }); this.src = 'other'; }
      if (P.idx === this.local) { Save.data.stats.dashes++; this.dashCount++; }
      Audio.play('dash');
      this.grid.impulse(P.x, P.y, 600, 180);
      this.fx.particles.burst(P.x, P.y, P.trailC || this.ship.color, 12, 260, 0.35, 3);
    }
    // ultimate: charge budget refills over time, so a full bar always takes a while however fast you kill
    if (P.ultLock > 0) P.ultLock -= dt;
    else P.ultBudget = Math.min(ULT_BURST, (P.ultBudget ?? ULT_BURST) + dt * (100 / ULT_MIN_FILL) * st.ultRate);
    if (I.ult && P.ult >= 100 && this.state === 'play') {
      P.ult = 0;
      P.ultLock = ULT_LOCK; P.ultBudget = 0;
      if (P.idx === this.local) { Save.data.stats.ults++; this.ultCount++; }
      this.src = 'ult';
      ULTS[this.ship.ult.id](this);
      this.src = 'other';
      if (this.duel) {
        // world-wide ultimates turn against the other pilot: Time Stop freezes them, Phase Shift slows them
        const foe = this.players[1 - P.idx];
        if (this.timestop > 0) { foe.stunT = Math.max(foe.stunT || 0, 2.2); this.timestop = 0; }
        if (this.slowmo > 0) { foe.slowT = 4; this.slowmo = 0; }
      }
      Audio.play('ult');
      this.shake(0.6);
      this.banners.push({ text: this.ship.ult.name, color: this.ship.color, t: 0, life: 1.4, small: true });
    }
    let vx = P.vx, vy = P.vy;
    if (P.dashing > 0) {
      P.dashing -= dt; vx = P.dashVx; vy = P.dashVy;
      if (Math.random() < 0.9) P.trail.push({ x: P.x, y: P.y, a: P.aim, t: 0.25 });
    }
    // recoil and external forces
    vx += P.kickX + P.ex; vy += P.kickY + P.ey;
    P.kickX *= Math.pow(0.001, dt); P.kickY *= Math.pow(0.001, dt);
    if (P.recoil) P.recoil = P.recoil < 0.01 ? 0 : P.recoil * Math.pow(0.0004, dt);
    P.ex = 0; P.ey = 0;
    P.x = clamp(P.x + vx * dt, P.r, this.W - P.r);
    P.y = clamp(P.y + vy * dt, P.r, this.H - P.r);
    for (const tr of P.trail) tr.t -= dt;
    P.trail = P.trail.filter((t) => t.t > 0);
    // regen
    if (st.regen > 0 && P.hp < st.maxHp) P.hp = Math.min(st.maxHp, P.hp + st.regen * dt * (this.duel ? 0.4 : 1));
    // engine particles
    const spd = Math.hypot(P.vx, P.vy);
    if (spd > 40 && Math.random() < 0.8) {
      const ba = Math.atan2(P.vy, P.vx) + Math.PI;
      this.fx.particles.add(P.x + Math.cos(ba) * 12, P.y + Math.sin(ba) * 12, Math.cos(ba + rand(-0.3, 0.3)) * 160, Math.sin(ba + rand(-0.3, 0.3)) * 160, 0.3, 2.5, P.trailC || this.ship.color, 0, 0.9);
    }
    if (spd > 60 && Math.random() < 0.25) this.grid.impulse(P.x, P.y, 40, 90);
    // weapons
    if (this.state === 'play') for (const w of P.weapons) {
      // an Ascended weapon replaces its fusion outright: one new three-way weapon
      if (w.asc && ASCENDED[w.asc]) { this.src = w.asc; ASCENDED[w.asc].update(this, w, dt); }
      else if (w.fusion) { this.src = w.fusion; FUSIONS[w.fusion].update(this, w, dt); } else { this.src = w.id; WEAPONS[w.id].update(this, w, dt); }
    }
    this.src = 'other';
  }

  updateEnemies(edt, gdt) {
    const P = this.player;
    this.hash.clear();
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead) continue;
      if (e.flash > 0) e.flash -= gdt;
      if (e.invulnT > 0) e.invulnT -= gdt;
      if (e.boss) { if (e.bucket) e.bucket = Math.max(0, e.bucket - e.maxHp * (e.final ? 0.04 : 0.07) * (e.final ? this.diff.bossCap || 1 : 1) * gdt); if (e.resist > 0) e.resist -= gdt; }
      if (e.spawnT > 0) { e.spawnT -= gdt; if (!e.boss) { this.hash.insert(e); } continue; }
      // burn
      if (e.burnT > 0) {
        e.burnT -= gdt;
        e.burnAcc += e.burn * gdt;
        if (e.burnAcc >= 4 || e.burnT <= 0) {
          const amt = e.burnAcc; e.burnAcc = 0;
          this.src = e.burnSrc || 'other';
          if (this.multi && e.burnOwner) this.player = e.burnOwner;
          this.damage(e, amt, { crit: false, color: e.plasma ? '#4bd2ff' : '#ff9a3d', noText: amt < 3 });
          this.src = 'other';
          if (Math.random() < 0.5) this.fx.particles.add(e.x + rand(-e.r, e.r), e.y + rand(-e.r, e.r), 0, -60, 0.4, 3, e.plasma ? '#4bd2ff' : '#ff7b1c', 0, 0.95);
          if (e.dead) continue;
        }
      }
      if (e.avatar) { const Q = this.players[e.owner]; e.x = Q.x; e.y = Q.y; e.vx = Q.vx; e.vy = Q.vy; e.chill = 0; this.hash.insert(e); continue; }
      if (e.stun > 0) e.stun -= edt;
      // mutations: regeneration and return fire
      if (this.mutCount && !e.boss) {
        const rg = this.mutRank('regenerating');
        if (rg && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.015 * rg * edt);
        if (e.gunner && e.spawnT <= 0 && e.stun <= 0) {
          e.gunT -= edt;
          if (e.gunT <= 0) {
            e.gunT = Math.max(1.4, 3.6 - 0.25 * this.mutRank('gunners')) * rand(0.85, 1.15);
            const T = this.nearestPlayer(e.x, e.y);
            if (T && dist2(e.x, e.y, T.x, T.y) < 700 * 700) this.enemyShot(e.x, e.y, angleTo(e.x, e.y, T.x, T.y), 190, { dmg: e.dmg * 0.55, color: '#ffae00', r: 6 });
          }
        }
      }
      if (hasAffix(e, 'warden')) {
        e.wardT -= edt;
        if (e.wardT <= 0) { e.wardT = 5; e.shield = Math.max(e.shield, e.maxHp * 0.25); this.fx.particles.ring(e.x, e.y, '#3dfff2', e.r * 2.2, 0.4, 4); }
      }
      if (hasAffix(e, 'swift') && Math.random() < 0.4) this.fx.particles.add(e.x, e.y, 0, 0, 0.25, e.r * 0.45, '#22e4ff', 0, 0.9);
      const frost = this.hazards.frost.length ? this.hazards.speedFactorAt(e.x, e.y) : 1;
      if (e.chill > 0) e.chill -= edt;
      if (e.fac) this.updateFaction(e, edt);
      if (e.dead) continue;
      const dt = edt * frost * (e.chill > 0 ? (e.boss ? 0.85 : 0.6) : 1) * (e.rage > 0 ? 1.5 : 1);
      if (dt > 0 && e.stun <= 0) {
        if (this.multi) this.player = this.nearestPlayer(e.x, e.y);
        if (e.boss) { BOSS_AI[e.bossId].update(this, e, dt); if (e.variant) variantUpdate(this, e, dt); }
        else if (e.type === 'shard') shardAI(this, e, dt);
        else AI[e.type](this, e, dt);
      }
      if (e.dead) continue;
      e.x += (e.vx + e.kx) * dt; e.y += (e.vy + e.ky) * dt;
      const kd = Math.pow(0.0005, gdt);
      e.kx *= kd; e.ky *= kd;
      if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx) * 0.5; } else if (e.x > this.W - e.r) { e.x = this.W - e.r; e.vx = -Math.abs(e.vx) * 0.5; }
      if (e.y < e.r) { e.y = e.r; e.vy = Math.abs(e.vy) * 0.5; } else if (e.y > this.H - e.r) { e.y = this.H - e.r; e.vy = -Math.abs(e.vy) * 0.5; }
      if (!e.noBody && !e.hidden) this.hash.insert(e);
      if (e.parts) for (const p of e.parts) this.hash.insert(p);
    }
    // separation (cheap, half the enemies per frame)
    const parity = (this._sep = (this._sep || 0) ^ 1);
    for (let i = parity; i < list.length; i += 2) {
      const e = list[i];
      if (e.dead || e.boss || e.spawnT > 0) continue;
      this.hash.query(e.x, e.y, e.r, (o) => {
        if (o === e || o.boss || o.isPart || o.dead) return;
        const dx = e.x - o.x, dy = e.y - o.y, d2 = dx * dx + dy * dy, rr = e.r + o.r;
        if (d2 < rr * rr && d2 > 0.01) {
          const d = Math.sqrt(d2), push = (rr - d) * 0.25;
          e.x += dx / d * push; e.y += dy / d * push;
        }
      });
    }
    // player contact
    if (this.state === 'play') this.eachPlayer((P) => {
      this.hash.query(P.x, P.y, P.r + 10, (e) => {
        const tg = e.parent || e;
        if (tg.dead || tg.spawnT > 0 || tg.hidden || tg.avatar) return;
        if (dist2(P.x, P.y, e.x, e.y) < (P.r * 0.8 + e.r) ** 2) {
          if (P.st.ram && tg.hitT && (tg.hitT.ram || 0) <= this.time) {
            tg.hitT.ram = this.time + 0.3;
            this.src = 'ram';
            this.damage(e, 16 * P.st.dmg * (1 + this.time / 90), { knock: 420, color: '#3dff9e' });
            this.src = 'other';
            this.fx.particles.burst(e.x, e.y, '#3dff9e', 6, 220, 0.25, 2.5);
          }
          this.hurtPlayer(tg.dmg, e.x, e.y);
          if (tg.fac === 'frost') P.chill = 1.5;
          if (!tg.boss && !tg.heavy) { const a = angleTo(P.x, P.y, tg.x, tg.y); tg.kx += Math.cos(a) * 300; tg.ky += Math.sin(a) * 300; }
        }
      });
    });
    if (list.some((e) => e.dead)) this.enemies = list.filter((e) => !e.dead);
  }

  updateBullets(dt) {
    const list = this.bullets;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.dead) continue;
      if (this.multi) this.player = b.owner;
      if (b.delay > 0) { b.delay -= dt; b.x = this.player.x; b.y = this.player.y; continue; }
      this.src = b.src;
      b.life -= dt;
      if (b.homing) {
        if (!b.target || b.target.dead) {
          const e = this.nearestEnemy(b.x, b.y, 700);
          b.target = e ? (e.parent || e) : null;
        }
        if (b.target) {
          const ta = Math.atan2(b.target.y - b.y, b.target.x - b.x);
          let ca = Math.atan2(b.vy, b.vx);
          let d = ta - ca; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
          ca += clamp(d, -b.homing * dt, b.homing * dt);
          const sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(ca) * sp; b.vy = Math.sin(ca) * sp;
        }
      }
      if (b.accel) {
        const sp = Math.hypot(b.vx, b.vy) || 1;
        const ns = Math.min(b.maxSpeed || 9999, sp + b.accel * dt);
        b.vx *= ns / sp; b.vy *= ns / sp;
      }
      if (b.drag !== 1) { const d = Math.pow(b.drag, dt * 60); b.vx *= d; b.vy *= d; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.grow) b.r = b.r0 + b.grow * (1 - b.life / b.max);
      if (b.trail && Math.random() < 0.8) this.fx.particles.add(b.x, b.y, -b.vx * 0.1 + rand(-30, 30), -b.vy * 0.1 + rand(-30, 30), 0.35, 2.5, b.color, 0, 0.9);
      if (b.shape === 'flame' && Math.random() < 0.5) this.fx.particles.add(b.x, b.y, b.vx * 0.3, b.vy * 0.3, 0.25, b.r * 0.45, Math.random() < 0.5 ? b.color : (b.plasma ? '#bff0ff' : '#ffd23b'), 0, 0.9);
      if (b.x < -50 || b.y < -50 || b.x > this.W + 50 || b.y > this.H + 50) b.life = 0;
      // collision
      if (b.life > 0 && this.crates.length) for (const c of this.crates) if (!c.dead && dist2(b.x, b.y, c.x, c.y) < (b.r + 18) ** 2 && !(b.hitCrates && b.hitCrates.includes(c))) { (b.hitCrates ||= []).push(c); this.hitCrate(c, 1); }
      if (b.life > 0) {
        this.hash.query(b.x, b.y, b.r, (e) => {
          const tg = e.parent || e;
          if (tg.dead || tg.spawnT > 0 || tg.hidden) return;
          if (dist2(b.x, b.y, e.x, e.y) > (b.r + e.r) ** 2) return;
          if (b.hit && b.hit.includes(tg.id)) return;
          if (b.explode) {
            this.explode(b.x, b.y, b.explode.r, b.explode.dmg, b.color);
            b.life = 0; b.exploded = true;
            return false;
          }
          this.damage(e, b.dmg, { knock: b.shape === 'flame' ? 30 : 90, kx: b.vx / (Math.hypot(b.vx, b.vy) || 1), ky: b.vy / (Math.hypot(b.vx, b.vy) || 1), burn: b.burn, plasma: b.plasma, noText: b.shape === 'flame' && Math.random() < 0.7 });
          if (b.onHit) b.onHit(this, b, e);
          if (b.shape !== 'flame') this.fx.particles.burst(b.x, b.y, b.color, 3, 160, 0.2, 2);
          if (b.pierce > 0) { b.pierce--; (b.hit || (b.hit = [])).push(tg.id); }
          else { b.life = 0; return false; }
        });
      }
      if (b.life <= 0) {
        b.dead = true;
        if (b.explode && !b.exploded) this.explode(b.x, b.y, b.explode.r, b.explode.dmg, b.color);
        if (b.onEnd && !b.noEnd) b.onEnd(this, b);
      }
    }
    if (list.some((b) => b.dead)) this.bullets = list.filter((b) => !b.dead);
    this.player = this.players[0];
  }

  updateEnemyBullets(dt) {
    const alive = this.alive();
    for (const b of this.enemyBullets) {
      if (b.dead) continue;
      b.life -= dt;
      if (b.orbit) {
        const o = b.orbit;
        o.ang += o.w * dt; o.rad += o.vr * dt;
        b.x = o.cx + Math.cos(o.ang) * o.rad; b.y = o.cy + Math.sin(o.ang) * o.rad;
      } else {
        if (b.homing) {
          const P = this.nearestPlayer(b.x, b.y);
          const ta = Math.atan2(P.y - b.y, P.x - b.x);
          let ca = Math.atan2(b.vy, b.vx);
          let d = ta - ca; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
          ca += clamp(d, -b.homing * dt, b.homing * dt);
          const sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(ca) * sp; b.vy = Math.sin(ca) * sp;
        }
        b.x += b.vx * dt; b.y += b.vy * dt;
      }
      if (b.x < -40 || b.y < -40 || b.x > this.W + 40 || b.y > this.H + 40 || b.life <= 0) { b.dead = true; continue; }
      // player collision (hitbox smaller than visuals)
      for (const P of alive) {
      if (b.dead) break;
      const hr = b.r * 0.75 + P.r * 0.55;
      if (dist2(b.x, b.y, P.x, P.y) < hr * hr) {
        this.player = P;
        if (P.buffs.aegis > 0) {
          b.dead = true;
          const a = Math.atan2(b.y - P.y, b.x - P.x);
          this.addBullet({ x: b.x, y: b.y, a, speed: 700, dmg: P.st.dmg * 25, r: 6, pierce: 2, life: 1, color: '#3dff9e', shape: 'dot', size: 5 });
          continue;
        }
        if (P.invuln <= 0 && P.dashing <= 0 && this.state === 'play') { b.dead = true; this.hurtPlayer(b.dmg, b.x, b.y); }
      }
      }
    }
    this.player = this.players[0];
    if (this.enemyBullets.some((b) => b.dead)) this.enemyBullets = this.enemyBullets.filter((b) => !b.dead);
  }

  updateHazardsObjs(dt) {
    const P = this.player;
    // lasers
    for (const l of this.lasers) {
      if (l.dead) continue;
      if (l.owner && l.owner.dead) { l.dead = true; continue; }
      l.t += dt;
      if (l.t > l.warn && l.rot) l.a += l.rot * dt;
      const [x1, y1, x2, y2] = this.laserSeg(l);
      if (l.t > l.warn && l.t < l.warn + l.dur) {
        this.eachPlayer((P) => { if (segDist2(P.x, P.y, x1, y1, x2, y2) < (l.w * 0.4 + P.r * 0.6) ** 2) this.hurtPlayer(l.dmg, P.x, P.y); });
        if (Math.random() < 0.3) { const k = Math.random(); this.fx.particles.add(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, rand(-80, 80), rand(-80, 80), 0.3, 3, l.color, 0); }
      }
      if (l.t > l.warn + l.dur && !l.persist) l.dead = true;
    }
    this.lasers = this.lasers.filter((l) => !l.dead);
    // warn zones
    for (const z of this.warnZones) {
      z.t += dt;
      if (z.t >= z.delay && !z.done) {
        z.done = true;
        this.eachPlayer((P) => { if (dist2(z.x, z.y, P.x, P.y) < (z.r + P.r * 0.5) ** 2) this.hurtPlayer(z.dmg, z.x, z.y); });
        if (z.hurtEnemies) { this.src = typeof z.hurtEnemies === 'string' ? z.hurtEnemies : 'meteor'; this.explode(z.x, z.y, z.r, 70 * this.hpScale, '#ff9a3d', { noText: false }); this.src = 'other'; }
        this.fx.particles.burst(z.x, z.y, z.color, 14, 360, 0.45, 4);
        this.grid.impulse(z.x, z.y, 400, z.r * 2);
        Audio.play('explode', 0.6);
      }
    }
    this.warnZones = this.warnZones.filter((z) => z.t < z.delay + 0.3);
    for (const z of this.warnLines) {
      z.t += dt;
      if (z.t >= z.delay && !z.done) {
        z.done = true;
        this.eachPlayer((P) => { if (segDist2(P.x, P.y, z.x1, z.y1, z.x2, z.y2) < (z.w / 2 + P.r * 0.5) ** 2) this.hurtPlayer(z.dmg, P.x, P.y); });
        if (z.hurtEnemies) this.beamHit(z.x1, z.y1, z.x2, z.y2, z.w, 60 * this.hpScale * 0.5, { crit: false, color: '#ff9a3d', noText: true });
        for (let i = 0; i < 18; i++) { const k = Math.random(); this.fx.particles.add(z.x1 + (z.x2 - z.x1) * k, z.y1 + (z.y2 - z.y1) * k, rand(-60, 60), rand(-260, -60), 0.6, 5, Math.random() < 0.5 ? z.color : '#ffd23b', 0, 0.94); }
        this.grid.impulse((z.x1 + z.x2) / 2, (z.y1 + z.y2) / 2, 500, 300);
        this.shake(0.15);
        Audio.play('explode', 0.8);
      }
    }
    this.warnLines = this.warnLines.filter((z) => z.t < z.delay + 0.45);
  }
  laserSeg(l) {
    if (l.seg) return l.seg;
    const ox = l.owner ? l.owner.x : l.x, oy = l.owner ? l.owner.y : l.y;
    return [ox, oy, ox + Math.cos(l.a) * l.len, oy + Math.sin(l.a) * l.len];
  }

  // ---------------- Supply crates ----------------
  // Crates drop in around the player every so often. Shoot or ram them to break them open.
  updateCrates(dt) {
    const al = this.alive(), P = al.length > 1 ? al[Math.floor(Math.random() * al.length)] : (al[0] || this.player);
    if (this.mode !== 'bossrush') {
      this.crateT -= dt;
      const alive = this.crates.filter((c) => !c.dead).length;
      if (this.crateT <= 0) {
        this.crateT = rand(17, 23) * (this.diff.id === 'normal' ? 1 : 1.25);
        if (alive < 3) {
          let x, y;
          for (let i = 0; i < 10; i++) {
            const a = rand(0, TAU), d = rand(320, 560);
            x = clamp(P.x + Math.cos(a) * d, 80, this.W - 80); y = clamp(P.y + Math.sin(a) * d, 80, this.H - 80);
            if (dist2(x, y, P.x, P.y) > 250 * 250) break;
          }
          this.crates.push({ x, y, hp: 3, t: 0, hitT: 0, dead: false });
          this.fx.particles.ring(x, y, '#ffae00', 120, 0.5, 8);
          if ((this.cratesSeen = (this.cratesSeen || 0) + 1) <= 2) this.fx.texts.add(x, y - 34, 'SUPPLY CRATE', '#ffae00', 14, 2.5, -10);
        }
      }
    }
    for (const c of this.crates) {
      if (c.dead) continue;
      c.t += dt;
      if (c.hitT > 0) c.hitT -= dt;
      this.eachPlayer((Q) => { if (!c.dead && dist2(c.x, c.y, Q.x, Q.y) < (Q.r + 22) ** 2) this.hitCrate(c, 99); });
      if (c.t > 60) { c.dead = true; this.fx.particles.burst(c.x, c.y, '#ffae00', 8, 120, 0.4, 2); }
    }
    this.crates = this.crates.filter((c) => !c.dead);
  }
  hitCrate(c, n) {
    if (c.dead) return;
    c.hp -= n; c.hitT = 0.12;
    if (c.hp > 0) { Audio.play('hit', 0.6); return; }
    c.dead = true;
    this.crateCount = (this.crateCount || 0) + 1;
    this.fx.particles.debris(c.x, c.y, '#ffae00', 8, 320, 10);
    this.fx.particles.burst(c.x, c.y, '#ffd23b', 18, 300, 0.45, 3.5);
    this.grid.impulse(c.x, c.y, 300, 180);
    Audio.play('crate');
    // the drop leans towards what you need: low hull means repair kits
    const P = this.player;
    const low = 1 - P.hp / P.st.maxHp;
    const W = [['heal', this.mod === 'vampire' ? 0 : 30 + low * 70], ['magnet', 22], ['bomb', 16], ['coins', 20]];
    let roll = Math.random() * W.reduce((s, w) => s + w[1], 0), type = 'coins';
    for (const [t, w] of W) { roll -= w; if (roll <= 0) { type = t; break; } }
    this.dropPickup(type, c.x, c.y, { life: 40, speed: 60, n: type === 'coins' ? 3 + Math.floor(Math.random() * 3) : undefined });
  }

  updatePickups(dt) {
    let xpCount = 0;
    for (const g of this.pickups) {
      if (g.dead) continue;
      const P = this.multi ? this.nearestPlayer(g.x, g.y) : this.player, st = P.st, pr2 = st.pickup * st.pickup;
      this.player = P;
      g.t += dt;
      if (g.type === 'xp') xpCount++;
      g.vx *= Math.pow(0.02, dt); g.vy *= Math.pow(0.02, dt);
      const d2 = dist2(g.x, g.y, P.x, P.y);
      if (!g.mag && (d2 < pr2 || (g.type === 'chest' && d2 < 90 * 90)) && g.t > 0.25 && this.state === 'play') g.mag = true;
      if (g.mag) {
        const d = Math.sqrt(d2) || 1;
        g.ms = (g.ms || 250) + 1400 * dt;
        g.vx = (P.x - g.x) / d * g.ms; g.vy = (P.y - g.y) / d * g.ms;
      }
      g.x += g.vx * dt; g.y += g.vy * dt;
      if (d2 < (P.r + 14) ** 2 && g.t > 0.15 && (this.state === 'play')) {
        g.dead = true;
        this.collect(g);
      }
      if (g.life !== undefined) { g.life -= dt; if (g.life <= 0) g.dead = true; }
    }
    // merge excess XP gems into fewer big ones
    if (xpCount > 200) {
      let acc = 0, ax = 0, ay = 0, n = 0;
      for (const g of this.pickups) {
        if (g.type !== 'xp' || g.mag || g.dead) continue;
        if (n < 80) { acc += g.value; ax += g.x; ay += g.y; n++; g.dead = true; }
      }
      if (n) this.dropXp(ax / n, ay / n, acc);
    }
    this.pickups = this.pickups.filter((g) => !g.dead);
    this.player = this.players[0];
  }
  collect(g) {
    const P = this.player;
    switch (g.type) {
      case 'xp': this.gainXp(g.value); Audio.play('xp', Math.min(24, this.combo / 6)); break;
      case 'coin': this.coins += 1; Audio.play('coin'); break;
      case 'heal': this.heal(P.st.maxHp * [0.35, 0.2, 0.08][this.hx('scarcity')]); break;
      case 'coins': this.coins += g.n || 3; Audio.play('coin'); this.fx.texts.add(P.x, P.y - 24, '+' + (g.n || 3), '#ffd23b', 15, 0.9); break;
      case 'magnet': for (const o of this.pickups) if (o.type === 'xp' || o.type === 'coin') o.mag = true; Audio.play('shield'); this.announce('MAGNET', '#c03dff'); break;
      case 'bomb':
        for (const e of this.enemies) {
          if (e.dead || e.spawnT > 0) continue;
          if (this.multi ? Math.abs(e.x - P.x) > 900 || Math.abs(e.y - P.y) > 520 : this.view && !this.view.visible(e.x, e.y, 0)) continue;
          if (e.boss) this.damage(e, e.maxHp * 0.03, { crit: false });
          else this.damage(e, e.hp + e.shield + 1, { crit: false, noText: true });
        }
        this.clearBullets(P.x, P.y, 1400);
        this.flash('#ffffff', 0.45); this.shake(0.6); this.grid.impulse(P.x, P.y, 2500, 1000);
        Audio.play('bigboom');
        this.announce('BOMB', '#ffffff');
        break;
      case 'chest': this.openChest(g.big); break;
    }
  }

  // ---------------- Rendering ----------------
  render(ctx, cw, ch, dpr) {
    // online: draw the local ship where its pending inputs are taking it (the shared sim runs a few ticks behind)
    const P0 = this.player, pr = this.net && this.net.predict && this.state === 'play' ? this.net.predict(P0) : null;
    if (!pr) return this.renderScene(ctx, cw, ch, dpr);
    const keep = [P0.x, P0.y, P0.aim, P0.mx, P0.my];
    // ease the drawn ship back onto the simulated one if they drift (a knockback, a wall)
    const k = this.predK = Math.min(1, (this.predK ?? 1) + 0.1);
    P0.x += (pr.x - P0.x) * k; P0.y += (pr.y - P0.y) * k;
    const I = this.net.lastIn;
    if (I && I.aim === 3) { P0.mx = I.ax; P0.my = I.ay; P0.aim = Math.atan2(I.ay - P0.y, I.ax - P0.x); }
    else if (I && I.aim === 1) P0.aim = Math.atan2(I.ay, I.ax);
    try { this.renderScene(ctx, cw, ch, dpr); } finally { [P0.x, P0.y, P0.aim, P0.mx, P0.my] = keep; }
  }
  renderScene(ctx, cw, ch, dpr) {
    this.dpr = dpr;
    const P = this.player;
    // camera
    const zoom = Math.sqrt((cw * ch) / (1500 * 860));
    const vw = cw / zoom, vh = ch / zoom;
    let tx = P.x + (P.mx - P.x) * 0.12, ty = P.y + (P.my - P.y) * 0.12;
    const margin = 120;
    tx = this.W + margin * 2 > vw ? clamp(tx, vw / 2 - margin, this.W - vw / 2 + margin) : this.W / 2;
    ty = this.H + margin * 2 > vh ? clamp(ty, vh / 2 - margin, this.H - vh / 2 + margin) : this.H / 2;
    this.camX += (tx - this.camX) * 0.12; this.camY += (ty - this.camY) * 0.12;
    const sh = this.shakeT * this.shakeT * 26 * dpr;
    const sx = (Math.random() * 2 - 1) * sh, sy = (Math.random() * 2 - 1) * sh;
    if (!this.view) this.view = new View(ctx);
    const view = this.view;
    view.ctx = ctx;
    view.set(this.camX, this.camY, zoom, cw, ch, sx, sy);
    setRenderScale(zoom);
    // background: deep space outside, the painted arena floor inside
    drawStars(ctx, cw, ch, this.camX, this.camY, zoom, this.arena.c1);
    if (!this.floor) this.floor = new Floor(this.arena, this.W, this.H);
    ctx.globalCompositeOperation = 'source-over';
    this.floor.draw(view);
    ctx.globalCompositeOperation = 'lighter';
    const pulse = this.boss && this.boss.final ? (Math.sin(this.time * 6) * 0.5 + 0.5) * 0.4 : 0;
    this.grid.draw(view, this.arena.grid, this.arena.c2, pulse);
    this.hazards.drawGround(view);
    // warn zones / lines
    view.apply();
    for (const z of this.warnZones) {
      const k = Math.min(1, z.t / z.delay);
      if (!z.done) {
        ctx.strokeStyle = z.color; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(z.t * 30) * k; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 0.25; ctx.fillStyle = z.color;
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r * k, 0, TAU); ctx.fill();
      } else {
        const f = 1 - (z.t - z.delay) / 0.3;
        ctx.globalAlpha = Math.max(0, f); ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    for (const z of this.warnLines) {
      const k = Math.min(1, z.t / z.delay);
      ctx.lineCap = 'round';
      if (!z.done) {
        ctx.strokeStyle = z.color; ctx.globalAlpha = 0.18 + 0.12 * Math.sin(z.t * 25);
        ctx.lineWidth = z.w; ctx.beginPath(); ctx.moveTo(z.x1, z.y1); ctx.lineTo(z.x2, z.y2); ctx.stroke();
        ctx.globalAlpha = 0.9; ctx.lineWidth = 3 + k * 4;
        ctx.beginPath(); ctx.moveTo(z.x1, z.y1); ctx.lineTo(z.x1 + (z.x2 - z.x1) * k, z.y1 + (z.y2 - z.y1) * k); ctx.stroke();
      } else {
        const f = 1 - (z.t - z.delay) / 0.45;
        ctx.globalAlpha = Math.max(0, f); ctx.strokeStyle = '#ffd23b'; ctx.lineWidth = z.w * 1.2;
        ctx.beginPath(); ctx.moveTo(z.x1, z.y1); ctx.lineTo(z.x2, z.y2); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = z.w * 0.4; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // pickups
    const gemCols = ['#3dc8ff', '#3dff9e', '#ffe23d', '#ff3d5a'];
    ctx.globalCompositeOperation = 'source-over';
    for (const c of this.crates) {
      if (!view.visible(c.x, c.y, 60)) continue;
      const k = (c.t * 0.8) % 1;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - k) * 0.5; view.sprite(glowSprite('ring', '#ffae00', 22 + k * 30, { lw: 2, blur: 6, fill: 0, core: false }), c.x, c.y, 0); ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      const sq = c.hitT > 0 ? 1 + c.hitT * 1.5 : 1;
      view.sprite(crateSprite(16), c.x + (c.hitT > 0 ? rand(-2, 2) : 0), c.y, Math.sin(c.t * 1.5) * 0.08, sq);
      if (c.hitT > 0) { ctx.globalAlpha = c.hitT * 5; view.sprite(glowSprite('square', '#ffffff', 16, { lw: 3, fill: 0.9 }), c.x, c.y, Math.PI / 4); ctx.globalAlpha = 1; }
      ctx.globalCompositeOperation = 'lighter';
      view.sprite(dotSprite(Math.floor(c.t * 2) % 2 ? '#ffae00' : '#ff3d3d', 3), c.x, c.y - 20, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const g of this.pickups) {
      if (!view.visible(g.x, g.y, 30)) continue;
      if (g.type === 'xp') { ctx.globalCompositeOperation = 'source-over'; view.sprite(gemSprite(gemCols[g.tier], 5 + g.tier * 2), g.x, g.y + Math.sin(g.t * 4 + g.x) * 2, Math.sin(g.t * 2 + g.y) * 0.25); ctx.globalCompositeOperation = 'lighter'; }
      else if (g.type === 'coin') { ctx.globalCompositeOperation = 'source-over'; view.stretch(pickupSprite('coin', 7), g.x, g.y, 0, Math.max(0.15, Math.abs(Math.cos(g.t * 4))), 1); ctx.globalCompositeOperation = 'lighter'; }
      else if (g.type === 'heal' || g.type === 'magnet' || g.type === 'bomb' || g.type === 'coins') {
        // field items: bob, pulse a ground ring, blink when about to vanish
        if (g.life < 4 && Math.floor(g.life * 6) % 2) continue;
        const col = g.type === 'heal' ? '#3dff9e' : g.type === 'magnet' ? '#c03dff' : g.type === 'bomb' ? '#ff7b1c' : '#ffd23b';
        const k = (g.t * 1.2) % 1;
        ctx.globalAlpha = (1 - k) * 0.6; view.sprite(glowSprite('ring', col, 10 + k * 18, { lw: 2, blur: 6, fill: 0, core: false }), g.x, g.y, 0); ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        view.sprite(pickupSprite(g.type === 'coins' ? 'coin' : g.type, g.type === 'coins' ? 10 : 12), g.x, g.y - 3 + Math.sin(g.t * 4) * 3, Math.sin(g.t * 2.5) * 0.12);
        ctx.globalCompositeOperation = 'lighter';
      }
      else if (g.type === 'chest') {
        const s = g.big ? 1.4 : 1;
        view.sprite(dotSprite('#ffe23d', 14 * s), g.x, g.y, 0, 1 + Math.sin(g.t * 4) * 0.15);
        view.sprite(glowSprite('square', '#ffe23d', 16 * s, { lw: 3.5, fill: 0.4 }), g.x, g.y, Math.sin(g.t * 2) * 0.2 + Math.PI / 4);
      }
    }
    // objects
    this.frameNo = (this.frameNo || 0) + 1;
    for (const o of this.objs) o.draw && o.draw(view);
    // enemies
    ctx.globalCompositeOperation = 'source-over';
    for (const e of this.enemies) {
      if (e.dead || e.avatar) continue;
      if (e.boss) continue;
      if (!view.visible(e.x, e.y, e.r * 2)) continue;
      if (e.warnLine) {
        view.apply();
        ctx.strokeStyle = e.color; ctx.globalAlpha = 0.35 + 0.3 * Math.sin(this.time * 40); ctx.lineWidth = e.warnLine.thin ? 1.5 : 3;
        ctx.setLineDash(e.warnLine.thin ? [] : [10, 8]);
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + Math.cos(e.warnLine.a) * e.warnLine.len, e.y + Math.sin(e.warnLine.a) * e.warnLine.len); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      if (e.spawnT > 0) {
        const k = 1 - e.spawnT / 0.45;
        ctx.globalAlpha = k * 0.6;
        view.sprite(this.enemyImg(e, e.color), e.x, e.y, e.angle, 0.3 + k * 0.7);
        ctx.globalAlpha = 1;
        view.sprite(dotSprite(e.color, 6), e.x, e.y, 0, (1 - k) * 2.5);
        continue;
      }
      this.drawTelegraph(e, view);
      if (e.fade < 1) ctx.globalAlpha = Math.max(0.1, e.fade);
      if (e.elite) {
        const ac = AFFIXES[e.affix] ? AFFIXES[e.affix].color : e.color;
        ctx.globalCompositeOperation = 'lighter';
        view.sprite(dotSprite(ac, e.r * 0.9), e.x, e.y, 0, 1 + Math.sin(this.time * 6 + e.seed * 9) * 0.1);
        ctx.globalCompositeOperation = 'source-over';
      }
      const col = e.flash > 0 ? '#ffffff' : e.color;
      if (e.fac) {
        // faction ring (red pulse when the Bloodpack is enraged); Phase Cult members fade out while cloaked
        const FT = FACTION_TRAITS[e.fac];
        if (e.cloaked) ctx.globalAlpha = 0.14;
        view.sprite(glowSprite('orb', e.rage > 0 ? '#ff2b2b' : FT.color, e.r + 6, { lw: e.rage > 0 ? 3 : 1.5, fill: 0, core: false }), e.x, e.y, 0);
      }
      view.sprite(this.enemyImg(e, col), e.x, e.y, e.angle);
      if (e.cloaked) ctx.globalAlpha = 1;
      const core = enemyCore(e.type);
      if (core) {
        // animated reactor core: pulses faster as the enemy gets hurt
        const hurt = 1 - e.hp / e.maxHp, ph = this.time * (5 + hurt * 10) + e.seed * 9;
        const ca = e.angle || 0, cx = e.x + Math.cos(ca) * core[0] * e.r, cy = e.y + Math.sin(ca) * core[0] * e.r;
        ctx.globalCompositeOperation = 'lighter';
        view.sprite(dotSprite(hurt > 0.5 ? '#ffffff' : e.color, Math.max(2, core[2] * e.r)), cx, cy, 0, 0.85 + Math.sin(ph) * 0.2);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (e.shield > 0) view.sprite(glowSprite('orb', '#3dfff2', e.r + 7, { lw: 2, fill: 0.06, core: false }), e.x, e.y, 0);
      if (e.elite && AFFIXES[e.affix]) {
        const [sx, sy] = view.toScreen(e.x, e.y + e.r * 1.7);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = `700 ${Math.round(10 * view.z)}px "JetBrains Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(AFFIXES[e.affix].name, sx, sy);
        ctx.fillStyle = AFFIXES[e.affix].color; ctx.fillText(AFFIXES[e.affix].name, sx, sy);
        if (AFFIXES[e.affix2]) { const y2 = sy + 12 * view.z; ctx.strokeText(AFFIXES[e.affix2].name, sx, y2); ctx.fillStyle = AFFIXES[e.affix2].color; ctx.fillText(AFFIXES[e.affix2].name, sx, y2); }
      }
      if (e.gunner) view.sprite(dotSprite('#ffae00', 4 + 2 * Math.max(0, 1 - e.gunT)), e.x, e.y - e.r - 6, 0);
      if (e.burnT > 0 && Math.random() < 0.3) this.fx.particles.add(e.x + rand(-e.r, e.r) * 0.6, e.y + rand(-e.r, e.r) * 0.6, 0, -50, 0.3, 3, e.plasma ? '#4bd2ff' : '#ff7b1c', 0, 0.95);
      if (e.stun > 0) view.sprite(dotSprite('#b8c6ff', 4), e.x + Math.cos(this.time * 10) * e.r, e.y - e.r, 0);
      ctx.globalAlpha = 1;
      if (e.links && e.linkT > 0) {
        view.apply();
        ctx.strokeStyle = e.linkColor || '#3dfff2'; ctx.globalAlpha = e.linkT * 2; ctx.lineWidth = 2;
        ctx.beginPath(); for (const o of e.links) { if (o.dead) continue; ctx.moveTo(e.x, e.y); ctx.lineTo(o.x, o.y); } ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
    // bosses
    for (const b of this.bosses) {
      if (b.warnLine) {
        view.apply();
        ctx.strokeStyle = b.color; ctx.globalAlpha = 0.25 + 0.2 * Math.sin(this.time * 30);
        ctx.lineWidth = b.warnLine.w || 20;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + Math.cos(b.warnLine.a) * b.warnLine.len, b.y + Math.sin(b.warnLine.a) * b.warnLine.len); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (b.spawnT > 0) {
        const k = 1 - b.spawnT;
        ctx.globalAlpha = k;
        if (!drawBoss(this, b, view)) BOSS_AI[b.bossId].draw(this, b, view);
        ctx.globalAlpha = 1;
        this.fx.particles.add(b.x + rand(-200, 200) * (1 - k), b.y + rand(-200, 200) * (1 - k), 0, 0, 0.3, 5, b.color, 0);
        continue;
      }
      if (b.variant) {
        // variant aura: a slowly turning ring, red for Ascendant, gold for Apex, faster in Overdrive
        const vc = b.variant >= 2 ? '#ffd23b' : '#ff2b55';
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(this.time * (b.od ? 9 : 4));
        view.sprite(glowSprite('hex', vc, b.r * 1.45, { lw: 3, fill: 0 }), b.x, b.y, this.time * (b.od ? 1.6 : 0.6));
        if (b.variant >= 2) view.sprite(glowSprite('hex', vc, b.r * 1.7, { lw: 2, fill: 0 }), b.x, b.y, -this.time * 0.4);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      if (!drawBoss(this, b, view)) {
        ctx.globalCompositeOperation = 'lighter';
        BOSS_AI[b.bossId].draw(this, b, view);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    // player bullets
    for (const b of this.bullets) {
      if (b.delay > 0 || !view.visible(b.x, b.y, 30)) continue;
      const a = Math.atan2(b.vy, b.vx);
      if (b.shape === 'bolt') view.sprite(boltSprite(b.color, Math.max(2, b.size * 0.75)), b.x, b.y, a);
      else if (b.shape === 'missile') view.sprite(glowSprite('missile', b.color, b.size, { lw: 2, blur: 10, fill: 0.5 }), b.x, b.y, a);
      else if (b.shape === 'blade') view.sprite(glowSprite('blade', b.color, b.size), b.x, b.y, a + this.time * 14);
      else if (b.shape === 'flame') { ctx.globalAlpha = Math.min(1, b.life / b.max * 1.5) * 0.8; view.sprite(dotSprite(b.color, Math.max(3, b.r * 0.4)), b.x, b.y, 0, 1); ctx.globalAlpha = 1; }
      else view.sprite(dotSprite(b.color, b.size), b.x, b.y, 0);
    }
    // player-weapon visuals and ships (each pilot drawn as the acting player)
    for (const Q of this.players) {
      this.player = Q;
      if (!Q.down) for (const w of Q.weapons) { const W = w.asc && ASCENDED[w.asc] ? ASCENDED[w.asc] : w.fusion ? FUSIONS[w.fusion] : WEAPONS[w.id]; if (W.draw) W.draw(this, w, view); }
      if (this.state !== 'dying' && this.state !== 'ended') this.drawPlayer(view);
    }
    this.player = P;
    // beams & lightning
    view.apply();
    ctx.lineCap = 'round';
    for (const b of this.beams) {
      const k = b.life / b.max;
      ctx.strokeStyle = b.color; ctx.globalAlpha = k * 0.5; ctx.lineWidth = b.w * 2 * k + 2;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.globalAlpha = k; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = b.w * 0.5 * k + 1; ctx.stroke();
    }
    for (const l of this.lightnings) {
      const k = l.life / l.max;
      ctx.strokeStyle = l.color; ctx.globalAlpha = k; ctx.lineWidth = 5 * k + 1;
      ctx.beginPath(); l.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // lasers (boss)
    for (const l of this.lasers) {
      const [x1, y1, x2, y2] = this.laserSeg(l);
      if (l.t < l.warn) {
        ctx.strokeStyle = l.color; ctx.globalAlpha = 0.35 + 0.35 * Math.sin(l.t * 30); ctx.lineWidth = 2;
        ctx.setLineDash([16, 10]); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
      } else {
        const fade = Math.min(1, (l.t - l.warn) * 8) * (l.persist ? 1 : Math.min(1, (l.warn + l.dur - l.t) * 6));
        ctx.globalAlpha = 0.35 * fade; ctx.strokeStyle = l.color; ctx.lineWidth = l.w * 2.2;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.globalAlpha = fade; ctx.lineWidth = l.w * 0.8; ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = l.w * 0.3; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // enemy bullets (drawn last-ish for readability)
    ctx.globalCompositeOperation = 'source-over';
    for (const b of this.enemyBullets) {
      if (!view.visible(b.x, b.y, 20)) continue;
      if (b.len) view.stretch(dotSprite(b.color, b.r), b.x, b.y, Math.atan2(b.vy, b.vx), 3, 0.7);
      else if (b.shape === 'diamond') view.sprite(glowSprite('diamond', b.color, b.r * 1.2, { lw: 2.5, blur: 8, fill: 0.6 }), b.x, b.y, Math.atan2(b.vy, b.vx));
      else view.sprite(enemyBulletSprite(b.color, b.r), b.x, b.y, 0, 1 + Math.sin(this.time * 18 + b.x * 0.05) * 0.08);
    }
    ctx.globalCompositeOperation = 'lighter';
    this.hazards.drawTop(view);
    this.fx.particles.draw(view);
    ctx.globalCompositeOperation = 'source-over';
    if (GFX.bloom) { if (!this.bloom) this.bloom = new Bloom(); this.bloom.apply(ctx, ctx.canvas, cw, ch, this.boss && this.boss.final ? 0.7 : 0.55); }
    if (GFX.vignette) vignette(ctx, cw, ch, 0.5);
    if (this.darkT > 0) {
      // blackout: only a pool of light around the ship
      const [sx, sy] = view.toScreen(P.x, P.y), k = Math.min(1, this.darkT, (25 - this.darkT) * 2);
      const R = 300 * view.z;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const g = ctx.createRadialGradient(sx, sy, R * 0.35, sx, sy, R);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,6,${0.86 * k})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    }
    this.fx.texts.draw(view);
    if (this.state !== 'dying' && this.state !== 'ended' && !P.down) this.drawAim(view, dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // time stop tint
    if (this.timestop > 0) { ctx.fillStyle = 'rgba(57,255,136,0.08)'; ctx.fillRect(0, 0, cw, ch); }
    if (this.slowmo > 0) { ctx.fillStyle = 'rgba(192,61,255,0.07)'; ctx.fillRect(0, 0, cw, ch); }
  }

  // Clear wind-up cues so every enemy attack can be read and dodged.
  drawTelegraph(e, view) {
    const ctx = view.ctx;
    if (e.type === 'blinker' && e.state === 1) {
      const k = 1 - e.t / 0.6;
      view.apply();
      ctx.strokeStyle = e.color; ctx.globalAlpha = 0.35 + k * 0.6; ctx.lineWidth = 2;
      const rr = e.r * (3 - k * 1.8);
      ctx.beginPath(); ctx.arc(e.bx, e.by, rr, 0, TAU); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + k * 2; ctx.moveTo(e.bx + Math.cos(a) * rr * 1.25, e.by + Math.sin(a) * rr * 1.25); ctx.lineTo(e.bx + Math.cos(a) * rr * 0.7, e.by + Math.sin(a) * rr * 0.7); }
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (e.type === 'bomber' && e.state === 1) {
      const k = 1 - e.t / 0.55;
      view.apply();
      ctx.fillStyle = e.color; ctx.globalAlpha = 0.08 + k * 0.17;
      ctx.beginPath(); ctx.arc(e.x, e.y, 85 * k, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.7; ctx.strokeStyle = e.color; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(e.x, e.y, 85, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    } else if (e.type === 'shooter' && e.t < 0.4 && e.t > 0) {
      const k = 1 - e.t / 0.4;
      const mx = e.x + Math.cos(e.angle) * e.r * 1.5, my = e.y + Math.sin(e.angle) * e.r * 1.5;
      ctx.globalCompositeOperation = 'lighter';
      view.sprite(dotSprite('#ff6b7f', 3 + k * 4), mx, my, 0, 0.6 + k * 0.6);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  enemyImg(e, col) {
    return hasEnemyArt(e.type) ? enemySprite(e.type, col, e.r, e.elite) : glowSprite(e.shape, col, e.r, e.elite ? { lw: 3.5, blur: 18, fill: 0.3 } : undefined);
  }

  // Aim feedback drawn on top of everything (after bloom) with a dark outline,
  // so it stays readable however busy the screen gets.
  drawAim(view, dpr) {
    const P = this.player, ctx = view.ctx, S = Save.data.settings;
    const u = dpr || 1;
    const col = P.focus ? '#ffe23d' : (S.reticleColor || '#ffffff');
    const mouse = Input.lastDevice === 'mouse' || (Input.lastDevice === 'touch' && Input.touch.aimMag > 0.25);
    const [sx, sy] = view.toScreen(P.x, P.y);
    const c = Math.cos(P.aim), s = Math.sin(P.aim);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const both = (w, draw) => { ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = (w + 2.5) * u; draw(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w * u; draw(); ctx.stroke(); };
    // nose arrow: always shows which way the ship is pointing
    const nd = 30 * u * Math.max(0.8, view.z);
    const nx = sx + c * nd, ny = sy + s * nd, a = 6 * u;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    const arrow = (k) => { ctx.beginPath(); ctx.moveTo(nx + c * a * 1.3 * k, ny + s * a * 1.3 * k); ctx.lineTo(nx - c * a * k - s * a * k, ny - s * a * k + c * a * k); ctx.lineTo(nx - c * a * 0.4 * k, ny - s * a * 0.4 * k); ctx.lineTo(nx - c * a * k + s * a * k, ny - s * a * k - c * a * k); ctx.closePath(); };
    arrow(1.45); ctx.fill(); arrow(1); ctx.fillStyle = col; ctx.fill();
    if (!mouse) return;
    const [mx, my] = view.toScreen(P.mx, P.my);
    const size = { small: 0.75, medium: 1, large: 1.4 }[S.reticle || 'medium'] || 1;
    const R = (P.focus ? 9 : 13) * size * u;
    // aim line from the nose to the reticle
    const dx = mx - nx, dy = my - ny, d = Math.hypot(dx, dy);
    if (S.aimLine !== false && d > R + 30 * u) {
      const ux = dx / d, uy = dy / d;
      const x0 = nx + ux * 10 * u, y0 = ny + uy * 10 * u, x1 = mx - ux * (R + 6 * u), y1 = my - uy * (R + 6 * u);
      ctx.setLineDash([6 * u, 7 * u]);
      ctx.globalAlpha = 0.5;
      both(1.2, () => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); });
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    // reticle: ring with four gaps, outer ticks and a centre dot
    both(2, () => { ctx.beginPath(); for (let i = 0; i < 4; i++) { const a0 = i * Math.PI / 2 + 0.32, a1 = (i + 1) * Math.PI / 2 - 0.32; ctx.moveTo(mx + Math.cos(a0) * R, my + Math.sin(a0) * R); ctx.arc(mx, my, R, a0, a1); } });
    const t0 = R - 4 * u, t1 = R + 7 * u * size;
    both(2, () => { ctx.beginPath(); ctx.moveTo(mx - t1, my); ctx.lineTo(mx - t0, my); ctx.moveTo(mx + t0, my); ctx.lineTo(mx + t1, my); ctx.moveTo(mx, my - t1); ctx.lineTo(mx, my - t0); ctx.moveTo(mx, my + t0); ctx.lineTo(mx, my + t1); });
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.beginPath(); ctx.arc(mx, my, 3.2 * u, 0, TAU); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(mx, my, 1.8 * u, 0, TAU); ctx.fill();
  }

  // co-op: name, hull bar and revive progress above each pilot
  drawCoopTag(view, P) {
    const ctx = view.ctx, me = P.idx === this.local, pc = COOP_COLORS[P.idx];
    const [sx, sy] = view.toScreen(P.x, P.y - 34);
    const z = view.z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (!me || P.down) {
      ctx.font = `700 ${Math.round(11 * z)}px "JetBrains Mono", monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(P.name, sx, sy - 10 * z);
      ctx.fillStyle = pc; ctx.fillText(P.name, sx, sy - 10 * z);
      const w = 44 * z, h = 4 * z;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(sx - w / 2 - 1, sy - h / 2 - 1, w + 2, h + 2);
      ctx.fillStyle = P.down ? '#ff2b55' : '#3dff9e'; ctx.fillRect(sx - w / 2, sy - h / 2, w * Math.max(0, P.hp / P.st.maxHp), h);
    }
    if (P.down) {
      const [cx, cy] = view.toScreen(P.x, P.y), R = 110 * z;
      ctx.strokeStyle = 'rgba(61,255,158,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      if (P.reviveT > 0) { ctx.strokeStyle = '#3dff9e'; ctx.lineWidth = 5 * z; ctx.beginPath(); ctx.arc(cx, cy, 26 * z, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, P.reviveT / 3)); ctx.stroke(); }
      ctx.font = `700 ${Math.round(10 * z)}px "JetBrains Mono", monospace`; ctx.fillStyle = '#ff2b55'; ctx.textAlign = 'center';
      ctx.fillText(me ? 'DOWN · WAIT FOR A REVIVE' : 'DOWN · FLY HERE TO REVIVE', cx, cy + 42 * z);
    }
    view.apply();
    ctx.globalCompositeOperation = 'lighter';
  }
  drawPlayer(view) {
    const P = this.player, ctx = view.ctx;
    const col = this.ship.color;
    if (this.multi) this.drawCoopTag(view, P);
    if (P.down) {
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(this.realTime * 6);
      view.sprite(shipSprite(this.ship.id, col, 15), P.x, P.y, P.aim);
      ctx.globalAlpha = 1;
      return;
    }
    for (const t of P.trail) {
      ctx.globalAlpha = t.t / 0.25 * 0.35;
      view.sprite(shipSprite(this.ship.id, P.trailC || col, 15), t.x, t.y, t.a);
    }
    ctx.globalAlpha = 1;
    // engine exhaust: length follows movement speed, flickers
    const spd = Math.hypot(P.vx || 0, P.vy || 0) / Math.max(1, P.st.speed || 260);
    const fl = 0.55 + Math.min(1, spd) * 0.9 + (P.dashing > 0 ? 1.2 : 0);
    for (const [ex, ey] of shipEngines(this.ship.id)) {
      const c = Math.cos(P.aim), s = Math.sin(P.aim);
      const wx = P.x + (ex * c - ey * s) * 15, wy = P.y + (ex * s + ey * c) * 15;
      const f = fl * (0.85 + Math.random() * 0.3);
      view.stretch(dotSprite(P.trailC || col, 4), wx - c * 7 * f, wy - s * 7 * f, P.aim, 1.9 * f, 0.6);
      view.stretch(dotSprite('#ffffff', 2), wx - c * 4 * f, wy - s * 4 * f, P.aim, 1.6 * f, 0.6);
    }
    const blink = P.invuln > 0 && P.dashing <= 0 && Math.floor(this.realTime * 20) % 2 === 0;
    if (P.buffs.aegis > 0) view.sprite(glowSprite('hex', '#3dff9e', 30, { lw: 3, fill: 0.12 }), P.x, P.y, this.time * 2);
    if (P.buffs.overdrive > 0) view.sprite(dotSprite('#ffe23d', 12), P.x, P.y, 0, 1.2 + Math.random() * 0.3);
    if (!blink) {
      ctx.globalCompositeOperation = 'source-over';
      const rk = (P.recoil || 0) * 7;
      view.sprite(shipSprite(this.ship.id, col, 15, P.hurtT > 0), P.x - Math.cos(P.aim) * rk, P.y - Math.sin(P.aim) * rk, P.aim);
      ctx.globalCompositeOperation = 'lighter';
    }
    // hitbox core
    view.sprite(dotSprite('#ffffff', 2), P.x, P.y, 0);
    // pickup radius hint when magnet passive
    if (this.plv('magnet') > 0) {
      view.apply();
      ctx.strokeStyle = 'rgba(192,61,255,0.12)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(P.x, P.y, P.st.pickup, 0, TAU); ctx.stroke();
    }
  }
}
