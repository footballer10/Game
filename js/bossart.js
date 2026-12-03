// Boss artwork. Every boss is a stack of baked layers (hull plates, rings,
// glows) that are drawn with their own rotation, so the designs stay detailed
// while the moving parts still animate. drawBoss() renders a live boss and
// bossPortrait() composes the same layers into a still image for the menus.
import { TAU, rgba, mixHex, angleTo } from './util.js';
import { cached, makeSprite, shade, View } from './fx.js';

// ---------- small helpers ----------
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const bake = (key, size, fn) => cached('BA|' + key, () => { const [c, g] = makeSprite(size); fn(g); return c; });
const metalOf = (c) => mixHex(c, '#1b2232', 0.72);

function poly(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
function ngon(g, n, r, rot = 0) { const p = []; for (let i = 0; i < n; i++) { const a = rot + (i / n) * TAU; p.push([Math.cos(a) * r, Math.sin(a) * r]); } poly(g, p); return p; }
function sector(g, r0, r1, a0, a1) { g.beginPath(); g.arc(0, 0, r1, a0, a1); g.arc(0, 0, r0, a1, a0, true); g.closePath(); }
function mirror(g, half) { const pts = half.concat(half.slice().reverse().filter(([, y]) => y !== 0).map(([x, y]) => [x, -y])); poly(g, pts); }

// Brushed metal body lit from the upper left, tinted towards the boss colour.
function metal(g, path, tint, r, light = 0) {
  path();
  const base = metalOf(tint);
  const grd = g.createLinearGradient(-r, -r, r, r);
  grd.addColorStop(0, shade(base, 0.32 + light));
  grd.addColorStop(0.45, base);
  grd.addColorStop(1, shade(base, -0.7));
  g.fillStyle = grd; g.fill('evenodd');
}
// Neon rim with a soft glow, plus a thin white specular edge on the lit side.
function rim(g, path, color, w, r, blur = 12, spec = true) {
  path();
  g.save(); g.shadowColor = color; g.shadowBlur = blur * 2; g.strokeStyle = rgba(color, 0.7); g.lineWidth = w * 1.5; g.stroke(); g.restore();
  path(); g.strokeStyle = color; g.lineWidth = w; g.stroke();
  if (spec) {
    const sg = g.createLinearGradient(-r, -r, r * 0.5, r * 0.5);
    sg.addColorStop(0, 'rgba(255,255,255,.9)'); sg.addColorStop(0.5, 'rgba(255,255,255,.25)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    path(); g.strokeStyle = sg; g.lineWidth = Math.max(0.8, w * 0.4); g.stroke();
  }
}
function seam(g, path, w = 1.5, a = 0.55) { path(); g.strokeStyle = `rgba(0,0,0,${a})`; g.lineWidth = w; g.stroke(); }
function stroke(g, pts, color, w, a = 1) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = rgba(color, a); g.lineWidth = w; g.stroke(); }
function glow(g, x, y, rad, color, core = 1) {
  const grd = g.createRadialGradient(x, y, 0, x, y, rad);
  grd.addColorStop(0, `rgba(255,255,255,${core})`); grd.addColorStop(0.25, rgba(color, 0.9)); grd.addColorStop(1, rgba(color, 0));
  g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
}
function rivet(g, x, y, s, color) { g.beginPath(); g.arc(x, y, s, 0, TAU); g.fillStyle = 'rgba(0,0,0,.5)'; g.fill(); g.beginPath(); g.arc(x - s * 0.25, y - s * 0.25, s * 0.55, 0, TAU); g.fillStyle = rgba(color, 0.85); g.fill(); }
function light(g, x, y, s, color) { glow(g, x, y, s * 3, color, 0.9); }
function hazard(g, path, w, color) { // diagonal warning stripes clipped to a path
  g.save(); path(); g.clip();
  g.strokeStyle = rgba(color, 0.9); g.lineWidth = w * 0.5;
  for (let x = -w * 8; x < w * 8; x += w) { g.beginPath(); g.moveTo(x, -w * 4); g.lineTo(x + w * 4, w * 4); g.stroke(); }
  g.restore();
}

// White silhouette of a layer, used for the hit flash.
function whiteOf(img) {
  if (img.white) return img.white;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height; c.half = img.half; c.s = img.s;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  img.white = c;
  return c;
}

// ---------- OVERSEER: an armoured eye that tracks you ----------
const ov = {
  ring(r, c) {
    return bake(`ov-ring|${r}|${c}`, r * 3.6, (g) => {
      const n = 8, gap = 0.1;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU + gap, a1 = ((i + 1) / n) * TAU - gap;
        const P = () => sector(g, r * 1.24, r * 1.58, a0, a1);
        metal(g, P, c, r * 1.6, 0.05);
        seam(g, () => sector(g, r * 1.32, r * 1.5, a0 + 0.05, a1 - 0.05), 1.2, 0.5);
        rim(g, P, c, 2.2, r * 1.6, 8);
        const am = (a0 + a1) / 2;
        // emissive slot and rivets
        g.save(); g.rotate(am);
        g.fillStyle = rgba(c, 0.9); g.shadowColor = c; g.shadowBlur = 10;
        g.fillRect(r * 1.36, -r * 0.035, r * 0.14, r * 0.07);
        g.restore();
        for (const s of [-1, 1]) { const aa = am + s * 0.24; rivet(g, Math.cos(aa) * r * 1.41, Math.sin(aa) * r * 1.41, r * 0.035, '#d8f8ff'); }
        // teeth on the outside
        const at = am;
        poly(g, [[Math.cos(at - 0.05) * r * 1.58, Math.sin(at - 0.05) * r * 1.58], [Math.cos(at) * r * 1.68, Math.sin(at) * r * 1.68], [Math.cos(at + 0.05) * r * 1.58, Math.sin(at + 0.05) * r * 1.58]]);
        g.fillStyle = c; g.fill();
      }
    });
  },
  scan(r, c) {
    return bake(`ov-scan|${r}|${c}`, r * 4, (g) => {
      g.strokeStyle = rgba(c, 0.5); g.lineWidth = 1.2;
      g.beginPath(); g.arc(0, 0, r * 1.78, 0, TAU); g.stroke();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU, big = i % 9 === 0;
        stroke(g, [[Math.cos(a) * r * 1.78, Math.sin(a) * r * 1.78], [Math.cos(a) * r * (big ? 1.92 : 1.84), Math.sin(a) * r * (big ? 1.92 : 1.84)]], c, big ? 2.2 : 1, big ? 0.95 : 0.5);
      }
      g.save(); g.shadowColor = c; g.shadowBlur = 12; g.lineWidth = 3.5; g.strokeStyle = c;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, r * 1.72, i * TAU / 3, i * TAU / 3 + 0.7); g.stroke(); }
      g.restore();
    });
  },
  body(r, c) {
    return bake(`ov-body|${r}|${c}`, r * 2.9, (g) => {
      // dark sphere
      g.beginPath(); g.arc(0, 0, r * 1.12, 0, TAU);
      const s = g.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.1, 0, 0, r * 1.15);
      s.addColorStop(0, shade(metalOf(c), 0.35)); s.addColorStop(0.55, metalOf(c)); s.addColorStop(1, '#030409');
      g.fillStyle = s; g.fill();
      rim(g, () => { g.beginPath(); g.arc(0, 0, r * 1.12, 0, TAU); }, c, 2.5, r, 14);
      // aperture petals around the lens
      const n = 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const P = () => { g.beginPath(); g.arc(0, 0, r * 1.02, a + 0.04, a + TAU / n - 0.04); g.lineTo(Math.cos(a + TAU / n * 0.75) * r * 0.74, Math.sin(a + TAU / n * 0.75) * r * 0.74); g.lineTo(Math.cos(a + 0.2) * r * 0.74, Math.sin(a + 0.2) * r * 0.74); g.closePath(); };
        metal(g, P, c, r, 0.1);
        seam(g, P, 1.4, 0.7);
        stroke(g, [[Math.cos(a + 0.3) * r * 0.86, Math.sin(a + 0.3) * r * 0.86], [Math.cos(a + 0.75) * r * 0.96, Math.sin(a + 0.75) * r * 0.96]], c, 1.2, 0.6);
      }
      // the lens
      g.beginPath(); g.arc(0, 0, r * 0.74, 0, TAU);
      const l = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.74);
      l.addColorStop(0, '#02161c'); l.addColorStop(0.75, '#031f29'); l.addColorStop(1, rgba(c, 0.85));
      g.fillStyle = l; g.fill();
      g.save(); g.shadowColor = c; g.shadowBlur = 16; g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * 0.74, 0, TAU); g.stroke(); g.restore();
    });
  },
  iris(r, c) {
    return bake(`ov-iris|${r}|${c}`, r * 1.2, (g) => {
      const R = r * 0.4;
      const ig = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
      ig.addColorStop(0, shade(c, 0.4)); ig.addColorStop(0.5, c); ig.addColorStop(1, shade(c, -0.55));
      g.fillStyle = ig; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      const rr = rng(7);
      for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU + rr() * 0.05; stroke(g, [[Math.cos(a) * R * 0.38, Math.sin(a) * R * 0.38], [Math.cos(a) * R * (0.8 + rr() * 0.18), Math.sin(a) * R * (0.8 + rr() * 0.18)]], i % 3 ? '#ffffff' : shade(c, -0.6), 0.9, i % 3 ? 0.35 : 0.6); }
      g.save(); g.shadowColor = c; g.shadowBlur = 14; g.strokeStyle = shade(c, 0.5); g.lineWidth = 2; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke(); g.restore();
      // slit pupil facing forward (+x is the look direction, slit is across it)
      g.beginPath(); g.ellipse(0, 0, R * 0.16, R * 0.5, 0, 0, TAU); g.fillStyle = '#05000a'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.stroke();
    });
  },
  shine(r) {
    return bake(`ov-shine|${r}`, r * 2, (g) => {
      g.save(); g.translate(-r * 0.28, -r * 0.32); g.rotate(-0.7);
      const s = g.createRadialGradient(0, 0, 0, 0, 0, r * 0.32);
      s.addColorStop(0, 'rgba(255,255,255,.55)'); s.addColorStop(1, 'rgba(255,255,255,0)');
      g.scale(1, 0.5); g.fillStyle = s; g.beginPath(); g.arc(0, 0, r * 0.32, 0, TAU); g.fill();
      g.restore();
    });
  },
  layers(b, t) {
    const r = 72, c = b.color, c2 = b.color2 || '#ff2bd6';
    const look = b.iris || 0;
    const L = [
      { img: ov.scan(r, b.p2 ? c2 : c), a: -t * (b.p2 ? 0.7 : 0.4), add: true },
      { img: ov.ring(r, c), a: t * 0.22, hull: true },
      { img: ov.body(r, c), a: 0, hull: true },
      { img: ov.iris(r, c2), x: Math.cos(look) * r * 0.28, y: Math.sin(look) * r * 0.28, a: look },
      { img: ov.shine(r), a: 0, add: true },
    ];
    return L;
  },
};

