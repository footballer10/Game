// Ascended weapons (triple fusions): an evolved fusion absorbs one specific third weapon at max level.
// The fusion keeps firing, the third weapon fires in its evolved form beside it, and the pair adds a
// signature attack of its own. Everything an Ascended weapon does hits harder (ASC_MUL).
import { TAU, rand } from './util.js';
import { FUSIONS } from './fusions.js';
import { WEAPONS, cd, dmgOf, areaOf, spawnWell } from './weapons.js';
import { Audio } from './audio.js';
import { glowSprite } from './fx.js';

export const ASC_MUL = 1.3;

// signature attacks, shared between recipes and tinted with each weapon's colour
const SPECIALS = {
  nova: {
    desc: 'releases a nova that blasts everything around you',
    every: 3.5,
    fire(run, c) {
      const P = run.player;
      run.explode(P.x, P.y, areaOf(run, 270), dmgOf(run, 170), c, { knock: 420, big: true, noSound: true });
      Audio.play('bigboom', 0.8);
    },
  },
  storm: {
    desc: 'calls down lightning on six enemies',
    every: 2.4,
    fire(run, c) {
      const P = run.player, seen = new Set();
      for (let i = 0; i < 6; i++) {
        const e = run.nearestEnemy(P.x + rand(-260, 260), P.y + rand(-260, 260), 620, seen);
        if (!e) break;
        seen.add(e.parent || e);
        run.addLightning([[e.x + rand(-40, 40), e.y - 420], [e.x, e.y]], c, 0.22);
        run.explode(e.x, e.y, areaOf(run, 70), dmgOf(run, 120), c, { knock: 120, stun: 0.4, noSound: true });
      }
      Audio.play('zap', 1.2);
    },
  },
  barrage: {
    desc: 'fires a ring of sixteen piercing bolts',
    every: 1.8,
    fire(run, c) {
      const P = run.player, a0 = run.time * 1.7;
      for (let i = 0; i < 16; i++) run.addBullet({ x: P.x, y: P.y, a: a0 + (i / 16) * TAU, speed: 900, dmg: dmgOf(run, 46), r: 6, pierce: 4, life: 0.75, color: c, shape: 'bolt', size: 10 });
      Audio.play('shoot', 0.7);
    },
  },
  vortex: {
    desc: 'opens a crushing gravity well on the nearest crowd',
    every: 4.5,
    fire(run, c) {
      const P = run.player, e = run.nearestEnemy(P.mx, P.my, 900) || run.nearestEnemy(P.x, P.y, 900);
      const tx = e ? e.x : P.mx, ty = e ? e.y : P.my;
      spawnWell(run, P.x, P.y, tx, ty, areaOf(run, 170), 3 * run.player.st.duration, dmgOf(run, 110), true);
    },
  },
  meteor: {
    desc: 'drops three burning meteors on nearby enemies',
    every: 2.8,
    fire(run, c) {
      const P = run.player, seen = new Set();
      for (let i = 0; i < 3; i++) {
        const e = run.nearestEnemy(P.x + rand(-300, 300), P.y + rand(-300, 300), 650, seen);
        if (!e) break;
        seen.add(e.parent || e);
        const x = e.x, y = e.y, o = { kind: 'meteor', x, y, t: 0 };
        o.update = (dt) => {
          o.t += dt;
          if (o.t < 0.45) return true;
          run.explode(x, y, areaOf(run, 115), dmgOf(run, 210), c, { knock: 260, noSound: i > 0 });
          run.queryEnemies(x, y, areaOf(run, 115), (q) => { const tg = q.parent || q; if (!tg.dead) { tg.burn = Math.max(tg.burn, dmgOf(run, 22)); tg.burnT = 2.5; tg.burnSrc = o.src; tg.burnOwner = run.player; } });
          return false;
        };
        o.draw = (view) => {
          const k = Math.min(1, o.t / 0.45), ctx = view.ctx;
          view.apply();
          ctx.globalAlpha = 0.35 + 0.4 * k; ctx.strokeStyle = c; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(x, y, areaOf(run, 115) * (1.2 - k * 0.2), 0, TAU); ctx.stroke();
          ctx.globalAlpha = 1;
          view.sprite(glowSprite('orb', c, 12), x, y - 380 * (1 - k), 0);
        };
        run.addObj(o);
      }
    },
  },
  prism: {
    desc: 'flashes eight beams outward in a star',
    every: 3.2,
    fire(run, c) {
      const P = run.player, a0 = run.time * 0.9, len = 950;
      for (let i = 0; i < 8; i++) {
        const a = a0 + (i / 8) * TAU, x2 = P.x + Math.cos(a) * len, y2 = P.y + Math.sin(a) * len;
        run.beamHit(P.x, P.y, x2, y2, areaOf(run, 26), dmgOf(run, 140), { color: c, knock: 80, noText: i % 2 === 1 });
        run.addBeam(P.x, P.y, x2, y2, c, areaOf(run, 34), 0.3);
      }
      Audio.play('rail', 0.8);
    },
  },
};

