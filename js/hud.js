// In-game heads-up display drawn on the canvas in screen space.
import { TAU, clamp, fmtTime, fmtTimeMs, rgba } from './util.js';
import { drawIcon } from './fx.js';
import { WEAPONS } from './weapons.js';
import { PASSIVES, BOSSES } from './data.js';
import { Input } from './input.js';
import { Save } from './save.js';

const iconCache = new Map();
function icon(kind, id, color, size) {
  const key = `${id}|${color}|${size}`;
  let c = iconCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = size;
    drawIcon(c.getContext('2d'), kind, id, color, size);
    iconCache.set(key, c);
  }
  return c;
}

const FONT = 'Orbitron, Rajdhani, sans-serif';
function txt(ctx, s, x, y, size, color, align = 'left', weight = 700, base = 'middle') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = base;
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
// text with a dark outline so it stays readable over bright effects
function stxt(ctx, s, x, y, size, color, align = 'left', weight = 700, lw = 4) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function band(ctx, cw, y, h, a = 0.6) {
  const g = ctx.createLinearGradient(0, 0, cw, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.25, `rgba(0,0,0,${a})`); g.addColorStop(0.75, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, y, cw, h);
}
function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.08)', glow = true) {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 12; }
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.shadowBlur = 0;
}

function drawTouch(run, ctx, dpr) {
  const T = Input.touch, P = run.player;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  const stick = (st, col) => {
    if (!st) return;
    ctx.globalAlpha = 0.25; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(st.ox, st.oy, T.R, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.6; ctx.strokeStyle = col; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(st.ox, st.oy, T.R, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 0.85; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(st.x, st.y, T.R * 0.42, 0, TAU); ctx.fill();
  };
  stick(T.move, '#00f0ff');
  stick(T.aim, P.focus ? '#ffe23d' : '#ff2bd6');
  const B = T.buttons();
  const now = performance.now();
  const btn = (b, col, on, frac) => {
    const pressed = b && T['_' + (b.label === 'II' ? 'pause' : b.label.toLowerCase())] && now - T['_' + (b.label === 'II' ? 'pause' : b.label.toLowerCase())] < 120;
    ctx.globalAlpha = on ? 0.9 : 0.4;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (pressed ? 0.92 : 1), 0, TAU); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (pressed ? 0.92 : 1), -Math.PI / 2, -Math.PI / 2 + TAU * frac); ctx.stroke();
    if (on) { ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0; }
    ctx.fillStyle = on ? '#fff' : 'rgba(255,255,255,0.6)';
    ctx.font = `900 ${Math.round(b.r * (b.label === 'II' ? 0.75 : 0.36))}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.label, b.x, b.y + 1);
  };
  const st = P.st;
  btn(B.dash, run.ship.color, P.dashCharges > 0, P.dashCharges > 0 ? 1 : P.dashT / st.dashCd);
  btn(B.ult, '#ffe23d', P.ult >= 100, P.ult / 100);
  btn(B.pause, '#ffffff', true, 1);
  if (P.dashCharges > 1) { ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.round(B.dash.r * 0.3)}px ${FONT}`; ctx.fillText('×' + P.dashCharges, B.dash.x, B.dash.y + B.dash.r * 0.55); }
  ctx.restore();
  ctx.globalAlpha = 1;
}

