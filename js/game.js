// Serpentara Smash — regole, turni e sincronizzazione della partita.
//
// Modalità 'cpu': tutto in locale. Modalità 'online': ogni giocatore calcola i
// propri colpi; chi deve rispondere alla pallina è l'arbitro dello scambio
// (decide se ha colpito o se il punto è finito) e lo comunica all'altro.
//
// Come si nasconde il ritardo di rete (online):
// - gli orologi dei due giocatori vengono allineati con i ping;
// - mentre la palla va verso l'avversario il tempo di gioco rallenta appena
//   (fino a ~25%), così quando arriva il suo colpo la palla è proprio sulla
//   sua racchetta e non deve "saltare"; mentre torna verso di te il tempo
//   accelera un poco e recupera il ritardo accumulato;
// - le piccole correzioni rimaste si vedono come uno scivolamento morbido;
// - la racchetta dell'avversario è interpolata tra posizioni con l'orario.

import * as P from './physics.js';
import { humanShot, humanServe, makeServe, makeShot, perfectHit, serveStart, smashable, superShot, superServe, superKind, superOf, SURPRISE, SMASH_APEX } from './shots.js';
import { Cpu } from './cpu.js';
import { REACH, WIN, REASONS, serverFor, isOver, hitEnergy, pointEnergy, isAce, CHARGES } from './rules.js';
export { REACH, WIN, REASONS, serverFor, isOver };

const fin = Number.isFinite;
// un colpo o un punto dell'avversario con dati sensati (niente NaN nella fisica)
function validEvent(m) {
  if (m.t === 'pt') return (m.w === 0 || m.w === 1) && Object.hasOwn(REASONS, m.r);
  return Array.isArray(m.b) && m.b.length === 9 && m.b.every(fin) && Array.isArray(m.pad) && m.pad.length === 3 && m.pad.every(fin)
    && (m.ts === undefined || fin(m.ts));
}

function newPad(p) {
  return { x: 0, y: 0.12, z: -P.dirOf(p) * 1.75, prevRel: 0, hitT: 9, tgt: null };
}

export class Game {
  constructor({ mode, me = 0, level = 'normale', send = null, hooks = {}, arcade = false, style = null, win = WIN }) {
    this.mode = mode;
    this.win = win;           // punti per vincere (7 nel torneo)
    this.arcade = arcade;
    this.me = me;
    this.send = send;
    this.hooks = hooks;
    this.cpu = mode === 'cpu' ? new Cpu(1 - me, level, style) : null;
    this.gameNo = 0;
    this.rtt = 0.08;
    this.lastRecv = performance.now();
    this.pingT = 0; this.padT = 0;
    this.clock = [];          // campioni [rtt, scarto] per allineare gli orologi
    this.clockOff = null;     // millisecondi: mio orologio - orologio avversario
    this.debt = 0;            // secondi di cui la simulazione è indietro
    this.visOff = { x: 0, y: 0, z: 0 };
    this.prevB = { x: 0, y: 0, z: 0 };         // palla un passo prima, per disegnarla a metà strada
    this.vb = {};
    this.padBuf = [];
    this.paused = false;
    this.epoch = 0;           // cresce a ogni "sync" (rientro): i colpi di prima non valgono più
    this.future = [];         // colpi già arrivati della partita (o del rientro) successivi
    this.ref = false;         // true: arbitra il server (referee.js)
    this.k = 0;               // passi di fisica dall'ultimo colpo
    this.reset(0);
  }

  reset(first) {
    this.first = first;
    this.score = [0, 0];
    this.seq = this.okN = 0;
    this.pending = {};
    this.pads = [newPad(0), newPad(1)];
    this.ball = P.newBall();
    this.rally = null;
    this.rallyId = 0;
    this.simAcc = 0;
    this.winner = -1;
    this.rallyHits = 0;
    this.longest = 0;
    this.stats = [0, 1].map(() => ({ winners: 0, errors: 0, aces: 0, smashes: 0, supers: 0, top: 0, perfects: 0, supW: {}, supA: 0, nets: 0, drops: 0 }));
    this.energy = [0, 0];
    this.armed = ['', ''];             // quale super è pronto ("" = nessuno)
    this.free = false;                 // cariche infinite (prova dei super, account sviluppatore)
    this.cd = this.mode === 'training' ? 0 : 3;   // conto alla rovescia 3-2-1 a inizio partita
    this.cdShown = 4;
    this.startServe();
    this.flushFuture();
  }

