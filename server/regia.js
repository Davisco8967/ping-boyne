// Serpentara Smash — quello che si può fare dal pannello (/admin). La chiave è
// già stata controllata da worker.js. "h" è il banco (hub.js).

import { levelOf } from '../js/save.js';
import { nameKey } from '../js/names.js';
import { json, fail, pick, letters, obj, int, str } from './util.js';
import { MAX_XP } from '../js/save.js';
import { list as daily, drop as dropDaily } from './giorno.js';
import { history } from './doni.js';
import { GIFTS, MAX_TOK, show, giveMany, sent, newCodes, listCodes, switchCode, dropCode, whoUsed } from './regali.js';
import { WHY } from './hub.js';

const DAY = 864e5, PAGE = 40;
// esperienza che serve per arrivare a certi livelli, partendo da zero
const XP_STEPS = [5, 10, 21, 50, 99].map((l) => { let a = 0, b = MAX_XP; while (a < b) { const m = Math.floor((a + b) / 2); if (levelOf(m) >= l) b = m; else a = m + 1; } return [l, a]; });
export const TABLES = `
  CREATE TABLE IF NOT EXISTS bans (uid TEXT PRIMARY KEY, until INTEGER NOT NULL, why TEXT NOT NULL, ts INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, act INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, gifts INTEGER NOT NULL DEFAULT 0, peak INTEGER NOT NULL DEFAULT 0, bad INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, uid TEXT NOT NULL, what TEXT NOT NULL, ts INTEGER NOT NULL);`;

// i giorni sono quelli di Roma, non di Greenwich
const ROME = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (t) => ROME.format(t);

const card = (h, x) => ({ uid: x.uid, name: x.name, rating: x.rating, w: x.w, l: x.l, sus: x.sus, review: !!x.review, dev: !!x.dev, role: !!x.role, ban: !!x.ban, created: x.created, seen: x.seen, ...h.state(x.uid) });

