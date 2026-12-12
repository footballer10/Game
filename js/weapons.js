// Weapon definitions and behaviors, plus ship ultimates.
import { TAU, rand, clamp, dist2, segDist2, angleDiff } from './util.js';
import { glowSprite, dotSprite } from './fx.js';
import { Audio } from './audio.js';
import { MODULES, APEX } from './data.js';
import { FUSIONS, FUSION_IDS, fusionOf, fusionPassives } from './fusions.js';
import { ascFor } from './ascended.js';

const lv = (arr, l) => arr[Math.min(l, arr.length) - 1];

// Effective cooldown for a weapon
export function cd(run, base) {
  const st = run.player.st;
  return base * st.cdr / (st.fireRate * run.player.fireMult);
}
export const dmgOf = (run, base) => base * run.player.st.dmg;
export const areaOf = (run, base) => base * run.player.st.area;

export const WEAPONS = {
  pulse: {
    name: 'Pulse Blaster', color: '#00f0ff', desc: 'Fires fast energy bolts at your cursor that pierce an enemy.',
    levels: ['+25% damage', '+1 bolt', '+15% damage, faster fire', '+1 bolt, bolts pierce 2 enemies'],
    evo: { passive: 'overclock', name: 'PHOTON STORM', desc: 'Three blazing streams of piercing bolts at double fire rate.' },
    stats: (l) => ({ dmg: lv([17, 21, 21, 24, 26], l), cd: lv([0.26, 0.26, 0.26, 0.21, 0.2], l), n: lv([1, 1, 2, 2, 3], l), pierce: l >= 5 ? 2 : 1 }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      if (w.evo) {
        w.t = cd(run, 0.13);
        const n = 3 + st.extra;
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * 11;
          const ox = Math.cos(P.aim + Math.PI / 2) * off, oy = Math.sin(P.aim + Math.PI / 2) * off;
          const a = P.aim + (i - (n - 1) / 2) * 0.13 + Math.sin(run.time * 9 + i) * 0.03;
          run.addBullet({ x: P.x + ox, y: P.y + oy, a, speed: 1300, dmg: dmgOf(run, 22), r: 6, pierce: 3 + st.pierce, life: 0.8, color: '#7ffcff', shape: 'bolt', size: 11 });
        }
        Audio.play('shoot', 1.3);
        return;
      }
      const s = this.stats(w.level);
      w.t = cd(run, s.cd);
      const n = s.n + st.extra;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.11;
        run.addBullet({ x: P.x, y: P.y, a, speed: 950, dmg: dmgOf(run, s.dmg), r: 5, pierce: s.pierce + st.pierce, life: 0.75, color: '#00f0ff', shape: 'bolt', size: 9 });
      }
      Audio.play('shoot', 1);
    },
  },

  scatter: {
    name: 'Scatter Gun', color: '#ffe23d', desc: 'Short-range shotgun blast. Devastating up close.',
    levels: ['+2 pellets', '+25% damage, faster fire', '+2 pellets, pellets pierce 1', '+20% damage, faster fire'],
    evo: { passive: 'splitter', name: 'FLAK BARRAGE', desc: 'Shells burst into shrapnel on impact.' },
    stats: (l) => ({ n: lv([5, 7, 7, 9, 9], l), dmg: lv([14, 14, 16, 16, 18], l), cd: lv([0.7, 0.7, 0.6, 0.6, 0.52], l), pierce: l >= 4 ? 1 : 0 }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      const s = w.evo ? { n: 11, dmg: 19, cd: 0.46, pierce: 2 } : this.stats(w.level);
      w.t = cd(run, s.cd);
      const n = s.n + st.extra * 2;
      const spread = 0.6;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i / (n - 1) - 0.5) * spread + rand(-0.04, 0.04);
        const b = { x: P.x, y: P.y, a, speed: rand(760, 900), dmg: dmgOf(run, s.dmg), r: 5, pierce: s.pierce + st.pierce, life: 0.42, color: '#ffe23d', shape: 'dot', size: 4, drag: 0.97 };
        if (w.evo) {
          b.color = '#ffb43d';
          b.onEnd = (run2, bb) => {
            for (let k = 0; k < 4; k++) run2.addBullet({ x: bb.x, y: bb.y, a: rand(0, TAU), speed: 520, dmg: dmgOf(run2, 9), r: 4, pierce: 0, life: 0.22, color: '#fff27a', shape: 'dot', size: 3, noEnd: true });
          };
        }
        run.addBullet(b);
      }
      run.player.kick(w.evo ? 90 : 60);
      Audio.play('shotgun');
    },
  },

  railgun: {
    name: 'Railgun', color: '#c03dff', desc: 'A slow, piercing hyper-velocity beam. Hits everything in a line.',
    levels: ['+35% damage', 'Faster charge', '+30% damage, wider beam', 'Faster charge, +20% damage'],
    evo: { passive: 'lens', name: 'ANNIHILATOR', desc: 'A screen-wide beam that always critically hits.' },
    stats: (l) => ({ dmg: lv([55, 75, 75, 100, 120], l), cd: lv([1.5, 1.5, 1.25, 1.25, 1.0], l), width: lv([8, 8, 8, 12, 12], l), len: 1150 }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      const s = w.evo ? { dmg: 210, cd: 0.85, width: 30, len: 2600 } : this.stats(w.level);
      w.t = cd(run, s.cd);
      const n = 1 + st.extra;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.09;
        const x2 = P.x + Math.cos(a) * s.len, y2 = P.y + Math.sin(a) * s.len;
        const width = areaOf(run, s.width);
        run.beamHit(P.x, P.y, x2, y2, width, dmgOf(run, s.dmg), { crit: w.evo ? true : undefined, color: '#e7a8ff', knock: 120 });
        run.addBeam(P.x, P.y, x2, y2, w.evo ? '#ff7bff' : '#c03dff', width * 1.6, w.evo ? 0.35 : 0.22);
      }
      run.player.kick(w.evo ? 160 : 110);
      run.shake(w.evo ? 0.25 : 0.12);
      run.grid.impulse(P.x + Math.cos(P.aim) * 60, P.y + Math.sin(P.aim) * 60, 300, 140);
      Audio.play('rail');
    },
  },

  orbit: {
    name: 'Orbit Blades', color: '#3dff9e', desc: 'Energy blades circle your ship, shredding anything close.',
    levels: ['+30% damage', '+1 blade, wider orbit', 'faster spin, +30% damage', '+1 blade, +10% damage, wider orbit'],
    evo: { passive: 'plating', name: 'BUZZSAW HALO', desc: 'Seven giant saws that also destroy enemy bullets.' },
    stats: (l) => ({ n: lv([3, 3, 4, 4, 5], l), dmg: lv([18, 23, 23, 30, 36], l), rad: lv([90, 95, 105, 105, 115], l), spd: lv([3.2, 3.4, 3.4, 4, 4.2], l), size: 12 }),
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const s = w.evo ? { n: 7, dmg: 58, rad: 135, spd: 4.4, size: 22 } : this.stats(w.level);
      w.ang = (w.ang || 0) + s.spd * dt;
      const n = s.n + st.extra;
      const rad = areaOf(run, s.rad), size = areaOf(run, s.size);
      w.blades = w.blades || [];
      w.blades.length = n;
      const dmg = dmgOf(run, s.dmg);
      for (let i = 0; i < n; i++) {
        const a = w.ang + (i / n) * TAU;
        const bx = P.x + Math.cos(a) * rad, by = P.y + Math.sin(a) * rad;
        w.blades[i] = { x: bx, y: by, a };
        run.queryEnemies(bx, by, size + 30, (e) => {
          if (dist2(bx, by, e.x, e.y) > (size + e.r) ** 2) return;
          const tgt = e.parent || e;
          const key = 'ob' + i;
          if ((tgt.hitT[key] || 0) > run.time) return;
          tgt.hitT[key] = run.time + 0.25;
          run.damage(e, dmg, { knock: 70, kx: Math.cos(a + 1.57), ky: Math.sin(a + 1.57), color: '#3dff9e' });
        });
        if (w.evo) {
          const eb = run.enemyBullets;
          for (let j = 0; j < eb.length; j++) {
            const b = eb[j];
            if (!b.dead && dist2(bx, by, b.x, b.y) < (size + b.r) ** 2) { b.dead = true; run.fx.particles.burst(b.x, b.y, '#3dff9e', 4, 150, 0.25, 2); }
          }
        }
      }
    },
    draw(run, w, view) {
      if (!w.blades) return;
      const st = run.player.st;
      const size = areaOf(run, w.evo ? 22 : 12);
      const img = glowSprite(w.evo ? 'saw' : 'blade', w.evo ? '#7dffbe' : '#3dff9e', size);
      for (const b of w.blades) {
        if (!b) continue;
        view.sprite(img, b.x, b.y, w.evo ? run.time * 12 : b.a + 1.57);
      }
    },
  },

  drones: {
    name: 'Drones', color: '#ff9a3d', desc: 'Loyal attack drones that auto-target nearby enemies.',
    levels: ['+1 drone', '+25% damage, faster fire', '+1 drone', '+30% damage'],
    evo: { passive: 'capacitor', name: 'HIVE MIND', desc: 'A swarm of six drones firing instant lasers that arc on to a second enemy.' },
    stats: (l) => ({ n: lv([2, 3, 3, 4, 4], l), dmg: lv([16, 16, 21, 21, 27], l), cd: lv([0.48, 0.48, 0.38, 0.38, 0.33], l) }),
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const s = w.evo ? { n: 6, dmg: 27, cd: 0.26 } : this.stats(w.level);
      const n = s.n + st.extra + (P.ship.id === 'engineer' ? 1 : 0);
      w.d = w.d || [];
      while (w.d.length < n) w.d.push({ x: P.x, y: P.y, t: Math.random() * 0.5, a: 0 });
      w.d.length = n;
      w.spin = (w.spin || 0) + dt * 1.4;
      for (let i = 0; i < n; i++) {
        const d = w.d[i];
        const a = w.spin + (i / n) * TAU;
        const tx = P.x + Math.cos(a) * 62, ty = P.y + Math.sin(a) * 62;
        d.x += (tx - d.x) * Math.min(1, dt * 8); d.y += (ty - d.y) * Math.min(1, dt * 8);
        d.t -= dt;
        if (d.t <= 0) {
          const e = run.nearestEnemy(d.x, d.y, 560);
          if (!e) { d.t = 0.1; continue; }
          d.t = cd(run, s.cd);
          d.a = Math.atan2(e.y - d.y, e.x - d.x);
          if (w.evo) {
            run.damage(e, dmgOf(run, s.dmg), { color: '#ffb46b' });
            run.addBeam(d.x, d.y, e.x, e.y, '#ffb46b', 4, 0.1);
            // the laser arcs on to one more enemy close behind
            const e2 = run.nearestEnemy(e.x, e.y, 150, new Set([e.parent || e]));
            if (e2) { run.damage(e2, dmgOf(run, s.dmg) * 0.6, { color: '#ffb46b', noText: true }); run.addBeam(e.x, e.y, e2.x, e2.y, '#ffb46b', 3, 0.1); }
            Audio.play('laser');
          } else {
            run.addBullet({ x: d.x, y: d.y, a: d.a, speed: 820, dmg: dmgOf(run, s.dmg), r: 4, pierce: 1 + st.pierce, life: 0.8, color: '#ff9a3d', shape: 'bolt', size: 7 });
            Audio.play('shoot', 1.6);
          }
        }
      }
    },
    draw(run, w, view) {
      if (!w.d) return;
      const img = glowSprite('drone', w.evo ? '#ffc98a' : '#ff9a3d', 9);
      for (const d of w.d) view.sprite(img, d.x, d.y, d.a);
    },
  },

  flame: {
    name: 'Flamethrower', color: '#ff5a1f', desc: 'A roaring cone of fire that sets enemies ablaze.',
    levels: ['+50% damage', '+25% range', '+50% damage, stronger burn', '+15% range, wider cone, +20% damage'],
    evo: { passive: 'power', name: 'PLASMA INFERNO', desc: 'Long blue plasma flames. Burning enemies explode on death.' },
    stats: (l) => ({ dmg: lv([2, 3, 3, 4.5, 5.5], l), range: lv([210, 210, 260, 260, 300], l), burn: lv([6, 6, 6, 10, 10], l), cone: lv([0.32, 0.32, 0.32, 0.32, 0.42], l) }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      const s = w.evo ? { dmg: 9, range: 420, burn: 20, cone: 0.42 } : this.stats(w.level);
      w.t = cd(run, 0.05);
      const range = s.range * (0.7 + st.area * 0.3) * st.duration;
      const life = 0.38;
      const cone = s.cone * (1 + st.extra * 0.2);
      for (let k = 0; k < 2; k++) {
        const a = P.aim + rand(-cone, cone);
        run.addBullet({
          x: P.x + Math.cos(P.aim) * 16, y: P.y + Math.sin(P.aim) * 16, a, speed: range / life, dmg: dmgOf(run, s.dmg), r: 8, grow: areaOf(run, 30),
          pierce: 999, life, color: w.evo ? '#4bd2ff' : '#ff6a1f', shape: 'flame', size: 6, burn: s.burn * st.dmg * (P.st.burn || 1), plasma: w.evo, drag: 0.99,
          inheritVx: P.vx * 0.5, inheritVy: P.vy * 0.5,
        });
      }
      Audio.play('flame');
    },
  },

  arc: {
    name: 'Arc Lightning', color: '#7f9bff', desc: 'Lightning that leaps between nearby enemies.',
    levels: ['+1 chain, +25% damage', 'Faster recharge', '+2 chains, +30% damage', 'Faster recharge, +1 bolt, +20% damage'],
    evo: { passive: 'conductor', name: 'THUNDER GOD', desc: 'Endless chains of lightning that stun their victims.' },
    stats: (l) => ({ dmg: lv([26, 32, 32, 40, 48], l), chains: lv([3, 4, 4, 6, 6], l), cd: lv([0.9, 0.9, 0.75, 0.75, 0.65], l), bolts: lv([1, 1, 1, 1, 2], l) }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      const s = w.evo ? { dmg: 44, chains: 14, cd: 0.55, bolts: 3 } : this.stats(w.level);
      const bolts = s.bolts + st.extra;
      const hitAll = new Set();
      let fired = false;
      for (let b = 0; b < bolts; b++) {
        let cur = run.nearestEnemy(P.x, P.y, 460, hitAll);
        if (!cur) break;
        fired = true;
        const pts = [[P.x, P.y]];
        let chains = s.chains + st.chain;
        let dmg = dmgOf(run, s.dmg);
        while (cur && chains-- >= 0) {
          hitAll.add(cur.parent || cur);
          pts.push([cur.x, cur.y]);
          run.damage(cur, dmg, { color: '#b8c6ff', stun: w.evo ? 0.4 : 0 });
          cur = run.nearestEnemy(cur.x, cur.y, areaOf(run, 200), hitAll);
        }
        run.addLightning(pts, w.evo ? '#d5e0ff' : '#7f9bff');
      }
      w.t = fired ? cd(run, s.cd) : 0.15;
      if (fired) Audio.play('zap');
    },
  },

  gravity: {
    name: 'Gravity Well', color: '#b44bff', desc: 'Hurls an orb that becomes a crushing gravity field at your cursor.',
    levels: ['+35% damage', 'Bigger field, faster recharge', '+1 well', '+40% damage, lasts longer'],
    evo: { passive: 'magnet', name: 'EVENT HORIZON', desc: 'Massive wells that collapse in a devastating detonation.' },
    stats: (l) => ({ dps: lv([22, 28, 28, 28, 40], l), rad: lv([110, 110, 140, 140, 140], l), dur: lv([2.2, 2.2, 2.2, 2.2, 3], l), cd: lv([3.2, 3.2, 2.8, 2.8, 2.8], l), n: lv([1, 1, 1, 2, 2], l) }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      const s = w.evo ? { dps: 60, rad: 210, dur: 3, cd: 2.6, n: 2 } : this.stats(w.level);
      w.t = cd(run, s.cd);
      const n = s.n + st.extra;
      for (let i = 0; i < n; i++) {
        let tx = P.mx, ty = P.my;
        const d = Math.hypot(tx - P.x, ty - P.y);
        const maxD = 460;
        if (d > maxD) { tx = P.x + (tx - P.x) / d * maxD; ty = P.y + (ty - P.y) / d * maxD; }
        if (i > 0) { tx += rand(-140, 140); ty += rand(-140, 140); }
        spawnWell(run, P.x, P.y, tx, ty, areaOf(run, s.rad), s.dur * st.duration, dmgOf(run, s.dps), w.evo);
      }
    },
  },

  prism: {
    name: 'Prism Beam', color: '#ff4bd8', desc: 'A continuous laser that burns through everything it touches.',
    levels: ['+35% damage', '+25% length', '+40% damage, thicker beam', '+30% damage, +20% length'],
    evo: { passive: 'amp', name: 'SPECTRUM RAY', desc: 'The beam splits into a five-color fan of destruction.' },
    stats: (l) => ({ dps: lv([40, 54, 54, 76, 98], l), len: lv([420, 420, 520, 520, 620], l), width: lv([7, 7, 7, 10, 10], l) }),
    // Beam angles: a main beam exactly on the aim, then side beams in mirrored pairs.
    angles(run, w) {
      const P = run.player, st = P.st;
      const sides = (w.evo ? 4 : 0) + st.extra * (w.evo ? 2 : 1);
      const spread = w.evo ? 0.1 : 0.14;
      const out = [{ a: P.aim, main: true }];
      for (let i = 0; i < sides; i++) { const k = Math.floor(i / 2) + 1; out.push({ a: P.aim + (i % 2 ? -1 : 1) * k * spread, k }); }
      return out;
    },
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const s = w.evo ? { dps: 125, len: 760, width: 12 } : this.stats(w.level);
      w.t -= dt;
      if (w.t > 0) return;
      w.t = 0.1 / (st.fireRate * P.fireMult);
      const len = s.len * st.duration, width = areaOf(run, s.width);
      for (const b of this.angles(run, w)) {
        // side beams of the evolution are thinner and deal a bit less each
        const wd = b.main ? width : width * 0.7, dm = b.main ? 1 : (w.evo ? 0.7 : 1);
        const x0 = P.x + Math.cos(b.a) * 14, y0 = P.y + Math.sin(b.a) * 14;
        run.beamHit(x0, y0, P.x + Math.cos(b.a) * len, P.y + Math.sin(b.a) * len, wd, dmgOf(run, s.dps) * 0.1 * dm, { color: '#ffb0ee', noText: Math.random() < 0.6 });
      }
      Audio.play('laser');
    },
    draw(run, w, view) {
      if (!w.level) return;
      const ctx = view.ctx, P = run.player, st = P.st;
      const s = w.evo ? { len: 760, width: 12 } : this.stats(w.level);
      const len = s.len * st.duration, width = areaOf(run, s.width);
      const cols = ['#ffe23d', '#3dff9e', '#3dc8ff', '#ff3d5a', '#c03dff'];
      const t = run.time;
      view.apply();
      ctx.lineCap = 'butt';
      for (const b of this.angles(run, w)) {
        const col = !w.evo ? '#ff4bd8' : b.main ? '#ff6ae0' : cols[(b.k * 2 + (b.a > P.aim ? 0 : 1)) % cols.length];
        const wd = (b.main ? width : width * 0.7) * (0.94 + Math.sin(t * 40 + b.a * 9) * 0.06);
        const c = Math.cos(b.a), sn = Math.sin(b.a);
        const x0 = P.x + c * 14, y0 = P.y + sn * 14, x1 = P.x + c * len, y1 = P.y + sn * len;
        // fade in from the nose and out at the tip so the beams never pile up into a blob
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.06, col); g.addColorStop(0.85, col); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = g;
        ctx.globalAlpha = b.main ? 0.28 : 0.16; ctx.lineWidth = wd * 2.6;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = b.main ? 1 : 0.75; ctx.lineWidth = wd;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        if (b.main) { ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = wd * 0.3; ctx.beginPath(); ctx.moveTo(x0 + c * 10, y0 + sn * 10); ctx.lineTo(x1 - c * 40, y1 - sn * 40); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      ctx.lineCap = 'round';
    },
  },

  missiles: {
    name: 'Homing Missiles', color: '#ff3d5a', desc: 'Salvos of seeking missiles that explode on contact.',
    levels: ['+1 missile', '+35% damage, bigger blasts', '+1 missile, faster reload', '+1 missile, +25% damage'],
    evo: { passive: 'velocity', name: 'SWARM BARRAGE', desc: 'Twelve-missile salvos that blanket the screen.' },
    stats: (l) => ({ n: lv([2, 3, 3, 4, 5], l), dmg: lv([16, 16, 22, 22, 28], l), rad: lv([55, 55, 65, 65, 65], l), cd: lv([1.7, 1.7, 1.7, 1.4, 1.4], l) }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const P = run.player, st = P.st;
      const s = w.evo ? { n: 12, dmg: 22, rad: 58, cd: 1.15 } : this.stats(w.level);
      if (!run.nearestEnemy(P.x, P.y, 900)) { w.t = 0.2; return; }
      w.t = cd(run, s.cd);
      const n = s.n + st.extra;
      for (let i = 0; i < n; i++) {
        const side = (i % 2 ? 1 : -1);
        const a = P.aim + Math.PI + side * (0.8 + Math.random() * 0.9);
        run.addBullet({
          x: P.x, y: P.y, a, speed: 260, accel: w.evo ? 1600 : 1200, maxSpeed: (w.evo ? 900 : 720) * st.projSpeed, homing: w.evo ? 9 : 6,
          dmg: dmgOf(run, s.dmg), r: 6, pierce: 0, life: 2.6, color: w.evo ? '#ff7b8f' : '#ff3d5a', shape: 'missile', size: 8, trail: true,
          explode: { r: areaOf(run, s.rad), dmg: dmgOf(run, s.dmg) }, delay: i * 0.04,
        });
      }
      Audio.play('missile');
    },
  },

  mines: {
    name: 'Mine Layer', color: '#ffd23b', desc: 'Drops proximity mines behind you. Lure enemies into them.',
    levels: ['+35% damage', 'Faster drops, more mines', '+25% damage, bigger blasts', 'Faster drops, +30% damage'],
    evo: { passive: 'thrusters', name: 'WAKE OF RUIN', desc: 'A constant trail of mines pours out as you fly.' },
    stats: (l) => ({ dmg: lv([40, 55, 55, 70, 90], l), rad: lv([85, 85, 85, 105, 105], l), cd: lv([1.3, 1.3, 1.0, 1.0, 0.8], l), max: lv([6, 6, 8, 8, 12], l) }),
    update(run, w, dt) {
      w.t -= dt;
      const P = run.player, st = P.st;
      if (w.t > 0) return;
      if (w.evo) {
        const sp = Math.hypot(P.vx, P.vy);
        w.t = cd(run, sp < 40 ? 0.6 : 0.17);
        if (run.countObjs('mine') < 45) spawnMine(run, P.x, P.y, dmgOf(run, 70), areaOf(run, 90), 0.25, true);
        return;
      }
      const s = this.stats(w.level);
      w.t = cd(run, s.cd);
      const n = 1 + st.extra;
      for (let i = 0; i < n; i++) {
        if (run.countObjs('mine') >= s.max + st.extra * 2) break;
        spawnMine(run, P.x + rand(-18, 18) * i, P.y + rand(-18, 18) * i, dmgOf(run, s.dmg), areaOf(run, s.rad), 0.5, false);
      }
    },
  },

  shockwave: {
    name: 'Shockwave', color: '#3dc8ff', desc: 'Periodically blasts a ring of force outward, knocking enemies back.',
    levels: ['+35% damage', 'Bigger ring, faster recharge', '+25% damage', 'Bigger ring, double pulse'],
    evo: { passive: 'nanobots', name: 'QUAKE HEART', desc: 'Enormous quakes that heal you for every enemy struck.' },
    stats: (l) => ({ dmg: lv([22, 30, 30, 38, 46], l), rad: lv([170, 170, 210, 210, 240], l), cd: lv([2.6, 2.6, 2.3, 2.3, 2.1], l), pulses: lv([1, 1, 1, 1, 2], l) }),
    update(run, w, dt) {
      w.t -= dt;
      if (w.t > 0) return;
      const st = run.player.st;
      const s = w.evo ? { dmg: 80, rad: 380, cd: 1.8, pulses: 1 } : this.stats(w.level);
      w.t = cd(run, s.cd);
      const rad = areaOf(run, s.rad) * (1 + st.extra * 0.15);
      for (let i = 0; i < s.pulses; i++) spawnShock(run, rad, dmgOf(run, s.dmg), w.evo, i * 0.25);
    },
  },
};
export const WEAPON_IDS = Object.keys(WEAPONS);

