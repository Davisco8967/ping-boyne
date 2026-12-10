// Ping Boyne — collegamento online tra due giocatori.
//
// 1. Entrambi si collegano a più server MQTT pubblici (quelli che rispondono)
//    e si trovano tramite il codice della stanza.
// 2. Poi provano a creare una connessione diretta WebRTC (più veloce).
// 3. Se la connessione diretta non riesce (reti molto chiuse), i messaggi
//    continuano a passare dal server MQTT: la partita funziona comunque.

import { MqttClient } from './mqtt.js';

const DEFAULT_BROKERS = [
  { url: 'wss://broker.emqx.io:8084/mqtt' },
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  { url: 'wss://mqtt.eclipseprojects.io/mqtt' },
  { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
  { url: 'wss://test.mosquitto.org:8081/mqtt' },
];
const ICE = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
const PREFIX = 'pingboyne/v2/';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function brokers() {
  const q = new URLSearchParams(location.search).get('broker');
  return q ? q.split(',').map((url) => ({ url })) : DEFAULT_BROKERS;
}

export function normCode(s) {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

function newCode() {
  let c = '';
  const r = crypto.getRandomValues(new Uint8Array(5));
  for (const v of r) c += ALPHABET[v % ALPHABET.length];
  return c;
}

class Link {
  constructor(role, code) {
    this.role = role;
    this.code = code;
    this.id = Math.random().toString(36).slice(2, 10);
    this.clients = [];
    this.peer = null;
    this.primary = null;
    this.dc = null;
    this.pc = null;
    this.outN = 0;
    this.seen = new Set();
    this.seenMin = 0;
    this.closed = false;
    this.onmessage = null;   // (obj) => void
    this.onkind = null;      // ('p2p' | 'relay') => void
    this.onlost = null;      // () => void
    this.handlers = {};
  }

  get kind() { return this.dc && this.dc.readyState === 'open' ? 'p2p' : 'relay'; }
  topic(r) { return PREFIX + this.code + '/' + (r === 'host' ? 'h' : 'g'); }

  // Si collega a tutti i server; si risolve appena il primo risponde.
  connectAll() {
    const list = brokers();
    return new Promise((resolve, reject) => {
      let pending = list.length, first = true;
      list.forEach((b) => {
        const c = new MqttClient(b.url, b);
        c.connect().then(() => {
          if (this.closed) { c.close(); return; }
          c.subscribe(this.topic(this.role));
          c.onmessage = (t, s) => this.onRaw(c, s);
          c.onclose = () => this.onBrokerClose(c);
          this.clients.push(c);
          if (this.handlers.connected) this.handlers.connected(c);
          if (first) { first = false; resolve(); }
        }).catch(() => {
          pending--;
          if (pending === 0 && first) reject(new Error('Impossibile raggiungere i server di gioco. Controlla la connessione a internet.'));
        });
      });
    });
  }

  pub(c, obj) { c.publish(this.topic(this.role === 'host' ? 'guest' : 'host'), JSON.stringify(obj)); }

  onBrokerClose(c) {
    this.clients = this.clients.filter((x) => x !== c);
    if (this.primary === c) this.primary = null;
    if (!this.clients.length && this.kind !== 'p2p' && this.onlost) this.onlost();
  }

  onRaw(c, s) {
    let m;
    try { m = JSON.parse(s); } catch (e) { return; }
    if (!m || m.f === this.id) return;
    const h = this.handlers[m.k];
    if (h) h(m, c);
  }

  // --------------------------------------------------- messaggi di gioco
  send(obj) {
    const env = { f: this.id, k: 'm', i: ++this.outN, d: obj };
    if (this.dc && this.dc.readyState === 'open') {
      try { this.dc.send(JSON.stringify(env)); return; } catch (e) { /* passa al relay */ }
    }
    if (this.primary) this.pub(this.primary, env);
    else this.clients.forEach((c) => this.pub(c, env));
  }

  onData(m) {
    if (m.f !== this.peer) return;
    if (m.i <= this.seenMin || this.seen.has(m.i)) return;
    this.seen.add(m.i);
    if (this.seen.size > 400) {
      const arr = [...this.seen].sort((a, b) => a - b);
      for (let k = 0; k < 200; k++) this.seen.delete(arr[k]);
      this.seenMin = arr[199];
    }
    if (this.onmessage) this.onmessage(m.d);
  }

  // --------------------------------------------------- WebRTC
  sig(d) {
    const env = { f: this.id, k: 'sig', d };
    if (this.primary) this.pub(this.primary, env); else this.clients.forEach((c) => this.pub(c, env));
  }

  setupPc() {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.iceQueue = [];
    pc.onicecandidate = (e) => { if (e.candidate) this.sig({ ice: e.candidate.toJSON() }); };
    pc.ondatachannel = (e) => this.setupDc(e.channel);
    setTimeout(() => {
      if (!this.closed && this.kind !== 'p2p' && this.pc === pc) { try { pc.close(); } catch (e) { /* */ } this.pc = null; }
    }, 15000);
    return pc;
  }

  setupDc(dc) {
    dc.onopen = () => { this.dc = dc; this.onkind && this.onkind('p2p'); };
    dc.onmessage = (e) => { try { this.onData(JSON.parse(e.data)); } catch (err) { /* */ } };
    dc.onclose = () => { if (this.dc === dc) { this.dc = null; if (!this.closed) this.onkind && this.onkind('relay'); } };
  }

  async startOffer() {
    const pc = this.setupPc();
    if (!pc) return;
    this.setupDc(pc.createDataChannel('game', { ordered: true }));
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

  close() {
    if (this.closed) return;
    try { this.send({ t: 'bye' }); } catch (e) { /* */ }
    this.closed = true;
    clearInterval(this.helloTimer);
    setTimeout(() => {
      if (this.dc) try { this.dc.close(); } catch (e) { /* */ }
      if (this.pc) try { this.pc.close(); } catch (e) { /* */ }
      this.clients.forEach((c) => c.close());
      this.clients = [];
    }, 150);
  }
}

// Crea una stanza. Restituisce { code, link, ready } dove ready si risolve
// quando un avversario entra.
export async function hostRoom() {
  const link = new Link('host', newCode());
  let resolveReady;
  const ready = new Promise((r) => { resolveReady = r; });
  link.handlers.hello = (m, c) => {
    if (link.peer && link.peer !== m.f) { link.pub(c, { f: link.id, k: 'full', to: m.f }); return; }
    const first = !link.peer;
    link.peer = m.f;
    if (!link.primary) link.primary = c;
    link.pub(c, { f: link.id, k: 'welcome', to: m.f });
    if (first) {
      resolveReady(link);
      setTimeout(() => link.startOffer().catch(() => {}), 300);
    }
  };
  link.handlers.sig = (m) => { if (m.f === link.peer) link.onSig(m.d); };
  link.handlers.m = (m) => link.onData(m);
  await link.connectAll();
  return { code: link.code, link, ready };
}

// Entra in una stanza con il codice.
export async function joinRoom(code) {
  const link = new Link('guest', normCode(code));
  link.handlers.sig = (m) => { if (m.f === link.peer) link.onSig(m.d); };
  link.handlers.m = (m) => link.onData(m);
  await link.connectAll();
  return new Promise((resolve, reject) => {
    const hello = () => link.clients.forEach((c) => link.pub(c, { f: link.id, k: 'hello' }));
    link.handlers.connected = () => hello();
    link.handlers.welcome = (m, c) => {
      if (m.to !== link.id || link.peer) return;
      link.peer = m.f;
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
