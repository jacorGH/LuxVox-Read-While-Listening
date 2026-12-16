// Speaking text. A recording made in TTS Studio is used when the site has one for that exact text
// (audio/<lang>/<id>.mp3); otherwise the phone's built-in voice reads it (free, offline on iPhone).
// Spanish is the main language; Italian (and others later) pick their own voice.
import { recId } from './voiceid.js';

let all = [];
const PREFER = {
  es: ['es-MX', 'es-US', 'es-419', 'es-ES'],
  it: ['it-IT'],
  en: ['en-US', 'en-GB', 'en-AU', 'en-CA'],
  pt: ['pt-BR', 'pt-PT'],
  fr: ['fr-FR', 'fr-CA']
};
const DEFAULT_LANG = { es: 'es-MX', it: 'it-IT', pt: 'pt-BR', fr: 'fr-FR', en: 'en-US' };
// The language you're learning: the voice chosen in Settings belongs to it
let mainVoiceLang = 'es';
export function setMainLang(l) { mainVoiceLang = l || 'es'; }

export const supported = () => 'speechSynthesis' in window;
const refresh = () => (all = supported() ? speechSynthesis.getVoices() : []);
const ofLang = lang => all.filter(v => new RegExp(`^${lang}([-_]|$)`, 'i').test(v.lang));

export function loadVoices(lang = mainVoiceLang) {
  return new Promise(resolve => {
    if (!supported()) return resolve([]);
    if (refresh().length) return resolve(ofLang(lang));
    speechSynthesis.addEventListener?.('voiceschanged', () => { refresh(); resolve(ofLang(lang)); }, { once: true });
    setTimeout(() => { refresh(); resolve(ofLang(lang)); }, 1500);
  });
}

export const spanishVoices = () => ofLang('es');
export const hasVoice = lang => { if (!all.length) refresh(); return ofLang(lang).length > 0; };

// The Spanish accent chosen in Settings: the phone's own voice from that region, if it has one
const ACCENT_LOCALES = {
  car: ['es-PR', 'es-DO', 'es-CU', 'es-VE', 'es-US'],
  sur: ['es-CO', 'es-AR', 'es-CL', 'es-PE', 'es-419']
};
let accent = '';
export function setAccent(a) { accent = ACCENT_LOCALES[a] ? a : ''; }
export const accentVoiceFound = a => { if (!all.length) refresh(); const codes = ACCENT_LOCALES[a] || []; return ofLang('es').some(v => codes.slice(0, -1).includes(v.lang.replace('_', '-'))); };
function pickVoice(name, lang = 'es') {
  if (!all.length) refresh();
  const list = ofLang(lang);
  if (name) { const v = list.find(v => v.name === name); if (v) return v; }
  for (const code of [...(lang === 'es' && accent ? ACCENT_LOCALES[accent] : []), ...(PREFER[lang] || [])]) {
    const exact = list.filter(v => v.lang.replace('_', '-') === code);
    const enhanced = exact.find(v => /enhanced|premium|mejorad|migliorat/i.test(v.name));
    if (enhanced || exact[0]) return enhanced || exact[0];
  }
  return list[0] || null;
}

