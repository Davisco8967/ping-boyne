// Serpentara Smash — progressi del giocatore: livello, gettoni, album, negozio,
// sfide dei luoghi, sfida del giorno, missioni e torneo. Tutto resta sul
// dispositivo (localStorage). I campioni battuti stanno nel profilo.
//
// Niente acquisti e niente estrazioni a pagamento: i gettoni si guadagnano
// giocando e ogni oggetto ha un prezzo fisso o una condizione dichiarata.

import { gameUrl } from './site.js';
import { profile, save as saveProfile } from './profile.js';
import { PLACES, FIRST, placeIndex } from './places.js';
import { CARDS, SERIES, cardById } from './album.js';
import { decorById, one as oneSlot } from './decor.js';
import { dailyOf, dayKey, seedOf } from './replay.js';
import { RARITY, RK, KINDS, ITEMS, LEVELS, DECOR } from './items.js';
export { RARITY, KINDS, ITEMS };
import { PLAY, SEMICERCHIO, NEAR, STREETS, LAWS, GEM, CONSOLE, onStreet, palazzoById } from './palazzi.js';
import { SUPERS } from './shots.js';
import { MEDALS, MED_TOK, MED_LV } from './medals.js';
export { MEDALS, MED_TOK, MED_LV };

const KEY = 'serpentara-progress';
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const cap = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ imprese
// g: gruppo; n: traguardo; v(): a che punto sei. Si controllano da sole dopo
// ogni partita; i gettoni dipendono dalla rarità.
const tot = (k) => state.tot[k] || 0;
const FEAT_TOK = { comune: 15, rara: 40, epica: 120, leggendaria: 300, mitica: 800 };
const Q = (id, g, name, text, r, n, v, more) => ({ id, g, name, text, r: RK[r], n, v, tok: FEAT_TOK[RK[r]], ...more });
export const FEATS = [
  Q('win1', 'Gioco', 'Si comincia', 'Vinci la tua prima partita.', 'c', 1, () => tot('wins')),
  Q('rally10', 'Gioco', 'Dieci colpi', 'Fai uno scambio da 10 colpi in partita.', 'c', 10, () => tot('longest')),
  Q('win50', 'Gioco', 'Presenza fissa', 'Vinci 50 partite.', 'r', 50, () => tot('wins')),
  Q('rally20', 'Gioco', 'Venti colpi', 'Fai uno scambio da 20 colpi in partita.', 'r', 20, () => tot('longest')),
  Q('rally40', 'Gioco', 'Quaranta colpi', 'Fai uno scambio da 40 colpi in partita.', 'e', 40, () => tot('longest')),
  Q('rally75', 'Gioco', 'Non finisce più', 'Fai uno scambio da 75 colpi in partita.', 'l', 75, () => tot('longest')),
  Q('smash8', 'Gioco', 'Mano pesante', 'Fai 8 schiacciate nella stessa partita.', 'r', 8, () => tot('smashM')),
  Q('ace5', 'Gioco', 'Servizio vincente', 'Fai 5 ace nella stessa partita.', 'e', 5, () => tot('aceM')),
  Q('kmh', 'Gioco', 'Autovelox', 'Tira a 100 km/h senza usare il SUPER.', 'e', 100, () => tot('kmh'), { unit: 'km/h' }),
  Q('perf5', 'Gioco', 'Metronomo', 'Fai 5 colpi perfetti di fila in partita.', 'l', 5, () => tot('perfRow')),
  Q('back5', 'Gioco', 'Rimonta', 'Vinci una partita a 11 recuperando 5 punti di svantaggio.', 'e', 5, () => tot('back')),
  Q('velvet', 'Gioco', 'Mano di velluto', 'Batti uno dei campioni più forti (da Nico in poi) senza mai schiacciare.', 'e', 1, () => tot('velvet')),
  Q('champs', 'Campioni', 'Giro completo', `Batti tutti i ${PLACES.length} campioni.`, 'l', PLACES.length, () => PLACES.filter((p, i) => tourStars(i) > 0).length),
  Q('viktor4', 'Campioni', 'Senza storia', 'Batti David lasciandogli al massimo 4 punti.', 'l', 7, () => tot('viktor')),
  Q('viktor0', 'Campioni', 'Undici a zero', 'Batti David 11 a 0.', 'm', 11, () => tot('viktor')),
  Q('stars27', 'Campioni', 'Tutti a tre stelle', 'Prendi 3 stelle con ogni campione.', 'l', PLACES.length * 3, () => PLACES.reduce((a, p, i) => a + tourStars(i), 0)),
  Q('mini27', 'Campioni', 'Specialista', 'Prendi 3 stelle in ogni mini-gioco.', 'l', PLACES.length * 3, () => PLACES.reduce((a, p, i) => a + challengeStars(i), 0)),
  Q('stars54', 'Campioni', 'Tutte le stelle', `Prendi tutte le ${PLACES.length * 6} stelle dei luoghi.`, 'm', PLACES.length * 6, () => totalStars()),
  Q('treno', 'Campioni', 'Macchinista', 'Prendi 3 stelle nel mini-gioco della Ferrovia.', 'e', 3, () => challengeStars(PLACES.findIndex((p) => p.id === 'ferrovia'))),
  Q('console', 'Palazzi', 'Ospite d\'onore', 'Prendi casa al Consolato di Serpentara, o conquistalo.', 'c', 1, () => (owns(CONSOLE) ? 1 : 0)),
  Q('pal5', 'Palazzi', 'Il cortile', 'Conquista 5 palazzi.', 'r', 5, () => palCount()),
  Q('pal25', 'Palazzi', 'Si accendono le luci', 'Conquista 25 palazzi.', 'e', 25, () => palCount()),
  Q('vie5', 'Palazzi', 'Padrone di casa', 'Completa 5 vie che hanno almeno 2 palazzi.', 'e', 5, () => STREETS.filter((v) => onStreet(v).length > 1 && streetCount(v) === onStreet(v).length).length),
  Q('laws', 'Palazzi', 'Regole della casa', 'Vinci almeno una volta con ognuna delle sette regole dei tetti.', 'e', 7, () => Object.keys(state.laws).length),
  Q('grado5', 'Palazzi', 'Ultimo piano', 'Prendi 3 stelle in tutti i palazzi di grado V.', 'm', PLAY.filter((p) => p.grado === 5).length, () => PLAY.filter((p) => p.grado === 5 && palStars(p.id) === 3).length),
  Q('semi', 'Palazzi', 'Tutto il Semicerchio', `Conquista i ${SEMICERCHIO.length} palazzi attorno al Parco Angelo Musco.`, 'l', SEMICERCHIO.length, () => semiCount()),
  Q('palS1', 'Palazzi', 'Tutta la collina', 'Conquista tutti i palazzi di Serpentara 1.', 'l', PLAY.filter((p) => p.zona === 'S1').length, () => PLAY.filter((p) => p.zona === 'S1' && owns(p.id)).length),
  Q('palS2', 'Palazzi', 'Tutto il piano', 'Conquista tutti i palazzi di Serpentara 2.', 'l', PLAY.filter((p) => p.zona === 'S2').length, () => PLAY.filter((p) => p.zona === 'S2' && owns(p.id)).length),
  Q('palAll', 'Palazzi', 'Tutta la Serpentara', `Conquista tutti i ${PLAY.length} palazzi.`, 'm', PLAY.length, () => palCount()),
  Q('pal300', 'Palazzi', 'Tre stelle ovunque', 'Prendi 3 stelle in ogni palazzo.', 'm', PLAY.length * 3, () => PLAY.reduce((a, p) => a + palStars(p.id), 0)),
  Q('notte10', 'Palazzi', 'Fino a tardi', 'Batti 10 ospiti di fila in una serata sul tuo tetto.', 'e', 10, () => state.dif.best),
  Q('cup1', 'Torneo', 'La prima coppa', 'Vinci il Torneo del quartiere.', 'e', 1, () => state.cup.won),
  Q('cup3', 'Torneo', 'Tripletta', 'Vinci il Torneo tre volte.', 'l', 3, () => state.cup.won),
  Q('cupPure', 'Torneo', 'Porta chiusa', 'Vinci il Torneo lasciando al massimo 6 punti in tre partite.', 'm', 1, () => tot('cupPure')),
  Q('on1', 'Online', 'In compagnia', 'Vinci la tua prima partita online.', 'c', 1, () => tot('onW')),
  Q('on25', 'Online', 'Volto noto', 'Vinci 25 partite online.', 'r', 25, () => tot('onW')),
  Q('king1', 'Online', 'Il tavolo è mio', 'Vinci un Re del tavolo con almeno 4 persone.', 'e', 1, () => tot('king')),
  Q('derby5', 'Online', 'Di che parte sei?', 'Vinci 5 Derby dei palazzi.', 'e', 5, () => tot('derby')),
  Q('fcup', 'Online', 'Davanti a tutti', 'Vinci un Torneo tra amici con almeno 6 persone.', 'l', 1, () => tot('fcup')),
  Q('album', 'Collezione', 'Album completo', `Raccogli tutte le ${CARDS.length} figurine.`, 'l', CARDS.length, () => cardCount()),
  Q('days7', 'Collezione', 'Una settimana intera', 'Gioca la sfida del giorno in 7 giorni diversi.', 'r', 7, () => state.days),
  Q('days30', 'Collezione', 'Un mese intero', 'Gioca la sfida del giorno in 30 giorni diversi.', 'e', 30, () => state.days),
  Q('days100', 'Collezione', 'Cento giorni', 'Gioca la sfida del giorno in 100 giorni diversi.', 'l', 100, () => state.days),
  Q('forme', 'Collezione', 'Rastrelliera piena', 'Porta 10 racchette alla forma III.', 'l', 10, () => ITEMS.filter((i) => kindOf(i.id) === 'skin' && has(i) && formOf(i.id) === 3).length),
  Q('medOro', 'Collezione', 'Vetrina d\'oro', 'Porta tutte le medaglie almeno all\'oro.', 'l', MEDALS.length, () => MEDALS.filter((m) => medalOf(m) >= 3).length),
  Q('medMax', 'Collezione', 'Vetrina di diamanti', 'Porta tutte le medaglie al diamante.', 'm', MEDALS.length, () => MEDALS.filter((m) => medalOf(m) >= 5).length),
  Q('tutte', 'Collezione', 'Tutte, proprio tutte', 'Completa ogni altra impresa, segrete comprese.', 'm', 1, () => (FEATS.every((f) => f.id === 'tutte' || state.feats[f.id]) ? 1 : 0)),
  Q('sup1', 'Super', 'Alta tensione', 'Vinci un punto con un super colpo.', 'c', 1, () => tot('sup')),
  Q('sup3', 'Super', 'Tre su tre', 'Usa tutti e tre i tuoi super colpi nella stessa partita.', 'r', 3, () => tot('sup3')),
  Q('supA', 'Super', 'Imprendibile', 'Fai un ace con un super colpo in battuta.', 'e', 1, () => tot('supA')),
  Q('sup9', 'Super', 'Repertorio completo', `Vinci almeno un punto con ognuno dei ${SUPERS.length} super colpi.`, 'l', SUPERS.length, () => SUPERS.filter((s) => state.supK[s.id] > 0).length),
  Q('s170', 'Palazzi', 'Il 170', 'Prendi 3 stelle sul tetto di Via Virgilio Talli 170.', 'l', 3, () => palStars(GEM)),
  // segrete: si scopre cosa chiedono solo dopo averle fatte
  Q('film', 'Segrete', 'Fino ai titoli', 'Guarda tutto il filmato d\'apertura.', 'c', 1, () => tot('film'), { hid: 'C\'è chi salta sempre l\'inizio.' }),
  Q('notte', 'Segrete', 'Ore piccole', 'Vinci una partita tra mezzanotte e le cinque.', 'r', 1, () => tot('notte'), { hid: 'Il quartiere dorme, tu no.' }),
  Q('rete', 'Segrete', 'Tutto calcolato', 'Vinci un punto con una palla che ha toccato la rete.', 'r', 1, () => tot('nets'), { hid: 'A volte serve un po\' di fortuna.' }),
  Q('piuma', 'Segrete', 'Piuma', 'Vinci 10 punti con una smorzata.', 'e', 10, () => tot('drops'), { hid: 'Non sempre vince chi tira forte.' }),
  Q('lunga', 'Segrete', 'Non finiva più', 'Vinci una partita arrivando almeno a 15.', 'e', 15, () => tot('deuce'), { hid: 'Undici punti non sempre bastano.' }),
  Q('trasloco', 'Segrete', 'Scatoloni', 'Cambia casa e conquista di nuovo 10 palazzi.', 'e', 10, () => (state.palE ? palCount() : 0), { hid: 'Si può sempre ricominciare da un\'altra parte.' }),
];
// Medaglie: contano quello che fai da sempre, in cinque gradi (medals.js).
const seen = { get tot() { return state.tot; }, get S() { return { pal: palCount(), stars: totalStars(), night: state.dif.tot, cup: state.cup.won, cards: cardCount(), days: state.days, lv: level().l }; } };
export const medalVal = (m) => Math.floor(m.v(seen.tot, seen.S));
export const medalOf = (m) => { const v = medalVal(m); return m.n.filter((n) => v >= n).length; };
export const medalSum = () => MEDALS.reduce((a, m) => a + Math.min(5, state.med[m.id] || 0), 0);
function checkMedals(r) {
  for (const m of MEDALS) for (let k = (state.med[m.id] || 0) + 1, l = medalOf(m); k <= l; k++) { state.med[m.id] = k; (r.meds || (r.meds = [])).push({ id: m.id, lv: k }); grant(r, MED_TOK[k - 1], MED_TOK[k - 1]); }
}
const FB = new Map(FEATS.map((f) => [f.id, f]));
export const featById = (id) => FB.get(id);
export const featItem = (f) => ITEMS.find((i) => i.feat === f.id);
export const featDone = (id) => !!state.feats[id];
// controlla le imprese: quelle nuove si aggiungono al premio r
export function checkFeats(r = {}, quiet = false) {
  state.tot.palTop = Math.max(tot('palTop'), palCount());
  for (const f of FEATS) if (!state.feats[f.id] && f.v() >= f.n) {
    state.feats[f.id] = 1;
    if (!quiet) { (r.feats || (r.feats = [])).push(f.id); grant(r, f.tok * 0.8, f.tok); }
  }
  checkMedals(r);
  return r;
}
// punti Aura: somma di tutto quello che possiedi
// (una racchetta vale di più man mano che cresce di forma)
export const auraPoints = () => ITEMS.reduce((a, i) => a + (i.free || !has(i) ? 0 : Math.round(RARITY[i.r].aura * (kindOf(i.id) === 'skin' ? 1 + (formOf(i.id) - 1) * 0.5 : 1))), 0);
// ------------------------------------------------------------------ forme
// Le racchette si accendono vincendo: forma I appena presa, poi II e III.
export const formWins = (id) => state.mast[id] || 0;
export function formOf(id) { const it = BY.get(id), n = formWins(id), F = RARITY[it.r].forms; return n >= F[1] ? 3 : n >= F[0] ? 2 : 1; }
// novità da presentare: oggetti appena ottenuti e racchette cresciute di forma
export function takeNew() {
  const out = [];
  for (const i of ITEMS) if (!i.free && has(i) && !state.known[i.id]) { state.known[i.id] = 1; out.push({ it: i }); }
  for (const id of Object.keys(state.mast)) { const f = formOf(id); if (f > (state.forms[id] || 1)) { state.forms[id] = f; if (has(BY.get(id))) out.push({ it: BY.get(id), form: f }); } }
  if (out.length) save();
  return out;
}
// livello minimo per ritirare o comprare un oggetto (0 = nessuno)
export const gateOf = (it) => (it.price || it.feat || it.series ? RARITY[it.r].lv : 0);
export const gated = (it) => level().l < gateOf(it);
// il prossimo traguardo a portata di mano: quello più avanti tra imprese,
// forma della racchetta in uso, campione successivo e nuova rarità
export function nextGoal() {
  const L = level(), out = [], sk = equipped('skin'), f = formOf(sk.id), F = RARITY[sk.r].forms;
  for (const q of FEATS) { const it = featItem(q); if (!featDone(q.id) && !q.hid && q.id !== 'tutte' && RARITY[q.r].lv <= L.l + 2) out.push({ k: Math.min(q.n, q.v()) / q.n, v: Math.min(q.n, q.v()), n: q.n, text: q.name, sub: q.text, it, prize: it.name }); }
  if (f < 3) { const a = f === 1 ? 0 : F[0], b = F[f - 1]; out.push({ k: (formWins(sk.id) - a) / (b - a) + 0.02, v: formWins(sk.id), n: b, text: `${sk.name}, forma ${f === 1 ? 'II' : 'III'}`, sub: 'Vinci con questa racchetta.', it: sk, prize: f === 1 ? 'si accende' : 'forma completa' }); }
  const g = Object.values(RARITY).find((q) => q.lv > L.l); if (g) { const a = Object.values(RARITY).filter((q) => q.lv <= L.l).pop().lv; out.push({ k: (L.l - a) / (g.lv - a), v: L.l, n: g.lv, text: `Livello ${g.lv}`, sub: `Si aprono gli oggetti di rarità ${g.name.toLowerCase()}.`, it: null, prize: `rarità ${g.name.toLowerCase()}`, col: g.col }); }
  const n = PLACES.findIndex((p, i) => placeState(i) === 'open'); if (n >= 0) { const it = ITEMS.find((i) => i.champ === PLACES[n].champ.id); out.push({ k: 0.45, v: 0, n: 1, text: `Batti ${PLACES[n].champ.name}`, sub: PLACES[n].name, it, prize: it.name }); }
  else { const m = nextPlace(); if (placeState(m) !== 'won') { const it = ITEMS.find((i) => i.champ === PLACES[m].champ.id), q = CHAMP_LV[m]; out.push({ k: 0.5 + 0.4 * L.l / q, v: L.l, n: q, text: `Livello ${q}`, sub: `${PLACES[m].champ.name} ti affronta: ${PLACES[m].name}.`, it, prize: it.name }); } }
  return out.sort((a, b) => b.k - a.k)[0] || null;
}
const BY = new Map(ITEMS.map((i) => [i.id, i]));
export const itemById = (id) => BY.get(id);
export const kindOf = (id) => id.split(':')[0];

