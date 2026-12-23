// Serpentara Smash — regali tra amici: che cosa si può regalare e con quali
// parole. Lo usano il gioco (accountui.js) e il server (server/doni.js).
// Niente testo libero: il messaggio si sceglie da questo elenco.

import { ITEMS, DECOR, RARITY } from './items.js';

export const TOKENS = [50, 100, 200, 500];
export const MSG = ['Per te!', 'Buon Natale!', 'Buon compleanno!', 'Grazie di tutto', 'Bella partita!', 'Te lo meriti', 'Usalo contro di me'];
export const SEND = 5, GET = 12;               // al giorno: quanti se ne fanno, quanti se ne ricevono

// solo quello che si compra con i gettoni; lv = livello che deve avere chi regala
const L = new Map([...ITEMS.filter((i) => i.price && !i.gift).map((i) => [i.id, { id: i.id, name: i.name, price: i.price, lv: RARITY[i.r].lv, r: i.r }]),
  ...DECOR.filter((d) => d.price).map((d) => ['decor:' + d.id, { id: 'decor:' + d.id, name: d.name, price: d.price, lv: 0, r: '' }])]);
export const giftable = (id) => L.get(id) || null;
export const giftList = () => [...L.values()];
