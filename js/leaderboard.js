// Online leaderboard via Firebase Realtime Database REST API, with a local fallback.
import { FIREBASE_DB_URL } from './config.js';

const LOCAL_KEY = 'neon-onslaught-local-lb';
const base = (FIREBASE_DB_URL || '').replace(/\/+$/, '');

function loadLocal() { try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || {}; } catch { return {}; } }
function saveLocal(d) { try { localStorage.setItem(LOCAL_KEY, JSON.stringify(d)); } catch { /* ignore */ } }

async function timedFetch(url, opts = {}, ms = 7000) {
  const ctl = new AbortController();
  const id = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); } finally { clearTimeout(id); }
}

export function boardKey(mode, arena, diff, date) {
  if (mode === 'daily') return `daily_${date}`;
  if (mode === 'endless') return `endless_${diff}`;
  if (mode === 'bossrush') return `bossrush_${diff}`;
  if (mode === 'gauntlet') return `gauntlet_${diff}`;
  return `main_${arena}_${diff}`;
}

// One row per player: their highest score (newest wins a tie). Entries from before
// pilot ids existed are grouped by name instead.
// The database rules used to reject scores over 10 billion. A bigger score is posted in full; if the
// database still has the old rule, it goes up as 10 billion with the real value alongside in `big`,
// and the board reads `big` back, so giant Endless scores rank correctly either way.
const OLD_CAP = 10000000000, MAX_SCORE = 1e18;
const realScore = (v) => (typeof v.big === 'number' && v.big > v.score ? v.big : v.score);
function dedupe(sorted) {
  const seen = new Set();
  return sorted.filter((e) => { const k = e.pid ? 'p:' + e.pid : 'n:' + String(e.name).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

export const Leaderboard = {
  get online() { return !!base; },
  async submit(board, entry) {
    const clean = {
      name: String(entry.name || 'PILOT').slice(0, 16),
      score: Math.max(0, Math.min(MAX_SCORE, Math.round(+entry.score || 0))),
      ship: String(entry.ship || ''),
      time: Math.round((entry.time || 0) * 100) / 100,
      kills: entry.kills | 0,
      level: entry.level | 0,
      won: !!entry.won,
      pid: String(entry.pid || '').slice(0, 16),
    };
    // Heat boards carry the Heat (and, on the ladder, how many arenas are at max Heat)
    if (typeof entry.heat === 'number') clean.heat = Math.max(0, Math.min(999, entry.heat | 0));
    if (typeof entry.maps === 'number') clean.maps = Math.max(0, Math.min(99, entry.maps | 0));
    // local copy
    const local = loadLocal();
    const arr = local[board] || (local[board] = []);
    // only keep this player's best on the local board
    const old = arr.findIndex((e) => e.mine);
    if (old >= 0 && arr[old].score > clean.score) return { ok: true, online: !!base, skipped: true };
    if (old >= 0) arr.splice(old, 1);
    arr.push({ ...clean, ts: Date.now(), mine: true });
    arr.sort((a, b) => b.score - a.score);
    local[board] = arr.slice(0, 50);
    saveLocal(local);
    if (!base) return { ok: true, online: false };
    try {
      const post = (body) => timedFetch(`${base}/scores/${encodeURIComponent(board)}.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, ts: { '.sv': 'timestamp' } }),
      });
      let res = await post(clean);
      if (!res.ok && clean.score > OLD_CAP && (res.status === 401 || res.status === 403)) res = await post({ ...clean, score: OLD_CAP, big: clean.score });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      return { ok: true, online: true, id: j.name };
    } catch (e) {
      return { ok: false, online: true, error: String(e.message || e) };
    }
  },
  async fetch(board, limit = 50) {
    const local = (loadLocal()[board] || []).slice(0, limit);
    if (!base) return { online: false, entries: local };
    try {
      const url = `${base}/scores/${encodeURIComponent(board)}.json?orderBy=${encodeURIComponent('"score"')}&limitToLast=${limit * 3}`;
      const res = await timedFetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = (await res.json()) || {};
      const entries = Object.entries(j).map(([id, v]) => ({ id, ...v })).filter((v) => typeof v.score === 'number').map((v) => ({ ...v, score: realScore(v) }));
      entries.sort((a, b) => b.score - a.score || (b.ts || 0) - (a.ts || 0));
      return { online: true, entries: dedupe(entries).slice(0, limit) };
    } catch (e) {
      return { online: false, entries: local, error: String(e.message || e) };
    }
  },
};