// ------------------------------------------------------------------ stato
function load(from = null) {
  let p = from ? obj(from) : {};
  if (!from) try { p = obj(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { p = {}; }
  const cards = {}; for (const k of Object.keys(obj(p.cards))) if (cardById(k)) cards[k] = 1;
  const owned = {}; for (const k of Object.keys(obj(p.owned))) if (BY.has(k)) owned[k] = 1;
  const ch = {}; for (const q of PLACES) { const c = obj(obj(p.ch)[q.id]); if (c.best !== undefined) ch[q.id] = { best: Math.max(0, num(c.best)), stars: cap(Math.floor(num(c.stars)), 0, 3) }; }
  const eq = {}; for (const k of KINDS) { const id = obj(p.equip)[k.id]; eq[k.id] = BY.has(id) && kindOf(id) === k.id ? id : `${k.id}:base`; }
  // la racchetta scelta con le versioni precedenti
  if (!p.equip && BY.has('skin:' + profile.skin)) eq.skin = 'skin:' + profile.skin;
  const pal = {}; for (const [k, v] of Object.entries(obj(p.pal))) if (palazzoById(k) && palazzoById(k).play) pal[k] = cap(Math.floor(num(v)), 0, 3);
  const feats = {}; for (const k of Object.keys(obj(p.feats))) if (FEATS.some((f) => f.id === k)) feats[k] = 1;
  const laws = {}; for (const k of Object.keys(obj(p.laws))) if (LAWS[k]) laws[k] = 1;
  const d = obj(p.day), cup = obj(p.cup);
  return {
    xp: Math.max(0, num(p.xp)), tokens: Math.max(0, Math.floor(num(p.tokens))), cards, owned, ch, equip: eq,
    signals: Array.isArray(p.signals) ? [...new Set(p.signals.filter((k) => cardById(k) && !cards[k]))].slice(0, 6) : [],
    day: { key: typeof d.key === 'string' ? d.key : '', best: Math.max(0, num(d.best)), stars: cap(Math.floor(num(d.stars)), 0, 3), m: Array.isArray(d.m) ? d.m.slice(0, 3).map((v) => Math.max(0, num(v))) : [0, 0, 0], got: Array.isArray(d.got) ? d.got.slice(0, 3).map(Boolean) : [false, false, false] },
    days: Math.max(0, Math.floor(num(p.days))),
    cup: { run: cupRun(cup.run), won: Math.max(0, Math.floor(num(cup.won))) },
    tot: { games: 0, wins: 0, smashes: 0, perfects: 0, aces: 0, longest: 0, top: 0, kmh: 0, smashM: 0, aceM: 0, perfRow: 0, back: 0, velvet: 0, viktor: 0, cupPure: 0, siege: 0, sup: 0, arcW: 0, nets: 0, drops: 0, sup3: 0, supA: 0, notte: 0, deuce: 0, film: 0, palTop: 0, onW: 0, king: 0, derby: 0, fcup: 0, ...Object.fromEntries(Object.entries(obj(p.tot)).map(([k, v]) => [k, Math.max(0, num(v))])) },
    court: PLACES.some((q) => q.id === p.court) ? p.court : '', seen: obj(p.seen),
    path: p.path && typeof p.path === 'object' ? { got: obj(p.path.got), off: !!p.path.off } : null,
    roofLaw: LAWS[p.roofLaw] && laws[p.roofLaw] ? p.roofLaw : '',
    decor: { own: Object.fromEntries(Object.keys(obj(obj(p.decor).own)).filter((k) => decorById(k)).map((k) => [k, 1])), on: Array.isArray(obj(p.decor).on) ? oneSlot([...new Set(p.decor.on.filter((k) => decorById(k)))]) : ['luci'] },
    dif: { best: Math.max(0, Math.floor(num(obj(p.dif).best))), tot: Math.max(0, Math.floor(num(obj(p.dif).tot))) },
    supK: Object.fromEntries(SUPERS.map((s) => [s.id, Math.max(0, Math.floor(num(obj(p.supK)[s.id])))])), sup: (Array.isArray(p.sup) ? [...new Set(p.sup)] : []).filter((k) => SUPERS.some((s) => s.id === k)).slice(0, 3),
    med: Object.fromEntries(MEDALS.map((m) => [m.id, cap(Math.floor(num(obj(p.med)[m.id])), 0, 5)])), palE: Math.max(0, Math.floor(num(p.palE))),
    pal, base: pal[p.base] !== undefined ? p.base : Object.keys(pal)[0] || '', feats, laws, known: p.known ? obj(p.known) : null, mast: count(p.mast), forms: count(p.forms), cupPts: Math.max(0, num(p.cupPts)),
  };
}
const count = (o) => { const r = {}; for (const [k, v] of Object.entries(obj(o))) if (BY.has(k) && num(v) > 0) r[k] = Math.floor(num(v)); return r; };
function cupRun(r) {
  r = obj(r);
  // tornei cominciati quando i luoghi erano nove: stessi campioni, posto nuovo
  if (r.n === undefined && Array.isArray(r.draw) && Array.isArray(r.res)) { const up = (v) => (v === -1 ? v : FIRST[v]); r = { ...r, n: PLACES.length, draw: r.draw.map(up), res: r.res.map((l) => (Array.isArray(l) ? l.map(up) : l)) }; }
  const ok = Number.isInteger(r.round) && r.round >= 0 && r.round <= 2 && Array.isArray(r.draw) && r.draw.length === 8 && r.draw.every((v) => Number.isInteger(v) && v >= -1 && v < PLACES.length)
    && new Set(r.draw).size === 8 && r.draw.includes(-1) && Array.isArray(r.res) && r.res.length === r.round
    && r.res.every((l, k) => Array.isArray(l) && l.length === 4 >> k && l.includes(-1) && l.every((v) => r.draw.includes(v)));
  return ok ? r : null;
}
export const state = load();
// salvataggi vecchi: le imprese già compiute valgono, senza presentazione
setTimeout(() => { const r = {}; checkFeats(r, !state.known); if (r.meds) { hooks.meds = r.meds.length; write(); } if (!state.known) { state.known = {}; for (const i of ITEMS) if (has(i)) { state.known[i.id] = 1; if (kindOf(i.id) === 'skin' && state.tot.games) { state.mast[i.id] = RARITY[i.r].forms[0]; state.forms[i.id] = 2; } } } }, 0);
export const hooks = { saved: null };             // avvisa l'account che c'è qualcosa da salvare
function write() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* spazio pieno o modalità privata */ } }
export function save() { write(); if (hooks.saved) hooks.saved(); }
// progressi arrivati dall'account: stesso controllo di quelli sul dispositivo
export function importState(p) { const n = load(p); for (const k of Object.keys(state)) delete state[k]; Object.assign(state, n); if (!state.known) state.known = {}; write(); }

