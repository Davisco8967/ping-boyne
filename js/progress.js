// Serpentara Smash — progressi del giocatore: livello, gettoni, album, negozio,
// sfide dei luoghi, sfida del giorno, missioni e torneo. Tutto resta sul
// dispositivo (localStorage). I campioni battuti stanno nel profilo.
//
// Niente acquisti e niente estrazioni a pagamento: i gettoni si guadagnano
// giocando e ogni oggetto del negozio ha un prezzo fisso.

import { profile } from './profile.js';
import { PLACES } from './places.js';
import { CARDS, SERIES, cardById } from './album.js';

const KEY = 'serpentara-progress';
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const cap = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ oggetti
// Come si ottengono: free (di serie), champ (campione battuto), price
// (gettoni), series (album completato), cup (torneo vinto).
export const KINDS = [
  { id: 'skin', name: 'Racchette' }, { id: 'trail', name: 'Scie' }, { id: 'table', name: 'Tavoli' }, { id: 'ball', name: 'Palline' }, { id: 'joy', name: 'Esultanze' },
];
export const ITEMS = [
  { id: 'skin:base', name: 'Fiamma', v: '#ff6a3d', free: true },
  { id: 'skin:ice', name: 'Ghiaccio', v: '#38d9ff', champ: 'leo' },
  { id: 'skin:jade', name: 'Giada', v: '#3dffa0', champ: 'greta' },
  { id: 'skin:lime', name: 'Betulla', v: '#d9ff7a', champ: 'sara' },
  { id: 'skin:violet', name: 'Viola', v: '#b46bff', champ: 'kenji' },
  { id: 'skin:gold', name: 'Oro', v: '#ffc94d', champ: 'bruno' },
  { id: 'skin:steel', name: 'Binario', v: '#dff6ff', champ: 'nico' },
  { id: 'skin:rose', name: 'Rosa', v: '#ff4fd8', champ: 'mira' },
  { id: 'skin:coral', name: 'Corallo', v: '#ff4d6d', champ: 'dario' },
  { id: 'skin:prism', name: 'Prisma', v: 'rainbow', champ: 'viktor' },
  { id: 'skin:s1', name: 'Serpentara 1', v: '#ff3dcb', price: 120 },
  { id: 'skin:s2', name: 'Serpentara 2', v: '#2ef2ff', price: 120 },
  { id: 'skin:venom', name: 'Veleno', v: '#b8ff3c', price: 220 },
  { id: 'trail:base', name: 'Classica', v: 'base', free: true },
  { id: 'trail:cometa', name: 'Cometa', v: 'cometa', price: 100 },
  { id: 'trail:doppia', name: 'Doppia', v: 'doppia', price: 180 },
  { id: 'trail:scintille', name: 'Scintille', v: 'scintille', price: 260 },
  { id: 'trail:serpente', name: 'Serpente', v: 'serpente', series: 'luoghi' },
  { id: 'table:base', name: 'Del luogo', v: '', free: true },
  { id: 'table:torneo', name: 'Blu torneo', v: 'torneo', price: 80 },
  { id: 'table:verde', name: 'Verde classico', v: 'verde', price: 80 },
  { id: 'table:griglia', name: 'Griglia', v: 'griglia', price: 240 },
  { id: 'table:cemento', name: 'Cemento', v: 'cemento', series: 'palazzi' },
  { id: 'ball:base', name: 'Bianca', v: '#ffffff', free: true },
  { id: 'ball:orange', name: 'Arancio', v: '#ffa24d', price: 60 },
  { id: 'ball:lime', name: 'Lime', v: '#d4ff6a', price: 60 },
  { id: 'ball:pink', name: 'Rosa', v: '#ff9be4', price: 60 },
  { id: 'joy:base', name: 'Onda', v: 'onda', free: true },
  { id: 'joy:fuochi', name: 'Fuochi', v: 'fuochi', price: 150 },
  { id: 'joy:serpe', name: 'Spirale', v: 'serpe', price: 200 },
  { id: 'joy:acuto', name: 'Acuto', v: 'acuto', series: 'voci' },
  { id: 'joy:sipario', name: 'Sipario', v: 'sipario', series: 'scena' },
  { id: 'joy:coppa', name: 'Coppa', v: 'coppa', cup: true },
];
const BY = new Map(ITEMS.map((i) => [i.id, i]));
export const itemById = (id) => BY.get(id);
export const kindOf = (id) => id.split(':')[0];

