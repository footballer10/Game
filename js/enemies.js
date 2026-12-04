// Enemy AI and wave director.
import { TAU, rand, clamp, dist2, angleTo, angleDiff, pick } from './util.js';
import { ENEMIES } from './data.js';
import { Audio } from './audio.js';

// Steer velocity toward desired direction with some inertia
function steer(e, dx, dy, speed, dt, turn = 6) {
  const d = Math.hypot(dx, dy) || 1;
  const tvx = (dx / d) * speed, tvy = (dy / d) * speed;
  const k = Math.min(1, dt * turn);
  e.vx += (tvx - e.vx) * k;
  e.vy += (tvy - e.vy) * k;
}

export const AI = {
  drone(run, e, dt) {
    const P = run.player;
    steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 5);
    e.angle = Math.atan2(e.vy, e.vx);
  },
  swarmer(run, e, dt) {
    const P = run.player;
    const a = angleTo(e.x, e.y, P.x, P.y) + Math.sin(run.time * 5 + e.seed * 10) * 0.6;
    steer(e, Math.cos(a), Math.sin(a), e.speed, dt, 7);
  },
  dasher(run, e, dt) {
    const P = run.player;
    e.t -= dt;
    if (e.state === 0) {
      steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 4);
      e.angle = Math.atan2(e.vy, e.vx);
      if (e.t <= 0 && dist2(e.x, e.y, P.x, P.y) < 420 * 420) { e.state = 1; e.t = 0.7; e.lockA = angleTo(e.x, e.y, P.x, P.y); }
    } else if (e.state === 1) {
      e.vx *= 0.85; e.vy *= 0.85;
      if (e.t > 0.25) e.lockA = angleTo(e.x, e.y, P.x, P.y);
      e.angle = e.lockA;
      e.warnLine = { a: e.lockA, len: 330 };
      if (e.t <= 0) { e.state = 2; e.t = 0.45; e.vx = Math.cos(e.lockA) * 680; e.vy = Math.sin(e.lockA) * 680; e.warnLine = null; }
    } else if (e.state === 2) {
      if (e.t <= 0) { e.state = 3; e.t = 0.6; }
      if (Math.random() < 0.5) run.fx.particles.add(e.x, e.y, -e.vx * 0.2, -e.vy * 0.2, 0.3, 3, e.color, 1);
    } else {
      e.vx *= 0.9; e.vy *= 0.9;
      if (e.t <= 0) { e.state = 0; e.t = rand(1.2, 2.2); }
    }
  },
  tank(run, e, dt) {
    const P = run.player;
    steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 2);
    e.angle += dt * 0.6;
  },
  splitter(run, e, dt) {
    const P = run.player;
    steer(e, P.x - e.x, P.y - e.y, e.speed * (1 + (e.gen || 0) * 0.25), dt, 4);
    e.angle += dt * 2;
  },
  shooter(run, e, dt) {
    const P = run.player;
    const d = Math.sqrt(dist2(e.x, e.y, P.x, P.y));
    const a = angleTo(e.x, e.y, P.x, P.y);
    let mx = 0, my = 0;
    if (d > 430) { mx = Math.cos(a); my = Math.sin(a); }
    else if (d < 300) { mx = -Math.cos(a); my = -Math.sin(a); }
    const s = e.seed > 0.5 ? 1 : -1;
    mx += Math.cos(a + Math.PI / 2) * 0.6 * s; my += Math.sin(a + Math.PI / 2) * 0.6 * s;
    steer(e, mx, my, e.speed, dt, 3);
    e.angle = a;
    e.t -= dt;
    if (d >= 700 && e.t < 0.4) e.t = 0.4; // out of range: hold just before the visible wind-up
    if (e.t <= 0 && d < 700) {
      e.t = run.mod === 'bullethell' ? 1.4 : rand(2.1, 2.7);
      const n = run.diff.id === 'nightmare' ? 3 : 1;
      for (let i = 0; i < n; i++) run.enemyShot(e.x, e.y, a + (i - (n - 1) / 2) * 0.2, 250, { dmg: e.dmg, color: '#ff6b7f', r: 7 });
      e.flash = 0.1;
    }
  },
  bomber(run, e, dt) {
    const P = run.player;
    const d2 = dist2(e.x, e.y, P.x, P.y);
    if (e.state === 0) {
      steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 5);
      if (d2 < 75 * 75) { e.state = 1; e.t = 0.55; }
    } else {
      e.vx *= 0.9; e.vy *= 0.9;
      e.t -= dt;
      e.flash = (Math.floor(e.t * 16) % 2) ? 1 : 0;
      if (e.t <= 0) {
        e.selfDestruct = true;
        run.killEnemy(e, true);
        run.explodeHostile(e.x, e.y, 85, e.dmg, e.color);
      }
    }
  },
  shielder(run, e, dt) {
    const P = run.player;
    const d = Math.sqrt(dist2(e.x, e.y, P.x, P.y));
    if (d > 260) steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 3); else { e.vx *= 0.95; e.vy *= 0.95; }
    e.angle += dt;
    e.t -= dt;
    if (e.t <= 0) {
      e.t = 3;
      let n = 0;
      e.links = [];
      run.queryEnemies(e.x, e.y, 240, (o) => {
        if (o === e || o.boss || o.isPart || n >= 5) return;
        o.shield = Math.max(o.shield, 20 * run.hpScale);
        e.links.push(o); n++;
      });
      e.linkT = 0.5;
    }
    if (e.linkT > 0) e.linkT -= dt;
  },
  blinker(run, e, dt) {
    const P = run.player;
    e.t -= dt;
    if (e.state === 0) {
      steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 4);
      e.angle += dt * 4;
      if (e.t <= 0) { e.state = 1; e.t = 0.6; const a = rand(0, TAU), r = rand(130, 190); e.bx = clamp(P.x + Math.cos(a) * r, 20, run.W - 20); e.by = clamp(P.y + Math.sin(a) * r, 20, run.H - 20); }
    } else {
      e.vx *= 0.8; e.vy *= 0.8;
      e.fade = e.t / 0.6;
      if (e.t <= 0) {
        run.fx.particles.burst(e.x, e.y, e.color, 10, 200, 0.3, 3);
        e.x = e.bx; e.y = e.by; e.state = 0; e.t = rand(3, 4.2); e.fade = 1; e.spawnT = 0.25;
        run.fx.particles.burst(e.x, e.y, e.color, 10, 200, 0.3, 3);
      }
    }
  },
  orbiter(run, e, dt) {
    const P = run.player;
    if (e.orb === undefined) { e.orb = Math.sqrt(dist2(e.x, e.y, P.x, P.y)); e.oa = angleTo(P.x, P.y, e.x, e.y); e.dir = e.seed > 0.5 ? 1 : -1; }
    e.orb = Math.max(60, e.orb - 26 * dt);
    e.oa += (e.speed / Math.max(e.orb, 80)) * dt * e.dir;
    const tx = P.x + Math.cos(e.oa) * e.orb, ty = P.y + Math.sin(e.oa) * e.orb;
    steer(e, tx - e.x, ty - e.y, e.speed * 1.4, dt, 6);
    e.angle += dt * 3;
  },
  sniper(run, e, dt) {
    const P = run.player;
    const d = Math.sqrt(dist2(e.x, e.y, P.x, P.y));
    const a = angleTo(e.x, e.y, P.x, P.y);
    e.t -= dt;
    if (e.state === 0) {
      let mx = 0, my = 0;
      if (d > 640) { mx = Math.cos(a); my = Math.sin(a); } else if (d < 480) { mx = -Math.cos(a); my = -Math.sin(a); }
      steer(e, mx, my, e.speed, dt, 3);
      e.angle = a;
      if (e.t <= 0 && d < 850) { e.state = 1; e.t = 1.1; e.lockA = a; }
    } else {
      e.vx *= 0.85; e.vy *= 0.85;
      if (e.t > 0.3) e.lockA += angleDiff(e.lockA, a) * Math.min(1, dt * 6);
      e.angle = e.lockA;
      e.warnLine = { a: e.lockA, len: 1100, thin: true };
      if (e.t <= 0) {
        e.warnLine = null; e.state = 0; e.t = rand(2.6, 3.4);
        run.enemyShot(e.x, e.y, e.lockA, 1050, { dmg: e.dmg, color: '#ff2b2b', r: 6, len: 3 });
        Audio.play('enemyshot');
      }
    }
  },
  mirror(run, e, dt) {
    const P = run.player;
    steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 3);
    e.angle += dt * 1.5;
    e.t -= dt;
    // damage taken builds charge; at 3 hits it fires a fast bolt back at you
    if ((e.reflect || 0) >= 3 && e.t <= 0) {
      e.reflect = 0; e.t = 0.9;
      const a = angleTo(e.x, e.y, P.x, P.y);
      run.enemyShot(e.x, e.y, a, 520, { dmg: e.dmg, color: '#ffffff', r: 7, len: 2 });
      e.flash = 0.15;
      Audio.play('enemyshot');
    }
  },
  medic(run, e, dt) {
    const P = run.player;
    const d = Math.sqrt(dist2(e.x, e.y, P.x, P.y));
    if (d > 420) steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 3); else if (d < 300) steer(e, e.x - P.x, e.y - P.y, e.speed, dt, 3); else { e.vx *= 0.95; e.vy *= 0.95; }
    e.angle += dt * 0.8;
    e.t -= dt;
    if (e.t <= 0) {
      e.t = 2.4;
      e.links = []; e.linkColor = '#5dffb0';
      let n = 0;
      run.queryEnemies(e.x, e.y, 260, (o) => {
        if (o === e || o.boss || o.isPart || n >= 6 || o.hp >= o.maxHp) return;
        o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.2);
        run.fx.texts.add(o.x, o.y - o.r, '+', '#5dffb0', 14, 0.5);
        e.links.push(o); n++;
      });
      if (n) e.linkT = 0.5;
    }
    if (e.linkT > 0) e.linkT -= dt;
  },
  layer(run, e, dt) {
    const P = run.player;
    if (e.oa === undefined) { e.oa = angleTo(P.x, P.y, e.x, e.y); e.dir = e.seed > 0.5 ? 1 : -1; }
    e.oa += dt * 0.7 * e.dir;
    const tx = P.x + Math.cos(e.oa) * 260, ty = P.y + Math.sin(e.oa) * 260;
    steer(e, tx - e.x, ty - e.y, e.speed, dt, 4);
    e.angle = Math.atan2(e.vy, e.vx);
    e.t -= dt;
    if (e.t <= 0) {
      e.t = rand(2.2, 3);
      run.addWarnZone(e.x, e.y, 60, 2.2, e.dmg, '#ffb020');
    }
  },
  warden(run, e, dt) {
    const P = run.player;
    steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 1.5);
    e.angle += dt * 0.4;
    e.t -= dt;
    if (e.t <= 0.5 && e.t > 0) e.flash = (Math.floor(e.t * 14) % 2) ? 0.6 : 0;
    if (e.t <= 0 && dist2(e.x, e.y, P.x, P.y) < 800 * 800) {
      e.t = run.diff.id === 'nightmare' ? 2.4 : 3.2;
      const n = run.diff.id === 'normal' ? 10 : 14, a0 = e.angle;
      for (let i = 0; i < n; i++) run.enemyShot(e.x, e.y, a0 + i / n * TAU, 190, { dmg: e.dmg, color: '#ff4b8a', r: 7 });
      Audio.play('enemyshot');
    }
  },
  spawner(run, e, dt) {
    const P = run.player;
    steer(e, P.x - e.x, P.y - e.y, e.speed, dt, 1);
    e.angle += dt * 0.5;
    e.t -= dt;
    if (e.t <= 0) {
      e.t = 4.2;
      if (run.enemies.length < run.maxEnemies) {
        for (let i = 0; i < 3; i++) {
          const a = rand(0, TAU);
          run.spawnEnemy('drone', e.x + Math.cos(a) * 40, e.y + Math.sin(a) * 40, { noXp: false, child: true });
        }
        e.flash = 0.2;
      }
    }
  },
};

