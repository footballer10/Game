// Ascended weapons (three-way fusions): an evolved fusion absorbs one specific third weapon at max
// level and turns into a new weapon of its own. Each one replaces the fusion completely and is built
// from what all three parent weapons do together.
import { TAU, rand, dist2 } from './util.js';
import { FUSIONS, chain, pull, firstOnLine, touch, ring, lob, firePool, aimAt, orbitPts, droneRing } from './fusions.js';
import { cd, dmgOf, areaOf, spawnMine } from './weapons.js';
import { Audio } from './audio.js';
import { glowSprite } from './fx.js';

const RAINBOW = ['#ff4b6e', '#ffae3d', '#ffe23d', '#3dff9e', '#22e4ff', '#7f9bff', '#d36bff'];
const spread = (n, i, gap) => (i - (n - 1) / 2) * gap;
// a beam that jitters like lightning, for drawing only
function boltLine(x1, y1, x2, y2, seg = 8, jit = 16) {
  const pts = [[x1, y1]];
  for (let i = 1; i < seg; i++) { const k = i / seg; pts.push([x1 + (x2 - x1) * k + rand(-jit, jit), y1 + (y2 - y1) * k + rand(-jit, jit)]); }
  pts.push([x2, y2]);
  return pts;
}
let IMP = 0;
// a point that pulls enemies in for a while, then detonates
function implode(run, x, y, rad, str, dur, dmg, color, o = {}) {
  const obj = { kind: 'implode', x, y, t: 0, key: 'imp' + (IMP++ % 64) };
  obj.update = (dt) => {
    obj.t += dt;
    pull(run, x, y, rad, str, dt);
    if (o.dps) touch(run, x, y, rad * 0.45, o.dps * 0.2, obj.key, 0.2, { noText: true, color });
    if (obj.t < dur) return true;
    run.explode(x, y, areaOf(run, o.blast || rad * 0.9), dmg, color, { knock: 300, stun: o.stun, big: o.big });
    return false;
  };
  obj.draw = (view) => {
    const ctx = view.ctx, k = obj.t / dur;
    view.apply();
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.globalAlpha = 0.25 + 0.5 * k;
    ctx.beginPath(); ctx.arc(x, y, rad * (1 - k * 0.7), 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
    view.sprite(glowSprite('orb', '#000000', 8 + 10 * k, { fill: 0.9 }), x, y, 0);
    view.sprite(glowSprite('ring', color, 10 + 10 * k), x, y, run.time * 4);
  };
  run.addObj(obj);
  return obj;
}
const drawDroneList = (list, color, size = 10) => (run, w, view) => { const ds = w[list]; if (!ds) return; const img = glowSprite('drone', color, size); for (const d of ds) view.sprite(img, d.x, d.y, d.a || 0); };
function drawLinks(view, pts, color, wd, alpha = 0.85) {
  const ctx = view.ctx;
  view.apply(); ctx.lineCap = 'round'; ctx.strokeStyle = color;
  ctx.globalAlpha = alpha * 0.3; ctx.lineWidth = wd * 2.4;
  ctx.beginPath(); for (const [p, q] of pts) { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); } ctx.stroke();
  ctx.globalAlpha = alpha; ctx.lineWidth = wd;
  ctx.beginPath(); for (const [p, q] of pts) { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); } ctx.stroke();
  ctx.globalAlpha = 1;
}

