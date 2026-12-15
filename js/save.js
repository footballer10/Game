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
    codex: { enemies: {}, weapons: {}, passives: {}, evolutions: {}, bosses: {}, fusions: {}, ascended: {} },
    fmast: {},           // fusion -> 1 mastered (evolved) | 2 ascended
    trail: null,         // engine trail colour from a mastered fusion
    duel: { loadout: null, wins: 0, losses: 0, aiWins: {} },
    best: {},            // board key -> best score
    heat: 0,             // (old Heat ladder, kept so older saves still unlock Heat)
    lastHeat: 0,
    heatOn: false,       // Heat unlocked (any Nightmare clear)
    heatCfg: {},         // last chosen Heat rules
    heatBest: {},        // best Heat cleared per mode/arena
    heatMax: 0,          // highest Heat cleared anywhere
    heatTime: {},        // clear time (survival time in Endless) of each Heat record
    heatShip: {},        // ship flown for each Heat record
    heatPosted: {},      // which Heat records were last posted online, and under which name
    mastery: {},         // ship -> mastery XP
    loadout: {},         // ship -> { skin, ult }
    suspended: null,     // (old single save slot, moved into saves on load)
    saves: [],           // saved runs to come back to, newest first
    gauntlet: {},        // difficulty -> furthest stage cleared (6 = completed)
    labOC: {},           // Lab overclock tiers past max
    paints: {},          // shard-bought paint jobs
     // a saved Endless run to resume
    rush: {},            // difficulty -> best Boss Rush clear time (seconds)
    endless: {},         // difficulty -> best Endless survival time (seconds)
    history: [],         // recent runs
    dailyDone: {},       // date -> best score
    name: '',
    pid: '',             // random pilot id: links your leaderboard entries so only your best shows
    settings: { music: 0.55, sfx: 0.7, muted: false, shake: 1, dmgNumbers: true, particles: 1, showFps: false, flashes: true, quality: 'high', reticle: 'medium', reticleColor: '#ffffff', aimLine: true, lockMouse: true },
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
    // older saves: the old Heat ladder or any Nightmare win unlocks the new Heat system
    if (!this.data.heatOn && (this.data.heat > 0 || Object.values(this.data.beaten || {}).some((b) => b && b.nightmare))) this.data.heatOn = true;
    // older saves: the single saved run moves into the list of saved runs
    if (this.data.suspended) { const o = this.data.suspended; o.id = o.id || 's' + (o.at || Date.now()).toString(36); this.data.saves = [o, ...(this.data.saves || [])]; this.data.suspended = null; this.save(); }
    if (!Array.isArray(this.data.saves)) this.data.saves = [];
    // graphics now default to High; switch pilots still on the old Auto default over once
    if (!this.data.gfxHigh) { if (this.data.settings.quality === 'auto') this.data.settings.quality = 'high'; this.data.gfxHigh = true; this.save(); }
    if (!this.data.pid) { this.data.pid = Array.from({ length: 12 }, () => 'abcdefghijkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 32)]).join(''); this.save(); }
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
