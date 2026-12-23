// Serpentara Smash — dal gesto al colpo.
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

export const MAX_SIDE = 1100;   // rad/s (~175 giri al secondo)
export const MAX_CORK = 480;
// Schiacciata: si può fare quando la palla dopo il rimbalzo sale oltre 24 cm
// sopra il tavolo, purché la si colpisca prima che ricada (oltre 6 cm).
export const SMASH_APEX = 0.24;
export const SMASH_MIN_Y = 0.06;
export const smashable = (ball, apex) => (apex > SMASH_APEX || ball.y > SMASH_APEX) && ball.y > SMASH_MIN_Y;

// Sceglie il colpo del giocatore umano. Restituisce { o, dvy, label }:
// o = parametri per solveShot (coordinate mondo), dvy = errore verticale
// dovuto all'effetto in arrivo se si colpisce in modo passivo.
export function humanShot(ball, pad, sw, p, ctx = {}) {
  const rs = rightSign(p);
  const { pw, pb, pl } = gestureParts(sw);
  const vin = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
  const topIn = incomingTop(ball);
  const sideIn = incomingSide(ball);
  const bx = ball.x * rs;
  const off = (pad.hitOff !== undefined ? pad.hitOff : ball.x - pad.x) * rs; // palla rispetto alla racchetta
  const block = clamp(0.5 * vin + 2, 5.5, 10);
  const short = Math.abs(ball.z) < 1.0;            // palla corta, vicino alla rete
  let speed, top, depth, margin = 0.035, label = null, kind = 'drive';
  const al = Math.abs(pl);
  // Direzione: dove muovi la racchetta (pl) e con che punto la colpisci (off):
  // col bordo destro della racchetta la palla va a destra, col sinistro a sinistra.
  let tx = clamp(bx * 0.2 + pl * 0.42 + off * 1.5, -0.64, 0.64);

  if (pb > 0.2 && pb < 0.6 && short && pw === 0) {
    // smorzata: tocco leggero all'indietro su una palla corta, la palla
    // muore vicino alla rete e rimbalza due volte
    kind = 'drop';
    speed = 3.2 + pb * 1.2; top = -(260 + pb * 320); depth = 0.3 + pb * 0.18; margin = 0.03;
    label = 'Smorzata';
  } else if (pb > 0.2) {
    // taglio: più tiri indietro, più la palla frena e "galleggia"
    kind = 'chop';
    speed = 4.3 + pb * 1.7; top = -(220 + pb * 560); depth = 0.72 + pb * 0.25; margin = 0.06;
  } else if (smashable(ball, ctx.apex || -1) && pw > 0.35) {
    // schiacciata su palla alta: velocissima, quasi piatta, angoli larghi
    kind = 'smash';
    speed = 17 + (pw - 0.35) * 18; top = 260; depth = 1.08 + pw * 0.08; margin = 0.025;
    tx = clamp(bx * 0.15 + pl * 0.6 + off * 1.5, -0.68, 0.68);
    label = 'SMASH!';
  } else {
    // dal blocco al topspin, senza salti
    speed = block + (16 - block) * pw;
    top = 60 + pw * 900 + Math.max(0, topIn) * 0.2 * (1 - pw);
    depth = 0.95 + pw * 0.2;
  }

  // effetto laterale: la palla parte da un lato e rientra curvando ("a giro");
  // il cavatappi la fa scartare di lato quando rimbalza
  if (kind === 'chop' || kind === 'drop') speed = Math.max(speed, 4.3 + al * 1.6);
  else if (kind === 'drive') speed -= al * 2.5;   // l'effetto toglie un po' di velocità
  // sulle palle lente la stessa rotazione curva di più: la limitiamo un po'
  const sk = clamp(speed / 10, 0.6, 1) * (kind === 'smash' ? 0.35 : kind === 'drop' ? 0.5 : 1);
  let side = -pl * MAX_SIDE * sk, cork = pl * MAX_CORK * sk;

  // Colpo perfetto: palla presa al centro della racchetta, nel punto più alto
  // del rimbalzo, con un gesto deciso. Esce più forte e con più effetto, ma
  // sempre calcolata per cadere dove miri.
  const perfect = !!ctx.perfect && kind !== 'drop';
  if (perfect) {
    speed *= kind === 'chop' ? 1.05 : 1.1;
    top *= 1.22;
    depth = Math.min(depth + 0.03, 1.2);
    label = kind === 'smash' ? 'SMASH!' : 'PERFETTO!';
  }
  const pk = perfect ? 1.18 : 1;

  if (!label) {
    if (al > 0.45 && pb > 0.2) label = 'Taglio laterale';
    else if (al > 0.45 && pw > 0.35) label = 'Tiro a giro';
    else if (al > 0.5) label = 'Effetto laterale';
    else if (pw > 0.5 && topIn > 400) label = 'Controtopspin';
    else if (pw > 0.5) label = 'Topspin';
    else if (pb > 0.6) label = 'Taglio';
  }

  // La Meteora pesa: si riesce solo a tirarla su, e l'altro può schiacciare
  if (ball.sp === 'met') return { o: { tx: clamp(tx, -0.4, 0.4) * rs, depth: 0.85, speed: 5.4, top: 120, side: 0, cork: 0, margin: 0.42 }, dvy: 0, label: 'Palla pesante', kind: 'lob', perfect: false };

  // --- Errori, solo per "cavolate" evidenti -------------------------------
  let err = 0;
  // 1. botta spropositata (ben oltre un topspin deciso): esce lunga,
  //    prima sulle palle basse che su quelle alte
  const g = sw ? sw.fwd : 0, l = sw ? sw.lat : 0;
  const over = Math.max(0, g - (kind === 'smash' ? 36 : 30));
  if (over > 0) { depth += over * (ball.y < 0.12 ? 0.045 : 0.025); if (depth > 1.36) label = 'Troppo forte!'; }
  // 2. gesto laterale esagerato: esce larga
  if (Math.abs(l) > 30) { tx += Math.sign(l) * (Math.abs(l) - 30) * 0.03; if (Math.abs(tx) > 0.74) label = 'Troppo angolata!'; }
  // 3. stecca: la palla presa col bordo della racchetta parte storta, alta e lenta
  const edge = clamp((Math.abs(off) - 0.25) / 0.035, 0, 1);
  if (edge > 0) {
    speed *= 1 - 0.4 * edge;
    tx += Math.sign(off) * edge * 0.45;
    err += edge * 1.1;
    top *= 1 - edge; label = edge > 0.3 ? 'Stecca!' : label;
  }

  // Effetto in arrivo, solo se si colpisce "passivi" (racchetta quasi ferma):
  // il topspin manda la palla lunga, il taglio in rete, l'effetto laterale la
  // devia di lato. Con un gesto deciso lo si annulla.
  if (pk > 1) { side *= pk; cork *= pk; }
  const active = perfect ? 1 : Math.min(1, Math.max(pw, pb, al) * 1.6);
  const passive = 1 - active;
  depth += passive * clamp(topIn, 0, 900) / 900 * 0.45;
  const dvy = -passive * clamp(-topIn, 0, 900) / 900 * 1.4 + err;
  const txIn = passive * clamp(sideIn, -900, 900) / 900 * 0.45;

  return { o: { tx: (tx + txIn) * rs, depth, speed, top, side, cork, margin }, dvy, label, kind, perfect };
}

