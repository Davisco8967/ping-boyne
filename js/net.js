// Serpentara Smash — collegamento online tra due giocatori.
//
// 1. Entrambi si collegano a più server MQTT pubblici (quelli che rispondono)
//    e si trovano tramite il codice della stanza.
// 2. Poi provano a creare una connessione diretta WebRTC (più veloce).
// 3. Se la connessione diretta non riesce (reti molto chiuse), i messaggi
//    continuano a passare dal server MQTT: la partita funziona comunque.
//
// In più, sempre tramite i server MQTT:
// - lista delle partite: chi crea una partita pubblica la annuncia sul canale
//   "lobby" ogni 2 secondi (e durante la partita annuncia il punteggio);
// - spettatori: chi ospita la partita trasmette colpi, punti e racchette su un
//   canale che chiunque abbia il codice può seguire;
// - rientro: ogni giocatore ha un identificativo fisso (pid); se uno dei due
//   ricarica la pagina o perde la rete, rientra nella stessa stanza e la
//   partita riprende dal punteggio a cui era.
//
// Affidabilità:
// - i messaggi importanti (colpi, punti, rivincita...) hanno conferma e
//   ritrasmissione (reliable.js): uno perso non blocca più la partita;
// - ogni server caduto viene ricollegato da solo, con attese crescenti, finché
//   la partita è aperta; se cadono tutti la partita aspetta che tornino;
// - se la connessione diretta si interrompe, chi ospita la ricrea.
//
// Tutto è isolato qui: quando ci sarà un server proprio (es. Cloudflare)
// basterà sostituire il trasporto senza toccare il gioco.

import { MqttClient } from './mqtt.js';
import { Reliable } from './reliable.js';
import { SERVER } from './server.js';

const DEFAULT_BROKERS = [
  { url: 'wss://broker.emqx.io:8084/mqtt' },
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  { url: 'wss://mqtt.eclipseprojects.io/mqtt' },
  { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
  { url: 'wss://test.mosquitto.org:8081/mqtt' },
];
const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];
// Messaggi "veloci": se uno si perde arriva subito il successivo, quindi
// viaggiano su un canale che non aspetta le ritrasmissioni (niente picchi di ping).
const FAST = { pad: 1, ping: 1, pong: 1 };
// Versioni diverse del protocollo non si incontrano (stanze, lista partite e
// partita rapida separate), così non si confondono.
const PREFIX = 'serpentara/v4/';
const CODE_RE = /^[A-Z0-9]{5}$/;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function brokers() {
  const q = new URLSearchParams(location.search).get('broker');
  if (q) return q.split(',').map((url) => ({ url }));
  return SERVER ? [{ url: SERVER.replace(/^http/, 'ws').replace(/\/$/, '') + '/mqtt' }] : DEFAULT_BROKERS;
}

