// Hand-designed sprites for enemies, player ships, pickups and bullets.
// Everything is drawn once into the sprite cache (see fx.js) and reused.
import { TAU, rgba } from './util.js';
import { cached, makeSprite, paintHull, shade, renderScale } from './fx.js';

// ---------- path helpers ----------
// Build a closed path from the top half of an outline (nose first, tail last),
// mirrored across the x axis. Points are in units of r.
function mirrored(g, half, r) {
  g.beginPath();
  g.moveTo(half[0][0] * r, half[0][1] * r);
  for (let i = 1; i < half.length; i++) g.lineTo(half[i][0] * r, half[i][1] * r);
  for (let i = half.length - 1; i >= 0; i--) if (half[i][1] !== 0 || i === half.length - 1) g.lineTo(half[i][0] * r, -half[i][1] * r);
  g.closePath();
}
function polyPath(g, n, r, rot = 0) {
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = rot + (i / n) * TAU; i ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
}
function starPath(g, n, r1, r2, rot = 0) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const rr = i % 2 ? r2 : r1, a = rot + (i / (n * 2)) * TAU; i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  g.closePath();
}
function line(g, pts, r, color, w, a = 1) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r) : g.moveTo(x * r, y * r)));
  g.strokeStyle = rgba(color, a); g.lineWidth = w; g.stroke();
}
function mline(g, pts, r, color, w, a = 1) { line(g, pts, r, color, w, a); line(g, pts.map(([x, y]) => [x, -y]), r, color, w, a); }
function disc(g, x, y, rad, color, a = 1) { g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fillStyle = rgba(color, a); g.fill(); }
function glowDot(g, x, y, rad, color) {
  const grd = g.createRadialGradient(x, y, 0, x, y, rad * 2.4);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, rgba(color, 0.95)); grd.addColorStop(1, rgba(color, 0));
  g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad * 2.4, 0, TAU); g.fill();
}
function ring(g, x, y, rad, color, w, a = 1, a0 = 0, a1 = TAU) { g.beginPath(); g.arc(x, y, rad, a0, a1); g.strokeStyle = rgba(color, a); g.lineWidth = w; g.stroke(); }

