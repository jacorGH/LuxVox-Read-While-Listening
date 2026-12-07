// Audiobook mode: a text's recorded sentences joined into one MP3 track.
// One continuous track keeps playing with the screen locked and shows on the lock screen with play/pause and
// skip buttons, which one short clip per sentence can't do. MP3 is a stream of independent frames, so clips can be
// joined byte for byte; the clips' own header frames are dropped, a short silence goes between sentences, and a
// header frame for the whole track goes in front so the player knows its true length.
import * as speech from './speech.js';

const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];   // MPEG-1 Layer III, kbps
const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];        // MPEG-2 / 2.5 Layer III
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function frameAt(b, i) {
  if (i + 4 > b.length || b[i] !== 0xFF || (b[i + 1] & 0xE0) !== 0xE0) return null;
  const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
  if (ver === 1 || layer !== 1) return null;                       // Layer III only
  const brI = b[i + 2] >> 4, srI = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
  if (brI === 0 || brI === 15 || srI === 3) return null;
  const v1 = ver === 3, sr = SR[ver][srI], kbps = (v1 ? BR1 : BR2)[brI];
  const mono = ((b[i + 3] >> 6) & 3) === 3, crc = !(b[i + 1] & 1);
  return { len: Math.floor((v1 ? 144 : 72) * kbps * 1000 / sr) + pad, spf: v1 ? 1152 : 576, sr, v1, crc, side: v1 ? (mono ? 17 : 32) : (mono ? 9 : 17), at: i };
}

// The audio frames of one clip (without tags or its own header frame) and how long it plays
export function framesOf(buf) {
  const b = new Uint8Array(buf);
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {             // ID3v2 tag
    i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127)) + ((b[5] & 0x10) ? 10 : 0);
  }
  let first = null;
  while (i < b.length - 4 && !(first = frameAt(b, i))) i++;          // find the first frame
  if (!first) return null;
  const parts = []; let frames = 0, f = first, n = 0;
  while (f && f.at + f.len <= b.length) {
    const o = f.at + 4 + (f.crc ? 2 : 0) + f.side, tag = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    if (!(n === 0 && (tag === 'Xing' || tag === 'Info'))) { parts.push(b.subarray(f.at, f.at + f.len)); frames++; }
    n++;
    f = frameAt(b, f.at + f.len);
  }
  return { parts, frames, sec: frames * first.spf / first.sr, first, header: b.subarray(first.at, first.at + 4) };
}

// A frame like `tpl` at 64 kbps with nothing in it: silence, or room for the track header
function blankFrame(tpl) {
  const h = new Uint8Array(4); h.set(tpl.header);
  h[1] |= 1;                                                         // no CRC
  h[2] = ((tpl.first.v1 ? 5 : 8) << 4) | (h[2] & 0x0C);              // 64 kbps, no padding
  const len = Math.floor((tpl.first.v1 ? 144 : 72) * 64000 / tpl.first.sr);
  const out = new Uint8Array(len); out.set(h);
  return out;
}

/* Build the track for a list of sentences. Returns { url, starts, durs, index, missing } where index[k] is the
   unit (sentence) number of part k, or null when not enough of the text is recorded. */
export async function buildBook(lang, sentences, { gap = 0.4, minShare = 0.9, onProgress } = {}) {
  const urls = sentences.map(s => speech.recordingUrl(lang, s));
  const have = urls.filter(Boolean).length;
  if (!have || have / sentences.length < minShare) return null;
  const clips = new Array(sentences.length).fill(null);
  let done = 0, next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const k = next++;
      if (!urls[k]) continue;
      try { const r = await fetch(urls[k]); if (r.ok) clips[k] = framesOf(await r.arrayBuffer()); } catch { /* skipped */ }
      onProgress && onProgress(++done / have);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const j = joinClips(clips, gap);
  if (!j) return null;
  const url = URL.createObjectURL(new Blob(j.parts, { type: 'audio/mpeg' }));
  return { url, starts: j.starts, durs: j.durs, index: j.index, total: j.total, missing: sentences.length - j.index.length };
}

// Joins parsed clips (some may be null) into one stream, [track header, frames…], with each clip's start and length
export function joinClips(clips, gap = 0.4) {
  const tpl = clips.find(Boolean);
  if (!tpl) return null;
  const silence = blankFrame(tpl), gapFrames = Math.max(0, Math.round(gap * tpl.first.sr / tpl.first.spf));
  const body = [], starts = [], durs = [], index = [];
  let t = 0, frames = 0, bytes = 0;
  clips.forEach((c, k) => {
    if (!c) return;
    starts.push(t); durs.push(c.sec); index.push(k);
    c.parts.forEach(p => { body.push(p); bytes += p.length; });
    frames += c.frames; t += c.sec;
    for (let g = 0; g < gapFrames; g++) { body.push(silence); bytes += silence.length; }
    frames += gapFrames; t += gapFrames * tpl.first.spf / tpl.first.sr;
  });
  // the track's own header frame ("Xing"): how many frames and bytes follow, so the length and seeking are right
  const xing = blankFrame(tpl), o = 4 + tpl.first.side, dv = new DataView(xing.buffer);
  xing.set([0x58, 0x69, 0x6E, 0x67], o);
  dv.setUint32(o + 4, 3); dv.setUint32(o + 8, frames); dv.setUint32(o + 12, bytes + xing.length);
  return { parts: [xing, ...body], starts, durs, index, total: t };
}