// ---------- HYDRA: an armoured serpent ----------
const hy = {
  head(r, c, c2) {
    return bake(`hy-head|${r}|${c}`, r * 4.4, (g) => {
      // horns
      for (const s of [-1, 1]) {
        const H = () => { g.beginPath(); g.moveTo(-r * 0.1, s * r * 0.55); g.quadraticCurveTo(-r * 0.9, s * r * 1.25, -r * 1.75, s * r * 1.15); g.quadraticCurveTo(-r * 1.0, s * r * 0.85, -r * 0.55, s * r * 0.35); g.closePath(); };
        metal(g, H, c2, r, 0.1); rim(g, H, c2, 1.8, r, 6);
      }
      const S = () => mirror(g, [[r * 1.55, 0], [r * 1.25, r * 0.22], [r * 0.6, r * 0.42], [r * 0.15, r * 0.72], [-r * 0.55, r * 0.66], [-r * 0.95, r * 0.36], [-r * 1.05, 0]]);
      metal(g, S, c, r * 1.2, 0.08);
      // jaw split with the glowing mouth
      g.save(); S(); g.clip();
      g.beginPath(); g.moveTo(r * 1.6, 0); g.lineTo(r * 0.55, r * 0.11); g.lineTo(r * 0.2, 0); g.lineTo(r * 0.55, -r * 0.11); g.closePath();
      g.fillStyle = '#ffdd66'; g.shadowColor = c2; g.shadowBlur = 16; g.fill();
      g.restore();
      // scales / plates
      seam(g, () => mirror(g, [[r * 0.75, 0], [r * 0.45, r * 0.3], [-r * 0.3, r * 0.42], [-r * 0.7, r * 0.2], [-r * 0.75, 0]]), 1.6, 0.6);
      stroke(g, [[r * 0.9, 0], [-r * 0.95, 0]], shade(c, 0.4), 2.2, 0.8);
      for (let i = 0; i < 4; i++) { const x = r * (0.4 - i * 0.32); poly(g, [[x, 0], [x - r * 0.18, r * 0.09], [x - r * 0.12, 0], [x - r * 0.18, -r * 0.09]]); g.fillStyle = rgba(c2, 0.9); g.fill(); }
      rim(g, S, c, 2.6, r * 1.2, 12);
      // eyes and nostrils
      for (const s of [-1, 1]) {
        g.save(); g.translate(r * 0.42, s * r * 0.4); g.rotate(s * -0.35);
        g.beginPath(); g.ellipse(0, 0, r * 0.2, r * 0.075, 0, 0, TAU); g.fillStyle = '#fff6a8'; g.shadowColor = '#ffe23d'; g.shadowBlur = 14; g.fill();
        g.beginPath(); g.ellipse(r * 0.03, 0, r * 0.03, r * 0.06, 0, 0, TAU); g.fillStyle = '#300'; g.shadowBlur = 0; g.fill();
        g.restore();
        light(g, r * 1.2, s * r * 0.14, r * 0.035, c2);
      }
    });
  },
  seg(rr, c, c2, tail) {
    return bake(`hy-seg|${rr}|${c}|${tail}`, rr * 4, (g) => {
      const r = rr;
      const S = tail
        ? () => mirror(g, [[r * 0.8, 0], [r * 0.6, r * 0.62], [-r * 0.4, r * 0.5], [-r * 1.9, 0]])
        : () => mirror(g, [[r * 0.95, 0], [r * 0.7, r * 0.75], [-r * 0.15, r * 0.95], [-r * 0.55, r * 0.55], [-r * 0.4, 0]]);
      // side fins
      if (!tail) for (const s of [-1, 1]) {
        const F = () => poly(g, [[r * 0.1, s * r * 0.85], [-r * 0.65, s * r * 1.35], [-r * 0.45, s * r * 0.7]]);
        metal(g, F, c2, r, 0); rim(g, F, c2, 1.4, r, 5, false);
      }
      metal(g, S, c, r, 0.05);
      seam(g, () => mirror(g, [[r * 0.55, 0], [r * 0.35, r * 0.45], [-r * 0.15, r * 0.55], [-r * 0.2, 0]]), 1.2, 0.55);
      // dorsal ridge
      stroke(g, [[r * 0.8, 0], [tail ? -r * 1.6 : -r * 0.35, 0]], c2, 2, 0.9);
      rim(g, S, c, 2, r, 9);
      if (!tail) { rivet(g, r * 0.25, r * 0.5, r * 0.07, c2); rivet(g, r * 0.25, -r * 0.5, r * 0.07, c2); }
    });
  },
  ember(rr, c2) { return bake(`hy-ember|${rr}|${c2}`, rr * 2.6, (g) => glow(g, 0, 0, rr * 1.2, c2, 0.6)); },
  draw(run, b, L) {
    const c = b.color, c2 = b.color2 || '#ffae00';
    const parts = b.parts || [];
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], q = i ? parts[i - 1] : b;
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      const rr = Math.max(8, Math.round(p.r));
      L.push({ img: hy.ember(rr, c2), x: p.x - b.x, y: p.y - b.y, a: 0, add: true, alpha: 0.35 + 0.25 * Math.sin(run.time * 6 - i * 0.6) });
      L.push({ img: hy.seg(rr, i % 2 ? c : mixHex(c, c2, 0.35), c2, i === parts.length - 1), x: p.x - b.x, y: p.y - b.y, a, hull: true });
    }
    L.push({ img: hy.head(42, c, c2), a: b.angle || 0, hull: true });
  },
};