  // Rientro in partita: chi non ha perso il collegamento rimanda lo stato.
  applySync(m) {
    this.score = [m.score[0] | 0, m.score[1] | 0]; this.first = m.first ? 1 : 0; this.gameNo = m.gameNo | 0; this.arcade = !!m.arcade;
    this.epoch = m.ep | 0;
    this.seq = 0; this.pending = {}; this.cd = 0; this.resumed = false;
    this.startServe();
    this.flushFuture();
  }

  // Stato vero mandato dal server che arbitra: rientro, colpo nullo, o noi
  // rimasti indietro. Se la palla è in volo si riparte dall'ultimo colpo.
  applyRef(m) {
    const over = this.phase === 'over', s0 = this.score; this.epoch = m.ep | 0;
    // stessa situazione che vediamo già (punto appena assegnato): si va avanti
    if (!m.h && !m.over && this.seq === (m.seq | 0) && this.gameNo === (m.g | 0) && s0[0] === m.score[0] && s0[1] === m.score[1] && (this.phase === 'point' || this.phase === 'serve')) { this.pending = {}; this.flushFuture(); return; }
    this.score = [m.score[0] | 0, m.score[1] | 0]; this.first = m.first ? 1 : 0; this.gameNo = m.g | 0; this.arcade = !!m.arcade;
    if (Array.isArray(m.en)) { this.energy = [+m.en[0] || 0, +m.en[1] || 0]; this.armed = [0, 1].map((i) => superKind(Array.isArray(m.armed) && m.armed[i])); }
    this.pending = {}; this.cd = 0; this.resumed = false; this.hold = false; this.seq = this.okN = m.seq | 0; this.unT = 0;
    if (m.over) { if (!over) { this.phase = 'point'; this.timer = 0.2; } return; }
    this.startServe(); this.rallyHits = 0;
    if (m.h && validEvent(m.h)) this.applyRemote(m.h, m.h.p === this.me ? this.me : this.other, Math.min(4, (+m.age || 0) / 1000 + this.rtt / 2));
    this.flushFuture();
  }

  // stato da mandare all'altro (o allo spettatore) per riallinearsi
  syncState() {
    this.epoch++;
    this.seq = 0; this.pending = {};
    return { t: 'sync', score: this.score.slice(), first: this.first, gameNo: this.gameNo, arcade: this.arcade, ep: this.epoch };
  }

  flushFuture() {
    if (!this.future || !this.future.length) return;
    const f = this.future; this.future = [];
    f.forEach((m) => this.onMessage(m));
  }

  addEnergy(p, v) {
    if (!this.arcade) return;
    const was = this.energy[p];
    this.energy[p] = Math.min(CHARGES, was + v);
    if (Math.floor(this.energy[p]) > Math.floor(was)) this.hooks.charged && this.hooks.charged(p);
  }

  // super colpo: si "arma" e parte al colpo (o al servizio) successivo. Finché
  // non parte si può cambiare; lo stesso colpo una seconda volta lo toglie.
  armSuper(p, k = 'auto') {
    if (!this.arcade || (this.energy[p] < 1 && !this.free)) return false;
    k = superKind(k); if (this.armed[p] === k) k = '';
    this.armed[p] = k;
    this.hooks.armed && this.hooks.armed(p, k);
    // l'avversario vede la racchetta che si illumina
    if (this.mode === 'online' && p === this.me) this.send({ t: 'arm', k });
    return true;
  }

  get server() { return serverFor(this.score, this.first, this.win); }
  get other() { return 1 - this.me; }

  isAuthority() {
    return this.mode === 'cpu' || (this.rally ? this.rally.hitter !== this.me : this.server === this.me);
  }

  startServe() {
    this.phase = 'serve';
    this.rally = null;
    this.debt = 0;
    this.visOff.x = this.visOff.y = this.visOff.z = 0;
    this.serveT = 0;
    this.cpuServeT = 1.0 + Math.random() * 0.5;
    this.ball = P.newBall();
    this.placeHeldBall();
    this.hooks.serve && this.hooks.serve(this.server);
  }

  // la palla "fluttua" sopra la mano mentre si prepara il servizio
  tossY() { return 0.28 + 0.025 * Math.sin(this.serveT * 3); }

  placeHeldBall() {
    const s = serveStart(this.pads[this.server], this.server);
    this.ball.x = s.x; this.ball.z = s.z; this.ball.y = this.tossY();
    this.ball.vx = this.ball.vy = this.ball.vz = 0;
  }

