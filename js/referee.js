// Serpentara Smash — l'arbitro delle partite online.
//
// Gira sul server (e nelle prove). Conosce la palla quanto i due giocatori,
// perché usa la stessa fisica: di ogni colpo riceve il gesto e il momento, lo
// rifà da capo e controlla che torni. Punti e risultato li decide lui.
//
// I giocatori mandano:
//   hit  colpo: k = passi di fisica dal colpo precedente, pad = racchetta,
//        off = punto della racchetta che tocca la palla, sw = gesto (o st = la
//        levetta del servizio), b = palla che ne esce
//   pt   "lo scambio è finito" (lo dice chi doveva rispondere)
//   late "l'altro non risponde": vale solo se il tempo è davvero passato
//   ask  "rimandami lo stato"
//   arm  super colpo pronto (Arcade): k = quale, vuoto per ripensarci
// Gli eventi sono numerati (n). Quando un colpo viene rifiutato tutti ricevono
// "sync", lo stato vero, e l'epoca (e) aumenta: i messaggi che viaggiavano
// ancora sul collegamento diretto con l'epoca di prima non valgono più.
//
// on(p, messaggio, orario) restituisce la lista di cosa mandare: { to, m } con
// to = 0, 1 oppure 'all'. Niente rete, niente orologio, niente memoria: lo
// stato è un oggetto semplice (dump/restore).

import * as P from './physics.js';
import { humanShot, humanServe, makeServe, makeShot, perfectHit, superShot, superServe, superKind } from './shots.js';
import { REACH, WIN, CHARGES, serverFor, isOver, hitEnergy, pointEnergy, isAce } from './rules.js';

const fin = Number.isFinite;
const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(fin);
export const SERVE_TIME = 30000;           // per servire (lo schermo avvisa prima)
export const SWEEP = 3.4;                         // quanto può spostarsi la racchetta nel gesto (150 ms)
export const GESTURE = 140;                       // gesto più veloce accettato, m/s già amplificati
const LETS = 2;                            // colpi che non tornano perdonati in una partita

export class Referee {
  constructor({ win = WIN, arcade = false, s0 = [0, 0], env = null } = {}) {
    this.conf = { win, arcade: !!arcade, s0, env };
    this.start(0, 0);
  }

  // nuova partita: g = numero (0, 1, 2… rivincite), first = chi serve per primo
  start(g, first, t = 0) {
    this.S = { g, ep: this.S ? this.S.ep : 0, first, score: g ? [0, 0] : this.conf.s0.slice(), seq: 0, phase: 'serve', since: t, r: null, b: null, k: 0, h: null, log: [],
      en: [0, 0], armed: ['', ''], hits: 0, over: false, w: -1, skip: [0, 0], lets: [0, 0], long: 0,
      st: [0, 1].map(() => ({ n: 0, perf: 0, off: 0, off2: 0, same: 0, sameMax: 0, last: '', legs: 0, sim: 0, real: 0, bad: 0, rally: 0, top: 0, smash: 0, ace: 0 })) };
    this.wait = {};
  }
  resync(t, why) { this.S.ep++; return { to: 'all', m: this.sync(t, why) }; }
  dump() { return { conf: this.conf, S: this.S }; }
  static restore(o) { const r = new Referee(o.conf); r.S = o.S; r.wait = {}; return r; }

  get server() { return serverFor(this.S.score, this.S.first, this.conf.win); }
  get over() { return this.S.over; }
  // stato completo per chi rientra o è rimasto indietro
  sync(t, why) {
    const S = this.S; if (S.h) S.h.e = S.ep;
    return { t: 'sync', g: S.g, ep: S.ep, score: S.score.slice(), first: S.first, arcade: this.conf.arcade, seq: S.seq, en: S.en.slice(), armed: S.armed.slice(), h: S.phase === 'rally' ? S.h : null, age: Math.max(0, t - S.since), over: S.over, w: S.w, ...(why ? { why } : {}) };
  }

