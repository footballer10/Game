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
  return `main_${arena}_${diff}`;
}

export const Leaderboard = {
  get online() { return !!base; },
  async submit(board, entry) {
    const clean = {
      name: String(entry.name || 'PILOT').slice(0, 16),
      score: Math.max(0, Math.min(5000000, Math.round(entry.score))),
      ship: String(entry.ship || ''),
      time: Math.round((entry.time || 0) * 100) / 100,
      kills: entry.kills | 0,
      level: entry.level | 0,
      won: !!entry.won,
    };
    // local copy
    const local = loadLocal();
    const arr = local[board] || (local[board] = []);
    arr.push({ ...clean, ts: Date.now(), mine: true });
    arr.sort((a, b) => b.score - a.score);
    local[board] = arr.slice(0, 50);
    saveLocal(local);
    if (!base) return { ok: true, online: false };
    try {
      const res = await timedFetch(`${base}/scores/${encodeURIComponent(board)}.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...clean, ts: { '.sv': 'timestamp' } }),
      });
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
      const url = `${base}/scores/${encodeURIComponent(board)}.json?orderBy=${encodeURIComponent('"score"')}&limitToLast=${limit}`;
      const res = await timedFetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = (await res.json()) || {};
      const entries = Object.entries(j).map(([id, v]) => ({ id, ...v })).filter((v) => typeof v.score === 'number');
      entries.sort((a, b) => b.score - a.score);
      return { online: true, entries };
    } catch (e) {
      return { online: false, entries: local, error: String(e.message || e) };
    }
  },
};
