// Co-op networking: a lockstep simulation shared by two pilots.
// Both machines run the same deterministic simulation. Each tick needs both pilots' inputs;
// inputs are scheduled a few ticks ahead so the link latency is hidden.

export const NATIVE_RANDOM = Math.random;
const TICK = 1 / 60;
export const NOIN_NET = { mx: 0, my: 0, aim: 0, ax: 0, ay: 0, focus: false, dash: false, ult: false };

// mulberry32: small, fast, and identical on every browser
export function seeded(seed) {
  let s = seed >>> 0;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.state = () => s;
  return f;
}

// round numbers so both machines feed the exact same input values to the sim
const q = (v) => Math.round(v * 1000) / 1000 || 0;
function packInput(I) {
  return { mx: q(I.mx), my: q(I.my), aim: I.aim | 0, ax: q(I.ax), ay: q(I.ay), focus: !!I.focus, dash: !!I.dash, ult: !!I.ult };
}

// ---------------- Transports ----------------
// Each transport: send(obj), onmessage = (obj) => {}, onclose = () => {}, close()

// BroadcastChannel: two tabs on the same computer (used for testing)
export class LocalTransport {
  constructor(room, role) {
    this.role = role;
    this.ch = new BroadcastChannel('neon-coop-' + room);
    this.ch.onmessage = (e) => { const m = e.data; if (m && m.from !== this.role && this.onmessage) this.onmessage(m.d); };
    this.onmessage = null; this.onclose = null; this.open = true;
  }
  send(d) { if (this.open) this.ch.postMessage({ from: this.role, d }); }
  close() { if (!this.open) return; this.send({ t: 'bye' }); this.open = false; this.ch.close(); }
}

// PeerJS: WebRTC data channel between two browsers anywhere, brokered by the public PeerJS server
const PEER_PREFIX = 'neon-onslaught-';
// tests can point PeerJS at a local signalling server: window.__peerOpts = { host, port, path }
const peerOpts = () => window.__peerOpts || {};
let peerLib = null;
function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  if (peerLib) return peerLib;
  peerLib = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'js/vendor/peerjs.min.js'; // PeerJS 1.5.4 (MIT), bundled so co-op does not depend on a CDN
    s.onload = () => (window.Peer ? res(window.Peer) : rej(new Error('PeerJS failed to load')));
    s.onerror = () => { peerLib = null; rej(new Error('Could not load the networking library. Check your connection.')); };
    document.head.appendChild(s);
  });
  return peerLib;
}
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function roomCode() { let c = ''; for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(NATIVE_RANDOM() * CODE_CHARS.length)]; return c; }

export class PeerTransport {
  constructor() { this.onmessage = null; this.onclose = null; this.open = false; this.peer = null; this.conn = null; }
  attach(conn) {
    this.conn = conn;
    conn.on('data', (d) => { if (this.onmessage) this.onmessage(typeof d === 'string' ? JSON.parse(d) : d); });
    const closed = () => { if (!this.open) return; this.open = false; if (this.onclose) this.onclose(); };
    conn.on('close', closed);
    conn.on('error', closed);
  }
  // host: wait for one guest. resolves with the room code once the room is listening; onjoin fires later
  async host(onjoin) {
    const Peer = await loadPeer();
    for (let tries = 0; tries < 4; tries++) {
      const code = roomCode();
      try {
        await new Promise((res, rej) => {
          const p = new Peer(PEER_PREFIX + code, peerOpts());
          p.on('open', () => { this.peer = p; res(); });
          p.on('error', (e) => { if (!this.peer) { p.destroy(); rej(e); } else if (!this.open && this.onerror) this.onerror(e); });
        });
        this.code = code;
        this.peer.on('connection', (conn) => {
          if (this.conn) { conn.on('open', () => { conn.send(JSON.stringify({ t: 'full' })); setTimeout(() => conn.close(), 300); }); return; }
          conn.on('open', () => { this.attach(conn); this.open = true; onjoin && onjoin(); });
        });
        return code;
      } catch (e) {
        if (!e || e.type !== 'unavailable-id') throw e;
      }
    }
    throw new Error('Could not create a room. Try again.');
  }
  async join(code) {
    const Peer = await loadPeer();
    await new Promise((res, rej) => {
      const p = new Peer(peerOpts());
      this.peer = p;
      const t = setTimeout(() => rej(new Error('Room not found or not answering.')), 12000);
      p.on('error', (e) => { clearTimeout(t); rej(new Error(e && e.type === 'peer-unavailable' ? 'No room with that code.' : 'Connection failed.')); });
      p.on('open', () => {
        const conn = p.connect(PEER_PREFIX + code.toUpperCase(), { reliable: true, serialization: 'json' });
        conn.on('open', () => { clearTimeout(t); this.attach(conn); this.open = true; res(); });
      });
    });
  }
  send(d) { if (this.open && this.conn) try { this.conn.send(JSON.stringify(d)); } catch { /* link dropped */ } }
  close() {
    if (this.open) { this.send({ t: 'bye' }); }
    this.open = false;
    const p = this.peer;
    setTimeout(() => { try { p && p.destroy(); } catch { /* ignore */ } }, 200);
  }
}

