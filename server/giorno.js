// Serpentara Smash — la classifica della sfida del giorno. La vedono tutti,
// anche senza account; per entrarci serve un nome. Il punteggio non arriva dal
// gioco: lo calcola il server rigiocando i colpi (js/replay.js).

import { json, fail, str } from './util.js';
import { dayOf } from './regia.js';

const DAY = 864e5, MIN = 6e4, KEEP = 60, TOP = 50;
export const TABLES = `
  CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, uid TEXT NOT NULL, score INTEGER NOT NULL, ts INTEGER NOT NULL, odd TEXT NOT NULL, PRIMARY KEY (day, uid));
  CREATE INDEX IF NOT EXISTS da_top ON daily (day, score DESC, ts);`;
// chi conta: non i sospesi, non chi è in verifica, non gli account per le prove
const FROM = 'FROM daily d JOIN users u ON u.uid = d.uid WHERE d.day = ?1 AND u.ban = 0 AND u.review = 0 AND u.dev = 0';
const ORDER = 'ORDER BY d.score DESC, d.ts';          // a parità di punti, chi ci è arrivato prima
const before = (t) => dayOf(Date.parse(dayOf(t) + 'T11:00:00Z') - DAY);
export const clean = (h) => h.sql.exec('DELETE FROM daily WHERE day < ?', dayOf(Date.now() - KEEP * DAY));

function top(h, day) {
  const c = h.dayTop || (h.dayTop = new Map()), q = c.get(day); if (q && Date.now() - q.ts < 5000) return q;
  if (c.size > 4) c.clear(); const r = { ts: Date.now(), n: h.one(`SELECT COUNT(*) AS n ${FROM}`, day).n, l: h.all(`SELECT d.uid, u.name, d.score ${FROM} ${ORDER} LIMIT ${TOP}`, day) }; c.set(day, r); return r;
}
function mine(h, uid, day) {
  const r = h.one(`SELECT d.score, d.ts ${FROM} AND d.uid = ?2`, day, uid); if (!r) return null;
  const pos = h.one(`SELECT COUNT(*) AS n ${FROM} AND (d.score > ?2 OR (d.score = ?2 AND d.ts < ?3))`, day, r.score, r.ts).n + 1;
  const up = pos > 1 ? h.one(`SELECT u.name, d.score ${FROM} AND (d.score > ?2 OR (d.score = ?2 AND d.ts < ?3)) ORDER BY d.score, d.ts DESC LIMIT 1`, day, r.score, r.ts) : null;
  return { score: r.score, pos, up };
}

// me = null per chi guarda senza account: vede nomi e punti, niente altro
export function board(h, me, q) {
  const t = Date.now(), today = dayOf(t), day = q.ieri ? before(t) : today;
  const row = (r, i) => ({ pos: i + 1, name: r.name, score: r.score, ...(me ? { uid: r.uid, me: r.uid === me.uid } : null) });
  if (me && q.amici) { const l = [me.uid, ...h.friendIds(me.uid)].map((id) => h.one(`SELECT d.uid, u.name, d.score, d.ts ${FROM} AND d.uid = ?2`, day, id)).filter(Boolean).sort((a, b) => b.score - a.score || a.ts - b.ts); return json({ day, n: l.length, top: l.map(row), mine: mine(h, me.uid, day) }); }
  const T = top(h, day), y = q.ieri ? null : top(h, before(t)); return json({ day, n: T.n, top: T.l.map(row), mine: me ? mine(h, me.uid, day) : null, crea: (h.boss() || { name: '' }).name, prev: y ? y.l.slice(0, 3).map((r) => ({ name: r.name, score: r.score })) : [] });
}

export async function submit(h, me, q, ip) {
  if (me.dev) return fail('Le prove con un account sviluppatore non entrano in classifica', 403, 'dev');
  if (!h.lim.ok('g:' + me.uid, 8, MIN) || !h.lim.ok('gi:' + ip, 40, MIN)) return fail('Troppe sfide in un minuto: aspetta un momento', 429);
  // chi comincia poco prima di mezzanotte ha tempo di finire
  const t = Date.now(), day = str(q.day, 10); if (day !== dayOf(t) && day !== dayOf(t - 15 * MIN)) return fail('Questa non è più la sfida di oggi', 410, 'ieri');
  // la partita si rigioca in un tavolo a parte: qui il lavoro degli altri non aspetta
  const r = await h.table('giorno-' + me.uid).judge(day, q.log); if (!r || r.why) return fail('I colpi di questa sfida non tornano: rigiocala', 400, 'colpi');
  if (!h.user(me.uid)) return fail('Non esiste', 404); const old = h.one('SELECT score FROM daily WHERE day = ? AND uid = ?', day, me.uid), record = r.score > 0 && (!old || r.score > old.score);
  if (record) { h.sql.exec('INSERT INTO daily VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (day, uid) DO UPDATE SET score = ?3, ts = ?4, odd = ?5', day, me.uid, r.score, Date.now(), r.odd.join(' ')); if (h.dayTop) h.dayTop.delete(day); }
  return json({ day, score: r.score, record, n: top(h, day).n, mine: mine(h, me.uid, day) });
}

// ------------------------------------------------------------ pannello
export function list(h) {
  const t = Date.now(), one = (day) => ({ day, n: top(h, day).n, list: h.all(`SELECT d.uid, u.name, d.score, d.ts, d.odd ${FROM} ${ORDER} LIMIT 20`, day) }); return json({ days: [one(dayOf(t)), one(before(t))] });
}
export function drop(h, u, q) { const day = str(q.day, 10), r = h.one('SELECT score FROM daily WHERE day = ? AND uid = ?', day, u.uid); if (!r) return fail('Non c\'è più', 404); h.sql.exec('DELETE FROM daily WHERE day = ? AND uid = ?', day, u.uid); if (h.dayTop) h.dayTop.clear(); return `${r.score} punti, ${day}`; }
