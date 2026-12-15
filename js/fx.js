// Rendering helpers: glow sprite cache, particles, warping grid, floating text.
import { TAU, rgba, clamp, mixHex } from './util.js';
// effects and audio keep the browser's own random numbers, so co-op's seeded simulation never depends on them
const NR = Math.random;

// ---------------- Shapes ----------------
function poly(ctx, n, r, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}
function star(ctx, n, r1, r2, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = rot + (i / (n * 2)) * TAU;
    i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
}

// Draws shape path(s) centered on origin, facing +x. Returns whether to fill dimly.
export function tracePath(ctx, shape, r) {
  switch (shape) {
    case 'tri': ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, r * 0.75); ctx.lineTo(-r * 0.45, 0); ctx.lineTo(-r * 0.8, -r * 0.75); ctx.closePath(); break;
    case 'dot': ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, TAU); break;
    case 'diamond': ctx.beginPath(); ctx.moveTo(r * 1.15, 0); ctx.lineTo(0, r * 0.6); ctx.lineTo(-r * 1.0, 0); ctx.lineTo(0, -r * 0.6); ctx.closePath(); break;
    case 'hex': poly(ctx, 6, r); break;
    case 'square': poly(ctx, 4, r * 1.05, Math.PI / 4); break;
    case 'pent': poly(ctx, 5, r, 0); break;
    case 'circle': ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.moveTo(r * 0.45, 0); ctx.arc(0, 0, r * 0.45, 0, TAU); break;
    case 'oct': poly(ctx, 8, r, Math.PI / 8); ctx.moveTo(r * 0.5, 0); ctx.arc(0, 0, r * 0.5, 0, TAU); break;
    case 'star': star(ctx, 5, r * 1.1, r * 0.45, 0); break;
    case 'ring': ctx.beginPath(); ctx.arc(0, 0, r, 0.4, TAU - 0.4); ctx.moveTo(r * 0.35, 0); ctx.arc(0, 0, r * 0.35, 0, TAU); break;
    case 'cross': ctx.beginPath(); { const a = r, b = r * 0.32; ctx.moveTo(a, -b); ctx.lineTo(a, b); ctx.lineTo(b, b); ctx.lineTo(b, a); ctx.lineTo(-b, a); ctx.lineTo(-b, b); ctx.lineTo(-a, b); ctx.lineTo(-a, -b); ctx.lineTo(-b, -b); ctx.lineTo(-b, -a); ctx.lineTo(b, -a); ctx.lineTo(b, -b); ctx.closePath(); } break;
    case 'bigsquare': poly(ctx, 4, r * 1.05, Math.PI / 4); poly2(ctx, 4, r * 0.55, 0); break;
    case 'orb': ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); break;
    case 'blade': ctx.beginPath(); ctx.moveTo(r, 0); ctx.quadraticCurveTo(0, r * 0.7, -r, 0); ctx.quadraticCurveTo(0, r * 0.2, r, 0); ctx.closePath(); break;
    case 'saw': star(ctx, 10, r, r * 0.72, 0); break;
    case 'mine': poly(ctx, 6, r, 0); ctx.moveTo(r * 0.3, 0); ctx.arc(0, 0, r * 0.3, 0, TAU); break;
    case 'drone': ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(0, r * 0.7); ctx.lineTo(-r * 0.6, 0); ctx.lineTo(0, -r * 0.7); ctx.closePath(); break;
    case 'missile': ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r, r * 0.45); ctx.lineTo(-r * 0.6, 0); ctx.lineTo(-r, -r * 0.45); ctx.closePath(); break;
    case 'bolt': ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r, r * 0.3); ctx.lineTo(-r, -r * 0.3); ctx.closePath(); break;
    case 'turret': poly(ctx, 6, r, 0); ctx.moveTo(0, 0); ctx.lineTo(r * 1.5, 0); break;
    // Player ships
    case 'ship_vanguard': ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(-r * 0.8, r * 0.85); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r * 0.8, -r * 0.85); ctx.closePath(); break;
    case 'ship_striker': ctx.beginPath(); ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r * 0.2, r * 0.4); ctx.lineTo(-r * 0.9, r * 0.95); ctx.lineTo(-r * 0.6, 0); ctx.lineTo(-r * 0.9, -r * 0.95); ctx.lineTo(-r * 0.2, -r * 0.4); ctx.closePath(); break;
    case 'ship_bulwark': poly(ctx, 6, r * 1.05, 0); ctx.moveTo(r * 1.05, 0); ctx.lineTo(r * 0.2, 0); break;
    case 'ship_phantom': ctx.beginPath(); ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r * 0.9, r * 0.7); ctx.lineTo(-r * 0.3, 0.0); ctx.lineTo(-r * 0.9, -r * 0.7); ctx.closePath(); ctx.moveTo(r * 0.5, 0); ctx.lineTo(-r * 0.9, 0); break;
    case 'ship_engineer': ctx.beginPath(); ctx.moveTo(r * 1.1, 0); ctx.lineTo(r * 0.2, r * 0.9); ctx.lineTo(-r * 0.9, r * 0.6); ctx.lineTo(-r * 0.9, -r * 0.6); ctx.lineTo(r * 0.2, -r * 0.9); ctx.closePath(); ctx.moveTo(r * 0.3, 0); ctx.arc(0, 0, r * 0.3, 0, TAU); break;
    case 'ship_pyro': ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(r * 0.1, r * 0.55); ctx.lineTo(-r * 0.4, r * 1.0); ctx.lineTo(-r * 0.8, r * 0.3); ctx.lineTo(-r * 0.8, -r * 0.3); ctx.lineTo(-r * 0.4, -r * 1.0); ctx.lineTo(r * 0.1, -r * 0.55); ctx.closePath(); break;
    case 'ship_storm': ctx.beginPath(); ctx.moveTo(r * 1.3, 0); ctx.lineTo(0, r * 0.3); ctx.lineTo(-r * 0.3, r * 1.0); ctx.lineTo(-r * 0.6, r * 0.2); ctx.lineTo(-r * 1.0, 0); ctx.lineTo(-r * 0.6, -r * 0.2); ctx.lineTo(-r * 0.3, -r * 1.0); ctx.lineTo(0, -r * 0.3); ctx.closePath(); break;
    case 'ship_graviton': ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, TAU); ctx.moveTo(r * 1.2, 0); ctx.lineTo(r * 0.75, 0); ctx.moveTo(-r * 0.3, r * 0.95); ctx.arc(0, 0, r, 1.9, TAU - 1.9, true); break;
    case 'ship_spectre': ctx.beginPath(); ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r * 0.1, r * 0.25); ctx.lineTo(-r * 0.9, r * 0.9); ctx.lineTo(-r * 0.55, 0); ctx.lineTo(-r * 0.9, -r * 0.9); ctx.lineTo(-r * 0.1, -r * 0.25); ctx.closePath(); break;
    case 'ship_glitch': ctx.beginPath(); ctx.moveTo(r * 1.2, -r * 0.1); ctx.lineTo(r * 0.3, r * 0.2); ctx.lineTo(-r * 0.5, r * 0.95); ctx.lineTo(-r * 0.3, r * 0.15); ctx.lineTo(-r * 1.0, 0); ctx.lineTo(-r * 0.2, -r * 0.3); ctx.lineTo(-r * 0.7, -r * 0.9); ctx.lineTo(r * 0.4, -r * 0.35); ctx.closePath(); break;
    default: poly(ctx, 6, r);
  }
}
function poly2(ctx, n, r, rot) {
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
}