export function normCode(s) {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

// Tiene collegato un server: se la connessione cade (o non riesce) riprova da
// solo con attese crescenti (fino a maxWait) finché non viene chiuso. Quando
// il dispositivo torna in rete si riprova subito.
// on: { up(c), down(c), firstFail() }
const loops = new Set();
window.addEventListener('online', () => loops.forEach((l) => l.now()));
function keepAlive(b, on, maxWait = 15000) {
  let closed = false, cur = null, tries = 0, timer = null, first = true;
  const again = () => {
    if (closed) return;
    tries++;
    timer = setTimeout(go, Math.min(maxWait, 900 * Math.pow(1.7, Math.min(tries, 8))) * (0.75 + Math.random() * 0.5));
  };
  const go = () => {
    timer = null;
    if (closed) return;
    const c = new MqttClient(b.url, b);
    c.connect().then(() => {
      if (closed) { c.close(); return; }
      first = false; tries = 0; cur = c;
      c.onclose = () => { if (cur === c) cur = null; on.down && on.down(c); again(); };
      on.up(c);
    }).catch(() => {
      if (first) { first = false; on.firstFail && on.firstFail(); }
      again();
    });
  };
  go();
  const ctl = {
    now() { if (timer && !closed) { clearTimeout(timer); tries = 0; go(); } },
    close(delay = 0) {
      closed = true; clearTimeout(timer); loops.delete(ctl);
      const c = cur; cur = null;
      if (c) { if (delay) setTimeout(() => c.close(), delay); else c.close(); }
    },
  };
  loops.add(ctl);
  return ctl;
}

export function newCode() {
  let c = '';
  const r = crypto.getRandomValues(new Uint8Array(5));
  for (const v of r) c += ALPHABET[v % ALPHABET.length];
  return c;
}

export class Link {
  constructor(role, code, opts = {}) {
    this.role = role;
    this.code = code;
    this.pid = opts.pid || '';
    this.peerPid = '';
    this.info = opts.info || null;   // annuncio nella lista partite (null = privata)
    this.watchers = new Map();
    this.streamN = 0;
    this.id = Math.random().toString(36).slice(2, 10);
    this.clients = [];
    this.peer = null;
    this.primary = null;
    this.dc = null;
    this.fdc = null;
    this.pc = null;
    this.rtcTries = 0;
    this.outN = 0;
    this.seen = new Set();
    this.seenMin = 0;
    this.closed = false;
    this.onmessage = null;   // (obj) => void
    this.onkind = null;      // ('p2p' | 'relay') => void
    this.handlers = {};
    this.loops = [];
    this.rel = new Reliable((pkt) => this.xmit(pkt));
    this.relTimer = setInterval(() => { if (!this.closed && this.peer) this.rel.tick(); }, 40);
  }

  get kind() { return this.dc && this.dc.readyState === 'open' ? 'p2p' : 'relay'; }
  // collegato a qualcosa (almeno un server o la connessione diretta)?
  get connected() { return this.clients.length > 0 || this.kind === 'p2p'; }
  topic(r) { return PREFIX + this.code + '/' + (r === 'host' ? 'h' : 'g'); }

  // Si collega a tutti i server; si risolve appena il primo risponde. Ogni
  // server resta collegato (e si ricollega da solo) finché la stanza è aperta.
  connectAll() {
    const list = brokers();
    return new Promise((resolve, reject) => {
      let failed = 0, up = false;
      this.loops = list.map((b) => keepAlive(b, {
        up: (c) => {
          if (this.closed) { c.close(); return; }
          c.subscribe(this.topic(this.role));
          if (this.role === 'host') c.subscribe(PREFIX + this.code + '/w');
          c.onmessage = (t, s) => this.onRaw(c, s);
          this.clients.push(c);
          if (this.handlers.connected) this.handlers.connected(c);
          if (!up) { up = true; resolve(); }
        },
        down: (c) => this.onBrokerClose(c),
        firstFail: () => {
          if (++failed === list.length && !up) {
            this.close(true);
            reject(new Error('Impossibile raggiungere i server di gioco. Controlla la connessione a internet.'));
          }
        },
      }, 5000));
    });
  }

  pub(c, obj) { c.publish(this.topic(this.role === 'host' ? 'guest' : 'host'), JSON.stringify(obj)); }

  onBrokerClose(c) {
    this.clients = this.clients.filter((x) => x !== c);
    if (this.primary === c) this.primary = null;
  }

  onRaw(c, s) {
    let m;
    try { m = JSON.parse(s); } catch (e) { return; }
    if (!m || m.f === this.id) return;
    const h = this.handlers[m.k];
    if (h) h(m, c);
  }

  // --------------------------------------------------- messaggi di gioco
  // Connessione diretta se c'è; altrimenti il messaggio parte da TUTTI i
  // server collegati e vale la prima copia che arriva (le altre si scartano):
  // così il ritardo è quello del server più veloce in quel momento.
  send(obj) {
    if (this.closed && obj.t !== 'bye') return;
    if (FAST[obj.t]) this.xmit({ d: obj }, true);
    else this.rel.send(obj);
  }

  // un pacchetto: { d } (veloce, senza conferma) oppure { r, a, d } / { a } (con conferma)
  xmit(pkt, fast = false) {
    const env = { f: this.id, k: 'm', i: ++this.outN, ...pkt };
    const f = fast && this.fdc && this.fdc.readyState === 'open' ? this.fdc : null;
    const dc = f || (this.dc && this.dc.readyState === 'open' ? this.dc : null);
    if (dc) {
      // canale intasato (rete lenta): i messaggi veloci si saltano, il prossimo li sostituisce
      if (fast && dc.bufferedAmount > 65536) return;
      try { dc.send(JSON.stringify(env)); return; } catch (e) { /* passa al relay */ }
    }
    this.clients.forEach((c) => this.pub(c, env));
  }

  // Ogni messaggio arriva una volta sola anche se viaggia su più server.
  fresh(i) {
    if (i <= this.seenMin || this.seen.has(i)) return false;
    this.seen.add(i);
    return true;
  }

  onData(m) {
    if (m.f !== this.peer || !this.fresh(m.i)) return;
    if (this.seen.size > 1200) {
      const arr = [...this.seen].sort((a, b) => a - b);
      for (let k = 0; k < 600; k++) this.seen.delete(arr[k]);
      this.seenMin = arr[599];
    }
    if (m.r !== undefined || m.a !== undefined) {
      for (const d of this.rel.recv(m)) if (d && typeof d === 'object' && this.onmessage) this.onmessage(d);
    } else if (m.d && typeof m.d === 'object' && this.onmessage) this.onmessage(m.d);
  }

  // l'altro giocatore ha una pagina nuova (ricaricata): si riparte da zero
  newPeer(f) {
    this.peer = f;
    this.seen.clear(); this.seenMin = 0;
    this.rel.reset();
    this.resetRtc();
  }

  // --------------------------------------------------- WebRTC
  sig(d) {
    const env = { f: this.id, k: 'sig', i: ++this.outN, d };
    this.clients.forEach((c) => this.pub(c, env));
  }

  setupPc() {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.iceQueue = [];
    pc.onicecandidate = (e) => { if (e.candidate) this.sig({ ice: e.candidate.toJSON() }); };
    pc.ondatachannel = (e) => this.setupDc(e.channel);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && this.pc === pc) this.rtcLost();
    };
    // se la connessione diretta non parte, si riprova un paio di volte
    setTimeout(() => {
      if (this.closed || this.kind === 'p2p' || this.pc !== pc) return;
      try { pc.close(); } catch (e) { /* */ }
      this.pc = null;
      if (this.role === 'host' && this.rtcTries < 3) { clearTimeout(this.rtcRetry); this.rtcRetry = setTimeout(() => this.startOffer().catch(() => {}), 2000); }
    }, 12000);
    return pc;
  }

  setupDc(dc) {
    const fast = dc.label === 'fast';
    dc.onopen = () => {
      if (fast) { this.fdc = dc; return; }
      this.dc = dc; this.onkind && this.onkind('p2p');
    };
    dc.onmessage = (e) => { try { this.onData(JSON.parse(e.data)); } catch (err) { /* */ } };
    dc.onclose = () => {
      if (fast) { if (this.fdc === dc) this.fdc = null; return; }
      if (this.dc === dc) { this.dc = null; if (!this.closed) { this.onkind && this.onkind('relay'); this.rtcLost(); } }
    };
  }

  // La connessione diretta si è interrotta (cambio di rete, wifi -> 4G): si
  // continua via server e chi ospita prova a ricrearla.
  rtcLost() {
    if (this.closed) return;
    const pc = this.pc;
    this.pc = null; this.dc = null; this.fdc = null;
    if (pc) try { pc.close(); } catch (e) { /* */ }
    if (this.role !== 'host' || !this.peer) return;
    clearTimeout(this.rtcRetry);
    this.rtcTries = 0;
    this.rtcRetry = setTimeout(() => this.startOffer().catch(() => {}), 1500);
  }

  async startOffer() {
    if (this.closed || this.kind === 'p2p') return;
    this.rtcTries++;
    const pc = this.setupPc();
    if (!pc) return;
    this.setupDc(pc.createDataChannel('game', { ordered: true }));
    this.setupDc(pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.sig({ sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription });
  }

  async onSig(d) {
    try {
      if (d.sdp) {
        if (d.sdp.type === 'offer') {
          if (this.pc) { try { this.pc.close(); } catch (e) { /* */ } }
          if (!this.setupPc()) return;
        }
        const pc = this.pc;
        if (!pc) return;
        await pc.setRemoteDescription(d.sdp);
        for (const c of this.iceQueue) await pc.addIceCandidate(c).catch(() => {});
        this.iceQueue = [];
        if (d.sdp.type === 'offer') {
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          this.sig({ sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription });
        }
      } else if (d.ice && this.pc) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(d.ice).catch(() => {});
        else this.iceQueue.push(d.ice);
      }
    } catch (e) { /* resta sul relay */ }
  }

  // --------------------------------------------------- lista partite e spettatori
  startAnnounce() {
    clearInterval(this.annTimer);
    const tick = () => {
      if (!this.info || this.closed) return;
      const now = Date.now();
      for (const [k, t] of this.watchers) if (now - t > 8000) this.watchers.delete(k);
      const msg = JSON.stringify({ ...this.info, code: this.code, f: this.id, w: this.watchers.size });
      this.clients.forEach((c) => c.publish(PREFIX + 'lobby', msg));
    };
    tick();
    this.annTimer = setInterval(tick, 2000);
  }

  // trasmissione per gli spettatori (solo chi ospita)
  stream(obj) {
    if (!this.watchers.size || this.closed) return;
    const msg = JSON.stringify({ f: this.id, i: ++this.streamN, d: obj });
    this.clients.forEach((c) => c.publish(PREFIX + this.code + '/s', msg));
  }

  // il giocatore che ospita non risponde più: il guest lo cerca di nuovo
  // (anche se ricarica la pagina, rientra con lo stesso codice)
  seekHost() {
    if (this.role !== 'guest' || this.seeking || this.closed) return;
    this.seeking = true;
    const hello = () => this.clients.forEach((c) => this.pub(c, { f: this.id, k: 'hello', pid: this.pid, seek: 1 }));
    hello();
    clearInterval(this.helloTimer);
    this.helloTimer = setInterval(hello, 1000);
  }

  resetRtc() {
    if (this.pc) try { this.pc.close(); } catch (e) { /* */ }
    clearTimeout(this.rtcRetry);
    this.pc = null; this.dc = null; this.fdc = null; this.rtcTries = 0;
  }

  // silent: pagina che si chiude o si ricarica: niente "ciao", così
  // l'avversario aspetta che si rientri invece di chiudere la partita
  close(silent = false) {
    if (this.closed) return;
    if (!silent) {
      // il saluto finale parte tre volte (chi lo riceve tiene solo il primo):
      // dopo la chiusura non ci sono più ritrasmissioni
      try {
        this.send({ t: 'bye' });
        const last = [...this.rel.box.values()].pop();
        if (last) [50, 110].forEach((t) => setTimeout(() => { try { this.xmit(last.pkt); } catch (e) { /* */ } }, t));
      } catch (e) { /* */ }
    }
    if (this.info && !silent) this.clients.forEach((c) => c.publish(PREFIX + 'lobby', JSON.stringify({ k: 'gone', code: this.code, f: this.id })));
    this.closed = true;
    clearInterval(this.helloTimer);
    clearInterval(this.annTimer);
    clearInterval(this.relTimer);
    clearTimeout(this.rtcRetry);
    this.loops.forEach((l) => l.close(150));
    setTimeout(() => {
      if (this.dc) try { this.dc.close(); } catch (e) { /* */ }
      if (this.pc) try { this.pc.close(); } catch (e) { /* */ }
      this.clients.forEach((c) => c.close());
      this.clients = [];
    }, 150);
  }
}