// ---------- Player-owned world objects ----------
export function spawnWell(run, sx, sy, tx, ty, rad, dur, dps, evo) {
  const o = { kind: 'well', x: sx, y: sy, tx, ty, t: 0, flight: 0.35, rad, dur, dps, evo, tick: 0, alive: true };
  o.update = (dt) => {
    o.t += dt;
    if (o.t < o.flight) {
      const k = o.t / o.flight;
      o.x = sx + (tx - sx) * k; o.y = sy + (ty - sy) * k;
      return true;
    }
    if (!o.landed) { o.landed = true; o.x = tx; o.y = ty; run.grid.impulse(tx, ty, -500, rad * 1.6); Audio.play('explode', 0.4); }
    const life = o.t - o.flight;
    const pull = evo ? 430 : 270;
    o.tick -= dt;
    const doTick = o.tick <= 0;
    if (doTick) o.tick = 0.25;
    run.queryEnemies(o.x, o.y, rad, (e) => {
      const tg = e.parent || e;
      if (tg.boss) { if (doTick) run.damage(e, dps * 0.25, { color: '#d69bff', noText: true }); return; }
      const dx = o.x - tg.x, dy = o.y - tg.y, d = Math.hypot(dx, dy) || 1;
      if (d > rad + tg.r) return;
      const f = pull * (tg.heavy ? 0.35 : 1);
      tg.x += (dx / d) * f * dt * Math.min(1, d / 30); tg.y += (dy / d) * f * dt * Math.min(1, d / 30);
      if (doTick) run.damage(e, dps * 0.25, { color: '#d69bff', noText: Math.random() < 0.5 });
    });
    if (Math.random() < 0.6) {
      const a = Math.random() * TAU, r = rad * (0.7 + Math.random() * 0.4);
      run.fx.particles.add(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, -Math.cos(a) * r * 2, -Math.sin(a) * r * 2, 0.4, 3, evo ? '#ff7bff' : '#b44bff', 1, 0.97);
    }
    if (life >= dur) {
      if (evo) {
        run.explode(o.x, o.y, rad * 1.25, dps * 3.6, '#ff7bff', { big: true });
      }
      return false;
    }
    return true;
  };
  o.draw = (view) => {
    const ctx = view.ctx;
    if (!o.landed) { view.sprite(dotSprite(evo ? '#ff7bff' : '#b44bff', 8), o.x, o.y, 0, 1.2); return; }
    const life = o.t - o.flight;
    const k = Math.min(1, life * 5) * (life > dur - 0.2 ? (dur - life) / 0.2 : 1);
    view.apply();
    const grd = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rad);
    grd.addColorStop(0, 'rgba(0,0,0,0.9)');
    grd.addColorStop(0.25, evo ? 'rgba(255,90,255,0.45)' : 'rgba(180,75,255,0.4)');
    grd.addColorStop(1, 'rgba(120,40,200,0)');
    ctx.globalAlpha = k * run.fieldAlpha('well', rad);
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(o.x, o.y, rad, 0, TAU); ctx.fill();
    ctx.strokeStyle = evo ? '#ff7bff' : '#b44bff'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const rr = rad * (1 - ((run.time * 0.9 + i / 3) % 1));
      ctx.globalAlpha = k * 0.6 * (rr / rad);
      ctx.beginPath(); ctx.arc(o.x, o.y, rr, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  run.addObj(o);
}

export function spawnMine(run, x, y, dmg, rad, arm, small) {
  const o = { kind: 'mine', x, y, t: 0, arm, life: 14 };
  o.update = (dt) => {
    o.t += dt;
    if (o.t < arm) return true;
    let trig = o.t > o.life;
    if (!trig) run.queryEnemies(x, y, 48, (e) => { if (dist2(x, y, e.x, e.y) < (48 + e.r) ** 2) { trig = true; return false; } });
    if (trig) { run.explode(x, y, rad, dmg, '#ffd23b'); return false; }
    return true;
  };
  o.draw = (view) => {
    const armed = o.t >= arm;
    const blink = armed && (Math.floor(run.time * 4 + x) % 2 === 0);
    view.sprite(glowSprite('mine', blink ? '#ffffff' : '#ffd23b', small ? 7 : 10), x, y, o.t * 0.8);
  };
  run.addObj(o);
}

function spawnShock(run, rad, dmg, evo, delay) {
  const P = run.player;
  const o = { kind: 'shock', t: -delay, rad, hit: new Set(), healed: 0 };
  const dur = 0.38;
  o.update = (dt) => {
    o.t += dt;
    if (o.t < 0) return true;
    if (!o.started) {
      o.started = true;
      run.grid.impulse(P.x, P.y, evo ? 900 : 500, rad * 1.2);
      Audio.play('explode', evo ? 1 : 0.5);
    }
    const r = rad * Math.min(1, o.t / dur);
    run.queryEnemies(P.x, P.y, r, (e) => {
      const tg = e.parent || e;
      if (o.hit.has(tg)) return;
      if (dist2(P.x, P.y, e.x, e.y) > (r + e.r) ** 2) return;
      o.hit.add(tg);
      const a = Math.atan2(e.y - P.y, e.x - P.x);
      run.damage(e, dmg, { knock: evo ? 420 : 300, kx: Math.cos(a), ky: Math.sin(a), color: '#9fe6ff' });
      if (evo && o.healed < 10) { o.healed += 0.4; run.heal(0.4, true); }
    });
    return o.t < dur;
  };
  o.draw = (view) => {
    if (o.t < 0) return;
    const ctx = view.ctx, k = o.t / dur;
    view.apply();
    ctx.strokeStyle = evo ? '#7dffbe' : '#3dc8ff';
    ctx.globalAlpha = 1 - k * 0.8;
    ctx.lineWidth = 10 * (1 - k) + 2;
    ctx.beginPath(); ctx.arc(P.x, P.y, rad * Math.min(1, k), 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  };
  run.addObj(o);
}

// ---------- Ultimates ----------
export const ULTS = {
  nova(run) {
    const P = run.player;
    const rad = 650;
    run.explode(P.x, P.y, rad, run.player.st.dmg * 260, '#00f0ff', { big: true, knock: 700, noSound: true });
    run.clearBullets(P.x, P.y, rad * 1.3);
    run.fx.particles.ring(P.x, P.y, '#ffffff', rad, 0.6, 20);
    run.fx.particles.ring(P.x, P.y, '#00f0ff', rad * 0.7, 0.8, 30);
    run.grid.impulse(P.x, P.y, 2200, 900);
    run.flash('#00f0ff', 0.5);
  },
  overdrive(run) { run.player.buff('overdrive', 6); run.flash('#ffe23d', 0.3); },
  aegis(run) { run.player.buff('aegis', 4); run.player.invuln = Math.max(run.player.invuln, 4); run.flash('#3dff9e', 0.3); },
  phase(run) { run.player.buff('phase', 5); run.slowmo = 5; run.flash('#c03dff', 0.4); },
  turrets(run) {
    const P = run.player;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      spawnTurret(run, P.x + Math.cos(a) * 110, P.y + Math.sin(a) * 110);
    }
    run.flash('#ff9a3d', 0.25);
  },
  inferno(run) {
    const P = run.player;
    const o = { kind: 'inferno', t: 0, hit: new Set(), x: P.x, y: P.y };
    o.update = (dt) => {
      o.t += dt;
      const r = 900 * Math.min(1, o.t / 1.2);
      run.queryEnemies(o.x, o.y, r, (e) => {
        const tg = e.parent || e;
        if (o.hit.has(tg) || dist2(o.x, o.y, e.x, e.y) > r * r) return;
        o.hit.add(tg);
        run.damage(e, run.player.st.dmg * 120, { color: '#ff9a3d', burn: 60 * run.player.st.dmg });
      });
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * TAU;
        run.fx.particles.add(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r, Math.cos(a) * 120, Math.sin(a) * 120, 0.6, 7, Math.random() < 0.5 ? '#ff5a1f' : '#ffd23b', 0, 0.95);
      }
      return o.t < 1.3;
    };
    o.draw = (view) => {
      const ctx = view.ctx; view.apply();
      const r = 900 * Math.min(1, o.t / 1.2);
      ctx.strokeStyle = '#ff6a1f'; ctx.lineWidth = 26; ctx.globalAlpha = 0.6 * (1 - o.t / 1.3);
      ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    };
    run.addObj(o);
    run.clearBullets(P.x, P.y, 500);
    run.flash('#ff5a1f', 0.4);
    run.grid.impulse(P.x, P.y, 1500, 900);
  },
  tempest(run) {
    const o = { kind: 'tempest', t: 0, next: 0, n: 0 };
    o.update = (dt) => {
      o.t += dt; o.next -= dt;
      while (o.next <= 0 && o.n < 40) {
        o.next += 0.1; o.n++;
        const P = run.player;
        const list = [];
        run.queryEnemies(P.x, P.y, 800, (e) => { list.push(e); });
        let x, y, e = null;
        if (list.length) { e = list[Math.floor(Math.random() * list.length)]; x = e.x; y = e.y; }
        else { x = P.x + rand(-500, 500); y = P.y + rand(-300, 300); }
        run.addLightning([[x + rand(-60, 60), y - 700], [x, y]], '#d5e0ff', 0.25);
        run.explode(x, y, 90, run.player.st.dmg * 70, '#b8c6ff', { noSound: o.n % 3 !== 0, stun: 0.6 });
      }
      return o.n < 40;
    };
    o.draw = () => {};
    run.addObj(o);
    run.flash('#7f9bff', 0.3);
  },
  singularity(run) {
    const P = run.player;
    const x = P.mx, y = P.my;
    const o = { kind: 'bh', t: 0, x, y };
    o.update = (dt) => {
      o.t += dt;
      const rad = 420;
      run.queryEnemies(x, y, rad, (e) => {
        const tg = e.parent || e;
        const dx = x - tg.x, dy = y - tg.y, d = Math.hypot(dx, dy) || 1;
        if (!tg.boss) { tg.x += dx / d * 520 * dt; tg.y += dy / d * 520 * dt; }
        if (d < 60 + tg.r) run.damage(e, run.player.st.dmg * (tg.boss ? 300 : 1000) * dt, { noText: true, color: '#c04bff' });
        else if (Math.random() < 0.1) run.damage(e, run.player.st.dmg * 20, { color: '#c04bff' });
      });
      run.clearBullets(x, y, 200);
      if (Math.random() < 0.9) {
        const a = Math.random() * TAU, r = 300 + Math.random() * 120;
        run.fx.particles.add(x + Math.cos(a) * r, y + Math.sin(a) * r, -Math.cos(a) * 700, -Math.sin(a) * 700, 0.45, 4, '#c04bff', 1, 0.99);
      }
      run.grid.impulse(x, y, -120, 500);
      if (o.t >= 5) { run.explode(x, y, 380, run.player.st.dmg * 300, '#ff7bff', { big: true }); return false; }
      return true;
    };
    o.draw = (view) => {
      const ctx = view.ctx; view.apply();
      const k = Math.min(1, o.t * 3) * (o.t > 4.7 ? (5 - o.t) / 0.3 : 1);
      const grd = ctx.createRadialGradient(x, y, 0, x, y, 200 * k);
      grd.addColorStop(0, '#000'); grd.addColorStop(0.35, '#000'); grd.addColorStop(0.5, 'rgba(200,80,255,0.8)'); grd.addColorStop(1, 'rgba(120,40,200,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(x, y, 200 * k, 0, TAU); ctx.fill();
    };
    run.addObj(o);
    run.flash('#b44bff', 0.3);
  },
  spectrum(run) {
    const o = { kind: 'spectrum', t: 0, tick: 0 };
    const cols = ['#ff3d5a', '#ffe23d', '#3dff9e', '#3dc8ff', '#c03dff', '#ff4bd8'];
    o.update = (dt) => {
      o.t += dt; o.tick -= dt;
      const P = run.player;
      if (o.tick <= 0) {
        o.tick = 0.08;
        for (let i = 0; i < 6; i++) {
          const a = o.t * 2.2 + (i / 6) * TAU;
          run.beamHit(P.x, P.y, P.x + Math.cos(a) * 1100, P.y + Math.sin(a) * 1100, 26, run.player.st.dmg * 32, { color: cols[i], noText: Math.random() < 0.7 });
        }
      }
      return o.t < 4;
    };
    o.draw = (view) => {
      const ctx = view.ctx, P = run.player; view.apply();
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const a = o.t * 2.2 + (i / 6) * TAU;
        const x2 = P.x + Math.cos(a) * 1100, y2 = P.y + Math.sin(a) * 1100;
        ctx.strokeStyle = cols[i]; ctx.globalAlpha = 0.35; ctx.lineWidth = 60;
        ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineWidth = 22; ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.stroke();
      }
    };
    run.addObj(o);
    run.flash('#ff4bd8', 0.3);
  },
  timestop(run) {
    run.timestop = 4;
    run.flash('#39ff88', 0.5);
    Audio.play('freeze');
  },
};

