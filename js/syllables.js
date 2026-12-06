// Spanish syllable splitter + stress finder, used for the pronunciation line
// in the word popup (e.g. "extraño" -> "ex·TRA·ño").

const VOWELS = 'aeiouáéíóúü';
const STRONG = 'aeoáéíóú'; // accented i/u behave as strong (they break diphthongs)
const INSEPARABLE = new Set(['pl', 'bl', 'fl', 'gl', 'kl', 'cl', 'pr', 'br', 'fr', 'gr', 'kr', 'cr', 'dr', 'tr', 'tl']);

export function syllabify(word) {
  const w = word.toLowerCase();
  const units = []; // { s: start index, c: text, v: isVowel }
  for (let i = 0; i < w.length;) {
    const two = w.slice(i, i + 2);
    const ch = w[i];
    if (two === 'ch' || two === 'll' || two === 'rr') { units.push({ s: i, c: two, v: false }); i += 2; continue; }
    if ((two === 'qu' || two === 'gu') && 'eéií'.includes(w[i + 2] || '_')) { units.push({ s: i, c: two, v: false }); i += 2; continue; }
    if (ch === 'y') {
      const next = w[i + 1];
      const vowelY = w.length === 1 || (i > 0 && (!next || !VOWELS.includes(next)));
      units.push({ s: i, c: ch, v: vowelY }); i++; continue;
    }
    units.push({ s: i, c: ch, v: VOWELS.includes(ch) }); i++;
  }

  // Group vowels into nuclei (diphthongs stay together, hiatus splits).
  const nuclei = [];
  for (let i = 0; i < units.length;) {
    if (!units[i].v) { i++; continue; }
    let j = i + 1;
    while (j < units.length && units[j].v && !(STRONG.includes(units[j - 1].c) && STRONG.includes(units[j].c))) j++;
    nuclei.push([i, j]);
    i = j;
  }
  if (nuclei.length < 2) return [word];

  const cuts = [];
  for (let k = 1; k < nuclei.length; k++) {
    const a = nuclei[k - 1][1], b = nuclei[k][0], n = b - a;
    let start;
    if (n === 0) start = b;
    else if (n === 1) start = a;
    else if (n === 2) start = INSEPARABLE.has(units[a].c + units[a + 1].c) ? a : a + 1;
    else start = INSEPARABLE.has(units[b - 2].c + units[b - 1].c) ? b - 2 : b - 1;
    cuts.push(units[start].s);
  }
  const out = [];
  let prev = 0;
  for (const c of cuts) { out.push(word.slice(prev, c)); prev = c; }
  out.push(word.slice(prev));
  return out;
}

export function stressIndex(word, sylls) {
  for (let i = 0; i < sylls.length; i++) if (/[áéíóú]/i.test(sylls[i])) return i;
  if (sylls.length === 1) return 0;
  const last = word.slice(-1).toLowerCase();
  return /[aeiouns]/.test(last) ? sylls.length - 2 : sylls.length - 1;
}

// "extraño" -> "ex·TRA·ño"
export function pronounce(word) {
  const sylls = syllabify(word);
  if (sylls.length === 1) return word.toLowerCase();
  const s = stressIndex(word, sylls);
  return sylls.map((x, i) => (i === s ? x.toUpperCase() : x.toLowerCase())).join('·');
}
