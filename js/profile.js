// Serpentara Smash — profilo del giocatore e punteggio delle partite classificate.
//
// Per ora il punteggio vive sul dispositivo (localStorage): ognuno tiene il
// proprio e lo mostra all'avversario. Con un server proprio (es. Cloudflare)
// diventerà una classifica mondiale verificata; il calcolo resta questo.
//
// Punteggio tipo Elo: si parte da 1000; battere chi ha più punti vale di più.
// Chi abbandona una classificata perde come se avesse perso la partita: la
// sconfitta viene registrata all'inizio e cancellata quando la partita finisce.

const KEY = 'pingboyne-profile';
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => v.toString(36).padStart(2, '0')).join('').slice(0, 12);

// Profilo salvato, ripulito: un dato rovinato non deve impedire di giocare.
function load() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { p = {}; }
  if (typeof p !== 'object' || Array.isArray(p)) p = {};
  const num = (v, d) => (Number.isFinite(+v) ? +v : d);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const met = {};
  for (const [k, m] of Object.entries(obj(p.met))) {
    if (/^[a-z0-9]{1,16}$/.test(k) && m && typeof m === 'object') met[k] = { name: String(m.name || '').slice(0, 14), rating: num(m.rating, 1000), w: num(m.w, 0), l: num(m.l, 0), ts: num(m.ts, 0) };
  }
  const tour = {};
  for (const [k, v] of Object.entries(obj(p.tour))) tour[k] = Math.max(0, Math.min(3, num(v, 0)));
  const pend = p.pending && typeof p.pending === 'object' && Number.isFinite(+p.pending.d) && Number.isFinite(+p.pending.ts) ? p.pending : null;
  return {
    pid: typeof p.pid === 'string' && /^[a-z0-9]{6,16}$/.test(p.pid) ? p.pid : '',
    rating: num(p.rating, 1000), w: num(p.w, 0), l: num(p.l, 0), games: num(p.games, 0), best: num(p.best, 1000),
    hist: Array.isArray(p.hist) ? p.hist.filter((h) => h && typeof h === 'object').slice(0, 20) : [],
    key: typeof p.key === 'string' && /^[a-f0-9]{40}$/.test(p.key) ? p.key : '',
    met, pending: pend, tour, skin: typeof p.skin === 'string' ? p.skin : 'base',
  };
}

export const profile = load();
if (!profile.pid) profile.pid = rid();
save();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) { /* spazio pieno o modalità privata */ }
}

export const TIERS = [
  { min: 1500, name: 'Diamante', cls: 'dia' },
  { min: 1300, name: 'Platino', cls: 'pla' },
  { min: 1100, name: 'Oro', cls: 'oro' },
  { min: 900, name: 'Argento', cls: 'arg' },
  { min: -1e9, name: 'Bronzo', cls: 'bro' },
];
export const tierOf = (r) => TIERS.find((t) => r >= t.min);

const kFactor = () => (profile.games < 10 ? 40 : 24);
export function delta(r, ro, won) {
  const e = 1 / (1 + Math.pow(10, (ro - r) / 400));
  return Math.round(kFactor() * ((won ? 1 : 0) - e));
}

const clean = (op) => ({ name: String(op.name || 'Avversario').slice(0, 14), pid: /^[a-z0-9]{1,16}$/.test(String(op.pid || '')) ? String(op.pid) : '', rating: Number.isFinite(+op.rating) ? Math.max(0, Math.min(4000, Math.round(+op.rating))) : 1000 });

// Inizio di una classificata: la sconfitta è "prenotata" (anti-abbandono).
export function startRanked(op) {
  const o = clean(op);
  profile.pending = { ...o, d: delta(profile.rating, o.rating, false), ts: Date.now() };
  save();
}