  // ---------------------------------------------------------------- colpi
  applyHit(p, nb, label, serve, sp = '') {
    nb.roll = false; nb.dead = false; nb.still = 0; nb.floorHit = false;
    nb.sp = sp; nb.spT = 0; nb.trk = 0; nb.z0 = nb.z;
    if (this.streamOut) this.streamOut({ t: 'hit', p, b: P.packBall(nb), lb: label || '', s: serve ? 1 : 0, sp });
    this.ball = nb; this.k = 0;
    this.rallyHits = serve ? 1 : this.rallyHits + 1;
    this.hooks.rally && this.hooks.rally(this.rallyHits);
    this.rally = { id: ++this.rallyId, hitter: p, lb: label, serve, stage: 0, bounces: [0, 0], over: false, net: false,
      // altezza che avrà la palla dopo il rimbalzo dall'altra parte (per la schiacciata)
      apex: serve || sp ? -1 : P.apexAfterBounce(nb, 1 - p) };
    this.phase = 'rally';
    this.pads[p].hitT = 0;
    const speed = Math.sqrt(nb.vx * nb.vx + nb.vy * nb.vy + nb.vz * nb.vz);
    const spin = Math.sqrt(nb.wx * nb.wx + nb.wy * nb.wy + nb.wz * nb.wz);
    const smash = label === 'SMASH!';
    this.hooks.sound && this.hooks.sound(sp ? 'super' : smash ? 'smash' : 'hit', Math.min(1, speed / 20), { x: nb.x, z: nb.z, sp: speed, spin, kind: sp });
    this.hooks.fx && this.hooks.fx('hit', { p, x: nb.x, y: nb.y, z: nb.z, sp: speed, smash, serve, special: sp });
    // statistiche e energia
    const st = this.stats[p];
    st.top = Math.max(st.top, speed * 3.6);   // km/h
    if (smash) st.smashes++;
    if (sp) { st.supers++; (st.sup || (st.sup = {}))[sp] = 1; this.energy[p] = Math.max(0, this.energy[p] - 1); this.armed[p] = ''; if (this.free) this.energy[p] = CHARGES; }
    if (!serve && label === 'PERFETTO!') st.perfects++;
    for (const v of hitEnergy(label, serve, this.rallyHits)) this.addEnergy(p, v);
    if (label && this.hooks.label) this.hooks.label(label, p);
    if (serve && this.hooks.served) this.hooks.served();
  }

  localHit(p, res, serve, sw = null, st = null) {
    const k = this.k, nb = serve ? makeServe(this.pads[p], p, res.o)
                     : makeShot(this.ball, p, res.o, res.dvy);
    this.applyHit(p, nb, res.label, serve, res.sp || '');
    if (this.mode === 'online') {
      this.seq++;
      const pd = this.pads[p];
      this.send({ t: 'hit', n: this.seq, g: this.gameNo, e: this.epoch, ts: Math.round(performance.now()), b: P.packBall(nb), pad: [pd.x, pd.y, pd.z], s: serve ? 1 : 0, lb: res.label || '', sp: res.sp || '',
        ...(this.ref ? serve ? { st } : { k, off: pd.hitOff, sw: [sw.fwd, sw.lat] } : null) });
    }
  }

  // La racchetta colpisce la palla se, negli ultimi 150 ms, è passata
  // attraverso la sua traiettoria: così un gesto laterale o all'indietro
  // "spazza" la palla invece di mancarla.
  checkHit(p) {
    const r = this.rally, b = this.ball, pad = this.pads[p];
    const rel = b.z - pad.z, prev = pad.prevRel;
    pad.prevRel = rel;
    if (this.phase !== 'rally' || !r || r.over || r.hitter === p || r.bounces[p] !== 1) return false;
    if (b.vz * P.dirOf(p) > 0.5) return false;                 // si allontana
    if (b.y < P.TABLE.FLOOR + 0.12 || b.y > 1.3) return false;
    let x0 = pad.x, x1 = pad.x, z0 = pad.z, z1 = pad.z;
    const now = performance.now();
    for (const h of pad.hist || []) {
      if (now - h.t > 150) continue;
      if (h.x < x0) x0 = h.x; if (h.x > x1) x1 = h.x;
      if (h.z < z0) z0 = h.z; if (h.z > z1) z1 = h.z;
    }
    if (b.x < x0 - REACH || b.x > x1 + REACH) return false;
    // distanza della palla dal punto più vicino toccato dalla racchetta:
    // vicino al bordo = colpo angolato, troppo vicino al bordo = stecca
    pad.hitOff = b.x - P.clamp(b.x, x0, x1);
    return rel * prev <= 0 || (b.z > z0 - 0.12 && b.z < z1 + 0.12);
  }

