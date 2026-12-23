// Serpentara Smash — il salvataggio che segue l'account da un dispositivo
// all'altro. Un documento solo: { p: progressi (progress.js), tour: stelle dei
// campioni }.
//
// merge() mette insieme quello che si è fatto su due dispositivi senza perdere
// e senza contare niente due volte. check() è il controllo del server: scarta i
// dati senza senso e riporta nei limiti quelli impossibili.

import { ITEMS, DECOR, RARITY } from './items.js';
import { MEDALS, MED_TOK } from './medals.js';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const COUNT = ['games', 'wins', 'smashes', 'perfects', 'aces', 'siege', 'sup', 'arcW', 'nets', 'drops'];
const BEST = ['longest', 'top', 'kmh', 'smashM', 'aceM', 'perfRow', 'back', 'velvet', 'viktor', 'cupPure', 'sup3', 'supA', 'notte', 'deuce', 'film', 'palTop'];
export const ONLINE = ['onW', 'king', 'derby', 'fcup'];      // questi li conta solo il server

// numeri che crescono giocando: si somma solo quello che è successo qui dall'ultima
// volta. Al primo incontro (niente base) vale il più alto, mai la somma.
const add = (b, a, t) => (b === null ? Math.max(num(a), num(t)) : Math.max(0, num(t) + num(a) - num(b)));
const most = (a, t) => { const r = { ...obj(t) }; for (const [k, v] of Object.entries(obj(a))) r[k] = Math.max(num(v), num(r[k])); return r; };
const both = (a, t) => ({ ...obj(t), ...obj(a) });
const counts = (b, a, t) => { const r = {}; for (const k of new Set([...Object.keys(obj(a)), ...Object.keys(obj(t))])) r[k] = add(b === null ? null : num(obj(b)[k]), num(obj(a)[k]), num(obj(t)[k])); return r; };

// base = com'era l'ultima volta che dispositivo e account erano uguali (null = mai)
export function merge(base, mine, theirs) {
  if (!theirs) return mine; if (!mine) return theirs;
  const B = base ? obj(base.p) : null, A = obj(mine.p), T = obj(theirs.p), b = (k) => (B ? num(B[k]) : null);
  const ta = obj(A.tot), tt = obj(T.tot), tb = B ? obj(B.tot) : null, tot = {};
  for (const k of COUNT) tot[k] = add(tb && num(tb[k]), ta[k], tt[k]);
  for (const k of BEST) tot[k] = Math.max(num(ta[k]), num(tt[k]));
  for (const k of ONLINE) tot[k] = num(tt[k]);
  const cards = both(A.cards, T.cards), ch = { ...obj(T.ch) };
  for (const [k, v] of Object.entries(obj(A.ch))) ch[k] = { best: Math.max(num(obj(v).best), num(obj(ch[k]).best)), stars: Math.max(num(obj(v).stars), num(obj(ch[k]).stars)) };
  const da = obj(A.day), dt = obj(T.day); let day = da;
  if (da.key === dt.key) day = { key: da.key, best: Math.max(num(da.best), num(dt.best)), stars: Math.max(num(da.stars), num(dt.stars)), m: [0, 1, 2].map((i) => Math.max(num((da.m || [])[i]), num((dt.m || [])[i]))), got: [0, 1, 2].map((i) => !!((da.got || [])[i] || (dt.got || [])[i])) };
  else if (String(dt.key || '') > String(da.key || '')) day = dt;
  const ca = obj(A.cup), ct = obj(T.cup), cb = B ? obj(B.cup) : null, same = (x, y) => JSON.stringify(x || null) === JSON.stringify(y || null);
  const fromT = cb && same(ca.run, cb.run) && !same(ct.run, cb.run);      // torneo in corso: quello andato avanti
  const p = { ...T, ...A, xp: add(b('xp'), A.xp, T.xp), tokens: add(b('tokens'), A.tokens, T.tokens), days: add(b('days'), A.days, T.days), cards, ch, tot, day,
    owned: both(A.owned, T.owned), feats: both(A.feats, T.feats), laws: both(A.laws, T.laws), known: A.known || T.known ? both(A.known, T.known) : null, seen: both(A.seen, T.seen),
    signals: [...new Set([...(Array.isArray(A.signals) ? A.signals : []), ...(Array.isArray(T.signals) ? T.signals : [])])].filter((k) => !cards[k]).slice(0, 6),
    // dopo un trasloco (palE) vale la campagna più recente, non la somma delle due
    ...(num(A.palE) === num(T.palE) ? { pal: most(A.pal, T.pal), base: A.base || T.base || '' } : num(A.palE) > num(T.palE) ? { pal: obj(A.pal), base: A.base || '' } : { pal: obj(T.pal), base: T.base || '' }), palE: Math.max(num(A.palE), num(T.palE)),
    supK: counts(B && B.supK, A.supK, T.supK), sup: Array.isArray(A.sup) && A.sup.length ? A.sup : T.sup || [], med: most(A.med, T.med), mast: counts(B && B.mast, A.mast, T.mast), forms: most(A.forms, T.forms),
    cup: { run: (fromT ? ct.run : ca.run) || null, won: add(cb && num(cb.won), ca.won, ct.won) }, cupPts: num(fromT ? T.cupPts : A.cupPts),
    dif: { best: Math.max(num(obj(A.dif).best), num(obj(T.dif).best)), tot: add(B ? num(obj(B.dif).tot) : null, obj(A.dif).tot, obj(T.dif).tot) },
    decor: { own: both(obj(A.decor).own, obj(T.decor).own), on: Array.isArray(obj(A.decor).on) ? A.decor.on : obj(T.decor).on || ['luci'] },
    path: A.path || T.path ? { got: both(obj(A.path).got, obj(T.path).got), off: !!(obj(A.path).off || obj(T.path).off) } : null,
    court: A.court || T.court || '', roofLaw: A.roofLaw || '' };
  return { p, tour: most(mine.tour, theirs.tour) };
}
export const same = (a, b) => JSON.stringify(sort(a)) === JSON.stringify(sort(b));
const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v);

