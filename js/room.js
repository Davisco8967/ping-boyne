// Serpentara Smash — la Stanza: da 2 a 8 amici con lo stesso codice.
//
// Tutti sono collegati allo stesso canale. Ognuno manda ogni secondo o due un
// "ci sono" con nome, racchetta, risultato appena fatto e punteggio della gara
// in corso. Uno solo (chi guida, "boss") tiene lo stato e lo rimanda a tutti,
// intero e numerato: un messaggio perso non conta, arriva quello dopo. Se chi
// guida sparisce, dopo pochi secondi guida il primo della lista ancora
// presente, che lo stato ce l'ha già. Le partite dentro la stanza usano il
// collegamento diretto di net.js, con un codice loro.

import { roomBus, newCode } from './net.js';
import * as Party from './party.js';

const ID = /^[a-z0-9-]{4,24}$/, CODE = /^[A-Z0-9]{5}$/;
const AWAY = 9000, FORFEIT = 14000, GONE = 25000;      // assenza: puntini, sconfitta a tavolino, fuori
const str = (v, n) => String(v === undefined || v === null ? '' : v).slice(0, n);
const int = (v, a, b) => Math.max(a, Math.min(b, Math.floor(Number.isFinite(+v) ? +v : a)));

// il canale è pubblico: da fuori si accettano solo dati con la forma giusta
function person(p) {
  p = p && typeof p === 'object' ? p : {};
  return { name: str(p.name, 14) || 'Giocatore', skin: str(p.skin, 24), aura: str(p.aura, 24), form: int(p.form, 1, 3), lv: int(p.lv, 1, 99), title: str(p.title, 24),
    zona: p.zona === 'S1' || p.zona === 'S2' ? p.zona : '', base: /^[a-z]+\/\d+$/.test(p.base) ? p.base : '', law: str(p.law, 12), dec: str(p.dec, 500).replace(/[^a-z,]/g, '') };
}
const okMatch = (m) => m === null || (m && typeof m === 'object' && Number.isInteger(m.n) && (m.race ? Number.isInteger(m.i) && m.i >= 0 && m.i < 9 : ID.test(m.a) && ID.test(m.b) && CODE.test(m.code) && m.court && typeof m.court === 'object'));
function okState(s) {
  if (!s || typeof s !== 'object' || !Number.isInteger(s.n) || !ID.test(s.boss) || !['lobby', 'wait', 'play', 'end'].includes(s.phase)) return false;
  if (!Array.isArray(s.order) || s.order.length > Party.MAX || !s.order.every((x) => ID.test(x)) || !Object.hasOwn(Party.MODES, s.mode) || !s.opt || typeof s.opt !== 'object') return false;
  return s.g === null || (typeof s.g === 'object' && Object.hasOwn(Party.MODES, s.g.mode) && okMatch(s.g.m) && s.g.wins && typeof s.g.wins === 'object');
}

export class Room {
  // me: funzione che dà i dati di chi gioca. bus: si può sostituire nelle prove.
  constructor({ code = '', id, me, on = {}, bus = roomBus, now = () => performance.now(), rnd = Math.random, timers = true }) {
    this.create = !code; this.code = code || newCode();
    this.id = id; this.me = me; this.on = on; this.now = now; this.rnd = rnd;
    this.x = Math.floor(rnd() * 1e9).toString(36); this.i = 0;
    this.people = new Map(); this.S = null; this.closed = false; this.t0 = now(); this.failed = '';
    this.res = null; this.live = null;                 // il mio risultato e il mio punteggio di gara
    this.lastHere = -1e9; this.lastSt = -1e9; this.endsAt = 0; this.hot = false;
    if (this.create) this.S = { n: 1, boss: id, phase: 'lobby', mode: 'duel', opt: { court: 'caso', arcade: false, win: 0 }, order: [id], g: null, left: 0 };
    this.bus = bus(this.code, (m) => { try { this.recv(m); } catch (e) { console.error(e); } }, () => { this.hot = true; }, () => this.fail('Non riesco a raggiungere i server di gioco. Controlla la connessione.'));
    if (timers) this.timer = setInterval(() => this.tick(), 250);
  }

  get boss() { return !!this.S && this.S.boss === this.id; }
  get inRoom() { return !!this.S && this.S.order.includes(this.id); }
  get match() { return this.S && this.S.g ? this.S.g.m : null; }
  get left() { return Math.max(0, Math.ceil((this.endsAt - this.now()) / 1000)); }
  who(id) { return id === this.id ? person(this.me()) : (this.people.get(id) || { p: person(null) }).p; }
  away(id) { if (id === this.id) return false; const q = this.people.get(id); return !q || this.now() - q.seen > AWAY; }
  silent(id) { if (id === this.id) return 0; const q = this.people.get(id); return this.now() - (q ? q.seen : Math.max(this.t0, this.bossSince || 0)); }
  fail(t) { if (this.S || this.closed || this.failed) return; this.failed = t; if (this.on.fail) this.on.fail(t); }