// ------------------------------------------------------------------ stato
function load() {
  let p = {};
  try { p = obj(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { p = {}; }
  const cards = {}; for (const k of Object.keys(obj(p.cards))) if (cardById(k)) cards[k] = 1;
  const owned = {}; for (const k of Object.keys(obj(p.owned))) if (BY.has(k)) owned[k] = 1;
  const ch = {}; for (const q of PLACES) { const c = obj(obj(p.ch)[q.id]); if (c.best !== undefined) ch[q.id] = { best: Math.max(0, num(c.best)), stars: cap(Math.floor(num(c.stars)), 0, 3) }; }
  const eq = {}; for (const k of KINDS) { const id = obj(p.equip)[k.id]; eq[k.id] = BY.has(id) && kindOf(id) === k.id ? id : `${k.id}:base`; }
  // la racchetta scelta con le versioni precedenti
  if (!p.equip && BY.has('skin:' + profile.skin)) eq.skin = 'skin:' + profile.skin;
  const d = obj(p.day), cup = obj(p.cup);
  return {
    xp: Math.max(0, num(p.xp)), tokens: Math.max(0, Math.floor(num(p.tokens))), cards, owned, ch, equip: eq,
    signals: Array.isArray(p.signals) ? [...new Set(p.signals.filter((k) => cardById(k) && !cards[k]))].slice(0, 6) : [],
    day: { key: typeof d.key === 'string' ? d.key : '', best: Math.max(0, num(d.best)), stars: cap(Math.floor(num(d.stars)), 0, 3), m: Array.isArray(d.m) ? d.m.slice(0, 3).map((v) => Math.max(0, num(v))) : [0, 0, 0], got: Array.isArray(d.got) ? d.got.slice(0, 3).map(Boolean) : [false, false, false] },
    days: Math.max(0, Math.floor(num(p.days))),
    cup: { run: cupRun(cup.run), won: Math.max(0, Math.floor(num(cup.won))) },
    tot: { games: 0, wins: 0, smashes: 0, perfects: 0, aces: 0, longest: 0, top: 0, ...Object.fromEntries(Object.entries(obj(p.tot)).map(([k, v]) => [k, Math.max(0, num(v))])) },
    court: PLACES.some((q) => q.id === p.court) ? p.court : '', seen: obj(p.seen),
  };
}
function cupRun(r) {
  r = obj(r);
  const ok = Number.isInteger(r.round) && r.round >= 0 && r.round <= 2 && Array.isArray(r.draw) && r.draw.length === 8 && r.draw.every((v) => Number.isInteger(v) && v >= -1 && v < PLACES.length)
    && new Set(r.draw).size === 8 && r.draw.includes(-1) && Array.isArray(r.res) && r.res.length === r.round
    && r.res.every((l, k) => Array.isArray(l) && l.length === 4 >> k && l.includes(-1) && l.every((v) => r.draw.includes(v)));
  return ok ? r : null;
}
export const state = load();
export function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* spazio pieno o modalità privata */ } }

// ------------------------------------------------------------------ luoghi
const tourStars = (i) => profile.tour[PLACES[i].champ.id] || 0;
export const champStars = (i) => tourStars(i);
export const challengeStars = (i) => (state.ch[PLACES[i].id] || { stars: 0 }).stars;
export const challengeBest = (i) => (state.ch[PLACES[i].id] || { best: 0 }).best;
export const placeStars = (i) => champStars(i) + challengeStars(i);
export const unlocked = (i) => i === 0 || tourStars(i - 1) > 0 || tourStars(i) > 0;
export const placeState = (i) => (tourStars(i) > 0 ? 'won' : unlocked(i) ? 'open' : 'locked');
export const totalStars = () => PLACES.reduce((a, p, i) => a + placeStars(i), 0);
export const MAX_STARS = PLACES.length * 6;
export const nextPlace = () => { const i = PLACES.findIndex((p, k) => placeState(k) === 'open'); return i < 0 ? PLACES.length - 1 : i; };

