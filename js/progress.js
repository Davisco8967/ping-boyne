// Serpentara Smash — progressi del giocatore: livello, gettoni, album, negozio,
// sfide dei luoghi, sfida del giorno, missioni e torneo. Tutto resta sul
// dispositivo (localStorage). I campioni battuti stanno nel profilo.
//
// Niente acquisti e niente estrazioni a pagamento: i gettoni si guadagnano
// giocando e ogni oggetto ha un prezzo fisso o una condizione dichiarata.

import { profile } from './profile.js';
import { PLACES } from './places.js';
import { CARDS, SERIES, cardById } from './album.js';
import { PLAY, NEAR, STREETS, LAWS, onStreet, palazzoById } from './palazzi.js';

const KEY = 'serpentara-progress';
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const cap = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ rarità
// La rarità dice quanto è difficile ottenere un oggetto: non ci sono estrazioni.
// aura = punti di prestigio che l'oggetto aggiunge al profilo.
// Tutto è progressivo:
// - lv = livello da cui quella rarità si può comprare o ritirare. Un'impresa
//   compiuta prima vale lo stesso, ma il suo oggetto aspetta quel livello.
//   Fanno eccezione le racchette dei campioni, che seguono l'ordine della mappa.
// - forms = vittorie con la racchetta in mano per la forma II e la forma III.
export const RARITY = {
  comune: { id: 'comune', name: 'Comune', col: '#a9b4d6', aura: 10, lv: 1, forms: [4, 12] },
  rara: { id: 'rara', name: 'Rara', col: '#38d9ff', aura: 30, lv: 6, forms: [8, 22] },
  epica: { id: 'epica', name: 'Epica', col: '#c26bff', aura: 90, lv: 14, forms: [12, 35] },
  leggendaria: { id: 'leggendaria', name: 'Leggendaria', col: '#ffc53d', aura: 250, lv: 24, forms: [18, 50] },
  mitica: { id: 'mitica', name: 'Mitica', col: '#ff3d6e', aura: 700, lv: 35, forms: [25, 75] },
};
const RK = { c: 'comune', r: 'rara', e: 'epica', l: 'leggendaria', m: 'mitica' };

