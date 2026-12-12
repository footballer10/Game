// Static game content definitions.

export const DIFFICULTIES = {
  normal: { id: 'normal', name: 'NORMAL', color: '#00f0ff', hp: 1, spawn: 1, dmg: 1, bullet: 1, elite: 1, score: 1, shards: 1, regen: 0.5, xp: 1, ramp: 1, bossHp: 1, bossCap: 1, desc: 'The standard experience. Your hull slowly repairs itself.' },
  hard: { id: 'hard', name: 'HARD', color: '#ffae00', hp: 1.6, spawn: 1.3, dmg: 1.3, bullet: 1.18, elite: 1.6, score: 1.75, shards: 1.6, regen: 0.25, xp: 0.88, ramp: 1.2, bossHp: 1.6, bossCap: 0.8, desc: '+60% enemy HP, denser waves, faster bullets. Enemies toughen faster as the clock runs. ×1.75 score.' },
  nightmare: { id: 'nightmare', name: 'NIGHTMARE', color: '#ff2b55', hp: 2.4, spawn: 1.5, dmg: 1.5, bullet: 1.32, elite: 2.6, score: 3, shards: 2.4, regen: 0, xp: 0.75, ramp: 1.45, bossHp: 2.4, bossCap: 0.6, desc: '+140% HP, elite-heavy swarms, steep late-run scaling, a much tougher final boss. Less XP. ×3 score.' },
};
export const DIFF_ORDER = ['normal', 'hard', 'nightmare'];
// Endless milestones (seconds) and the shards each one pays the first time on each difficulty.
export const ENDLESS_MARKS = [[300, 40], [600, 80], [900, 150], [1200, 250]];

// Enemy factions: each arena past the Neon Grid has its own faction. A share of the enemies there
// (15% at the start, rising to 45%) carry the faction's trait and a coloured ring.
export const FACTION_TRAITS = {
  pack: { name: 'BLOODPACK', color: '#ff3d3d', desc: 'When one dies, the pack around it enrages and moves 50% faster for 3 seconds.' },
  frost: { name: 'FROST LEGION', color: '#9feaff', desc: 'Their hits chill you (30% slower for 1.5s), and they burst into a chilling cloud when they die.' },
  phase: { name: 'PHASE CULT', color: '#c86bff', desc: 'They cloak every few seconds, cannot be auto-targeted while hidden, and blink closer when they reappear.' },
  merge: { name: 'SWARM COLLECTIVE', color: '#39ff88', desc: 'Members that touch merge into one bigger, tougher enemy, up to three times.' },
};
export const ARENA_FACTION = { rift: 'pack', cryo: 'frost', void: 'phase', mainframe: 'merge', core: 'all' };
export const factionName = (arenaId) => { const f = ARENA_FACTION[arenaId]; return !f ? null : f === 'all' ? 'THE CONVERGENCE' : FACTION_TRAITS[f].name; };

export const ARENAS = [
  {
    id: 'grid', name: 'NEON GRID', desc: 'Where every pilot starts. No hazards, just the swarm.',
    c1: '#00f0ff', c2: '#ff2bd6', bg: '#04040d', grid: '#123a7a', hazard: 'none', hazardName: 'None',
    w: 2400, h: 1600, music: 'grid', boss: 'overseer', minis: ['juggernaut', 'carrier'],
    enemies: ['drone', 'swarmer', 'dasher', 'tank', 'splitter', 'shooter', 'bomber', 'orbiter'],
  },
  {
    id: 'rift', name: 'CRIMSON RIFT', desc: 'The ground splits open. Watch for glowing fissures before they erupt.',
    c1: '#ff4040', c2: '#ffae00', bg: '#0d0303', grid: '#5a1010', hazard: 'fissures', hazardName: 'Erupting fissures',
    w: 2400, h: 1600, music: 'rift', boss: 'hydra', minis: ['juggernaut', 'weaver'],
    enemies: ['drone', 'swarmer', 'dasher', 'tank', 'bomber', 'shooter', 'blinker', 'spawner', 'layer'],
  },
  {
    id: 'cryo', name: 'CRYO VAULT', desc: 'Frozen patches send you sliding and slow everything inside them.',
    c1: '#7fe7ff', c2: '#e8fbff', bg: '#030a10', grid: '#1b4a66', hazard: 'ice', hazardName: 'Slippery frost zones',
    w: 2500, h: 1650, music: 'cryo', boss: 'crystal', minis: ['weaver', 'sentinels'],
    enemies: ['drone', 'swarmer', 'splitter', 'tank', 'shielder', 'sniper', 'orbiter', 'shooter', 'medic'],
  },
  {
    id: 'void', name: 'VOID NEBULA', desc: 'Drifting black holes drag in ships, enemies and bullets alike.',
    c1: '#b44bff', c2: '#ff4bd8', bg: '#06020d', grid: '#3a1466', hazard: 'blackholes', hazardName: 'Drifting black holes',
    w: 2600, h: 1700, music: 'void', boss: 'singularity', minis: ['carrier', 'sentinels'],
    enemies: ['drone', 'swarmer', 'blinker', 'orbiter', 'shielder', 'sniper', 'spawner', 'bomber', 'mirror'],
  },
  {
    id: 'mainframe', name: 'THE MAINFRAME', desc: 'The heart of the machine. Laser walls sweep the floor. Everything is here.',
    c1: '#39ff88', c2: '#ffd23b', bg: '#020904', grid: '#0f4a24', hazard: 'lasers', hazardName: 'Sweeping laser walls',
    w: 2600, h: 1700, music: 'mainframe', boss: 'architect', minis: ['sentinels', 'weaver'],
    enemies: ['drone', 'swarmer', 'dasher', 'tank', 'splitter', 'shooter', 'bomber', 'shielder', 'blinker', 'orbiter', 'sniper', 'spawner', 'mirror', 'medic', 'layer', 'warden'],
  },
  {
    id: 'core', name: 'THE CORE', desc: 'The source of the signal. Every hazard and every enemy, for one last fight.',
    c1: '#ff2bd6', c2: '#00f0ff', bg: '#07020a', grid: '#4a1050', hazard: 'chaos', hazardName: 'Fissures, laser walls, a black hole',
    w: 2600, h: 1700, music: 'core', boss: 'omega', minis: ['juggernaut', 'sentinels'],
    enemies: ['drone', 'swarmer', 'blinker', 'dasher', 'shooter', 'splitter', 'orbiter', 'bomber', 'sniper', 'shielder', 'tank', 'spawner', 'mirror', 'medic', 'layer', 'warden'],
  },
];
export const arenaById = (id) => ARENAS.find((a) => a.id === id) || ARENAS[0];

