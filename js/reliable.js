// Serpentara Smash — consegna garantita dei messaggi importanti.
//
// I messaggi che non si possono perdere (colpi, punti, rivincita, rientro...)
// hanno un numero progressivo; chi li riceve conferma l'ultimo arrivato in
// ordine e chi li manda li ritrasmette finché non sono confermati. Chi riceve
// li consegna al gioco una volta sola e nell'ordine in cui sono partiti.
// Senza questo, un solo messaggio perso (server che si ricollega, passaggio
// dalla connessione diretta al server) bloccava la partita per sempre.
//
// È indipendente dal trasporto: out(pkt) trasmette un pacchetto, recv(pkt)
// riceve quelli dell'altro, tick() va chiamato spesso (ritrasmissioni, conferme).

export class Reliable {
  constructor(out, clock = () => performance.now()) {
    this.out = out;
    this.now = clock;
    this.srtt = 0;
    this.reset();
  }

  // nuovo interlocutore (pagina ricaricata): si riparte da zero
  reset() {
    this.n = 0;               // ultimo numero inviato
    this.box = new Map();     // r -> { pkt, t0, t, k } in attesa di conferma
    this.got = 0;             // ultimo numero ricevuto in ordine
    this.early = new Map();   // arrivati prima del loro turno
    this.ackDue = false;
    this.ackT = -1e9;
  }

  // tempo prima di ritrasmettere: ~1,5 volte il ping misurato, tra 0,2 e 2 s
  get rto() { return this.srtt ? Math.min(2000, Math.max(200, this.srtt * 1.5 + 80)) : 400; }

  send(d) {
    const r = ++this.n, now = this.now();
    const pkt = { r, a: this.got, d };
    this.box.set(r, { pkt, t0: now, t: now, k: 0 });
    this.out(pkt);
    return r;
  }

  // Restituisce i messaggi da consegnare (in ordine, senza doppioni).
  recv(pkt) {
    if (!pkt || typeof pkt !== 'object') return [];
    if (Number.isInteger(pkt.a)) this.ack(pkt.a);
    if (!Number.isInteger(pkt.r) || pkt.r < 1) return [];
    this.ackDue = true;
    const r = pkt.r;
    if (r <= this.got || this.early.has(r)) return [];
    if (r !== this.got + 1) {
      if (this.early.size < 500) this.early.set(r, pkt.d);
      return [];
    }
    const out = [pkt.d];
    this.got = r;
    while (this.early.has(this.got + 1)) { this.got++; out.push(this.early.get(this.got)); this.early.delete(this.got); }
    return out;
  }

  ack(a) {
    const now = this.now();
    for (const [r, e] of this.box) {
      if (r > a) break;
      // tempo di andata e ritorno, solo dai messaggi mai ritrasmessi
      if (e.k === 0) { const s = now - e.t0; this.srtt = this.srtt ? this.srtt * 0.8 + s * 0.2 : s; }
      this.box.delete(r);
    }
  }

  get pending() { return this.box.size; }

  tick() {
    const now = this.now();
    if (this.ackDue && now - this.ackT > 30) { this.ackDue = false; this.ackT = now; this.out({ a: this.got }); }
    for (const e of this.box.values()) {
      if (now - e.t < this.rto * Math.pow(1.6, e.k)) continue;
      e.t = now; e.k = Math.min(e.k + 1, 4);
      e.pkt.a = this.got;
      this.out(e.pkt);
    }
  }
}