// ------------------------------------------------------------------ oggetti
// Come si ottengono: free (di serie), champ (campione battuto), price
// (gettoni), series (album completato), feat (impresa compiuta).
export const KINDS = [
  { id: 'skin', name: 'Racchette', one: 'Racchetta' }, { id: 'aura', name: 'Aure', one: 'Aura' }, { id: 'trail', name: 'Scie', one: 'Scia' }, { id: 'ball', name: 'Palline', one: 'Pallina' },
  { id: 'table', name: 'Tavoli', one: 'Tavolo' }, { id: 'joy', name: 'Esultanze', one: 'Esultanza' }, { id: 'title', name: 'Titoli', one: 'Titolo' },
];
const I = (id, name, r, how, text = '') => ({ id, name, r: RK[r], v: id.split(':')[1], text, ...how });
export const ITEMS = [
  I('skin:base', 'Fiamma', 'c', { free: true }, 'La gomma rossa con cui si comincia.'),
  I('skin:s1', 'Serpentara 1', 'c', { price: 180 }, 'Il magenta della collina, con il confine tratteggiato della mappa.'),
  I('skin:s2', 'Serpentara 2', 'c', { price: 220 }, 'Il ciano del piano, con il confine tratteggiato della mappa.'),
  I('skin:ice', 'Vetrata', 'c', { champ: 'leo' }, 'Vetri accesi uno a uno, come la luce che entra in chiesa.'),
  I('skin:jade', 'Mattone', 'c', { champ: 'greta' }, 'I mattoni rosa del Pacinotti con il cemento che si illumina.'),
  I('skin:lime', 'Betulla', 'r', { champ: 'sara' }, 'Corteccia bianca e segni neri, come nel parco.'),
  I('skin:violet', 'Tetti a shed', 'r', { champ: 'kenji' }, 'Il profilo a denti di sega del mercato, in movimento.'),
  I('skin:venom', 'Veleno', 'r', { price: 750 }, 'Cola verde acido, goccia dopo goccia.'),
  I('skin:gold', 'Insegna', 'r', { champ: 'bruno' }, "Un'insegna al neon che ogni tanto sfarfalla."),
  I('skin:steel', 'Binario', 'e', { champ: 'nico' }, 'I binari corrono, i fari del treno pure.'),
  I('skin:rose', 'Palcoscenico', 'e', { champ: 'mira' }, 'Quattro fari che cercano la stella dello spettacolo.'),
  I('skin:coral', 'Codice a barre', 'e', { champ: 'dario' }, 'Passa in cassa: il laser la legge di continuo.'),
  I('skin:skyline', 'Skyline', 'e', { feat: 'pal25' }, 'I palazzi della Serpentara scorrono con le finestre accese.'),
  I('skin:holo', 'Ologramma', 'e', { price: 3200 }, 'Cambia colore a seconda di come la guardi.'),
  I('skin:asfalto', 'Asfalto rovente', 'e', { feat: 'kmh' }, 'Asfalto spaccato con la lava sotto.'),
  I('skin:prism', 'Semicerchio', 'l', { champ: 'viktor' }, 'I nove piani del Semicerchio, con schegge di neon in orbita.'),
  I('skin:vipera', 'Vipera', 'l', { feat: 'palS1' }, 'Squame vere, zanne sul bordo: la Serpentara che morde.'),
  I('skin:notte', 'Notte romana', 'l', { feat: 'stars27' }, 'Una galassia che gira lenta, con le stelle in orbita.'),
  I('skin:oro', 'Oro zecchino', 'l', { feat: 'cup3' }, 'Oro liquido con la corona di raggi. Per chi alza coppe.'),
  I('skin:basilisco', 'Basilisco', 'm', { feat: 'viktor0' }, 'Il re dei serpenti. Ogni tanto apre l\'occhio.'),
  I('skin:zero', 'Punto zero', 'm', { feat: 'palAll' }, 'Un buco nero al centro della Serpentara: si è preso tutto.'),
  I('aura:base', 'Nessuna', 'c', { free: true }, 'Solo la racchetta.'),
  I('aura:anello', 'Anello', 'c', { price: 300 }, 'Un filo di luce che oscilla attorno alla paletta.'),
  I('aura:scintille', 'Scintille', 'r', { feat: 'pal5' }, 'Scintille che scappano dal bordo.'),
  I('aura:orbita', 'Orbita', 'e', { feat: 'rally40' }, 'Tre satelliti su orbite diverse.'),
  I('aura:fiamme', 'Fiamme', 'e', { feat: 'back5' }, 'La racchetta brucia. E tu pure.'),
  I('aura:fulmini', 'Tempesta', 'l', { feat: 'perf5' }, 'Archi elettrici che saltano da un lato all\'altro.'),
  I('aura:serpi', 'Due serpi', 'l', { feat: 'mini27' }, 'Due serpenti di luce salgono dal manico.'),
  I('aura:corona', 'Corona della Serpentara', 'm', { feat: 'pal300' }, 'La corona del re del quartiere. Più di così non c\'è.'),
  I('trail:base', 'Classica', 'c', { free: true }), I('trail:cometa', 'Cometa', 'c', { feat: 'rally10' }, 'Coda larga e piena.'),
  I('trail:doppia', 'Doppia', 'r', { price: 600 }, 'Due nastri paralleli.'), I('trail:scintille', 'Scintille', 'r', { price: 800 }, 'La palla semina scintille.'),
  I('trail:pixel', 'Pixel', 'r', { feat: 'rally20' }, 'Quadretti che restano sospesi, da sala giochi.'),
  I('trail:serpente', 'Serpente', 'e', { series: 'luoghi' }, 'La scia striscia come una biscia.'),
  I('trail:treno', 'Treno notturno', 'e', { feat: 'treno' }, 'Vagoni con i finestrini accesi dietro la palla.'),
  I('trail:fulmine', 'Fulmine', 'e', { price: 2400 }, 'Una saetta che si spezza a ogni istante.'),
  I('trail:spettro', 'Spettro', 'l', { feat: 'rally75' }, 'Tutti i colori della luce, uno dietro l\'altro.'),
  I('trail:elica', 'Elica del Basilisco', 'm', { feat: 'grado5' }, 'Due serpi che si avvitano attorno alla traiettoria.'),
  I('ball:base', 'Bianca', 'c', { free: true }), I('ball:orange', 'Arancio', 'c', { feat: 'win1' }, 'La pallina delle prime vittorie.'), I('ball:lime', 'Lime', 'c', { price: 80 }), I('ball:pink', 'Rosa', 'c', { price: 120 }),
  I('ball:luna', 'Luna', 'r', { price: 650 }, 'Con tutti i crateri.'), I('ball:anguria', 'Cocomero', 'r', { feat: 'smash8' }, 'Fatta per essere schiacciata.'),
  I('ball:disco', 'Stroboscopica', 'e', { feat: 'ace5' }, 'Specchietti e luci: la pista è tua.'), I('ball:magma', 'Magma', 'e', { feat: 'laws' }, 'Appena uscita dal vulcano.'),
  I('ball:occhio', 'Occhio di serpe', 'l', { feat: 'viktor4' }, 'Ti guarda mentre arriva.'), I('ball:stella', 'Stella', 'l', { feat: 'album' }, 'Una stella vera e propria, luminosa.'),
  I('table:base', 'Del luogo', 'c', { free: true, v: '' }), I('table:torneo', 'Blu torneo', 'c', { price: 100 }), I('table:verde', 'Verde classico', 'c', { price: 150 }),
  I('table:griglia', 'Griglia', 'r', { price: 700 }), I('table:cemento', 'Cemento', 'e', { series: 'palazzi' }, 'Cemento a vista con la luce nelle crepe.'),
  I('table:circuito', 'Circuito', 'e', { price: 2200 }, 'Piste e saldature: il tavolo è una scheda madre.'),
  I('table:mappa', 'La Mappa', 'l', { feat: 'palS2' }, 'Le vie vere della Serpentara, al neon sotto la palla.'),
  I('joy:base', 'Onda', 'c', { free: true, v: 'onda' }), I('joy:fuochi', 'Fuochi', 'r', { price: 500 }), I('joy:serpe', 'Spirale', 'r', { price: 600 }),
  I('joy:acuto', 'Acuto', 'e', { series: 'voci' }), I('joy:sipario', 'Sipario', 'e', { series: 'scena' }), I('joy:tuono', 'Tuono', 'e', { price: 2600 }, 'Quattro saette sul campo.'),
  I('joy:coppa', 'Coppa', 'e', { feat: 'cup1' }), I('joy:eclissi', 'Eclissi', 'm', { feat: 'cupPure' }, 'Il campo si spegne, si accende solo il tuo punto.'),
  I('title:base', 'Titolo del livello', 'c', { free: true, v: '' }, 'Il titolo cambia con il tuo livello.'),
  I('title:casa', 'Uno di casa', 'r', { feat: 'days7', v: 'Uno di casa' }), I('title:fisso', 'Presenza fissa', 'r', { feat: 'win50', v: 'Presenza fissa' }), I('title:velluto', 'Mano di velluto', 'e', { feat: 'velvet', v: 'Mano di velluto' }),
  I('title:padrone', 'Padrone di casa', 'e', { feat: 'vie5', v: 'Padrone di casa' }), I('title:campione', 'Campione della Serpentara', 'l', { feat: 'champs', v: 'Campione della Serpentara' }),
  I('title:perfetto', 'Il Perfetto', 'm', { feat: 'stars54', v: 'Il Perfetto' }),
];

