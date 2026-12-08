// All progress lives in localStorage on the device (no server, no account).

const KEY = 'luxvox.v1';
const OLD_KEYS = ['lucerna.v1', 'lampara.v1']; // progress saved under the app's earlier names

const DEFAULTS = {
  words: {},     // form -> { s: 'known' | 'learning', card?, ctx?, added }
  custom: {},    // form -> meaning typed by the user (for words with no glossary entry)
  days: {},      // 'YYYY-MM-DD' -> { sec, reviews }
  finished: {},  // textId -> timestamp
  badges: {},    // badgeId -> timestamp earned
  practice: {},  // practice item id -> { c: right in a row, r: total right, w: total wrong }
  practiceRounds: 0,
  quizzes: {},   // textId -> best story-quiz score (0..1)
  mixups: {},    // compare-deck item id -> when you last mixed it up (interference log)
  place: {},     // textId -> sentence index you were last reading
  lastRead: null,
  sents: {},     // saved sentences (review cards): id -> { es, en, lang, text, card, added }
  offline: {},   // textId -> when its recordings were saved for offline use
  settings: {
    goal: 10,          // minutes per day
    rate: 0.85,        // speech rate
    voice: '',         // voice name ('' = best available)
    en: 'tap',         // English: 'off' | 'tap' | 'on'
    highlightNew: true,
    newPerDay: 15,
    fontSize: 21,
    autoplay: true,    // speak the word when a review card appears
    speakOnTap: true, recorded: true,  // speak a word when you tap it while reading
    sounds: true,      // little sound effects
    native: 'en',      // the language you already speak: 'en' (learning Spanish) or 'es' (learning English, app in Spanish)
    main: 'es',        // main language (gets most of the time, comes first each day)
    second: '',        // optional second language, e.g. 'it'
    split: 0.8,        // share of the daily goal for the main language
    ladder: false      // learn the second language through the main one (Spanish meanings for Italian)
  }
};

let state = load();
let timer = null;

function load() {
  try {
    let stored = localStorage.getItem(KEY);
    if (!stored) for (const k of OLD_KEYS) { stored = localStorage.getItem(k); if (stored) break; }
    const raw = JSON.parse(stored || 'null');
    if (!raw) return structuredClone(DEFAULTS);
    return { ...structuredClone(DEFAULTS), ...raw, settings: { ...DEFAULTS.settings, ...(raw.settings || {}) } };
  } catch (e) {
    return structuredClone(DEFAULTS);
  }
}

export function save(now = false) {
  clearTimeout(timer);
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); } };
  if (now) write(); else timer = setTimeout(write, 250);
}

export const S = () => state;
export const settings = () => state.settings;

export function wordStatus(k) {
  const w = state.words[k];
  return w ? w.s : 'new';
}

export function setKnown(k) {
  state.words[k] = { s: 'known', added: Date.now() };
  save();
}

export function setNew(k) {
  delete state.words[k];
  save();
}

export function setLearning(k, card, ctx) {
  const prev = state.words[k];
  state.words[k] = { s: 'learning', card: prev?.card || card, ctx: prev?.ctx || ctx, added: prev?.added || Date.now() };
  save();
}

export function updateCard(k, card) {
  if (state.words[k]) { state.words[k].card = card; save(); }
}

export function todayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function today() {
  const k = todayKey();
  return state.days[k] || (state.days[k] = { sec: 0, reviews: 0 });
}

export function addSeconds(sec, lang = 'es') {
  const d = today();
  d.sec += sec;
  d.lang = d.lang || {};
  d.lang[lang] = (d.lang[lang] || 0) + sec;
  save();
}

export function streak() {
  const goalSec = state.settings.goal * 60;
  let n = 0;
  const d = new Date();
  if ((state.days[todayKey(d)]?.sec || 0) >= goalSec) n++;
  d.setDate(d.getDate() - 1);
  while ((state.days[todayKey(d)]?.sec || 0) >= goalSec) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// Known and learning words; with lang, only that language's ("en:house" is English, a plain key is Spanish)
export function counts(lang) {
  let known = 0, learning = 0;
  for (const k in state.words) {
    if (lang && (/^([a-z]{2}):/.exec(k)?.[1] || 'es') !== lang) continue;
    state.words[k].s === 'known' ? known++ : learning++;
  }
  return { known, learning };
}

export function exportData() {
  return JSON.stringify({ app: 'luxvox', version: 1, exported: new Date().toISOString(), data: state }, null, 1);
}

export function importData(text) {
  const obj = JSON.parse(text);
  const data = obj && ['luxvox', 'lucerna', 'lampara'].includes(obj.app) ? obj.data : obj;
  if (!data || typeof data.words !== 'object') throw new Error('Not a LuxVox backup file');
  state = { ...structuredClone(DEFAULTS), ...data, settings: { ...DEFAULTS.settings, ...(data.settings || {}) } };
  save(true);
}

export function resetAll() {
  const keep = state.settings;
  state = structuredClone(DEFAULTS);
  state.settings = keep;
  save(true);
}
