// Serpentara Smash — online con il server del gioco (server/).
//
// Stesse funzioni di net.js, che resta per quando il server non c'è: main.js
// sceglie una volta sola quale usare. Qui:
//   Sock       collegamento che si riapre da solo
//   hub        sempre aperto quando c'è un account: inviti, amici, elenco
//              partite, partita rapida
//   TableLink  una partita: i colpi passano dall'arbitro, le racchette vanno
//              dirette tra amici oppure dal server
//   RemoteRoom la stanza di amici, guidata dal server

import { setCreator } from './names.js';
import { SERVER } from './server.js';
import { Link } from './net.js';
import * as Acc from './account.js';
import * as Party from './party.js';

const { PROTO } = Acc;
const WS = SERVER.replace(/^http/, 'ws');
// chiusure decise dal server: riprovare non serve
const FINAL = { 4001: 'altrove', 4003: 'scollegato', 4004: 'finita', 4005: 'sospeso', 4006: 'allontanato', 4009: 'pieno', 4010: 'versione' };
export const SAY = { altrove: 'L\'hai aperta su un altro dispositivo o in un\'altra scheda.', scollegato: 'Questo dispositivo non è più collegato all\'account.', finita: 'Non c\'è più: la partita o la stanza è finita.', sospeso: 'Questo account è sospeso.', allontanato: 'Chi guida la stanza ti ha fatto uscire.', pieno: 'Non c\'è più posto.', versione: 'C\'è una versione nuova del gioco: ricarica la pagina.' };

// aspetto della racchetta e preferenze, da main.js
export const cfg = { look: () => ({}) };

const socks = new Set();
window.addEventListener('online', () => socks.forEach((s) => s.now()));
document.addEventListener('visibilitychange', () => { if (!document.hidden) socks.forEach((s) => s.poke()); });
class Sock {
  // path e secret sono funzioni: possono cambiare tra un tentativo e l'altro
  constructor(path, secret, on, maxWait = 12000, beat = 6000) { this.every = beat; this.path = path; this.secret = secret; this.on = on; this.max = maxWait; this.tries = 0; this.closed = false; this.up = false; socks.add(this); this.go(); }
  go() {
    clearTimeout(this.timer); this.timer = 0; if (this.closed) return;
    let w; try { w = this.ws = new WebSocket(WS + this.path(), ['ss1', this.secret()]); } catch (e) { this.again(); return; }
    const slow = setTimeout(() => { if (this.ws === w && w.readyState === 0) this.lost(w, 1006); }, 9000);
    w.onopen = () => { clearTimeout(slow); if (this.ws !== w) return; this.up = true; this.at = this.rx = performance.now(); w.send('p'); clearInterval(this.beat); this.beat = setInterval(() => this.pulse(), this.every); if (this.on.open) this.on.open(); };
    w.onmessage = (e) => { if (this.ws !== w) return; this.rx = performance.now(); if (e.data === 'o') { this.tries = 0; return; } let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m && typeof m.t === 'string') { this.tries = 0; this.on.msg(m); } };
    w.onclose = (e) => { clearTimeout(slow); this.lost(w, e.code); };
  }
  // il browser può metterci minuti ad accorgersi che la rete è sparita
  pulse() { if (!this.up) return; if (performance.now() - this.rx > this.every * 2 + 1500) { this.lost(this.ws, 1006); return; } try { this.ws.send('p'); } catch (e) { /* si sta chiudendo */ } }
  poke() { if (this.closed) return; if (!this.up) this.now(); else { const t = performance.now(); try { this.ws.send('p'); } catch (e) { /* */ } setTimeout(() => { if (this.up && this.rx < t) this.lost(this.ws, 1006); }, 3500); } }
  lost(w, code) {
    if (this.ws !== w) return; this.ws = null; clearInterval(this.beat); w.onclose = w.onmessage = w.onopen = null; try { w.close(); } catch (e) { /* */ }
    const was = this.up; this.up = false; if (this.closed) return;
    if (FINAL[code]) { this.closed = true; socks.delete(this); if (this.on.end) this.on.end(FINAL[code]); return; }
    if (was && this.on.down) this.on.down(); if (this.on.fail && !was) this.on.fail(); this.again();
  }
  // senza rete è inutile insistere: ci pensa l'evento "online"
  again() { if (this.closed || this.timer) return; this.tries++; this.timer = setTimeout(() => this.go(), navigator.onLine === false ? 30000 : Math.min(this.max, 500 * 1.7 ** Math.min(this.tries - 1, 8)) * (0.7 + Math.random() * 0.6)); }
  now() { if (!this.closed && !this.up && !(this.ws && this.ws.readyState === 0)) { this.tries = 0; clearTimeout(this.timer); this.go(); } }
  send(o) { if (!this.up || this.ws.readyState !== 1) return false; this.ws.send(JSON.stringify(o)); return true; }
  get busy() { return this.up && this.ws.bufferedAmount > 32768; }
  close(delay = 0) { if (this.closed) return; this.closed = true; socks.delete(this); clearTimeout(this.timer); clearInterval(this.beat); const w = this.ws; this.ws = null; this.up = false; if (w) { w.onclose = w.onmessage = null; setTimeout(() => { try { w.close(1000); } catch (e) { /* */ } }, delay); } }
}

