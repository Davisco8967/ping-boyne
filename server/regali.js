// Serpentara Smash — i regali: codici da riscattare e regali a una persona sola.
//
// Li consegna il server dentro il salvataggio dell'account, quindi arrivano una
// volta sola, su tutti i dispositivi, e il gioco non può inventarseli. "h" è il
// banco (hub.js): qui niente attende, così tra il controllo e la consegna non
// può infilarsi un'altra richiesta.

import { ITEMS, KINDS, DECOR, RARITY } from '../js/items.js';
import { MAX_XP } from '../js/save.js';
import { json, fail, letters, obj, int, str, pick } from './util.js';
import { spent } from './doni.js';

const MIN = 6e4, DAY = 864e5;
// nessun limite a quello che si regala: questi sono solo i numeri più grandi che stanno in un salvataggio
export const MAX_TOK = 999999999;
const ONE = Object.fromEntries(KINDS.map((k) => [k.id, k.one]));
// tutto quello che si può regalare: id → nome, tipo, rarità
export const GIFTS = new Map([...ITEMS.filter((i) => !i.free).map((i) => [i.id, { id: i.id, name: i.name, kind: ONE[i.id.split(':')[0]], r: RARITY[i.r].name, col: RARITY[i.r].col, only: !!i.gift }]),
  ...DECOR.filter((d) => !d.free).map((d) => ['decor:' + d.id, { id: 'decor:' + d.id, name: d.name, kind: d.slot ? 'Stile del tetto' : 'Arredo del tetto', r: '', col: '#a9b4d6' }])]);

// esistono solo se li regala l'autore
export const ONLY = new Set(ITEMS.filter((i) => i.gift).map((i) => i.id));
// own: quali di questi può mostrare un giocatore, uno per uno (es. ['skin:natale'])
export const may = (own, id) => !ONLY.has(id) || (Array.isArray(own) && own.includes(id));

export const TABLES = `
  CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, lot TEXT NOT NULL, tokens INTEGER NOT NULL, items TEXT NOT NULL, note TEXT NOT NULL, max INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, exp INTEGER NOT NULL, off INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS co_lot ON codes (lot);
  CREATE TABLE IF NOT EXISTS gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, code TEXT NOT NULL, tokens INTEGER NOT NULL, items TEXT NOT NULL, note TEXT NOT NULL, ts INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL DEFAULT 0);
  CREATE UNIQUE INDEX IF NOT EXISTS gi_once ON gifts (uid, code) WHERE code <> '';
  CREATE INDEX IF NOT EXISTS gi_code ON gifts (code);`;

export const cleanCode = (s) => str(s, 60).toUpperCase().replace(/[^A-Z0-9]/g, '');
export const show = (h, g) => ({ id: g.id, tokens: g.tokens, xp: g.xp, items: JSON.parse(g.items), note: g.note, ts: g.ts, ...(g.da ? { from: name(h, g.da) } : {}) });
const name = (h, uid) => (h.user(uid) || { name: 'Un amico' }).name;
// colonne aggiunte dopo la prima versione: l'esperienza regalata e l'amico che ha fatto il regalo
export function upgrade(h) { for (const t of ['codes', 'gifts']) if (!h.all(`PRAGMA table_info(${t})`).some((c) => c.name === 'xp')) h.sql.exec(`ALTER TABLE ${t} ADD COLUMN xp INTEGER NOT NULL DEFAULT 0`); if (!h.all('PRAGMA table_info(gifts)').some((c) => c.name === 'da')) h.sql.exec('ALTER TABLE gifts ADD COLUMN da TEXT NOT NULL DEFAULT \'\''); }
// contenuto scritto nel pannello: solo oggetti che esistono, quanti se ne vuole
export function content(q) {
  const items = [...new Set((Array.isArray(q.items) ? q.items : []).filter((k) => typeof k === 'string' && GIFTS.has(k)))], tokens = int(q.tokens, 0, MAX_TOK), xp = int(q.xp, 0, MAX_XP);
  return { tokens, xp, items, note: str(q.note, 200).replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim() };
}

