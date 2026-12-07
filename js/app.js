// LuxVox: Read While Listening. © Jacob Cooper. See LICENSE.md.
import * as store from './store.js';
import { S, settings, save } from './store.js';
import * as speech from './speech.js';
import { buildBook } from './audiobook.js';
import * as offline from './offline.js';
import { openShadow } from './shadow.js';
import { recId } from './voiceid.js';
import { rate, newCard, fmtInterval, DAY } from './fsrs.js';
import { pronounce } from './syllables.js';
import { confetti, sfx, BADGES, checkBadges, lastWeek } from './fun.js';
import { viewPractice } from './practice.js';
import { LANGS, plan, foundation, tip, mainLang, secondLang } from './langs.js';
import { loadDict, loadLibrary, loadText, sentencesOf, tokenize, formsOf, lookup, wordKey, splitKey } from './data.js';

const VERSION = '0.13.0';

/* ---------- tiny DOM helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const svg = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
  pause: '<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/>',
  prev: '<path d="M6 5v14M19 5.5v13L9 12z"/>',
  next: '<path d="M18 5v14M5 5.5v13L15 12z"/>',
  speaker: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor"/><path d="M15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11"/>',
  book: '<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5v13c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>',
  cards: '<rect x="3.5" y="7" width="13" height="13" rx="2"/><path d="M8 4h10.5A2 2 0 0120.5 6v10.5"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.5" cy="6.5" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="17.5" r="1" fill="currentColor"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const icon = name => svg(`<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`);

const logo = () => h('img', { class: 'logo', src: 'icons/icon-192.png', alt: '' });

const POS = { noun: 'noun', verb: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition', pron: 'pronoun', art: 'article', conj: 'conjunction', contr: 'contraction', interj: 'interjection', num: 'number', name: 'name' };

function toast(msg) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, 2200);
}

const say = (text, slow, lang = 'es') => {
  const st = settings();
  speech.speak(text, { rate: slow ? Math.min(st.rate, 0.8) : st.rate, voice: st.voice, lang });
};

/* ---------- review queue ---------- */
function endOfToday() { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); }

// Review cards are words (keyed by the word) and saved sentences (keyed "s:" + the sentence's id)
const cardOf = k => k.startsWith('s:') ? S().sents?.[k.slice(2)] : S().words[k];
function reviewQueue() {
  const words = S().words, end = endOfToday(), todayK = store.todayKey();
  const due = [], fresh = [];
  let introduced = 0;
  const add = (k, w) => {
    if (w.card.first && store.todayKey(new Date(w.card.first)) === todayK) introduced++;
    if (w.card.state === 'new') fresh.push(k);
    else if (w.card.due <= end) due.push(k);
  };
  for (const k in words) { const w = words[k]; if (w.s === 'learning' && w.card) add(k, w); }
  for (const sid in S().sents || {}) { const w = S().sents[sid]; if (w.card) add('s:' + sid, w); }
  due.sort((a, b) => cardOf(a).card.due - cardOf(b).card.due);
  fresh.sort((a, b) => cardOf(a).added - cardOf(b).added);
  const room = Math.max(0, settings().newPerDay - introduced);
  return { due, fresh: fresh.slice(0, room), waiting: Math.max(0, fresh.length - room) };
}

function updateBadge() {
  const { due, fresh } = reviewQueue();
  const n = due.length + fresh.length, b = $('#badge');
  b.textContent = n; b.hidden = !n;
}

function dueLabel(card) {
  if (!card || card.state === 'new') return 'new';
  if (card.due <= endOfToday()) return 'due';
  return 'in ' + fmtInterval(Math.ceil((card.due - Date.now()) / DAY));
}

/* ---------- activity timer (counts toward the daily goal) ---------- */
let lastActive = Date.now(), listening = false, currentRoute = 'home';
// which language you're studying right now: counts your minutes per language and sets the color theme
let activeLang = 'es';
function setLang(l) { activeLang = l || mainLang(); document.body.dataset.lang = activeLang; }
['pointerdown', 'keydown', 'scroll', 'touchmove'].forEach(ev => addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true }));
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  if (!['read', 'review', 'practice'].includes(currentRoute)) return;
  if (!listening && Date.now() - lastActive > 90000) return;
  const goalSec = settings().goal * 60, before = store.today().sec;
  store.addSeconds(5, activeLang);
  if (before < goalSec && store.today().sec >= goalSec) {
    confetti(140); sfx('win');
    toast('🎯 ¡Meta cumplida! Daily goal reached');
    checkBadges(toast);
  }
  const chip = $('#goalchip');
  if (chip) chip.textContent = goalText();
}, 5000);

function goalText() {
  const m = Math.floor(store.today().sec / 60), g = settings().goal;
  return m >= g ? `✓ ${m} min` : `${m}/${g} min`;
}

/* ---------- word popover ---------- */
const pop = $('#popover');
let popAnchor = null, popRender = null;

function showPopover(anchor, render) {
  popAnchor = anchor; popRender = render;
  pop.replaceChildren(render());
  pop.hidden = false;
  placePopover();
}
function rerenderPopover() { if (!pop.hidden && popRender) { pop.replaceChildren(popRender()); placePopover(); } }
function placePopover() {
  const r = popAnchor.getBoundingClientRect();
  const pw = Math.min(window.innerWidth - 16, 360);
  pop.style.width = pw + 'px';
  pop.classList.remove('below');
  const ph = pop.offsetHeight;
  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
  const above = r.top - ph - 14 > 64;
  const top = above ? r.top + scrollY - ph - 12 : r.bottom + scrollY + 12;
  if (!above) pop.classList.add('below');
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  pop.style.setProperty('--ax', Math.max(18, Math.min(pw - 18, r.left + r.width / 2 - left)) + 'px');
  if (!above) {
    const overflow = r.bottom + 12 + ph + 90 - innerHeight; // keep clear of the listen bar
    if (overflow > 0) scrollBy({ top: overflow, behavior: 'smooth' });
  }
}
function closePopover() {
  pop.hidden = true; pop.replaceChildren(); popAnchor = null; popRender = null;
  document.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel'));
}
document.addEventListener('click', e => {
  // composedPath is fixed at dispatch, so buttons that re-render the popover still count as inside
  if (!pop.hidden && !e.composedPath().includes(pop) && !e.target.closest?.('.w')) closePopover();
});
addEventListener('resize', () => { if (!pop.hidden) placePopover(); });

/* ---------- router ---------- */
const view = $('#view');
let cleanup = null;

function route() {
  const [, name = '', arg, arg2] = (location.hash.slice(1) || '/').split('/');
  if (cleanup) { cleanup(); cleanup = null; }
  closePopover();
  document.querySelectorAll('.sheet-back').forEach(x => x.remove());
  speech.stop();
  listening = false;
  currentRoute = name || 'home';
  document.body.dataset.route = currentRoute;
  setLang(mainLang());
  document.querySelectorAll('#tabbar a').forEach(a => a.classList.toggle('active', a.dataset.r === currentRoute));
  view.replaceChildren();
  scrollTo(0, 0);
  const views = { home: viewHome, read: () => viewRead(decodeURIComponent(arg || '')), review: viewReview, practice: () => viewPractice(view, { h, icon, say, toast, goalText, updateBadge, route, setLang, setCleanup: f => { cleanup = f; } }, arg, arg2), words: viewWords, settings: viewSettings };
  Promise.resolve((views[currentRoute] || viewHome)()).catch(err => {
    console.error(err);
    view.append(h('div', { class: 'card error' }, h('h3', {}, 'Something went wrong'), h('p', {}, String(err.message || err)), h('a', { class: 'btn ghost', href: '#/' }, 'Back to library')));
  });
  updateBadge();
}
addEventListener('hashchange', route);

/* ---------- Home / library ---------- */
function ring(pct, big, small) {
  const R = 34, C = 2 * Math.PI * R;
  return h('div', { class: 'ring' },
    svg(`<svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="${R}" class="ring-bg"/><circle cx="40" cy="40" r="${R}" class="ring-fg" ${pct <= 0 ? 'style="display:none"' : ''} stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" transform="rotate(-90 40 40)"/></svg>`),
    h('div', { class: 'ring-label' }, h('b', {}, big), h('small', {}, small)));
}
const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, label));

