// Serpentara Smash — il banco: account, dispositivi, salvataggi, amici,
// classifica, chi è collegato, chi cerca un avversario.
//
// Che cosa si salva di una persona: il nome scelto, l'impronta della chiave e
// dei dispositivi collegati (mai la chiave in chiaro), i progressi del gioco, le
// partite classificate, gli amici, i regali ricevuti. Niente email, telefono, password o
// indirizzi di rete.

import { DurableObject } from 'cloudflare:workers';
import { nameError, nameKey, tidy, alike } from '../js/names.js';
import { check, ONLINE } from '../js/save.js';
import { json, fail, hash, pick, letters, token, newUid, obj, int, str, Limits, accept, refuse, say, read, wsSecret, heartbeat, alive, CODE, PROTO } from './util.js';
import { regia, dayOf, TABLES as T_REGIA } from './regia.js';
import { board, submit, clean, TABLES as T_GIORNO } from './giorno.js';
import { redeem, give, deliver, gifted, unseen, upgrade, ONLY, TABLES as T_REGALI } from './regali.js';
import { donate, thank, thanks, forget, left, TABLES as T_DONI } from './doni.js';

const DAY = 864e5, MIN = 6e4;
const RENAME = 7 * DAY, HOLD = 14 * DAY;         // ogni quanto si cambia nome; per quanto il vecchio resta libero solo per te
const ASLEEP = 730 * DAY;                        // account mai più usati: via dopo due anni
const DEVICES = 8, FRIENDS = 100, ASKS = 60;
const FRESH = DAY;                               // un dispositivo collegato con un codice aspetta un giorno prima di poter cambiare chiave, cacciare gli altri o eliminare
const AUTHOR = 'Davisco8095';                    // il nome nei crediti: nessun altro può prenderlo, né uno che gli somiglia
const REVIEW = 3;                                // partite strane di fila prima di fermare il punteggio
const BEAT = 'title:creatore';
const TROPHY = { king: 'king', derby: 'derby', cup: 'fcup' };
export const WHY = { nome: 'Nome offensivo', scorretto: 'Comportamento scorretto', trucco: 'Sospetto trucco' };

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.lim = new Limits(); this.top = null; this.lives = new Map(); heartbeat(ctx);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, name TEXT NOT NULL, nkey TEXT NOT NULL UNIQUE, khash TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 1000, best INTEGER NOT NULL DEFAULT 1000,
        w INTEGER NOT NULL DEFAULT 0, l INTEGER NOT NULL DEFAULT 0, onW INTEGER NOT NULL DEFAULT 0, king INTEGER NOT NULL DEFAULT 0, derby INTEGER NOT NULL DEFAULT 0, fcup INTEGER NOT NULL DEFAULT 0,
        sus INTEGER NOT NULL DEFAULT 0, review INTEGER NOT NULL DEFAULT 0, ban INTEGER NOT NULL DEFAULT 0, renamed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, seen INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS by_rating ON users (rating DESC);
      CREATE TABLE IF NOT EXISTS devices (th TEXT PRIMARY KEY, uid TEXT NOT NULL, label TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL, full INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS dev_uid ON devices (uid);
      CREATE TABLE IF NOT EXISTS saves (uid TEXT PRIMARY KEY, v INTEGER NOT NULL, data TEXT NOT NULL, ts INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, uid TEXT NOT NULL, exp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS holds (nkey TEXT PRIMARY KEY, uid TEXT NOT NULL, exp INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS friends (a TEXT NOT NULL, b TEXT NOT NULL, ok INTEGER NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (a, b));
      CREATE INDEX IF NOT EXISTS fr_b ON friends (b);
      CREATE TABLE IF NOT EXISTS blocks (a TEXT NOT NULL, b TEXT NOT NULL, PRIMARY KEY (a, b));
      CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT NOT NULL, w TEXT NOT NULL, score TEXT NOT NULL, da INTEGER NOT NULL, db INTEGER NOT NULL, ranked INTEGER NOT NULL, off INTEGER NOT NULL, odd TEXT NOT NULL, ts INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS g_a ON games (a, ts); CREATE INDEX IF NOT EXISTS g_b ON games (b, ts);
      CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT NOT NULL, byw TEXT NOT NULL, why TEXT NOT NULL, ts INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS tries (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);${T_REGIA}${T_REGALI}${T_GIORNO}${T_DONI}`);
    // colonna aggiunta dopo la prima versione: account per le prove (regia.js)
    if (!this.all('PRAGMA table_info(users)').some((c) => c.name === 'dev')) this.sql.exec('ALTER TABLE users ADD COLUMN dev INTEGER NOT NULL DEFAULT 0');
    upgrade(this);
    // Il creatore del gioco: uno solo, legato all'account e non al nome. La prima
    // volta è chi ha già il nome dei crediti; poi si cambia solo dal pannello.
    if (!this.all('PRAGMA table_info(users)').some((c) => c.name === 'role')) { this.sql.exec('ALTER TABLE users ADD COLUMN role INTEGER NOT NULL DEFAULT 0'); const u = this.one('SELECT uid FROM users WHERE nkey = ?', nameKey(AUTHOR)); if (u) this.crown(u.uid); }
    // i numeri degli ultimi salvataggi arrivati (vedi save)
    if (!this.all('PRAGMA table_info(saves)').some((c) => c.name === 'ids')) this.sql.exec('ALTER TABLE saves ADD COLUMN ids TEXT NOT NULL DEFAULT \'[]\'');
    this.asks = new Map(); this.crowd = { day: '', n: 0 }; if (!this.one('SELECT 1 FROM days LIMIT 1')) this.backfill();
    ctx.blockConcurrencyWhile(async () => { if (await ctx.storage.getAlarm() === null) await ctx.storage.setAlarm(Date.now() + DAY); });
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  one(q, ...a) { return this.all(q, ...a)[0] || null; }
  user(uid) { return this.one('SELECT * FROM users WHERE uid = ?', uid); }
  // conteggi del giorno per il pannello: solo numeri, nessun nome
  bump(col, n = 1, day = dayOf(Date.now())) { this.sql.exec(`INSERT INTO days (day, ${col}) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET ${col} = ${col} + ?2`, day, n); }
  backfill() { for (const u of this.all('SELECT created FROM users')) this.bump('made', 1, dayOf(u.created)); for (const g of this.all('SELECT ts FROM games')) this.bump('games', 1, dayOf(g.ts)); }
  log(op, uid, what = '') { this.sql.exec('INSERT INTO log (op, uid, what, ts) VALUES (?, ?, ?, ?)', op, uid, str(what, 200), Date.now()); }

  // pulizia una volta al giorno
  async alarm() {
    const t = Date.now();
    for (const [q, v] of [['DELETE FROM links WHERE exp < ?', t], ['DELETE FROM tries WHERE exp < ?', t], ['DELETE FROM holds WHERE exp < ?', t], ['DELETE FROM games WHERE ts < ?', t - 90 * DAY], ['DELETE FROM reports WHERE done = 1 AND ts < ?', t - 90 * DAY], ['DELETE FROM devices WHERE seen < ?', t - ASLEEP], ['DELETE FROM log WHERE ts < ?', t - 365 * DAY]]) this.sql.exec(q, v);
    for (const u of this.all('SELECT uid FROM users WHERE seen < ? LIMIT 200', t - ASLEEP)) this.erase(u.uid);
    clean(this); await this.ctx.storage.setAlarm(t + DAY);
  }

  // ------------------------------------------------------------ richieste
  async fetch(req) {
    const url = new URL(req.url), ip = req.headers.get('x-ip') || '';
    if (url.pathname === '/ws') return this.open(req);
    let q = {}; if (req.method === 'POST') { const text = await req.text(); if (text.length > (url.pathname === '/api/sfida' ? 80000 : 40000)) return fail('Troppi dati', 413); try { q = obj(JSON.parse(text)); } catch (e) { return fail('Richiesta non valida'); } }
    const op = url.pathname.slice(5);
    if (op === 'admin') return req.headers.get('x-admin') === '1' ? this.admin(q) : fail('Non esiste', 404);
    if (req.method !== 'POST') return op === 'stato' ? json({ ok: true, v: PROTO, crea: (this.boss() || { name: '' }).name }) : fail('Non esiste', 404);
    if (!this.lim.ok('r:' + ip, 240, MIN)) return fail('Troppe richieste, aspetta un minuto', 429);
    if (op === 'nuovo') return this.create(q, ip);
    if (op === 'entra') return this.login(q, ip);
    if (op === 'collega') return this.link(q, ip);
    if (op === 'nome') { const e = nameError(q.name) || (this.taken(q.name, '') ? 'Questo nome è già preso' : ''); return json({ ok: !e, error: e }); }
    const me = await this.who((req.headers.get('Authorization') || '').replace(/^Bearer /, ''));
    if (op === 'giorno') return board(this, me && !me.ban ? me : null, q);     // la guardano tutti, anche senza account
    if (!me) return fail('Questo dispositivo non è più collegato all\'account', 401, 'fuori');
    if (me.ban && !['io', 'leggi', 'esci', 'elimina'].includes(op)) return fail(me.until ? `Questo account è sospeso fino al ${new Date(me.until).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', timeZone: 'Europe/Rome' })}` : 'Questo account è sospeso', 403);
    const f = pick({ io: 'me', salva: 'save', leggi: 'load', codice: 'code', chiave: 'newKey', rinomina: 'rename', esci: 'logout', elimina: 'remove', amici: 'friends', segnala: 'report', classifica: 'ladder', riscatta: 'redeem', visto: 'seenGift', sfida: 'daily', dona: 'donate', grazie: 'thank' }, op);
    return f ? this[f](me, q, ip) : fail('Non esiste', 404);
  }

  // ------------------------------------------------------------ account
  async who(tok) {
    if (!/^[a-f0-9]{48}$/.test(tok || '')) return null;
    const th = await hash(tok), d = this.one('SELECT * FROM devices WHERE th = ?', th); if (!d) return null;
    const u = this.user(d.uid); if (!u) return null; const t = Date.now(); u.until = 0;
    // una sospensione con scadenza finisce da sola
    if (u.ban) { const b = this.one('SELECT until FROM bans WHERE uid = ?', u.uid); u.until = b ? b.until : 0; if (u.until && u.until < t) { this.sql.exec('UPDATE users SET ban = 0 WHERE uid = ?', u.uid); this.sql.exec('DELETE FROM bans WHERE uid = ?', u.uid); u.ban = u.until = 0; } }
    const back = dayOf(u.seen) !== dayOf(t); if (back) this.bump('act');
    if (back || t - d.seen > 6 * 36e5) { this.sql.exec('UPDATE devices SET seen = ? WHERE th = ?', t, th); this.sql.exec('UPDATE users SET seen = ? WHERE uid = ?', t, u.uid); }
    return { ...u, th, young: !d.full && t - d.created < FRESH ? d.created + FRESH - t : 0 };
  }
  // per tavoli e stanze: solo quello che serve a giocare
  async pass(tok) { const u = await this.who(tok); if (u && !this.lim.ok('p:' + u.uid, 40, MIN)) return { slow: true }; return u && { uid: u.uid, name: u.name, rating: u.rating, ban: !!u.ban, own: this.own(u) }; }
  // chi può mostrare gli oggetti che regala solo l'autore
  boss() { return this.one('SELECT uid, name FROM users WHERE role = 1 LIMIT 1'); }
  crown(uid) {
    this.sql.exec('UPDATE users SET role = CASE WHEN uid = ? THEN 1 ELSE 0 END WHERE role = 1 OR uid = ?', uid, uid); if (uid) { const have = new Set(gifted(this, uid).items), items = [...ONLY].filter((k) => !have.has(k) && k !== BEAT); if (items.length) { give(this, uid, { tokens: 0, xp: 0, items, note: 'Per il creatore del gioco' }); this.tell(uid, { t: 'regalo' }); } }
    const b = this.boss(); for (const w of this.ctx.getWebSockets()) if (this.att(w).u) say(w, { t: 'crea', name: b ? b.name : '' });
  }
  own(u) { return u.dev || u.role ? [...ONLY] : gifted(this, u.uid).items.filter((k) => ONLY.has(k)); }
  taken(name, uid) { if (alike(name, AUTHOR) && !(uid && (this.one('SELECT role FROM users WHERE uid = ?', uid) || {}).role)) return true; const k = nameKey(name), h = this.one('SELECT uid FROM holds WHERE nkey = ? AND exp > ?', k, Date.now()); return !!this.one('SELECT 1 FROM users WHERE nkey = ? AND uid <> ?', k, uid) || !!(h && h.uid !== uid); }
  // full: entrato con la chiave (o appena creato), quindi di sicuro di chi ha l'account
  async device(uid, label, full) {
    const tok = token(), t = Date.now(); this.sql.exec('INSERT INTO devices VALUES (?, ?, ?, ?, ?, ?)', await hash(tok), uid, str(label, 24).replace(/[^\p{L}\p{N} ]/gu, '') || 'Dispositivo', t, t, full ? 1 : 0);
    const l = this.all('SELECT th FROM devices WHERE uid = ? ORDER BY seen DESC, created DESC', uid); for (const d of l.slice(DEVICES)) this.sql.exec('DELETE FROM devices WHERE th = ?', d.th);
    return tok;
  }
  async create(q, ip) {
    const name = tidy(q.name), e = nameError(name); if (e) return fail(e, 400, 'nome');
    if (this.taken(name, '')) return fail('Questo nome è già preso', 409, 'nome');
    if (!this.lim.ok('n:' + ip, 30, 60 * MIN)) return fail('Da questa rete sono già stati creati diversi account: riprova tra un\'ora', 429);
    const uid = newUid(), key = letters(16), t = Date.now();
    const kh = await hash(key); if (this.taken(name, '')) return fail('Questo nome è già preso', 409, 'nome');
    this.sql.exec('INSERT INTO users (uid, name, nkey, khash, created, seen) VALUES (?, ?, ?, ?, ?, ?)', uid, name, nameKey(name), kh, t, t); this.bump('made'); this.bump('act');
    return json({ uid, name, key, token: await this.device(uid, q.device, true) });
  }
  // nome + chiave
  async login(q, ip) {
    const k = nameKey(q.name), key = str(q.key, 60).toUpperCase().replace(/[^A-Z0-9]/g, '');
    // si contano gli errori di chi prova, non quelli sul nome: altrimenti chiunque
    // potrebbe chiudere fuori un altro sbagliando apposta. La chiave ha 80 bit.
    if (this.lim.full('e:' + ip, 12)) return fail('Troppi tentativi: riprova tra dieci minuti', 429);
    const u = this.one('SELECT * FROM users WHERE nkey = ?', k), kh = await hash(key);
    if (!u || kh !== u.khash) { this.lim.ok('e:' + ip, 12, 10 * MIN); return fail('Nome o chiave non corrispondono', 403); }
    this.tell(u.uid, { t: 'nuovoDisp', label: str(q.device, 24) }); return json({ uid: u.uid, name: u.name, token: await this.device(u.uid, q.device, true) });
  }
  // codice usa e getta da un dispositivo già collegato
  code(me) {
    this.sql.exec('DELETE FROM links WHERE uid = ? OR exp < ?', me.uid, Date.now());
    const code = letters(8), exp = Date.now() + 5 * MIN; this.sql.exec('INSERT INTO links VALUES (?, ?, ?)', code, me.uid, exp); return json({ code, ms: 5 * MIN });
  }
  async link(q, ip) {
    if (this.lim.full('e:' + ip, 12)) return fail('Troppi tentativi: riprova tra dieci minuti', 429);
    const code = str(q.code, 20).toUpperCase().replace(/[^A-Z0-9]/g, ''), l = this.one('SELECT * FROM links WHERE code = ?', code);
    if (l) this.sql.exec('DELETE FROM links WHERE code = ?', code);
    const u = l && l.exp > Date.now() ? this.user(l.uid) : null; if (!u) { this.lim.ok('e:' + ip, 12, 10 * MIN); return fail('Codice scaduto o sbagliato: fanne uno nuovo sull\'altro dispositivo', 403); }
    this.tell(u.uid, { t: 'nuovoDisp', label: str(q.device, 24) }); return json({ uid: u.uid, name: u.name, token: await this.device(u.uid, q.device) });
  }
  // Chi si è fatto dare un codice con l'inganno non deve poter rubare l'account
  wait(me, what) { return fail(`Questo dispositivo è collegato da poco: per sicurezza potrai ${what} tra ${Math.ceil(me.young / 36e5)} ore. Da un dispositivo più vecchio, o entrando con la chiave, si può fare subito.`, 403, 'giovane'); }
  async newKey(me) { if (me.young) return this.wait(me, 'creare una chiave nuova'); const key = letters(16); this.sql.exec('UPDATE users SET khash = ? WHERE uid = ?', await hash(key), me.uid); return json({ key }); }
  rename(me, q) {
    const name = tidy(q.name), e = nameError(name), t = Date.now(); if (e) return fail(e); if (name === me.name) return json({ name });
    if (this.taken(name, me.uid)) return fail('Questo nome è già preso', 409);
    const k = nameKey(name); if (k !== me.nkey) {
      const left = me.renamed + RENAME - t; if (left > 0) return fail(`Potrai cambiarlo di nuovo tra ${Math.ceil(left / DAY)} ${left > DAY ? 'giorni' : 'giorno'}`, 429);
      this.sql.exec('INSERT OR REPLACE INTO holds VALUES (?, ?, ?)', me.nkey, me.uid, t + HOLD); this.sql.exec('DELETE FROM holds WHERE nkey = ?', k); this.sql.exec('UPDATE users SET renamed = ? WHERE uid = ?', t, me.uid);
    }
    this.sql.exec('UPDATE users SET name = ?, nkey = ? WHERE uid = ?', name, k, me.uid); this.top = null; this.each(me.uid, (ws, a) => { a.n = name; ws.serializeAttachment(a); }); if (me.role) this.crown(me.uid); return json({ name });
  }
  logout(me, q) {
    if ((q.all || q.id) && me.young) return this.wait(me, 'scollegare gli altri');
    if (q.all) this.sql.exec('DELETE FROM devices WHERE uid = ? AND th <> ?', me.uid, me.th);
    else if (q.id) { const d = this.all('SELECT th FROM devices WHERE uid = ?', me.uid).find((x) => x.th.slice(0, 12) === q.id); if (d) this.sql.exec('DELETE FROM devices WHERE th = ?', d.th); }
    else this.sql.exec('DELETE FROM devices WHERE th = ?', me.th);
    // chi è stato scollegato lo scopre subito
    this.each(me.uid, (ws, a) => { if (!this.one('SELECT 1 FROM devices WHERE th = ?', a.d)) ws.close(4003, 'scollegato'); });
    return json({ ok: true });
  }
  remove(me, q) { if (me.young) return this.wait(me, 'eliminare l\'account'); if (nameKey(q.name) !== me.nkey) return fail('Scrivi il tuo nome per confermare'); this.erase(me.uid); return json({ ok: true }); }
  erase(uid) {
    this.each(uid, (ws) => ws.close(4003, 'eliminato')); const fr = this.all('SELECT a, b FROM friends WHERE a = ? OR b = ?', uid, uid);
    for (const q of ['DELETE FROM users WHERE uid = ?1', 'DELETE FROM devices WHERE uid = ?1', 'DELETE FROM saves WHERE uid = ?1', 'DELETE FROM links WHERE uid = ?1', 'DELETE FROM holds WHERE uid = ?1', 'DELETE FROM friends WHERE a = ?1 OR b = ?1', 'DELETE FROM blocks WHERE a = ?1 OR b = ?1', 'DELETE FROM reports WHERE who = ?1 OR byw = ?1', 'DELETE FROM gifts WHERE uid = ?1', 'DELETE FROM bans WHERE uid = ?1', 'DELETE FROM daily WHERE uid = ?1', 'UPDATE log SET uid = \'\' WHERE uid = ?1']) this.sql.exec(q, uid);
    forget(this, uid);
    // nelle partite degli altri resta il risultato, senza più nessun legame
    this.sql.exec('UPDATE games SET a = \'-\', w = CASE WHEN w = ?1 THEN \'-\' ELSE w END WHERE a = ?1', uid); this.sql.exec('UPDATE games SET b = \'-\', w = CASE WHEN w = ?1 THEN \'-\' ELSE w END WHERE b = ?1', uid);
    this.top = this.dayTop = null; for (const f of fr) this.tell(f.a === uid ? f.b : f.a, { t: 'amici' });
  }

  // tutto quello che riguarda chi chiede
  me(me) {
    const hist = this.all('SELECT * FROM games WHERE a = ?1 OR b = ?1 ORDER BY ts DESC LIMIT 20', me.uid).map((g) => { const A = g.a === me.uid, o = this.user(A ? g.b : g.a), s = g.score.split('-').map(Number); return { op: o ? o.name : 'Giocatore', uid: o ? o.uid : '', won: g.w === me.uid, d: A ? g.da : g.db, s: A ? s : [s[1], s[0]], off: !!g.off, ranked: !!g.ranked, ts: g.ts }; });
    const v = this.one('SELECT v, ts FROM saves WHERE uid = ?', me.uid);
    return json({ uid: me.uid, name: me.name, young: me.young, rating: me.rating, best: me.best, w: me.w, l: me.l, online: this.counts(me), review: !!me.review, dev: !!me.dev, role: me.role ? 1 : 0, crea: (this.boss() || { name: '' }).name, ban: !!me.ban, until: me.until, why: me.ban ? WHY[(this.one('SELECT why FROM bans WHERE uid = ?', me.uid) || {}).why] || '' : '', gifts: unseen(this, me.uid), thx: thanks(this, me.uid), pos: this.pos(me), renameIn: Math.max(0, me.renamed + RENAME - Date.now()), save: v ? { v: v.v, ts: v.ts } : null, hist,
      devices: this.all('SELECT * FROM devices WHERE uid = ? ORDER BY seen DESC', me.uid).map((d) => ({ id: d.th.slice(0, 12), label: d.label, seen: d.seen, me: d.th === me.th })) });
  }
  counts(u) { return Object.fromEntries(ONLINE.map((k) => [k, u[k]])); }

  // ------------------------------------------------------------ salvataggi
  // Ogni salvataggio ha un numero. Se la risposta si perde per strada il gioco non
  // sa se era arrivato: lo chiede con "prev" e così non conta niente due volte.
  had(s, q) { const l = s ? JSON.parse(s.ids) : []; return [q.id, ...(Array.isArray(q.prev) ? q.prev.slice(0, 10) : [])].find((k) => l.includes(k)) || ''; }
  load(me, q) { const s = this.one('SELECT * FROM saves WHERE uid = ?', me.uid); return json(s ? { v: s.v, data: JSON.parse(s.data), had: this.had(s, q) } : { v: 0, data: null }); }
  save(me, q) {
    const s = this.one('SELECT * FROM saves WHERE uid = ?', me.uid), v = s ? s.v : 0;
    // un altro dispositivo ha salvato nel frattempo: il gioco unisce e riprova
    if ((q.v | 0) !== v) return json({ v, data: s ? JSON.parse(s.data) : null, clash: true, had: this.had(s, q) }, 409);
    if (!this.lim.ok('s:' + me.uid, 30, 10 * MIN) || !this.lim.ok('sd:' + me.uid, 400, DAY)) return fail('Salvataggi troppo frequenti', 429);
    const { data, fixed } = check(q.data, s && { data: JSON.parse(s.data), ts: s.ts }, this.counts(me), Date.now(), gifted(this, me.uid)), text = JSON.stringify(data), id = str(q.id, 16), ids = JSON.stringify([...(s ? JSON.parse(s.ids) : []), ...(id ? [id] : [])].slice(-50));
    this.sql.exec('INSERT INTO saves (uid, v, data, ts, ids) VALUES (?, ?, ?, ?, ?) ON CONFLICT (uid) DO UPDATE SET v = excluded.v, data = excluded.data, ts = excluded.ts, ids = excluded.ids', me.uid, v + 1, text, Date.now(), ids);
    // regalo arrivato prima del primo salvataggio: si consegna adesso
    if (deliver(this, me.uid)) { const n = this.one('SELECT * FROM saves WHERE uid = ?', me.uid); return json({ v: n.v, fixed: [...fixed, 'regali'], data: JSON.parse(n.data) }); }
    return json({ v: v + 1, fixed, data: fixed.length ? data : undefined });
  }

  // ------------------------------------------------------------ regali
  redeem(me, q, ip) { return redeem(this, me, q, ip); }
  donate(me, q) { return donate(this, me, q); }
  thank(me, q) { return thank(this, me, q); }
  seenGift(me, q) { this.sql.exec('UPDATE gifts SET seen = 1 WHERE uid = ? AND id <= ? AND done = 1', me.uid, int(q.id, 0, 1e12)); return json({ ok: true }); }

  // ------------------------------------------------------------ amici
  blocked(a, b) { return !!this.one('SELECT 1 FROM blocks WHERE (a = ?1 AND b = ?2) OR (a = ?2 AND b = ?1)', a, b); }
  isFriend(a, b) { return !!this.one('SELECT 1 FROM friends WHERE a = ? AND b = ? AND ok = 1', a, b); }
  friendIds(uid) { return this.all('SELECT b FROM friends WHERE a = ? AND ok = 1', uid).map((r) => r.b); }
  list(me) {
    const card = (uid) => { const u = this.user(uid); return u && { uid, name: u.name, rating: u.rating, ...this.state(uid) }; }, L = (q) => this.all(q, me.uid).map((r) => card(r.x)).filter(Boolean);
    return { doni: left(this, me.uid), friends: L('SELECT b AS x FROM friends WHERE a = ? AND ok = 1'), asks: L('SELECT a AS x FROM friends WHERE b = ?1 AND ok = 0 AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocks.a = ?1 AND blocks.b = friends.a)').map((c) => ({ uid: c.uid, name: c.name })), sent: L('SELECT b AS x FROM friends WHERE a = ? AND ok = 0').map((c) => ({ uid: c.uid, name: c.name })), blocks: L('SELECT b AS x FROM blocks WHERE a = ?').map((c) => ({ uid: c.uid, name: c.name })) };
  }
  friends(me, q) {
    const op = q.op, t = Date.now(); if (!op) return json(this.list(me));
    const o = q.uid ? this.user(str(q.uid, 16)) : this.one('SELECT * FROM users WHERE nkey = ?', nameKey(q.name)); let ok = '';
    if (!o) return fail('Non c\'è nessuno con questo nome', 404); if (o.uid === me.uid) return fail('Questo sei tu');
    if (op === 'chiedi') {
      if (!this.lim.ok('a:' + me.uid, 20, 60 * MIN)) return fail('Troppe richieste, riprova più tardi', 429);
      if (this.isFriend(me.uid, o.uid)) return fail(`Tu e ${o.name} siete già amici`);
      if (this.friendIds(me.uid).length >= FRIENDS) return fail(`Hai già ${FRIENDS} amici`);
      // chi è stato bloccato non lo viene a sapere: la richiesta parte, ma l'altro non la vede
      const shut = !!this.one('SELECT 1 FROM blocks WHERE a = ? AND b = ?', o.uid, me.uid);
      this.sql.exec('DELETE FROM blocks WHERE a = ? AND b = ?', me.uid, o.uid);
      if (this.one('SELECT 1 FROM friends WHERE a = ? AND b = ?', o.uid, me.uid)) { this.join(me.uid, o.uid, t); ok = `Tu e ${o.name} siete amici`; } else {
        ok = `Richiesta mandata a ${o.name}`; if (this.one('SELECT 1 FROM friends WHERE a = ? AND b = ?', me.uid, o.uid)) return json({ ...this.list(me), ok });
        if (this.one('SELECT COUNT(*) AS n FROM friends WHERE b = ? AND ok = 0', o.uid).n >= ASKS) return fail(`${o.name} ha troppe richieste in attesa: riprova più avanti`, 429);
        this.sql.exec('INSERT OR IGNORE INTO friends VALUES (?, ?, 0, ?)', me.uid, o.uid, t); if (!shut) this.tell(o.uid, { t: 'richiesta', name: me.name });
      }
      if (shut) return json({ ...this.list(me), ok });
    } else if (op === 'accetta') { if (!this.one('SELECT 1 FROM friends WHERE a = ? AND b = ? AND ok = 0', o.uid, me.uid)) return fail('La richiesta non c\'è più'); if (this.friendIds(me.uid).length >= FRIENDS) return fail(`Hai già ${FRIENDS} amici`); this.join(me.uid, o.uid, t); ok = `Tu e ${o.name} siete amici`; }
    else if (op === 'togli' || op === 'blocca') { this.sql.exec('DELETE FROM friends WHERE (a = ?1 AND b = ?2) OR (a = ?2 AND b = ?1)', me.uid, o.uid); if (op === 'blocca') this.sql.exec('INSERT OR IGNORE INTO blocks VALUES (?, ?)', me.uid, o.uid); ok = op === 'blocca' ? `${o.name} non può più invitarti né incontrarti` : ''; }
    else if (op === 'sblocca') this.sql.exec('DELETE FROM blocks WHERE a = ? AND b = ?', me.uid, o.uid);
    else return fail('Richiesta non valida');
    if (op !== 'blocca' && op !== 'sblocca') this.tell(o.uid, { t: 'amici' }); return json({ ...this.list(me), ok });
  }
  join(a, b, t) { for (const [x, y] of [[a, b], [b, a]]) this.sql.exec('INSERT OR REPLACE INTO friends VALUES (?, ?, 1, ?)', x, y, t); }
  report(me, q) {
    const o = this.user(str(q.uid, 16)); if (!o || o.uid === me.uid || !Object.hasOwn(WHY, q.why)) return fail('Segnalazione non valida');
    if (!this.lim.ok('g:' + me.uid, 10, DAY)) return fail('Hai già mandato diverse segnalazioni oggi', 429);
    if (!this.one('SELECT 1 FROM reports WHERE who = ? AND byw = ? AND why = ? AND done = 0', o.uid, me.uid, q.why)) this.sql.exec('INSERT INTO reports (who, byw, why, ts) VALUES (?, ?, ?, ?)', o.uid, me.uid, q.why, Date.now());
    return json({ ok: true });
  }

  daily(me, q, ip) { return submit(this, me, q, ip); }

  // ------------------------------------------------------------ classifica
  pos(u) { return u.w + u.l > 0 && !u.review && !u.ban && !u.dev ? this.one('SELECT COUNT(*) AS n FROM users WHERE w + l > 0 AND review = 0 AND ban = 0 AND dev = 0 AND rating > ?', u.rating).n + 1 : 0; }
  ladder(me, q) {
    const row = (r, i) => ({ uid: r.uid, name: r.name, rating: r.rating, w: r.w, l: r.l, pos: i + 1, me: r.uid === me.uid });
    if (q.amici) { const ids = [me.uid, ...this.friendIds(me.uid)]; return json({ top: ids.map((id) => this.user(id)).filter(Boolean).sort((a, b) => b.rating - a.rating).map(row) }); }
    if (!this.top || Date.now() - this.top.ts > 20000) this.top = { ts: Date.now(), l: this.all('SELECT uid, name, rating, w, l FROM users WHERE w + l > 0 AND review = 0 AND ban = 0 AND dev = 0 ORDER BY rating DESC, w DESC LIMIT 50') };
    return json({ top: this.top.l.map(row), pos: this.pos(me) });
  }
  // Risultato di una partita, chiamato solo dal tavolo che l'ha arbitrata.
  // Si può chiamare due volte senza danni: conta la prima.
  settle(g) {
    const done = this.one('SELECT * FROM games WHERE id = ?', g.id), A = this.user(g.a), B = this.user(g.b), t = Date.now(), out = (d) => [A, B].map((u, i) => { const n = u && this.user(u.uid); return { d: d[i], rating: n ? n.rating : 1000, review: !!(n && n.review), online: n ? this.counts(n) : null }; });
    if (done) return out([done.da, done.db]); if (!A || !B || A.uid === B.uid) return out([0, 0]);
    const aw = g.w === A.uid, W = aw ? A : B, L = aw ? B : A; let up = 0, dn = 0;
    // con un account sviluppatore di mezzo non conta niente
    if (A.dev || B.dev) g = { ...g, ranked: false, real: false, odd: [[], []] };
    if (g.ranked && !W.review && !L.review && !W.ban && !L.ban) {
      const e = 1 / (1 + 10 ** ((L.rating - W.rating) / 400)), k = (p) => (p.w + p.l < 10 ? 40 : 24);
      // contro la stessa persona, nello stesso giorno, ogni vittoria vale meno della precedente
      const n = this.one('SELECT COUNT(*) AS n FROM games WHERE ranked = 1 AND ts > ?1 AND ((a = ?2 AND b = ?3) OR (a = ?3 AND b = ?2))', t - DAY, W.uid, L.uid).n, f = n < 2 ? 1 : n < 4 ? 0.5 : n < 6 ? 0.25 : 0,
        // battere account appena nati vale la metà: non conviene crearne per farsi regalare punti
        fresh = L.w + L.l < 3 && W.w + W.l >= 3 ? 0.5 : 1;
      up = Math.round(k(W) * (1 - e) * f * fresh); dn = Math.max(100 - L.rating, -Math.round(k(L) * (1 - e) * f));
      this.sql.exec('UPDATE users SET rating = rating + ?1, best = MAX(best, rating + ?1), w = w + 1 WHERE uid = ?2', up, W.uid); this.sql.exec('UPDATE users SET rating = rating + ?, l = l + 1 WHERE uid = ?', dn, L.uid); this.top = null;
    }
    if (up || dn) for (const u of [W, L]) this.rated(u.uid, this.user(u.uid).rating);
    if (g.real) this.sql.exec('UPDATE users SET onW = onW + 1 WHERE uid = ?', W.uid);
    // chi batte il creatore del gioco lo può scrivere sotto il nome
    if (L.role && g.real && !g.off && !gifted(this, W.uid).items.includes(BEAT)) { give(this, W.uid, { tokens: 0, xp: 0, items: [BEAT], note: `Hai battuto ${L.name}, il creatore del gioco` }); this.tell(W.uid, { t: 'regalo' }); }
    // modi di giocare impossibili: contano solo se si ripetono, e chi gioca pulito li scala
    [A, B].forEach((u, i) => { const odd = g.odd[i].filter((k) => k !== 'lento'), s = odd.length ? Math.min(9, u.sus + 1) : g.long ? Math.max(0, u.sus - 1) : u.sus; if (s !== u.sus) this.sql.exec('UPDATE users SET sus = ?1, review = CASE WHEN ?1 >= ?2 THEN 1 ELSE review END WHERE uid = ?3', s, REVIEW, u.uid); });
    this.sql.exec('INSERT INTO games VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', g.id, A.uid, B.uid, W.uid, g.score.join('-'), aw ? up : dn, aw ? dn : up, g.ranked ? 1 : 0, g.off ? 1 : 0, g.odd.flat().join(','), t); this.bump('games');
    return out(aw ? [up, dn] : [dn, up]);
  }
  trophy(uids, kind) { const c = TROPHY[kind]; if (c) for (const u of uids) this.sql.exec(`UPDATE users SET ${c} = ${c} + 1 WHERE uid = ? AND dev = 0`, u); }

  // ------------------------------------------------------------ chi è collegato
  async open(req) {
    const u = await this.who(wsSecret(req)); if (!u) return refuse(4003, 'scollegato'); if (u.ban) return refuse(4005, 'sospeso'); if (!this.lim.ok('o:' + u.uid, 60, MIN)) return refuse(4008, 'calma');
    const mine = this.socks(u.uid); if (mine.length >= 6) mine[0].close(4001, 'altrove');
    const first = !mine.length, { ws, res } = accept(this.ctx, { u: u.uid, n: u.name, r: u.rating, d: u.th, s: '' });
    say(ws, { t: 'ciao', v: PROTO, name: u.name, rating: u.rating, crea: (this.boss() || { name: '' }).name, asks: this.one('SELECT COUNT(*) AS n FROM friends WHERE b = ?1 AND ok = 0 AND NOT EXISTS (SELECT 1 FROM blocks WHERE blocks.a = ?1 AND blocks.b = friends.a)', u.uid).n }); if (first) this.around(u.uid);
    const day = dayOf(Date.now()), n = this.online(); if (day !== this.crowd.day || n > this.crowd.n) { this.crowd = { day, n }; this.sql.exec('INSERT INTO days (day, peak) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET peak = MAX(peak, ?2)', day, n); }
    return res;
  }
  onlineIds() { return new Set(this.ctx.getWebSockets().filter((w) => w.readyState === 1).map((w) => this.att(w).u).filter(Boolean)); }
  online() { return this.onlineIds().size; }
  att(ws) { return ws.deserializeAttachment() || {}; }
  socks(uid) { return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && this.att(w).u === uid); }
  each(uid, f) { for (const w of this.socks(uid)) f(w, this.att(w)); }
  tell(uid, o) { this.each(uid, (w) => say(w, o)); }
  state(uid) { const l = this.socks(uid); if (!l.length) return { on: false }; const s = l.map((w) => this.att(w).s).find(Boolean) || ''; return { on: true, s }; }
  // gli amici collegati vedono quando arrivi, giochi o te ne vai
  around(uid) { const s = this.state(uid), ids = new Set(this.friendIds(uid)); if (!ids.size) return; for (const w of this.ctx.getWebSockets()) if (ids.has(this.att(w).u)) say(w, { t: 'stato', uid, ...s }); }

  webSocketMessage(ws, data) {
    const m = read(data, 2000), a = this.att(ws); if (!m || !a.u) return;
    if (!this.lim.ok('w:' + a.u, 60, 10000)) { ws.close(4008, 'troppi messaggi'); return; }
    const put = (o) => { Object.assign(a, o); ws.serializeAttachment(a); };
    if (m.t === 'stato') { const s = ['', 'partita', 'stanza'].includes(m.s) ? m.s : ''; if (s !== a.s) { put({ s }); this.around(a.u); } }
    else if (m.t === 'lista') { put({ l: m.on ? 1 : 0 }); if (m.on) say(ws, this.lobby()); }
    else if (m.t === 'cerca') { if (!m.on) { put({ q: null }); return; } if (!a.q) put({ q: { t: Date.now(), arc: !!m.arc, v: int(m.v, 0, 99) }, o: null, ci: m.ci ? 1 : 0 }); if (!a.k) this.pair(ws, a); }
    else if (m.t === 'apri') { const had = !!a.o; put({ o: m.on ? { code: letters(5), arc: !!m.arc } : null, q: null, ci: m.ci ? 1 : 0 }); if (m.on) say(ws, { t: 'aperta', code: a.o.code }); if (m.on || had) this.news(); }
    else if (m.t === 'prendi') { const w = this.ctx.getWebSockets().find((x) => { const b = this.att(x); return x !== ws && b.o && !b.k && b.o.code === m.code && this.awake(x); }), b = w && this.att(w); if (!b || b.u === a.u || this.blocked(a.u, b.u)) { say(ws, { t: 'no', f: 'prendi', why: b && b.u === a.u ? 'Questa partita l\'hai aperta tu' : 'Questa partita non c\'è più' }); return; } put({ ci: m.ci ? 1 : 0 }); this.ask(w, ws, b.o.arc, 'aperta'); }
    else if (m.t === 'cisono') { const p = this.asks.get(m.id), i = p ? p.L.indexOf(ws) : -1; if (i >= 0) { p.ok[i] = true; if (p.ok[1 - i]) p.end(); } }
    else if (m.t === 'invita') {
      const to = str(m.uid, 16); if (!CODE.test(m.code || '')) return;
      if (!this.isFriend(a.u, to) || this.blocked(a.u, to)) { say(ws, { t: 'no', f: 'invita', why: 'Puoi invitare solo i tuoi amici' }); return; }
      if (!this.lim.ok(`i:${a.u}:${to}`, 3, MIN)) { say(ws, { t: 'no', f: 'invita', why: 'Lo hai appena invitato: dagli un momento' }); return; }
      const l = this.socks(to); if (!l.length) { say(ws, { t: 'no', f: 'invita', why: 'Non è collegato adesso' }); return; } for (const w of l) say(w, { t: 'invito', uid: a.u, name: a.n, code: m.code }); say(ws, { t: 'invitato', uid: to });
    }
  }
  // collegato davvero: un telefono spento resta aperto per un po' senza rispondere
  awake(w) { return w.readyState === 1 && alive(this.ctx, w, 30000); }
  // Avversario del proprio livello; col passare dei secondi va bene chiunque.
  // Chi cerca lo richiede ogni pochi secondi, quindi il server può dormire.
  pair(ws, a) {
    const t = Date.now(), room = (q) => 120 + (t - q.t) / 1000 * 40; let best = null, gap = 1e9;
    for (const w of this.ctx.getWebSockets()) { const b = this.att(w); if (w === ws || !b.q || b.k || b.u === a.u || b.q.v !== a.q.v || !this.awake(w)) continue; const d = Math.abs(b.r - a.r); if (d < gap && d <= Math.max(room(a.q), room(b.q)) && !this.blocked(a.u, b.u)) { best = w; gap = d; } }
    if (best) { const b = this.att(best); this.ask(best, ws, b.q.arc && a.q.arc, 'rapida'); }
  }
  // "ci sei?": un telefono bloccato o senza rete sembra collegato ancora per mezzo
  // minuto. Chi non risponde in tre secondi perde il posto, l'altro continua a cercare.
  async ask(w0, w1, arc, kind) {
    const L = [w0, w1], id = letters(8), set = (w, o) => { const a = this.att(w); Object.assign(a, o); if (a.u) w.serializeAttachment(a); return a; }, ok = L.map((w) => !set(w, { k: id }).ci), ask = { L, ok };
    await new Promise((r) => { const t = setTimeout(r, 3000); ask.end = () => { clearTimeout(t); r(); }; this.asks.set(id, ask); if (ok[0] && ok[1]) ask.end(); L.forEach((w, i) => { if (!ok[i]) say(w, { t: 'cisei', id }); }); });
    this.asks.delete(id); const A = L.map((w) => set(w, { k: null })), wants = [kind === 'rapida' ? A[0].q : A[0].o, kind === 'rapida' ? A[1].q : A[1].u];
    if (ok[0] && ok[1] && wants[0] && wants[1]) return this.meet(w0, w1, arc, kind);
    L.forEach((w, i) => { if (!ok[i]) { const had = A[i].o; set(w, { q: null, o: null }); if (had) this.news(); } });
    if (kind === 'aperta' && ok[1]) say(w1, { t: 'no', f: 'prendi', why: 'Chi ha aperto questa partita non risponde più' }); else if (kind === 'rapida') L.forEach((w, i) => { const a = this.att(w); if (ok[i] && a.q && !a.k) this.pair(w, a); });
  }
  async meet(w0, w1, arc, kind) {
    const L = [w0, w1], P = L.map((w) => this.att(w)), seats = P.map(() => token()), sorry = (l, why) => l.forEach((w) => say(w, { t: 'no', f: 'tavolo', why }));
    const had = P.some((a) => a.o); L.forEach((w, i) => { P[i].q = P[i].o = null; w.serializeAttachment(P[i]); }); if (had) this.news();
    const U = P.map((a) => this.user(a.u)); if (U.some((u) => !u || u.ban)) { sorry(L.filter((w, i) => U[i] && !U[i].ban), 'L\'altro giocatore non c\'è più: riprova'); return; }
    // chi non si conosce passa dal server: nessuno vede l'indirizzo di rete dell'altro
    const ranked = !U.some((u) => u.dev);
    let code = '', ok = false; for (let i = 0; i < 3 && !ok; i++) { code = letters(5); ok = await this.table(code).setup({ code, kind, ranked, pub: true, rtc: false, arcade: !!arc, win: 11, s0: [0, 0], court: null, seats, players: U.map((u) => ({ uid: u.uid, name: u.name, rating: u.rating, own: this.own(u) })) }).catch((e) => { console.error('tavolo', e.message); return false; }); }
    if (!ok) { sorry(L, 'Il server non è riuscito a preparare la partita: riprova'); return; }
    L.forEach((w, i) => say(w, { t: 'tavolo', code, seat: i, k: seats[i], arcade: !!arc, ranked, op: { uid: U[1 - i].uid, name: U[1 - i].name, rating: U[1 - i].rating } }));
  }
  table(code) { return this.env.TAVOLO.get(this.env.TAVOLO.idFromName(code), { locationHint: 'weur' }); }

  // partite che aspettano qualcuno e partite da guardare
  lobby() {
    const t = Date.now(); for (const [k, v] of this.lives) if (t - v.ts > 15 * MIN) this.lives.delete(k);
    const open = []; for (const w of this.ctx.getWebSockets()) { const a = this.att(w); if (a.o && this.awake(w)) open.push({ code: a.o.code, arcade: a.o.arc, name: a.n, r: a.r, uid: a.u }); }
    return { t: 'lista', open: open.slice(0, 40), live: [...this.lives.values()].slice(-30).map(({ ts, ...v }) => v), on: this.online() };
  }
  news() { const s = JSON.stringify(this.lobby()); for (const w of this.ctx.getWebSockets()) if (this.att(w).l) say(w, s); }
  live(g) { if (g.end) this.lives.delete(g.code); else { delete g.end; this.lives.delete(g.code); this.lives.set(g.code, { ...g, ts: Date.now() }); } this.news(); }
  rated(uid, rating) { this.each(uid, (w, a) => { a.r = rating; w.serializeAttachment(a); }); }

  webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch (e) { /* già chiuso */ } }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const a = this.att(ws); if (!a.u) return; if (a.o) { a.o = null; ws.serializeAttachment(a); this.news(); } if (!this.socks(a.u).filter((w) => w !== ws).length) { ws.serializeAttachment({}); this.around(a.u); } else ws.serializeAttachment({}); }

  // ------------------------------------------------------------ moderazione
  // Gli errori si scrivono: in memoria sparirebbero appena il server si addormenta.
  // "ip" è un'impronta che cambia ogni giorno, non l'indirizzo.
  adminTry(ip, good) {
    const t = Date.now(), r = this.one('SELECT * FROM tries WHERE k = ? AND exp > ?', ip, t); if (r && r.n >= 8) return false;
    if (!good) { this.sql.exec('INSERT OR REPLACE INTO tries VALUES (?, ?, ?)', ip, r ? r.n + 1 : 1, r ? r.exp : t + 30 * MIN); this.bump('bad'); } return true;
  }
  admin(q) { return regia(this, q); }
}
