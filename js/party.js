// Serpentara Smash — le modalità di gruppo della Stanza (da 2 a 8 amici).
//
// Qui ci sono solo le regole: chi gioca adesso, chi tocca dopo, chi ha vinto.
// Niente rete e niente schermo. Lo stato è un oggetto semplice che chi guida la
// stanza manda a tutti (room.js): chiunque può riprendere la guida da lì.
//
//   g = begin(modo, giocatori, opzioni, info, caso)
//   g.m è la prossima partita (o gara); result() la chiude e prepara la dopo;
//   g.end = true quando la modalità è finita e g.champ dice chi ha vinto.

import { PLAY } from './palazzi.js';
import { PLACES } from './places.js';

export const MODES = {
  duel: { name: 'Uno contro uno', min: 2, win: 11, text: 'La sfida classica. Si tiene il conto delle partite vinte, finché ne avete voglia.', how: 'Se siete di più giocano i primi due, gli altri guardano.' },
  king: { name: 'Re del tavolo', min: 2, win: 5, text: 'Chi vince resta, chi perde torna in fila. Il primo che vince 5 partite è il re.', how: 'Partite a 5. Più il re difende il tavolo, più lo sfidante parte avanti: un punto, poi due, poi tre.' },
  derby: { name: 'Derby dei palazzi', min: 2, win: 5, text: 'Serpentara 1 contro Serpentara 2. Cinque palazzi da prendere, ognuno sul suo tetto e con la sua regola.', how: 'Le squadre si fanno da sole, in base a dove hai casa. Vince chi prende tre palazzi.' },
  cup: { name: 'Torneo tra amici', min: 3, win: 7, text: 'Tabellone a eliminazione, una partita alla volta. Gli altri guardano e fanno il tifo.', how: 'Partite a 7. Se siete in numero dispari qualcuno salta il primo turno.' },
  race: { name: 'Gara di mini-giochi', min: 2, win: 0, text: 'Tre mini-giochi, tutti insieme nello stesso momento e con le stesse palle.', how: 'A ogni gara si prendono 5, 3, 2 o 1 punti. Non conta la connessione: ognuno gioca sul suo schermo.' },
};
export const MAX = 8, KING_GOAL = 5, DERBY_NEED = 3, RACES = 3;
export const RACE_PTS = [5, 3, 2, 1, 1, 1, 1, 1];
const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const pick = (a, rnd) => a[Math.min(a.length - 1, Math.floor(rnd() * a.length))];
function shuffle(a, rnd) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// campo della partita: { p: luogo } oppure { b: palazzo, law: regola o '' }
function court(g, host, rnd) {
  const o = g.opt;
  if (o.court === 'tetto') { const h = g.info[host] || {}; if (h.base) return { b: h.base, law: h.law || '', dec: h.dec || '', own: h.own || '' }; }
  if (Number.isInteger(o.court) && PLACES[o.court]) return { p: o.court };
  if (g.mode !== 'cup' && g.court0) return g.court0;
  let i = Math.floor(rnd() * PLACES.length); if (g.lastP === i) i = (i + 1) % PLACES.length;
  g.lastP = i; return g.court0 = { p: i };
}
function match(g, a, b, rnd, extra = {}) {
  let code = ''; for (let i = 0; i < 5; i++) code += pick(CODE, rnd);
  g.m = { n: ++g.n, a, b, code, win: g.opt.win || MODES[g.mode].win, arcade: !!g.opt.arcade, s0: [0, 0], court: extra.court || court(g, a, rnd), ...extra };
}