// fusion -> [third weapon, name, description, weapon]
const RECIPES = {
  // ======== from Pulse Blaster fusions ========
  tesla: ['railgun', 'ZEUS LANCE', 'Rapid lightning lances that pierce the whole screen. Every enemy on the line throws lightning into the crowd, and every sixth lance is a thunderbolt that stuns everything it touches.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.16);
      w.n = (w.n || 0) + 1;
      const big = w.n % 6 === 0, n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const a = P.aim + spread(n, i, 0.08), len = 1500, x2 = P.x + Math.cos(a) * len, y2 = P.y + Math.sin(a) * len;
        const hit = run.beamHit(P.x, P.y, x2, y2, areaOf(run, big ? 40 : 12), dmgOf(run, big ? 300 : 52), { color: '#d8f4ff', stun: big ? 0.6 : 0, crit: big ? true : undefined, noText: !big && Math.random() < 0.5 });
        let k = 0;
        for (const e of hit) { if (big || Math.random() < 0.4) chain(run, e.x, e.y, (big ? 4 : 2) + st.chain, areaOf(run, 200), dmgOf(run, big ? 70 : 30), '#9fd8ff', big ? 0.4 : 0.15, new Set([e])); if (++k > 10) break; }
        run.addLightning(boltLine(P.x, P.y, x2, y2, 14, big ? 22 : 10), big ? '#ffffff' : '#9fd8ff', big ? 0.25 : 0.1);
      }
      if (big) { run.shake(0.15); Audio.play('rail', 0.9); } else Audio.play('zap', 1.5);
    },
  }],
  gauss: ['prism', 'HYPERION ARRAY', 'A rail gatling whose slugs refract at the first enemy they hit, splitting into a three-beam fan. Every seventh slug splits into the full seven-colour spectrum.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.13);
      w.n = (w.n || 0) + 1;
      const big = w.n % 7 === 0, n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const a = P.aim + spread(n, i, 0.06) + rand(-0.02, 0.02);
        const f = firstOnLine(run, P.x, P.y, a, 1500, 10);
        const len = f ? f.t : 1500, hx = P.x + Math.cos(a) * len, hy = P.y + Math.sin(a) * len;
        run.beamHit(P.x, P.y, hx, hy, areaOf(run, big ? 26 : 10), dmgOf(run, big ? 200 : 64), { color: '#f0d0ff', noText: Math.random() < 0.5 });
        run.addBeam(P.x, P.y, hx, hy, big ? '#ffffff' : '#d18bff', areaOf(run, big ? 30 : 12), big ? 0.3 : 0.08);
        if (!f) continue;
        const k = big ? 7 : 3, arc = big ? 0.9 : 0.45;
        for (let j = 0; j < k; j++) {
          const b = a + spread(k, j, arc / (k - 1) * 2), x2 = hx + Math.cos(b) * 900, y2 = hy + Math.sin(b) * 900, c = RAINBOW[(j * 2 + w.n) % 7];
          run.beamHit(hx, hy, x2, y2, areaOf(run, big ? 22 : 9), dmgOf(run, big ? 150 : 44), { color: c, crit: big ? true : undefined, noText: Math.random() < 0.6 });
          run.addBeam(hx, hy, x2, y2, c, areaOf(run, big ? 24 : 10), big ? 0.3 : 0.09);
        }
      }
      if (big) { run.shake(0.12); Audio.play('rail', 0.8); } else Audio.play('laser', 0.6);
    },
  }],
  rocket: ['drones', 'SWARM ARMADA', 'A flight of gunships escorts you, each pouring its own stream of seeking micro-rockets into a different target while you fire yours.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.ds = droneRing(run, w, 4 + st.extra, areaOf(run, 120), dt, 1.1);
      const fire = (x, y, a) => run.addBullet({ x, y, a: a + rand(-0.1, 0.1), speed: 650, accel: 1800, maxSpeed: 1250 * st.projSpeed, homing: 5, dmg: dmgOf(run, 34), r: 5, life: 1.2, color: '#ff8a9a', shape: 'missile', size: 7, trail: true, explode: { r: areaOf(run, 52), dmg: dmgOf(run, 34) } });
      const seen = new Set();
      for (const d of w.ds) {
        const e = run.nearestEnemy(d.x, d.y, 750, seen);
        if (e) { seen.add(e.parent || e); d.a = Math.atan2(e.y - d.y, e.x - d.x); }
        if ((d.t = (d.t || 0) - dt) > 0 || !e) continue;
        d.t = cd(run, 0.16);
        fire(d.x, d.y, d.a);
      }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.09);
      w.side = -(w.side || 1);
      const ox = Math.cos(P.aim + Math.PI / 2) * w.side * 10, oy = Math.sin(P.aim + Math.PI / 2) * w.side * 10;
      fire(P.x + ox, P.y + oy, P.aim);
      Audio.play('missile', 1.6);
    },
    draw(run, w, view) { drawDroneList('ds', '#ff8a9a', 11)(run, w, view); },
  }],
  // ======== from Scatter Gun fusions ========
  dragon: ['missiles', 'HELLFIRE CANNON', 'The shotgun fires a fan of seeking incendiary rockets. Each one bursts into a fireball and leaves a pool of burning napalm behind.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.5);
      const n = 7 + st.extra * 2, burn = 22 * st.dmg * (st.burn || 1);
      for (let i = 0; i < n; i++) {
        run.addBullet({ x: P.x, y: P.y, a: P.aim + spread(n, i, 0.11), speed: 520, accel: 1400, maxSpeed: 1100 * st.projSpeed, homing: 3, dmg: dmgOf(run, 40), r: 6, life: 1.1, color: '#ff7a2a', shape: 'missile', size: 7, trail: true, burn,
          explode: { r: areaOf(run, 70), dmg: dmgOf(run, 60) },
          onEnd: (r2, b) => { if (r2.countObjs('fire') < 16) firePool(r2, b.x, b.y, areaOf(r2, 62), dmgOf(r2, 70), burn, 2.5 * st.duration); } });
      }
      P.kick(60);
      Audio.play('missile', 0.9); Audio.play('flame');
    },
  }],
  cluster: ['mines', 'CARPET STORM', 'A fan of seeking rockets that blow apart into live bomblets. The bomblets arm instantly and wait for anything that walks over them.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.6);
      const n = 5 + st.extra;
      for (let i = 0; i < n; i++) {
        run.addBullet({ x: P.x, y: P.y, a: P.aim + spread(n, i, 0.18), speed: 600, accel: 1200, maxSpeed: 1100 * st.projSpeed, homing: 3.5, dmg: dmgOf(run, 50), r: 6, life: 1.1, color: '#ff9a3d', shape: 'missile', size: 8, trail: true,
          explode: { r: areaOf(run, 80), dmg: dmgOf(run, 90) },
          onEnd: (r2, b) => { if (r2.countObjs('mine') > 40) return; for (let k = 0; k < 4; k++) { const a = rand(0, TAU), d = rand(30, 90); spawnMine(r2, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, dmgOf(r2, 85), areaOf(r2, 64), 0.15, true); } } });
      }
      P.kick(50);
      Audio.play('missile', 1);
    },
  }],
  mortar: ['gravity', 'SINKHOLE MORTAR', 'Lobs a spread of gravity shells at your cursor. Each one opens a sinkhole that drags the crowd together, then detonates and stuns everything caught.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.95);
      const [tx, ty] = aimAt(run, 520), n = 4 + st.extra;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rand(-0.3, 0.3), d = i ? areaOf(run, 120) : 0;
        lob(run, P.x, P.y, tx + Math.cos(a) * d, ty + Math.sin(a) * d, '#d07bff', dmgOf(run, 30), (x, y) => implode(run, x, y, areaOf(run, 170), 420, 0.9 * st.duration, dmgOf(run, 230), '#c070ff', { stun: 0.7, dps: dmgOf(run, 60) }), 7);
      }
      Audio.play('shoot', 0.6);
    },
  }],
  stormshot: ['shockwave', 'THUNDERHEAD', 'Charged buckshot that bursts into a small thunderclap on every hit, stunning and chaining lightning. Every fourth blast also releases a shockwave from your ship.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.42);
      w.n = (w.n || 0) + 1;
      const n = 9 + st.extra * 2;
      for (let i = 0; i < n; i++) {
        run.addBullet({ x: P.x, y: P.y, a: P.aim + spread(n, i, 0.07) + rand(-0.03, 0.03), speed: rand(950, 1150), dmg: dmgOf(run, 34), r: 6, pierce: 2 + st.pierce, life: 0.55, color: '#c8d6ff', shape: 'bolt', size: 9,
          onHit: (r2, b, e) => { if (Math.random() < 0.4) { r2.explode(e.x, e.y, areaOf(r2, 70), dmgOf(r2, 36), '#c8d6ff', { knock: 120, stun: 0.35, noSound: true }); chain(r2, e.x, e.y, 2 + st.chain, areaOf(r2, 180), dmgOf(r2, 30), '#b8c6ff', 0.25, new Set([e])); } } });
      }
      if (w.n % 4 === 0) ring(run, areaOf(run, 280), dmgOf(run, 110), '#c8d6ff', { stun: 0.6, onHit: (e) => { if (Math.random() < 0.35) chain(run, e.x, e.y, 2, areaOf(run, 160), dmgOf(run, 40), '#c8d6ff', 0.3, new Set([e])); } });
      P.kick(60);
      Audio.play('zap', 1.1);
    },
  }],
  // ======== from Railgun fusions ========
  refractor: ['pulse', 'SPECTRAL DIVIDE', 'A stream of rainbow bolts. Each bolt splits into three when it hits, and each of those splits again, so one shot fills the crowd with light.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.1);
      w.c = ((w.c || 0) + 1) % 7;
      const shot = (x, y, a, gen, c, skip) => { const nb = run.addBullet({ x, y, a, speed: 1300 - gen * 200, dmg: dmgOf(run, [46, 30, 22][gen]), r: 6 - gen, pierce: 1, life: [0.9, 0.45, 0.35][gen], color: c, shape: 'bolt', size: 11 - gen * 2,
        onHit: gen < 2 ? (r2, b, e) => { if (b.split) return; b.split = true; for (let k = -1; k <= 1; k++) shot(e.x, e.y, Math.atan2(b.vy, b.vx) + k * 0.5, gen + 1, RAINBOW[(w.c + k + gen * 2 + 7) % 7], e); } : null });
        if (skip) nb.hit = [(skip.parent || skip).id]; };
      const n = 1 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) shot(P.x, P.y, P.aim + spread(n, i, 0.08), 0, RAINBOW[w.c], null);
      Audio.play('laser', 1.3);
    },
  }],
  lance: ['shockwave', 'EVENT LANCE', 'A rail shot that plants a row of gravity rifts along its path. They drag the crowd onto the line, then each one bursts in a stunning shockwave.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.05);
      const a = P.aim, len = 1500, x2 = P.x + Math.cos(a) * len, y2 = P.y + Math.sin(a) * len;
      run.beamHit(P.x, P.y, x2, y2, areaOf(run, 22), dmgOf(run, 220), { color: '#d8a8ff', crit: true });
      run.addBeam(P.x, P.y, x2, y2, '#c66bff', areaOf(run, 30), 0.35);
      const n = 5 + st.extra;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.8) / (n + 0.3) * 0.85, x = P.x + Math.cos(a) * len * k, y = P.y + Math.sin(a) * len * k;
        implode(run, x, y, areaOf(run, 150), 380, 0.55 + i * 0.07, dmgOf(run, 200), '#c66bff', { stun: 0.5, blast: 150 });
      }
      run.shake(0.15);
      Audio.play('rail', 0.9);
    },
  }],
  ion: ['drones', 'ION SATELLITES', 'Three satellites orbit you and fire charged rail beams at their own targets. Every enemy a beam pierces becomes a lightning rod that stuns the crowd around it.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.ds = droneRing(run, w, 3 + st.extra, areaOf(run, 95), dt, 0.9);
      const seen = new Set();
      for (const d of w.ds) {
        const e = run.nearestEnemy(d.x, d.y, 900, seen);
        if (e) { seen.add(e.parent || e); d.a = Math.atan2(e.y - d.y, e.x - d.x); }
        if ((d.t = (d.t || 0) - dt) > 0 || !e) continue;
        d.t = cd(run, 0.65);
        const x2 = d.x + Math.cos(d.a) * 1200, y2 = d.y + Math.sin(d.a) * 1200;
        const hit = run.beamHit(d.x, d.y, x2, y2, areaOf(run, 16), dmgOf(run, 150), { color: '#c8d8ff' });
        run.addBeam(d.x, d.y, x2, y2, '#9fb8ff', areaOf(run, 20), 0.2);
        let k = 0;
        for (const h of hit) { chain(run, h.x, h.y, 2 + st.chain, areaOf(run, 190), dmgOf(run, 44), '#9fb8ff', 0.35, new Set([h])); if (++k > 6) break; }
        Audio.play('rail', 0.5);
      }
    },
    draw(run, w, view) { drawDroneList('ds', '#c8d8ff', 11)(run, w, view); },
  }],
  // ======== from Orbit Blades fusions ========
  inferno: ['shockwave', 'SOLAR CROWN', 'A crown of burning blades circles you, spraying fire. Every couple of seconds it flares: the blades blast out to the edge of a fire ring and sweep back in.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.fl = (w.fl ?? 1.5) - dt;
      if (w.fl <= 0) { w.fl = cd(run, 2.2); w.ft = 0; ring(run, areaOf(run, 340), dmgOf(run, 90), '#ff6a1f', { fire: true, burn: 30 * st.dmg, plasma: true }); }
      w.ft = (w.ft ?? 9) + dt;
      const out = w.ft < 0.3 ? w.ft / 0.3 : w.ft < 0.9 ? 1 - (w.ft - 0.3) / 0.6 : 0;
      const n = 5 + st.extra;
      w.pts = orbitPts(run, w, n, areaOf(run, 80 + 260 * out), 2.6 + out * 2, dt);
      for (const p of w.pts) touch(run, p.x, p.y, areaOf(run, 22), dmgOf(run, 44), 'crown', 0.25, { burn: 30 * st.dmg, plasma: true, color: '#ffb46b' });
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.06);
      const range = 300 * (0.7 + st.area * 0.3) * st.duration, life = 0.36;
      for (const p of w.pts) run.addBullet({ x: p.x, y: p.y, a: p.a + 0.5 + rand(-0.25, 0.25), speed: range / life, dmg: dmgOf(run, 16), r: 8, grow: areaOf(run, 26), pierce: 999, life, color: '#ff8a2a', shape: 'flame', size: 6, burn: 24 * st.dmg * (st.burn || 1), plasma: true, drag: 0.99 });
      Audio.play('flame');
    },
    draw(run, w, view) { if (!w.pts) return; const img = glowSprite('saw', '#ffd23b', areaOf(run, 18)); for (const p of w.pts) view.sprite(img, p.x, p.y, run.time * 12); },
  }],
  corona: ['prism', 'AURORA RING', 'Prism nodes orbit you, joined in a turning star of laser light. Each node also fires a beam straight out, so the whole ring sweeps the area around you.', {
    links(n) { const L = []; const step = n > 4 ? 2 : 1; for (let i = 0; i < n; i++) L.push([i, (i + step) % n]); return L; },
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 6 + st.extra;
      w.pts = orbitPts(run, w, n, areaOf(run, 165), 1.4, dt);
      if ((w.t -= dt) > 0) return;
      w.t = 0.12 / (st.fireRate * P.fireMult);
      for (const [i, j] of this.links(n)) { const p = w.pts[i], q = w.pts[j]; run.beamHit(p.x, p.y, q.x, q.y, areaOf(run, 16), dmgOf(run, 34), { color: RAINBOW[i % 7], stun: 0.15, noText: Math.random() < 0.7 }); }
      for (const p of w.pts) { const x2 = p.x + Math.cos(p.a) * 420, y2 = p.y + Math.sin(p.a) * 420; run.beamHit(p.x, p.y, x2, y2, areaOf(run, 14), dmgOf(run, 30), { color: '#ffd0ff', noText: Math.random() < 0.7 }); }
      if (Math.random() < 0.3) Audio.play('laser', 1.6);
    },
    draw(run, w, view) {
      if (!w.pts) return;
      const n = w.pts.length, L = this.links(n);
      drawLinks(view, L.map(([i, j]) => [w.pts[i], w.pts[j]]), RAINBOW[Math.floor(run.time * 6) % 7], areaOf(run, 8));
      drawLinks(view, w.pts.map((p) => [p, { x: p.x + Math.cos(p.a) * 420, y: p.y + Math.sin(p.a) * 420 }]), '#ffd0ff', areaOf(run, 5), 0.6);
      const img = glowSprite('diamond', '#ffffff', 9); for (const p of w.pts) view.sprite(img, p.x, p.y, run.time * 3);
    },
  }],
  accretion: ['mines', 'DEATH SPIRAL', 'A gravity disk drags the crowd into a ring of saws, and the saws seed the spiral with mines as they turn. Whatever survives the blades walks into the blasts.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 5 + st.extra, rad = areaOf(run, 95);
      w.pts = orbitPts(run, w, n, rad, 3.4, dt);
      pull(run, P.x, P.y, areaOf(run, 330), 260, dt);
      for (const p of w.pts) touch(run, p.x, p.y, areaOf(run, 20), dmgOf(run, 60), 'spiral', 0.2, { color: '#e0b0ff' });
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.3);
      if (run.countObjs('mine') > 30) return;
      w.k = ((w.k || 0) + 1) % n;
      const p = w.pts[w.k], out = rand(1.2, 1.9);
      spawnMine(run, P.x + (p.x - P.x) * out, P.y + (p.y - P.y) * out, dmgOf(run, 120), areaOf(run, 80), 0.3, true);
    },
    draw(run, w, view) { if (!w.pts) return; const img = glowSprite('saw', '#c070ff', areaOf(run, 16)); for (const p of w.pts) view.sprite(img, p.x, p.y, run.time * 14); },
  }],
  boomerang: ['scatter', 'RAZOR TEMPEST', 'Every shockwave hurls a storm of blades outward. At the edge of the blast each blade shatters into razor shrapnel that sprays into the crowd.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.85);
      ring(run, areaOf(run, 260), dmgOf(run, 70), '#5dffc8', { knock: 260 });
      const n = 8 + st.extra * 2, a0 = rand(0, TAU);
      for (let i = 0; i < n; i++) {
        run.addBullet({ x: P.x, y: P.y, a: a0 + (i / n) * TAU, speed: 760, dmg: dmgOf(run, 60), r: areaOf(run, 14), pierce: 999, life: 0.45 * st.duration, color: '#5dffc8', shape: 'blade', size: 14,
          onEnd: (r2, b) => { const ba = Math.atan2(b.vy, b.vx); for (let k = 0; k < 5; k++) r2.addBullet({ x: b.x, y: b.y, a: ba + rand(-0.9, 0.9), speed: rand(600, 900), dmg: dmgOf(r2, 28), r: 5, pierce: 1 + st.pierce, life: 0.35, color: '#b8ffe8', shape: 'bolt', size: 7 }); } });
      }
      Audio.play('shoot', 0.8);
    },
  }],
  lighthouse: ['railgun', 'PHAROS', 'Twin rail beams turn around you like a lighthouse, crossing the whole arena. Anything they sweep over takes guaranteed critical hits.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.ang = (w.ang || 0) + dt * 1.7 * st.fireRate * P.fireMult;
      if ((w.t -= dt) > 0) return;
      w.t = 0.1;
      const n = 2 + Math.floor(st.extra / 2), len = 1700;
      for (let i = 0; i < n; i++) {
        const a = w.ang + (i / n) * TAU;
        run.beamHit(P.x, P.y, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len, areaOf(run, 26), dmgOf(run, 46), { crit: true, color: '#ffd0ff', noText: Math.random() < 0.6 });
      }
    },
    draw(run, w, view) {
      const P = run.player, n = 2 + Math.floor(P.st.extra / 2), len = 1700;
      drawLinks(view, Array.from({ length: n }, (_, i) => { const a = (w.ang || 0) + (i / n) * TAU; return [P, { x: P.x + Math.cos(a) * len, y: P.y + Math.sin(a) * len }]; }), '#ff9af0', areaOf(run, 18), 0.8);
      drawLinks(view, Array.from({ length: n }, (_, i) => { const a = (w.ang || 0) + (i / n) * TAU; return [P, { x: P.x + Math.cos(a) * len, y: P.y + Math.sin(a) * len }]; }), '#ffffff', areaOf(run, 5), 0.9);
    },
  }],
  // ======== from Drone fusions ========
  strikewing: ['pulse', 'WAR HAWKS', 'Your drones become gunships: each one rakes its own target with rapid bolt fire and launches seeking missile pairs between bursts.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.ds = droneRing(run, w, 4 + st.extra + (P.ship.id === 'engineer' ? 1 : 0), areaOf(run, 125), dt, 1);
      const seen = new Set();
      for (const d of w.ds) {
        const e = run.nearestEnemy(d.x, d.y, 700, seen);
        if (e) { seen.add(e.parent || e); d.a = Math.atan2(e.y - d.y, e.x - d.x); }
        if (!e) continue;
        if ((d.t = (d.t || 0) - dt) <= 0) { d.t = cd(run, 0.11); run.addBullet({ x: d.x, y: d.y, a: d.a + rand(-0.05, 0.05), speed: 1300, dmg: dmgOf(run, 24), r: 5, pierce: 1 + st.pierce, life: 0.7, color: '#ffc07a', shape: 'bolt', size: 9 }); }
        if ((d.m = (d.m ?? rand(0, 1)) - dt) <= 0) {
          d.m = cd(run, 1.1);
          for (const s of [-1, 1]) run.addBullet({ x: d.x, y: d.y, a: d.a + s * 0.5, speed: 500, accel: 1400, maxSpeed: 1100 * st.projSpeed, homing: 5, dmg: dmgOf(run, 60), r: 6, life: 1.4, color: '#ff8a5a', shape: 'missile', size: 7, trail: true, explode: { r: areaOf(run, 70), dmg: dmgOf(run, 70) } });
        }
      }
      if (Math.random() < 0.12) Audio.play('shoot', 1.5);
    },
    draw(run, w, view) { drawDroneList('ds', '#ff8a5a', 12)(run, w, view); },
  }],
  lattice: ['arc', 'NEURAL WEB', 'Drones spread out and link into a web of crackling laser light. Anything caught in a strand is shocked, and the charge leaps from it into the crowd.', {
    links(n) { const L = []; for (let i = 0; i < n; i++) { L.push([i, (i + 1) % n]); L.push([-1, i]); if (n > 4) L.push([i, (i + 2) % n]); } return L; },
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 5 + st.extra + (P.ship.id === 'engineer' ? 1 : 0);
      const ds = droneRing(run, w, n, areaOf(run, 240), dt, 0.6);
      ds.forEach((d) => { d.a = Math.atan2(d.y - P.y, d.x - P.x); });
      if ((w.t -= dt) > 0) return;
      w.t = 0.1 / (st.fireRate * P.fireMult);
      for (const [i, j] of this.links(n)) {
        const p = i < 0 ? P : ds[i], q = ds[j];
        const hit = run.beamHit(p.x, p.y, q.x, q.y, areaOf(run, 12), dmgOf(run, 26), { color: '#c0d0ff', noText: Math.random() < 0.7 });
        for (const e of hit) if (Math.random() < 0.06) chain(run, e.x, e.y, 2 + st.chain, areaOf(run, 180), dmgOf(run, 40), '#9ab0ff', 0.4, new Set([e]));
      }
      if (Math.random() < 0.25) Audio.play('zap', 1.8);
    },
    draw(run, w, view) {
      if (!w.d) return;
      const P = run.player, L = this.links(w.d.length);
      drawLinks(view, L.map(([i, j]) => [i < 0 ? P : w.d[i], w.d[j]]), Math.floor(run.time * 20) % 2 ? '#9ab0ff' : '#ff9ae8', areaOf(run, 9));
      const img = glowSprite('drone', '#c0d0ff', 10); for (const d of w.d) view.sprite(img, d.x, d.y, d.a);
    },
  }],
  bomber: ['flame', 'FIREBIRD WING', 'Burning drones dive through the enemy, leaving trails of fire, and drop a napalm bomb on each target before streaking to the next.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 3 + st.extra + (P.ship.id === 'engineer' ? 1 : 0), burn = 22 * st.dmg * (st.burn || 1);
      w.fb = w.fb || [];
      while (w.fb.length < n) w.fb.push({ x: P.x, y: P.y, a: 0, tr: 0, tg: null });
      w.fb.length = n;
      const seen = new Set();
      w.fb.forEach((d, i) => {
        if (!d.tg || d.tg.dead || dist2(d.tg.x, d.tg.y, P.x, P.y) > 800 * 800) d.tg = run.nearestEnemy(P.x + rand(-200, 200), P.y + rand(-200, 200), 700, seen);
        if (d.tg) seen.add(d.tg.parent || d.tg);
        const tx = d.tg ? d.tg.x : P.x + Math.cos(run.time + i * 2) * 120, ty = d.tg ? d.tg.y : P.y + Math.sin(run.time + i * 2) * 120;
        const ta = Math.atan2(ty - d.y, tx - d.x);
        let da = ta - d.a; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        d.a += Math.max(-7 * dt, Math.min(7 * dt, da));
        const sp = 620 * st.projSpeed;
        d.x += Math.cos(d.a) * sp * dt; d.y += Math.sin(d.a) * sp * dt;
        touch(run, d.x, d.y, areaOf(run, 18), dmgOf(run, 40), 'fbird', 0.25, { burn, plasma: true, color: '#ffb46b' });
        if ((d.tr -= dt) <= 0 && d.tg) { d.tr = 0.18; if (run.countObjs('fire') < 18) firePool(run, d.x, d.y, areaOf(run, 34), dmgOf(run, 40), burn, 1.4); }
        if (d.tg && dist2(d.x, d.y, d.tg.x, d.tg.y) < 30 * 30) {
          run.explode(d.x, d.y, areaOf(run, 110), dmgOf(run, 150), '#ff7a2a', { knock: 200 });
          if (run.countObjs('fire') < 18) firePool(run, d.x, d.y, areaOf(run, 90), dmgOf(run, 80), burn, 2.5 * st.duration);
          d.tg = null;
        }
      });
    },
    draw(run, w, view) { if (!w.fb) return; const img = glowSprite('drone', '#ff7a2a', 12); for (const d of w.fb) { view.sprite(img, d.x, d.y, d.a); view.sprite(glowSprite('orb', '#ffd23b', 6), d.x - Math.cos(d.a) * 12, d.y - Math.sin(d.a) * 12, 0); } },
  }],
  relays: ['railgun', 'TEMPEST GRID', 'Relay drones hold a square around you. A rail charge runs from your ship through every relay and around the square, and each relay throws lightning at the enemies near it.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 4 + st.extra;
      w.ds = droneRing(run, w, n, areaOf(run, 250), dt, 0.5);
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.4);
      const segs = [[P, w.ds[0]]];
      for (let i = 0; i < n; i++) segs.push([w.ds[i], w.ds[(i + 1) % n]]);
      for (const [p, q] of segs) {
        run.beamHit(p.x, p.y, q.x, q.y, areaOf(run, 16), dmgOf(run, 80), { color: '#d0dcff', stun: 0.2, noText: Math.random() < 0.5 });
        run.addBeam(p.x, p.y, q.x, q.y, '#9ab0ff', areaOf(run, 18), 0.2);
      }
      for (const d of w.ds) chain(run, d.x, d.y, 2 + st.chain, areaOf(run, 220), dmgOf(run, 50), '#9ab0ff', 0.3);
      Audio.play('zap', 1);
    },
    draw(run, w, view) { drawDroneList('ds', '#9ab0ff', 11)(run, w, view); },
  }],
  // ======== from Flamethrower fusions ========
  starforge: ['shockwave', 'SUPERNOVA', 'You throw a growing star. It drags enemies into its fire, then goes supernova in a huge shockwave and scatters three smaller suns that burn and pop.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.6);
      if (run.countObjs('star') >= 2 + Math.floor(st.extra / 2)) return;
      const [tx, ty] = aimAt(run, 440), burn = 26 * st.dmg * (st.burn || 1);
      const sun = (x, y, rad, life, dmg, kids, vx = 0, vy = 0) => {
        const o = { kind: 'star', x, y, t: 0 };
        o.update = (dt2) => {
          o.t += dt2; o.x += vx * dt2; o.y += vy * dt2; vx *= 0.97; vy *= 0.97;
          const r = rad * (0.6 + 0.6 * Math.min(1, o.t / life));
          pull(run, o.x, o.y, r * 2, 260, dt2);
          touch(run, o.x, o.y, r, dmg * 0.25, 'sun', 0.25, { burn, plasma: true, color: '#ffd23b', noText: true });
          if (o.t < life) return true;
          run.explode(o.x, o.y, r * 2.6, dmg * 3, '#ffd23b', { knock: 420, big: kids > 0 });
          if (kids) { for (let k = 0; k < kids; k++) { const a = rand(0, TAU); sun(o.x, o.y, rad * 0.45, 1.4, dmg * 0.5, 0, Math.cos(a) * 520, Math.sin(a) * 520); } run.shake(0.3); }
          return false;
        };
        o.draw = (view) => { const r = rad * (0.6 + 0.6 * Math.min(1, o.t / life)); view.sprite(glowSprite('orb', '#ff8a2a', r * 1.4), o.x, o.y, 0); view.sprite(glowSprite('orb', '#fff4c0', r * 0.7), o.x, o.y, 0); };
        run.addObj(o);
      };
      lob(run, P.x, P.y, tx, ty, '#ffd23b', dmgOf(run, 40), (x, y) => sun(x, y, areaOf(run, 70), 2.6 * st.duration, dmgOf(run, 110), 3), 9);
      Audio.play('flame');
    },
  }],
  napalm: ['scatter', 'FIRESTORM', 'Seeking firebombs that burst into a spray of burning shrapnel. Every shard that lands lights the ground, turning the area into a sea of fire.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.55);
      const n = 4 + st.extra, burn = 24 * st.dmg * (st.burn || 1);
      for (let i = 0; i < n; i++) {
        run.addBullet({ x: P.x, y: P.y, a: P.aim + spread(n, i, 0.25), speed: 520, accel: 1300, maxSpeed: 1050 * st.projSpeed, homing: 4, dmg: dmgOf(run, 50), r: 6, life: 1.3, color: '#ff5a2a', shape: 'missile', size: 8, trail: true, burn,
          explode: { r: areaOf(run, 75), dmg: dmgOf(run, 70) },
          onEnd: (r2, b) => { for (let k = 0; k < 6; k++) r2.addBullet({ x: b.x, y: b.y, a: rand(0, TAU), speed: rand(350, 600), dmg: dmgOf(r2, 30), r: 6, pierce: 2, life: 0.35, color: '#ffae3d', shape: 'flame', size: 6, burn, plasma: true, drag: 0.94,
            onEnd: (r3, s) => { if (r3.countObjs('fire') < 20 && Math.random() < 0.5) firePool(r3, s.x, s.y, areaOf(r3, 46), dmgOf(r3, 45), burn, 2 * st.duration); } }); } });
      }
      Audio.play('missile', 1);
    },
  }],
  heatwave: ['orbit', 'CORONAL MASS', 'A blazing aura with flame blades circling inside it. Each pulse throws the blades outward as burning crescents and a new set forms around you.', {
    update(run, w, dt) {
      const P = run.player, st = P.st, burn = 26 * st.dmg * (st.burn || 1);
      const n = 6 + st.extra;
      w.pts = orbitPts(run, w, n, areaOf(run, 135), 2.2, dt);
      for (const p of w.pts) touch(run, p.x, p.y, areaOf(run, 22), dmgOf(run, 50), 'cm', 0.25, { burn, plasma: true, color: '#ffb46b' });
      w.au = (w.au || 0) - dt;
      if (w.au <= 0) { w.au = 0.3; touch(run, P.x, P.y, areaOf(run, 170), dmgOf(run, 26), 'cma', 0.3, { burn, color: '#ff8a3d', noText: true }); }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 1.3);
      ring(run, areaOf(run, 300), dmgOf(run, 90), '#ff7a3d', { fire: true, burn, plasma: true });
      for (const p of w.pts) run.addBullet({ x: p.x, y: p.y, a: p.a, speed: 700, dmg: dmgOf(run, 70), r: areaOf(run, 16), pierce: 999, life: 0.6 * st.duration, color: '#ff7a3d', shape: 'blade', size: 14, burn, plasma: true });
    },
    draw(run, w, view) {
      const P = run.player, ctx = view.ctx, r = areaOf(run, 170);
      view.apply();
      const g = ctx.createRadialGradient(P.x, P.y, r * 0.3, P.x, P.y, r);
      g.addColorStop(0, 'rgba(255,120,40,0)'); g.addColorStop(0.8, 'rgba(255,90,30,0.14)'); g.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(P.x, P.y, r, 0, TAU); ctx.fill();
      if (!w.pts) return; const img = glowSprite('blade', '#ff9a3d', areaOf(run, 15)); for (const p of w.pts) view.sprite(img, p.x, p.y, p.a + Math.PI / 2);
    },
  }],
  sunbeam: ['railgun', 'SOLAR LANCE', 'The plasma beam stretches across the whole arena and widens. Every second or so it surges into a rail flash that crits everything in line, and burning enemies explode when they die.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      w.sg = (w.sg ?? 1) - dt;
      const len = 1700, n = 1 + st.extra, burn = 34 * st.dmg * (st.burn || 1);
      if (w.sg <= 0) {
        w.sg = cd(run, 1.2);
        for (let i = 0; i < n; i++) { const a = P.aim + spread(n, i, 0.14); run.beamHit(P.x, P.y, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len, areaOf(run, 60), dmgOf(run, 320), { crit: true, burn, plasma: true, color: '#fff4c0' }); run.addBeam(P.x, P.y, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len, '#ffffff', areaOf(run, 70), 0.3); }
        run.shake(0.12); Audio.play('rail', 0.8);
      }
      if ((w.t -= dt) > 0) return;
      w.t = 0.1 / (st.fireRate * P.fireMult);
      for (let i = 0; i < n; i++) {
        const a = P.aim + spread(n, i, 0.14);
        run.beamHit(P.x + Math.cos(a) * 14, P.y + Math.sin(a) * 14, P.x + Math.cos(a) * len, P.y + Math.sin(a) * len, areaOf(run, 34), dmgOf(run, 24), { burn, plasma: true, color: '#ffe0a0', noText: Math.random() < 0.6 });
      }
      Audio.play('laser', 0.6);
    },
    draw(run, w, view) {
      const P = run.player, ctx = view.ctx, len = 1700, wd = areaOf(run, 34), n = 1 + P.st.extra;
      view.apply(); ctx.lineCap = 'butt';
      for (let i = 0; i < n; i++) {
        const a = P.aim + spread(n, i, 0.14), c = Math.cos(a), s = Math.sin(a), x0 = P.x + c * 14, y0 = P.y + s * 14, x1 = P.x + c * len, y1 = P.y + s * len;
        const fl = 0.9 + Math.sin(run.time * 40 + i) * 0.1, g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.04, '#fff4c0'); g.addColorStop(0.5, '#ffcf5a'); g.addColorStop(1, 'rgba(255,90,30,0)');
        ctx.strokeStyle = g;
        ctx.globalAlpha = 0.3; ctx.lineWidth = wd * 2.6 * fl; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineWidth = wd * fl; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = wd * 0.3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - c * 200, y1 - s * 200); ctx.stroke();
      }
      ctx.lineCap = 'round';
    },
  }],
  // ======== from Arc Lightning fusions ========
  maelstrom: ['missiles', 'HURRICANE EYE', 'A living storm follows your cursor. It drags enemies into its eye, lashes them with lightning, and launches seeking missiles from its centre.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const [tx, ty] = aimAt(run, 460);
      w.ex = w.ex ?? P.x; w.ey = w.ey ?? P.y;
      w.ex += (tx - w.ex) * Math.min(1, dt * 2.2); w.ey += (ty - w.ey) * Math.min(1, dt * 2.2);
      const R = areaOf(run, 230);
      pull(run, w.ex, w.ey, R, 300, dt);
      touch(run, w.ex, w.ey, R * 0.35, dmgOf(run, 40), 'eye', 0.2, { color: '#c8b8ff', noText: true });
      if ((w.z = (w.z || 0) - dt) <= 0) { w.z = cd(run, 0.28); const seen = new Set(); for (let k = 0; k < 3; k++) chain(run, w.ex, w.ey, 1 + Math.floor(st.chain / 2), R, dmgOf(run, 60), '#a58bff', 0.3, seen); }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.22);
      run.addBullet({ x: w.ex, y: w.ey, a: rand(0, TAU), speed: 400, accel: 1500, maxSpeed: 1100 * st.projSpeed, homing: 6, dmg: dmgOf(run, 50), r: 6, life: 1.4, color: '#c8a8ff', shape: 'missile', size: 7, trail: true, explode: { r: areaOf(run, 64), dmg: dmgOf(run, 55) } });
      Audio.play('missile', 1.8);
    },
    draw(run, w, view) {
      if (w.ex === undefined) return;
      const ctx = view.ctx, R = areaOf(run, 230);
      view.apply();
      for (let i = 0; i < 3; i++) { ctx.strokeStyle = i % 2 ? '#a58bff' : '#7fe0ff'; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w.ex, w.ey, R * (0.3 + i * 0.25), run.time * (3 + i), run.time * (3 + i) + 4.2); ctx.stroke(); }
      ctx.globalAlpha = 1;
      view.sprite(glowSprite('orb', '#c8b8ff', 16), w.ex, w.ey, 0);
    },
  }],
  thunderclap: ['gravity', 'GODHAMMER', 'Every strike begins with an implosion that drags the crowd in around you, then a thunderclap blasts them out, stunning everything and leaping lightning through the survivors.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      if (w.ph > 0) {
        w.ph -= dt;
        pull(run, P.x, P.y, areaOf(run, 380), 520, dt);
        if (w.ph <= 0) {
          ring(run, areaOf(run, 380), dmgOf(run, 230), '#e0e8ff', { knock: 420, stun: 0.9, onHit: (e) => { if (Math.random() < 0.3) chain(run, e.x, e.y, 2 + st.chain, areaOf(run, 200), dmgOf(run, 60), '#c8d6ff', 0.4, new Set([e])); } });
          run.shake(0.25); Audio.play('bigboom', 0.7);
        }
        return;
      }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 1.35);
      w.ph = 0.4;
    },
    draw(run, w, view) {
      if (!(w.ph > 0)) return;
      const P = run.player, ctx = view.ctx, k = w.ph / 0.4;
      view.apply(); ctx.strokeStyle = '#c8d6ff'; ctx.lineWidth = 3; ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.arc(P.x, P.y, areaOf(run, 380) * k, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    },
  }],
  // ======== from Gravity Well fusions ========
  voidmines: ['missiles', 'EVENT CASCADE', 'Seeking void mines hunt down targets on their own. Each one implodes where it strikes, crushing the crowd together before it detonates.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 0.5);
      const n = 2 + Math.ceil(st.extra / 2);
      for (let i = 0; i < n; i++) {
        let done = false;
        const pop = (r2, b) => { if (done) return; done = true; if (r2.countObjs('implode') < 10) implode(r2, b.x, b.y, areaOf(r2, 150), 380, 0.55, dmgOf(r2, 220), '#b46bff', { blast: 140 }); else r2.explode(b.x, b.y, areaOf(r2, 120), dmgOf(r2, 200), '#b46bff'); };
        run.addBullet({ x: P.x, y: P.y, a: P.aim + spread(n, i, 0.6), speed: 380, accel: 700, maxSpeed: 800 * st.projSpeed, homing: 4, dmg: dmgOf(run, 40), r: 9, life: 1.8, color: '#b46bff', shape: 'dot', size: 9, trail: true, onHit: (r2, b) => { b.life = 0; pop(r2, b); }, onEnd: pop });
      }
      Audio.play('missile', 0.7);
    },
  }],
  blackhole: ['railgun', 'COLLAPSAR', 'A rail shot of collapsed matter. It tears through everything in line and opens a black hole where it stops, which swallows the crowd and then detonates.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.3);
      const n = 1 + Math.floor(st.extra / 2);
      for (let i = 0; i < n; i++) {
        const a = P.aim + spread(n, i, 0.2), len = 1300, x2 = P.x + Math.cos(a) * len, y2 = P.y + Math.sin(a) * len;
        const hit = run.beamHit(P.x, P.y, x2, y2, areaOf(run, 24), dmgOf(run, 240), { color: '#d8a8ff', crit: true });
        run.addBeam(P.x, P.y, x2, y2, '#c35bff', areaOf(run, 30), 0.3);
        let fx = P.x + Math.cos(a) * 520, fy = P.y + Math.sin(a) * 520, fd = 0;
        for (const e of hit) { const d = dist2(P.x, P.y, e.x, e.y); if (d > fd) { fd = d; fx = e.x; fy = e.y; } }
        implode(run, fx, fy, areaOf(run, 240), 500, 1.4 * st.duration, dmgOf(run, 420), '#c35bff', { dps: dmgOf(run, 140), blast: 210, big: true });
      }
      run.shake(0.15);
      Audio.play('rail', 0.8);
    },
  }],
  // ======== from Mine Layer fusions ========
  seismic: ['flame', 'MAGMA QUAKE', 'Every shockwave splits the ground and leaves a ring of lava pools where it stops. Enemies knocked back by the quake land in the fire.', {
    update(run, w, dt) {
      if ((w.t -= dt) > 0) return;
      const P = run.player, st = P.st;
      w.t = cd(run, 1.0);
      const R = areaOf(run, 300), burn = 26 * st.dmg * (st.burn || 1);
      ring(run, R, dmgOf(run, 110), '#ffb03d', { fire: true, burn, knock: 380 });
      const n = 9 + st.extra, a0 = rand(0, TAU);
      for (let i = 0; i < n; i++) { if (run.countObjs('fire') >= 30) break; const a = a0 + (i / n) * TAU; firePool(run, P.x + Math.cos(a) * R, P.y + Math.sin(a) * R, areaOf(run, 58), dmgOf(run, 75), burn, 3 * st.duration); }
      run.shake(0.12);
    },
  }],
  teslatraps: ['drones', 'ARC SENTRIES', 'Your tesla coils take flight and follow you as sentries. They zap everything nearby and are linked by electric fences that cut through anything in between.', {
    update(run, w, dt) {
      const P = run.player, st = P.st;
      const n = 4 + st.extra;
      w.ds = droneRing(run, w, n, areaOf(run, 170), dt, -0.7);
      if ((w.f = (w.f || 0) - dt) <= 0) {
        w.f = 0.14 / (st.fireRate * P.fireMult);
        for (let i = 0; i < n; i++) { const p = w.ds[i], q = w.ds[(i + 1) % n]; run.beamHit(p.x, p.y, q.x, q.y, areaOf(run, 18), dmgOf(run, 26), { color: '#e6ff6a', stun: 0.2, noText: Math.random() < 0.7 }); }
      }
      if ((w.t -= dt) > 0) return;
      w.t = cd(run, 0.35);
      for (const d of w.ds) chain(run, d.x, d.y, 2 + Math.floor(st.chain / 2), areaOf(run, 220), dmgOf(run, 50), '#e6ff6a', 0.3);
      Audio.play('zap', 1.3);
    },
    draw(run, w, view) {
      if (!w.ds) return;
      const n = w.ds.length;
      drawLinks(view, w.ds.map((p, i) => [p, w.ds[(i + 1) % n]]), '#e6ff6a', areaOf(run, 4), 0.5);
      const img = glowSprite('turret', '#e6ff6a', 11); for (const d of w.ds) view.sprite(img, d.x, d.y, run.time * 2);
    },
  }],
};