export const ENEMIES = {
  drone: { name: 'Drone', shape: 'tri', color: '#ff3df2', r: 14, hp: 12, speed: 118, dmg: 9, xp: 1, score: 10, desc: 'Basic hunter. Comes straight for you.' },
  swarmer: { name: 'Swarmer', shape: 'dot', color: '#ffe23d', r: 8, hp: 5, speed: 180, dmg: 6, xp: 1, score: 5, desc: 'Tiny and fast. Never alone.' },
  dasher: { name: 'Dasher', shape: 'diamond', color: '#ff7b1c', r: 15, hp: 22, speed: 85, dmg: 14, xp: 2, score: 20, desc: 'Locks on, flashes a warning line, then charges.' },
  tank: { name: 'Tank', shape: 'hex', color: '#3dff9e', r: 28, hp: 110, speed: 62, dmg: 18, xp: 6, score: 60, desc: 'Slow armored hexagon. Soaks up damage.' },
  splitter: { name: 'Splitter', shape: 'square', color: '#3d9bff', r: 20, hp: 34, speed: 100, dmg: 11, xp: 2, score: 20, desc: 'Breaks into smaller copies when destroyed.' },
  shooter: { name: 'Shooter', shape: 'pent', color: '#ff3d5a', r: 16, hp: 28, speed: 95, dmg: 10, xp: 3, score: 30, desc: 'Keeps its distance and fires plasma shots.' },
  bomber: { name: 'Bomber', shape: 'circle', color: '#ff9a3d', r: 15, hp: 18, speed: 150, dmg: 20, xp: 2, score: 20, desc: 'Rushes in and detonates. Kill it early.' },
  shielder: { name: 'Shielder', shape: 'oct', color: '#3dfff2', r: 20, hp: 55, speed: 78, dmg: 12, xp: 4, score: 40, desc: 'Projects energy shields onto its allies.' },
  blinker: { name: 'Blinker', shape: 'star', color: '#c03dff', r: 14, hp: 24, speed: 105, dmg: 12, xp: 3, score: 30, desc: 'Teleports next to you without much warning.' },
  orbiter: { name: 'Orbiter', shape: 'ring', color: '#9dff3d', r: 14, hp: 24, speed: 165, dmg: 10, xp: 2, score: 20, desc: 'Circles you, slowly tightening the noose.' },
  sniper: { name: 'Sniper', shape: 'cross', color: '#ff2b2b', r: 15, hp: 26, speed: 70, dmg: 18, xp: 4, score: 40, desc: 'Aims a long laser sight, then fires a fast shot.' },
  mirror: { name: 'Mirror', shape: 'diamond', color: '#d8e6ff', r: 17, hp: 40, speed: 92, dmg: 11, xp: 4, score: 40, desc: 'A reflective prism. Every few hits it takes, it fires a bolt back at you.' },
  medic: { name: 'Medic', shape: 'oct', color: '#5dffb0', r: 18, hp: 48, speed: 80, dmg: 10, xp: 5, score: 50, desc: 'Hangs back and repairs nearby enemies. Kill it first.' },
  layer: { name: 'Mine Layer', shape: 'hex', color: '#ffb020', r: 18, hp: 44, speed: 120, dmg: 16, xp: 4, score: 40, desc: 'Circles you dropping timed mines. Watch the warning rings.' },
  warden: { name: 'Warden', shape: 'oct', color: '#ff4b8a', r: 30, hp: 260, speed: 48, dmg: 13, xp: 12, score: 120, desc: 'A slow fortress that fires rings of bullets.' },
  spawner: { name: 'Spawner', shape: 'bigsquare', color: '#ff5df0', r: 30, hp: 190, speed: 40, dmg: 16, xp: 10, score: 100, desc: 'A hive that keeps birthing drones until destroyed.' },
};

export const BOSSES = {
  overseer: { name: 'OVERSEER', title: 'The All-Seeing Eye', color: '#00f0ff', hp: 30000, final: true, desc: 'Spirals, rotating death lasers and endless drone summons.' },
  hydra: { name: 'HYDRA', title: 'Serpent of the Rift', color: '#ff4a2b', hp: 32000, final: true, desc: 'A segmented serpent that breathes fire and lashes its tail.' },
  crystal: { name: 'CRYSTAL MATRIX', title: 'Frozen Intelligence', color: '#9ff0ff', hp: 33000, final: true, desc: 'Shatters into shards, then reforms. Crystal spikes erupt beneath you.' },
  singularity: { name: 'SINGULARITY', title: 'The Hungry Dark', color: '#c04bff', hp: 35000, final: true, desc: 'Bends gravity itself. Rings of bullets orbit its core.' },
  architect: { name: 'THE ARCHITECT', title: 'Creator of the Grid', color: '#39ff88', hp: 42000, final: true, desc: 'Three phases. Remixes the attacks of every other boss.' },
  omega: { name: 'OMEGA', title: 'The Core Awakens', color: '#ff2bd6', hp: 46000, final: true, desc: 'Four phases. Cross lasers, bullet rain and twin spirals. The true final boss.' },
  juggernaut: { name: 'JUGGERNAUT', title: 'Mini-boss', color: '#ffae00', hp: 2700, final: false, desc: 'Charges in straight lines. Dodge it, then punish while it is dazed.' },
  carrier: { name: 'CARRIER', title: 'Mini-boss', color: '#ff3df2', hp: 3000, final: false, desc: 'A drone mothership that also fires slow homing orbs.' },
  weaver: { name: 'WEAVER', title: 'Mini-boss', color: '#c8ff3d', hp: 2900, final: false, desc: 'Spins webs of laser between its nodes.' },
  sentinels: { name: 'TWIN SENTINELS', title: 'Mini-boss', color: '#3dc8ff', hp: 3200, final: false, desc: 'Two turrets joined by a deadly beam. Do not cross the line.' },
};