async function viewHome() {
  const lib = await loadLibrary();
  const t = store.today(), goal = settings().goal;
  const { known, learning } = store.counts();
  const { due, fresh } = reviewQueue();
  const nDue = due.length + fresh.length;
  const streak = store.streak();
  const last = S().lastRead;
  let lastItem = null;
  for (const sec of lib.sections) for (const it of sec.items) if (it.id === last) lastItem = it;

  const week = lastWeek(), maxMin = Math.max(goal, ...week.map(d => d.min));
  const earned = BADGES.filter(b => S().badges?.[b.id]);
  const wotdSlot = h('div');
  view.append(
    h('header', { class: 'home-head' }, logo(), h('div', {}, h('h1', {}, 'LuxVox'), h('p', { class: 'tag' }, 'Read While Listening · 10 minutes a day'))),
    h('section', { class: 'card today-wrap' },
      h('div', { class: 'today' },
        ring(Math.min(1, t.sec / (goal * 60)), Math.floor(t.sec / 60), `of ${goal} min`),
        h('div', { class: 'stats' },
          stat('🔥 ' + streak, 'day streak'),
          stat(known, 'known words'),
          stat(learning, 'learning'))),
      h('div', { class: 'week', 'aria-label': 'Minutes read in the last 7 days' },
        week.map(d => h('div', { class: 'wk' + (d.min >= goal ? ' met' : '') + (d.today ? ' today' : ''), title: `${d.min} min` },
          h('i', { style: `height:${Math.max(4, (d.min / maxMin) * 46)}px` }), h('span', {}, d.label))))),
    h('button', { class: 'badges-btn', onclick: openBadges },
      h('span', {}, `🏅 Badges · ${earned.length}/${BADGES.length}`),
      h('span', { class: 'mini' }, earned.slice(-4).map(b => b.icon).join('') || '—')),
    planCard(lastItem),
    wotdSlot,
    h('div', { class: 'home-actions' },
      lastItem ? h('a', { class: 'btn primary', href: `#/read/${lastItem.id}` }, icon('book'), ' Continue: ', lastItem.title) : null,
      nDue ? h('a', { class: 'btn learn', href: '#/review' }, icon('cards'), ` Review ${nDue} word${nDue > 1 ? 's' : ''}`) : null)
  );

  for (const sec of lib.sections) {
    // a shelf in another language shows once you're learning it (Settings → Languages)
    if (sec.lang && ![mainLang(), secondLang()].includes(sec.lang)) continue;
    const shelf = h('div', { class: 'shelf' });
    view.append(h('h2', { class: 'sec-title' }, sec.flag ? sec.flag + ' ' : '', sec.title), h('p', { class: 'sec-sub' }, sec.subtitle), shelf);
    for (const it of sec.items) {
      const fill = h('i');
      const pctLabel = h('span', { class: 'pct' }, ' ');
      shelf.append(h('a', { class: 'book card', href: `#/read/${it.id}` },
        h('div', { class: 'book-top' }, h('span', { class: `lvl lvl-${it.level}` }, it.level), h('span', { class: 'book-flags' }, it.audio ? h('span', { class: 'audio-flag', title: 'Free recordings' }, '🎧') : null, S().finished[it.id] ? h('span', { class: 'done' }, '✓ Finished') : null)),
        h('div', { class: 'book-title' }, it.title),
        h('div', { class: 'book-en' }, `${it.titleEn} · ${it.by}`),
        h('div', { class: 'book-prog' }, h('div', { class: 'bar' }, fill), pctLabel)));
      loadText(it.id).then(text => {
        const forms = formsOf(text);
        let k = 0;
        for (const f of forms) if (store.wordStatus(wordKey(f, text.lang || 'es')) === 'known') k++;
        const p = Math.round((k / forms.size) * 100);
        fill.style.width = p + '%';
        pctLabel.textContent = `${p}% known · ${forms.size} words`;
      }).catch(() => { pctLabel.textContent = 'Could not load'; });
    }
  }
  view.append(h('p', { class: 'foot' }, 'Tap a word to see what it means. Long-press a sentence to see it in English. 🎧 = free audiobook recordings.'));

  // Word of the day: a word from your library you don't know yet (same word all day)
  const allIds = lib.sections.flatMap(sec => sec.items.map(it => it.id));
  Promise.all([loadDict(), ...allIds.map(id => loadText(id))]).then(([, ...texts]) => {
    const where = new Map();
    for (const text of texts.filter(t => (t.lang || 'es') === 'es')) for (const sent of sentencesOf(text)) for (const tok of tokenize(sent.es)) {
      if (tok.w && !where.has(tok.k)) where.set(tok.k, { sent, text });
    }
    const ok = k => k.length >= 4 && lookup(k)?.pos && lookup(k).pos !== 'name' && store.wordStatus(k) !== 'known';
    // prefer dictionary forms (dormir, casa) over inflected ones (duerme, casas)
    let pool = [...where.keys()].filter(k => ok(k) && lookup(k).lemma.toLowerCase() === k).sort();
    if (!pool.length) pool = [...where.keys()].filter(ok).sort();
    if (!pool.length) return;
    let hsh = 0; for (const ch of store.todayKey()) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0;
    const k = pool[hsh % pool.length], e = lookup(k), { sent, text } = where.get(k);
    const card = h('section', { class: 'card wotd' },
      h('div', { class: 'wotd-label' }, '✨ Palabra del día · Word of the day'),
      h('div', { class: 'wotd-row' },
        h('button', { class: 'icon-btn spk', 'aria-label': 'Play word', onclick: () => { say(k, true); } }, icon('speaker')),
        h('div', {}, h('div', { class: 'wotd-word' }, k), h('div', { class: 'wotd-pron' }, pronounce(k)))),
      h('div', { class: 'wotd-en' }, e.en, h('span', { class: 'muted', style: 'font-weight:400;font-size:14px' }, ` · ${e.lemma}`)),
      h('p', { class: 'wotd-sent' }, highlightIn(sent.es, k), ' ', h('button', { class: 'icon-btn tiny', 'aria-label': 'Play sentence', onclick: () => say(sent.es) }, icon('speaker'))),
      h('p', { class: 'muted', style: 'font-size:13px;margin:4px 0 0' }, `— ${text.title}`),
      store.wordStatus(k) === 'learning'
        ? h('p', { class: 'wc-status' }, '✓ Already in your review deck')
        : h('div', { class: 'wc-actions' },
            h('button', { class: 'btn know', onclick: () => { store.setKnown(k); sfx('know'); checkBadges(toast); route(); } }, 'I know it'),
            h('button', { class: 'btn learn', onclick: () => { store.setLearning(k, newCard(), { es: sent.es, en: sent.en, text: text.id, form: k }); sfx('learn'); toast('Added to your review deck'); checkBadges(toast); updateBadge(); route(); } }, 'Learn')));
    wotdSlot.replaceWith(card);
  }).catch(() => {});
}

