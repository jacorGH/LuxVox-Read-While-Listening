// Loading library, texts and the glossary.

// Letters of Spanish and Italian (and other Western European languages). An Italian elision keeps its
// apostrophe, so l'ascia reads as "l'" + "ascia" and c'era as "c'" + "era".
export const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]+(?:['’](?=[A-Za-zÀ-ÖØ-öø-ÿ]))?/g;
export const keyOf = w => w.toLowerCase().replace('’', "'");

// Your words are stored by their form; words of languages other than Spanish carry a prefix ("it:casa").
export const wordKey = (k, lang = 'es') => (lang && lang !== 'es' ? lang + ':' + k : k);
export const splitKey = key => { const m = /^([a-z]{2}):(.+)$/.exec(key); return m ? { lang: m[1], k: m[2] } : { lang: 'es', k: key }; };

let library = null;
const dicts = {};
let dict = null;                 // the Spanish glossary (kept for code that only knows Spanish)
const texts = {};

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export async function loadDict(lang = 'es') {
  if (!dicts[lang]) dicts[lang] = await getJSON(lang === 'es' ? 'data/dict.json' : `data/dict-${lang}.json`).catch(() => ({}));
  if (lang === 'es') dict = dicts.es;
  return dicts[lang];
}

export async function loadLibrary() {
  return library || (library = await getJSON('data/library.json'));
}

export async function loadText(id) {
  if (texts[id]) return texts[id];
  const t = await getJSON(`data/texts/${id}.json`);
  // texts in other languages keep their words under that language ("it"); the reader reads them as .es
  const lang = t.lang || 'es';
  if (lang !== 'es') for (const s of sentencesOf(t)) if (s.es == null && s[lang] != null) s.es = s[lang];
  return (texts[id] = t);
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
export function lookup(key, text, sentence) {
  const { lang: kl, k } = splitKey(key), lang = text?.lang || kl;
  const e = sentence?.gloss?.[k] || text?.gloss?.[k] || dicts[lang]?.[k];
  if (!e) return null;
  return { lemma: e[0], en: e[1], pos: e[2], note: e[3] || '' };
}