// ---------------- Sprite cache ----------------
// Sprites are rendered once at the current on-screen scale (RS) so they stay crisp,
// then drawn with drawImage. img.s records the scale they were baked at.
const cache = new Map();
let RS = 1;
// Global graphics switches, set from the quality system in main.js.
export const GFX = { bloom: true, vignette: true };
export function setRenderScale(z) {
  const s = Math.min(3, Math.max(1, Math.round(z * 4) / 4));
  if (s !== RS) { RS = s; cache.clear(); }
}
export const renderScale = () => RS;
export function clearSprites() { cache.clear(); }
export const spriteCacheSize = () => cache.size; // debug
// Bake sprites at a specific scale (used for UI images). Cache keys include RS, so this is safe.
export function withScale(sc, fn) { const o = RS; RS = sc; try { return fn(); } finally { RS = o; } }
export function makeSprite(worldSize, scale = RS) {
  const c = document.createElement('canvas');
  const px = Math.max(2, Math.ceil(worldSize * scale));
  c.width = c.height = px;
  c.half = px / 2; c.s = scale;
  const g = c.getContext('2d');
  g.translate(px / 2, px / 2);
  g.scale(scale, scale);
  g.lineJoin = 'round'; g.lineCap = 'round';
  return [c, g];
}
export function cached(key, fn) {
  const k = key + '|' + RS;
  let c = cache.get(k);
  if (!c) { c = fn(); cache.set(k, c); }
  return c;
}
// Radial glow fields (fire pools, wells, auras) baked once into a small image and stretched,
// instead of building a fresh gradient and filling a big circle every frame.
const gradCache = new Map();
export function radialImg(stops, inner = 0) {
  const key = inner + '|' + stops.map((s) => s[0] + ':' + s[1]).join(',');
  let c = gradCache.get(key);
  if (!c) {
    const S = 256; c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), grd = g.createRadialGradient(S / 2, S / 2, inner * S / 2, S / 2, S / 2, S / 2);
    for (const [p, col] of stops) grd.addColorStop(p, col);
    g.fillStyle = grd; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, TAU); g.fill();
    if (gradCache.size > 80) gradCache.delete(gradCache.keys().next().value);
    gradCache.set(key, c);
  }
  return c;
}
// draw a baked field centred on (x, y) with radius r (in the current transform)
export function drawRadial(ctx, img, x, y, r) { if (r > 0.5) ctx.drawImage(img, x - r, y - r, r * 2, r * 2); }
export const shade = (hex, t) => mixHex(hex, t > 0 ? '#ffffff' : '#000000', Math.abs(t));

