// Serpentara Smash — la stanza: da 2 a 8 amici con lo stesso codice.
//
// Le regole delle modalità sono quelle del gioco (js/party.js); qui c'è chi le
// applica per tutti. Chi ha creato la stanza sceglie e fa partire; il
// risultato delle partite arriva dai tavoli, non dai giocatori.

import { DurableObject } from 'cloudflare:workers';
import * as Party from '../js/party.js';
import { PLACES } from '../js/places.js';
import { palazzoById, LAWS } from '../js/palazzi.js';
import { ITEMS, LEVELS } from '../js/items.js';
import { may } from './regali.js';
import { obj, int, str, pick, Limits, wsSecret, refuse, say, read, heartbeat, alive, letters, token, PROTO } from './util.js';

// GONE: un po' più dei 45 secondi che dà il tavolo per rientrare, così decide lui per primo
const GONE = 50000, WAIT = 5000, NEXT = 10000, RACE = 125000, CHECK = 25000;
// titoli: solo quelli del gioco, mai testi scritti a mano
const TITLES = new Set([...ITEMS.filter((i) => i.id.startsWith('title:') && i.v).map((i) => i.v), ...LEVELS.map((l) => l[1])]);
const RARE = new Map(ITEMS.filter((i) => i.gift && i.v).map((i) => [i.v, i.id]));
function person(p, own) {
  p = obj(p);
  return { skin: may(own, 'skin:' + p.skin) ? str(p.skin, 24) : 'base', aura: str(p.aura, 24), form: int(p.form, 1, 3), lv: int(p.lv, 1, 99), title: TITLES.has(p.title) && may(own, RARE.get(p.title)) ? p.title : '', zona: p.zona === 'S1' || p.zona === 'S2' ? p.zona : '', base: palazzoById(p.base) ? p.base : '', law: pick(LAWS, p.law) ? p.law : '', dec: str(p.dec, 500).replace(/[^a-z,]/g, '') };
}