export const SHIPS = [
  { id: 'vanguard', name: 'VANGUARD', color: '#00f0ff', desc: 'Balanced all-rounder. A safe pick that does everything well.', weapon: 'pulse',
    stats: { hp: 110, speed: 265 }, perk: '+10% HP. No weaknesses.', ult: { id: 'nova', name: 'NOVA', desc: 'Releases a massive shockwave that obliterates nearby enemies and bullets.' }, unlock: { type: 'free' } },
  { id: 'striker', name: 'STRIKER', color: '#ffe23d', desc: 'Lightning fast but fragile. Hit and run.', weapon: 'scatter',
    stats: { hp: 90, speed: 330, fireRate: 1.15 }, perk: '+25% speed, +15% fire rate, low HP.', ult: { id: 'overdrive', name: 'OVERDRIVE', desc: 'Triple fire rate and +50% speed for 6 seconds.' }, unlock: { type: 'shards', cost: 250 } },
  { id: 'bulwark', name: 'BULWARK', color: '#3dff9e', desc: 'A flying fortress. Slow, but extremely hard to kill.', weapon: 'orbit',
    stats: { hp: 165, speed: 220, armor: 3, area: 1.1, ram: 1 }, perk: '+65% HP, +3 armor. Ramming enemies hurts them. Slow.', ult: { id: 'aegis', name: 'AEGIS', desc: 'Invincible for 4 seconds. Enemy bullets that touch you are reflected.' }, unlock: { type: 'shards', cost: 400 } },
  { id: 'phantom', name: 'PHANTOM', color: '#c03dff', desc: 'Precision assassin. Crits hard and dashes often.', weapon: 'railgun',
    stats: { hp: 95, speed: 285, crit: 0.15, dashCd: 0.6 }, perk: '+15% crit, 40% faster dash recharge.', ult: { id: 'phase', name: 'PHASE SHIFT', desc: 'Slows time to a crawl for 5 seconds. All your hits crit.' }, unlock: { type: 'shards', cost: 600 } },
  { id: 'engineer', name: 'ENGINEER', color: '#ff9a3d', desc: 'Lets the machines do the work.', weapon: 'drones',
    stats: { hp: 100, speed: 255, pickup: 1.3 }, perk: '+1 drone, +30% pickup range.', ult: { id: 'turrets', name: 'TURRET DROP', desc: 'Deploys 4 heavy auto-turrets for 10 seconds.' }, unlock: { type: 'shards', cost: 600 } },
  { id: 'pyro', name: 'PYRO', color: '#ff5a1f', desc: 'Close-range brawler who loves the heat.', weapon: 'flame',
    stats: { hp: 115, speed: 255, burn: 1.3 }, perk: '+15% HP, +30% burn damage.', ult: { id: 'inferno', name: 'INFERNO', desc: 'An expanding ring of fire that sets the whole screen ablaze.' }, unlock: { type: 'ach', id: 'kills2000' } },
  { id: 'storm', name: 'STORMCALLER', color: '#7f9bff', desc: 'Chain lightning specialist.', weapon: 'arc',
    stats: { hp: 90, speed: 265, cdr: 0.9 }, perk: '10% faster weapon cooldowns.', ult: { id: 'tempest', name: 'TEMPEST', desc: 'Calls down 40 lightning strikes on enemies over 4 seconds.' }, unlock: { type: 'shards', cost: 900 } },
  { id: 'graviton', name: 'GRAVITON', color: '#b44bff', desc: 'Controls the battlefield with gravity.', weapon: 'gravity',
    stats: { hp: 110, speed: 245, area: 1.15 }, perk: '+15% area, +10% HP.', ult: { id: 'singularity', name: 'SINGULARITY', desc: 'Opens a black hole at your cursor that devours enemies for 5 seconds.' }, unlock: { type: 'ach', id: 'beat_void' } },
  { id: 'spectre', name: 'SPECTRE', color: '#ff4bd8', desc: 'Laser specialist with a glass jaw.', weapon: 'prism',
    stats: { hp: 95, speed: 270, dmg: 1.15 }, perk: '+15% damage.', ult: { id: 'spectrum', name: 'SPECTRUM', desc: 'Fires 6 rotating mega-lasers for 4 seconds.' }, unlock: { type: 'shards', cost: 1200 } },
  { id: 'glitch', name: 'GLITCH', color: '#39ff88', desc: 'Corrupted pilot. Random weapon, extra upgrade choices.', weapon: 'random',
    stats: { hp: 90, speed: 275, luck: 0.25 }, perk: 'Random starting weapon. 4 upgrade choices. +25% luck.', ult: { id: 'timestop', name: 'TIME STOP', desc: 'Freezes every enemy and bullet for 4 seconds.' }, unlock: { type: 'ach', id: 'win_nightmare' } },
];
export const shipById = (id) => SHIPS.find((s) => s.id === id) || SHIPS[0];