// ---------- Enemies ----------
// Each design: path(g, r) for the hull, detail(g, r, c) for extra linework,
// core: [x, y, size] for the animated glowing core (units of r).
const ENEMY_ART = {
  drone: {
    path: (g, r) => mirrored(g, [[1.15, 0], [0.1, 0.32], [-0.55, 0.92], [-0.85, 0.85], [-0.5, 0.28], [-0.62, 0]], r),
    detail: (g, r, c) => { mline(g, [[0.55, 0.12], [-0.25, 0.4], [-0.6, 0.78]], r, c, 1.2, 0.55); },
    core: [0.2, 0, 0.2],
  },
  swarmer: {
    path: (g, r) => { g.beginPath(); g.moveTo(r * 1.0, 0); g.bezierCurveTo(r * 0.7, r * 0.75, -r * 0.6, r * 0.75, -r * 1.15, 0); g.bezierCurveTo(-r * 0.6, -r * 0.75, r * 0.7, -r * 0.75, r * 1.0, 0); g.closePath(); },
    detail: (g, r, c) => { mline(g, [[-0.7, 0.38], [-1.25, 0.72]], r, c, 1.6, 0.9); mline(g, [[0.55, 0.3], [0.95, 0.55]], r, c, 1.2, 0.7); },
    core: [0.15, 0, 0.32],
  },
  dasher: {
    path: (g, r) => mirrored(g, [[1.3, 0], [0.45, 0.2], [0, 0.55], [-0.35, 0.3], [-1.05, 0.12], [-1.05, 0]], r),
    detail: (g, r, c) => { line(g, [[1.0, 0], [-0.85, 0]], r, c, 1.4, 0.6); mline(g, [[0.2, 0.32], [-0.2, 0.22]], r, '#ffffff', 1, 0.35); },
    core: [0.55, 0, 0.16],
  },
  tank: {
    path: (g, r) => polyPath(g, 6, r, 0),
    detail: (g, r, c) => {
      g.save(); polyPath(g, 6, r * 0.58, Math.PI / 6); g.strokeStyle = rgba(c, 0.8); g.lineWidth = 2; g.stroke(); g.restore();
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6; line(g, [[Math.cos(a) * 0.62, Math.sin(a) * 0.62], [Math.cos(a) * 0.92, Math.sin(a) * 0.92]], r, c, 1.3, 0.5); disc(g, Math.cos(a + Math.PI / 6) * r * 0.78, Math.sin(a + Math.PI / 6) * r * 0.78, r * 0.06, '#ffffff', 0.6); }
    },
    core: [0, 0, 0.22],
  },
  splitter: {
    path: (g, r) => polyPath(g, 4, r * 1.08, Math.PI / 4),
    detail: (g, r, c) => {
      line(g, [[-0.76, 0], [0.76, 0]], r, '#000000', 3, 0.55); line(g, [[0, -0.76], [0, 0.76]], r, '#000000', 3, 0.55);
      line(g, [[-0.76, 0], [0.76, 0]], r, c, 1, 0.7); line(g, [[0, -0.76], [0, 0.76]], r, c, 1, 0.7);
      for (const [x, y] of [[0.38, 0.38], [-0.38, 0.38], [0.38, -0.38], [-0.38, -0.38]]) disc(g, x * r, y * r, r * 0.07, c, 0.9);
    },
    core: [0, 0, 0.14],
  },
  shooter: {
    path: (g, r) => { g.beginPath(); const pts = []; for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } g.moveTo(r * 1.45, -r * 0.12); g.lineTo(r * 1.45, r * 0.12); g.lineTo(pts[0][0] * 0.9, r * 0.14); g.lineTo(...pts[1]); g.lineTo(...pts[2]); g.lineTo(...pts[3]); g.lineTo(...pts[4]); g.lineTo(pts[0][0] * 0.9, -r * 0.14); g.closePath(); },
    detail: (g, r, c) => { g.save(); polyPath(g, 5, r * 0.5, Math.PI / 5); g.strokeStyle = rgba(c, 0.6); g.lineWidth = 1.3; g.stroke(); g.restore(); line(g, [[0.5, 0], [1.4, 0]], r, '#ffffff', 1, 0.5); },
    core: [0, 0, 0.2],
  },
  bomber: {
    path: (g, r) => { g.beginPath(); g.arc(0, 0, r * 0.92, 0, TAU); },
    detail: (g, r, c) => {
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ring(g, 0, 0, r * 0.68, i % 2 ? '#ffe23d' : '#000000', r * 0.16, 0.7, a, a + TAU / 8); }
      line(g, [[0.9, 0], [1.25, 0]], r, c, 2.2, 1); disc(g, r * 1.28, 0, r * 0.09, '#ffffff', 1);
    },
    core: [0, 0, 0.3],
  },
  shielder: {
    path: (g, r) => polyPath(g, 8, r, Math.PI / 8),
    detail: (g, r, c) => {
      ring(g, 0, 0, r * 0.5, c, 1.5, 0.7);
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; disc(g, Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, r * 0.11, '#ffffff', 0.85); }
    },
    core: [0, 0, 0.2],
  },
  blinker: {
    path: (g, r) => starPath(g, 4, r * 1.15, r * 0.42, 0),
    detail: (g, r, c) => { g.save(); starPath(g, 4, r * 0.55, r * 0.22, Math.PI / 4); g.strokeStyle = rgba(c, 0.7); g.lineWidth = 1.3; g.stroke(); g.restore(); },
    core: [0, 0, 0.18],
  },
  orbiter: {
    path: (g, r) => { g.beginPath(); g.arc(0, 0, r, 0.55, TAU - 0.55); g.lineTo(Math.cos(-0.55) * r * 0.62, Math.sin(-0.55) * r * 0.62); g.arc(0, 0, r * 0.62, TAU - 0.55, 0.55, true); g.closePath(); },
    detail: (g, r, c) => { ring(g, 0, 0, r * 0.81, '#ffffff', 0.8, 0.3, 0.7, TAU - 0.7); },
    core: [0.05, 0, 0.2],
  },
  sniper: {
    path: (g, r) => { const a = r * 0.95, b = r * 0.28; g.beginPath(); g.moveTo(r * 1.6, -b * 0.5); g.lineTo(r * 1.6, b * 0.5); g.lineTo(a, b * 0.5); g.lineTo(a * 0.55, b); g.lineTo(b, b); g.lineTo(b, a); g.lineTo(-b, a); g.lineTo(-b, b); g.lineTo(-a, b); g.lineTo(-a, -b); g.lineTo(-b, -b); g.lineTo(-b, -a); g.lineTo(b, -a); g.lineTo(b, -b); g.lineTo(a * 0.55, -b); g.lineTo(a, -b * 0.5); g.closePath(); },
    detail: (g, r, c) => { ring(g, 0, 0, r * 0.45, c, 1.3, 0.75); line(g, [[0.6, 0], [1.55, 0]], r, '#ffffff', 0.9, 0.55); },
    core: [0, 0, 0.17],
  },
  mirror: {
    path: (g, r) => { g.beginPath(); g.moveTo(r * 1.15, 0); g.lineTo(0, r * 0.75); g.lineTo(-r * 1.15, 0); g.lineTo(0, -r * 0.75); g.closePath(); },
    detail: (g, r, c) => { line(g, [[1.15, 0], [-1.15, 0]], r, '#ffffff', 1.2, 0.7); line(g, [[0, 0.75], [0, -0.75]], r, '#ffffff', 1, 0.5); line(g, [[0.55, -0.38], [-0.2, 0.62]], r, '#9fd8ff', 1.4, 0.8); },
    core: [0, 0, 0.18],
  },
  medic: {
    path: (g, r) => { const a = r, b = r * 0.36; g.beginPath(); g.moveTo(b, -a); g.lineTo(b, -b); g.lineTo(a, -b); g.lineTo(a, b); g.lineTo(b, b); g.lineTo(b, a); g.lineTo(-b, a); g.lineTo(-b, b); g.lineTo(-a, b); g.lineTo(-a, -b); g.lineTo(-b, -b); g.lineTo(-b, -a); g.closePath(); },
    detail: (g, r, c) => { ring(g, 0, 0, r * 0.55, '#ffffff', 1.2, 0.5); },
    core: [0, 0, 0.2],
  },
  layer: {
    path: (g, r) => mirrored(g, [[0.95, 0], [0.6, 0.55], [-0.2, 0.8], [-0.95, 0.55], [-0.75, 0]], r),
    detail: (g, r, c) => { for (const [x, y] of [[-0.4, 0.35], [-0.4, -0.35]]) { ring(g, x * r, y * r, r * 0.2, '#ff3d3d', 1.4, 0.9); } line(g, [[0.85, 0], [0.2, 0]], r, '#ffffff', 1.2, 0.6); },
    core: [0.3, 0, 0.17],
  },
  warden: {
    path: (g, r) => polyPath(g, 8, r, Math.PI / 8),
    detail: (g, r, c) => { ring(g, 0, 0, r * 0.7, c, 2, 0.8); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; disc(g, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, r * 0.08, '#ffffff', 0.8); } },
    core: [0, 0, 0.26],
  },
  spawner: {
    path: (g, r) => { g.beginPath(); const k = r * 1.0, c = r * 0.35; g.moveTo(-k + c, -k); g.lineTo(k - c, -k); g.lineTo(k, -k + c); g.lineTo(k, k - c); g.lineTo(k - c, k); g.lineTo(-k + c, k); g.lineTo(-k, k - c); g.lineTo(-k, -k + c); g.closePath(); },
    detail: (g, r, c) => {
      for (const [x, y] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) { ring(g, x * r, y * r, r * 0.24, c, 1.6, 0.85); disc(g, x * r, y * r, r * 0.1, c, 0.5); }
    },
    core: [0, 0, 0.24],
  },
};
export const enemyCore = (type) => (ENEMY_ART[type] ? ENEMY_ART[type].core : null);
export const hasEnemyArt = (type) => !!ENEMY_ART[type];

