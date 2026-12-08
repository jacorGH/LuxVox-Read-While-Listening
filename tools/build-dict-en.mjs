// Builds data/dict-en.json (English words → Spanish meanings) from tools/dict-en.txt,
// then lists any word in the English side of the texts that has no entry yet.
// Run from the LuxVox folder:  node tools/build-dict-en.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dict = {};
for (const raw of readFileSync(join(root, 'tools/dict-en.txt'), 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const [form, lemma, meaning, pos, note] = line.split('|');
  dict[form] = [lemma === '=' ? form : lemma, meaning, pos, ...(note ? [note] : [])];
}
writeFileSync(join(root, 'data/dict-en.json'), JSON.stringify(dict) + '\n');

// coverage check
const EN_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;
const lib = JSON.parse(readFileSync(join(root, 'data/library.json'), 'utf8'));
const missing = new Set();
for (const sec of lib.sections) {
  if (sec.lang !== 'en') continue;
  for (const it of sec.items) {
    const t = JSON.parse(readFileSync(join(root, `data/texts/${it.id.replace(/@en$/, '')}.json`), 'utf8'));
    const list = t.verses || t.paragraphs.flat();
    for (const s of list) for (const m of s.en.matchAll(EN_RE)) {
      const k = m[0].toLowerCase().replace('’', "'");
      if (!dict[k] && !dict[k.replace(/'s$/, '')]) missing.add(k);
    }
  }
}
console.log(`data/dict-en.json: ${Object.keys(dict).length} words`);
if (missing.size) console.log('No entry yet:', [...missing].sort().join(' '));