function stato(h) {
  const t = Date.now(), n = (q, ...a) => h.one(q, ...a).n, days = [], got = new Map(h.all('SELECT * FROM days WHERE day >= ?', dayOf(t - 31 * DAY)).map((d) => [d.day, d]));
  // a mezzogiorno il cambio dell'ora non fa saltare né ripetere un giorno
  const noon = Date.parse(dayOf(t) + 'T11:00:00Z'); for (let i = 29; i >= 0; i--) { const day = dayOf(noon - i * DAY); days.push(got.get(day) || { day, act: 0, made: 0, games: 0, gifts: 0, peak: 0, bad: 0 }); }
  return json({ users: n('SELECT COUNT(*) AS n FROM users'), week: n('SELECT COUNT(*) AS n FROM users WHERE seen > ?', t - 7 * DAY), ban: n('SELECT COUNT(*) AS n FROM users WHERE ban = 1'), review: n('SELECT COUNT(*) AS n FROM users WHERE review = 1'), dev: n('SELECT COUNT(*) AS n FROM users WHERE dev = 1'),
    reports: n('SELECT COUNT(*) AS n FROM reports WHERE done = 0'), codes: n('SELECT COUNT(*) AS n FROM codes WHERE off = 0 AND (exp = 0 OR exp > ?) AND (max = 0 OR used < max)', t),
    on: h.online(), live: h.lives.size, mb: Math.round(h.sql.databaseSize / 1e4) / 100, days, first: (h.one('SELECT MIN(day) AS d FROM days') || {}).d || dayOf(t),
    gifts: [...GIFTS.values()], why: WHY, maxTok: MAX_TOK, maxXp: MAX_XP, steps: XP_STEPS });
}
const FILTER = { tutti: '1', sviluppatori: 'dev = 1', sospesi: 'ban = 1', verifica: 'review = 1', nuovi: 'created > ?1' }, SORT = { visto: 'seen DESC', punti: 'rating DESC, w DESC', partite: 'w + l DESC', iscritti: 'created DESC', nome: 'nkey' };
function giocatori(h, q) {
  const key = nameKey(str(q.name, 40)).replace(/[%_]/g, ''), page = int(q.page, 0, 10000), sort = pick(SORT, q.sort) || SORT.visto;
  if (q.f === 'collegati') {
    const l = [...h.onlineIds()].map((id) => h.user(id)).filter((u) => u && u.nkey.includes(key)).sort((a, b) => b.rating - a.rating); return json({ total: l.length, page, size: PAGE, list: l.slice(page * PAGE, page * PAGE + PAGE).map((u) => card(h, u)) });
  }
  // ?1 = da quando si è "nuovi", ?2 = pezzo di nome
  const w = `(${pick(FILTER, q.f) || '1'}) AND nkey LIKE ?2 AND ?1 = ?1`, a = [Date.now() - 7 * DAY, `%${key}%`];
  return json({ total: h.one(`SELECT COUNT(*) AS n FROM users WHERE ${w}`, ...a).n, page, size: PAGE, list: h.all(`SELECT * FROM users WHERE ${w} ORDER BY ${sort} LIMIT ${PAGE} OFFSET ${page * PAGE}`, ...a).map((u) => card(h, u)) });
}
function giocatore(h, u) {
  const s = h.one('SELECT data, ts FROM saves WHERE uid = ?', u.uid), d = s ? JSON.parse(s.data) : null, p = d ? obj(d.p) : {}, tot = obj(p.tot), b = h.one('SELECT * FROM bans WHERE uid = ?', u.uid), nm = (id) => { const o = h.user(id); return o ? o.name : 'Account eliminato'; };
  return json({ ...card(h, u), best: u.best, pos: h.pos(u), cups: { onW: u.onW, king: u.king, derby: u.derby, fcup: u.fcup }, until: u.ban && b ? b.until : 0, why: u.ban && b ? WHY[b.why] || '' : '',
    save: d && { ts: s.ts, level: levelOf(+p.xp || 0), tokens: +p.tokens || 0, games: +tot.games || 0, wins: +tot.wins || 0, pal: Object.values(obj(p.pal)).length, champ: Object.values(obj(d.tour)).filter((v) => v > 0).length },
    friends: h.friendIds(u.uid).length, devices: h.all('SELECT label, created, seen FROM devices WHERE uid = ? ORDER BY seen DESC', u.uid),
    games: h.all('SELECT * FROM games WHERE a = ?1 OR b = ?1 ORDER BY ts DESC LIMIT 25', u.uid).map((g) => { const A = g.a === u.uid, x = g.score.split('-'); return { op: nm(A ? g.b : g.a), uid: A ? g.b : g.a, won: g.w === u.uid, s: A ? x.join('-') : x.reverse().join('-'), d: A ? g.da : g.db, ranked: !!g.ranked, off: !!g.off, odd: g.odd, ts: g.ts }; }),
    gifts: h.all('SELECT * FROM gifts WHERE uid = ? ORDER BY id DESC LIMIT 25', u.uid).map((g) => ({ ...show(h, g), code: g.code, done: !!g.done })), doni: history(h, u.uid),
    reports: h.all('SELECT * FROM reports WHERE who = ? ORDER BY ts DESC LIMIT 25', u.uid).map((r) => ({ id: r.id, why: WHY[r.why] || r.why, by: nm(r.byw), ts: r.ts, done: !!r.done })) });
}
const reports = (h) => json({ list: h.all('SELECT * FROM reports WHERE done = 0 ORDER BY ts DESC LIMIT 200').map((r) => { const o = h.user(r.who), b = h.user(r.byw); return o && { id: r.id, why: WHY[r.why] || r.why, ts: r.ts, by: b ? b.name : 'Account eliminato', byUid: b ? b.uid : '', who: card(h, o) }; }).filter(Boolean) });
const registro = (h) => json({ list: h.all('SELECT * FROM log ORDER BY id DESC LIMIT 200').map((r) => { const u = r.uid && h.user(r.uid); return { op: r.op, what: r.what, ts: r.ts, uid: u ? u.uid : '', name: u ? u.name : '' }; }), bad: h.one('SELECT COALESCE(SUM(bad), 0) AS n FROM days WHERE day >= ?', dayOf(Date.now() - 6 * DAY)).n });