// Default per-type initial state
export function initEnemy(e) {
  e.state = 0;
  switch (e.type) {
    case 'dasher': e.t = rand(0.5, 1.5); break;
    case 'shooter': e.t = rand(1, 2.4); break;
    case 'shielder': e.t = 1; break;
    case 'blinker': e.t = rand(2, 3.5); break;
    case 'sniper': e.t = rand(1.5, 3); break;
    case 'spawner': e.t = 2; break;
    case 'mirror': e.t = 0; e.reflect = 0; break;
    case 'medic': e.t = 1.5; break;
    case 'layer': e.t = rand(1, 2); break;
    case 'warden': e.t = 2.5; e.heavy = true; break;
    case 'tank': e.heavy = true; break;
    default: e.t = 0;
  }
}

// ---------- Wave director ----------
const TYPE_WEIGHT = { drone: 10, swarmer: 5, dasher: 4, tank: 2.5, splitter: 3, shooter: 3, bomber: 3, shielder: 1.4, blinker: 3, orbiter: 3, sniper: 1.4, spawner: 0.7, mirror: 2, medic: 1.1, layer: 1.8, warden: 0.6 };

export class Director {
  constructor(run) {
    this.run = run;
    this.acc = 0;
    this.eventT = 28;
    this.eliteT = 55;
    this.types = run.arena.enemies;
  }
  available(t) {
    // first two types at start, then one new type every ~20 seconds
    const n = clamp(2 + Math.floor(t / 20), 2, this.types.length);
    return this.types.slice(0, n);
  }
  rate(t) {
    const r = this.run;
    let base = 1.3 + t * 0.045 + Math.pow(t / 60, 2) * 0.55;
    base *= r.diff.spawn * (1 + 0.2 * r.hx('horde')) * (r.swarmT > 0 ? 3 : 1);
    if (r.mod === 'swarm') base *= 1.5;
    if (r.mode === 'endless') base *= 1 + Math.max(0, t - 300) / 400;
    base *= 1 + 0.08 * (r.threat || 0);
    if (r.multi) base *= 1.35;
    base *= 1 + 0.2 * r.mutRank('swarming');
    if (r.boss && r.boss.final) base *= 0.35;
    else if (r.boss) base *= 0.55;
    if (r.mode === 'bossrush') base = r.boss ? 0.9 : 2.5;
    return base;
  }
  update(dt, t) {
    const r = this.run;
    if (r.warning > 0) return;
    this.acc += this.rate(t) * dt;
    const avail = this.available(r.mode === 'bossrush' ? 120 : t);
    let guard = 0;
    while (this.acc >= 1 && guard++ < 20) {
      this.acc -= 1;
      if (r.enemies.length >= r.maxEnemies) { this.acc = 0; break; }
      let type = pickWeighted(avail, r.mod === 'bullethell');
      const pos = r.spawnPoint();
      if (type === 'swarmer') {
        const n = 4 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) r.spawnEnemy('swarmer', pos.x + rand(-40, 40), pos.y + rand(-40, 40));
        this.acc -= 1.5;
      } else {
        r.spawnEnemy(type, pos.x, pos.y);
      }
    }
    // Formation events
    this.eventT -= dt;
    if (this.eventT <= 0 && r.mode !== 'bossrush' && !(r.boss && r.boss.final)) {
      this.eventT = rand(22, 30);
      this.event(t);
    }
    // Elites
    this.eliteT -= dt;
    if (this.eliteT <= 0 && r.mode !== 'bossrush') {
      const mult = r.diff.elite * (r.mod === 'elite' ? 3 : 1) * (1 + r.hx('elites')) * (1 + 0.2 * (r.threat || 0)) * (1 + 0.4 * r.mutRank('champions'));
      this.eliteT = Math.max(6, rand(26, 36) / mult);
      const pos = r.spawnPoint();
      const choices = avail.filter((x) => x !== 'swarmer');
      r.spawnEnemy(pick(choices), pos.x, pos.y, { elite: true });
    }
  }
  event(t) {
    const r = this.run, P = r.player;
    // sometimes a surge instead of a formation
    if (t > 40 && !r.boss && !r.surge && r.mode !== 'bossrush' && Math.random() < 0.35) {
      const kinds = ['gold', 'xp', 'power', 'meteor'].filter((k) => k !== this.lastSurge);
      const k = pick(kinds);
      this.lastSurge = k;
      r.startSurge(k);
      return;
    }
    const kind = pick(t < 60 ? ['ring', 'stream'] : ['ring', 'stream', 'pack', 'ring2']);
    if (kind === 'ring' || kind === 'ring2') {
      const n = Math.round(14 + t / 12);
      const type = kind === 'ring2' && this.types.includes('orbiter') ? 'orbiter' : 'drone';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const x = clamp(P.x + Math.cos(a) * 560, 30, r.W - 30), y = clamp(P.y + Math.sin(a) * 560, 30, r.H - 30);
        r.spawnEnemy(type, x, y);
      }
      r.announce('SURROUNDED', '#ff3df2');
    } else if (kind === 'stream') {
      const side = Math.floor(Math.random() * 4);
      const n = Math.round(24 + t / 8);
      for (let i = 0; i < n; i++) {
        let x, y;
        if (side === 0) { x = 30; y = rand(30, r.H - 30); } else if (side === 1) { x = r.W - 30; y = rand(30, r.H - 30); }
        else if (side === 2) { x = rand(30, r.W - 30); y = 30; } else { x = rand(30, r.W - 30); y = r.H - 30; }
        r.spawnEnemy('swarmer', x, y);
      }
      r.announce('SWARM INCOMING', '#ffe23d');
    } else {
      const pos = r.spawnPoint();
      const tp = pick(this.available(t).filter((x) => x !== 'swarmer' && x !== 'drone'));
      for (let i = 0; i < 8; i++) r.spawnEnemy(tp, pos.x + rand(-80, 80), pos.y + rand(-80, 80));
      r.announce('HEAVY PACK', '#3dff9e');
    }
  }
}

function pickWeighted(types, bulletHell) {
  let total = 0;
  for (const t of types) total += (bulletHell && (t === 'shooter' || t === 'sniper')) ? TYPE_WEIGHT[t] * 4 : TYPE_WEIGHT[t];
  let x = Math.random() * total;
  for (const t of types) {
    x -= (bulletHell && (t === 'shooter' || t === 'sniper')) ? TYPE_WEIGHT[t] * 4 : TYPE_WEIGHT[t];
    if (x <= 0) return t;
  }
  return types[0];
}

export { ENEMIES };
