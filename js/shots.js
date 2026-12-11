// Ping Boyne — dal gesto al colpo.
//
// Lo "swing" è la velocità della racchetta (m/s) nel riferimento del giocatore:
// fwd > 0 verso la rete, lat > 0 verso destra. Il colpo viene scelto dal gesto,
// poi physics.solveShot calcola la traiettoria reale che arriva sul bersaglio.

import { TABLE, DT, clamp, copyBall, dirOf, incomingTop, incomingSide, solveShot, solveServe, step } from './physics.js';

function landsIn(b, p) {
  const s = copyBall(b);
  let e = null;
  for (let t = 0; t < 2.5 && !e; t += DT) step(s, DT, (ty, sd) => { if (ty !== 'net') e = { ty, sd }; });
  return !!e && e.ty === 'table' && e.sd === 1 - p;
}

const rightSign = (p) => (p === 0 ? 1 : -1);

// Il gesto viene tradotto in tre "ingredienti" che si sommano, come nel ping
// pong vero:
//   pw = spinta in avanti  -> velocità e topspin
//   pb = tirare indietro   -> taglio (backspin)
//   pl = moto laterale     -> effetto laterale (la palla curva in aria) più un
//                             po' di effetto "a cavatappi" (devia al rimbalzo)
// Ogni ingrediente cresce col gesto ma si satura: un gesto più violento non
// manda la palla fuori, dà solo un po' più di effetto.
const sat = (v, k) => 1 - Math.exp(-Math.max(0, v) / k);

export function gestureParts(sw) {
  const g = sw ? sw.fwd : 0, l = sw ? sw.lat : 0;
  return { pw: sat(g, 6), pb: sat(-g - 0.8, 4), pl: Math.sign(l) * sat(Math.abs(l) - 0.8, 5) };
}

export const MAX_SIDE = 850;    // rad/s (~135 giri al secondo)
export const MAX_CORK = 380;

