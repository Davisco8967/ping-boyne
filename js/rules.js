// Serpentara Smash — regole della partita usate sia dal gioco sia dal server:
// chi serve, quando finisce, energia dell'Arcade, motivi dei punti.

export const REACH = 0.27;       // distanza laterale massima racchetta-pallina
export const WIN = 11;

export function serverFor(score, first, win = WIN) {
  const tot = score[0] + score[1];
  const n = score[0] >= win - 1 && score[1] >= win - 1 ? tot : Math.floor(tot / 2);
  return n % 2 === 0 ? first : 1 - first;
}
export function isOver(score, win = WIN) {
  return Math.max(score[0], score[1]) >= win && Math.abs(score[0] - score[1]) >= 2;
}

// Modalità Arcade: l'energia si carica giocando bene. Ogni super colpo costa una
// carica e se ne possono tenere da parte due.
export const CHARGES = 2;
export const ENERGY = { point: 0.22, rally: 0.03, spin: 0.05, smash: 0.1, ace: 0.15, perfect: 0.08 };
const SPIN_LABELS = { 'Tiro a giro': 1, 'Controtopspin': 1, 'Taglio laterale': 1, 'Effetto laterale': 1 };
// energia guadagnata con un colpo, un pezzo alla volta e sempre nello stesso
// ordine: gioco e server devono arrivare allo stesso identico numero
export function hitEnergy(label, serve, rallyHits) {
  const out = []; if (serve) return out;
  if (rallyHits > 4) out.push(ENERGY.rally);
  if (label === 'SMASH!') out.push(ENERGY.smash);
  if (SPIN_LABELS[label]) out.push(ENERGY.spin);
  if (label === 'PERFETTO!') out.push(ENERGY.perfect);
  return out;
}
// un servizio che nessuno prende (ace) carica di più
export const isAce = (hits, reason) => hits <= 1 && (reason === 'miss' || reason === 'double');
export const pointEnergy = (hits, reason) => ENERGY.point + (isAce(hits, reason) ? ENERGY.ace : 0);

export const REASONS = {
  miss: 'Non presa',
  double: 'Doppio rimbalzo',
  out: 'Fuori',
  net: 'Rete',
  own: 'Rimbalzo nel proprio campo',
  serve: 'Servizio sbagliato',
  tempo: 'Tempo scaduto',
  fallo: 'Colpo non valido',
};
