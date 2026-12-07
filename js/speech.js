// Speaking text. A recording made in TTS Studio is used when the site has one for that exact text
// (audio/<lang>/<id>.mp3); otherwise the phone's built-in voice reads it (free, offline on iPhone).
// Spanish is the main language; Italian (and others later) pick their own voice.
import { recId } from './voiceid.js';

let all = [];
const PREFER = {
  es: ['es-MX', 'es-US', 'es-419', 'es-ES'],
  it: ['it-IT'],
  pt: ['pt-BR', 'pt-PT'],
  fr: ['fr-FR', 'fr-CA']
};
const DEFAULT_LANG = { es: 'es-MX', it: 'it-IT', pt: 'pt-BR', fr: 'fr-FR' };

export const supported = () => 'speechSynthesis' in window;
const refresh = () => (all = supported() ? speechSynthesis.getVoices() : []);
const ofLang = lang => all.filter(v => new RegExp(`^${lang}([-_]|$)`, 'i').test(v.lang));

export function loadVoices() {
  return new Promise(resolve => {
    if (!supported()) return resolve([]);
    if (refresh().length) return resolve(ofLang('es'));
    speechSynthesis.addEventListener?.('voiceschanged', () => { refresh(); resolve(ofLang('es')); }, { once: true });
    setTimeout(() => { refresh(); resolve(ofLang('es')); }, 1500);
  });
}

export const spanishVoices = () => ofLang('es');
export const hasVoice = lang => { if (!all.length) refresh(); return ofLang(lang).length > 0; };

function pickVoice(name, lang = 'es') {
  if (!all.length) refresh();
  const list = ofLang(lang);
  if (name) { const v = list.find(v => v.name === name); if (v) return v; }
  for (const code of PREFER[lang] || []) {
    const exact = list.filter(v => v.lang.replace('_', '-') === code);
    const enhanced = exact.find(v => /enhanced|premium|mejorad|migliorat/i.test(v.name));
    if (enhanced || exact[0]) return enhanced || exact[0];
  }
  return list[0] || null;
}

/* ---------- recordings from TTS Studio ---------- */
const rec = { on: true, known: new Map(), any: {}, audio: null, run: 0, unlocked: false };
const recKey = (lang, text) => lang + '|' + recId(text);
export const recUrl = (lang, text) => `audio/${lang}/${recId(text)}.mp3`;
export function useRecordings(on) { rec.on = !!on; if (!on) stopRecording(); }
export const recordingsOn = () => rec.on;
// Has the site said it has a recording of exactly this text? (Single words also match in lower case.)
function recordedText(lang, text) {
  if (!rec.on || !text) return '';
  const t = String(text).trim();
  if (rec.known.get(recKey(lang, t))) return t;
  const low = t.toLowerCase();
  if (!/\s/.test(t) && low !== t && rec.known.get(recKey(lang, low))) return low;
  return '';
}
export const hasRecording = (lang, text) => !!recordedText(lang, text);
export const anyRecorded = lang => !!rec.any[lang];

// Ask the site which of these texts have recordings (HEAD requests, six at a time). If the first two are missing
// it stops there: nothing has been recorded for this screen yet, so there is no point asking about the rest.
export async function probe(lang, texts) {
  if (!rec.on || !/^https?:$/.test(location.protocol)) return false;
  const list = [...new Set((texts || []).map(t => String(t || '').trim()).filter(Boolean))];
  const todo = list.filter(t => !rec.known.has(recKey(lang, t)));
  const head = async t => {
    let ok = false;
    try { const r = await fetch(recUrl(lang, t), { method: 'HEAD', cache: 'no-cache' }); ok = r.ok && !/text\/html/i.test(r.headers.get('content-type') || ''); } catch { ok = false; }
    rec.known.set(recKey(lang, t), ok);
    if (ok) rec.any[lang] = true;
    return ok;
  };
  if (todo.length) {
    const first = await Promise.all(todo.slice(0, 2).map(head));
    if (first.some(Boolean)) {
      let i = 2;
      const worker = async () => { while (i < todo.length) await head(todo[i++]); };
      await Promise.all(Array.from({ length: 6 }, worker));
    }
  }
  return list.some(t => rec.known.get(recKey(lang, t)));
}

