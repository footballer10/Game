// Painted arena backdrops, a parallax star field, bloom and vignette.
// The floor of each arena is painted once into an offscreen canvas when a run
// starts (nebula clouds, dust, arena-specific markings) and then drawn as one image.
import { TAU, RNG, rgba, hashString, clamp } from './util.js';
// effects and audio keep the browser's own random numbers, so co-op's seeded simulation never depends on them
const NR = Math.random;

const FLOOR_SCALE = 0.5; // floor texture pixels per world unit

function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }

// Soft cloud built from many overlapping radial gradients.
function nebula(g, rng, W, H, cols, n, rMin, rMax, aMax) {
  for (let i = 0; i < n; i++) {
    const x = rng.range(-0.1, 1.1) * W, y = rng.range(-0.1, 1.1) * H, r = rng.range(rMin, rMax);
    const col = rng.pick(cols), a = rng.range(aMax * 0.3, aMax);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, rgba(col, a)); grd.addColorStop(0.5, rgba(col, a * 0.35)); grd.addColorStop(1, rgba(col, 0));
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function dust(g, rng, W, H, n, col, aMax, sMax = 1.6) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rgba(rng.chance(0.15) ? '#ffffff' : col, rng.range(0.1, aMax));
    const s = rng.range(0.5, sMax);
    g.fillRect(rng.range(0, W), rng.range(0, H), s, s);
  }
}
// Fine grain so large gradients don't band.
let noiseTile = null;
function grain(g, W, H, amt) {
  if (!noiseTile) {
    noiseTile = canvas(128, 128);
    const ng = noiseTile.getContext('2d');
    const img = ng.createImageData(128, 128), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = NR() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    ng.putImageData(img, 0, 0);
  }
  g.save(); g.globalCompositeOperation = 'overlay'; g.globalAlpha = amt / 100;
  g.fillStyle = g.createPattern(noiseTile, 'repeat'); g.fillRect(0, 0, W, H);
  g.restore();
}
function glowStroke(g, col, w, blur, a = 1) {
  g.save(); g.shadowColor = col; g.shadowBlur = blur; g.strokeStyle = rgba(col, a); g.lineWidth = w; g.stroke(); g.restore();
}
// Branching crack from (x, y) in direction a.
function crack(g, rng, x, y, a, len, depth, pts = []) {
  g.moveTo(x, y);
  let px = x, py = y;
  const steps = Math.ceil(len / 14);
  for (let i = 0; i < steps; i++) {
    a += rng.range(-0.45, 0.45);
    px += Math.cos(a) * 14; py += Math.sin(a) * 14;
    g.lineTo(px, py);
    if (depth > 0 && rng.chance(0.07)) { pts.push([px, py, a + rng.range(-1.2, 1.2), len * rng.range(0.3, 0.55), depth - 1]); }
  }
  return pts;
}

