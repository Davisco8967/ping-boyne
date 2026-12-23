// Serpentara Smash — il tavolo: una partita tra due persone.
//
// I colpi passano dall'arbitro (js/referee.js), che li rifà con la fisica del
// gioco: punti, vincitore e punteggio li decide questo server. Il resto
// (racchette in movimento, reazioni, ping) lo inoltra e basta. Chi cade ha 45
// secondi per rientrare e ritrova la partita dov'era. Quando nessuno parla il
// server dorme: niente timer, solo la sveglia di Cloudflare.

import { DurableObject } from 'cloudflare:workers';
import { Referee } from '../js/referee.js';
import { LAWS } from '../js/palazzi.js';
import { may } from './regali.js';
import { replay } from '../js/replay.js';
import { obj, int, str, pick, Limits, wsSecret, refuse, say, read, heartbeat, alive, PROTO } from './util.js';

const BACK = 45000, SHOW = 40000, CHECK = 20000, KEEP = 10 * 60000, WATCHERS = 100, STALE = 10;
// messaggi che passano da un giocatore all'altro così come sono
// (ricostruiti qui, così non passa nient'altro: niente testi, niente campi in più)
const nr = (v) => (Number.isFinite(v) ? v : 0), at = (v) => Math.max(-8, Math.min(8, nr(v)));   // at: posizioni, mai fuori dalla stanza
const PASS = {
  pad: (m) => ({ t: 'pad', n: nr(m.n), ts: nr(m.ts), x: at(m.x), y: at(m.y), z: at(m.z) }), ping: (m) => ({ t: 'ping', ts: nr(m.ts) }), pong: (m) => ({ t: 'pong', ts: nr(m.ts), tr: nr(m.tr) }),
  sig: (m) => ({ t: 'sig', d: obj(m.d) }),
};
// own: gli oggetti regalati dall'autore che può mostrare
const look = (p, own) => { p = obj(p); return { skin: may(own, 'skin:' + p.skin) ? str(p.skin, 24) : 'base', aura: str(p.aura, 24), form: int(p.form, 1, 3) }; };