  // Palla alta in arrivo che si potrà schiacciare: si accende già in volo,
  // appena l'avversario la colpisce, così c'è tempo per prepararsi.
  smashReady(p) {
    const r = this.rally, b = this.ball;
    if (this.phase !== 'rally' || !r || r.over || r.hitter === p || r.apex <= SMASH_APEX) return false;
    return r.bounces[p] === 0 || smashable(b, r.apex);
  }

  // Anteprima del colpo: dove la racchetta incontrerà la palla e dove la
  // manderebbe adesso, con il gesto attuale. Serve al mirino sullo schermo.
  shotPreview(p, sw) {
    const r = this.rally, pad = this.pads[p];
    if (this.phase !== 'rally' || !r || r.over || r.hitter === p || r.bounces[p] > 1) return null;
    const s = P.copyBall(this.ball);
    // un super a sorpresa non si legge prima del rimbalzo
    if (s.sp && !s.trk) { if (s.sp === 'ghost' || s.sp === 'mir') return null; if (SURPRISE.has(s.sp)) s.sp = ''; }
    let bounces = r.bounces[p], hit = null, stop = false;
    const back = -P.dirOf(p);
    for (let t = 0; t < 1.6 && !hit && !stop; t += P.DT) {
      const pz = s.z;
      P.step(s, P.DT, (ty, sd) => { if (ty === 'table' && sd === p) bounces++; else if (ty !== 'net') stop = true; });
      if (bounces >= 2) break;
      if (bounces === 1 && (pz - pad.z) * (s.z - pad.z) <= 0) hit = s;
      else if (bounces === 1 && s.z * back > pad.z * back) hit = s;
    }
    if (!hit) return null;
    const off = hit.x - pad.x;
    const reach = Math.abs(off) <= REACH;
    const res = humanShot(hit, { x: pad.x, hitOff: off }, sw, p, { apex: r.apex });
    return { contact: { x: hit.x, y: hit.y, z: hit.z }, reach, tx: res.o.tx, z: P.dirOf(p) * res.o.depth,
      label: res.label, kind: res.kind, risk: res.dvy < -0.5 || res.o.depth > P.TABLE.HL || Math.abs(res.o.tx) > P.TABLE.HW,
      top: res.o.top, side: res.o.side };
  }

  // ---------------------------------------------------------------- regole
  onBallEvent(type, side) {
    this.ballFx(type);
    this.rules(type, side);
  }

  ballFx(type) {
    const h = this.hooks, b = this.ball, d = { x: b.x, z: b.z };
    if (type === 'table') {
      h.sound && h.sound('table', Math.min(1, Math.abs(b.vy) / 4 + 0.2), d);
      h.fx && h.fx('bounce', { x: b.x, z: b.z, v: Math.abs(b.vy) });
      if (b.trk === 1) { b.trk = 2; h.fx && h.fx('trick', { x: b.x, z: b.z, sp: b.sp }); if (b.sp !== 'bolt' && b.sp !== 'boom' && b.sp !== 'ghost') h.sound && h.sound('trick', 0.8, { ...d, kind: b.sp }); }
    } else if (type === 'net') { h.sound && h.sound('net', 0.6, d); h.fx && h.fx('net', { x: b.x }); }
    else if (type === 'floor') h.sound && h.sound('floor', Math.min(1, Math.abs(b.vy) / 4), d);
  }

  rules(type, side) {
    const r = this.rally;
    if (this.phase !== 'rally' || !r || r.over) return;
    if (type === 'net') { r.net = true; return; }
    if (!this.isAuthority()) return;
    const hitter = r.hitter, recv = 1 - hitter;
    if (type === 'table') {
      if (r.serve && r.stage === 0) {
        if (side === hitter) { r.stage = 1; return; }
        return this.decide(recv, 'serve');
      }
      if (side === hitter) return this.decide(recv, r.net ? 'net' : r.serve ? 'serve' : 'own');
      r.serve = false;
      r.bounces[side]++;
      if (r.bounces[side] >= 2) this.decide(hitter, 'double');
    } else if (type === 'floor' || type === 'dead') {
      if (r.bounces[recv] >= 1) this.decide(hitter, 'miss');
      else this.decide(recv, r.serve ? 'serve' : r.net ? 'net' : 'out');
    }
  }

  decide(w, reason) {
    if (this.mode === 'online') {
      this.seq++;
      this.send({ t: 'pt', n: this.seq, g: this.gameNo, e: this.epoch, w, r: reason });
    }
    this.awardPoint(w, reason);
  }