// Crea una stanza. Restituisce { code, link, ready } dove ready si risolve
// quando un avversario entra. opts: { pid, info } (info = annuncio pubblico).
export async function hostRoom(code = null, opts = {}) {
  const link = new Link('host', code || newCode(), opts);
  let resolveReady;
  const ready = new Promise((r) => { resolveReady = r; });
  link.handlers.hello = (m, c) => {
    if (link.peer) {
      // lo stesso giocatore che rientra (pagina ricaricata o rete persa):
      // stesso identificativo fisso (pid) o stessa pagina che ci cerca di nuovo
      const same = m.f === link.peer || (m.pid && m.pid === link.peerPid);
      if (!same) { link.pub(c, { f: link.id, k: 'full', to: m.f }); return; }
      link.pub(c, { f: link.id, k: 'welcome', to: m.f, pid: link.pid });
      if (m.f === link.peer && !m.seek) return;          // copia del primo saluto
      if (link.kind !== 'p2p') { link.resetRtc(); setTimeout(() => link.startOffer().catch(() => {}), 300); }
      // stessa pagina dopo un buco di rete: i messaggi rimasti indietro
      // arrivano da soli (conferme), la partita continua da dov'era.
      // Pagina nuova (ricaricata): le si rimanda lo stato della partita.
      if (m.f !== link.peer) { link.newPeer(m.f); if (link.onrejoin) link.onrejoin(); }
      return;
    }
    if (typeof m.f !== 'string') return;
    link.peer = m.f;
    link.peerPid = typeof m.pid === 'string' ? m.pid : '';
    if (!link.primary) link.primary = c;
    link.pub(c, { f: link.id, k: 'welcome', to: m.f, pid: link.pid });
    resolveReady(link);
    setTimeout(() => link.startOffer().catch(() => {}), 300);
  };
  link.handlers.watch = (m) => { if (typeof m.f === 'string' && (link.watchers.has(m.f) || link.watchers.size < 200)) link.watchers.set(m.f, Date.now()); };
  link.handlers.sig = (m) => { if (m.f === link.peer && link.fresh(m.i)) link.onSig(m.d); };
  link.handlers.m = (m) => link.onData(m);
  await link.connectAll();
  if (link.info) link.startAnnounce();
  return { code: link.code, link, ready };
}

