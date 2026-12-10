// Ping Boyne — connessione tra i due giocatori.
//
// Online usa PeerJS (WebRTC peer-to-peer): il server pubblico di PeerJS serve
// solo a far "trovare" i due browser, poi i dati viaggiano direttamente tra loro.
// Con ?net=local nell'indirizzo usa invece un BroadcastChannel: due schede dello
// stesso browser giocano tra loro (utile per provare il gioco senza internet).
(function () {
  'use strict';
  const PB = (window.PB = window.PB || {});

  const PREFIX = 'pingboyne-v1-';
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const params = new URLSearchParams(location.search);
  const LOCAL = params.get('net') === 'local';
  const LAG = LOCAL ? Math.max(0, +params.get('lag') || 0) : 0; // ritardo simulato (ms), solo per test

  function makeCode() {
    let s = '';
    for (let i = 0; i < 5; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    return s;
  }

  PB.normCode = (c) => (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

  function describe(err) {
    switch (err && err.type) {
      case 'peer-unavailable': return 'Partita non trovata: controlla il codice.';
      case 'network':
      case 'server-error':
      case 'socket-error':
      case 'socket-closed': return 'Impossibile raggiungere il server di collegamento. Controlla la connessione.';
      case 'browser-incompatible': return 'Questo browser non supporta il gioco online.';
      default: return 'Errore di connessione' + (err && err.type ? ' (' + err.type + ')' : '') + '.';
    }
  }

  // Connessione uniforme: send(obj), onMessage(fn), onClose(fn), close()
  function wrapPeer(conn, peer) {
    const h = { msg() {}, close() {} };
    let closed = false;
    const end = () => {
      if (closed) return;
      closed = true;
      h.close();
    };
    conn.on('data', (d) => h.msg(d));
    conn.on('close', end);
    conn.on('error', end);
    return {
      send(o) { if (conn.open) conn.send(o); },
      onMessage(f) { h.msg = f; },
      onClose(f) { h.close = f; },
      close() {
        closed = true;
        try { conn.close(); } catch (e) {}
        setTimeout(() => { try { peer.destroy(); } catch (e) {} }, 200);
      },
    };
  }

  function wrapBC(bc, me) {
    const h = { msg() {}, close() {} };
    bc.onmessage = (e) => {
      const m = e.data;
      if (!m || m.from === me) return;
      if (m.bye) h.close();
      else if (m.d !== undefined) h.msg(m.d);
    };
    return {
      send(o) {
        const m = { from: me, d: JSON.parse(JSON.stringify(o)) };
        if (LAG) setTimeout(() => { try { bc.postMessage(m); } catch (e) {} }, LAG);
        else bc.postMessage(m);
      },
      onMessage(f) { h.msg = f; },
      onClose(f) { h.close = f; },
      close() { try { bc.postMessage({ from: me, bye: true }); bc.close(); } catch (e) {} },
    };
  }

  // Crea una partita. h: { onCode(code), onConnect(conn), onError(msg) }
  // Restituisce { cancel() }.
  function host(h) {
    if (LOCAL) {
      const code = makeCode();
      const bc = new BroadcastChannel(PREFIX + code);
      let done = false;
      bc.onmessage = (e) => {
        if (done || !e.data || e.data.from !== 'g' || !e.data.hello) return;
        done = true;
        bc.postMessage({ from: 'h', welcome: true });
        h.onConnect(wrapBC(bc, 'h'));
      };
      setTimeout(() => h.onCode(code), 0);
      return { cancel() { if (!done) bc.close(); } };
    }
    if (!window.Peer) {
      setTimeout(() => h.onError('Libreria di rete non caricata: controlla la connessione e ricarica la pagina.'), 0);
      return { cancel() {} };
    }
    let peer = null, done = false, cancelled = false, tries = 0;
    const attempt = () => {
      const code = makeCode();
      peer = new Peer(PREFIX + code, { debug: 1 });
      peer.on('open', () => { if (!cancelled) h.onCode(code); });
      peer.on('connection', (conn) => {
        if (done || cancelled) { conn.on('open', () => conn.close()); return; }
        done = true;
        conn.on('open', () => h.onConnect(wrapPeer(conn, peer)));
      });
      peer.on('error', (err) => {
        if (cancelled || done) return;
        if (err.type === 'unavailable-id' && tries++ < 5) {
          peer.destroy();
          attempt();
          return;
        }
        h.onError(describe(err));
      });
    };
    attempt();
    return { cancel() { cancelled = true; if (!done && peer) peer.destroy(); } };
  }

  // Entra in una partita. h: { onConnect(conn), onError(msg) }
  function join(code, h) {
    if (LOCAL) {
      const bc = new BroadcastChannel(PREFIX + code);
      let done = false;
      bc.onmessage = (e) => {
        if (done || !e.data || e.data.from !== 'h' || !e.data.welcome) return;
        done = true;
        clearTimeout(timer);
        h.onConnect(wrapBC(bc, 'g'));
      };
      bc.postMessage({ from: 'g', hello: true });
      const timer = setTimeout(() => { if (!done) { bc.close(); h.onError('Partita non trovata: controlla il codice.'); } }, 3000);
      return { cancel() { clearTimeout(timer); if (!done) bc.close(); } };
    }
    if (!window.Peer) {
      setTimeout(() => h.onError('Libreria di rete non caricata: controlla la connessione e ricarica la pagina.'), 0);
      return { cancel() {} };
    }
    let done = false, cancelled = false;
    const peer = new Peer({ debug: 1 });
    const timer = setTimeout(() => {
      if (done || cancelled) return;
      cancelled = true;
      peer.destroy();
      h.onError('Nessuna risposta dalla partita. Controlla il codice o riprova (alcune reti bloccano le connessioni dirette).');
    }, 15000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      conn.on('open', () => {
        if (cancelled) return;
        done = true;
        clearTimeout(timer);
        h.onConnect(wrapPeer(conn, peer));
      });
    });
    peer.on('error', (err) => {
      if (done || cancelled) return;
      cancelled = true;
      clearTimeout(timer);
      peer.destroy();
      h.onError(describe(err));
    });
    return { cancel() { cancelled = true; clearTimeout(timer); if (!done) peer.destroy(); } };
  }

  PB.Net = { host, join, local: LOCAL };
})();