// ------------------------------------------------------------------ imprese
// g: gruppo; n: traguardo; v(): a che punto sei. Si controllano da sole dopo
// ogni partita; i gettoni dipendono dalla rarità.
const tot = (k) => state.tot[k] || 0;
const FEAT_TOK = { comune: 15, rara: 40, epica: 120, leggendaria: 300, mitica: 800 };
const Q = (id, g, name, text, r, n, v, more) => ({ id, g, name, text, r: RK[r], n, v, tok: FEAT_TOK[RK[r]], ...more });
export const FEATS = [
  Q('win1', 'Gioco', 'Si comincia', 'Vinci la tua prima partita.', 'c', 1, () => tot('wins')),
  Q('rally10', 'Gioco', 'Dieci colpi', 'Arriva a uno scambio da 10 in partita.', 'c', 10, () => tot('longest')),
  Q('win50', 'Gioco', 'Presenza fissa', 'Vinci 50 partite.', 'r', 50, () => tot('wins')),
  Q('rally20', 'Gioco', 'Venti colpi', 'Arriva a uno scambio da 20 in partita.', 'r', 20, () => tot('longest')),
  Q('rally40', 'Gioco', 'Quaranta colpi', 'Arriva a uno scambio da 40 in partita.', 'e', 40, () => tot('longest')),
  Q('rally75', 'Gioco', 'Infinito', 'Arriva a uno scambio da 75 in partita.', 'l', 75, () => tot('longest')),
  Q('smash8', 'Gioco', 'Demolitore', 'Fai 8 schiacciate in una sola partita.', 'r', 8, () => tot('smashM')),
  Q('ace5', 'Gioco', 'Servizio pesante', 'Fai 5 ace in una sola partita.', 'e', 5, () => tot('aceM')),
  Q('kmh', 'Gioco', 'Autovelox', 'Tira a 100 km/h senza SUPER.', 'e', 100, () => tot('kmh'), { unit: 'km/h' }),
  Q('perf5', 'Gioco', 'Metronomo', 'Cinque colpi perfetti di fila in partita.', 'l', 5, () => tot('perfRow')),
  Q('back5', 'Gioco', 'Non è finita', 'Vinci a 11 dopo essere stato sotto di 5 punti.', 'e', 5, () => tot('back')),
  Q('velvet', 'Gioco', 'Mano di velluto', 'Batti un campione difficile (da Nico in poi) senza schiacciare mai.', 'e', 1, () => tot('velvet')),
  Q('champs', 'Campioni', 'Il re del quartiere', 'Batti tutti e nove i campioni.', 'l', 9, () => PLACES.filter((p, i) => tourStars(i) > 0).length),
  Q('viktor4', 'Campioni', 'Dominio', 'Batti Viktor lasciandogli al massimo 4 punti.', 'l', 7, () => tot('viktor')),
  Q('viktor0', 'Campioni', 'Undici a zero', 'Batti Viktor 11 a 0.', 'm', 11, () => tot('viktor')),
  Q('stars27', 'Campioni', 'Tre stelle a tutti', 'Prendi 3 stelle con tutti i campioni.', 'l', 27, () => PLACES.reduce((a, p, i) => a + tourStars(i), 0)),
  Q('mini27', 'Campioni', 'Specialista', 'Prendi 3 stelle in tutti i mini-giochi.', 'l', 27, () => PLACES.reduce((a, p, i) => a + challengeStars(i), 0)),
  Q('stars54', 'Campioni', 'Perfezione', 'Tutte le 54 stelle dei nove luoghi.', 'm', 54, () => totalStars()),
  Q('treno', 'Campioni', 'Macchinista', 'Prendi 3 stelle nel mini-gioco della Ferrovia.', 'e', 3, () => challengeStars(PLACES.findIndex((p) => p.id === 'ferrovia'))),
  Q('pal5', 'Palazzi', 'Il cortile', 'Conquista 5 palazzi.', 'r', 5, () => palCount()),
  Q('pal25', 'Palazzi', 'Il quartiere si accende', 'Conquista 25 palazzi.', 'e', 25, () => palCount()),
  Q('vie5', 'Palazzi', 'Padrone di casa', 'Completa 5 vie da almeno 2 palazzi.', 'e', 5, () => STREETS.filter((v) => onStreet(v).length > 1 && streetCount(v) === onStreet(v).length).length),
  Q('laws', 'Palazzi', 'Regole della casa', 'Vinci almeno una volta con tutte e sette le regole.', 'e', 7, () => Object.keys(state.laws).length),
  Q('grado5', 'Palazzi', 'Signore delle torri', 'Conquista con 3 stelle tutti i palazzi di grado V.', 'm', PLAY.filter((p) => p.grado === 5).length, () => PLAY.filter((p) => p.grado === 5 && palStars(p.id) === 3).length),
  Q('palS1', 'Palazzi', 'La collina è tua', 'Conquista tutti i palazzi di Serpentara 1.', 'l', PLAY.filter((p) => p.zona === 'S1').length, () => PLAY.filter((p) => p.zona === 'S1' && owns(p.id)).length),
  Q('palS2', 'Palazzi', 'Il piano è tuo', 'Conquista tutti i palazzi di Serpentara 2.', 'l', PLAY.filter((p) => p.zona === 'S2').length, () => PLAY.filter((p) => p.zona === 'S2' && owns(p.id)).length),
  Q('palAll', 'Palazzi', 'Tutta la Serpentara', `Conquista tutti i ${PLAY.length} palazzi.`, 'm', PLAY.length, () => palCount()),
  Q('pal300', 'Palazzi', 'Re della Serpentara', '3 stelle in tutti i palazzi.', 'm', PLAY.length * 3, () => PLAY.reduce((a, p) => a + palStars(p.id), 0)),
  Q('cup1', 'Torneo', 'La coppa', 'Vinci il Torneo del quartiere.', 'e', 1, () => state.cup.won),
  Q('cup3', 'Torneo', 'Tripletta', 'Vinci tre coppe.', 'l', 3, () => state.cup.won),
  Q('cupPure', 'Torneo', 'Imbattibile', 'Vinci una coppa concedendo al massimo 6 punti in tre partite.', 'm', 1, () => tot('cupPure')),
  Q('album', 'Collezione', 'Album completo', `Raccogli tutte le ${CARDS.length} figurine.`, 'l', CARDS.length, () => cardCount()),
  Q('days7', 'Collezione', 'Una di casa', 'Gioca la sfida del giorno in 7 giorni diversi.', 'r', 7, () => state.days),
];
const FB = new Map(FEATS.map((f) => [f.id, f]));
export const featById = (id) => FB.get(id);
export const featItem = (f) => ITEMS.find((i) => i.feat === f.id);
export const featDone = (id) => !!state.feats[id];
// controlla le imprese: quelle nuove si aggiungono al premio r
export function checkFeats(r = {}, quiet = false) {
  for (const f of FEATS) if (!state.feats[f.id] && f.v() >= f.n) {
    state.feats[f.id] = 1;
    if (!quiet) { (r.feats || (r.feats = [])).push(f.id); grant(r, f.tok * 0.8, f.tok); }
  }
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
  for (const q of FEATS) { const it = featItem(q); if (!featDone(q.id) && RARITY[q.r].lv <= L.l + 2) out.push({ k: Math.min(q.n, q.v()) / q.n, v: Math.min(q.n, q.v()), n: q.n, text: q.name, sub: q.text, it, prize: it.name }); }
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
function load() {
  let p = {};
  try { p = obj(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { p = {}; }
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
    tot: { games: 0, wins: 0, smashes: 0, perfects: 0, aces: 0, longest: 0, top: 0, kmh: 0, smashM: 0, aceM: 0, perfRow: 0, back: 0, velvet: 0, viktor: 0, cupPure: 0, siege: 0, ...Object.fromEntries(Object.entries(obj(p.tot)).map(([k, v]) => [k, Math.max(0, num(v))])) },
    court: PLACES.some((q) => q.id === p.court) ? p.court : '', seen: obj(p.seen),
    pal, base: pal[p.base] !== undefined ? p.base : Object.keys(pal)[0] || '', feats, laws, known: p.known ? obj(p.known) : null, mast: count(p.mast), forms: count(p.forms), cupPts: Math.max(0, num(p.cupPts)),
  };
}
const count = (o) => { const r = {}; for (const [k, v] of Object.entries(obj(o))) if (BY.has(k) && num(v) > 0) r[k] = Math.floor(num(v)); return r; };
function cupRun(r) {
  r = obj(r);
  const ok = Number.isInteger(r.round) && r.round >= 0 && r.round <= 2 && Array.isArray(r.draw) && r.draw.length === 8 && r.draw.every((v) => Number.isInteger(v) && v >= -1 && v < PLACES.length)
    && new Set(r.draw).size === 8 && r.draw.includes(-1) && Array.isArray(r.res) && r.res.length === r.round
    && r.res.every((l, k) => Array.isArray(l) && l.length === 4 >> k && l.includes(-1) && l.every((v) => r.draw.includes(v)));
  return ok ? r : null;
}
export const state = load();
// salvataggi vecchi: le imprese già compiute valgono, senza presentazione
setTimeout(() => { checkFeats({}, !state.known); if (!state.known) { state.known = {}; for (const i of ITEMS) if (has(i)) { state.known[i.id] = 1; if (kindOf(i.id) === 'skin' && state.tot.games) { state.mast[i.id] = RARITY[i.r].forms[0]; state.forms[i.id] = 2; } } } }, 0);
export function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* spazio pieno o modalità privata */ } }

