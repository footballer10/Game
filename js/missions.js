// Daily missions: three small goals per day that pay out Shards.
import { Save } from './save.js';
import { RNG, hashString, todayKey } from './util.js';
import { SHIPS, ARENAS, shipById, arenaById } from './data.js';
import { featOn } from './unlocks.js';

// kind 'sum' adds a value from each run; 'best' keeps the best single-run value.
const POOL = [
  { id: 'kills', kind: 'sum', targets: [500, 800, 1200], reward: 40, text: (n) => `Destroy ${n.toLocaleString('en-US')} enemies`, val: (r) => r.kills },
  { id: 'elites', kind: 'sum', targets: [8, 12, 20], reward: 50, text: (n) => `Destroy ${n} elite enemies`, val: (r) => r.eliteKills },
  { id: 'bosses', kind: 'sum', targets: [2, 3, 5], reward: 60, text: (n) => `Defeat ${n} bosses`, val: (r) => r.bossesKilled },
  { id: 'survive', kind: 'best', targets: [150, 180, 240], reward: 50, text: (n) => `Survive ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')} in one run`, val: (r) => (r.mode === 'bossrush' ? 0 : Math.floor(r.time)) },
  { id: 'win', kind: 'sum', targets: [1], reward: 80, text: () => 'Win a run', val: (r) => (r.won ? 1 : 0) },
  { id: 'combo', kind: 'best', targets: [40, 60, 90], reward: 45, text: (n) => `Reach a ${n} kill combo`, val: (r) => r.maxCombo },
  { id: 'level', kind: 'best', targets: [12, 15, 18], reward: 45, text: (n) => `Reach level ${n} in one run`, val: (r) => r.level },
  { id: 'evolve', kind: 'sum', targets: [1, 2], reward: 60, text: (n) => (n === 1 ? 'Evolve a weapon' : `Evolve ${n} weapons`), val: (r) => r.evolutions },
  { id: 'ults', kind: 'sum', targets: [4, 6, 10], reward: 40, text: (n) => `Use your ultimate ${n} times`, val: (r) => r.ults || 0 },
  { id: 'dashes', kind: 'sum', targets: [40, 70, 100], reward: 30, text: (n) => `Dash ${n} times`, val: (r) => r.dashes || 0 },
  { id: 'flawless', kind: 'sum', targets: [1], reward: 70, text: () => 'Defeat a boss without taking damage', val: (r) => (r.flawlessBoss ? 1 : 0) },
  { id: 'daily', kind: 'sum', targets: [1], reward: 40, text: () => 'Play the Daily Challenge', val: (r) => (r.mode === 'daily' ? 1 : 0) },
  { id: 'ship', kind: 'best', targets: [90], reward: 50, text: (n, p) => `Survive 1:30 with ${shipById(p).name}`, val: (r, p) => (r.ship === p ? Math.floor(r.time) : 0), param: 'ship' },
  { id: 'arena', kind: 'best', targets: [120], reward: 50, text: (n, p) => `Survive 2:00 in ${arenaById(p).name}`, val: (r, p) => (r.arena === p && r.mode !== 'bossrush' ? Math.floor(r.time) : 0), param: 'arena' },
];
export const ALL_BONUS = 60;

function generate(date) {
  const rng = new RNG(hashString('missions-' + date));
  const s = Save.data;
  const ships = SHIPS.filter((x) => s.ships[x.id]);
  const arenas = ARENAS.filter((a, i) => i === 0 || s.beaten[ARENAS[i - 1].id]);
  const pool = POOL.filter((m) => {
    if (m.id === 'win') return s.stats.runs >= 3;
    if (m.id === 'daily') return featOn('daily');
    if (m.id === 'flawless' || m.id === 'evolve') return s.stats.runs >= 2;
    if (m.id === 'ship') return ships.length >= 2;
    if (m.id === 'arena') return arenas.length >= 2;
    return true;
  });
  const list = [];
  while (list.length < 3 && pool.length) {
    const m = pool.splice(rng.int(0, pool.length - 1), 1)[0];
    // early players get the easiest target
    const ti = s.stats.runs < 5 ? 0 : rng.int(0, m.targets.length - 1);
    let param = null;
    if (m.param === 'ship') param = rng.pick(ships.filter((x) => x.id !== 'vanguard')).id;
    if (m.param === 'arena') param = rng.pick(arenas).id;
    list.push({ id: m.id, target: m.targets[ti], reward: Math.round(m.reward * (1 + ti * 0.35)), param, prog: 0, done: false });
  }
  return { date, list, bonus: false };
}

export const Missions = {
  today() {
    const date = todayKey();
    const s = Save.data;
    if (!s.missions || s.missions.date !== date) { s.missions = generate(date); Save.save(); }
    return s.missions;
  },
  describe(m) {
    const def = POOL.find((p) => p.id === m.id);
    return def ? def.text(m.target, m.param) : m.id;
  },
  // Apply a finished run. Returns { completed: [...missions], bonus, shards }.
  apply(r) {
    const M = this.today();
    const completed = [];
    let shards = 0;
    for (const m of M.list) {
      if (m.done) continue;
      const def = POOL.find((p) => p.id === m.id);
      if (!def) continue;
      const v = def.val(r, m.param) || 0;
      m.prog = def.kind === 'sum' ? m.prog + v : Math.max(m.prog, v);
      if (m.prog >= m.target) { m.prog = m.target; m.done = true; completed.push(m); shards += m.reward; }
    }
    let bonus = false;
    if (!M.bonus && M.list.length && M.list.every((m) => m.done)) { M.bonus = true; bonus = true; shards += ALL_BONUS; }
    if (shards) { Save.data.shards += shards; Save.data.totalShards += shards; }
    Save.save();
    return { completed, bonus, shards };
  },
  fmtProg(m) {
    if (m.id === 'survive' || m.id === 'ship' || m.id === 'arena') { const f = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; return `${f(m.prog)} / ${f(m.target)}`; }
    return `${m.prog.toLocaleString('en-US')} / ${m.target.toLocaleString('en-US')}`;
  },
};