// Momento e punto giusti per il colpo perfetto (usato anche dal mirino).
export function perfectHit(ball, pad, sw) {
  const { pw, pb, pl } = gestureParts(sw);
  const centre = Math.abs(ball.x - pad.x) < 0.075;
  const timing = Math.abs(ball.vy) < 1.0 && ball.y > 0.06;
  return centre && timing && Math.max(pw, pb, Math.abs(pl)) > 0.3;
}

// Super colpi (modalità Arcade). Si portano in partita in tre e si sceglie quale
// usare al momento; valgono sia nello scambio sia in battuta. "lv" è il livello
// a cui si sbloccano, "text" quello che fanno.
export const SUPERS = [
  { id: 'bolt', name: 'Fulmine', lv: 1, text: 'Velocissimo e radente, dritto in fondo al tavolo.' },
  { id: 'boom', name: 'Boomerang', lv: 1, text: 'Parte larghissimo e rientra con una curva enorme.' },
  { id: 'ghost', name: 'Fantasma', lv: 1, text: 'Passata la rete quasi non si vede più.' },
  { id: 'zig', name: 'Zig zag', lv: 3, text: 'Cambia direzione più volte mentre vola.' },
  { id: 'stop', name: 'Frenata', lv: 5, text: 'Tocca il tavolo e si ferma lì: bisogna correre a rete.' },
  { id: 'turbo', name: 'Turbo', lv: 8, text: 'Arriva piano, poi dopo il rimbalzo scatta.' },
  { id: 'hook', name: 'Gancio', lv: 11, text: 'Al rimbalzo scarta di lato all\'improvviso. Il lato lo scegli tu.' },
  { id: 'mir', name: 'Miraggio', lv: 15, text: 'Arrivano tre palle, ma una sola è vera.' },
  { id: 'met', name: 'Meteora', lv: 20, text: 'Cade a picco. Chi la riprende la rimanda alta: schiaccia.' },
];
export const superOf = (id) => SUPERS.find((s) => s.id === id) || null;
// quello che arriva dalla rete: un super che esiste, "auto" (lo decide il gesto) o niente
export const superKind = (k) => (superOf(k) ? k : k ? 'auto' : '');
export const SUPER_LABELS = Object.fromEntries(SUPERS.map((s) => [s.id, s.name.toUpperCase() + '!']));
// fino al rimbalzo chi riceve non può sapere cosa faranno
export const SURPRISE = new Set(['stop', 'turbo', 'hook', 'met', 'mir']);