// ---------- CRYSTAL MATRIX: a cut gem with orbiting spires ----------
const cr = {
  gem(r, c) {
    return bake(`cr-gem|${r}|${c}`, r * 3, (g) => {
      const R = r * 1.1, T = r * 0.52;
      const outer = []; const inner = [];
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; outer.push([Math.cos(a) * R, Math.sin(a) * R]); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + TAU / 12; inner.push([Math.cos(a) * T, Math.sin(a) * T]); }
      // glow behind
      g.save(); g.shadowColor = c; g.shadowBlur = 30; poly(g, outer); g.fillStyle = rgba(c, 0.5); g.fill(); g.restore();
      const Lx = -0.6, Ly = -0.8;
      // crown facets: each outer edge to two table corners
      for (let i = 0; i < 6; i++) {
        const o0 = outer[i], o1 = outer[(i + 1) % 6], t0 = inner[i], tPrev = inner[(i + 5) % 6];
        const facets = [[o0, o1, t0], [o0, t0, tPrev]];
        for (const f of facets) {
          const cx = (f[0][0] + f[1][0] + f[2][0]) / 3, cy = (f[0][1] + f[1][1] + f[2][1]) / 3;
          const d = Math.hypot(cx, cy) || 1;
          const lit = (cx / d) * Lx + (cy / d) * Ly; // -1..1
          poly(g, f);
          g.fillStyle = mixHex(lit > 0 ? mixHex(c, '#ffffff', 0.25 + lit * 0.55) : mixHex(c, '#0a2b44', -lit * 0.75 + 0.15), '#000000', 0);
          g.globalAlpha = 0.92; g.fill(); g.globalAlpha = 1;
          g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1; g.stroke();
        }
      }
      // table
      poly(g, inner);
      const tg = g.createLinearGradient(-T, -T, T, T);
      tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.4, mixHex(c, '#ffffff', 0.5)); tg.addColorStop(1, mixHex(c, '#123a5a', 0.4));
      g.fillStyle = tg; g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.stroke();
      // inner refraction lines
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.3; stroke(g, [[Math.cos(a) * T * 0.9, Math.sin(a) * T * 0.9], [Math.cos(a + Math.PI) * T * 0.9, Math.sin(a + Math.PI) * T * 0.9]], '#ffffff', 0.8, 0.35); }
      rim(g, () => poly(g, outer), mixHex(c, '#ffffff', 0.3), 2.4, R, 12);
    });
  },
  spire(r, c) {
    return bake(`cr-spire|${r}|${c}`, r * 2, (g) => {
      // a hexagonal prism pointing along +x, seen from above: two long faces and a ridge
      const L = r * 0.78, W = r * 0.17;
      const top = () => poly(g, [[-L * 0.35, 0], [L * 0.55, 0], [L, 0], [L * 0.55, -W], [-L * 0.3, -W * 0.9]]);
      const bot = () => poly(g, [[-L * 0.35, 0], [L * 0.55, 0], [L, 0], [L * 0.55, W], [-L * 0.3, W * 0.9]]);
      g.save(); g.shadowColor = c; g.shadowBlur = 14;
      top(); g.fillStyle = mixHex(c, '#ffffff', 0.55); g.fill();
      bot(); g.fillStyle = mixHex(c, '#0b2f4c', 0.45); g.fill();
      g.restore();
      stroke(g, [[-L * 0.35, 0], [L, 0]], '#ffffff', 1.2, 0.9);
      poly(g, [[-L * 0.35, 0], [-L * 0.3, -W * 0.9], [L * 0.55, -W], [L, 0], [L * 0.55, W], [-L * 0.3, W * 0.9]]);
      g.strokeStyle = rgba(mixHex(c, '#ffffff', 0.4), 0.9); g.lineWidth = 1.2; g.stroke();
    });
  },
  core(r) { return bake(`cr-core|${r}`, r * 1.4, (g) => { glow(g, 0, 0, r * 0.62, '#bff6ff', 1); }); },
  ghost(r, c) {
    return bake(`cr-ghost|${r}|${c}`, r * 3.4, (g) => {
      g.setLineDash([8, 8]); g.strokeStyle = rgba(c, 0.8); g.lineWidth = 2;
      ngon(g, 6, r * 1.1); g.stroke(); ngon(g, 6, r * 0.52, TAU / 12); g.stroke();
      g.setLineDash([]);
    });
  },
  layers(b, t) {
    const r = 62, c = b.color, a = b.angle || 0;
    if (b.hidden) return [{ img: cr.ghost(r, c), a: a * 0.3, add: true, alpha: 0.35 + Math.sin(t * 8) * 0.2 }];
    const L = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const oa = -a * 0.6 + (i / n) * TAU;
      const d = r * (1.28 + Math.sin(t * 2 + i) * 0.06);
      L.push({ img: cr.spire(r, c), x: Math.cos(oa) * d, y: Math.sin(oa) * d, a: oa, hull: true });
    }
    L.push({ img: cr.gem(r, c), a, hull: true });
    L.push({ img: cr.core(r), a: 0, s: 0.6, add: true, alpha: 0.35 + 0.2 * Math.sin(t * 5) });
    return L;
  },
};

