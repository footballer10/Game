// Co-op session: the link between two players, from the lobby through any number of runs.
import { Save } from './save.js';
import { localProfile } from './game.js';
import { PeerTransport, LocalTransport, NATIVE_RANDOM } from './net.js';
import { cleanLoadout } from './duel.js';

export const Coop = {
  link: null,      // transport
  role: null,      // 'host' | 'guest'
  code: '',
  me: null,        // { name, ship, prof, ready }
  them: null,
  cfg: { mode: 'main', arena: 'grid', difficulty: 'normal' },
  listeners: new Set(),
  onRunMsg: null,  // set by the running lockstep
  onStart: null,   // (opts) => {}, set by the app
  inLobby: false,

  active() { return !!(this.link && this.link.open !== false && this.them); },
  emit(kind, data) { for (const f of this.listeners) try { f(kind, data); } catch (e) { console.error(e); } },
  pilot() {
    const s = Save.data;
    const ship = (this.me && this.me.ship) || s.lastShip || 'vanguard';
    // the duel loadout travels with the pilot so a Duel can start from the same lobby
    const duel = cleanLoadout(s.duel && s.duel.loadout, (id) => !!(s.ships || {})[id]);
    return { name: (s.name || 'PILOT').slice(0, 12), ship, prof: localProfile(ship), duel, ready: !!(this.me && this.me.ready) };
  },
  wire(link) {
    this.link = link;
    link.onmessage = (m) => this.receive(m);
    link.onclose = () => this.lost('Your partner disconnected.');
  },
  // URL ?coop=local:ROOM uses a BroadcastChannel between two tabs (for testing on one computer)
  localRoom() { const p = new URLSearchParams(location.search).get('coop'); return p && p.startsWith('local:') ? p.slice(6) : null; },
  // a pilot whose loadout changed tells the partner
  refreshPilot() { if (!this.me) return; this.me = { ...this.pilot(), ready: false }; this.send({ t: 'pilot', p: this.me }); this.emit('update'); },
  async host(cfg) {
    this.leave(true);
    if (cfg) this.cfg = { ...this.cfg, ...cfg };
    this.role = 'host';
    this.me = this.pilot();
    const room = this.localRoom();
    if (room) {
      const link = new LocalTransport(room, 'host');
      this.wire(link); this.code = room;
      return room;
    }
    const link = new PeerTransport();
    link.onerror = () => {};
    const code = await link.host(() => { this.send({ t: 'hello', p: this.me }); this.emit('update'); });
    this.wire(link);
    this.code = code;
    return code;
  },
  async join(code) {
    this.leave(true);
    this.role = 'guest';
    this.me = this.pilot();
    const room = this.localRoom();
    let link;
    if (room) link = new LocalTransport(room, 'guest');
    else { link = new PeerTransport(); await link.join(code); }
    this.wire(link);
    this.code = room || code.toUpperCase();
    this.send({ t: 'hello', p: this.me });
  },
  send(m) { if (this.link) this.link.send(m); },
  receive(m) {
    if (!m || !m.t) return;
    if (m.t === 'in2' || m.t === 'in' || m.t === 'hash' || m.t === 'ping' || m.t === 'pong') { if (this.onRunMsg) this.onRunMsg(m); return; }
    if (m.t === 'bye') { this.lost('Your partner left.'); return; }
    if (m.t === 'full') { this.lost('That room is already full.'); return; }
    if (m.t === 'hello') {
      const first = !this.them;
      this.them = m.p;
      if (m.reply === undefined) this.send({ t: 'hello', p: this.me, reply: 1 });
      if (this.role === 'host') this.send({ t: 'cfg', cfg: this.cfg });
      this.emit('update');
    } else if (m.t === 'pilot') { this.them = m.p; this.emit('update'); }
    else if (m.t === 'cfg') { this.cfg = m.cfg; if (this.me) this.me.ready = false; this.emit('update'); }
    else if (m.t === 'start' && this.role === 'guest') { if (this.onStart) this.onStart(this.runOpts(m.opts, 1)); }
    else if (m.t === 'lobby') { this.them && (this.them.ready = false); this.emit('back'); }
  },
  setShip(id) {
    this.me = { ...this.pilot(), ship: id, prof: localProfile(id), ready: false };
    this.send({ t: 'pilot', p: this.me }); this.emit('update');
  },
  setReady(v) { this.me.ready = v; this.send({ t: 'pilot', p: this.me }); this.emit('update'); },
  setCfg(cfg) {
    if (this.role !== 'host') return;
    this.cfg = { ...this.cfg, ...cfg };
    this.send({ t: 'cfg', cfg: this.cfg });
    this.emit('update');
  },
  canStart() { return this.role === 'host' && this.active() && this.them.ready; },
  // host only: pick the seed and the roster, tell the guest, and start locally
  start() {
    if (!this.canStart()) return;
    this.me = this.pilot();
    const opts = {
      mode: this.cfg.mode, arena: this.cfg.mode === 'gauntlet' ? 'grid' : this.cfg.arena, difficulty: this.cfg.difficulty,
      seed: (NATIVE_RANDOM() * 2 ** 32) >>> 0,
      players: [this.me, this.them].map((p) => ({ name: p.name, ship: this.cfg.mode === 'duel' && p.duel ? p.duel.ship : p.ship, prof: p.prof, duel: p.duel || null })),
    };
    this.send({ t: 'start', opts });
    if (this.onStart) this.onStart(this.runOpts(opts, 0));
  },
  runOpts(o, local) {
    this.me.ready = false; if (this.them) this.them.ready = false;
    // inputs and profiles travel as JSON, so both machines hold byte-identical copies
    const players = JSON.parse(JSON.stringify(o.players));
    return { mode: o.mode, arena: o.arena, difficulty: o.difficulty, seed: o.seed, ship: players[local].ship, coop: { local, players } };
  },
  backToLobby() { this.send({ t: 'lobby' }); },
  lost(why) {
    const had = !!this.link;
    this.leave(true);
    if (had) this.emit('lost', why);
  },
  leave(silent) {
    if (this.link) { const l = this.link; this.link = null; l.onclose = null; l.onmessage = null; try { l.close(); } catch { /* ignore */ } }
    this.them = null; this.onRunMsg = null;
    if (!silent) this.emit('update');
  },
};