export const PASSIVES = {
  power: { name: 'Power Core', color: '#ff3d5a', max: 5, desc: '+10% damage per level.' },
  overclock: { name: 'Overclock', color: '#ffe23d', max: 5, desc: '+8% fire rate per level.' },
  thrusters: { name: 'Thrusters', color: '#3dfff2', max: 5, desc: '+7% move speed per level.' },
  plating: { name: 'Plating', color: '#3dff9e', max: 5, desc: '+15 max HP and +1 armor per level.' },
  magnet: { name: 'Magnet', color: '#c03dff', max: 5, desc: '+30% pickup range per level.' },
  lens: { name: 'Focus Lens', color: '#ff9a3d', max: 5, desc: '+5% crit chance and +15% crit damage per level.' },
  amp: { name: 'Amplifier', color: '#ff4bd8', max: 5, desc: '+10% area of effect per level.' },
  capacitor: { name: 'Capacitor', color: '#7f9bff', max: 5, desc: '-10% dash cooldown, +15% ultimate charge, -3% weapon cooldown per level.' },
  nanobots: { name: 'Nanobots', color: '#9dff3d', max: 5, desc: 'Regenerate 0.35 HP per second per level.' },
  velocity: { name: 'Velocity', color: '#3d9bff', max: 5, desc: '+12% projectile speed and +10% duration per level.' },
  splitter: { name: 'Splitter', color: '#ffffff', max: 2, desc: '+1 projectile / blade / drone per level.' },
  conductor: { name: 'Conductor', color: '#ffd23b', max: 3, desc: '+1 pierce and +2 lightning chains per level.' },
};

// Weapon affixes: a chest can roll one onto a weapon that has none, changing how it plays for the rest of the run
export const W_AFFIXES = {
  chain: { name: 'Chaining', color: '#9ab0ff', desc: 'Hits can arc lightning to 2 nearby enemies.' },
  freeze: { name: 'Freezing', color: '#7fe7ff', desc: 'Hits chill enemies, slowing them by 40% for 1.5s.' },
  split: { name: 'Splitting', color: '#ffffff', desc: 'Enemies it kills burst into 4 piercing shards.' },
  ignite: { name: 'Igniting', color: '#ff7a2a', desc: 'Hits set enemies on fire.' },
  keen: { name: 'Keen', color: '#ff9a3d', desc: '+15% crit chance with this weapon.' },
  execute: { name: 'Executing', color: '#ff2b55', desc: '+60% damage to enemies under 30% HP.' },
  leech: { name: 'Leeching', color: '#9dff3d', desc: 'Kills with this weapon repair 0.25 hull.' },
  heavy: { name: 'Heavy', color: '#ffae00', desc: '+20% damage and much stronger knockback.' },
};

// Overdrive modules: stackable endgame upgrades offered once your weapons and passives are
// full or maxed. Some trade one strength for another, so late-game picks stay a choice.
export const MODULES = {
  m_dmg: { name: 'Hot Rounds', color: '#ff3d5a', icon: 'power', max: 10, desc: '+8% damage.' },
  m_rate: { name: 'Hair Trigger', color: '#ffe23d', icon: 'overclock', max: 10, desc: '+7% fire rate.' },
  m_hull: { name: 'Hull Weld', color: '#3dff9e', icon: 'plating', max: 10, desc: '+20 max HP and repair 20 HP now.' },
  m_area: { name: 'Wide Field', color: '#ff4bd8', icon: 'amp', max: 8, desc: '+7% area of effect.' },
  m_crit: { name: 'Killer Instinct', color: '#ff9a3d', icon: 'lens', max: 8, desc: '+4% crit chance and +10% crit damage.' },
  m_armor: { name: 'Ablative Layer', color: '#7fe0ff', icon: 'm_armor', max: 6, desc: '+1 armor (every hit you take is 1 lower).' },
  m_speed: { name: 'Afterburner', color: '#3dfff2', icon: 'thrusters', max: 5, desc: '+5% move speed and +8% dash recharge.' },
  m_leech: { name: 'Siphon', color: '#9dff3d', icon: 'm_leech', max: 5, desc: 'Each kill repairs 0.08 HP.' },
  m_glass: { name: 'Glass Cannon', color: '#ffffff', icon: 'm_glass', max: 3, desc: '+25% damage, but -15% max HP.' },
  m_bulwark: { name: 'Bulwark', color: '#3dc8ff', icon: 'm_bulwark', max: 3, desc: '+35 max HP and +1 armor, but -6% damage.' },
};

// Apex upgrades: offered once your build is complete. No cap, so a finished build keeps growing in every stat.
// Some stats taper after 10 ranks so the game stays playable, but every rank still helps.
const taper = (n, a, b) => a * Math.min(n, 10) + b * Math.max(0, n - 10);
export const APEX = {
  a_dmg: { name: 'Overcharge', color: '#ff3d5a', icon: 'power', desc: '+6% damage.', apply: (st, n) => { st.dmg *= 1 + 0.06 * n; } },
  a_rate: { name: 'Rapid Cycle', color: '#ffe23d', icon: 'overclock', desc: '+5% fire rate (+2% after rank 10).', apply: (st, n) => { st.fireRate *= 1 + taper(n, 0.05, 0.02); } },
  a_hull: { name: 'Hull Expansion', color: '#3dff9e', icon: 'plating', desc: '+15 max hull.', apply: (st, n) => { st.maxHp += 15 * n; } },
  a_plate: { name: 'Reactive Plating', color: '#7fe0ff', icon: 'm_armor', desc: 'Take 3% less damage from every hit (stacks multiplicatively).', apply: (st, n) => { st.dmgTaken *= Math.pow(0.97, n); } },
  a_area: { name: 'Field Amplifier', color: '#ff4bd8', icon: 'amp', desc: '+5% area (+1.5% after rank 10).', apply: (st, n) => { st.area *= 1 + taper(n, 0.05, 0.015); } },
  a_crit: { name: 'Precision Core', color: '#ff9a3d', icon: 'lens', desc: '+2% crit chance and +8% crit damage. Crit chance past 100% becomes crit damage.', apply: (st, n) => { st.crit += 0.02 * n; st.critDmg += 0.08 * n; } },
  a_speed: { name: 'Vector Thrust', color: '#3dfff2', icon: 'thrusters', desc: '+3% move speed and 4% faster dash recharge (+1% and 1% after rank 10).', apply: (st, n) => { st.speed *= 1 + taper(n, 0.03, 0.01); st.dashCd *= Math.pow(0.96, Math.min(n, 10)) * Math.pow(0.99, Math.max(0, n - 10)); } },
  a_regen: { name: 'Nanoforge', color: '#9dff3d', icon: 'nanobots', desc: '+0.3 hull repaired per second.', apply: (st, n) => { st.regen += 0.3 * n; } },
  a_ult: { name: 'Capacitor Bank', color: '#b34dff', icon: 'capacitor', desc: '+8% ultimate charge and 3% shorter weapon cooldowns (1% after rank 10).', apply: (st, n) => { st.ultRate *= 1 + 0.08 * n; st.cdr *= Math.pow(0.97, Math.min(n, 10)) * Math.pow(0.99, Math.max(0, n - 10)); } },
  a_reach: { name: 'Gravity Well', color: '#3dc8ff', icon: 'magnet', desc: '+10% pickup range and +4% XP.', apply: (st, n) => { st.pickup *= 1 + 0.1 * n; st.xp *= 1 + 0.04 * n; } },
  a_ballistic: { name: 'Ballistics', color: '#ffffff', icon: 'velocity', desc: '+6% projectile speed and duration (+2% after rank 10), and +1 pierce every 2 ranks (every 5 after rank 10).', apply: (st, n) => { st.projSpeed *= 1 + taper(n, 0.06, 0.02); st.duration *= 1 + taper(n, 0.06, 0.02); st.pierce += Math.floor(Math.min(n, 10) / 2) + Math.floor(Math.max(0, n - 10) / 5); } },
};