function planCard(lastItem) {
  const rows = plan();
  const f = foundation();
  const card = h('section', { class: 'card plan' },
    h('div', { class: 'wotd-label' }, rows.length > 1 ? '🗓️ Today\'s plan · main first, then second' : '🗓️ Today\'s plan'));
  rows.forEach((r, n) => {
    const min = Math.floor(r.sec / 60), done = r.sec >= r.target * 60;
    const L = LANGS[r.lang];
    const go = n === 0
      ? h('a', { class: 'chip', href: lastItem ? `#/read/${lastItem.id}` : '#/practice' }, lastItem ? 'Read' : 'Practice')
      : h('a', { class: 'chip', href: '#/practice' }, 'Practice');
    card.append(h('div', { class: 'plan-row' + (done ? ' done' : ''), 'data-lang': r.lang },
      h('span', { class: 'plan-flag' }, L.flag),
      h('div', { class: 'plan-main' },
        h('div', { class: 'plan-name' }, h('b', {}, L.native), h('span', {}, ` · ${r.role.toLowerCase()} · ${r.target} min`)),
        h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, (r.sec / (r.target * 60)) * 100)}%` }))),
      done ? h('span', { class: 'plan-done' }, '✓') : h('span', { class: 'plan-min' }, `${min}/${r.target}`),
      go));
  });
  if (rows.length === 1 && !f.done) {
    card.append(h('div', { class: 'found' },
      h('div', { class: 'plan-name' }, h('b', {}, `${LANGS[mainLang()].native} foundation`), h('span', {}, ` · ${f.known}/${f.need} words`)),
      h('div', { class: 'bar' }, h('i', { style: `width:${f.pct * 100}%` }))));
  }
  card.append(h('p', { class: 'hint', style: 'margin:10px 0 0' }, tip(rows)));
  return card;
}

function openBadges() {
  const got = S().badges || {};
  const close = () => back.remove();
  const back = h('div', { class: 'sheet-back', onclick: e => { if (e.target === back) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Badges' },
      h('h3', {}, `🏅 Badges · ${BADGES.filter(b => got[b.id]).length}/${BADGES.length}`, h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, icon('x'))),
      h('div', { class: 'badge-grid' }, BADGES.map(b => h('div', { class: 'badge' + (got[b.id] ? '' : ' locked') },
        h('div', { class: 'bi' }, b.icon), h('b', {}, b.name), h('small', {}, b.desc))))));
  document.body.append(back);
}

/* ---------- Reader ---------- */
async function viewRead(id) {
  const text = await loadText(id);
  await loadDict(text.lang || 'es');
  setLang(text.lang || 'es');
  const st = settings();
  S().lastRead = id; save();

  const sents = sentencesOf(text);
  const lang = text.lang || 'es';
  const SK = k => wordKey(k, lang);           // how this language's words are kept in your word list
  const wordEls = new Map();  // key -> [span]
  const units = [];           // per sentence: { el, en, s, words: [{ el, o }] }
  let enMode = st.en;

  const cls = k => {
    const s = store.wordStatus(SK(k));
    return 'w' + (s === 'learning' ? ' w-learn' : s === 'known' ? ' w-known' : settings().highlightNew ? ' w-new' : '');
  };
  const refreshWord = k => (wordEls.get(k) || []).forEach(el => {
    const keep = ['sel', 'speaking'].filter(c => el.classList.contains(c));
    el.className = cls(k); keep.forEach(c => el.classList.add(c));
  });

  function buildSentence(s, i) {
    const el = h('span', { class: 'sent', 'data-i': i });
    const words = [];
    for (const tok of tokenize(s.es)) {
      if (!tok.w) { el.append(tok.text); continue; }
      const w = h('span', { class: cls(tok.k), 'data-k': tok.k, 'data-i': i }, tok.text);
      words.push({ el: w, o: tok.start });
      el.append(w);
      if (!wordEls.has(tok.k)) wordEls.set(tok.k, []);
      wordEls.get(tok.k).push(w);
    }
    const en = h('span', { class: 'en' }, s.en);
    units[i] = { el, en, s, words };
    return [el, en];
  }

  const enLabel = () => ({ off: 'EN off', tap: 'EN tap', on: 'EN on' })[enMode];
  const enBtn = h('button', { class: 'chip', onclick: cycleEn, title: 'English translation: off, tap a sentence, or always on' }, enLabel());
  const article = h('article', { class: `reader en-${enMode}${text.kind === 'bible' ? ' bible' : ''}`, style: `font-size:${st.fontSize}px` });

  function cycleEn() {
    enMode = { off: 'tap', tap: 'on', on: 'off' }[enMode];
    st.en = enMode; save();
    article.classList.remove('en-off', 'en-tap', 'en-on');
    article.classList.add('en-' + enMode);
    article.querySelectorAll('.en.show').forEach(e => e.classList.remove('show'));
    enBtn.textContent = enLabel();
    toast({ off: 'English hidden (long-press still works)', tap: 'Long-press a sentence to see its English', on: 'English shown under each line' }[enMode]);
  }

  const offlineRow = h('div', { class: 'offline-row', hidden: true });
  article.append(h('header', { class: 'text-head' },
    h('span', { class: `lvl lvl-${text.level}` }, text.level),
    h('h1', {}, text.title),
    h('p', { class: 'text-en' }, text.titleEn),
    h('p', { class: 'text-src' }, text.source),
    offlineRow));
  // Save this text's recordings on the phone, for listening with no signal
  function renderOffline(n) {
    offlineRow.hidden = false;
    const all = () => units.map(u => u.s.es);
    if (S().offline?.[id]) {
      offlineRow.replaceChildren(h('span', {}, '✓ Audio saved for offline'),
        h('button', { class: 'linkish', onclick: async () => { await offline.removeTexts(lang, all()); delete S().offline[id]; save(); toast('Offline audio removed'); renderOffline(n); } }, 'Remove'));
      return;
    }
    offlineRow.replaceChildren(h('button', { class: 'chip', onclick: async ev => {
      const b = ev.currentTarget; b.disabled = true; b.textContent = 'Saving…';
      try {
        const r = await offline.saveTexts(lang, all(), f => { b.textContent = `Saving… ${Math.round(f * 100)}%`; });
        if (!r.saved) { toast('Couldn’t save the audio. Check your connection.'); b.disabled = false; b.textContent = '⬇︎ Save audio for offline'; return; }
        S().offline = S().offline || {}; S().offline[id] = Date.now(); save();
        toast(`Saved ${r.saved} recordings for offline${r.bytes ? ' (' + offline.fmtMB(r.bytes) + ')' : ''}`);
      } catch (e) { toast(e.message); }
      renderOffline(n);
    } }, '⬇︎ Save audio for offline'));
  }

  /* free recordings (LibriVox etc.), streamed from archive.org */
  const audios = [];
  if (text.recordings?.items?.length) {
    const rec = text.recordings;
    const box = h('details', { class: 'recs card' },
      h('summary', {}, h('span', {}, '🎧 Free audiobook recordings'), h('small', {}, `${rec.items.length} track${rec.items.length > 1 ? 's' : ''}`)),
      rec.note ? h('p', { class: 'hint' }, rec.note) : null);
    for (const r of rec.items) {
      const a = h('audio', { controls: true, preload: 'none', src: r.url });
      a.addEventListener('play', () => {
        if (player.playing) player.pause();
        audios.forEach(o => { if (o !== a) o.pause(); });
      });
      audios.push(a);
      box.append(h('div', { class: 'rec' },
        h('div', { class: 'rec-head' },
          h('span', { class: `rec-lang ${r.lang}` }, r.lang.toUpperCase()),
          h('b', {}, r.label)),
        a,
        h('div', { class: 'rec-meta' }, r.by ? `Read by ${r.by} · ` : '', h('a', { href: r.page || r.url, target: '_blank', rel: 'noopener' }, 'LibriVox page ↗'))));
    }
    box.append(h('p', { class: 'hint' }, 'LibriVox recordings are in the public domain.'));
    article.append(box);
  }

  let i = 0;
  if (text.verses) {
    for (const v of text.verses) article.append(h('p', { class: 'verse' }, h('sup', { class: 'vn' }, v.n), ' ', buildSentence(v, i++)));
  } else {
    for (const para of text.paragraphs) {
      const p = h('p', { class: 'para' });
      para.forEach((s, j) => { p.append(...buildSentence(s, i++)); if (j < para.length - 1) p.append(' '); });
      article.append(p);
    }
  }

  /* finish block */
  const finish = h('section', { class: 'finish card' });
  function renderFinish() {
    const fresh = [...formsOf(text)].filter(k => store.wordStatus(SK(k)) === 'new');
    finish.replaceChildren(
      h('h3', {}, '¡Terminado!'),
      h('p', {}, fresh.length
        ? `${fresh.length} word${fresh.length > 1 ? 's are' : ' is'} still unmarked. If you understood them, mark them as known.`
        : 'Every word here is known or in your review deck.'),
      fresh.length
        ? h('button', { class: 'btn primary block', onclick: () => {
            // re-check now: words may have been marked since this button was drawn
            const now = [...formsOf(text)].filter(k => store.wordStatus(SK(k)) === 'new');
            now.forEach(k => { store.setKnown(SK(k)); refreshWord(k); });
            S().finished[id] = Date.now(); save();
            toast(`${now.length} words marked as known`);
            delete S().place[id]; save();
            confetti(); sfx('win'); checkBadges(toast);
            renderFinish();
          } }, icon('check'), ` Finish · mark ${fresh.length} as known`)
        : h('button', { class: 'btn primary block', onclick: () => { S().finished[id] = Date.now(); delete S().place[id]; save(); confetti(); sfx('win'); checkBadges(toast); setTimeout(() => { location.hash = '#/'; }, 900); } }, icon('check'), ' Finish'),
      h('a', { class: 'btn ghost block', href: '#/' }, 'Back to library'));
  }
  renderFinish();

  /* comprehension quiz (stories) */
  if (text.quiz?.length) {
    const n = text.quiz.length;
    let answered = 0, correct = 0;
    const scoreEl = h('div', { class: 'sq-score', hidden: true });
    const qbox = h('section', { class: 'squiz card' },
      h('h3', {}, '🧩 ¿Entendiste?'),
      h('p', { class: 'hint', style: 'margin:2px 0 0' }, 'Quick quiz: did you understand the story?'));
    text.quiz.forEach((q, qi) => {
      let done = false;
      const btns = q.options.map((o, oi) => h('button', { class: 'opt', onclick: () => pick(oi) }, o));
      function pick(oi) {
        if (done) return;
        done = true;
        const ok = oi === q.answer;
        btns[q.answer].classList.add('right');
        if (!ok) btns[oi].classList.add('wrong');
        sfx(ok ? 'good' : 'again');
        answered++; if (ok) correct++;
        if (answered === n) {
          const sc = correct / n;
          S().quizzes[id] = Math.max(S().quizzes[id] || 0, sc); save();
          scoreEl.hidden = false;
          scoreEl.textContent = sc === 1 ? `¡Perfecto! ${correct}/${n} 🎉` : `${correct}/${n} correct. Read it again and try once more!`;
          if (sc === 1) { confetti(); sfx('win'); }
          checkBadges(toast);
        }
      }
      qbox.append(h('div', { class: 'sq' },
        h('div', { class: 'sq-q' }, `${qi + 1}. ${q.q}`),
        h('div', { class: 'sq-en' }, q.qEn),
        h('div', { class: 'opts' }, btns)));
    });
    qbox.append(scoreEl);
    article.append(qbox);
  }
  article.append(finish);

  /* listening */
  const playBtn = h('button', { class: 'play-btn', 'aria-label': 'Listen', onclick: () => (player.playing ? player.pause() : player.play()) }, icon('play'), h('span', {}, 'Listen'));
  const speedBtn = h('button', { class: 'chip', onclick: cycleSpeed }, st.rate.toFixed(2).replace(/0$/, '') + '×');
  const recChip = h('span', { class: 'rec-chip', hidden: true, title: 'This text has recorded voice from TTS Studio' }, '🎙️');
  let shadow = null;
  const shadowBtn = h('button', { class: 'chip', title: 'Shadowing: hear each sentence and say it back', onclick: () => {
    if (player.playing) player.pause();
    closePopover();
    listenBar.hidden = true;
    shadow = openShadow(units, lang, player.i, {
      h, icon, toast,
      onIndex: n => { player.i = n; markSentence(n, true); },
      onSave: n => saveSentence(units[n].s, id, lang),
      isSaved: n => sentenceSaved(units[n].s.es),
      onClose: () => { shadow = null; listenBar.hidden = false; markSentence(-1); }
    });
  } }, '🗣️');
  const listenBar = h('div', { class: 'listenbar' },
    h('button', { class: 'icon-btn', 'aria-label': 'Previous sentence', onclick: () => player.step(-1) }, icon('prev')),
    playBtn,
    h('button', { class: 'icon-btn', 'aria-label': 'Next sentence', onclick: () => player.step(1) }, icon('next')),
    speedBtn, shadowBtn, recChip);
  // recordings made in TTS Studio, if the site has them for this text's sentences. When (nearly) every sentence
  // has one, they are joined into one track: the audiobook, which keeps playing with the screen locked.
  let book = null, gone = false;
  speech.probe(lang, units.map(u => u.s.es)).then(async found => {
    if (!found || gone) return;
    recChip.hidden = false;
    const n = units.filter(u => speech.hasRecording(lang, u.s.es)).length;
    recChip.title = n === units.length ? 'Recorded voice' : `Recorded voice for ${n} of ${units.length} sentences`;
    renderOffline(n);
    const b = await buildBook(lang, units.map(u => u.s.es)).catch(() => null);
    if (!b || gone) { if (b) URL.revokeObjectURL(b.url); return; }
    book = setupBook(b);
    recChip.textContent = '🎧';
    recChip.classList.add('book');
    recChip.title = 'Audiobook: keeps playing with the screen locked, with controls on the lock screen';
  });

  function setupBook(b) {
    const a = new Audio();
    a.preload = 'auto'; a.src = b.url;
    try { a.preservesPitch = true; a.webkitPreservesPitch = true; } catch { /* older Safari */ }
    const kOf = new Map(b.index.map((u, k) => [u, k]));
    let cur = -1, lastPos = 0;
    const partAt = t => { let k = 0; while (k + 1 < b.starts.length && b.starts[k + 1] <= t + 0.05) k++; return k; };
    a.ontimeupdate = () => {
      if (!player.playing) return;
      const t = a.currentTime, k = partAt(t), u = b.index[k];
      if (u !== cur) { cur = u; player.i = u; markSentence(u); S().place[id] = u; save(); }
      // the word being said: the sentence's length shared out by letters, as for single clips
      const unit = units[u], d = b.durs[k];
      if (unit && d) {
        const lens = unit.words.map(w => w.el.textContent.length + 1), total = lens.reduce((x, y) => x + y, 0) || 1;
        const lead = Math.min(0.25, d * 0.05), span = d * 0.92 - lead, at = Math.max(0, t - b.starts[k] - lead) / span * total;
        let acc = 0, j = 0; while (j < lens.length - 1 && acc + lens[j] <= at) acc += lens[j++];
        setSpeaking(t - b.starts[k] > d ? null : unit.words[j]?.el);
      }
      if ('mediaSession' in navigator && navigator.mediaSession.setPositionState && Math.abs(t - lastPos) > 1 && isFinite(a.duration)) {
        lastPos = t;
        try { navigator.mediaSession.setPositionState({ duration: a.duration, playbackRate: a.playbackRate, position: Math.min(t, a.duration) }); } catch { /* ignore */ }
      }
    };
    a.onended = () => { player.pause(); player.i = 0; setTimeout(() => markSentence(-1), 600); };
    a.onpause = () => { if (player.playing && !a.ended) player.pause(true); };     // paused from the lock screen
    a.onplay = () => { if (!player.playing) player.play(player.i, true); };
    return {
      a, b,
      seek(u) {
        let k = kOf.get(u);
        if (k == null) { k = b.index.findIndex(x => x >= u); if (k < 0) k = b.index.length - 1; }
        cur = -1;
        const go = () => { a.currentTime = b.starts[k] + 0.001; };
        if (a.readyState >= 1) go(); else a.addEventListener('loadedmetadata', go, { once: true });
      },
      free() { a.pause(); a.removeAttribute('src'); URL.revokeObjectURL(b.url); }
    };
  }
  function mediaSession(on) {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession, set = (k, f) => { try { ms.setActionHandler(k, f); } catch { /* not supported */ } };
    if (!on) { ['play', 'pause', 'previoustrack', 'nexttrack', 'seekto'].forEach(k => set(k, null)); return; }
    try { ms.metadata = new MediaMetadata({ title: text.title, artist: 'LuxVox', album: text.titleEn || '', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] }); } catch { /* ignore */ }
    set('play', () => player.play());
    set('pause', () => player.pause());
    set('previoustrack', () => player.step(-1));
    set('nexttrack', () => player.step(1));
    set('seekto', d => { if (book && d.seekTime != null) book.a.currentTime = d.seekTime; });
  }

  function cycleSpeed() {
    const steps = [0.6, 0.75, 0.85, 1, 1.15];
    const idx = steps.findIndex(x => Math.abs(x - st.rate) < 0.01);
    st.rate = steps[(idx + 1) % steps.length]; save();
    speedBtn.textContent = st.rate.toFixed(2).replace(/0$/, '') + '×';
    if (player.playing) player.speak();
  }

  let speakingEl = null;
  const setSpeaking = el => { speakingEl?.classList.remove('speaking'); speakingEl = el || null; el?.classList.add('speaking'); };
  let playingSent = null;
  function markSentence(n, nearTop = false) {
    playingSent?.classList.remove('playing');
    playingSent = units[n]?.el || null;
    playingSent?.classList.add('playing');
    if (playingSent && nearTop) {
      // keep it in the top part of the screen, above the shadowing panel
      const r = playingSent.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight * 0.45) scrollBy({ top: r.top - innerHeight * 0.18, behavior: 'smooth' });
    } else if (playingSent) {
      const r = playingSent.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight - 110) playingSent.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  const player = {
    i: 0, playing: false, run: 0, audio: null,
    play(from = this.i, already = false) {
      if (!book && !speech.supported() && !units[from]?.s.audio) { toast('This browser has no speech voices'); return; }
      this.i = Math.max(0, Math.min(units.length - 1, from));
      this.playing = true; listening = true;
      playBtn.replaceChildren(icon('pause'), h('span', {}, 'Pause'));
      closePopover();
      if (book) {
        speech.stop(); mediaSession(true);
        book.a.playbackRate = Math.min(1.3, Math.max(0.7, settings().rate + 0.15));
        if (!already) { book.seek(this.i); book.a.play().catch(() => this.pause()); }
        if (!S().bookTip) { S().bookTip = 1; save(); toast('🎧 Audiobook: it keeps playing with the screen locked'); }
        return;
      }
      this.speak();
    },
    speak() {
      if (book) { book.a.playbackRate = Math.min(1.3, Math.max(0.7, settings().rate + 0.15)); book.seek(this.i); if (book.a.paused) book.a.play().catch(() => this.pause()); return; }
      const run = ++this.run;
      const u = units[this.i];
      markSentence(this.i); setSpeaking(null);
      const next = () => {
        if (run !== this.run || !this.playing) return;
        if (this.i >= units.length - 1) { this.pause(); this.i = 0; setTimeout(() => markSentence(-1), 600); return; }
        this.i++;
        setTimeout(() => { if (run === this.run && this.playing) this.speak(); }, 220);
      };
      if (u.s.audio) {
        // Pre-recorded audio (e.g. from TTS Studio). Optional u.s.times = word start times in seconds.
        speech.stop();
        const a = this.audio || (this.audio = new Audio());
        a.src = u.s.audio;
        // Speed chip 0.85× (the default) = the recording's normal speed.
        a.playbackRate = Math.min(1.3, Math.max(0.7, settings().rate + 0.15));
        a.preservesPitch = true;
        let times = u.s.times || null;
        a.onloadedmetadata = () => {
          // No exact timings? Estimate them: share the clip's length across the words
          // by letter count, leaving a little silence at the start and end.
          if (times || !isFinite(a.duration)) return;
          const lens = u.words.map(w => w.el.textContent.length + 1);
          const total = lens.reduce((x, y) => x + y, 0);
          const lead = Math.min(0.25, a.duration * 0.05), span = a.duration * 0.92 - lead;
          let acc = 0;
          times = lens.map(n => { const t = lead + (acc / total) * span; acc += n; return t; });
        };
        a.ontimeupdate = () => {
          if (run !== this.run || !times) return;
          let j = 0;
          while (j + 1 < times.length && times[j + 1] <= a.currentTime) j++;
          setSpeaking(u.words[j]?.el);
        };
        a.onended = next;
        a.play().catch(() => this.pause());
      } else {
        speech.speak(u.s.es, {
          rate: settings().rate, voice: settings().voice, lang: text.lang || 'es',
          onboundary: ci => {
            if (run !== this.run) return;
            let best = null;
            for (const w of u.words) if (w.o <= ci) best = w.el;
            setSpeaking(best);
          },
          onend: next
        });
      }
    },
    pause(already = false) {
      this.playing = false; listening = false; this.run++;
      speech.stop(); this.audio?.pause();
      if (book && !already) book.a.pause();
      setSpeaking(null);
      playBtn.replaceChildren(icon('play'), h('span', {}, 'Listen'));
    },
    step(d) {
      this.i = Math.max(0, Math.min(units.length - 1, this.i + d));
      if (this.playing) this.speak(); else markSentence(this.i);
    }
  };

  /* tapping */
  function openWord(wEl) {
    if (player.playing) player.pause();
    document.querySelectorAll('.w.sel').forEach(x => x.classList.remove('sel'));
    wEl.classList.add('sel');
    const k = wEl.dataset.k, si = +wEl.dataset.i, surface = wEl.textContent;
    player.i = si;
    if (settings().speakOnTap) say(surface, true, lang);
    showPopover(wEl, () => wordCard(k, surface, units[si].s, si));
  }

  function wordCard(k, surface, s, si) {
    const e = lookup(k, text, s);
    const status = store.wordStatus(SK(k));
    const custom = S().custom[SK(k)];
    const done = msg => {
      const st2 = store.wordStatus(SK(k));
      sfx(st2 === 'known' ? 'know' : st2 === 'learning' ? 'learn' : 'pop');
      refreshWord(k); renderFinish(); closePopover(); updateBadge(); if (msg) toast(msg);
      checkBadges(toast);
    };

    let meaning;
    if (e) meaning = h('div', { class: 'wc-en' }, e.en);
    else if (custom) meaning = h('div', { class: 'wc-en' }, custom, ' ', h('button', { class: 'linkish', onclick: () => { delete S().custom[SK(k)]; save(); rerenderPopover(); } }, 'edit'));
    else {
      const input = h('input', { class: 'wc-input', placeholder: 'Type your own meaning…', autocapitalize: 'off' });
      meaning = h('div', { class: 'wc-missing' },
        h('p', {}, 'No glossary entry yet.'),
        h('div', { class: 'wc-links' },
          ...(lang === 'es' ? [
            h('a', { href: `https://www.spanishdict.com/translate/${encodeURIComponent(k)}`, target: '_blank', rel: 'noopener' }, 'SpanishDict ↗'),
            h('a', { href: `https://www.wordreference.com/es/en/translation.asp?spen=${encodeURIComponent(k)}`, target: '_blank', rel: 'noopener' }, 'WordReference ↗')] : [
            h('a', { href: `https://www.wordreference.com/${lang}en/${encodeURIComponent(k.replace(/'$/, ''))}`, target: '_blank', rel: 'noopener' }, 'WordReference ↗'),
            h('a', { href: `https://en.wiktionary.org/wiki/${encodeURIComponent(k.replace(/'$/, ''))}`, target: '_blank', rel: 'noopener' }, 'Wiktionary ↗')])),
        h('form', { class: 'wc-form', onsubmit: ev => { ev.preventDefault(); if (input.value.trim()) { S().custom[SK(k)] = input.value.trim(); save(); rerenderPopover(); } } },
          input, h('button', { class: 'btn small' }, 'Save')));
    }

    const showSentence = h('div', { class: 'wc-links2' },
      enMode === 'on' ? null : h('button', { class: 'linkish', onclick: ev => {
        ev.currentTarget.replaceWith(h('div', { class: 'wc-sent' }, s.en));
        placePopover();
      } }, 'Translate sentence'),
      sentenceSaved(s.es) ? h('span', { class: 'muted', style: 'font-size:14px' }, '✓ Sentence saved')
        : h('button', { class: 'linkish', onclick: ev => { if (saveSentence(s, id, lang)) ev.currentTarget.replaceWith(h('span', { class: 'muted', style: 'font-size:14px' }, '✓ Sentence saved')); } }, '＋ Save sentence'));

    let actions;
    if (status === 'new') {
      actions = h('div', { class: 'wc-actions' },
        h('button', { class: 'btn know', onclick: () => { store.setKnown(SK(k)); done(); } }, 'I know it'),
        h('button', { class: 'btn learn', onclick: () => { store.setLearning(SK(k), newCard(), { es: s.es, en: s.en, text: id, form: surface, g: s.gloss?.[k] || text.gloss?.[k] }); done('Added to your review deck'); } }, 'Learn'));
    } else if (status === 'learning') {
      const card = S().words[SK(k)].card;
      actions = h('div', {},
        h('p', { class: 'wc-status' }, 'In your review deck · ', dueLabel(card)),
        h('div', { class: 'wc-actions' },
          h('button', { class: 'btn know', onclick: () => { store.setKnown(SK(k)); done('Moved to known words'); } }, 'Known now'),
          h('button', { class: 'btn ghost', onclick: () => { store.setNew(SK(k)); done('Removed from review'); } }, 'Remove')));
    } else {
      actions = h('div', {},
        h('p', { class: 'wc-status' }, '✓ Known word'),
        h('div', { class: 'wc-actions' },
          h('button', { class: 'btn ghost', onclick: () => { store.setNew(SK(k)); done(); } }, 'Mark as new'),
          h('button', { class: 'btn learn', onclick: () => { store.setLearning(SK(k), newCard(), { es: s.es, en: s.en, text: id, form: surface, g: s.gloss?.[k] || text.gloss?.[k] }); done('Added to your review deck'); } }, 'Learn')));
    }

    return h('div', { class: 'wcard' },
      h('div', { class: 'wc-head' },
        h('button', { class: 'icon-btn spk', 'aria-label': 'Play word', onclick: () => say(surface, true, lang) }, icon('speaker')),
        h('div', { class: 'wc-word' }, surface)),
      lang === 'es' ? h('div', { class: 'wc-pron' }, pronounce(surface)) : null,
      meaning,
      e ? h('div', { class: 'wc-meta' }, h('b', {}, e.lemma), ' · ', POS[e.pos] || e.pos) : null,
      e?.note ? h('div', { class: 'wc-note' }, e.note) : null,
      showSentence,
      actions);
  }

  /* long-press any sentence (on a word or between words) to show/hide its English */
  let press = null, suppressClick = false;
  const cancelPress = () => { if (press) { clearTimeout(press.t); press.el.classList.remove('pressing'); press = null; } };
  article.addEventListener('pointerdown', e => {
    suppressClick = false;
    const s = e.target.closest('.sent');
    if (!s) return;
    cancelPress();
    s.classList.add('pressing');
    press = { el: s, x: e.clientX, y: e.clientY, t: setTimeout(() => {
      const n = +s.dataset.i;
      cancelPress();
      suppressClick = true;
      closePopover();
      const shown = units[n].en.classList.toggle('show');
      if (enMode === 'on') toast('English is already on for every line');
      else if (shown) units[n].en.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    }, 450) };
  });
  article.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress(); });
  ['pointerup', 'pointercancel'].forEach(ev => article.addEventListener(ev, cancelPress));
  article.addEventListener('contextmenu', e => { if (e.target.closest('.sent')) e.preventDefault(); });

  article.addEventListener('click', e => {
    if (suppressClick) { suppressClick = false; e.stopPropagation(); return; }
    const w = e.target.closest('.w');
    if (w) { e.stopPropagation(); openWord(w); return; }
    const en = e.target.closest('.en');
    if (en && enMode === 'tap') { en.classList.remove('show'); return; }
    const s = e.target.closest('.sent');
    if (!s) return;
    const n = +s.dataset.i;
    if (player.playing) { player.i = n; player.speak(); return; }
    if (enMode === 'tap') units[n].en.classList.toggle('show');
  });

  view.append(
    h('div', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Back' }, icon('back')),
      h('div', { class: 'top-title' }, text.title),
      h('span', { class: 'goalchip', id: 'goalchip' }, goalText()),
      enBtn),
    article,
    listenBar);

  // remember where you were reading
  const saved = S().place?.[id];
  if (saved > 0 && units[saved]) {
    requestAnimationFrame(() => {
      units[saved].el.scrollIntoView({ block: 'center' });
      units[saved].el.classList.add('pressing');
      setTimeout(() => units[saved].el.classList.remove('pressing'), 1200);
    });
    player.i = saved;
    toast('📍 Picked up where you left off');
  }
  let placeTimer = null;
  const onScroll = () => {
    clearTimeout(placeTimer);
    placeTimer = setTimeout(() => {
      const n = units.findIndex(u => u.el.getBoundingClientRect().bottom > 90);
      if (n >= 0) { S().place[id] = n; save(); }
    }, 400);
  };
  addEventListener('scroll', onScroll, { passive: true });

  cleanup = () => { gone = true; shadow?.close(); player.pause(); book?.free(); mediaSession(false); audios.forEach(a => a.pause()); removeEventListener('scroll', onScroll); clearTimeout(placeTimer); };
}