// ------------------------------------------------------------ il banco
const subs = {};                                    // tipo di messaggio -> chi ascolta
export const hub = {
  sock: null, state: '', ready: false, listOn: false,
  on(t, f) { (subs[t] || (subs[t] = new Set())).add(f); return () => subs[t].delete(f); },
  emit(m) { for (const f of [...(subs[m.t] || [])]) f(m); },
  start() {
    if (this.sock || !Acc.account()) return;
    this.sock = new Sock(() => '/ws', () => Acc.token(), {
      open: () => { if (this.state) this.say({ t: 'stato', s: this.state }); if (this.listOn) this.say({ t: 'lista', on: 1 }); this.emit({ t: '+su' }); },
      msg: (m) => { if (m.t === 'cisei') { this.say({ t: 'cisono', id: m.id }); return; } if (m.t === 'crea') setCreator(m.name); if (m.t === 'ciao') { setCreator(m.crea); this.ready = true; Acc.setName(m.name); } this.emit(m); },
      down: () => { this.ready = false; this.emit({ t: '+giu' }); }, fail: () => this.emit({ t: '+giu' }),
      end: (why) => { this.sock = null; this.ready = false; if (why === 'scollegato') Acc.dropped('fuori'); this.emit({ t: '+fine', why }); },
    }, 12000, 12000);
  },
  stop() { if (this.sock) { this.sock.close(); this.sock = null; this.ready = false; } },
  restart() { this.stop(); this.start(); },
  say(m) { return !!this.sock && this.sock.send(m); },
  busy(s) { if (this.state !== s) { this.state = s; this.say({ t: 'stato', s }); } },
};
if (Acc.on) { hub.start(); Acc.onChange((w) => { if (w === 'entrato') hub.restart(); if (w === 'fuori' || w === 'eliminato') hub.stop(); }); }