function spawnTurret(run, x, y) {
  const o = { kind: 'turret', x, y, t: 0, cd: 0, a: 0 };
  o.update = (dt) => {
    o.t += dt; o.cd -= dt;
    if (o.cd <= 0) {
      const e = run.nearestEnemy(x, y, 700);
      if (e) {
        o.a = Math.atan2(e.y - y, e.x - x);
        o.cd = 0.12;
        run.addBullet({ x, y, a: o.a + rand(-0.05, 0.05), speed: 1000, dmg: run.player.st.dmg * 18, r: 5, pierce: 1, life: 0.8, color: '#ffb46b', shape: 'bolt', size: 9 });
        Audio.play('shoot', 0.8);
      }
    }
    return o.t < 10;
  };
  o.draw = (view) => {
    const k = o.t > 9.5 ? (Math.floor(o.t * 10) % 2) : 1;
    if (k) view.sprite(glowSprite('turret', '#ff9a3d', 16), x, y, o.a);
  };
  run.addObj(o);
}

// ---------- Upgrade offer generation ----------
// Returns array of option objects: {type:'weapon'|'passive'|'evo'|'heal'|'shards', id, levels, rarity}
// Fusions: specific pairs of max-level weapons fuse, each into its own new weapon (see fusions.js)
export const fusionName = (a, b) => { const f = fusionOf(a, b); return f ? FUSIONS[f].name : ''; };
// endgame: Threat tops out at 20; Limit Break pushes a finished weapon up to 5 ranks past max (+15% damage each)
export const THREAT_MAX = 20, LB_MAX = 5, LB_PER = 0.15;
// Limit Break: +15% per rank for the first 5 ranks, then +6% per rank with no cap
export const lbBonus = (lb) => LB_PER * Math.min(lb, LB_MAX) + 0.06 * Math.max(0, lb - LB_MAX);

