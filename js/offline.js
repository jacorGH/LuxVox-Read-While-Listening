// Offline audio: recordings saved on the device. They go in their own cache ("luxvox-audio"), which app updates
// leave alone; the service worker plays them from there when there is no connection.
import * as speech from './speech.js';

export const CACHE = 'luxvox-audio';
const ok = () => 'caches' in self;

// Save the recordings for these texts (preferred voice, else the other one). Returns { saved, bytes, missing }.
export async function saveTexts(lang, texts, onProgress) {
  if (!ok()) throw new Error('This browser can’t keep files for offline use.');
  const cache = await caches.open(CACHE);
  const list = [...new Set(texts.map(t => String(t || '').trim()).filter(Boolean))];
  let done = 0, saved = 0, bytes = 0, missing = 0, next = 0;
  const one = async t => {
    for (const url of speech.recordingUrls(lang, t)) {
      if (await cache.match(url)) { saved++; return; }
      try {
        const r = await fetch(url, { cache: 'no-cache' });
        if (r.ok && !/text\/html/i.test(r.headers.get('content-type') || '')) {
          const b = await r.clone().arrayBuffer(); bytes += b.byteLength;
          await cache.put(url, new Response(b, { headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(b.byteLength) } }));
          saved++; return;
        }
      } catch { /* offline or blocked: try the other voice */ }
    }
    missing++;
  };
  const worker = async () => { while (next < list.length) { await one(list[next++]); onProgress && onProgress(++done / list.length); } };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { saved, bytes, missing };
}

// Remove these texts' recordings (both voices)
export async function removeTexts(lang, texts) {
  if (!ok()) return;
  const cache = await caches.open(CACHE);
  await Promise.all(texts.flatMap(t => speech.recordingUrls(lang, t).map(u => cache.delete(u))));
}

export async function removeAll() { if (ok()) await caches.delete(CACHE); }

// How much is saved: { files, bytes }
export async function usage() {
  if (!ok()) return { files: 0, bytes: 0 };
  const cache = await caches.open(CACHE), keys = await cache.keys();
  let bytes = 0;
  for (const k of keys) { const r = await cache.match(k); bytes += Number(r?.headers.get('Content-Length')) || 0; }
  return { files: keys.length, bytes };
}

export const fmtMB = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