// Entra in una stanza con il codice. opts: { pid }
export async function joinRoom(code, opts = {}) {
  const link = new Link('guest', normCode(code), opts);
  link.handlers.sig = (m) => { if (m.f === link.peer && link.fresh(m.i)) link.onSig(m.d); };
  link.handlers.m = (m) => link.onData(m);
  await link.connectAll();
  return new Promise((resolve, reject) => {
    const hello = () => link.clients.forEach((c) => link.pub(c, { f: link.id, k: 'hello', pid: link.pid }));
    link.handlers.connected = () => { if (!link.peer || link.seeking) hello(); };
    link.handlers.welcome = (m, c) => {
      if (m.to !== link.id) return;
      if (link.peer && !link.seeking) return;
      if (link.seeking) {
        // l'host è tornato (stesso giocatore, magari con una pagina nuova)
        if (m.pid && link.peerPid && m.pid !== link.peerPid) return;
        link.seeking = false;
        clearInterval(link.helloTimer);
        if (m.f !== link.peer) { link.newPeer(m.f); if (link.onrejoin) link.onrejoin(); }
        return;
      }
      link.peer = m.f;
      link.peerPid = m.pid || '';
      link.primary = c;
      clearInterval(link.helloTimer);
      clearTimeout(timeout);
      resolve(link);
    };
    link.handlers.full = (m) => {
      if (m.to !== link.id || link.peer) return;
      clearTimeout(timeout); link.close();
      reject(new Error('La partita è già piena.'));
    };
    hello();
    link.helloTimer = setInterval(hello, 1000);
    const timeout = setTimeout(() => {
      link.close();
      reject(new Error('Partita non trovata. Controlla il codice e che l\'altro giocatore abbia la stanza aperta.'));
    }, 15000);
  });
}