  awardPoint(w, reason) {
    const r = this.rally;
    if (r) {
      r.over = true;
      // vincente (l'altro non l'ha presa) o errore di chi ha perso il punto
      if (reason === 'miss' || reason === 'double') {
        const s = this.stats[w], ace = isAce(this.rallyHits, reason), sp = this.ball.sp; s.winners++; if (ace) s.aces++;
        if (r.hitter === w) { if (sp) { s.supW[sp] = (s.supW[sp] || 0) + 1; if (ace) s.supA = 1; } if (r.net) s.nets++; if (r.lb === 'Smorzata') s.drops++; }
      }
      else this.stats[1 - w].errors++;
    }
    this.longest = Math.max(this.longest, this.rallyHits);
    this.addEnergy(w, r ? pointEnergy(this.rallyHits, reason) : 0);
    this.score[w]++;
    if (this.streamOut) this.streamOut({ t: 'pt', w, r: reason, score: this.score.slice() });
    this.hooks.fx && this.hooks.fx('point', { w });
    this.phase = 'point';
    this.timer = 1.6;
    this.hooks.point && this.hooks.point(w, REASONS[reason] || '', this.score);
  }

  // ---------------------------------------------------------------- rete
  // srv: il messaggio arriva dal server che arbitra (non dall'altro giocatore)
  onMessage(m, srv = false) {
    this.lastRecv = performance.now();
    if (srv && (m.t === 'hit' || m.t === 'pt') && (m.e | 0) === this.epoch) this.okN = Math.max(this.okN || 0, m.n | 0);
    switch (m.t) {
      case 'ping': if (fin(m.ts)) this.send({ t: 'pong', ts: m.ts, tr: Math.round(performance.now()) }); return;
      case 'pong': {
        const now = performance.now();
        if (!fin(m.ts) || m.ts > now) return;
        const rtt = Math.min((now - m.ts) / 1000, 5);
        this.rtt = this.rtt * 0.7 + rtt * 0.3;
        if (fin(m.tr)) {
          // scarto tra gli orologi: vale il campione con il ping più basso
          // (è quello misurato con meno incertezza)
          this.clock.push([rtt, (m.ts + now) / 2 - m.tr]);
          if (this.clock.length > 12) this.clock.shift();
          let best = this.clock[0];
          for (const c of this.clock) if (c[0] < best[0]) best = c;
          this.clockOff = best[1];
        }
        // a schermo la mediana degli ultimi campioni: un singolo picco non la sposta
        const h = this.rttHist || (this.rttHist = []);
        h.push(rtt); if (h.length > 7) h.shift();
        this.rttShow = [...h].sort((a, b) => a - b)[Math.floor(h.length / 2)];
        return;
      }
      case 'pad': {
        if (!fin(m.x) || !fin(m.y) || !fin(m.z)) return;
        // sul canale veloce possono arrivare in disordine: vale solo il più recente
        if (m.n !== undefined) { if (m.n <= (this.padIn || 0)) return; this.padIn = m.n; }
        // mai fuori dalla stanza, qualunque cosa mandi l'altro
        for (const k of ['x', 'y', 'z']) m[k] = Math.max(-8, Math.min(8, m[k]));
        const pd = this.pads[this.other];
        pd.tgt = { x: m.x, y: m.y, z: m.z };
        if (fin(m.ts) && this.clockOff !== null) {
          const t = m.ts + this.clockOff, l = this.padBuf[this.padBuf.length - 1];
          // chi sta fermo non manda niente: fino a un attimo fa era ancora lì
          if (l && t - l.t > 140) this.padBuf.push({ ...l, t: t - 60 });
          this.padBuf.push({ t, x: m.x, y: m.y, z: m.z });
          if (this.padBuf.length > 30) this.padBuf.shift();
        }
        return;
      }
      case 'arm': this.armed[this.other] = (m.k === undefined ? m.on !== false : m.k !== '') ? 'auto' : ''; return;
      case 'hit': case 'pt': {
        if (!Number.isInteger(m.n) || m.n < 1 || !validEvent(m)) return;
        // colpi di una partita (o di un rientro) che qui non è ancora iniziata:
        // si tengono da parte; quelli di prima non valgono più
        if (m.g !== undefined) {
          const d = (m.g | 0) - this.gameNo || (m.e | 0) - this.epoch;
          if (d > 0) { if (this.future.length < 64) this.future.push(m); return; }
          if (d < 0) return;
        }
        if (m.n <= this.seq) return;
        this.pending[m.n] = m;
        while (this.pending[this.seq + 1]) {
          const e = this.pending[this.seq + 1];
          delete this.pending[this.seq + 1];
          this.seq = e.n;
          this.applyRemote(e);
        }
        return;
      }
      default:
    }
  }