// ------------------------------------------------------------ consegna
export const empty = (c) => !c.tokens && !c.xp && !c.items.length && 'Metti dei gettoni, dell\'esperienza o almeno un oggetto';
export function put(h, uid, c, code, ts, da = '') {
  h.sql.exec('INSERT INTO gifts (uid, code, tokens, xp, items, note, ts, da) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', uid, code, c.tokens, c.xp || 0, JSON.stringify(c.items), c.note, ts, da);
  return h.one('SELECT MAX(id) AS id FROM gifts WHERE uid = ?', uid).id;
}
export const give = (h, uid, c, code = '', ts = Date.now()) => h.ctx.storage.transactionSync(() => { const id = put(h, uid, c, code, ts); deliver(h, uid); h.bump('gifts'); return id; });
// mette nel salvataggio i regali che aspettano; senza salvataggio aspettano il primo
export function deliver(h, uid) {
  const l = h.all('SELECT * FROM gifts WHERE uid = ? AND done = 0', uid), s = l.length ? h.one('SELECT * FROM saves WHERE uid = ?', uid) : null; if (!s) return false;
  const data = JSON.parse(s.data), p = data.p = obj(data.p); p.owned = obj(p.owned); p.decor = { own: obj(obj(p.decor).own), on: Array.isArray(obj(p.decor).on) ? p.decor.on : ['luci'] };
  for (const g of l) { p.tokens = (+p.tokens || 0) + g.tokens; p.xp = Math.min(MAX_XP, (+p.xp || 0) + g.xp); for (const k of JSON.parse(g.items)) { if (k.startsWith('decor:')) p.decor.own[k.slice(6)] = 1; else p.owned[k] = 1; } }
  // la data resta quella dell'ultimo salvataggio vero: serve a controllare l'esperienza
  h.sql.exec('UPDATE saves SET v = v + 1, data = ? WHERE uid = ?', JSON.stringify(data), uid); h.sql.exec('UPDATE gifts SET done = 1 WHERE uid = ? AND done = 0', uid); return true;
}
// quanto è stato regalato finora, meno quello che ha regalato lui: serve al controllo dei salvataggi
export function gifted(h, uid) {
  const l = h.all('SELECT tokens, items FROM gifts WHERE uid = ? AND done = 1', uid);
  return { tokens: l.reduce((a, g) => a + g.tokens, 0) - spent(h, uid), items: [...new Set(l.flatMap((g) => JSON.parse(g.items)))] };
}
export const unseen = (h, uid) => h.all('SELECT * FROM gifts WHERE uid = ? AND done = 1 AND seen = 0 ORDER BY id LIMIT 30', uid).map((g) => show(h, g));

// ------------------------------------------------------------ riscatto
export function redeem(h, me, q, ip) {
  if (h.lim.full('c:' + me.uid, 10) || h.lim.full('ci:' + ip, 30)) return fail('Troppi codici sbagliati: riprova tra dieci minuti', 429);
  const code = cleanCode(q.code), c = code && h.one('SELECT * FROM codes WHERE code = ?', code);
  if (!c) { h.lim.ok('c:' + me.uid, 10, 10 * MIN); h.lim.ok('ci:' + ip, 30, 10 * MIN); return fail('Questo codice non esiste. Controlla di averlo scritto bene.', 404); }
  if (h.one('SELECT 1 FROM gifts WHERE uid = ? AND code = ?', me.uid, code)) return fail('Questo codice l\'hai già riscattato', 409, 'gia');
  if (c.off || (c.exp && c.exp < Date.now())) return fail(c.off ? 'Questo codice non vale più' : 'Questo codice è scaduto', 410);
  if (c.max && c.used >= c.max) return fail('Questo codice è già stato usato', 410);
  if (!h.one('SELECT 1 FROM saves WHERE uid = ?', me.uid)) return fail('Sto ancora salvando i tuoi progressi: riprova tra un momento', 409, 'salva');
  h.sql.exec('UPDATE codes SET used = used + 1 WHERE code = ?', code); const id = give(h, me.uid, { tokens: c.tokens, xp: c.xp, items: JSON.parse(c.items), note: c.note }, code);
  const s = h.one('SELECT * FROM saves WHERE uid = ?', me.uid); return json({ v: s.v, data: JSON.parse(s.data), gift: show(h, h.one('SELECT * FROM gifts WHERE id = ?', id)) });
}