// ------------------------------------------------------------------ livello
const TITLES = [[1, 'Esordiente'], [3, 'Riserva'], [5, 'Titolare'], [8, 'Capitano'], [12, 'Veterano'], [16, 'Campione di zona'], [21, 'Leggenda della Serpentara']];
const need = (l) => 80 + 40 * l;                 // esperienza per passare dal livello l al successivo
export function level(xp = state.xp) {
  let l = 1; while (xp >= need(l) && l < 99) { xp -= need(l); l++; }
  return { l, xp: Math.floor(xp), need: need(l), title: TITLES.filter(([m]) => l >= m).pop()[1] };
}
// Premio: esperienza e gettoni; salendo di livello si ricevono altri gettoni.
function grant(r, xp, tokens) {
  const a = level().l;
  state.xp += Math.round(xp); state.tokens += Math.round(tokens);
  r.xp = (r.xp || 0) + Math.round(xp); r.tokens = (r.tokens || 0) + Math.round(tokens);
  const b = level().l;
  if (b > a) { const t = (b - a) * 25; state.tokens += t; r.tokens += t; r.level = b; }
  return r;
}

// premio fuori dalle partite (primi passi)
export function reward(r, xp, tokens, signals = 0) { grant(r, xp, tokens); if (signals) r.signals = addSignals(signals); save(); return r; }

// ------------------------------------------------------------------ album
export const cardCount = () => Object.keys(state.cards).length;
export const seriesCount = (s) => CARDS.filter((c) => c.s === s && state.cards[c.id]).length;
export const seriesTotal = (s) => CARDS.filter((c) => c.s === s).length;
// Dopo ogni partita compaiono segnali nuovi sulla mappa (al massimo 6 insieme).
// Le prime figurine sono luoghi e palazzi; quelle rare arrivano più avanti.
export function addSignals(n) {
  const out = [], have = cardCount() + state.signals.length;
  for (let k = 0; k < n && state.signals.length < 6; k++) {
    const free = CARDS.filter((c) => !state.cards[c.id] && !state.signals.includes(c.id));
    const easy = free.filter((c) => !c.rare && (have > 5 || c.s === 'luoghi' || c.s === 'palazzi'));
    const pool = have + k < 10 && easy.length ? easy : free;
    if (!pool.length) break;
    const c = pool[Math.floor(Math.random() * pool.length)];
    state.signals.push(c.id); out.push(c.id);
  }
  return out;
}
export function collectCard(id) {
  const c = cardById(id), r = {};
  state.signals = state.signals.filter((k) => k !== id);
  if (!c || state.cards[id]) { save(); return r; }
  state.cards[id] = 1;
  grant(r, c.rare ? 25 : 12, c.rare ? 25 : 10);
  if (seriesCount(c.s) === seriesTotal(c.s)) { r.series = SERIES.find((s) => s.id === c.s); state.owned[r.series.prize.item] = 1; grant(r, 100, 100); }
  bump('card', 1, r);
  save();
  return r;
}

// ------------------------------------------------------------------ negozio
export function has(it) {
  return !!it && (!!it.free || !!state.owned[it.id] || (!!it.champ && (profile.tour[it.champ] || 0) > 0) || (!!it.series && seriesCount(it.series) === seriesTotal(it.series)) || (!!it.cup && state.cup.won > 0));
}
export function howTo(it) {
  if (it.price) return `${it.price} gettoni`;
  if (it.champ) { const p = PLACES.find((q) => q.champ.id === it.champ); return `Batti ${p.champ.name} (${p.name})`; }
  if (it.series) return `Completa la serie ${SERIES.find((s) => s.id === it.series).name}`;
  if (it.cup) return 'Vinci il Torneo del quartiere';
  return '';
}
export function buy(id) {
  const it = BY.get(id);
  if (!it || !it.price || has(it) || state.tokens < it.price) return false;
  state.tokens -= it.price; state.owned[id] = 1; save();
  return true;
}
export function equip(id) {
  const it = BY.get(id);
  if (!has(it)) return false;
  state.equip[kindOf(id)] = id; save();
  return true;
}
export function equipped(kind) { const it = BY.get(state.equip[kind]); return has(it) ? it : BY.get(`${kind}:base`); }

