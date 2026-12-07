// The name of a recording made in TTS Studio: "lv-" plus a short fingerprint of the exact text it says.
// tools/make-dub.mjs uses the same function to name the lines it sends to TTS Studio, so a recording is
// found by its text alone. Change a sentence and its old recording is simply not used.
export function recId(text) {
  const s = String(text || '').normalize('NFC').trim();
  let h = 0x811c9dc5;                                   // FNV-1a, 32-bit
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'lv-' + h.toString(16).padStart(8, '0');
}