export function enemySprite(type, color, r, elite = false) {
  r = Math.max(3, Math.round(r));
  return cached(`e|${type}|${color}|${r}|${elite}`, () => {
    const A = ENEMY_ART[type];
    const blur = elite ? 18 : 11;
    const [c, g] = makeSprite((r * 1.8 + blur + 6) * 2);
    const lw = elite ? 3.2 : 2.3;
    paintHull(g, (gg) => A.path(gg, r), color, r, { lw, blur, fill: 0.45, core: true, bevel: 0 });
    A.detail(g, r, color === '#ffffff' ? '#ffffff' : shade(color, 0.25));
    if (elite) {
      g.save(); g.scale(1.22, 1.22); A.path(g, r); g.restore();
      g.strokeStyle = rgba('#ffe23d', 0.85); g.lineWidth = 1.6; g.setLineDash([r * 0.3, r * 0.2]); g.stroke(); g.setLineDash([]);
    }
    return c;
  });
}

// ---------- Player ships ----------
// half: top half of the hull outline. cockpit: [x, rx, ry]. engines: [[x, y], ...] (mirrored).
// panels: inner line strokes (mirrored). accents: filled accent polygons (mirrored).
const SHIP_ART = {
  vanguard: {
    half: [[1.3, 0], [0.55, 0.16], [0.1, 0.3], [-0.35, 0.92], [-0.72, 0.95], [-0.55, 0.36], [-0.78, 0.22], [-0.78, 0]],
    cockpit: [0.38, 0.32, 0.13], engines: [[-0.78, 0.13]],
    panels: [[[0.05, 0.3], [-0.5, 0.36]], [[-0.18, 0.55], [-0.58, 0.88]]],
    accents: [[[-0.35, 0.92], [-0.72, 0.95], [-0.62, 0.66], [-0.3, 0.75]]],
  },
  striker: {
    half: [[1.5, 0], [0.4, 0.14], [-0.05, 0.42], [-0.95, 1.0], [-0.72, 0.4], [-0.9, 0.16], [-0.9, 0]],
    cockpit: [0.45, 0.36, 0.11], engines: [[-0.9, 0.09]],
    panels: [[[0.4, 0.14], [-0.6, 0.25]], [[-0.1, 0.48], [-0.78, 0.86]]],
    accents: [[[-0.05, 0.42], [-0.95, 1.0], [-0.82, 0.74]]],
  },
  bulwark: {
    half: [[1.1, 0], [0.95, 0.42], [0.45, 0.85], [-0.45, 0.88], [-0.95, 0.5], [-1.0, 0]],
    cockpit: [0.35, 0.28, 0.2], engines: [[-1.0, 0.3], [-1.0, 0]],
    panels: [[[0.75, 0.38], [-0.75, 0.38]], [[0.2, 0.62], [-0.55, 0.62]], [[0.95, 0], [0.62, 0]]],
    accents: [[[0.95, 0.42], [0.45, 0.85], [0.3, 0.7], [0.75, 0.38]]],
  },
  phantom: {
    half: [[1.5, 0], [0.2, 0.18], [-0.6, 0.75], [-0.95, 0.72], [-0.38, 0.12], [-0.7, 0]],
    cockpit: [0.55, 0.4, 0.09], engines: [[-0.62, 0.06]],
    panels: [[[1.2, 0], [-0.4, 0]], [[0.0, 0.25], [-0.72, 0.66]]],
    accents: [[[-0.6, 0.75], [-0.95, 0.72], [-0.7, 0.5]]],
  },
  engineer: {
    half: [[1.15, 0], [0.75, 0.32], [0.3, 0.92], [-0.35, 0.95], [-0.95, 0.62], [-0.95, 0]],
    cockpit: [0.45, 0.27, 0.15], engines: [[-0.95, 0.38]],
    panels: [[[0.3, 0.92], [0.12, 0.42], [-0.7, 0.42]], [[-0.35, 0.95], [-0.42, 0.42]]],
    accents: [[[0.3, 0.92], [-0.35, 0.95], [-0.3, 0.72], [0.15, 0.7]]],
  },
  pyro: {
    half: [[1.25, 0], [0.55, 0.3], [0.1, 0.62], [-0.45, 1.05], [-0.62, 0.62], [-0.85, 0.38], [-0.85, 0]],
    cockpit: [0.4, 0.3, 0.14], engines: [[-0.85, 0.2]],
    panels: [[[0.55, 0.3], [-0.55, 0.32]], [[0.1, 0.62], [-0.5, 0.9]]],
    accents: [[[0.1, 0.62], [-0.45, 1.05], [-0.5, 0.78]]],
  },
  storm: {
    half: [[1.4, 0], [0.3, 0.25], [0.05, 0.45], [-0.3, 1.05], [-0.48, 0.42], [-0.68, 0.3], [-1.05, 0.12], [-1.05, 0]],
    cockpit: [0.48, 0.33, 0.12], engines: [[-1.0, 0.07]],
    panels: [[[0.3, 0.25], [-0.65, 0.22]], [[0.0, 0.5], [-0.28, 0.95]]],
    accents: [[[0.05, 0.45], [-0.3, 1.05], [-0.35, 0.7]]],
  },
  graviton: {
    half: [[1.05, 0], [0.85, 0.5], [0.42, 0.88], [-0.2, 0.98], [-0.7, 0.78], [-0.95, 0.4], [-0.95, 0]],
    cockpit: [0.2, 0.36, 0.36], engines: [[-0.95, 0.24]],
    panels: [[[0.85, 0.5], [0.55, 0.32]], [[-0.7, 0.78], [-0.45, 0.48]]],
    accents: [[[0.42, 0.88], [-0.2, 0.98], [-0.15, 0.8], [0.35, 0.72]]],
  },
  spectre: {
    half: [[1.55, 0], [0.05, 0.24], [-0.4, 0.5], [-0.98, 0.98], [-0.6, 0.26], [-0.65, 0]],
    cockpit: [0.55, 0.42, 0.1], engines: [[-0.62, 0.12]],
    panels: [[[1.25, 0], [0.0, 0]], [[-0.4, 0.5], [-0.62, 0.32]]],
    accents: [[[-0.4, 0.5], [-0.98, 0.98], [-0.7, 0.55]]],
  },
  glitch: {
    half: [[1.25, 0], [0.62, 0.1], [0.4, 0.3], [-0.1, 0.32], [-0.55, 1.0], [-0.42, 0.38], [-0.95, 0.24], [-0.82, 0]],
    cockpit: [0.35, 0.3, 0.13], engines: [[-0.88, 0.12]],
    panels: [[[0.4, 0.3], [-0.6, 0.3]], [[-0.1, 0.32], [-0.5, 0.85]]],
    accents: [[[-0.1, 0.32], [-0.55, 1.0], [-0.42, 0.6]]],
  },
};
export const shipEngines = (id) => (SHIP_ART[id] || SHIP_ART.vanguard).engines.flatMap(([x, y]) => (y ? [[x, y], [x, -y]] : [[x, 0]]));