  // who e past servono solo quando si riparte da uno stato mandato dal server
  applyRemote(m, who = this.other, past = -1) {
    if (m.t === 'pt') { this.awardPoint(m.w, m.r); if (Array.isArray(m.en)) this.energy = [+m.en[0] || 0, +m.en[1] || 0]; return; }
    const o = who, pd = o === this.me ? {} : this.pads[o];
    // dove si vedeva la palla un attimo prima del colpo (o del servizio)
    const vis = this.phase === 'rally' || this.phase === 'serve' ? this.viewBall() : null;
    const wx = vis && vis.x, wy = vis && vis.y, wz = vis && vis.z;
    pd.x = m.pad[0]; pd.y = m.pad[1]; pd.z = m.pad[2]; pd.tgt = null;
    this.applyHit(o, P.unpackBall(m.b), m.lb, !!m.s, superOf(m.sp) ? m.sp : '');
    // quanto tempo fa ha colpito (orologi allineati) e quanto ritardo la
    // simulazione ha già accumulato rallentando: si recupera solo la differenza
    const ago = past >= 0 ? past : m.ts !== undefined && this.clockOff !== null
      ? P.clamp((performance.now() - (m.ts + this.clockOff)) / 1000, 0, 0.4)
      : Math.min(this.rtt / 2, 0.25);
    const adv = Math.max(0, ago - this.debt);
    this.debt = Math.min(this.debt, ago);
    const n = Math.max(0, Math.round(adv * P.TIME_SCALE * P.ENV.ts / P.DT)); for (let i = 0; i < n; i++) { this.k++; P.step(this.ball, P.DT, (t, s) => this.onBallEvent(t, s)); }
    // il piccolo salto che resta diventa uno scivolamento morbido
    const v = this.visOff, b = this.ball; Object.assign(this.prevB, { x: b.x, y: b.y, z: b.z });
    v.x = v.y = v.z = 0;
    if (vis) {
      v.x = wx - b.x; v.y = wy - b.y; v.z = wz - b.z;
      if (v.x * v.x + v.y * v.y + v.z * v.z > 1.2 * 1.2) v.x = v.y = v.z = 0;
    }
  }

  // Posizione della palla da disegnare (simulazione + correzione che sfuma).
  viewBall() {
    const b = this.ball, v = this.visOff, o = Object.assign(this.vb, b), q = this.prevB;
    // La fisica va a passi fissi: in un fotogramma ne entrano a volte due e a
    // volte tre. Senza questo la palla andrebbe a scatti. Un salto lungo
    // (servizio, colpo arrivato dalla rete) non si interpola.
    let k = this.phase === 'serve' ? 0 : 1 - Math.min(1, this.simAcc / P.DT); const dx = b.x - q.x, dy = b.y - q.y, dz = b.z - q.z; if (dx * dx + dy * dy + dz * dz > 0.03) k = 0;
    o.x = b.x + v.x - dx * k; o.y = b.y + v.y - dy * k; o.z = b.z + v.z - dz * k;
    return o;
  }

  // Velocità del tempo di gioco online (vedi in cima al file).
  timeRate() {
    const r = this.rally, b = this.ball;
    if (this.mode !== 'online' || this.phase !== 'rally' || !r || r.over) return 1;
    const TS = P.TIME_SCALE * P.ENV.ts, me = this.me, op = this.other;
    const toOp = b.vz * P.dirOf(me) > 0;
    if (toOp) {
      const dz = this.pads[op].z - b.z;
      const T = b.vz ? dz / b.vz / TS : Infinity;
      // oltre la racchetta dell'avversario e senza notizie del suo colpo:
      // la palla quasi si ferma ad aspettare (niente palla che vola via e torna)
      if (T <= 0) return r.bounces[op] >= 1 ? 0.3 : 1;
      const want = P.clamp(this.rtt / 2 + 0.012, 0, 0.24);
      if (this.debt >= want || T < 0.04) return 1;
      return P.clamp(1 - (want - this.debt) / T, 0.62, 1);
    }
    if (this.debt <= 0) return 1;
    const T = b.vz ? (this.pads[me].z - b.z) / b.vz / TS : 0;
    return P.clamp(1 + this.debt / Math.max(T, 0.12), 1, 1.4);
  }

