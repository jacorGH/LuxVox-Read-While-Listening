// Text-to-speech through the phone's built-in voices (free, offline on iPhone).
// Spanish is the main language; Italian (and others later) pick their own voice.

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

export function stop() {
  if (supported()) speechSynthesis.cancel();
}

// Speak text. lang: 'es' (default), 'it', … Callbacks: onboundary(charIndex), onend().
export function speak(text, { rate = 0.85, voice = '', lang = 'es', onboundary, onend, cancel = true } = {}) {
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