const res = (o, sp) => ({ o: { ...o, sp }, dvy: 0, label: SUPER_LABELS[sp], kind: 'super', sp });

export function superShot(ball, sw, p, kind = 'auto') {
  const rs = rightSign(p);
  const { pw, pb, pl } = gestureParts(sw);
  const al = Math.abs(pl);
  const bx = ball.x * rs;
  const sp = superOf(kind) ? kind : pb > 0.2 && pb >= al ? 'ghost' : al > 0.25 && al > pw * 0.6 ? 'boom' : 'bolt';
  // lato: quello del gesto, altrimenti lontano da dove si trova la palla
  const s = al > 0.12 ? Math.sign(pl) : bx > 0 ? -1 : 1;
  const aim = clamp(-bx * 0.5 + pl * 0.55, -0.6, 0.6);
  let o;
  if (sp === 'ghost') o = { speed: 6.2, top: -520, depth: 0.78, side: 0, cork: 0, margin: 0.05, tx: clamp(aim, -0.5, 0.5) };
  // l'effetto laterale enorme la fa partire verso l'esterno e rientrare
  else if (sp === 'boom') o = { speed: 9.5, top: 250, depth: 1.0, side: -s * 2500, cork: s * 350, margin: 0.05, tx: s * 0.42 };
  else if (sp === 'zig') o = { speed: 9.5, top: 420, depth: 1.02, side: -s * 60, cork: 0, margin: 0.05, tx: clamp(aim, -0.5, 0.5) };
  else if (sp === 'stop') o = { speed: 9.5, top: 350, depth: 0.62, side: 0, cork: 0, margin: 0.05, tx: aim };
  else if (sp === 'turbo') o = { speed: 5.6, top: 160, depth: 0.7, side: 0, cork: 0, margin: 0.12, tx: clamp(aim, -0.45, 0.45) };
  else if (sp === 'hook') o = { speed: 9, top: 320, depth: 0.85, side: -s * 260, cork: 0, margin: 0.05, tx: -s * 0.12 };
  else if (sp === 'mir') o = { speed: 11, top: 560, depth: 1.08, side: 0, cork: 0, margin: 0.04, tx: clamp(aim, -0.5, 0.5) };
  else if (sp === 'met') o = { speed: 4.4, top: 120, depth: 0.95, side: 0, cork: 0, margin: 0.75, tx: clamp(aim, -0.4, 0.4) };
  else o = { speed: 30, top: 1000, depth: 1.22, side: 0, cork: 0, margin: 0.015, tx: aim };
  o.tx *= rs;
  return res(o, sp);
}

