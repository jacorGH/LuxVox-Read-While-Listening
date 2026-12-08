// Little joys: confetti, sound effects, badges, weekly activity.
import * as store from './store.js';
import { S, settings, save } from './store.js';
import { t } from './i18n.js';
import { mainLang, learnsEnglish } from './langs.js';

/* ---------- confetti (canvas, no library) ---------- */
export function confetti(amount = 120) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.append(c);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const colors = ['#f0b04a', '#ffd57a', '#3d2c8d', '#7a63e0', '#2f9e5b', '#e0694f', '#ffffff'];
  const parts = Array.from({ length: amount }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80,
    y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 13,
    vy: -Math.random() * 13 - 4,
    w: 6 + Math.random() * 6, h: 4 + Math.random() * 6,
    r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
    color: colors[(Math.random() * colors.length) | 0]
  }));
  const start = performance.now();
  (function frame(t) {
    const age = t - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.globalAlpha = Math.max(0, 1 - age / 2600);
      ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (age < 2600) requestAnimationFrame(frame); else c.remove();
  })(start);
}

/* ---------- sound effects (tiny Web Audio synth, no files) ---------- */
let ac = null;
function tone(freq, at, dur, type = 'sine', vol = 0.12) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, ac.currentTime + at);
  g.gain.linearRampToValueAtTime(vol, ac.currentTime + at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + at + dur);
  o.connect(g).connect(ac.destination);
  o.start(ac.currentTime + at); o.stop(ac.currentTime + at + dur + 0.05);
}
export function sfx(kind) {
  if (!settings().sounds) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const seq = {
      pop: [[660, 0, 0.09, 'triangle']],
      know: [[784, 0, 0.12], [1047, 0.07, 0.18]],
      learn: [[523, 0, 0.1, 'triangle'], [659, 0.06, 0.14, 'triangle']],
      good: [[880, 0, 0.12]],
      again: [[330, 0, 0.16, 'triangle', 0.08]],
      combo: [[988, 0, 0.08], [1319, 0.05, 0.14]],
      win: [[523, 0, 0.14], [659, 0.1, 0.14], [784, 0.2, 0.14], [1047, 0.3, 0.35]]
    }[kind] || [];
    for (const [f, at, d, type, vol] of seq) tone(f, at, d, type, vol);
  } catch (e) { /* audio not available */ }
}

/* ---------- badges ---------- */
const totalReviews = () => Object.values(S().days).reduce((a, d) => a + (d.reviews || 0), 0);
const goalDays = () => { const g = settings().goal * 60; return Object.values(S().days).filter(d => d.sec >= g).length; };
const finishedCount = re => Object.keys(S().finished).filter(id => !re || re.test(id)).length;
const SHERLOCK = /^(liga-pelirrojos|escandalo-bohemia|carbunclo-azul|banda-lunares)(@en)?$/;
const BIBLE = /^(marcos|juan)-/;