export function buildOffers(run, count, rng, PASSIVES, opts = {}) {
  const P = run.player, st = P.st;
  const pool = [];
  const wslots = 6, pslots = 6;
  for (const w of P.weapons) {
    // an unevolved fusion evolves once you hold the evolution passive of either weapon it was fused from
    if (w.fusion) {
      // an evolved fusion ascends by absorbing its one partner weapon at max level
      const A = w.evo && !w.asc ? ascFor(w.fusion) : null;
      if (A && run.feat('ascended') && P.weapons.some((x) => x.id === A.third && !x.fusion && (x.evo || x.level >= 5)) && !opts.ownedOnly) pool.push({ type: 'ascend', id: w.id, fusion: w.fusion, b: A.third, asc: A.id, weight: 30 });
      if (!w.evo && fusionPassives(w.fusion, WEAPONS).some((id) => P.passives.some((p) => p.id === id))) pool.push({ type: 'evo', id: w.id, fusion: w.fusion, weight: 30 });
      continue;
    }
    if (w.evo) continue;
    if (w.level < 5) pool.push({ type: 'weapon', id: w.id, weight: 10 });
    else {
      const ev = WEAPONS[w.id].evo;
      if (P.passives.some((p) => p.id === ev.passive)) pool.push({ type: 'evo', id: w.id, weight: 30 });
    }
  }
  // fusion: two max-level weapons merge into one slot, freeing a slot for a new weapon
  // a pair qualifies once one weapon is evolved and its partner is at max level
  const ready = P.weapons.filter((w) => !w.fusion && (w.evo || w.level >= 5));
  if (ready.length >= 2 && !opts.ownedOnly && run.feat('fusions')) {
    const recipes = [];
    // any two weapons at max level (evolved or not) can fuse; the fusion starts evolved if either weapon was
    for (let i = 0; i < ready.length; i++) for (let j = i + 1; j < ready.length; j++) { const f = fusionOf(ready[i].id, ready[j].id); if (f) recipes.push(f); }
    // offer up to two different recipes so you choose which fusion to make
    for (let k = 0; k < 2 && recipes.length; k++) {
      const f = recipes.splice(Math.floor(rng.next() * recipes.length), 1)[0];
      const evo = P.weapons.some((w) => (w.id === FUSIONS[f].a || w.id === FUSIONS[f].b) && w.evo);
      pool.push({ type: 'fusion', id: FUSIONS[f].a, b: FUSIONS[f].b, fusion: f, evo, weight: 14 });
    }
  }
  // chests (ownedOnly) only upgrade what you already have, so they never fill a slot you wanted for something else
  if (P.weapons.length < wslots && !opts.ownedOnly) {
    for (const id of WEAPON_IDS) if (!P.weapons.some((w) => w.id === id || w.fused === id || w.absorbed === id)) pool.push({ type: 'weapon', id, weight: 5.5 });
  }
  for (const p of P.passives) if (p.level < PASSIVES[p.id].max) pool.push({ type: 'passive', id: p.id, weight: 8 });
  if (P.passives.length < pslots && !opts.ownedOnly) {
    for (const id of Object.keys(PASSIVES)) if (!P.passives.some((p) => p.id === id)) pool.push({ type: 'passive', id, weight: 5 });
  }
  // Nudge toward partner passives of owned weapons
  for (const o of pool) {
    if (o.type === 'passive' && P.weapons.some((w) => !w.evo && (w.fusion ? fusionPassives(w.fusion, WEAPONS).includes(o.id) : WEAPONS[w.id].evo.passive === o.id))) o.weight *= 1.6;
  }
  const out = [];
  const taken = new Set();
  // evolutions always shown first if available
  for (const o of pool) if ((o.type === 'evo' || o.type === 'fusion' || o.type === 'ascend') && out.length < count) { out.push(o); taken.add(o.type + (o.fusion || o.id)); }
  while (out.length < count) {
    const avail = pool.filter((o) => !taken.has(o.type + (o.fusion || o.id)));
    if (!avail.length) break;
    const o = rng.weighted(avail, (x) => x.weight);
    taken.add(o.type + (o.fusion || o.id));
    out.push(o);
  }
  // build complete: Limit Break your weapons and optionally Provoke a higher Threat for score
  const done = !pool.length;
  const provokeOk = !opts.ownedOnly && (run.mode === 'endless' || run.mode === 'gauntlet') && (run.threat || 0) < THREAT_MAX;
  const mods = Object.keys(MODULES).filter((id) => (P.mods[id] || 0) < MODULES[id].max && !(run.mod === 'vampire' && id === 'm_leech'));
  const takeMod = () => out.push({ type: 'mod', id: mods.splice(Math.floor(rng.next() * mods.length), 1)[0] });
  const apex = Object.keys(APEX);
  const takeApex = () => out.push({ type: 'apex', id: apex.splice(Math.floor(rng.next() * apex.length), 1)[0] });
  if (out.length < count && done) {
    // build complete: a mix that always makes you stronger. Limit Break (no cap) pushes a weapon,
    // a module if any are left, Apex upgrades for every stat, and sometimes Provoke for score.
    const lbs = P.weapons.filter((w) => w.evo || w.fusion || w.level >= 5);
    if (lbs.length && rng.next() < (opts.ownedOnly ? 0.5 : 0.75)) out.push({ type: 'limit', id: lbs[Math.floor(rng.next() * lbs.length)].id });
    if (out.length < count && mods.length && rng.next() < 0.5) takeMod();
    if (provokeOk && out.length < count && rng.next() < 0.3) out.push({ type: 'provoke', id: 'provoke' });
    if (out.length < count && !opts.ownedOnly && P.hp < P.st.maxHp * 0.4 && rng.next() < 0.5) out.push({ type: 'heal', id: 'heal' });
    while (out.length < count && apex.length) takeApex();
  }
  // slots full but some upgrades left: top up with modules, then Apex upgrades
  while (out.length < count && mods.length) takeMod();
  while (out.length < count && apex.length) takeApex();
  while (out.length < count) out.push({ type: 'heal', id: 'heal' });
  // rarity
  const luck = st.luck * (run.mod === 'lucky' ? 3 : 1);
  for (const o of out) {
    o.rarity = 'common'; o.levels = 1;
    if (o.type === 'weapon' || o.type === 'passive') {
      const owned = o.type === 'weapon' ? P.weapons.find((w) => w.id === o.id) : P.passives.find((p) => p.id === o.id);
      const cur = owned ? owned.level : 0;
      const max = o.type === 'weapon' ? 5 : PASSIVES[o.id].max;
      const r = rng.next();
      if (owned && r < 0.035 * (1 + luck * 2) && max - cur >= 3) { o.rarity = 'epic'; o.levels = 3; }
      else if (owned && r < 0.14 * (1 + luck) && max - cur >= 2) { o.rarity = 'rare'; o.levels = 2; }
    }
    if (o.type === 'evo') o.rarity = 'evo';
    if (o.type === 'fusion') o.rarity = 'fusion';
    if (o.type === 'ascend') o.rarity = 'ascend';
    if (o.type === 'limit') o.rarity = 'limit';
    if (o.type === 'apex') {
      const r = rng.next();
      o.rarity = r < 0.035 * (1 + luck * 2) ? 'epic' : r < 0.14 * (1 + luck) ? 'rare' : 'apex';
      o.levels = o.rarity === 'epic' ? 3 : o.rarity === 'rare' ? 2 : 1;
    }
  }
  return out;
}