// Shaded "hull" rendering used by every vector shape: soft halo, lit body,
// coloured rim, inner bevel and a specular edge. pathFn(g) traces the outline.
export function paintHull(g, pathFn, color, r, { lw = 2.5, blur = 14, fill = 0.18, core = true, bevel = 0.62, body = true } = {}) {
  // halo
  if (blur > 0) {
    pathFn(g);
    g.save();
    g.shadowColor = color; g.shadowBlur = blur * RS * 0.8;
    g.strokeStyle = rgba(color, 0.55); g.lineWidth = lw * 1.4;
    g.stroke();
    g.restore();
  }
  // body
  if (fill > 0 && body) {
    pathFn(g);
    const grd = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.3);
    const a = Math.min(1, 0.55 + fill * 1.6);
    grd.addColorStop(0, rgba(shade(color, 0.15), a * Math.min(1, fill * 3.2)));
    grd.addColorStop(0.45, rgba(shade(color, -0.45), a));
    grd.addColorStop(1, rgba(shade(color, -0.8), a));
    g.fillStyle = grd;
    g.fill('evenodd');
  }
  // inner bevel
  if (bevel > 0 && fill > 0) {
    g.save();
    g.scale(bevel, bevel);
    pathFn(g);
    g.strokeStyle = rgba(color, 0.4); g.lineWidth = Math.max(1, lw * 0.55) / bevel;
    g.stroke();
    g.restore();
  }
  // rim
  pathFn(g);
  g.strokeStyle = color; g.lineWidth = lw;
  g.stroke();
  // specular edge, lit from the upper left
  if (core) {
    const sg = g.createLinearGradient(-r, -r, r * 0.6, r * 0.6);
    sg.addColorStop(0, 'rgba(255,255,255,0.95)');
    sg.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = sg; g.lineWidth = Math.max(0.8, lw * 0.42);
    g.stroke();
  }
}

export function glowSprite(shape, color, r, opts = {}) {
  r = Math.max(2, Math.round(r));
  const { lw = 2.5, blur = 14, fill = 0.18, core = true } = opts;
  return cached(`g|${shape}|${color}|${r}|${lw}|${blur}|${fill}|${core}`, () => {
    const [c, g] = makeSprite((r * 1.5 + blur + lw + 4) * 2);
    paintHull(g, (gg) => tracePath(gg, shape, r), color, r, { lw, blur, fill, core });
    return c;
  });
}
// Short glowing line fragment used for debris.
export function shardSprite(color, len) {
  len = Math.max(3, Math.round(len));
  return cached(`sh|${color}|${len}`, () => {
    const [c, g] = makeSprite(len * 2 + 10, Math.min(RS, 2));
    g.save(); g.shadowColor = color; g.shadowBlur = 5 * Math.min(RS, 2);
    g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, len * 0.12); g.strokeStyle = color; g.lineWidth = 2.2; g.stroke();
    g.restore();
    g.beginPath(); g.moveTo(-len / 3, 0); g.lineTo(len / 3, len * 0.08); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 0.8; g.stroke();
    return c;
  });
}
// Soft round glow (for bullets/particles)
export function dotSprite(color, r) {
  r = Math.max(1, Math.round(r));
  return cached(`dot|${color}|${r}`, () => {
    const [c, g] = makeSprite(r * 6, Math.min(RS, 2));
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r * 3);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.16, rgba(color, 1));
    grd.addColorStop(0.4, rgba(color, 0.35));
    grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd;
    g.fillRect(-r * 3, -r * 3, r * 6, r * 6);
    return c;
  });
}