const home = (i) => ({ base: (i || {}).base || '', law: (i || {}).law || '', dec: (i || {}).dec || '', own: (i || {}).own || '' });
// info: { id: { zona: 'S1'|'S2'|'', base, law } }
export function begin(mode, ids, opt = {}, info = {}, rnd = Math.random) {
  const g = { mode, opt, info: {}, n: 0, m: null, wins: {}, last: null, end: false, champ: null };
  ids = ids.slice(0, MAX);
  for (const id of ids) { g.wins[id] = 0; g.info[id] = home(info[id]); }
  if (mode === 'duel') { g.pair = ids.slice(0, 2); match(g, g.pair[0], g.pair[1], rnd); }
  else if (mode === 'king') { g.queue = shuffle(ids, rnd); g.king = g.queue.shift(); g.streak = 0; g.best = {}; kingNext(g, rnd); }
  else if (mode === 'cup') {
    const s = shuffle(ids, rnd), size = s.length > 4 ? 8 : s.length > 2 ? 4 : 2, slots = Array(size).fill(null);
    // i posti vuoti si spargono nel tabellone: così nessuna partita resta senza giocatori
    const at = size === 8 ? [0, 4, 2, 6, 1, 5, 3, 7] : size === 4 ? [0, 2, 1, 3] : [0, 1];
    s.forEach((id, i) => { slots[at[i]] = id; });
    g.rounds = [slots]; cupNext(g, rnd);
  } else if (mode === 'derby') {
    g.team = {}; const T = [[], []];
    // prima chi ha casa in una delle due parti, poi gli altri dove manca gente
    const want = (id) => ((info[id] || {}).zona === 'S1' ? 0 : (info[id] || {}).zona === 'S2' ? 1 : -1), half = Math.ceil(ids.length / 2);
    const mix = shuffle(ids, rnd);
    for (const id of mix) { const w = want(id); if (w >= 0 && T[w].length < half) T[w].push(id); }
    for (const id of mix) if (!T[0].includes(id) && !T[1].includes(id)) T[T[0].length <= T[1].length ? 0 : 1].push(id);
    while (Math.abs(T[0].length - T[1].length) > 1) { const k = T[0].length > T[1].length ? 0 : 1; T[1 - k].push(T[k].pop()); }
    g.teams = T; g.turn = [0, 0];
    // cinque palazzi, dal più facile al più difficile, un po' da una parte e un po' dall'altra
    const from = shuffle(['S1', 'S2', 'S1', 'S2', pick(['S1', 'S2'], rnd)], rnd), used = new Set();
    g.pal = [1, 2, 3, 4, 5].map((gr, i) => { const l = PLAY.filter((p) => p.grado === gr && !used.has(p.via)), z = l.filter((p) => p.zona === from[i]); const p = pick(z.length ? z : l.length ? l : PLAY, rnd); used.add(p.via); return p.id; });
    g.own = [-1, -1, -1, -1, -1]; derbyNext(g, rnd);
  } else {
    g.pts = {}; for (const id of ids) g.pts[id] = 0;
    // tre giochi diversi (niente due volte lo stesso tipo di bersagli)
    g.games = shuffle(PLACES.map((p, i) => i), rnd).slice(0, RACES); g.table = []; raceNext(g, rnd);
  }
  return g;
}

function kingNext(g, rnd) {
  if (!g.king) g.king = g.queue.shift();
  const c = g.queue[0];
  if (!g.king || !c) return finish(g, g.king ? [g.king] : []);
  // più il re resta al tavolo, più lo sfidante parte avanti
  match(g, g.king, c, rnd, { s0: [0, Math.min(3, g.streak)] });
}
function cupNext(g, rnd) {
  for (;;) {
    const r = g.rounds[g.rounds.length - 1];
    if (r.length === 1) return finish(g, r[0] ? [r[0]] : []);
    if (!g.up) g.up = [];
    for (let k = g.up.length; k < r.length / 2; k++) {
      const a = r[k * 2], b = r[k * 2 + 1];
      if (a && b) { match(g, a, b, rnd, { round: r.length === 2 ? 'Finale' : r.length === 4 ? 'Semifinale' : 'Quarti' }); return; }
      g.up.push(a || b || null);
    }
    g.rounds.push(g.up); g.up = null;
  }
}
function derbyNext(g, rnd) {
  const n = [0, 1].map((t) => g.own.filter((o) => o === t).length);
  for (const t of [0, 1]) if (n[t] >= DERBY_NEED || !g.teams[1 - t].length) return finish(g, g.teams[t], t);
  const k = g.own.indexOf(-1); if (k < 0) return finish(g, g.teams[n[0] > n[1] ? 0 : 1], n[0] > n[1] ? 0 : 1);
  const p = [0, 1].map((t) => g.teams[t][g.turn[t] % g.teams[t].length]);
  match(g, p[0], p[1], rnd, { k, court: { b: g.pal[k], law: '*' } });
}
function raceNext(g, rnd) {
  const r = g.table.length;
  if (r >= g.games.length) { const top = Math.max(...Object.values(g.pts)); return finish(g, Object.keys(g.pts).filter((id) => g.pts[id] === top)); }
  g.m = { n: ++g.n, race: true, i: g.games[r], seed: Math.floor(rnd() * 4294967296), round: r + 1 };
}
function finish(g, ids, team = -1) { g.m = null; g.end = true; g.champ = ids; if (team >= 0) g.champTeam = team; }

// partita finita: w = chi ha vinto, s = [punti di a, punti di b], forfeit = l'altro è andato via
export function result(g, w, s = [0, 0], rnd = Math.random, forfeit = false) {
  const m = g.m; if (!m || m.race || (w !== m.a && w !== m.b)) return false;
  const l = w === m.a ? m.b : m.a;
  g.wins[w] = (g.wins[w] || 0) + 1; g.last = { a: m.a, b: m.b, w, s: [s[0] | 0, s[1] | 0], off: !!forfeit };
  if (g.mode === 'duel') match(g, m.b, m.a, rnd);      // si cambia chi serve per primo
  else if (g.mode === 'king') {
    g.last.crown = w !== g.king;
    if (w === g.king) { g.streak++; g.queue.push(g.queue.shift()); } else { g.queue.shift(); g.queue.push(g.king); g.king = w; g.streak = 1; }
    g.best[w] = Math.max(g.best[w] || 0, g.streak);
    if (g.wins[w] >= KING_GOAL) finish(g, [w]); else kingNext(g, rnd);
  } else if (g.mode === 'cup') { g.up.push(w); g.out = [...(g.out || []), l]; cupNext(g, rnd); }
  else if (g.mode === 'derby') { const t = g.teams[0].includes(w) ? 0 : 1; g.own[m.k] = t; g.last.pal = g.pal[m.k]; g.last.team = t; g.turn[0]++; g.turn[1]++; derbyNext(g, rnd); }
  return true;
}

