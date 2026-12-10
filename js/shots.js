// Ping Boyne — dal gesto al colpo.
//
// Lo "swing" è la velocità della racchetta (m/s) nel riferimento del giocatore:
// fwd > 0 verso la rete, lat > 0 verso destra. Il colpo viene scelto dal gesto,
// poi physics.solveShot calcola la traiettoria reale che arriva sul bersaglio.

import { TABLE, clamp, dirOf, incomingTop, solveShot, solveServe } from './physics.js';

const rightSign = (p) => (p === 0 ? 1 : -1);

// Sceglie il colpo del giocatore umano. Restituisce { o, dvy, label }:
// o = parametri per solveShot (coordinate mondo), dvy = errore verticale
// dovuto all'effetto in arrivo se si colpisce in modo passivo.
export function humanShot(ball, pad, sw, p) {
  const rs = rightSign(p);
  const g = sw.fwd, lat = sw.lat;
  const vin = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
  const topIn = incomingTop(ball);
  const bx = ball.x * rs, px = pad.x * rs;
  let speed, top, depth, margin = 0.035, label = null;

  if (g < -1.2) {                       // tira indietro: taglio
    const k = Math.min(-g, 8);
    speed = 5 + k * 0.3; top = -(220 + k * 50); depth = 0.7 + k * 0.04; margin = 0.06;
    if (k > 2.5) label = 'Taglio';
  } else if (g < 1.5) {                 // racchetta quasi ferma: blocco
    speed = clamp(0.55 * vin + 2, 5.5, 12);
    top = 60 + Math.max(0, topIn) * 0.25; depth = 0.95;
  } else if (ball.y > 0.27 && g > 4.5) { // palla alta e gesto deciso: schiacciata
    speed = Math.min(17 + (g - 4.5) * 0.9, 27); top = 150; depth = 1.15;
    label = 'Smash!';
  } else if (g < 5.5) {                 // spinta in avanti: drive
    speed = 8 + (g - 1.5) * 1.3; top = 250 + (g - 1.5) * 70; depth = 1.0 + (g - 1.5) * 0.03;
  } else {                              // gesto ampio: topspin
    speed = Math.min(13 + (g - 5.5) * 0.6, 19); top = Math.min(560 + (g - 5.5) * 40, 820); depth = 1.15;
    label = 'Topspin';
  }
  // troppa forza: la palla esce lunga
  if (g > 15) depth += (g - 15) * 0.09;

  // Direzione: dove sposti la racchetta e con che parte la colpisci.
  let tx = bx * 0.25 + lat * 0.15 + (bx - px) * 1.2;
  tx = clamp(tx, -0.63, 0.63);
  if (Math.abs(lat) > 8) tx += Math.sign(lat) * (Math.abs(lat) - 8) * 0.05; // troppo angolato
  const side = clamp(-lat * 50, -380, 380);
  if (!label && Math.abs(side) > 220) label = 'Effetto';

  // Effetto in arrivo: se si colpisce "passivi" il topspin fa uscire la palla
  // alta e lunga, il taglio la manda in rete.
  const active = clamp((Math.abs(g) - 0.6) / 3, 0, 1);
  const passive = 1 - active;
  depth += passive * clamp(topIn, 0, 800) / 800 * 0.3;
  const dvy = -passive * clamp(-topIn, 0, 800) / 800 * 1.3;

  return { o: { tx: tx * rs, depth, speed, top, side, margin }, dvy, label };
}

// Servizio del giocatore umano, dal gesto (o da un clic/tocco = servizio base).
export function humanServe(pad, sw, p) {
  const rs = rightSign(p);
  const g = sw ? sw.fwd : 0, lat = sw ? sw.lat : 0;
  let o, label = null;
  if (g > 2.5) {
    const k = Math.min(g - 2.5, 7);
    o = { depth: 1.12 + k * 0.025, top: 260 + k * 40, own: 1.1 };
    if (k > 3) label = 'Servizio veloce';
  } else if (g < -2.5) {
    const k = Math.min(-g - 2.5, 7);
    o = { depth: 0.55, top: -(320 + k * 40), own: 0.95 };
    label = 'Servizio tagliato';
  } else {
    o = { depth: 0.85, top: 150, own: 0.95 };
  }
  o.tx = clamp(pad.x * rs * 0.3 + lat * 0.12, -0.6, 0.6) * rs;
  o.side = clamp(-lat * 45, -350, 350);
  return { o, label };
}

export function serveStart(pad, p, y = 0.2) {
  const back = -dirOf(p);
  const z = clamp(pad.z * back - 0.15, TABLE.HL + 0.08, TABLE.HL + 0.6);
  return { x: clamp(pad.x, -0.6, 0.6), y, z: back * z };
}

export function makeServe(pad, p, o, y) {
  const s = serveStart(pad, p, P_clampY(y));
  const b0 = { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
               roll: false, rollY: 0, still: 0, floorHit: false };
  return solveServe(b0, p, o);
}

const P_clampY = (y) => clamp(y === undefined ? 0.26 : y, 0.22, 0.4);

export function makeShot(ball, p, o, dvy) {
  const s = solveShot(ball, p, o);
  if (dvy) s.vy += dvy;
  return s;
}

export function shotLabelFor(o) {
  if (o.top < -400) return 'Taglio';
  if (o.speed > 17) return 'Smash!';
  if (o.top > 600) return 'Topspin';
  if (Math.abs(o.side) > 220) return 'Effetto';
  return null;
}
