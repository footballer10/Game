// DOM-based menus and overlays.
import { ARENAS, SHIPS, DIFFICULTIES, DIFF_ORDER, PASSIVES, ENEMIES, BOSSES, LAB, labCost, ACHIEVEMENTS, MODIFIERS, W_AFFIXES, FACTION_TRAITS, factionName, TIPS, shipById, arenaById, ENDLESS_MARKS, MODULES, RELICS, APEX, MUTATIONS, HEAT_RULES, HEAT_MAX, heatOf, heatKey, heatScore, heatShards, SKINS, ALT_ULT, ALT_ULT_LEVEL, ultById, masteryLevel, masteryNeed, MASTERY_MAX, masteryPrestige, prestigeTitle, prestigeShardBonus, PRESTIGE_XP, skinOk, LAB_OC, OC_MAX, ocCost } from './data.js';
import { WEAPONS, WEAPON_IDS, LB_MAX, LB_PER, lbBonus } from './weapons.js';
import { FUSIONS, FUSION_EVO, fusionPassives } from './fusions.js';
import { ASCENDED } from './ascended.js';
import { featOn, featNeed, nextFeature, FEATURES } from './unlocks.js';
import { HEAT_MAPS, LADDER_BOARD, LADDER_MAX, heatRec, heatTotal, mapsAtMax, heatOfEntry, postHeatRecords } from './heatboard.js';
import { ELEMENTS, WEAPON_ELEM, weaponElements, elementCounts, passiveElement, synMul } from './elements.js';
import { Save } from './save.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Leaderboard, boardKey } from './leaderboard.js';
import { Missions, ALL_BONUS } from './missions.js';
import { glowSprite, iconURL, withScale } from './fx.js';
import { shipSprite, enemySprite } from './art.js';
import { bossPortrait } from './bossart.js';
import { ico } from './icons.js';
import { toggleFullscreen, isFullscreen } from './screen.js';
import { Floor } from './backdrop.js';
import { Coop } from './coop.js';
import { AI_LEVELS, DUEL_WEAPONS, DUEL_PASSIVES, DUEL_PASSIVE_IDS, DUEL_HP, cleanLoadout, loadoutFusion, evolvesIn, aiLoadout } from './duel.js';
const SH = ico('shard', 'i-shard');
const LOCK = ' ' + ico('lock');
const CHK = ' ' + ico('check', 'i-inline');
import { fmtTime, fmtTimeMs, fmtNum, fmtScore, escapeHtml, todayKey, pick } from './util.js';

const root = () => document.getElementById('ui');
let App = null;
let keyHandler = null;
let cardFocus = -1;

// ---------- element / affix helpers ----------
// element tags and synergy hints only show once synergy is unlocked for the pilot in this run
const synOn = (run) => !run || !run.feat || run.feat('synergy');
const elemTag = (e) => `<span class="elem" style="--ec:${ELEMENTS[e].color}">${ELEMENTS[e].name}</span>`;
const pctSyn = (n) => Math.round((synMul(n) - 1) * 100);
// what picking up weapon id would do to your element synergy
function weaponSynHint(P, id) {
  const e = WEAPON_ELEM[id], has = P.weapons.some((w) => w.id === id);
  const n = (elementCounts(P.weapons)[e] || 0) + (has ? 0 : 1);
  const ps = ELEMENTS[e].passives.map((p) => PASSIVES[p].name).join(' and ');
  if (!has && n >= 2 && synMul(n) > synMul(n - 1)) return `<div class="hint syn" style="--ec:${ELEMENTS[e].color}">${elemTag(e)} ×${n}: ${ps} +${pctSyn(n)}%</div>`;
  return `<div class="hint syn" style="--ec:${ELEMENTS[e].color}">${elemTag(e)} ${n >= 2 ? `×${n} · ${ps} +${pctSyn(n)}%` : `· synergy with ${ps}`}</div>`;
}
function passiveSynHint(P, id) {
  const e = passiveElement(id);
  if (!e) return '';
  const n = elementCounts(P.weapons)[e] || 0;
  return `<div class="hint syn" style="--ec:${ELEMENTS[e].color}">${elemTag(e)} ${n >= 2 ? `synergy active: +${pctSyn(n)}% stronger` : `+40% with 2 ${ELEMENTS[e].name} weapons, +75% with 3`}</div>`;
}
function synRow(P) {
  const c = elementCounts(P.weapons), on = Object.keys(c).filter((e) => c[e] >= 2);
  if (!on.length) return '';
  return `<div class="syn-row">${on.map((e) => `<span>${elemTag(e)} ×${c[e]} · ${ELEMENTS[e].passives.map((p) => PASSIVES[p].name).join(', ')} +${pctSyn(c[e])}%</span>`).join('')}</div>`;
}
// ---------- Heat records ----------
const pilotName = () => (Save.data.name || '').trim().slice(0, 12) || 'PILOT-' + Save.data.pid.slice(0, 4).toUpperCase();
function heatRecords(hm) {
  const s = Save.data;
  if (!s.heatOn) return `<div class="heat-recs"><div class="hint">Win any run on Nightmare to unlock Heat. Your best Heat clear on every map is recorded here.</div></div>`;
  const total = heatTotal(), mx = mapsAtMax();
  const chip = (m) => {
    const h = heatRec(m.key), t = (s.heatTime || {})[m.key], sid = (s.heatShip || {})[m.key], sh = sid ? SHIPS.find((x) => x.id === sid) : null;
    const info = [t ? fmtTime(t) : '', sh ? `<em style="color:${sh.color}">${sh.name}</em>` : ''].filter(Boolean).join(' · ');
    return `<div class="hrec ${hm === m ? 'sel' : ''} ${h >= HEAT_MAX ? 'max' : ''}" style="--hc:${m.color}"><span class="hn">${m.name}</span><b>${h ? h : '–'}${h >= HEAT_MAX ? '<i>MAX</i>' : ''}</b><span class="ht">${h ? info || 'cleared' : 'no clear yet'}</span></div>`;
  };
  return `<div class="heat-recs">
    <div class="hlad"><span>YOUR HEAT TOTAL</span><b>${total}<small>/ ${LADDER_MAX}</small></b><span>${mx} of ${ARENAS.length} arenas cleared at max Heat (${HEAT_MAX})</span></div>
    <div class="hgrid">${HEAT_MAPS.map(chip).join('')}</div>
    <div class="hint">The Heat Ladder adds up your best Heat on all six arenas. Each map board ranks the highest Heat cleared, then the fastest clear${hm && hm.longer ? ' (longest survival in Endless, which counts as a clear at 10:00)' : ''}. Records post under your pilot name, <b>${escapeHtml(pilotName())}</b>.</div>
  </div>`;
}
function heatTable(key, entries) {
  if (!entries.length) return '<div class="empty">No Heat clears posted yet. Be the first!</div>';
  const ladder = key === LADDER_BOARD, myName = (Save.data.name || '').toLowerCase();
  return `<table class="lb heat-lb"><tr><th>#</th><th>PILOT</th>${ladder ? `<th>ARENAS AT MAX</th><th style="text-align:right">HEAT TOTAL</th>` : `<th>SHIP</th><th>${key === 'heat_endless' ? 'SURVIVED' : 'CLEAR TIME'}</th><th style="text-align:right">HEAT</th>`}</tr>
    ${entries.map((e, i) => {
      const sh = SHIPS.find((x) => x.id === e.ship), h = heatOfEntry(e);
      const me = e.mine || (e.pid && e.pid === Save.data.pid) || (!e.pid && myName && String(e.name).toLowerCase() === myName);
      return `<tr class="${me ? 'me' : ''}"><td class="rank">${i + 1}</td><td class="nm">${escapeHtml(e.name)}</td>${ladder
        ? `<td>${e.maps || 0} / ${ARENAS.length}</td><td class="num hv">${h}<small> / ${LADDER_MAX}</small></td>`
        : `<td style="color:${sh ? sh.color : 'var(--dim)'}">${sh ? sh.name : '–'}</td><td>${e.time ? fmtTime(e.time) : '–'}</td><td class="num hv">${h}${h >= HEAT_MAX ? ' <span class="gold">MAX</span>' : ''}</td>`}</tr>`;
    }).join('')}</table>`;
}
const affixLine = (w) => (w.affix && W_AFFIXES[w.affix] ? `AFFIX · ${W_AFFIXES[w.affix].name.toUpperCase()}: ${W_AFFIXES[w.affix].desc}` : null);

// ---------- image helpers ----------
const imgCache = new Map();
// Renders a game sprite into a data URL at 2x for crisp menu images.
// zoom > 1 enlarges the subject (its outer glow may be cropped), baked at a matching scale so it stays sharp.
function bakeURL(key, size, rot, make, zoom = 1) {
  if (imgCache.has(key)) return imgCache.get(key);
  const px = size * 2;
  const spr = withScale(2 * zoom, make);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  g.translate(px / 2, px / 2); g.rotate(rot);
  const W = spr.width / spr.s;
  const s = Math.min(2, px / W) * zoom / spr.s;
  g.scale(s, s);
  g.drawImage(spr, -spr.width / 2, -spr.height / 2);
  const url = c.toDataURL();
  imgCache.set(key, url);
  return url;
}
function spriteURL(shape, color, r, size = 96, rot = -Math.PI / 2, opts) {
  return bakeURL(`g|${shape}|${color}|${r}|${size}|${rot}`, size, rot, () => glowSprite(shape, color, r, opts));
}
// a ship as currently equipped: chosen skin colour and ultimate
const mLevel = (id) => masteryLevel((Save.data.mastery || {})[id] || 0);
function equipped(sh) {
  const lo = (Save.data.loadout || {})[sh.id] || {}, ml = mLevel(sh.id);
  const skin = SKINS.find((k) => k.id === lo.skin && skinOk(k, ml, Save.data.paints, Save.data.heatMax || 0));
  const alt = lo.ult === 'alt' && ml >= ALT_ULT_LEVEL ? ultById(ALT_ULT[sh.id]) : null;
  return { ...sh, color: skin && skin.color ? skin.color : sh.color, ult: alt || sh.ult };
}
function masteryBlock(sh) {
  const xp = (Save.data.mastery || {})[sh.id] || 0, ml = masteryLevel(xp);
  const lo = (Save.data.loadout || (Save.data.loadout = {}))[sh.id] || {};
  const lo0 = ml > 1 ? masteryNeed(ml - 1) : 0, hi = masteryNeed(ml);
  const pct = ml >= MASTERY_MAX ? 100 : (xp - lo0) / (hi - lo0) * 100;
  const alt = ultById(ALT_ULT[sh.id]);
  const pr = masteryPrestige(xp), full = masteryNeed(MASTERY_MAX - 1);
  const ppct = ml >= MASTERY_MAX ? ((xp - full) % PRESTIGE_XP) / PRESTIGE_XP * 100 : pct;
  const paints = Save.data.paints || {};
  return `<h3 class="mt">MASTERY · LV ${ml}/${MASTERY_MAX}${pr ? ` <span class="prest">★${pr} ${prestigeTitle(pr).toUpperCase()}</span>` : ''}</h3>
    <div class="mbar2"><b style="width:${(ml >= MASTERY_MAX ? ppct : pct).toFixed(1)}%;background:${ml >= MASTERY_MAX ? '#ffd23b' : sh.color}"></b></div><div class="hint">${ml >= MASTERY_MAX ? `Prestige ${pr + 1}: ${Math.round((xp - full) % PRESTIGE_XP)} / ${PRESTIGE_XP} XP. Each prestige pays 100 shards and adds +2% shards on this ship (now +${Math.round(prestigeShardBonus(pr) * 100)}%).` : `${Math.round(xp - lo0)} / ${Math.round(hi - lo0)} XP to level ${ml + 1}. Earn XP by flying this ship; harder difficulties give more.`}</div>
    <div class="skins">${SKINS.map((k) => { const ok = skinOk(k, ml, paints, Save.data.heatMax || 0), on = (lo.skin || 'default') === k.id; const c = k.color || sh.color; const afford = k.cost && Save.data.shards >= k.cost; return `<button class="skin ${on ? 'on' : ''} ${k.cost ? 'paid' : ''}" ${ok ? `data-skin="${k.id}"` : k.cost ? `data-buyskin="${k.id}" ${afford ? '' : 'disabled'}` : 'disabled'} title="${k.name}${ok ? '' : k.cost ? ' · ' + fmtNum(k.cost) + ' shards (all ships)' : k.heat ? ' · clear a run at Heat ' + k.heat : ' · mastery ' + k.lvl}" style="--kc:${c}"><img src="${shipImg({ ...sh, color: c }, 48)}">${ok ? '' : k.cost ? `<span class="cost">${(k.cost / 1000).toFixed(k.cost % 1000 ? 1 : 0)}K</span>` : k.heat ? `<span class="hcost">H${k.heat}</span>` : `<span>${k.lvl}</span>`}</button>`; }).join('')}</div>
    <div class="ultpick">
      <button class="${lo.ult !== 'alt' ? 'on' : ''}" data-ult="main"><b>${sh.ult.name}</b><span>${escapeHtml(sh.ult.desc)}</span></button>
      <button class="${lo.ult === 'alt' ? 'on' : ''}" ${ml >= ALT_ULT_LEVEL ? 'data-ult="alt"' : 'disabled'}><b>${alt.name}</b><span>${ml >= ALT_ULT_LEVEL ? escapeHtml(alt.desc) : 'Unlocks at mastery ' + ALT_ULT_LEVEL + '.'}</span></button>
    </div>`;
}
const shipImg = (s, size = 96) => bakeURL(`ship|${s.id}|${s.color}|${size}`, size, -Math.PI / 2, () => shipSprite(s.id, s.color, 22), 1.7);
const wIcon = (id, evo) => iconURL('w', id, evo ? '#ffe23d' : WEAPONS[id].color);
const pIcon = (id) => iconURL('p', id, PASSIVES[id].color);
const enemyImg = (id) => bakeURL(`en|${id}`, 72, 0, () => enemySprite(id, ENEMIES[id].color, 18), 1.35);
// Arena preview: a crop of the painted floor, cached as a data URL.
function arenaThumb(a) {
  return bakeThumb(`arena|${a.id}`, () => {
    const f = new Floor(a, a.w, a.h);
    const c = document.createElement('canvas'); c.width = 560; c.height = 180;
    const g = c.getContext('2d');
    const sw = f.img.width * 0.62, sh = sw * 180 / 560;
    g.drawImage(f.img, (f.img.width - sw) / 2, (f.img.height - sh) / 2, sw, sh, 0, 0, 560, 180);
    return c.toDataURL('image/jpeg', 0.82);
  });
}
function bakeThumb(key, make) { if (!imgCache.has(key)) imgCache.set(key, make()); return imgCache.get(key); }
const mIcon = (id) => iconURL('m', MODULES[id].icon, MODULES[id].color);
const apexItems = (ap) => Object.entries(ap || {}).filter(([id, n]) => APEX[id] && n > 0).map(([id, n]) => `<div class="it apex" tabindex="0" data-tip="${escapeHtml(`${APEX[id].name.toUpperCase()} · RANK ${n}\n${APEX[id].desc}`)}"><img src="${iconURL('p', APEX[id].icon, APEX[id].color)}"><i>${n}</i></div>`).join('');
const modItems = (list) => list.map(({ id, n }) => `<div class="it mod" title="${MODULES[id].name}"><img src="${mIcon(id)}"><i>×${n}</i></div>`).join('');
const rIcon = (id) => iconURL('m', RELICS[id].icon, RELICS[id].color);
const relicItems = (list) => (list || []).map((id) => `<div class="it relic" tabindex="0" data-tip="${escapeHtml(`${RELICS[id].name.toUpperCase()} (RELIC)\n▲ ${RELICS[id].up}\n▼ ${RELICS[id].down}`)}"><img src="${rIcon(id)}"></div>`).join('');
const bossImg = (id) => withScale(1.5, () => bossPortrait(id, BOSSES[id].color, undefined, 160));

function set(html) {
  root().innerHTML = html;
  cardFocus = -1;
  // hover sounds
  root().querySelectorAll('.btn, .card, .ship-card, .arena-card, .tab, .diff-btn').forEach((el) => el.addEventListener('mouseenter', () => Audio.play('hover')));
}
function on(sel, ev, fn) { root().querySelectorAll(sel).forEach((el) => el.addEventListener(ev, (e) => fn(e, el))); }
function click(sel, fn) { on(sel, 'click', (e, el) => { Audio.resume(); fn(e, el); }); }
function setKeys(fn) { keyHandler = fn; }
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Enter' && keyHandler) keyHandler(e); return; }
  if (keyHandler && keyHandler(e)) e.preventDefault();
});
const topbar = (title, back = true) => `<div class="topbar">${back ? `<button class="btn small back" data-back>${ico('back')}BACK</button>` : '<span></span>'}<h2>${title}</h2><span class="shards">${fmtNum(Save.data.shards)}</span></div>`;
const MODE_LABEL = { main: 'MAIN RUN', endless: 'ENDLESS', bossrush: 'BOSS RUSH', daily: 'DAILY CHALLENGE', gauntlet: 'GAUNTLET' };
function saveLine(v, mode = true) {
  const o = v.opts || {};
  return [mode ? MODE_LABEL[o.mode] || 'RUN' : '', o.mode === 'gauntlet' ? `STAGE ${(v.gStage || 0) + 1}/6` : '', o.mode === 'bossrush' ? '' : (arenaById(o.arena) || {}).name || '', (DIFFICULTIES[o.difficulty] || {}).name || '', fmtTime(v.time || 0), 'LV ' + ((v.player && v.player.level) || 1)].filter(Boolean).join(' · ');
}
function backTo(fn) { click('[data-back]', () => { Audio.play('back'); fn(); }); setKeys((e) => { if (e.key === 'Escape') { Audio.play('back'); fn(); return true; } }); }

// ---------- co-op helpers ----------
// partner status line and 30 second auto-pick for shared level-ups and relics
function coopBar(run) {
  if (!run.multi) return '';
  const done = run.coopWaiting().every((P) => P.idx === run.local);
  const partner = run.players.find((P) => P.idx !== run.local);
  return `<div class="coop-bar"><span class="cb-p ${done ? 'on' : ''}" data-partner>${done ? 'PARTNER HAS CHOSEN' : escapeHtml(partner.name) + ' IS CHOOSING'}</span><span class="cb-t">AUTO-PICK IN <b data-cdown>30s</b></span></div>`;
}
function coopTeam(r) {
  const c = r.coop;
  return `<h3 class="mt">CO-OP TEAM</h3><div class="coop-team">${c.players.map((p, i) => { const sh = shipById(p.ship) || SHIPS[0]; return `<div class="coop-tp" style="--sc:${p.color}"><img src="${shipImg(sh, 48)}" alt=""><div class="tp-body"><div class="cp-name">${escapeHtml(p.name)}${i === c.local ? ' <span class="muted">(YOU)</span>' : ''}</div><div class="tp-st"><span><b>${fmtNum(p.damage)}</b> damage</span><span><b>${fmtNum(p.kills)}</b> kills</span></div><div class="build">${p.weapons.map((w) => w.fusion && FUSIONS[w.fusion] ? `<div class="it fused" title="${FUSIONS[w.fusion].name}"><img src="${wIcon(w.id, true)}"></div>` : `<div class="it ${w.evo ? 'evo' : ''}" title="${WEAPONS[w.id].name}"><img src="${wIcon(w.id, w.evo)}"></div>`).join('')}</div></div></div>`; }).join('')}</div><div class="hint mt">Co-op runs are not posted to the leaderboards.</div>`;
}
let coopDeadline = null;
function coopTimer(run, auto) {
  const seq = run.menuSeq;
  if (!coopDeadline || coopDeadline.seq !== seq) coopDeadline = { seq, at: performance.now() + 30000 };
  const tick = () => {
    const el = root().querySelector('[data-cdown]');
    if (!el || run.menuSeq !== seq || run.sentSeq === seq || App.run !== run) return;
    const left = Math.ceil((coopDeadline.at - performance.now()) / 1000);
    if (left <= 0) { auto(); return; }
    el.textContent = left + 's';
    el.classList.toggle('low', left <= 10);
    setTimeout(tick, 250);
  };
  tick();
}
Coop.listeners.add((kind, why) => {
  const inLobby = !!root().querySelector('[data-coop-lobby]');
  if (kind === 'lost') { if (inLobby) UI.coop(why); else if (!(App && App.run && App.run.net)) UI.toast('CO-OP', why || 'Connection lost.'); }
  else if (inLobby && UI._coopRender) UI._coopRender();
});