  on(p, m, t) {
    const S = this.S; if (S.over || !m) return [];
    P.setEnv(this.conf.env);                 // le regole della casa: più partite convivono nello stesso server
    if (m.t === 'arm') {
      // l'altro vede solo che la racchetta è carica, non quale colpo arriverà
      const k = m.k === undefined ? 'auto' : superKind(m.k), was = !!S.armed[p];
      if (!this.conf.arcade || S.en[p] < 1) return []; S.armed[p] = k; return was === !!k ? [] : [{ to: 1 - p, m: { t: 'arm', on: !!k } }];
    }
    if (m.t === 'late') return this.late(p, t);
    if (m.t === 'ask') { const a = this.asks || (this.asks = [0, 0]); if (t - a[p] < 1000) return []; a[p] = t; return [{ to: p, m: this.sync(t) }]; }   // il gioco chiede al massimo ogni secondo e mezzo
    if ((m.t !== 'hit' && m.t !== 'pt') || !Number.isInteger(m.n) || m.n < 1 || (m.g | 0) !== S.g) return [];
    const old = (m.e | 0) < S.ep;
    if (m.n <= S.seq) { if (old) return []; const e = S.log.find((q) => q.n === m.n); return e && e.p === p ? [] : [{ to: p, m: this.sync(t) }]; }
    // arrivato prima del precedente: si tiene da parte, separato per giocatore
    if (m.n > S.seq + 1) { if (Object.keys(this.wait).length > 10) this.wait = {}; if (m.n < S.seq + 5) this.wait[m.n + ':' + p] = { p, m }; return []; }
    const out = this.event(p, m, t, old);
    for (let q, k; !S.over && (q = this.wait[k = `${S.seq + 1}:${S.phase === 'rally' ? 1 - S.r.hitter : this.server}`]);) { delete this.wait[k]; out.push(...this.event(q.p, q.m, t, (q.m.e | 0) < S.ep)); }
    return out;
  }
  log(p) { const S = this.S; S.seq++; S.log.push({ n: S.seq, p }); if (S.log.length > 12) S.log.shift(); }

  event(p, m, t, old) {
    const S = this.S;
    if (m.t === 'pt') {
      if (S.phase !== 'rally' || S.r.hitter === p) return old ? [] : [{ to: p, m: this.sync(t) }];
      // chi doveva rispondere dice che è finita: il risultato lo dà la fisica
      const e = this.natural(), out = this.end(e, t, p); if (e.w !== m.w) out.push(this.resync(t)); return out;
    }
    const bad = this.check(p, m, t);
    if (!bad) return [{ to: 'all', m: S.h }];               // a chi ha colpito serve da conferma
    if (bad === 'turno' && old) return [];
    if (bad !== 'turno') S.st[p].bad++; this.wait = {};
    if (bad === 'turno') return [this.resync(t)];
    // Il colpo tornava ma la palla no (browser che arrotonda diversamente, o
    // qualcuno che ci prova): si rigioca, ma non all'infinito.
    if (bad === 'palla' && S.lets[p] < LETS) { S.lets[p]++; S.phase = 'serve'; S.since = t; S.r = null; S.h = null; this.log(-1); return [this.resync(t, 'nullo')]; }
    // colpo impossibile: non conta, la palla prosegue per conto suo
    const e = bad === 'palla' || S.phase === 'serve' ? { w: 1 - p, r: 'fallo' } : this.natural();
    const out = this.end(e, t, -1); out.push(this.resync(t, 'fallo')); return out;
  }

