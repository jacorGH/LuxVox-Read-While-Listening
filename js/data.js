// Loading library, texts and the glossary.

export const WORD_RE = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g;
export const keyOf = w => w.toLowerCase();

let dict = null, library = null;
const texts = {};

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export async function loadDict() {
  return dict || (dict = await getJSON('data/dict.json'));
}

export async function loadLibrary() {
  return library || (library = await getJSON('data/library.json'));
}

export async function loadText(id) {
  return texts[id] || (texts[id] = await getJSON(`data/texts/${id}.json`));
}

// Stories use paragraphs of sentences; Bible chapters use verses.
// Either way the reading/listening unit is a "sentence": { es, en, n? }.
export function sentencesOf(text) {
  if (text.verses) return text.verses;
  return text.paragraphs.flat();
}

export function tokenize(s) {
  const out = [];
  let last = 0, m;
  WORD_RE.lastIndex = 0;
  while ((m = WORD_RE.exec(s))) {
    if (m.index > last) out.push({ w: false, text: s.slice(last, m.index) });
    out.push({ w: true, text: m[0], start: m.index, k: keyOf(m[0]) });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ w: false, text: s.slice(last) });
  return out;
}

export function formsOf(text) {
  const set = new Set();
  for (const s of sentencesOf(text)) for (const m of s.es.matchAll(WORD_RE)) set.add(keyOf(m[0]));
  return set;
}

// Look up a word: sentence override, then text override, then the shared dictionary.
// Entry shape: [lemma, meaning, partOfSpeech, note?]
export function lookup(k, text, sentence) {
  const e = sentence?.gloss?.[k] || text?.gloss?.[k] || dict?.[k];
  if (!e) return null;
  return { lemma: e[0], en: e[1], pos: e[2], note: e[3] || '' };
}