// ------------------------------------------------------------ codici (pannello)
export function newCodes(h, q) {
  const c = content(q), t = Date.now(), n = int(q.n, 1, 1000), max = int(q.max, 0, 1e9), exp = q.exp ? int(q.exp, 0, 8e15) : 0, own = cleanCode(q.code);
  if (empty(c)) return fail(empty(c));
  if (q.exp && exp < t) return fail('La scadenza è già passata');
  if (own && n > 1) return fail('Con un codice scelto da te se ne può creare uno solo');
  if (own && (own.length < 3 || own.length > 30)) return fail('Il codice deve avere almeno 3 lettere o numeri');
  if (own && (h.one('SELECT 1 FROM codes WHERE code = ?', own) || h.one('SELECT 1 FROM gifts WHERE code = ?', own))) return fail('Questo codice c\'è già o è già stato usato in passato');
  const lot = letters(8), out = [];
  while (out.length < n) { const k = own || letters(10); if (!own && h.one('SELECT 1 FROM codes WHERE code = ?', k)) continue; h.sql.exec('INSERT INTO codes (code, lot, tokens, xp, items, note, max, exp, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', k, lot, c.tokens, c.xp, JSON.stringify(c.items), c.note, max, exp, t); out.push(k); }
  h.log('codici', '', `${n === 1 ? out[0] : n + ' codici'}: ${sum(c)}`); return json({ codes: out, lot });
}
export const sum = (c) => [c.tokens ? `${c.tokens} gettoni` : '', c.xp ? `${c.xp} esperienza` : '', ...(c.items.length > 6 ? [`${c.items.length} oggetti`] : c.items.map((k) => (GIFTS.has(k) ? GIFTS.get(k).name : k)))].filter(Boolean).join(', ');
export const listCodes = (h) => json({ list: h.all('SELECT * FROM codes ORDER BY created DESC, code LIMIT 5000').map((c) => ({ ...c, items: JSON.parse(c.items), off: !!c.off })) });
const which = (h, q) => (q.lot ? h.all('SELECT * FROM codes WHERE lot = ?', str(q.lot, 12)) : h.all('SELECT * FROM codes WHERE code = ?', cleanCode(q.code)));
export function switchCode(h, q) {
  const l = which(h, q); if (!l.length) return fail('Codice non trovato', 404); for (const c of l) h.sql.exec('UPDATE codes SET off = ? WHERE code = ?', q.off ? 1 : 0, c.code);
  h.log(q.off ? 'codice-ferma' : 'codice-riattiva', '', l.length > 1 ? `${l.length} codici` : l[0].code); return json({ ok: true });
}
// ------------------------------------------------------------ regali mandati dal pannello
const WEEK = 7 * DAY;
const GROUP = { tutti: (h) => h.all('SELECT uid FROM users').map((u) => u.uid), attivi: (h) => h.all('SELECT uid FROM users WHERE seen > ?', Date.now() - WEEK).map((u) => u.uid), collegati: (h) => [...h.onlineIds()] };
export const groups = (h) => ({ tutti: h.one('SELECT COUNT(*) AS n FROM users').n, attivi: h.one('SELECT COUNT(*) AS n FROM users WHERE seen > ?', Date.now() - WEEK).n, collegati: h.online() });
// a uno, a più persone scelte o a un gruppo intero
export function giveMany(h, q) {
  const c = content(q), t = Date.now(); if (empty(c)) return fail(empty(c));
  const g = pick(GROUP, q.gruppo), l = [...new Set(g ? g(h) : (Array.isArray(q.uids) ? q.uids : [q.uid]).map((u) => str(u, 16)))].map((u) => h.user(u)).filter(Boolean);
  if (!l.length) return fail(g ? 'In questo gruppo adesso non c\'è nessuno' : 'Scegli almeno un giocatore', 404);
  for (const u of l) { give(h, u.uid, c, '', t); h.tell(u.uid, { t: 'regalo' }); }
  h.log('regala', l.length === 1 ? l[0].uid : '', (l.length === 1 ? '' : `a ${l.length} giocatori: `) + sum(c)); return json({ ok: true, n: l.length, name: l[0].name });
}
// gli ultimi: quelli mandati insieme a più persone stanno in una riga sola
export const sent = (h) => json({ list: h.all("SELECT MIN(uid) AS uid, COUNT(*) AS n, SUM(done) AS done, SUM(seen) AS seen, tokens, xp, items, note, ts FROM gifts WHERE code = '' AND da = '' GROUP BY ts, tokens, xp, items, note ORDER BY ts DESC LIMIT 100").map((g) => { const u = g.n === 1 ? h.user(g.uid) : null; return { uid: u ? u.uid : '', name: g.n > 1 ? '' : u ? u.name : 'Account eliminato', n: g.n, done: g.done, seen: g.seen, tokens: g.tokens, xp: g.xp, items: JSON.parse(g.items), note: g.note, ts: g.ts }; }), groups: groups(h) });
// si eliminano solo quelli mai usati: degli altri resta traccia di chi li ha avuti
export function dropCode(h, q) {
  const l = which(h, q).filter((c) => !c.used); if (!l.length) return fail('Un codice già usato si può solo fermare'); for (const c of l) h.sql.exec('DELETE FROM codes WHERE code = ?', c.code);
  h.log('codice-via', '', l.length > 1 ? `${l.length} codici` : l[0].code); return json({ ok: true });
}
export function whoUsed(h, q) {
  const l = which(h, q), out = []; for (const c of l) for (const g of h.all('SELECT uid, ts FROM gifts WHERE code = ? ORDER BY ts DESC LIMIT 300', c.code)) { const u = h.user(g.uid); out.push({ code: c.code, uid: u ? u.uid : '', name: u ? u.name : 'Account eliminato', ts: g.ts }); }
  return json({ list: out.sort((a, b) => b.ts - a.ts).slice(0, 500) });
}