// ------------------------------------------------------------------ giorno
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function seedOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const MISSIONS = [
  { id: 'win', n: 1, text: 'Vinci una partita' }, { id: 'win', n: 2, text: 'Vinci due partite' },
  { id: 'smash', n: 5, text: 'Fai 5 schiacciate' }, { id: 'smash', n: 9, text: 'Fai 9 schiacciate' },
  { id: 'rally', n: 10, max: true, text: 'Arriva a uno scambio da 10' }, { id: 'rally', n: 16, max: true, text: 'Arriva a uno scambio da 16' },
  { id: 'spin', n: 5, text: 'Fai 5 tiri a giro o colpi con effetto laterale' }, { id: 'perfect', n: 3, text: 'Fai 3 colpi perfetti' },
  { id: 'target', n: 20, text: 'Colpisci 20 bersagli nelle sfide' }, { id: 'star', n: 2, text: 'Prendi 2 stelle in una sfida', max: true },
  { id: 'card', n: 1, text: 'Raccogli una figurina sulla mappa' }, { id: 'speed', n: 85, max: true, text: 'Tira a 85 km/h' }, { id: 'ace', n: 2, text: 'Fai 2 ace' },
];
function today() {
  const k = dayKey();
  if (state.day.key !== k) state.day = { key: k, best: 0, stars: 0, m: [0, 0, 0], got: [false, false, false] };
  return state.day;
}
// tre missioni diverse al giorno, uguali per tutti
export function missions() {
  const d = today(), out = []; let h = seedOf('missioni ' + d.key);
  const pool = MISSIONS.slice();
  for (let i = 0; i < 3; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    const m = pool.splice(h % pool.length, 1)[0];
    for (let j = pool.length - 1; j >= 0; j--) if (pool[j].id === m.id) pool.splice(j, 1);
    out.push({ ...m, i, v: Math.min(m.n, d.m[i] || 0), done: !!d.got[i] });
  }
  return out;
}
export const MISSION_PRIZE = 20;
export function bump(id, v, r = {}) {
  if (!v) return r;
  const d = today();
  for (const m of missions()) {
    if (m.id !== id || m.done) continue;
    d.m[m.i] = m.max ? Math.max(d.m[m.i] || 0, v) : (d.m[m.i] || 0) + v;
    if (d.m[m.i] >= m.n) { d.got[m.i] = true; (r.missions || (r.missions = [])).push(m.text); grant(r, 30, MISSION_PRIZE); }
  }
  return r;
}

// sfida del giorno: un mini-gioco con le stesse palle per tutti
export function daily() {
  const d = today(), h = seedOf('sfida ' + d.key), i = h % PLACES.length;
  return { key: d.key, i, place: PLACES[i], seed: h, best: d.best, stars: d.stars };
}
export function starsFor(i, score) { return PLACES[i].game.stars.filter((s) => score >= s).length; }