// Mutations: in Endless and Gauntlet the enemies keep evolving too. Each new mutation is announced;
// once all are active they rank up, so the pressure never stops climbing.
export const MUTATIONS = {
  hardened: { name: 'HARDENED', color: '#7fe0ff', desc: 'Enemies and bosses have +30% health per rank.' },
  brutal: { name: 'BRUTAL', color: '#ff3d5e', desc: 'Enemies hit 25% harder per rank.' },
  frenzied: { name: 'FRENZIED', color: '#22e4ff', desc: 'Enemies move 10% faster per rank.' },
  swarming: { name: 'SWARMING', color: '#ff4bd8', desc: 'Enemies arrive 20% faster per rank.' },
  shielded: { name: 'SHIELDED', color: '#3dfff2', desc: 'Enemies spawn with a shield worth 20% of their health per rank.' },
  regenerating: { name: 'REGENERATING', color: '#3dff9e', desc: 'Enemies repair 1.5% of their health per second per rank.' },
  gunners: { name: 'GUNNERS', color: '#ffae00', desc: 'Some enemies fire at you every few seconds. More of them each rank.' },
  volatile: { name: 'UNSTABLE', color: '#ff7b1c', desc: 'Fallen enemies can leave a blast zone behind. More often each rank.' },
  champions: { name: 'CHAMPIONS', color: '#ffe23d', desc: 'More elites (+40% per rank), and each one carries two affixes.' },
  colossal: { name: 'COLOSSAL', color: '#c08bff', desc: 'Enemies are 12% bigger with +20% health per rank.' },
};

export const LAB = [
  { id: 'dmg', name: 'Weapon Calibration', desc: '+5% damage', max: 5, base: 60, per: 0.05 },
  { id: 'hp', name: 'Hull Reinforcement', desc: '+10 max HP', max: 5, base: 50, per: 10 },
  { id: 'speed', name: 'Engine Tuning', desc: '+3% move speed', max: 5, base: 50, per: 0.03 },
  { id: 'pickup', name: 'Tractor Beam', desc: '+12% pickup range', max: 5, base: 40, per: 0.12 },
  { id: 'xp', name: 'Data Mining', desc: '+6% XP gain', max: 5, base: 70, per: 0.06 },
  { id: 'shards', name: 'Shard Refinery', desc: '+10% Shards earned', max: 5, base: 80, per: 0.1 },
  { id: 'armor', name: 'Nano Armor', desc: '+1 armor (flat damage reduction)', max: 3, base: 120, per: 1 },
  { id: 'reroll', name: 'Probability Engine', desc: '+1 reroll per run', max: 3, base: 100, per: 1 },
  { id: 'revive', name: 'Phoenix Protocol', desc: 'Revive once per run with 50% HP', max: 1, base: 900, per: 1 },
  { id: 'dash', name: 'Twin Thrusters', desc: '+1 dash charge', max: 2, base: 300, per: 1 },
  { id: 'ult', name: 'Ultimate Capacitor', desc: '+10% ultimate charge rate', max: 5, base: 70, per: 0.1 },
  { id: 'luck', name: 'Lucky Circuit', desc: '+10% luck (better upgrade rarity, more drops)', max: 5, base: 90, per: 0.1 },
];
export const labCost = (u, lvl) => Math.round(u.base * Math.pow(1.65, lvl));
// Overclock: once a stat upgrade is maxed, push it 5 tiers further at half effect and steep cost
export const LAB_OC = ['dmg', 'hp', 'speed', 'pickup', 'xp', 'shards', 'ult', 'luck'];
export const OC_MAX = 5;
export const ocCost = (u, k) => Math.round(labCost(u, u.max + k) * 2);
export const labLevel = (s, id) => (s.lab[id] || 0) + 0.5 * ((s.labOC || {})[id] || 0);

export const MODIFIERS = [
  { id: 'glass', name: 'GLASS CANNON', desc: 'You deal double damage but have half HP.' },
  { id: 'swarm', name: 'THE SWARM', desc: '50% more enemies, but they have 30% less HP.' },
  { id: 'bullethell', name: 'BULLET HELL', desc: 'Enemy shooters everywhere. Bullets are slower.' },
  { id: 'giants', name: 'GIANTS', desc: 'Enemies are huge, tougher, and drop 50% more XP.' },
  { id: 'speed', name: 'HYPERSPEED', desc: 'Everything moves 30% faster, including you.' },
  { id: 'vampire', name: 'VAMPIRE', desc: 'Kills heal you a little. No health pickups or regen.' },
  { id: 'lucky', name: 'JACKPOT', desc: 'Rare and Epic upgrades are 3x as common.' },
  { id: 'overcharge', name: 'OVERCHARGED', desc: 'Ultimate charges twice as fast.' },
  { id: 'elite', name: 'ELITE FORCE', desc: 'Elites appear constantly. Chests everywhere.' },
];