const PAINTERS = {
  // Clean launch deck: panel seams, a central pad, corner markings.
  grid(g, rng, W, H, A) {
    nebula(g, rng, W, H, ['#0b2a6e', '#3a0d5e', '#0a4a6a'], 26, 160, 520, 0.22);
    dust(g, rng, W, H, 900, '#7fb8ff', 0.35);
    // big floor panels
    g.strokeStyle = 'rgba(120,170,255,0.06)'; g.lineWidth = 1;
    for (let x = 0; x <= W; x += 128) for (let y = 0; y <= H; y += 128) if (rng.chance(0.18)) { g.fillStyle = 'rgba(80,140,255,0.025)'; g.fillRect(x, y, 128, 128); }
    // central pad
    const cx = W / 2, cy = H / 2;
    for (const [r, a] of [[180, 0.16], [150, 0.08], [60, 0.12]]) { g.beginPath(); g.arc(cx, cy, r, 0, TAU); glowStroke(g, A.c1, 2, 8, a); }
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.beginPath(); g.moveTo(cx + Math.cos(a) * 186, cy + Math.sin(a) * 186); g.lineTo(cx + Math.cos(a) * (i % 6 ? 196 : 214), cy + Math.sin(a) * (i % 6 ? 196 : 214)); glowStroke(g, A.c1, 2, 0, 0.2); }
    // hazard chevrons along the edges
    g.fillStyle = rgba(A.c2, 0.06);
    for (let x = 40; x < W - 40; x += 48) { for (const y of [20, H - 34]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18, y); g.lineTo(x + 30, y + 14); g.lineTo(x + 12, y + 14); g.closePath(); g.fill(); } }
  },
  // Scorched basalt with glowing fault lines.
  rift(g, rng, W, H, A) {
    nebula(g, rng, W, H, ['#4a0808', '#5a1a00', '#2a0410'], 30, 160, 520, 0.3);
    dust(g, rng, W, H, 700, '#ff8a4a', 0.35);
    // dark rock plates
    for (let i = 0; i < 60; i++) {
      const x = rng.range(0, W), y = rng.range(0, H), r = rng.range(60, 200);
      g.beginPath(); for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, rr = r * rng.range(0.7, 1.1); k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath();
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fill(); g.strokeStyle = 'rgba(255,90,40,0.06)'; g.lineWidth = 1.5; g.stroke();
    }
    // fault lines
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      let todo = crack(g, rng, rng.range(0, W), rng.range(0, H), rng.range(0, TAU), rng.range(250, 550), 1);
      while (todo.length) { const p = todo.pop(); todo = todo.concat(crack(g, rng, p[0], p[1], p[2], p[3], p[4])); }
      glowStroke(g, '#ff4a1a', 4, 10, 0.07);
      glowStroke(g, '#ff8a3a', 1.2, 0, 0.14);
    }
  },
  // Ice sheet: pale crystals, frost cracks and soft cold light.
  cryo(g, rng, W, H, A) {
    nebula(g, rng, W, H, ['#0d3a55', '#1a5a70', '#0a2040'], 30, 180, 560, 0.25);
    dust(g, rng, W, H, 1200, '#bff4ff', 0.4);
    for (let i = 0; i < 40; i++) {
      const x = rng.range(0, W), y = rng.range(0, H), r = rng.range(18, 60), rot = rng.range(0, TAU);
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = rot + (k / 6) * TAU; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); for (const s of [-1, 1]) { const bx = x + Math.cos(a) * r * 0.55, by = y + Math.sin(a) * r * 0.55; g.moveTo(bx, by); g.lineTo(bx + Math.cos(a + s * 0.7) * r * 0.3, by + Math.sin(a + s * 0.7) * r * 0.3); } }
      glowStroke(g, '#bff4ff', 1.2, 6, rng.range(0.08, 0.22));
    }
    for (let i = 0; i < 14; i++) { g.beginPath(); crack(g, rng, rng.range(0, W), rng.range(0, H), rng.range(0, TAU), rng.range(150, 400), 0); glowStroke(g, '#e8fbff', 1, 3, 0.16); }
  },
  // Deep space: a faint spiral galaxy and dense stars.
  void(g, rng, W, H, A) {
    nebula(g, rng, W, H, ['#3a0a6a', '#6a0a5a', '#120a40'], 34, 180, 600, 0.28);
    dust(g, rng, W, H, 2400, '#e0c0ff', 0.55, 2);
    const cx = W * 0.5, cy = H * 0.5;
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i < 520; i++) {
        const t = i / 520, a = arm * TAU / 3 + t * 5.5 + rng.range(-0.25, 0.25), r = 60 + t * Math.min(W, H) * 0.55;
        const x = cx + Math.cos(a) * r * 1.35, y = cy + Math.sin(a) * r * 0.85;
        g.fillStyle = rgba(rng.chance(0.5) ? '#c08bff' : '#ff8be0', (1 - t) * 0.35 * rng.range(0.3, 1));
        const s = rng.range(1, 3.5); g.fillRect(x, y, s, s);
      }
    }
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, 240);
    grd.addColorStop(0, 'rgba(255,220,255,0.22)'); grd.addColorStop(1, 'rgba(180,75,255,0)');
    g.fillStyle = grd; g.fillRect(cx - 240, cy - 240, 480, 480);
  },
  // Circuit board traces with solder pads.
  mainframe(g, rng, W, H, A) {
    nebula(g, rng, W, H, ['#063a1a', '#2a3a06', '#043020'], 24, 160, 500, 0.22);
    dust(g, rng, W, H, 500, '#8affb8', 0.3);
    const step = 32;
    for (let i = 0; i < 150; i++) {
      let x = Math.round(rng.range(0, W) / step) * step, y = Math.round(rng.range(0, H) / step) * step;
      let dir = rng.int(0, 3);
      g.beginPath(); g.moveTo(x, y);
      const n = rng.int(4, 16);
      for (let k = 0; k < n; k++) {
        if (rng.chance(0.3)) dir = (dir + (rng.chance(0.5) ? 1 : 3)) % 4;
        const d = step * rng.int(1, 3);
        // 45 degree corners look more like real PCB traces
        const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir];
        x += dx * d; y += dy * d; g.lineTo(x, y);
      }
      const col = rng.chance(0.15) ? A.c2 : A.c1;
      glowStroke(g, col, 2, 0, rng.range(0.07, 0.16));
      g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fillStyle = rgba(col, 0.25); g.fill();
    }
    // chips
    for (let i = 0; i < 10; i++) {
      const x = rng.range(100, W - 200), y = rng.range(100, H - 200), w = rng.range(70, 150), h = rng.range(50, 110);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y, w, h);
      g.strokeStyle = rgba(A.c1, 0.14); g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
      g.fillStyle = rgba(A.c1, 0.12);
      for (let px = x + 8; px < x + w - 4; px += 12) { g.fillRect(px, y - 7, 5, 7); g.fillRect(px, y + h, 5, 7); }
    }
  },
  // Reactor floor: concentric rings and radial spokes around the centre.
  core(g, rng, W, H, A) {
    nebula(g, rng, W, H, ['#4a0a50', '#0a3a5a', '#2a0430'], 30, 180, 580, 0.27);
    dust(g, rng, W, H, 1200, '#ffb0f0', 0.4);
    const cx = W / 2, cy = H / 2, R = Math.hypot(W, H) / 2;
    for (let r = 120; r < R; r += 110) { g.beginPath(); g.arc(cx, cy, r, 0, TAU); glowStroke(g, r % 220 < 110 ? A.c1 : A.c2, 1.5, 6, 0.1); }
    for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; g.beginPath(); g.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); glowStroke(g, A.c1, 1, 0, i % 3 ? 0.04 : 0.1); }
    const grd = g.createRadialGradient(cx, cy, 0, cx, cy, 320);
    grd.addColorStop(0, rgba(A.c1, 0.22)); grd.addColorStop(1, rgba(A.c1, 0));
    g.fillStyle = grd; g.fillRect(cx - 320, cy - 320, 640, 640);
  },
};

