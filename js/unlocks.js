// Feature unlocks: a new pilot starts with the core game (weapons, passives and evolutions) and the
// rest opens up over their first runs, so there is not too much to take in at once. Everything is
// worked out from saved stats, so pilots with existing progress already have it all.
import { Save } from './save.js';

export const FEATURES = [
  { id: 'base', name: 'LAB, HANGAR AND RECORDS', desc: 'Spend shards on permanent upgrades and new ships, and browse your Codex, awards, stats and the online scores.', need: { runs: 1 } },
  { id: 'relics', name: 'BOSS RELICS', desc: 'Beating a mini-boss now lets you choose a relic: a strong upside paired with a downside.', need: { runs: 2 } },
  { id: 'coop', name: 'CO-OP', desc: 'Play a run with a friend online. Find it on the title screen.', need: { runs: 2 } },
  { id: 'synergy', name: 'ELEMENTS AND SYNERGY', desc: 'Every weapon has an element. Hold two or three weapons of one element and its two passives get 40% or 75% stronger.', need: { runs: 3 } },
  { id: 'fusions', name: 'WEAPON FUSIONS', desc: 'Two max-level weapons that form a recipe can fuse into one new weapon, freeing a slot. Recipes are in the Codex.', need: { wins: 1 } },
  { id: 'daily', name: 'DAILY CHALLENGE', desc: 'A new fixed ship, arena and twist every day, with its own leaderboard.', need: { runs: 4 } },
  { id: 'affixes', name: 'WEAPON AFFIXES', desc: 'Chests can now add an affix to a weapon, such as chain lightning, freezing or life steal.', need: { runs: 5 } },
  { id: 'duels', name: 'DUELS', desc: 'Build a loadout and fight the computer or another player one on one.', need: { wins: 2 } },
  { id: 'ascended', name: 'ASCENDED WEAPONS', desc: 'An evolved fusion can absorb one partner weapon and ascend into a triple fusion with a signature attack.', need: { arenas: 3 } },
];
const BY_ID = Object.fromEntries(FEATURES.map((f) => [f.id, f]));

function progress(s = Save.data) {
  return { runs: s.stats.runs || 0, wins: s.stats.wins || 0, arenas: Object.keys(s.beaten || {}).length };
}
export function featOn(id, s = Save.data) {
  const f = BY_ID[id];
  if (!f) return true;
  const p = progress(s);
  return Object.entries(f.need).every(([k, v]) => p[k] >= v);
}
export function featFlags(s = Save.data) {
  return Object.fromEntries(FEATURES.map((f) => [f.id, featOn(f.id, s)]));
}
// what is still needed for a feature, in words
export function featNeed(id, s = Save.data) {
  const f = BY_ID[id], p = progress(s);
  if (!f) return '';
  const parts = [];
  const n = f.need;
  if (n.runs && p.runs < n.runs) { const k = n.runs - p.runs; parts.push(`finish ${k} more run${k > 1 ? 's' : ''}`); }
  if (n.wins && p.wins < n.wins) { const k = n.wins - p.wins; parts.push(p.wins ? `win ${k} more run${k > 1 ? 's' : ''}` : `win a run`); }
  if (n.arenas && p.arenas < n.arenas) { const k = n.arenas - p.arenas; parts.push(`beat ${k} more arena${k > 1 ? 's' : ''}`); }
  const t = parts.join(' and ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// the next feature still locked, for the title screen
export function nextFeature(s = Save.data) {
  return FEATURES.find((f) => !featOn(f.id, s)) || null;
}
// features that changed from locked to unlocked between two flag sets
export function newlyUnlocked(before, s = Save.data) {
  return FEATURES.filter((f) => !before[f.id] && featOn(f.id, s));
}