// ------------------------------------------------------------------ luoghi
const tourStars = (i) => profile.tour[PLACES[i].champ.id] || 0;
export const champStars = (i) => tourStars(i);
export const challengeStars = (i) => (state.ch[PLACES[i].id] || { stars: 0 }).stars;
export const challengeBest = (i) => (state.ch[PLACES[i].id] || { best: 0 }).best;
export const placeStars = (i) => champStars(i) + challengeStars(i);
// Ogni campione ti affronta dopo che hai battuto il precedente e da un certo
// livello in su: così la strada fino a Viktor dura quanto il resto del gioco.
export const CHAMP_LV = [1, 1, 3, 5, 8, 11, 14, 17, 21];
export const unlocked = (i) => i === 0 || tourStars(i) > 0 || (tourStars(i - 1) > 0 && level().l >= CHAMP_LV[i]);
// cosa manca per affrontarlo
export const lockText = (i) => (tourStars(i - 1) > 0 ? `${PLACES[i].champ.name} ti affronta dal livello ${CHAMP_LV[i]}` : `Prima batti ${PLACES[i - 1].champ.name} (${PLACES[i - 1].name})`);
export const placeState = (i) => (tourStars(i) > 0 ? 'won' : unlocked(i) ? 'open' : 'locked');
export const totalStars = () => PLACES.reduce((a, p, i) => a + placeStars(i), 0);
export const MAX_STARS = PLACES.length * 6;
export const nextPlace = () => { const i = PLACES.findIndex((p, k) => placeState(k) !== 'won'); return i < 0 ? PLACES.length - 1 : i; };

