// Serpentara Smash — regali tra amici. I gettoni li toglie il server dal
// salvataggio di chi regala e nello stesso istante mette il regalo in quello di
// chi riceve: tutto insieme o niente. "h" è il banco (hub.js); qui niente
// attende, quindi due richieste non si possono accavallare.

import { TOKENS, MSG, SEND, GET, giftable } from '../js/doni.js';
import { levelOf } from '../js/save.js';
import { json, fail, obj, int, str } from './util.js';
import { put, deliver } from './regali.js';

const MIN = 6e4, DAY = 864e5;
export const TABLES = `
  CREATE TABLE IF NOT EXISTS doni (id INTEGER PRIMARY KEY AUTOINCREMENT, da TEXT NOT NULL, a TEXT NOT NULL, k TEXT NOT NULL, cost INTEGER NOT NULL, tokens INTEGER NOT NULL, item TEXT NOT NULL, gift INTEGER NOT NULL, thx INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS do_once ON doni (da, k); CREATE INDEX IF NOT EXISTS do_a ON doni (a, ts); CREATE INDEX IF NOT EXISTS do_g ON doni (gift);`;

const made = (h, uid) => h.one('SELECT COUNT(*) AS n FROM doni WHERE da = ? AND ts > ?', uid, Date.now() - DAY).n;
export const left = (h, uid) => Math.max(0, SEND - made(h, uid));
// quanto ha speso in regali: serve al controllo dei salvataggi (regali.js, gifted)
export const spent = (h, uid) => h.one('SELECT COALESCE(SUM(cost), 0) AS n FROM doni WHERE da = ?', uid).n;

export function donate(h, me, q) {
  if (me.ban) return fail('Con l\'account sospeso non si possono fare regali', 403);
  if (!h.lim.ok('do:' + me.uid, 30, 10 * MIN)) return fail('Troppe richieste, riprova tra poco', 429);
  const mine = () => { const s = h.one('SELECT * FROM saves WHERE uid = ?', me.uid); return s && { v: s.v, data: JSON.parse(s.data) }; };
  const k = str(q.k, 20); if (!/^[a-z0-9]{8,20}$/.test(k)) return fail('Richiesta non valida');
  // la risposta di prima si era persa: il regalo è già partito, non se ne fa un altro
  if (h.one('SELECT 1 FROM doni WHERE da = ? AND k = ?', me.uid, k)) return json({ ...mine(), left: left(h, me.uid) });
  const o = h.user(str(q.uid, 16)); if (!o || o.uid === me.uid || !h.isFriend(me.uid, o.uid) || h.blocked(me.uid, o.uid)) return fail('I regali si fanno solo agli amici', 403);
  const it = q.item ? giftable(str(q.item, 40)) : null, tokens = it ? 0 : int(q.tokens, 0, 1e9), cost = it ? it.price : tokens;
  if (q.item ? !it : !TOKENS.includes(tokens)) return fail('Questo non si può regalare');
  if (!left(h, me.uid)) return fail(`Oggi hai già fatto ${SEND} regali: domani puoi farne altri`, 429);
  if (h.one('SELECT COUNT(*) AS n FROM doni WHERE a = ? AND ts > ?', o.uid, Date.now() - DAY).n >= GET) return fail(`Oggi ${o.name} ha già ricevuto tanti regali: riprova domani`, 429);
  const s = mine(); if (!s) return fail('Sto ancora salvando i tuoi progressi: riprova tra un momento', 409, 'salva');
  const p = s.data.p = obj(s.data.p), have = Math.max(0, Math.floor(+p.tokens || 0));
  if (it && levelOf(+p.xp || 0) < it.lv) return fail(`Questo oggetto si può regalare dal livello ${it.lv}`, 403);
  if (have < cost) return fail(`Ti mancano ${cost - have} gettoni`, 409);
  if (it && owns(h, o.uid, it.id)) return fail(`${o.name} ce l'ha già`, 409);
  const t = Date.now(); h.ctx.storage.transactionSync(() => {
    p.tokens = have - cost; h.sql.exec('UPDATE saves SET v = v + 1, data = ? WHERE uid = ?', JSON.stringify(s.data), me.uid);
    const g = put(h, o.uid, { tokens, xp: 0, items: it ? [it.id] : [], note: MSG[int(q.msg, 0, MSG.length - 1)] }, '', t, me.uid);
    h.sql.exec('INSERT INTO doni (da, a, k, cost, tokens, item, gift, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', me.uid, o.uid, k, cost, tokens, it ? it.id : '', g, t); deliver(h, o.uid);
  });
  h.bump('gifts'); h.tell(o.uid, { t: 'regalo' }); return json({ ...mine(), left: left(h, me.uid) });
}
// tra quello che ha salvato e i regali ancora da consegnare
function owns(h, uid, id) {
  const s = h.one('SELECT data FROM saves WHERE uid = ?', uid), p = s ? obj(JSON.parse(s.data).p) : {}, d = id.startsWith('decor:') ? id.slice(6) : '';
  return !!(d ? obj(obj(p.decor).own)[d] : obj(p.owned)[id]) || h.all('SELECT items FROM gifts WHERE uid = ? AND done = 0', uid).some((g) => JSON.parse(g.items).includes(id));
}

// chi ha ricevuto ringrazia con un tocco, una volta sola
export function thank(h, me, q) {
  const d = h.one('SELECT * FROM doni WHERE gift = ? AND a = ? AND thx = 0', int(q.id, 0, 1e12), me.uid); if (!d) return json({ ok: true });
  h.sql.exec('UPDATE doni SET thx = ? WHERE id = ?', h.socks(d.da).length ? 2 : 1, d.id); h.tell(d.da, { t: 'grazie', name: me.name }); return json({ ok: true });
}
// i ringraziamenti arrivati mentre non era collegato
export function thanks(h, uid) {
  const l = h.all('SELECT DISTINCT a FROM doni WHERE da = ? AND thx = 1', uid).map((r) => h.user(r.a)).filter(Boolean).map((u) => u.name); if (l.length) h.sql.exec('UPDATE doni SET thx = 2 WHERE da = ? AND thx = 1', uid); return l.slice(0, 5);
}
// account eliminato: chi gli aveva fatto un regalo non riprende i gettoni, ma il nome sparisce
export function forget(h, uid) { h.sql.exec('DELETE FROM doni WHERE da = ?', uid); h.sql.exec('UPDATE doni SET a = \'\' WHERE a = ?', uid); h.sql.exec('UPDATE gifts SET da = \'-\' WHERE da = ?', uid); }
// per il pannello
export const history = (h, uid) => h.all('SELECT * FROM doni WHERE da = ?1 OR a = ?1 ORDER BY id DESC LIMIT 25', uid).map((d) => { const mine = d.da === uid, u = h.user(mine ? d.a : d.da); return { out: mine, uid: u ? u.uid : '', name: u ? u.name : 'Account eliminato', tokens: d.tokens, items: d.item ? [d.item] : [], ts: d.ts }; });
