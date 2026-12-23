// Serpentara Smash — i dieci luoghi della carriera: campione, campo e mini-gioco.
// court: posizione vera sulla mappa (metri, x = est, z = sud) e direzione in cui
// guarda chi gioca (gradi da nord, in senso orario). Scelte in punti liberi e in
// piano accanto al luogo. Le notizie vengono dal registro della mappa.
// at: dove sta davvero il luogo, cioè dove va il faro sulla mappa. Con `b` il faro
// poggia sul tetto di quell'edificio, altrimenti a terra.

import { TOUR } from './cpu.js';

const D = Math.PI / 180;
const champ = (id) => TOUR.find((t) => t.id === id);

export const PLACES = [
  { id: 'santugo', name: "Parrocchia Sant'Ugo", zona: 'S1', champ: champ('leo'), court: { x: -158, z: 30, dir: 58 },
    col: ['#2ef2ff', '#ffb35c'], table: '#0f1745', sign: "SANT'UGO",
    fact: `La chiesa sta proprio al confine tra Serpentara 1 e Serpentara 2, accanto al Pacinotti: luogo di aggregazione giovanile molto frequentato.`,
    game: { type: 'bersagli', name: 'Bersagli', desc: '45 secondi per colpire più bersagli che puoi. Di fila valgono di più.', stars: [1500, 3500, 7000] } },
  { id: 'pacinotti', name: 'Pacinotti', zona: 'S1', champ: champ('greta'), court: { x: -54, z: 84, dir: 268 },
    col: ['#2ef2ff', '#ff6a8a'], table: '#1c1240', sign: 'PACINOTTI',
    fact: `La succursale dell'IIS Pacinotti-Archimede: semplicemente la migliore scuola di Roma.`,
    game: { type: 'muro', name: 'Il muro', desc: 'La palla torna sempre, ogni volta più veloce. Hai tre errori.', stars: [8, 20, 45] } },
  { id: 'betulle', name: 'Parco delle Betulle', zona: 'S1', champ: champ('sara'), court: { x: -560, z: -330, dir: 96 },
    col: ['#b8ff3c', '#ff3dcb'], table: '#0b2a24', sign: 'BETULLE',
    fact: 'C\'è il campo da calcio, e dietro la scarpata scende fino ai binari.',
    game: { type: 'precisione', name: 'Precisione', desc: '15 palle e un solo bersaglio: più vai vicino al centro, più punti fai.', stars: [600, 850, 1080] } },
  { id: 'mercato', name: 'Mercato Serpentara II', zona: 'S2', champ: champ('kenji'), court: { x: 176, z: -112, dir: 338 },
    col: ['#ffb35c', '#2ef2ff'], table: '#2a1238', sign: 'MERCATO',
    fact: `Il mercato coperto di Piazza Marianna Benti Bulgarelli.`,
    game: { type: 'banchi', name: 'I banchi', desc: '75 secondi per accendere gli otto banchi. I vicini si prendono col taglio, i lontani col topspin.', stars: [1500, 2800, 4000] } },
  { id: 'heaven', name: 'Heaven Bar', zona: 'S2', champ: champ('bruno'), court: { x: 83, z: -109, dir: 46 },
    col: ['#ff3dcb', '#8a5cff'], table: '#2b0f33', sign: 'HEAVEN',
    fact: `Bar in Via Virgilio Talli, nuova gestione dello storico bar Oasi del Freddo.`,
    game: { type: 'smash', name: 'Gara di schiacciate', desc: '12 palle alte da schiacciare: conta la velocità.', stars: [600, 850, 1020] } },
  { id: 'abc', name: 'Bar ABC', zona: 'S2', champ: champ('flavia'), court: { x: -70, z: 198, dir: 62 },
    col: ['#5dffb0', '#ffb35c'], table: '#0a2a2c', sign: 'BAR ABC',
    fact: `American bar in Via Pian di Sco, al piano terra di un palazzo di otto piani: cocktail, birre artigianali e giochi da tavolo.`,
    game: { type: 'giro', name: 'Ultimo giro', desc: '60 secondi e tre bicchieri sul bancone che si svuotano: più sono pieni quando li colpisci, più valgono.', stars: [1500, 3200, 5500] } },
  { id: 'ferrovia', name: 'Ferrovia', zona: 'bordo', champ: champ('nico'), court: { x: -768, z: -120, dir: 28 },
    col: ['#2ef2ff', '#e9f6ff'], table: '#101c3a', sign: 'FERROVIA',
    fact: 'Qui sotto passa la Firenze-Roma. Dai binari alla collina ci sono quasi 40 metri di dislivello.',
    game: { type: 'treno', name: 'Treno in corsa', desc: 'Le palle arrivano sempre più fitte. Hai tre vite.', stars: [10, 25, 50] } },
  { id: 'labia', name: 'Largo Labia', zona: 'S2', champ: champ('mira'), court: { x: 288, z: -372, dir: 155 },
    col: ['#b8ff3c', '#2ef2ff'], table: '#0d2b3a', sign: 'LARGO LABIA',
    fact: 'A 67 metri sul livello del mare, è il punto più alto del quartiere.',
    game: { type: 'angoli', name: 'Gli angoli', desc: '45 secondi, bersagli piccoli e tutti vicino ai bordi.', stars: [1200, 2600, 4500] } },
  { id: 'ma', name: 'MA Supermercati', zona: 'S2', champ: champ('dario'), court: { x: 612, z: 70, dir: 318 },
    col: ['#ff4d6d', '#ffb35c'], table: '#331022', sign: 'MA · VIA TALLI',
    fact: `In fondo a Via Virgilio Talli, sotto la più bassa delle quattro stecche a raggiera. Noto luogo di spaccio di Monster.`,
    game: { type: 'corsie', name: 'Le corsie', desc: '45 secondi: manda la palla nella corsia che si accende.', stars: [1600, 3500, 6000] } },
  { id: 'semicerchio', name: 'Il Semicerchio', zona: 'S2', champ: champ('viktor'), court: { x: 398, z: -192, dir: 176 },
    col: ['#2ef2ff', '#ff3dcb'], table: '#170f45', sign: 'IL SEMICERCHIO',
    fact: `Un unico palazzo curvo di nove piani attorno al Parco Angelo Musco: il più riconoscibile di Serpentara 2, la sua popolazione gli è molto affezionata. È ERRONEAMENTE creduto il centro di Serpentara.`,
    game: { type: 'arco', name: 'L\'arco', desc: '75 secondi per accendere i cinque bersagli ad arco. Finito un giro, si ricomincia.', stars: [1400, 2600, 3800] } },
];
const AT = {
  santugo: { x: -105, z: 6, b: 'relation/5939082' }, pacinotti: { x: -96, z: 92, b: 'way/336026935' }, betulle: { x: -585, z: -338 },
  mercato: { x: 159, z: -154, b: 'relation/12039637' }, heaven: { x: 83, z: -116 }, abc: { x: -32, z: 191, b: 'way/395549551' }, ferrovia: { x: -768, z: -120 }, labia: { x: 287, z: -373 },
  ma: { x: 573, z: 20, b: 'way/336025105' }, semicerchio: { x: 400, z: -104, b: 'way/336024657' },
};
PLACES.forEach((p) => { p.court.yaw = p.court.dir * D; p.at = AT[p.id]; });
export const placeIndex = (id) => PLACES.findIndex((p) => p.id === id);
// L'ordine di quando i luoghi erano nove: serve a leggere tornei e sfide di allora.
export const FIRST = ['santugo', 'pacinotti', 'betulle', 'mercato', 'heaven', 'ferrovia', 'labia', 'ma', 'semicerchio'].map(placeIndex);