// Sceglie il colpo del giocatore umano. Restituisce { o, dvy, label }:
// o = parametri per solveShot (coordinate mondo), dvy = errore verticale
// dovuto all'effetto in arrivo se si colpisce in modo passivo.
export function humanShot(ball, pad, sw, p) {
  const rs = rightSign(p);
  const { pw, pb, pl } = gestureParts(sw);
  const vin = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
  const topIn = incomingTop(ball);
  const sideIn = incomingSide(ball);
  const bx = ball.x * rs;
  const off = (pad.hitOff !== undefined ? pad.hitOff : ball.x - pad.x) * rs; // palla rispetto alla racchetta
  const block = clamp(0.5 * vin + 2, 5.5, 10);
  let speed, top, depth, margin = 0.035, label = null;
  const al = Math.abs(pl);

  if (pb > 0.2) {
    // taglio: più tiri indietro, più la palla frena e "galleggia"
    speed = 5 + pb * 2.2; top = -(180 + pb * 720); depth = 0.7 + pb * 0.25; margin = 0.06;
  } else if (ball.y > 0.27 && pw > 0.55) {
    // schiacciata su palla alta: veloce e quasi piatta
    speed = 16 + (pw - 0.55) * 22; top = 160; depth = 1.12;
    label = 'Smash!';
  } else {
    // dal blocco al topspin, senza salti
    speed = block + (16 - block) * pw;
    top = 60 + pw * 820 + Math.max(0, topIn) * 0.2 * (1 - pw);
    depth = 0.95 + pw * 0.2;
  }

  // effetto laterale: la palla parte da un lato e rientra curvando; il
  // cavatappi la fa scartare di lato quando rimbalza
  if (pb > 0.2) speed = Math.max(speed, 5 + al * 2);
  else speed -= al * 2;           // l'effetto toglie un po' di velocità
  // sulle palle lente la stessa rotazione curva di più: la limitiamo un po'
  const sk = clamp(speed / 10, 0.6, 1) * (label === 'Smash!' ? 0.4 : 1);
  const side = -pl * MAX_SIDE * sk, cork = pl * MAX_CORK * sk;

  if (!label) {
    if (al > 0.45 && pb > 0.2) label = 'Taglio laterale';
    else if (al > 0.45 && pw > 0.35) label = 'Topspin a effetto';
    else if (al > 0.5) label = 'Effetto laterale';
    else if (pw > 0.5) label = 'Topspin';
    else if (pb > 0.6) label = 'Taglio';
  }

  // Direzione: verso dove muovi la racchetta e con che parte la colpisci.
  let tx = clamp(bx * 0.2 + pl * 0.42 + off * 1.0, -0.62, 0.62);

  // --- Errori, solo per "cavolate" evidenti -------------------------------
  let err = 0;
  // 1. botta spropositata (ben oltre un topspin deciso): esce lunga,
  //    prima sulle palle basse che su quelle alte
  const g = sw ? sw.fwd : 0, l = sw ? sw.lat : 0;
  const over = Math.max(0, g - 25);
  if (over > 0) { depth += over * (ball.y < 0.12 ? 0.045 : 0.025); label = 'Troppo forte!'; }
  // 2. gesto laterale esagerato: esce larga
  if (Math.abs(l) > 25) { tx += Math.sign(l) * (Math.abs(l) - 25) * 0.03; label = 'Troppo angolata!'; }
  // 3. stecca: la palla presa col bordo della racchetta parte storta, alta e lenta
  const edge = clamp((Math.abs(off) - 0.24) / 0.035, 0, 1);
  if (edge > 0) {
    speed *= 1 - 0.4 * edge;
    tx += Math.sign(off) * edge * 0.45;
    err += edge * 1.1;
    top *= 1 - edge; label = edge > 0.3 ? 'Stecca!' : label;
  }

  // Effetto in arrivo, solo se si colpisce "passivi" (racchetta quasi ferma):
  // il topspin manda la palla lunga, il taglio in rete, l'effetto laterale la
  // devia di lato. Con un gesto deciso lo si annulla.
  const active = Math.min(1, Math.max(pw, pb, al) * 1.6);
  const passive = 1 - active;
  depth += passive * clamp(topIn, 0, 900) / 900 * 0.45;
  const dvy = -passive * clamp(-topIn, 0, 900) / 900 * 1.4 + err;
  const txIn = passive * clamp(sideIn, -900, 900) / 900 * 0.45;

  return { o: { tx: (tx + txIn) * rs, depth, speed, top, side, cork, margin }, dvy, label };
}

// Servizio del giocatore umano, dal gesto (o da un clic/tocco = servizio base).
//   avanti  -> lungo e veloce con topspin
//   indietro-> corto e tagliato (può tornare indietro verso la rete)
//   di lato -> effetto laterale fortissimo che curva e scarta al rimbalzo
// Le combinazioni (indietro + lato, avanti + lato) si sommano.
export function humanServe(pad, sw, p) {
  const rs = rightSign(p);
  const { pw, pb, pl } = gestureParts(sw);
  const al = Math.abs(pl);
  const o = {
    depth: 0.85 + pw * 0.38 - pb * 0.33,
    own: 0.95 + pw * 0.2 - pb * 0.05,
    top: 120 + pw * 600 - pb * 900 - (1 - pw - pb) * al * 80,
    side: -pl * 800,
    cork: pl * 220,
  };
  o.tx = clamp(pad.x * rs * 0.25 + pl * 0.4, -0.6, 0.6) * rs;
  let label = null;
  if (al > 0.45 && pb > 0.3) label = 'Servizio laterale tagliato';
  else if (al > 0.45) label = 'Servizio a effetto';
  else if (pb > 0.45) label = 'Servizio tagliato';
  else if (pw > 0.6) label = 'Servizio veloce';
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
  // Rete di sicurezza: se un effetto laterale enorme su una palla lenta rende
  // il colpo impossibile da piazzare, si riduce l'effetto (gli errori devono
  // venire solo dalle "cavolate" volute, non dal calcolo).
  let s = solveShot(ball, p, o);
  for (let k = 0; k < 3 && Math.abs(o.tx) < TABLE.HW && o.depth < TABLE.HL && !landsIn(s, p); k++) {
    o = { ...o, side: o.side * 0.5, cork: (o.cork || 0) * 0.5 };
    s = solveShot(ball, p, o);
  }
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