// ---------- SINGULARITY: a black hole with a spinning accretion disc ----------
const sg = {
  disc(r, c1, c2, seed) {
    return bake(`sg-disc|${r}|${c1}|${c2}|${seed}`, r * 5.4, (g) => {
      const R = rng(seed);
      for (let i = 0; i < 140; i++) {
        const rad = r * (0.98 + Math.pow(R(), 1.6) * 1.6);
        const k = (rad / r - 0.98) / 1.6; // 0 inner .. 1 outer
        const a0 = R() * TAU, len = 0.4 + R() * 1.4;
        const col = k < 0.18 ? mixHex('#ffffff', c2, k / 0.18) : mixHex(c2, c1, Math.min(1, (k - 0.18) * 1.6));
        g.beginPath();
        // a spiral arc: radius shrinks slightly along the stroke so it reads as infall
        const steps = 14;
        for (let s = 0; s <= steps; s++) { const aa = a0 + (len * s) / steps, rr = rad * (1 - 0.05 * s / steps); s ? g.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr) : g.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr); }
        g.strokeStyle = rgba(col, (1 - k) * 0.75 + 0.08); g.lineWidth = (1 - k) * 3.5 + 0.6; g.stroke();
      }
    });
  },
  hole(r, c) {
    return bake(`sg-hole|${r}|${c}`, r * 2.6, (g) => {
      const grd = g.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.05);
      grd.addColorStop(0, '#000000'); grd.addColorStop(0.85, '#030006'); grd.addColorStop(1, rgba(c, 0));
      g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r * 1.05, 0, TAU); g.fill();
    });
  },
  photon(r, c) {
    return bake(`sg-photon|${r}|${c}`, r * 2.8, (g) => {
      g.save(); g.shadowColor = c; g.shadowBlur = 18;
      g.strokeStyle = mixHex(c, '#ffffff', 0.6); g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r * 0.98, 0, TAU); g.stroke();
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, r * 0.98, 0, TAU); g.stroke();
    });
  },
  halo(r, c) { return bake(`sg-halo|${r}|${c}`, r * 6, (g) => { const grd = g.createRadialGradient(0, 0, r, 0, 0, r * 3); grd.addColorStop(0, rgba(c, 0.35)); grd.addColorStop(1, rgba(c, 0)); g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r * 3, 0, TAU); g.fill(); }); },
  layers(b, t) {
    const r = 64, c = b.color, c2 = b.color2 || '#ff4bd8', a = b.angle || 0;
    return [
      { img: sg.halo(r, c), a: 0, add: true, alpha: 0.7 + 0.2 * Math.sin(t * 3) },
      { img: sg.disc(r, c, c2, 11), a: a * 1.3, add: true },
      { img: sg.disc(r, c2, '#ffd9fb', 23), a: a * 2.1, s: 0.82, add: true },
      { img: sg.hole(r, c), a: 0, hull: true },
      { img: sg.photon(r, c2), a: 0, add: true, alpha: 0.75 + 0.25 * Math.sin(t * 9) },
    ];
  },
};

