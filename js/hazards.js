// Arena hazards: fissures, frost zones, black holes, laser walls.
import { TAU, rand, clamp, dist2 } from './util.js';
import { Audio } from './audio.js';

export class Hazards {
  constructor(run) {
    this.run = run;
    this.type = run.arena.hazard;
    this.t = 0;
    this.next = 45;
    this.frost = [];
    this.holes = [];
    this.walls = [];
    if (this.type === 'ice') {
      const { W, H } = run;
      for (let i = 0; i < 7; i++) this.frost.push({ x: rand(250, W - 250), y: rand(250, H - 250), r: rand(170, 280), seed: Math.random() * 10 });
    }
    if (run.mode === 'bossrush') this.next = 1e9;
  }
  fissures(n) {
    const run = this.run, P = run.player;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const cx = P.x + rand(-250, 250), cy = P.y + rand(-200, 200);
      const L = rand(500, 800);
      run.addWarnLine(cx - Math.cos(a) * L / 2, cy - Math.sin(a) * L / 2, cx + Math.cos(a) * L / 2, cy + Math.sin(a) * L / 2, 46, 1.35, 22, '#ff6a1f', true);
    }
  }
  active() { return this.run.time >= 45 || this.run.mode === 'endless' && this.run.time >= 30; }
  update(dt) {
    const run = this.run;
    this.t += dt;
    const time = run.time;
    if (this.type !== 'none' && time >= this.next && run.mode !== 'bossrush') {
      if (this.type === 'fissures') {
        this.next = time + Math.max(4.5, 7.5 - time / 80);
        this.fissures(time > 150 ? 3 : 2);
      } else if (this.type === 'chaos') {
        this.chaosN = (this.chaosN || 0) + 1;
        if (this.chaosN % 3 === 0) { this.spawnWall(1); this.next = time + 9; }
        else { this.fissures(2); this.next = time + Math.max(5, 8.5 - time / 80); }
        if (time > 120 && !this.holes.length) this.addHole(rand(400, run.W - 400), rand(400, run.H - 400), 1e9, 0.8, true);
      } else if (this.type === 'blackholes') {
        this.next = time + 1e9;
        for (let i = 0; i < 2; i++) this.addHole(rand(300, run.W - 300), rand(300, run.H - 300), 1e9, 1, true);
      } else if (this.type === 'lasers') {
        this.next = time + Math.max(10, 14 - time / 60);
        this.spawnWall(time > 160 ? 2 : 1);
      } else if (this.type === 'ice') {
        this.next = 1e9;
      }
    }
    // black holes
    for (const h of this.holes) {
      h.t += dt;
      if (h.drift) {
        h.x += h.vx * dt; h.y += h.vy * dt;
        if (h.x < 200 || h.x > run.W - 200) h.vx *= -1;
        if (h.y < 200 || h.y > run.H - 200) h.vy *= -1;
      }
      const k = Math.min(1, h.t / 1.2) * (h.t > h.life - 0.6 ? Math.max(0, (h.life - h.t) / 0.6) : 1);
      h.k = k;
      if (k <= 0) continue;
      const R = 380 * h.str, pull = 150 * h.str * k;
      run.eachPlayer((P) => {
        const dx = h.x - P.x, dy = h.y - P.y, d = Math.hypot(dx, dy) || 1;
        if (d < R) { const f = pull * (1 - d / R) * 0.95; P.ex += dx / d * f; P.ey += dy / d * f; }
        if (d < 34 * h.str + P.r && k > 0.5) run.hurtPlayer(20, h.x, h.y);
      });
      run.queryEnemies(h.x, h.y, R, (e) => {
        const tg = e.parent || e;
        if (tg.boss || tg.spawnT > 0) return;
        const ex = h.x - tg.x, ey = h.y - tg.y, ed = Math.hypot(ex, ey) || 1;
        const f = pull * 1.4 * (1 - ed / R);
        tg.x += ex / ed * f * dt; tg.y += ey / ed * f * dt;
        if (ed < 30 * h.str) run.damage(tg, 400 * dt * run.hpScale, { noText: true, crit: false });
      });
      for (const g of run.pickups) {
        if (g.type !== 'xp') continue;
        const gx = h.x - g.x, gy = h.y - g.y, gd = Math.hypot(gx, gy) || 1;
        if (gd < R * 0.7) { g.x += gx / gd * pull * 0.8 * dt; g.y += gy / gd * pull * 0.8 * dt; }
      }
      if (Math.random() < 0.5 * k) {
        const a = Math.random() * TAU, r = R * (0.4 + Math.random() * 0.5);
        run.fx.particles.add(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r, -Math.cos(a) * 260 + Math.cos(a + 1.57) * 160, -Math.sin(a) * 260 + Math.sin(a + 1.57) * 160, 0.7, 2.5, Math.random() < 0.5 ? '#b44bff' : '#ff4bd8', 1, 0.985);
      }
      if (Math.random() < 0.15) run.grid.impulse(h.x, h.y, -80 * h.str, 300 * h.str);
    }
    this.holes = this.holes.filter((h) => h.t < h.life);
    // laser walls
    for (const w of this.walls) {
      w.t += dt;
      if (w.t < w.warn) continue;
      w.pos += w.speed * dt;
      run.eachPlayer((P) => {
        const p = w.horiz ? P.y : P.x;
        const q = w.horiz ? P.x : P.y;
        if (Math.abs(p - w.pos) < 9 + P.r && !(q > w.gap && q < w.gap + w.gapW)) run.hurtPlayer(22, P.x, P.y);
      });
    }
    this.walls = this.walls.filter((w) => w.pos >= -20 && w.pos <= (w.horiz ? run.H : run.W) + 20);
  }
  addHole(x, y, life, str = 1, drift = false) {
    const a = rand(0, TAU);
    this.holes.push({ x, y, t: 0, life, str, drift, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 });
  }
  spawnWall(n = 1) {
    const run = this.run;
    for (let i = 0; i < n; i++) {
      const horiz = Math.random() < 0.5;
      const span = horiz ? run.W : run.H;
      const fromStart = Math.random() < 0.5;
      const gapW = 240;
      const P = run.player;
      const q = horiz ? P.x : P.y;
      // gap placed away from the player so they need to move
      let gap = clamp(q + (Math.random() < 0.5 ? -1 : 1) * rand(250, 500) - gapW / 2, 40, span - gapW - 40);
      this.walls.push({ horiz, pos: fromStart ? 0 : (horiz ? run.H : run.W), speed: (fromStart ? 1 : -1) * (230 + i * 60), gap, gapW, t: -i * 1.5, warn: 1.4 });
    }
    Audio.play('warning');
  }
  speedFactorAt(x, y) {
    for (const f of this.frost) if (dist2(x, y, f.x, f.y) < f.r * f.r) return 0.6;
    return 1;
  }
  onIce(x, y) { return this.frost.length && this.speedFactorAt(x, y) < 1; }
  drawGround(view) {
    const ctx = view.ctx, run = this.run;
    view.apply();
    for (const f of this.frost) {
      if (!view.visible(f.x, f.y, f.r)) continue;
      const grd = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      grd.addColorStop(0, 'rgba(160,240,255,0.16)'); grd.addColorStop(0.85, 'rgba(120,220,255,0.10)'); grd.addColorStop(1, 'rgba(120,220,255,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(190,245,255,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([14, 10]);
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.97, run.time * 0.1 + f.seed, run.time * 0.1 + f.seed + TAU); ctx.stroke(); ctx.setLineDash([]);
      // crystalline cracks
      ctx.strokeStyle = 'rgba(200,250,255,0.14)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = f.seed + i * 1.05; ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(a) * f.r * 0.8, f.y + Math.sin(a) * f.r * 0.8); }
      ctx.stroke();
    }
    for (const h of this.holes) {
      const k = h.k || 0;
      if (k <= 0 || !view.visible(h.x, h.y, 400)) continue;
      const R = 380 * h.str;
      const grd = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, R);
      grd.addColorStop(0, `rgba(0,0,0,${0.95 * k})`); grd.addColorStop(0.1, `rgba(0,0,0,${0.9 * k})`);
      grd.addColorStop(0.14, `rgba(255,120,255,${0.7 * k})`); grd.addColorStop(0.3, `rgba(150,60,255,${0.2 * k})`); grd.addColorStop(1, 'rgba(80,20,160,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(h.x, h.y, R, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,140,255,${0.5 * k})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(h.x, h.y, 40 * h.str, run.time * 3, run.time * 3 + 4.5); ctx.stroke();
    }
  }
  drawTop(view) {
    const ctx = view.ctx, run = this.run;
    view.apply();
    for (const w of this.walls) {
      const warn = w.t < w.warn;
      const span = w.horiz ? run.W : run.H;
      ctx.lineCap = 'butt';
      const segs = [[0, w.gap], [w.gap + w.gapW, span]];
      for (const [a, b] of segs) {
        if (w.horiz) { ctx.beginPath(); ctx.moveTo(a, w.pos); ctx.lineTo(b, w.pos); }
        else { ctx.beginPath(); ctx.moveTo(w.pos, a); ctx.lineTo(w.pos, b); }
        if (warn) {
          ctx.strokeStyle = 'rgba(57,255,136,' + (0.3 + 0.3 * Math.sin(run.time * 30)) + ')'; ctx.lineWidth = 4; ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(57,255,136,0.35)'; ctx.lineWidth = 30; ctx.stroke();
          ctx.strokeStyle = '#39ff88'; ctx.lineWidth = 12; ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
        }
      }
      // gap markers
      ctx.fillStyle = '#ffd23b';
      for (const g of [w.gap, w.gap + w.gapW]) {
        if (w.horiz) ctx.fillRect(g - 4, w.pos - 14, 8, 28); else ctx.fillRect(w.pos - 14, g - 4, 28, 8);
      }
    }
  }
}