/* ---------- Saved sentences ---------- */
function saveSentence(s, textId, lang = 'es') {
  const sid = recId(s.es).slice(3);
  S().sents = S().sents || {};
  if (S().sents[sid]) { toast('Already in your review deck'); return false; }
  S().sents[sid] = { es: s.es, en: s.en || '', lang, text: textId, card: newCard(), added: Date.now() };
  save(); updateBadge(); sfx('learn');
  toast('Sentence saved to your review deck');
  return true;
}
const sentenceSaved = es => !!S().sents?.[recId(es).slice(3)];

/* ---------- Review ---------- */
function highlightIn(sentence, k) {
  return tokenize(sentence).map(t => (t.w && t.k === k ? h('mark', {}, t.text) : t.text));
}

function viewReview() {
  const words = S().words;
  const { due, fresh, waiting } = reviewQueue();
  const queue = [...due];
  // mix new words in after every few reviews
  fresh.forEach((k, n) => queue.splice(Math.min(queue.length, (n + 1) * 4 - 1), 0, k));
  let done = 0, combo = 0, bestCombo = 0, firstTry = 0, answered = 0;
  const missed = new Set();
  const wrap = h('div', { class: 'review' });
  view.append(h('header', { class: 'page-head' }, h('h1', {}, 'Review'), h('span', { class: 'goalchip', id: 'goalchip' }, goalText())), wrap);

  if (!queue.length) {
    const learning = Object.values(words).filter(w => w.s === 'learning' && w.card);
    const nextDue = learning.filter(w => w.card.state !== 'new').map(w => w.card.due).sort((a, b) => a - b)[0];
    wrap.append(h('div', { class: 'card empty' },
      h('div', { class: 'big-emoji' }, learning.length ? '✨' : '📖'),
      h('h3', {}, learning.length ? 'All caught up' : 'No words yet'),
      h('p', {}, learning.length
        ? (waiting ? `You've hit today's limit for new words. ${waiting} more will come tomorrow.` : nextDue ? `Next review ${dueLabel({ state: 'review', due: nextDue })}.` : '')
        : 'While reading, tap a word and choose Learn. It will show up here for review.'),
      h('a', { class: 'btn primary', href: '#/' }, 'Go read')));
    return;
  }

  show();
  function show() {
    wrap.replaceChildren();
    if (!queue.length) {
      const acc = answered ? Math.round((firstTry / answered) * 100) : 100;
      const stars = acc >= 90 ? '⭐⭐⭐' : acc >= 70 ? '⭐⭐' : '⭐';
      wrap.append(h('div', { class: 'card empty' },
        h('div', { class: 'big-emoji' }, stars),
        h('h3', {}, acc >= 90 ? '¡Excelente!' : acc >= 70 ? '¡Muy bien!' : '¡Buen trabajo!'),
        h('div', { class: 'summary-stats' },
          h('div', {}, h('b', {}, done), h('span', {}, 'reviewed')),
          h('div', {}, h('b', {}, acc + '%'), h('span', {}, 'first try')),
          h('div', {}, h('b', {}, '🔥' + bestCombo), h('span', {}, 'best combo'))),
        h('a', { class: 'btn primary', href: '#/' }, 'Back to reading')));
      if (done) { confetti(acc >= 90 ? 160 : 90); sfx('win'); }
      checkBadges(toast);
      updateBadge();
      return;
    }
    const k = queue[0];
    if (k.startsWith('s:')) return showSentence(k);
    if (splitKey(k).lang !== 'es' && !show.loaded) { show.loaded = true; loadDict(splitKey(k).lang).then(show); return; }
    const w = words[k];
    if (!w || w.s !== 'learning' || !w.card) { queue.shift(); return show(); }
    const ctx = w.ctx || {};
    const { lang: wl, k: plain } = splitKey(k);
    const e = ctx.g ? { lemma: ctx.g[0], en: ctx.g[1], pos: ctx.g[2], note: ctx.g[3] || '' } : lookup(k);
    const meaning = e?.en || S().custom[k] || '(no meaning saved)';
    const shown = e?.pos === 'name' ? (ctx.form || plain) : plain;
    const left = queue.length;

    const ans = h('div', { class: 'rv-ans', hidden: true },
      h('div', { class: 'rv-en' }, meaning),
      e ? h('div', { class: 'wc-meta' }, h('b', {}, e.lemma), ' · ', POS[e.pos] || e.pos) : null,
      e?.note ? h('div', { class: 'wc-note' }, e.note) : null,
      ctx.en ? h('p', { class: 'rv-ctx-en' }, ctx.en) : null);
    const showBtn = h('button', { class: 'btn primary block', onclick: reveal }, 'Show answer');
    const grades = h('div', { class: 'grades', hidden: true },
      [1, 2, 3, 4].map(g => h('button', { class: `grade g${g}`, onclick: () => answer(g) },
        h('b', {}, ['Again', 'Hard', 'Good', 'Easy'][g - 1]),
        h('small', {}, fmtInterval(rate(w.card, g).ivl)))));

    wrap.append(
      h('div', { class: 'rv-prog' }, h('div', { class: 'bar' }, h('i', { style: `width:${(done / (done + left)) * 100}%` })), h('span', {}, `${left} left`)),
      h('div', { class: 'rv-card card', onclick: () => { if (ans.hidden) reveal(); } },
        w.card.state === 'new' ? h('span', { class: 'pill' }, (wl !== 'es' ? (LANGS[wl]?.flag || '') + ' ' : '') + 'New word') : null,
        h('div', { class: 'rv-word-row' },
          h('button', { class: 'icon-btn spk', 'aria-label': 'Play word', onclick: ev => { ev.stopPropagation(); say(shown, true, wl); } }, icon('speaker')),
          h('div', { class: 'rv-word' }, shown)),
        wl === 'es' ? h('div', { class: 'rv-pron' }, pronounce(shown)) : null,
        ctx.es ? h('p', { class: 'rv-ctx' }, highlightIn(ctx.es, plain), ' ', h('button', { class: 'icon-btn tiny', 'aria-label': 'Play sentence', onclick: ev => { ev.stopPropagation(); say(ctx.es, false, wl); } }, icon('speaker'))) : null,
        ans),
      showBtn, grades,
      h('div', { class: 'combo', id: 'combo' }, combo >= 2 ? `🔥 ${combo} in a row` : ''),
      h('button', { class: 'linkish center', onclick: () => { store.setKnown(k); sfx('know'); queue.shift(); done++; toast('Moved to known words'); updateBadge(); show(); } }, 'I know this word — stop reviewing it'));

    if (settings().autoplay) say(shown, true, wl);

    function reveal() { ans.hidden = false; showBtn.hidden = true; grades.hidden = false; }
    function answer(g) { grade(k, w, g, () => store.updateCard(k, rate(w.card, g))); }
  }
  function grade(k, w, g, update) {
    {
      update();
      store.today().reviews++; save();
      if (!missed.has(k)) { answered++; if (g > 1) firstTry++; }
      if (g === 1) { missed.add(k); combo = 0; sfx('again'); }
      else { combo++; bestCombo = Math.max(bestCombo, combo); sfx(combo >= 3 && combo % 5 === 0 ? 'combo' : 'good'); }
      queue.shift();
      if (g === 1) queue.splice(Math.min(queue.length, 3), 0, k); else done++;
      updateBadge();
      show();
    }
  }
  // A saved sentence: hear it (the recording, if there is one), say what it means, then check
  function showSentence(k) {
    const sid = k.slice(2), w = S().sents?.[sid];
    if (!w || !w.card) { queue.shift(); return show(); }
    const left = queue.length;
    const textEl = h('p', { class: 'rv-sent', hidden: w.card.state !== 'new' && settings().sentListen !== false }, w.es);
    const ans = h('div', { class: 'rv-ans', hidden: true }, h('div', { class: 'rv-en' }, w.en || '(no translation saved)'));
    const showBtn = h('button', { class: 'btn primary block', onclick: reveal }, 'Show answer');
    const grades = h('div', { class: 'grades', hidden: true },
      [1, 2, 3, 4].map(g => h('button', { class: `grade g${g}`, onclick: () => grade(k, w, g, () => { w.card = rate(w.card, g); save(); }) },
        h('b', {}, ['Again', 'Hard', 'Good', 'Easy'][g - 1]),
        h('small', {}, fmtInterval(rate(w.card, g).ivl)))));
    const play = ev => { ev && ev.stopPropagation(); say(w.es, true, w.lang || 'es'); };
    wrap.append(
      h('div', { class: 'rv-prog' }, h('div', { class: 'bar' }, h('i', { style: `width:${(done / (done + left)) * 100}%` })), h('span', {}, `${left} left`)),
      h('div', { class: 'rv-card card', onclick: () => { if (ans.hidden) reveal(); } },
        h('span', { class: 'pill' }, w.card.state === 'new' ? 'New sentence' : 'Sentence'),
        h('button', { class: 'big-play', 'aria-label': 'Play sentence', onclick: play }, icon('speaker')),
        textEl.hidden ? h('button', { class: 'linkish', onclick: ev => { ev.stopPropagation(); textEl.hidden = false; ev.currentTarget.remove(); } }, 'Show the words') : null,
        textEl,
        h('p', { class: 'muted', style: 'font-size:14px;margin:10px 0 0' }, 'What does it mean?'),
        ans),
      showBtn, grades,
      h('div', { class: 'combo', id: 'combo' }, combo >= 2 ? `🔥 ${combo} in a row` : ''),
      h('button', { class: 'linkish center', onclick: () => { delete S().sents[sid]; save(); sfx('know'); queue.shift(); done++; toast('Sentence removed from review'); updateBadge(); show(); } }, 'I’ve got this one — remove it'));
    if (settings().autoplay) play();
    function reveal() { ans.hidden = false; textEl.hidden = false; showBtn.hidden = true; grades.hidden = false; }
  }
}

