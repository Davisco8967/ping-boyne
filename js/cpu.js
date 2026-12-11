// Ping Boyne — avversario controllato dal computer.
// Usa la stessa fisica e le stesse regole del giocatore: si sposta con una
// velocità limitata, reagisce con un certo ritardo e a volte sbaglia.

import { TABLE, DT, clamp, copyBall, dirOf, step, incomingTop, incomingSide } from './physics.js';
import { humanServe } from './shots.js';

export const LEVELS = {
  facile:    { name: 'Facile',    move: 1.6, react: 0.26, posErr: 0.08, err: 0.12, power: 0.78, spin: 0.4, aim: 0.35, pop: 0.3 },
  normale:   { name: 'Normale',   move: 2.4, react: 0.19, posErr: 0.05, err: 0.06, power: 0.92, spin: 0.75, aim: 0.58, pop: 0.2 },
  difficile: { name: 'Difficile', move: 3.4, react: 0.13, posErr: 0.025, err: 0.015, power: 1.05, spin: 1, aim: 0.74, pop: 0.12 },
};

const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;

export class Cpu {
  constructor(p, level) {
    this.p = p;
    this.L = LEVELS[level] || LEVELS.normale;
    this.plan = null;        // { x, z } dove colpire
    this.planFor = -1;       // id del colpo per cui è stato fatto il piano
    this.wait = 0;           // ritardo di reazione residuo
    this.serveWait = 0;
  }

  // Prevede dove intercettare la pallina dopo il rimbalzo nel proprio campo.
  predict(ball) {
    const s = copyBall(ball);
    const p = this.p;
    let bounced = 0, best = null, apex = null;
    const ev = (type, side) => { if (type === 'table' && side === p) bounced++; };
    for (let t = 0; t < 2.5; t += DT) {
      const vyPrev = s.vy;
      step(s, DT, ev);
      if (bounced === 1) {
        const dist = s.z * -dirOf(p);  // distanza dalla rete nel mio campo
        if (vyPrev > 0 && s.vy <= 0) apex = { x: s.x, z: s.z };
        if ((s.vy < 0 && s.y < 0.3 && dist > 1.0) || dist > 1.9) { best = { x: s.x, z: s.z }; break; }
      }
      if (bounced >= 2 || s.floorHit) { best = apex; break; }
    }
    return best || apex;
  }

  update(game, dt) {
    const p = this.p, pad = game.pads[p], b = game.ball, r = game.rally;
    const back = -dirOf(p);
    let tx = 0, tz = back * 1.75;

    if (game.phase === 'rally' && r && r.hitter !== p && !r.over) {
      if (this.planFor !== r.id) {
        this.planFor = r.id; this.plan = null; this.wait = this.L.react * rnd(0.8, 1.25);
      }
      if (this.wait > 0) {
        this.wait -= dt;
        if (this.wait <= 0) {
          const pr = this.predict(b);
          if (pr) {
            const off = gauss() * this.L.posErr;
            this.plan = { x: pr.x + off, z: clamp(pr.z * back, 0.45, 2.6) * back };
          }
        }
      }
      if (this.plan) { tx = this.plan.x; tz = this.plan.z; }
      else { tx = pad.x; tz = pad.z; }
    } else if (game.phase === 'serve' && game.server === p) {
      // sceglie da dove servire
      const k = game.score[0] + game.score[1];
      if (this.serveFor !== k) { this.serveFor = k; this.serveX = rnd(-0.55, 0.55); }
      tx = this.serveX; tz = back * (TABLE.HL + 0.25);
    }

    // movimento con velocità massima
    const dx = tx - pad.x, dz = tz - pad.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const maxStep = this.L.move * dt;
    if (dist > maxStep) { pad.x += dx / dist * maxStep; pad.z += dz / dist * maxStep; }
    else { pad.x = tx; pad.z = tz; }
  }