// ------------------------------------------------------------------ prova (account sviluppatore)
// I progressi veri vanno in cassaforte e si gioca su una copia dove si può fare
// di tutto. Finché è aperta non si salva niente sull'account (account.js).
const SAFE = 'serpentara-vero';
let test = false; try { test = !!localStorage.getItem(SAFE); } catch (e) { /* modalità privata */ }
export const testing = () => test;
export function sandbox(on) {
  if (on === test) return test;
  if (on) { try { localStorage.setItem(SAFE, JSON.stringify({ p: state, tour: profile.tour })); } catch (e) { return false; } test = true; openAll(); return true; }
  let o = {}; try { o = obj(JSON.parse(localStorage.getItem(SAFE) || '{}')); localStorage.removeItem(SAFE); } catch (e) { /* */ }
  test = false; importState(obj(o.p)); profile.tour = { ...obj(o.tour) }; saveProfile(); return false;
}
// tutto sbloccato, oppure come chi apre il gioco per la prima volta
export function openAll() {
  if (!test) return; for (const i of ITEMS) if (!i.free) { state.owned[i.id] = 1; if (kindOf(i.id) === 'skin') { state.mast[i.id] = RARITY[i.r].forms[1]; state.forms[i.id] = 3; } }
  for (const f of FEATS) state.feats[f.id] = 1; for (const c of CARDS) state.cards[c.id] = 1; for (const k of Object.keys(LAWS)) state.laws[k] = 1; for (const d of DECOR) state.decor.own[d.id] = 1;
  for (const m of MEDALS) state.med[m.id] = 5; for (const p of PLACES) { state.ch[p.id] = { best: p.game.stars[2], stars: 3 }; profile.tour[p.champ.id] = 3; }
  if (!palCount()) { state.pal[GEM] = 3; state.base = GEM; } state.signals = []; state.known = Object.fromEntries(ITEMS.map((i) => [i.id, 1]));
  state.tokens = Math.max(state.tokens, 99999); let xp = 0; for (let l = 1; l < 60; l++) xp += need(l); state.xp = Math.max(state.xp, xp); saveProfile(); save();
}
export function startOver() { if (!test) return; importState({ known: {}, equip: {} }); profile.tour = {}; saveProfile(); save(); }
export function setLevel(l) { if (!test) return; let xp = 0; for (let k = 1; k < l; k++) xp += need(k); state.xp = xp; save(); }
export function takeAll(stars = 1) { if (!test) return; for (const p of PLAY) state.pal[p.id] = stars; if (!state.base) state.base = GEM; checkFeats(); save(); }
export function addTokens(n) { if (!test) return; state.tokens = Math.max(0, state.tokens + n); save(); }