// damage tuning: each one is measured against the evolved fusion it replaces and set to roughly 2x its
// damage, both into a crowd and into a single target
const POW = {asc_tesla: 3.74, asc_gauss: 1.16, asc_rocket: 4.99, asc_dragon: 1.82, asc_cluster: 1.72, asc_mortar: 1.19, asc_stormshot: 3.94, asc_refractor: 7.95, asc_lance: 2.63, asc_ion: 4.12, asc_inferno: 3.63, asc_corona: 4.22, asc_accretion: 4.8, asc_boomerang: 4.94, asc_lighthouse: 1.98, asc_strikewing: 4.53, asc_lattice: 2.79, asc_bomber: 1.54, asc_relays: 5.75, asc_starforge: 3.8, asc_napalm: 2.71, asc_heatwave: 2.02, asc_sunbeam: 1.26, asc_maelstrom: 5.2, asc_thunderclap: 1.82, asc_voidmines: 1.55, asc_blackhole: 3.42, asc_seismic: 1.99, asc_teslatraps: 8};

export const ASCENDED = {};
for (const f of Object.keys(RECIPES)) {
  const [third, name, desc, impl] = RECIPES[f], F = FUSIONS[f];
  if (!F) continue;
  const id = 'asc_' + f;
  ASCENDED[id] = { id, fusion: f, third, name, desc, color: F.color, pow: POW[id] || 1, ...impl };
}
export const ASC_IDS = Object.keys(ASCENDED);
export const ascFor = (fusion) => ASCENDED['asc_' + fusion] || null;
