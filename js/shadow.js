// Shadowing: hear a sentence, say it straight back, see which words came through. Repeating a native voice right
// after hearing it is one of the best-supported ways to improve pronunciation and listening together.
// Uses the same speech checking as Practice → Speak (with the same iPhone workarounds).
import { Recognition, REC_LANG, compare } from './practice.js';
import * as speech from './speech.js';
import { settings, save } from './store.js';
import { sfx } from './fun.js';
import { t } from './i18n.js';

// Listen once for the learner. Resolves { alts } (what it heard, best first), { none } or { error }.
function hearOnce(lang, target, onWords, onStart) {
  return new Promise(resolve => {
    const rec = new Recognition();
    rec.lang = REC_LANG[lang] || 'es-MX';
    rec.interimResults = true; rec.maxAlternatives = 5; rec.continuous = false;
    let alts = null, settled = false, silence = null;
    const long = target.split(/\s+/).length;
    const maxT = setTimeout(() => finish(), Math.min(20000, 4000 + long * 700));
    const finish = (err) => {
      if (settled) return; settled = true;
      clearTimeout(silence); clearTimeout(maxT);
      try { rec.abort(); } catch { /* stopped */ }
      resolve(err ? { error: err } : alts ? { alts } : { none: true });
    };
    rec.onstart = () => onStart && onStart();
    rec.onresult = e => {
      const all = Array.from(e.results), text = all.map(r => r[0].transcript).join(' ').trim(), last = all[all.length - 1];
      alts = [text, ...Array.from(last).slice(1).map(a => (all.length > 1 ? all.slice(0, -1).map(r => r[0].transcript).join(' ') + ' ' : '') + a.transcript)];
      onWords && onWords(text);
      if (last.isFinal || compare(target, text, lang).score >= 0.95) return finish();
      clearTimeout(silence); silence = setTimeout(() => finish(), 1500);   // iPhone may never mark it final
    };
    rec.onerror = e => { if (e.error === 'no-speech' || e.error === 'aborted') finish(); else finish(e.error); };
    rec.onend = () => finish();
    try { rec.start(); } catch (err) { finish('start'); }
    hearOnce.stop = () => finish();
  });
}

/* Open the shadowing panel over the reader.
   units: [{ s: { es, en } }], start: sentence to begin at; ui: { h, icon, toast, onIndex(i), onSave(i), onClose() } */