// gara finita: scores = { id: punteggio }. A pari punteggio, stessi punti.
export function raceResult(g, scores, rnd = Math.random) {
  if (!g.m || !g.m.race) return false;
  const ids = Object.keys(g.pts).filter((id) => scores[id] !== undefined).sort((a, b) => scores[b] - scores[a]);
  const row = { i: g.m.i, r: ids.map((id) => { const k = ids.findIndex((x) => scores[x] === scores[id]); return { id, v: scores[id], p: scores[id] > 0 ? RACE_PTS[k] : 0 }; }) };
  for (const e of row.r) g.pts[e.id] += e.p;
  g.table.push(row); g.last = { race: row }; raceNext(g, rnd);
  return true;
}

// Qualcuno se n'è andato. live = la sua partita era già cominciata: chi resta la vince.
export function drop(g, id, rnd = Math.random, live = false) {
  if (g.end) return;
  const m = g.m, keep = (v) => { g.was = { ...g.was, [id]: v }; };   // se torna ritrova il suo posto
  if (g.mode === 'race') { if (g.pts[id] !== undefined) keep(g.pts[id]); delete g.pts[id]; if (Object.keys(g.pts).length < 2) { const l = Object.keys(g.pts); finish(g, l); } return; }
  const inMatch = m && (m.a === id || m.b === id);
  const other = inMatch ? (m.a === id ? m.b : m.a) : '';
  if (g.mode === 'duel') { if (inMatch && live) { g.wins[other]++; g.last = { a: m.a, b: m.b, w: other, s: [0, 0], off: true }; } if (inMatch || g.pair.includes(id)) finish(g, []); return; }
  if (g.mode === 'king') {
    if (inMatch && live) result(g, other, [0, 0], rnd, true); else if (inMatch) g.last = null;
    g.queue = g.queue.filter((x) => x !== id);
    if (g.king === id) { g.king = null; g.streak = 0; }
    if (inMatch && !g.end && (!live || g.m.a === id || g.m.b === id)) kingNext(g, rnd); return;
  }
  if (g.mode === 'derby') {
    const side = g.teams.findIndex((t) => t.includes(id)); if (side >= 0) keep(side); g.teams = g.teams.map((t) => t.filter((x) => x !== id));
    if (inMatch) { const w = other; if (!live && g.teams.every((t) => t.length)) { g.last = null; derbyNext(g, rnd); } else result(g, w, [0, 0], rnd, true); }
    else if (g.teams.some((t) => !t.length)) derbyNext(g, rnd);
    return;
  }
  // torneo: chi esce perde a tavolino, anche se la sua partita viene dopo
  if (inMatch) { result(g, m.a === id ? m.b : m.a, [0, 0], rnd, true); return; }
  const r = g.rounds[g.rounds.length - 1]; g.rounds[g.rounds.length - 1] = r.map((x) => (x === id ? null : x)); if (g.up) g.up = g.up.map((x) => (x === id ? null : x));
}

// arriva qualcuno a modalità iniziata: entra dove ha senso, altrimenti guarda
// Chi era uscito e torna ritrova vittorie, squadra e punti.
export function enter(g, id, info = {}) {
  if (g.end) return false; const was = (g.was || {})[id];
  if (g.mode === 'king') { if (g.king === id || g.queue.includes(id)) return false; g.queue.push(id); }
  else if (g.mode === 'derby') { if (g.teams.some((t) => t.includes(id))) return false; g.teams[was === 0 || was === 1 ? was : g.teams[0].length <= g.teams[1].length ? 0 : 1].push(id); }
  else if (g.mode === 'race') { if (g.pts[id] !== undefined) return false; g.pts[id] = was || 0; }
  else return false;
  if (g.wins[id] === undefined) g.wins[id] = 0;
  g.info[id] = home(info);
  return true;
}

// salta la partita in corso senza un vincitore (qualcuno non riesce a collegarsi)
export function skip(g, rnd = Math.random) {
  const m = g.m; if (!m) return;
  if (m.race) { raceResult(g, {}, rnd); return; }
  g.last = null;
  if (g.mode === 'king') { g.queue.push(g.queue.shift()); kingNext(g, rnd); } else match(g, m.a, m.b, rnd, { s0: m.s0, court: m.court, round: m.round, k: m.k });
}

// classifica della modalità: [{ id, v, unit }]
export function table(g) {
  const src = g.mode === 'race' ? g.pts : g.wins;
  return Object.keys(src).map((id) => ({ id, v: src[id] })).sort((a, b) => b.v - a.v);
}