  // Racchetta dell'avversario: posizione interpolata nel passato recente,
  // allineata con la palla (che da quel lato è indietro di "debt").
  remotePad(dt) {
    const pd = this.pads[this.other], B = this.padBuf;
    if (B.length >= 2 && this.clockOff !== null) {
      const interval = this.p2p ? 16.7 : 60;
      const t = performance.now() - Math.max(this.debt, this.rtt / 2) * 1000 - interval * 1.6 - 8;
      let i = B.length - 1;
      while (i > 0 && B[i - 1].t > t) i--;
      const a = B[Math.max(0, i - 1)], c = B[i];
      if (t >= c.t) { pd.x = c.x; pd.y = c.y; pd.z = c.z; }
      else if (t <= a.t || c.t === a.t) { pd.x = a.x; pd.y = a.y; pd.z = a.z; }
      else {
        const k = (t - a.t) / (c.t - a.t);
        pd.x = a.x + (c.x - a.x) * k; pd.y = a.y + (c.y - a.y) * k; pd.z = a.z + (c.z - a.z) * k;
      }
      return;
    }
    if (pd.tgt) {
      const k = 1 - Math.exp(-26 * dt);
      pd.x += (pd.tgt.x - pd.x) * k; pd.y += (pd.tgt.y - pd.y) * k; pd.z += (pd.tgt.z - pd.z) * k;
    }
  }

  // ---------------------------------------------------------------- ciclo
  // input: { target(p) -> {x,z}, swing() -> {fwd,lat}, takeServe() -> bool }
  update(dtReal, input) {
    const dt = Math.min(dtReal, 0.05);
    if (this.mode === 'online') this.netTick(dt);
    if (this.paused) return;
    const me = this.me, myPad = this.pads[me];

    // conto alla rovescia a inizio partita: niente servizio finché non finisce
    if (this.cd > 0 && !this.hold) {       // online: hold finché non sono pronti tutti e due
      this.cd -= dt;
      const n = Math.max(0, Math.ceil(this.cd));
      if (n !== this.cdShown) { this.cdShown = n; this.hooks.count && this.hooks.count(n); }
    }
    const myServe = this.phase === 'serve' && this.server === me && this.cd <= 0;
    input.serveMode = myServe;
    // una richiesta di servizio arrivata troppo presto non si perde: aspetta
    const req = input.takeServe() || this.heldReq;
    this.heldReq = null;
    const sk = input.takeSuper && input.takeSuper(); if (sk) this.armSuper(me, sk);
    if (this.ball.sp) this.ball.spT += dt;
    const t = input.target(me);
    myPad.x = t.x; myPad.z = t.z;
    const now = performance.now();
    (myPad.hist || (myPad.hist = [])).push({ t: now, x: t.x, z: t.z });
    while (myPad.hist.length && now - myPad.hist[0].t > 200) myPad.hist.shift();

    if (this.mode === 'online') this.remotePad(dt);

    // servizio
    // servizio: tieni premuto, trascina per scegliere l'effetto, rilascia
    if (this.phase === 'serve') {
      if (myServe && req) {
        if (this.serveT > 0.35) this.localHit(me, this.armed[me] ? superServe(myPad, req === true ? null : req, me, this.armed[me]) : humanServe(myPad, req === true ? null : req, me), true, null, req === true ? null : [req.x, req.y]);
        else this.heldReq = req;
      } else if (this.cpu && this.server === this.cpu.p && this.cd <= 0) {
        this.cpuServeT -= dt;
        if (this.cpuServeT <= 0) this.localHit(this.cpu.p, this.arcade && this.energy[this.cpu.p] >= 1 && Math.random() < 0.3 ? superServe(this.pads[this.cpu.p], null, this.cpu.p, this.cpu.pickSuper()) : this.cpu.serve(this.pads[this.cpu.p]), true);
      }
    }

    const rate = this.timeRate();
    this.debt = Math.max(0, this.debt + dt * (1 - rate));
    this.simAcc += dt * rate * P.TIME_SCALE * P.ENV.ts;
    const vk = Math.exp(-dt / 0.09), v = this.visOff;
    v.x *= vk; v.y *= vk; v.z *= vk;
    while (this.simAcc >= P.DT) {
      this.simAcc -= P.DT;
      const q = this.prevB, b = this.ball; q.x = b.x; q.y = b.y; q.z = b.z;
      this.stepSim(P.DT, input);
    }
    if (this.phase === 'serve') this.placeHeldBall();

    // altezza automatica delle racchette
    for (let p = 0; p < 2; p++) {
      const pad = this.pads[p];
      pad.hitT += dt;
      if (this.mode === 'online' && p === this.other) continue;
      const r = this.rally, b = this.ball;
      let ty = 0.12;
      if (this.phase === 'rally' && r && r.hitter !== p && !r.over && Math.abs(b.z - pad.z) < 1.4) {
        ty = P.clamp(b.y, -0.4, 0.9);
      }
      pad.y += (ty - pad.y) * (1 - Math.exp(-14 * dt));
    }

    if (this.phase === 'point') {
      this.timer -= dt;
      if (this.timer <= 0) {
        if (isOver(this.score, this.win)) {
          this.phase = 'over';
          this.winner = this.score[0] > this.score[1] ? 0 : 1;
          this.hooks.over && this.hooks.over(this.winner, this.score);
        } else this.startServe();
      }
    }
  }