export function shipSprite(id, color, r, hurt = false) {
  r = Math.round(r);
  return cached(`s|${id}|${color}|${r}|${hurt}`, () => {
    const A = SHIP_ART[id] || SHIP_ART.vanguard;
    const [c, g] = makeSprite((r * 1.7 + 22) * 2);
    const col = hurt ? '#ff2b55' : color;
    const hull = (gg) => mirrored(gg, A.half, r);
    // dark metal body with a colour-tinted rim
    paintHull(g, hull, col, r, { lw: 2.2, blur: 16, fill: 0.55, core: true, bevel: 0 });
    g.save(); hull(g); g.clip();
    // accent wing plates in full colour
    for (const acc of A.accents) for (const sgn of [1, -1]) {
      g.beginPath(); acc.forEach(([x, y], i) => (i ? g.lineTo(x * r, y * r * sgn) : g.moveTo(x * r, y * r * sgn))); g.closePath();
      g.fillStyle = rgba(col, 0.75); g.fill();
    }
    // spine shading
    const sp = g.createLinearGradient(0, -r, 0, r);
    sp.addColorStop(0, 'rgba(255,255,255,0.12)'); sp.addColorStop(0.5, 'rgba(255,255,255,0)'); sp.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = sp; g.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    g.restore();
    for (const p of A.panels) mline(g, p, r, shade(col, 0.35), 1, 0.65);
    // engines
    for (const [x, y] of shipEngines(id)) { g.fillStyle = '#0a0a12'; g.fillRect(x * r - r * 0.12, y * r - r * 0.09, r * 0.16, r * 0.18); g.fillStyle = rgba(col, 0.9); g.fillRect(x * r - r * 0.03, y * r - r * 0.06, r * 0.06, r * 0.12); }
    // cockpit canopy
    const [cx, rx, ry] = A.cockpit;
    const cg = g.createLinearGradient(cx * r - rx * r, -ry * r, cx * r + rx * r, ry * r);
    cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.35, shade(col, 0.5)); cg.addColorStop(1, shade(col, -0.6));
    g.beginPath(); g.ellipse(cx * r, 0, rx * r, ry * r, 0, 0, TAU); g.fillStyle = cg; g.fill();
    g.strokeStyle = rgba('#000000', 0.6); g.lineWidth = 1; g.stroke();
    return c;
  });
}