// ---------------- View / camera transform helper ----------------
export class View {
  constructor(ctx) { this.ctx = ctx; this.z = 1; this.ox = 0; this.oy = 0; this.x0 = 0; this.y0 = 0; this.x1 = 0; this.y1 = 0; }
  set(camX, camY, zoom, w, h, shakeX = 0, shakeY = 0) {
    this.z = zoom;
    this.ox = w / 2 - camX * zoom + shakeX;
    this.oy = h / 2 - camY * zoom + shakeY;
    this.x0 = camX - w / 2 / zoom - 60; this.x1 = camX + w / 2 / zoom + 60;
    this.y0 = camY - h / 2 / zoom - 60; this.y1 = camY + h / 2 / zoom + 60;
  }
  apply() { this.ctx.setTransform(this.z, 0, 0, this.z, this.ox, this.oy); }
  visible(x, y, r) { return x + r > this.x0 && x - r < this.x1 && y + r > this.y0 && y - r < this.y1; }
  sprite(img, x, y, ang = 0, scale = 1) {
    const z = this.z * scale / (img.s || 1), c = Math.cos(ang) * z, s = Math.sin(ang) * z;
    this.ctx.setTransform(c, s, -s, c, this.ox + x * this.z, this.oy + y * this.z);
    this.ctx.drawImage(img, -img.half, -img.half);
  }
  // stretched sprite along angle
  stretch(img, x, y, ang, sx, sy) {
    const z = this.z / (img.s || 1), c = Math.cos(ang) * z, s = Math.sin(ang) * z;
    this.ctx.setTransform(c * sx, s * sx, -s * sy, c * sy, this.ox + x * this.z, this.oy + y * this.z);
    this.ctx.drawImage(img, -img.half, -img.half);
  }
  toScreen(x, y) { return [this.ox + x * this.z, this.oy + y * this.z]; }
  toWorld(sx, sy) { return [(sx - this.ox) / this.z, (sy - this.oy) / this.z]; }
}