// aspetta di essere collegati, oppure dice perché non si può
function reach(ms = 9000) {
  if (!Acc.account()) return Promise.reject(new Error('Prima scegli il tuo nome.')); hub.start(); if (hub.ready) return Promise.resolve();
  hub.sock.poke();                                  // non aspettare il prossimo tentativo: adesso c'è chi aspetta
  return new Promise((res, rej) => { const off = [hub.on('ciao', () => done(res)), hub.on('+fine', (m) => done(rej, new Error(SAY[m.why] || 'Collegamento chiuso.')))], t = setTimeout(() => done(rej, new Error('Il server non risponde. Controlla la connessione e riprova.')), ms); const done = (f, v) => { clearTimeout(t); off.forEach((o) => o()); f(v); }; });
}
// aspetta il tavolo assegnato dal server; stop() rinuncia
function awaitTable(begin, end) {
  let stop; const p = new Promise((res, rej) => {
    // "no" può riguardare anche un invito mandato nel frattempo: quello non ci interessa
    const off = [hub.on('tavolo', (m) => done(res, new TableLink(m))), hub.on('no', (m) => { if (m.f !== 'invita') done(rej, new Error(m.why)); }), hub.on('+fine', (m) => done(rej, new Error(SAY[m.why] || ''))), hub.on('+su', begin)];
    const done = (f, v) => { off.forEach((o) => o()); if (end) end(); f(v); }; stop = (e) => done(rej, e || new Error('')); begin();
  });
  return { p, stop };
}
export function quickMatch(onStatus = () => {}, opts = {}) {
  let t = 0, cur = null, off = false; const v = opts.v || 0;
  const result = reach().then(() => { if (off) throw new Error(''); const seek = () => hub.say({ t: 'cerca', on: 1, arc: opts.arcade, v, ci: 1 }); onStatus('Cerco un avversario…'); cur = awaitTable(seek, () => { clearInterval(t); hub.say({ t: 'cerca', on: 0 }); }); t = setInterval(seek, 4000); return cur.p; });
  return { result, cancel: () => { off = true; if (cur) cur.stop(); } };
}
// apre una partita visibile a tutti; ready si risolve quando entra qualcuno
export async function hostRoom(code, opts = {}) {
  await reach(); let got; const first = new Promise((r) => { got = r; }), off = hub.on('aperta', (m) => { h.code = m.code; got(); if (h.oncode) h.oncode(m.code); });
  const w = awaitTable(() => hub.say({ t: 'apri', on: 1, arc: opts.arcade, ci: 1 }), () => { off(); hub.say({ t: 'apri', on: 0 }); }), h = { code: '', ready: w.p, link: { info: {}, close: () => w.stop() } }; w.p.catch(() => {});
  await Promise.race([first, w.p, new Promise((r, j) => setTimeout(() => j(new Error('Il server non risponde. Riprova.')), 6000))]); return h;
}
export async function joinRoom(code) { await reach(); const w = awaitTable(() => hub.say({ t: 'prendi', code, ci: 1 })), t = setTimeout(() => w.stop(new Error('Il server non risponde. Riprova.')), 12000); return w.p.finally(() => clearTimeout(t)); }
export function watchLobby(cb) { hub.listOn = true; hub.start(); const off = hub.on('lista', cb); hub.say({ t: 'lista', on: 1 }); if (!Acc.account()) cb({ open: [], live: [], on: 0 }); return { stop: () => { hub.listOn = false; off(); hub.say({ t: 'lista', on: 0 }); } }; }
export function watchRoom(code, onMessage, onEnd) { const s = new Sock(() => '/t/' + code, () => 'guarda', { msg: onMessage, end: (w) => onEnd && onEnd(w) }); return { close: () => s.close() }; }