// ---------- Pickups ----------
export function gemSprite(color, r) {
  r = Math.max(3, Math.round(r));
  return cached(`gem|${color}|${r}`, () => {
    const [c, g] = makeSprite((r * 1.4 + 14) * 2);
    const top = [0, -r * 1.25], left = [-r * 0.8, -r * 0.15], right = [r * 0.8, -r * 0.15], bot = [0, r * 1.15], mid = [0, -r * 0.15];
    g.save(); g.shadowColor = color; g.shadowBlur = 10 * renderScale();
    const face = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fillStyle = fill; g.fill(); };
    face([top, left, bot, right], rgba(color, 0.6));
    g.restore();
    face([top, left, mid], shade(color, 0.65));
    face([top, mid, right], shade(color, 0.2));
    face([left, bot, mid], shade(color, -0.25));
    face([mid, bot, right], shade(color, -0.55));
    g.beginPath(); g.moveTo(...top); g.lineTo(...left); g.lineTo(...bot); g.lineTo(...right); g.closePath();
    g.strokeStyle = shade(color, 0.5); g.lineWidth = 1.2; g.stroke();
    disc(g, -r * 0.25, -r * 0.6, r * 0.15, '#ffffff', 0.9);
    return c;
  });
}

// Field pickups (repair kit, magnet, bomb, coin) and the supply crate that drops them.
function rrect(g, x, y, w, h, rad) { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); }
const PICKUP_ART = {
  heal(g, r) {
    const c = '#3dff9e';
    g.save(); g.shadowColor = c; g.shadowBlur = 14 * renderScale();
    rrect(g, -r, -r * 0.8, r * 2, r * 1.6, r * 0.35); g.fillStyle = rgba(c, 0.55); g.fill(); g.restore();
    rrect(g, -r, -r * 0.8, r * 2, r * 1.6, r * 0.35);
    const grd = g.createLinearGradient(0, -r, 0, r); grd.addColorStop(0, '#f2fff8'); grd.addColorStop(1, '#a9d8c1'); g.fillStyle = grd; g.fill();
    g.strokeStyle = c; g.lineWidth = 2; g.stroke();
    rrect(g, -r * 0.35, -r * 1.05, r * 0.7, r * 0.3, r * 0.1); g.fillStyle = '#1b3a2c'; g.fill(); // handle
    g.fillStyle = '#12c46a'; g.fillRect(-r * 0.16, -r * 0.55, r * 0.32, r * 1.1); g.fillRect(-r * 0.55, -r * 0.16, r * 1.1, r * 0.32);
    g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(-r * 0.85, -r * 0.62, r * 0.5, r * 0.12);
  },
  magnet(g, r) {
    const c = '#ff3d6a';
    g.save(); g.shadowColor = '#c03dff'; g.shadowBlur = 14 * renderScale();
    g.beginPath(); g.arc(0, -r * 0.05, r * 0.72, Math.PI, 0); g.strokeStyle = 'rgba(192,61,255,.6)'; g.lineWidth = r * 0.62; g.stroke(); g.restore();
    g.beginPath(); g.arc(0, -r * 0.05, r * 0.72, Math.PI, 0); g.lineTo(r * 0.72, r * 0.55); g.moveTo(-r * 0.72, -r * 0.05); g.lineTo(-r * 0.72, r * 0.55);
    g.strokeStyle = c; g.lineWidth = r * 0.5; g.lineCap = 'butt'; g.stroke();
    g.beginPath(); g.arc(0, -r * 0.05, r * 0.72, Math.PI * 1.1, Math.PI * 1.5); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = r * 0.12; g.stroke();
    g.fillStyle = '#e8eef8'; g.fillRect(-r * 0.97, r * 0.42, r * 0.5, r * 0.42); g.fillRect(r * 0.47, r * 0.42, r * 0.5, r * 0.42);
    g.fillStyle = '#8a93a8'; g.fillRect(-r * 0.97, r * 0.72, r * 0.5, r * 0.12); g.fillRect(r * 0.47, r * 0.72, r * 0.5, r * 0.12);
  },
  bomb(g, r) {
    g.save(); g.shadowColor = '#ff7b1c'; g.shadowBlur = 14 * renderScale();
    g.beginPath(); g.arc(0, r * 0.12, r * 0.85, 0, TAU); g.fillStyle = 'rgba(255,123,28,.4)'; g.fill(); g.restore();
    g.beginPath(); g.arc(0, r * 0.12, r * 0.85, 0, TAU);
    const grd = g.createRadialGradient(-r * 0.3, -r * 0.2, r * 0.05, 0, r * 0.12, r * 0.9); grd.addColorStop(0, '#5b6275'); grd.addColorStop(1, '#0b0d14');
    g.fillStyle = grd; g.fill(); g.strokeStyle = '#ff7b1c'; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = '#2a2f3d'; g.fillRect(-r * 0.25, -r * 0.92, r * 0.5, r * 0.3);
    g.beginPath(); g.moveTo(0, -r * 0.9); g.quadraticCurveTo(r * 0.35, -r * 1.3, r * 0.6, -r * 1.05); g.strokeStyle = '#d8c39a'; g.lineWidth = 1.6; g.stroke();
    disc(g, r * 0.62, -r * 1.06, r * 0.2, '#fff6b0', 1); glowDot(g, r * 0.62, -r * 1.06, r * 0.16, '#ffae00');
    disc(g, -r * 0.32, -r * 0.18, r * 0.16, '#ffffff', 0.55);
  },
  coin(g, r) {
    g.save(); g.shadowColor = '#ffd23b'; g.shadowBlur = 10 * renderScale();
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = '#c8961b'; g.fill(); g.restore();
    g.beginPath(); g.arc(0, 0, r, 0, TAU); const grd = g.createLinearGradient(-r, -r, r, r); grd.addColorStop(0, '#fff3b0'); grd.addColorStop(0.5, '#ffd23b'); grd.addColorStop(1, '#b07a10'); g.fillStyle = grd; g.fill();
    g.beginPath(); g.arc(0, 0, r * 0.72, 0, TAU); g.strokeStyle = 'rgba(120,70,0,.6)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.moveTo(0, -r * 0.5); g.lineTo(r * 0.36, 0); g.lineTo(0, r * 0.5); g.lineTo(-r * 0.36, 0); g.closePath(); g.fillStyle = '#fffbe0'; g.fill();
  },
};
export function pickupSprite(type, r) {
  r = Math.max(4, Math.round(r));
  return cached(`pk|${type}|${r}`, () => { const [c, g] = makeSprite(r * 4 + 20); PICKUP_ART[type](g, r); return c; });
}
export function crateSprite(r) {
  r = Math.max(6, Math.round(r));
  return cached(`crate|${r}`, () => {
    const [c, g] = makeSprite(r * 3.4 + 20);
    const amber = '#ffae00';
    g.save(); g.shadowColor = amber; g.shadowBlur = 16 * renderScale();
    rrect(g, -r, -r, r * 2, r * 2, r * 0.22); g.fillStyle = 'rgba(255,174,0,.35)'; g.fill(); g.restore();
    rrect(g, -r, -r, r * 2, r * 2, r * 0.22);
    const grd = g.createLinearGradient(-r, -r, r, r); grd.addColorStop(0, '#4a4f5e'); grd.addColorStop(0.5, '#262a35'); grd.addColorStop(1, '#11131a');
    g.fillStyle = grd; g.fill();
    // hazard band
    g.save(); g.beginPath(); g.rect(-r, -r * 0.28, r * 2, r * 0.56); g.clip();
    g.fillStyle = amber; g.fillRect(-r, -r * 0.28, r * 2, r * 0.56);
    g.strokeStyle = '#14161d'; g.lineWidth = r * 0.16;
    for (let x = -r * 2; x < r * 2; x += r * 0.42) { g.beginPath(); g.moveTo(x, r * 0.3); g.lineTo(x + r * 0.6, -r * 0.3); g.stroke(); }
    g.restore();
    // corner brackets and bolts
    g.strokeStyle = '#8f97aa'; g.lineWidth = 1.6;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      g.beginPath(); g.moveTo(sx * r * 0.88, sy * r * 0.45); g.lineTo(sx * r * 0.88, sy * r * 0.88); g.lineTo(sx * r * 0.45, sy * r * 0.88); g.stroke();
      disc(g, sx * r * 0.62, sy * r * 0.62, r * 0.07, '#c9cfdb', 0.9);
    }
    rrect(g, -r, -r, r * 2, r * 2, r * 0.22); g.strokeStyle = amber; g.lineWidth = 2; g.stroke();
    const sg = g.createLinearGradient(-r, -r, r * 0.4, r * 0.4); sg.addColorStop(0, 'rgba(255,255,255,.8)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = sg; g.lineWidth = 1; g.stroke();
    return c;
  });
}