// ------------------------------------------------------------------ livello
const TITLES = [[1, 'Esordiente'], [3, 'Riserva'], [5, 'Titolare'], [8, 'Capitano'], [12, 'Veterano'], [16, 'Campione di zona'], [21, 'Leggenda della Serpentara']];
const need = (l) => 80 + 40 * l;                 // esperienza per passare dal livello l al successivo
export function level(xp = state.xp) {
  let l = 1; while (xp >= need(l) && l < 99) { xp -= need(l); l++; }
  return { l, xp: Math.floor(xp), need: need(l), title: TITLES.filter(([m]) => l >= m).pop()[1] };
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
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function seedOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const MISSIONS = [
  { id: 'win', n: 1, text: 'Vinci una partita' }, { id: 'win', n: 2, text: 'Vinci due partite' },
  { id: 'smash', n: 5, text: 'Fai 5 schiacciate' }, { id: 'smash', n: 9, text: 'Fai 9 schiacciate' },
  { id: 'rally', n: 10, max: true, text: 'Arriva a uno scambio da 10' }, { id: 'rally', n: 16, max: true, text: 'Arriva a uno scambio da 16' },
  { id: 'spin', n: 5, text: 'Fai 5 tiri a giro o colpi con effetto laterale' }, { id: 'perfect', n: 3, text: 'Fai 3 colpi perfetti' },
  { id: 'target', n: 20, text: 'Colpisci 20 bersagli nelle sfide' }, { id: 'star', n: 2, text: 'Prendi 2 stelle in una sfida', max: true },
  { id: 'card', n: 1, text: 'Raccogli una figurina sulla mappa' }, { id: 'speed', n: 85, max: true, text: 'Tira a 85 km/h' }, { id: 'ace', n: 2, text: 'Fai 2 ace' }, { id: 'pal', n: 1, text: 'Conquista un palazzo' }, { id: 'pal', n: 2, text: 'Conquista due palazzi' },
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
// back = svantaggio massimo recuperato, perfRow = colpi perfetti di fila,
// kmh = colpo più veloce senza SUPER, opp = punti lasciati, champ = campione
export function matchDone({ won, lvl = 'normale', stats, longest, spins = 0, firstWin = false, starGain = 0, short = false, back = 0, perfRow = 0, kmh = 0, opp = 11, champ = '', win = 11 }) {
  const r = {}, k = (LEVEL_K[lvl] || 1) * (short ? 0.7 : 1), T = state.tot;
  T.games++; if (won) { T.wins++; const id = equipped('skin').id, f = formOf(id); state.mast[id] = formWins(id) + 1; if (formOf(id) > f) r.form = { id, n: formOf(id) }; }
  T.smashes += stats.smashes; T.perfects += stats.perfects; T.aces += stats.aces; T.longest = Math.max(T.longest, longest); T.top = Math.max(T.top, Math.round(stats.top));
  T.kmh = Math.max(T.kmh, Math.round(kmh)); T.smashM = Math.max(T.smashM, stats.smashes); T.aceM = Math.max(T.aceM, stats.aces); T.perfRow = Math.max(T.perfRow, perfRow);
  if (won && win >= 11) T.back = Math.max(T.back, back);
  if (won && champ === 'viktor') T.viktor = Math.max(T.viktor, 11 - opp);
  if (won && champ && lvl === 'difficile' && !stats.smashes) T.velvet = 1;
  grant(r, (won ? 45 : 18) * k + Math.min(20, longest) + starGain * 10, (won ? 18 : 6) * k + starGain * 8 + (firstWin ? 20 : 0));
  bump('win', won ? 1 : 0, r); bump('smash', stats.smashes, r); bump('perfect', stats.perfects, r); bump('ace', stats.aces, r);
  bump('rally', longest, r); bump('speed', Math.round(stats.top), r); bump('spin', spins, r);
  r.signals = addSignals(won ? 2 : 1); checkFeats(r);
  save();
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
export function dailyDone(score, hits) {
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
  state.cup.run = { round: 0, draw: [-1, a, c, d, b, f, e, g], res: [] }; state.cupPts = 0;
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
export const palFloors = () => Object.keys(state.pal).reduce((a, k) => a + palazzoById(k).piani, 0);
export const streetCount = (via) => onStreet(via).filter((p) => owns(p.id)).length;
// home = scegli casa (nessun palazzo ancora), mine, open (attaccabile), far, off
export function palState(p) {
  if (!p || !p.play) return 'off';
  if (owns(p.id)) return 'mine';
  if (!palCount()) return 'home';
  for (const q of NEAR.get(p.id)) if (owns(q)) return 'open';
  return 'far';
}
export const palOpen = () => PLAY.filter((p) => palState(p) === 'open');
export function setHome(id) { const p = palazzoById(id); if (!p || !p.play || (palCount() && !owns(id))) return false; if (!owns(id)) state.pal[id] = 0; state.base = id; checkFeats(); save(); return true; }
export const palPrize = (p) => 12 + p.grado * 10;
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
  if (out.first && n > 1 && streetCount(p.via) === n) { out.street = p.via; out.streetTok = 20 + n * 10; grant(r, 40, out.streetTok); }
  bump('pal', out.first ? 1 : 0, r); checkFeats(r); save();
  return out;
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
