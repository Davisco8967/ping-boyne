// Ping Boyne — regole, turni e sincronizzazione della partita.
//
// Modalità 'cpu': tutto in locale. Modalità 'online': ogni giocatore calcola i
// propri colpi; chi deve rispondere alla pallina è l'arbitro dello scambio
// (decide se ha colpito o se il punto è finito) e lo comunica all'altro.

import * as P from './physics.js';
import { humanShot, humanServe, makeServe, makeShot, serveStart, smashable, SMASH_APEX } from './shots.js';
import { Cpu } from './cpu.js';

export const REACH = 0.27;       // distanza laterale massima racchetta-pallina
export const WIN = 11;

function newPad(p) {
  return { x: 0, y: 0.12, z: -P.dirOf(p) * 1.75, prevRel: 0, hitT: 9, tgt: null };
}

export function serverFor(score, first) {
  const tot = score[0] + score[1];
  const n = score[0] >= WIN - 1 && score[1] >= WIN - 1 ? tot : Math.floor(tot / 2);
  return n % 2 === 0 ? first : 1 - first;
}

export function isOver(score) {
  return Math.max(score[0], score[1]) >= WIN && Math.abs(score[0] - score[1]) >= 2;
}

const REASONS = {
  miss: 'Non presa',
  double: 'Doppio rimbalzo',
  out: 'Fuori',
  net: 'Rete',
  own: 'Rimbalzo nel proprio campo',
  serve: 'Servizio sbagliato',
};

export class Game {
  constructor({ mode, me = 0, level = 'normale', send = null, hooks = {} }) {
    this.mode = mode;
    this.me = me;
    this.send = send;
    this.hooks = hooks;
    this.cpu = mode === 'cpu' ? new Cpu(1 - me, level) : null;
    this.gameNo = 0;
    this.rtt = 0.08;
    this.lastRecv = performance.now();
    this.pingT = 0; this.padT = 0;
    this.paused = false;
    this.reset(0);
  }

  reset(first) {
    this.first = first;
    this.score = [0, 0];
    this.seq = 0;
    this.pending = {};
    this.pads = [newPad(0), newPad(1)];
    this.ball = P.newBall();
    this.rally = null;
    this.rallyId = 0;
    this.simAcc = 0;
    this.winner = -1;
    this.startServe();
  }

  get server() { return serverFor(this.score, this.first); }
  get other() { return 1 - this.me; }

  isAuthority() {
    return this.mode === 'cpu' || (this.rally ? this.rally.hitter !== this.me : this.server === this.me);
  }