// ---------- THE ARCHITECT: a construct building itself ----------
const ar = {
  cube(r, c, c2) {
    return bake(`ar-cube|${r}|${c}`, r * 2.6, (g) => {
      const R = r * 0.78;
      const P = (i) => { const a = -Math.PI / 2 + (i / 6) * TAU; return [Math.cos(a) * R, Math.sin(a) * R]; };
      const top = [[0, 0], P(5), P(0), P(1)], left = [[0, 0], P(1), P(2), P(3)], right = [[0, 0], P(3), P(4), P(5)];
      const faces = [[top, 0.35], [right, -0.15], [left, -0.55]];
      g.save(); g.shadowColor = c; g.shadowBlur = 24; ngon(g, 6, R, -Math.PI / 2); g.fillStyle = rgba(c, 0.4); g.fill(); g.restore();
      for (const [f, l] of faces) {
        poly(g, f); g.fillStyle = shade(metalOf(c), l); g.fill();
        // circuit glyphs on each face
        g.save(); poly(g, f); g.clip();
        const [cx, cy] = [(f[1][0] + f[2][0] + f[3][0]) / 3 * 0.9, (f[1][1] + f[2][1] + f[3][1]) / 3 * 0.9];
        g.strokeStyle = rgba(c2, 0.75); g.lineWidth = 1.4;
        g.beginPath(); g.arc(cx, cy, R * 0.16, 0, TAU); g.stroke();
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx * 0.4, cy * 0.4); g.stroke();
        g.restore();
      }
      for (const f of [top, left, right]) { poly(g, f); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5; g.stroke(); }
      rim(g, () => ngon(g, 6, R, -Math.PI / 2), c, 2.6, R, 12);
      stroke(g, [[0, 0], P(1)], '#ffffff', 1.3, 0.8); stroke(g, [[0, 0], P(3)], '#ffffff', 1.3, 0.5); stroke(g, [[0, 0], P(5)], '#ffffff', 1.3, 0.8);
      glow(g, 0, 0, R * 0.22, c, 1);
    });
  },
  frame(r, c, c2) {
    return bake(`ar-frame|${r}|${c}`, r * 3.4, (g) => {
      const D = r * 1.22, w = r * 0.12;
      for (let i = 0; i < 4; i++) {
        g.save(); g.rotate(i * Math.PI / 2);
        // rail beam
        const B = () => poly(g, [[D, -D + w * 1.4], [D + w, -D + w * 1.4], [D + w, D - w * 1.4], [D, D - w * 1.4]]);
        metal(g, B, c, r, 0); rim(g, B, c, 1.6, r, 6, false);
        for (let k = -3; k <= 3; k++) stroke(g, [[D, k * D * 0.22], [D + w, k * D * 0.22 + w * 0.6]], c, 1, 0.45);
        // corner block
        const C = () => poly(g, [[D - w * 0.6, -D - w * 0.6], [D + w * 1.6, -D - w * 0.6], [D + w * 1.6, -D + w * 1.6], [D - w * 0.6, -D + w * 1.6]]);
        metal(g, C, c2, r, 0.15); rim(g, C, c2, 2, r, 10);
        light(g, D + w * 0.5, -D + w * 0.5, w * 0.25, c2);
        // strut to the core
        stroke(g, [[D * 0.62, 0], [D, 0]], c, 3, 0.35); stroke(g, [[D * 0.62, 0], [D, 0]], '#ffffff', 1, 0.5);
        g.restore();
      }
    });
  },
  circuit(r, c) {
    return bake(`ar-circ|${r}|${c}`, r * 4, (g) => {
      const R = r * 1.68;
      g.strokeStyle = rgba(c, 0.5); g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
      const rr = rng(5);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU, out = rr() < 0.5 ? 1 : -1, lr = R + out * r * (0.08 + rr() * 0.1);
        stroke(g, [[Math.cos(a) * R, Math.sin(a) * R], [Math.cos(a) * lr, Math.sin(a) * lr], [Math.cos(a + 0.08) * lr, Math.sin(a + 0.08) * lr]], c, 1.4, 0.7);
        g.beginPath(); g.arc(Math.cos(a + 0.08) * lr, Math.sin(a + 0.08) * lr, 2.4, 0, TAU); g.fillStyle = i % 4 ? rgba(c, 0.9) : '#ffffff'; g.fill();
      }
    });
  },
  lattice(r, c) {
    return bake(`ar-lat|${r}|${c}`, r * 4.2, (g) => {
      g.save(); g.shadowColor = c; g.shadowBlur = 10; g.strokeStyle = rgba(c, 0.85); g.lineWidth = 2;
      const p1 = ngon(g, 6, r * 1.9); g.stroke();
      const p2 = ngon(g, 6, r * 1.9, TAU / 12); g.stroke();
      g.restore();
      for (const [x, y] of p1.concat(p2)) light(g, x, y, 2.5, c);
    });
  },
  crown(r) {
    return bake(`ar-crown|${r}`, r * 4.8, (g) => {
      for (let i = 0; i < 8; i++) {
        g.save(); g.rotate(i * TAU / 8);
        const S = () => poly(g, [[r * 1.75, -r * 0.14], [r * 2.25, 0], [r * 1.75, r * 0.14], [r * 1.85, 0]]);
        metal(g, S, '#ff2b55', r, 0.1); rim(g, S, '#ff2b55', 2, r, 10);
        g.restore();
      }
    });
  },
  layers(b, t) {
    const r = 74, c = b.color, c2 = b.color2 || '#ffd23b', a = b.angle || 0;
    const L = [];
    if (b.p3) L.push({ img: ar.crown(r), a: a * 0.4, hull: true });
    if (b.p2) L.push({ img: ar.lattice(r, c2), a: -a * 0.6, add: true, alpha: 0.8 });
    L.push({ img: ar.circuit(r, c), a: -a * 0.35, add: true });
    L.push({ img: ar.frame(r, c, c2), a, hull: true });
    L.push({ img: ar.cube(r, c, c2), a: Math.sin(t * 0.8) * 0.15, hull: true });
    return L;
  },
};

