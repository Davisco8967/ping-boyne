// Serpentara Smash — client MQTT 3.1.1 minimo su WebSocket (solo QoS 0).
// Serve per trovarsi con l'avversario tramite server MQTT pubblici e, se la
// connessione diretta WebRTC non riesce, per inoltrare i messaggi di gioco.

const enc = new TextEncoder();
const dec = new TextDecoder();

function str(s) {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}

function remLen(n) {
  const out = [];
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 128;
    out.push(d);
  } while (n > 0);
  return out;
}

function packet(first, body) {
  const head = [first, ...remLen(body.length)];
  const out = new Uint8Array(head.length + body.length);
  out.set(head, 0);
  out.set(body, head.length);
  return out;
}

export class MqttClient {
  constructor(url, opts = {}) {
    this.url = url;
    this.user = opts.user || null;
    this.pass = opts.pass || null;
    this.clientId = 'pb' + Math.random().toString(36).slice(2, 12);
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.pid = 1;
    this.connected = false;
    this.onmessage = null;
    this.onclose = null;
  }

  connect(timeoutMs = 7000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const fail = (err) => { if (!done) { done = true; reject(err); } };
      const timer = setTimeout(() => { fail(new Error('timeout')); this.close(); }, timeoutMs);
      let ws;
      try { ws = new WebSocket(this.url, ['mqtt']); } catch (e) { clearTimeout(timer); fail(e); return; }
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        let flags = 0x02;
        if (this.user) flags |= 0x80;
        if (this.pass) flags |= 0x40;
        const body = [...str('MQTT'), 4, flags, 0, 60, ...str(this.clientId)];
        if (this.user) body.push(...str(this.user));
        if (this.pass) body.push(...str(this.pass));
        this.raw(packet(0x10, body));
      };
      ws.onmessage = (e) => {
        this.lastRx = performance.now();
        const chunk = new Uint8Array(e.data);
        const merged = new Uint8Array(this.buf.length + chunk.length);
        merged.set(this.buf, 0); merged.set(chunk, this.buf.length);
        this.buf = merged;
        this.parse((ok) => {
          clearTimeout(timer);
          if (ok) {
            done = true;
            this.connected = true;
            this.pingTimer = setInterval(() => this.keepAlive(), 10000);
            resolve(this);
          } else { fail(new Error('connack')); this.close(); }
        });
      };
      ws.onerror = () => { clearTimeout(timer); fail(new Error('ws')); };
      ws.onclose = () => {
        clearTimeout(timer);
        clearInterval(this.pingTimer);
        const was = this.connected;
        this.connected = false;
        fail(new Error('closed'));
        if (was && this.onclose) this.onclose();
      };
    });
  }

  parse(onConnack) {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      let len = 0, mul = 1, i = 1, byte;
      do {
        if (i >= b.length) return;
        byte = b[i++];
        len += (byte & 127) * mul;
        mul *= 128;
      } while (byte & 128);
      if (b.length < i + len) return;
      const type = b[0] >> 4, flags = b[0] & 15;
      const body = b.subarray(i, i + len);
      this.buf = b.slice(i + len);
      if (type === 2) onConnack(body[1] === 0);
      else if (type === 3) {
        const tl = (body[0] << 8) | body[1];
        const topic = dec.decode(body.subarray(2, 2 + tl));
        let p = 2 + tl;
        if ((flags >> 1) & 3) p += 2;
        const payload = dec.decode(body.subarray(p));
        if (this.onmessage) this.onmessage(topic, payload);
      }
    }
  }

  // Ping ogni 10 s. Se dopo un ping non arriva più niente per 20 s la
  // connessione è morta anche se il browser non se ne accorge (telefono che
  // cambia rete): si chiude, così chi la usa si ricollega.
  keepAlive() {
    const now = performance.now();
    if (this.pingAt && this.lastRx < this.pingAt && now - this.pingAt > 20000) {
      // il browser potrebbe metterci minuti ad accorgersene: la si dà per chiusa subito
      const ws = this.ws, onclose = ws.onclose;
      ws.onclose = null; ws.onmessage = null;
      try { ws.close(); } catch (e) { /* ignorato */ }
      if (onclose) onclose();
      return;
    }
    if (!this.pingAt || this.lastRx >= this.pingAt) this.pingAt = now;
    this.raw(new Uint8Array([0xc0, 0]));
  }

  raw(bytes) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(bytes);
  }

  subscribe(topic) {
    const id = this.pid++ & 0xffff || 1;
    this.raw(packet(0x82, [id >> 8, id & 255, ...str(topic), 0]));
  }

  publish(topic, text) {
    const payload = enc.encode(text);
    const t = str(topic);
    const body = new Uint8Array(t.length + payload.length);
    body.set(t, 0); body.set(payload, t.length);
    this.raw(packet(0x30, body));
  }

  close() {
    clearInterval(this.pingTimer);
    if (this.ws) {
      try { if (this.ws.readyState === 1) this.ws.send(new Uint8Array([0xe0, 0])); } catch (e) { /* ignorato */ }
      try { this.ws.close(); } catch (e) { /* ignorato */ }
    }
    this.connected = false;
  }
}
