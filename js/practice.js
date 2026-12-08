// Practice tab: top words, essential phrases and your own words, in four quick game modes.
import { S, save, settings } from './store.js';
import * as store from './store.js';
import { lookup, loadDict, wordKey, splitKey } from './data.js';
import { t, tn } from './i18n.js';
import { mainLang, secondLang, learnsEnglish, langName } from './langs.js';
import { newCard } from './fsrs.js';
import { pronounce } from './syllables.js';
import * as speech from './speech.js';
import { confetti, sfx, checkBadges } from './fun.js';

let practiceData = null;
const loadPractice = async () => {
  if (practiceData) return practiceData;
  practiceData = await (await fetch('data/practice.json')).json();
  for (const d of practiceData.decks) {
    d.lang = d.lang || 'es';
    // English decks keep the English in .en and the Spanish meaning in .es. Here, as everywhere in Practice,
    // .es is "what you're learning" and .en "what it means", so they swap.
    if (d.lang === 'en') for (const it of d.items) { const m = it.es; it.es = it.en; it.en = m; it.exEn = it.exEs; }
    else for (const it of d.items) if (!it.es && it[d.lang]) it.es = it[d.lang];
  }
  return practiceData;
};
const LANG_NAMES = { es: '🇪🇸 Español', it: '🇮🇹 Italiano', en: '🇺🇸 English' };
export const REC_LANG = { es: 'es-MX', it: 'it-IT', en: 'en-US' };

const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [b[i], b[j]] = [b[j], b[i]]; } return b; };
const mastery = id => S().practice[id] || { c: 0, r: 0, w: 0 };
const isMastered = id => mastery(id).c >= 3;
const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ ]/g, '').replace(/\s+/g, ' ').trim();

function record(id, ok) {
  const m = { ...mastery(id) };
  if (ok) { m.c++; m.r++; } else { m.c = 0; m.w++; }
  S().practice[id] = m;
  save();
}

