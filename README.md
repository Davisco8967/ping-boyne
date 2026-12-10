# Ping Boyne 🏓

Ping pong **3D** online 1 contro 1 nel browser, scritto da zero in HTML, CSS e JavaScript ([Three.js](https://threejs.org/) per la grafica), senza build e senza server di gioco.

- Palazzetto 3D con pubblico, tavolo, rete e racchette in 3D, ombre in tempo reale; la telecamera sta dietro il tuo campo.
- La racchetta sale e scende da sola all'altezza della pallina: tu la muovi solo avanti/indietro e a destra/sinistra.

- **Online tra due computer**: uno crea la partita e riceve un codice di 5 lettere, l'altro lo inserisce (oppure apre il link d'invito). La connessione è peer-to-peer (WebRTC tramite [PeerJS](https://peerjs.com/)).
- **Allenamento contro la CPU**, per provare i colpi da soli.
- Si gioca con **mouse, touchpad, touchscreen** o tastiera (frecce/WASD).

## Come si gioca

Muovi la racchetta: la pallina si colpisce da sola quando la tocca, dopo aver rimbalzato nel tuo campo. Per servire fai clic, tocca lo schermo o premi Spazio.

Il tipo di colpo dipende dal **gesto** che fai nel momento dell'impatto:

| Gesto | Colpo | Cosa fa la pallina |
|---|---|---|
| Spingi verso la rete | **Topspin** (molto veloce = **smash**) | veloce, scende presto, scappa via dopo il rimbalzo |
| Racchetta ferma | **Blocco** | sicura e corta, ma subisce l'effetto avversario |
| Tira indietro | **Taglio** (backspin) | lenta e bassa, frena al rimbalzo; se nessuno la prende rimbalza due volte |
| Muoviti di lato | **Effetto laterale** | parte da un lato e curva dall'altro |
| Colpisci col bordo | **Palla angolata** | va verso l'esterno del tavolo |

Fisica:
- effetto Magnus (il topspin fa scendere la palla, il taglio la fa "galleggiare"), attrito dell'aria, rimbalzi che cambiano in base all'effetto;
- l'effetto dell'avversario conta: se blocchi un taglio la palla va in rete, se blocchi un topspin va lunga, mentre un colpo deciso lo annulla;
- uno swing esagerato manda la palla lunga, fuori;
- il colore della scia e il segno che ruota sulla pallina mostrano l'effetto: arancione topspin, azzurro taglio, viola laterale.

Nel menu c'è la **sensibilità colpi**: alzala se usi un touchpad o se i tuoi colpi sono troppo morbidi.

Regole: si vince a 11 con 2 punti di vantaggio, il servizio cambia ogni 2 punti (ogni punto dal 10-10).

## Pubblicarlo online (GitHub Pages)

1. Su GitHub apri il repository e vai in **Settings → Pages**.
2. In *Build and deployment* scegli **Deploy from a branch**, poi il branch e la cartella `/ (root)`.
3. Dopo un minuto il gioco è su `https://<utente>.github.io/<repository>/`.

Va bene qualsiasi hosting di file statici: basta servire la cartella così com'è. Il gioco usa moduli JavaScript, quindi va aperto da un indirizzo `http(s)` (non con doppio clic su `index.html`).

## Come funziona la rete

- Chi crea la partita fa da arbitro: tiene punteggio, servizio e regole.
- Ogni giocatore colpisce la pallina **sul proprio computer**, così il colpo risponde subito anche con un po' di ritardo. Chi colpisce manda all'altro lo stato della pallina, e tra un colpo e l'altro entrambi simulano la stessa traiettoria, compensando il ritardo misurato.
- Il server pubblico di PeerJS serve solo a far trovare i due browser; poi i dati viaggiano direttamente tra loro. Alcune reti molto chiuse (aziendali, scolastiche, certe reti mobili) bloccano le connessioni dirette: in quel caso serve un server TURN, da aggiungere nelle opzioni di `new Peer(...)` in `js/net.js`.

### Provare senza internet

Apri due schede dello stesso browser con `?net=local` nell'indirizzo, per esempio `http://localhost:8000/?net=local`: in una crea la partita, nell'altra inserisci il codice. Con `&lag=80` si simulano 80 ms di ritardo.

```bash
python3 -m http.server 8000
```

## File

- `index.html`, `css/style.css`: pagina e menu
- `js/physics.js`: fisica della pallina, colpi ed effetti
- `js/net.js`: connessione (PeerJS, oppure canale locale per i test)
- `js/main.js`: gioco, input, CPU, punteggio a schermo e suoni
- `js/render3d.js`: scena 3D (palazzetto, tavolo, racchette, pallina, telecamera)
- `js/vendor/three.module.min.js`: Three.js r170 (licenza MIT, vedi `js/vendor/three.LICENSE`)
- `js/vendor/peerjs.min.js`: PeerJS 1.5.4 (licenza MIT, vedi `js/vendor/peerjs.LICENSE`)