export function drawHUD(run, ctx, cw, ch, dpr, fps) {
  const P = run.player, st = P.st;
  const u = dpr * clamp(Math.min(ch / dpr / 820, cw / dpr / 1300), 0.9, 1.3);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  // flashes & vignettes
  if (run.flashA > 0 && run.flashC) { ctx.globalAlpha = run.flashA * 0.5; ctx.fillStyle = run.flashC; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1; }
  const hpFrac = P.hp / st.maxHp;
  const lowHp = hpFrac < 0.3 && run.state === 'play';
  const vig = Math.max(run.hurtA, lowHp ? (0.25 + 0.2 * Math.sin(run.realTime * 6)) * (1 - hpFrac / 0.3) : 0);
  if (vig > 0) {
    const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
    g.addColorStop(0, 'rgba(255,0,40,0)'); g.addColorStop(1, `rgba(255,0,40,${vig})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
  }
  // chromatic hurt split
  if (run.hurtA > 0.3 && Save.data.settings.flashes) {
    ctx.globalAlpha = (run.hurtA - 0.3) * 0.5;
    ctx.fillStyle = '#00f0ff'; ctx.fillRect(0, 0, 4 * dpr, ch); ctx.fillRect(cw - 4 * dpr, 0, 4 * dpr, ch);
    ctx.globalAlpha = 1;
  }

  const pad = 18 * u;
  // ---- XP bar (top edge) ----
  const xpH = 7 * u;
  bar(ctx, 0, 0, cw, xpH, P.xp / P.xpNext, '#3dc8ff', 'rgba(61,200,255,0.12)');
  txt(ctx, `LV ${P.level}`, cw - pad, xpH + 14 * u, 13 * u, '#3dc8ff', 'right');

  // ---- HP ----
  const hx = pad, hy = pad + xpH;
  const hw = 260 * u, hh = 16 * u;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(hx - 6 * u, hy - 6 * u, hw + 12 * u, hh + 58 * u);
  bar(ctx, hx, hy, hw, hh, hpFrac, hpFrac < 0.3 ? '#ff2b55' : '#3dff9e');
  ctx.font = `900 ${11 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3 * u; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round';
  ctx.strokeText(`${Math.ceil(P.hp)} / ${st.maxHp}`, hx + hw / 2, hy + hh / 2 + 1);
  ctx.fillStyle = '#ffffff'; ctx.fillText(`${Math.ceil(P.hp)} / ${st.maxHp}`, hx + hw / 2, hy + hh / 2 + 1);
  // dash pips
  const dy = hy + hh + 10 * u;
  txt(ctx, 'DASH', hx, dy + 6 * u, 10 * u, 'rgba(255,255,255,0.6)');
  for (let i = 0; i < st.dashMax; i++) {
    const x = hx + 46 * u + i * 26 * u;
    const full = i < P.dashCharges;
    const frac = full ? 1 : (i === P.dashCharges ? P.dashT / st.dashCd : 0);
    bar(ctx, x, dy, 22 * u, 10 * u, frac, full ? run.ship.color : rgba(run.ship.color, 0.5), 'rgba(255,255,255,0.1)', full);
  }
  // ult meter
  const uy = dy + 18 * u;
  const ready = P.ult >= 100;
  txt(ctx, 'ULT', hx, uy + 6 * u, 10 * u, ready ? '#ffe23d' : 'rgba(255,255,255,0.6)');
  bar(ctx, hx + 46 * u, uy, hw - 46 * u, 10 * u, P.ult / 100, ready ? '#ffe23d' : '#c03dff');
  if (ready) {
    const k = 0.6 + 0.4 * Math.sin(run.realTime * 8);
    ctx.globalAlpha = k;
    txt(ctx, `${run.ship.ult.name} READY — ${Input.lastDevice === 'pad' ? 'Y / RB' : Input.lastDevice === 'touch' ? 'TAP ULT' : 'RIGHT CLICK / E'}`, hx, uy + 26 * u, 11 * u, '#ffe23d');
    ctx.globalAlpha = 1;
  }

  // ---- Timer & timeline ----
  const cx = cw / 2;
  let timerText = fmtTime(run.time);
  if (run.mode === 'bossrush') timerText = fmtTimeMs(run.time);
  txt(ctx, timerText, cx, pad + xpH + 14 * u, 30 * u, '#ffffff', 'center', 900);
  if (run.mode === 'main' || run.mode === 'daily') {
    const tw = 300 * u, tx = cx - tw / 2, ty = pad + xpH + 36 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(tx, ty, tw, 4 * u);
    ctx.fillStyle = run.time > 240 ? '#ff2b55' : run.arena.c1; ctx.fillRect(tx, ty, tw * clamp(run.time / 300, 0, 1), 4 * u);
    for (const [t, final] of [[90, 0], [180, 0], [240, 1]]) {
      const x = tx + tw * t / 300;
      ctx.fillStyle = run.time >= t ? 'rgba(255,255,255,0.35)' : final ? '#ff2b55' : '#ffae00';
      ctx.beginPath(); ctx.moveTo(x, ty - 4 * u); ctx.lineTo(x + 5 * u, ty + 2 * u); ctx.lineTo(x, ty + 8 * u); ctx.lineTo(x - 5 * u, ty + 2 * u); ctx.fill();
    }
    if (run.time > 240 && !run.finalKilled) {
      const left = Math.max(0, 300 - run.time);
      txt(ctx, `CORE OVERLOAD IN ${left.toFixed(1)}s`, cx, ty + 18 * u, 12 * u, left < 15 && Math.floor(run.realTime * 4) % 2 ? '#ffffff' : '#ff2b55', 'center');
    }
  } else if (run.mode === 'endless') {
    txt(ctx, `NEXT BOSS ${fmtTime(Math.max(0, run.endless.next - run.time))}`, cx, pad + xpH + 40 * u, 11 * u, 'rgba(255,255,255,0.6)', 'center');
  } else if (run.mode === 'bossrush') {
    txt(ctx, `BOSS ${Math.min(run.rushIdx + 1, 5)} / 5`, cx, pad + xpH + 40 * u, 11 * u, 'rgba(255,255,255,0.6)', 'center');
  }

  // ---- Active surge ----
  let by = pad + xpH + 70 * u;
  if (run.surge) {
    const S = run.surge, sw = 220 * u;
    const blink = S.t < 3 && Math.floor(run.realTime * 6) % 2;
    stxt(ctx, `${S.name}  ${Math.ceil(S.t)}s`, cx, by, 13 * u, blink ? '#ffffff' : S.color, 'center', 900, 3 * u);
    bar(ctx, cx - sw / 2, by + 10 * u, sw, 4 * u, S.t / S.max, S.color);
    by += 30 * u;
  }
  // ---- Boss bars ----
  for (const b of run.bosses) {
    const bw = Math.min(cw * 0.5, 620 * u), bx = cx - bw / 2;
    txt(ctx, BOSSES[b.bossId].name, bx, by, 13 * u, b.color, 'left', 900);
    const pct = Math.max(0, b.hp / b.maxHp);
    txt(ctx, `${Math.ceil(pct * 100)}%`, bx + bw, by, 12 * u, '#ffffff', 'right');
    if (b.resist > 0) txt(ctx, 'OVERLOAD SHIELD · DAMAGE RESISTED', cx, by, 10 * u, Math.floor(run.realTime * 6) % 2 ? '#ffffff' : '#8fd8ff', 'center', 800);
    bar(ctx, bx, by + 10 * u, bw, 10 * u, pct, b.invuln || b.invulnT > 0 ? '#888' : b.color, 'rgba(255,255,255,0.1)');
    if (b.atk3) for (const f of (b.bossId === 'omega' ? [0.75, 0.5, 0.25] : [0.66, 0.33])) { ctx.fillStyle = '#04040d'; ctx.fillRect(bx + bw * f - 1.5 * u, by + 10 * u, 3 * u, 10 * u); }
    by += 36 * u;
  }

  // ---- Score / combo ----
  const rx = cw - pad;
  txt(ctx, Math.floor(run.score).toLocaleString('en-US'), rx, pad + xpH + 36 * u, 24 * u, '#ffffff', 'right', 900);
  txt(ctx, 'SCORE', rx, pad + xpH + 56 * u, 10 * u, 'rgba(255,255,255,0.5)', 'right');
  if (run.combo > 1) {
    const cm = run.comboMult;
    const col = cm >= 5 ? '#ff2b55' : cm >= 3 ? '#ffae00' : '#ffe23d';
    const pop = 1 + Math.max(0, run.comboT - 1.45) * 2;
    txt(ctx, `×${cm.toFixed(1)}`, rx, pad + xpH + 84 * u, 22 * u * pop, col, 'right', 900);
    txt(ctx, `${run.combo} COMBO`, rx, pad + xpH + 106 * u, 11 * u, col, 'right');
    bar(ctx, rx - 110 * u, pad + xpH + 116 * u, 110 * u, 3 * u, run.comboT / 1.6, col, 'rgba(255,255,255,0.1)', false);
  }
  if (run.mod) txt(ctx, run.modName || '', rx, ch - pad - 8 * u, 11 * u, '#ff4bd8', 'right');

  // ---- Inventory (bottom-left) ----
  const isz = 38 * u, gap = 6 * u;
  let ix = pad, iy = ch - pad - isz * 2 - gap - 12 * u;
  for (let i = 0; i < 6; i++) {
    const w = P.weapons[i];
    const x = ix + i * (isz + gap);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x, iy, isz, isz);
    ctx.strokeStyle = w ? (w.evo ? '#ffe23d' : rgba(WEAPONS[w.id].color, 0.6)) : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = w && w.evo ? 2 * u : 1 * u;
    ctx.strokeRect(x, iy, isz, isz);
    if (!w) continue;
    ctx.drawImage(icon('w', w.id, w.evo ? '#ffe23d' : WEAPONS[w.id].color, 64), x + 3 * u, iy + 3 * u, isz - 6 * u, isz - 6 * u);
    for (let l = 0; l < 5; l++) { ctx.fillStyle = l < w.level ? (w.evo ? '#ffe23d' : '#ffffff') : 'rgba(255,255,255,0.15)'; ctx.fillRect(x + 3 * u + l * (isz - 6 * u) / 5, iy + isz - 4 * u, (isz - 6 * u) / 5 - 1.5 * u, 2.5 * u); }
  }
  iy += isz + gap;
  const psz = 30 * u;
  for (let i = 0; i < 6; i++) {
    const p = P.passives[i];
    const x = ix + i * (psz + gap);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x, iy, psz, psz);
    ctx.strokeStyle = p ? rgba(PASSIVES[p.id].color, 0.5) : 'rgba(255,255,255,0.1)'; ctx.lineWidth = 1 * u;
    ctx.strokeRect(x, iy, psz, psz);
    if (!p) continue;
    ctx.drawImage(icon('p', p.id, PASSIVES[p.id].color, 64), x + 3 * u, iy + 3 * u, psz - 6 * u, psz - 6 * u);
    txt(ctx, String(p.level), x + psz - 3 * u, iy + psz - 6 * u, 9 * u, '#ffffff', 'right');
  }
  txt(ctx, `KILLS ${run.kills.toLocaleString()}`, ix, iy + psz + 14 * u, 11 * u, 'rgba(255,255,255,0.55)');
  if (run.coins) txt(ctx, `◆ ${run.coins}`, ix + 120 * u, iy + psz + 14 * u, 11 * u, '#ffd23b');

  // ---- Off-screen indicators ----
  const v = run.view;
  if (v) {
    const arrows = [];
    for (const b of run.bosses) arrows.push([b.x, b.y, b.color, 14]);
    for (const g of run.pickups) if (g.type === 'chest') arrows.push([g.x, g.y, '#ffe23d', 10]);
    for (const [x, y, col, s] of arrows) {
      const [sx, sy] = v.toScreen(x, y);
      const m = 40 * u;
      if (sx > m && sy > m && sx < cw - m && sy < ch - m) continue;
      const a = Math.atan2(sy - ch / 2, sx - cw / 2);
      const ax = clamp(sx, m, cw - m), ay = clamp(sy, m, ch - m);
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(s * u, 0); ctx.lineTo(-s * u * 0.7, s * u * 0.7); ctx.lineTo(-s * u * 0.7, -s * u * 0.7); ctx.fill();
      ctx.restore();
    }
  }

  // ---- Banners ----
  let smallY = run.banners.some((b) => !b.small && !b.big && !b.warn) ? ch * 0.24 + 70 * u : ch * 0.3;
  for (const b of run.banners) {
    const k = b.t / b.life;
    const fadeIn = Math.min(1, b.t * 6), fadeOut = Math.min(1, (b.life - b.t) * 3);
    const a = fadeIn * fadeOut;
    ctx.globalAlpha = a;
    if (b.warn) {
      const flick = Math.floor(b.t * 6) % 2 ? 1 : 0.6;
      ctx.fillStyle = `rgba(255,20,60,${0.18 * flick})`; ctx.fillRect(0, ch * 0.36, cw, ch * 0.2);
      ctx.fillStyle = '#ff2b55';
      for (let i = -1; i < cw / (40 * u) + 1; i++) { const x = i * 40 * u + (b.t * 120 * u) % (40 * u); ctx.beginPath(); ctx.moveTo(x, ch * 0.36); ctx.lineTo(x + 20 * u, ch * 0.36); ctx.lineTo(x + 10 * u, ch * 0.36 + 10 * u); ctx.lineTo(x - 10 * u, ch * 0.36 + 10 * u); ctx.fill(); ctx.beginPath(); ctx.moveTo(x, ch * 0.56); ctx.lineTo(x + 20 * u, ch * 0.56); ctx.lineTo(x + 10 * u, ch * 0.56 - 10 * u); ctx.lineTo(x - 10 * u, ch * 0.56 - 10 * u); ctx.fill(); }
      ctx.shadowColor = '#ff2b55'; ctx.shadowBlur = 30;
      txt(ctx, b.text, cw / 2, ch * 0.44, 64 * u * flick, '#ff2b55', 'center', 900);
      ctx.shadowBlur = 0;
      stxt(ctx, b.sub, cw / 2, ch * 0.51, 16 * u, '#ffffff', 'center', 700, 4 * u);
    } else if (b.big) {
      const sc = 1 + Math.max(0, 0.15 - b.t) * 4;
      band(ctx, cw, ch * 0.4 - 50 * u, (b.sub ? 116 : 96) * u);
      ctx.shadowColor = b.color; ctx.shadowBlur = 30;
      txt(ctx, b.text, cw / 2, ch * 0.4, 58 * u * sc, b.color, 'center', 900);
      ctx.shadowBlur = 0;
      if (b.sub) stxt(ctx, b.sub, cw / 2, ch * 0.4 + 46 * u, 16 * u, '#ffffff', 'center', 600, 4 * u);
    } else if (b.small) {
      stxt(ctx, b.text, cw / 2, smallY + (1 - fadeIn) * 20 * u, 22 * u, b.color, 'center', 900, 5 * u);
      if (b.sub) stxt(ctx, b.sub, cw / 2, smallY + 22 * u, 12 * u, '#ffffff', 'center', 700, 3 * u);
      smallY += 46 * u;
    } else {
      band(ctx, cw, ch * 0.24 - 32 * u, (b.sub ? 80 : 64) * u, 0.5);
      ctx.shadowColor = b.color; ctx.shadowBlur = 20;
      txt(ctx, b.text, cw / 2, ch * 0.24, 38 * u, b.color, 'center', 900);
      ctx.shadowBlur = 0;
      if (b.sub) stxt(ctx, b.sub, cw / 2, ch * 0.24 + 32 * u, 13 * u, '#ffffff', 'center', 700, 3 * u);
    }
    ctx.globalAlpha = 1;
  }

  if (Input.touch.enabled && run.state === 'play') drawTouch(run, ctx, dpr);

  // Tutorial hints during first run
  if (run.tutorial && run.state === 'play') {
    const tips = Input.lastDevice === 'touch' ? [
      [0, 6, 'Drag on the LEFT side to move. Drag on the RIGHT side to aim.'],
      [6, 12, 'Your weapon fires automatically and aims for you when you are not aiming.'],
      [12, 18, 'Tap DASH to dodge through danger. You are invincible while dashing.'],
      [18, 26, 'Collect XP crystals to level up and choose upgrades.'],
      [26, 34, 'Your ULTIMATE charges from kills. Tap ULT when it glows.'],
    ] : [
      [0, 6, 'Move with WASD or the arrow keys. Aim with the mouse.'],
      [6, 12, 'Your weapon fires automatically. Hold LEFT CLICK to focus fire.'],
      [12, 18, 'Press SPACE to dash through danger. You are invincible while dashing.'],
      [18, 26, 'Collect XP crystals to level up and choose upgrades.'],
      [26, 34, 'Your ULTIMATE charges from kills. Use it with RIGHT CLICK or E.'],
    ];
    for (const [a, b, s] of tips) {
      if (run.time >= a && run.time < b) {
        const k = Math.min(1, (run.time - a) * 3, (b - run.time) * 3);
        ctx.globalAlpha = k;
        ctx.font = `600 ${16 * u}px Rajdhani, sans-serif`;
        const w = ctx.measureText(s).width + 40 * u;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(cw / 2 - w / 2, ch * 0.78, w, 36 * u);
        ctx.strokeStyle = run.arena.c1; ctx.lineWidth = 1.5 * u; ctx.strokeRect(cw / 2 - w / 2, ch * 0.78, w, 36 * u);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(s, cw / 2, ch * 0.78 + 18 * u);
        ctx.globalAlpha = 1;
      }
    }
  }

  if (Save.data.settings.showFps) txt(ctx, `${fps} FPS  ${run.enemies.length}E ${run.bullets.length}B ${run.enemyBullets.length}EB ${run.fx.particles.list.length}P`, pad, ch - 8 * u, 10 * u, '#888');
}
