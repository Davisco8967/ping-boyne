// Serpentara Smash — progressi del giocatore: livello, gettoni, album, negozio,
// sfide dei luoghi, sfida del giorno, missioni e torneo. Tutto resta sul
// dispositivo (localStorage). I campioni battuti stanno nel profilo.
//
// Niente acquisti e niente estrazioni a pagamento: i gettoni si guadagnano
// giocando e ogni oggetto ha un prezzo fisso o una condizione dichiarata.

import { profile } from './profile.js';
import { PLACES } from './places.js';
import { CARDS, SERIES, cardById } from './album.js';
import { DECOR, decorById } from './decor.js';
import { PLAY, SEMICERCHIO, NEAR, STREETS, LAWS, onStreet, palazzoById } from './palazzi.js';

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
  I('skin:base', 'Fiamma', 'c', { free: true }, 'La gomma rossa classica, quella con cui cominciano tutti.'),
  I('skin:s1', 'Serpentara 1', 'c', { price: 180 }, 'Magenta, come la parte in collina sulla mappa.'),
  I('skin:s2', 'Serpentara 2', 'c', { price: 220 }, 'Ciano, come la parte in piano sulla mappa.'),
  I('skin:ice', 'Vetrata', 'c', { champ: 'leo' }, 'Vetri colorati che si accendono uno alla volta.'),
  I('skin:jade', 'Mattone', 'c', { champ: 'greta' }, 'Un muro di mattoni, come al Pacinotti, con la luce tra uno e l\'altro.'),
  I('skin:lime', 'Betulla', 'r', { champ: 'sara' }, 'Corteccia bianca con i segni neri, come al parco.'),
  I('skin:violet', 'Tetti del mercato', 'r', { champ: 'kenji' }, 'Il profilo dei tetti del mercato, che scorre piano.'),
  I('skin:venom', 'Vernice', 'r', { price: 750 }, 'Vernice fluo che cola goccia dopo goccia, come un murale ancora fresco.'),
  I('skin:gold', 'Insegna', 'r', { champ: 'bruno' }, 'Un\'insegna al neon che ogni tanto sfarfalla.'),
  I('skin:steel', 'Binario', 'e', { champ: 'nico' }, 'I binari scorrono sotto i fari di un treno.'),
  I('skin:rose', 'Palcoscenico', 'e', { champ: 'mira' }, 'Quattro fari da teatro che si muovono sulla gomma.'),
  I('skin:coral', 'Codice a barre', 'e', { champ: 'dario' }, 'Un codice a barre con il laser che lo legge di continuo.'),
  I('skin:skyline', 'Skyline', 'e', { feat: 'pal25' }, 'I palazzi del quartiere che scorrono, con le finestre accese.'),
  I('skin:holo', 'Ologramma', 'e', { price: 3200 }, 'Cambia colore a seconda di come la inclini.'),
  I('skin:asfalto', 'Asfalto rovente', 'e', { feat: 'kmh' }, 'Asfalto crepato, con la lava che si vede sotto.'),
  I('skin:prism', 'Semicerchio', 'l', { champ: 'viktor' }, 'Nove piani accesi, come il palazzo, con schegge di neon attorno.'),
  I('skin:vipera', 'Corazza', 'l', { feat: 'palS1' }, 'Placche esagonali con la luce che corre nelle fessure, e punte su tutto il bordo.'),
  I('skin:notte', 'Notte d\'agosto', 'l', { feat: 'stars27' }, 'Un cielo pieno di stelle che gira lentamente.'),
  I('skin:oro', 'Oro zecchino', 'l', { feat: 'cup3' }, 'Oro liquido con una corona di raggi.'),
  I('skin:basilisco', 'Reattore', 'm', { feat: 'viktor0' }, 'Tre anelli che girano attorno a un nucleo acceso. Ogni tanto scarica.'),
  I('skin:zero', 'Punto zero', 'm', { feat: 'palAll' }, 'Un buco nero che piega la luce tutto intorno.'),
  I('aura:base', 'Nessuna', 'c', { free: true }, 'Solo la racchetta, senza niente attorno.'),
  I('aura:anello', 'Anello', 'c', { price: 300 }, 'Un filo di luce che oscilla attorno alla paletta.'),
  I('aura:scintille', 'Scintille', 'r', { feat: 'pal5' }, 'Piccole scintille che partono dal bordo.'),
  I('aura:orbita', 'Orbita', 'e', { feat: 'rally40' }, 'Tre satelliti che le girano attorno.'),
  I('aura:fiamme', 'Fiamme', 'e', { feat: 'back5' }, 'Il fuoco segue tutto il bordo della racchetta.'),
  I('aura:fulmini', 'Tempesta', 'l', { feat: 'perf5' }, 'Scariche elettriche che saltano da un lato all\'altro.'),
  I('aura:serpi', 'Vortice', 'l', { feat: 'mini27' }, 'Bracci di luce che girano attorno alla racchetta come una galassia.'),
  I('aura:corona', 'Corona della Serpentara', 'm', { feat: 'pal300' }, 'Una corona di luce sopra la racchetta. È la più difficile da avere.'),
  I('trail:base', 'Classica', 'c', { free: true }, 'La scia normale, colorata in base all\'effetto.'), I('trail:cometa', 'Cometa', 'c', { feat: 'rally10' }, 'Una coda larga e piena.'),
  I('trail:doppia', 'Doppia', 'r', { price: 600 }, 'Due nastri che corrono paralleli.'), I('trail:scintille', 'Scintille', 'r', { price: 800 }, 'La palla lascia cadere scintille.'),
  I('trail:pixel', 'Pixel', 'r', { feat: 'rally20' }, 'Quadretti che restano un attimo in aria, come nei vecchi videogiochi.'),
  I('trail:serpente', 'Onda', 'e', { series: 'luoghi' }, 'La scia ondeggia come un segnale radio.'),
  I('trail:treno', 'Treno notturno', 'e', { feat: 'treno' }, 'Vagoni con i finestrini accesi dietro la palla.'),
  I('trail:fulmine', 'Fulmine', 'e', { price: 2400 }, 'Una saetta che cambia forma di continuo.'),
  I('trail:spettro', 'Spettro', 'l', { feat: 'rally75' }, 'Tutti i colori dell\'arcobaleno, uno dietro l\'altro.'),
  I('trail:elica', 'Doppia elica', 'm', { feat: 'grado5' }, 'Due scie che si avvitano una sull\'altra.'),
  I('ball:base', 'Bianca', 'c', { free: true }, 'La pallina da gara.'), I('ball:orange', 'Arancio', 'c', { feat: 'win1' }, 'Arancione, come quelle che si trovavano ovunque.'), I('ball:lime', 'Lime', 'c', { price: 80 }, 'Giallo-verde, si vede bene su tutti i tavoli.'), I('ball:pink', 'Rosa', 'c', { price: 120 }, 'Rosa chiaro, semplice.'),
  I('ball:luna', 'Luna', 'r', { price: 650 }, 'Grigia e piena di crateri.'), I('ball:anguria', 'Cocomero', 'r', { feat: 'smash8' }, 'Buccia verde a strisce scure.'),
  I('ball:disco', 'Stroboscopica', 'e', { feat: 'ace5' }, 'Specchietti, come la palla di una discoteca.'), I('ball:magma', 'Magma', 'e', { feat: 'laws' }, 'Crosta scura con la lava nelle crepe.'),
  I('ball:occhio', 'Occhio di gatto', 'l', { feat: 'viktor4' }, 'Come le biglie di una volta: vetro giallo e una lama scura al centro.'), I('ball:stella', 'Stella', 'l', { feat: 'album' }, 'Una piccola stella che fa luce da sola.'),
  I('table:base', 'Del luogo', 'c', { free: true, v: '' }, 'Ogni campo ha il suo colore.'), I('table:torneo', 'Blu torneo', 'c', { price: 100 }, 'Il blu dei tavoli da gara.'), I('table:verde', 'Verde classico', 'c', { price: 150 }, 'Il verde dei tavoli da oratorio.'),
  I('table:griglia', 'Griglia', 'r', { price: 700 }, 'Una griglia di luce su fondo scuro.'), I('table:cemento', 'Cemento', 'e', { series: 'palazzi' }, 'Cemento a vista, con la luce che passa dalle crepe.'),
  I('table:circuito', 'Circuito', 'e', { price: 2200 }, 'Il tavolo sembra una scheda elettronica.'),
  I('table:semi', 'Il Semicerchio', 'l', { feat: 'semi' }, 'Il palazzo curvo e il suo parco, su tutte e due le metà del tavolo.'),
  I('table:mappa', 'La mappa', 'l', { feat: 'palS2' }, 'Le vie della Serpentara disegnate al neon sul tavolo.'),
  I('joy:base', 'Onda', 'c', { free: true, v: 'onda' }, 'Cerchi di luce che si allargano sul tavolo.'), I('joy:fuochi', 'Fuochi', 'r', { price: 500 }, 'Fuochi d\'artificio sopra il campo.'), I('joy:serpe', 'Spirale', 'r', { price: 600 }, 'Una spirale di scintille che sale dal tavolo.'),
  I('joy:acuto', 'Acuto', 'e', { series: 'voci' }, 'Cerchi che si aprono uno dopo l\'altro, come una nota tenuta.'), I('joy:sipario', 'Sipario', 'e', { series: 'scena' }, 'Coriandoli colorati, come a fine spettacolo.'), I('joy:tuono', 'Tuono', 'e', { price: 2600 }, 'Quattro saette sul campo.'),
  I('joy:coppa', 'Coppa', 'e', { feat: 'cup1' }, 'Fuochi d\'artificio tutti d\'oro.'), I('joy:eclissi', 'Eclissi', 'm', { feat: 'cupPure' }, 'Il campo si spegne e resta acceso solo il tuo punto.'),
  I('title:base', 'Titolo del livello', 'c', { free: true, v: '' }, 'Cambia da solo quando sali di livello.'),
  I('title:casa', 'Di casa', 'r', { feat: 'days7', v: 'Di casa' }, 'Per chi torna a giocare tutti i giorni.'), I('title:fisso', 'Presenza fissa', 'r', { feat: 'win50', v: 'Presenza fissa' }, 'Per chi ha vinto almeno 50 partite.'), I('title:velluto', 'Mano di velluto', 'e', { feat: 'velvet', v: 'Mano di velluto' }, 'Per chi vince senza bisogno di schiacciare.'),
  I('title:padrone', 'Padrone di casa', 'e', { feat: 'vie5', v: 'Padrone di casa' }, 'Per chi ha completato cinque vie.'), I('title:notte', 'Nottambulo', 'e', { feat: 'notte10', v: 'Nottambulo' }, 'Per chi ha battuto dieci ospiti in una sola serata sul tetto.'), I('title:campione', 'Campione della Serpentara', 'l', { feat: 'champs', v: 'Campione della Serpentara' }, 'Per chi ha battuto tutti e nove i campioni.'),
  I('title:compagnia', 'In compagnia', 'c', { feat: 'on1', v: 'In compagnia' }, 'Per chi ha vinto la prima partita online.'), I('title:volto', 'Volto noto', 'r', { feat: 'on25', v: 'Volto noto' }, 'Per chi online ha già vinto 25 partite.'),
  I('title:re', 'Re del tavolo', 'e', { feat: 'king1', v: 'Re del tavolo' }, 'Per chi ha tenuto il tavolo contro almeno tre amici.'), I('table:derby', 'Derby', 'e', { feat: 'derby5' }, 'Metà magenta e metà ciano, con la linea di confine in mezzo.'),
  I('title:coppa', 'Coppa tra amici', 'l', { feat: 'fcup', v: 'Coppa tra amici' }, 'Per chi ha vinto un torneo con almeno sei persone.'),
  I('title:perfetto', 'Senza macchia', 'm', { feat: 'stars54', v: 'Senza macchia' }, 'Per chi ha preso tutte le 54 stelle.'),
];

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
  Q('champs', 'Campioni', 'Giro completo', 'Batti tutti e nove i campioni.', 'l', 9, () => PLACES.filter((p, i) => tourStars(i) > 0).length),
  Q('viktor4', 'Campioni', 'Senza storia', 'Batti David lasciandogli al massimo 4 punti.', 'l', 7, () => tot('viktor')),
  Q('viktor0', 'Campioni', 'Undici a zero', 'Batti David 11 a 0.', 'm', 11, () => tot('viktor')),
  Q('stars27', 'Campioni', 'Tutti a tre stelle', 'Prendi 3 stelle con ogni campione.', 'l', 27, () => PLACES.reduce((a, p, i) => a + tourStars(i), 0)),
  Q('mini27', 'Campioni', 'Specialista', 'Prendi 3 stelle in ogni mini-gioco.', 'l', 27, () => PLACES.reduce((a, p, i) => a + challengeStars(i), 0)),
  Q('stars54', 'Campioni', 'Tutte le stelle', 'Prendi tutte le 54 stelle dei nove luoghi.', 'm', 54, () => totalStars()),
  Q('treno', 'Campioni', 'Macchinista', 'Prendi 3 stelle nel mini-gioco della Ferrovia.', 'e', 3, () => challengeStars(PLACES.findIndex((p) => p.id === 'ferrovia'))),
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
    tot: { games: 0, wins: 0, smashes: 0, perfects: 0, aces: 0, longest: 0, top: 0, kmh: 0, smashM: 0, aceM: 0, perfRow: 0, back: 0, velvet: 0, viktor: 0, cupPure: 0, siege: 0, onW: 0, king: 0, derby: 0, fcup: 0, ...Object.fromEntries(Object.entries(obj(p.tot)).map(([k, v]) => [k, Math.max(0, num(v))])) },
    court: PLACES.some((q) => q.id === p.court) ? p.court : '', seen: obj(p.seen),
    path: p.path && typeof p.path === 'object' ? { got: obj(p.path.got), off: !!p.path.off } : null,
    roofLaw: LAWS[p.roofLaw] && laws[p.roofLaw] ? p.roofLaw : '',
    decor: { own: Object.fromEntries(Object.keys(obj(obj(p.decor).own)).filter((k) => decorById(k)).map((k) => [k, 1])), on: Array.isArray(obj(p.decor).on) ? [...new Set(p.decor.on.filter((k) => decorById(k)))] : ['luci'] },
    dif: { best: Math.max(0, Math.floor(num(obj(p.dif).best))), tot: Math.max(0, Math.floor(num(obj(p.dif).tot))) },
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
// livello in su: così la strada fino alla finale dura quanto il resto del gioco.
export const CHAMP_LV = [1, 1, 3, 5, 8, 11, 14, 17, 21];
export const unlocked = (i) => i === 0 || tourStars(i) > 0 || (tourStars(i - 1) > 0 && level().l >= CHAMP_LV[i]);
// cosa manca per affrontarlo
export const lockText = (i) => (tourStars(i - 1) > 0 ? `${PLACES[i].champ.name} ti affronta dal livello ${CHAMP_LV[i]}` : `Prima batti ${PLACES[i - 1].champ.name} (${PLACES[i - 1].name})`);
export const placeState = (i) => (tourStars(i) > 0 ? 'won' : unlocked(i) ? 'open' : 'locked');
export const totalStars = () => PLACES.reduce((a, p, i) => a + placeStars(i), 0);
export const MAX_STARS = PLACES.length * 6;
export const nextPlace = () => { const i = PLACES.findIndex((p, k) => placeState(k) !== 'won'); return i < 0 ? PLACES.length - 1 : i; };