// In battuta: stessi trucchi, con la mira e la posizione del servizio normale.
export function superServe(pad, stick, p, kind = 'auto') {
  const x = stick ? stick.x : 0, y = stick ? stick.y : 0, rs = rightSign(p), b = humanServe(pad, stick, p).o;
  const sp = superOf(kind) ? kind : y < -0.35 && -y >= Math.abs(x) ? 'ghost' : Math.abs(x) > 0.35 ? 'boom' : 'bolt';
  const s = Math.abs(x) > 0.15 ? Math.sign(x) : pad.x * rs > 0 ? -1 : 1, tx = b.tx, z = { tx, side: 0, cork: 0 };
  return res({
    bolt: { ...z, top: 950, depth: 1.24, own: 1.17 },
    boom: { tx: s * 0.35 * rs, top: 200, depth: 1.0, own: 0.95, side: -s * 2100, cork: s * 420 },
    ghost: { ...z, top: -650, depth: 0.74, own: 0.92 },
    zig: { ...z, top: 260, depth: 1.05, own: 1.0, side: -s * 60 },
    stop: { ...z, top: 300, depth: 0.6, own: 0.95 },
    turbo: { ...z, top: 60, depth: 0.62, own: 0.9 },
    hook: { ...z, tx: -s * 0.1 * rs, top: 260, depth: 0.8, own: 0.95, side: -s * 260 },
    mir: { ...z, top: 420, depth: 1.08, own: 1.0 },
    met: { ...z, top: 60, depth: 0.95, own: 0.8 },
  }[sp], sp);
}

// Servizio: si sceglie l'effetto con una "levetta" (stick, x e y tra -1 e 1)
// tenendo premuto e trascinando, come se si spazzolasse la palla:
//   su (avanti)  -> lungo e veloce, con topspin
//   giù (indietro)-> corto e tagliato: può rimbalzare due volte di là
//   destra/sinistra -> effetto laterale fortissimo: curva in aria e scarta
//                    al rimbalzo
// Le diagonali combinano gli effetti. stick nullo = servizio base.
// La posizione della racchetta sceglie da dove si serve: la palla va in
// diagonale verso l'altro lato del tavolo, l'effetto laterale la sposta.
export const SERVE_Y = 0.28;

export function humanServe(pad, stick, p) {
  const rs = rightSign(p);
  const sx = clamp(pad.x * rs, -0.6, 0.6);
  let x = stick ? stick.x : 0, y = stick ? stick.y : 0;
  const m = Math.hypot(x, y);
  if (m > 1) { x /= m; y /= m; }
  const fw = Math.max(0, y), bk = Math.max(0, -y), al = Math.abs(x);
  const o = {
    depth: 0.88 + fw * 0.37 - bk * 0.5,
    own: 0.95 + fw * 0.22 - bk * 0.06,
    top: 150 + fw * 650 - bk * 1050 - (1 - fw - bk) * al * 120,
    side: -x * 1150,
    cork: x * 420,
  };
  o.tx = clamp(-sx * 0.45 + x * 0.35, -0.6, 0.6) * rs;
  let label = null;
  if (al > 0.45 && bk > 0.35) label = 'Servizio laterale tagliato';
  else if (al > 0.45 && fw > 0.35) label = 'Servizio a giro veloce';
  else if (al > 0.45) label = 'Servizio a effetto';
  else if (bk > 0.6) label = 'Servizio corto tagliato';
  else if (bk > 0.3) label = 'Servizio tagliato';
  else if (fw > 0.6) label = 'Servizio veloce';
  return { o, label };
}