/* ---------- recordings from TTS Studio ---------- */
// Each text can be recorded in two voices: a man's and a woman's. The first set recorded has plain names
// (lv-xxxxxxxx.mp3); the other voice adds -w (woman) or -m (man). Settings → Voice picks which one to prefer;
// a line not recorded in that voice plays in the other one.
const rec = { on: true, pref: 'w', known: new Map(), any: {}, audio: null, run: 0, unlocked: false };
const urlOf = (lang, id) => `audio/${lang}/${id}.mp3`;
export const recUrl = (lang, text) => urlOf(lang, recId(text));
export function useRecordings(on) { rec.on = !!on; if (!on) stopRecording(); }
export const recordingsOn = () => rec.on;
export function preferVoice(g) { rec.pref = g === 'm' ? 'm' : 'w'; }
// Which recordings to look for, best first: the chosen accent in the chosen voice, the accent in the other voice,
// then the standard recordings the same way. (Accents are Spanish only.)
const idsFor = (text, lang = 'es') => {
  const id = recId(text), a = lang === 'es' ? accent : '';
  return [...(a ? [`${id}-${a}-${rec.pref}`, `${id}-${a}`] : []), id + '-' + rec.pref, id];
};
// The recording to play for this text, if the site has one. (Single words also match in lower case.)
function recordedId(lang, text) {
  if (!rec.on || !text) return '';
  const t = String(text).trim(), low = t.toLowerCase();
  const tries = [t]; if (!/\s/.test(t) && low !== t) tries.push(low);
  for (const x of tries) for (const id of idsFor(x, lang)) if (rec.known.get(lang + '|' + id)) return id;
  return '';
}
export const hasRecording = (lang, text) => !!recordedId(lang, text);
// The address of the recording that would play for this text ('' if none), for the audiobook and offline saving
export const recordingUrl = (lang, text) => { const id = recordedId(lang, text); return id ? urlOf(lang, id) : ''; };
// Both possible addresses for a text, preferred voice first (for saving a text for offline use)
export const recordingUrls = (lang, text) => idsFor(String(text).trim(), lang).map(id => urlOf(lang, id));
export const voicePref = () => rec.pref;
export const anyRecorded = lang => !!rec.any[lang];
// For Settings: does the site have recordings at all? Checks a few lines that are always recorded first.
export async function recordingStatus(samples) {
  const out = {};
  for (const [lang, texts] of Object.entries(samples)) {
    const ids = texts.map(t => recId(t));
    const ask = async id => { try { const r = await fetch(urlOf(lang, id), { method: 'HEAD', cache: 'no-cache' }); return r.ok && !/text\/html/i.test(r.headers.get('content-type') || ''); } catch { return false; } };
    const [plain, w, m, car, sur] = await Promise.all([ids, ids.map(i => i + '-w'), ids.map(i => i + '-m'), ids.map(i => i + '-car'), ids.map(i => i + '-sur')].map(async l => (await Promise.all(l.map(ask))).some(Boolean)));
    out[lang] = { plain, w, m, car, sur };
  }
  return out;
}

// Ask the site which of these recordings it has (HEAD requests, six at a time). Each voice is asked about
// separately, and if its first two are missing it stops there: that voice isn't recorded for this screen yet.
async function probeIds(lang, ids) {
  const todo = ids.filter(id => !rec.known.has(lang + '|' + id));
  const head = async id => {
    let ok = false;
    try { const r = await fetch(urlOf(lang, id), { method: 'HEAD', cache: 'no-cache' }); ok = r.ok && !/text\/html/i.test(r.headers.get('content-type') || ''); } catch { ok = false; }
    rec.known.set(lang + '|' + id, ok);
    if (ok) rec.any[lang] = true;
    return ok;
  };
  if (!todo.length) return;
  // (offline, the answers come from the phone itself, so every line is checked)
  const first = await Promise.all(todo.slice(0, 2).map(head));
  if (!first.some(Boolean) && navigator.onLine !== false) return;
  let i = 2;
  const worker = async () => { while (i < todo.length) await head(todo[i++]); };
  await Promise.all(Array.from({ length: 6 }, worker));
}
export async function probe(lang, texts) {
  if (!rec.on || !/^https?:$/.test(location.protocol)) return false;
  const list = [...new Set((texts || []).map(t => String(t || '').trim()).filter(Boolean))];
  const sets = list.map(t => idsFor(t, lang));
  await Promise.all(sets[0] ? sets[0].map((_, k) => probeIds(lang, sets.map(s => s[k]))) : []);
  return list.some(t => hasRecording(lang, t));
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

function playRecording(lang, id, text, opts) {
  const { rate = 0.85, onboundary, onend } = opts;
  if (supported()) speechSynthesis.cancel();
  stopRecording();
  const run = rec.run, a = audioEl();
  a.src = urlOf(lang, id);
  // the speed setting 0.85× (the default) is the recording's own speed
  a.playbackRate = Math.min(1.3, Math.max(0.7, rate + 0.15));
  try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch { /* older Safari */ }
  let ended = false;
  const finish = () => { if (ended || run !== rec.run) return; ended = true; onend && onend(); };
  const fallBack = (blocked) => {
    if (ended || run !== rec.run) return;
    ended = true;
    if (blocked) { speakDevice(opts.original || text, opts); return; }   // iPhone wanted a tap first: the file is fine
    rec.known.set(lang + '|' + id, false);
    speak(opts.original || text, opts);         // the other voice's recording, or the phone's voice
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
  a.onerror = () => fallBack(false);
  a.play().catch(err => { if (err && err.name === 'AbortError') return; fallBack(err && err.name === 'NotAllowedError'); });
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
  // the voice chosen in Settings is for the language you're learning, so only use it for that language
  const v = pickVoice(lang === mainVoiceLang ? voice : '', lang);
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
  const id = recordedId(lang, text);
  if (id) return playRecording(lang, id, String(text).trim(), { ...opts, lang, original: text });
  stopRecording();
  return speakDevice(text, opts);
}