  send(o) { this.bus.send({ ...o, f: this.id, x: this.x, i: ++this.i }); }
  here() { this.lastHere = this.now(); this.hot = false; this.send({ k: 'here', p: this.me(), s: this.S ? this.S.n : 0, r: this.res, l: this.live }); }
  push(change = false) { if (change) { this.S.n++; this.changed(); } this.lastSt = this.now(); this.S.left = Math.max(0, this.endsAt - this.now()); this.send({ k: 'st', st: this.S }); }
  changed() { if (this.on.change) this.on.change(this.S); }

  recv(m) {
    if (this.closed || !m || !ID.test(m.f) || !Number.isInteger(m.i)) return;
    if (m.f === this.id) { if (m.x !== this.x && m.k === 'here' && this.on.twin) this.on.twin(); return; }
    let q = this.people.get(m.f);
    if (!q) { if (this.people.size > 40) return; q = { x: '', i: 0, seen: -1e9, p: person(null), res: null, live: null }; this.people.set(m.f, q); }
    if (q.x !== m.x) { q.x = str(m.x, 12); q.i = 0; }
    if (m.i <= q.i) return; q.i = m.i;                 // copia già arrivata da un altro server
    if (m.k === 'bye') { this.people.delete(m.f); if (this.boss) this.remove(m.f); else if (this.S && this.S.boss === m.f) this.takeOver(m.f); this.changed(); return; }
    const isNew = q.seen < 0, before = JSON.stringify(q.p) + this.away(m.f); q.seen = this.now();
    if (m.k === 'here') {
      q.p = person(m.p);
      q.res = m.r && Number.isInteger(m.r.n) && ID.test(m.r.w) && Array.isArray(m.r.s) ? { n: m.r.n, w: m.r.w, s: [int(m.r.s[0], 0, 99), int(m.r.s[1], 0, 99)] } : null;
      q.live = m.l && Number.isInteger(m.l.n) ? { n: m.l.n, v: int(m.l.v, 0, 1e6), done: !!m.l.done } : null;
      if (isNew) this.hot = true;                       // chi arriva vede subito tutti
      if (this.boss) { if (!this.S.order.includes(m.f) && this.S.order.length < Party.MAX) this.add(m.f); else if ((m.s | 0) < this.S.n && this.now() - this.lastSt > 400) this.push(); }
      if (isNew || before !== JSON.stringify(q.p) + this.away(m.f)) this.changed(); else if (this.on.live && this.match && this.match.race) this.on.live();
    } else if (m.k === 'st' && okState(m.st)) this.adopt(m.st);
    else if (m.k === 'emo' && this.on.emo) this.on.emo(m.f, int(m.e, 0, 9));
  }

  adopt(s) {
    const c = this.S;
    if (c) {
      if (s.n < c.n || (s.n === c.n && s.boss >= c.boss && s.boss !== c.boss)) { if (this.boss && this.now() - this.lastSt > 400) this.push(); return; }
      if (s.n === c.n && s.boss === c.boss) { this.endsAt = this.now() + int(s.left, 0, 60000); return; }
    }
    this.S = s; this.endsAt = this.now() + int(s.left, 0, 60000);
    const m = this.match; if (this.res && (!m || m.n !== this.res.n)) this.res = null; if (this.live && (!m || m.n !== this.live.n)) this.live = null;
    this.changed();
  }

  // ------------------------------------------------------ chi guida
  add(id) { this.S.order.push(id); if (this.S.g && !this.S.g.end) Party.enter(this.S.g, id, this.who(id)); this.push(true); }
  remove(id) {
    const S = this.S; if (!S.order.includes(id)) return;
    S.order = S.order.filter((x) => x !== id);
    if (S.g && !S.g.end) { const n = S.g.m && S.g.m.n; Party.drop(S.g, id, this.rnd); if (S.g.end) this.finish(); else if (S.g.m && S.g.m.n !== n) this.wait(6); }
    this.push(true);
  }
  takeOver(gone) {
    const S = this.S, l = S.order.filter((id) => id !== gone && (id === this.id || !this.away(id)));
    if (l[0] !== this.id) return;
    S.boss = this.id; S.n += 3; this.bossSince = this.now(); this.endsAt = Math.max(this.endsAt, this.now() + 1500);
    if (gone && !this.people.has(gone)) this.remove(gone);
    this.push(true);
  }
  wait(sec) { this.S.phase = 'wait'; this.endsAt = this.now() + sec * 1000; }
  finish() { this.S.phase = 'end'; this.endsAt = 0; }