// fusion -> [third weapon, name, signature]
const RECIPES = {
  tesla: ['railgun', 'ZEUS LANCE', 'storm'],
  gauss: ['prism', 'HYPERION ARRAY', 'prism'],
  rocket: ['drones', 'SWARM ARMADA', 'barrage'],
  dragon: ['missiles', 'HELLFIRE CANNON', 'meteor'],
  cluster: ['mines', 'CARPET STORM', 'meteor'],
  mortar: ['gravity', 'SINKHOLE MORTAR', 'vortex'],
  stormshot: ['shockwave', 'THUNDERHEAD', 'storm'],
  refractor: ['pulse', 'SPECTRAL DIVIDE', 'prism'],
  lance: ['shockwave', 'EVENT LANCE', 'vortex'],
  ion: ['drones', 'ION SATELLITES', 'storm'],
  inferno: ['shockwave', 'SOLAR CROWN', 'nova'],
  corona: ['prism', 'AURORA RING', 'prism'],
  accretion: ['mines', 'DEATH SPIRAL', 'vortex'],
  boomerang: ['scatter', 'RAZOR TEMPEST', 'barrage'],
  lighthouse: ['railgun', 'PHAROS', 'prism'],
  strikewing: ['pulse', 'WAR HAWKS', 'barrage'],
  lattice: ['arc', 'NEURAL WEB', 'storm'],
  bomber: ['flame', 'FIREBIRD WING', 'meteor'],
  relays: ['railgun', 'TEMPEST GRID', 'storm'],
  starforge: ['shockwave', 'SUPERNOVA', 'nova'],
  napalm: ['scatter', 'FIRESTORM', 'meteor'],
  heatwave: ['orbit', 'CORONAL MASS', 'nova'],
  sunbeam: ['railgun', 'SOLAR LANCE', 'prism'],
  maelstrom: ['missiles', 'HURRICANE EYE', 'vortex'],
  thunderclap: ['gravity', 'GODHAMMER', 'nova'],
  voidmines: ['missiles', 'EVENT CASCADE', 'vortex'],
  blackhole: ['railgun', 'COLLAPSAR', 'vortex'],
  seismic: ['flame', 'MAGMA QUAKE', 'nova'],
  teslatraps: ['drones', 'ARC SENTRIES', 'storm'],
};

export const ASCENDED = {};
for (const f of Object.keys(RECIPES)) {
  const [third, name, sp] = RECIPES[f], F = FUSIONS[f];
  if (!F) continue;
  const id = 'asc_' + f;
  ASCENDED[id] = {
    id, fusion: f, third, name, special: sp, color: F.color,
    // a getter: weapons.js may still be loading when this module runs
    get desc() { return `${F.name} and ${WEAPONS[third].evo.name} fire as one, and every ${SPECIALS[sp].every}s it ${SPECIALS[sp].desc}.`; },
  };
}
export const ASC_IDS = Object.keys(ASCENDED);
export const ascFor = (fusion) => ASCENDED['asc_' + fusion] || null;

// called with run.src already set to the Ascended id
export function updateSpecial(run, w, dt) {
  const A = ASCENDED[w.asc];
  if (!A) return;
  const S = SPECIALS[A.special];
  w.st = (w.st ?? 1) - dt;
  if (w.st > 0) return;
  w.st = cd(run, S.every);
  S.fire(run, A.color);
}