/* ---------- Words ---------- */
function viewWords() {
  let tab = 'learning', q = '';
  const list = h('div', { class: 'wlist' });
  const seg = h('div', { class: 'seg' });
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Search words', autocapitalize: 'off', oninput: () => { q = search.value.trim().toLowerCase(); render(); } });
  view.append(h('header', { class: 'page-head' }, h('h1', {}, 'Words')), seg, search, list);
  Promise.all([loadDict(), loadDict('it')]).then(render);

  function render() {
    const { known, learning } = store.counts();
    const sents = Object.entries(S().sents || {});
    seg.replaceChildren(
      h('button', { class: tab === 'learning' ? 'on' : '', onclick: () => { tab = 'learning'; render(); } }, `Learning (${learning})`),
      h('button', { class: tab === 'known' ? 'on' : '', onclick: () => { tab = 'known'; render(); } }, `Known (${known})`),
      h('button', { class: tab === 'sents' ? 'on' : '', onclick: () => { tab = 'sents'; render(); } }, `Sentences (${sents.length})`));
    if (tab === 'sents') {
      list.replaceChildren();
      const rows = sents.filter(([, w]) => !q || w.es.toLowerCase().includes(q) || (w.en || '').toLowerCase().includes(q)).sort((a, b) => b[1].added - a[1].added);
      if (!rows.length) { list.append(h('p', { class: 'muted center' }, 'Sentences you save while reading (tap a word, then ＋ Save sentence) show up here and in Review.')); return; }
      for (const [sid, w] of rows) list.append(h('div', { class: 'wrow' },
        h('button', { class: 'icon-btn spk', 'aria-label': 'Play', onclick: () => say(w.es, false, w.lang || 'es') }, icon('speaker')),
        h('div', { class: 'wr-main' }, h('div', { class: 'wr-word wr-sent' }, w.es), h('div', { class: 'wr-en' }, w.en || '')),
        h('span', { class: 'due' }, dueLabel(w.card)),
        h('button', { class: 'icon-btn rm', 'aria-label': 'Remove', onclick: () => { delete S().sents[sid]; save(); updateBadge(); render(); } }, icon('x'))));
      return;
    }
    const words = S().words;
    const rows = Object.entries(words)
      .filter(([k, w]) => w.s === tab && (!q || splitKey(k).k.includes(q) || (lookup(k)?.en || '').toLowerCase().includes(q)))
      .sort((a, b) => tab === 'learning' ? (a[1].card?.due || 0) - (b[1].card?.due || 0) : (b[1].added || 0) - (a[1].added || 0));
    list.replaceChildren();
    if (!rows.length) {
      list.append(h('p', { class: 'muted center' }, tab === 'learning' ? 'Words you choose to Learn show up here.' : 'Words you mark as known show up here.'));
      return;
    }
    for (const [k, w] of rows.slice(0, 500)) {
      const e = lookup(k), sk = splitKey(k);
      list.append(h('div', { class: 'wrow' },
        h('button', { class: 'icon-btn spk', 'aria-label': 'Play', onclick: () => say(sk.k, true, sk.lang) }, icon('speaker')),
        h('div', { class: 'wr-main' }, h('div', { class: 'wr-word' }, sk.lang !== 'es' ? (LANGS[sk.lang]?.flag || '') + ' ' : '', sk.k), h('div', { class: 'wr-en' }, e?.en || S().custom[k] || '')),
        tab === 'learning' ? h('span', { class: 'due' }, dueLabel(w.card)) : null,
        tab === 'learning'
          ? h('button', { class: 'icon-btn ok', 'aria-label': 'Mark known', onclick: () => { store.setKnown(k); updateBadge(); render(); } }, icon('check'))
          : h('button', { class: 'chip', onclick: () => { store.setLearning(k, newCard(), null); updateBadge(); render(); } }, 'Learn'),
        h('button', { class: 'icon-btn rm', 'aria-label': 'Reset to new', onclick: () => { store.setNew(k); updateBadge(); render(); } }, icon('x'))));
    }
  }
}