  setup(mode, opt) { if (!this.boss || !Object.hasOwn(Party.MODES, mode)) return; this.S.mode = mode; Object.assign(this.S.opt, opt || {}); this.push(true); }
  start() {
    const S = this.S; if (!this.boss) return false;
    const ids = S.order.filter((id) => !this.away(id)); if (ids.length < Party.MODES[S.mode].min) return false;
    const info = {}; for (const id of ids) info[id] = this.who(id);
    // chi guida ospita: con "il mio tetto" si gioca a casa sua
    const o = { ...S.opt }; if (o.court === 'tetto') for (const id of ids) { const h = this.who(this.id); info[id] = { ...info[id], base: h.base, law: h.law, dec: h.dec, own: h.name }; }
    const n0 = S.g ? S.g.n : 0; S.g = Party.begin(S.mode, ids, o, info, this.rnd); S.g.n += n0; if (S.g.m) S.g.m.n += n0;
    this.res = this.live = null; this.wait(5); this.push(true); return true;
  }
  toLobby() { if (!this.boss) return; this.S.g = null; this.S.phase = 'lobby'; this.endsAt = 0; this.push(true); }
  skip() { if (!this.boss || !this.match) return; Party.skip(this.S.g, this.rnd); if (this.S.g.end) this.finish(); else this.wait(4); this.push(true); }
  kick(id) { if (this.boss && id !== this.id) this.remove(id); }

  // risultato della mia partita / mio punteggio nella gara
  report(n, w, s) { this.res = { n, w, s }; this.here(); this.judge(); }
  progress(n, v, done) { const d = this.live && this.live.done; this.live = { n, v, done }; if (done && !d) this.here(); }

  // chi guida controlla se la partita in corso è finita
  judge() {
    const S = this.S, m = this.match; if (!this.boss || S.phase !== 'play' || !m) return;
    const all = S.order.map((id) => (id === this.id ? { id, res: this.res, live: this.live } : { id, ...(this.people.get(id) || {}) }));
    if (m.race) {
      const on = all.filter((q) => S.g.pts[q.id] !== undefined && this.silent(q.id) < FORFEIT);
      const done = on.length && on.every((q) => q.live && q.live.n === m.n && q.live.done);
      if (!done && this.now() - this.playAt < 125000) return;
      const sc = {}; for (const q of all) if (S.g.pts[q.id] !== undefined && q.live && q.live.n === m.n) sc[q.id] = q.live.v;
      Party.raceResult(S.g, sc, this.rnd);
    } else {
      const r = all.find((q) => (q.id === m.a || q.id === m.b) && q.res && q.res.n === m.n && (q.res.w === m.a || q.res.w === m.b));
      const ab = [m.a, m.b].map((id) => this.silent(id) > FORFEIT);
      if (r) Party.result(S.g, r.res.w, r.res.s, this.rnd);
      else if (ab[0] !== ab[1]) Party.result(S.g, ab[0] ? m.b : m.a, [0, 0], this.rnd, true);
      else return;
    }
    if (S.g.end) this.finish(); else this.wait(8);
    this.push(true);
  }

  tick() {
    if (this.closed) return;
    const t = this.now(), S = this.S, race = this.match && this.match.race && S.phase === 'play';
    if (this.hot || t - this.lastHere > (race ? 1000 : 2000)) { if (t - this.lastHere > 300) this.here(); }
    if (!S) { if (t - this.t0 > 14000) this.fail('Stanza non trovata. Controlla il codice, e che qualcuno sia già dentro.'); return; }
    if (this.boss) {
      for (const id of S.order) if (this.silent(id) > GONE) { this.remove(id); break; }
      if (S.phase === 'wait' && t >= this.endsAt) { S.phase = 'play'; this.playAt = t; this.push(true); }
      if (!this.playAt) this.playAt = t;
      this.judge();
      if (t - this.lastSt > 2000) this.push();
    } else if (this.silent(S.boss) > AWAY) this.takeOver(S.boss);
    if (Math.floor(t / 1000) !== this.sec) { this.sec = Math.floor(t / 1000); if (this.on.second) this.on.second(); }
  }

  emo(e) { this.send({ k: 'emo', e }); }
  close(silent = false) { if (this.closed) return; if (!silent) { this.send({ k: 'bye' }); } this.closed = true; clearInterval(this.timer); setTimeout(() => this.bus.close(), 200); }
}
