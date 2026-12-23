# Server di Serpentara Smash

Un solo file (`worker.js`) per Cloudflare Workers, piano gratuito. Smista i
messaggi delle stanze e tiene la classifica uguale per tutti. Il gioco funziona
anche senza: in quel caso usa server pubblici e la classifica resta sul
dispositivo.

## Pubblicarlo dal sito di Cloudflare (senza terminale)

1. Crea un account gratuito su cloudflare.com.
2. Nel pannello: Workers e Pages, poi crea un'applicazione importando un
   repository da GitHub, e scegli questo.
3. Come cartella principale (root directory) scrivi `server`. Il comando di
   pubblicazione resta `npx wrangler deploy`.
4. Alla fine compare un indirizzo tipo
   `https://serpentara-smash.tuonome.workers.dev`.

## Pubblicarlo dal terminale

```bash
cd server && npx wrangler deploy
```

## Collegarlo al gioco

Scrivi l'indirizzo in `js/server.js`:

```js
export const SERVER = 'https://serpentara-smash.tuonome.workers.dev';
```

## Provarlo sul proprio computer

```bash
cd server && npx wrangler dev
```

Poi apri il gioco con `?broker=ws://127.0.0.1:8787/mqtt`.