// "Your words": everything in the main language you've marked Learn or known, with a meaning
function yourWordsDeck(main = 'es') {
  const items = [];
  for (const [k, w] of Object.entries(S().words)) {
    const sk = splitKey(k);
    if (sk.lang !== main) continue;                      // words from other languages' texts
    const e = w.ctx?.g ? { en: w.ctx.g[1], pos: w.ctx.g[2] } : lookup(k);
    const en = e?.en || S().custom[k];
    if (!en || e?.pos === 'name' || /'/.test(sk.k)) continue;
    items.push({ id: 'mine:' + k, es: sk.k, en, ex: w.ctx?.es, exEn: w.ctx?.en, key: k });
  }
  if (main === 'en') return { id: 'mine', lang: 'en', flag: '🇺🇸', title: 'Tus palabras', titleEs: 'Your words', icon: '⭐', note: 'Las palabras que tocaste al leer: las que elegiste aprender y las que ya sabes.', items };
  return { id: 'mine', lang: 'es', flag: '🇪🇸', title: 'Your words', titleEs: 'Tus palabras', icon: '⭐', note: 'Words you tapped while reading: the ones you chose to Learn and the ones you marked as known.', items };
}

const MODES = [
  { id: 'cards', icon: '🃏', name: 'Flashcards', desc: 'See it, say it, flip it' },   // (translated where shown)
  { id: 'quiz', icon: '✅', name: 'Quiz', desc: 'Pick the meaning' },
  { id: 'listen', icon: '🎧', name: 'Listen', desc: 'Hear it, pick the meaning' },
  { id: 'build', icon: '🧩', name: 'Build', desc: 'Put the words in order', only: d => d.build },
  { id: 'speak', icon: '🎤', name: 'Speak', desc: 'Say it, get checked' }
];

/* ---------- pronunciation helpers ---------- */
export const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
// Numbers, written out the way you'd say them. The recognizer writes what it hears as digits ("123" for
// "uno, dos, tres", "20" for "veinte"), so a heard number is tried both as one number and digit by digit.
const NUM = {
  es: { ones: ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'],
        tens: ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'], and: ' y ',
        hund: ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'], hundred: 'cien', thousand: 'mil' },
  it: { ones: ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'],
        tens: ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'], and: '',
        hund: ['', 'cento', 'duecento', 'trecento', 'quattrocento', 'cinquecento', 'seicento', 'settecento', 'ottocento', 'novecento'], hundred: 'cento', thousand: 'mille' },
  en: { ones: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'],
        tens: ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'], and: ' ',
        hund: ['', 'one hundred', 'two hundred', 'three hundred', 'four hundred', 'five hundred', 'six hundred', 'seven hundred', 'eight hundred', 'nine hundred'], hundred: 'one hundred', thousand: 'thousand' }
};
function numWords(n, lang) {
  const L = NUM[lang] || NUM.es;
  if (n < L.ones.length) return L.ones[n];
  if (n < 100) return L.tens[Math.floor(n / 10)] + (n % 10 ? L.and + L.ones[n % 10] : '');
  if (n < 1000) return n === 100 ? L.hundred : L.hund[Math.floor(n / 100)] + (n % 100 ? ' ' + numWords(n % 100, lang) : '');
  if (n < 10000) return (n < 2000 && lang !== 'en' ? L.thousand : numWords(Math.floor(n / 1000), lang) + ' ' + L.thousand) + (n % 1000 ? ' ' + numWords(n % 1000, lang) : '');
  return String(n).split('').map(d => L.ones[d]).join(' ');
}
const spellNums = (s, lang, byDigit) => String(s).replace(/\d+/g, d => ' ' + (byDigit ? d.split('').map(x => numWords(+x, lang)).join(' ') : numWords(+d, lang)) + ' ');
// (English: "I'm" and "Im" count the same; the recognizer may write either)
const normSay = (s, lang = 'es', byDigit = false) => norm(spellNums(s, lang, byDigit));

// Words that sound the same count as the same word: the recognizer can only write what it heard, and "vez" and
// "ves" (or "to" and "two") sound alike. Spanish is spelled the way it sounds, give or take a few letters, so
// those letters are folded together (Latin American: z, ce and ci sound like s; b and v alike; h is silent;
// ll and y alike). English needs a list.
function soundEs(w) {
  return w.replace(/ch/g, 'X').replace(/h/g, '').replace(/qu/g, 'k').replace(/c([ei])/g, 's$1').replace(/c/g, 'k')
    .replace(/z/g, 's').replace(/gu([ei])/g, 'g$1').replace(/g([ei])/g, 'j$1').replace(/v/g, 'b').replace(/w/g, 'u')
    .replace(/ll/g, 'y').replace(/y$/g, 'i').replace(/^y$/, 'i').replace(/x/g, 'ks').replace(/([^r])\1/g, '$1');
}
const SAME_EN = [
  'to too two', 'for four fore', 'there their theyre', 'your youre', 'its its', 'no know', 'right write rite', 'here hear',
  'by buy bye', 'one won', 'see sea', 'eight ate', 'i eye', 'be bee', 'new knew', 'hour our', 'wait weight', 'week weak',
  'meet meat', 'whole hole', 'son sun', 'would wood', 'which witch', 'whether weather', 'flour flower', 'peace piece',
  'red read', 'threw through', 'were whirr', 'ok okay', 'mr mister', 'dr doctor', 'mrs missus', 'whose whos', 'dear deer',
  'tail tale', 'night knight', 'not knot', 'some sum', 'made maid', 'mail male', 'pair pear', 'plain plane', 'role roll',
  'sale sail', 'scene seen', 'steal steel', 'tea tee', 'way weigh', 'wear where', 'tide tied', 'allowed aloud', 'blew blue'
];
const SAME_EN_MAP = new Map(); SAME_EN.forEach((g, i) => g.split(' ').forEach(w => SAME_EN_MAP.set(w, i)));
function sound(w, lang) {
  if (lang === 'es') return soundEs(w);
  if (lang === 'en') return SAME_EN_MAP.has(w) ? '#' + SAME_EN_MAP.get(w) : w;
  if (lang === 'it') return w.replace(/^h/, '').replace(/([^r])\1/g, '$1');
  return w;
}
function lev(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
// Compare what the recognizer heard with the target. Returns { score 0..1, words: [{ w, ok }] }
// The heard words are matched in order, so a word said twice or a repeated "y" lines up with the right one.
export function compare(target, heard, lang = 'es') {
  const a = compareOnce(target, normSay(heard, lang), lang);
  if (!/\d/.test(heard)) return a;
  const b = compareOnce(target, normSay(heard, lang, true), lang);   // "123" as "one two three"
  return b.score > a.score ? b : a;
}
function compareOnce(target, heardNorm, lang) {
  // each written word of the target, with the word(s) it is when said ("3" is "tres"; "—" is nothing)
  const toks = String(target).split(/\s+/).filter(Boolean).map(w => ({ w, said: normSay(w, lang).split(' ').filter(Boolean) }));
  const hw = heardNorm.split(' ').filter(Boolean), hs = hw.map(x => sound(x, lang));
  let from = 0, said = 0, got = 0;
  const words = toks.map(tok => {
    if (!tok.said.length) return { w: tok.w, ok: true, sim: 1, skip: true };   // a dash or other mark: nothing to say
    let okAll = true, simSum = 0;
    for (const t of tok.said) {
      said++;
      const ts = sound(t, lang);
      let best = -1, bestSim = 0, bestOk = false;
      // look a few words ahead of where we are, so an extra or missing word doesn't throw off the rest
      for (let j = from; j < Math.min(hw.length, from + 4); j++) {
        const h = hw[j], dist = lev(t, h);
        // recognizers return real words, so a different word usually means it heard something else
        // (hambre vs hombre), unless the two sound the same. Long words get one letter of slack.
        const ok = dist === 0 || hs[j] === ts || (t.length >= 8 && dist <= 1);
        const sim = ok ? 1 : 1 - dist / Math.max(t.length, h.length, 1);
        if (ok) { best = j; bestSim = 1; bestOk = true; break; }
        if (sim > bestSim) { bestSim = sim; best = j; }
      }
      if (bestOk) { from = best + 1; got++; }
      okAll = okAll && bestOk; simSum += bestSim;
    }
    return { w: tok.w, ok: okAll, sim: simSum / tok.said.length };
  });
  const counted = words.filter(w => !w.skip);
  const score = counted.reduce((a, w) => a + (w.ok ? 1 : w.sim * 0.5), 0) / Math.max(counted.length, 1);
  return { score, words };
}

export async function viewPractice(view, ui, deckId, modeId) {
  const data = await loadPractice();
  await loadDict(mainLang());
  // Main language first, then your own words, then (if you have one) the second language,
  // the compare deck and your mix-ups log.
  const main = mainLang(), second = secondLang();
  const plain = d => !d.answerLang;
  const mainDecks = data.decks.filter(d => plain(d) && d.lang === main);
  const secondDecks = second ? data.decks.filter(d => plain(d) && d.lang === second).map(d => settings().ladder ? ladderize(d, data, main) : d) : [];
  const compare = second ? data.decks.filter(d => d.answerLang === second && d.lang === main) : [];
  const decks = [...mainDecks, yourWordsDeck(main), ...secondDecks, ...compare, ...(compare.length ? [mixupsDeck(compare[0])] : [])];
  const deck = decks.find(d => d.id === deckId);
  const mode = MODES.find(m => m.id === modeId);
  if (deck && mode) {
    // look for TTS Studio recordings of this deck (waits a moment at most; the rest arrive while you play)
    const probes = [speech.probe(deck.lang, deck.items.flatMap(it => [it.es, it.ex]))];
    if (deck.answerLang) probes.push(speech.probe(deck.answerLang, deck.items.map(it => it.en)));
    await Promise.race([Promise.all(probes), new Promise(r => setTimeout(r, 1200))]);
    if (!location.hash.startsWith('#/practice/' + deckId + '/')) return;
    return runRound(view, ui, deck, mode);
  }
  return practiceHome(view, ui, decks);
}

// "Laddering": show the main-language meaning instead of English (Italian phrase n ↔ Spanish phrase n)
function ladderize(d, data, main) {
  const twin = data.decks.find(x => x.lang === main && !x.answerLang && x.id === d.id.replace(/^[a-z]+-/, ''));
  if (!twin) return d;
  const byNum = new Map(twin.items.map(it => [it.id.replace(/\D/g, ''), it]));
  return { ...d, meaningLang: main, note: d.note + ' Meanings are shown in Spanish.',
    items: d.items.map(it => { const t = byNum.get(it.id.replace(/\D/g, '')); return t ? { ...it, en: t.es, mean: it.en } : it; }) };
}

// Interference log: compare-deck pairs you've mixed up, until you get them right 3 times in a row
function mixupsDeck(compare) {
  const items = compare.items.filter(it => S().mixups?.[it.id]);
  return { ...compare, id: 'mixups', title: 'Your mix-ups', titleEs: 'Tus confusiones', icon: '🧯', flag: compare.flag,
    note: 'Pairs you mixed up in Español ↔ Italiano. They leave this list once you get them right 3 times in a row.',
    emptyNote: items.length ? `${items.length} so far. You can play once there are 4.` : 'No mix-ups yet. Pairs you miss in the compare deck will show up here.',
    items };
}

function practiceHome(view, ui, decks) {
  const { h } = ui;
  ui.setLang?.(mainLang());
  view.append(h('header', { class: 'page-head' }, h('h1', {}, t('Practice')), h('span', { class: 'goalchip', id: 'goalchip' }, ui.goalText())));
  let lastGroup = null;
  for (const d of decks) {
    const group = d.answerLang ? 'both' : d.lang;
    if (group !== lastGroup) {
      lastGroup = group;
      view.append(h('h2', { class: 'sec-title' }, group === 'both' ? '🇪🇸 ↔ 🇮🇹 Compare' : LANG_NAMES[group] || group),
        ...(group === 'both' ? [h('p', { class: 'sec-sub' }, 'Learning both? Comparing them side by side keeps them from getting mixed up.')] : []));
    }
    const total = d.items.length, done = d.items.filter(it => isMastered(it.id)).length;
    const enough = total >= 4;
    view.append(h('section', { class: 'card deck' },
      h('div', { class: 'deck-head' },
        h('span', { class: 'deck-icon' }, d.icon),
        h('div', {}, h('div', { class: 'deck-title' }, d.titleEs), h('div', { class: 'deck-sub' }, d.title))),
      h('p', { class: 'hint' }, d.note),
      h('div', { class: 'book-prog' }, h('div', { class: 'bar' }, h('i', { style: `width:${total ? (done / total) * 100 : 0}%` })),
        h('span', { class: 'pct' }, t('{n}/{m} mastered', { n: done, m: total }))),
      enough
        ? h('div', { class: 'modes' }, MODES.filter(m => (!m.only || m.only(d)) && (!d.modes || d.modes.includes(m.id))).map(m =>
            h('a', { class: 'mode', href: `#/practice/${d.id}/${m.id}` }, h('span', { class: 'mode-icon' }, m.icon), h('b', {}, t(m.name)), h('small', {}, t(m.desc)))))
        : h('p', { class: 'muted', style: 'font-size:14px' }, d.emptyNote || t('Tap words while reading and choose Learn or I know it. Once you have 4 or more, you can practice them here.'))));
  }
  if (!settings().second && !learnsEnglish()) {
    view.append(h('section', { class: 'card deck' },
      h('div', { class: 'deck-head' }, h('span', { class: 'deck-icon' }, '🇮🇹'),
        h('div', {}, h('div', { class: 'deck-title' }, 'Add a second language'), h('div', { class: 'deck-sub' }, 'Italian practice, comparisons and a mix-ups log'))),
      h('p', { class: 'hint' }, 'Spanish and Italian are close cousins, so it helps to build a Spanish foundation first. Turn it on in Settings → Languages whenever you\'re ready.'),
      h('a', { class: 'btn ghost block', href: '#/settings' }, 'Open Settings')));
  }
  view.append(h('p', { class: 'foot' }, t('A word or phrase counts as mastered after 3 right answers in a row.')));
}

function pickRound(deck, n = 10) {
  // weakest first: not mastered, then most mistakes, then a little randomness
  const scored = shuffle(deck.items).map(it => ({ it, m: mastery(it.id) }));
  scored.sort((a, b) => (a.m.c >= 3) - (b.m.c >= 3) || a.m.c - b.m.c || b.m.w - a.m.w);
  return shuffle(scored.slice(0, Math.max(n, 16)).map(x => x.it)).slice(0, Math.min(n, deck.items.length));
}

function options(deck, item, n = 4) {
  const others = shuffle(deck.items.filter(it => it.id !== item.id && it.en !== item.en)).slice(0, n - 1);
  return shuffle([item, ...others]);
}

function runRound(view, ui, deck, mode) {
  const { h, icon, toast } = ui;
  // speak in the deck's language (answers in the answer language for compare decks)
  const say = (text, slow, lang) => ui.say(text, slow, lang || deck.lang);
  const sayAnswer = text => ui.say(text, true, deck.answerLang || 'en');
  ui.setLang?.(deck.answerLang || deck.lang);
  const round = pickRound(deck);
  let i = 0, right = 0, combo = 0, best = 0;
  const cleanups = [];
  ui.setCleanup?.(() => cleanups.forEach(f => f()));
  // Timers belonging to the card on screen (a replay, the auto-advance). Moving on cancels them and stops any
  // speech, so the last phrase can never play over the start of the next one.
  let itemTimers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); itemTimers.push(t); return t; };
  cleanups.push(() => { itemTimers.forEach(clearTimeout); itemTimers = []; });
  const wrap = h('div', { class: 'practice' });
  view.append(
    h('div', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/practice', 'aria-label': t('Back') }, icon('back')),
      h('div', { class: 'top-title' }, `${mode.icon} ${t(mode.name)} · ${deck.titleEs}`),
      h('span', { class: 'goalchip', id: 'goalchip' }, ui.goalText())),
    wrap);
  next();

  function header() {
    return h('div', { class: 'rv-prog' },
      h('div', { class: 'bar' }, h('i', { style: `width:${(i / round.length) * 100}%` })),
      h('span', {}, `${i + 1}/${round.length}`),
      combo >= 2 ? h('span', { class: 'combo-chip' }, `🔥${combo}`) : null);
  }

  function score(item, ok) {
    record(item.id, ok);
    if (deck.answerLang) {
      if (!ok) S().mixups[item.id] = Date.now();
      else if (mastery(item.id).c >= 3) delete S().mixups[item.id];
      save();
    }
    if (ok) { right++; combo++; best = Math.max(best, combo); sfx(combo >= 3 && combo % 5 === 0 ? 'combo' : 'good'); }
    else { combo = 0; sfx('again'); }
  }

  function addToReview(item) {
    if (deck.lang !== mainLang() || deck.answerLang) return null; // the review deck holds your main language's words
    const plain = item.es.toLowerCase().replace(/[.!?¡¿,]/g, '').trim();
    const k = item.key || wordKey(plain, deck.lang);
    if (/\s/.test(plain) || store.wordStatus(k) === 'learning') return null;
    return h('button', { class: 'linkish', onclick: ev => {
      const g = lookup(k) ? undefined : [plain, item.en, 'word'];
      store.setLearning(k, newCard(), { es: item.ex, en: item.exEn, form: plain, g });
      ev.currentTarget.replaceWith(h('span', { class: 'muted', style: 'font-size:14px' }, t('✓ In your review deck')));
      ui.updateBadge(); sfx('learn');
    } }, t('+ Add to review deck'));
  }

  function next() {
    itemTimers.forEach(clearTimeout); itemTimers = [];
    speech.stop();
    wrap.replaceChildren();
    if (i >= round.length) return finish();
    const item = round[i];
    ({ cards: flashcard, quiz: quiz, listen: quiz, build: build, speak: speak })[mode.id](item);
  }
  function advance() { i++; next(); }

  /* ---- flashcards ---- */
  function flashcard(item) {
    const back = h('div', { class: 'rv-ans', hidden: true },
      deck.answerLang
        ? h('div', { class: 'rv-word-row' },
            h('button', { class: 'icon-btn spk', 'aria-label': t('Play answer'), onclick: ev => { ev.stopPropagation(); sayAnswer(item.en); } }, icon('speaker')),
            h('div', { class: 'rv-word pr-word' }, item.en))
        : h('div', { class: 'rv-en' }, item.en),
      item.mean ? h('div', { class: 'rv-ctx-en', style: 'margin-top:4px' }, item.mean) : null,
      item.note ? h('div', { class: 'wc-note', style: 'text-align:center' }, item.note) : null,
      item.ex ? h('p', { class: 'rv-ctx', style: 'font-size:17px' }, item.ex, ' ', h('button', { class: 'icon-btn tiny', 'aria-label': t('Play example'), onclick: ev => { ev.stopPropagation(); say(item.ex); } }, icon('speaker'))) : null,
      item.exEn ? h('p', { class: 'rv-ctx-en' }, item.exEn) : null,
      addToReview(item));
    const flip = h('button', { class: 'btn primary block', onclick: reveal }, t('Flip'));
    const grade = h('div', { class: 'wc-actions', hidden: true },
      h('button', { class: 'btn ghost', onclick: () => { score(item, false); advance(); } }, t('Not yet')),
      h('button', { class: 'btn know', onclick: () => { score(item, true); advance(); } }, t('Got it ✓')));
    wrap.append(header(),
      h('div', { class: 'rv-card card', onclick: () => { if (back.hidden) reveal(); } },
        h('div', { class: 'rv-word-row' },
          h('button', { class: 'icon-btn spk', 'aria-label': t('Play'), onclick: ev => { ev.stopPropagation(); say(item.es, true); } }, icon('speaker')),
          h('div', { class: 'rv-word pr-word' }, item.es)),
        deck.lang === 'es' && !/\s/.test(item.es.trim()) ? h('div', { class: 'rv-pron' }, pronounce(item.es)) : null,
        h('p', { class: 'muted', style: 'font-size:14px;margin-top:14px' }, deck.answerLang ? 'What is it in Italian? Say it, then flip.' : t('Say it out loud, then flip.')),
        back),
      flip, grade);
    say(item.es, true);
    function reveal() { back.hidden = false; flip.hidden = true; grade.hidden = false; if (deck.answerLang) sayAnswer(item.en); }
  }

  /* ---- quiz / listening quiz ---- */
  function quiz(item) {
    const listen = mode.id === 'listen';
    const opts = options(deck, item);
    let answered = false;
    const reveal = h('div', { class: 'pr-reveal', hidden: true },
      listen ? h('div', { class: 'rv-word pr-word' }, item.es) : null,
      listen ? h('div', { class: 'rv-ctx-en' }, item.en) : null,
      item.mean ? h('div', { class: 'rv-ctx-en' }, `${item.es} = ${item.en} = ${item.mean}`) : null,
      item.note ? h('div', { class: 'wc-note', style: 'text-align:center' }, item.note) : null,
      item.ex ? h('p', { class: 'rv-ctx-en', style: 'margin-top:6px' }, item.ex, ' — ', item.exEn) : null);
    const nextBtn = h('button', { class: 'btn primary block', hidden: true, onclick: advance }, t('Next'));
    const buttons = opts.map(o => h('button', { class: 'opt', onclick: () => pick(o, buttons[opts.indexOf(o)]) }, o.en));
    wrap.append(header(),
      h('div', { class: 'rv-card card' },
        listen
          ? h('div', { class: 'pr-listen' },
              h('button', { class: 'big-play', 'aria-label': t('Play again'), onclick: () => say(item.es, true) }, icon('speaker')),
              h('p', { class: 'muted', style: 'font-size:14px' }, t('Tap to hear it again')))
          : h('div', { class: 'rv-word-row' },
              h('button', { class: 'icon-btn spk', 'aria-label': t('Play'), onclick: () => say(item.es, true) }, icon('speaker')),
              h('div', { class: 'rv-word pr-word' }, item.es)),
        listen ? reveal : null,
        h('p', { class: 'muted', style: 'font-size:14px;margin:14px 0 0' }, deck.answerLang ? 'Which is the Italian word?' : deck.meaningLang ? '¿Qué significa en español?' : t('What does it mean?'))),
      h('div', { class: 'opts' }, buttons),
      ...(listen ? [] : [reveal]),
      nextBtn);
    say(item.es, true);
    function pick(o, btn) {
      if (answered) return;
      answered = true;
      const ok = o.id === item.id || o.en === item.en;
      score(item, ok);
      buttons.forEach((b, j) => { if (opts[j].id === item.id) b.classList.add('right'); });
      if (!ok) btn.classList.add('wrong');
      reveal.hidden = false;
      if (deck.answerLang) sayAnswer(item.en);
      if (ok) {
        // Listen gets a longer look at the words (and hears them again); Next skips the wait
        if (listen) later(() => say(item.es, true), 500);
        const wait = listen ? 4000 : deck.answerLang ? 2500 : 1500;
        nextBtn.hidden = false;
        nextBtn.classList.add('countdown');
        nextBtn.style.setProperty('--wait', wait + 'ms');
        later(advance, wait);                     // Next already advances (and cancels this timer)
      } else { nextBtn.hidden = false; const add = addToReview(item); if (add) wrap.append(h('div', { class: 'center', style: 'text-align:center' }, add)); }
    }
  }

  /* ---- build the phrase ---- */
  function build(item) {
    const target = item.es.split(/\s+/);
    const chips = shuffle(target.map((w, j) => ({ w, j })));
    const placed = [];
    const answerRow = h('div', { class: 'build-answer' });
    const bank = h('div', { class: 'build-bank' });
    const check = h('button', { class: 'btn primary block', disabled: true, onclick: grade }, t('Check'));
    const result = h('div', { class: 'pr-reveal', hidden: true });
    let done = false;
    wrap.append(header(),
      h('div', { class: 'rv-card card' },
        h('p', { class: 'muted', style: 'font-size:14px;margin:0' }, t('Build this in {lang}:', { lang: langName(deck.lang) })),
        h('div', { class: 'rv-en', style: 'margin-top:6px' }, item.en),
        answerRow, result),
      bank, check);
    draw();
    function draw() {
      answerRow.replaceChildren(...(placed.length ? placed.map((c, n) => h('button', { class: 'chip-w on', onclick: () => { if (done) return; placed.splice(n, 1); sfx('pop'); draw(); } }, c.w)) : [h('span', { class: 'muted' }, t('Tap the words below…'))]));
      bank.replaceChildren(...chips.map(c => h('button', { class: 'chip-w', disabled: placed.includes(c) || done, onclick: () => { placed.push(c); sfx('pop'); draw(); } }, c.w)));
      check.disabled = placed.length !== target.length || done;
    }
    function grade() {
      done = true;
      const ok = norm(placed.map(c => c.w).join(' ')) === norm(item.es);
      score(item, ok);
      answerRow.classList.add(ok ? 'right' : 'wrong');
      result.hidden = false;
      result.replaceChildren(h('div', { class: 'rv-word pr-word', style: 'font-size:24px' }, item.es));
      say(item.es, true);
      draw();
      check.replaceWith(h('button', { class: 'btn primary block', onclick: advance }, ok ? t('¡Correcto! Next') : t('Next')));
    }
  }

  /* ---- speak: speech recognition check, with record-and-compare fallback ---- */
  function speak(item) {
    let graded = false, tries = 0, rec = null, listening = false;
    const status = h('p', { class: 'sp-status muted' }, t('Tap the mic and say it.'));
    const heardEl = h('div', { class: 'sp-heard', hidden: true });
    const mic = h('button', { class: 'mic', 'aria-label': t('Speak'), onclick: toggleListen }, micIcon());
    const nextBtn = h('button', { class: 'btn primary block', hidden: true, onclick: advance }, t('Next'));
    const skip = h('button', { class: 'linkish center', onclick: () => { if (!graded) score(item, false); advance(); } }, t('Skip'));
    const recBox = h('div', { class: 'sp-rec', hidden: true });
    wrap.append(header(),
      h('div', { class: 'rv-card card' },
        h('div', { class: 'rv-word-row' },
          h('button', { class: 'icon-btn spk', 'aria-label': t('Hear it'), onclick: () => say(item.es, true) }, icon('speaker')),
          h('div', { class: 'rv-word pr-word' }, item.es)),
        h('div', { class: 'rv-ctx-en', style: 'margin-top:6px' }, item.en),
        h('div', { class: 'sp-mic-wrap' }, mic),
        status, heardEl),
      recBox, nextBtn, skip);
    if (!Recognition) fallback(t('Automatic checking isn\'t available in this browser, so record yourself and compare instead.'));
    say(item.es, true);

    function micIcon() { return h('span', { html: '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7"/></svg>' }); }

    function toggleListen() {
      if (!Recognition) return;
      if (listening) { finishAttempt(); return; }
      const single = !/\s/.test(item.es.trim());
      rec = new Recognition();
      rec.lang = REC_LANG[deck.lang] || 'es-MX';
      rec.interimResults = true;
      rec.maxAlternatives = 5;
      rec.continuous = false;
      let alts = null, settled = false, silenceTimer = null;
      const maxTimer = setTimeout(() => finishAttempt(), single ? 5000 : 9000);
      // iPhone often never marks a result as final and keeps listening, so we decide when you're done:
      // right away if it already matches, otherwise after a short pause in what it hears.
      finishAttempt = () => {
        if (settled) return;
        settled = true;
        clearTimeout(silenceTimer); clearTimeout(maxTimer);
        listening = false; mic.classList.remove('on');
        try { rec.abort(); } catch (e) { /* already stopped */ }
        if (alts) judge(alts);
        else { status.className = 'sp-status muted'; status.textContent = t('I didn\'t catch that. Tap the mic and try again.'); }
      };
      rec.onstart = () => {
        listening = true; mic.classList.add('on');
        status.className = 'sp-status muted'; status.textContent = t('Listening… say it now.'); heardEl.hidden = true;
      };
      rec.onresult = e => {
        const all = Array.from(e.results);
        const text = all.map(r => r[0].transcript).join(' ').trim();
        const last = all[all.length - 1];
        alts = [text, ...Array.from(last).slice(1).map(a => (all.length > 1 ? all.slice(0, -1).map(r => r[0].transcript).join(' ') + ' ' : '') + a.transcript)];
        status.textContent = '“' + text + '”';
        if (last.isFinal || compare(item.es, text, deck.lang).score >= 0.95) { finishAttempt(); return; }
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(finishAttempt, single ? 800 : 1400);
      };
      rec.onerror = e => {
        if (settled) return;
        if (e.error === 'no-speech') { alts = null; finishAttempt(); return; }
        settled = true; clearTimeout(silenceTimer); clearTimeout(maxTimer);
        listening = false; mic.classList.remove('on');
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fallback(t('Speech checking isn\'t allowed here. On iPhone it needs Siri & Dictation turned on. You can still record yourself and compare.'));
        else if (e.error !== 'aborted') status.textContent = t('Something went wrong ({e}). Try again.', { e: e.error });
      };
      rec.onend = () => finishAttempt();
      try { rec.start(); } catch (err) { settled = true; clearTimeout(maxTimer); fallback(t('Speech checking couldn\'t start here. Record yourself and compare instead.')); }
    }
    let finishAttempt = () => {};

    function judge(alts) {
      tries++;
      const results = alts.map(a => ({ a, ...compare(item.es, a, deck.lang) })).sort((x, y) => y.score - x.score);
      const best = results[0];
      const pct = Math.round(best.score * 100);
      heardEl.hidden = false;
      heardEl.replaceChildren(
        h('div', { class: 'sp-words' }, best.words.map(w => h('span', { class: w.ok ? 'ok' : 'miss' }, w.w))),
        h('div', { class: 'muted', style: 'font-size:13px;margin-top:6px' }, t('Heard: “{a}”', { a: best.a })));
      const ok = best.score >= 0.8;
      if (best.score >= 0.95) { status.textContent = t('¡Perfecto! 🎉 {p}%', { p: pct }); }
      else if (ok) { status.textContent = t('¡Muy bien! {p}%', { p: pct }); }
      else if (best.score >= 0.5) { status.textContent = t('¡Casi! {p}%. Listen again and retry.', { p: pct }); }
      else { status.textContent = t('Not quite ({p}%). Listen, then try again.', { p: pct }); }
      status.className = 'sp-status ' + (ok ? 'good' : 'bad');
      if (ok) {
        if (!graded) { graded = true; score(item, tries === 1); }
        sfx('know'); nextBtn.hidden = false; skip.hidden = true;
      } else {
        sfx('again');
        if (tries >= 3 && !graded) { graded = true; score(item, false); nextBtn.hidden = false; skip.hidden = true; }
      }
    }

    /* record yourself, play it back next to the model voice */
    function fallback(msg) {
      mic.hidden = true;
      status.textContent = msg;
      recBox.hidden = false;
      let mr = null, chunks = [], url = null, stream = null;
      const recBtn = h('button', { class: 'btn ghost', onclick: toggleRec }, t('⏺ Record'));
      const mine = h('button', { class: 'btn ghost', disabled: true, onclick: () => { if (url) new Audio(url).play(); } }, t('▶ You'));
      const model = h('button', { class: 'btn ghost', onclick: () => say(item.es, true) }, t('▶ Native'));
      const grade = h('div', { class: 'wc-actions', hidden: true },
        h('button', { class: 'btn ghost', onclick: () => { if (!graded) { graded = true; score(item, false); } advance(); } }, t('Not yet')),
        h('button', { class: 'btn know', onclick: () => { if (!graded) { graded = true; score(item, true); } advance(); } }, t('Sounded right ✓')));
      recBox.replaceChildren(h('div', { class: 'btn-row sp-row' }, recBtn, mine, model), grade);
      async function toggleRec() {
        if (mr && mr.state === 'recording') { mr.stop(); return; }
        try {
          stream = stream || await navigator.mediaDevices.getUserMedia({ audio: true });
          chunks = []; mr = new MediaRecorder(stream);
          mr.ondataavailable = e => chunks.push(e.data);
          mr.onstop = () => {
            if (url) URL.revokeObjectURL(url);
            url = URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/mp4' }));
            recBtn.textContent = t('⏺ Again'); recBtn.classList.remove('rec-on');
            mine.disabled = false; grade.hidden = false; skip.hidden = true;
            new Audio(url).play();
          };
          mr.start(); recBtn.textContent = t('⏹ Stop'); recBtn.classList.add('rec-on');
        } catch (err) { status.textContent = t('The microphone isn\'t available. Check that this site is allowed to use it.'); }
      }
      cleanups.push(() => { stream?.getTracks().forEach(t => t.stop()); });
    }
    cleanups.push(() => { try { rec?.abort(); } catch (e) {} });
  }

  /* ---- end of round ---- */
  function finish() {
    S().practiceRounds = (S().practiceRounds || 0) + 1; save();
    const pct = Math.round((right / round.length) * 100);
    const stars = pct >= 90 ? '⭐⭐⭐' : pct >= 70 ? '⭐⭐' : '⭐';
    const mastered = deck.items.filter(it => isMastered(it.id)).length;
    wrap.append(h('div', { class: 'card empty' },
      h('div', { class: 'big-emoji' }, stars),
      h('h3', {}, t(pct >= 90 ? '¡Excelente!' : pct >= 70 ? '¡Muy bien!' : '¡Sigue así!')),
      h('div', { class: 'summary-stats' },
        h('div', {}, h('b', {}, `${right}/${round.length}`), h('span', {}, t('correct'))),
        h('div', {}, h('b', {}, '🔥' + best), h('span', {}, t('best combo'))),
        h('div', {}, h('b', {}, mastered), h('span', {}, t('mastered')))),
      h('div', { class: 'wc-actions' },
        h('a', { class: 'btn ghost', href: '#/practice' }, t('Done')),
        h('button', { class: 'btn primary', onclick: () => ui.route() }, t('Play again')))));
    confetti(pct >= 90 ? 160 : 80); sfx('win');
    checkBadges(toast);
  }
}