// Fine della classificata: risultato vero al posto di quello prenotato.
export function finishRanked(op, won, score) {
  const o = clean(op);
  const before = profile.rating, tierBefore = tierOf(before);
  const d = delta(before, o.rating, won);
  apply(o, won, d, score);
  return { d, rating: profile.rating, tier: tierOf(profile.rating), up: tierOf(profile.rating).min > tierBefore.min, down: tierOf(profile.rating).min < tierBefore.min };
}

function apply(o, won, d, score) {
  profile.pending = null;
  profile.rating = Math.max(100, profile.rating + d);
  profile.best = Math.max(profile.best || 1000, profile.rating);
  profile.games++;
  if (won) profile.w++; else profile.l++;
  profile.hist.unshift({ op: o.name, won, d, s: score || null, ts: Date.now() });
  profile.hist = profile.hist.slice(0, 20);
  if (o.pid) {
    const m = profile.met[o.pid] || { w: 0, l: 0 };
    profile.met[o.pid] = { name: o.name, rating: o.rating, w: m.w + (won ? 1 : 0), l: m.l + (won ? 0 : 1), ts: Date.now() };
    // al massimo 60 avversari ricordati
    const ids = Object.keys(profile.met);
    if (ids.length > 60) ids.sort((a, b) => profile.met[a].ts - profile.met[b].ts).slice(0, ids.length - 60).forEach((k) => delete profile.met[k]);
  }
  save();
}

// Una classificata rimasta a metà (pagina chiusa, abbandono) da più di 3
// minuti: vale la sconfitta prenotata.
export function settlePending(maxAge = 3 * 60 * 1000) {
  const p = profile.pending;
  if (!p || Date.now() - p.ts < maxAge) return null;
  apply(p, false, p.d, null);
  return p;
}

// Aggiorna nome e punti di un avversario incontrato (anche in amichevole).
export function noteOpponent(op) {
  const o = clean(op);
  if (!o.pid || o.pid === profile.pid) return;
  const m = profile.met[o.pid] || { w: 0, l: 0 };
  profile.met[o.pid] = { ...m, name: o.name, rating: o.rating, ts: Date.now() };
  save();
}

// Classifica: tu e gli avversari incontrati, dal punteggio più alto.
export function board(myName) {
  const rows = Object.entries(profile.met).map(([pid, m]) => ({ pid, name: m.name, rating: m.rating, w: m.w, l: m.l, me: false }));
  rows.push({ pid: profile.pid, name: myName, rating: profile.rating, w: profile.w, l: profile.l, me: true });
  return rows.sort((a, b) => b.rating - a.rating);
}

// Racchette: la prima è di serie, le altre si sbloccano battendo gli
// avversari della carriera (la chiave è l'id dell'avversario).
export const SKINS = [
  { id: 'base', name: 'Fiamma', color: '#ff6a3d', unlock: null },
  { id: 'ice', name: 'Ghiaccio', color: '#38d9ff', unlock: 'leo' },
  { id: 'jade', name: 'Giada', color: '#3dffa0', unlock: 'greta' },
  { id: 'violet', name: 'Viola', color: '#b46bff', unlock: 'kenji' },
  { id: 'gold', name: 'Oro', color: '#ffc94d', unlock: 'bruno' },
  { id: 'rose', name: 'Rosa', color: '#ff4fd8', unlock: 'mira' },
  { id: 'prism', name: 'Prisma', color: 'rainbow', unlock: 'viktor' },
];
export const skinOk = (sk) => !sk.unlock || (profile.tour[sk.unlock] || 0) > 0;
export const skinById = (id) => SKINS.find((k) => k.id === id) || SKINS[0];

// Stelle in carriera: 3 = vinta lasciando al massimo 5 punti, 2 = al massimo 8.
export function tourWin(id, oppPts) {
  const stars = oppPts <= 5 ? 3 : oppPts <= 8 ? 2 : 1;
  const first = !profile.tour[id];
  profile.tour[id] = Math.max(profile.tour[id] || 0, stars);
  save();
  return { stars, first };
}