export class Floor {
  constructor(arena, W, H) {
    this.W = W; this.H = H;
    const s = FLOOR_SCALE;
    const c = canvas(W * s, H * s), g = c.getContext('2d');
    const rng = new RNG(hashString(arena.id + '|floor'));
    g.fillStyle = arena.bg; g.fillRect(0, 0, c.width, c.height);
    g.save(); g.scale(s, s);
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.globalCompositeOperation = 'lighter';
    (PAINTERS[arena.id] || PAINTERS.grid)(g, rng, W, H, arena);
    g.globalCompositeOperation = 'source-over';
    // darken edges of the floor so the play area reads as a lit stage
    const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    g.restore();
    grain(g, c.width, c.height, 7);
    this.img = c;
  }
  draw(view) {
    view.apply();
    view.ctx.imageSmoothingEnabled = true;
    view.ctx.drawImage(this.img, 0, 0, this.W, this.H);
  }
}

// Screen-space star field with three parallax layers. Tiles are cached.
const starTiles = new Map();
function starTile(layer, tint) {
  const k = layer + tint;
  if (starTiles.has(k)) return starTiles.get(k);
  const S = 512, c = canvas(S, S), g = c.getContext('2d');
  const rng = new RNG(hashString('stars' + k));
  const n = [260, 110, 40][layer];
  for (let i = 0; i < n; i++) {
    const x = rng.range(0, S), y = rng.range(0, S), r = [0.6, 1, 1.6][layer] * rng.range(0.6, 1.2);
    const col = rng.chance(0.3) ? tint : '#ffffff';
    g.fillStyle = rgba(col, rng.range(0.25, [0.5, 0.75, 1][layer]));
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    if (layer === 2 && rng.chance(0.4)) { g.fillStyle = rgba(col, 0.15); g.beginPath(); g.arc(x, y, r * 3, 0, TAU); g.fill(); }
  }
  starTiles.set(k, c);
  return c;
}
export function drawStars(ctx, cw, ch, camX, camY, dpr, tint = '#9fc8ff', bg = '#020208') {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
  ctx.globalCompositeOperation = 'lighter';
  const sc = clamp(dpr, 0.6, 2);
  for (let L = 0; L < 3; L++) {
    const tile = starTile(L, tint), par = [0.05, 0.12, 0.25][L];
    const S = 512 * sc;
    const ox = -((camX * par * sc) % S) - S, oy = -((camY * par * sc) % S) - S;
    for (let x = ox; x < cw; x += S) for (let y = oy; y < ch; y += S) ctx.drawImage(tile, x, y, S, S);
  }
  ctx.globalCompositeOperation = 'source-over';
}