// Achievements: check(save, run) where run is the summary of the run that just ended (or null).
const beat = (s, a, d) => !!(s.beaten[a] && (d ? s.beaten[a][d] : Object.keys(s.beaten[a]).length));
export const ACHIEVEMENTS = [
  { id: 'first_win', name: 'First Victory', desc: 'Win a run.', reward: 100, check: (s) => s.stats.wins >= 1 },
  { id: 'kills1000', name: 'Exterminator', desc: 'Destroy 1,000 enemies in total.', reward: 50, check: (s) => s.stats.kills >= 1000 },
  { id: 'kills2000', name: 'Heat Seeker', desc: 'Destroy 2,000 enemies in total. Unlocks PYRO.', reward: 100, check: (s) => s.stats.kills >= 2000 },
  { id: 'kills10000', name: 'Purge Protocol', desc: 'Destroy 10,000 enemies in total.', reward: 300, check: (s) => s.stats.kills >= 10000 },
  { id: 'kills50000', name: 'Extinction Event', desc: 'Destroy 50,000 enemies in total.', reward: 1000, check: (s) => s.stats.kills >= 50000 },
  { id: 'run500', name: 'Massacre', desc: 'Destroy 500 enemies in a single run.', reward: 60, check: (s, r) => r && r.kills >= 500 },
  { id: 'run1500', name: 'Carnage', desc: 'Destroy 1,500 enemies in a single run.', reward: 150, check: (s, r) => r && r.kills >= 1500 },
  { id: 'combo5', name: 'Combo Breaker', desc: 'Reach the maximum x5 combo multiplier.', reward: 80, check: (s, r) => r && r.maxComboMult >= 5 },
  { id: 'evolve', name: 'Evolution', desc: 'Evolve a weapon.', reward: 80, check: (s) => s.stats.evolutions >= 1 },
  { id: 'evolve3', name: 'Mad Scientist', desc: 'Evolve 3 weapons in a single run.', reward: 200, check: (s, r) => r && r.evolutions >= 3 },
  { id: 'arsenal', name: 'Full Arsenal', desc: 'Hold 6 weapons at once.', reward: 80, check: (s, r) => r && r.weapons >= 6 },
  { id: 'untouchable', name: 'Untouchable', desc: 'Defeat a boss without taking damage during the fight.', reward: 150, check: (s, r) => r && r.flawlessBoss },
  { id: 'speedkill', name: 'Speed Demon', desc: 'Defeat a final boss within 30 seconds of it appearing.', reward: 200, check: (s, r) => r && r.fastFinal },
  { id: 'beat_grid', name: 'Grid Master', desc: 'Beat the Neon Grid.', reward: 50, check: (s) => beat(s, 'grid') },
  { id: 'beat_rift', name: 'Rift Walker', desc: 'Beat the Crimson Rift.', reward: 100, check: (s) => beat(s, 'rift') },
  { id: 'beat_cryo', name: 'Cold Blooded', desc: 'Beat the Cryo Vault.', reward: 150, check: (s) => beat(s, 'cryo') },
  { id: 'beat_void', name: 'Void Walker', desc: 'Beat the Void Nebula. Unlocks GRAVITON.', reward: 200, check: (s) => beat(s, 'void') },
  { id: 'beat_mainframe', name: 'System Override', desc: 'Beat The Mainframe.', reward: 300, check: (s) => beat(s, 'mainframe') },
  { id: 'beat_core', name: 'Core Breaker', desc: 'Beat THE CORE and destroy OMEGA.', reward: 500, check: (s) => beat(s, 'core') },
  { id: 'gauntlet', name: 'Run the Gauntlet', desc: 'Clear all six arenas in one Gauntlet run.', reward: 1000, check: (s, r) => !!(r && r.mode === 'gauntlet' && r.won) },
  { id: 'gauntlet_nm', name: 'Iron Gauntlet', desc: 'Complete the Gauntlet on Nightmare.', reward: 2500, check: (s, r) => !!(r && r.mode === 'gauntlet' && r.won && r.difficulty === 'nightmare') },
  { id: 'win_hard', name: 'Hardened', desc: 'Win a run on Hard.', reward: 200, check: (s) => Object.values(s.beaten).some((b) => b.hard) },
  { id: 'win_nightmare', name: 'Nightmare Fuel', desc: 'Win a run on Nightmare. Unlocks GLITCH.', reward: 500, check: (s) => Object.values(s.beaten).some((b) => b.nightmare) },
  { id: 'all_nightmare', name: 'Living Nightmare', desc: 'Beat every arena on Nightmare.', reward: 2000, check: (s) => ['grid', 'rift', 'cryo', 'void', 'mainframe'].every((a) => beat(s, a, 'nightmare')) },
  { id: 'daily', name: 'Daily Driver', desc: 'Complete a Daily Challenge run.', reward: 60, check: (s) => Object.keys(s.dailyDone).length >= 1 },
  { id: 'daily7', name: 'Creature of Habit', desc: 'Play the Daily Challenge on 7 different days.', reward: 300, check: (s) => Object.keys(s.dailyDone).length >= 7 },
  { id: 'endless10', name: 'Into the Abyss', desc: 'Survive 10 minutes in Endless mode.', reward: 250, check: (s) => s.stats.endlessBest >= 600 },
  { id: 'bossrush', name: 'Boss Hunter', desc: 'Complete Boss Rush.', reward: 300, check: (s, r) => (r && r.mode === 'bossrush' && r.won) || s.stats.bossRushDone },
  { id: 'bosses25', name: 'Giant Slayer', desc: 'Defeat 25 bosses (mini-bosses count).', reward: 200, check: (s) => s.stats.bossKills >= 25 },
  { id: 'elites50', name: 'Elite Hunter', desc: 'Destroy 50 elite enemies.', reward: 100, check: (s) => s.stats.eliteKills >= 50 },
  { id: 'dashes500', name: 'Blink and Miss', desc: 'Dash 500 times.', reward: 80, check: (s) => s.stats.dashes >= 500 },
  { id: 'ults50', name: 'Ultimate Power', desc: 'Use your ultimate 50 times.', reward: 100, check: (s) => s.stats.ults >= 50 },
  { id: 'closecall', name: 'Close Call', desc: 'Win a run with less than 10% HP left.', reward: 150, check: (s, r) => r && r.won && r.hpFrac < 0.1 },
  { id: 'minimalist', name: 'Minimalist', desc: 'Win a run holding only one weapon.', reward: 300, check: (s, r) => r && r.won && r.weapons === 1 },
  { id: 'lab10', name: 'Lab Rat', desc: 'Buy 10 Lab upgrades.', reward: 100, check: (s) => s.stats.labBought >= 10 },
  { id: 'labmax', name: 'Fully Upgraded', desc: 'Max out every Lab upgrade.', reward: 1500, check: (s) => LAB.every((u) => (s.lab[u.id] || 0) >= u.max) },
  { id: 'hoard', name: 'Shard Hoarder', desc: 'Earn 5,000 Shards in total.', reward: 200, check: (s) => s.totalShards >= 5000 },
  { id: 'rich', name: 'Deep Pockets', desc: 'Hold 1,500 Shards at once.', reward: 100, check: (s) => s.shards >= 1500 },
  { id: 'runs20', name: 'Marathon', desc: 'Play 20 runs.', reward: 100, check: (s) => s.stats.runs >= 20 },
  { id: 'epic', name: 'Jackpot', desc: 'Pick an Epic upgrade.', reward: 40, check: (s, r) => r && r.epics > 0 },
  { id: 'ace', name: 'Ace Pilot', desc: 'Win with 5 different ships.', reward: 300, check: (s) => Object.keys(s.stats.shipWins).length >= 5 },
  { id: 'collector', name: 'Collector', desc: 'Unlock every ship.', reward: 500, check: (s) => SHIPS.every((sh) => s.ships[sh.id]) },
  { id: 'scholar', name: 'Scholar', desc: 'Discover all 12 weapon evolutions.', reward: 800, check: (s) => Object.keys(s.codex.evolutions).length >= 12 },
];