// ---------- unlock helpers ----------
export const Unlocks = {
  arena(i) { return i === 0 || !!Save.data.beaten[ARENAS[i - 1].id]; },
  diff(d) {
    const b = Save.data.beaten;
    if (d === 'normal') return true;
    if (d === 'hard') return Object.values(b).some((x) => x.normal || x.hard || x.nightmare);
    return Object.values(b).some((x) => x.hard || x.nightmare);
  },
  mode(m) {
    if (m === 'endless') return Save.data.stats.wins >= 1;
    if (m === 'bossrush') return Object.keys(Save.data.beaten).length >= 2;
    if (m === 'gauntlet') return !!Save.data.beaten[ARENAS[ARENAS.length - 1].id];
    return true;
  },
  ship(s) { return !!Save.data.ships[s.id]; },
};
const modeLockMsg = { endless: 'Win any run to unlock Endless.', bossrush: 'Beat 2 arenas to unlock Boss Rush.', gauntlet: 'Beat THE CORE to unlock the Gauntlet.' };
const diffLockMsg = { hard: 'Win a run on Normal to unlock.', nightmare: 'Win a run on Hard to unlock.' };

export function dailyConfig() {
  const date = todayKey();
  let h = 2166136261;
  const str = 'neon-daily-' + date;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  let s = h >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const arena = ARENAS[Math.floor(rnd() * ARENAS.length)].id;
  const ship = SHIPS[Math.floor(rnd() * SHIPS.length)].id;
  const difficulty = rnd() < 0.3 ? 'hard' : 'normal';
  const mod = MODIFIERS[Math.floor(rnd() * MODIFIERS.length)].id;
  const seed = Math.floor(rnd() * 2 ** 31);
  return { date, arena, ship, difficulty, mod, seed };
}

function missionList(fresh = [], compact = false) {
  const M = Missions.today();
  const done = M.list.filter((m) => m.done).length;
  return `<div class="missions ${compact ? 'compact' : ''}">${M.list.map((m) => {
    const isNew = fresh.includes(m);
    return `<div class="ms ${m.done ? 'done' : ''} ${isNew ? 'new' : ''}">
      <div class="mt1"><span class="mchk">${m.done ? ico('check') : ''}</span><span class="mtx">${escapeHtml(Missions.describe(m))}</span>${compact ? `<span class="mpc">${m.done ? (isNew ? 'DONE!' : ico('check')) : Missions.fmtProg(m)}</span>` : ''}<span class="mrw">${SH}${m.reward}</span></div>
      <div class="mbar"><i style="width:${(m.prog / m.target * 100).toFixed(1)}%"></i></div>
      <div class="mpr">${m.done ? (isNew ? 'COMPLETE!' : 'Complete') : Missions.fmtProg(m)}</div>
    </div>`;
  }).join('')}<div class="mbonus ${M.bonus ? 'done' : ''}">${M.bonus ? ico('check') + ' All missions done. Bonus collected!' : `Finish all 3 for a bonus ${SH}${ALL_BONUS} (${done}/3)`}</div></div>`;
}