// ------------------------------------------------------------------ livello
const TITLES = [[1, 'Esordiente'], [3, 'Riserva'], [5, 'Titolare'], [8, 'Capitano'], [12, 'Veterano'], [16, 'Campione di zona'], [21, 'Bandiera del quartiere']];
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
export const semiCount = () => SEMICERCHIO.filter((p) => owns(p.id)).length;
export const palFloors = () => Object.keys(state.pal).reduce((a, k) => a + palazzoById(k).piani, 0);
export const streetCount = (via) => onStreet(via).filter((p) => owns(p.id)).length;
// home = scegli casa (nessun palazzo ancora), mine, open (attaccabile), far, off
// ------------------------------------------------------------------ il tetto di casa
export const decorNeed = (d) => (!d.need ? 0 : d.need[0] === 'pal' ? palCount() : state.dif.best);
export const decorHas = (d) => !!(d.free || state.decor.own[d.id] || (d.need && decorNeed(d) >= d.need[1]));
export function decorBuy(d) { if (!d.price || decorHas(d) || state.tokens < d.price) return false; state.tokens -= d.price; state.decor.own[d.id] = 1; if (!state.decor.on.includes(d.id)) state.decor.on.push(d.id); save(); return true; }
export function decorToggle(id) { const L = state.decor.on, i = L.indexOf(id); if (i >= 0) L.splice(i, 1); else L.push(id); save(); }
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
