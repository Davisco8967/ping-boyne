// Serpentara Smash — service worker.
// Il gioco si apre subito dalla copia salvata (anche senza rete). Ogni
// versione ha la sua copia completa, così file vecchi e nuovi non si
// mescolano mai: quando esce una versione nuova il browser la scarica in
// sottofondo e la pagina propone di ricaricare.
const VERSION = '2.2.0';
const CACHE = 'serpentara-' + VERSION;
const FILES = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'img/icon.svg', 'img/icon-192.png',
  'fonts/orbitron-latin-700-normal.woff2', 'fonts/orbitron-latin-900-normal.woff2', 'fonts/chakra-petch-latin-500-normal.woff2',
  'fonts/chakra-petch-latin-600-normal.woff2', 'fonts/chakra-petch-latin-700-normal.woff2',
  'js/main.js', 'js/game.js', 'js/training.js', 'js/physics.js', 'js/shots.js', 'js/cpu.js', 'js/input.js',
  'js/render.js', 'js/audio.js', 'js/music.js', 'js/film.js', 'js/party.js', 'js/room.js', 'js/roomui.js', 'js/server.js', 'js/account.js', 'js/accountui.js', 'js/online.js', 'js/qr.js', 'js/names.js', 'js/save.js', 'js/items.js', 'js/rules.js', 'js/roof.js', 'js/guide.js', 'js/decor.js', 'js/net.js', 'js/mqtt.js', 'js/reliable.js', 'js/watch.js', 'js/profile.js', 'js/vendor/three.module.min.js',
  'js/vendor/addons/postprocessing/EffectComposer.js', 'js/vendor/addons/postprocessing/RenderPass.js',
  'js/vendor/addons/postprocessing/UnrealBloomPass.js', 'js/vendor/addons/postprocessing/OutputPass.js',
  'js/vendor/addons/postprocessing/ShaderPass.js', 'js/vendor/addons/postprocessing/Pass.js',
  'js/vendor/addons/postprocessing/MaskPass.js', 'js/vendor/addons/shaders/CopyShader.js',
  'js/vendor/addons/shaders/LuminosityHighPassShader.js', 'js/vendor/addons/shaders/OutputShader.js',
  'js/vendor/addons/objects/Reflector.js',
  'js/vendor/addons/lines/LineSegments2.js', 'js/vendor/addons/lines/LineSegmentsGeometry.js', 'js/vendor/addons/lines/LineMaterial.js',
  'js/hub.js', 'js/world.js', 'js/tone.js', 'js/places.js', 'js/album.js', 'js/progress.js', 'js/menu.js', 'js/palazzi.js', 'js/look.js', 'js/vetrina.js', 'js/vendor/addons/loaders/GLTFLoader.js', 'js/vendor/addons/utils/BufferGeometryUtils.js', 'js/vendor/addons/libs/meshopt_decoder.module.js',
  'map/mappa_hub.glb', 'map/zone.json', 'map/poi.json', 'map/strade.json', 'map/punti_luce.json',
];

self.addEventListener('install', (e) => {
  // 'reload': scarica dal server, non dalla cache HTTP del browser
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith('pingboyne') || k.startsWith('serpentara')) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api\/|admin|ws|t\/|r\/)/.test(url.pathname)) return;      // server del gioco: sempre dal vivo
  e.respondWith(caches.open(CACHE).then(async (c) => {
    // pagina: la copia di questa versione (il parametro ?join=CODICE non conta)
    const key = req.mode === 'navigate' ? 'index.html' : req;
    const hit = await c.match(key, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') c.put(req, res.clone());
      return res;
    } catch (err) {
      return (await c.match('index.html')) || Response.error();
    }
  }));
});