  stepSim(dt, input) {
    if (this.phase === 'serve') {
      this.serveT += dt / (P.TIME_SCALE * P.ENV.ts);
      this.placeHeldBall();
    } else {
      this.k++; P.step(this.ball, dt, (t, s) => this.onBallEvent(t, s));
      const me = this.me;
      if (this.checkHit(me)) {
        const sw = this.snap ? this.snap(input.swing()) : input.swing();
        const perfect = !this.noPerfect && perfectHit(this.ball, this.pads[me], sw);
        let res = humanShot(this.ball, this.pads[me], sw, me, { apex: this.rally.apex, perfect });
        if (this.armed[me]) res = superShot(this.ball, sw, me, this.armed[me]);
        this.localHit(me, res, false, sw);
      }
      if (this.cpu && this.checkHit(this.cpu.p)) {
        const c = this.cpu.p;
        let res = this.cpu.shot(this.ball);
        // anche la CPU usa i super colpi, ogni tanto
        if (this.arcade && this.energy[c] >= 1 && Math.random() < 0.35) {
          res = superShot(this.ball, { fwd: 4, lat: (Math.random() < 0.5 ? -1 : 1) * 10 }, c, this.cpu.pickSuper());
        }
        this.localHit(c, res, false);
      }
    }
    if (this.cpu) this.cpu.update(this, dt);
  }

  // Con l'arbitro sul server: se l'altro non risponde o un colpo non viene
  // confermato, si chiede a lui (che controlla il tempo davvero passato).
  refTick(dt) {
    const r = this.rally; this.quietT = (this.quietT || 0) + dt;
    if (this.quietK !== this.seq + ':' + this.phase) { this.quietK = this.seq + ':' + this.phase; this.quietT = 0; }
    this.unT = this.seq > (this.okN || 0) ? (this.unT || 0) + dt : 0; this.askT = (this.askT || 0) - dt;
    if (this.askT > 0 || this.phase === 'over') return;
    const wait = this.phase === 'rally' && r && r.hitter === this.me && !r.over ? 3 : this.phase === 'serve' && this.server !== this.me ? 30.5 : 1e9;
    if (this.quietT > wait) { this.askT = 1; this.send({ t: 'late' }); } else if (this.unT > 2.5) { this.askT = 1.5; this.send({ t: 'ask' }); this.send({ t: 'late' }); }
  }

  netTick(dt) {
    if (this.ref) this.refTick(dt);
    this.pingT -= dt; this.padT -= dt;
    if (this.streamOut) {
      this.specT = (this.specT || 0) - dt;
      if (this.specT <= 0) {
        this.specT = 0.1;
        const a = this.pads[0], b = this.pads[1], r3 = (v) => Math.round(v * 1000) / 1000;
        this.streamOut({ t: 'pads', a: [r3(a.x), r3(a.y), r3(a.z)], b: [r3(b.x), r3(b.y), r3(b.z)] });
      }
    }
    if (this.pingT <= 0) { this.pingT = this.p2p || !this.ref || (this.rttHist || []).length < 5 ? 0.5 : 1.2; this.send({ t: 'ping', ts: performance.now() }); }
    if (this.padT <= 0) {
      // 60 volte al secondo con la connessione diretta; via server circa 16, e
      // solo se la racchetta si è mossa (ogni messaggio ha un costo)
      const pd = this.pads[this.me], l = this.padLast; this.padT = this.p2p ? 0.0166 : 0.06;
      if (!this.p2p && l && Math.abs(pd.x - l.x) + Math.abs(pd.y - l.y) + Math.abs(pd.z - l.z) < 0.003 && performance.now() - l.t < 1000) return;
      this.padLast = { x: pd.x, y: pd.y, z: pd.z, t: performance.now() };
      this.padOut = (this.padOut || 0) + 1;
      this.send({ t: 'pad', n: this.padOut, ts: Math.round(performance.now()), x: +pd.x.toFixed(3), y: +pd.y.toFixed(3), z: +pd.z.toFixed(3) });
    }
  }
}