// ------------------------------------------------------------------ controllo
export const MAX_XP = 210000;                    // livello 99
const XP_MIN = 120, XP_FREE = 2500;              // esperienza al minuto (il doppio di chi gioca benissimo) e margine
const need = (l) => 80 + 40 * l;
export const levelOf = (xp) => { let l = 1; while (xp >= need(l) && l < 99) { xp -= need(l); l++; } return l; };
const PRICE = new Map(ITEMS.filter((i) => i.price).map((i) => [i.id, i.price])), DPRICE = new Map(DECOR.filter((d) => d.price).map((d) => [d.id, d.price]));
const FEAT_MAX = Object.keys(RARITY).length * 800;
const ID = /^(?!__)[a-zA-Z0-9:_/.-]{1,40}$/;
const flat = (o, max, f = (v) => Math.max(0, Math.min(1e7, num(v)))) => { const r = {}; let n = 0; for (const [k, v] of Object.entries(obj(o))) if (ID.test(k) && n++ < max) r[k] = f(v); return r; };
const one = () => 1;

// next = quello che manda il gioco, prev = quello che c'era ({ data, ts } o
// null), online = i conteggi del server, gift = quello che il server ha regalato
// ({ tokens, items }). Restituisce { data, fixed: [...] }.
export function check(next, prev, online = {}, now = Date.now(), gift = { tokens: 0, items: [] }) {
  const n = obj(obj(next).p), o = prev ? obj(obj(prev.data).p) : null, fixed = [], p = {};
  p.xp = Math.max(0, Math.min(MAX_XP, Math.floor(num(n.xp))));
  if (o) { const top = num(o.xp) + XP_FREE + Math.max(0, now - prev.ts) / 60000 * XP_MIN; if (p.xp > top) { p.xp = Math.floor(top); fixed.push('esperienza'); } }
  p.owned = {}; const free = new Set(gift.items); let spent = 0; for (const k of Object.keys(obj(n.owned))) if (!free.has(k) && PRICE.has(k)) { p.owned[k] = 1; spent += PRICE.get(k); }
  const dec = obj(n.decor), own = {}; for (const k of Object.keys(obj(dec.own))) if (!free.has('decor:' + k) && DPRICE.has(k)) { own[k] = 1; spent += DPRICE.get(k); }
  // i regali li conosce solo il server: ci sono sempre, qualunque cosa dica il gioco
  for (const k of free) { const d = k.startsWith('decor:') ? k.slice(6) : ''; if (!(d ? obj(dec.own)[d] : obj(n.owned)[k])) fixed.push('regali'); if (d) own[d] = 1; else p.owned[k] = 1; }
  p.decor = { own, on: Array.isArray(dec.on) ? [...new Set(dec.on.filter((k) => DECOR.some((d) => d.id === k)))] : ['luci'] };
  // gettoni avuti in tutto: non possono superare di molto quello che si guadagna
  // insieme a quell'esperienza
  p.tokens = Math.max(0, Math.floor(num(n.tokens)));
  p.feats = flat(n.feats, 120, one);
  p.med = {}; let medTok = 0; for (const m of MEDALS) { const l = Math.max(0, Math.min(5, Math.floor(num(obj(n.med)[m.id])))); p.med[m.id] = l; medTok += MED_TOK.slice(0, l).reduce((a, b) => a + b, 0); }
  const cap = 2 * p.xp + 25 * levelOf(p.xp) + Math.min(FEAT_MAX * 3, Object.keys(p.feats).length * 800) + 1500 + medTok + gift.tokens; if (p.tokens + spent > cap) { p.tokens = Math.max(0, Math.floor(cap - spent)); fixed.push('gettoni'); }
  p.days = Math.min(4000, Math.max(0, Math.floor(num(n.days)))); p.cards = flat(n.cards, 200, one); p.laws = flat(n.laws, 20, one); p.known = n.known ? flat(n.known, 200, one) : null; p.seen = flat(n.seen, 80);
  p.palE = Math.max(0, Math.min(1e5, Math.floor(num(n.palE)))); p.supK = flat(n.supK, 20); p.sup = (Array.isArray(n.sup) ? n.sup : []).filter((k) => typeof k === 'string' && ID.test(k)).slice(0, 3);
  p.pal = flat(n.pal, 200, (v) => Math.max(0, Math.min(3, Math.floor(num(v))))); p.mast = flat(n.mast, 60); p.forms = flat(n.forms, 60, (v) => Math.max(1, Math.min(3, Math.floor(num(v)))));
  p.ch = {}; for (const [k, v] of Object.entries(obj(n.ch)).slice(0, 20)) if (ID.test(k)) p.ch[k] = { best: Math.max(0, Math.min(1e6, num(obj(v).best))), stars: Math.max(0, Math.min(3, Math.floor(num(obj(v).stars)))) };
  p.tot = {}; for (const k of [...COUNT, ...BEST]) p.tot[k] = Math.max(0, Math.min(1e7, num(obj(n.tot)[k]))); for (const k of ONLINE) p.tot[k] = num(online[k]);
  const d = obj(n.day); p.day = { key: /^\d{4}-\d\d-\d\d$/.test(d.key) ? d.key : '', best: Math.max(0, Math.min(1e6, num(d.best))), stars: Math.max(0, Math.min(3, Math.floor(num(d.stars)))), m: [0, 1, 2].map((i) => Math.max(0, Math.min(1e6, num((d.m || [])[i])))), got: [0, 1, 2].map((i) => !!(d.got || [])[i]) };
  const run = obj(n.cup).run; p.cup = { run: run && JSON.stringify(run).length < 600 ? run : null, won: Math.max(0, Math.min(1e5, Math.floor(num(obj(n.cup).won)))) }; p.cupPts = Math.max(0, Math.min(1000, num(n.cupPts)));
  p.dif = { best: Math.max(0, Math.min(1000, Math.floor(num(obj(n.dif).best)))), tot: Math.max(0, Math.min(1e6, Math.floor(num(obj(n.dif).tot)))) };
  p.equip = {}; for (const [k, v] of Object.entries(obj(n.equip)).slice(0, 12)) if (ID.test(k) && ID.test(v)) p.equip[k] = v;
  p.signals = (Array.isArray(n.signals) ? n.signals : []).filter((k) => typeof k === 'string' && ID.test(k)).slice(0, 6);
  for (const k of ['base', 'court', 'roofLaw']) p[k] = typeof n[k] === 'string' && ID.test(n[k]) ? n[k] : '';
  p.path = n.path ? { got: flat(obj(n.path).got, 20, one), off: !!obj(n.path).off } : null;
  return { data: { p, tour: flat(obj(next).tour, 20, (v) => Math.max(0, Math.min(3, Math.floor(num(v))))) }, fixed };
}