const fmtBig = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
function dmgBreakdown(r) {
  const src = r.dmgBySrc || {}, boss = r.dmgBoss || {};
  const total = Object.values(src).reduce((a, b) => a + b, 0);
  if (total < 1) return '';
  const bossTotal = Object.values(boss).reduce((a, b) => a + b, 0);
  const rows = Object.entries(src).filter(([, v]) => v / total >= 0.005).sort((a, b) => b[1] - a[1]);
  const evo = Object.fromEntries((r.weaponList || []).flatMap((w) => w.fused ? [[w.id, true], [w.fused, true]] : [[w.id, w.evo]]));
  const meta = (k) => {
    const A = ASCENDED[k];
    if (A) return { name: A.name + ' (Ascended)', col: A.color, icon: `<span class="fic"><img src="${wIcon(FUSIONS[A.fusion].a, true)}"><img src="${wIcon(A.third, true)}"></span>` };
    const F = FUSIONS[k];
    if (F) return { name: F.name, col: F.color, icon: `<span class="fic"><img src="${wIcon(F.a, true)}"><img src="${wIcon(F.b, true)}"></span>` };
    const W = WEAPONS[k];
    const name = W ? (evo[k] ? W.evo.name : W.name) : k === 'ult' ? 'Ultimate: ' + (r.ultName || '') : k === 'ram' ? 'Hull Ram' : k === 'meteor' ? 'Meteor Shower' : k === 'volatile' ? 'Volatile blasts' : k === 'fusion' ? 'Fusion' : k === 'relic' ? 'Relics' : k === 'affix' ? 'Weapon affixes' : 'Passives & other';
    const col = W ? (evo[k] ? '#ffe23d' : W.color) : k === 'ult' ? '#ffe23d' : k === 'ram' ? '#3dff9e' : k === 'meteor' ? '#ff9a3d' : k === 'volatile' ? '#ff7b1c' : k === 'affix' ? '#ff9ae8' : '#9aa6c0';
    const icon = W ? `<img src="${wIcon(k, evo[k])}">` : `<span class="di">${ico(k === 'ult' ? 'bolt' : k === 'ram' ? 'ram' : 'dot')}</span>`;
    return { name, col, icon };
  };
  const top = rows[0][1];
  const list = rows.map(([k, v]) => {
    const { name, col, icon } = meta(k);
    const b = boss[k] || 0, o = v - b;
    return `<div class="dr" style="--dc:${col}" title="${escapeHtml(name)}: ${fmtBig(o)} to enemies, ${fmtBig(b)} to bosses">${icon}<span class="dn">${escapeHtml(name)}</span><div class="dbar"><i style="width:${(o / top * 100).toFixed(1)}%"></i><i class="bs" style="width:${(b / top * 100).toFixed(1)}%"></i></div><b>${(v / total * 100).toFixed(0)}%</b><b class="dbs">${fmtBig(b)}</b></div>`;
  }).join('');
  // damage dealt per 10s window, top 5 sources
  const T = (r.dmgTime || []).filter((p, i, a) => i === 0 || p.t > a[i - 1].t);
  let chart = '';
  if (T.length >= 3) {
    const keys = rows.slice(0, 5).map(([k]) => k);
    const series = keys.map((k) => T.slice(1).map((p, i) => Math.max(0, (p.d[k] || 0) - (T[i].d[k] || 0)) / Math.max(1, p.t - T[i].t)));
    const tMax = T[T.length - 1].t || 1, yMax = Math.max(1, ...series.flat());
    const W = 600, H = 170, X = (t) => 34 + (W - 44) * t / tMax, Y = (v) => H - 22 - (H - 34) * v / yMax;
    const ticks = [];
    const step = tMax > 900 ? 300 : tMax > 300 ? 120 : 60;
    for (let t = 0; t <= tMax; t += step) ticks.push(`<line x1="${X(t)}" x2="${X(t)}" y1="10" y2="${H - 22}" class="gl"/><text x="${X(t)}" y="${H - 6}" text-anchor="middle">${fmtTime(t)}</text>`);
    const lines = series.map((sr, j) => `<polyline fill="none" stroke="${meta(keys[j]).col}" stroke-width="2.2" stroke-linejoin="round" points="${sr.map((v, i) => `${X(T[i + 1].t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}"/>`).join('');
    chart = `<div class="dchart"><div class="dch">DAMAGE PER SECOND OVER THE RUN <span>peak ${fmtBig(yMax)}/s</span></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${ticks.join('')}${lines}</svg><div class="dleg">${keys.map((k) => `<span style="--dc:${meta(k).col}"><i></i>${escapeHtml(meta(k).name)}</span>`).join('')}</div></div>`;
  }
  return `<h3 class="mt">DAMAGE BY SOURCE</h3>
    <div class="dsum"><span>Total <b>${fmtBig(total)}</b></span><span><i class="sw o"></i>To enemies <b>${fmtBig(total - bossTotal)}</b></span><span><i class="sw b"></i>To bosses <b>${fmtBig(bossTotal)}</b> (${(bossTotal / total * 100).toFixed(0)}%)</span></div>
    <div class="dmg"><div class="dr dhd"><span></span><span>SOURCE</span><span>ENEMIES · BOSSES</span><span>SHARE</span><span>BOSS</span></div>${list}</div>${chart}`;
}

// ---------- run grade ----------
const GRADE_COL = { S: '#ffd23b', A: '#3dff9e', B: '#22e4ff', C: '#ff9a3d', D: '#ff3d5e' };
export function runGrade(r) {
  let g, why;
  if (r.mode === 'bossrush') {
    if (r.won) { g = r.time < 180 ? 'S' : r.time < 240 ? 'A' : 'B'; why = r.time < 180 ? 'Cleared in under 3 minutes.' : 'Clear under ' + (r.time < 240 ? '3:00 for S.' : '4:00 for A.'); }
    else { g = r.bossesKilled >= 3 ? 'C' : 'D'; why = `${r.bossesKilled} of 5 bosses defeated.`; }
  } else if (r.mode === 'endless') {
    const t = r.time;
    g = t >= 900 ? 'S' : t >= 600 ? 'A' : t >= 360 ? 'B' : t >= 180 ? 'C' : 'D';
    why = g === 'S' ? 'Survived 15 minutes or more.' : `Survive ${fmtTime([180, 360, 600, 900][['D', 'C', 'B', 'A'].indexOf(g)])} for the next grade.`;
  } else if (r.won) {
    const bits = [r.hpFrac >= 0.5, r.maxCombo >= 120, !!r.fastFinal];
    const n = bits.filter(Boolean).length;
    g = n >= 2 ? 'S' : n === 1 ? 'A' : 'B';
    const miss = [['finish above 50% hull', bits[0]], ['reach a 120 combo', bits[1]], ['kill the final boss fast', bits[2]]].filter((x) => !x[1]).map((x) => x[0]);
    why = g === 'S' ? 'Victory with style.' : `For a higher grade: ${miss.slice(0, 2).join(' or ')}.`;
  } else {
    g = r.time >= 240 || r.reason === 'overload' ? 'C' : 'D';
    why = g === 'C' ? 'You reached the final boss.' : 'Reach the final boss at 4:00 for a C.';
  }
  return { g, why, color: GRADE_COL[g] };
}

// ---------- challenge links ----------
const b64e = (str) => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (str) => decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/'))));
export function challengeURL(r, name) {
  const data = { v: 1, m: r.mode, a: r.arena, s: r.ship, d: r.difficulty, x: r.mod || 0, seed: r.seed, sc: r.score, n: (name || 'PILOT').slice(0, 12), w: r.won ? 1 : 0, t: Math.round(r.time * 100) / 100, day: r.daily || 0 };
  return location.origin + location.pathname + '?c=' + b64e(JSON.stringify(data));
}
export function parseChallenge(code) {
  try {
    const d = JSON.parse(b64d(code));
    if (!d || d.v !== 1) return null;
    if (!['main', 'endless', 'bossrush', 'daily'].includes(d.m)) return null;
    if (!arenaById(d.a) || !SHIPS.some((x) => x.id === d.s) || !DIFFICULTIES[d.d]) return null;
    if (d.x && !MODIFIERS.some((m) => m.id === d.x)) d.x = 0;
    d.sc = Math.max(0, Math.min(5e6, +d.sc || 0));
    d.n = String(d.n || 'PILOT').slice(0, 12);
    d.seed = (+d.seed >>> 0);
    return d;
  } catch { return null; }
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// =====================================================================
export const UI = {
  init(app) { App = app; },
  clear() { set(''); setKeys(null); },
  toast(title, text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = `<b>${escapeHtml(title)}</b><span>${escapeHtml(text)}</span>`;
    document.getElementById('toasts').appendChild(t);
    setTimeout(() => t.remove(), 4200);
  },

  // ---------------- Title ----------------
  title() {
    Audio.music('menu');
    const s = Save.data;
    const ship = shipById(s.lastShip) || SHIPS[0];
    const arena = arenaById(s.lastArena);
    const best = Math.max(0, ...Object.values(s.best || {}).map((v) => +v || 0));
    const dailyNew = s.dailyDone[todayKey()] === undefined;
    // new pilots see the core game first; the rest unlocks over their first runs (see unlocks.js)
    const base = featOn('base'), next = nextFeature();
    const item = (go, label, sub = '') => `<button class="btn mitem" data-go="${go}"><span class="ml">${label}</span>${sub ? `<span class="ms2">${sub}</span>` : ''}</button>`;
    set(`<div class="screen title-screen">
      <div class="title-grid">
        <div class="title-left">
          <div class="logo"><div class="l0">ARENA SURVIVAL</div><div class="l1">NEON</div><div class="l2">ONSLAUGHT</div></div>
          <div class="tagline">Survive five minutes. Evolve your weapons. Break the boss.</div>
          <nav class="menu">
            <button class="btn primary play" data-go="setup">${ico('play')}<span>PLAY</span><span class="kbd">ENTER</span></button>
            ${(s.saves || []).length ? `<button class="btn resumebtn" data-go="savedRuns">${ico('play')}<span>SAVED RUNS (${s.saves.length})<span class="rs">${escapeHtml(saveLine(s.saves[0]))}</span></span></button>` : ''}
            ${featOn('coop') ? `<button class="btn coopbtn" data-go="coop">${ico('target')}<span>CO-OP</span><span class="ms2">2 PLAYERS ONLINE</span></button>` : ''}
            ${featOn('duels') ? `<button class="btn duelbtn" data-go="duels">${ico('target')}<span>DUELS</span><span class="ms2">1V1 · COMPUTER OR ONLINE</span></button>` : ''}
            ${featOn('daily') ? `<button class="btn gold dailybtn" data-go="daily">${ico('calendar')}<span>DAILY CHALLENGE</span>${dailyNew ? '<span class="badge-new">NEW</span>' : ''}</button>` : ''}
            <div class="mgrid">
              ${base ? item('hangar', 'HANGAR', `${SHIPS.filter((x) => s.ships[x.id]).length}/${SHIPS.length} ships`) : ''}
              ${base ? item('lab', 'LAB', 'Upgrades') : ''}
              ${base ? item('leaderboards', 'SCORES', 'Online') : ''}
              ${base ? item('achievements', 'AWARDS', `${Object.keys(s.achievements).length}/${ACHIEVEMENTS.length}`) : ''}
              ${base ? item('codex', 'CODEX', 'Discoveries') : ''}
              ${base ? item('stats', 'STATS', `${s.stats.runs} runs`) : ''}
              ${item('howto', 'HOW TO PLAY')}
              ${item('settings', 'SETTINGS')}
            </div>
          </nav>
        </div>
        <div class="title-right">
          <div class="panel pilot" style="--sc:${ship.color}">
            <h3>PILOT</h3>
            <div class="pilot-row">
              <img src="${shipImg(ship, 112)}" alt="">
              <div class="pilot-info">
                <div class="pn">${escapeHtml(s.name || 'UNNAMED PILOT')}</div>
                <div class="ps" style="color:${ship.color}">${ship.name}<span class="muted"> · ${arena.name}</span></div>
                <div class="pstats">
                  <div><b class="num">${fmtNum(s.shards)}</b><span>${SH} shards</span></div>
                  <div><b class="num">${fmtNum(s.stats.wins)}</b><span>wins</span></div>
                  <div><b class="num">${fmtNum(best)}</b><span>best score</span></div>
                </div>
              </div>
            </div>
          </div>
          ${next ? `<div class="panel next-unlock"><h3>NEXT UNLOCK</h3><b>${next.name}</b><p>${escapeHtml(next.desc)}</p><div class="nu-need">${ico('lock')} ${escapeHtml(featNeed(next.id))}</div></div>` : ''}
          ${base ? `<div class="panel title-missions"><h3>TODAY'S MISSIONS</h3>${missionList()}</div>` : ''}
        </div>
      </div>
      <div class="title-foot">
        <span class="keys"><span class="kbd">WASD</span> move <span class="kbd">MOUSE</span> aim <span class="kbd">HOLD LMB</span> focus <span class="kbd">SPACE</span> dash <span class="kbd">RMB</span> ultimate <span class="kbd">ESC</span> pause <span class="kbd">F</span> fullscreen</span>
        <span class="tip"><b>TIP</b> ${escapeHtml(pick(TIPS))}</span>
      </div>
    </div>`);
    click('[data-go]', (e, el) => { Audio.play('select'); UI[el.dataset.go](); });
    setKeys((e) => { if (e.key === 'Enter') { Audio.resume(); UI.setup(); return true; } });
  },

  // ---------------- Saved runs ----------------
  savedRuns() {
    const list = Save.data.saves || [];
    if (!list.length) return UI.title();
    const when = (t) => { if (!t) return ''; const d = new Date(t); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
    set(`<div class="screen dim">
      ${topbar('SAVED RUNS')}
      <div class="wide panel">
        <p class="muted" style="margin-top:0">Pause any solo run and choose Save &amp; Quit to keep it here. Up to 8 runs are kept; saving a ninth removes the oldest.</p>
        <div class="savelist">${list.map((v) => { const sh = shipById(v.opts.ship || v.ship) || SHIPS[0]; return `<div class="saverow" style="--sc:${sh.color}">
          <img src="${shipImg(sh, 56)}" alt="">
          <div class="si"><b>${MODE_LABEL[v.opts.mode] || 'RUN'}${v.opts.mod ? ' · ' + escapeHtml(String(v.opts.mod).toUpperCase()) : ''}</b><span>${escapeHtml(saveLine(v, false))} · ${fmtNum(v.score || 0)} pts</span><small class="muted">${sh.name} · saved ${when(v.at)}</small></div>
          <div class="sb"><button class="btn primary small" data-load="${v.id}">CONTINUE</button><button class="btn small danger" data-del="${v.id}">DELETE</button></div>
        </div>`; }).join('')}</div>
      </div>
    </div>`);
    click('[data-load]', (e, el) => { Audio.play('select'); App.resumeSaved(el.dataset.load); });
    click('[data-del]', (e, el) => { if (!confirm('Delete this saved run? It cannot be recovered.')) return; Audio.play('back'); App.deleteSave(el.dataset.del); (Save.data.saves || []).length ? UI.savedRuns() : UI.title(); });
    backTo(() => UI.title());
  },

  // ---------------- How to play ----------------
  howto() {
    const k = (x) => `<span class="kbd">${x}</span>`;
    const sec = (t, body) => `<div class="panel howto-sec"><h3>${t}</h3>${body}</div>`;
    set(`<div class="screen dim">
      ${topbar('HOW TO PLAY')}
      <div class="howto">
        ${sec('THE GOAL', `<p>Survive <b>5 minutes</b>. Mini-bosses arrive at <b>1:30</b> and <b>3:00</b>. The final boss lands at <b>4:00</b>: destroy it before <b>5:00</b> or the core overloads and the run ends.</p><p>Every enemy drops XP crystals. Fill the bar to level up and pick one of three upgrades.</p>`)}
        ${sec('KEYBOARD + MOUSE', `<div class="hrow">${k('WASD')} or ${k('ARROWS')}<span>Move</span></div><div class="hrow">${k('MOUSE')}<span>Aim. Weapons fire on their own.</span></div><div class="hrow">${k('HOLD LEFT CLICK')}<span>Focus fire: +35% fire rate, slower movement</span></div><div class="hrow">${k('SPACE')} or ${k('SHIFT')}<span>Dash. You are invincible mid-dash.</span></div><div class="hrow">${k('RIGHT CLICK')} or ${k('E')}<span>Ultimate, once the meter is full</span></div><div class="hrow">${k('ESC')} or ${k('P')}<span>Pause</span></div><div class="hrow">${k('M')}<span>Mute</span></div>`)}
        ${sec('TOUCH + GAMEPAD', `<p><b>Touch:</b> drag on the left half to move and on the right half to aim. Push the aim stick all the way out to focus fire. Tap DASH and ULT on the right.</p><p><b>Gamepad:</b> left stick moves, right stick aims, A or LB dashes, Y or RB fires your ultimate, RT focuses fire, START pauses.</p>`)}
        ${sec('EVOLUTIONS', `<p>Get a weapon to <b>level 5</b> and own its matching passive, then a glowing <b>EVOLUTION</b> card can appear. Evolved weapons are far stronger. Once every slot is full and maxed, level-ups offer <b>OVERDRIVE MODULES</b>: stackable boosts, some with trade-offs (Glass Cannon, Bulwark), so the late game still has choices. The Codex lists every recipe you have discovered.</p><p>Gold chests from bosses and elites give free upgrades. Every elite carries a tag: <b style="color:#ff7b1c">VOLATILE</b> explodes after it dies, <b style="color:#22e4ff">SWIFT</b> is fast but frail, <b style="color:#3dfff2">WARDEN</b> keeps shielding itself, and <b style="color:#c08bff">SPLINTER</b> bursts into a ring of bullets.</p>`)}
        ${sec('SURGES + COMBOS', `<p>Mid-run surges shake things up: <b style="color:#ffd23b">GOLD RUSH</b> (shard drops), <b style="color:#3dc8ff">XP SURGE</b> (double XP), <b style="color:#ff2bd6">POWER SURGE</b> (faster firing) and <b style="color:#ff9a3d">METEOR SHOWER</b> (meteors hit you and enemies alike).</p><p>Kill quickly to build a combo. Higher combos multiply your score; getting hit resets it.</p>`)}
        ${sec('PICKUPS + CRATES', `<p>Orange <b style="color:#ffae00">SUPPLY CRATES</b> drop in around you every 20 seconds or so. Shoot or ram one to break it open. Crates drop a <b style="color:#3dff9e">REPAIR KIT</b> (heals 35%), a <b style="color:#c03dff">MAGNET</b> (pulls in every crystal on the map), a <b style="color:#ff7b1c">BOMB</b> (wipes the screen) or a pile of shards. The lower your hull, the more likely a repair kit. Mini-bosses always drop one, and on Normal your hull slowly repairs itself.</p>`)}
        ${sec('PROGRESS', `<p>Every run earns <b class="gold">${SH} Shards</b>. Spend them in the <b>LAB</b> on permanent upgrades and in the <b>HANGAR</b> on new ships. Beat an arena to unlock the next one, and win to unlock harder difficulties. Finish <b>daily missions</b> for bonus shards.</p><p>New features open up over your first few runs, so there is less to learn at once. The title screen shows the next one and what it takes to unlock.</p><p>After a run, press <b>CHALLENGE A FRIEND</b> to send a link with your exact ship, arena and upgrade offers.</p>`)}
      </div>
    </div>`);
    backTo(() => UI.title());
  },

  // ---------------- Incoming challenge ----------------
  challenge(c) {
    const ship = shipById(c.s), arena = arenaById(c.a), diff = DIFFICULTIES[c.d];
    const mod = c.x ? MODIFIERS.find((m) => m.id === c.x) : null;
    const modeName = { main: 'MAIN RUN', endless: 'ENDLESS', bossrush: 'BOSS RUSH', daily: 'DAILY CHALLENGE' }[c.m];
    const target = c.m === 'bossrush' ? (c.w ? `cleared Boss Rush in <b>${fmtTimeMs(c.t)}</b>` : 'tried Boss Rush') : `scored <b>${fmtNum(c.sc)}</b>${c.m === 'endless' ? ` surviving ${fmtTime(c.t)}` : c.w ? ' and won' : ''}`;
    set(`<div class="screen dim" style="justify-content:center">
      <div class="panel challenge" style="--sc:${ship.color}">
        <h3>${ico('target')}INCOMING CHALLENGE</h3>
        <div class="ch-name">${escapeHtml(c.n)}</div>
        <div class="ch-line">${target}. Can you beat it?</div>
        <div class="ch-grid">
          <div class="kv"><img src="${shipImg(ship, 64)}"><div><b style="color:${ship.color}">${ship.name}</b><span>${escapeHtml(ship.perk)}</span></div></div>
          <div class="kv"><div class="athumb" style="background-image:url(${arenaThumb(arena)});border-color:${arena.c1}"></div><div><b style="color:${arena.c1}">${arena.name}</b><span>${modeName} · <span style="color:${diff.color}">${diff.name}</span></span></div></div>
          ${mod ? `<div class="kv"><div class="ch-sq" style="border-color:var(--c2);display:grid;place-items:center;color:var(--c2)">!</div><div><b style="color:var(--c2)">${mod.name}</b><span>${escapeHtml(mod.desc)}</span></div></div>` : ''}
        </div>
        <div class="hint">Same ship, same arena, same upgrade offers as ${escapeHtml(c.n)} got. The ship and arena are unlocked for this run only.</div>
        <div class="res-actions"><button class="btn primary" data-accept>ACCEPT · ENTER</button><button class="btn" data-decline>NOT NOW</button></div>
      </div>
    </div>`);
    const accept = () => App.startRun({ mode: c.m, arena: c.a, ship: c.s, difficulty: c.d, mod: c.x || undefined, seed: c.seed, daily: c.m === 'daily' ? (c.day || todayKey()) : undefined, challenge: { name: c.n, score: c.sc, time: c.t, won: !!c.w } });
    click('[data-accept]', accept);
    click('[data-decline]', () => { Audio.play('back'); UI.title(); });
    setKeys((e) => { if (e.key === 'Enter') { accept(); return true; } if (e.key === 'Escape') { UI.title(); return true; } });
  },

  // ---------------- Run setup ----------------
  setup(mode) {
    const s = Save.data;
    const sel = UI._sel || (UI._sel = { mode: 'main', arena: s.lastArena, ship: s.lastShip, diff: s.lastDifficulty });
    if (mode) sel.mode = mode;
    if (!Unlocks.mode(sel.mode)) sel.mode = 'main';
    const ai = ARENAS.findIndex((a) => a.id === sel.arena);
    if (ai < 0 || !Unlocks.arena(ai)) sel.arena = 'grid';
    if (!Unlocks.ship(shipById(sel.ship))) sel.ship = 'vanguard';
    if (!Unlocks.diff(sel.diff)) sel.diff = 'normal';
    const render = () => {
      const ship = shipById(sel.ship);
      const unlocked = Unlocks.ship(ship);
      const arena = arenaById(sel.arena);
      const wid = ship.weapon;
      const modes = [['main', 'MAIN RUN'], ['endless', 'ENDLESS'], ['bossrush', 'BOSS RUSH'], ['gauntlet', 'GAUNTLET']];
      set(`<div class="screen dim">
        ${topbar('LAUNCH BAY')}
        <div class="setup">
          <div class="col">
            <div class="panel"><h3>MODE</h3>
              <div class="tabs">${modes.map(([m, n]) => `<button class="tab ${sel.mode === m ? 'active' : ''}" data-mode="${m}" ${Unlocks.mode(m) ? '' : 'disabled'} title="${modeLockMsg[m] || ''}">${n}${Unlocks.mode(m) ? '' : LOCK}</button>`).join('')}</div>
              <div class="hint mt">${sel.mode === 'gauntlet' ? 'All six arenas back to back, about 30 minutes. Your build carries over, and every boss you beat offers a relic. Each stage is tougher than the last. Pause to save and quit.' : sel.mode === 'main' ? 'Survive 5:00. Two mini-bosses, then the final boss at 4:00.' : sel.mode === 'endless' ? 'No timer. A boss every 2 minutes. How long can you last?' : 'All five final bosses back to back. Fastest time wins. You start with 15 upgrades, and get 5 more after each boss.'}</div>
              ${sel.mode === 'bossrush' ? `<div class="marks">${DIFF_ORDER.map((d) => { const t = (s.rush || {})[d]; return `<div class="mk ${t ? 'on' : ''}" style="--dc:${DIFFICULTIES[d].color}"><span>${t ? ico('check') : ''}</span><b>${DIFFICULTIES[d].name}</b><i>${t ? 'Cleared · ' + fmtTime(t) : 'Not cleared'}</i></div>`; }).join('')}</div>` : ''}
              ${sel.mode === 'gauntlet' ? `<div class="marks">${DIFF_ORDER.map((d) => { const g = (s.gauntlet || {})[d] || 0; return `<div class="mk ${g >= 6 ? 'on' : ''}" style="--dc:${DIFFICULTIES[d].color}"><span>${g >= 6 ? ico('check') : ''}</span><b>${DIFFICULTIES[d].name}</b><i>${g >= 6 ? 'Completed' : g ? 'Best: cleared ' + g + '/6 arenas' : 'Not attempted'}</i></div>`; }).join('')}</div>` : ''}
              ${sel.mode === 'endless' ? `<div class="marks">${DIFF_ORDER.map((d) => { const t = (s.endless || {})[d] || 0; return `<div class="mk ${t >= 300 ? 'on' : ''}" style="--dc:${DIFFICULTIES[d].color}"><b>${DIFFICULTIES[d].name}</b><i>Best ${fmtTime(t)}</i><span class="pips">${ENDLESS_MARKS.map(([m]) => `<em class="${t >= m ? 'on' : ''}" title="${m / 60}:00">${m / 60}</em>`).join('')}</span></div>`; }).join('')}</div><div class="hint" style="font-size:12px;margin-top:6px">Milestones at 5, 10, 15 and 20 minutes pay bonus shards the first time on each difficulty.</div>` : ''}
            </div>
            <div class="panel col" style="flex:1;overflow-y:auto"><h3>ARENA</h3>
              ${ARENAS.map((a, i) => {
                const ok = Unlocks.arena(i);
                const b = s.beaten[a.id] || {};
                return `<div class="arena-card ${sel.arena === a.id ? 'sel' : ''} ${ok ? '' : 'locked'}" data-arena="${a.id}" style="--ac1:${a.c1}"><div class="thumb" style="background-image:url(${arenaThumb(a)})"></div>
                  <div class="medals">${DIFF_ORDER.map((d) => `<i class="medal ${d} ${b[d] ? 'on' : ''}" title="${d}"></i>`).join('')}</div>
                  <div class="an">${ok ? a.name : '??? ' + a.name.replace(/./g, (c) => (c === ' ' ? ' ' : '·')).slice(0, 8)}</div>
                  <div class="ad">${ok ? escapeHtml(a.desc) : 'Beat ' + ARENAS[i - 1].name + ' to unlock.'}</div>
                  ${ok ? `<div class="ad" style="margin-top:4px">Hazard: ${a.hazardName} · Boss: ${BOSSES[a.boss].name}${factionName(a.id) ? ` · Faction: ${factionName(a.id)}` : ''}</div>` : ''}
                </div>`;
              }).join('')}
            </div>
          </div>
          <div class="panel col" style="min-height:0"><h3>SELECT SHIP</h3>
            <div class="ship-grid">${SHIPS.map((sh) => {
              const ok = Unlocks.ship(sh);
              return `<div class="ship-card ${sel.ship === sh.id ? 'sel' : ''} ${ok ? '' : 'locked'}" data-ship="${sh.id}" style="--sc:${sh.color}">
                ${ok ? '' : `<span class="lock">${ico('lock')}</span>`}<img src="${shipImg(sh)}" alt=""><div class="sn" style="color:${ok ? sh.color : ''}">${sh.name}</div></div>`;
            }).join('')}</div>
            <div class="hint mt">Unlock more ships in the HANGAR with Shards, or by earning awards.</div>
          </div>
          <div class="panel col detail" style="--sc:${ship.color}">
            <div class="flex"><img src="${shipImg(equipped(ship), 72)}" style="width:72px;height:72px"><div><div class="dn" style="color:${ship.color}">${ship.name} <span class="mchip">M${mLevel(ship.id)}</span></div><div class="hint">${escapeHtml(ship.perk)}</div></div></div>
            <div class="dd">${escapeHtml(ship.desc)}</div>
            <div class="statrow"><span>HULL</span><div class="statbar"><i style="width:${ship.stats.hp / 1.65}%"></i></div><b>${ship.stats.hp}</b></div>
            <div class="statrow"><span>SPEED</span><div class="statbar"><i style="width:${ship.stats.speed / 3.3}%"></i></div><b>${ship.stats.speed}</b></div>
            <div class="kv">${wid === 'random' ? '<div style="width:34px;height:34px;display:grid;place-items:center;font-size:24px">?</div>' : `<img src="${wIcon(wid)}">`}<div><b>${wid === 'random' ? 'RANDOM WEAPON' : WEAPONS[wid].name.toUpperCase()}</b><em class="sig">SIGNATURE · +50% DMG</em><span>${wid === 'random' ? 'A different starting weapon every run.' : escapeHtml(WEAPONS[wid].desc)}</span></div></div>
            <div class="kv"><div style="width:34px;height:34px;display:grid;place-items:center;font-size:22px;color:var(--gold)">${ico('bolt')}</div><div><b style="color:var(--gold)">ULT: ${equipped(ship).ult.name}</b><span>${escapeHtml(equipped(ship).ult.desc)}</span></div></div>
            <h3 class="mt">DIFFICULTY</h3>
            <div class="diff-row">${DIFF_ORDER.map((d) => `<button class="diff-btn ${sel.diff === d ? 'sel' : ''}" style="--dc:${DIFFICULTIES[d].color}" data-diff="${d}" ${Unlocks.diff(d) ? '' : 'disabled'}>${DIFFICULTIES[d].name}${Unlocks.diff(d) ? '' : LOCK}</button>`).join('')}</div>
            ${sel.diff === 'nightmare' && s.heatOn ? (() => { const h = heatOf(s.heatCfg), best = (s.heatBest || {})[heatKey(sel.mode, sel.arena)] || 0; return `<h3 class="mt">HEAT</h3><button class="heat-sum" data-heatcfg><b class="hv">${h}</b><span><b>HEAT ${h}${h ? ` · ×${heatScore(h).toFixed(2)} SCORE · ×${heatShards(h).toFixed(1)} SHARDS` : ' · OFF'}</b><i>Best cleared here: ${best ? 'Heat ' + best : 'none'} · click to choose rules</i></span></button>`; })() : ''}
            <div class="diff-desc">${escapeHtml(DIFFICULTIES[sel.diff].desc)} ${DIFF_ORDER.filter((d) => !Unlocks.diff(d)).map((d) => `<div class="lockmsg">${DIFFICULTIES[d].name}: ${diffLockMsg[d]}</div>`).join('')}</div>
            <div class="launch">
              ${unlocked ? `<button class="btn primary" data-launch>LAUNCH${ico('arrow')}</button><div class="hint mt" style="text-align:center">Best: ${fmtNum(s.best[boardKey(sel.mode, sel.arena, sel.diff)] || 0)} · <span class="kbd">ENTER</span> to launch</div>` : `<div class="lockmsg">Locked. ${ship.unlock.type === 'shards' ? `Unlock in the Hangar for ${SH} ${ship.unlock.cost}.` : 'Unlock by earning: ' + escapeHtml((ACHIEVEMENTS.find((a) => a.id === ship.unlock.id) || {}).name || '')}</div><button class="btn gold mt" data-go-hangar>GO TO HANGAR</button>`}
            </div>
          </div>
        </div>
      </div>`);
      backTo(() => UI.title());
      click('[data-mode]', (e, el) => { if (el.disabled) return; sel.mode = el.dataset.mode; Audio.play('select'); render(); });
      click('[data-arena]', (e, el) => { const i = ARENAS.findIndex((a) => a.id === el.dataset.arena); if (!Unlocks.arena(i)) return; sel.arena = el.dataset.arena; Audio.play('select'); render(); });
      click('[data-ship]', (e, el) => { sel.ship = el.dataset.ship; Audio.play('select'); render(); });
      click('[data-diff]', (e, el) => { sel.diff = el.dataset.diff; Audio.play('select'); render(); });
      click('[data-heatcfg]', () => { Audio.play('select'); UI.heatScreen(sel, () => UI.setup()); });
      click('[data-go-hangar]', () => UI.hangar(sel.ship));
      const launch = () => {
        if (!Unlocks.ship(shipById(sel.ship))) return;
        s.lastShip = sel.ship; s.lastArena = sel.arena; s.lastDifficulty = sel.diff; Save.save();
        App.startRun({ mode: sel.mode, arena: sel.mode === 'gauntlet' ? ARENAS[0].id : sel.arena, ship: sel.ship, difficulty: sel.diff, heatCfg: sel.diff === 'nightmare' && s.heatOn ? { ...(s.heatCfg || {}) } : undefined });
      };
      click('[data-launch]', launch);
      setKeys((e) => { if (e.key === 'Escape') { Audio.play('back'); UI.title(); return true; } if (e.key === 'Enter') { launch(); return true; } });
    };
    render();
  },

  // ---------------- Co-op ----------------
  coop(msg) {
    const s = Save.data;
    const render = (status = msg || '') => {
      if (!Coop.link) {
        set(`<div class="screen dim" data-coop-lobby>
          ${topbar('CO-OP')}
          <div class="coop-wrap">
            <div class="panel coop-how"><h3>PLAY TOGETHER</h3>
              <ul>
                <li><b>Two pilots, one arena.</b> Each of you flies your own ship with your own Lab upgrades and mastery.</li>
                <li><b>Shared XP.</b> Every gem either of you collects fills one team bar, so you level up together.</li>
                <li><b>Both choose.</b> On a level-up the game pauses for both of you. You each pick from your own cards, and play resumes once you have both chosen. A 30 second timer picks for anyone who stalls.</li>
                <li><b>Revive.</b> If your hull breaks you go down. Your partner hovers over you for 3 seconds to bring you back. The run ends when you are both down.</li>
                <li><b>Tougher waves.</b> Enemies have more health and arrive faster to match two ships. Relics and supply caches go to whoever earned them.</li>
                <li>Shards, mastery and awards go to each player's own save. Co-op scores are kept off the solo leaderboards.</li>
              </ul>
            </div>
            <div class="panel coop-join">
              <h3>YOUR PILOT NAME</h3>
              <div class="submit-row"><input type="text" maxlength="12" placeholder="PILOT" value="${escapeHtml(s.name || '')}" data-pname autocomplete="off"></div>
              <h3 class="mt">HOST</h3>
              <button class="btn primary" data-host>${ico('play')}CREATE A ROOM</button>
              <div class="hint mt">You get a five-letter code to send to your partner.</div>
              <h3 class="mt">JOIN</h3>
              <div class="submit-row"><input type="text" maxlength="5" placeholder="ROOM CODE" data-code autocomplete="off" spellcheck="false"><button class="btn gold" data-join>JOIN</button></div>
              <div class="hint mt coop-status" data-status>${escapeHtml(status)}</div>
            </div>
          </div>
        </div>`);
        backTo(() => { Coop.leave(true); UI.title(); });
        const st = (t) => { const el = root().querySelector('[data-status]'); if (el) el.innerHTML = t; };
        const saveName = () => { const el = root().querySelector('[data-pname]'); const v = ((el && el.value) || '').trim().slice(0, 12); if (v !== (s.name || '')) { s.name = v; Save.save(); } };
        click('[data-host]', async () => {
          saveName(); Audio.play('select'); st('Creating a room…');
          try { await Coop.host(Coop.cfg.mode === 'duel' ? { mode: 'main' } : null); render(); } catch (e) { Coop.leave(true); st(`<span style="color:var(--red)">${escapeHtml(e.message || 'Could not create a room.')}</span>`); }
        });
        const join = async () => {
          const inp = root().querySelector('[data-code]');
          const code = ((inp && inp.value) || '').trim().toUpperCase();
          if (!/^[A-Z]{5}$/.test(code)) { st('<span style="color:var(--red)">Room codes are five letters.</span>'); return; }
          saveName();
          Audio.play('select'); st('Connecting…');
          try { await Coop.join(code); render(); } catch (e) { Coop.leave(true); st(`<span style="color:var(--red)">${escapeHtml(e.message || 'Could not join.')}</span>`); }
        };
        click('[data-join]', join);
        setKeys((e) => {
          if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Enter' && e.target.dataset.code !== undefined) join(); return true; }
          if (e.key === 'Escape') { Audio.play('back'); UI.title(); return true; }
        });
        return;
      }
      const host = Coop.role === 'host', me = Coop.me, them = Coop.them, cfg = Coop.cfg;
      if (cfg.mode === 'duel') { UI.duels(); return; }
      const pilotCard = (p, mine) => {
        if (!p) return `<div class="coop-pilot empty"><div class="cp-wait">WAITING FOR PARTNER…</div><div class="hint">Send them the code <b class="coop-code">${escapeHtml(Coop.code)}</b></div></div>`;
        const sh = shipById(p.ship) || SHIPS[0];
        const ready = host ? (mine || p.ready) : p.ready;
        return `<div class="coop-pilot" style="--sc:${sh.color}"><img src="${shipImg(sh, 72)}" alt=""><div><div class="cp-name">${escapeHtml(p.name || 'PILOT')}${mine ? ' <span class="muted">(YOU)</span>' : ''}</div><div class="cp-ship" style="color:${sh.color}">${sh.name} · M${masteryLevel((p.prof && p.prof.mastery) || 0)}</div><div class="cp-ready ${ready ? 'on' : ''}">${mine && host ? 'HOST' : ready ? 'READY' : 'NOT READY'}</div></div></div>`;
      };
      const modes = [['main', 'MAIN RUN'], ['endless', 'ENDLESS'], ['bossrush', 'BOSS RUSH'], ['gauntlet', 'GAUNTLET']];
      const arena = arenaById(cfg.arena) || ARENAS[0];
      if (host) {
        if (!Unlocks.mode(cfg.mode)) cfg.mode = 'main';
        const ai = ARENAS.findIndex((a) => a.id === cfg.arena);
        if (ai < 0 || !Unlocks.arena(ai)) cfg.arena = 'grid';
        if (!Unlocks.diff(cfg.difficulty)) cfg.difficulty = 'normal';
      }
      set(`<div class="screen dim" data-coop-lobby>
        ${topbar('CO-OP LOBBY · ROOM ' + escapeHtml(Coop.code))}
        <div class="coop-lobby">
          <div class="col">
            <div class="panel"><h3>PILOTS</h3><div class="coop-pilots">${pilotCard(me, true)}${pilotCard(them, false)}</div></div>
            <div class="panel col" style="flex:1;min-height:0"><h3>YOUR SHIP</h3>
              <div class="ship-grid">${SHIPS.filter((sh) => Unlocks.ship(sh)).map((sh) => `<div class="ship-card ${me.ship === sh.id ? 'sel' : ''}" data-ship="${sh.id}" style="--sc:${sh.color}"><img src="${shipImg(sh)}" alt=""><div class="sn" style="color:${sh.color}">${sh.name}</div></div>`).join('')}</div>
            </div>
          </div>
          <div class="panel col coop-cfg">
            <h3>MISSION ${host ? '' : '<span class="muted">· THE HOST CHOOSES</span>'}</h3>
            ${host ? `
              <div class="tabs">${modes.map(([m, n]) => `<button class="tab ${cfg.mode === m ? 'active' : ''}" data-mode="${m}" ${Unlocks.mode(m) ? '' : 'disabled'}>${n}${Unlocks.mode(m) ? '' : LOCK}</button>`).join('')}</div>
              ${cfg.mode === 'gauntlet' ? '<div class="hint mt">All six arenas back to back.</div>' : `<div class="coop-arenas mt">${ARENAS.map((a, i) => `<button class="tab ${cfg.arena === a.id ? 'active' : ''}" data-arena="${a.id}" ${Unlocks.arena(i) ? '' : 'disabled'}>${a.name}${Unlocks.arena(i) ? '' : LOCK}</button>`).join('')}</div>`}
              <h3 class="mt">DIFFICULTY</h3>
              <div class="diff-row">${DIFF_ORDER.map((d) => `<button class="diff-btn ${cfg.difficulty === d ? 'sel' : ''}" style="--dc:${DIFFICULTIES[d].color}" data-diff="${d}" ${Unlocks.diff(d) ? '' : 'disabled'}>${DIFFICULTIES[d].name}${Unlocks.diff(d) ? '' : LOCK}</button>`).join('')}</div>`
            : `<div class="coop-sum"><div class="arena-card sel" style="--ac1:${arena.c1}"><div class="thumb" style="background-image:url(${arenaThumb(cfg.mode === 'gauntlet' ? ARENAS[0] : arena)})"></div><div class="an">${cfg.mode === 'gauntlet' ? 'ALL SIX ARENAS' : arena.name}</div></div>
                <div class="bd"><span>Mode</span><b>${(modes.find((m) => m[0] === cfg.mode) || modes[0])[1]}</b></div>
                <div class="bd"><span>Difficulty</span><b style="color:${DIFFICULTIES[cfg.difficulty].color}">${DIFFICULTIES[cfg.difficulty].name}</b></div></div>`}
            <div class="diff-desc">${escapeHtml(DIFFICULTIES[cfg.difficulty].desc)} Co-op adds 50% enemy health and 35% more spawns.</div>
            <div class="launch">
              ${host ? `<button class="btn primary" data-start ${Coop.canStart() ? '' : 'disabled'}>LAUNCH TOGETHER${ico('arrow')}</button><div class="hint mt" style="text-align:center">${!them ? 'Waiting for your partner to join.' : them.ready ? 'Your partner is ready.' : 'Waiting for your partner to press READY.'}</div>`
              : `<button class="btn ${me.ready ? 'gold' : 'primary'}" data-ready>${me.ready ? 'READY · WAITING FOR HOST' : 'READY'}</button><div class="hint mt" style="text-align:center">The host launches once you are ready.</div>`}
              <div class="hint mt coop-status" data-status>${escapeHtml(status)}</div>
            </div>
          </div>
        </div>
      </div>`);
      backTo(() => { Coop.leave(true); render('You left the room.'); });
      click('[data-ship]', (e, el) => { Audio.play('select'); Coop.setShip(el.dataset.ship); });
      click('[data-mode]', (e, el) => { if (!el.disabled) { Audio.play('select'); Coop.setCfg({ mode: el.dataset.mode }); } });
      click('[data-arena]', (e, el) => { if (!el.disabled) { Audio.play('select'); Coop.setCfg({ arena: el.dataset.arena }); } });
      click('[data-diff]', (e, el) => { if (!el.disabled) { Audio.play('select'); Coop.setCfg({ difficulty: el.dataset.diff }); } });
      click('[data-ready]', () => { Audio.play('select'); Coop.setReady(!Coop.me.ready); });
      click('[data-start]', () => { if (Coop.canStart()) { Audio.play('select'); Coop.start(); } });
      setKeys((e) => {
        if (e.key === 'Escape') { Audio.play('back'); Coop.leave(true); render('You left the room.'); return true; }
        if (e.key === 'Enter') { if (host) { if (Coop.canStart()) Coop.start(); } else Coop.setReady(!Coop.me.ready); return true; }
      });
    };
    UI._coopRender = render;
    render();
  },
  // ---------------- Duels ----------------
  duels(msg) {
    const s = Save.data, d = s.duel || (s.duel = { loadout: null, wins: 0, losses: 0, aiWins: {} });
    const shipOk = (id) => Unlocks.ship(shipById(id));
    let lo = cleanLoadout(d.loadout, shipOk);
    const store = () => { d.loadout = lo; Save.save(); if (Coop.link && Coop.cfg.mode === 'duel') Coop.refreshPilot(); };
    // what a loadout turns into in the arena
    const build = (L) => {
      const fu = L.fuse ? loadoutFusion(L) : null, out = [];
      for (const id of L.weapons) {
        if (fu && id === fu.b) continue;
        if (fu && id === fu.a) out.push({ name: FUSIONS[fu.f].name, color: FUSIONS[fu.f].color, img: wIcon(id, true), tag: (evolvesIn(L, fu.a) || evolvesIn(L, fu.b)) ? 'EVOLVED FUSION' : 'FUSION' });
        else out.push({ name: evolvesIn(L, id) ? WEAPONS[id].evo.name : WEAPONS[id].name.toUpperCase(), color: WEAPONS[id].color, img: wIcon(id, evolvesIn(L, id)), tag: evolvesIn(L, id) ? 'EVOLVED' : 'LV 5' });
      }
      return out;
    };
    const buildHtml = (L) => `<div class="duel-build">${build(L).map((b) => `<div class="db-w" style="--cc:${b.color}"><img src="${b.img}" alt=""><div><b>${escapeHtml(b.name)}</b><span>${b.tag}</span></div></div>`).join('')}
      <div class="db-p">${L.passives.map((id) => `<img src="${pIcon(id)}" title="${PASSIVES[id].name}" alt="">`).join('')}</div>${synRow({ weapons: L.weapons.map((id) => ({ id })) })}</div>`;
    const render = (status = msg || '') => {
      if (Coop.link && Coop.cfg.mode !== 'duel') { UI.coop(); return; }
      if (Coop.link) return lobby(status);
      const ship = shipById(lo.ship), fu = loadoutFusion(lo);
      set(`<div class="screen dim" data-coop-lobby>
        ${topbar('DUELS')}
        <div class="duel-wrap">
          <div class="panel col duel-builder">
            <h3>LOADOUT <span class="muted">· ${DUEL_WEAPONS} WEAPONS AND ${DUEL_PASSIVES} PASSIVES, ALL AT MAX LEVEL</span></h3>
            <div class="ship-grid small">${SHIPS.map((sh) => { const ok = Unlocks.ship(sh); return `<div class="ship-card ${lo.ship === sh.id ? 'sel' : ''} ${ok ? '' : 'locked'}" ${ok ? `data-dship="${sh.id}"` : ''} style="--sc:${sh.color}"><img src="${shipImg(sh, 56)}" alt=""><div class="sn" style="color:${sh.color}">${sh.name}${ok ? '' : LOCK}</div></div>`; }).join('')}</div>
            <h3 class="mt">WEAPONS <span class="muted">${lo.weapons.length}/${DUEL_WEAPONS}</span></h3>
            <div class="duel-picks">${WEAPON_IDS.map((id) => `<button class="dpick ${lo.weapons.includes(id) ? 'on' : ''}" data-dw="${id}" style="--cc:${WEAPONS[id].color}" title="${escapeHtml(WEAPONS[id].desc)}"><img src="${wIcon(id, evolvesIn(lo, id) && lo.weapons.includes(id))}" alt=""><span>${WEAPONS[id].name}<br>${elemTag(WEAPON_ELEM[id])}</span></button>`).join('')}</div>
            <h3 class="mt">PASSIVES <span class="muted">${lo.passives.length}/${DUEL_PASSIVES} · a weapon's evolution passive evolves it</span></h3>
            <div class="duel-picks">${DUEL_PASSIVE_IDS.map((id) => { const ev = lo.weapons.filter((w) => WEAPONS[w].evo.passive === id); return `<button class="dpick ${lo.passives.includes(id) ? 'on' : ''}" data-dp="${id}" style="--cc:${PASSIVES[id].color}" title="${escapeHtml(PASSIVES[id].desc)}"><img src="${pIcon(id)}" alt=""><span>${PASSIVES[id].name}</span>${ev.length ? `<em>EVOLVES ${ev.map((w) => WEAPONS[w].name.toUpperCase()).join(', ')}</em>` : ''}</button>`; }).join('')}</div>
            ${fu ? `<label class="duel-fuse"><input type="checkbox" data-dfuse ${lo.fuse ? 'checked' : ''}> Fuse ${WEAPONS[fu.a].name} and ${WEAPONS[fu.b].name} into <b style="color:${FUSIONS[fu.f].color}">${FUSIONS[fu.f].name}</b> (two weapons become one stronger weapon)</label>` : '<div class="hint mt">Pick two weapons that form a fusion recipe to fuse them.</div>'}
          </div>
          <div class="col duel-side">
            <div class="panel" style="--sc:${ship.color}"><h3>YOUR DUELIST</h3>
              <div class="duel-me"><img src="${shipImg(ship, 72)}" alt=""><div><div class="cp-name">${escapeHtml(s.name || 'PILOT')}</div><div style="color:${ship.color}">${ship.name} · ${escapeHtml(ship.perk)}</div><div class="muted">Ultimate: ${ship.ult.name}</div></div></div>
              ${buildHtml(lo)}
              <div class="hint mt">Record: <b>${d.wins}</b> wins · <b>${d.losses}</b> losses. Lab upgrades do not apply in duels, so both pilots start even.</div>
            </div>
            <div class="panel"><h3>VS COMPUTER</h3>
              <div class="duel-ai">${Object.entries(AI_LEVELS).map(([k, L]) => `<button class="btn" data-dai="${k}" style="--dc:${L.color};border-color:${L.color};color:${L.color}"><b>${L.name}</b><span>${escapeHtml(L.desc)}</span><span class="gold">${SH} ${L.reward}${(d.aiWins || {})[k] ? '' : ` · first win ×3`}</span></button>`).join('')}</div>
            </div>
            <div class="panel"><h3>ONLINE DUEL</h3>
              <div class="submit-row"><input type="text" maxlength="12" placeholder="PILOT NAME" value="${escapeHtml(s.name || '')}" data-pname autocomplete="off"></div>
              <div class="submit-row mt"><button class="btn primary" data-dhost>CREATE A ROOM</button><input type="text" maxlength="5" placeholder="CODE" data-code autocomplete="off" spellcheck="false"><button class="btn gold" data-djoin>JOIN</button></div>
              <div class="hint mt coop-status" data-status>${escapeHtml(status)}</div>
            </div>
            <div class="panel duel-rules"><h3>RULES</h3><div class="hint">First to two rounds. Each pilot's duel hull is ${DUEL_HP}× their ship's max hull. Dashing makes you untouchable for a moment. Dealing damage charges your ultimate. Time Stop freezes your opponent for 2s and Phase Shift slows them.</div></div>
          </div>
        </div>
      </div>`);
      backTo(() => UI.title());
      const st = (t) => { const el = root().querySelector('[data-status]'); if (el) el.innerHTML = t; };
      const saveName = () => { const el = root().querySelector('[data-pname]'); const v = ((el && el.value) || '').trim().slice(0, 12); if (v !== (s.name || '')) { s.name = v; Save.save(); } };
      click('[data-dship]', (e, el) => { lo.ship = el.dataset.dship; store(); Audio.play('select'); render(); });
      click('[data-dw]', (e, el) => {
        const id = el.dataset.dw, i = lo.weapons.indexOf(id);
        if (i >= 0) { if (lo.weapons.length > 1) lo.weapons.splice(i, 1); }
        else { if (lo.weapons.length >= DUEL_WEAPONS) lo.weapons.shift(); lo.weapons.push(id); }
        if (!loadoutFusion(lo)) lo.fuse = false;
        store(); Audio.play('select'); render();
      });
      click('[data-dp]', (e, el) => {
        const id = el.dataset.dp, i = lo.passives.indexOf(id);
        if (i >= 0) lo.passives.splice(i, 1); else { if (lo.passives.length >= DUEL_PASSIVES) lo.passives.shift(); lo.passives.push(id); }
        store(); Audio.play('select'); render();
      });
      on('[data-dfuse]', 'change', (e, el) => { lo.fuse = el.checked; store(); Audio.play('select'); render(); });
      click('[data-dai]', (e, el) => { saveName(); store(); Audio.play('select'); App.startDuelAI(el.dataset.dai, lo); });
      click('[data-dhost]', async () => {
        saveName(); store(); Audio.play('select'); st('Creating a room…');
        try { await Coop.host({ mode: 'duel', arena: 'grid', difficulty: 'normal' }); render(); } catch (e) { Coop.leave(true); st(`<span style="color:var(--red)">${escapeHtml(e.message || 'Could not create a room.')}</span>`); }
      });
      const join = async () => {
        const inp = root().querySelector('[data-code]'), code = ((inp && inp.value) || '').trim().toUpperCase();
        if (!/^[A-Z]{5}$/.test(code)) { st('<span style="color:var(--red)">Room codes are five letters.</span>'); return; }
        saveName(); store(); Audio.play('select'); st('Connecting…');
        try { await Coop.join(code); render(); } catch (e) { Coop.leave(true); st(`<span style="color:var(--red)">${escapeHtml(e.message || 'Could not join.')}</span>`); }
      };
      click('[data-djoin]', join);
      setKeys((e) => {
        if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Enter' && e.target.dataset.code !== undefined) join(); return true; }
        if (e.key === 'Escape') { Audio.play('back'); UI.title(); return true; }
      });
    };
    // online: both pilots' loadouts, ready and start
    const lobby = (status) => {
      const host = Coop.role === 'host', me = Coop.me, them = Coop.them;
      const card = (p, mine) => {
        if (!p) return `<div class="coop-pilot empty"><div class="cp-wait">WAITING FOR OPPONENT…</div><div class="hint">Send them the code <b class="coop-code">${escapeHtml(Coop.code)}</b></div></div>`;
        const L = cleanLoadout(p.duel), sh = shipById(L.ship), ready = host ? (mine || p.ready) : p.ready;
        return `<div class="panel duel-card" style="--sc:${sh.color}"><div class="duel-me"><img src="${shipImg(sh, 64)}" alt=""><div><div class="cp-name">${escapeHtml(p.name || 'PILOT')}${mine ? ' <span class="muted">(YOU)</span>' : ''}</div><div style="color:${sh.color}">${sh.name}</div><div class="cp-ready ${ready ? 'on' : ''}">${mine && host ? 'HOST' : ready ? 'READY' : 'NOT READY'}</div></div></div>${buildHtml(L)}</div>`;
      };
      set(`<div class="screen dim" data-coop-lobby>
        ${topbar('DUEL · ROOM ' + escapeHtml(Coop.code))}
        <div class="duel-lobby">${card(me, true)}<div class="duel-vs">VS</div>${card(them, false)}</div>
        <div class="launch" style="text-align:center">
          ${host ? `<button class="btn primary" data-start ${Coop.canStart() ? '' : 'disabled'}>START DUEL${ico('arrow')}</button><div class="hint mt">${!them ? 'Waiting for your opponent to join.' : them.ready ? 'Your opponent is ready.' : 'Waiting for your opponent to press READY.'}</div>`
          : `<button class="btn ${me.ready ? 'gold' : 'primary'}" data-ready>${me.ready ? 'READY · WAITING FOR HOST' : 'READY'}</button>`}
          <button class="btn mt" data-editlo>EDIT MY LOADOUT</button>
          <div class="hint mt coop-status" data-status>${escapeHtml(status || '')}</div>
        </div>
      </div>`);
      backTo(() => { Coop.leave(true); render('You left the room.'); });
      click('[data-ready]', () => { Audio.play('select'); Coop.setReady(!Coop.me.ready); });
      click('[data-start]', () => { if (Coop.canStart()) { Audio.play('select'); Coop.start(); } });
      click('[data-editlo]', () => { Audio.play('select'); editing(); });
      setKeys((e) => {
        if (e.key === 'Escape') { Audio.play('back'); Coop.leave(true); render('You left the room.'); return true; }
        if (e.key === 'Enter') { if (host) { if (Coop.canStart()) Coop.start(); } else Coop.setReady(!Coop.me.ready); return true; }
      });
    };
    // edit the loadout while staying in the room: the builder without the room controls
    const editing = () => {
      const link = Coop.link; Coop.link = null;
      try { render(); } finally { Coop.link = link; }
      const done = document.createElement('button');
      done.className = 'btn primary'; done.textContent = 'DONE · BACK TO ROOM'; done.style.marginLeft = '12px';
      const bar = root().querySelector('.topbar h2'); if (bar) bar.after(done);
      done.addEventListener('click', () => { Audio.play('select'); Coop.refreshPilot(); render(); });
      for (const el of root().querySelectorAll('.duel-side .panel:nth-child(2), .duel-side .panel:nth-child(3)')) el.style.display = 'none';
      backTo(() => { Coop.refreshPilot(); render(); });
    };
    UI._coopRender = () => { if (!root().querySelector('.duel-builder')) render(); };
    render();
  },
  duelResults(r) {
    const me = r.players[r.local], foe = r.players[1 - r.local], won = r.won;
    const row = (p, i) => { const sh = shipById(p.ship); return `<div class="panel duel-card" style="--sc:${p.color}"><div class="duel-me"><img src="${shipImg(sh, 56)}" alt=""><div><div class="cp-name">${escapeHtml(p.name)}${i === r.local ? ' <span class="muted">(YOU)</span>' : ''}</div><div style="color:${p.color}">${sh.name}</div><div class="gold">${r.wins[i]} ROUND${r.wins[i] === 1 ? '' : 'S'}</div></div></div><div class="hint">Damage dealt: <b>${fmtNum(p.damage)}</b></div></div>`; };
    set(`<div class="screen overlay">
      <div class="lvl-title" style="color:${won ? 'var(--gold)' : '#ff3d5e'}">${r.reason === 'disconnected' ? 'LINK LOST' : r.reason === 'abandoned' ? 'DUEL ABANDONED' : won ? 'VICTORY' : 'DEFEAT'}</div>
      <div class="lvl-sub">${escapeHtml(me.name)} ${r.wins[r.local]} – ${r.wins[1 - r.local]} ${escapeHtml(foe.name)}${r.ai ? ' · ' + AI_LEVELS[r.ai].name + ' COMPUTER' : ' · ONLINE'}</div>
      <div class="duel-lobby mt">${row(r.players[0], 0)}<div class="duel-vs">VS</div>${row(r.players[1], 1)}</div>
      ${r.shards ? `<div class="gold mt" style="text-align:center">+${SH} ${r.shards} shards${r.firstWin ? ' · first win against this level' : ''}</div>` : ''}
      <div class="res-actions" style="justify-content:center">
        ${r.ai ? '<button class="btn primary" data-rematch data-primary>REMATCH · ENTER</button>' : Coop.link ? '<button class="btn primary" data-dlobby data-primary>BACK TO ROOM · ENTER</button>' : ''}
        <button class="btn" data-dmenu>DUELS MENU</button>
      </div>
    </div>`);
    const back = () => { App.toMenu(); UI.duels(); };
    click('[data-rematch]', () => { Audio.play('select'); App.retry(); });
    click('[data-dlobby]', () => { Audio.play('select'); App.toMenu(); if (Coop.link) Coop.backToLobby(); UI.duels(); });
    click('[data-dmenu]', () => { Audio.play('back'); if (Coop.link) Coop.leave(true); back(); });
    setKeys((e) => {
      if (e.key === 'Enter') { const b = root().querySelector('[data-primary]'); if (b) b.click(); return true; }
      if (e.key === 'Escape') { if (Coop.link) Coop.leave(true); back(); return true; }
    });
  },
  // co-op level-up / relic: show who is still choosing
  coopWait() {
    const run = App.run;
    if (!run || !run.multi) return;
    const left = run.coopWaiting().filter((P) => P.idx !== run.local);
    if (run.sentSeq !== run.menuSeq) {
      // still choosing here: just flag that the partner is done
      const b = root().querySelector('[data-partner]');
      if (b && !left.length) { b.classList.add('on'); b.textContent = 'PARTNER HAS CHOSEN'; }
      return;
    }
    set(`<div class="screen overlay">
      <div class="lvl-title">${run.state === 'relic' ? 'RELIC CHOSEN' : 'UPGRADE CHOSEN'}</div>
      <div class="lvl-sub">${left.length ? `WAITING FOR ${left.map((P) => escapeHtml(P.name)).join(', ')} TO CHOOSE` : 'STARTING…'}</div>
      <div class="coop-spin"></div>
      <div class="hint mt">Play resumes once both pilots have chosen.</div>
    </div>`);
    setKeys(() => true);
    UI._padCards = null;
  },

  // ---------------- Daily ----------------
  daily() {
    const d = dailyConfig();
    const ship = shipById(d.ship), arena = arenaById(d.arena), mod = MODIFIERS.find((m) => m.id === d.mod);
    const best = Save.data.dailyDone[d.date];
    set(`<div class="screen dim">
      ${topbar('DAILY CHALLENGE')}
      <div class="daily">
        <div class="panel">
          <h3>${d.date} · SAME RUN FOR EVERYONE</h3>
          <div class="mod">${mod.name}</div>
          <div class="muted" style="font-size:17px;margin:4px 0 16px">${escapeHtml(mod.desc)}</div>
          <div class="kv"><img src="${shipImg(ship, 64)}" style="width:52px;height:52px"><div><b style="color:${ship.color}">SHIP: ${ship.name}</b><span>${escapeHtml(ship.perk)} You can fly it even if it is locked.</span></div></div>
          <div class="kv"><div class="athumb" style="background-image:url(${arenaThumb(arena)});border-color:${arena.c1}"></div><div><b style="color:${arena.c1}">ARENA: ${arena.name}</b><span>${escapeHtml(arena.desc)}</span></div></div>
          <div class="kv"><div style="flex:0 0 52px;width:52px;height:52px;display:grid;place-items:center;font-family:var(--head);font-size:22px;font-weight:900;border:2px solid ${DIFFICULTIES[d.difficulty].color};border-radius:50%;color:${DIFFICULTIES[d.difficulty].color};box-shadow:0 0 10px ${DIFFICULTIES[d.difficulty].color}">${d.difficulty === 'nightmare' ? 'III' : d.difficulty === 'hard' ? 'II' : 'I'}</div><div><b style="color:${DIFFICULTIES[d.difficulty].color}">${DIFFICULTIES[d.difficulty].name}</b><span>Daily runs earn ×1.5 Shards. Upgrade offers are the same for every player.</span></div></div>
          <div class="mt">${best !== undefined ? `Your best today: <b class="gold">${fmtNum(best)}</b>` : '<span class="gold">You have not played today\'s challenge yet.</span>'}</div>
          <button class="btn primary mt" data-play style="width:100%">PLAY DAILY${ico('arrow')}</button>
        </div>
        <div class="panel" style="min-height:400px"><h3>TODAY'S LEADERBOARD <span class="lb-status" id="lbs"></span></h3><div id="lbt"><div class="empty">Loading…</div></div></div>
      </div>
    </div>`);
    backTo(() => UI.title());
    click('[data-play]', () => App.startRun({ mode: 'daily', arena: d.arena, ship: d.ship, difficulty: d.difficulty, mod: d.mod, seed: d.seed, daily: d.date }));
    UI.loadBoard(boardKey('daily', null, null, d.date), document.getElementById('lbt'), document.getElementById('lbs'), 15);
  },

  async loadBoard(key, el, statusEl, limit = 50, highlightId) {
    const res = await Leaderboard.fetch(key, limit);
    if (!el.isConnected) return;
    if (statusEl) {
      statusEl.className = 'lb-status ' + (res.online ? 'on' : 'off');
      statusEl.textContent = res.online ? 'ONLINE' : Leaderboard.online ? 'OFFLINE (could not reach server)' : 'THIS DEVICE ONLY';
    }
    // a personal best that never reached the online board (closed tab, lost connection, old version) is sent now
    if (res.online && !key.startsWith('heat_') && !(UI._lbSynced || (UI._lbSynced = new Set())).has(key)) {
      UI._lbSynced.add(key);
      const best = Save.data.best[key] || 0;
      const mine = res.entries.find((e) => e.pid && e.pid === Save.data.pid);
      const lowest = res.entries.length >= limit ? res.entries[res.entries.length - 1].score : 0;
      if (best > 0 && (!mine || mine.score < best) && best > lowest) {
        const h = (Save.data.history || []).find((x) => x.score === best && (x.board ? x.board === key : boardKey(x.mode, x.arena, x.difficulty, todayKey()) === key)) || {};
        const sent = await Leaderboard.submit(key, { name: pilotName(), pid: Save.data.pid, score: best, ship: h.ship || '', time: h.time || 0, kills: h.kills || 0, level: h.level || 0, won: !!h.won });
        if (sent.ok && el.isConnected) return UI.loadBoard(key, el, statusEl, limit, highlightId);
      }
    }
    if (!res.entries.length) { el.innerHTML = '<div class="empty">No scores yet. Be the first!</div>'; return; }
    if (key.startsWith('heat_')) { el.innerHTML = heatTable(key, res.entries.slice(0, limit)); return; }
    const isRush = key.startsWith('bossrush');
    const myName = (Save.data.name || '').toLowerCase();
    el.innerHTML = `<table class="lb"><tr><th>#</th><th>PILOT</th><th>SHIP</th><th>${isRush ? 'TIME' : 'LEVEL'}</th><th style="text-align:right">${isRush ? 'SCORE' : 'SCORE'}</th></tr>
      ${res.entries.slice(0, limit).map((e, i) => {
        const sh = SHIPS.find((s) => s.id === e.ship);
        const me = (highlightId && e.id === highlightId) || e.mine || (e.pid && e.pid === Save.data.pid) || (!e.pid && myName && String(e.name).toLowerCase() === myName);
        return `<tr class="${me ? 'me' : ''}"><td class="rank">${i + 1}</td><td class="nm">${escapeHtml(e.name)}${e.won ? ` <span class="gold" title="Victory">${ico('star')}</span>` : ''}</td><td style="color:${sh ? sh.color : '#fff'}">${sh ? sh.name : '?'}</td><td>${isRush ? fmtTimeMs(e.time || 0) : e.level ? 'LV ' + e.level : '—'}</td><td class="sc" title="${fmtNum(e.score)}">${fmtScore(e.score)}</td></tr>`;
      }).join('')}</table>`;
  },

  // ---------------- Hangar ----------------
  hangar(focusId) {
    let cur = focusId || Save.data.lastShip;
    const render = () => {
      const s = Save.data;
      const ship = shipById(cur);
      const ok = Unlocks.ship(ship);
      const u = ship.unlock;
      const ach = u.type === 'ach' ? ACHIEVEMENTS.find((a) => a.id === u.id) : null;
      set(`<div class="screen dim">
        ${topbar('HANGAR')}
        <div class="setup" style="grid-template-columns: 1fr 380px">
          <div class="panel col" style="min-height:0"><h3>SHIPS · ${SHIPS.filter((x) => Unlocks.ship(x)).length} / ${SHIPS.length} UNLOCKED</h3>
            <div class="ship-grid">${SHIPS.map((sh) => {
              const o = Unlocks.ship(sh);
              return `<div class="ship-card ${cur === sh.id ? 'sel' : ''} ${o ? '' : 'locked'}" data-ship="${sh.id}" style="--sc:${sh.color}">
                ${o ? '' : `<span class="lock">${sh.unlock.type === 'shards' ? SH + sh.unlock.cost : ico('lock')}</span>`}<img src="${shipImg(sh)}"><div class="sn" style="color:${o ? sh.color : ''}">${sh.name}</div>
                <div class="hint">${s.stats.shipWins[sh.id] ? s.stats.shipWins[sh.id] + ' wins' : (s.stats.shipRuns[sh.id] || 0) + ' runs'}</div></div>`;
            }).join('')}</div>
          </div>
          <div class="panel col detail" style="--sc:${ship.color}">
            <img src="${shipImg(equipped(ship), 160)}" style="width:116px;height:116px;margin:0 auto">
            <div class="dn" style="color:${ship.color};text-align:center">${ship.name}</div>
            <div class="dd" style="text-align:center">${escapeHtml(ship.desc)}</div>
            <div class="statrow"><span>HULL</span><div class="statbar"><i style="width:${ship.stats.hp / 1.65}%"></i></div><b>${ship.stats.hp}</b></div>
            <div class="statrow"><span>SPEED</span><div class="statbar"><i style="width:${ship.stats.speed / 3.3}%"></i></div><b>${ship.stats.speed}</b></div>
            <div class="hint">${escapeHtml(ship.perk)}</div>
            <div class="kv">${ship.weapon === 'random' ? '<b style="width:34px;text-align:center;font-size:22px">?</b>' : `<img src="${wIcon(ship.weapon)}">`}<div><b>${ship.weapon === 'random' ? 'RANDOM' : WEAPONS[ship.weapon].name.toUpperCase()}</b><em class="sig">SIGNATURE · +50% DMG</em><span>${ship.weapon === 'random' ? 'Random each run.' : escapeHtml(WEAPONS[ship.weapon].desc)}</span></div></div>
            ${ok ? masteryBlock(ship) : `<div class="kv"><b style="width:34px;text-align:center;font-size:22px;color:var(--gold)">${ico('bolt')}</b><div><b style="color:var(--gold)">${ship.ult.name}</b><span>${escapeHtml(ship.ult.desc)}</span></div></div>`}
            <div class="launch">
              ${ok ? `<button class="btn primary" data-fly>FLY THIS SHIP${ico('arrow')}</button>`
                : u.type === 'shards' ? `<button class="btn gold" data-buy ${s.shards >= u.cost ? '' : 'disabled'} style="width:100%">UNLOCK FOR ${SH} ${u.cost}</button>${s.shards < u.cost ? `<div class="lockmsg">You need ${u.cost - s.shards} more Shards.</div>` : ''}`
                : `<div class="lockmsg">Earn the award <b>${escapeHtml(ach.name)}</b>: ${escapeHtml(ach.desc)}</div>`}
            </div>
          </div>
        </div>
      </div>`);
      backTo(() => UI.title());
      click('[data-ship]', (e, el) => { cur = el.dataset.ship; Audio.play('select'); render(); });
      click('[data-buyskin]', (e, el) => { const k = SKINS.find((x) => x.id === el.dataset.buyskin); if (!k || s.shards < k.cost) return; if (!confirm(`Buy the ${k.name} paint job for ${k.cost} shards? It works on every ship.`)) return; s.shards -= k.cost; (s.paints || (s.paints = {}))[k.id] = true; const L = s.loadout || (s.loadout = {}); L[ship.id] = { ...(L[ship.id] || {}), skin: k.id }; Save.save(); Audio.play('coin'); render(); });
      click('[data-skin]', (e, el) => { const L = s.loadout || (s.loadout = {}); L[ship.id] = { ...(L[ship.id] || {}), skin: el.dataset.skin }; Save.save(); Audio.play('select'); render(); });
      click('[data-ult]', (e, el) => { const L = s.loadout || (s.loadout = {}); L[ship.id] = { ...(L[ship.id] || {}), ult: el.dataset.ult }; Save.save(); Audio.play('select'); render(); });
      click('[data-buy]', () => {
        if (s.shards < u.cost) return;
        s.shards -= u.cost; s.ships[ship.id] = true; Save.save();
        Audio.play('evolve');
        UI.toast('SHIP UNLOCKED', ship.name);
        App.checkAchievements(null);
        render();
      });
      click('[data-fly]', () => { (UI._sel || (UI._sel = { mode: 'main', arena: s.lastArena, ship: cur, diff: s.lastDifficulty })).ship = cur; UI.setup(); });
    };
    render();
  },

  // ---------------- Heat rules ----------------
  heatScreen(sel, back) {
    const s = Save.data;
    s.heatCfg = s.heatCfg || {};
    const render = () => {
      const cfg = s.heatCfg, h = heatOf(cfg);
      const best = (s.heatBest || {})[heatKey(sel.mode, sel.arena)] || 0;
      const where = sel.mode === 'main' ? arenaById(sel.arena).name : sel.mode === 'gauntlet' ? 'The Gauntlet' : sel.mode === 'endless' ? 'Endless (reach 10:00)' : 'Boss Rush';
      set(`<div class="screen dim">
        ${topbar('HEAT')}
        <div class="heat-head"><div class="heat-big">${h}<small>/ ${HEAT_MAX}</small></div>
          <div><div><b>×${heatScore(h).toFixed(2)} score · ×${heatShards(h).toFixed(1)} shards</b></div>
          <div class="hint">Switch on extra rules for Nightmare runs. Every rank adds Heat. Clearing ${escapeHtml(where)} at a new best Heat pays 40 shards per Heat above your old record (best here: ${best ? 'Heat ' + best : 'none'}). Clear any run at Heat 6, 12 and 18 to earn the Inferno, Eclipse and Supernova paint jobs (highest cleared: ${s.heatMax || 0}).</div></div>
          <button class="btn small" data-hclear>RESET</button></div>
        <div class="heat-grid">${HEAT_RULES.map((r) => { const k = cfg[r.id] || 0; return `<button class="hrule ${k ? 'on' : ''}" data-rule="${r.id}" style="--hc:${r.color}">
          <div class="hn">${r.name.toUpperCase()}<span>${r.pts.map((p, i) => `<i class="${i < k ? 'on' : ''}">${p}</i>`).join('')}</span></div>
          <div class="hd">${escapeHtml(r.desc(Math.max(1, k)))}${r.pts.length > 1 && k > 0 && k < r.pts.length ? `<em> Next rank: ${escapeHtml(r.desc(k + 1))}</em>` : ''}</div></button>`; }).join('')}</div>
        <div class="hint mt" style="text-align:center">Click a rule to add a rank; clicking at max rank switches it off. Right-click removes a rank. The numbers show how much Heat each rank adds.</div>
      </div>`);
      backTo(back);
      click('[data-rule]', (e, el) => { const r = HEAT_RULES.find((x) => x.id === el.dataset.rule); const k = cfg[r.id] || 0; cfg[r.id] = k >= r.pts.length ? 0 : k + 1; Save.save(); Audio.play('select'); render(); });
      root().querySelectorAll('[data-rule]').forEach((el) => el.addEventListener('contextmenu', (e) => { e.preventDefault(); const id = el.dataset.rule; cfg[id] = Math.max(0, (cfg[id] || 0) - 1); Save.save(); Audio.play('back'); render(); }));
      click('[data-hclear]', () => { s.heatCfg = {}; Save.save(); Audio.play('back'); render(); });
      setKeys((e) => { if (e.key === 'Escape') { back(); return true; } });
    };
    render();
  },

  // ---------------- Lab ----------------
  lab() {
    const render = () => {
      const s = Save.data;
      set(`<div class="screen dim">
        ${topbar('RESEARCH LAB')}
        <div class="hint" style="margin-bottom:14px">Permanent upgrades that apply to every ship in every run. Max out a stat upgrade to unlock Overclock tiers.</div>
        <div class="lab-grid">${LAB.map((u) => {
          const lv = s.lab[u.id] || 0;
          const max = lv >= u.max;
          const cost = labCost(u, lv);
          const canOC = LAB_OC.includes(u.id), oc = (s.labOC || {})[u.id] || 0, occ = ocCost(u, oc);
          return `<div class="lab ${max ? 'max' : ''} ${oc ? 'oc' : ''}">
            <div class="flex"><div class="ln">${u.name.toUpperCase()}</div><span class="sp"></span><span class="hint">${lv}/${u.max}${oc ? ` <b class="occ">+${oc} OC</b>` : ''}</span></div>
            <div class="ld">${escapeHtml(u.desc)}${u.max > 1 ? ' per tier' : ''}</div>
            <div class="tiers">${Array.from({ length: u.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}${canOC && max ? Array.from({ length: OC_MAX }, (_, i) => `<i class="ocp ${i < oc ? 'on' : ''}"></i>`).join('') : ''}</div>
            ${!max ? `<button class="btn small gold" data-buy="${u.id}" ${s.shards >= cost ? '' : 'disabled'}>UPGRADE · ${SH} ${fmtNum(cost)}</button>` : canOC && oc < OC_MAX ? `<button class="btn small ocb" data-oc="${u.id}" ${s.shards >= occ ? '' : 'disabled'}>OVERCLOCK (half effect) · ${SH} ${fmtNum(occ)}</button>` : `<button class="btn small" disabled>${canOC ? 'FULLY OVERCLOCKED' : 'MAXED'}</button>`}
          </div>`;
        }).join('')}</div>
        <div class="mt"><button class="btn small danger" data-refund>REFUND ALL (free)</button></div>
      </div>`);
      backTo(() => UI.title());
      click('[data-buy]', (e, el) => {
        const u = LAB.find((x) => x.id === el.dataset.buy);
        const lv = s.lab[u.id] || 0;
        const cost = labCost(u, lv);
        if (s.shards < cost || lv >= u.max) return;
        s.shards -= cost; s.lab[u.id] = lv + 1; s.stats.labBought++;
        Save.save(); Audio.play('levelup');
        App.checkAchievements(null);
        render();
      });
      click('[data-oc]', (e, el) => {
        const u = LAB.find((x) => x.id === el.dataset.oc);
        const oc = (s.labOC || {})[u.id] || 0, cost = ocCost(u, oc);
        if (s.shards < cost || oc >= OC_MAX || (s.lab[u.id] || 0) < u.max) return;
        s.shards -= cost; (s.labOC || (s.labOC = {}))[u.id] = oc + 1;
        Save.save(); Audio.play('levelup'); render();
      });
      click('[data-refund]', () => {
        if (!confirm('Refund every Lab upgrade? You get all Shards back.')) return;
        let total = 0;
        for (const u of LAB) { const lv = s.lab[u.id] || 0; for (let i = 0; i < lv; i++) total += labCost(u, i); const oc = (s.labOC || {})[u.id] || 0; for (let k = 0; k < oc; k++) total += ocCost(u, k); }
        s.lab = {}; s.labOC = {}; s.shards += total; Save.save(); Audio.play('coin'); render();
      });
    };
    render();
  },

  // ---------------- Leaderboards ----------------
  leaderboards(initial) {
    // open on the board of the last run played
    const last = (Save.data.history || []).find((h) => ['main', 'daily', 'endless', 'bossrush', 'gauntlet'].includes(h.mode)) || {};
    const st = UI._lb || (UI._lb = { mode: last.mode || 'main', arena: last.arena || Save.data.lastArena || 'grid', diff: DIFFICULTIES[last.difficulty] ? last.difficulty : 'normal', day: 0 });
    if (initial) Object.assign(st, initial);
    const render = () => {
      const day = new Date(Date.now() - st.day * 86400000);
      const date = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}-${String(day.getUTCDate()).padStart(2, '0')}`;
      const heat = st.mode === 'heat', hm = HEAT_MAPS.find((m) => m.key === st.hm);
      const key = heat ? (hm ? hm.board : LADDER_BOARD) : boardKey(st.mode, st.arena, st.diff, date);
      set(`<div class="screen dim">
        ${topbar('LEADERBOARDS')}
        <div class="wide panel">
          <div class="flex">
            <div class="tabs">${[['main', 'MAIN'], ['daily', 'DAILY'], ['endless', 'ENDLESS'], ['bossrush', 'BOSS RUSH'], ['gauntlet', 'GAUNTLET'], ['heat', 'HEAT']].map(([m, n]) => `<button class="tab ${st.mode === m ? 'active' : ''}" data-m="${m}">${n}</button>`).join('')}</div>
            <span class="sp"></span><span class="lb-status" id="lbs"></span>
          </div>
          <div class="flex mt">
            ${st.mode === 'main' ? `<div class="tabs">${ARENAS.map((a) => `<button class="tab ${st.arena === a.id ? 'active' : ''}" data-a="${a.id}" style="${st.arena === a.id ? `border-color:${a.c1}` : ''}">${a.name}</button>`).join('')}</div>` : ''}
            ${st.mode === 'daily' ? `<div class="tabs"><button class="tab ${st.day === 0 ? 'active' : ''}" data-day="0">TODAY</button><button class="tab ${st.day === 1 ? 'active' : ''}" data-day="1">YESTERDAY</button></div><span class="hint">${date}</span>` : ''}
            ${heat ? `<div class="tabs heat-tabs"><button class="tab ${!hm ? 'active' : ''}" data-hm="">HEAT LADDER</button>${HEAT_MAPS.map((m) => `<button class="tab ${hm === m ? 'active' : ''}" data-hm="${m.key}" style="${hm === m ? `border-color:${m.color}` : ''}">${m.name}</button>`).join('')}</div>` : ''}
            ${st.mode !== 'daily' && !heat ? `<span class="sp"></span><div class="tabs">${DIFF_ORDER.map((d) => `<button class="tab ${st.diff === d ? 'active' : ''}" data-d="${d}">${DIFFICULTIES[d].name}</button>`).join('')}</div>` : ''}
          </div>
          ${heat ? heatRecords(hm) : ''}
          <div id="lbt" class="mt"><div class="empty">Loading…</div></div>
        </div>
      </div>`);
      backTo(() => UI.title());
      click('[data-hm]', (e, el) => { st.hm = el.dataset.hm || null; render(); });
      click('[data-m]', (e, el) => { st.mode = el.dataset.m; render(); });
      click('[data-a]', (e, el) => { st.arena = el.dataset.a; render(); });
      click('[data-d]', (e, el) => { st.diff = el.dataset.d; render(); });
      click('[data-day]', (e, el) => { st.day = +el.dataset.day; render(); });
      const load = () => UI.loadBoard(key, document.getElementById('lbt'), document.getElementById('lbs'));
      // records set before Heat boards existed (or under an old name) are posted when the board opens
      if (heat && Save.data.heatOn) postHeatRecords(pilotName()).then(load, load); else load();
    };
    render();
  },

  // ---------------- Achievements ----------------
  achievements() {
    const s = Save.data;
    const done = ACHIEVEMENTS.filter((a) => s.achievements[a.id]).length;
    set(`<div class="screen dim">
      ${topbar(`AWARDS · ${done}/${ACHIEVEMENTS.length}`)}
      <div class="ach-grid">${ACHIEVEMENTS.map((a) => {
        const d = !!s.achievements[a.id];
        return `<div class="ach ${d ? 'done' : ''}"><div class="ai"><span>${d ? ico('star') : ico('lock')}</span></div><div><div class="an">${a.name.toUpperCase()}</div><div class="ad">${escapeHtml(a.desc)}</div></div><div class="ar">${d ? 'EARNED' : SH + a.reward}</div></div>`;
      }).join('')}</div>
    </div>`);
    backTo(() => UI.title());
  },

  // ---------------- Codex ----------------
  codex(tab = 'weapons') {
    const s = Save.data, c = s.codex;
    const tabs = [['weapons', 'WEAPONS'], ['passives', 'PASSIVES'], ['fusions', 'FUSIONS'], ['enemies', 'ENEMIES'], ['bosses', 'BOSSES']].filter(([t]) => t !== 'fusions' || featOn('fusions'));
    if (tab === 'fusions' && !featOn('fusions')) tab = 'weapons';
    let body = '';
    if (tab === 'weapons') {
      body = WEAPON_IDS.map((id) => {
        const W = WEAPONS[id], known = c.weapons[id], evo = c.evolutions[id];
        return `<div class="cx ${known ? '' : 'unknown'}"><img src="${wIcon(id, false)}"><div><div class="cn" style="color:${W.color}">${known ? W.name.toUpperCase() : '???'} ${featOn('synergy') ? elemTag(WEAPON_ELEM[id]) : ''}</div><div class="cd">${known ? escapeHtml(W.desc) : 'Not yet discovered.'}</div>
          <div class="evo">${evo ? `<b>EVOLUTION: ${W.evo.name}</b><br><span class="muted">${escapeHtml(W.evo.desc)}</span>` : `<b>EVOLUTION: ???</b>`}<br><span class="muted">Recipe: Max level + ${known ? PASSIVES[W.evo.passive].name : '???'}</span></div></div></div>`;
      }).join('');
    } else if (tab === 'passives') {
      body = Object.keys(PASSIVES).map((id) => {
        const p = PASSIVES[id], known = c.passives[id];
        const evos = WEAPON_IDS.filter((w) => WEAPONS[w].evo.passive === id).map((w) => WEAPONS[w].name);
        return `<div class="cx ${known ? '' : 'unknown'}"><img src="${pIcon(id)}"><div><div class="cn" style="color:${p.color}">${known ? p.name.toUpperCase() : '???'}</div><div class="cd">${known ? escapeHtml(p.desc) + ' Max level ' + p.max + '.' : 'Not yet discovered.'}</div>${known ? `<div class="evo muted">Evolves: ${evos.join(', ')}</div>` : ''}</div></div>`;
      }).join('');
    } else if (tab === 'fusions') {
      const cf = c.fusions || {}, ca = c.ascended || {}, fm = s.fmast || {};
      body = Object.keys(FUSIONS).map((id) => {
        const F = FUSIONS[id], known = cf[id], A = ASCENDED['asc_' + id], m = fm[id] || 0;
        const els = [...new Set([WEAPON_ELEM[F.a], WEAPON_ELEM[F.b]])].map(elemTag).join('');
        const mast = m ? `<div class="evo" style="color:var(--gold)">${m >= 2 ? '★★ ASCENDED MASTERY · +20% damage with this fusion' : '★ MASTERED · +10% damage with this fusion (ascend it for +10% more)'}
            <button class="btn small trail-btn ${s.trail === id ? 'on' : ''}" data-trail="${id}" style="--tc:${F.color}">${s.trail === id ? 'ENGINE TRAIL ON' : 'USE ENGINE TRAIL'}</button></div>` : known ? '<div class="evo muted">Evolve this fusion in a run to master it: +10% damage with it forever and its engine trail.</div>' : '';
        const asc = A ? `<div class="evo"><span class="muted">Ascension: evolved + max-level ${WEAPONS[A.third].name} → </span><b style="color:${ca[A.id] ? '#ffd23b' : 'inherit'}">${ca[A.id] ? A.name : '???'}</b>${ca[A.id] ? `<div class="muted">${escapeHtml(A.desc)}</div>` : ''}</div>` : '';
        return `<div class="cx ${known ? '' : 'unknown'}"><span class="fic2"><img src="${wIcon(F.a, true)}"><img src="${wIcon(F.b, true)}"></span><div><div class="cn" style="color:${F.color}">${known ? F.name : '???'} ${m ? '<span style="color:var(--gold)">' + '★'.repeat(m) + '</span>' : ''}</div><div>${els}</div><div class="cd">${known ? escapeHtml(F.desc) : 'Not yet fused.'}</div>
          <div class="evo"><span class="muted">Recipe: ${WEAPONS[F.a].name} + ${WEAPONS[F.b].name}, both at max level</span></div>${known ? asc : ''}${mast}</div></div>`;
      }).join('');
    } else if (tab === 'enemies') {
      body = Object.keys(ENEMIES).map((id) => {
        const e = ENEMIES[id], known = c.enemies[id];
        return `<div class="cx ${known ? '' : 'unknown'}"><img src="${enemyImg(id)}"><div><div class="cn" style="color:${e.color}">${known ? e.name.toUpperCase() : '???'}</div><div class="cd">${known ? escapeHtml(e.desc) : 'Not yet encountered.'}</div>${known ? `<div class="evo muted">HP ${e.hp} · Speed ${e.speed} · ${e.score} pts</div>` : ''}</div></div>`;
      }).join('');
    } else {
      body = Object.keys(BOSSES).map((id) => {
        const b = BOSSES[id], known = c.bosses[id];
        const arena = ARENAS.find((a) => a.boss === id || a.minis.includes(id));
        return `<div class="cx ${known ? '' : 'unknown'}"><img class="bimg" src="${bossImg(id)}"><div><div class="cn" style="color:${b.color}">${known ? b.name : '???'}</div><div class="cd">${known ? `<i>${b.title}</i> — ${escapeHtml(b.desc)}` : 'Not yet encountered.'}</div>${known && arena ? `<div class="evo muted">${b.final ? 'Final boss of' : 'Appears in'} ${arena.name}</div>` : ''}</div></div>`;
      }).join('');
    }
    set(`<div class="screen dim">
      ${topbar('CODEX')}
      <div class="tabs wide" style="margin-bottom:14px">${tabs.map(([t, n]) => `<button class="tab ${tab === t ? 'active' : ''}" data-t="${t}">${n}</button>`).join('')}
        <span class="hint" style="margin-left:auto">${tab === 'fusions' ? `Discovered ${Object.keys(c.fusions || {}).length}/${Object.keys(FUSIONS).length} · Mastered ${Object.keys(s.fmast || {}).length} · Ascended ${Object.keys(c.ascended || {}).length}` : `Evolutions discovered: ${Object.keys(c.evolutions).length}/12`}</span></div>
      <div class="codex-grid">${body}</div>
    </div>`);
    backTo(() => UI.title());
    click('[data-t]', (e, el) => UI.codex(el.dataset.t));
    click('[data-trail]', (e, el) => { const id = el.dataset.trail; s.trail = s.trail === id ? null : id; Save.save(); Audio.play('select'); UI.codex('fusions'); });
  },

  // ---------------- Stats ----------------
  stats() {
    const s = Save.data, t = s.stats;
    const fav = Object.entries(t.shipRuns).sort((a, b) => b[1] - a[1])[0];
    const box = (v, k) => `<div class="statbox"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    set(`<div class="screen dim">
      ${topbar('PILOT RECORD')}
      <div class="wide panel">
        <div class="statgrid" style="grid-template-columns:repeat(4,1fr)">
          ${box(fmtNum(t.runs), 'Runs')}${box(fmtNum(t.wins), 'Victories')}${box(fmtNum(t.kills), 'Enemies destroyed')}${box(fmtNum(t.bossKills), 'Bosses defeated')}
          ${box(fmtTime(t.timePlayed), 'Time played')}${box(fmtNum(t.eliteKills), 'Elites destroyed')}${box(fmtNum(t.evolutions), 'Evolutions')}${box(fmtNum(s.totalShards), 'Shards earned')}
          ${box(fmtNum(t.dashes), 'Dashes')}${box(fmtNum(t.ults), 'Ultimates')}${box(fmtNum(t.bestCombo), 'Best combo')}${box(fav ? shipById(fav[0]).name : '—', 'Favorite ship')}
          ${box(fmtTime(t.endlessBest || 0), 'Endless best')}${box(fmtNum(t.damageDealt), 'Damage dealt')}${box(Object.keys(s.achievements).length + '/' + ACHIEVEMENTS.length, 'Awards')}${box(Object.keys(s.dailyDone).length, 'Dailies played')}
        </div>
      </div>
      <div class="wide panel mt"><h3>RECENT RUNS</h3>
        ${s.history.length ? `<table class="lb"><tr><th>DATE</th><th>MODE</th><th>ARENA</th><th>SHIP</th><th>RESULT</th><th>TIME</th><th style="text-align:right">SCORE</th></tr>
        ${s.history.slice(0, 15).map((h) => `<tr><td class="muted">${new Date(h.at).toLocaleDateString()}</td><td>${h.mode.toUpperCase()}</td><td style="color:${arenaById(h.arena).c1}">${arenaById(h.arena).name}</td><td style="color:${shipById(h.ship).color}">${shipById(h.ship).name}</td><td class="${h.won ? 'gold' : 'muted'}">${h.won ? 'VICTORY' : 'DESTROYED'}</td><td>${fmtTime(h.time)}</td><td class="sc">${fmtNum(h.score)}</td></tr>`).join('')}</table>` : '<div class="empty">No runs yet. Go fly!</div>'}
      </div>
    </div>`);
    backTo(() => UI.title());
  },

  // ---------------- Settings ----------------
  settings(back) {
    const s = Save.data.settings;
    const goBack = back || (() => UI.title());
    const tog = (k, label) => `<div class="set"><span>${label}</span><div class="toggle ${s[k] ? 'on' : ''}" data-tog="${k}"></div></div>`;
    const rng = (k, label, min, max, step) => `<div class="set"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${s[k]}" data-rng="${k}"></div>`;
    set(`<div class="screen ${back ? 'overlay' : 'dim'}">
      ${topbar('SETTINGS')}
      <div class="settings">
        ${rng('music', 'Music volume', 0, 1, 0.05)}
        ${rng('sfx', 'Sound effects volume', 0, 1, 0.05)}
        ${tog('muted', 'Mute everything (M)')}
        ${rng('shake', 'Screen shake', 0, 1.5, 0.1)}
        <div class="set"><span>Graphics quality<br><small class="muted">Auto turns effects down if the game runs slowly, and lowers the resolution between runs.</small></span><select data-quality>${[['high', 'High (recommended)'], ['auto', 'Auto'], ['medium', 'Medium'], ['low', 'Low (fastest)']].map(([v, n]) => `<option value="${v}" ${s.quality === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="set"><span>Crosshair size</span><select data-sel="reticle">${[['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']].map(([v, n]) => `<option value="${v}" ${s.reticle === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="set"><span>Crosshair colour</span><select data-sel="reticleColor">${[['#ffffff', 'White'], ['#3dff9e', 'Green'], ['#22e4ff', 'Cyan'], ['#ff3dd2', 'Pink']].map(([v, n]) => `<option value="${v}" ${s.reticleColor === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        ${tog('aimLine', 'Aim guide line')}
        <div class="set"><span>Lock mouse while playing<br><small class="muted">Keeps the cursor inside the game so it never reaches your tabs or dock. Press ESC to free it.</small></span><div class="toggle ${s.lockMouse !== false ? 'on' : ''}" data-tog="lockMouse"></div></div>
        <div class="set"><span>Fullscreen <span class="kbd">F</span></span><button class="btn small" data-fs>${isFullscreen() ? 'EXIT FULLSCREEN' : 'GO FULLSCREEN'}</button></div>
        ${rng('particles', 'Particle amount', 0.2, 1, 0.1)}
        ${tog('dmgNumbers', 'Damage numbers')}
        ${tog('flashes', 'Screen flashes')}
        ${tog('showFps', 'Show FPS counter')}
        <div class="set"><span>Pilot name (leaderboards)</span><input type="text" maxlength="12" value="${escapeHtml(Save.data.name)}" data-name></div>
        ${back ? '' : `<div class="set" style="flex-direction:column;align-items:stretch"><span>Backup / transfer save</span>
          <div class="flex"><button class="btn small" data-export>EXPORT</button><button class="btn small" data-import>IMPORT</button><button class="btn small danger" data-reset>RESET ALL PROGRESS</button></div>
          <textarea data-io placeholder="Exported save code appears here. Paste a code here and press IMPORT to load it."></textarea></div>`}
      </div>
    </div>`);
    backTo(goBack);
    on('[data-rng]', 'input', (e, el) => { s[el.dataset.rng] = +el.value; Audio.applySettings(); Save.save(); });
    on('[data-rng]', 'change', (e, el) => { if (el.dataset.rng === 'sfx') Audio.play('select'); });
    click('[data-tog]', (e, el) => { const k = el.dataset.tog; s[k] = !s[k]; el.classList.toggle('on', s[k]); Audio.applySettings(); Save.save(); Audio.play('select'); });
    click('[data-fs]', (e, el) => { toggleFullscreen(); setTimeout(() => { el.textContent = isFullscreen() ? 'EXIT FULLSCREEN' : 'GO FULLSCREEN'; }, 300); });
    on('[data-sel]', 'change', (e, el) => { s[el.dataset.sel] = el.value; Save.save(); Audio.play('select'); });
    on('[data-quality]', 'change', (e, el) => { s.quality = el.value; Save.save(); App.applyQuality(); Audio.play('select'); });
    on('[data-name]', 'input', (e, el) => { Save.data.name = el.value.slice(0, 12); Save.save(); });
    click('[data-export]', () => { const ta = root().querySelector('[data-io]'); ta.value = Save.export(); ta.select(); });
    click('[data-import]', () => {
      const ta = root().querySelector('[data-io]');
      try { Save.import(ta.value); UI.toast('SAVE LOADED', 'Progress imported.'); UI.settings(back); } catch { UI.toast('IMPORT FAILED', 'That code is not valid.'); }
    });
    click('[data-reset]', () => { if (confirm('Erase ALL progress? This cannot be undone.')) { Save.reset(); UI.toast('RESET', 'All progress erased.'); UI.title(); } });
  },

  // ---------------- Level up ----------------
  offerCard(o, i, run) {
    const P = run.player;
    let color, type, name, desc, img, lvl = '', pips = '', evoHint = '';
    if (o.type === 'weapon') {
      const W = WEAPONS[o.id];
      const owned = P.weapons.find((w) => w.id === o.id);
      const cur = owned ? owned.level : 0;
      const to = Math.min(5, cur + o.levels);
      color = W.color; img = wIcon(o.id); name = W.name.toUpperCase();
      type = (owned ? 'WEAPON UPGRADE' : 'NEW WEAPON') + (App.run && App.run.sigWeapon === o.id ? ' · SIGNATURE +50%' : '');
      desc = owned ? W.levels.slice(cur - 1, to - 1).join(' · ') : W.desc;
      lvl = owned ? `LV ${cur} → ${to}` : 'LV 1';
      pips = Array.from({ length: 5 }, (_, k) => `<i class="${k < cur ? 'on' : k < (owned ? to : 1) ? 'new' : ''}"></i>`).join('');
      evoHint = `<div class="hint" style="margin-top:8px">Evolves with ${PASSIVES[W.evo.passive].name}${P.passives.some((p) => p.id === W.evo.passive) ? CHK : ''}</div>` + (synOn(App.run) ? weaponSynHint(P, o.id) : '');
    } else if (o.type === 'passive') {
      const p = PASSIVES[o.id];
      const owned = P.passives.find((x) => x.id === o.id);
      const cur = owned ? owned.level : 0;
      const to = Math.min(p.max, cur + o.levels);
      color = p.color; img = pIcon(o.id); name = p.name.toUpperCase();
      type = owned ? 'PASSIVE UPGRADE' : 'NEW PASSIVE';
      desc = p.desc; lvl = owned ? `LV ${cur} → ${to}` : 'LV 1';
      pips = Array.from({ length: p.max }, (_, k) => `<i class="${k < cur ? 'on' : k < to ? 'new' : ''}"></i>`).join('');
      const evos = WEAPON_IDS.filter((w) => WEAPONS[w].evo.passive === o.id && P.weapons.some((x) => x.id === w && !x.evo));
      if (evos.length) evoHint = `<div class="hint" style="margin-top:8px;color:var(--gold)">Evolves your ${evos.map((w) => WEAPONS[w].name).join(', ')}</div>`;
      if (synOn(App.run)) evoHint += passiveSynHint(P, o.id);
    } else if (o.type === 'evo' && o.fusion) {
      const F = FUSIONS[o.fusion], ps = fusionPassives(o.fusion, WEAPONS).filter((id) => P.passives.some((p) => p.id === id));
      color = '#ffe23d'; img = wIcon(o.id, true); name = F.name; type = 'FUSION EVOLUTION';
      desc = `Evolve this fusion: +${Math.round((FUSION_EVO - 1) * 100)}% damage.`;
      lvl = `${F.name} + ${ps.map((id) => PASSIVES[id].name).join(' or ')}`;
    } else if (o.type === 'evo') {
      const W = WEAPONS[o.id];
      color = '#ffe23d'; img = wIcon(o.id, true); name = W.evo.name; type = 'EVOLUTION'; desc = W.evo.desc; lvl = `${W.name} + ${PASSIVES[W.evo.passive].name}`;
    } else if (o.type === 'ascend') {
      const A = ASCENDED[o.asc], F = FUSIONS[o.fusion];
      color = '#ffd23b'; img = wIcon(o.id, true); name = A.name; type = 'ASCENSION · TRIPLE FUSION';
      desc = `Replaces ${F.name} with a new weapon. ${A.desc} Absorbs ${WEAPONS[o.b].name}, freeing a weapon slot.`;
      lvl = `<span class="fus"><img src="${wIcon(o.id, true)}">+<img src="${wIcon(o.b, true)}"></span>`;
    } else if (o.type === 'fusion') {
      const F = FUSIONS[o.fusion];
      color = F.color; img = wIcon(o.id, true); name = F.name; type = 'WEAPON FUSION';
      const wn = (id) => { const x = P.weapons.find((q) => q.id === id); return x && x.evo ? WEAPONS[id].evo.name : WEAPONS[id].name.toUpperCase(); };
      const evoP = fusionPassives(o.fusion, WEAPONS).map((id) => PASSIVES[id].name);
      desc = `${F.desc} Replaces ${wn(o.id)} and ${wn(o.b)}, freeing a weapon slot. ${o.evo ? `Starts evolved (+${Math.round((FUSION_EVO - 1) * 100)}% damage), because one of them already is.` : `Evolve it later with ${evoP.join(' or ')} for +${Math.round((FUSION_EVO - 1) * 100)}% damage.`}`;
      lvl = `<span class="fus"><img src="${wIcon(o.id, true)}">+<img src="${wIcon(o.b, true)}"></span>`;
    } else if (o.type === 'mod') {
      const M = MODULES[o.id], cur = P.mods[o.id] || 0;
      color = M.color; img = mIcon(o.id); name = M.name.toUpperCase(); type = 'OVERDRIVE MODULE'; desc = M.desc;
      lvl = cur ? `STACK ${cur} → ${cur + 1}` : 'STACK 1';
      pips = Array.from({ length: M.max }, (_, k) => `<i class="${k < cur ? 'on' : k === cur ? 'new' : ''}"></i>`).join('');
    } else if (o.type === 'limit') {
      const w = P.weapons.find((x) => x.id === o.id), cur = (w && w.lb) || 0;
      color = '#ff2b55'; img = wIcon(o.id, true);
      name = w && w.fusion ? run.weaponName(w) : w && w.evo ? WEAPONS[o.id].evo.name : WEAPONS[o.id].name.toUpperCase();
      type = 'LIMIT BREAK'; desc = `Push this weapon past its max: +${cur < LB_MAX ? Math.round(LB_PER * 100) : 6}% damage this rank (now +${Math.round(lbBonus(cur) * 100)}%). +15% per rank up to 5, then +6% per rank with no cap.`;
      lvl = `LB ${cur} → ${cur + 1}`;
      pips = cur < LB_MAX ? Array.from({ length: LB_MAX }, (_, k) => `<i class="${k < cur ? 'on' : k === cur ? 'new' : ''}"></i>`).join('') : '';
    } else if (o.type === 'apex') {
      const A = APEX[o.id], cur = (P.apex || {})[o.id] || 0;
      color = A.color; img = iconURL('p', A.icon, A.color); name = A.name.toUpperCase(); type = 'APEX UPGRADE · NO LIMIT'; desc = A.desc;
      lvl = `RANK ${cur} → ${cur + (o.levels || 1)}`;
    } else if (o.type === 'provoke') {
      const t = run.threat || 0;
      color = '#ff2b55'; img = mIcon('m_glass'); name = 'PROVOKE'; type = 'RAISE THREAT';
      desc = `Threat ${t} → ${t + 1} right now. Enemies get tougher and every kill scores +10% more. Instant ${Math.round(5000 * run.diff.score * (t + 1)).toLocaleString('en-US')} score and 25 coins.`;
    } else if (o.type === 'heal') {
      color = '#3dff9e'; img = iconURL('m', 'heal', '#3dff9e'); name = 'NANO REPAIR'; type = 'SUPPLY'; desc = 'Restore 30% of your hull.';
    } else {
      color = '#ffd23b'; img = iconURL('m', 'shards', '#ffd23b'); name = 'SHARD CACHE'; type = 'SUPPLY'; desc = '+15 Shards at the end of the run.';
    }
    const rarTag = o.rarity === 'rare' ? '<span class="rar rare">RARE +2</span>' : o.rarity === 'epic' ? '<span class="rar epic">EPIC +3</span>' : o.rarity === 'evo' ? '<span class="rar evo">EVOLVE</span>' : o.rarity === 'fusion' ? '<span class="rar fusion">FUSE</span>' : o.rarity === 'ascend' ? '<span class="rar ascend">ASCEND</span>' : o.rarity === 'limit' ? '<span class="rar limit">LIMIT</span>' : o.rarity === 'apex' ? '<span class="rar apex">APEX</span>' : '';
    return `<div class="card rarity-${o.rarity}" data-card="${i}" style="--cc:${color};animation-delay:${i * 0.06}s">
      <span class="key">${i + 1}</span>${rarTag}
      <div class="cimg"><img src="${img}"></div><div class="ct">${type}</div><div class="cn">${name}</div>${lvl ? `<div class="cl">${lvl}</div>` : ''}<div class="cd">${escapeHtml(desc)}</div>${UI.previewRows(o, run)}${evoHint}
      ${pips ? `<div class="pips">${pips}</div>` : ''}</div>`;
  },
  weaponTip(run, w) {
    const W = WEAPONS[w.id];
    const lbT = w.lb ? ` · LIMIT BREAK ${w.lb} (+${Math.round(lbBonus(w.lb) * 100)}%)` : '';
    const els = weaponElements(w).map((e) => ELEMENTS[e].name).join(' + '), af = affixLine(w);
    if (w.asc && ASCENDED[w.asc]) { const A = ASCENDED[w.asc], F = FUSIONS[w.fusion], d = run.dmgBySrc || {}; return [A.name + ' · ASCENDED' + lbT, `Three-way fusion: ${WEAPONS[F.a].name} + ${WEAPONS[F.b].name} + ${WEAPONS[A.third].name}`, A.desc, ...(synOn(run) ? ['Elements: ' + els] : []), ...(af ? [af] : []), `Damage dealt this run: ${Math.round((d[w.fusion] || 0) + (d[w.asc] || 0)).toLocaleString()}`].join('\n'); }
    if (w.fusion) { const F = FUSIONS[w.fusion], A = !w.asc && ASCENDED['asc_' + w.fusion]; return [F.name + (w.evo ? ' · EVOLVED FUSION' : ' · FUSION') + lbT + (run.sigFusion === w.fusion ? ' · SIGNATURE +50%' : ''), 'Fused from ' + WEAPONS[F.a].name + ' + ' + WEAPONS[F.b].name, F.desc, ...(w.evo ? [`Evolved: +${Math.round((FUSION_EVO - 1) * 100)}% damage.`] : [`Evolve it for +${Math.round((FUSION_EVO - 1) * 100)}% damage with ${fusionPassives(w.fusion, WEAPONS).map((id) => PASSIVES[id].name).join(' or ')}.`]), ...(A ? [`Ascends with a max-level ${WEAPONS[A.third].name} once evolved: ${A.name}.`] : []), ...(synOn(run) ? ['Elements: ' + els] : []), ...(af ? [af] : []), `Damage dealt this run: ${Math.round((run.dmgBySrc || {})[w.fusion] || 0).toLocaleString()}`].join('\n'); }
    const head = (w.evo ? W.evo.name : W.name.toUpperCase()) + ` · LV ${w.level}/5` + lbT + (run.sigWeapon === w.id ? ' · SIGNATURE +50%' : '');
    let rows = [];
    try { rows = w.evo ? [] : run.previewOffer({ type: 'weapon', id: w.id, current: true }); } catch { rows = []; }
    const dealt = (run.dmgBySrc || {})[w.id] || 0;
    return [head, w.evo ? W.evo.desc : W.desc, ...rows.map(([l, , v]) => `${l}: ${v}`), ...(synOn(run) ? ['Element: ' + els] : []), ...(af ? [af] : []), `Damage dealt this run: ${Math.round(dealt).toLocaleString()}`].join('\n');
  },
  previewRows(o, run) {
    let rows = [];
    try { rows = run.previewOffer ? run.previewOffer(o) : []; } catch { rows = []; }
    if (!rows.length) return '';
    return `<div class="cpv">${rows.map(([l, a, b]) => `<div><span>${escapeHtml(l)}</span><b>${a === null ? '' : `<s>${escapeHtml(a)}</s> → `}${escapeHtml(b)}</b></div>`).join('')}</div>`;
  },
  levelUp(offers) {
    const run = App.run;
    const render = (offs) => {
      set(`<div class="screen overlay">
        <div class="lvl-title">LEVEL UP!</div>
        <div class="lvl-sub">LEVEL ${run.player.level - run.levelQueue} · CHOOSE AN UPGRADE${run.levelQueue > 0 ? ` · ${run.levelQueue} MORE TO GO` : ''}</div>
        ${coopBar(run)}
        <div class="cards">${offs.map((o, i) => UI.offerCard(o, i, run)).join('')}</div>
        <div class="lvl-actions">
          <button class="btn small" data-reroll ${run.rerolls > 0 ? '' : 'disabled'}>${ico('reroll')}REROLL (${run.rerolls}) · R</button>
          <button class="btn small" data-build>VIEW BUILD</button>
        </div>
      </div>`);
      const choose = (i) => { if (!offs[i]) return; UI.clear(); run.chooseOffer(i); if (run.multi) UI.coopWait(); };
      if (run.multi) coopTimer(run, () => choose(Math.floor(Math.random() * offs.length)));
      click('[data-card]', (e, el) => choose(+el.dataset.card));
      click('[data-reroll]', () => { const r = run.reroll(); if (r) { Audio.play('select'); render(r); } });
      click('[data-build]', () => UI.buildView(() => render(run.currentOffers)));
      setKeys((e) => {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= offs.length) { choose(n - 1); return true; }
        if (e.key === 'r' || e.key === 'R') { const r = run.reroll(); if (r) { Audio.play('select'); render(r); } return true; }
        return e.key === 'Escape' || e.code === 'Space';
      });
      UI._padCards = { count: offs.length, choose, reroll: () => { const r = run.reroll(); if (r) { Audio.play('select'); render(r); } } };
    };
    render(offers);
  },
  relics(opts) {
    const run = App.run;
    set(`<div class="screen overlay">
      <div class="lvl-title" style="color:#ff9a3d">BOSS RELIC</div>
      <div class="lvl-sub">CHOOSE ONE · IT LASTS THE WHOLE RUN</div>
      ${coopBar(run)}
      <div class="cards">${opts.map((id, i) => { const R = RELICS[id]; return `<div class="card relic-card" data-card="${i}" style="--cc:${R.color};animation-delay:${i * 0.06}s">
        <span class="key">${i + 1}</span><div class="cimg"><img src="${rIcon(id)}"></div><div class="ct">RELIC</div><div class="cn">${R.name.toUpperCase()}</div>
        <div class="rel-up">▲ ${escapeHtml(R.up)}</div><div class="rel-down">▼ ${escapeHtml(R.down)}</div></div>`; }).join('')}</div>
      <div class="lvl-actions"><button class="btn" data-skip>SKIP · REPAIR 25% HULL + 20 SHARDS <span class="kbd">S</span></button></div>
      ${run.player.relics.length ? `<div class="build mt tipped" style="justify-content:center">${relicItems(run.player.relics)}</div>` : ''}
    </div>`);
    const choose = (i) => { if (!opts[i]) return; UI.clear(); run.chooseRelic(i); if (run.multi) UI.coopWait(); };
    const skip = () => { UI.clear(); run.chooseRelic(-1); if (run.multi) UI.coopWait(); };
    if (run.multi) coopTimer(run, () => choose(0));
    click('[data-card]', (e, el) => choose(+el.dataset.card));
    click('[data-skip]', skip);
    setKeys((e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= opts.length) { choose(n - 1); return true; } if (e.key === 's' || e.key === 'S') { skip(); return true; } return e.key === 'Escape' || e.code === 'Space'; });
    UI._padCards = { count: opts.length, choose };
  },
  // gamepad navigation for cards
  padNav() {
    const pad = Input.pad;
    if (!pad.connected) return;
    const cards = root().querySelectorAll('.card');
    if (cards.length && UI._padCards) {
      if (pad.navLeft || pad.navUp) cardFocus = Math.max(0, cardFocus - 1);
      if (pad.navRight || pad.navDown) cardFocus = Math.min(cards.length - 1, cardFocus + 1);
      if (cardFocus < 0 && (pad.navLeft || pad.navRight)) cardFocus = 0;
      cards.forEach((c, i) => c.classList.toggle('focus', i === cardFocus));
      if (pad.confirm && cardFocus >= 0) UI._padCards.choose(cardFocus);
      else if (pad.reroll && UI._padCards.reroll) UI._padCards.reroll();
      return;
    }
    if (pad.confirm) { const b = root().querySelector('[data-primary]') || root().querySelector('.btn.primary'); if (b) b.click(); }
  },
  buildView(back) {
    const run = App.run, P = run.player;
    set(`<div class="screen overlay">
      <h2 class="big-title" style="font-size:36px;color:var(--c1)">CURRENT BUILD</h2>
      <div class="wide panel mt" style="max-width:900px">
        <h3>WEAPONS</h3>
        ${P.weapons.map((w) => {
          const W = WEAPONS[w.id];
          const hasP = P.passives.some((p) => p.id === W.evo.passive);
          return `<div class="kv"><img src="${wIcon(w.id, w.evo)}"><div><b style="color:${w.evo ? 'var(--gold)' : W.color}">${w.evo ? W.evo.name : W.name.toUpperCase()} · LV ${w.level}</b>
          <span>${w.evo ? escapeHtml(W.evo.desc) : `Evolution: reach LV 5 ${w.level >= 5 ? CHK : ''} + hold ${PASSIVES[W.evo.passive].name} ${hasP ? CHK : ''}`}</span></div></div>`;
        }).join('')}
        <h3 class="mt">PASSIVES</h3>
        ${P.passives.length ? P.passives.map((p) => `<div class="kv"><img src="${pIcon(p.id)}"><div><b style="color:${PASSIVES[p.id].color}">${PASSIVES[p.id].name.toUpperCase()} · LV ${p.level}/${PASSIVES[p.id].max}</b><span>${escapeHtml(PASSIVES[p.id].desc)}</span></div></div>`).join('') : '<div class="muted">None yet.</div>'}
        ${Object.keys(P.mods).length ? `<h3 class="mt">OVERDRIVE MODULES</h3>${Object.entries(P.mods).map(([id, n]) => `<div class="kv"><img src="${mIcon(id)}"><div><b style="color:${MODULES[id].color}">${MODULES[id].name.toUpperCase()} ×${n}/${MODULES[id].max}</b><span>${escapeHtml(MODULES[id].desc)}</span></div></div>`).join('')}` : ''}
        ${Object.keys(P.apex || {}).length ? `<h3 class="mt">APEX UPGRADES</h3>${Object.entries(P.apex).map(([id, n]) => `<div class="kv"><img src="${iconURL('p', APEX[id].icon, APEX[id].color)}"><div><b style="color:${APEX[id].color}">${APEX[id].name.toUpperCase()} · RANK ${n}</b><span>${escapeHtml(APEX[id].desc)}</span></div></div>`).join('')}` : ''}
        ${run.mutCount ? `<h3 class="mt">ENEMY MUTATIONS</h3>${Object.entries(run.mut).map(([id, n]) => `<div class="kv"><div style="width:34px;height:34px;display:grid;place-items:center;color:${MUTATIONS[id].color}">${ico('warn')}</div><div><b style="color:${MUTATIONS[id].color}">${MUTATIONS[id].name} · RANK ${n}</b><span>${escapeHtml(MUTATIONS[id].desc)}</span></div></div>`).join('')}` : ''}
        <h3 class="mt">STATS</h3>
        <div class="statgrid">
          ${[['Damage', '×' + P.st.dmg.toFixed(2)], ['Fire rate', '×' + P.st.fireRate.toFixed(2)], ['Speed', Math.round(P.st.speed)], ['Max HP', P.st.maxHp], ['Armor', P.st.armor], ['Crit', Math.round(P.st.crit * 100) + '%'], ['Area', '×' + P.st.area.toFixed(2)], ['Pickup', Math.round(P.st.pickup)], ['Regen', P.st.regen.toFixed(1) + '/s'], ['Damage taken', Math.round((P.st.dmgTaken || 1) * 100) + '%']].map(([k, v]) => `<div class="statbox"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('')}
        </div>
      </div>
      <div class="res-actions"><button class="btn primary" data-back data-primary>BACK</button></div>
    </div>`);
    click('[data-back]', back);
    setKeys((e) => { if (e.key === 'Escape') { back(); return true; } });
  },

  // ---------------- Chest ----------------
  chest(items) {
    const run = App.run;
    const card = (o) => {
      let color, name, img, lvl = '', cls = '';
      if (o.type === 'weapon') { color = WEAPONS[o.id].color; name = WEAPONS[o.id].name; img = wIcon(o.id); const w = run.player.weapons.find((x) => x.id === o.id); lvl = w && o.from ? `LV ${o.from} → ${o.to}` : `LV ${w ? w.level : 1}`; }
      else if (o.type === 'passive') { color = PASSIVES[o.id].color; name = PASSIVES[o.id].name; img = pIcon(o.id); const p = run.player.passives.find((x) => x.id === o.id); lvl = p && o.from ? `LV ${o.from} → ${o.to}` : `LV ${p ? p.level : 1}`; }
      else if (o.type === 'evo') { color = '#ffe23d'; name = o.fusion ? FUSIONS[o.fusion].name : WEAPONS[o.id].evo.name; img = wIcon(o.id, true); lvl = 'EVOLVED!'; }
      else if (o.type === 'mod') { color = MODULES[o.id].color; name = MODULES[o.id].name; img = mIcon(o.id); lvl = o.from ? `×${o.from} → ×${o.to}` : '×' + (run.player.mods[o.id] || 1); }
      else if (o.type === 'affix') { const A = W_AFFIXES[o.affix], w = run.player.weapons.find((x) => x.id === o.id); color = A.color; name = A.name + ' ' + (w ? run.weaponName(w) : WEAPONS[o.id].name); img = wIcon(o.id, true); lvl = 'AFFIX · ' + A.desc; cls = 'affix'; }
      else if (o.type === 'limit') { color = '#ff2b55'; const w = run.player.weapons.find((x) => x.id === o.id); name = 'Limit Break · ' + (w ? run.weaponName(w) : WEAPONS[o.id].name); img = wIcon(o.id, true); lvl = `LB ${o.from} → ${o.to}`; }
      else if (o.type === 'apex') { color = APEX[o.id].color; name = APEX[o.id].name; img = iconURL('p', APEX[o.id].icon, APEX[o.id].color); lvl = `RANK ${o.from} → ${o.to}`; }
      else if (o.type === 'heal') { color = '#3dff9e'; name = 'Nano Repair'; img = iconURL('m', 'heal', '#3dff9e'); lvl = '+30% HP'; }
      else { color = '#ffd23b'; name = 'Shard Cache'; img = iconURL('m', 'shards', '#ffd23b'); lvl = '+15'; }
      return { color, name, img, lvl, cls };
    };
    set(`<div class="screen overlay">
      <div class="lvl-title" style="color:var(--gold)">SUPPLY CACHE</div>
      <div class="lvl-sub">${items.length > 1 ? 'JACKPOT! ' : ''}${items.length} UPGRADE${items.length > 1 ? 'S' : ''} INSTALLED</div>
      <div class="chest-items">${items.map((o, i) => { const c = card(o); return `<div class="chest-item" style="--cc:${c.color};animation-delay:${0.2 + i * 0.35}s"><img src="${c.img}"><div class="cn" style="color:${c.color}">${c.name.toUpperCase()}</div><div class="cl ${c.cls}">${c.lvl}</div></div>`; }).join('')}</div>
      <button class="btn primary" data-ok data-primary>CONTINUE · SPACE</button>
    </div>`);
    const go = () => { UI.clear(); run.resumeAfterMenu(); };
    setTimeout(() => { click('[data-ok]', go); setKeys((e) => { if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') { go(); return true; } }); }, 300);
    setKeys(() => true);
  },

  // ---------------- Pause ----------------
  pause() {
    const run = App.run, P = run.player;
    set(`<div class="screen overlay">
      <h2 class="big-title">PAUSED</h2>
      <div class="muted mt">${arenaById(run.arena.id).name} · ${DIFFICULTIES[run.diff.id].name} · ${fmtTime(run.time)} · LV ${P.level} · ${fmtNum(run.score)} pts</div>
      ${synOn(run) ? synRow(P) : ''}
      <div class="build mt tipped" style="justify-content:center">${P.weapons.map((w) => `<div class="it ${w.evo ? 'evo' : ''} ${w.fused ? 'fused' : ''} ${w.asc ? 'asc' : ''} ${w.affix ? 'afx' : ''}" tabindex="0" data-tip="${escapeHtml(UI.weaponTip(run, w))}"><img src="${wIcon(w.id, w.evo)}">${w.fused ? `<img class="f2" src="${wIcon(w.fused, true)}">` : ''}<i>${w.asc ? 'A' : w.fused ? 'F' : w.level}</i></div>`).join('')}${P.passives.map((p) => `<div class="it" tabindex="0" data-tip="${escapeHtml(`${PASSIVES[p.id].name.toUpperCase()} · LV ${p.level}/${PASSIVES[p.id].max}\n${PASSIVES[p.id].desc}`)}"><img src="${pIcon(p.id)}"><i>${p.level}</i></div>`).join('')}${Object.entries(P.mods).map(([id, n]) => `<div class="it mod" tabindex="0" data-tip="${escapeHtml(`${MODULES[id].name.toUpperCase()} · ×${n}/${MODULES[id].max}\n${MODULES[id].desc}`)}"><img src="${mIcon(id)}"><i>×${n}</i></div>`).join('')}${relicItems(P.relics)}${apexItems(P.apex)}</div>
      ${run.mutCount ? `<div class="mt muted" style="font-size:13px">ENEMY MUTATIONS: ${Object.entries(run.mut).map(([id, n]) => `<b style="color:${MUTATIONS[id].color}" title="${escapeHtml(MUTATIONS[id].desc)}">${MUTATIONS[id].name}${n > 1 ? ' ' + n : ''}</b>`).join(' · ')}</div>` : ''}
      <div class="menu mt" style="margin-top:28px">
        <button class="btn primary" data-resume data-primary>RESUME</button>
        <button class="btn" data-build>VIEW BUILD</button>
        <button class="btn" data-settings>SETTINGS</button>
        <button class="btn" data-fs>${isFullscreen() ? 'EXIT FULLSCREEN' : 'FULLSCREEN'} <span class="kbd">F</span></button>
        ${App.canSave(run) ? '<button class="btn" data-savequit>SAVE &amp; QUIT</button>' : ''}
        <button class="btn danger" data-quit>${run.duel ? 'LEAVE DUEL' : run.net ? 'LEAVE CO-OP RUN' : 'ABANDON RUN'}</button>
      </div>
      ${run.net ? '<div class="gold mt">CO-OP: THE GAME KEEPS RUNNING. YOUR SHIP HOLDS STILL WHILE THIS MENU IS OPEN.</div>' : ''}
      <div class="hint mt">Tip: ${escapeHtml(pick(TIPS))}</div>
    </div>`);
    click('[data-resume]', () => App.resume());
    click('[data-build]', () => UI.buildView(() => UI.pause()));
    click('[data-fs]', () => { toggleFullscreen(); setTimeout(() => UI.pause(), 300); });
    click('[data-settings]', () => UI.settings(() => UI.pause()));
    click('[data-savequit]', () => App.saveQuit());
    click('[data-quit]', () => { if (confirm(run.net ? 'Leave this co-op run? It ends for your partner too. You still earn Shards for what you did.' : 'Abandon this run? You will still earn Shards for what you did.')) App.abandon(); });
    setKeys((e) => { if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { App.resume(); return true; } });
  },

  // ---------------- Results ----------------
  results(r, newAchs, unlockedShips) {
    const won = r.won;
    const ship = shipById(r.ship), arena = arenaById(r.arena);
    const key = boardKey(r.mode, r.arena, r.difficulty, r.daily);
    const isRush = r.mode === 'bossrush';
    const bd = r.breakdown || {};
    const reasonText = r.reason === 'disconnected' ? 'LINK LOST' : r.reason === 'overload' ? 'CORE OVERLOAD' : won ? 'VICTORY' : 'DESTROYED';
    const titleColor = won ? 'var(--gold)' : 'var(--red)';
    const box = (v, k) => `<div class="statbox"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    const G = runGrade(r);
    set(`<div class="screen overlay" style="justify-content:flex-start">
      <h2 class="big-title" style="color:${titleColor};margin-top:10px">${reasonText}</h2>
      <div class="muted">${r.mode === 'daily' ? 'DAILY CHALLENGE · ' : r.mode === 'endless' ? 'ENDLESS · ' : isRush ? 'BOSS RUSH · ' : r.mode === 'gauntlet' ? `GAUNTLET · STAGE ${r.gStage + 1}/6 · ` : ''}${arena.name} · ${DIFFICULTIES[r.difficulty].name}${r.heat ? ' HEAT ' + r.heat : ''}${r.maxThreat ? ' · THREAT ' + r.maxThreat : ''} · <span style="color:${ship.color}">${ship.name}</span></div>
      ${r.challenge ? (() => { const c = r.challenge; const diffS = r.score - c.score; const win = diffS > 0; return `<div class="ch-verdict ${win ? 'win' : 'lose'}">${win ? `YOU BEAT ${escapeHtml(c.name)} BY ${fmtNum(diffS)}!` : diffS === 0 ? `A PERFECT TIE WITH ${escapeHtml(c.name)}` : `${escapeHtml(c.name)} WINS BY ${fmtNum(-diffS)}`}</div>`; })() : ''}
      <div class="results">
        <div class="panel">
          <h3>FINAL SCORE</h3>
          <div class="res-head">
            <div class="grade" style="--gc:${G.color}">${G.g}<small>GRADE</small></div>
            <div><div class="score-big" data-count="${r.score}">0</div><div class="hint">${escapeHtml(G.why)}</div></div>
          </div>
          ${r.coop ? '<div class="muted">TEAM SCORE</div>' : r.newBest ? `<div class="gold newbest">${ico('star')} NEW PERSONAL BEST</div>` : `<div class="muted">Personal best: ${fmtNum(r.prevBest || 0)}</div>`}
          <div class="mt">
            ${isRush ? `<div class="bd"><span>Clear time</span><b>${won ? fmtTimeMs(r.time) : 'DNF'}</b></div>` : `
            <div class="bd"><span>Kills × combo</span><b>${fmtNum(bd.kills || 0)}</b></div>
            <div class="bd"><span>Bosses</span><b>${fmtNum(bd.bosses || 0)}</b></div>
            ${bd.victory ? `<div class="bd"><span>Victory bonus</span><b>${fmtNum(bd.victory)}</b></div><div class="bd"><span>Hull integrity bonus</span><b>${fmtNum(bd.health)}</b></div>` : ''}
            ${bd.time ? `<div class="bd"><span>Survival time</span><b>${fmtNum(bd.time)}</b></div>` : ''}`}
            <div class="bd"><span>Shards earned</span><b class="gold">${SH} ${fmtNum(r.shards)}</b></div>
          </div>
          ${r.coop ? coopTeam(r) : `<h3 class="mt">LEADERBOARD</h3>
          <div class="submit-row"><input type="text" maxlength="12" placeholder="YOUR NAME" value="${escapeHtml(Save.data.name)}" data-name><button class="btn gold" data-submit>SAVE NAME</button></div>
          <div class="hint mt" data-sub-status>${r.score <= 0 ? (r.mode === 'bossrush' ? 'Complete Boss Rush to post a time.' : 'No score to post.') : r.newBest ? 'Posting your new personal best…' : `Your best here is ${fmtNum(r.prevBest)}, already on the board. Beat it to replace it.`}</div>`}
          ${r.missions ? `<h3 class="mt">DAILY MISSIONS ${r.missions.shards ? `<span class="gold">+${SH}${r.missions.shards}</span>` : ''}</h3>${missionList(r.missions.completed, true)}` : ''}
        </div>
        <div class="panel">
          <h3>RUN STATS</h3>
          <div class="statgrid">${box(fmtTime(r.time), 'Time')}${box(fmtNum(r.kills), 'Kills')}${box('LV ' + r.level, 'Level')}${box(fmtNum(r.maxCombo), 'Best combo')}${box(r.bossesKilled, 'Bosses')}${box(fmtNum(r.damage), 'Damage')}</div>
          ${dmgBreakdown(r)}
          <h3 class="mt">BUILD</h3>
          <div class="build">${r.weaponList.map((w) => w.fusion && FUSIONS[w.fusion] ? `<div class="it fused" title="${FUSIONS[w.fusion].name}"><img src="${wIcon(w.id, true)}"><img class="f2" src="${wIcon(w.fused, true)}"><i>F</i></div>` : `<div class="it ${w.evo ? 'evo' : ''}" title="${w.evo ? WEAPONS[w.id].evo.name : WEAPONS[w.id].name}"><img src="${wIcon(w.id, w.evo)}"><i>${w.level}</i></div>`).join('')}${r.passiveList.map((p) => `<div class="it" title="${PASSIVES[p.id].name}"><img src="${pIcon(p.id)}"><i>${p.level}</i></div>`).join('')}${modItems(r.modList || [])}${relicItems(r.relics)}${apexItems(r.apex)}</div>
          ${r.prestigeTo ? `<div class="mres"><span class="gold">★ PRESTIGE ${r.prestigeTo}${prestigeTitle(r.prestigeTo) ? ' · ' + prestigeTitle(r.prestigeTo).toUpperCase() : ''}</span> · +${r.prestigeShards} shards</div>` : ''}
          ${r.masteryXp ? `<div class="mres"><b>${escapeHtml(shipById(r.ship).name)} MASTERY</b> +${r.masteryXp} XP${r.masteryTo > r.masteryFrom ? ` · <span class="gold">LEVEL ${r.masteryTo}!</span> ${SKINS.filter((k) => k.lvl > r.masteryFrom && k.lvl <= r.masteryTo).map((k) => `New skin: ${k.name}.`).join(' ')}${r.masteryFrom < ALT_ULT_LEVEL && r.masteryTo >= ALT_ULT_LEVEL ? ' Second ultimate unlocked in the Hangar.' : ''}` : ` · LV ${r.masteryTo}`}</div>` : ''}
          ${(r.newFeatures && r.newFeatures.length) || newAchs.length || unlockedShips.length || r.rushBest || r.heatUnlocked || r.heatRecord || (r.heatSkins && r.heatSkins.length) || (r.newMarks && r.newMarks.length) ? '<h3 class="mt">UNLOCKED</h3>' : ''}
          ${r.won && r.mode === 'bossrush' && r.rushBest ? `<div class="ach-pop"><span class="gold">${ico('trophy')}</span><div><b>${r.rushFirst ? 'BOSS RUSH CLEARED' : 'NEW BOSS RUSH RECORD'} · ${DIFFICULTIES[r.difficulty].name}</b><div class="muted">All five bosses in ${fmtTime(r.time)}. Marked on the Launch Bay.</div></div></div>` : ''}
          ${(r.newFeatures || []).map((f) => `<div class="ach-pop feat"><span style="color:var(--c1)">${ico('star')}</span><div><b>NEW: ${f.name}</b><div class="muted">${escapeHtml(f.desc)}</div></div></div>`).join('')}
          ${r.heatUnlocked ? `<div class="ach-pop"><span style="color:#ff7b1c">${ico('star')}</span><div><b>HEAT UNLOCKED</b><div class="muted">Pick extra rules for Nightmare runs in the launch bay. Higher Heat pays more score and shards.</div></div></div>` : ''}
          ${r.heatRecord ? `<div class="ach-pop"><span style="color:#ff7b1c">${ico('star')}</span><div><b>NEW HEAT RECORD · ${r.heatRecord.now}</b><div class="muted">Previous best here: ${r.heatRecord.prev || 'none'} · +${r.heatRecord.bonus} shards</div></div></div>` : ''}
          ${(r.heatSkins || []).map((id) => { const k = SKINS.find((x) => x.id === id); return k ? `<div class="ach-pop"><span style="color:${k.color}">${ico('star')}</span><div><b>${k.name.toUpperCase()} PAINT UNLOCKED</b><div class="muted">Works on every ship. Equip it in the Hangar.</div></div></div>` : ''; }).join('')}
          ${(r.newMarks || []).map(([t, b]) => `<div class="ach-pop"><span class="gold">${ico('star')}</span><div><b>ENDLESS ${t / 60}:00 MILESTONE · ${DIFFICULTIES[r.difficulty].name}</b> <span class="gold">+${SH}${b}</span><div class="muted">Survived ${t / 60} minutes in Endless.</div></div></div>`).join('')}
          ${unlockedShips.map((s) => `<div class="ach-pop"><img src="${shipImg(s, 40)}" style="width:32px"><div><b>NEW SHIP: ${s.name}</b><div class="muted">${escapeHtml(s.desc)}</div></div></div>`).join('')}
          ${newAchs.map((a, i) => `<div class="ach-pop" style="animation-delay:${0.3 + i * 0.15}s"><span class="gold">${ico('trophy')}</span><div><b>${a.name.toUpperCase()}</b> <span class="gold">+${SH}${a.reward}</span><div class="muted">${escapeHtml(a.desc)}</div></div></div>`).join('')}
          ${(r.newMastery || []).map((m) => `<div class="ach-pop"><span class="gold">★</span><div><b>${m.tier === 2 ? 'ASCENDED MASTERY' : 'FUSION MASTERED'}: ${escapeHtml(FUSIONS[m.f].name)}</b><div class="muted">${m.tier === 2 ? '+20%' : '+10%'} damage with it in every run. ${m.tier === 1 ? 'Its engine trail is unlocked in the Codex.' : ''}</div></div></div>`).join('')}
          ${r.discoveredNames && r.discoveredNames.length ? `<div class="hint mt">Codex: discovered ${r.discoveredNames.join(', ')}</div>` : ''}
        </div>
      </div>
      ${r.coop ? `<div class="res-actions">
        ${Coop.link ? '<button class="btn primary" data-lobby data-primary>BACK TO LOBBY · ENTER</button>' : '<button class="btn primary" data-coopnew data-primary>CO-OP MENU · ENTER</button>'}
        <button class="btn" data-menu>MAIN MENU</button>
      </div>` : `<div class="res-actions">
        <button class="btn primary" data-retry data-primary>${r.mode === 'daily' ? 'RETRY DAILY' : 'FLY AGAIN'} · ENTER</button>
        <button class="btn" data-setup>CHANGE SHIP</button>
        <button class="btn gold" data-share>${ico('target')}CHALLENGE A FRIEND</button>
        <button class="btn" data-lb>LEADERBOARD</button>
        <button class="btn" data-menu>MAIN MENU</button>
      </div>`}
      <div class="share-box" data-share-box hidden><div class="hint">Send this link to a friend. They play your exact ship, arena and upgrade offers and try to beat your score.</div><input type="text" readonly data-share-url></div>
    </div>`);
    // score counts up with an ease-out so the result lands with some weight
    const sc = root().querySelector('[data-count]');
    if (sc) {
      const target = +sc.dataset.count, t0 = performance.now(), dur = Math.min(1400, 500 + Math.log10(target + 1) * 160);
      const step = (now) => {
        if (!sc.isConnected) return;
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        sc.textContent = fmtNum(target * e);
        if (k < 1) requestAnimationFrame(step); else Audio.play('coin');
      };
      requestAnimationFrame(step);
    }
    // Personal bests are posted automatically and replace your older entry on the board.
    const post = async (name) => {
      const st = root().querySelector('[data-sub-status]');
      const res = await Leaderboard.submit(key, { name, pid: Save.data.pid, score: r.score, ship: r.ship, time: r.time, kills: r.kills, level: r.level, won: r.won });
      if (!st || !st.isConnected) return;
      if (res.online && res.ok) st.innerHTML = `<span style="color:var(--green)">New personal best posted online as <b>${escapeHtml(name)}</b>.</span>`;
      else if (res.online) st.innerHTML = `<span class="gold">Could not reach the online board (${escapeHtml(res.error || 'error')}). Saved on this device.</span>`;
      else st.innerHTML = `<span style="color:var(--green)">New personal best saved to this device's board as <b>${escapeHtml(name)}</b>.</span>`;
    };
    const nameNow = () => { const inp = root().querySelector('[data-name]'); return ((inp && inp.value) || Save.data.name || '').trim().slice(0, 12) || 'PILOT-' + Save.data.pid.slice(0, 4).toUpperCase(); };
    if (r.score > 0 && r.newBest) post(nameNow());
    if (r.heatPost) postHeatRecords(nameNow());
    const submit = () => {
      const name = nameNow();
      Save.data.name = name; Save.save();
      Audio.play('select');
      postHeatRecords(name);
      if (r.score > 0 && r.newBest) post(name); // re-post the best under the new name
      else { const st = root().querySelector('[data-sub-status]'); if (st) st.innerHTML = `Name saved. Your next personal best posts as <b>${escapeHtml(name)}</b>.`; }
    };
    click('[data-submit]', submit);
    click('[data-share]', async () => {
      const inp = root().querySelector('[data-name]');
      const name = ((inp && inp.value) || Save.data.name || 'PILOT').trim().slice(0, 12) || 'PILOT';
      const url = challengeURL(r, name);
      const box = root().querySelector('[data-share-box]');
      const field = root().querySelector('[data-share-url]');
      box.hidden = false; field.value = url; field.focus(); field.select();
      const msg = `I scored ${fmtNum(r.score)} in NEON ONSLAUGHT (${arena.name}, ${ship.name}). Think you can beat me? ${url}`;
      const ok = await copyText(msg);
      UI.toast('CHALLENGE LINK', ok ? 'Copied! Paste it to a friend.' : 'Copy the link below and send it to a friend.');
      Audio.play('coin');
    });
    click('[data-retry]', () => App.retry());
    const lobby = () => { App.toMenu(); if (Coop.link) Coop.backToLobby(); UI.coop(); };
    click('[data-lobby]', lobby);
    click('[data-coopnew]', lobby);
    if (r.coop) {
      click('[data-menu]', () => { Coop.leave(true); App.toMenu(); UI.title(); });
      setKeys((e) => { if (e.key === 'Enter') { lobby(); return true; } if (e.key === 'Escape') { Coop.leave(true); App.toMenu(); UI.title(); return true; } });
      return;
    }
    click('[data-setup]', () => { App.toMenu(); UI.setup(r.mode === 'daily' ? 'main' : r.mode); });
    click('[data-lb]', () => { App.toMenu(); UI.leaderboards({ mode: r.mode, arena: r.arena, diff: r.difficulty, day: 0 }); });
    click('[data-menu]', () => { App.toMenu(); UI.title(); });
    setKeys((e) => {
      if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Enter') submit(); return true; }
      if (e.key === 'Enter') { App.retry(); return true; }
      if (e.key === 'Escape') { App.toMenu(); UI.title(); return true; }
    });
  },
};