export class Tavolo extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.lim = new Limits(); this.wsOf = [null, null]; this.cold = false; heartbeat(ctx);
    ctx.blockConcurrencyWhile(async () => {
      const s = await ctx.storage.get('s'); if (!s) return;
      this.c = s.c; this.m = s.m; this.ref = Referee.restore(s.r); this.cold = true;
      for (const w of ctx.getWebSockets()) { const a = this.att(w); if (a.seat !== undefined && w.readyState === 1) this.wsOf[a.seat] = w; }
    });
  }
  att(ws) { return ws.deserializeAttachment() || {}; }
  // sfida del giorno: qui si rigiocano soltanto i colpi, senza tenere niente (giorno.js)
  judge(day, log) { try { return replay(day, log); } catch (e) { console.error('sfida', e.message); return { why: 'dati' }; } }
  // risultato finale: sta nello stato salvato, chi rientra lo ritrova
  get end() { return this.m.end || null; }
  set end(v) { this.m.end = v; }
  store() { return this.ctx.storage.put('s', { c: this.c, m: this.m, r: this.ref.dump() }); }
  hub() { return this.env.HUB.get(this.env.HUB.idFromName('serpentara')); }

  // c: { code, kind, ranked, pub, rtc, arcade, win, s0, court, seats, players, room }
  async setup(c) {
    if (this.c) return false;
    const law = c.court ? pick(LAWS, c.court.rule) : null;
    this.c = c; this.ref = new Referee({ win: c.win, arcade: c.arcade, s0: c.s0, env: law ? law.env : null });
    // st: attesa → gioco → finita → chiusa; away: da quando manca ognuno dei due
    this.m = { st: 'attesa', g: 0, look: [null, null], rdy: [false, false], again: [-1, -1], away: [0, 0], direct: [true, true], due: Date.now() + (c.kind === 'stanza' ? SHOW : 20000), live: 0, end: null, tell: null, keep: 0 };
    await this.store(); await this.ctx.storage.setAlarm(this.m.due); return true;
  }

  fetch(req) {
    const key = wsSecret(req); if (!this.c || this.m.st === 'chiusa') return refuse(4004, 'finita');
    if (key === 'guarda') { if (this.ctx.getWebSockets('w').length >= WATCHERS) return refuse(4009, 'pieno'); const { ws, res } = this.sit({ w: 1 }, 'w'); say(ws, this.show()); this.crowd(); return res; }
    const seat = this.c.seats.indexOf(key); if (seat < 0) return refuse(4003, 'posto');
    const old = this.wsOf[seat], { ws, res } = this.sit({ seat }, 's'); this.wsOf[seat] = ws; if (old) try { old.serializeAttachment({}); old.close(4001, 'altrove'); } catch (e) { /* già chiuso */ }
    return res;
  }
  sit(a, tag) { const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server, [tag]); server.serializeAttachment(a); return { ws: server, res: new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'ss1' } }) }; }
  to(p, o) { const s = JSON.stringify(o); for (const i of p === 'all' ? [0, 1] : [p]) if (this.wsOf[i]) say(this.wsOf[i], s); }
  watchers(o) { const l = this.ctx.getWebSockets('w'); if (!l.length) return; const s = JSON.stringify(o); for (const w of l) say(w, s); }
  crowd() { const n = this.ctx.getWebSockets('w').filter((w) => w.readyState === 1).length; if (n !== this.nW) { this.nW = n; this.to('all', { t: 'aud', n }); } }
  // quello che vede chi guarda
  show() { const S = this.ref.S; return { t: 'st', names: this.c.players.map((p) => p.name), looks: this.m.look, score: S.score, first: S.first, arcade: this.c.arcade, win: this.c.win, c: this.c.court, over: S.over }; }
  hello(p) { const o = this.c.players[1 - p]; return { t: 'hi', name: o.name, pid: o.uid, r: o.rating, ...(this.m.look[1 - p] || {}), arcade: this.c.arcade, ranked: this.c.ranked, on: !!this.wsOf[1 - p], rtc: this.p2p }; }
  // collegamento diretto: solo tra amici e solo se nessuno dei due l'ha disattivato
  get p2p() { return this.c.rtc && this.m.direct[0] && this.m.direct[1]; }

  async webSocketMessage(ws, data) {
    const a = this.att(ws), t = Date.now(); if (!this.c) return;
    if (a.seat === undefined) { if (!this.lim.ok('w', 300, 10000, t)) ws.close(4008, 'troppi messaggi'); return; }   // chi guarda non ha niente da dire
    const m = read(data), p = a.seat; if (!m) return;
    if (!this.lim.ok(p, 90 * 5, 5000, t)) { ws.close(4008, 'troppi messaggi'); return; }
    if (this.wsOf[p] !== ws) { if (!this.wsOf[p]) this.wsOf[p] = ws; else return; }
    const pass = pick(PASS, m.t); if (pass) { if (m.t !== 'sig' || this.p2p) this.to(1 - p, pass(m)); return; }
    if (m.t === 'hit' || m.t === 'pt' || m.t === 'arm' || m.t === 'late' || m.t === 'ask') { await this.play(p, m, t); return; }
    if (m.t === 'emo') { if (this.lim.ok('e' + p, 8, 8000, t)) { const k = int(m.k, 0, 9); this.to(1 - p, { t: 'emo', k }); this.watchers({ t: 'emo', p, k }); } return; }
    if (m.t === 'sp') { if (p === 0) this.watchers({ t: 'pads', a: [0, 1, 2].map((i) => at(m.a && m.a[i])), b: [0, 1, 2].map((i) => at(m.b && m.b[i])) }); return; }
    if (m.t === 'entra') { await this.enter(p, m, t); return; }
    if (m.t === 'rdy') { this.m.rdy[p] = true; if (this.m.rdy[0] && this.m.rdy[1] && this.m.st === 'attesa') { this.m.st = 'gioco'; this.ref.S.since = t + 3000; this.to('all', { t: 'via' }); await this.store(); await this.wake(CHECK); this.live(); } else if (this.m.st === 'attesa') { this.to(1 - p, { t: 'rdy' }); await this.store(); } return; }
    if (m.t === 'ready') { await this.again(p, int(m.g, 0, 999), t); return; }
    if (m.t === 'bye') { this.wsOf[p] = null; ws.serializeAttachment({}); ws.close(1000, 'ciao'); await this.left(p, t, true); }
  }

  // entra (o rientra) uno dei due
  async enter(p, m, t) {
    if (m.v !== PROTO) { this.wsOf[p].close(4010, 'versione'); return; }
    const back = this.m.st !== 'attesa' || !!this.m.look[p]; this.m.look[p] = look(m, this.c.players[p].own); this.m.direct[p] = m.direct !== false; const was = this.m.away[p]; this.m.away[p] = 0;
    this.to(p, this.hello(p)); if (this.wsOf[1 - p]) this.to(1 - p, this.hello(1 - p));
    if (this.m.st === 'gioco') { if (this.ref.S.phase === 'serve') this.ref.S.since = Math.max(this.ref.S.since, t - 5000); this.to(p, { t: 'via', back: 1 }); this.to(p, this.ref.sync(t)); this.to(1 - p, { t: 'qui' }); }
    else if (this.m.st === 'finita') { this.to(p, { ...this.end, g: this.m.g }); if (was) this.to(1 - p, { t: 'qui' }); if (this.m.again[1 - p] === this.m.g + 1) this.to(p, { t: 'ready', g: this.m.g + 1 }); }
    if (this.nW) this.to(p, { t: 'aud', n: this.nW }); if (back || this.m.look[1 - p]) this.watchers(this.show()); await this.store();
  }

  async play(p, m, t) {
    if (this.m.st !== 'gioco') return;
    // con l'altro fuori non si serve: si aspetta che rientri
    if (m.t === 'hit' && m.s && (this.m.away[1 - p] || !this.wsOf[1 - p])) { this.to(p, this.ref.sync(t)); return; }
    let out = [];
    if (this.cold) { this.cold = false; if (Number.isInteger(m.n) && m.n > this.ref.S.seq + 1) out.push(this.ref.resync(t)); }   // il server è ripartito a metà scambio: si rigioca il punto
    out.push(...this.ref.on(p, m, t)); await this.deliver(out, t); if (m.t === 'arm') await this.store();
  }
  async deliver(out, t) {
    let point = false;
    for (const o of out) {
      this.to(o.to, o.m); if (o.to !== 'all') continue;
      if (o.m.t === 'hit') this.watchers({ t: 'hit', p: o.m.p, b: o.m.b, lb: o.m.lb, s: o.m.s, sp: o.m.sp });
      if (o.m.t === 'pt') { point = true; this.watchers({ t: 'pt', w: o.m.w, r: o.m.r, score: o.m.score }); }
    }
    if (!point) return;
    const S = this.ref.S;
    // nessuno dei due riesce più a fare un colpo valido: hanno una versione vecchia del gioco e andrebbero avanti all'infinito
    if (!S.over && S.st[0].bad >= STALE && S.st[1].bad >= STALE) { await this.stale(); return; }
    if (S.over) { await this.finish(S.w, false, t); return; }
    const gone = S.skip.findIndex((n) => n >= 3); if (gone >= 0) { await this.finish(1 - gone, true, t); return; }
    if (t - this.m.live > 10000) this.live(); await this.store();
  }

  // Fine partita. off = abbandono. Il risultato va al banco, che è l'unico a
  // toccare i punteggi; se non risponde si riprova con la sveglia.
  async finish(w, off, t) {
    const S = this.ref.S, C = this.c, pts = S.score[0] + S.score[1] - C.s0[0] - C.s0[1]; S.over = true; S.w = w; this.m.st = 'finita'; this.m.rdy = [false, false];
    this.m.bill = { id: `${C.code}-${this.m.g}`, a: C.players[0].uid, b: C.players[1].uid, w: C.players[w].uid, score: S.score.slice(), ranked: C.ranked && pts > 0, real: pts >= 5, off, long: S.st[0].rally + S.st[1].rally > 50, odd: [0, 1].map((p) => this.ref.odd(p)) };
    this.m.away = [0, 0]; this.m.keep = t + KEEP; this.end = { t: 'fine', w, off, score: S.score.slice(), g: this.m.g, st: S.st.map((q) => ({ n: q.n, top: Math.round(q.top), perf: q.perf, smash: q.smash, ace: q.ace })), long: S.long };
    await this.bill(); this.to('all', this.end); this.watchers(this.show());
    if (C.pub) this.ctx.waitUntil(this.hub().live({ code: C.code, end: 1 }).catch(() => {}));
    if (C.room) { this.m.tell = [C.room.n, C.players[w].uid, S.score.slice(), off]; await this.tellRoom(); }
    await this.store(); await this.wake(this.m.bill || this.m.tell ? 5000 : KEEP);
  }
  async stale() {
    if (this.c.room) { this.m.tell = [this.c.room.n, '', [0, 0], true]; for (let i = 0; i < 3 && this.m.tell; i++) await this.tellRoom(); }
    if (this.c.pub) await this.hub().live({ code: this.c.code, end: 1 }).catch(() => {});
    for (const p of [0, 1]) if (this.wsOf[p]) try { this.wsOf[p].close(4010, 'versione'); } catch (e) { /* già chiuso */ } this.m.st = 'attesa'; await this.close();
  }
  async bill() { if (!this.m.bill) return; try { this.end = { ...(this.end || {}), rank: await this.hub().settle(this.m.bill), ranked: this.m.bill.ranked }; this.m.bill = null; } catch (e) { console.error('risultato non registrato, riprovo', e.message); } }
  // il risultato per la stanza: se non arriva si riprova, altrimenti resterebbe ferma ad aspettarlo
  async tellRoom() { const q = this.m.tell; if (!q) return; try { await this.env.STANZA.get(this.env.STANZA.idFromName(this.c.room.code)).done(...q); this.m.tell = null; } catch (e) { console.error('stanza non avvisata, riprovo', e.message); } }
  // la stanza cambia programma: la partita si chiude e non conta per nessuno
  async abort(n) { if (this.c && this.c.room && this.c.room.n === n && (this.m.st === 'attesa' || this.m.st === 'gioco')) await this.close(); }
  live() { const C = this.c; if (!C.pub) return; this.m.live = Date.now(); this.ctx.waitUntil(this.hub().live({ code: C.code, names: C.players.map((p) => p.name), score: this.ref.S.score.slice(), arcade: C.arcade }).catch(() => {})); }

  // rivincita: la vogliono tutti e due
  async again(p, g, t) {
    if (this.m.st !== 'finita' || this.c.room || g !== this.m.g + 1) return;
    this.m.again[p] = g; this.to(1 - p, { t: 'ready', g });
    if (this.m.again[0] !== g || this.m.again[1] !== g) { await this.store(); return; }
    if (this.m.bill) await this.bill(); this.m.g = g; this.m.st = 'gioco'; this.ref.start(g, g % 2, t + 3000); this.end = null; this.to('all', { t: 'rivincita', g, ep: this.ref.S.ep });
    this.watchers(this.show()); this.live(); await this.store(); await this.wake(CHECK);
  }

  // ------------------------------------------------------ chi manca
  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch (e) { /* già chiuso */ } await this.lost(ws); }
  async webSocketError(ws) { await this.lost(ws); }
  async lost(ws) {
    const a = this.att(ws); if (a.w) { ws.serializeAttachment({}); this.crowd(); return; }
    if (a.seat === undefined || this.wsOf[a.seat] !== ws) return; this.wsOf[a.seat] = null; if (this.c) await this.left(a.seat, Date.now(), false);
  }
  async left(p, t, bye) {
    if (this.m.st === 'gioco') {
      if (bye) { if (!this.ref.S.score[0] && !this.ref.S.score[1] && !this.c.room) { this.to(1 - p, { t: 'bye' }); await this.close(); return; } await this.finish(1 - p, true, t); this.to(1 - p, { t: 'bye' }); return; }
      this.m.away[p] = t; this.to(1 - p, { t: 'assente', ms: BACK }); await this.store(); await this.wake(Math.min(CHECK, BACK)); return;
    }
    // a partita finita chi cade (telefono in tasca, un messaggio) ha lo stesso tempo per tornare: magari vuole la rivincita
    if (this.m.st === 'finita' && !bye && !this.c.room) { this.m.away[p] = t; this.to(1 - p, { t: 'assente', ms: BACK }); await this.store(); await this.wake(this.m.bill ? 5000 : BACK); return; }
    this.to(1 - p, bye || this.m.st === 'finita' ? { t: 'bye' } : { t: 'assente', ms: Math.max(1000, this.m.due - t) });
    if (!this.wsOf[0] && !this.wsOf[1] && this.m.st === 'finita' && !this.m.bill && !this.m.tell) await this.close();
  }
  async wake(ms) { this.m.due = Date.now() + ms; await this.ctx.storage.setAlarm(this.m.due); }

  async alarm() {
    if (!this.c) return; const t = Date.now();
    if (this.m.st === 'attesa') {
      // uno dei due non si è presentato: nessun punto a nessuno
      if (this.c.room) { const here = [0, 1].map((i) => !!this.m.look[i] && !!this.wsOf[i]); if (here[0] !== here[1]) { await this.finish(here[0] ? 0 : 1, true, t); return; } }
      this.to('all', { t: 'bye', why: 'assente' }); if (this.c.pub) await this.hub().live({ code: this.c.code, end: 1 }).catch(() => {}); if (this.c.room) { this.m.tell = [this.c.room.n, '', [0, 0], true]; for (let i = 0; i < 3 && this.m.tell; i++) await this.tellRoom(); } await this.close(); return;
    }
    if (this.m.st === 'gioco') {
      // collegamenti morti senza dirlo (telefono spento, galleria): non rispondono più
      for (const p of [0, 1]) { const w = this.wsOf[p]; if (!w && !this.m.away[p]) { this.m.away[p] = t; this.to(1 - p, { t: 'assente', ms: BACK }); } if (w && !alive(this.ctx, w, 25000, t)) { this.wsOf[p] = null; try { w.serializeAttachment({}); w.close(4002, 'muto'); } catch (e) { /* già chiuso */ } this.m.away[p] = this.m.away[p] || t - 15000; this.to(1 - p, { t: 'assente', ms: BACK - 15000 }); } }
      const out = [0, 1].map((p) => this.m.away[p] && t - this.m.away[p] >= BACK - 500);
      if (out[0] && out[1]) { if (this.c.room) await this.finish(this.ref.S.score[0] >= this.ref.S.score[1] ? 0 : 1, true, t); await this.close(); return; }
      if (out[0] || out[1]) { await this.finish(out[0] ? 1 : 0, true, t); return; }
      const next = this.m.away.filter(Boolean).map((a) => a + BACK - t); await this.store(); await this.wake(Math.max(1000, Math.min(CHECK, ...next))); return;
    }
    if (this.m.bill || this.m.tell) {
      const owed = !!this.m.bill; await this.bill(); await this.tellRoom(); if (owed && !this.m.bill) this.to('all', { ...this.end, g: this.m.g });
      if (this.m.bill || this.m.tell) { this.m.tries = (this.m.tries || 0) + 1; await this.store(); if (this.m.tries < 60) { await this.wake(Math.min(3600000, 5000 * 2 ** Math.min(10, this.m.tries))); return; } }
    }
    // chi era caduto non è tornato: l'altro lo viene a sapere e il tavolo chiude
    const lost = [0, 1].filter((p) => this.m.away[p] && t - this.m.away[p] >= BACK - 500); if (lost.length) { for (const p of lost) this.to(1 - p, { t: 'bye' }); await this.close(); return; }
    if (t < this.m.keep - 500 && (this.wsOf[0] || this.wsOf[1])) { await this.store(); await this.wake(Math.max(1000, Math.min(this.m.keep - t, ...this.m.away.filter(Boolean).map((a) => a + BACK - t)))); return; }
    await this.close();
  }
  async close() {
    if (this.c && this.c.pub && this.m.st === 'gioco') this.ctx.waitUntil(this.hub().live({ code: this.c.code, end: 1 }).catch(() => {}));
    this.m && (this.m.st = 'chiusa'); for (const w of this.ctx.getWebSockets()) try { w.close(1000, 'finita'); } catch (e) { /* già chiuso */ }
    await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll();
  }
}
