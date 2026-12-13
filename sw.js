// Ping Boyne — service worker: il gioco si apre anche senza rete.
// Prima prova la rete (così gli aggiornamenti arrivano subito), se non c'è
// usa la copia salvata.
const CACHE = 'pingboyne-v6';
const FILES = [
  './', 'index.html', 'css/style.css', 'manifest.webmanifest', 'img/icon.svg', 'img/icon-192.png',
  'js/main.js', 'js/game.js', 'js/training.js', 'js/physics.js', 'js/shots.js', 'js/cpu.js', 'js/input.js',
  'js/render.js', 'js/audio.js', 'js/net.js', 'js/mqtt.js', 'js/vendor/three.module.min.js',
  'js/vendor/addons/postprocessing/EffectComposer.js', 'js/vendor/addons/postprocessing/RenderPass.js',
  'js/vendor/addons/postprocessing/UnrealBloomPass.js', 'js/vendor/addons/postprocessing/OutputPass.js',
  'js/vendor/addons/postprocessing/ShaderPass.js', 'js/vendor/addons/postprocessing/Pass.js',
  'js/vendor/addons/postprocessing/MaskPass.js', 'js/vendor/addons/shaders/CopyShader.js',
  'js/vendor/addons/shaders/LuminosityHighPassShader.js', 'js/vendor/addons/shaders/OutputShader.js',
  'js/vendor/addons/objects/Reflector.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