// ---------------- Particles ----------------
const MAXP = 1500;
export class Particles {
  constructor() {
    this.list = [];
    this.quality = 1;
  }
  clear() { this.list.length = 0; }
  add(x, y, vx, vy, life, size, color, type = 0, drag = 0.9) {
    if (this.list.length >= MAXP * this.quality) return;
    this.list.push({ x, y, vx, vy, life, max: life, size, color, type, drag });
  }
  burst(x, y, color, n = 12, speed = 300, life = 0.5, size = 3) {
    n = Math.ceil(n * this.quality);
    for (let i = 0; i < n; i++) {
      const a = NR() * TAU, s = speed * (0.25 + NR() * 0.9);
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.5 + NR() * 0.7), size * (0.6 + NR() * 0.7), color, 1, 0.92);
    }
  }
  // Spinning hull fragments that tumble outward and fade.
  debris(x, y, color, n = 5, speed = 260, size = 9) {
    n = Math.ceil(n * this.quality);
    for (let i = 0; i < n; i++) {
      const a = NR() * TAU, s = speed * (0.4 + NR() * 0.8);
      this.list.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + NR() * 0.4, max: 0.9, size: size * (0.5 + NR() * 0.8), color, type: 3, drag: 0.93, rot: NR() * TAU, vr: (NR() - 0.5) * 18 });
    }
  }
  ring(x, y, color, radius, life = 0.4, width = 4) {
    this.list.push({ x, y, vx: 0, vy: 0, life, max: life, size: radius, color, type: 2, drag: width });
  }
  update(dt) {
    const L = this.list;
    let j = 0;
    const f60 = dt * 60;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.type !== 2) {
        const d = Math.pow(p.drag, f60);
        p.vx *= d; p.vy *= d;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.type === 3) p.rot += p.vr * dt;
      }
      L[j++] = p;
    }
    L.length = j;
  }
  draw(view) {
    const ctx = view.ctx;
    for (const p of this.list) {
      if (!view.visible(p.x, p.y, p.type === 2 ? p.size * 1.6 : 30)) continue;
      const t = p.life / p.max;
      if (p.type === 2) {
        // expanding ring
        const k = 1 - t;
        view.apply();
        ctx.globalAlpha = t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.drag * t + 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.2 + k * 0.8 + k * 0.4), 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.globalAlpha = Math.min(1, t * 1.6);
      if (p.type === 3) { view.sprite(shardSprite(p.color, p.size), p.x, p.y, p.rot); continue; }
      const img = dotSprite(p.color, p.size);
      if (p.type === 1) {
        const sp = Math.hypot(p.vx, p.vy);
        const st = clamp(sp / 140, 1, 5);
        view.stretch(img, p.x, p.y, Math.atan2(p.vy, p.vx), st * 0.5, 0.5);
      } else {
        view.sprite(img, p.x, p.y, 0, 0.5 + t * 0.5);
      }
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------- Floating text ----------------
export class Texts {
  constructor() { this.list = []; }
  clear() { this.list.length = 0; }
  add(x, y, text, color = '#fff', size = 16, life = 0.7, vy = -60) {
    if (this.list.length > 110) this.list.shift();
    this.list.push({ x: x + (NR() - 0.5) * 14, y, text, color, size, life, max: life, vy });
  }
  update(dt) {
    let j = 0;
    for (const t of this.list) {
      t.life -= dt;
      if (t.life <= 0) continue;
      t.y += t.vy * dt; t.vy *= Math.pow(0.9, dt * 60);
      this.list[j++] = t;
    }
    this.list.length = j;
  }
  draw(view) {
    const ctx = view.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // each label is rendered once into a small image and reused while it floats (drawing outlined
    // text every frame for dozens of damage numbers is one of the most expensive things a canvas does)
    const cap = this.cap || 999;
    let shown = 0;
    for (let i = this.list.length - 1; i >= 0 && shown < cap; i--) {
      const t = this.list[i];
      if (!view.visible(t.x, t.y, 40)) continue;
      shown++;
      const [sx, sy] = view.toScreen(t.x, t.y);
      const k = t.life / t.max;
      const pop = k > 0.8 ? 1 + (k - 0.8) * 2.5 : 1;
      const img = textImg(t.text, t.color, t.size);
      const sc = pop * view.z / TEXT_RES;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.drawImage(img, sx - img.width * sc / 2, sy - img.height * sc / 2, img.width * sc, img.height * sc);
    }
    ctx.globalAlpha = 1;
  }
}
const TEXT_RES = 2, textCache = new Map();
function textImg(text, color, size) {
  const key = text + '|' + color + '|' + size;
  let c = textCache.get(key);
  if (c) { textCache.delete(key); textCache.set(key, c); return c; } // keep recently used ones
  const px = Math.round(size * TEXT_RES), font = `700 ${px}px "Chakra Petch", sans-serif`;
  const m = (textImg.g || (textImg.g = document.createElement('canvas').getContext('2d')));
  m.font = font;
  const w = Math.ceil(m.measureText(text).width) + 8 * TEXT_RES, h = Math.ceil(px * 1.3) + 4 * TEXT_RES;
  c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 3 * TEXT_RES; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.strokeText(text, w / 2, h / 2);
  g.fillStyle = color; g.fillText(text, w / 2, h / 2);
  textCache.set(key, c);
  if (textCache.size > 400) textCache.delete(textCache.keys().next().value);
  return c;
}

// ---------------- Warping spring grid (Geometry-Wars style) ----------------
export class WarpGrid {
  constructor(w, h, spacing = 64) {
    this.sp = spacing;
    this.cols = Math.ceil(w / spacing) + 1;
    this.rows = Math.ceil(h / spacing) + 1;
    this.w = w; this.h = h;
    const n = this.cols * this.rows;
    this.px = new Float32Array(n); this.py = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n);
    this.rx = new Float32Array(n); this.ry = new Float32Array(n);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const i = r * this.cols + c;
      this.px[i] = this.rx[i] = Math.min(c * spacing, w);
      this.py[i] = this.ry[i] = Math.min(r * spacing, h);
    }
    this.energy = 0;
  }
  // Positive force pushes outward, negative pulls in.
  impulse(x, y, force, radius) {
    const sp = this.sp;
    const c0 = Math.max(0, Math.floor((x - radius) / sp)), c1 = Math.min(this.cols - 1, Math.ceil((x + radius) / sp));
    const r0 = Math.max(0, Math.floor((y - radius) / sp)), r1 = Math.min(this.rows - 1, Math.ceil((y + radius) / sp));
    const R2 = radius * radius;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      if (r === 0 || c === 0 || r === this.rows - 1 || c === this.cols - 1) continue;
      const i = r * this.cols + c;
      const dx = this.px[i] - x, dy = this.py[i] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > R2 || d2 < 1) continue;
      const d = Math.sqrt(d2);
      const f = force * (1 - d / radius);
      this.vx[i] += (dx / d) * f; this.vy[i] += (dy / d) * f;
    }
    this.energy = 1;
  }
  update(dt) {
    if (this.energy <= 0.0005) return;
    const { cols, rows, px, py, vx, vy, rx, ry } = this;
    const k = 38, kn = 22, damp = Math.pow(0.0009, dt);
    let e = 0;
    for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
      const i = r * cols + c;
      const ox = px[i] - rx[i], oy = py[i] - ry[i];
      // neighbor smoothing: pull toward average neighbor displacement
      const nx = (px[i - 1] - rx[i - 1] + px[i + 1] - rx[i + 1] + px[i - cols] - rx[i - cols] + px[i + cols] - rx[i + cols]) * 0.25;
      const ny = (py[i - 1] - ry[i - 1] + py[i + 1] - ry[i + 1] + py[i - cols] - ry[i - cols] + py[i + cols] - ry[i + cols]) * 0.25;
      vx[i] += (-ox * k + (nx - ox) * kn) * dt;
      vy[i] += (-oy * k + (ny - oy) * kn) * dt;
      vx[i] *= damp; vy[i] *= damp;
      // clamp
      const lim = 900;
      if (vx[i] > lim) vx[i] = lim; else if (vx[i] < -lim) vx[i] = -lim;
      if (vy[i] > lim) vy[i] = lim; else if (vy[i] < -lim) vy[i] = -lim;
      px[i] += vx[i] * dt; py[i] += vy[i] * dt;
      e += Math.abs(ox) + Math.abs(oy) + Math.abs(vx[i]) * 0.01;
    }
    this.energy = e / (cols * rows);
  }
  draw(view, color, color2, pulse = 0) {
    const ctx = view.ctx;
    view.apply();
    const { cols, rows, px, py, sp } = this;
    const c0 = Math.max(0, Math.floor(view.x0 / sp) - 1), c1 = Math.min(cols - 1, Math.ceil(view.x1 / sp) + 1);
    const r0 = Math.max(0, Math.floor(view.y0 / sp) - 1), r1 = Math.min(rows - 1, Math.ceil(view.y1 / sp) + 1);
    ctx.lineWidth = 1.2 / Math.max(0.6, view.z);
    // minor lines
    ctx.strokeStyle = rgba(color, 0.13 + pulse * 0.15);
    ctx.beginPath();
    for (let r = r0; r <= r1; r++) {
      if (r % 4 === 0) continue;
      let i = r * cols + c0;
      ctx.moveTo(px[i], py[i]);
      for (let c = c0 + 1; c <= c1; c++) { i = r * cols + c; ctx.lineTo(px[i], py[i]); }
    }
    for (let c = c0; c <= c1; c++) {
      if (c % 4 === 0) continue;
      let i = r0 * cols + c;
      ctx.moveTo(px[i], py[i]);
      for (let r = r0 + 1; r <= r1; r++) { i = r * cols + c; ctx.lineTo(px[i], py[i]); }
    }
    ctx.stroke();
    // major lines
    ctx.strokeStyle = rgba(color, 0.32 + pulse * 0.3);
    ctx.lineWidth = 1.6 / Math.max(0.6, view.z);
    ctx.beginPath();
    for (let r = r0; r <= r1; r++) {
      if (r % 4 !== 0 && r !== rows - 1) continue;
      let i = r * cols + c0;
      ctx.moveTo(px[i], py[i]);
      for (let c = c0 + 1; c <= c1; c++) { i = r * cols + c; ctx.lineTo(px[i], py[i]); }
    }
    for (let c = c0; c <= c1; c++) {
      if (c % 4 !== 0 && c !== cols - 1) continue;
      let i = r0 * cols + c;
      ctx.moveTo(px[i], py[i]);
      for (let r = r0 + 1; r <= r1; r++) { i = r * cols + c; ctx.lineTo(px[i], py[i]); }
    }
    ctx.stroke();
    // arena border: a bright rail with corner brackets
    ctx.strokeStyle = rgba(color2, 0.35); ctx.lineWidth = 10;
    ctx.strokeRect(-5, -5, this.w + 10, this.h + 10);
    ctx.strokeStyle = color2; ctx.lineWidth = 2.5;
    ctx.strokeRect(0, 0, this.w, this.h);
    ctx.lineWidth = 6; ctx.beginPath();
    const L = 90;
    for (const [x, y, sx, sy] of [[0, 0, 1, 1], [this.w, 0, -1, 1], [0, this.h, 1, -1], [this.w, this.h, -1, -1]]) {
      ctx.moveTo(x + sx * L, y - sy * 10); ctx.lineTo(x - sx * 10, y - sy * 10); ctx.lineTo(x - sx * 10, y + sy * L);
    }
    ctx.strokeStyle = '#ffffff'; ctx.stroke();
  }
}

