// The app's own words, in English or Spanish. Spanish speakers learning English get the whole app in Spanish.
// t('Review {n} words', { n: 3 }) looks the English text up in ES and fills in the {names}.
import { settings } from './store.js';
import { ES } from './i18n-es.js';

export const uiLang = () => (settings().native === 'es' ? 'es' : 'en');

export function t(s, vars) {
  let out = s;
  if (uiLang() === 'es') {
    out = ES[s];
    if (out == null) { (globalThis.__lvMissing = globalThis.__lvMissing || new Set()).add(s); out = s; }
  }
  return vars ? out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : out;
}
// Singular or plural: tn(n, '{n} word', '{n} words')
export const tn = (n, one, many, vars) => t(n === 1 ? one : many, { n, ...vars });