// Collegamento ai server senza stanza (lista partite, spettatori).
function multiClient(topics, onMsg, onUp = null, onFail = null) {
  let clients = [], failed = 0;
  const loops = brokers().map((b) => keepAlive(b, {
    up: (c) => {
      topics.forEach((t) => c.subscribe(t));
      c.onmessage = (t, raw) => { let m; try { m = JSON.parse(raw); } catch (e) { return; } if (m && typeof m === 'object') onMsg(m, t); };
      clients.push(c);
      if (onUp) onUp();
    },
    down: (c) => { clients = clients.filter((x) => x !== c); },
    firstFail: () => { if (++failed === loops.length && !clients.length && onFail) onFail(); },
  }));
  return {
    publish: (t, obj) => clients.forEach((c) => c.publish(t, JSON.stringify(obj))),
    get count() { return clients.length; },
    close: () => { loops.forEach((l) => l.close()); clients = []; },
  };
}

// Canale di una stanza di amici (room.js): tutti scrivono e tutti leggono.
export const roomBus = (code, onMsg, onUp, onFail) => { const t = PREFIX + 'r/' + code, mc = multiClient([t], onMsg, onUp, onFail); return { send: (o) => mc.publish(t, o), close: () => mc.close(), get count() { return mc.count; } }; };

// Lista delle partite: onUpdate({ open: [...], live: [...] }) ogni volta che cambia.
export function watchLobby(onUpdate) {
  const rooms = new Map();
  const emit = () => {
    const now = Date.now();
    for (const [k, r] of rooms) if (now - r.seen > 7000) rooms.delete(k);
    const all = [...rooms.values()];
    onUpdate({ open: all.filter((r) => r.k === 'room'), live: all.filter((r) => r.k === 'live') });
  };
  const mc = multiClient([PREFIX + 'lobby'], (m) => {
    if (typeof m.code !== 'string' || !CODE_RE.test(m.code)) return;
    if (m.k === 'gone') rooms.delete(m.code);
    else if ((m.k === 'room' || m.k === 'live') && (rooms.has(m.code) || rooms.size < 60)) {
      // solo i campi che servono, ripuliti (il canale è pubblico)
      const names = Array.isArray(m.names) ? m.names.slice(0, 2).map((x) => String(x).slice(0, 14)) : [];
      const score = Array.isArray(m.score) ? [m.score[0] | 0, m.score[1] | 0] : [0, 0];
      rooms.set(m.code, { k: m.k, code: m.code, name: String(m.name || '').slice(0, 14), r: m.r | 0, arcade: !!m.arcade, names, score, w: m.w | 0, seen: Date.now() });
    } else return;
    emit();
  });
  const timer = setInterval(emit, 2000);
  return { stop: () => { clearInterval(timer); mc.close(); } };
}

