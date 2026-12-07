// Offline support. Bump VERSION whenever you push changes so phones pick them up.
const VERSION = 'luxvox-v0.12.1';
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/store.js',
  'js/speech.js',
  'js/voiceid.js',
  'js/fsrs.js',
  'js/syllables.js',
  'js/data.js',
  'js/fun.js',
  'js/practice.js',
  'js/langs.js',
  'data/practice.json',
  'data/library.json',
  'data/dict.json',
  'data/texts/leon-raton.json',
  'data/texts/corazon-delator.json',
  'data/texts/marcos-1.json',
  'data/texts/liga-pelirrojos.json',
  'data/texts/juan-1.json',
  'data/texts/escandalo-bohemia.json',
  'data/texts/carbunclo-azul.json',
  'data/texts/banda-lunares.json',
  'data/texts/liebre-tortuga.json',
  'data/texts/pastorcito-mentiroso.json',
  'data/texts/zapatero-duendes.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/favicon-64.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so GitHub updates show up right away), cache as the offline fallback.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Recordings (audio/) stream straight from the site: Safari asks for them in pieces, which a cache can't store.
  if (url.pathname.includes('/audio/')) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