// ---------- Bloom ----------
// Downsample the frame into a small chain, square it (cheap threshold), and add it back.
export class Bloom {
  constructor() { this.a = canvas(1, 1); this.b = canvas(1, 1); this.c = canvas(1, 1); this.d = canvas(1, 1); }
  apply(ctx, src, cw, ch, strength = 0.55) {
    const w1 = Math.max(1, Math.round(cw / 4)), h1 = Math.max(1, Math.round(ch / 4));
    const w2 = Math.max(1, Math.round(w1 / 2)), h2 = Math.max(1, Math.round(h1 / 2));
    const w3 = Math.max(1, Math.round(w2 / 2)), h3 = Math.max(1, Math.round(h2 / 2));
    const fit = (c, w, h) => { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d'); };
    const ga = fit(this.a, w1, h1), gb = fit(this.b, w2, h2), gc = fit(this.c, w3, h3), gd = fit(this.d, w1, h1);
    ga.globalCompositeOperation = 'copy'; ga.imageSmoothingEnabled = true;
    ga.drawImage(src, 0, 0, w1, h1);
    // square the colour values: dim pixels fall away, bright ones stay
    ga.globalCompositeOperation = 'multiply'; ga.drawImage(this.a, 0, 0);
    gb.globalCompositeOperation = 'copy'; gb.drawImage(this.a, 0, 0, w2, h2);
    gc.globalCompositeOperation = 'copy'; gc.drawImage(this.b, 0, 0, w3, h3);
    // add the three blur levels together at quarter size, so the screen gets one full-size pass instead of three
    // (the strength is applied here, per level, so the sum is the same glow the three separate passes gave)
    gd.globalCompositeOperation = 'copy'; gd.globalAlpha = Math.min(1, strength * 0.55); gd.drawImage(this.a, 0, 0);
    gd.globalCompositeOperation = 'lighter'; gd.globalAlpha = Math.min(1, strength * 0.7); gd.drawImage(this.b, 0, 0, w1, h1);
    gd.globalAlpha = Math.min(1, strength * 0.9); gd.drawImage(this.c, 0, 0, w1, h1); gd.globalAlpha = 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    ctx.globalAlpha = 1; ctx.drawImage(this.d, 0, 0, cw, ch);
    ctx.restore();
  }
}

const vigCache = { w: 0, h: 0, c: null };
export function vignette(ctx, cw, ch, strength = 0.55) {
  if (vigCache.w !== cw || vigCache.h !== ch) {
    const c = canvas(cw, ch), g = c.getContext('2d');
    const grd = g.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.hypot(cw, ch) * 0.6);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = grd; g.fillRect(0, 0, cw, ch);
    Object.assign(vigCache, { w: cw, h: ch, c });
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = strength; ctx.drawImage(vigCache.c, 0, 0); ctx.restore();
}