export const TIPS = [
  'Hold LEFT CLICK to focus fire: faster shooting, slower movement.',
  'Dash (SPACE) makes you briefly invincible. Dash through bullets, not around them.',
  'A maxed weapon plus its partner passive unlocks an EVOLUTION card.',
  'Elite enemies glow and drop chests. Chests can contain evolutions.',
  'Kill quickly to build your combo. Getting hit resets it.',
  'Your ultimate (RIGHT CLICK / E) charges from kills. Save it for bosses.',
  'Magnet pickups vacuum up every XP crystal on the map.',
  'Shards buy permanent upgrades in the Lab. Every run counts.',
  'Check the Codex to see which passive evolves which weapon.',
  'Reroll a bad hand of upgrades with R or the reroll button.',
  'The Daily Challenge lets you try ships you have not unlocked yet.',
  'Beat an arena on Normal to unlock Hard difficulty.',
];

// Boss relics: after a boss kill (that does not end the run) you choose one of three. Each has a trade-off.
export const RELICS = {
  r_glass:    { name: 'Glass Heart', color: '#ff3d7a', icon: 'm_glass', up: '+40% damage', down: 'You take 25% more damage' },
  r_overclock:{ name: 'Redline Core', color: '#ffae00', icon: 'overclock', up: '+30% fire rate', down: '-15% move speed' },
  r_blood:    { name: 'Blood Pact', color: '#ff2b55', icon: 'm_leech', up: 'Every kill heals 0.3 hull', down: 'No passive regeneration' },
  r_spikes:   { name: 'Spiked Hull', color: '#3dff9e', icon: 'm_armor', up: '+2 armor, ramming enemies hurts them', down: '-10% move speed' },
  r_idol:     { name: 'Golden Idol', color: '#ffd23b', icon: 'shards', up: '+50% score and shards', down: 'Enemies have 15% more HP' },
  r_phoenix:  { name: 'Phoenix Feather', color: '#ff9a3d', icon: 'heal', up: 'One extra revive this run', down: '-20% max hull' },
  r_battery:  { name: 'Storm Battery', color: '#7f9bff', icon: 'capacitor', up: 'Ultimate charges 40% faster', down: '-10% damage' },
  r_magnet:   { name: 'Singularity Lens', color: '#b44bff', icon: 'magnet', up: '+150% pickup range, +20% XP', down: '-1 armor' },
  r_berserk:  { name: 'Berserker Chip', color: '#ff5a1f', icon: 'power', up: 'Up to +60% damage as your hull drops', down: '-15% max hull' },
  r_phase:    { name: 'Phase Coil', color: '#22e4ff', icon: 'thrusters', up: '+1 dash charge, dashes release a shockwave', down: '-10% max hull' },
  r_reaper:   { name: 'Reaper Protocol', color: '#c03dff', icon: 'lens', up: 'Non-boss enemies under 15% HP are destroyed', down: '-10% fire rate' },
  r_titan:    { name: 'Titan Frame', color: '#9aa6c0', icon: 'plating', up: '+60 max hull, +1 armor', down: '-12% move speed, -10% area' },
};