/* ---------- Settings ---------- */
function segmented(values, current, labels, onpick) {
  const el = h('div', { class: 'seg small' });
  const draw = cur => el.replaceChildren(...values.map((v, i) => h('button', { class: v === cur ? 'on' : '', onclick: () => { onpick(v); draw(v); } }, labels ? labels[i] : String(v))));
  draw(current);
  return el;
}
const row = (label, control, hint) => h('div', { class: 'srow' }, h('div', { class: 'slabel' }, h('span', {}, label), hint ? h('small', {}, hint) : null), control);
function toggle(on, onchange) {
  const input = h('input', { type: 'checkbox', class: 'switch', onchange: () => onchange(input.checked) });
  input.checked = on;
  return input;
}

async function viewSettings() {
  const st = settings();
  // Whether the site has TTS Studio recordings yet, so it's clear why you might hear the phone's voice
  const recStatus = h('p', { class: 'hint' }, '🎙️ Checking the site for recordings…');
  speech.recordingStatus({ es: ['Hola.', 'Buenos días.', 'Es un día de sol.'], it: ['Ciao.', 'Buongiorno.'] }).then(r => {
    const es = r.es, it = r.it, any = es.plain || es.w || es.m;
    const voices = [es.plain && 'first set', es.w && 'woman’s reading', es.m && 'man’s practice'].filter(Boolean).join(', ');
    recStatus.textContent = !any
      ? '🎙️ No recordings found on the site yet, so the phone’s voice is used. In TTS Studio tap Export, then push the ZIP so the files land in audio/es/ and audio/it/.'
      : `🎙️ Recordings found: Spanish (${voices})${it.plain || it.m ? ', Italian' : ''}.`;
  });
  const voices = await speech.loadVoices();
  const voiceSel = h('select', { class: 'select', onchange: () => { st.voice = voiceSel.value; save(); } },
    h('option', { value: '' }, 'Best available'),
    voices.map(v => h('option', { value: v.name }, `${v.name} (${v.lang})`)));
  voiceSel.value = st.voice;
  const rateLabel = h('b', {}, st.rate.toFixed(2) + '×');
  const rateIn = h('input', { type: 'range', min: '0.5', max: '1.2', step: '0.05', value: st.rate, oninput: () => { st.rate = +rateIn.value; rateLabel.textContent = st.rate.toFixed(2) + '×'; save(); } });
  const sizeLabel = h('b', {}, st.fontSize + 'px');
  const sizeIn = h('input', { type: 'range', min: '16', max: '30', step: '1', value: st.fontSize, oninput: () => { st.fontSize = +sizeIn.value; sizeLabel.textContent = st.fontSize + 'px'; preview.style.fontSize = st.fontSize + 'px'; save(); } });
  const preview = h('p', { class: 'preview', style: `font-size:${st.fontSize}px` }, 'Te lo digo, amigo mío: esta casa ejerce un extraño poder.');
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async () => {
    const f = fileIn.files[0]; if (!f) return;
    try { store.importData(await f.text()); toast('Progress restored'); route(); } catch (err) { alert('Could not import: ' + err.message); }
  } });

  const f = foundation();
  const ladderRow = row(`Learn ${LANGS.it.name} through ${LANGS[mainLang()].name}`, toggle(st.ladder, v => { st.ladder = v; save(); }),
    `Italian practice shows ${LANGS[mainLang()].name} meanings instead of English ("laddering"). Recommended once your main language feels comfortable.`);
  const splitRow = row('Daily time split', segmented([0.9, 0.8, 0.7], st.split, ['90/10', '80/20 ★', '70/30'], v => { st.split = v; save(); }),
    'Main language / second language. 80/20 keeps your main language growing fastest.');
  const secondDetails = h('div', { hidden: !st.second }, splitRow, ladderRow);
  view.append(
    h('header', { class: 'page-head' }, h('h1', {}, 'Settings')),
    h('section', { class: 'card sgroup' },
      h('h3', {}, 'Languages'),
      row('Main language', segmented(['es'], st.main || 'es', [`${LANGS.es.flag} Español`], v => { st.main = v; save(); }),
        'Reading, review and most of your daily time. Italian reading is coming later.'),
      row('Second language', segmented(['', 'it'], st.second || '', ['None', `${LANGS.it.flag} Italiano`], v => {
        st.second = v; save(); secondDetails.hidden = !v;
        if (v && !f.done) toast(`Tip: experts suggest a ${f.need}-word ${LANGS[mainLang()].name} foundation first (you're at ${f.known}). Keep Italian small for now.`);
      }), `Practice-only for now. Best added after about ${f.need} known ${LANGS[mainLang()].name} words (you know ${f.known}).`),
      secondDetails),
    h('section', { class: 'card sgroup' },
      h('h3', {}, 'Daily goal'),
      row('Minutes per day', segmented([5, 10, 15, 20, 30], st.goal, null, v => { st.goal = v; save(); })),
      row('New review words per day', segmented([5, 10, 15, 20, 30], st.newPerDay, null, v => { st.newPerDay = v; save(); updateBadge(); }))),
    h('section', { class: 'card sgroup' },
      h('h3', {}, 'Voice'),
      voices.length
        ? row('Spanish voice', voiceSel)
        : h('p', { class: 'muted' }, 'No Spanish voices found in this browser.'),
      row('Speed', h('div', { class: 'range' }, rateIn, rateLabel)),
      h('button', { class: 'btn ghost', onclick: () => say('Hola. Lámpara es a mis pies tu palabra.') }, icon('speaker'), ' Test voice'),
      h('p', { class: 'hint' }, 'iPhone web apps can only use the standard voices, not Enhanced or Premium ones.'),
      row('Recorded voice 🎙️', toggle(st.recorded !== false, v => { st.recorded = v; save(); speech.useRecordings(v); }),
        'Sentences, words and phrases recorded in TTS Studio play that recording; anything not recorded uses the voice above.'),
      row('Recorded voice is a…', segmented(['w', 'm'], st.voiceGender || 'w', ['Woman', 'Man'], v => { st.voiceGender = v; save(); speech.preferVoice(v); }),
        'Anything not yet recorded in that voice plays in the other one.'),
      recStatus,
      row('Say words when tapped', toggle(st.speakOnTap, v => { st.speakOnTap = v; save(); })),
      row('Say words in review', toggle(st.autoplay, v => { st.autoplay = v; save(); })),
      row('Sound effects', toggle(st.sounds, v => { st.sounds = v; save(); if (v) sfx('know'); })),
      row('Saved sentences: listen first', toggle(st.sentListen !== false, v => { st.sentListen = v; save(); }), 'In Review, hide a saved sentence’s words until you’ve tried it by ear')),
    offlineSection(),
    h('section', { class: 'card sgroup' },
      h('h3', {}, 'Reading'),
      row('English translation', segmented(['off', 'tap', 'on'], st.en, ['Off', 'Tap', 'On'], v => { st.en = v; save(); }), 'Long-press any sentence to show its English, in any mode'),
      row('Underline new words', toggle(st.highlightNew, v => { st.highlightNew = v; save(); })),
      row('Text size', h('div', { class: 'range' }, sizeIn, sizeLabel)),
      preview),
    h('section', { class: 'card sgroup' },
      h('h3', {}, 'Backup'),
      h('p', { class: 'hint' }, 'Your progress is saved only on this device. Export a backup now and then, especially before clearing Safari data.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn ghost', onclick: exportBackup }, 'Export backup'),
        h('button', { class: 'btn ghost', onclick: () => fileIn.click() }, 'Import backup'), fileIn),
      h('button', { class: 'btn danger', onclick: () => {
        if (confirm('Erase all words, reviews and streaks? Settings are kept.')) { store.resetAll(); toast('Progress erased'); updateBadge(); }
      } }, 'Reset progress')),
    h('section', { class: 'card sgroup about' },
      h('h3', {}, 'About'),
      h('p', {}, `LuxVox: Read While Listening · v${VERSION} · © ${new Date().getFullYear()} Jacob Cooper`),
      h('p', { class: 'hint' }, 'Stories are new simplified retellings of public-domain works (Aesop; Edgar Allan Poe; Arthur Conan Doyle). Bible text: Reina-Valera 1909 and King James Version, both public domain (text from the scrollmapper bible_databases project). Free recordings: LibriVox volunteers (public domain). Review scheduling uses the open-source FSRS algorithm.'),
      h('p', { class: 'hint' }, 'LuxVox is Latin for “light” and “voice”: read the words on the page while you hear them spoken. In Spanish, luz y voz; in Italian, luce e voce; in Portuguese, luz e voz.')));
}