// Icon drawing for UI (weapons/passives) — returns cached dataURL
const iconCache = new Map();
export function iconURL(kind, id, color, size = 64) {
  const key = `${kind}|${id}|${color}|${size}`;
  if (iconCache.has(key)) return iconCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  drawIcon(g, kind, id, color, size);
  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}
export function drawIcon(g, kind, id, color, size) {
  g.save();
  g.translate(size / 2, size / 2);
  const s = size / 64;
  g.scale(s, s);
  g.lineWidth = 3.5; g.lineJoin = 'round'; g.lineCap = 'round';
  g.strokeStyle = color; g.fillStyle = color;
  g.shadowColor = color; g.shadowBlur = 10;
  const P = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  switch (id) {
    // weapons
    case 'pulse': for (let i = -1; i <= 1; i++) { P([[-16, i * 12], [14, i * 12]]); g.stroke(); g.beginPath(); g.arc(18, i * 12, 3.5, 0, TAU); g.fill(); } break;
    case 'scatter': for (let i = -2; i <= 2; i++) { const a = i * 0.28; P([[-18, 0], [Math.cos(a) * 22, Math.sin(a) * 22]]); g.stroke(); } break;
    case 'railgun': P([[-22, 0], [22, 0]]); g.lineWidth = 6; g.stroke(); g.lineWidth = 2; P([[-22, -9], [10, -9]]); g.stroke(); P([[-22, 9], [10, 9]]); g.stroke(); break;
    case 'orbit': g.beginPath(); g.arc(0, 0, 17, 0, TAU); g.globalAlpha = 0.4; g.stroke(); g.globalAlpha = 1; for (let i = 0; i < 3; i++) { const a = i * TAU / 3; g.save(); g.translate(Math.cos(a) * 17, Math.sin(a) * 17); g.rotate(a + 1.6); tracePath(g, 'blade', 9); g.fill(); g.restore(); } break;
    case 'drones': for (const [x, y] of [[-12, -10], [12, -10], [0, 12]]) { g.save(); g.translate(x, y); tracePath(g, 'drone', 9); g.stroke(); g.restore(); } break;
    case 'flame': g.beginPath(); g.moveTo(0, 22); g.bezierCurveTo(-20, 8, -10, -6, -2, -22); g.bezierCurveTo(4, -8, 18, -4, 0, 22); g.stroke(); g.beginPath(); g.moveTo(0, 16); g.bezierCurveTo(-8, 8, -4, 0, 0, -6); g.bezierCurveTo(4, 2, 8, 8, 0, 16); g.fill(); break;
    case 'arc': P([[-6, -24], [-14, 2], [0, 2], [-8, 24], [14, -6], [0, -6], [8, -24]]); g.closePath(); g.stroke(); break;
    case 'gravity': g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fill(); for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, 14 + i * 6, i, i + 3.6); g.stroke(); } break;
    case 'prism': P([[0, -20], [-18, 14], [18, 14]]); g.closePath(); g.stroke(); P([[-26, -4], [-6, -4]]); g.stroke(); for (let i = -1; i <= 1; i++) { P([[8, 0], [26, i * 10]]); g.stroke(); } break;
    case 'missiles': for (const y of [-11, 11]) { g.save(); g.translate(2, y); tracePath(g, 'missile', 13); g.stroke(); g.restore(); } break;
    case 'mines': tracePath(g, 'mine', 16); g.stroke(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; P([[Math.cos(a) * 16, Math.sin(a) * 16], [Math.cos(a) * 23, Math.sin(a) * 23]]); g.stroke(); } break;
    case 'shockwave': for (let i = 0; i < 3; i++) { g.globalAlpha = 1 - i * 0.28; g.beginPath(); g.arc(0, 0, 7 + i * 8, 0, TAU); g.stroke(); } break;
    // passives
    case 'power': P([[4, -24], [-12, 4], [0, 4], [-4, 24], [12, -4], [0, -4]]); g.closePath(); g.fill(); break;
    case 'overclock': g.beginPath(); g.arc(0, 0, 18, 0, TAU); g.stroke(); P([[0, 0], [0, -12]]); g.stroke(); P([[0, 0], [10, 6]]); g.stroke(); break;
    case 'thrusters': P([[-18, -10], [8, -10]]); g.stroke(); P([[-22, 0], [16, 0]]); g.stroke(); P([[-18, 10], [8, 10]]); g.stroke(); P([[10, -16], [22, 0], [10, 16]]); g.stroke(); break;
    case 'plating': P([[0, -22], [18, -14], [16, 8], [0, 22], [-16, 8], [-18, -14]]); g.closePath(); g.stroke(); P([[-8, 0], [-2, 7], [10, -7]]); g.stroke(); break;
    case 'magnet': g.beginPath(); g.arc(0, 2, 14, Math.PI, 0, true); g.lineWidth = 8; g.stroke(); g.lineWidth = 3.5; P([[-14, 2], [-14, -16]]); g.stroke(); P([[14, 2], [14, -16]]); g.stroke(); break;
    case 'lens': g.beginPath(); g.arc(0, 0, 16, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, 5, 0, TAU); g.fill(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; P([[Math.cos(a) * 18, Math.sin(a) * 18], [Math.cos(a) * 25, Math.sin(a) * 25]]); g.stroke(); } break;
    case 'amp': for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(-10, 0, 8 + i * 9, -0.8, 0.8); g.stroke(); } g.beginPath(); g.arc(-12, 0, 4, 0, TAU); g.fill(); break;
    case 'capacitor': g.strokeRect(-12, -18, 24, 36); g.fillRect(-6, -24, 12, 6); g.fillRect(-7, 2, 14, 10); g.fillRect(-7, -12, 14, 10); break;
    case 'nanobots': P([[-6, -18], [6, -18], [6, -6], [18, -6], [18, 6], [6, 6], [6, 18], [-6, 18], [-6, 6], [-18, 6], [-18, -6], [-6, -6]]); g.closePath(); g.stroke(); break;
    case 'velocity': for (let i = 0; i < 3; i++) { P([[-16 + i * 12, -14], [-4 + i * 12, 0], [-16 + i * 12, 14]]); g.stroke(); } break;
    case 'splitter': P([[-20, 0], [0, 0]]); g.stroke(); P([[0, 0], [18, -14]]); g.stroke(); P([[0, 0], [20, 0]]); g.stroke(); P([[0, 0], [18, 14]]); g.stroke(); break;
    case 'conductor': g.beginPath(); for (let i = 0; i < 4; i++) { g.moveTo(-18 + i * 12 + 4, -12 + (i % 2) * 24); g.arc(-18 + i * 12, -12 + (i % 2) * 24, 4, 0, TAU); } g.fill(); P([[-18, -12], [-6, 12], [6, -12], [18, 12]]); g.stroke(); break;
    // overdrive modules
    case 'm_armor': for (let i = 0; i < 3; i++) { P([[-18, -10 + i * 10], [0, -18 + i * 10], [18, -10 + i * 10]]); g.stroke(); } break;
    case 'm_leech': g.beginPath(); g.moveTo(0, -22); g.bezierCurveTo(16, -2, 16, 18, 0, 18); g.bezierCurveTo(-16, 18, -16, -2, 0, -22); g.stroke(); P([[-6, 6], [0, 0], [6, 6]]); g.stroke(); break;
    case 'm_glass': P([[0, -22], [16, 0], [0, 22], [-16, 0]]); g.closePath(); g.stroke(); P([[-4, -12], [3, -2], [-3, 4], [4, 14]]); g.stroke(); break;
    case 'm_bulwark': P([[0, -22], [18, -14], [16, 8], [0, 22], [-16, 8], [-18, -14]]); g.closePath(); g.stroke(); P([[0, -12], [0, 12]]); g.stroke(); P([[-9, 0], [9, 0]]); g.stroke(); break;
    // misc
    case 'heal': g.fillRect(-5, -16, 10, 32); g.fillRect(-16, -5, 32, 10); break;
    case 'shards': P([[0, -20], [12, 0], [0, 20], [-12, 0]]); g.closePath(); g.stroke(); break;
    case 'reroll': g.beginPath(); g.arc(0, 0, 15, 0.4, TAU - 0.6); g.stroke(); P([[15, -12], [15, -2], [5, -6]]); g.fill(); break;
    default: tracePath(g, 'hex', 18); g.stroke();
  }
  g.restore();
}