// ------------------------------------------------------------ una partita
// Dal collegamento diretto si accetta solo quello che non decide niente:
// racchette, orologi e i colpi, che comunque valgono solo se li conferma il server.
const DIRECT = new Set(['pad', 'ping', 'pong', 'hit']);
export class TableLink extends Link {
  constructor({ code, seat, k, op }) {
    super(seat === 0 ? 'host' : 'guest', code, {}); clearInterval(this.relTimer);
    this.srv = true; this.seat = seat; this.key = k; this.op = op || null; this.peer = 'x'; this.watchers = { size: 0 }; this.sent = []; this.early = []; this.rtcOk = false;
    this.sock = new Sock(() => '/t/' + code, () => k, {
      // prima i colpi rimasti senza conferma, poi "eccomi": così lo stato che torna li comprende
      open: () => { for (const m of this.sent) this.sock.send(m); this.sock.send({ t: 'entra', v: PROTO, ...cfg.look() }); }, msg: (m) => this.got(m),
      down: () => this.resetRtc(), end: (why) => { this.gone = why; this.give({ t: 'chiuso', why }); },
    }, 3000);
  }
  get connected() { return this.sock.up; }
  give(m, srv = true) { if (this.onmessage) this.onmessage(m, srv); else if (this.early.length < 200) this.early.push([m, srv]); }
  start() { const l = this.early; this.early = []; for (const [m, s] of l) this.onmessage(m, s); }
  got(m) {
    if (m.t === 'sig') { if (this.rtcOk) this.onSig(m.d || {}); return; }
    if (m.t === 'hit' || m.t === 'pt' || m.t === 'sync') { const n = m.t === 'sync' ? (m.h ? m.h.n : m.seq) : m.n; this.sent = m.t === 'sync' ? [] : this.sent.filter((x) => x.n > n); }
    if (m.t === 'aud') this.watchers.size = m.n | 0;
    if (m.t === 'hi') { this.rtcOk = !!m.rtc && cfg.look().direct !== false; if (!this.rtcOk && this.pc) this.resetRtc(); if (m.on && m.rtc && this.role === 'host' && this.kind !== 'p2p' && !this.pc) { this.rtcTries = 0; setTimeout(() => this.startOffer().catch(() => {}), 300); } }
    if (m.t === 'assente') this.resetRtc();
    this.give(m);
  }
  onData(m) { if (m && DIRECT.has(m.t)) this.give(m, false); }
  sig(d) { this.sock.send({ t: 'sig', d }); }
  rtcLost() { if (this.rtcOk) super.rtcLost(); }
  send(m) {
    if (this.closed) return; const t = m.t;
    if (t === 'hit' || t === 'pt') { this.sent.push(m); if (this.sent.length > 8) this.sent.shift(); this.sock.send(m); if (t === 'hit') this.direct(m, this.dc); return; }
    if (t === 'pad' || t === 'ping' || t === 'pong') { if (!this.direct(m, this.fdc) && !this.sock.busy) this.sock.send(m); return; }
    if (t === 'arm' || t === 'late' || t === 'ask' || t === 'rdy' || t === 'ready' || t === 'emo' || t === 'bye') this.sock.send(m);
  }
  direct(m, dc) { if (!dc || dc.readyState !== 'open') return false; if (m.t === 'pad' && dc.bufferedAmount > 65536) return true; try { dc.send(JSON.stringify(m)); return true; } catch (e) { return false; } }
  // racchette per chi guarda (i colpi li manda già il server)
  stream(o) { if (this.watchers.size && o.t === 'pads') this.sock.send({ t: 'sp', a: o.a, b: o.b }); }
  seekHost() { this.sock.now(); }
  get resume() { return { code: this.code, seat: this.seat, k: this.key }; }
  close(silent = false) { if (this.closed) return; if (!silent) this.sock.send({ t: 'bye' }); this.closed = true; clearTimeout(this.rtcRetry); this.resetRtc(); this.sock.close(150); }
}