// ---------- OMEGA: the core ----------
const PAL = ['#ff2bd6', '#00f0ff', '#ffe23d', '#3dff9e'];
const om = {
  crown(r, c) {
    return bake(`om-crown|${r}|${c}`, r * 4.2, (g) => {
      for (let i = 0; i < 8; i++) {
        g.save(); g.rotate(i * TAU / 8);
        const B = () => { g.beginPath(); g.moveTo(r * 1.22, -r * 0.2); g.quadraticCurveTo(r * 1.6, -r * 0.24, r * 1.98, 0.02 * r); g.quadraticCurveTo(r * 1.55, r * 0.08, r * 1.22, r * 0.16); g.closePath(); };
        metal(g, B, c, r * 1.6, 0.1); seam(g, () => { g.beginPath(); g.moveTo(r * 1.3, -r * 0.04); g.lineTo(r * 1.8, 0); }, 1.2, 0.6);
        rim(g, B, c, 2, r * 1.6, 10);
        g.restore();
      }
    });
  },
  ring(r, c, c2) {
    return bake(`om-ring|${r}|${c}|${c2}`, r * 2.9, (g) => {
      const T = () => { g.beginPath(); g.arc(0, 0, r * 1.3, 0, TAU); g.moveTo(r * 0.98, 0); g.arc(0, 0, r * 0.98, 0, TAU, true); };
      metal(g, T, c, r * 1.3, 0.05);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        g.save(); g.rotate(a);
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(r * 1.04, -r * 0.06, r * 0.2, r * 0.12);
        g.shadowColor = c2; g.shadowBlur = 12; g.fillStyle = c2; g.fillRect(r * 1.07, -r * 0.03, r * 0.14, r * 0.06);
        g.restore();
        stroke(g, [[Math.cos(a + TAU / 24) * r * 0.99, Math.sin(a + TAU / 24) * r * 0.99], [Math.cos(a + TAU / 24) * r * 1.29, Math.sin(a + TAU / 24) * r * 1.29]], '#000000', 1.5, 0.6);
      }
      rim(g, () => { g.beginPath(); g.arc(0, 0, r * 1.3, 0, TAU); }, c, 2.4, r * 1.3, 12);
      rim(g, () => { g.beginPath(); g.arc(0, 0, r * 0.98, 0, TAU); }, c, 1.6, r, 6, false);
    });
  },
  core(r, c) {
    return bake(`om-core|${r}|${c}`, r * 2.2, (g) => {
      const R = r * 0.9;
      const grd = g.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.05, 0, 0, R);
      grd.addColorStop(0, mixHex(c, '#ffffff', 0.7)); grd.addColorStop(0.35, c); grd.addColorStop(0.8, shade(c, -0.6)); grd.addColorStop(1, shade(c, -0.85));
      g.fillStyle = grd; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      // plasma filaments
      const rr = rng(3);
      g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
      for (let i = 0; i < 18; i++) {
        const a = rr() * TAU, d = R * (0.2 + rr() * 0.6);
        g.beginPath(); g.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        g.quadraticCurveTo(Math.cos(a + 0.8) * d * 1.3, Math.sin(a + 0.8) * d * 1.3, Math.cos(a + 1.4) * d * 0.7, Math.sin(a + 1.4) * d * 0.7);
        g.strokeStyle = rgba('#ffffff', 0.18 + rr() * 0.2); g.lineWidth = 1 + rr() * 1.5; g.stroke();
      }
      g.restore();
      rim(g, () => { g.beginPath(); g.arc(0, 0, R, 0, TAU); }, mixHex(c, '#ffffff', 0.3), 2.2, R, 16);
    });
  },
  pupil(r) {
    return bake(`om-pupil|${r}`, r * 1.3, (g) => {
      g.save(); g.shadowColor = '#ffffff'; g.shadowBlur = 16;
      poly(g, [[r * 0.4, 0], [0, r * 0.16], [-r * 0.4, 0], [0, -r * 0.16]]); g.fillStyle = '#ffffff'; g.fill();
      g.restore();
      poly(g, [[r * 0.2, 0], [0, r * 0.07], [-r * 0.2, 0], [0, -r * 0.07]]); g.fillStyle = '#1a0016'; g.fill();
    });
  },
  sat(r, c) {
    return bake(`om-sat|${r}|${c}`, r * 0.8, (g) => {
      const S = () => poly(g, [[r * 0.24, 0], [0, r * 0.1], [-r * 0.16, 0], [0, -r * 0.1]]);
      metal(g, S, c, r * 0.2, 0.2); rim(g, S, c, 1.6, r * 0.2, 8);
      light(g, 0, 0, r * 0.025, c);
    });
  },
  halo(r, c) { return bake(`om-halo|${r}|${c}`, r * 5.2, (g) => { const grd = g.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 2.5); grd.addColorStop(0, rgba(c, 0.4)); grd.addColorStop(1, rgba(c, 0)); g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r * 2.5, 0, TAU); g.fill(); }); },
  layers(b, t) {
    const r = 70, a = b.angle || 0;
    const ph = b.p4 ? 3 : b.p3 ? 2 : b.p2 ? 1 : 0;
    const c1 = PAL[ph], c2 = PAL[(ph + 1) % 4];
    const L = [{ img: om.halo(r, c1), a: 0, add: true, alpha: (b.p4 ? 0.9 : 0.5) + 0.2 * Math.sin(t * (b.p4 ? 8 : 3)) }];
    L.push({ img: om.crown(r, c1), a: a * 0.5, hull: true });
    L.push({ img: om.ring(r, '#ff2bd6', c2), a: -a * 0.8, hull: true });
    L.push({ img: om.core(r, b.color), a: 0, hull: true });
    L.push({ img: om.pupil(r), a: a * 2, add: true });
    const n = 4 + ph * 2;
    for (let i = 0; i < n; i++) {
      const oa = a * 1.5 + (i / n) * TAU;
      L.push({ img: om.sat(r, PAL[i % 4]), x: Math.cos(oa) * r * 1.95, y: Math.sin(oa) * r * 1.95, a: oa, hull: true });
    }
    return L;
  },
};