function audioEl() {
  if (!rec.audio) { rec.audio = new Audio(); rec.audio.preload = 'auto'; }
  return rec.audio;
}
// iPhone only lets a page start sound from a tap. Playing a moment of silence on the first tap lets later
// recordings (the next sentence, auto-play in Practice) start by themselves.
function unlock() {
  if (rec.unlocked) return;
  rec.unlocked = true;
  const n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  const a = audioEl();
  if (!a.src || a.paused) { a.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); a.play().catch(() => {}); }
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', unlock, { capture: true, once: true });

function stopRecording() {
  rec.run++;
  if (rec.audio) { rec.audio.onended = rec.audio.onerror = rec.audio.ontimeupdate = null; rec.audio.pause(); }
}

function playRecording(lang, text, opts) {
  const { rate = 0.85, onboundary, onend } = opts;
  if (supported()) speechSynthesis.cancel();
  stopRecording();
  const run = rec.run, a = audioEl();
  a.src = recUrl(lang, text);
  // the speed setting 0.85× (the default) is the recording's own speed
  a.playbackRate = Math.min(1.3, Math.max(0.7, rate + 0.15));
  try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch { /* older Safari */ }
  let ended = false;
  const finish = () => { if (ended || run !== rec.run) return; ended = true; onend && onend(); };
  const fallBack = () => {
    if (ended || run !== rec.run) return;
    ended = true;
    rec.known.set(recKey(lang, text), false);
    speakDevice(opts.original || text, opts);
  };
  if (onboundary) {
    // No word timings in the file: spread the clip's length over the text, leaving a little silence at each end.
    const starts = [...text.matchAll(/\S+/g)].map(m => m.index);
    let last = -1;
    a.ontimeupdate = () => {
      if (run !== rec.run || !isFinite(a.duration) || !a.duration) return;
      const lead = Math.min(0.25, a.duration * 0.05), span = a.duration * 0.92 - lead;
      const ci = Math.max(0, (a.currentTime - lead) / span) * text.length;
      let at = starts[0] || 0;
      for (const s of starts) if (s <= ci) at = s;
      if (at !== last) { last = at; onboundary(at); }
    };
  }
  a.onended = finish;
  a.onerror = fallBack;
  a.play().catch(err => { if (err && err.name === 'AbortError') return; fallBack(); });
  return { recording: true };
}

export function stop() {
  stopRecording();
  if (supported()) speechSynthesis.cancel();
}

function speakDevice(text, { rate = 0.85, voice = '', lang = 'es', onboundary, onend, cancel = true } = {}) {
  if (!supported()) { onend && setTimeout(onend, 0); return null; }
  if (cancel) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[—–]/g, ','));
  // the chosen voice in Settings is a Spanish voice, so only use it for Spanish
  const v = pickVoice(lang === 'es' ? voice : '', lang);
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = DEFAULT_LANG[lang] || lang;
  u.rate = rate;
  if (onboundary) u.onboundary = e => { if (e.name === 'word' || e.name === undefined) onboundary(e.charIndex); };
  if (onend) { u.onend = onend; u.onerror = onend; }
  speechSynthesis.speak(u);
  return u;
}

// Speak text. lang: 'es' (default), 'it', … Callbacks: onboundary(charIndex), onend().
export function speak(text, opts = {}) {
  const lang = opts.lang || 'es';
  const r = recordedText(lang, text);
  if (r) return playRecording(lang, r, { ...opts, lang, original: text });
  stopRecording();
  return speakDevice(text, opts);
}