export function openShadow(units, lang, start, ui) {
  const { h, icon, toast } = ui;
  let i = Math.max(0, Math.min(units.length - 1, start)), busy = false, closed = false, auto = settings().shadowAuto !== false;
  const can = !!Recognition;
  const count = h('span', { class: 'sh-count' });
  const es = h('div', { class: 'sh-es' }), en = h('div', { class: 'sh-en', hidden: true });
  const result = h('div', { class: 'sh-result' });
  const mic = h('button', { class: 'mic small', 'aria-label': t('Say it'), onclick: () => say() },
    h('span', { html: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7"/></svg>' }));
  const hear = h('button', { class: 'play-btn', onclick: () => listen(true) }, icon('play'), h('span', {}, t('Hear')));
  const autoBtn = h('button', { class: 'chip' + (auto ? ' on' : ''), onclick: () => { auto = !auto; settings().shadowAuto = auto; save(); autoBtn.classList.toggle('on', auto); toast(auto ? t('Auto: hear it, say it, then on to the next') : t('Auto off: tap Hear and the mic yourself')); } }, 'Auto');
  const saveBtn = h('button', { class: 'chip', onclick: () => { ui.onSave(i); saveBtn.textContent = t('✓ Saved'); } }, t('＋ Save'));
  const panel = h('div', { class: 'shadow-panel card', role: 'dialog', 'aria-label': t('Shadowing') },
    h('div', { class: 'sh-top' },
      h('b', {}, '🗣️ ', t('Shadowing')), count,
      h('button', { class: 'linkish', onclick: () => { en.hidden = !en.hidden; } }, lang === 'en' ? 'ES' : 'EN'),
      autoBtn, saveBtn,
      h('button', { class: 'icon-btn', 'aria-label': t('Close'), onclick: close }, icon('x'))),
    es, en, result,
    h('div', { class: 'sh-controls' },
      h('button', { class: 'icon-btn', 'aria-label': t('Previous sentence'), onclick: () => go(i - 1) }, icon('prev')),
      hear, can ? mic : null,
      h('button', { class: 'icon-btn', 'aria-label': t('Next sentence'), onclick: () => go(i + 1) }, icon('next'))),
    can ? null : h('p', { class: 'hint', style: 'margin:6px 0 0' }, t('Speech checking isn’t available here: listen, then repeat it out loud in the pause.')));
  document.body.append(panel);
  listen.run = 0;
  show();
  listen(true);

  function show() {
    const s = units[i].s;
    count.textContent = `${i + 1}/${units.length}`;
    es.textContent = s.es; en.textContent = s.en || '';
    result.replaceChildren(h('span', { class: 'muted' }, can ? t('Listen, then say it back.') : t('Listen, then say it back out loud.')));
    saveBtn.textContent = ui.isSaved(i) ? t('✓ Saved') : t('＋ Save');
    ui.onIndex(i);
  }
  function go(n) {
    if (n < 0 || n >= units.length) { if (n >= units.length) { toast(t('¡Terminado! That was the last sentence 🎉')); sfx('win'); } return; }
    hearOnce.stop && hearOnce.stop();
    speech.stop(); i = n; show(); listen(true);
  }
  // play the sentence (slower), then, in Auto, listen for the learner
  function listen(thenSay) {
    if (closed) return;
    hearOnce.stop && hearOnce.stop();
    const run = ++listen.run;
    const s = units[i].s, t0 = Date.now();
    speech.speak(s.es, {
      rate: Math.min(settings().rate, 0.85), voice: settings().voice, lang,
      onend: () => {
        if (run !== listen.run || closed || !auto || !thenSay) return;
        if (can) setTimeout(() => { if (run === listen.run && !closed) say(); }, 250);
        else setTimeout(() => { if (run === listen.run && !closed) go(i + 1); }, Math.max(1500, (Date.now() - t0) * 1.3));  // a pause to repeat in
      }
    });
  }
  async function say() {
    if (busy || closed) return;
    busy = true; speech.stop();
    const target = units[i].s.es, at = i;
    mic.classList.add('on');
    result.replaceChildren(h('span', { class: 'muted' }, t('Listening… say it now.')));
    const r = await hearOnce(lang, target, w => result.replaceChildren(h('span', { class: 'muted' }, '“' + w + '”')));
    mic.classList.remove('on'); busy = false;
    if (closed || at !== i) return;
    if (r.error) {
      result.replaceChildren(h('span', { class: 'bad' }, r.error === 'not-allowed' || r.error === 'service-not-allowed'
        ? t('Speech checking isn’t allowed. On iPhone it needs Siri & Dictation turned on.') : t('Tap the mic to try again.')));
      return;
    }
    if (!r.alts) { result.replaceChildren(h('span', { class: 'muted' }, t('I didn’t catch that. Tap the mic and try again.'))); return; }
    const best = r.alts.map(a => ({ a, ...compare(target, a, lang) })).sort((x, y) => y.score - x.score)[0];
    const pct = Math.round(best.score * 100), good = best.score >= 0.8;
    result.replaceChildren(
      h('div', { class: 'sp-words' }, best.words.map(w => h('span', { class: w.ok ? 'ok' : 'miss' }, w.w, ' '))),
      h('div', { class: good ? 'good' : 'bad', style: 'font-weight:650;margin-top:4px' },
        best.score >= 0.95 ? t('¡Perfecto! {p}%', { p: pct }) : good ? t('¡Muy bien! {p}%', { p: pct }) : best.score >= 0.5 ? t('¡Casi! {p}%. Hear it again and retry.', { p: pct }) : t('{p}%. Listen once more, then try again.', { p: pct })),
      h('div', { class: 'muted', style: 'font-size:13px' }, t('Heard: “{a}”', { a: best.a })));
    sfx(good ? 'know' : 'again');
    if (good && auto) setTimeout(() => { if (at === i && !closed) go(i + 1); }, 1400);
  }
  function close() {
    closed = true; listen.run++;
    hearOnce.stop && hearOnce.stop();
    speech.stop(); panel.remove(); ui.onClose && ui.onClose();
  }
  return { close };
}