// ---------------- Lockstep ----------------
export class Lockstep {
  constructor(run, link, { delay = 5 } = {}) {
    this.run = run; this.link = link; this.delay = delay;
    this.local = run.local; this.n = run.players.length;
    this.tick = 0;         // next tick to simulate
    this.sent = delay;     // next tick to schedule local input for
    this.acc = 0;
    this.buf = new Map();  // tick -> [packet per pilot]
    this.events = [];      // local events waiting to go out with the next input
    this.latch = { dash: false, ult: false };
    this.rng = seeded(run.seed ^ 0x5bd1e995);
    this.hashes = new Map();
    this.desync = false; this.stallT = 0; this.lost = false;
    for (let k = 0; k < delay; k++) this.buf.set(k, new Array(this.n).fill(null).map(() => ({ in: NOIN_NET, ev: [] })));
    run.net = this;
  }
  send(ev) { this.events.push(ev); }
  // a message from the partner
  receive(m) {
    if (m.t === 'in') {
      const slot = this.buf.get(m.k) || new Array(this.n).fill(null);
      slot[m.p] = { in: m.in, ev: m.ev || [] };
      this.buf.set(m.k, slot);
    } else if (m.t === 'hash') {
      const mine = this.hashes.get(m.k);
      if (mine !== undefined && mine !== m.h) this.desync = true;
      else if (mine === undefined) this.hashes.set('r' + m.k, m.h);
    }
  }
  ready(k) { const s = this.buf.get(k); return !!s && s.every(Boolean); }
  // advance the shared simulation by as many fixed ticks as real time allows
  frame(dt, sample) {
    const I = sample();
    this.latch.dash = this.latch.dash || I.dash;
    this.latch.ult = this.latch.ult || I.ult;
    this.acc = Math.min(0.25, this.acc + dt);
    let steps = 0;
    // run a little faster when the partner's inputs are already waiting, to keep the two machines level
    const ahead = this.ready(this.tick + 2) ? 8 : 6;
    while (this.acc >= TICK && steps < ahead) {
      while (this.sent <= this.tick + this.delay) {
        const pk = packInput({ ...I, dash: this.latch.dash, ult: this.latch.ult });
        this.latch.dash = false; this.latch.ult = false;
        const msg = { t: 'in', k: this.sent, p: this.local, in: pk, ev: this.events.splice(0) };
        this.link.send(msg);
        this.receive(JSON.parse(JSON.stringify(msg)));
        this.sent++;
      }
      if (!this.ready(this.tick)) break;
      this.step(this.buf.get(this.tick));
      this.buf.delete(this.tick);
      this.tick++;
      this.acc -= TICK;
      steps++;
    }
    this.stallT = steps ? 0 : this.stallT + dt;
  }
  step(slot) {
    const run = this.run, nat = Math.random;
    Math.random = this.rng;
    try {
      for (let p = 0; p < this.n; p++) for (const ev of slot[p].ev) run.applyEvent(p, ev);
      for (let p = 0; p < this.n; p++) run.players[p].input = slot[p].in;
      run.update(TICK);
    } finally { Math.random = nat; }
    if (this.tick % 60 === 0) {
      const h = run.stateHash() + ':' + this.rng.state();
      const theirs = this.hashes.get('r' + this.tick);
      if (theirs !== undefined && theirs !== h) this.desync = true;
      this.hashes.set(this.tick, h);
      this.hashes.delete('r' + this.tick);
      this.link.send({ t: 'hash', k: this.tick, h });
      if (this.hashes.size > 40) for (const k of [...this.hashes.keys()].slice(0, 20)) this.hashes.delete(k);
    }
  }
}
