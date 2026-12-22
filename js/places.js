// Serpentara Smash — i nove luoghi della carriera: campione, campo e mini-gioco.
// court: posizione vera sulla mappa (metri, x = est, z = sud) e direzione in cui
// guarda chi gioca (gradi da nord, in senso orario). Scelte in punti liberi e in
// piano accanto al luogo. Le notizie vengono dal registro della mappa.

import { TOUR } from './cpu.js';

const D = Math.PI / 180;
const champ = (id) => TOUR.find((t) => t.id === id);

export const PLACES = [
  { id: 'santugo', name: "Parrocchia Sant'Ugo", zona: 'S1', champ: champ('leo'), court: { x: -158, z: 30, dir: 58 },
    col: ['#2ef2ff', '#ffb35c'], table: '#0f1745', sign: "SANT'UGO",
    fact: "La chiesa sta sul confine tra Serpentara 1 e Serpentara 2, accanto alla scuola Pacinotti.",
    game: { type: 'bersagli', name: 'Bersagli', desc: '45 secondi: colpisci i bersagli, di fila valgono di più.', stars: [1500, 3500, 7000] } },
  { id: 'pacinotti', name: 'Scuola Pacinotti', zona: 'S1', champ: champ('greta'), court: { x: -54, z: 84, dir: 268 },
    col: ['#2ef2ff', '#ff6a8a'], table: '#1c1240', sign: 'PACINOTTI',
    fact: "La succursale dell'IIS Pacinotti-Archimede: due piani in mattoni rosa, con il tendone del Palareny a fianco.",
    game: { type: 'muro', name: 'Il muro', desc: 'La palla torna sempre, ogni volta più veloce. Tre errori.', stars: [8, 20, 45] } },
  { id: 'betulle', name: 'Parco delle Betulle', zona: 'S1', champ: champ('sara'), court: { x: -560, z: -330, dir: 96 },
    col: ['#b8ff3c', '#ff3dcb'], table: '#0b2a24', sign: 'BETULLE',
    fact: 'Il parco con il campo da calcio, in cima alla scarpata della ferrovia.',
    game: { type: 'precisione', name: 'Precisione', desc: '15 palle, un bersaglio solo: conta quanto vai al centro.', stars: [600, 850, 1080] } },
  { id: 'mercato', name: 'Mercato Serpentara', zona: 'S2', champ: champ('kenji'), court: { x: 176, z: -112, dir: 338 },
    col: ['#ffb35c', '#2ef2ff'], table: '#2a1238', sign: 'MERCATO',
    fact: 'Il mercato coperto con i tetti a shed, in Piazza Marianna Benti Bulgarelli.',
    game: { type: 'banchi', name: 'I banchi', desc: '75 secondi: accendi gli otto banchi. Taglio per i vicini, topspin per i lontani.', stars: [1500, 2800, 4000] } },
  { id: 'heaven', name: 'Heaven Bar', zona: 'S2', champ: champ('bruno'), court: { x: 188, z: -70, dir: 46 },
    col: ['#ff3dcb', '#8a5cff'], table: '#2b0f33', sign: 'HEAVEN',
    fact: 'In Via Virgilio Talli, la strada intitolata a un grande capocomico del teatro italiano.',
    game: { type: 'smash', name: 'Gara di smash', desc: '12 palle alte: contano i chilometri orari.', stars: [600, 850, 1020] } },
  { id: 'ferrovia', name: 'Ferrovia', zona: 'bordo', champ: champ('nico'), court: { x: -768, z: -120, dir: 28 },
    col: ['#2ef2ff', '#e9f6ff'], table: '#101c3a', sign: 'FERROVIA',
    fact: 'La Firenze-Roma passa ai piedi della collina: qui la scarpata sale di quasi 40 metri in 80.',
    game: { type: 'treno', name: 'Treno in corsa', desc: 'Le palle arrivano sempre più in fretta. Tre vite.', stars: [10, 25, 50] } },
  { id: 'labia', name: 'Largo Labia', zona: 'S2', champ: champ('mira'), court: { x: 288, z: -372, dir: 155 },
    col: ['#b8ff3c', '#2ef2ff'], table: '#0d2b3a', sign: 'LARGO LABIA',
    fact: 'Il punto più alto del quartiere: 67 metri sul livello del mare.',
    game: { type: 'angoli', name: 'Gli angoli', desc: '45 secondi: bersagli piccoli, tutti vicino ai bordi.', stars: [1200, 2600, 4500] } },
  { id: 'ma', name: 'MA Supermercati', zona: 'S2', champ: champ('dario'), court: { x: 612, z: 70, dir: 318 },
    col: ['#ff4d6d', '#ffb35c'], table: '#331022', sign: 'MA · VIA TALLI',
    fact: 'In fondo a Via Virgilio Talli, ai piedi della più bassa delle stecche a raggiera.',
    game: { type: 'corsie', name: 'Le corsie', desc: '45 secondi: manda la palla nella corsia che si accende.', stars: [1600, 3500, 6000] } },
  { id: 'semicerchio', name: 'Il Semicerchio', zona: 'S2', champ: champ('viktor'), court: { x: 398, z: -192, dir: 176 },
    col: ['#2ef2ff', '#ff3dcb'], table: '#170f45', sign: 'IL SEMICERCHIO',
    fact: 'Il simbolo di Serpentara 2: un solo edificio curvo, nove piani attorno al Parco Angelo Musco.',
    game: { type: 'arco', name: "L'arco", desc: '75 secondi: accendi i cinque bersagli a semicerchio, poi ricominciano.', stars: [1400, 2600, 3800] } },
];
PLACES.forEach((p) => { p.court.yaw = p.court.dir * D; });
export const placeIndex = (id) => PLACES.findIndex((p) => p.id === id);
