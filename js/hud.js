// In-game heads-up display drawn on the canvas in screen space.
import { TAU, clamp, fmtTime, fmtTimeMs, rgba } from './util.js';
import { drawIcon } from './fx.js';
import { bossPortrait } from './bossart.js';
import { WEAPONS } from './weapons.js';
import { PASSIVES, BOSSES, MUTATIONS } from './data.js';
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

const FONT = '"Chakra Petch", "Barlow Semi Condensed", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';
const BODY = '"Barlow Semi Condensed", sans-serif';
function txt(ctx, s, x, y, size, color, align = 'left', weight = 700, base = 'middle', fam = FONT) {
  ctx.font = `${Math.min(700, weight)} ${size}px ${fam}`;
  ctx.textAlign = align; ctx.textBaseline = base;
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}
// text with a dark outline so it stays readable over bright effects
function stxt(ctx, s, x, y, size, color, align = 'left', weight = 700, lw = 4) {
  ctx.font = `${Math.min(700, weight)} ${size}px ${FONT}`;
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
function bar(ctx, x, y, w, h, frac, color, bg = 'rgba(255,255,255,0.08)', glow = false, seg = 0) {
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 10; }
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.shadowBlur = 0;
  // segment gaps
  if (seg > 1) {
    ctx.fillStyle = 'rgba(5,6,11,0.9)';
    const gw = Math.max(1, h * 0.14);
    for (let i = 1; i < seg; i++) ctx.fillRect(Math.round(x + (w * i) / seg - gw / 2), y, gw, h);
  }
}
// Instrument panel: dark glass, hairline border, accent corner ticks.
function panel(ctx, x, y, w, h, u, tick = '#22e4ff') {
  ctx.fillStyle = 'rgba(6,8,15,0.72)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(214,226,255,0.12)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = tick; const t = 10 * u, k = Math.max(1, 1.2 * u);
  ctx.fillRect(x, y, t, k); ctx.fillRect(x, y, k, t);
  ctx.fillRect(x + w - t, y + h - k, t, k); ctx.fillRect(x + w - k, y + h - t, k, t);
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
    ctx.font = `700 ${Math.round(b.r * (b.label === 'II' ? 0.75 : 0.36))}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
  const xpH = 5 * u;
  bar(ctx, 0, 0, cw, xpH, P.xp / P.xpNext, '#3dc8ff', 'rgba(61,200,255,0.1)', true);
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(cw * clamp(P.xp / P.xpNext, 0, 1) - 2 * u, 0, 2 * u, xpH);
  txt(ctx, `LV ${P.level}`, cw - pad, xpH + 14 * u, 13 * u, '#3dc8ff', 'right', 700, 'middle', MONO);

  // ---- HP ----
  const hx = pad, hy = pad + xpH;
  const hw = 250 * u, hh = 12 * u;
  panel(ctx, hx - 10 * u, hy - 10 * u, hw + 20 * u, hh + 68 * u, u, run.ship.color);
  // recent damage shows as a white ghost bar that drains after the hit
  run.hpGhost = Math.max(hpFrac, (run.hpGhost === undefined ? hpFrac : run.hpGhost) - 0.4 / 60);
  txt(ctx, 'HULL', hx, hy + 4 * u, 10 * u, 'rgba(214,226,255,0.55)', 'left', 500, 'middle', MONO);
  txt(ctx, `${Math.ceil(P.hp)}`, hx + hw - 38 * u, hy + 4 * u, 13 * u, hpFrac < 0.3 ? '#ff3d5e' : '#ffffff', 'right', 700, 'middle', MONO);
  txt(ctx, `/${st.maxHp}`, hx + hw, hy + 4 * u, 10 * u, 'rgba(214,226,255,0.5)', 'right', 500, 'middle', MONO);
  const hby = hy + 13 * u;
  ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(hx, hby, hw, hh);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(hx, hby, hw * clamp(run.hpGhost, 0, 1), hh);
  bar(ctx, hx, hby, hw, hh, hpFrac, hpFrac < 0.3 ? '#ff3d5e' : '#3dff9e', 'rgba(0,0,0,0)', false, Math.min(20, Math.round(st.maxHp / 10)));
  // dash pips
  const dy = hby + hh + 12 * u;
  txt(ctx, 'DASH', hx, dy + 4 * u, 10 * u, 'rgba(214,226,255,0.55)', 'left', 500, 'middle', MONO);
  for (let i = 0; i < st.dashMax; i++) {
    const x = hx + 44 * u + i * 30 * u;
    const full = i < P.dashCharges;
    const frac = full ? 1 : (i === P.dashCharges ? P.dashT / st.dashCd : 0);
    // chevron pip
    ctx.save(); ctx.translate(x, dy - 1 * u);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18 * u, 0); ctx.lineTo(24 * u, 5 * u); ctx.lineTo(18 * u, 10 * u); ctx.lineTo(0, 10 * u); ctx.lineTo(6 * u, 5 * u); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    ctx.clip(); ctx.fillStyle = full ? run.ship.color : rgba(run.ship.color, 0.45); ctx.fillRect(0, 0, 24 * u * frac, 10 * u);
    ctx.restore();
  }
  // ult meter
  const uy = dy + 16 * u;
  const ready = P.ult >= 100;
  const locked = P.ultLock > 0;
  // while the post-ult cooldown runs, the label becomes a countdown and the bar dims
  txt(ctx, locked ? `ULT ${Math.ceil(P.ultLock)}s` : 'ULT', hx, uy + 4 * u, 10 * u, ready ? '#ffd23b' : locked ? '#ff8a5c' : 'rgba(214,226,255,0.55)', 'left', 500, 'middle', MONO);
  if (locked) ctx.globalAlpha = 0.4;
  bar(ctx, hx + 44 * u, uy, hw - 44 * u, 8 * u, P.ult / 100, ready ? '#ffd23b' : '#b34dff', 'rgba(255,255,255,0.07)', ready, 10);
  ctx.globalAlpha = 1;
  if (ready) {
    const k = 0.65 + 0.35 * Math.sin(run.realTime * 8);
    ctx.globalAlpha = k;
    txt(ctx, `${run.ship.ult.name} READY`, hx, uy + 22 * u, 12 * u, '#ffd23b');
    txt(ctx, Input.lastDevice === 'pad' ? 'Y / RB' : Input.lastDevice === 'touch' ? 'TAP ULT' : 'RMB / E', hx + hw, uy + 22 * u, 10 * u, 'rgba(255,210,59,0.8)', 'right', 500, 'middle', MONO);
    ctx.globalAlpha = 1;
  }

  // ---- Co-op partner ----
  if (run.multi && !run.duel) {
    const Q = run.players.find((x) => x !== P);
    const qy = hy + hh + 70 * u, qf = Q.down ? 0 : clamp(Q.hp / Q.st.maxHp, 0, 1);
    panel(ctx, hx - 10 * u, qy - 8 * u, hw + 20 * u, 34 * u, u, Q.ship.color);
    txt(ctx, Q.name, hx, qy + 3 * u, 11 * u, Q.ship.color, 'left', 700, 'middle', MONO);
    txt(ctx, Q.down ? 'DOWN' : `${Math.ceil(Q.hp)}/${Q.st.maxHp}`, hx + hw, qy + 3 * u, 10 * u, Q.down ? '#ff3d5e' : 'rgba(214,226,255,0.7)', 'right', 600, 'middle', MONO);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(hx, qy + 12 * u, hw, 6 * u);
    ctx.fillStyle = Q.down ? '#ff3d5e' : qf < 0.3 ? '#ff3d5e' : '#3dff9e'; ctx.fillRect(hx, qy + 12 * u, hw * (Q.down ? Math.min(1, Q.reviveT / 3) : qf), 6 * u);
    if (P.down && run.state === 'play') {
      const k = 0.7 + 0.3 * Math.sin(run.realTime * 4);
      ctx.globalAlpha = k;
      txt(ctx, 'YOU ARE DOWN', cw / 2, ch * 0.68, 22 * u, '#ff3d5e', 'center', 700, 'middle');
      ctx.globalAlpha = 1;
      txt(ctx, `${Q.name} can revive you by flying close for 3 seconds`, cw / 2, ch * 0.68 + 24 * u, 13 * u, 'rgba(214,226,255,0.8)', 'center', 500, 'middle');
    }
  }
  if (run.net && run.net.stallT > 0.6 && run.state !== 'ended') {
    panel(ctx, cw / 2 - 150 * u, ch * 0.3 - 22 * u, 300 * u, 44 * u, u, '#ff9a3d');
    txt(ctx, 'WAITING FOR PARTNER' + '.'.repeat(1 + Math.floor(run.realTime * 2 + run.net.stallT * 2) % 3), cw / 2, ch * 0.3, 15 * u, '#ff9a3d', 'center', 700, 'middle', MONO);
  }
  if (run.net && run.net.desync) txt(ctx, 'SYNC ERROR · the two games have drifted apart', cw / 2, ch - 14 * u, 11 * u, '#ff3d5e', 'center', 600, 'middle', MONO);

  // ---- Duel scoreboard: both hulls, rounds won, count-in ----
  if (run.duel) {
    const bw = Math.min(300 * u, cw * 0.28), by = pad + xpH + 58 * u, gap2 = 70 * u, cx0 = cw / 2;
    run.players.forEach((Q, i) => {
      const left = i === 0, x0 = left ? cx0 - gap2 / 2 - bw : cx0 + gap2 / 2, f = clamp(Q.hp / Q.st.maxHp, 0, 1);
      panel(ctx, x0 - 8 * u, by - 22 * u, bw + 16 * u, 44 * u, u, Q.ship.color);
      txt(ctx, Q.name + (Q.idx === run.local ? ' (YOU)' : ''), left ? x0 : x0 + bw, by - 9 * u, 11 * u, Q.ship.color, left ? 'left' : 'right', 700, 'middle', MONO);
      txt(ctx, Math.round(f * 100) + '%', left ? x0 + bw : x0, by - 9 * u, 11 * u, 'rgba(214,226,255,0.8)', left ? 'right' : 'left', 600, 'middle', MONO);
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x0, by + 2 * u, bw, 9 * u);
      ctx.fillStyle = f < 0.3 ? '#ff3d5e' : Q.ship.color;
      const fw = bw * f; ctx.fillRect(left ? x0 + bw - fw : x0, by + 2 * u, fw, 9 * u);
      for (let k = 0; k < 2; k++) { ctx.fillStyle = k < run.duelWins[i] ? '#ffd23b' : 'rgba(255,255,255,0.15)'; const px = left ? cx0 - gap2 / 2 + 8 * u + k * 12 * u : cx0 + gap2 / 2 - 16 * u - k * 12 * u; ctx.fillRect(px, by + 16 * u, 8 * u, 4 * u); }
    });
    txt(ctx, 'R' + run.round, cx0, by, 14 * u, '#ffffff', 'center', 700, 'middle', MONO);
    if (run.duelCount > 0 && run.state === 'play') stxt(ctx, String(Math.ceil(run.duelCount)), cx0, ch * 0.42, 72 * u, '#ffffff', 'center', 700, 6 * u);
    if (P.stunT > 0) stxt(ctx, 'FROZEN', cx0, ch * 0.62, 22 * u, '#39ff88', 'center', 700, 4 * u);
    else if (P.slowT > 0) stxt(ctx, 'SLOWED', cx0, ch * 0.62, 22 * u, '#c03dff', 'center', 700, 4 * u);
  }

  // ---- Timer & timeline ----
  const cx = cw / 2;
  let timerText = fmtTime(run.time);
  if (run.mode === 'bossrush') timerText = fmtTimeMs(run.time);
  txt(ctx, timerText, cx, pad + xpH + 14 * u, 28 * u, '#ffffff', 'center', 700, 'middle', MONO);
  if (run.mode === 'main' || run.mode === 'daily' || run.mode === 'gauntlet') {
    const tw = 300 * u, tx = cx - tw / 2, ty = pad + xpH + 36 * u;
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(tx, ty, tw, 3 * u);
    ctx.fillStyle = run.time > 240 ? '#ff2b55' : run.arena.c1; ctx.fillRect(tx, ty, tw * clamp(run.time / 300, 0, 1), 3 * u);
    for (const [t, final] of [[90, 0], [180, 0], [240, 1]]) {
      const x = tx + tw * t / 300;
      ctx.fillStyle = run.time >= t ? 'rgba(255,255,255,0.35)' : final ? '#ff2b55' : '#ffae00';
      ctx.beginPath(); ctx.moveTo(x, ty - 4 * u); ctx.lineTo(x + 5 * u, ty + 2 * u); ctx.lineTo(x, ty + 8 * u); ctx.lineTo(x - 5 * u, ty + 2 * u); ctx.fill();
    }
    if (run.time > 240 && !run.finalKilled) {
      const left = Math.max(0, 300 - run.time);
      txt(ctx, `CORE OVERLOAD IN ${left.toFixed(1)}s`, cx, ty + 18 * u, 12 * u, left < 15 && Math.floor(run.realTime * 4) % 2 ? '#ffffff' : '#ff2b55', 'center');
    }
    if (run.mode === 'gauntlet' && !(run.time > 240 && !run.finalKilled)) txt(ctx, `STAGE ${run.gStage + 1}/6 · TOTAL ${fmtTime(run.gTime + run.time)}`, cx, ty + 18 * u, 11 * u, 'rgba(255,255,255,0.6)', 'center');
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
    stxt(ctx, `${S.name}  ${Math.ceil(S.t)}s`, cx, by, 13 * u, blink ? '#ffffff' : S.color, 'center', 700, 3 * u);
    bar(ctx, cx - sw / 2, by + 10 * u, sw, 4 * u, S.t / S.max, S.color);
    by += 30 * u;
  }
  // ---- Boss bars ----
  for (const b of run.bosses) {
    const bw = Math.min(cw * 0.5, 620 * u), bx = cx - bw / 2;
    txt(ctx, BOSSES[b.bossId].name, bx, by, 13 * u, b.color, 'left', 700);
    const pct = Math.max(0, b.hp / b.maxHp);
    txt(ctx, `${Math.ceil(pct * 100)}%`, bx + bw, by, 12 * u, '#ffffff', 'right');
    if (b.resist > 0) txt(ctx, 'OVERLOAD SHIELD · DAMAGE RESISTED', cx, by, 10 * u, Math.floor(run.realTime * 6) % 2 ? '#ffffff' : '#8fd8ff', 'center', 800);
    bar(ctx, bx, by + 10 * u, bw, 10 * u, pct, b.invuln || b.invulnT > 0 ? '#888' : b.color, 'rgba(255,255,255,0.1)');
    if (b.atk3) for (const f of (b.bossId === 'omega' ? [0.75, 0.5, 0.25] : [0.66, 0.33])) { ctx.fillStyle = '#04040d'; ctx.fillRect(bx + bw * f - 1.5 * u, by + 10 * u, 3 * u, 10 * u); }
    by += 36 * u;
  }

  // ---- Score / combo ----
  const rx = cw - pad;
  txt(ctx, Math.floor(run.score).toLocaleString('en-US'), rx, pad + xpH + 36 * u, 24 * u, '#ffffff', 'right', 700, 'middle', MONO);
  txt(ctx, 'SCORE', rx, pad + xpH + 56 * u, 10 * u, 'rgba(214,226,255,0.5)', 'right', 500, 'middle', MONO);
  if (run.combo > 1) {
    const cm = run.comboMult;
    const col = cm >= 5 ? '#ff2b55' : cm >= 3 ? '#ffae00' : '#ffe23d';
    const pop = 1 + Math.max(0, run.comboT - 1.45) * 2;
    txt(ctx, `×${cm.toFixed(1)}`, rx, pad + xpH + 84 * u, 22 * u * pop, col, 'right', 700, 'middle', MONO);
    txt(ctx, `${run.combo} COMBO`, rx, pad + xpH + 106 * u, 11 * u, col, 'right', 600);
    bar(ctx, rx - 110 * u, pad + xpH + 116 * u, 110 * u, 3 * u, run.comboT / 1.6, col, 'rgba(255,255,255,0.1)', false);
  }
  if (run.mod) txt(ctx, run.modName || '', rx, ch - pad - 8 * u, 11 * u, '#ff4bd8', 'right');
  if (run.heat) txt(ctx, 'HEAT ' + run.heat, rx, ch - pad - (run.mod ? 24 : 8) * u, 11 * u, '#ff7b1c', 'right');
  if (run.threat > 0) {
    // Threat meter under the score: pips fill toward the next step, pulses red at high Threat
    const ty2 = pad + xpH + (run.combo > 1 ? 134 : 78) * u, hot = run.threat >= 4;
    const col = hot ? `rgba(255,43,85,${0.75 + 0.25 * Math.sin(run.realTime * 6)})` : '#ff7b5a';
    txt(ctx, `THREAT ${run.threat}`, rx, ty2, 14 * u, col, 'right', 700, 'middle', MONO);
    txt(ctx, `+${run.threat * 10}% SCORE`, rx, ty2 + 16 * u, 9 * u, 'rgba(255,170,170,0.6)', 'right', 600, 'middle', MONO);
  }
  if (run.overtime > 0) {
    const oy = ch - pad - ((run.mod ? 16 : 0) + (run.heat ? 16 : 0) + 8) * u - 18 * u;
    txt(ctx, `OVERTIME ×${Math.pow(1.16, run.overtime) < 1e4 ? Math.pow(1.16, run.overtime).toFixed(1) : Math.round(Math.pow(1.16, run.overtime)).toExponential(1)}`, rx, oy, 12 * u, `rgba(255,43,85,${0.8 + 0.2 * Math.sin(run.realTime * 5)})`, 'right', 700, 'middle', MONO);
  }
  if (run.mutCount) {
    // active enemy mutations, newest ranks shown with their level
    let my = pad + xpH + (run.combo > 1 ? 134 : 78) * u + (run.threat > 0 ? 36 : 0) * u;
    txt(ctx, `MUTATIONS ${run.mutCount}`, rx, my, 10 * u, 'rgba(214,226,255,0.55)', 'right', 600, 'middle', MONO);
    for (const id in run.mut) {
      my += 13 * u;
      const M = MUTATIONS[id];
      txt(ctx, M.name + (run.mut[id] > 1 ? ' ' + run.mut[id] : ''), rx, my, 10 * u, M.color, 'right', 700, 'middle', MONO);
    }
  }

  // ---- Inventory (bottom-left) ----
  const isz = 38 * u, gap = 6 * u;
  let ix = pad, iy = ch - pad - isz * 2 - gap - 12 * u;
  for (let i = 0; i < 6; i++) {
    const w = P.weapons[i];
    const x = ix + i * (isz + gap);
    ctx.fillStyle = 'rgba(6,8,15,0.72)'; ctx.fillRect(x, iy, isz, isz);
    ctx.strokeStyle = w ? (w.asc ? '#ffd23b' : w.fused ? (w.evo ? '#ff3bd4' : 'rgba(255,59,212,0.45)') : w.evo ? '#ffd23b' : rgba(WEAPONS[w.id].color, 0.45)) : 'rgba(214,226,255,0.1)';
    ctx.lineWidth = w && w.evo ? 2 * u : 1 * u;
    ctx.strokeRect(x, iy, isz, isz);
    if (!w) continue;
    ctx.drawImage(icon('w', w.id, w.evo ? '#ffe23d' : WEAPONS[w.id].color, 64), x + 3 * u, iy + 3 * u, isz - 6 * u, isz - 6 * u);
    if (w.fused) { ctx.fillStyle = 'rgba(6,8,15,0.9)'; ctx.fillRect(x + isz * 0.5, iy, isz * 0.5, isz * 0.5); ctx.drawImage(icon('w', w.fused, '#ff9bf0', 64), x + isz * 0.52, iy + 1 * u, isz * 0.46, isz * 0.46); }
    for (let l = 0; l < 5; l++) { ctx.fillStyle = l < (w.lb || 0) ? '#ff2b55' : l < w.level ? (w.evo ? '#ffe23d' : '#ffffff') : 'rgba(255,255,255,0.15)'; ctx.fillRect(x + 3 * u + l * (isz - 6 * u) / 5, iy + isz - 4 * u, (isz - 6 * u) / 5 - 1.5 * u, 2.5 * u); }
    if ((w.lb || 0) > 5) txt(ctx, 'LB' + w.lb, x + isz - 3 * u, iy + 8 * u, 9 * u, '#ff2b55', 'right', 700, 'middle', MONO);
  }
  iy += isz + gap;
  const psz = 30 * u;
  for (let i = 0; i < 6; i++) {
    const p = P.passives[i];
    const x = ix + i * (psz + gap);
    ctx.fillStyle = 'rgba(6,8,15,0.72)'; ctx.fillRect(x, iy, psz, psz);
    ctx.strokeStyle = p ? rgba(PASSIVES[p.id].color, 0.4) : 'rgba(214,226,255,0.08)'; ctx.lineWidth = 1 * u;
    ctx.strokeRect(x, iy, psz, psz);
    if (!p) continue;
    ctx.drawImage(icon('p', p.id, PASSIVES[p.id].color, 64), x + 3 * u, iy + 3 * u, psz - 6 * u, psz - 6 * u);
    txt(ctx, String(p.level), x + psz - 3 * u, iy + psz - 6 * u, 9 * u, '#ffffff', 'right', 700, 'middle', MONO);
  }
  txt(ctx, `KILLS ${run.kills.toLocaleString()}`, ix, iy + psz + 14 * u, 11 * u, 'rgba(214,226,255,0.55)', 'left', 500, 'middle', MONO);
  if (run.coins) {
    const cx2 = ix + 120 * u, cy2 = iy + psz + 14 * u;
    ctx.save(); ctx.translate(cx2, cy2); ctx.rotate(Math.PI / 4); ctx.strokeStyle = '#ffd23b'; ctx.lineWidth = 1.6 * u; ctx.strokeRect(-3 * u, -3 * u, 6 * u, 6 * u); ctx.restore();
    txt(ctx, `${run.coins}`, cx2 + 9 * u, cy2, 11 * u, '#ffd23b', 'left', 700, 'middle', MONO);
  }

  // ---- Off-screen indicators ----
  const v = run.view;
  if (v) {
    const arrows = [];
    for (const b of run.bosses) arrows.push([b.x, b.y, b.color, 14]);
    for (const g of run.pickups) if (g.type === 'chest') arrows.push([g.x, g.y, '#ffe23d', 10]);
    for (const c of run.crates || []) arrows.push([c.x, c.y, '#ffae00', 8]);
    if (run.player.hp < run.player.st.maxHp * 0.6) for (const g of run.pickups) if (g.type === 'heal') arrows.push([g.x, g.y, '#3dff9e', 9]);
    if (run.multi) for (const Q of run.players) if (Q !== run.player) arrows.push([Q.x, Q.y, Q.down ? '#ff3d5e' : Q.ship.color, Q.down ? 15 : 12]);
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
    if (b.intro) {
      drawBossIntro(ctx, b, cw, ch, u);
    } else if (b.warn) {
      const flick = Math.floor(b.t * 6) % 2 ? 1 : 0.6;
      ctx.fillStyle = `rgba(255,20,60,${0.18 * flick})`; ctx.fillRect(0, ch * 0.36, cw, ch * 0.2);
      ctx.fillStyle = '#ff2b55';
      for (let i = -1; i < cw / (40 * u) + 1; i++) { const x = i * 40 * u + (b.t * 120 * u) % (40 * u); ctx.beginPath(); ctx.moveTo(x, ch * 0.36); ctx.lineTo(x + 20 * u, ch * 0.36); ctx.lineTo(x + 10 * u, ch * 0.36 + 10 * u); ctx.lineTo(x - 10 * u, ch * 0.36 + 10 * u); ctx.fill(); ctx.beginPath(); ctx.moveTo(x, ch * 0.56); ctx.lineTo(x + 20 * u, ch * 0.56); ctx.lineTo(x + 10 * u, ch * 0.56 - 10 * u); ctx.lineTo(x - 10 * u, ch * 0.56 - 10 * u); ctx.fill(); }
      ctx.shadowColor = '#ff2b55'; ctx.shadowBlur = 30;
      txt(ctx, b.text, cw / 2, ch * 0.44, 64 * u * flick, '#ff2b55', 'center', 700);
      ctx.shadowBlur = 0;
      stxt(ctx, b.sub, cw / 2, ch * 0.51, 16 * u, '#ffffff', 'center', 700, 4 * u);
    } else if (b.big) {
      const sc = 1 + Math.max(0, 0.15 - b.t) * 4;
      band(ctx, cw, ch * 0.4 - 50 * u, (b.sub ? 116 : 96) * u);
      ctx.shadowColor = b.color; ctx.shadowBlur = 30;
      txt(ctx, b.text, cw / 2, ch * 0.4, 58 * u * sc, b.color, 'center', 700);
      ctx.shadowBlur = 0;
      if (b.sub) stxt(ctx, b.sub, cw / 2, ch * 0.4 + 46 * u, 16 * u, '#ffffff', 'center', 600, 4 * u);
    } else if (b.small) {
      stxt(ctx, b.text, cw / 2, smallY + (1 - fadeIn) * 20 * u, 22 * u, b.color, 'center', 700, 5 * u);
      if (b.sub) stxt(ctx, b.sub, cw / 2, smallY + 22 * u, 12 * u, '#ffffff', 'center', 700, 3 * u);
      smallY += 46 * u;
    } else {
      band(ctx, cw, ch * 0.24 - 32 * u, (b.sub ? 80 : 64) * u, 0.5);
      ctx.shadowColor = b.color; ctx.shadowBlur = 20;
      txt(ctx, b.text, cw / 2, ch * 0.24, 38 * u, b.color, 'center', 700);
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
      [34, 42, 'Shoot or ram orange SUPPLY CRATES for repair kits, magnets and bombs.'],
    ] : [
      [0, 6, 'Move with WASD or the arrow keys. Aim with the mouse.'],
      [6, 12, 'Your weapon fires automatically. Hold LEFT CLICK to focus fire.'],
      [12, 18, 'Press SPACE to dash through danger. You are invincible while dashing.'],
      [18, 26, 'Collect XP crystals to level up and choose upgrades.'],
      [26, 34, 'Your ULTIMATE charges from kills. Use it with RIGHT CLICK or E.'],
      [34, 42, 'Shoot or ram orange SUPPLY CRATES for repair kits, magnets and bombs.'],
    ];
    for (const [a, b, s] of tips) {
      if (run.time >= a && run.time < b) {
        const k = Math.min(1, (run.time - a) * 3, (b - run.time) * 3);
        ctx.globalAlpha = k;
        ctx.font = `500 ${17 * u}px ${BODY}`;
        const w = ctx.measureText(s).width + 40 * u;
        panel(ctx, cw / 2 - w / 2, ch * 0.78, w, 36 * u, u, run.arena.c1);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(s, cw / 2, ch * 0.78 + 18 * u);
        ctx.globalAlpha = 1;
      }
    }
  }

  if (Save.data.settings.showFps) txt(ctx, `${fps} FPS  ${run.enemies.length}E ${run.bullets.length}B ${run.enemyBullets.length}EB ${run.fx.particles.list.length}P`, pad, ch - 8 * u, 10 * u, '#888');
}

// ---- boss intro card: a slab slides in from the left with the boss portrait, tag, name and title ----
const introImgs = new Map();
function introImg(b) {
  let im = introImgs.get(b.bossId);
  if (!im) { im = new Image(); im.src = bossPortrait(b.bossId, b.color, b.color2, 256); introImgs.set(b.bossId, im); }
  return im.complete && im.naturalWidth ? im : null;
}
function drawBossIntro(ctx, b, cw, ch, u) {
  const tIn = Math.min(1, b.t / 0.35), ease = 1 - Math.pow(1 - tIn, 3);
  const out = Math.max(0, (b.t - (b.life - 0.4)) / 0.4);
  const H = 150 * u, y = ch * 0.36 - H / 2, slide = (1 - ease) * -cw + out * cw;
  ctx.save();
  ctx.translate(slide, 0);
  // slab with a skewed leading edge
  ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw * 0.78, y); ctx.lineTo(cw * 0.78 - 40 * u, y + H); ctx.lineTo(0, y + H); ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, cw * 0.78, 0);
  g.addColorStop(0, 'rgba(4,4,16,0.92)'); g.addColorStop(1, 'rgba(4,4,16,0.55)');
  ctx.fillStyle = g; ctx.fill();
  ctx.fillStyle = b.color; ctx.fillRect(0, y, cw * 0.78, 3 * u); ctx.fillRect(0, y + H - 3 * u, cw * 0.78 - 40 * u, 3 * u);
  // portrait
  const im = introImg(b), ps = H * 1.25, px = cw * 0.5 - 300 * u;
  if (im) { ctx.globalAlpha *= 0.95; ctx.drawImage(im, px - ps / 2, y + H / 2 - ps / 2, ps, ps); ctx.globalAlpha /= 0.95; }
  const tx = px + ps * 0.45;
  stxt(ctx, b.tag, tx, y + 30 * u, 13 * u, b.tag.includes('FINAL') ? '#ff2b55' : '#ffd23b', 'left', 700, 4 * u);
  ctx.shadowColor = b.color; ctx.shadowBlur = 26;
  txt(ctx, b.text, tx, y + H * 0.54, 54 * u * (1 + Math.max(0, 0.12 - (b.t - 0.3)) * 3), b.color, 'left', 700);
  ctx.shadowBlur = 0;
  if (b.sub) stxt(ctx, b.tag.includes('FINAL') ? b.sub.toUpperCase() : b.sub, tx, y + H - 26 * u, 15 * u, '#ffffff', 'left', 600, 4 * u);
  ctx.restore();
}