// ------------------------------------------------------------------ super colpi
export const superOpen = (s) => level().l >= s.lv;
// i tre che si portano in partita: quelli scelti, completati con i primi aperti
export function superSet() { const open = SUPERS.filter(superOpen).map((s) => s.id), l = state.sup.filter((k) => open.includes(k)); for (const k of open) if (l.length < 3 && !l.includes(k)) l.push(k); return l; }
// tocca un super: entra al posto di quello scelto da più tempo
export function superPick(id) { const s = SUPERS.find((q) => q.id === id); if (!s || !superOpen(s)) return false; let l = superSet(); l = l.includes(id) ? l : [...l.slice(1), id]; state.sup = l; save(); return true; }

// ------------------------------------------------------------------ luoghi
const tourStars = (i) => profile.tour[PLACES[i].champ.id] || 0;
export const champStars = (i) => tourStars(i);
export const challengeStars = (i) => (state.ch[PLACES[i].id] || { stars: 0 }).stars;
export const challengeBest = (i) => (state.ch[PLACES[i].id] || { best: 0 }).best;
export const placeStars = (i) => champStars(i) + challengeStars(i);
// Ogni campione ti affronta dopo che hai battuto il precedente e da un certo
// livello in su: così la strada fino alla finale dura quanto il resto del gioco.
export const CHAMP_LV = [1, 1, 3, 5, 8, 10, 11, 14, 17, 21];
export const unlocked = (i) => i === 0 || tourStars(i) > 0 || (tourStars(i - 1) > 0 && level().l >= CHAMP_LV[i]);
// cosa manca per affrontarlo
export const lockText = (i) => (tourStars(i - 1) > 0 ? `${PLACES[i].champ.name} ti affronta dal livello ${CHAMP_LV[i]}` : `Prima batti ${PLACES[i - 1].champ.name} (${PLACES[i - 1].name})`);
export const placeState = (i) => (tourStars(i) > 0 ? 'won' : unlocked(i) ? 'open' : 'locked');
export const totalStars = () => PLACES.reduce((a, p, i) => a + placeStars(i), 0);
export const MAX_STARS = PLACES.length * 6;
export const nextPlace = () => { const i = PLACES.findIndex((p, k) => placeState(k) !== 'won'); return i < 0 ? PLACES.length - 1 : i; };