// Ship mastery: each ship earns mastery XP from its runs. Levels unlock skins and a second ultimate.
export const MASTERY_MAX = 10;
export const masteryNeed = (lvl) => 150 * lvl * (lvl + 1) / 2; // total XP to reach level lvl+1 from 1
export function masteryLevel(xp) { let l = 1; while (l < MASTERY_MAX && xp >= masteryNeed(l)) l++; return l; }
// past level 10, every PRESTIGE_XP more earns a prestige rank: +2% shards on that ship (max +30%), 100 shards, and titles
export const PRESTIGE_XP = 3000;
export const masteryPrestige = (xp) => Math.max(0, Math.floor((xp - masteryNeed(MASTERY_MAX - 1)) / PRESTIGE_XP));
export const prestigeShardBonus = (p) => Math.min(0.3, 0.02 * p);
export const PRESTIGE_TITLES = [[1, 'Veteran'], [3, 'Ace'], [5, 'Elite'], [10, 'Legend'], [20, 'Mythic']];
export const prestigeTitle = (p) => { let t = ''; for (const [n, name] of PRESTIGE_TITLES) if (p >= n) t = name; return t; };
export const skinOk = (k, ml, paints, heatMax = 0) => k.cost ? !!(paints && paints[k.id]) : k.heat ? heatMax >= k.heat : k.lvl <= ml;
export const SKINS = [
  { id: 'default', name: 'Factory', lvl: 1 },
  { id: 'ember', name: 'Ember', lvl: 2, color: '#ff6a3d' },
  { id: 'toxic', name: 'Toxic', lvl: 3, color: '#9dff3d' },
  { id: 'ghost', name: 'Ghost', lvl: 7, color: '#e8f0ff' },
  { id: 'gold', name: 'Gold', lvl: 10, color: '#ffd23b' },
  // paint jobs bought with shards; once bought they work on every ship
  { id: 'crimson', name: 'Crimson', lvl: 0, cost: 1500, color: '#ff2448' },
  { id: 'chrome', name: 'Chrome', lvl: 0, cost: 3000, color: '#cfd8e6' },
  { id: 'abyss', name: 'Abyss', lvl: 0, cost: 5000, color: '#6a4dff' },
  { id: 'solar', name: 'Solar', lvl: 0, cost: 8000, color: '#ffae00' },
  // earned by clearing a run at high Heat
  { id: 'inferno', name: 'Inferno', lvl: 0, heat: 6, color: '#ff4a1c' },
  { id: 'eclipse', name: 'Eclipse', lvl: 0, heat: 12, color: '#ff3bd4' },
  { id: 'supernova', name: 'Supernova', lvl: 0, heat: 18, color: '#7dfff0' },
];
export const ALT_ULT_LEVEL = 5;
// second ultimate per ship, borrowed from another ship's kit
export const ALT_ULT = { vanguard: 'overdrive', striker: 'phase', bulwark: 'nova', phantom: 'timestop', engineer: 'tempest', pyro: 'nova', storm: 'singularity', graviton: 'timestop', spectre: 'phase', glitch: 'spectrum' };
export const ultById = (id) => { for (const s of SHIPS) if (s.ult.id === id) return s.ult; return null; };
export const masteryXpFor = (r) => Math.round((r.kills / 10 + r.bossesKilled * 40 + (r.won ? 150 : 0) + r.time / 6) * ({ normal: 1, hard: 1.5, nightmare: 2 }[r.difficulty] || 1));

// Heat: stackable extra rules on Nightmare, unlocked one level at a time by winning on the level below.
// Heat: pick-your-own extra rules on Nightmare. Each rank costs Heat points; your Heat is the total.
export const HEAT_RULES = [
  { id: 'hp', name: 'Hardened Hulls', color: '#ff5a5a', pts: [1, 1, 1], desc: (r) => `Enemies have +${20 * r}% HP.` },
  { id: 'dmg', name: 'Brutality', color: '#ff2b55', pts: [1, 1], desc: (r) => `Enemies hit ${20 * r}% harder.` },
  { id: 'bullets', name: 'Hypervelocity', color: '#ff8a3d', pts: [1, 1], desc: (r) => `Enemy bullets fly ${15 * r}% faster.` },
  { id: 'horde', name: 'Horde', color: '#ff3df2', pts: [1, 1], desc: (r) => `Enemies spawn ${20 * r}% faster.` },
  { id: 'elites', name: 'Elite Tide', color: '#ffe23d', pts: [1, 1], desc: (r) => `Elites appear ${r + 1}x as often.` },
  { id: 'tyrant', name: 'Tyrants', color: '#c03dff', pts: [1, 1], desc: (r) => `Bosses have +${25 * r}% HP.` },
  { id: 'scarcity', name: 'Scarcity', color: '#3dff9e', pts: [1, 1], desc: (r) => r === 1 ? 'Medkits restore 20% hull instead of 35%.' : 'Medkits restore only 8% hull.' },
  { id: 'fragile', name: 'Fragile Hull', color: '#3dc8ff', pts: [1, 1], desc: (r) => `Your max hull is ${15 * r}% lower.` },
  { id: 'swift', name: 'Swift Foes', color: '#ff6a3d', pts: [2], desc: () => 'Enemies move 12% faster.' },
  { id: 'starved', name: 'Data Starved', color: '#7f9bff', pts: [2], desc: () => 'You gain 15% less XP.' },
  { id: 'sluggish', name: 'Sluggish Thrusters', color: '#9aa6c0', pts: [1], desc: () => 'Your dash recharges 30% slower.' },
  { id: 'fate', name: 'Fixed Fate', color: '#ffae00', pts: [1], desc: () => 'No rerolls.' },
];
export const HEAT_MAX = HEAT_RULES.reduce((a, r) => a + r.pts.reduce((x, y) => x + y, 0), 0);
export const heatOf = (cfg) => HEAT_RULES.reduce((a, r) => a + r.pts.slice(0, Math.min(r.pts.length, (cfg || {})[r.id] || 0)).reduce((x, y) => x + y, 0), 0);
// heat-only paint jobs (clear a run at this Heat anywhere)
export const heatKey = (mode, arena) => (mode === 'main' ? 'main:' + arena : mode);
export const HEAT_SKINS = [[6, 'inferno'], [12, 'eclipse'], [18, 'supernova']];

export const heatScore = (h) => 1 + 0.15 * h;
export const heatShards = (h) => 1 + 0.1 * h;