export const BADGES = [
  { id: 'first-learn', icon: '🌱', name: 'Primera palabra', desc: 'Add your first word to the review deck', test: c => c.learning + c.known >= 1 },
  { id: 'known-25', icon: '📗', name: 'Veinticinco', desc: 'Know 25 words', test: c => c.known >= 25 },
  { id: 'known-100', icon: '📚', name: 'Cien palabras', desc: 'Know 100 words', test: c => c.known >= 100 },
  { id: 'known-250', icon: '🧠', name: 'Lector', desc: 'Know 250 words', test: c => c.known >= 250 },
  { id: 'known-500', icon: '🦉', name: 'Sabio', desc: 'Know 500 words', test: c => c.known >= 500 },
  { id: 'known-1000', icon: '👑', name: 'Mil palabras', desc: 'Know 1,000 words', test: c => c.known >= 1000 },
  { id: 'goal-1', icon: '🎯', name: '¡Meta!', desc: 'Reach your daily goal', test: () => goalDays() >= 1 },
  { id: 'streak-3', icon: '🔥', name: 'En racha', desc: '3-day streak', test: c => c.streak >= 3 },
  { id: 'streak-7', icon: '⚡', name: 'Una semana', desc: '7-day streak', test: c => c.streak >= 7 },
  { id: 'streak-30', icon: '🏆', name: 'Un mes', desc: '30-day streak', test: c => c.streak >= 30 },
  { id: 'finish-1', icon: '📖', name: 'Fin', desc: 'Finish your first text', test: () => finishedCount() >= 1 },
  { id: 'bible-1', icon: '🕯️', name: 'La Palabra', desc: 'Finish a Bible chapter', test: () => finishedCount(BIBLE) >= 1 },
  { id: 'sherlock-1', icon: '🔍', name: 'Detective', desc: 'Solve your first Sherlock case', test: () => finishedCount(SHERLOCK) >= 1 },
  { id: 'sherlock-4', icon: '🎩', name: 'Elemental', desc: 'Solve all four Sherlock cases', test: () => finishedCount(SHERLOCK) >= 4 },
  { id: 'practice-1', icon: '🎲', name: '¡A practicar!', desc: 'Finish a practice round', test: () => (S().practiceRounds || 0) >= 1 },
  { id: 'master-50', icon: '🥇', name: 'Maestro', desc: 'Master 50 practice words or phrases', test: () => Object.values(S().practice || {}).filter(m => m.c >= 3).length >= 50 },
  { id: 'phrases-all', icon: '🗣️', name: 'Conversador', desc: 'Master all 50 essential phrases', test: () => Object.entries(S().practice || {}).filter(([k, m]) => /^(en-)?p\d+$/.test(k) && m.c >= 3).length >= 50 },
  { id: 'quiz-perfect', icon: '🧩', name: 'Comprensión', desc: 'Get a story quiz 100% right', test: () => Object.values(S().quizzes || {}).some(v => v >= 1) },
  { id: 'two-langs', icon: '🌍', name: 'Dos idiomas', desc: 'Hit your main and second language targets in one day', test: () => {
      const st = settings(); if (!st.second) return false;
      const mainMin = Math.max(1, Math.round(st.goal * st.split)), secMin = st.goal - mainMin;
      return Object.values(S().days).some(d => (d.lang?.[st.main || 'es'] || 0) >= mainMin * 60 && (d.lang?.[st.second] || 0) >= secMin * 60);
    } },
  { id: 'reviews-50', icon: '🃏', name: 'Repaso', desc: 'Do 50 reviews', test: () => totalReviews() >= 50 },
  { id: 'reviews-500', icon: '💎', name: 'Constante', desc: 'Do 500 reviews', test: () => totalReviews() >= 500 }
];

// Badge names are in the language you're learning: Spanish for English speakers, English for Spanish speakers
const NAME_EN = {
  'first-learn': 'First word', 'known-25': 'Twenty-five', 'known-100': 'A hundred words', 'known-250': 'Reader', 'known-500': 'Wise owl',
  'known-1000': 'A thousand words', 'goal-1': 'Goal!', 'streak-3': 'On a roll', 'streak-7': 'One week', 'streak-30': 'One month',
  'finish-1': 'The End', 'bible-1': 'The Word', 'sherlock-1': 'Detective', 'sherlock-4': 'Elementary', 'practice-1': "Let's practice!",
  'master-50': 'Master', 'phrases-all': 'Chatterbox', 'quiz-perfect': 'Got it!', 'two-langs': 'Two languages', 'reviews-50': 'Review', 'reviews-500': 'Steady'
};
export const badgeName = b => (learnsEnglish() ? NAME_EN[b.id] || b.name : b.name);

// Award any newly earned badges. Returns the list of new ones.
export function checkBadges(announce) {
  const got = S().badges || (S().badges = {});
  const c = { ...store.counts(mainLang()), streak: store.streak() };
  const fresh = BADGES.filter(b => !got[b.id] && b.test(c));
  if (!fresh.length) return [];
  fresh.forEach(b => { got[b.id] = Date.now(); });
  save();
  if (announce) {
    setTimeout(() => {
      confetti(90); sfx('win');
      announce(fresh.length === 1 ? `${fresh[0].icon} ${t('New badge:')} ${badgeName(fresh[0])}` : t('🏅 {n} new badges!', { n: fresh.length }));
    }, 350);
  }
  return fresh;
}

/* ---------- last 7 days ---------- */
const DAYS_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function lastWeek() {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const rec = S().days[store.todayKey(d)];
    const en = mainLang() === 'en';   // day names in the language you're learning
    out.push({ label: i === 0 ? (en ? 'today' : 'hoy') : (en ? DAYS_EN : DAYS_ES)[d.getDay()], min: Math.floor((rec?.sec || 0) / 60), today: i === 0 });
  }
  return out;
}