// ------------------------------------------------------------ la stanza
const none = { name: 'Giocatore', skin: '', aura: '', form: 1, lv: 1, title: '', zona: '', base: '', law: '', dec: '' };
export class RemoteRoom {
  constructor({ code = '', me, on = {}, opt = null }) {
    this.code = code; this.id = Acc.account().uid; this.me = me; this.on = on; this.S = null; this.people = new Map(); this.live = null; this.res = null; this.closed = false; this.endsAt = 0; this.t0 = this.born = performance.now(); this.first = opt; this.remote = true;
    this.sock = new Sock(() => '/r/' + (this.code || 'nuova'), () => Acc.token(), {
      open: () => this.sock.send({ t: 'entra', v: PROTO, p: me() }), msg: (m) => this.got(m),
      down: () => this.changed(), end: (why) => { if (why === 'scollegato') Acc.dropped('fuori'); this.quit(why === 'finita' ? 'Stanza non trovata: controlla il codice, o fattelo mandare di nuovo.' : SAY[why]); },
    }, 4000);
    this.timer = setInterval(() => this.tick(), 250);
  }
  quit(t) { if (this.closed) return; if (this.on.fail) this.on.fail(t); }
  got(m) {
    if (m.t === 'emo') { if (this.on.emo) this.on.emo(m.u, m.e | 0); return; }
    if (m.t === 'gara') { this.scores(m.race); if (this.on.live) this.on.live(); return; }
    if (m.t !== 'st') return;
    this.code = m.code; this.S = m.st; this.endsAt = performance.now() + (m.st.left || 0); this.seat = m.k ? { code: m.st.g.m.code, seat: m.seat, k: m.k } : null;
    this.people = new Map(Object.entries(m.people).map(([id, p]) => [id, { p: { ...none, ...p }, on: p.on, live: null }])); const g = this.match; if (this.live && (!g || g.n !== this.live.n)) this.live = null; this.scores(m.race);
    if (this.first && this.boss) { const o = this.first; this.first = null; this.setup(this.S.mode, o); } this.changed();
  }
  scores(r) { const g = this.match; for (const [id, v] of Object.entries(r || {})) { const q = this.people.get(id); if (q && g) q.live = { n: g.n, v: v.v, done: v.done }; } }
  changed() { if (this.on.change) this.on.change(this.S); }
  get boss() { return !!this.S && this.S.boss === this.id; }
  get inRoom() { return !!this.S && this.S.order.includes(this.id); }
  get match() { return this.S && this.S.g ? this.S.g.m : null; }
  get left() { return Math.max(0, Math.ceil((this.endsAt - performance.now()) / 1000)); }
  who(id) { if (id === this.id) return { ...none, ...this.me() }; const q = this.people.get(id); return q ? q.p : none; }
  away(id) { if (id === this.id) return !this.sock.up; const q = this.people.get(id); return !q || !q.on; }
  setup(mode, opt) { if (this.boss && Object.hasOwn(Party.MODES, mode)) this.sock.send({ t: 'scegli', mode, opt: opt || {} }); }
  start() { if (!this.boss || this.S.order.filter((id) => !this.away(id)).length < Party.MODES[this.S.mode].min) return false; return this.sock.send({ t: 'via' }); }
  toLobby() { if (this.boss) this.sock.send({ t: 'atrio' }); }
  skip() { if (this.boss) this.sock.send({ t: 'salta' }); }
  kick(id) { if (this.boss) this.sock.send({ t: 'fuori', u: id }); }
  report() { /* il risultato arriva dal tavolo */ }
  progress(n, v, done) { const d = this.live && this.live.n === n && this.live.done; this.live = { n, v, done }; const t = performance.now(); if (d) return; if (done || (t - (this.sentAt || 0) > 1000 && v !== this.sentV)) { this.sentAt = t; this.sentV = v; this.sock.send({ t: 'gara', n, v, done }); } }
  tick() {
    // il punteggio finale della gara si rimanda finché il server non lo conferma
    const g = this.match, q = this.people.get(this.id), t = performance.now(); if (g && g.race && this.live && this.live.done && this.live.n === g.n && this.S.phase === 'play' && !(q && q.live && q.live.done) && t - this.sentAt > 2000) { this.sentAt = t; this.sock.send({ t: 'gara', ...this.live }); }
    // senza rete si aspetta che torni: il server tiene il posto per 50 secondi
    if (!this.S && navigator.onLine === false && t - this.born < 50000) this.t0 = t;
    if (!this.S && t - this.t0 > 14000) { this.quit('Il server non risponde. Controlla la connessione e riprova.'); return; }
    if (Math.floor(t / 1000) !== this.sec) { this.sec = Math.floor(t / 1000); if (this.on.second) this.on.second(); }
  }
  emo(e) { this.sock.send({ t: 'emo', e }); }
  close(silent = false) { if (this.closed) return; this.closed = true; clearInterval(this.timer); if (!silent) this.sock.send({ t: 'ciao' }); this.sock.close(150); }
}
