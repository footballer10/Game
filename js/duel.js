// Duels: two pilots with fixed loadouts fight each other, against the computer or another player online.
// A loadout is a ship, three weapons and four passives, all at max level. A weapon whose evolution
// passive is in the loadout starts evolved, and two weapons that form a fusion recipe can be fused.
import { SHIPS, PASSIVES } from './data.js';
import { WEAPONS, WEAPON_IDS } from './weapons.js';
import { fusionOf } from './fusions.js';
import { TAU, clamp, dist2, angleTo } from './util.js';

export const DUEL_W = 1700, DUEL_H = 1150;
export const DUEL_WEAPONS = 3, DUEL_PASSIVES = 4, DUEL_ROUNDS = 2; // first to two rounds
// each pilot's duel hull is this many times their ship's max hull, so fights last long enough to outplay
export const DUEL_HP = 100;
// passives that only matter against crowds or for pickups are left out of duels
export const DUEL_PASSIVE_IDS = Object.keys(PASSIVES).filter((id) => id !== 'magnet');

export const AI_LEVELS = {
  easy: { name: 'ROOKIE', color: '#3dff9e', aim: 0.32, react: 0.25, lead: 0, reward: 15, desc: 'Slow to react and loose with its aim.' },
  normal: { name: 'VETERAN', color: '#ffae00', aim: 0.13, react: 0.55, lead: 0.5, reward: 30, desc: 'Dodges often and keeps its distance.' },
  hard: { name: 'ACE', color: '#ff2b55', aim: 0.04, react: 0.9, lead: 1, reward: 60, desc: 'Leads its shots and dashes through your fire.' },
};

export function defaultLoadout() {
  return { ship: 'vanguard', weapons: ['pulse', 'missiles', 'orbit'], passives: ['overclock', 'velocity', 'power', 'plating'], fuse: false };
}
// keep a stored or received loadout valid
export function cleanLoadout(lo, shipOk = () => true) {
  const d = defaultLoadout();
  if (!lo || typeof lo !== 'object') return d;
  const ship = SHIPS.some((s) => s.id === lo.ship) && shipOk(lo.ship) ? lo.ship : d.ship;
  const weapons = [...new Set((Array.isArray(lo.weapons) ? lo.weapons : []).filter((w) => WEAPON_IDS.includes(w)))].slice(0, DUEL_WEAPONS);
  const passives = [...new Set((Array.isArray(lo.passives) ? lo.passives : []).filter((p) => DUEL_PASSIVE_IDS.includes(p)))].slice(0, DUEL_PASSIVES);
  return { ship, weapons: weapons.length ? weapons : d.weapons.slice(), passives, fuse: !!lo.fuse };
}
// the first fusion recipe among the loadout's weapons, if any
export function loadoutFusion(lo) {
  const w = lo.weapons;
  for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) { const f = fusionOf(w[i], w[j]); if (f) return { f, a: w[i], b: w[j] }; }
  return null;
}
export const evolvesIn = (lo, wid) => lo.passives.includes(WEAPONS[wid].evo.passive);

// a random but sensible loadout for the computer: evolution passives for most of its weapons
export function aiLoadout(rnd = Math.random) {
  const pickN = (arr, n) => { const a = arr.slice(), out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(rnd() * a.length), 1)[0]); return out; };
  const ship = SHIPS[Math.floor(rnd() * SHIPS.length)].id;
  const weapons = pickN(WEAPON_IDS, DUEL_WEAPONS);
  const evo = [...new Set(weapons.map((w) => WEAPONS[w].evo.passive))].filter((p) => DUEL_PASSIVE_IDS.includes(p)).slice(0, 3);
  const passives = evo.concat(pickN(DUEL_PASSIVE_IDS.filter((p) => !evo.includes(p)), DUEL_PASSIVES - evo.length));
  const lo = { ship, weapons, passives, fuse: false };
  if (loadoutFusion(lo) && rnd() < 0.6) lo.fuse = true;
  return lo;
}

// weapons that want you up close
const CLOSE = new Set(['scatter', 'flame', 'orbit', 'shockwave']);

// Computer pilot: steers, strafes, dodges incoming fire and aims (with a lead at higher levels).
export class DuelBot {
  constructor(level = 'normal') {
    this.L = AI_LEVELS[level] || AI_LEVELS.normal;
    this.strafe = 1; this.flipT = 2; this.dodgeT = 0; this.jit = 0; this.jitT = 0;
  }
  input(run, me, foe) {
    const L = this.L, dt = 1 / 60;
    const close = me.weapons.filter((w) => CLOSE.has(w.id) || (w.absorbed && CLOSE.has(w.absorbed))).length >= 2;
    const want = close ? 210 : 390;
    const dx = foe.x - me.x, dy = foe.y - me.y, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    // circle the opponent, flipping direction now and then, and hold the preferred range
    if ((this.flipT -= dt) <= 0) { this.flipT = 1.5 + Math.random() * 2.5; if (Math.random() < 0.55) this.strafe *= -1; }
    const radial = clamp((d - want) / 160, -1, 1);
    let mx = ux * radial + -uy * this.strafe * 0.85, my = uy * radial + ux * this.strafe * 0.85;
    // keep off the walls
    const m = 160;
    if (me.x < m) mx += 1.2; else if (me.x > run.W - m) mx -= 1.2;
    if (me.y < m) my += 1.2; else if (me.y > run.H - m) my -= 1.2;
    // dodge: the nearest incoming bullet heading this way
    let dash = false;
    if ((this.dodgeT -= dt) <= 0) {
      for (const b of run.bullets) {
        if (b.dead || b.owner === me) continue;
        const bx = me.x - b.x, by = me.y - b.y, bd2 = bx * bx + by * by;
        if (bd2 > 170 * 170) continue;
        const sp = Math.hypot(b.vx, b.vy) || 1;
        if ((bx * b.vx + by * b.vy) / sp < Math.sqrt(bd2) * 0.8) continue; // not coming at us
        this.dodgeT = 0.35;
        if (Math.random() < L.react) {
          // sidestep across the bullet's path
          const px = -b.vy / sp, py = b.vx / sp, s = px * bx + py * by >= 0 ? 1 : -1;
          mx = px * s; my = py * s;
          dash = me.dashCharges > 0 && Math.random() < L.react * 0.7;
        }
        break;
      }
    }
    const ml = Math.hypot(mx, my) || 1;
    if (ml > 1) { mx /= ml; my /= ml; }
    // aim, with a lead and some wobble
    if ((this.jitT -= dt) <= 0) { this.jitT = 0.3; this.jit = (Math.random() * 2 - 1) * L.aim; }
    const lead = L.lead * Math.min(0.45, d / 900);
    const tx = foe.x + (foe.vx || 0) * lead, ty = foe.y + (foe.vy || 0) * lead;
    const a = angleTo(me.x, me.y, tx, ty) + this.jit;
    const ax = me.x + Math.cos(a) * Math.max(120, Math.hypot(tx - me.x, ty - me.y)), ay = me.y + Math.sin(a) * Math.max(120, Math.hypot(tx - me.x, ty - me.y));
    const ult = me.ult >= 100 && d < 520 && Math.random() < 0.03 + L.react * 0.05;
    return { mx, my, aim: 3, ax, ay, focus: d > 500 && L.react > 0.5, dash, ult };
  }
}