// ------------------------------------------------------------------ fine partita
const LEVEL_K = { facile: 0.7, normale: 1, difficile: 1.4 };
export function matchDone({ won, lvl = 'normale', stats, longest, spins = 0, firstWin = false, starGain = 0, short = false }) {
  const r = {}, k = (LEVEL_K[lvl] || 1) * (short ? 0.7 : 1), T = state.tot;
  T.games++; if (won) T.wins++;
  T.smashes += stats.smashes; T.perfects += stats.perfects; T.aces += stats.aces; T.longest = Math.max(T.longest, longest); T.top = Math.max(T.top, Math.round(stats.top));
  grant(r, (won ? 45 : 18) * k + Math.min(20, longest) + starGain * 10, (won ? 18 : 6) * k + starGain * 8 + (firstWin ? 20 : 0));
  bump('win', won ? 1 : 0, r); bump('smash', stats.smashes, r); bump('perfect', stats.perfects, r); bump('ace', stats.aces, r);
  bump('rally', longest, r); bump('speed', Math.round(stats.top), r); bump('spin', spins, r);
  r.signals = addSignals(won ? 2 : 1);
  save();
  return r;
}
export function challengeDone(i, score, hits) {
  const p = PLACES[i], c = state.ch[p.id] || (state.ch[p.id] = { best: 0, stars: 0 }), s = starsFor(i, score), r = { stars: s, record: score > c.best, gain: Math.max(0, s - c.stars) };
  c.best = Math.max(c.best, score); c.stars = Math.max(c.stars, s);
  grant(r, 14 + s * 8 + r.gain * 12, 4 + s * 3 + r.gain * 10);
  bump('target', hits, r); bump('star', s, r);
  r.signals = addSignals(1);
  save();
  return r;
}
export function dailyDone(score, hits) {
  const d = today(), D = daily(), s = starsFor(D.i, score), r = { stars: s, record: score > d.best, gain: Math.max(0, s - d.stars) };
  if (!d.best && score) state.days++;
  d.best = Math.max(d.best, score); d.stars = Math.max(d.stars, s);
  grant(r, 12 + r.gain * 20, 3 + r.gain * 15);
  bump('target', hits, r); bump('star', s, r);
  if (r.gain) r.signals = addSignals(1);
  save();
  return r;
}

// ------------------------------------------------------------------ torneo
// Otto giocatori, tre turni a eliminazione, partite a 7 punti. Il tabellone
// usa gli indici dei campioni; -1 sei tu.
export const CUP_NEED = 4;                       // campioni da battere per iscriversi
export const cupOpen = () => PLACES.filter((p, i) => tourStars(i) > 0).length >= CUP_NEED;
export const ROUNDS = ['Quarti', 'Semifinale', 'Finale'];
export function cupStart() {
  const all = PLACES.map((p, i) => i).sort(() => Math.random() - 0.5).slice(0, 7);
  // i più forti lontani da te: ordine crescente, tu incontri prima i più deboli
  all.sort((a, b) => a - b);
  const [a, b, c, d, e, f, g] = all;
  state.cup.run = { round: 0, draw: [-1, a, c, d, b, f, e, g], res: [] };
  save();
  return state.cup.run;
}
// giocatori rimasti all'inizio di un turno, nell'ordine del tabellone
export function cupAlive(round = state.cup.run.round) {
  let list = state.cup.run.draw.slice();
  for (let k = 0; k < round; k++) list = state.cup.run.res[k].slice();
  return list;
}
export function cupOpponent() { const l = cupAlive(), k = l.indexOf(-1); return l[k ^ 1]; }
export const cupCourt = () => (state.cup.run.round === 2 ? PLACES.length - 1 : cupOpponent());
export function cupDone(won) {
  const run = state.cup.run, r = {}; if (!run) return r;
  if (!won) { r.out = ROUNDS[run.round]; grant(r, 10, run.round * 15); state.cup.run = null; save(); return r; }
  const l = cupAlive(), next = [];
  for (let k = 0; k < l.length; k += 2) {
    const [a, b] = [l[k], l[k + 1]];
    if (a === -1 || b === -1) next.push(-1);
    else next.push(Math.random() < 0.5 + (a - b) * 0.07 ? a : b);
  }
  run.res.push(next); run.round++;
  if (run.round === 3) { state.cup.won++; state.cup.run = null; r.cup = true; grant(r, 150, 150); }
  else grant(r, 25, 20);
  save();
  return r;
}

// ------------------------------------------------------------------ sfida via link
// ?sfida=indice.seme.punti.nome — stesso mini-gioco e stesse palle.
export function duelLink(i, seed, score, name) {
  const u = new URL(location.href); u.search = ''; u.hash = '';
  u.searchParams.set('sfida', [i, seed.toString(36), score, name.replace(/[.]/g, ' ').slice(0, 14)].join('.'));
  return u.toString();
}
export function parseDuel(q) {
  const m = /^(\d)\.([0-9a-z]{1,7})\.(\d{1,6})\.(.{0,14})$/.exec(q || '');
  if (!m || +m[1] >= PLACES.length) return null;
  const seed = parseInt(m[2], 36);
  return seed <= 0xffffffff ? { i: +m[1], seed, score: +m[3], name: m[4].trim() || 'Un amico' } : null;
}
