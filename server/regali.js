// Serpentara Smash — i regali: codici da riscattare e regali a una persona sola.
//
// Li consegna il server dentro il salvataggio dell'account, quindi arrivano una
// volta sola, su tutti i dispositivi, e il gioco non può inventarseli. "h" è il
// banco (hub.js): qui niente attende, così tra il controllo e la consegna non
// può infilarsi un'altra richiesta.

import { ITEMS, KINDS, DECOR, RARITY } from '../js/items.js';
import { json, fail, letters, obj, int, str } from './util.js';

const MIN = 6e4, DAY = 864e5;
export const MAX_TOK = 50000, MAX_ITEMS = 12;
const ONE = Object.fromEntries(KINDS.map((k) => [k.id, k.one]));
// tutto quello che si può regalare: id → nome, tipo, rarità
export const GIFTS = new Map([...ITEMS.filter((i) => !i.free).map((i) => [i.id, { id: i.id, name: i.name, kind: ONE[i.id.split(':')[0]], r: RARITY[i.r].name, col: RARITY[i.r].col, only: !!i.gift }]),
  ...DECOR.filter((d) => !d.free).map((d) => ['decor:' + d.id, { id: 'decor:' + d.id, name: d.name, kind: 'Arredo del tetto', r: '', col: '#a9b4d6' }])]);

// esistono solo se li regala l'autore
export const ONLY = new Set(ITEMS.filter((i) => i.gift).map((i) => i.id));

export const TABLES = `
  CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, lot TEXT NOT NULL, tokens INTEGER NOT NULL, items TEXT NOT NULL, note TEXT NOT NULL, max INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, exp INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS co_lot ON codes (lot);
  CREATE TABLE IF NOT EXISTS gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, code TEXT NOT NULL, tokens INTEGER NOT NULL, items TEXT NOT NULL, note TEXT NOT NULL, ts INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0);
  CREATE UNIQUE INDEX IF NOT EXISTS gi_once ON gifts (uid, code) WHERE code <> '';
  CREATE INDEX IF NOT EXISTS gi_code ON gifts (code);`;

export const cleanCode = (s) => str(s, 60).toUpperCase().replace(/[^A-Z0-9]/g, '');
export const show = (g) => ({ id: g.id, tokens: g.tokens, items: JSON.parse(g.items), note: g.note, ts: g.ts });
// contenuto scritto nel pannello: solo oggetti che esistono, gettoni nei limiti
export function content(q) {
  const items = [...new Set((Array.isArray(q.items) ? q.items : []).filter((k) => typeof k === 'string' && GIFTS.has(k)))].slice(0, MAX_ITEMS), tokens = int(q.tokens, 0, MAX_TOK);
  return { tokens, items, note: str(q.note, 90).replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim() };
}

// ------------------------------------------------------------ consegna
export function give(h, uid, c, code = '') {
  return h.ctx.storage.transactionSync(() => {
    h.sql.exec('INSERT INTO gifts (uid, code, tokens, items, note, ts) VALUES (?, ?, ?, ?, ?, ?)', uid, code, c.tokens, JSON.stringify(c.items), c.note, Date.now());
    const id = h.one('SELECT MAX(id) AS id FROM gifts WHERE uid = ?', uid).id; deliver(h, uid); h.bump('gifts'); return id;
  });
}
// mette nel salvataggio i regali che aspettano; senza salvataggio aspettano il primo
export function deliver(h, uid) {
  const l = h.all('SELECT * FROM gifts WHERE uid = ? AND done = 0', uid), s = l.length ? h.one('SELECT * FROM saves WHERE uid = ?', uid) : null; if (!s) return false;
  const data = JSON.parse(s.data), p = data.p = obj(data.p); p.owned = obj(p.owned); p.decor = { own: obj(obj(p.decor).own), on: Array.isArray(obj(p.decor).on) ? p.decor.on : ['luci'] };
  for (const g of l) { p.tokens = (+p.tokens || 0) + g.tokens; for (const k of JSON.parse(g.items)) { if (k.startsWith('decor:')) p.decor.own[k.slice(6)] = 1; else p.owned[k] = 1; } }
  // la data resta quella dell'ultimo salvataggio vero: serve a controllare l'esperienza
  h.sql.exec('UPDATE saves SET v = v + 1, data = ? WHERE uid = ?', JSON.stringify(data), uid); h.sql.exec('UPDATE gifts SET done = 1 WHERE uid = ? AND done = 0', uid); return true;
}
// quanto è stato regalato finora: serve al controllo dei salvataggi
export function gifted(h, uid) {
  const l = h.all('SELECT tokens, items FROM gifts WHERE uid = ? AND done = 1', uid);
  return { tokens: l.reduce((a, g) => a + g.tokens, 0), items: [...new Set(l.flatMap((g) => JSON.parse(g.items)))] };
}
export const unseen = (h, uid) => h.all('SELECT * FROM gifts WHERE uid = ? AND done = 1 AND seen = 0 ORDER BY id LIMIT 5', uid).map(show);