export class Stanza extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.lim = new Limits(); heartbeat(ctx);
    ctx.blockConcurrencyWhile(async () => { const s = await ctx.storage.get('s'); if (s) Object.assign(this, s); });
  }
  att(ws) { return ws.deserializeAttachment() || {}; }
  socks(uid) { return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && (uid === undefined ? this.att(w).u : this.att(w).u === uid)); }
  store() { return this.ctx.storage.put('s', { S: this.S, P: this.P, out: this.out, key: this.key, code: this.code, race: this.race || null }); }

  // Richiesta già riconosciuta da worker.js: x-uid e x-name sono veri.
  async fetch(req) {
    const own = (req.headers.get('x-own') || '').split(',').filter(Boolean), uid = req.headers.get('x-uid'), name = decodeURIComponent(req.headers.get('x-name') || ''), code = req.headers.get('x-code'), fresh = req.headers.get('x-new') === '1';
    if (fresh && this.S) return new Response('occupata', { status: 409 });
    if (!this.S && !fresh) return refuse(4004, 'non trovata');
    if (!this.S) { this.code = code; this.P = {}; this.out = []; this.key = null; this.S = { n: 1, boss: uid, phase: 'lobby', mode: 'duel', opt: { court: 'caso', arcade: false, win: 0 }, order: [], g: null, ends: 0 }; }
    if (this.out.includes(uid)) return refuse(4006, 'allontanato');
    if (!this.S.order.includes(uid) && this.S.order.length >= Party.MAX) return refuse(4009, 'piena');
    for (const w of this.socks(uid)) { w.serializeAttachment({}); w.close(4001, 'altrove'); }
    const [client, server] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(server); server.serializeAttachment({ u: uid, n: name, w: own });
    this.P[uid] = { p: person((this.P[uid] || {}).p, own), own, name, on: false, off: Date.now() };
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'ss1' } });
  }

  get match() { return this.S.g ? this.S.g.m : null; }
  // a ognuno lo stato intero; il posto al tavolo solo a chi deve sedersi
  async push(save = true) {
    if (!this.S) return;                             // l'ultimo è uscito mentre si aspettava qualcosa
    const S = this.S, now = Date.now(), m = this.match, st = { ...S, left: Math.max(0, S.ends - now) }, people = {};
    for (const id of new Set([...S.order, ...(S.g ? Object.keys(S.g.info || {}) : [])])) if (this.P[id]) people[id] = { ...this.P[id].p, name: this.P[id].name, on: this.P[id].on };
    const base = { t: 'st', code: this.code, st, people, race: m && m.race ? this.race || {} : null };
    for (const w of this.socks()) { const a = this.att(w); if (!S.order.includes(a.u)) continue; const seat = m && !m.race && this.key && this.key.n === m.n && S.phase === 'play' ? [m.a, m.b].indexOf(a.u) : -1; say(w, seat >= 0 ? { ...base, seat, k: this.key.k[seat] } : base); }
    if (save) await this.store();
  }

  async webSocketMessage(ws, data) {
    const a = this.att(ws), m = read(data); if (!a.u || !m || !this.S) return; const id = a.u, S = this.S, boss = S.boss === id;
    if (!this.lim.ok(id, 60, 10000)) { ws.close(4008, 'troppi messaggi'); return; }
    if (m.t === 'entra') {
      if (m.v !== PROTO) { ws.close(4010, 'versione'); return; }
      this.P[id] = { p: person(m.p, a.w), own: a.w, name: a.n, on: true, off: 0 };
      if (!S.order.includes(id)) { if (S.order.length >= Party.MAX) { ws.close(4009, 'piena'); return; } S.order.push(id); if (S.g && !S.g.end) Party.enter(S.g, id, this.P[id].p); }
      S.n++; await this.push(); await this.alarmSoon();
    } else if (!S.order.includes(id)) return;
    else if (m.t === 'io') { this.P[id].p = person(m.p, a.w); S.n++; await this.push(); }
    else if (m.t === 'gara') { const g = this.match; if (g && g.race && g.n === m.n && S.phase === 'play' && S.g.pts[id] !== undefined) { const top = (PLACES[g.i].game.stars[2] || 100) * 4, R = this.race || (this.race = {}), r = R[id] || { v: 0 }; if (!r.done) { R[id] = { v: int(m.v, 0, top), done: !!m.done }; for (const w of this.socks()) say(w, { t: 'gara', n: g.n, race: R }); await this.store(); await this.judge(); } } }
    else if (m.t === 'emo') { if (this.lim.ok('e' + id, 12, 10000)) for (const w of this.socks()) if (w !== ws) say(w, { t: 'emo', u: id, e: int(m.e, 0, 9) }); }
    else if (m.t === 'ciao') { ws.serializeAttachment({}); ws.close(1000, 'ciao'); await this.remove(id); }
    else if (boss && m.t === 'scegli' && Object.hasOwn(Party.MODES, m.mode) && (S.phase === 'lobby' || S.phase === 'end')) {
      const o = obj(m.opt); S.mode = m.mode;
      if (o.court !== undefined) S.opt.court = o.court === 'tetto' || (Number.isInteger(o.court) && PLACES[o.court]) ? o.court : 'caso';
      if (o.arcade !== undefined) S.opt.arcade = !!o.arcade; if (o.win !== undefined) S.opt.win = [5, 7, 11].includes(o.win) ? o.win : 0;
      S.n++; await this.push();
    } else if (boss && m.t === 'via' && (S.phase === 'lobby' || S.phase === 'end')) await this.start();
    else if (boss && m.t === 'atrio') { await this.clear(); if (this.S !== S) return; S.g = null; S.phase = 'lobby'; S.ends = 0; this.key = null; S.n++; await this.push(); }
    else if (boss && m.t === 'salta' && this.match) { const q = this.match; await this.clear(); if (this.S !== S || this.match !== q) return; Party.skip(S.g); await this.next(4000); }
    else if (boss && m.t === 'fuori' && m.u !== id && S.order.includes(m.u)) { this.out.push(m.u); for (const w of this.socks(m.u)) { w.serializeAttachment({}); w.close(4006, 'allontanato'); } await this.remove(m.u); }
  }

  // il tavolo in corso si chiude prima di cambiare programma: nessuno perde "per abbandono"
  async clear() { const m = this.match; if (m && !m.race && m.code && this.S.phase === 'play') await this.table(m.code).abort(m.n).catch(() => {}); }
  table(code) { return this.env.TAVOLO.get(this.env.TAVOLO.idFromName(code), { locationHint: 'weur' }); }

  async start() {
    const S = this.S, ids = S.order.filter((id) => this.P[id] && this.P[id].on); if (ids.length < Party.MODES[S.mode].min) return;
    const info = {}; for (const id of ids) info[id] = { ...this.P[id].p };
    if (S.opt.court === 'tetto') { const h = this.P[S.boss]; for (const id of ids) Object.assign(info[id], { base: h.p.base, law: h.p.law, dec: h.p.dec, own: h.name }); }
    const n0 = S.g ? S.g.n : 0; S.g = Party.begin(S.mode, ids, { ...S.opt }, info); S.g.n += n0; if (S.g.m) S.g.m.n += n0; await this.next(WAIT);
  }
  // prossima partita tra ms, oppure fine
  async next(ms) {
    const S = this.S; this.key = null; this.race = null;
    if (S.g.end) { S.phase = 'end'; S.ends = 0; await this.prize(); if (this.S !== S) return; } else { S.phase = 'wait'; S.ends = Date.now() + ms; }
    S.n++; await this.push(); await this.alarmSoon();
  }
  async prize() { const g = this.S.g, n = Object.keys(g.wins).length, c = g.champ || []; if (!c.length || (g.mode === 'king' && n < 4) || (g.mode === 'cup' && n < 6) || !['king', 'derby', 'cup'].includes(g.mode)) return; await this.hub().trophy(c, g.mode).catch((e) => console.error('trofeo', e.message)); }
  hub() { return this.env.HUB.get(this.env.HUB.idFromName('serpentara')); }

  // tocca alla prossima: si apparecchia il tavolo
  async go() {
    const S = this.S, m = this.match, t = Date.now(); S.phase = 'play'; S.ends = 0;
    if (m.race) { this.race = {}; S.ends = t + RACE; S.n++; await this.push(); return; }
    const c = m.court, P = palazzoById(c.b), rule = c.b ? (c.law === '*' ? (P && P.law ? P.law.id : '') : c.law || '') : '', k = [token(), token()];
    const A = this.P[m.a], B = this.P[m.b]; if (!A || !B) { Party.drop(S.g, A ? m.b : m.a); await this.next(4000); return; }
    // collegamento diretto (i dispositivi si vedono l'indirizzo di rete): solo se sono già amici
    const rtc = await this.hub().isFriend(m.a, m.b).catch(() => false);
    let ok = false; for (let i = 0; i < 3 && !ok; i++) { m.code = letters(5); ok = await this.table(m.code).setup({ code: m.code, kind: 'stanza', ranked: false, pub: false, rtc, arcade: !!m.arcade, win: m.win, s0: m.s0 || [0, 0], court: { ...c, rule }, seats: k, players: [[m.a, A], [m.b, B]].map(([uid, q]) => ({ uid, name: q.name, rating: 0, own: q.own })), room: { code: this.code, n: m.n } }).catch((e) => { console.error('tavolo', e.message); return false; }); }
    // nel frattempo può essere cambiato tutto; se invece il tavolo non parte si riprova tra poco
    if (this.S !== S || this.match !== m || S.phase !== 'play') { if (ok) await this.table(m.code).abort(m.n).catch(() => {}); return; }
    if (!ok) { S.phase = 'wait'; S.ends = Date.now() + 4000; S.n++; await this.push(); return; }
    this.key = { n: m.n, k }; S.n++; await this.push();
  }
  // risultato dal tavolo (w vuoto: nessuno dei due si è presentato)
  async done(n, w, score, off) {
    const m = this.S && this.match; if (!m || m.race || m.n !== n || this.S.phase !== 'play') return;
    if (!w) { Party.skip(this.S.g); await this.next(4000); return; }
    Party.result(this.S.g, w, score, Math.random, off); await this.next(NEXT);
  }
  async judge(force) {
    const m = this.match; if (!m || !m.race || this.S.phase !== 'play') return; const on = Object.keys(this.S.g.pts).filter((id) => this.P[id] && this.P[id].on);
    const R = this.race || {}; if (!force && !(on.length && on.every((id) => R[id] && R[id].done))) return;
    const sc = {}; for (const [id, r] of Object.entries(R)) if (this.S.g.pts[id] !== undefined) sc[id] = r.v; Party.raceResult(this.S.g, sc); await this.next(NEXT);
  }

  // ------------------------------------------------------ chi manca
  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch (e) { /* già chiuso */ } await this.lost(ws); }
  async webSocketError(ws) { await this.lost(ws); }
  async lost(ws) {
    const id = this.att(ws).u; ws.serializeAttachment({}); if (!id || !this.S || !this.P[id] || this.socks(id).some((w) => w !== ws)) return;
    this.P[id].on = false; this.P[id].off = Date.now(); this.S.n++; await this.judge(); await this.push(); await this.alarmSoon();
  }
  async remove(id) {
    const S = this.S; if (!S.order.includes(id)) return; S.order = S.order.filter((x) => x !== id);
    if (!S.order.length) { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); this.S = null; for (const w of this.ctx.getWebSockets()) try { w.close(1000, 'chiusa'); } catch (e) { /* già chiuso */ } return; }
    if (S.boss === id) S.boss = S.order.find((x) => this.P[x].on) || S.order[0];
    if (S.g && !S.g.end) { const n = S.g.m && S.g.m.n; Party.drop(S.g, id, Math.random, S.phase === 'play'); if (S.g.end || (S.g.m && S.g.m.n !== n)) { delete this.P[id]; await this.next(6000); return; } await this.judge(); }
    delete this.P[id]; S.n++; await this.push(); await this.alarmSoon();
  }
  async alarmSoon() {
    if (!this.S) return; const t = Date.now(), l = [t + CHECK]; if (this.S.ends) l.push(this.S.ends);
    for (const id of this.S.order) if (!this.P[id].on) l.push(this.P[id].off + GONE); await this.ctx.storage.setAlarm(Math.max(t + 50, Math.min(...l)));
  }
  async alarm() {
    if (!this.S) return; const t = Date.now(), S = this.S;
    for (const w of this.socks()) if (!alive(this.ctx, w, 30000, t)) { const id = this.att(w).u; w.serializeAttachment({}); try { w.close(4002, 'muto'); } catch (e) { /* già chiuso */ } if (id && this.P[id]) { this.P[id].on = false; this.P[id].off = t - 15000; S.n++; await this.push(); } }
    // chi risulta collegato ma non ha più nessun collegamento (server ripartito a metà)
    let ghost = false; for (const id of S.order) if (this.P[id] && this.P[id].on && !this.socks(id).length) { this.P[id].on = false; this.P[id].off = t; ghost = true; } if (ghost) { S.n++; await this.push(); }
    for (const id of S.order.slice()) if (this.P[id] && !this.P[id].on && t - this.P[id].off >= GONE - 200) { await this.remove(id); if (!this.S) return; }
    if (S.ends && t >= S.ends - 30) { if (S.phase === 'wait') await this.go(); else if (S.phase === 'play') await this.judge(true); }
    await this.alarmSoon();
  }
}
