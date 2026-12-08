// Heat records and their online boards. Each map has a board ranked by the highest Heat cleared
// (ties go to the faster clear, or the longer survival in Endless), and the Heat Ladder ranks
// pilots by their best Heat added up across all six arenas.
import { Leaderboard } from './leaderboard.js';
import { Save } from './save.js';
import { ARENAS, HEAT_MAX } from './data.js';

export const HEAT_MAPS = [
  ...ARENAS.map((a) => ({ key: 'main:' + a.id, board: 'heat_main_' + a.id, name: a.name, color: a.c1 })),
  { key: 'endless', board: 'heat_endless', name: 'ENDLESS', color: '#ff3df2', longer: true },
  { key: 'bossrush', board: 'heat_bossrush', name: 'BOSS RUSH', color: '#ff2b55' },
  { key: 'gauntlet', board: 'heat_gauntlet', name: 'GAUNTLET', color: '#ffd23b' },
];
export const LADDER_BOARD = 'heat_total';
export const LADDER_MAX = ARENAS.length * HEAT_MAX;
const SCALE = 1e6;

export const heatRec = (key, s = Save.data) => (s.heatBest || {})[key] || 0;
export function heatTotal(s = Save.data) { return ARENAS.reduce((a, ar) => a + heatRec('main:' + ar.id, s), 0); }
export function mapsAtMax(s = Save.data) { return ARENAS.filter((ar) => heatRec('main:' + ar.id, s) >= HEAT_MAX).length; }

// board score: Heat first, then the tiebreak (faster clear, or longer survival in Endless)
function mapScore(m, heat, time) {
  const t = Math.min(SCALE - 1, Math.round((time || 0) * 10));
  return heat * SCALE + (m.longer ? t : time ? SCALE - 1 - t : 0);
}
export const heatOfEntry = (e) => (typeof e.heat === 'number' ? e.heat : Math.floor((e.score || 0) / SCALE));

// post any record that is newer than what this device last posted (or everything again after a name change)
export async function postHeatRecords(name) {
  const s = Save.data;
  if (!s.heatOn) return;
  const posted = s.heatPosted || (s.heatPosted = {});
  const renamed = posted._name !== name;
  const jobs = [];
  for (const m of HEAT_MAPS) {
    const h = heatRec(m.key), t = (s.heatTime || {})[m.key] || 0;
    if (!h) continue;
    const sig = h + '@' + t;
    if (!renamed && posted[m.key] === sig) continue;
    jobs.push(Leaderboard.submit(m.board, { name, pid: s.pid, score: mapScore(m, h, t), heat: h, ship: (s.heatShip || {})[m.key] || '', time: t, won: true })
      .then((r) => { if (r.ok) posted[m.key] = sig; }));
  }
  const total = heatTotal(s), mx = mapsAtMax(s), sig = total + '/' + mx;
  if (total && (renamed || posted.total !== sig)) {
    jobs.push(Leaderboard.submit(LADDER_BOARD, { name, pid: s.pid, score: total * SCALE + mx * 1000, heat: total, maps: mx, ship: '', time: 0, won: true })
      .then((r) => { if (r.ok) posted.total = sig; }));
  }
  if (!jobs.length) return;
  await Promise.all(jobs);
  posted._name = name;
  Save.save();
}