// Offline audio: what's saved on this phone, save everything recorded, or clear it
function offlineSection() {
  const info = h('p', { class: 'hint' }, 'Checking…');
  const prog = h('span', { class: 'muted', style: 'font-size:14px' });
  const refresh = () => offline.usage().then(u => { info.textContent = u.files ? `${u.files.toLocaleString()} recordings saved on this phone (${offline.fmtMB(u.bytes)}). Texts with saved audio play with no signal.` : 'Nothing saved yet. Save a text’s audio from the top of the text, or everything at once here.'; });
  refresh();
  const saveAll = h('button', { class: 'btn ghost', onclick: async () => {
    saveAll.disabled = true;
    try {
      const lib = await loadLibrary(), jobs = {}, owners = [];
      for (const sec of lib.sections) for (const it of sec.items) {
        const t = await loadText(it.id), l = t.lang || 'es', list = sentencesOf(t).map(x => x.es);
        (jobs[l] = jobs[l] || []).push(...list); owners.push([it.id, l, list]);
      }
      const pr = await (await fetch('data/practice.json')).json();
      for (const d of pr.decks) for (const it of d.items) {
        const l = d.lang || 'es'; (jobs[l] = jobs[l] || []).push(it[l] || it.es, it.ex);
        if (d.answerLang && it.en) (jobs[d.answerLang] = jobs[d.answerLang] || []).push(it.en);
      }
      const total = Object.values(jobs).reduce((a, x) => a + x.length, 0); let base = 0, saved = 0, bytes = 0;
      for (const [l, list] of Object.entries(jobs)) {
        const r = await offline.saveTexts(l, list, f => { prog.textContent = `Saving… ${Math.round((base + f * list.length) / total * 100)}%`; });
        base += list.length; saved += r.saved; bytes += r.bytes;
      }
      S().offline = S().offline || {};
      for (const [tid] of owners) S().offline[tid] = Date.now();
      save();
      prog.textContent = '';
      toast(saved ? `Saved ${saved.toLocaleString()} recordings (${offline.fmtMB(bytes)} new)` : 'No recordings found to save');
    } catch (e) { toast(e.message); prog.textContent = ''; }
    saveAll.disabled = false; refresh();
  } }, '⬇︎ Save all audio');
  return h('section', { class: 'card sgroup' },
    h('h3', {}, 'Offline audio'), info,
    h('div', { class: 'btn-row' }, saveAll,
      h('button', { class: 'btn ghost', onclick: async () => { await offline.removeAll(); S().offline = {}; save(); toast('Offline audio removed'); refresh(); } }, 'Remove all')),
    prog);
}

function exportBackup() {
  const blob = new Blob([store.exportData()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `luxvox-backup-${store.todayKey()}.json` });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ---------- start ---------- */
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(true); });
speech.loadVoices();
speech.useRecordings(settings().recorded !== false);
speech.preferVoice(settings().voiceGender || 'w');
loadDict().catch(() => {});
checkBadges(toast); // award anything already earned before the first screen draws
route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
