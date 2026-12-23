// Serpentara Smash — server del gioco per Cloudflare Workers (piano gratuito).
//
// Fa due cose, tutte e due dentro un solo Durable Object:
// 1. /mqtt: smista i messaggi tra i giocatori. Parla la parte di MQTT 3.1.1 che
//    il gioco usa già con i server pubblici, quindi nel gioco cambia solo
//    l'indirizzo (js/server.js). Le partite restano dirette tra i due
//    giocatori: da qui passano solo stanze, inviti, spettatori e le partite di
//    chi ha una rete che blocca il collegamento diretto.
// 2. /api: la classifica vera, uguale per tutti. Il punteggio lo calcola il
//    server, e solo quando i due giocatori raccontano lo stesso risultato.
//
// Non si salvano email, indirizzi o password: solo il nome scelto nel gioco, un
// codice a caso del dispositivo e i numeri delle partite.

import { DurableObject } from 'cloudflare:workers';

const PREFIX = 'serpentara/', MAX_MSG = 16384, MAX_TOPICS = 8, RATE = 90;      // messaggi al secondo per collegamento
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    // ORIGINS (facoltativo): elenco dei siti che possono usare il server, separati da virgola
    const from = req.headers.get('Origin'), ok = (env.ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (from && ok.length && !ok.includes(from)) return json({ error: 'origine non ammessa' }, 403);
    if (url.pathname === '/mqtt' || url.pathname.startsWith('/api/')) return env.HUB.get(env.HUB.idFromName('serpentara')).fetch(req);
    return new Response('Serpentara Smash: il server è acceso.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
};

const enc = new TextEncoder(), dec = new TextDecoder();
function frame(head, ...parts) {
  const n = parts.reduce((a, p) => a + p.length, 0), len = []; let v = n;
  do { let b = v % 128; v = Math.floor(v / 128); if (v) b |= 128; len.push(b); } while (v);
  const out = new Uint8Array(1 + len.length + n); out[0] = head; out.set(len, 1); let o = 1 + len.length; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
const u16 = (n) => Uint8Array.of(n >> 8, n & 255);

export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.mem = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (pid TEXT PRIMARY KEY, key TEXT NOT NULL, name TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 1000, best INTEGER NOT NULL DEFAULT 1000, w INTEGER NOT NULL DEFAULT 0, l INTEGER NOT NULL DEFAULT 0, ts INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS by_rating ON players (rating DESC);
      CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, a TEXT NOT NULL, b TEXT, wa TEXT, wb TEXT, score TEXT, ts INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS open_games ON games (done, ts);`);
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/mqtt') {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Serve un WebSocket', { status: 426 });
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server); this.info(server, { t: [] });
      return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'mqtt' } });
    }
    try { return await this.api(url, req); } catch (e) { return json({ error: 'richiesta non valida' }, 400); }
  }

  // iscrizioni di un collegamento: in memoria, e copiate sul collegamento così
  // restano anche quando il server si addormenta
  info(ws, set) {
    if (set) { this.mem.set(ws, { ...set, buf: new Uint8Array(0), n: 0, sec: 0 }); ws.serializeAttachment(set); return this.mem.get(ws); }
    let m = this.mem.get(ws); if (!m) { m = { ...(ws.deserializeAttachment() || { t: [] }), buf: new Uint8Array(0), n: 0, sec: 0 }; this.mem.set(ws, m); } return m;
  }

  webSocketMessage(ws, data) {
    if (typeof data === 'string') { ws.close(1003, 'solo dati binari'); return; }
    const m = this.info(ws), chunk = new Uint8Array(data), sec = Math.floor(Date.now() / 1000);
    if (sec !== m.sec) { m.sec = sec; m.n = 0; } if (++m.n > RATE * 3) { ws.close(1008, 'troppi messaggi'); return; }
    if (m.buf.length + chunk.length > MAX_MSG * 4) { ws.close(1009, 'troppo grande'); return; }
    const b = new Uint8Array(m.buf.length + chunk.length); b.set(m.buf); b.set(chunk, m.buf.length); let p = 0;
    for (;;) {
      if (b.length - p < 2) break;
      let len = 0, mul = 1, i = p + 1, byte, whole = true;
      do { if (i >= b.length) { whole = false; break; } byte = b[i++]; len += (byte & 127) * mul; mul *= 128; if (mul > 268435456) { ws.close(1002, 'formato'); return; } } while (byte & 128);
      if (!whole) break; if (len > MAX_MSG) { ws.close(1009, 'troppo grande'); return; } if (b.length < i + len) break;
      this.packet(ws, m, b[p] >> 4, b[p] & 15, b.subarray(i, i + len)); p = i + len;
    }
    m.buf = b.slice(p);
  }

  packet(ws, m, type, flags, body) {
    if (type === 1) ws.send(Uint8Array.of(0x20, 2, 0, 0));                          // CONNECT
    else if (type === 12) ws.send(Uint8Array.of(0xd0, 0));                          // PINGREQ
    else if (type === 14) ws.close(1000, 'ciao');                                    // DISCONNECT
    else if (type === 8) {                                                           // SUBSCRIBE
      let p = 2; const res = [];
      while (p + 2 < body.length) { const n = (body[p] << 8) | body[p + 1], t = dec.decode(body.subarray(p + 2, p + 2 + n)); p += 3 + n; const ok = this.okTopic(t) && m.t.length < MAX_TOPICS; if (ok && !m.t.includes(t)) m.t.push(t); res.push(ok ? 0 : 0x80); }
      ws.serializeAttachment({ t: m.t }); ws.send(frame(0x90, body.subarray(0, 2), Uint8Array.from(res)));
    } else if (type === 3) {                                                         // PUBLISH (senza conferme: ci pensa il gioco)
      const n = (body[0] << 8) | body[1], t = dec.decode(body.subarray(2, 2 + n)); if (!this.okTopic(t)) return;
      const out = frame(0x30, u16(n), body.subarray(2, 2 + n), body.subarray(2 + n + ((flags >> 1) & 3 ? 2 : 0)));
      for (const w of this.ctx.getWebSockets()) if (this.info(w).t.includes(t)) { try { w.send(out); } catch (e) { /* si sta chiudendo */ } }
    }
  }
  okTopic(t) { return t.startsWith(PREFIX) && t.length < 64 && !/[#+\s]/.test(t); }
  webSocketClose(ws) { this.mem.delete(ws); try { ws.close(1000); } catch (e) { /* già chiuso */ } }
  webSocketError(ws) { this.mem.delete(ws); }

  // ---------------------------------------------------------------- classifica
  async player(q) {
    if (!/^[a-z0-9]{6,16}$/.test(q.pid) || !/^[a-z0-9]{16,64}$/.test(q.key)) return null;
    const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(q.key)))].map((v) => v.toString(16).padStart(2, '0')).join('');
    const name = String(q.name || 'Giocatore').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Giocatore';
    const r = this.sql.exec('SELECT * FROM players WHERE pid = ?', q.pid).toArray()[0];
    if (r && r.key !== h) return null;                       // il codice è di un altro dispositivo
    this.sql.exec('INSERT INTO players (pid, key, name, ts) VALUES (?, ?, ?, ?) ON CONFLICT (pid) DO UPDATE SET name = excluded.name, ts = excluded.ts', q.pid, h, name, Date.now());
    return this.sql.exec('SELECT * FROM players WHERE pid = ?', q.pid).toArray()[0];
  }

  settle(g, winner) {
    const [w, l] = winner === g.a ? [g.a, g.b] : [g.b, g.a], get = (p) => this.sql.exec('SELECT * FROM players WHERE pid = ?', p).toArray()[0], W = get(w), L = get(l);
    this.sql.exec('UPDATE games SET done = 1 WHERE id = ?', g.id); if (!W || !L) return;
    const e = 1 / (1 + 10 ** ((L.rating - W.rating) / 400)), k = (p) => (p.w + p.l < 10 ? 40 : 24);
    // con lo stesso avversario, dopo la quinta partita del giorno, non si guadagna più
    const same = this.sql.exec('SELECT COUNT(*) AS n FROM games WHERE done = 1 AND ts > ? AND ((a = ? AND b = ?) OR (a = ? AND b = ?))', Date.now() - 864e5, w, l, l, w).one().n; if (same > 5) return;
    const up = W.rating + Math.round(k(W) * (1 - e)), dn = Math.max(100, L.rating - Math.round(k(L) * (1 - e)));
    this.sql.exec('UPDATE players SET rating = ?, best = MAX(best, ?), w = w + 1 WHERE pid = ?', up, up, w); this.sql.exec('UPDATE players SET rating = ?, l = l + 1 WHERE pid = ?', dn, l);
  }
  // partite raccontate da uno solo: dopo 3 minuti vale la sua parola, ma solo se
  // anche l'altro si era presentato all'inizio (chi stacca la spina perde)
  late() {
    for (const g of this.sql.exec('SELECT * FROM games WHERE done = 0 AND ts < ? LIMIT 20', Date.now() - 18e4).toArray()) { const v = g.wa || g.wb; if (g.b && v && !(g.wa && g.wb)) this.settle(g, v); else this.sql.exec('UPDATE games SET done = 2 WHERE id = ?', g.id); }
    this.sql.exec('DELETE FROM games WHERE ts < ?', Date.now() - 7 * 864e5);
  }

  async api(url, req) {
    this.late();
    if (url.pathname === '/api/top') {
      const top = this.sql.exec('SELECT pid, name, rating, w, l FROM players WHERE w + l > 0 ORDER BY rating DESC, w DESC LIMIT 50').toArray(), me = url.searchParams.get('pid') || '';
      const mine = this.sql.exec('SELECT name, rating, best, w, l FROM players WHERE pid = ?', me).toArray()[0] || null, pos = mine ? this.sql.exec('SELECT COUNT(*) AS n FROM players WHERE w + l > 0 AND rating > ?', mine.rating).one().n + 1 : 0;
      return json({ top: top.map((r) => ({ name: r.name, rating: r.rating, w: r.w, l: r.l, me: r.pid === me })), me: mine && { ...mine, pos } });
    }
    if (req.method !== 'POST') return json({ error: 'non esiste' }, 404);
    const text = await req.text(); if (text.length > 2000) return json({ error: 'troppo grande' }, 413);
    const q = JSON.parse(text), P = await this.player(q); if (!P) return json({ error: 'giocatore non riconosciuto' }, 403);
    if (typeof q.game !== 'string' || !/^[A-Z0-9]{5}-\d{1,3}$/.test(q.game)) return json({ error: 'partita' }, 400);
    let g = this.sql.exec('SELECT * FROM games WHERE id = ?', q.game).toArray()[0];
    if (url.pathname === '/api/start') {
      if (!g || g.done) this.sql.exec('INSERT OR REPLACE INTO games (id, a, ts) VALUES (?, ?, ?)', q.game, q.pid, Date.now()); else if (g.a !== q.pid && !g.b) this.sql.exec('UPDATE games SET b = ? WHERE id = ?', q.pid, q.game);
      return json({ ok: true, rating: P.rating });
    }
    if (url.pathname === '/api/end') {
      if (!g || g.done || !g.b || (q.pid !== g.a && q.pid !== g.b)) return json({ ok: false, rating: P.rating });
      const w = q.won ? q.pid : q.pid === g.a ? g.b : g.a; this.sql.exec(`UPDATE games SET ${q.pid === g.a ? 'wa' : 'wb'} = ?, score = ?, ts = ? WHERE id = ?`, w, String(q.score || '').slice(0, 8), Date.now(), q.game);
      g = this.sql.exec('SELECT * FROM games WHERE id = ?', q.game).toArray()[0];
      if (g.wa && g.wb) { if (g.wa === g.wb) this.settle(g, g.wa); else this.sql.exec('UPDATE games SET done = 2 WHERE id = ?', g.id); }
      const r = this.sql.exec('SELECT rating FROM players WHERE pid = ?', q.pid).one().rating; return json({ ok: true, rating: r, settled: r !== P.rating });
    }
    return json({ error: 'non esiste' }, 404);
  }
}