  // Sceglie il colpo quando la pallina arriva alla racchetta.
  shot(ball) {
    const L = this.L, p = this.p, rs = p === 0 ? 1 : -1;
    const vin = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
    const topIn = incomingTop(ball);
    const r = Math.random();
    let o;
    if (ball.y > 0.24 && r < 0.6 * L.spin + 0.2) {
      o = { speed: rnd(17, 24) * L.power, top: 250, depth: rnd(1.0, 1.2) };
    } else if (topIn < -350 && r < 0.5) {
      o = { speed: rnd(5, 6.5), top: -rnd(200, 420) * L.spin, depth: rnd(0.65, 0.9) };
    } else if (r < 0.25 * L.spin) {
      o = { speed: rnd(5.5, 7), top: -rnd(250, 500) * L.spin, depth: rnd(0.65, 1.0) };
    } else if (r < 0.65) {
      o = { speed: rnd(8, 12) * L.power, top: rnd(200, 450) * (0.5 + L.spin / 2), depth: rnd(0.9, 1.15) };
    } else {
      o = { speed: rnd(11, 16) * L.power, top: rnd(450, 750) * L.spin, depth: rnd(1.0, 1.2) };
    }
    o.tx = clamp(gauss() * L.aim * 0.6 + rnd(-L.aim, L.aim) * 0.5, -0.62, 0.62) * rs;
    // a volte un colpo con effetto laterale (curva in aria e scarto al rimbalzo)
    o.side = Math.random() < 0.35 * L.spin ? rnd(-1000, 1000) * L.spin * clamp(o.speed / 10, 0.6, 1) : 0;
    o.cork = -o.side * 0.45;
    o.margin = 0.04;
    // sotto pressione (palla veloce, tanto effetto, angolata) a volte si
    // difende alzando la palla: occasione per la schiacciata
    const pressure = (vin > 11 ? 1 : 0) + (Math.abs(topIn) > 600 ? 1 : 0) + (Math.abs(ball.x) > 0.55 ? 1 : 0) + (Math.abs(incomingSide(ball)) > 600 ? 1 : 0);
    let popped = false;
    if (Math.random() < 0.04 + L.pop * pressure * 0.5) {
      o = { speed: rnd(5, 6.5), top: rnd(80, 250), depth: rnd(0.85, 1.15), margin: rnd(0.3, 0.5), side: 0, cork: 0, tx: o.tx * 0.6 };
      popped = true;
    }

    // Probabilità di errore: base + difficoltà del colpo ricevuto
    let pErr = popped ? 0 : L.err;
    if (vin > 13) pErr += (vin - 13) * 0.02;
    if (Math.abs(topIn) > 700) pErr += 0.03;
    if (Math.abs(ball.x) > 0.65) pErr += 0.03;
    if (Math.abs(incomingSide(ball)) > 650) pErr += 0.04;
    let dvy = 0, label = null;
    if (!popped && Math.random() < pErr) {
      const k = Math.random();
      if (k < 0.45) dvy = -rnd(0.7, 1.3);                 // in rete
      else if (k < 0.8) o.depth = rnd(1.5, 1.8);          // lunga
      else o.tx = (Math.random() < 0.5 ? -1 : 1) * rnd(0.85, 1.0); // larga
    }
    if (o.top < -380) label = 'Taglio';
    else if (o.speed > 16.5) label = 'SMASH!';
    else if (Math.abs(o.side) > 500) label = 'Tiro a giro';
    else if (o.top > 600) label = 'Topspin';
    return { o, dvy, label };
  }

  // Anche la CPU serve con la levetta: più è forte, più osa con l'effetto.
  serve(pad) {
    const L = this.L;
    const a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * (0.35 + 0.65 * L.spin);
    const stick = Math.random() < 0.15 ? null : { x: Math.cos(a) * m, y: Math.sin(a) * m };
    return humanServe(pad, stick, this.p);
  }
}
