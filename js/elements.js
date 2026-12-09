// Elements: every weapon belongs to one. Holding two or more weapons of the same element
// strengthens the two passives tied to that element (a fusion counts for both of its parents' elements).
import { FUSIONS } from './fusions.js';

export const ELEMENTS = {
  energy: { name: 'ENERGY', color: '#00f0ff', passives: ['lens', 'overclock'] },
  kinetic: { name: 'KINETIC', color: '#ffe23d', passives: ['velocity', 'plating'] },
  blast: { name: 'BLAST', color: '#ff7a2a', passives: ['amp', 'power'] },
  flux: { name: 'FLUX', color: '#b44bff', passives: ['capacitor', 'nanobots'] },
};
export const ELEMENT_IDS = Object.keys(ELEMENTS);
export const WEAPON_ELEM = {
  pulse: 'energy', railgun: 'energy', prism: 'energy',
  scatter: 'kinetic', orbit: 'kinetic', drones: 'kinetic',
  flame: 'blast', missiles: 'blast', mines: 'blast',
  arc: 'flux', shockwave: 'flux', gravity: 'flux',
};
// linked passives are 40% stronger with two weapons of the element, 75% with three or more
export const synMul = (n) => (n >= 3 ? 1.75 : n >= 2 ? 1.4 : 1);
// the elements one held weapon counts toward
export function weaponElements(w) {
  const ids = [w.id];
  if (w.fusion && FUSIONS[w.fusion]) ids.push(FUSIONS[w.fusion].a, FUSIONS[w.fusion].b);
  if (w.absorbed) ids.push(w.absorbed);
  return [...new Set(ids.map((id) => WEAPON_ELEM[id]).filter(Boolean))];
}
export function elementCounts(weapons) {
  const c = {};
  for (const w of weapons) for (const e of weaponElements(w)) c[e] = (c[e] || 0) + 1;
  return c;
}
export const passiveElement = (pid) => ELEMENT_IDS.find((e) => ELEMENTS[e].passives.includes(pid)) || null;
// how much stronger a passive currently is from synergy
export function passiveSyn(weapons, pid) {
  const e = passiveElement(pid);
  return e ? synMul(elementCounts(weapons)[e] || 0) : 1;
}
