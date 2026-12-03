// Persistent save data in localStorage.
const KEY = 'neon-onslaught-save-v1';

function defaults() {
  return {
    v: 1,
    shards: 0,
    totalShards: 0,
    ships: { vanguard: true },
    lab: {},
    beaten: {},          // arenaId -> { normal: true, hard: true, nightmare: true }
    achievements: {},    // id -> timestamp
    stats: {
      kills: 0, runs: 0, wins: 0, timePlayed: 0, bossKills: 0, eliteKills: 0, dashes: 0, ults: 0,
      evolutions: 0, labBought: 0, bestCombo: 0, shipRuns: {}, shipWins: {}, endlessBest: 0, damageDealt: 0,
    },
    codex: { enemies: {}, weapons: {}, passives: {}, evolutions: {}, bosses: {} },
    best: {},            // board key -> best score
    history: [],         // recent runs
    dailyDone: {},       // date -> best score
    name: '',
    settings: { music: 0.55, sfx: 0.7, muted: false, shake: 1, dmgNumbers: true, particles: 1, showFps: false, flashes: true, quality: 'auto', reticle: 'medium', reticleColor: '#ffffff', aimLine: true },
    seenTutorial: false,
    lastShip: 'vanguard', lastArena: 'grid', lastDifficulty: 'normal',
  };
}

function merge(base, data) {
  if (!data || typeof data !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (data[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = merge(base[k], data[k]);
    else base[k] = data[k];
  }
  // keep unknown keys inside open-ended maps
  for (const k of Object.keys(data)) if (base[k] === undefined) base[k] = data[k];
  return base;
}

export const Save = {
  data: defaults(),
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = merge(defaults(), JSON.parse(raw));
    } catch (e) { console.warn('Save load failed', e); }
    return this.data;
  },
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage blocked */ }
  },
  reset() { this.data = defaults(); this.save(); },
  export() { return btoa(unescape(encodeURIComponent(JSON.stringify(this.data)))); },
  import(str) {
    const obj = JSON.parse(decodeURIComponent(escape(atob(str.trim()))));
    this.data = merge(defaults(), obj);
    this.save();
  },
};
