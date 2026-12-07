// Boss behaviors and attack patterns.
import { TAU, rand, clamp, dist2, angleTo, angleDiff, pick } from './util.js';
import { glowSprite, dotSprite } from './fx.js';
import { BOSSES } from './data.js';
import { Audio } from './audio.js';

// ---------- Pattern helpers ----------
function ring(run, x, y, n, speed, off = 0, o = {}) {
  for (let i = 0; i < n; i++) run.enemyShot(x, y, off + (i / n) * TAU, speed, o);
}
function fan(run, x, y, a, n, spread, speed, o = {}) {
  for (let i = 0; i < n; i++) run.enemyShot(x, y, a + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0), speed, o);
}
const toP = (run, b) => angleTo(b.x, b.y, run.player.x, run.player.y);

// Generic attacks: fn(run, b, dt, t) -> true when finished. `b.mem` holds per-attack state.
const ATK = {
  spiral(run, b, dt, t) {
    const m = b.mem;
    m.acc = (m.acc || 0) + dt;
    const arms = b.p2 ? 5 : 3;
    while (m.acc > 0.09) {
      m.acc -= 0.09;
      m.rot = (m.rot || toP(run, b)) + 0.21 * (b.dir || 1);
      for (let i = 0; i < arms; i++) run.enemyShot(b.x, b.y, m.rot + (i / arms) * TAU, 205, { color: b.color2 || '#7ffcff', r: 8 });
      Audio.play('enemyshot');
    }
    return t > 3.6;
  },
  burst(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    if (t >= m.n * 0.45 && m.n < 3) {
      ring(run, b.x, b.y, b.p2 ? 32 : 24, 230, m.n * 0.13, { color: b.color, r: 9 });
      m.n++;
      run.grid.impulse(b.x, b.y, 400, 260);
      Audio.play('enemyshot');
    }
    return t > 1.5;
  },
  laser(run, b, dt, t) {
    const m = b.mem;
    if (!m.made) {
      m.made = true;
      const n = b.p2 ? 3 : 2;
      const base = toP(run, b);
      const dir = Math.random() < 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const a0 = base + (i / n) * TAU + 0.6 * dir;
        run.addLaser({ owner: b, a: a0, rot: -dir * (b.p2 ? 0.95 : 0.75), len: 1500, w: 26, warn: 1.0, dur: 2.7, dmg: 22, color: b.color });
      }
      Audio.play('telegraph');
    }
    return t > 3.9;
  },
  summon(run, b, dt, t) {
    if (!b.mem.done) {
      b.mem.done = true;
      const types = b.summons || ['drone', 'drone', 'drone', 'shooter'];
      const n = b.p2 ? 10 : 7;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        run.spawnEnemy(types[i % types.length], clamp(b.x + Math.cos(a) * 140, 30, run.W - 30), clamp(b.y + Math.sin(a) * 140, 30, run.H - 30));
      }
      run.fx.particles.ring(b.x, b.y, b.color, 200, 0.5, 8);
    }
    return t > 0.8;
  },
  aimed(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    if (t >= m.n * 0.34 && m.n < 5) {
      fan(run, b.x, b.y, toP(run, b), b.p2 ? 7 : 5, 0.55, 330, { color: '#ffffff', r: 7 });
      m.n++;
      Audio.play('enemyshot');
    }
    return t > 1.9;
  },
  breath(run, b, dt, t) {
    const m = b.mem;
    m.a = m.a === undefined ? toP(run, b) : m.a + angleDiff(m.a, toP(run, b)) * Math.min(1, dt * 1.6);
    m.acc = (m.acc || 0) + dt;
    b.slow = 0.25;
    while (m.acc > 0.045) {
      m.acc -= 0.045;
      run.enemyShot(b.x, b.y, m.a + rand(-0.32, 0.32), rand(300, 400), { color: pick(['#ff4a2b', '#ffae00', '#ff7b1c']), r: 8 });
    }
    if (Math.random() < 0.3) Audio.play('flame');
    return t > 2.8;
  },
  lash(run, b, dt, t) {
    const parts = b.parts || [];
    const m = b.mem;
    m.i = m.i || 0;
    const per = 1.5 / Math.max(1, parts.length);
    while (m.i < parts.length && t > m.i * per) {
      const p = parts[m.i];
      const prev = parts[m.i - 1] || b;
      const a = angleTo(prev.x, prev.y, p.x, p.y) + Math.PI / 2;
      run.enemyShot(p.x, p.y, a, 200, { color: '#ffae00', r: 7 });
      run.enemyShot(p.x, p.y, a + Math.PI, 200, { color: '#ffae00', r: 7 });
      m.i++;
    }
    return t > 1.8;
  },
  charge(run, b, dt, t) {
    const m = b.mem;
    if (t < 0.85) {
      if (t > 0.2 || m.a === undefined) m.a = toP(run, b);
      if (t < 0.6) m.a = toP(run, b);
      b.warnLine = { a: m.a, len: 900, w: b.r * 1.4 };
      b.slow = 0;
      return false;
    }
    b.warnLine = null;
    if (!m.go) { m.go = true; Audio.play('dash'); run.shake(0.2); }
    b.vx = Math.cos(m.a) * 980; b.vy = Math.sin(m.a) * 980;
    b.overrideMove = true;
    if (Math.random() < 0.8) run.fx.particles.add(b.x, b.y, -b.vx * 0.2 + rand(-60, 60), -b.vy * 0.2 + rand(-60, 60), 0.4, 6, b.color, 1);
    const hitWall = b.x < b.r + 5 || b.y < b.r + 5 || b.x > run.W - b.r - 5 || b.y > run.H - b.r - 5;
    if (t > 1.55 || hitWall) {
      b.overrideMove = false; b.vx *= 0.1; b.vy *= 0.1;
      ring(run, b.x, b.y, 18, 220, 0, { color: b.color, r: 8 });
      run.shake(0.35); run.grid.impulse(b.x, b.y, 900, 300);
      Audio.play('explode', 1.2);
      return true;
    }
    return false;
  },
  shards(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    if (t >= m.n * 0.42 && m.n < 4) {
      fan(run, b.x, b.y, toP(run, b) + (m.n % 2 ? 0.08 : -0.08), b.p2 ? 9 : 7, 0.9, 300, { color: '#bff6ff', r: 8, shape: 'diamond' });
      m.n++;
      Audio.play('enemyshot');
    }
    return t > 1.9;
  },
  spikes(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    const waves = 3;
    if (t >= m.n * 0.75 && m.n < waves) {
      const P = run.player;
      const cnt = b.p2 ? 8 : 5;
      run.addWarnZone(P.x + P.vx * 0.4, P.y + P.vy * 0.4, 70, 1.0, 24, b.color);
      for (let i = 1; i < cnt; i++) run.addWarnZone(P.x + rand(-260, 260), P.y + rand(-200, 200), rand(50, 80), 1.0 + rand(0, 0.25), 24, b.color);
      m.n++;
    }
    return t > waves * 0.75 + 1.2;
  },
  nova(run, b, dt, t) {
    const m = b.mem;
    if (!m.a) { m.a = 1; ring(run, b.x, b.y, 36, 320, 0, { color: b.color, r: 7 }); Audio.play('enemyshot'); }
    if (t > 0.4 && !m.b) { m.b = 1; ring(run, b.x, b.y, 36, 170, TAU / 72, { color: b.color2 || '#fff', r: 9 }); }
    return t > 1.1;
  },
  orbitRing(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    if (t >= m.n * 0.6 && m.n < 2) {
      const n = b.p2 ? 30 : 22;
      for (let i = 0; i < n; i++) run.enemyShot(b.x, b.y, 0, 0, { color: m.n ? '#ff4bd8' : b.color, r: 8, orbit: { cx: b.x, cy: b.y, ang: (i / n) * TAU, rad: 60, w: (m.n ? -1 : 1) * 1.1, vr: 75 }, life: 9 });
      m.n++;
    }
    return t > 1.6;
  },
  pulse(run, b, dt, t) {
    const m = b.mem;
    if (t < 1.8) { b.pullBoost = 260; if (Math.random() < 0.4) run.grid.impulse(b.x, b.y, -200, 600); return false; }
    b.pullBoost = 0;
    if (!m.done) {
      m.done = 1;
      ring(run, b.x, b.y, 44, 260, 0, { color: '#ff4bd8', r: 8 });
      ring(run, b.x, b.y, 44, 190, TAU / 88, { color: b.color, r: 8 });
      run.grid.impulse(b.x, b.y, 1500, 700); run.shake(0.35);
      Audio.play('explode', 1.5);
    }
    return t > 2.4;
  },
  holes(run, b, dt, t) {
    if (!b.mem.done) {
      b.mem.done = 1;
      const P = run.player;
      for (let i = 0; i < 2; i++) run.addBlackHole(clamp(P.x + rand(-350, 350), 100, run.W - 100), clamp(P.y + rand(-250, 250), 100, run.H - 100), 6.5, 0.8);
    }
    return t > 0.6;
  },
  walls(run, b, dt, t) {
    if (!b.mem.done) { b.mem.done = 1; run.spawnLaserWall(b.p3 ? 2 : 1); }
    return t > 1.2;
  },
  web(run, b, dt, t) {
    const m = b.mem;
    if (!m.done) {
      m.done = 1;
      const P = run.player;
      const nodes = [];
      const n = b.p2 ? 4 : 3;
      const off = rand(0, TAU);
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * TAU;
        nodes.push([clamp(P.x + Math.cos(a) * 230, 20, run.W - 20), clamp(P.y + Math.sin(a) * 230, 20, run.H - 20)]);
      }
      for (let i = 0; i < n; i++) {
        const A = nodes[i], B = nodes[(i + 1) % n];
        run.addLaser({ seg: [A[0], A[1], B[0], B[1]], w: 14, warn: 1.1, dur: 2.4, dmg: 18, color: b.color });
      }
      // one crossing line through the middle
      run.addLaser({ seg: [nodes[0][0], nodes[0][1], (nodes[1][0] + nodes[2][0]) / 2, (nodes[1][1] + nodes[2][1]) / 2], w: 12, warn: 1.3, dur: 2, dmg: 18, color: b.color });
      Audio.play('telegraph');
    }
    return t > 2.2;
  },
  launch(run, b, dt, t) {
    if (!b.mem.done) {
      b.mem.done = 1;
      for (let i = 0; i < (b.p2 ? 6 : 4); i++) run.spawnEnemy(pick(['drone', 'drone', 'swarmer', 'bomber']), b.x + rand(-60, 60), b.y + rand(-60, 60));
      b.flash = 0.2;
    }
    return t > 0.6;
  },
  orbs(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    if (t >= m.n * 0.3 && m.n < 4) {
      const a = toP(run, b) + rand(-1.2, 1.2);
      run.enemyShot(b.x, b.y, a, 150, { color: '#ff7bff', r: 12, homing: 1.4, life: 6.5, dmg: 18 });
      m.n++;
    }
    return t > 1.4;
  },
  crossLaser(run, b, dt, t) {
    const m = b.mem;
    if (!m.made) {
      m.made = true;
      const n = b.p3 ? 6 : 4;
      const base = toP(run, b) + Math.PI / n;
      const dir = (b.dir = -(b.dir || 1));
      for (let i = 0; i < n; i++) run.addLaser({ owner: b, a: base + (i / n) * TAU, rot: dir * (b.p3 ? 0.7 : 0.55), len: 1600, w: 24, warn: 1.1, dur: 3.2, dmg: 24, color: i % 2 ? '#00f0ff' : b.color });
      Audio.play('telegraph');
    }
    return t > 4.4;
  },
  rain(run, b, dt, t) {
    const m = b.mem;
    m.n = m.n || 0;
    const waves = b.p3 ? 4 : 3;
    if (t >= m.n * 0.75 && m.n < waves) {
      const P = run.player;
      const gap = P.x + rand(-220, 220);
      const y0 = Math.max(10, P.y - 620);
      for (let x = P.x - 900; x <= P.x + 900; x += 74) {
        if (Math.abs(x - gap) < 95) continue;
        if (x < 0 || x > run.W) continue;
        run.enemyShot(x, y0 + rand(-20, 20), Math.PI / 2, 250, { color: m.n % 2 ? '#00f0ff' : '#ff2bd6', r: 8, life: 7, len: 1 });
      }
      m.n++;
      Audio.play('enemyshot');
    }
    return t > waves * 0.75 + 0.8;
  },
  twinSpiral(run, b, dt, t) {
    const m = b.mem;
    m.acc = (m.acc || 0) + dt;
    m.rot = m.rot || 0;
    while (m.acc > 0.11) {
      m.acc -= 0.11;
      m.rot += 0.19;
      const arms = b.p3 ? 4 : 3;
      for (let i = 0; i < arms; i++) {
        run.enemyShot(b.x, b.y, m.rot + (i / arms) * TAU, 190, { color: '#ff2bd6', r: 8 });
        run.enemyShot(b.x, b.y, -m.rot + (i / arms) * TAU + 0.3, 190, { color: '#00f0ff', r: 8 });
      }
      Audio.play('enemyshot');
    }
    return t > 3.4;
  },
};