export function serveStart(pad, p, y = 0.2) {
  const back = -dirOf(p);
  const z = clamp(pad.z * back - 0.15, TABLE.HL + 0.08, TABLE.HL + 0.6);
  return { x: clamp(pad.x, -0.6, 0.6), y, z: back * z };
}

// Il servizio è buono se rimbalza prima nel proprio campo e poi di là.
function serveOk(b, p) {
  const s = copyBall(b), ev = [];
  for (let t = 0; t < 3 && ev.length < 2; t += DT) step(s, DT, (ty, sd) => ev.push(ty === 'table' ? sd : -1));
  return ev[0] === p && ev[1] === 1 - p;
}

export function makeServe(pad, p, o, y = SERVE_Y) {
  const s = serveStart(pad, p, P_clampY(y));
  const b0 = { x: s.x, y: s.y, z: s.z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
               roll: false, rollY: 0, still: 0, floorHit: false };
  let b = solveServe(b0, p, o);
  // rete di sicurezza per le combinazioni più estreme: un po' meno effetto
  for (let k = 0; k < 3 && !serveOk(b, p); k++) {
    o = { ...o, top: o.top * 0.75, side: o.side * 0.75, cork: (o.cork || 0) * 0.75 };
    b = solveServe(b0, p, o);
  }
  return b;
}

// Traiettoria prevista di una pallina (per l'anteprima del servizio): punti
// ogni ~20 ms fino al secondo rimbalzo, più un pezzetto dopo per mostrare lo
// scarto. bounces = punti di rimbalzo sul tavolo.
export function tracePath(b, maxBounces = 2, after = 0.12) {
  const s = copyBall(b), pts = [[s.x, s.y, s.z]], bounces = [];
  let tEnd = 2.5, i = 0;
  for (let t = 0; t < tEnd; t += DT, i++) {
    step(s, DT, (ty) => {
      if (ty === 'table') { bounces.push([s.x, s.z]); if (bounces.length >= maxBounces) tEnd = Math.min(tEnd, t + after); }
      else if (ty !== 'net') tEnd = t;
    });
    if (i % 4 === 3) pts.push([s.x, s.y, s.z]);
  }
  pts.push([s.x, s.y, s.z]);
  return { pts, bounces };
}

const P_clampY = (y) => clamp(y === undefined ? SERVE_Y : y, 0.22, 0.4);

export function makeShot(ball, p, o, dvy) {
  // Rete di sicurezza: se un effetto laterale enorme su una palla lenta rende
  // il colpo impossibile da piazzare, si riduce l'effetto (gli errori devono
  // venire solo dalle "cavolate" volute, non dal calcolo).
  let s = solveShot(ball, p, o);
  for (let k = 0; k < 3 && Math.abs(o.tx) < TABLE.HW && o.depth < TABLE.HL && !landsIn(s, p); k++) {
    o = o.sp ? { ...o, tx: o.tx * 0.55, side: k ? -o.side : o.side, speed: Math.min(o.speed, k ? 26 : 30) * (o.sp === 'zig' ? 0.88 : 1), depth: o.depth * 0.95 } : { ...o, side: o.side * 0.5, cork: (o.cork || 0) * 0.5 };
    s = solveShot(ball, p, o);
  }
  if (dvy) s.vy += dvy;
  return s;
}
