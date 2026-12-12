// Weapon fusions: specific pairs of max-level weapons combine into a brand-new weapon (evolved if either parent was).
// Each recipe is its own attack built from what the two parents would do together.
import { TAU, rand, clamp, dist2, segDist2 } from './util.js';
import { glowSprite, dotSprite } from './fx.js';
import { Audio } from './audio.js';
import { cd, dmgOf, areaOf, spawnWell, spawnMine } from './weapons.js';

// ---------- shared helpers ----------
// lightning that hops from a point through up to n enemies
export function chain(run, x, y, n, range, dmg, color, stun = 0, seen = new Set()) {
  const pts = [[x, y]];
  let cx = x, cy = y;
  for (let i = 0; i < n; i++) {
    const e = run.nearestEnemy(cx, cy, range, seen);
    if (!e) break;
    seen.add(e.parent || e);
    pts.push([e.x, e.y]);
    run.damage(e, dmg, { color, stun, noText: i > 0 && Math.random() < 0.5 });
    cx = e.x; cy = e.y;
  }
  if (pts.length > 1) run.addLightning(pts, color);
  return pts.length - 1;
}
// drag non-boss enemies toward a point
export function pull(run, x, y, rad, str, dt) {
  run.queryEnemies(x, y, rad, (e) => {
    const tg = e.parent || e;
    if (tg.boss || tg.dead) return;
    const dx = x - tg.x, dy = y - tg.y, d = Math.hypot(dx, dy) || 1;
    if (d > rad + tg.r) return;
    const f = str * (tg.heavy ? 0.35 : 1) * dt * Math.min(1, d / 30);
    tg.x += (dx / d) * f; tg.y += (dy / d) * f;
  });
}
// first enemy along a line (returns {e, t} with t the distance along it)
export function firstOnLine(run, x1, y1, a, len, width) {
  const x2 = x1 + Math.cos(a) * len, y2 = y1 + Math.sin(a) * len;
  let best = null, bt = Infinity;
  run.queryEnemies((x1 + x2) / 2, (y1 + y2) / 2, len / 2 + width + 40, (e) => {
    const tg = e.parent || e;
    if (tg.dead || tg.spawnT > 0 || tg.hidden) return;
    const lim = width / 2 + e.r;
    if (segDist2(e.x, e.y, x1, y1, x2, y2) > lim * lim) return;
    const t = (e.x - x1) * Math.cos(a) + (e.y - y1) * Math.sin(a);
    if (t > 0 && t < bt) { bt = t; best = e; }
  });
  return best ? { e: best, t: bt } : null;
}
// contact damage with a per-enemy cooldown (saws, nodes, fences)
export function touch(run, x, y, r, dmg, key, every, o = {}) {
  run.queryEnemies(x, y, r + 30, (e) => {
    if (dist2(x, y, e.x, e.y) > (r + e.r) ** 2) return;
    const tg = e.parent || e;
    if ((tg.hitT[key] || 0) > run.time) return;
    tg.hitT[key] = run.time + every;
    run.damage(e, dmg, o);
  });
}
// spreading ring of force from the ship
export function ring(run, rad, dmg, color, o = {}) {
  const P = run.player;
  const obj = { kind: 'shock', t: 0, rad, hit: new Set() };
  const dur = 0.4;
  run.grid.impulse(P.x, P.y, 800, rad * 1.2);
  Audio.play('explode', 0.8);
  obj.update = (dt) => {
    obj.t += dt;
    const r = rad * Math.min(1, obj.t / dur);
    run.queryEnemies(P.x, P.y, r, (e) => {
      const tg = e.parent || e;
      if (obj.hit.has(tg) || dist2(P.x, P.y, e.x, e.y) > (r + e.r) ** 2) return;
      obj.hit.add(tg);
      const a = Math.atan2(e.y - P.y, e.x - P.x);
      run.damage(e, dmg, { knock: o.knock ?? 320, kx: Math.cos(a), ky: Math.sin(a), color, burn: o.burn, plasma: o.plasma, stun: o.stun });
      if (o.onHit) o.onHit(e, obj);
    });
    if (o.fire && Math.random() < 0.9) for (let i = 0; i < 6; i++) { const a = Math.random() * TAU; run.fx.particles.add(P.x + Math.cos(a) * r, P.y + Math.sin(a) * r, Math.cos(a) * 120, Math.sin(a) * 120, 0.4, 4, Math.random() < 0.5 ? color : '#ffd23b', 0, 0.92); }
    return obj.t < dur;
  };
  obj.draw = (view) => {
    const ctx = view.ctx, k = obj.t / dur;
    view.apply();
    ctx.strokeStyle = color; ctx.globalAlpha = 1 - k * 0.8; ctx.lineWidth = 14 * (1 - k) + 2;
    ctx.beginPath(); ctx.arc(P.x, P.y, rad * Math.min(1, k), 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  };
  run.addObj(obj);
  return obj;
}
// lob something to a point; it hurts on the way and calls land() on arrival
export function lob(run, x, y, tx, ty, color, dmg, land, size = 5) {
  const d = Math.hypot(tx - x, ty - y), a = Math.atan2(ty - y, tx - x), speed = 900;
  run.addBullet({ x, y, a, speed, dmg, r: 6, pierce: 999, life: d / (speed * run.player.st.projSpeed) / run.player.st.duration, color, shape: 'dot', size, onEnd: (r2, b) => land(b.x, b.y) });
}
// a burning patch of ground
export function firePool(run, x, y, rad, dps, burn, dur) {
  const o = { kind: 'fire', x, y, t: 0, tick: 0 };
  o.update = (dt) => {
    o.t += dt; o.tick -= dt;
    if (o.tick <= 0) {
      o.tick = 0.25;
      run.queryEnemies(x, y, rad, (e) => { if (dist2(x, y, e.x, e.y) < (rad + e.r) ** 2) run.damage(e, dps * 0.25, { burn, color: '#ff8a3d', noText: Math.random() < 0.7 }); });
    }
    if (Math.random() < 0.7) { const a = Math.random() * TAU, r = Math.random() * rad; run.fx.particles.add(x + Math.cos(a) * r, y + Math.sin(a) * r, rand(-20, 20), -rand(40, 110), 0.5, rand(3, 6), Math.random() < 0.5 ? '#ff5a1f' : '#ffb43d', 0, 0.95); }
    return o.t < dur;
  };
  o.draw = (view) => {
    const ctx = view.ctx, k = Math.min(1, o.t * 4) * Math.min(1, (dur - o.t) * 2);
    view.apply();
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(255,140,40,0.45)'); g.addColorStop(0.7, 'rgba(255,70,20,0.25)'); g.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.globalAlpha = k * run.fieldAlpha('fire', rad); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  };
  run.addObj(o);
}
export const aimAt = (run, maxD = 460) => {
  const P = run.player;
  let tx = P.mx, ty = P.my;
  const d = Math.hypot(tx - P.x, ty - P.y);
  if (d > maxD) { tx = P.x + (tx - P.x) / d * maxD; ty = P.y + (ty - P.y) / d * maxD; }
  return [tx, ty];
};
// orbiting points around the ship
export function orbitPts(run, w, n, rad, spd, dt) {
  const P = run.player;
  w.ang = (w.ang || 0) + spd * dt;
  const out = [];
  for (let i = 0; i < n; i++) { const a = w.ang + (i / n) * TAU; out.push({ x: P.x + Math.cos(a) * rad, y: P.y + Math.sin(a) * rad, a }); }
  return out;
}
// drones that follow the ship in a ring
export function droneRing(run, w, n, rad, dt, spin = 0.8) {
  const P = run.player;
  w.d = w.d || [];
  while (w.d.length < n) w.d.push({ x: P.x, y: P.y, t: Math.random() * 0.5, a: 0 });
  w.d.length = n;
  w.spin = (w.spin || 0) + dt * spin;
  w.d.forEach((d, i) => {
    const a = w.spin + (i / n) * TAU;
    const tx = P.x + Math.cos(a) * rad, ty = P.y + Math.sin(a) * rad;
    d.x += (tx - d.x) * Math.min(1, dt * 6); d.y += (ty - d.y) * Math.min(1, dt * 6);
  });
  return w.d;
}
const drawDrones = (w, color, size = 10) => (run, ww, view) => { if (!ww.d) return; const img = glowSprite('drone', color, size); for (const d of ww.d) view.sprite(img, d.x, d.y, d.a || 0); };

// ---------- recipes ----------
export const FUSIONS = {
  // ======== Pulse Blaster ========
  tesla: {
    a: 'pulse', b: 'arc', name: 'TESLA REPEATER', color: '#8fd8ff',
    desc: 'Rapid electrified bolts. Every bolt that lands arcs lightning into the enemies behind it.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.12);
      const n = 3 + st.extra;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.12;
        run.addBullet({ x: P.x, y: P.y, a, speed: 1300, dmg: dmgOf(run, 26), r: 6, pierce: 2 + st.pierce, life: 0.8, color: '#bfeaff', shape: 'bolt', size: 11,
          onHit: (r2, b, e) => { if (Math.random() < 0.5) chain(r2, e.x, e.y, 3 + st.chain, areaOf(r2, 190), dmgOf(r2, 24), '#9fd8ff', 0.2, new Set([e.parent || e])); } });
      }
      Audio.play('shoot', 1.4);
    },
  },
  gauss: {
    a: 'pulse', b: 'railgun', name: 'GAUSS GATLING', color: '#d18bff',
    desc: 'A railgun with a machine-gun trigger. Hypervelocity slugs pierce every enemy in line, and every eighth shot is a full Annihilator blast.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.13);
      w.n = (w.n || 0) + 1;
      const big = w.n % 8 === 0;
      const n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.06 + rand(-0.025, 0.025);
        const len = big ? 2600 : 1500, wd = areaOf(run, big ? 34 : 9);
        const x2 = P.x + Math.cos(a) * len, y2 = P.y + Math.sin(a) * len;
        run.beamHit(P.x, P.y, x2, y2, wd, dmgOf(run, big ? 320 : 58), { color: '#e7b8ff', knock: big ? 160 : 40, crit: big ? true : undefined, noText: !big && Math.random() < 0.5 });
        run.addBeam(P.x, P.y, x2, y2, big ? '#ff7bff' : '#d18bff', wd * 1.5, big ? 0.32 : 0.09);
      }
      P.kick(big ? 140 : 30);
      if (big) { run.shake(0.2); Audio.play('rail'); } else Audio.play('shoot', 0.7);
    },
  },
  rocket: {
    a: 'pulse', b: 'missiles', name: 'ROCKET STREAM', color: '#ff6a7a',
    desc: 'A pulse rifle that fires micro-rockets: a constant stream of fast seeking warheads that explode on contact.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.09);
      w.side = -(w.side || 1);
      const n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const off = w.side * 10 + (i - (n - 1) / 2) * 14;
        const ox = Math.cos(P.aim + Math.PI / 2) * off, oy = Math.sin(P.aim + Math.PI / 2) * off;
        run.addBullet({ x: P.x + ox, y: P.y + oy, a: P.aim + rand(-0.08, 0.08), speed: 700, accel: 1800, maxSpeed: 1250 * st.projSpeed, homing: 4, dmg: dmgOf(run, 26), r: 5, life: 1.2,
          color: '#ff7b8f', shape: 'missile', size: 7, trail: true, explode: { r: areaOf(run, 48), dmg: dmgOf(run, 26) } });
      }
      Audio.play('missile', 1.5);
    },
  },

  // ======== Scatter Gun ========
  dragon: {
    a: 'scatter', b: 'flame', name: "DRAGON'S BREATH", color: '#ff7a2a',
    desc: 'Incendiary shotgun shells. Each blast is a wide spray of white-hot pellets that pierce, set everything ablaze and burst into flame where they stop.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.5);
      const n = 12 + st.extra * 2;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i / (n - 1) - 0.5) * 0.75 + rand(-0.04, 0.04);
        run.addBullet({ x: P.x, y: P.y, a, speed: rand(780, 940), dmg: dmgOf(run, 18), r: 7, pierce: 3 + st.pierce, life: 0.45, color: '#ffb43d', shape: 'flame', size: 5, drag: 0.975,
          burn: 26 * st.dmg * (st.burn || 1), plasma: true,
          onEnd: (r2, b) => { for (let k = 0; k < 2; k++) r2.addBullet({ x: b.x, y: b.y, a: Math.atan2(b.vy, b.vx) + rand(-0.6, 0.6), speed: 260, dmg: dmgOf(r2, 6), r: 9, grow: 20, pierce: 999, life: 0.35, color: '#ff6a1f', shape: 'flame', size: 6, burn: 18 * st.dmg, noEnd: true }); } });
      }
      P.kick(90);
      Audio.play('shotgun'); Audio.play('flame');
    },
  },
  cluster: {
    a: 'scatter', b: 'missiles', name: 'CLUSTER BARRAGE', color: '#ff8a3d',
    desc: 'The shotgun fires a fan of mini-rockets. Each one seeks, explodes, and scatters bomblets across the area.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.75);
      const n = 8 + st.extra * 2;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i / (n - 1) - 0.5) * 0.9;
        run.addBullet({ x: P.x, y: P.y, a, speed: 650, accel: 900, maxSpeed: 1000 * st.projSpeed, homing: 5, dmg: dmgOf(run, 34), r: 6, life: 1.1, color: '#ff9a5a', shape: 'missile', size: 8, trail: true,
          explode: { r: areaOf(run, 62), dmg: dmgOf(run, 34) },
          onEnd: (r2, b) => { for (let k = 0; k < 3; k++) r2.addBullet({ x: b.x, y: b.y, a: rand(0, TAU), speed: rand(180, 320), drag: 0.93, dmg: dmgOf(r2, 16), r: 4, life: 0.45, color: '#ffd23b', shape: 'dot', size: 4, explode: { r: areaOf(r2, 40), dmg: dmgOf(r2, 16) }, noEnd: true }); } });
      }
      P.kick(80);
      Audio.play('shotgun'); Audio.play('missile');
    },
  },
  mortar: {
    a: 'scatter', b: 'mines', name: 'MINE MORTAR', color: '#ffc23d',
    desc: 'Instead of pellets, the shotgun lobs a spread of live mines toward your cursor. They arm the moment they land.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.95);
      const n = 6 + st.extra;
      const [cx, cy] = aimAt(run, 420);
      const base = Math.atan2(cy - P.y, cx - P.x), dist = Math.max(160, Math.hypot(cx - P.x, cy - P.y));
      for (let i = 0; i < n; i++) {
        const a = base + (i / (n - 1) - 0.5) * 0.8, d = dist * rand(0.75, 1.15);
        const tx = clamp(P.x + Math.cos(a) * d, 30, run.W - 30), ty = clamp(P.y + Math.sin(a) * d, 30, run.H - 30);
        lob(run, P.x, P.y, tx, ty, '#ffd23b', dmgOf(run, 14), (x, y) => { if (run.countObjs('mine') < 60) spawnMine(run, x, y, dmgOf(run, 95), areaOf(run, 92), 0.12, false); }, 6);
      }
      P.kick(70);
      Audio.play('shotgun');
    },
  },
  stormshot: {
    a: 'scatter', b: 'arc', name: 'STORM BUCKSHOT', color: '#b8c6ff',
    desc: 'Charged pellets. Every pellet that hits discharges, sending lightning jumping to the enemies around it and stunning them.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.48);
      const n = 10 + st.extra * 2;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i / (n - 1) - 0.5) * 0.65 + rand(-0.04, 0.04);
        run.addBullet({ x: P.x, y: P.y, a, speed: rand(820, 960), dmg: dmgOf(run, 17), r: 5, pierce: 1 + st.pierce, life: 0.42, color: '#d5e0ff', shape: 'dot', size: 4, drag: 0.97,
          onHit: (r2, b, e) => chain(r2, e.x, e.y, 2 + st.chain, areaOf(r2, 170), dmgOf(r2, 22), '#b8c6ff', 0.3, new Set([e.parent || e])) });
      }
      P.kick(80);
      Audio.play('shotgun'); Audio.play('zap');
    },
  },

  // ======== Railgun ========
  refractor: {
    a: 'railgun', b: 'prism', name: 'REFRACTOR', color: '#ff8ff0',
    desc: 'A railgun shot fired through a prism. The beam splits into a seven-colour fan at the first enemy it strikes.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.75);
      const cols = ['#ff3d5a', '#ff9a3d', '#ffe23d', '#3dff9e', '#3dc8ff', '#7f6bff', '#c03dff'];
      const shots = 1 + Math.ceil(st.extra / 2);
      for (let s = 0; s < shots; s++) {
        const a = P.aim + (s - (shots - 1) / 2) * 0.12;
        const wd = areaOf(run, 22);
        const hit = firstOnLine(run, P.x, P.y, a, 1400, wd);
        const t = hit ? Math.min(hit.t, 900) : 520;
        const sx = P.x + Math.cos(a) * t, sy = P.y + Math.sin(a) * t;
        run.beamHit(P.x, P.y, sx, sy, wd, dmgOf(run, 230), { color: '#ffd0f5', knock: 120 });
        run.addBeam(P.x, P.y, sx, sy, '#ffffff', wd * 1.5, 0.28);
        const n = 7 + st.extra;
        for (let i = 0; i < n; i++) {
          const b = a + (i - (n - 1) / 2) * 0.13, len = 950;
          const x2 = sx + Math.cos(b) * len, y2 = sy + Math.sin(b) * len;
          run.beamHit(sx, sy, x2, y2, wd * 0.7, dmgOf(run, 150), { color: '#ffd0f5', knock: 80, noText: Math.random() < 0.4 });
          run.addBeam(sx, sy, x2, y2, cols[i % cols.length], wd, 0.28);
        }
        run.fx.particles.burst(sx, sy, '#ffffff', 18, 300, 0.4, 3);
      }
      P.kick(120); run.shake(0.15);
      Audio.play('rail'); Audio.play('laser');
    },
  },
  lance: {
    a: 'railgun', b: 'gravity', name: 'SINGULARITY LANCE', color: '#c66bff',
    desc: 'The rail shot leaves a gravity rift along its path that drags enemies into the line, then collapses in a second, far stronger beam.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.15);
      const n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.15, len = 1600;
        const x1 = P.x, y1 = P.y, x2 = x1 + Math.cos(a) * len, y2 = y1 + Math.sin(a) * len;
        const wd = areaOf(run, 24);
        run.beamHit(x1, y1, x2, y2, wd, dmgOf(run, 190), { color: '#e7a8ff', knock: 0 });
        run.addBeam(x1, y1, x2, y2, '#c66bff', wd * 1.5, 0.25);
        const dur = 1.0 * st.duration, R = areaOf(run, 190);
        const o = { kind: 'rift', t: 0 };
        o.update = (dt2) => {
          o.t += dt2;
          run.queryEnemies((x1 + x2) / 2, (y1 + y2) / 2, len / 2 + R, (e) => {
            const tg = e.parent || e;
            if (tg.boss || tg.dead) return;
            const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
            const k = clamp(((tg.x - x1) * dx + (tg.y - y1) * dy) / L2, 0, 1);
            const px = x1 + dx * k, py = y1 + dy * k, ex = px - tg.x, ey = py - tg.y, d = Math.hypot(ex, ey) || 1;
            if (d > R) return;
            const f = 520 * (tg.heavy ? 0.35 : 1) * dt2 * Math.min(1, d / 20);
            tg.x += ex / d * f; tg.y += ey / d * f;
          });
          if (Math.random() < 0.9) { const k = Math.random(); run.fx.particles.add(x1 + (x2 - x1) * k + rand(-R, R) * 0.6, y1 + (y2 - y1) * k + rand(-R, R) * 0.6, 0, 0, 0.35, 3, '#b44bff', 0); }
          if (o.t >= dur) {
            run.beamHit(x1, y1, x2, y2, wd * 2.6, dmgOf(run, 420), { color: '#ffb0ff', crit: true, knock: 260 });
            run.addBeam(x1, y1, x2, y2, '#ff7bff', wd * 3.5, 0.4);
            run.shake(0.25); run.grid.impulse((x1 + x2) / 2, (y1 + y2) / 2, 1400, 500);
            Audio.play('bigboom', 0.9);
            return false;
          }
          return true;
        };
        o.draw = (view) => {
          const ctx = view.ctx, k = o.t / dur;
          view.apply();
          ctx.strokeStyle = '#b44bff'; ctx.lineCap = 'round';
          ctx.globalAlpha = 0.18 + 0.25 * k; ctx.lineWidth = R * 0.5 * (1 - k * 0.7);
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.globalAlpha = 0.9; ctx.strokeStyle = '#000'; ctx.lineWidth = 4 + 6 * k;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.globalAlpha = 1;
        };
        run.addObj(o);
      }
      P.kick(130);
      Audio.play('rail');
    },
  },
  ion: {
    a: 'railgun', b: 'arc', name: 'ION CANNON', color: '#9fb8ff',
    desc: 'A charged rail beam. Every enemy it pierces becomes a lightning rod, throwing stunning arcs to everything nearby.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.8);
      const n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.1, len = 2200, wd = areaOf(run, 26);
        const x2 = P.x + Math.cos(a) * len, y2 = P.y + Math.sin(a) * len;
        const hit = run.beamHit(P.x, P.y, x2, y2, wd, dmgOf(run, 220), { color: '#d5e0ff', knock: 100, stun: 0.5 });
        run.addBeam(P.x, P.y, x2, y2, '#9fb8ff', wd * 1.6, 0.3);
        const seen = new Set(hit);
        let c = 0;
        for (const e of hit) { if (c++ >= 14) break; chain(run, e.x, e.y, 3 + st.chain, areaOf(run, 210), dmgOf(run, 70), '#c8d6ff', 0.5, seen); }
      }
      P.kick(120); run.shake(0.15);
      Audio.play('rail'); Audio.play('zap');
    },
  },

  // ======== Orbit Blades ========
  inferno: {
    a: 'orbit', b: 'flame', name: 'INFERNO WHEEL', color: '#ff6a1f',
    desc: 'Flamethrower nozzles mounted on the spinning blades. A ring of fire jets sprays outward in every direction as it turns.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 4 + st.extra;
      w.pts = orbitPts(run, w, n, areaOf(run, 70), 2.6, dt);
      for (const p of w.pts) touch(run, p.x, p.y, areaOf(run, 16), dmgOf(run, 24), 'iw', 0.3, { burn: 20 * st.dmg, plasma: true, color: '#ffb46b' });
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.06);
      const range = 300 * (0.7 + st.area * 0.3) * st.duration, life = 0.36;
      for (const p of w.pts) {
        const a = p.a + 0.5 + rand(-0.25, 0.25);
        run.addBullet({ x: p.x, y: p.y, a, speed: range / life, dmg: dmgOf(run, 12), r: 8, grow: areaOf(run, 26), pierce: 999, life, color: '#ff6a1f', shape: 'flame', size: 6, burn: 18 * st.dmg * (st.burn || 1), plasma: true, drag: 0.99 });
      }
      Audio.play('flame');
    },
    draw(run, w, view) { if (!w.pts) return; const img = glowSprite('saw', '#ff8a3d', areaOf(run, 15)); for (const p of w.pts) view.sprite(img, p.x, p.y, run.time * 10); },
  },
  corona: {
    a: 'orbit', b: 'arc', name: 'TESLA CORONA', color: '#a8c4ff',
    desc: 'Charged nodes orbit you with lightning crackling between them. Anything crossing the ring is fried and stunned, and the nodes zap nearby enemies.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 6 + st.extra;
      w.pts = orbitPts(run, w, n, areaOf(run, 150), 1.6, dt);
      w.z = (w.z || 0) - dt;
      if ((w.t -= dt) <= 0) {
        w.t = 0.15 / (st.fireRate * P.fireMult);
        for (let i = 0; i < n; i++) {
          const p = w.pts[i], q = w.pts[(i + 1) % n];
          run.beamHit(p.x, p.y, q.x, q.y, areaOf(run, 22), dmgOf(run, 26), { color: '#c8d6ff', stun: 0.25, noText: Math.random() < 0.6 });
          run.addLightning([[p.x, p.y], [q.x, q.y]], '#a8c4ff', 0.16);
        }
        Audio.play('zap', 1.6);
      }
      if (w.z <= 0) {
        w.z = cd(run, 0.45);
        for (const p of w.pts) chain(run, p.x, p.y, 1 + Math.floor(st.chain / 2), areaOf(run, 230), dmgOf(run, 55), '#d5e0ff', 0.3);
      }
    },
    draw(run, w, view) { if (!w.pts) return; const img = glowSprite('orb', '#d5e0ff', 8); for (const p of w.pts) view.sprite(img, p.x, p.y, 0); },
  },
  accretion: {
    a: 'orbit', b: 'gravity', name: 'ACCRETION DISK', color: '#c070ff',
    desc: 'A gravity disk around your ship drags every nearby enemy into a ring of fast-spinning saws.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 8 + st.extra, R = areaOf(run, 165);
      w.pts = orbitPts(run, w, n, R, 3.6, dt);
      // pull toward the saw ring, not the ship
      run.queryEnemies(P.x, P.y, R * 2.6, (e) => {
        const tg = e.parent || e;
        if (tg.boss || tg.dead) return;
        const dx = P.x - tg.x, dy = P.y - tg.y, d = Math.hypot(dx, dy) || 1;
        if (d > R * 2.6) return;
        const f = (d - R) * 2.2 * (tg.heavy ? 0.35 : 1) * dt;
        tg.x += dx / d * f; tg.y += dy / d * f;
      });
      for (const p of w.pts) touch(run, p.x, p.y, areaOf(run, 24), dmgOf(run, 48), 'ad', 0.25, { knock: 60, color: '#e0b0ff' });
    },
    draw(run, w, view) {
      if (!w.pts) return;
      const P = run.player, ctx = view.ctx, R = areaOf(run, 165);
      view.apply();
      const g = ctx.createRadialGradient(P.x, P.y, R * 0.6, P.x, P.y, R * 1.5);
      g.addColorStop(0, 'rgba(180,75,255,0)'); g.addColorStop(0.4, 'rgba(180,75,255,0.16)'); g.addColorStop(1, 'rgba(180,75,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(P.x, P.y, R * 1.5, 0, TAU); ctx.fill();
      const img = glowSprite('saw', '#d68bff', areaOf(run, 20));
      for (const p of w.pts) view.sprite(img, p.x, p.y, run.time * 14);
    },
  },
  boomerang: {
    a: 'orbit', b: 'shockwave', name: 'RICOCHET HALO', color: '#5dffc8',
    desc: 'Each shockwave flings your blades outward on the blast. They carve through the crowd to the edge of the ring and swing back to you.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 6 + st.extra;
      w.th = Math.max(0, (w.th || 0) - dt);
      const base = areaOf(run, 110), far = areaOf(run, 400);
      const k = w.th > 0 ? Math.sin(Math.PI * (1 - w.th / 1.1)) : 0;
      w.pts = orbitPts(run, w, n, base + (far - base) * k, 3.8 + k * 3, dt);
      for (const p of w.pts) touch(run, p.x, p.y, areaOf(run, 22), dmgOf(run, 52), 'rh', 0.22, { knock: 140, color: '#9fffdc' });
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 1.7);
      w.th = 1.1;
      ring(run, areaOf(run, 340) * (1 + st.extra * 0.1), dmgOf(run, 95), '#5dffc8', { knock: 380 });
      run.clearBullets(P.x, P.y, areaOf(run, 140));
    },
    draw(run, w, view) { if (!w.pts) return; const img = glowSprite('saw', '#7dffd8', areaOf(run, 20)); for (const p of w.pts) view.sprite(img, p.x, p.y, run.time * 16); },
  },
  lighthouse: {
    a: 'orbit', b: 'prism', name: 'LIGHTHOUSE', color: '#ffd0ff',
    desc: 'Prism lenses ride the orbit, so the beams sweep around you like a lighthouse, cutting through everything on every side.',
    beams(run, w) { const n = 4 + run.player.st.extra; return Array.from({ length: n }, (_, i) => (w.ang || 0) + (i / n) * TAU); },
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.ang = (w.ang || 0) + 1.5 * dt;
      if ((w.t -= dt) > 0) return;
      w.t = 0.1 / (st.fireRate * P.fireMult);
      const len = 640 * st.duration, wd = areaOf(run, 13);
      for (const a of this.beams(run, w)) run.beamHit(P.x + Math.cos(a) * 14, P.y + Math.sin(a) * 14, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len, wd, dmgOf(run, 150) * 0.1, { color: '#ffd0ff', noText: Math.random() < 0.7 });
      Audio.play('laser', 0.8);
    },
    draw(run, w, view) {
      const P = run.player, st = P.st, ctx = view.ctx, len = 640 * st.duration, wd = areaOf(run, 13);
      const cols = ['#ff6ae0', '#ffe23d', '#3dc8ff', '#3dff9e', '#c03dff', '#ff9a3d'];
      view.apply(); ctx.lineCap = 'butt';
      this.beams(run, w).forEach((a, i) => {
        const c = Math.cos(a), s = Math.sin(a), x0 = P.x + c * 14, y0 = P.y + s * 14, x1 = P.x + c * len, y1 = P.y + s * len;
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.06, cols[i % cols.length]); g.addColorStop(0.85, cols[i % cols.length]); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = g;
        ctx.globalAlpha = 0.25; ctx.lineWidth = wd * 2.6; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = 0.95; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      });
      ctx.globalAlpha = 1; ctx.lineCap = 'round';
    },
  },

  // ======== Drones ========
  strikewing: {
    a: 'drones', b: 'missiles', name: 'STRIKE WING', color: '#ff8a5a',
    desc: 'Your drones carry missile pods. Each one picks its own target and fires seeking rocket pairs.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 6 + st.extra + (P.ship.id === 'engineer' ? 1 : 0);
      const ds = droneRing(run, w, n, 70, dt, 1.4);
      for (const d of ds) {
        d.t -= dt;
        if (d.t > 0) continue;
        const e = run.nearestEnemy(d.x, d.y, 700);
        if (!e) { d.t = 0.15; continue; }
        d.t = cd(run, 0.85);
        d.a = Math.atan2(e.y - d.y, e.x - d.x);
        for (let k = -1; k <= 1; k += 2) run.addBullet({ x: d.x, y: d.y, a: d.a + k * 0.6, speed: 300, accel: 1500, maxSpeed: 900 * st.projSpeed, homing: 8, dmg: dmgOf(run, 30), r: 6, life: 2, color: '#ff9a7a', shape: 'missile', size: 7, trail: true, explode: { r: areaOf(run, 58), dmg: dmgOf(run, 30) } });
        Audio.play('missile', 1.3);
      }
    },
    draw: drawDrones(null, '#ffb08a', 10),
  },
  lattice: {
    a: 'drones', b: 'prism', name: 'LASER LATTICE', color: '#ff9ae8',
    desc: 'Drones spread out around you and link up with continuous lasers, forming a burning web that moves with you.',
    links(n) { const L = []; for (let i = 0; i < n; i++) { L.push([i, (i + 1) % n]); L.push([-1, i]); } return L; },
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 5 + st.extra + (P.ship.id === 'engineer' ? 1 : 0);
      const ds = droneRing(run, w, n, areaOf(run, 230), dt, 0.7);
      ds.forEach((d) => { d.a = Math.atan2(d.y - P.y, d.x - P.x); });
      if ((w.t -= dt) > 0) return;
      w.t = 0.1 / (st.fireRate * P.fireMult);
      const wd = areaOf(run, 10);
      for (const [i, j] of this.links(n)) {
        const p = i < 0 ? P : ds[i], q = ds[j];
        run.beamHit(p.x, p.y, q.x, q.y, wd, dmgOf(run, 200) * 0.1, { color: '#ffc0f0', noText: Math.random() < 0.7 });
      }
      Audio.play('laser', 0.9);
    },
    draw(run, w, view) {
      if (!w.d) return;
      const P = run.player, ctx = view.ctx, wd = areaOf(run, 10);
      view.apply(); ctx.lineCap = 'round';
      for (const [i, j] of this.links(w.d.length)) {
        const p = i < 0 ? P : w.d[i], q = w.d[j];
        ctx.strokeStyle = i < 0 ? '#ff4bd8' : '#ff9ae8';
        ctx.globalAlpha = 0.25; ctx.lineWidth = wd * 2.4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        ctx.globalAlpha = 0.9; ctx.lineWidth = wd * (0.85 + Math.sin(run.time * 30 + j) * 0.15); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const img = glowSprite('drone', '#ffc0f0', 10);
      for (const d of w.d) view.sprite(img, d.x, d.y, d.a);
    },
  },
  bomber: {
    a: 'drones', b: 'mines', name: 'BOMBER WING', color: '#ffbe5a',
    desc: 'Drones fly out over the enemy and carpet-bomb them, then race to the next target.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 4 + st.extra + (P.ship.id === 'engineer' ? 1 : 0);
      w.d = w.d || [];
      while (w.d.length < n) w.d.push({ x: P.x, y: P.y, t: Math.random() * 0.5, a: 0, tg: null });
      w.d.length = n;
      w.d.forEach((d, i) => {
        if (!d.tg || d.tg.dead || dist2(d.tg.x, d.tg.y, P.x, P.y) > 750 * 750) {
          const e = run.nearestEnemy(P.x + Math.cos(i * 1.7 + run.time) * 200, P.y + Math.sin(i * 1.7 + run.time) * 200, 600);
          d.tg = e ? (e.parent || e) : null;
        }
        const tx = d.tg ? d.tg.x : P.x + Math.cos(run.time + i * 1.6) * 70, ty = d.tg ? d.tg.y : P.y + Math.sin(run.time + i * 1.6) * 70;
        const a = Math.atan2(ty - d.y, tx - d.x), dd = Math.hypot(tx - d.x, ty - d.y);
        const sp = Math.min(dd / dt, 560);
        d.x += Math.cos(a) * sp * dt; d.y += Math.sin(a) * sp * dt; d.a = a;
        d.t -= dt;
        if (d.t <= 0 && d.tg && dd < 90) {
          d.t = cd(run, 0.55);
          const bx = d.x, by = d.y, o = { kind: 'bomb', t: 0 };
          o.update = (dt2) => { o.t += dt2; if (o.t >= 0.35) { run.explode(bx, by, areaOf(run, 95), dmgOf(run, 95), '#ffd23b', { noSound: Math.random() < 0.5 }); return false; } return true; };
          o.draw = (view) => view.sprite(glowSprite('mine', '#ffd23b', 7 * (1 - o.t)), bx, by, o.t * 8);
          run.addObj(o);
        }
      });
    },
    draw: drawDrones(null, '#ffd08a', 10),
  },
  relays: {
    a: 'drones', b: 'arc', name: 'STORM RELAYS', color: '#9ab0ff',
    desc: 'Drones become lightning relays. Each bolt leaps from your ship through every drone, and every drone strikes the enemies around it.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 5 + st.extra + (P.ship.id === 'engineer' ? 1 : 0);
      const ds = droneRing(run, w, n, areaOf(run, 200), dt, 1.0);
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.36);
      run.addLightning([[P.x, P.y], ...ds.map((d) => [d.x, d.y]), [ds[0].x, ds[0].y]], '#9ab0ff', 0.14);
      const seen = new Set();
      for (const d of ds) chain(run, d.x, d.y, 4 + st.chain, areaOf(run, 230), dmgOf(run, 60), '#d5e0ff', 0.35, seen);
      Audio.play('zap');
    },
    draw: drawDrones(null, '#c8d6ff', 10),
  },

  // ======== Flamethrower ========
  starforge: {
    a: 'flame', b: 'gravity', name: 'STAR FORGE', color: '#ffb03d',
    desc: 'You throw a miniature sun. Its gravity drags enemies into the fire, everything inside burns, and it ends in a supernova.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 2.6);
      const n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        let [tx, ty] = aimAt(run);
        if (i > 0) { tx += rand(-160, 160); ty += rand(-160, 160); }
        const rad = areaOf(run, 170), dur = 3.2 * st.duration, dps = dmgOf(run, 95);
        const o = { kind: 'sun', x: P.x, y: P.y, t: 0, tick: 0 };
        const sx = P.x, sy = P.y;
        o.update = (dt2) => {
          o.t += dt2;
          if (o.t < 0.35) { const k = o.t / 0.35; o.x = sx + (tx - sx) * k; o.y = sy + (ty - sy) * k; return true; }
          o.x = tx; o.y = ty;
          pull(run, o.x, o.y, rad * 1.2, 320, dt2);
          if ((o.tick -= dt2) <= 0) {
            o.tick = 0.25;
            run.queryEnemies(o.x, o.y, rad, (e) => { if (dist2(o.x, o.y, e.x, e.y) < (rad + e.r) ** 2) run.damage(e, dps * 0.25, { burn: 30 * st.dmg * (st.burn || 1), plasma: true, color: '#ffc46b', noText: Math.random() < 0.6 }); });
          }
          if (Math.random() < 0.8) { const a = Math.random() * TAU; run.fx.particles.add(o.x + Math.cos(a) * rad * 0.3, o.y + Math.sin(a) * rad * 0.3, Math.cos(a) * 200, Math.sin(a) * 200, 0.5, 5, Math.random() < 0.5 ? '#ff6a1f' : '#ffe23d', 0, 0.93); }
          if (o.t >= 0.35 + dur) { run.explode(o.x, o.y, rad * 1.5, dmgOf(run, 420), '#ffb03d', { big: true }); return false; }
          return true;
        };
        o.draw = (view) => {
          const ctx = view.ctx, life = o.t - 0.35;
          if (life < 0) { view.sprite(dotSprite('#ffd23b', 9), o.x, o.y, 0, 1.3); return; }
          const k = Math.min(1, life * 4), pulse = 1 + Math.sin(run.time * 12) * 0.05;
          view.apply();
          const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rad * pulse);
          g.addColorStop(0, 'rgba(255,255,230,0.95)'); g.addColorStop(0.18, 'rgba(255,210,60,0.85)'); g.addColorStop(0.45, 'rgba(255,110,30,0.35)'); g.addColorStop(1, 'rgba(255,60,20,0)');
          ctx.globalAlpha = k * run.fieldAlpha(o.kind, rad); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, rad * pulse, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
        };
        run.addObj(o);
      }
      Audio.play('flame');
    },
  },
  napalm: {
    a: 'flame', b: 'missiles', name: 'NAPALM STRIKE', color: '#ff5a2a',
    desc: 'Incendiary missiles. Every warhead splashes burning napalm that keeps scorching the ground for seconds.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      if (!run.nearestEnemy(P.x, P.y, 900)) { w.t = 0.2; return; }
      w.t = cd(run, 1.2);
      const n = 9 + st.extra;
      for (let i = 0; i < n; i++) {
        const a = P.aim + Math.PI + (i % 2 ? 1 : -1) * (0.8 + Math.random() * 0.9);
        run.addBullet({ x: P.x, y: P.y, a, speed: 260, accel: 1500, maxSpeed: 860 * st.projSpeed, homing: 8, dmg: dmgOf(run, 30), r: 6, life: 2.6, color: '#ff6a3d', shape: 'missile', size: 8, trail: true, delay: i * 0.04,
          explode: { r: areaOf(run, 60), dmg: dmgOf(run, 30) },
          onEnd: (r2, b) => { if (r2.countObjs('fire') < 40) firePool(r2, b.x, b.y, areaOf(r2, 78), dmgOf(r2, 55), 22 * st.dmg * (st.burn || 1), 3 * st.duration); } });
      }
      Audio.play('missile');
    },
  },
  heatwave: {
    a: 'flame', b: 'shockwave', name: 'HEATWAVE', color: '#ff7a3d',
    desc: 'Your ship radiates a searing aura, and each pulse is a ring of fire that sets everything it passes ablaze.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.au = (w.au || 0) - dt;
      if (w.au <= 0) {
        w.au = 0.25;
        const R = areaOf(run, 130);
        run.queryEnemies(P.x, P.y, R, (e) => { if (dist2(P.x, P.y, e.x, e.y) < (R + e.r) ** 2) run.damage(e, dmgOf(run, 14), { burn: 14 * st.dmg, color: '#ffb46b', noText: true }); });
      }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 1.6);
      ring(run, areaOf(run, 420) * (1 + st.extra * 0.15), dmgOf(run, 105), '#ff7a3d', { burn: 40 * st.dmg * (st.burn || 1), plasma: true, fire: true, knock: 280 });
    },
    draw(run, w, view) {
      const P = run.player, ctx = view.ctx, R = areaOf(run, 130);
      view.apply();
      const g = ctx.createRadialGradient(P.x, P.y, R * 0.3, P.x, P.y, R);
      g.addColorStop(0, 'rgba(255,120,40,0)'); g.addColorStop(0.7, 'rgba(255,110,40,0.12)'); g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(P.x, P.y, R, 0, TAU); ctx.fill();
    },
  },
  sunbeam: {
    a: 'flame', b: 'prism', name: 'SUNBEAM', color: '#ffcf5a',
    desc: 'The prism focuses the flame into a solid beam of plasma. It ignites everything it touches, and burning enemies explode when they die.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      if ((w.t -= dt) > 0) return;
      w.t = 0.1 / (st.fireRate * P.fireMult);
      const len = 720 * st.duration, wd = areaOf(run, 24);
      const n = 1 + st.extra;
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.16;
        run.beamHit(P.x + Math.cos(a) * 14, P.y + Math.sin(a) * 14, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len, wd, dmgOf(run, 170) * 0.1, { burn: 30 * st.dmg * (st.burn || 1), plasma: true, color: '#ffe0a0', noText: Math.random() < 0.6 });
        if (Math.random() < 0.6) { const k = Math.random() * len; run.fx.particles.add(P.x + Math.cos(a) * k, P.y + Math.sin(a) * k, rand(-60, 60), rand(-60, 60), 0.4, 4, Math.random() < 0.5 ? '#ff6a1f' : '#ffe23d', 0, 0.93); }
      }
      Audio.play('laser', 0.7);
    },
    draw(run, w, view) {
      const P = run.player, st = P.st, ctx = view.ctx, len = 720 * st.duration, wd = areaOf(run, 24);
      const n = 1 + st.extra;
      view.apply(); ctx.lineCap = 'butt';
      for (let i = 0; i < n; i++) {
        const a = P.aim + (i - (n - 1) / 2) * 0.16, c = Math.cos(a), s = Math.sin(a);
        const x0 = P.x + c * 14, y0 = P.y + s * 14, x1 = P.x + c * len, y1 = P.y + s * len;
        const fl = 0.9 + Math.sin(run.time * 40 + i) * 0.1;
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.05, '#ffcf5a'); g.addColorStop(0.7, '#ff6a1f'); g.addColorStop(1, 'rgba(255,60,20,0)');
        ctx.strokeStyle = g;
        ctx.globalAlpha = 0.3; ctx.lineWidth = wd * 2.4 * fl; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineWidth = wd * fl; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = wd * 0.3; ctx.beginPath(); ctx.moveTo(x0 + c * 10, y0 + s * 10); ctx.lineTo(x1 - c * 120, y1 - s * 120); ctx.stroke();
      }
      ctx.lineCap = 'round';
    },
  },

  // ======== Arc Lightning ========
  maelstrom: {
    a: 'arc', b: 'gravity', name: 'ION MAELSTROM', color: '#a58bff',
    desc: 'A thrown storm cell. It sucks enemies in while lightning lashes out at everything around it, then bursts in a final discharge.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 2.4);
      const n = 1 + Math.ceil(st.extra / 2);
      // long durations and fast cooldowns would otherwise stack dozens of storms over the whole screen
      if (run.countObjs('storm') >= 4 + n) return;
      for (let i = 0; i < n; i++) {
        let [tx, ty] = aimAt(run);
        if (i > 0) { tx += rand(-150, 150); ty += rand(-150, 150); }
        const rad = areaOf(run, 180), dur = 3.2 * st.duration, sx = P.x, sy = P.y;
        const o = { kind: 'storm', x: sx, y: sy, t: 0, tick: 0 };
        o.update = (dt2) => {
          o.t += dt2;
          if (o.t < 0.35) { const k = o.t / 0.35; o.x = sx + (tx - sx) * k; o.y = sy + (ty - sy) * k; return true; }
          o.x = tx; o.y = ty;
          pull(run, o.x, o.y, rad, 300, dt2);
          if ((o.tick -= dt2) <= 0) {
            o.tick = 0.22;
            const seen = new Set();
            for (let k = 0; k < 4; k++) chain(run, o.x, o.y, 2 + st.chain, rad * 1.5, dmgOf(run, 40), '#c8b8ff', 0.3, seen);
            Audio.play('zap', 1.2);
          }
          if (o.t >= 0.35 + dur) {
            run.explode(o.x, o.y, rad * 1.2, dmgOf(run, 260), '#c8b8ff', { big: true, stun: 1 });
            const seen = new Set();
            for (let k = 0; k < 8; k++) chain(run, o.x, o.y, 3, rad * 2, dmgOf(run, 60), '#e0d8ff', 0.6, seen);
            return false;
          }
          return true;
        };
        o.draw = (view) => {
          const ctx = view.ctx, life = o.t - 0.35;
          if (life < 0) { view.sprite(dotSprite('#c8b8ff', 8), o.x, o.y, 0, 1.2); return; }
          view.apply();
          const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, rad);
          g.addColorStop(0, 'rgba(200,180,255,0.5)'); g.addColorStop(0.3, 'rgba(120,90,255,0.28)'); g.addColorStop(1, 'rgba(90,60,220,0)');
          ctx.fillStyle = g; ctx.globalAlpha = Math.min(1, life * 4) * run.fieldAlpha('storm', rad);
          ctx.beginPath(); ctx.arc(o.x, o.y, rad, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#c8b8ff'; ctx.lineWidth = 2;
          for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(o.x, o.y, rad * (0.3 + k * 0.25), run.time * (3 + k) , run.time * (3 + k) + 2.2); ctx.stroke(); }
          ctx.globalAlpha = 1;
        };
        run.addObj(o);
      }
    },
  },
  thunderclap: {
    a: 'arc', b: 'shockwave', name: 'THUNDERCLAP', color: '#c8d6ff',
    desc: 'A booming electric shockwave. It stuns every enemy it hits, and the charge leaps from them to anything nearby.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.45);
      let sparks = 0;
      const seen = new Set();
      ring(run, areaOf(run, 400) * (1 + st.extra * 0.15), dmgOf(run, 100), '#c8d6ff', {
        stun: 0.9, knock: 300,
        onHit: (e) => { seen.add(e.parent || e); if (sparks < 14 && Math.random() < 0.45) { sparks++; chain(run, e.x, e.y, 2 + st.chain, areaOf(run, 200), dmgOf(run, 55), '#e0e8ff', 0.6, seen); } },
      });
      run.flash('#c8d6ff', 0.08);
      Audio.play('zap');
    },
  },

  // ======== Gravity Well ========
  voidmines: {
    a: 'gravity', b: 'mines', name: 'VOID MINES', color: '#b46bff',
    desc: 'Mines with a singularity inside. When one triggers it implodes, sucking in everything nearby, then detonates.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      const sp = Math.hypot(P.vx, P.vy);
      w.t = cd(run, sp < 40 ? 0.7 : 0.3);
      if (run.countObjs('vmine') >= 30 + st.extra * 4) return;
      const x = P.x, y = P.y, rad = areaOf(run, 125), o = { kind: 'vmine', t: 0, trig: -1 };
      o.update = (dt2) => {
        o.t += dt2;
        if (o.trig < 0) {
          if (o.t < 0.3) return true;
          let hit = o.t > 14;
          if (!hit) run.queryEnemies(x, y, 50, (e) => { if (dist2(x, y, e.x, e.y) < (50 + e.r) ** 2) { hit = true; return false; } });
          if (hit) { o.trig = 0; Audio.play('explode', 0.3); }
          return true;
        }
        o.trig += dt2;
        pull(run, x, y, rad * 1.6, 700, dt2);
        if (o.trig >= 0.55) { run.explode(x, y, rad, dmgOf(run, 150), '#c98bff'); return false; }
        return true;
      };
      o.draw = (view) => {
        if (o.trig < 0) { view.sprite(glowSprite('mine', Math.floor(run.time * 4 + x) % 2 ? '#ffffff' : '#b46bff', 8), x, y, o.t); return; }
        const ctx = view.ctx, k = o.trig / 0.55;
        view.apply();
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 1.6 * (1 - k * 0.6));
        g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(0.3, 'rgba(200,90,255,0.4)'); g.addColorStop(1, 'rgba(140,50,220,0)');
        ctx.globalAlpha = run.fieldAlpha(o.kind, rad); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad * 1.6 * (1 - k * 0.6), 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      };
      run.addObj(o);
    },
  },
  blackhole: {
    a: 'gravity', b: 'missiles', name: 'BLACK HOLE WARHEADS', color: '#c35bff',
    desc: 'Seeking missiles tipped with collapsed matter. Each impact tears open a small black hole that crushes the crowd and then detonates.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      if (!run.nearestEnemy(P.x, P.y, 900)) { w.t = 0.2; return; }
      w.t = cd(run, 1.5);
      const n = 6 + st.extra;
      for (let i = 0; i < n; i++) {
        const a = P.aim + Math.PI + (i % 2 ? 1 : -1) * (0.8 + Math.random() * 0.9);
        run.addBullet({ x: P.x, y: P.y, a, speed: 260, accel: 1500, maxSpeed: 880 * st.projSpeed, homing: 8, dmg: dmgOf(run, 34), r: 6, life: 2.6, color: '#d68bff', shape: 'missile', size: 8, trail: true, delay: i * 0.05,
          explode: { r: areaOf(run, 50), dmg: dmgOf(run, 34) },
          onEnd: (r2, b) => { if (r2.countObjs('well') < 14) spawnWell(r2, b.x, b.y, b.x, b.y, areaOf(r2, 115), 1.4 * st.duration, dmgOf(r2, 85), true); } });
      }
      Audio.play('missile');
    },
  },

  // ======== Mine Layer ========
  seismic: {
    a: 'mines', b: 'shockwave', name: 'SEISMIC NET', color: '#ffe07a',
    desc: 'Every shockwave plants a ring of mines where it stops. Enemies pushed back by the blast walk straight into them.',
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.8);
      const R = areaOf(run, 330) * (1 + st.extra * 0.1);
      ring(run, R, dmgOf(run, 95), '#ffe07a', { knock: 300 });
      const n = 9 + st.extra, off = Math.random() * TAU;
      for (let i = 0; i < n; i++) {
        if (run.countObjs('mine') >= 60) break;
        const a = off + (i / n) * TAU;
        spawnMine(run, clamp(P.x + Math.cos(a) * R, 30, run.W - 30), clamp(P.y + Math.sin(a) * R, 30, run.H - 30), dmgOf(run, 100), areaOf(run, 95), 0.35, false);
      }
    },
  },
  teslatraps: {
    a: 'mines', b: 'arc', name: 'TESLA TRAPS', color: '#e6ff6a',
    desc: 'You drop tesla coils instead of mines. They zap anything in range, link to each other with electric fences, and explode when they run out of charge.',
    update(run, w, dt) {
      const P = run.player, st = P.st;
      // fences between coils
      w.f = (w.f || 0) - dt;
      if (w.f <= 0) {
        w.f = 0.2;
        const coils = run.objs.filter((o) => o.kind === 'coil' && o.src === 'teslatraps');
        const L = areaOf(run, 280);
        for (let i = 0; i < coils.length; i++) for (let j = i + 1; j < coils.length; j++) {
          const p = coils[i], q = coils[j];
          if (dist2(p.x, p.y, q.x, q.y) > L * L) continue;
          run.beamHit(p.x, p.y, q.x, q.y, areaOf(run, 18), dmgOf(run, 30), { color: '#f0ffb0', stun: 0.3, noText: Math.random() < 0.6 });
          run.addLightning([[p.x, p.y], [q.x, q.y]], '#e6ff6a', 0.2);
        }
      }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.75);
      if (run.countObjs('coil') >= 9 + st.extra * 2) return;
      const x = P.x, y = P.y, life = 8 * st.duration, o = { kind: 'coil', x, y, t: 0, z: 0.2 };
      o.update = (dt2) => {
        o.t += dt2;
        if ((o.z -= dt2) <= 0) {
          o.z = cd(run, 0.35);
          const seen = new Set();
          for (let k = 0; k < 3; k++) chain(run, x, y, 1 + Math.floor(st.chain / 2), areaOf(run, 210), dmgOf(run, 42), '#e6ff6a', 0.3, seen);
        }
        if (o.t >= life) { run.explode(x, y, areaOf(run, 100), dmgOf(run, 130), '#e6ff6a'); return false; }
        return true;
      };
      o.draw = (view) => view.sprite(glowSprite('turret', o.t > life - 1 && Math.floor(o.t * 10) % 2 ? '#ffffff' : '#e6ff6a', 10), x, y, run.time * 2);
      run.addObj(o);
    },
  },
};
// power tuning: each fusion should clearly out-damage its two evolved parents together (about 1.6-1.8x)
const POW = { tesla: 2.7, gauss: 1.0, rocket: 3.4, dragon: 2.7, cluster: 1.4, mortar: 1.25, stormshot: 4.5, refractor: 1.35, lance: 0.7, ion: 1.75, inferno: 3.0, corona: 2.2, accretion: 2.3, boomerang: 1.95, lighthouse: 2.1, strikewing: 1.6, lattice: 3.0, bomber: 0.9, relays: 3.1, starforge: 1.9, napalm: 1.3, heatwave: 1.25, sunbeam: 2.2, maelstrom: 2.6, thunderclap: 1.55, voidmines: 1.35, blackhole: 1.1, seismic: 1.65, teslatraps: 2.0 };
for (const k of Object.keys(FUSIONS)) FUSIONS[k].pow = POW[k] || 1;
export const FUSION_IDS = Object.keys(FUSIONS);
export const fusionOf = (a, b) => FUSION_IDS.find((id) => { const f = FUSIONS[id]; return (f.a === a && f.b === b) || (f.a === b && f.b === a); }) || null;
// an evolved fusion (fused from an evolved weapon, or evolved later) deals this much more damage
export const FUSION_EVO = 1.4;
// the passives that can evolve a fusion: either parent weapon's evolution partner
export const fusionPassives = (f, WEAPONS) => [WEAPONS[FUSIONS[f].a].evo.passive, WEAPONS[FUSIONS[f].b].evo.passive];
export const fusionsFor = (id) => FUSION_IDS.filter((f) => FUSIONS[f].a === id || FUSIONS[f].b === id);