// ------------------------------------------------------------------ livello
const need = (l) => 80 + 40 * l;                 // esperienza per passare dal livello l al successivo
export function level(xp = state.xp) {
  let l = 1; while (xp >= need(l) && l < 99) { xp -= need(l); l++; }
  return { l, xp: Math.floor(xp), need: need(l), title: LEVELS.filter(([m]) => l >= m).pop()[1] };
}
// Premio: esperienza e gettoni; salendo di livello si ricevono altri gettoni.
function grant(r, xp, tokens) {
  xp = num(xp); tokens = num(tokens);
  const a = level().l;
  state.xp += Math.round(xp); state.tokens += Math.round(tokens);
  r.xp = (r.xp || 0) + Math.round(xp); r.tokens = (r.tokens || 0) + Math.round(tokens);
  const b = level().l;
  if (b > a) { const op = Object.values(RARITY).find((q) => q.lv > a && q.lv <= b); if (op) r.opens = op.id; const t = (b - a) * 25; state.tokens += t; r.tokens += t; r.level = b; }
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
  if (seriesCount(c.s) === seriesTotal(c.s)) { r.series = SERIES.find((s) => s.id === c.s); grant(r, 100, 100); }
  bump('card', 1, r); checkFeats(r);
  save();
  return r;
}