// ---------- Mini-bosses ----------
const jg = {
  hull(r, c, c2) {
    return bake(`jg|${r}|${c}`, r * 3.6, (g) => {
      // treads
      for (const s of [-1, 1]) {
        const T = () => poly(g, [[r * 0.95, s * r * 0.62], [-r * 1.0, s * r * 0.62], [-r * 1.0, s * r * 1.02], [r * 0.95, s * r * 1.02]]);
        T(); g.fillStyle = '#0c0d12'; g.fill();
        g.save(); T(); g.clip();
        for (let x = -r; x < r; x += r * 0.16) { g.fillStyle = '#2a2c35'; g.fillRect(x, s > 0 ? r * 0.64 : -r * 1.0, r * 0.09, r * 0.36); }
        g.restore();
        T(); g.strokeStyle = rgba(c, 0.6); g.lineWidth = 1.5; g.stroke();
      }
      const H = () => poly(g, [[r * 0.85, -r * 0.55], [r * 0.85, r * 0.55], [-r * 0.6, r * 0.7], [-r * 0.95, r * 0.4], [-r * 0.95, -r * 0.4], [-r * 0.6, -r * 0.7]]);
      metal(g, H, c, r, 0.1);
      seam(g, () => poly(g, [[r * 0.45, -r * 0.35], [r * 0.45, r * 0.35], [-r * 0.5, r * 0.42], [-r * 0.5, -r * 0.42]]), 1.5, 0.6);
      // exhaust vents
      for (const s of [-1, 1]) { g.fillStyle = '#000'; g.fillRect(-r * 0.93, s * r * 0.22 - r * 0.07, r * 0.18, r * 0.14); light(g, -r * 0.85, s * r * 0.22, r * 0.03, '#ff5a1f'); }
      rim(g, H, c, 2.6, r, 10);
      // ram plow with hazard stripes
      const R = () => poly(g, [[r * 0.8, -r * 0.95], [r * 1.25, -r * 0.6], [r * 1.42, 0], [r * 1.25, r * 0.6], [r * 0.8, r * 0.95], [r * 0.95, 0]]);
      metal(g, R, c2, r, 0.25);
      hazard(g, R, r * 0.22, '#111111');
      rim(g, R, c2, 2.6, r, 12);
      // cabin
      g.beginPath(); g.arc(-r * 0.05, 0, r * 0.26, 0, TAU); g.fillStyle = '#06070c'; g.fill();
      rim(g, () => { g.beginPath(); g.arc(-r * 0.05, 0, r * 0.26, 0, TAU); }, c, 2, r * 0.3, 8);
      glow(g, r * 0.05, 0, r * 0.13, c2, 0.9);
    });
  },
  layers(b) { return [{ img: jg.hull(46, b.color, b.color2 || '#ffe23d'), a: b.face || 0, hull: true }]; },
};
const ca = {
  hull(r, c) {
    return bake(`ca|${r}|${c}`, r * 3.4, (g) => {
      // side pontoons
      for (const s of [-1, 1]) {
        const P = () => mirror(g, [[r * 1.1, 0], [r * 0.95, r * 0.2], [-r * 1.05, r * 0.2], [-r * 1.2, 0]]);
        g.save(); g.translate(0, s * r * 0.82);
        metal(g, P, c, r, 0); rim(g, P, c, 1.8, r, 6);
        light(g, r * 1.0, 0, r * 0.03, '#ffffff');
        for (let k = 0; k < 4; k++) light(g, -r * 0.9 + k * r * 0.5, 0, r * 0.02, c);
        g.restore();
      }
      const H = () => mirror(g, [[r * 1.45, 0], [r * 1.0, r * 0.42], [-r * 1.1, r * 0.62], [-r * 1.4, r * 0.35], [-r * 1.4, 0]]);
      metal(g, H, c, r * 1.3, 0.12);
      // hangar bay
      g.fillStyle = '#05040a'; g.fillRect(-r * 0.6, -r * 0.24, r * 1.25, r * 0.48);
      g.save(); g.shadowColor = c; g.shadowBlur = 10; g.fillStyle = rgba(c, 0.9);
      for (let k = 0; k < 6; k++) { g.fillRect(-r * 0.55 + k * r * 0.2, -r * 0.22, r * 0.08, r * 0.035); g.fillRect(-r * 0.55 + k * r * 0.2, r * 0.185, r * 0.08, r * 0.035); }
      g.restore();
      g.strokeStyle = rgba(c, 0.6); g.lineWidth = 1.2; g.strokeRect(-r * 0.6, -r * 0.24, r * 1.25, r * 0.48);
      // bridge tower
      const T = () => poly(g, [[-r * 0.75, -r * 0.3], [-r * 0.75, r * 0.3], [-r * 1.2, r * 0.22], [-r * 1.2, -r * 0.22]]);
      metal(g, T, c, r, 0.3); rim(g, T, '#ffe23d', 1.6, r, 6, false);
      g.fillStyle = 'rgba(255,240,150,.9)'; g.fillRect(-r * 0.86, -r * 0.18, r * 0.05, r * 0.36);
      rim(g, H, c, 2.4, r * 1.3, 12);
      light(g, r * 1.38, 0, r * 0.04, '#ffffff');
    });
  },
  layers(b) { return [{ img: ca.hull(52, b.color), a: b.face || 0, hull: true }]; },
};
const wv = {
  body(r, c, frame) {
    return bake(`wv|${r}|${c}|${frame}`, r * 4.8, (g) => {
      // legs: 4 per side, two segments each, alternating gait between frames
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
        const base = [r * (0.32 - i * 0.22), s * r * 0.26];
        const swing = ((i + frame) % 2 ? 0.16 : -0.16);
        const a1 = s * (Math.PI / 2 - 0.95 + i * 0.62) + swing;
        const knee = [base[0] + Math.cos(a1) * r * 0.9, base[1] + Math.sin(a1) * r * 0.9];
        const a2 = a1 + s * (i < 2 ? -0.45 : 0.45);
        const foot = [knee[0] + Math.cos(a2) * r * 0.75, knee[1] + Math.sin(a2) * r * 0.75];
        stroke(g, [base, knee, foot], '#05060a', 6);
        stroke(g, [base, knee, foot], shade(metalOf(c), 0.2), 3.6);
        stroke(g, [base, knee, foot], c, 1.2, 0.8);
        rivet(g, knee[0], knee[1], 2.6, c);
        light(g, foot[0], foot[1], 1.5, c);
      }
      // abdomen
      const A = () => { g.beginPath(); g.ellipse(-r * 0.55, 0, r * 0.72, r * 0.55, 0, 0, TAU); };
      metal(g, A, c, r, 0.1);
      g.save(); A(); g.clip();
      g.strokeStyle = rgba(c, 0.9); g.shadowColor = c; g.shadowBlur = 10; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-r * 0.1, 0); g.lineTo(-r * 1.1, 0); g.moveTo(-r * 0.35, -r * 0.3); g.lineTo(-r * 0.55, 0); g.lineTo(-r * 0.35, r * 0.3); g.moveTo(-r * 0.75, -r * 0.35); g.lineTo(-r * 0.95, 0); g.lineTo(-r * 0.75, r * 0.35); g.stroke();
      g.restore();
      rim(g, A, c, 2.2, r, 10);
      // head
      const Hd = () => mirror(g, [[r * 0.72, 0], [r * 0.5, r * 0.3], [r * 0.05, r * 0.38], [-r * 0.12, 0]]);
      metal(g, Hd, c, r * 0.6, 0.2); rim(g, Hd, c, 2, r * 0.6, 8);
      for (const [x, y, s] of [[r * 0.48, r * 0.12, 0.06], [r * 0.48, -r * 0.12, 0.06], [r * 0.34, r * 0.22, 0.04], [r * 0.34, -r * 0.22, 0.04]]) light(g, x, y, r * s, '#ffffff');
    });
  },
  layers(b, t) { return [{ img: wv.body(40, b.color, Math.floor(t * 7) % 2), a: b.face || 0, hull: true }]; },
};
const st = {
  base(r, c) {
    return bake(`st-base|${r}|${c}`, r * 3, (g) => {
      const B = () => ngon(g, 8, r * 1.05, TAU / 16);
      metal(g, B, c, r, 0.05);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + TAU / 16; stroke(g, [[Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65], [Math.cos(a) * r * 1.0, Math.sin(a) * r * 1.0]], '#000000', 1.5, 0.55); rivet(g, Math.cos(a + TAU / 16) * r * 0.86, Math.sin(a + TAU / 16) * r * 0.86, r * 0.05, c); }
      rim(g, B, c, 2.4, r, 12);
    });
  },
  head(r, c) {
    return bake(`st-head|${r}|${c}`, r * 3.4, (g) => {
      for (const s of [-1, 1]) {
        const Bl = () => poly(g, [[r * 0.2, s * r * 0.24 - r * 0.07], [r * 1.35, s * r * 0.24 - r * 0.06], [r * 1.35, s * r * 0.24 + r * 0.06], [r * 0.2, s * r * 0.24 + r * 0.07]]);
        metal(g, Bl, c, r, 0.2); rim(g, Bl, c, 1.4, r, 5, false);
        light(g, r * 1.35, s * r * 0.24, r * 0.04, c);
      }
      const D = () => { g.beginPath(); g.arc(0, 0, r * 0.58, 0, TAU); };
      metal(g, D, c, r * 0.6, 0.3);
      seam(g, () => { g.beginPath(); g.arc(0, 0, r * 0.4, 0, TAU); }, 1.4, 0.55);
      rim(g, D, c, 2.2, r * 0.6, 10);
      glow(g, 0, 0, r * 0.22, c, 1);
    });
  },
};

