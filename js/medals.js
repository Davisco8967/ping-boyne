// Serpentara Smash — le medaglie: quello che hai fatto da sempre, contato in
// cinque gradi. Solo dati, letti dal gioco e dal server.
// v(tot, S): a che punto sei. tot = conteggi delle partite, S = riassunto dei
// progressi (palazzi, stelle, serate, coppe, figurine, giorni, livello).

export const MED_LV = ['Bronzo', 'Argento', 'Oro', 'Platino', 'Diamante'];
export const MED_COL = ['#d98a4e', '#c9d4ea', '#ffc53d', '#9ff3ff', '#ff8af0'];
export const MED_TOK = [10, 25, 60, 150, 400];
const M = (id, name, one, n, v, unit = '') => ({ id, name, one, n, v, unit });
export const MEDALS = [
  M('win', 'Vittorie', 'partite vinte', [10, 50, 150, 400, 1000], (t) => t.wins),
  M('rally', 'Scambi', 'colpi nello scambio più lungo', [10, 20, 35, 60, 100], (t) => t.longest),
  M('smash', 'Schiacciate', 'schiacciate', [25, 150, 600, 2000, 5000], (t) => t.smashes),
  M('perf', 'Precisione', 'colpi perfetti', [20, 120, 500, 1500, 4000], (t) => t.perfects),
  M('ace', 'Battuta', 'ace', [15, 80, 300, 900, 2500], (t) => t.aces),
  M('kmh', 'Velocità', 'il tuo tiro più forte senza super', [70, 80, 90, 100, 110], (t) => t.kmh, 'km/h'),
  M('sup', 'Super colpi', 'punti vinti con un super', [10, 60, 250, 800, 2000], (t) => t.sup),
  M('pal', 'Palazzi', 'palazzi conquistati', [5, 20, 45, 70, 101], (t, s) => Math.max(s.pal, t.palTop || 0)),
  M('star', 'Stelle', 'stelle nei nove luoghi', [6, 18, 30, 42, 54], (t, s) => s.stars),
  M('night', 'Serate', 'ospiti battuti sul tuo tetto', [10, 40, 120, 300, 700], (t, s) => s.night),
  M('cup', 'Coppe', 'tornei vinti', [1, 3, 8, 20, 50], (t, s) => s.cup),
  M('onl', 'Online', 'partite vinte contro altre persone', [5, 25, 100, 300, 1000], (t) => t.onW),
  M('card', 'Figurine', 'figurine trovate', [8, 20, 32, 45, 56], (t, s) => s.cards),
  M('day', 'Costanza', 'sfide del giorno giocate', [3, 10, 30, 100, 365], (t, s) => s.days),
  M('lv', 'Livello', 'il tuo livello', [5, 12, 25, 45, 70], (t, s) => s.lv),
];