// Spettatore: riceve la trasmissione della partita con quel codice.
export function watchRoom(code, onMessage) {
  code = normCode(code);
  const id = Math.random().toString(36).slice(2, 10);
  let last = 0, from = null;
  const mc = multiClient([PREFIX + code + '/s'], (m) => {
    if (!Number.isInteger(m.i) || !m.d || typeof m.d !== 'object') return;
    // chi trasmette ha ricaricato la pagina: la numerazione riparte
    if (m.f !== from) { from = m.f; last = 0; }
    if (m.i <= last) return;   // copia già arrivata da un altro server
    last = m.i;
    onMessage(m.d);
  });
  const ping = () => mc.publish(PREFIX + code + '/w', { k: 'watch', f: id });
  const t0 = setTimeout(ping, 800);
  const timer = setInterval(ping, 2500);
  return { close: () => { clearTimeout(t0); clearInterval(timer); mc.close(); } };
}

// ---------------------------------------------------------------- partita rapida
// Chi cerca un avversario annuncia la sua presenza su un canale comune. Tra
// due giocatori liberi quello con l'identificativo più piccolo propone una
// stanza, l'altro accetta: il primo la crea, il secondo ci entra.
export function quickMatch(onStatus = () => {}, opts = {}) {
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  const topic = PREFIX + 'queue';
  const clients = [];
  let state = 'free', offerTo = null, offerCode = null, offerTimer = null, seekTimer = null, done = false;
  let resolveP, rejectP;
  const result = new Promise((res, rej) => { resolveP = res; rejectP = rej; });
  const send = (obj) => clients.forEach((c) => c.publish(topic, JSON.stringify({ ...obj, f: id })));
  const finish = () => { done = true; clearInterval(seekTimer); clearTimeout(offerTimer); setTimeout(() => clients.forEach((c) => c.close()), 300); };
  const seen = new Set();
  const onMsg = (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || m.f === id || done) return;
    const key = m.k + m.f + (m.code || '');
    if (m.k !== 'seek') { if (seen.has(key)) return; seen.add(key); }
    if (m.k === 'seek' && state === 'free' && id < m.f) {
      // propongo io una stanza
      state = 'offering'; offerTo = m.f; offerCode = newCode();
      send({ k: 'offer', to: m.f, code: offerCode });
      offerTimer = setTimeout(() => { if (state === 'offering') { state = 'free'; offerTo = null; } }, 4000);
    } else if (m.k === 'offer' && m.to === id && state === 'free') {
      state = 'matched';
      send({ k: 'accept', to: m.f, code: m.code });
      finish();
      onStatus('Avversario trovato! Collegamento…');
      joinRoom(m.code, opts).then(resolveP, rejectP);
    } else if (m.k === 'accept' && m.to === id && state === 'offering' && m.code === offerCode && m.f === offerTo) {
      state = 'matched';
      finish();
      onStatus('Avversario trovato! Collegamento…');
      hostRoom(offerCode, opts).then((h) => h.ready).then(resolveP, rejectP);
    }
  };
  let pending = brokers().length;
  brokers().forEach((b) => {
    const c = new MqttClient(b.url, b);
    c.connect().then(() => {
      if (done) { c.close(); return; }
      c.subscribe(topic);
      c.onmessage = (t, raw) => onMsg(raw);
      clients.push(c);
      if (clients.length === 1) {
        onStatus('Cerco un avversario…');
        send({ k: 'seek' });
        seekTimer = setInterval(() => { if (state === 'free') send({ k: 'seek' }); }, 1500);
      }
    }).catch(() => {
      if (--pending === 0 && !clients.length) { finish(); rejectP(new Error('Impossibile raggiungere i server di gioco. Controlla la connessione a internet.')); }
    });
  });
  return { result, cancel: () => { if (!done) { finish(); rejectP(new Error('')); } } };
}
