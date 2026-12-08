// Makes the dub/ folder that TTS Studio reads: one batch of lines per text, plus the Practice words and phrases.
// Run from the LuxVox folder after adding or changing a text:  node tools/make-dub.mjs
// Each line's id comes from its exact text (js/voiceid.js), so LuxVox finds the recording by the text alone,
// and a line that appears more than once (in two texts, or as an example and a story sentence) is recorded once.
// voices.json in each dub/<lang>/ folder is written by hand and left alone here.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recId } from '../js/voiceid.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => JSON.parse(readFileSync(join(root, p), 'utf8'));
const library = read('data/library.json');
const practice = read('data/practice.json');

const out = {};            // lang -> [{ file, title, lines }]
const seen = {};           // lang -> Set of ids already in an earlier batch
function batch(lang, file, title, list, suffix = '') {
  seen[lang] = seen[lang] || new Set();
  const lines = [];
  for (const l of list) {
    const text = String(l.text || '').trim();
    if (!text) continue;
    const id = recId(text) + suffix;
    if (seen[lang].has(id)) continue;
    seen[lang].add(id);
    lines.push(Object.assign({ id, voice: l.voice, text, kind: l.kind }, l.speaker ? { speaker: l.speaker } : {}));
  }
  if (!lines.length) return;
  (out[lang] = out[lang] || []).push({ file, title, lines });
}

// Two voices. The first set has plain ids: a man reads (N stories, S Scripture) and a woman teaches Practice (W).
// The second set adds a suffix: -w for a woman reading (NW, SW), -m for a man teaching Practice (WM).
// LuxVox plays the voice chosen in its Settings and falls back to the other one.
// Reading: every sentence (stories) or verse (Bible), in order
const reading = [];
for (const sec of library.sections) for (const item of sec.items) {
  // "leon-raton@en" is the English side of leon-raton.json (for Spanish speakers learning English)
  const flip = /@en$/.test(item.id);
  const t = read(`data/texts/${item.id.replace(/@en$/, '')}.json`);
  const lang = flip ? 'en' : t.lang || 'es';
  const bible = t.kind === 'bible' || !!t.verses;
  const sentences = t.verses ? t.verses.map(v => v[lang] ?? v.es) : t.paragraphs.flat().map(s => s[lang] ?? s.es);
  const title = item.title + (item.titleEn ? ` · ${item.titleEn}` : '');
  const base = item.id.replace(/@en$/, '');
  batch(lang, `${base}.json`, title, sentences.map(text => ({ text, voice: bible ? 'S' : 'N', kind: bible ? 'scripture' : 'story' })));
  reading.push([lang, `${base}-woman.json`, title + ' · woman’s voice', sentences.map(text => ({ text, voice: bible ? 'SW' : 'NW', kind: bible ? 'scripture' : 'story' }))]);
}

// Practice: words, their examples, phrases, and both sides of the compare deck
const pr = {};
for (const d of practice.decks) {
  const lang = d.lang || 'es';
  for (const it of d.items) {
    const main = it[lang] || it.es;
    (pr[lang] = pr[lang] || []).push({ text: main, voice: 'W', kind: d.build ? 'phrase' : 'word' });
    if (it.ex) pr[lang].push({ text: it.ex, voice: 'W', kind: 'example' });
    if (d.answerLang && it.en) (pr[d.answerLang] = pr[d.answerLang] || []).push({ text: it.en, voice: 'W', kind: 'word' });
  }
}
const PRACTICE_TITLE = { es: 'Práctica · Practice words and phrases', it: 'Pratica · Practice words and phrases', en: 'Practice · Práctica: palabras y frases' };
for (const lang of Object.keys(pr)) batch(lang, `practice-${lang}.json`, PRACTICE_TITLE[lang] || 'Practice', pr[lang]);
// the second voice
for (const [lang, file, title, list] of reading) batch(lang, file, title, list, '-w');
for (const lang of Object.keys(pr)) batch(lang, `practice-${lang}-man.json`, (PRACTICE_TITLE[lang] || 'Practice') + ' · man’s voice', pr[lang].map(l => ({ ...l, voice: 'WM' })), '-m');

// Write dub/<lang>/index.json and the batch files
let total = 0;
for (const [lang, batches] of Object.entries(out)) {
  const dir = join(root, 'dub', lang);
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'voices.json' && f !== 'pronounce.json') unlinkSync(join(dir, f));
  for (const b of batches) writeFileSync(join(dir, b.file), JSON.stringify(b.lines, null, 1) + '\n');
  const index = {
    language: lang,
    project: 'luxvox',
    note: 'Made by tools/make-dub.mjs. Load this in TTS Studio (Whole project), record, export and unzip into the LuxVox folder: recordings go in audio/' + lang + '/.',
    cast: 'voices.json',
    batches: batches.map(b => ({ file: b.file, title: b.title, lines: b.lines.length }))
  };
  writeFileSync(join(dir, 'index.json'), JSON.stringify(index, null, 1) + '\n');
  const n = batches.reduce((x, b) => x + b.lines.length, 0), chars = batches.reduce((x, b) => x + b.lines.reduce((y, l) => y + l.text.length, 0), 0);
  total += chars;
  console.log(`dub/${lang}: ${batches.length} batches, ${n} lines, ${chars.toLocaleString()} characters`);
}
console.log(`All languages: ${total.toLocaleString()} characters`);
