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
    // testing aid: ?lag=ONEWAY_MS,JITTER_MS,LOSS fakes an internet link between the two tabs
    const lag = (new URLSearchParams(location.search).get('lag') || '').split(',').map(Number);
    this.lag = lag[0] || 0; this.jit = lag[1] || 0; this.loss = lag[2] || 0; this.lastAt = 0;
    this.ch.onmessage = (e) => { const m = e.data; if (m && m.from !== this.role && this.onmessage) this.onmessage(m.d); };
    this.onmessage = null; this.onclose = null; this.open = true;
  }
  post(d, fast) {
    if (!this.open) return;
    if (!this.lag && !this.jit) { this.ch.postMessage({ from: this.role, d }); return; }
    if (fast && NATIVE_RANDOM() < this.loss) return;
    let at = performance.now() + this.lag + NATIVE_RANDOM() * this.jit;
    if (!fast) at = this.lastAt = Math.max(at, this.lastAt); // the ordered channel never overtakes itself
    setTimeout(() => this.open && this.ch.postMessage({ from: this.role, d }), at - performance.now());
  }
  send(d) { this.post(d, false); }
  sendFast(d) { this.post(d, true); }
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
  constructor() { this.onmessage = null; this.onclose = null; this.open = false; this.peer = null; this.conn = null; this.fast = null; }
  // the game's per-tick inputs ride a second, unordered channel: a lost packet there never holds up
  // the ones behind it, and every packet repeats the inputs not yet confirmed, so nothing waits on a resend
  attachFast(conn) {
    conn.on('open', () => { this.fast = conn; });
    conn.on('data', (d) => { if (this.onmessage) try { this.onmessage(typeof d === 'string' ? JSON.parse(d) : d); } catch { /* bad packet */ } });
    const gone = () => { if (this.fast === conn) this.fast = null; };
    conn.on('close', gone); conn.on('error', gone);
  }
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
          if (conn.metadata && conn.metadata.fast) { if (!this.conn || conn.peer === this.conn.peer) this.attachFast(conn); return; }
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
        conn.on('open', () => {
          clearTimeout(t); this.attach(conn); this.open = true; res();
          try { this.attachFast(p.connect(PEER_PREFIX + code.toUpperCase(), { reliable: false, serialization: 'raw', metadata: { fast: 1 } })); } catch { /* falls back to the main channel */ }
        });
      });
    });
  }
  send(d) { if (this.open && this.conn) try { this.conn.send(JSON.stringify(d)); } catch { /* link dropped */ } }
  sendFast(d) {
    if (this.fast && this.fast.open) { try { this.fast.send(JSON.stringify(d)); return; } catch { /* fall through */ } }
    this.send(d);
  }
  close() {
    if (this.open) { this.send({ t: 'bye' }); }
    this.open = false;
    const p = this.peer;
    setTimeout(() => { try { p && p.destroy(); } catch { /* ignore */ } }, 200);
  }
}