// ---------- Boss definitions ----------
function cycle(b) {
  const list = b.p3 && b.atk3 ? b.atk3 : b.p2 && b.atk2 ? b.atk2 : b.atk1;
  b.ai = (b.ai || 0) % list.length;
  return list[b.ai++];
}

function genericUpdate(run, b, dt) {
  b.slow = 1;
  if (b.cur) {
    b.ct += dt;
    if (ATK[b.cur](run, b, dt, b.ct)) {
      b.cur = null;
      b.gap = b.p2 ? 0.45 : 0.8;
      if (b.nm && Math.random() < 0.4) { ring(run, b.x, b.y, 16, 240, rand(0, 1), { color: b.color, r: 8 }); }
    }
  } else {
    b.gap -= dt;
    if (b.gap <= 0) { b.cur = cycle(b); b.ct = 0; b.mem = {}; }
  }
}

function hover(run, b, dt, dist = 380, speed = 95) {
  if (b.overrideMove) return;
  const P = run.player;
  const a = angleTo(P.x, P.y, b.x, b.y) + Math.sin(run.time * 0.4) * 0.6;
  const tx = P.x + Math.cos(a) * dist, ty = P.y + Math.sin(a) * dist;
  const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1;
  const sp = Math.min(speed * (b.slow ?? 1), d * 2);
  b.vx += ((dx / d) * sp - b.vx) * Math.min(1, dt * 3);
  b.vy += ((dy / d) * sp - b.vy) * Math.min(1, dt * 3);
}

