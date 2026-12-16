// Offline support. Bump VERSION whenever you push changes so phones pick them up.
const VERSION = 'luxvox-v0.15.1';
const AUDIO = 'luxvox-audio';   // recordings saved for offline use; kept across updates
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/store.js',
  'js/speech.js',
  'js/voiceid.js',
  'js/audiobook.js',
  'js/offline.js',
  'js/shadow.js',
  'js/fsrs.js',
  'js/syllables.js',
  'js/data.js',
  'js/fun.js',
  'js/practice.js',
  'js/langs.js',
  'js/i18n.js',
  'js/i18n-es.js',
  'data/practice.json',
  'data/library.json',
  'data/dict.json',
  'data/dict-it.json',
  'data/dict-en.json',
  'data/texts/leone-topo.json',
  'data/texts/lepre-tartaruga.json',
  'data/texts/pinocchio-1.json',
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
  'data/texts/cuento-navidad.json',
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
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== AUDIO).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so GitHub updates show up right away), cache as the offline fallback.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Recordings (audio/) stream straight from the site. With no connection, the ones saved for offline use play
  // from the device instead (in pieces, the way Safari asks for audio).
  if (url.pathname.includes('/audio/')) {
    if (self.navigator.onLine === false && (req.method === 'GET' || req.method === 'HEAD')) e.respondWith(savedAudio(req));
    return;
  }
  if (req.method !== 'GET') return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});

async function savedAudio(req) {
  const hit = await (await caches.open(AUDIO)).match(req.url, { ignoreSearch: true, ignoreMethod: true });
  if (!hit) return fetch(req).catch(() => new Response('', { status: 404 }));
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers: hit.headers });
  const range = req.headers.get('range');
  if (!range) return hit;
  const buf = await hit.arrayBuffer(), size = buf.byteLength;
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (!m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }       // "bytes=-500": the last 500
  if (start >= size) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': 'audio/mpeg', 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes' } });
}
