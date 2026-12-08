// Main + second language plan, based on common advice for learning two related languages:
// build a foundation in one first, keep the second smaller, do them in separate sessions,
// and learn the second *through* the first once that feels comfortable ("laddering").
import * as store from './store.js';
import { S, settings } from './store.js';
import { t } from './i18n.js';

export const LANGS = {
  es: { name: 'Spanish', native: 'Español', flag: '🇪🇸', hasReading: true },
  it: { name: 'Italian', native: 'Italiano', flag: '🇮🇹', hasReading: true },
  en: { name: 'English', native: 'English', flag: '🇺🇸', hasReading: true }
};
// A language's name in the app's own language ("Spanish" or "inglés")
export const langName = code => t(LANGS[code]?.name || code);
export const FOUNDATION = 500; // known main-language words before a similar second language is recommended

// Spanish speakers learn English (and the whole app speaks Spanish to them); English speakers learn Spanish,
// with Italian as an optional second language.
export const learnsEnglish = () => settings().native === 'es';
export const mainLang = () => learnsEnglish() ? 'en' : (settings().main || 'es');
export const secondLang = () => learnsEnglish() ? '' : (settings().second || '');

// Today's minutes target for each language
export function plan() {
  const goal = settings().goal, second = secondLang();
  const split = second ? settings().split : 1;
  const mainMin = second ? Math.max(1, Math.round(goal * split)) : goal;
  const d = store.today();
  const by = d.lang || {};
  const rows = [{ lang: mainLang(), role: 'Main', target: mainMin, sec: by[mainLang()] || 0 }];
  if (second) rows.push({ lang: second, role: 'Second', target: goal - mainMin, sec: by[second] || 0 });
  return rows;
}

export function foundation() {
  const known = store.counts(mainLang()).known;
  return { known, need: FOUNDATION, done: known >= FOUNDATION, pct: Math.min(1, known / FOUNDATION) };
}

// One short tip for the home screen, depending on where you are today
export function tip(rows) {
  const [m, s] = rows;
  const mDone = m.sec >= m.target * 60;
  if (!s) {
    const f = foundation();
    if (learnsEnglish()) return f.done
      ? t('You know {n} English words. Great foundation! Keep reading every day.', { n: f.known })
      : t('Building your English: {n}/{need} words. A little every day adds up fast.', { n: f.known, need: f.need });
    return f.done
      ? `You know ${f.known} ${LANGS[m.lang].name} words. That's a solid foundation, so you could add a second language in Settings if you want one.`
      : `Building your ${LANGS[m.lang].name} foundation: ${f.known}/${f.need} words. Experts suggest getting here before adding a similar language.`;
  }
  const sDone = s.sec >= s.target * 60;
  if (!mDone) return `${LANGS[m.lang].flag} Start with ${LANGS[m.lang].name}. It's your main language, so it comes first each day.`;
  if (!sDone) return `${LANGS[m.lang].flag} done. Now switch to ${LANGS[s.lang].name}. The colors change so your brain switches too.`;
  return '✓ Both languages done today. ¡Muy bien! · Bravissimo!';
}
