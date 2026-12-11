# Ping Boyne

Ping pong 3D nel browser: contro il computer (3 livelli) o online 1 contro 1 con un amico.
Scritto da zero in HTML, CSS e JavaScript con [Three.js](https://threejs.org/), senza
passaggi di compilazione.

## Giocare

Il gioco va aperto da un indirizzo web (GitHub Pages o un server locale): con il doppio
clic su `index.html` non parte, perché usa i moduli JavaScript.

### Pubblicarlo su GitHub Pages

1. Su GitHub apri **Settings → Pages**.
2. In *Build and deployment* scegli **Deploy from a branch**, il branch con il gioco e la
   cartella `/ (root)`.
3. Dopo un minuto il gioco è su `https://<utente>.github.io/ping-boyne/`.

### Provarlo sul proprio computer

```bash
python3 -m http.server 8000
```

Poi apri `http://localhost:8000`.

## Comandi

- **Mouse / touchpad**: il puntatore viene bloccato e nascosto, la racchetta segue i
  movimenti senza limiti di bordo schermo. **Esc** mette in pausa.
- **Touchscreen**: la racchetta sta sopra il dito.
- **Tastiera** (facoltativa): frecce o WASD per muoversi, spazio per servire.

L'altezza della racchetta è automatica. La pallina si colpisce da sola quando arriva sulla
racchetta dopo il rimbalzo nel proprio campo; il colpo dipende dal **gesto** fatto in quel
momento. Il gesto si scompone in tre "ingredienti" che si sommano:

| Gesto | Effetto |
|---|---|
| Racchetta ferma | blocco (sicuro, sfrutta la velocità della palla in arrivo) |
| Spinta in avanti | drive, e più veloce topspin; su palla alta schiacciata |
| Tirare indietro | taglio: la palla galleggia e frena dopo il rimbalzo |
| Movimento laterale | effetto laterale: curva in aria e scarta di lato al rimbalzo |
| Diagonale | combinazioni: topspin a effetto, taglio laterale |

Ogni ingrediente cresce col gesto ma si satura: un gesto violento dà più effetto, non manda
la palla fuori. Si sbaglia solo con una vera "cavolata":

- **Troppo forte!**: una botta spropositata, ben oltre un topspin deciso (più facile su palla
  bassa), esce lunga;
- **Troppo angolata!**: un gesto laterale esagerato manda la palla larga;
- **Stecca!**: la palla presa con l'ultimo bordo della racchetta parte storta, alta e lenta.

Su un telefono i gesti vengono amplificati, ma quelli più violenti sono compressi, così la
botta esagerata resta rara. Il colore della scia mostra l'effetto (arancio topspin, azzurro taglio,
viola laterale). Anche il punto d'impatto conta: col bordo destro la palla va a sinistra e
viceversa.

Servizio: clic, tocco o spazio per quello base; oppure un gesto (avanti = lungo e veloce,
indietro = corto e tagliato, di lato = a effetto che scarta al rimbalzo, anche combinati).
La sensibilità si regola nel menu.

## Fisica

Tutto è in unità reali: tavolo 2,74 × 1,525 m, rete 15,25 cm, pallina da 40 mm.

- Gravità, resistenza dell'aria ed **effetto Magnus**: il topspin fa scendere la palla,
  il taglio la sostiene, l'effetto laterale la fa curvare (fino a circa 135 giri al
  secondo, come i giocatori veri).
- **Effetto a cavatappi** (rotazione attorno alla direzione di volo): in aria non si vede,
  ma al rimbalzo fa scartare la palla di lato.
- **Rimbalzo con attrito**: la rotazione cambia il rimbalzo (il topspin scappa in avanti
  e basso, il taglio frena e si alza).
- **Rete** e nastro: la palla può fermarsi sulla rete o scavalcarla.
- **Effetto in arrivo**: con la racchetta ferma un taglio va in rete, un topspin forte
  esce lungo e un effetto laterale devia la palla di lato.
- Il colpo viene calcolato simulando la traiettoria completa (curva compresa) fino al punto
  scelto dal gesto. Gli errori arrivano dall'effetto dell'avversario preso in modo passivo
  e dalle "cavolate" descritte sopra, non da un gesto deciso.
- Il gioco scorre al 72% della velocità reale per dare il tempo di reagire.

Regole: a 11 con almeno 2 punti di scarto, servizio ogni 2 punti (ogni punto dal 10-10),
il servizio deve rimbalzare prima nel proprio campo.

## Online

1. Un giocatore preme **Crea partita** e manda il codice (o il link) all'amico.
2. L'amico inserisce il codice e preme **Entra**.

Come funziona:

- I due giocatori si trovano tramite **server MQTT pubblici e gratuiti** (EMQX, HiveMQ,
  Eclipse, shiftr.io, Mosquitto). Il gioco si collega a tutti quelli che rispondono, quindi
  funziona anche se uno è fuori servizio.
- Poi prova una **connessione diretta WebRTC** (più veloce). In alto a destra compare
  "diretto".
- Se la connessione diretta non riesce (alcune reti di scuole o uffici, reti mobili), i
  messaggi continuano a passare dal server: compare "via server" e si gioca lo stesso, con
  un po' più di ritardo.
- Ogni giocatore calcola i propri colpi. Chi deve rispondere alla pallina decide se l'ha
  presa o se il punto è finito, e lo comunica all'altro: il punteggio è sempre uguale sui
  due schermi. All'arrivo di un colpo la pallina viene portata avanti del ritardo di rete.

I messaggi passano da server pubblici: chiunque conosca il codice della stanza potrebbe
leggerli. Contengono solo le posizioni di gioco.

### Provare l'online in locale

Con un server MQTT locale su WebSocket (per esempio Mosquitto con un listener
`websockets`) si possono forzare i server da usare:

```
http://localhost:8000/?broker=ws://localhost:9001
```

Il parametro `broker` accetta più indirizzi separati da virgole e viene copiato anche nel
link d'invito.

## File

- `index.html`, `css/style.css`: pagina, menu e HUD
- `js/main.js`: menu, pausa, HUD, collegamento online
- `js/game.js`: regole, turni, sincronizzazione online
- `js/physics.js`: fisica della pallina e calcolo delle traiettorie
- `js/shots.js`: dal gesto al colpo
- `js/cpu.js`: avversario controllato dal computer
- `js/input.js`: mouse (Pointer Lock), touchpad, touch, tastiera
- `js/render.js`: grafica 3D
- `js/audio.js`: suoni sintetizzati
- `js/net.js`, `js/mqtt.js`: collegamento online (MQTT + WebRTC)
- `js/vendor/three.module.min.js`: Three.js r170 (licenza MIT in `three.LICENSE`)