// azioni su una persona sola
const ACT = {
  'giorno-via': (h, u, q) => dropDaily(h, u, q),
  sospendi(h, u, q) {
    const t = Date.now(), d = int(q.days, 0, 365), why = q.why && Object.hasOwn(WHY, q.why) ? q.why : '';
    h.sql.exec('UPDATE users SET ban = ? WHERE uid = ?', q.on ? 1 : 0, u.uid); h.sql.exec('DELETE FROM bans WHERE uid = ?', u.uid);
    if (q.on) { h.sql.exec('INSERT INTO bans VALUES (?, ?, ?, ?)', u.uid, d ? t + d * DAY : 0, why, t); h.each(u.uid, (w) => w.close(4005, 'sospeso')); }
    return q.on ? [d ? `${d} ${d === 1 ? 'giorno' : 'giorni'}` : 'senza scadenza', WHY[why] || ''].filter(Boolean).join(', ') : 'riammesso';
  },
  verifica(h, u, q) { h.sql.exec('UPDATE users SET review = ?, sus = 0 WHERE uid = ?', q.on ? 1 : 0, u.uid); return q.on ? 'punti fermi' : 'tutto a posto'; },
  // account per le prove: nel gioco può sbloccare tutto e usare i trucchi, ma le
  // sue partite non contano per nessuno e non compare in classifica
  sviluppatore(h, u, q) { h.sql.exec('UPDATE users SET dev = ? WHERE uid = ?', q.on ? 1 : 0, u.uid); h.tell(u.uid, { t: 'dev', on: !!q.on }); return q.on ? 'attivato' : 'tolto'; },
  // uno solo alla volta: etichetta oro, oggetti d'autore, un titolo a chi lo batte
  creatore(h, u, q) { h.crown(q.on ? u.uid : ''); return q.on ? 'attivato' : 'tolto'; },
  azzera(h, u) { h.sql.exec('UPDATE users SET rating = 1000, best = 1000, w = 0, l = 0 WHERE uid = ?', u.uid); return `aveva ${u.rating} punti`; },
  nome(h, u) { let n = ''; do n = 'Ospite ' + letters(4); while (h.taken(n, u.uid)); h.sql.exec('UPDATE users SET name = ?, nkey = ?, renamed = 0 WHERE uid = ?', n, nameKey(n), u.uid); h.each(u.uid, (w) => w.close(4002, 'nome')); return ''; },
  elimina(h, u, q) { if (nameKey(q.name) !== u.nkey) return fail('Il nome scritto non corrisponde'); h.erase(u.uid); return ''; },
};
export function regia(h, q) {
  const op = q.op;
  if (op === 'stato') return stato(h); if (op === 'giocatori') return giocatori(h, q); if (op === 'segnalazioni') return reports(h); if (op === 'registro') return registro(h);
  if (op === 'regala') return giveMany(h, q); if (op === 'regalati') return sent(h); if (op === 'giorno') return daily(h);
  if (op === 'codici') return listCodes(h); if (op === 'codice-nuovo') return newCodes(h, q); if (op === 'codice-stato') return switchCode(h, q); if (op === 'codice-via') return dropCode(h, q); if (op === 'codice-chi') return whoUsed(h, q);
  if (op === 'chiudi') { h.sql.exec('UPDATE reports SET done = 1 WHERE id = ?', int(q.id, 0, 1e9)); return json({ ok: true }); }
  const f = pick(ACT, op); if (!f && op !== 'giocatore') return fail('Non esiste', 404);
  const u = q.uid ? h.user(str(q.uid, 16)) : null; if (!u) return fail('Giocatore non trovato', 404); if (op === 'giocatore') return giocatore(h, u);
  const r = f(h, u, q); if (r instanceof Response) return r;
  h.top = h.dayTop = null; h.log(op, op === 'elimina' ? '' : u.uid, r); return json({ ok: true });
}
