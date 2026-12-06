// Text-to-speech through the phone's built-in Spanish voices (free, offline on iPhone).

let voices = [];
const PREFER = ['es-MX', 'es-US', 'es-419', 'es-ES'];

export const supported = () => 'speechSynthesis' in window;

export function loadVoices() {
  return new Promise(resolve => {
    if (!supported()) return resolve([]);
    const get = () => (voices = speechSynthesis.getVoices().filter(v => /^es([-_]|$)/i.test(v.lang)));
    if (get().length) return resolve(voices);
    speechSynthesis.addEventListener?.('voiceschanged', () => resolve(get()), { once: true });
    setTimeout(() => resolve(get()), 1500);
  });
}

export const spanishVoices = () => voices;

function pickVoice(name) {
  if (!voices.length && supported()) voices = speechSynthesis.getVoices().filter(v => /^es([-_]|$)/i.test(v.lang));
  if (name) { const v = voices.find(v => v.name === name); if (v) return v; }
  for (const lang of PREFER) {
    const list = voices.filter(v => v.lang.replace('_', '-') === lang);
    const enhanced = list.find(v => /enhanced|premium|mejorad/i.test(v.name));
    if (enhanced || list[0]) return enhanced || list[0];
  }
  return voices[0] || null;
}

export function stop() {
  if (supported()) speechSynthesis.cancel();
}

// Speak text. Callbacks: onboundary(charIndex), onend().
export function speak(text, { rate = 0.85, voice = '', onboundary, onend, cancel = true } = {}) {
  if (!supported()) { onend && setTimeout(onend, 0); return null; }
  if (cancel) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[—–]/g, ','));
  const v = pickVoice(voice);
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'es-MX';
  u.rate = rate;
  if (onboundary) u.onboundary = e => { if (e.name === 'word' || e.name === undefined) onboundary(e.charIndex); };
  if (onend) { u.onend = onend; u.onerror = onend; }
  speechSynthesis.speak(u);
  return u;
}