  // Controlla un colpo e, se è buono, lo applica. Restituisce il motivo del no.
  check(p, m, t) {
    const S = this.S, C = this.conf, serve = !!m.s, st = S.st[p];
    if (!nums(m.b, 9) || !nums(m.pad, 3)) return 'dati';
    const pad = { x: m.pad[0], y: m.pad[1], z: m.pad[2] }, back = -P.dirOf(p);
    if (Math.abs(pad.x) > 2.2 || pad.z * back < -0.4 || pad.z * back > 4) return 'dati';
    let res, nb, sw = null;
    if (serve) {
      if (S.phase !== 'serve' || p !== this.server) return 'turno';
      if (S.score[0] + S.score[1] > this.conf.s0[0] + this.conf.s0[1] && t - S.since < 900) return 'turno';
      if (m.st !== null && !nums(m.st, 2)) return 'dati';
      res = S.armed[p] ? superServe(pad, m.st && { x: m.st[0], y: m.st[1] }, p, S.armed[p]) : humanServe(pad, m.st && { x: m.st[0], y: m.st[1] }, p); nb = makeServe(pad, p, res.o);
    } else {
      const r = S.r;
      if (S.phase !== 'rally' || r.hitter === p) return 'turno';
      if (!Number.isInteger(m.k) || m.k < 1 || m.k > 4800 || !nums(m.sw, 2) || !fin(m.off)) return 'dati';
      if (Math.abs(m.sw[0]) > GESTURE || Math.abs(m.sw[1]) > GESTURE) return 'gesto';
      if (m.k < S.k || !this.run(m.k)) return 'tardi';          // la palla era già finita
      const b = S.b; sw = { fwd: m.sw[0], lat: m.sw[1] };
      if (r.bounces[p] !== 1) return 'rimbalzo';
      if (b.vz * P.dirOf(p) > 0.5 || b.y < P.TABLE.FLOOR + 0.119 || b.y > 1.301) return 'fuori portata';
      if (Math.abs(m.off) > REACH + 1e-6 || Math.abs(b.x - m.off - pad.x) > SWEEP || Math.abs(b.z - pad.z) > SWEEP) return 'fuori portata';
      if (S.armed[p]) res = superShot(b, sw, p, S.armed[p]);
      else res = humanShot(b, { x: pad.x, hitOff: m.off }, sw, p, { apex: r.apex, perfect: perfectHit(b, pad, sw) });
      nb = makeShot(b, p, res.o, res.dvy);
    }
    // la palla dichiarata deve essere quella che esce davvero da quel gesto
    const me = P.packBall(nb); for (let i = 0; i < 9; i++) if (Math.abs(me[i] - m.b[i]) > (i < 3 ? 0.002 : i < 6 ? 0.05 : 3)) return 'palla';
    this.apply(p, m, res, serve, t, pad, sw); st.n++;
    return '';
  }

  apply(p, m, res, serve, t, pad, sw) {
    const S = this.S, st = S.st[p], sp = res.sp || '', b = P.unpackBall(m.b); b.sp = sp; b.trk = 0; b.z0 = b.z;
    if (!serve) {
      // statistiche per riconoscere chi non gioca con le sue mani
      st.legs++; st.sim += S.k * P.DT / (P.TIME_SCALE * P.ENV.ts) * 1000; st.real += Math.min(8000, t - S.since);
      st.rally++; if (res.perfect) st.perf++; st.off += m.off; st.off2 += m.off * m.off;
      const key = sw.fwd.toFixed(3) + sw.lat.toFixed(3); st.same = key === st.last && (Math.abs(sw.fwd) > 1 || Math.abs(sw.lat) > 1) ? st.same + 1 : 0; st.sameMax = Math.max(st.sameMax, st.same); st.last = key;
      if (res.label === 'SMASH!') st.smash++;
    }
    st.top = Math.max(st.top, Math.hypot(b.vx, b.vy, b.vz) * 3.6);
    S.hits = serve ? 1 : S.hits + 1; S.skip[p] = 0;
    if (sp) { S.en[p] = Math.max(0, S.en[p] - 1); S.armed[p] = ''; }
    for (const v of hitEnergy(res.label, serve, S.hits)) this.gain(p, v);
    S.b = b; S.k = 0; S.phase = 'rally'; S.since = t;
    S.r = { hitter: p, serve, stage: 0, bounces: [0, 0], net: false, done: null, apex: serve || sp ? -1 : P.apexAfterBounce(b, 1 - p) };
    this.log(p);
    S.h = { t: 'hit', p, n: S.seq, g: S.g, e: S.ep, ts: fin(m.ts) ? m.ts : undefined, b: m.b, pad: m.pad, s: serve ? 1 : 0, lb: res.label || '', sp };
  }
  gain(p, v) { const S = this.S; if (this.conf.arcade) S.en[p] = Math.min(CHARGES, S.en[p] + v); }