  startServe() {
    this.phase = 'serve';
    this.rally = null;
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
  applyHit(p, nb, label, serve) {
    nb.roll = false; nb.dead = false; nb.still = 0; nb.floorHit = false;
    this.ball = nb;
    this.rally = { id: ++this.rallyId, hitter: p, serve, stage: 0, bounces: [0, 0], over: false, net: false,
      // altezza che avrà la palla dopo il rimbalzo dall'altra parte (per la schiacciata)
      apex: serve ? -1 : P.apexAfterBounce(nb, 1 - p) };
    this.phase = 'rally';
    this.pads[p].hitT = 0;
    const sp = Math.sqrt(nb.vx * nb.vx + nb.vy * nb.vy + nb.vz * nb.vz);
    this.hooks.sound && this.hooks.sound(label === 'SMASH!' ? 'smash' : 'hit', Math.min(1, sp / 20));
    this.hooks.fx && this.hooks.fx('hit', { p, x: nb.x, y: nb.y, z: nb.z, sp, smash: label === 'SMASH!', serve });
    if (label && this.hooks.label) this.hooks.label(label, p);
    if (serve && this.hooks.served) this.hooks.served();
  }

  localHit(p, res, serve) {
    const nb = serve ? makeServe(this.pads[p], p, res.o)
                     : makeShot(this.ball, p, res.o, res.dvy);
    this.applyHit(p, nb, res.label, serve);
    if (this.mode === 'online') {
      this.seq++;
      const pd = this.pads[p];
      this.send({ t: 'hit', n: this.seq, b: P.packBall(nb), pad: [pd.x, pd.y, pd.z], s: serve ? 1 : 0, lb: res.label || '' });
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
    const h = this.hooks, b = this.ball;
    if (type === 'table') {
      h.sound && h.sound('table', Math.min(1, Math.abs(b.vy) / 4 + 0.2));
      h.fx && h.fx('bounce', { x: b.x, z: b.z, v: Math.abs(b.vy) });
    } else if (type === 'net') { h.sound && h.sound('net', 0.6); h.fx && h.fx('net', { x: b.x }); }
    else if (type === 'floor') h.sound && h.sound('floor', 0.5);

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
      this.send({ t: 'pt', n: this.seq, w, r: reason });
    }
    this.awardPoint(w, reason);
  }

  awardPoint(w, reason) {
    if (this.rally) this.rally.over = true;
    this.score[w]++;
    this.hooks.fx && this.hooks.fx('point', { w });
    this.phase = 'point';
    this.timer = 1.6;
    this.hooks.point && this.hooks.point(w, REASONS[reason] || '', this.score);
  }

  // ---------------------------------------------------------------- rete
  onMessage(m) {
    this.lastRecv = performance.now();
    switch (m.t) {
      case 'ping': this.send({ t: 'pong', ts: m.ts }); return;
      case 'pong': {
        const rtt = (performance.now() - m.ts) / 1000;
        this.rtt = this.rtt * 0.7 + rtt * 0.3;
        // a schermo la mediana degli ultimi campioni: un singolo picco non la sposta
        const h = this.rttHist || (this.rttHist = []);
        h.push(rtt); if (h.length > 7) h.shift();
        this.rttShow = [...h].sort((a, b) => a - b)[Math.floor(h.length / 2)];
        return;
      }
      case 'pad': {
        // sul canale veloce possono arrivare in disordine: vale solo il più recente
        if (m.n !== undefined) { if (m.n <= (this.padIn || 0)) return; this.padIn = m.n; }
        const pd = this.pads[this.other];
        pd.tgt = { x: m.x, y: m.y, z: m.z };
        return;
      }
      case 'hit': case 'pt':
        if (m.n <= this.seq) return;
        this.pending[m.n] = m;
        while (this.pending[this.seq + 1]) {
          const e = this.pending[this.seq + 1];
          delete this.pending[this.seq + 1];
          this.seq = e.n;
          this.applyRemote(e);
        }
        return;
      default:
    }
  }

  applyRemote(m) {
    if (m.t === 'pt') { this.awardPoint(m.w, m.r); return; }
    const o = this.other, pd = this.pads[o];
    pd.x = m.pad[0]; pd.y = m.pad[1]; pd.z = m.pad[2]; pd.tgt = null;
    this.applyHit(o, P.unpackBall(m.b), m.lb, !!m.s);
    // compensa il ritardo di rete
    const lag = Math.min(this.rtt / 2, 0.25) * P.TIME_SCALE;
    P.advance(this.ball, lag, (t, s) => this.onBallEvent(t, s));
  }

  // ---------------------------------------------------------------- ciclo
  // input: { target(p) -> {x,z}, swing() -> {fwd,lat}, takeServe() -> bool }
  update(dtReal, input) {
    const dt = Math.min(dtReal, 0.05);
    if (this.mode === 'online') this.netTick(dt);
    if (this.paused) return;
    const me = this.me, myPad = this.pads[me];

    const myServe = this.phase === 'serve' && this.server === me;
    input.serveMode = myServe;
    const req = input.takeServe();
    const t = input.target(me);
    myPad.x = t.x; myPad.z = t.z;
    const now = performance.now();
    (myPad.hist || (myPad.hist = [])).push({ t: now, x: t.x, z: t.z });
    while (myPad.hist.length && now - myPad.hist[0].t > 200) myPad.hist.shift();

    if (this.mode === 'online') {
      const pd = this.pads[this.other];
      if (pd.tgt) {
        const k = 1 - Math.exp(-26 * dt);
        pd.x += (pd.tgt.x - pd.x) * k; pd.y += (pd.tgt.y - pd.y) * k; pd.z += (pd.tgt.z - pd.z) * k;
      }
    }

    // servizio
    // servizio: tieni premuto, trascina per scegliere l'effetto, rilascia
    if (this.phase === 'serve') {
      if (myServe && this.serveT > 0.35 && req) {
        this.localHit(me, humanServe(myPad, req === true ? null : req, me), true);
      } else if (this.cpu && this.server === this.cpu.p) {
        this.cpuServeT -= dt;
        if (this.cpuServeT <= 0) this.localHit(this.cpu.p, this.cpu.serve(this.pads[this.cpu.p]), true);
      }
    }

    this.simAcc += dt * P.TIME_SCALE;
    while (this.simAcc >= P.DT) {
      this.simAcc -= P.DT;
      this.stepSim(P.DT, input);
    }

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
        if (isOver(this.score)) {
          this.phase = 'over';
          this.winner = this.score[0] > this.score[1] ? 0 : 1;
          this.hooks.over && this.hooks.over(this.winner, this.score);
        } else this.startServe();
      }
    }
  }

  stepSim(dt, input) {
    if (this.phase === 'serve') {
      this.serveT += dt / P.TIME_SCALE;
      this.placeHeldBall();
    } else {
      P.step(this.ball, dt, (t, s) => this.onBallEvent(t, s));
      const me = this.me;
      if (this.checkHit(me)) this.localHit(me, humanShot(this.ball, this.pads[me], input.swing(), me, { apex: this.rally.apex }), false);
      if (this.cpu && this.checkHit(this.cpu.p)) this.localHit(this.cpu.p, this.cpu.shot(this.ball), false);
    }
    if (this.cpu) this.cpu.update(this, dt);
  }

  netTick(dt) {
    this.pingT -= dt; this.padT -= dt;
    if (this.pingT <= 0) { this.pingT = 0.5; this.send({ t: 'ping', ts: performance.now() }); }
    if (this.padT <= 0) {
      // 30 volte al secondo con la connessione diretta, 20 via server
      this.padT = this.p2p ? 0.033 : 0.05;
      const pd = this.pads[this.me];
      this.padOut = (this.padOut || 0) + 1;
      this.send({ t: 'pad', n: this.padOut, x: +pd.x.toFixed(3), y: +pd.y.toFixed(3), z: +pd.z.toFixed(3) });
    }
  }
}