// ------------------------------------------------------------------ negozio
export function has(it) {
  return !!it && (!!it.free || !!state.owned[it.id] || (!!it.champ && (profile.tour[it.champ] || 0) > 0) || (!gated(it) && ((!!it.series && seriesCount(it.series) === seriesTotal(it.series)) || (!!it.feat && !!state.feats[it.feat]))));
}
export function howTo(it) {
  if (it.gift) return 'Si riceve solo in regalo da chi ha fatto il gioco';
  if (it.price) return gated(it) ? `Si compra dal livello ${gateOf(it)}` : `${it.price} gettoni`;
  if (it.champ) { const p = PLACES.find((q) => q.champ.id === it.champ); return `Batti ${p.champ.name} (${p.name})`; }
  if (it.series) return `Completa la serie ${SERIES.find((s) => s.id === it.series).name}`;
  if (it.feat) return featById(it.feat).text;
  return '';
}
export function buy(id) {
  const it = BY.get(id);
  if (!it || !it.price || has(it) || gated(it) || state.tokens < it.price) return false;
  state.tokens -= it.price; state.owned[id] = 1; if (state.known) state.known[id] = 1; save();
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
export { dayKey, seedOf };
const MISSIONS = [
  { id: 'win', n: 1, text: 'Vinci una partita' }, { id: 'win', n: 2, text: 'Vinci due partite' },
  { id: 'smash', n: 5, text: 'Fai 5 schiacciate' }, { id: 'smash', n: 9, text: 'Fai 9 schiacciate' },
  { id: 'rally', n: 10, max: true, text: 'Fai uno scambio da 10 colpi' }, { id: 'rally', n: 16, max: true, text: 'Fai uno scambio da 16 colpi' },
  { id: 'spin', n: 5, text: 'Fai 5 colpi con effetto laterale o tiri a giro' }, { id: 'perfect', n: 3, text: 'Fai 3 colpi perfetti' },
  { id: 'target', n: 20, text: 'Colpisci 20 bersagli nelle sfide' }, { id: 'star', n: 2, text: 'Prendi 2 stelle in una sfida', max: true },
  { id: 'card', n: 1, text: 'Trova una figurina sulla mappa' }, { id: 'speed', n: 85, max: true, text: 'Tira a 85 km/h' }, { id: 'ace', n: 2, text: 'Fai 2 ace' }, { id: 'pal', n: 1, text: 'Conquista un palazzo' }, { id: 'pal', n: 2, text: 'Conquista due palazzi' },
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
  const d = today(); return { ...dailyOf(d.key), best: d.best, stars: d.stars };
}
export function starsFor(i, score) { return PLACES[i].game.stars.filter((s) => score >= s).length; }

// ------------------------------------------------------------------ fine partita
const LEVEL_K = { facile: 0.7, normale: 1, difficile: 1.4 };
// back = svantaggio massimo recuperato, perfRow = colpi perfetti di fila,
// kmh = colpo più veloce senza SUPER, opp = punti lasciati, champ = campione
export function matchDone({ won, lvl = 'normale', stats, longest, spins = 0, firstWin = false, starGain = 0, short = false, back = 0, perfRow = 0, kmh = 0, opp = 11, champ = '', win = 11, arcade = false }) {
  const r = {}, k = (LEVEL_K[lvl] || 1) * (short ? 0.7 : 1), T = state.tot;
  T.games++; if (won) { T.wins++; const id = equipped('skin').id, f = formOf(id); state.mast[id] = formWins(id) + 1; if (formOf(id) > f) r.form = { id, n: formOf(id) }; }
  T.smashes += stats.smashes; T.perfects += stats.perfects; T.aces += stats.aces; T.longest = Math.max(T.longest, longest); T.top = Math.max(T.top, Math.round(stats.top));
  T.kmh = Math.max(T.kmh, Math.round(kmh)); T.smashM = Math.max(T.smashM, stats.smashes); T.aceM = Math.max(T.aceM, stats.aces); T.perfRow = Math.max(T.perfRow, perfRow);
  if (won && win >= 11) T.back = Math.max(T.back, back);
  if (won && champ === 'viktor') T.viktor = Math.max(T.viktor, 11 - opp);
  if (won && champ && lvl === 'difficile' && !stats.smashes) T.velvet = 1;
  if (won && arcade) T.arcW++; T.nets += stats.nets || 0; T.drops += stats.drops || 0; T.supA = Math.max(T.supA, stats.supA || 0); T.sup3 = Math.max(T.sup3, Object.keys(stats.sup || {}).length);
  for (const [k, v] of Object.entries(stats.supW || {})) { T.sup += v; state.supK[k] = (state.supK[k] || 0) + v; }
  if (won && win >= 11) T.deuce = Math.max(T.deuce, opp + 2 >= 15 ? opp + 2 : 0);
  if (won && new Date().getHours() < 5) T.notte = 1;
  grant(r, (won ? 45 : 18) * k + Math.min(20, longest) + starGain * 10, (won ? 18 : 6) * k + starGain * 8 + (firstWin ? 20 : 0));
  bump('win', won ? 1 : 0, r); bump('smash', stats.smashes, r); bump('perfect', stats.perfects, r); bump('ace', stats.aces, r);
  bump('rally', longest, r); bump('speed', Math.round(stats.top), r); bump('spin', spins, r);
  r.signals = addSignals(won ? 2 : 1); checkFeats(r);
  save();
  return r;
}
// partita online: come una normale, con le vittorie online contate a parte
export function onlineDone(won, kind, base) {
  if (won) state.tot.onW++;
  const r = matchDone({ ...base, won, lvl: 'normale' });
  if (kind === 'rank' && won) reward(r, 10, 5);
  return r;
}
// modalità della Stanza finita (n = quante persone la giocavano)
export function partyDone(mode, won, n) {
  const r = {}, T = state.tot, k = 1 + Math.max(0, n - 2) * 0.25;
  if (won) { if (mode === 'king' && n >= 4) T.king++; if (mode === 'derby') T.derby++; if (mode === 'cup' && n >= 6) T.fcup++; }
  reward(r, (won ? 40 : 15) * k, (won ? 15 : 5) * k, won ? 1 : 0); checkFeats(r); save();
  return r;
}
export function challengeDone(i, score, hits) {
  const p = PLACES[i], c = state.ch[p.id] || (state.ch[p.id] = { best: 0, stars: 0 }), s = starsFor(i, score), r = { stars: s, record: score > c.best, gain: Math.max(0, s - c.stars) };
  c.best = Math.max(c.best, score); c.stars = Math.max(c.stars, s);
  grant(r, 14 + s * 8 + r.gain * 12, 4 + s * 3 + r.gain * 10);
  bump('target', hits, r); bump('star', s, r);
  r.signals = addSignals(1); checkFeats(r);
  save();
  return r;
}
export function dailyDone(score, hits, key = today().key) {
  // cominciata prima di mezzanotte e finita dopo: vale come una sfida qualunque
  if (key !== today().key) return challengeDone(dailyOf(key).i, score, hits);
  const d = today(), D = daily(), s = starsFor(D.i, score), r = { stars: s, record: score > d.best, gain: Math.max(0, s - d.stars) };
  if (!d.best && score) state.days++;
  d.best = Math.max(d.best, score); d.stars = Math.max(d.stars, s);
  grant(r, 12 + r.gain * 20, 3 + r.gain * 15);
  bump('target', hits, r); bump('star', s, r);
  if (r.gain) r.signals = addSignals(1);
  checkFeats(r); save();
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
  state.cup.run = { n: PLACES.length, round: 0, draw: [-1, a, c, d, b, f, e, g], res: [] }; state.cupPts = 0;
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
export function cupDone(won, opp = 0) {
  const run = state.cup.run, r = {}; if (!run) return r;
  state.cupPts += opp;
  if (!won) { r.out = ROUNDS[run.round]; grant(r, 10, run.round * 15); state.cup.run = null; save(); return r; }
  const l = cupAlive(), next = [];
  for (let k = 0; k < l.length; k += 2) {
    const [a, b] = [l[k], l[k + 1]];
    if (a === -1 || b === -1) next.push(-1);
    else next.push(Math.random() < 0.5 + (a - b) * 0.07 ? a : b);
  }
  run.res.push(next); run.round++;
  if (run.round === 3) { state.cup.won++; if (state.cupPts <= 6) state.tot.cupPure = 1; state.cup.run = null; r.cup = true; grant(r, 150, 150); }
  else grant(r, 25, 20);
  checkFeats(r); save();
  return r;
}

// ------------------------------------------------------------------ palazzi
// Si comincia scegliendo casa propria; poi si conquistano i palazzi vicini a
// quelli che hai già, giocando sul tetto. Le stelle (1-3) dipendono dai punti
// lasciati a chi difende. state.pal = { codice: stelle } (casa: 0 stelle).
export const owns = (id) => state.pal[id] !== undefined;
export const palStars = (id) => state.pal[id] || 0;
export const palCount = () => Object.keys(state.pal).length;
export const semiCount = () => SEMICERCHIO.filter((p) => owns(p.id)).length;
export const palFloors = () => Object.keys(state.pal).reduce((a, k) => a + palazzoById(k).piani, 0);
export const streetCount = (via) => onStreet(via).filter((p) => owns(p.id)).length;
// home = scegli casa (nessun palazzo ancora), mine, open (attaccabile), far, off
// ------------------------------------------------------------------ il tetto di casa
export const decorNeed = (d) => (!d.need ? 0 : d.need[0] === 'pal' ? Math.max(palCount(), tot('palTop')) : state.dif.best);
export const decorHas = (d) => !!(d.free || state.decor.own[d.id] || (d.need && decorNeed(d) >= d.need[1]));
export function decorBuy(d) { if (!d.price || decorHas(d) || state.tokens < d.price) return false; state.tokens -= d.price; state.decor.own[d.id] = 1; if (!state.decor.on.includes(d.id)) state.decor.on = oneSlot([...state.decor.on, d.id]); save(); return true; }
export function decorToggle(id) { const L = state.decor.on, i = L.indexOf(id); if (i >= 0) L.splice(i, 1); else state.decor.on = oneSlot([...L, id]); save(); }
export function decorClear(slot) { state.decor.on = state.decor.on.filter((id) => decorById(id).slot !== slot); save(); }
export const decorOn = () => DECOR.filter((d) => state.decor.on.includes(d.id) && decorHas(d)).map((d) => d.id);
export function setRoofLaw(id) { state.roofLaw = LAWS[id] && state.laws[id] ? id : ''; save(); }
// serata sul tetto: k = ospiti già battuti prima di questo
export function nightDone(k, won, r = {}) {
  const out = { n: k + (won ? 1 : 0), record: false };
  if (won) { state.dif.tot++; if (out.n > state.dif.best) { state.dif.best = out.n; out.record = true; } grant(r, 10 + k * 4, Math.round((6 + k * 3) * (state.roofLaw ? 1.25 : 1))); }
  checkFeats(r); save(); return out;
}
export function palState(p) {
  if (!p || !p.play) return 'off';
  if (owns(p.id)) return 'mine';
  if (!palCount()) return p.casa ? 'home' : 'far';
  for (const q of NEAR.get(p.id)) if (owns(q)) return 'open';
  return 'far';
}
export const palOpen = () => PLAY.filter((p) => palState(p) === 'open');
export function setHome(id) { const p = palazzoById(id); if (!p || !p.casa || (palCount() && !owns(id))) return false; if (!owns(id)) state.pal[id] = 0; state.base = id; checkFeats(); save(); return true; }
// Si ricomincia da un'altra casa: via i palazzi e le loro stelle, il resto
// rimane. palE conta i traslochi: così un altro dispositivo non li riporta indietro.
export function moveHouse() { state.tot.palTop = Math.max(tot('palTop'), palCount()); state.pal = {}; state.base = ''; state.palE++; save(); }
export const palPrize = (p) => Math.round((12 + p.grado * 10) * (p.gem ? 3 : 1) * (state.palE ? 0.5 : 1));
export function palDone(id, won, opp, r = {}) {
  const p = palazzoById(id), out = { won, first: false, stars: 0, gain: 0 };
  if (!won) { state.tot.siege++; checkFeats(r); save(); return out; }
  out.stars = opp <= Math.floor(p.cpu.win * 0.3) ? 3 : opp <= Math.floor(p.cpu.win * 0.6) ? 2 : 1;
  out.first = !owns(id); out.gain = Math.max(0, out.stars - palStars(id));
  state.pal[id] = Math.max(palStars(id), out.stars);
  if (p.law) state.laws[p.law.id] = 1;
  if (out.first) grant(r, 20 + p.grado * 12, palPrize(p)); if (out.gain) grant(r, out.gain * 8, out.gain * 4 * p.grado);
  // via completata
  const n = onStreet(p.via).length;
  if (out.first && n > 1 && streetCount(p.via) === n) { out.street = p.via; out.streetTok = Math.round((20 + n * 10) * (state.palE ? 0.5 : 1)); grant(r, 40, out.streetTok); }
  bump('pal', out.first ? 1 : 0, r); checkFeats(r); save();
  return out;
}

// ------------------------------------------------------------------ sfida via link
// ?sfida=luogo.seme.punti.nome — stesso mini-gioco e stesse palle. I link di
// prima avevano il numero del luogo al posto del nome.
export function duelLink(i, seed, score, name) {
  const u = gameUrl();
  u.searchParams.set('sfida', [PLACES[i].id, seed.toString(36), score, name.replace(/[.]/g, ' ').slice(0, 14)].join('.'));
  return u.toString();
}
export function parseDuel(q) {
  const m = /^(\d|[a-z]{2,12})\.([0-9a-z]{1,7})\.(\d{1,6})\.(.{0,14})$/.exec(q || '');
  if (!m) return null; const i = /\d/.test(m[1]) ? FIRST[+m[1]] : placeIndex(m[1]); if (!(i >= 0)) return null;
  const seed = parseInt(m[2], 36);
  return seed <= 0xffffffff ? { i, seed, score: +m[3], name: m[4].trim() || 'Un amico' } : null;
}