const ART = {
  overseer: ov, crystal: cr, singularity: sg, architect: ar, omega: om, juggernaut: jg, carrier: ca, weaver: wv,
  hydra: { layers(b, t, run) { const L = []; hy.draw(run, b, L); return L; } },
  sentinels: {
    layers(b, t, run) {
      const L = [];
      const P = run && run.player;
      for (const p of b.parts || []) {
        const aim = P ? angleTo(p.x, p.y, P.x, P.y) : 0;
        L.push({ img: st.base(32, b.color), x: p.x - b.x, y: p.y - b.y, a: -(b.angle || 0) * 2, hull: true });
        L.push({ img: st.head(32, b.color), x: p.x - b.x, y: p.y - b.y, a: aim, hull: true });
      }
      return L;
    },
  },
};

// Smoothly turn a boss towards a target angle (used by the bosses with a front).
function turn(b, target, rate, dt) {
  if (b.face === undefined) { b.face = target; return; }
  let d = target - b.face;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  b.face += d * Math.min(1, rate * dt);
}

export function drawBoss(run, b, view) {
  const A = ART[b.bossId];
  if (!A) return false;
  const t = run.time;
  const dt = Math.min(0.1, Math.max(0, t - (b._lt ?? t))); b._lt = t;
  // facing for bosses that have a nose
  if (b.bossId === 'juggernaut') { const sp = Math.hypot(b.vx || 0, b.vy || 0); turn(b, sp > 160 ? Math.atan2(b.vy, b.vx) : angleTo(b.x, b.y, run.player.x, run.player.y), sp > 160 ? 10 : 3, dt); }
  else if (b.bossId === 'carrier') turn(b, angleTo(b.x, b.y, run.player.x, run.player.y), 1.2, dt);
  else if (b.bossId === 'weaver') turn(b, angleTo(b.x, b.y, run.player.x, run.player.y) + Math.sin(t * 3) * 0.35, 4, dt);
  const ctx = view.ctx;
  const base = ctx.globalAlpha;
  const fl = b.flash > 0 ? Math.min(1, b.flash / 0.08) * 0.75 : 0;
  for (const l of A.layers(b, t, run)) {
    ctx.globalCompositeOperation = l.add ? 'lighter' : 'source-over';
    ctx.globalAlpha = base * (l.alpha ?? 1);
    view.sprite(l.img, b.x + (l.x || 0), b.y + (l.y || 0), l.a || 0, l.s || 1);
    if (fl && l.hull) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = base * fl * 0.6;
      view.sprite(whiteOf(l.img), b.x + (l.x || 0), b.y + (l.y || 0), l.a || 0, l.s || 1);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = base;
  return true;
}

// A still image of a boss for the menus (Codex, banners).
const DEMO = {
  hydra(b) { b.angle = -0.5; b.parts = []; for (let i = 0; i < 9; i++) b.parts.push({ x: -Math.cos(0.5) * (i + 1) * 30 + Math.sin(i * 0.7) * 16, y: Math.sin(0.5) * (i + 1) * 30, r: 30 - i * 1.6 }); },
  sentinels(b) { b.angle = 0.5; b.parts = [{ x: -60, y: -40 }, { x: 60, y: 40 }]; },
  overseer(b) { b.iris = 0.6; },
  juggernaut(b) { b.face = -0.6; }, carrier(b) { b.face = -0.6; }, weaver(b) { b.face = -0.6; },
};
const portraits = new Map();
export function bossPortrait(id, color, color2, px = 160) {
  const key = id + px;
  if (portraits.has(key)) return portraits.get(key);
  const b = { bossId: id, x: 0, y: 0, color, color2, angle: 0.4, flash: 0 };
  if (DEMO[id]) DEMO[id](b);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const view = new View(c.getContext('2d'));
  const span = { hydra: 420, sentinels: 300, overseer: 300, omega: 300, architect: 330, singularity: 300, crystal: 260 }[id] || 220;
  view.set(id === 'hydra' ? -90 : 0, id === 'hydra' ? 40 : 0, px / span, px, px);
  const run = { time: 1.3, player: { x: 300, y: -200 } };
  const A = ART[id];
  for (const l of A.layers(b, run.time, run)) {
    view.ctx.globalCompositeOperation = l.add ? 'lighter' : 'source-over';
    view.ctx.globalAlpha = l.alpha ?? 1;
    view.sprite(l.img, l.x || 0, l.y || 0, l.a || 0, l.s || 1);
  }
  const url = c.toDataURL();
  portraits.set(key, url);
  return url;
}

// Bake a boss's layers ahead of time (during the warning siren) so its entrance does not stutter.
export function prewarmBoss(id, color) {
  const A = ART[id];
  if (!A) return;
  const b = { bossId: id, x: 0, y: 0, color, angle: 0, flash: 0 };
  if (DEMO[id]) DEMO[id](b);
  if (id === 'hydra') b.parts = Array.from({ length: 16 }, (_, i) => ({ x: -i * 20, y: 0, r: 30 - i }));
  const run = { time: 0, player: { x: 1, y: 1 } };
  try {
    for (const p of [null, 'p2', 'p3', 'p4']) { if (p) b[p] = true; A.layers(b, 0, run); }
    if (id === 'weaver') A.layers(b, 1 / 7, run);
  } catch (e) { /* baking is best effort */ }
}