// ------------------------------------------------------------ riscatto
export function redeem(h, me, q, ip) {
  if (h.lim.full('c:' + me.uid, 10) || h.lim.full('ci:' + ip, 30)) return fail('Troppi codici sbagliati: riprova tra dieci minuti', 429);
  const code = cleanCode(q.code), c = code && h.one('SELECT * FROM codes WHERE code = ?', code);
  if (!c) { h.lim.ok('c:' + me.uid, 10, 10 * MIN); h.lim.ok('ci:' + ip, 30, 10 * MIN); return fail('Questo codice non esiste. Controlla di averlo scritto bene.', 404); }
  if (h.one('SELECT 1 FROM gifts WHERE uid = ? AND code = ?', me.uid, code)) return fail('Questo codice l\'hai già riscattato', 409, 'gia');
  if (c.off || (c.exp && c.exp < Date.now())) return fail(c.off ? 'Questo codice non vale più' : 'Questo codice è scaduto', 410);
  if (c.max && c.used >= c.max) return fail('Questo codice è già stato usato', 410);
  if (!h.one('SELECT 1 FROM saves WHERE uid = ?', me.uid)) return fail('Sto ancora salvando i tuoi progressi: riprova tra un momento', 409, 'salva');
  h.sql.exec('UPDATE codes SET used = used + 1 WHERE code = ?', code); const id = give(h, me.uid, { tokens: c.tokens, items: JSON.parse(c.items), note: c.note }, code);
  const s = h.one('SELECT * FROM saves WHERE uid = ?', me.uid); return json({ v: s.v, data: JSON.parse(s.data), gift: show(h.one('SELECT * FROM gifts WHERE id = ?', id)) });
}

// ------------------------------------------------------------ codici (pannello)
export function newCodes(h, q) {
  const c = content(q), t = Date.now(), n = int(q.n, 1, 100), max = int(q.max, 0, 100000), exp = q.exp ? int(q.exp, 0, t + 1100 * DAY) : 0, own = cleanCode(q.code);
  if (!c.tokens && !c.items.length) return fail('Metti almeno dei gettoni o un oggetto');
  if (q.exp && exp < t) return fail('La scadenza è già passata');
  if (own && n > 1) return fail('Con un codice scelto da te se ne può creare uno solo');
  if (own && (own.length < 6 || own.length > 20)) return fail('Il codice deve avere da 6 a 20 lettere o numeri');
  if (own && (h.one('SELECT 1 FROM codes WHERE code = ?', own) || h.one('SELECT 1 FROM gifts WHERE code = ?', own))) return fail('Questo codice c\'è già o è già stato usato in passato');
  const lot = letters(8), out = [];
  while (out.length < n) { const k = own || letters(10); if (!own && h.one('SELECT 1 FROM codes WHERE code = ?', k)) continue; h.sql.exec('INSERT INTO codes (code, lot, tokens, items, note, max, exp, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', k, lot, c.tokens, JSON.stringify(c.items), c.note, max, exp, t); out.push(k); }
  h.log('codici', '', `${n === 1 ? out[0] : n + ' codici'}: ${sum(c)}`); return json({ codes: out, lot });
}
export const sum = (c) => [c.tokens ? `${c.tokens} gettoni` : '', ...c.items.map((k) => (GIFTS.has(k) ? GIFTS.get(k).name : k))].filter(Boolean).join(', ');
export const listCodes = (h) => json({ list: h.all('SELECT * FROM codes ORDER BY created DESC, code LIMIT 1000').map((c) => ({ ...c, items: JSON.parse(c.items), off: !!c.off })) });
const which = (h, q) => (q.lot ? h.all('SELECT * FROM codes WHERE lot = ?', str(q.lot, 12)) : h.all('SELECT * FROM codes WHERE code = ?', cleanCode(q.code)));
export function switchCode(h, q) {
  const l = which(h, q); if (!l.length) return fail('Codice non trovato', 404); for (const c of l) h.sql.exec('UPDATE codes SET off = ? WHERE code = ?', q.off ? 1 : 0, c.code);
  h.log(q.off ? 'codice-ferma' : 'codice-riattiva', '', l.length > 1 ? `${l.length} codici` : l[0].code); return json({ ok: true });
}
// si eliminano solo quelli mai usati: degli altri resta traccia di chi li ha avuti
export function dropCode(h, q) {
  const l = which(h, q).filter((c) => !c.used); if (!l.length) return fail('Un codice già usato si può solo fermare'); for (const c of l) h.sql.exec('DELETE FROM codes WHERE code = ?', c.code);
  h.log('codice-via', '', l.length > 1 ? `${l.length} codici` : l[0].code); return json({ ok: true });
}
export function whoUsed(h, q) {
  const l = which(h, q), out = []; for (const c of l) for (const g of h.all('SELECT uid, ts FROM gifts WHERE code = ? ORDER BY ts DESC LIMIT 300', c.code)) { const u = h.user(g.uid); out.push({ code: c.code, uid: u ? u.uid : '', name: u ? u.name : 'Account eliminato', ts: g.ts }); }
  return json({ list: out.sort((a, b) => b.ts - a.ts).slice(0, 500) });
}