  // porta la palla al passo k; false se lo scambio finisce prima
  run(k) {
    const S = this.S, r = S.r;
    while (S.k < k) { if (r.done) return false; S.k++; P.step(S.b, P.DT, (type, side) => this.rule(type, side)); }
    return !r.done;
  }
  rule(type, side) {
    const r = this.S.r; if (r.done) return;
    const h = r.hitter, recv = 1 - h, end = (w, why) => { r.done = { w, r: why }; };
    if (type === 'net') { r.net = true; return; }
    if (type === 'table') {
      if (r.serve && r.stage === 0) { if (side === h) r.stage = 1; else end(recv, 'serve'); return; }
      if (side === h) { end(recv, r.net ? 'net' : r.serve ? 'serve' : 'own'); return; }
      r.serve = false;
      if (++r.bounces[side] >= 2) end(h, 'double');
    } else if (type === 'floor' || type === 'dead') { if (r.bounces[recv] >= 1) end(h, 'miss'); else end(recv, r.serve ? 'serve' : r.net ? 'net' : 'out'); }
  }
  // come finisce lo scambio se nessuno tocca più la palla
  natural() { const r = this.S.r; this.run(this.S.k + 4800); return r.done || { w: 1 - r.hitter, r: 'out' }; }

  end(e, t, by) {
    const S = this.S;
    if (S.r && isAce(S.hits, e.r)) S.st[e.w].ace++;
    this.gain(e.w, S.r ? pointEnergy(S.hits, e.r) : 0); S.score[e.w]++; S.long = Math.max(S.long, S.hits);
    this.log(by); S.phase = 'serve'; S.since = t; S.r = null; S.h = null; S.hits = 0;
    if (isOver(S.score, this.conf.win)) { S.over = true; S.w = e.w; }
    return [{ to: 'all', m: { t: 'pt', n: S.seq, g: S.g, e: S.ep, w: e.w, r: e.r, score: S.score.slice(), en: S.en.slice(), over: S.over } }];
  }

  // Qualcuno segnala che l'altro è fermo. Chi doveva colpire o servire perde il
  // punto, ma solo a tempo davvero scaduto.
  late(p, t) {
    const S = this.S;
    if (S.phase === 'serve') { const q = this.server; if (q === p || t - S.since < SERVE_TIME) return []; S.skip[q]++; const o = this.end({ w: p, r: 'tempo' }, t, -1); o.push(this.resync(t)); return o; }
    if (S.r.hitter !== p) return [];
    // si guarda come finirebbe senza toccare lo scambio vero, che può ancora continuare
    const b = P.copyBall(S.b), r = structuredClone(S.r), k = S.k, e = this.natural(), real = S.k * P.DT / (P.TIME_SCALE * P.ENV.ts) * 1000;
    if (t - S.since < real * 1.5 + 1500) { S.b = b; S.r = r; S.k = k; return []; }
    S.skip[1 - p]++; const o = this.end(e, t, -1); o.push(this.resync(t)); return o;
  }

  // Fine partita: cosa non torna nel modo di giocare di p. Ogni voce da sola
  // non basta a dire che uno bara: il server le conta partita dopo partita.
  odd(p) {
    const q = this.S.st[p], out = [], n = q.rally;
    if (n >= 30 && q.perf / n > 0.9) out.push('perfetti');                       // nessuno prende sempre il centro al momento giusto
    if (n >= 30 && Math.sqrt(Math.max(0, q.off2 / n - (q.off / n) ** 2)) < 0.004) out.push('mira');
    if (q.sameMax >= 8) out.push('gesti');                                       // lo stesso gesto, identico al millesimo
    if (q.legs >= 25 && q.real / q.sim < 0.78) out.push('veloce');
    if (q.legs >= 25 && q.real / q.sim > 1.75) out.push('lento');                 // la palla gli arriva sempre al rallentatore (o ha una rete pessima)
    if (q.bad >= 4) out.push('colpi');
    return out;
  }
}