// ---------- Bullets ----------
// Enemy bullets: bright white core with a thick coloured ring. Built to read
// clearly against everything else on screen.
export function enemyBulletSprite(color, r) {
  r = Math.max(3, Math.round(r));
  return cached(`eb|${color}|${r}`, () => {
    const [c, g] = makeSprite(r * 5);
    const grd = g.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2.4);
    grd.addColorStop(0, rgba(color, 0.55)); grd.addColorStop(1, rgba(color, 0));
    g.fillStyle = grd; g.beginPath(); g.arc(0, 0, r * 2.4, 0, TAU); g.fill();
    disc(g, 0, 0, r, color, 1);
    disc(g, 0, 0, r * 0.62, '#ffffff', 1);
    return c;
  });
}
// Player bolts: a capsule streak with a hot white centre.
export function boltSprite(color, r) {
  r = Math.max(2, Math.round(r));
  return cached(`bolt|${color}|${r}`, () => {
    const L = r * 4;
    const [c, g] = makeSprite(L * 2 + r * 4);
    g.save(); g.shadowColor = color; g.shadowBlur = r * 3 * renderScale();
    g.beginPath(); g.moveTo(-L, 0); g.lineTo(L * 0.6, 0); g.strokeStyle = rgba(color, 0.9); g.lineWidth = r * 1.5; g.stroke();
    g.restore();
    const lg = g.createLinearGradient(-L, 0, L * 0.7, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.6, 'rgba(255,255,255,0.9)'); lg.addColorStop(1, '#ffffff');
    g.beginPath(); g.moveTo(-L * 0.8, 0); g.lineTo(L * 0.62, 0); g.strokeStyle = lg; g.lineWidth = r * 0.7; g.stroke();
    return c;
  });
}