export const BOSS_AI = {
  overseer: {
    r: 72,
    init(run, b) { b.atk1 = ['spiral', 'aimed', 'laser', 'burst', 'summon']; b.atk2 = ['spiral', 'laser', 'burst', 'aimed', 'summon', 'laser']; b.color2 = '#ff2bd6'; },
    update(run, b, dt) { hover(run, b, dt, 380, b.p2 ? 130 : 95); genericUpdate(run, b, dt); b.iris = toP(run, b); },
    draw(run, b, view) {
      const t = run.time;
      view.sprite(glowSprite('hex', b.color2, 96, { lw: 3, fill: 0.05 }), b.x, b.y, t * 0.5);
      view.sprite(glowSprite('hex', b.color, 110, { lw: 2, fill: 0 }), b.x, b.y, -t * 0.3);
      view.sprite(glowSprite('orb', b.flash > 0 ? '#ffffff' : b.color, b.r, { lw: 4, fill: 0.25 }), b.x, b.y, 0);
      const ix = b.x + Math.cos(b.iris || 0) * 26, iy = b.y + Math.sin(b.iris || 0) * 26;
      view.sprite(glowSprite('orb', b.color2, 26, { lw: 4, fill: 0.6 }), ix, iy, 0);
      view.sprite(dotSprite('#ffffff', 6), ix, iy, 0, 1.5);
    },
  },
  hydra: {
    r: 42,
    init(run, b) {
      b.atk1 = ['breath', 'lash', 'charge', 'nova', 'breath', 'charge'];
      b.atk2 = ['breath', 'charge', 'lash', 'charge', 'spiral', 'breath', 'nova'];
      b.color2 = '#ffae00';
      b.hist = [];
      b.parts = [];
      for (let i = 0; i < 16; i++) b.parts.push({ x: b.x, y: b.y, r: 30 - i * 1.0, isPart: true, parent: b, hitT: b.hitT });
      for (let i = 0; i < 200; i++) b.hist.push([b.x, b.y]);
    },
    update(run, b, dt) {
      const P = run.player;
      if (!b.overrideMove) {
        const a = toP(run, b) + Math.sin(run.time * 2.2) * 0.7;
        const sp = (b.p2 ? 265 : 215) * (b.slow ?? 1);
        b.vx += (Math.cos(a) * sp - b.vx) * Math.min(1, dt * 2.4);
        b.vy += (Math.sin(a) * sp - b.vy) * Math.min(1, dt * 2.4);
      }
      genericUpdate(run, b, dt);
      b.angle = Math.atan2(b.vy, b.vx);
      b.hist.unshift([b.x, b.y]);
      if (b.hist.length > 220) b.hist.length = 220;
      b.parts.forEach((p, i) => {
        // find history point roughly (i+1)*spacing distance along path
        const idx = Math.min(b.hist.length - 1, (i + 1) * 6);
        p.x = b.hist[idx][0]; p.y = b.hist[idx][1];
      });
    },
    draw(run, b, view) {
      for (let i = b.parts.length - 1; i >= 0; i--) {
        const p = b.parts[i];
        const col = i % 2 ? b.color : b.color2;
        view.sprite(glowSprite('hex', b.flash > 0 ? '#fff' : col, p.r, { lw: 3, fill: 0.2 }), p.x, p.y, run.time * 1.2 + i * 0.4);
      }
      view.sprite(glowSprite('diamond', b.flash > 0 ? '#fff' : b.color, b.r * 1.15, { lw: 4, fill: 0.3 }), b.x, b.y, b.angle || 0);
      const a = b.angle || 0;
      for (const s of [-1, 1]) view.sprite(dotSprite('#ffe23d', 5), b.x + Math.cos(a) * 14 + Math.cos(a + s * 1.57) * 14, b.y + Math.sin(a) * 14 + Math.sin(a + s * 1.57) * 14, 0, 1.2);
    },
  },
  crystal: {
    r: 62,
    init(run, b) {
      b.atk1 = ['shards', 'spikes', 'nova', 'shatter', 'shards', 'spikes'];
      b.atk2 = ['spikes', 'shards', 'shatter', 'nova', 'spikes', 'aimed', 'shatter'];
      b.color2 = '#ffffff';
    },
    update(run, b, dt) {
      if (b.hidden) {
        b.vx *= 0.9; b.vy *= 0.9;
        b.hideT -= dt;
        const alive = run.enemies.some((e) => e.shardOf === b && !e.dead);
        if (b.hideT <= 0 || !alive) {
          b.hidden = false; b.invuln = false;
          for (const e of run.enemies) if (e.shardOf === b && !e.dead) run.killEnemy(e, true);
          run.fx.particles.burst(b.x, b.y, b.color, 40, 500, 0.7, 5);
          ring(run, b.x, b.y, 24, 260, 0, { color: '#bff6ff', r: 8, shape: 'diamond' });
          run.grid.impulse(b.x, b.y, 900, 400);
          Audio.play('explode', 1.4);
          b.cur = null; b.gap = 0.6;
        }
        return;
      }
      hover(run, b, dt, 360, b.p2 ? 120 : 90);
      if (b.cur === 'shatter') {
        // custom: spawn shards
        b.hidden = true; b.invuln = true; b.hideT = 9; b.cur = null;
        const n = b.p2 ? 8 : 6;
        for (let i = 0; i < n; i++) {
          run.spawnEnemy('shard', b.x, b.y, {
            def: { name: 'Crystal Shard', shape: 'diamond', color: '#bff6ff', r: 20, hp: b.maxHp * 0.032 / run.hpScale, speed: 0, dmg: 14, xp: 3, score: 80 },
            extra: { shardOf: b, oa: (i / n) * TAU, heavy: true, noSpawnAnim: true },
          });
        }
        run.fx.particles.burst(b.x, b.y, b.color, 50, 600, 0.8, 5);
        Audio.play('explode', 1.6);
        return;
      }
      genericUpdate(run, b, dt);
      b.angle = (b.angle || 0) + dt * (b.p2 ? 1.4 : 0.8);
    },
    draw(run, b, view) {
      if (b.hidden) {
        const ctx = view.ctx;
        view.apply();
        ctx.strokeStyle = b.color; ctx.globalAlpha = 0.4 + Math.sin(run.time * 10) * 0.2; ctx.lineWidth = 3;
        ctx.setLineDash([10, 10]); ctx.beginPath(); ctx.arc(b.x, b.y, 140, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        return;
      }
      view.sprite(glowSprite('diamond', b.flash > 0 ? '#fff' : b.color, b.r * 1.2, { lw: 4, fill: 0.3 }), b.x, b.y, b.angle || 0);
      view.sprite(glowSprite('diamond', '#ffffff', b.r * 0.6, { lw: 3, fill: 0.2 }), b.x, b.y, -(b.angle || 0) * 1.5);
      view.sprite(glowSprite('star', b.color, b.r * 1.5, { lw: 2, fill: 0 }), b.x, b.y, (b.angle || 0) * 0.5);
    },
  },
  singularity: {
    r: 64,
    init(run, b) {
      b.atk1 = ['orbitRing', 'pulse', 'spiral', 'holes', 'orbitRing', 'nova'];
      b.atk2 = ['orbitRing', 'pulse', 'holes', 'spiral', 'orbitRing', 'pulse', 'nova'];
      b.color2 = '#ff4bd8';
      b.pull = 55;
    },
    update(run, b, dt) {
      hover(run, b, dt, 330, b.p2 ? 75 : 55);
      genericUpdate(run, b, dt);
      const P = run.player;
      const pull = (b.p2 ? 85 : 55) + (b.pullBoost || 0);
      const dx = b.x - P.x, dy = b.y - P.y, d = Math.hypot(dx, dy) || 1;
      P.ex += (dx / d) * pull; P.ey += (dy / d) * pull;
      b.angle = (b.angle || 0) + dt;
      if (Math.random() < 0.7) {
        const a = Math.random() * TAU, r = 180 + Math.random() * 80;
        run.fx.particles.add(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, -Math.cos(a) * 300 + Math.cos(a + 1.57) * 200, -Math.sin(a) * 300 + Math.sin(a + 1.57) * 200, 0.6, 3, Math.random() < 0.5 ? b.color : b.color2, 1, 0.98);
      }
      if (Math.random() < 0.2) run.grid.impulse(b.x, b.y, -90, 420);
    },
    draw(run, b, view) {
      const ctx = view.ctx;
      view.apply();
      const grd = ctx.createRadialGradient(b.x, b.y, b.r * 0.5, b.x, b.y, b.r * 2.4);
      grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.35, b.flash > 0 ? 'rgba(255,255,255,0.9)' : 'rgba(200,80,255,0.75)'); grd.addColorStop(1, 'rgba(120,30,200,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.8, 0, TAU); ctx.fill();
      view.sprite(glowSprite('ring', b.color2, b.r * 1.3, { lw: 3, fill: 0 }), b.x, b.y, b.angle * 2);
      view.sprite(glowSprite('ring', b.color, b.r * 1.6, { lw: 2, fill: 0 }), b.x, b.y, -b.angle * 1.3);
    },
  },
  architect: {
    r: 74,
    init(run, b) {
      b.atk1 = ['spiral', 'laser', 'aimed', 'burst', 'summon'];
      b.atk2 = ['breath', 'spikes', 'laser', 'shards', 'summon', 'nova'];
      b.atk3 = ['orbitRing', 'walls', 'spiral', 'pulse', 'spikes', 'laser', 'holes'];
      b.color2 = '#ffd23b';
      b.summons = ['drone', 'shooter', 'bomber', 'blinker'];
    },
    update(run, b, dt) {
      const frac = b.hp / b.maxHp;
      if (!b.p2 && frac < 0.66) { b.p2 = true; run.bossPhase(b, 'PHASE 2'); }
      if (!b.p3 && frac < 0.33) { b.p3 = true; run.bossPhase(b, 'FINAL PHASE'); }
      hover(run, b, dt, 370, b.p3 ? 140 : 100);
      genericUpdate(run, b, dt);
      if (b.p3) {
        const P = run.player;
        const dx = b.x - P.x, dy = b.y - P.y, d = Math.hypot(dx, dy) || 1;
        const pull = 45 + (b.pullBoost || 0);
        P.ex += (dx / d) * pull; P.ey += (dy / d) * pull;
      }
      b.angle = (b.angle || 0) + dt * (b.p3 ? 1.6 : b.p2 ? 1.1 : 0.7);
    },
    draw(run, b, view) {
      const a = b.angle || 0;
      const c1 = b.flash > 0 ? '#fff' : b.color;
      view.sprite(glowSprite('square', b.color2, b.r * 1.35, { lw: 3, fill: 0 }), b.x, b.y, a);
      view.sprite(glowSprite('square', c1, b.r * 1.0, { lw: 4, fill: 0.2 }), b.x, b.y, -a * 1.3);
      view.sprite(glowSprite('square', '#ffffff', b.r * 0.55, { lw: 3, fill: 0.3 }), b.x, b.y, a * 2);
      if (b.p2) view.sprite(glowSprite('hex', b.color2, b.r * 1.7, { lw: 2, fill: 0 }), b.x, b.y, -a * 0.6);
      if (b.p3) view.sprite(glowSprite('star', '#ff2b55', b.r * 2.0, { lw: 2, fill: 0 }), b.x, b.y, a * 0.4);
    },
  },

  omega: {
    r: 70,
    init(run, b) {
      b.atk1 = ['crossLaser', 'aimed', 'twinSpiral', 'summon', 'rain', 'burst'];
      b.atk2 = ['rain', 'crossLaser', 'shards', 'twinSpiral', 'spikes', 'summon'];
      b.atk3 = ['crossLaser', 'orbitRing', 'rain', 'twinSpiral', 'pulse', 'holes', 'walls'];
      b.color2 = '#00f0ff';
      b.summons = ['blinker', 'shooter', 'dasher', 'bomber'];
    },
    update(run, b, dt) {
      const frac = b.hp / b.maxHp;
      if (!b.p2 && frac < 0.75) { b.p2 = true; run.bossPhase(b, 'PHASE 2'); }
      if (!b.p3 && frac < 0.5) { b.p3 = true; run.bossPhase(b, 'PHASE 3'); }
      if (!b.p4 && frac < 0.25) {
        b.p4 = true; run.bossPhase(b, 'OMEGA PROTOCOL');
        b.atk3 = ['twinSpiral', 'crossLaser', 'rain', 'nova', 'spikes', 'crossLaser', 'summon'];
        b.ai = 0;
      }
      hover(run, b, dt, b.p4 ? 300 : 380, b.p4 ? 150 : b.p2 ? 120 : 95);
      genericUpdate(run, b, dt);
      if (b.p4) {
        // the core leaks a slow halo of bullets and drags you in
        b.leak = (b.leak || 0) + dt;
        if (b.leak > 1.6) { b.leak = 0; ring(run, b.x, b.y, 14, 150, rand(0, 1), { color: '#ffe23d', r: 7 }); }
      }
      if (b.p4 || b.pullBoost) {
        const P = run.player, pull = (b.p4 ? 40 : 0) + (b.pullBoost || 0);
        const dx = b.x - P.x, dy = b.y - P.y, d = Math.hypot(dx, dy) || 1;
        P.ex += (dx / d) * pull; P.ey += (dy / d) * pull;
      }
      b.angle = (b.angle || 0) + dt * (b.p4 ? 2 : b.p3 ? 1.4 : b.p2 ? 1 : 0.7);
    },
    draw(run, b, view) {
      const a = b.angle || 0;
      const pal = ['#ff2bd6', '#00f0ff', '#ffe23d', '#3dff9e'];
      const ph = b.p4 ? 3 : b.p3 ? 2 : b.p2 ? 1 : 0;
      const ring1 = pal[ph], ring2 = pal[(ph + 1) % 4];
      view.sprite(glowSprite('star', ring1, b.r * 1.6, { lw: 3, fill: 0 }), b.x, b.y, a * 0.5);
      view.sprite(glowSprite('hex', ring2, b.r * 1.15, { lw: 3, fill: 0.08 }), b.x, b.y, -a * 0.8);
      view.sprite(glowSprite('orb', b.flash > 0 ? '#ffffff' : b.color, b.r * 0.8, { lw: 4, fill: 0.3 }), b.x, b.y, 0);
      view.sprite(glowSprite('diamond', '#ffffff', b.r * 0.35, { lw: 3, fill: 0.5 }), b.x, b.y, a * 2);
      const n = 4 + ph * 2;
      for (let i = 0; i < n; i++) {
        const oa = a * 1.5 + (i / n) * TAU;
        view.sprite(dotSprite(pal[i % 4], 9), b.x + Math.cos(oa) * b.r * 1.9, b.y + Math.sin(oa) * b.r * 1.9, 0);
      }
    },
  },

  // ---------------- Mini-bosses ----------------
  juggernaut: {
    r: 46,
    init(run, b) { b.atk1 = ['charge', 'charge', 'charge', 'daze']; b.color2 = '#ffe23d'; },
    update(run, b, dt) {
      if (b.cur === 'daze') {
        b.ct += dt; b.dazed = true; b.vx *= 0.9; b.vy *= 0.9;
        if (b.ct > 2.2) { b.cur = null; b.gap = 0.3; b.dazed = false; }
        return;
      }
      hover(run, b, dt, 260, 110);
      genericUpdate(run, b, dt);
      b.angle = (b.angle || 0) + dt * 1.5;
    },
    draw(run, b, view) {
      view.sprite(glowSprite('hex', b.flash > 0 ? '#fff' : b.color, b.r, { lw: 5, fill: 0.25 }), b.x, b.y, b.angle || 0);
      view.sprite(glowSprite('hex', b.color2, b.r * 0.55, { lw: 3, fill: 0.2 }), b.x, b.y, -(b.angle || 0) * 2);
      if (b.dazed) for (let i = 0; i < 3; i++) { const a = run.time * 4 + i * 2.1; view.sprite(dotSprite('#ffe23d', 5), b.x + Math.cos(a) * 30, b.y - b.r - 10 + Math.sin(a) * 8, 0); }
    },
  },
  carrier: {
    r: 52,
    init(run, b) { b.atk1 = ['launch', 'orbs', 'burst', 'launch', 'orbs']; b.summons = ['drone']; },
    update(run, b, dt) { hover(run, b, dt, 420, 70); genericUpdate(run, b, dt); b.angle = (b.angle || 0) + dt * 0.4; },
    draw(run, b, view) {
      view.sprite(glowSprite('bigsquare', b.flash > 0 ? '#fff' : b.color, b.r, { lw: 4, fill: 0.2 }), b.x, b.y, b.angle || 0);
      view.sprite(glowSprite('oct', '#ffe23d', b.r * 0.45, { lw: 3, fill: 0.2 }), b.x, b.y, -(b.angle || 0) * 3);
    },
  },
  weaver: {
    r: 40,
    init(run, b) { b.atk1 = ['web', 'aimed', 'web', 'burst']; },
    update(run, b, dt) { hover(run, b, dt, 300, 150); genericUpdate(run, b, dt); b.angle = (b.angle || 0) + dt * 2; },
    draw(run, b, view) {
      view.sprite(glowSprite('star', b.flash > 0 ? '#fff' : b.color, b.r, { lw: 4, fill: 0.25 }), b.x, b.y, b.angle || 0);
      view.sprite(glowSprite('orb', '#ffffff', b.r * 0.3, { lw: 3, fill: 0.4 }), b.x, b.y, 0);
    },
  },
  sentinels: {
    r: 30,
    init(run, b) {
      b.atk1 = ['burst', 'aimed', 'burst', 'spiral'];
      b.parts = [{ x: b.x, y: b.y, r: 32, isPart: true, parent: b, hitT: b.hitT }, { x: b.x, y: b.y, r: 32, isPart: true, parent: b, hitT: b.hitT }];
      b.noBody = true;
      b.sep = 180;
      b.beam = run.addLaser({ seg: [0, 0, 0, 0], w: 10, warn: 1.2, dur: 9999, dmg: 16, color: b.color, owner: b, persist: true });
    },
    update(run, b, dt) {
      hover(run, b, dt, 120, 85);
      b.angle = (b.angle || 0) + dt * (b.p2 ? 1.3 : 0.9);
      b.sep = 170 + Math.sin(run.time * 0.8) * 90;
      const [p1, p2] = b.parts;
      p1.x = b.x + Math.cos(b.angle) * b.sep; p1.y = b.y + Math.sin(b.angle) * b.sep;
      p2.x = b.x - Math.cos(b.angle) * b.sep; p2.y = b.y - Math.sin(b.angle) * b.sep;
      b.beam.seg = [p1.x, p1.y, p2.x, p2.y];
      // fire from alternating bodies
      const src = Math.floor(run.time / 2) % 2 ? p1 : p2;
      const ox = b.x, oy = b.y;
      b.x = src.x; b.y = src.y;
      genericUpdate(run, b, dt);
      b.x = ox; b.y = oy;
    },
    draw(run, b, view) {
      for (const p of b.parts) view.sprite(glowSprite('oct', b.flash > 0 ? '#fff' : b.color, p.r, { lw: 4, fill: 0.25 }), p.x, p.y, -b.angle * 2);
    },
    onDeath(run, b) { if (b.beam) b.beam.dead = true; },
  },
};

// Shard minion AI (crystal boss)
export function shardAI(run, e, dt) {
  const b = e.shardOf;
  e.oa += dt * 1.3;
  const R = 170 + Math.sin(run.time * 2 + e.oa) * 30;
  const tx = b.x + Math.cos(e.oa) * R, ty = b.y + Math.sin(e.oa) * R;
  e.vx = (tx - e.x) * 5; e.vy = (ty - e.y) * 5;
  e.angle = e.oa * 2;
  e.t -= dt;
  if (e.t <= 0) {
    e.t = rand(1.4, 2.2);
    run.enemyShot(e.x, e.y, angleTo(e.x, e.y, run.player.x, run.player.y), 280, { color: '#bff6ff', r: 7, shape: 'diamond' });
  }
}

export { BOSSES };

// ---------- Boss variants ----------
// At high Threat, Heat or deep into Endless/Gauntlet, bosses arrive as ASCENDANT (tier 1) or APEX (tier 2)
// variants: they learn one or two attacks from other bosses, fire a constant ring of bullets, and enter an
// OVERDRIVE phase at 30% HP where they attack much faster.
const VARIANT_MOVES = {
  overseer: ['rain', 'crossLaser'], hydra: ['spikes', 'rain'], crystal: ['crossLaser', 'orbitRing'],
  singularity: ['twinSpiral', 'laser'], architect: ['crossLaser', 'rain'], omega: ['nova', 'walls'],
  juggernaut: ['burst', 'spikes'], carrier: ['spiral', 'rain'], weaver: ['laser', 'spikes'], sentinels: ['twinSpiral', 'spikes'],
};
export const VARIANT_NAMES = ['', 'ASCENDANT', 'APEX'];
export function applyVariant(run, b, tier) {
  b.variant = tier;
  const moves = (VARIANT_MOVES[b.bossId] || []).slice(0, tier).filter((m) => ATK[m]);
  for (const k of ['atk1', 'atk2', 'atk3']) if (Array.isArray(b[k])) { b[k] = b[k].slice(); for (const m of moves) b[k].splice(1 + Math.floor(Math.random() * b[k].length), 0, m); }
  b.aT = 2;
}
export function variantUpdate(run, b, dt) {
  if (!b.variant || b.dead || b.spawnT > 0) return;
  if (!b.od && b.hp < b.maxHp * 0.3) { b.od = true; run.bossPhase(b, 'OVERDRIVE'); }
  // overdrive: the pause between attacks runs out 60% faster
  if (b.od && !b.cur && b.gap > 0) b.gap -= dt * 0.6;
  b.aT -= dt;
  if (b.aT <= 0) {
    b.aT = (b.variant >= 2 ? 1.7 : 2.4) * (b.od ? 0.7 : 1);
    ring(run, b.x, b.y, 8 + b.variant * 4, 165, run.time * 0.7, { color: b.variant >= 2 ? '#ffd23b' : '#ff2b55', r: 7 });
  }
}