// ---------------- Lockstep ----------------
// Inputs are scheduled `delay` ticks ahead. The delay follows the measured ping, so a close
// opponent plays with almost no input lag and a far one plays without stalls. Each side may change
// its own delay at any time: its inputs always cover every tick in order, so raising the delay just
// schedules extra ticks and lowering it waits for the clock to catch up.
const START_DELAY = 4, MIN_DELAY = 2, MAX_DELAY = 16, MAX_RESEND = 48;
const packIn = (p) => [p.in.mx, p.in.my, p.in.aim, p.in.ax, p.in.ay, (p.in.focus ? 1 : 0) | (p.in.dash ? 2 : 0) | (p.in.ult ? 4 : 0), p.ev.length ? p.ev : 0];
const unpackIn = (a) => ({ in: { mx: a[0], my: a[1], aim: a[2], ax: a[3], ay: a[4], focus: !!(a[5] & 1), dash: !!(a[5] & 2), ult: !!(a[5] & 4) }, ev: a[6] || [] });
export class Lockstep {
  constructor(run, link, { delay = START_DELAY } = {}) {
    this.run = run; this.link = link; this.delay = delay;
    this.local = run.local; this.n = run.players.length;
    this.tick = 0;         // next tick to simulate
    this.sent = delay;     // next tick to schedule local input for
    this.acc = 0;
    this.buf = new Map();  // tick -> [packet per pilot]
    this.mine = new Map(); // my scheduled inputs the partner has not confirmed yet
    this.acked = delay - 1;  // the partner holds all my inputs up to here
    this.have = delay - 1;   // I hold all the partner's inputs up to here
    this.events = [];      // local events waiting to go out with the next input
    this.latch = { dash: false, ult: false };
    this.rng = seeded(run.seed ^ 0x5bd1e995);
    this.hashes = new Map();
    this.desync = false; this.stallT = 0; this.lost = false;
    this.rtt = 0; this.jit = 0; this.pingT = 0; this.lowT = 0;
    this.lead = 0; this.theirLead = 0; // ticks of the partner's input each side holds in reserve
    this.lastIn = null;
    for (let k = 0; k < delay; k++) this.buf.set(k, new Array(this.n).fill(null).map(() => ({ in: NOIN_NET, ev: [] })));
    run.net = this;
  }
  send(ev) { this.events.push(ev); }
  partnerHas(k) { if (k < this.tick) return true; const s = this.buf.get(k); return !!(s && s[1 - this.local]); }
  // a message from the partner
  receive(m) {
    if (m.t === 'in2') {
      const p = m.p;
      for (let i = 0; i < m.i.length; i++) {
        const k = m.k + i;
        if (k < this.tick) continue;
        const slot = this.buf.get(k) || new Array(this.n).fill(null);
        if (!slot[p]) { slot[p] = unpackIn(m.i[i]); this.buf.set(k, slot); }
      }
      while (this.partnerHas(this.have + 1)) this.have++;
      if (m.a > this.acked) { for (let k = this.acked + 1; k <= m.a; k++) this.mine.delete(k); this.acked = m.a; }
      if (m.l !== undefined) this.theirLead = this.theirLead * 0.8 + m.l * 0.2;
    } else if (m.t === 'in') { // older builds
      const slot = this.buf.get(m.k) || new Array(this.n).fill(null);
      slot[m.p] = { in: m.in, ev: m.ev || [] };
      this.buf.set(m.k, slot);
      while (this.partnerHas(this.have + 1)) this.have++;
    } else if (m.t === 'ping') {
      this.link.sendFast ? this.link.sendFast({ t: 'pong', s: m.s }) : this.link.send({ t: 'pong', s: m.s });
    } else if (m.t === 'pong') {
      const r = performance.now() - m.s;
      if (r >= 0 && r < 5000) {
        // median of the recent pings, with the spread above it as the jitter allowance
        const w = this.pingS || (this.pingS = []);
        w.push(r); if (w.length > 12) w.shift();
        const o = [...w].sort((x, y) => x - y);
        this.rtt = o[o.length >> 1];
        this.jit = Math.max(4, o[Math.min(o.length - 1, Math.floor(o.length * 0.85))] - this.rtt);
      }
    } else if (m.t === 'hash') {
      const mine = this.hashes.get(m.k);
      if (mine !== undefined && mine !== m.h) this.desync = true;
      else if (mine === undefined) this.hashes.set('r' + m.k, m.h);
    }
  }
  sendFast(m) { if (this.link.sendFast) this.link.sendFast(m); else this.link.send(m); }
  ready(k) { const s = this.buf.get(k); return !!s && s.every(Boolean); }
  // choose the input delay from the measured ping: enough to cover the trip plus the jitter, no more
  tuneDelay(dt) {
    this.pingT -= dt;
    // ping often while the link is being measured, then twice a second
    if (this.pingT <= 0) { this.pingT = (this.pingS || []).length < 6 ? 0.15 : 0.5; this.sendFast({ t: 'ping', s: performance.now() }); }
    if (!this.pingS || this.pingS.length < 3) return;
    const want = Math.max(MIN_DELAY, Math.min(MAX_DELAY, Math.ceil((this.rtt / 2 + this.jit + 4) / (TICK * 1000)) + 1));
    // waiting on the partner means the delay is too short: raise it straight away
    if (this.stallT > 0.05 && this.delay < MAX_DELAY) { this.delay++; this.stallT = 0; this.lowT = 0; return; }
    if (want > this.delay) { this.delay = want; this.lowT = 0; }
    else if (want < this.delay) { this.lowT += dt; if (this.lowT > 0.75) { this.delay--; this.lowT = 0; } }
    else this.lowT = 0;
  }
  // advance the shared simulation by as many fixed ticks as real time allows
  frame(dt, sample) {
    const I = sample();
    this.lastIn = I;
    this.latch.dash = this.latch.dash || I.dash;
    this.latch.ult = this.latch.ult || I.ult;
    this.tuneDelay(dt);
    // keep the two clocks level: the side holding less of its partner's input runs a touch slower
    this.lead = this.lead * 0.9 + (this.have - this.tick) * 0.1;
    const skew = Math.max(-0.05, Math.min(0.05, (this.lead - this.theirLead) * 0.012));
    this.acc = Math.min(0.25, this.acc + dt * (1 + skew));
    let steps = 0;
    // catch up gently after a hiccup instead of fast-forwarding in one burst
    const cap = Math.max(2, Math.ceil(dt / TICK) + 1);
    const schedule = () => {
      while (this.sent <= this.tick + this.delay) {
        const pk = { in: packInput({ ...I, dash: this.latch.dash, ult: this.latch.ult }), ev: this.events.splice(0) };
        this.latch.dash = false; this.latch.ult = false;
        const slot = this.buf.get(this.sent) || new Array(this.n).fill(null);
        slot[this.local] = JSON.parse(JSON.stringify(pk));
        this.buf.set(this.sent, slot);
        this.mine.set(this.sent, packIn(pk));
        this.sent++;
      }
    };
    schedule();
    while (this.acc >= TICK && steps < cap) {
      if (!this.ready(this.tick)) break;
      this.step(this.buf.get(this.tick));
      this.buf.delete(this.tick);
      this.tick++;
      this.acc -= TICK;
      steps++;
      schedule();
    }
    // one packet a frame: every input the partner has not confirmed, plus what I hold of theirs
    const from = this.acked + 1, to = Math.min(this.sent - 1, from + MAX_RESEND - 1);
    const ins = [];
    for (let k = from; k <= to; k++) ins.push(this.mine.get(k));
    this.sendFast({ t: 'in2', p: this.local, k: from, i: ins, a: this.have, l: Math.round(this.lead * 10) / 10 });
    this.stallT = steps ? 0 : this.stallT + dt;
  }
  // how far the local ship will move under the inputs already sent but not yet simulated,
  // so it can be drawn where the player expects it instead of a few frames behind
  predict(P) {
    if (!P || P.down || !P.st) return null;
    let x = P.x, y = P.y, vx = P.vx, vy = P.vy;
    const sp = P.st.speed * (P.focus ? 0.62 : 1) * (P.slowT > 0 ? 0.55 : 1) * (P.chill > 0 ? 0.7 : 1);
    const run = this.run, r = P.r || 12;
    for (let k = this.tick; k < this.sent; k++) {
      const s = this.buf.get(k), q = s && s[this.local];
      if (!q) break;
      const f = Math.min(1, TICK * 14);
      vx += ((q.in.mx || 0) * sp - vx) * f; vy += ((q.in.my || 0) * sp - vy) * f;
      x = Math.max(r, Math.min(run.W - r, x + vx * TICK)); y = Math.max(r, Math.min(run.H - r, y + vy * TICK));
    }
    // and blend in this frame's stick so the ship answers the moment a key goes down
    return { x, y };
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
      this.sendFast({ t: 'hash', k: this.tick, h });
      if (this.hashes.size > 40) for (const k of [...this.hashes.keys()].slice(0, 20)) this.hashes.delete(k);
    }
  }
}
