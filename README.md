# LuxVox: Read While Listening

A mobile-first web app for learning languages by reading while listening, 10 minutes a day. English speakers learn Spanish (with Italian as a second language); Spanish speakers learn English, with the whole app in Spanish.
It's plain HTML, CSS and JavaScript with no build step, made to run on GitHub Pages and install as a home-screen app.

> **LuxVox** is Latin for "light and voice": read the words while you hear them.
> *Luz y voz* (Spanish) · *luce e voce* (Italian) · *luz e voz* (Portuguese) · *lumière et voix* (French).

## What it does

- **Tap any word** to hear it and see its meaning, syllables and stress (ex·TRA·ño), base form, part of speech, and a short grammar note.
- **I know it / Learn** sorts each word. Learn adds it to your review deck along with the sentence you found it in.
- **Listen** reads the text aloud with your phone's Spanish voice, highlighting each sentence and word. Tap a sentence while it's playing to jump there.
- **English**: long-press any sentence (on a word or between words) to show its English line. The EN button at the top switches between off, tap, and always on.
- **Free recordings** 🎧: texts can list public-domain LibriVox audiobooks in Spanish and English, streamed from archive.org.
- **Audiobook** 🎧: when a text is recorded in TTS Studio, Listen plays it as one track that keeps going with the screen locked, with play, pause and skip on the lock screen. Sentences and words still light up and the page follows along.
- **Shadowing** 🗣️: hear each sentence, say it straight back, and see which words came through. Auto mode runs hear → say → next on its own.
- **Save sentences**: tap a word, then ＋ Save sentence (or ＋ Save while shadowing). Saved sentences come up in Review as listening cards and are listed under Words → Sentences.
- **Offline audio**: save a text's recordings from the top of the text, or everything in Settings → Offline audio. Saved audio plays with no signal.
- **Italian shelf** 🇮🇹: two fables you know from Spanish, retold in simple Italian, and Pinocchio chapter 1 in Collodi's original, each with an Italian glossary. It shows once Italian is your main or second language.
- **Review** uses FSRS spaced repetition (Again / Hard / Good / Easy).
- **Daily goal**: a minutes ring, a streak, and counts of known words.
- **Finish** a text to mark any words you didn't tap as known.
- **English for Spanish speakers** 🇺🇸: choose *Aprender inglés* on the first screen, or **Settings → I speak → Español**. The app switches to Spanish, and the library becomes the same stories, Sherlock cases and Bible chapters read in English (the KJV for Scripture), with Spanish meanings for every word, Spanish lines on long-press, English quizzes, and English Practice decks (top 100 words, 50 everyday phrases, your words).
- **Spanish accent** (Settings → Voice): Standard, Caribbean or South American. Recordings made in that accent play
  first (TTS Studio's `car-…` and `sur-…` batches, recorded with Gemini voices since Chirp has no such accents), then
  the standard recordings; the phone's own voice switches to one from that region when the phone has one. The accent
  descriptions live in `ACCENTS` in `tools/make-dub.mjs`.
- **Share links**: Settings → Languages has two share buttons. `?learn=en` opens LuxVox set up for a Spanish speaker; `?learn=es` for an English speaker.
- Works offline once loaded. Progress is stored on the device; you can export and import a backup in Settings.

## Deploy

1. Push this folder to a GitHub repo, with `index.html` at the root.
2. Go to Settings → Pages → Deploy from branch → `main` / root.
3. Open the site in Safari, then Share → Add to Home Screen.

When you push an update, bump `VERSION` in `sw.js` (and in `js/app.js`).

## Adding content

**English side.** An English text is the same file as its Spanish one, read the other way round: the library lists it as
`leon-raton@en`, and the English lines become the ones you read. English meanings live in `tools/dict-en.txt`
(`form|lemma|significado|part of speech|note`); run `node tools/build-dict-en.mjs` to rebuild `data/dict-en.json`. It
also lists any English word in the texts that has no entry yet. Quiz questions get English answers from `optionsEn`,
and `sourceEs` describes the English version in Spanish. The app's own words in Spanish are in `js/i18n-es.js`.


All content lives in `data/`.

**`data/library.json`** lists what appears on the home screen.

**`data/texts/<id>.json`**, story format:

```json
{ "id": "my-story", "kind": "story", "level": "A1",
  "title": "…", "titleEn": "…", "source": "…",
  "paragraphs": [[ { "es": "Spanish sentence.", "en": "English sentence." } ]] }
```

Add free recordings to any text:

```json
"recordings": { "note": "…", "items": [
  { "lang": "es", "label": "Español · …", "by": "Reader name", "url": "https://archive.org/download/<item>/<file>_64kb.mp3", "page": "https://librivox.org/…" } ] }
```

Bible format uses `"verses": [{ "n": 1, "es": "…", "en": "…" }]` instead of `paragraphs`.

**`data/dict.json`** is the shared glossary: `"form": ["lemma", "meaning", "pos", "optional note"]`.
Keys are the lowercase word exactly as it appears in the text (`creía`, not `creer`).
A text can override entries for its own context with a `"gloss": { "form": [...] }` object.
Words with no entry still work: the popup offers SpanishDict and WordReference links, plus a box for typing your own meaning.

Add the new text's file to the `CORE` list in `sw.js` so it works offline.

### Recorded voice (TTS Studio)

iPhone web apps can only use the standard system voices; Enhanced and Premium voices aren't available to them.
For natural narration, record the texts in TTS Studio:

1. After adding or changing a text (or Practice items), run `node tools/make-dub.mjs`. It rewrites the batches in
   `dub/es/`, `dub/it/` and `dub/en/` (one per text, plus the Practice words and phrases). `voices.json` in each folder holds the
   voices and directions and is edited by hand; it asks for Google's Chirp 3 HD engine, which is free for the first
   1 million characters a month (Spanish, Italian and English together, both voices, are about 107,000).
2. In TTS Studio, load `https://YOU.github.io/luxvox/dub/es/index.json` (Italian and English load with it), record, export,
   unzip into this folder and push. Recordings land in `audio/es/`, `audio/it/` and `audio/en/`. The English batches
   pair with the Spanish ones of the same name; untick a language under Languages to record only the other.

Each recording is named after the exact text it says (`lv-` plus a fingerprint, from `js/voiceid.js`), so the app finds
it by the text alone: reading, Listen, Practice, review and tapped words all use a recording when there is one, and the
phone's voice for anything not recorded. Change a sentence and its old recording is no longer used until you record it
again. The 🎙️ next to Listen shows that a text has recordings. **Settings → Recorded voice** turns them off.

Word highlighting is estimated from each clip's length. A sentence can still carry its own `"audio"` and exact
`"times"` (word start times in seconds) if you ever want hand-made timing.

## Files

```
index.html              app shell + tab bar
css/app.css             styles (light + dark)
js/app.js               views: library, reader, review, words, settings
js/data.js              loading texts, tokenizing, glossary lookup
js/store.js             progress in localStorage, backup/restore
js/fsrs.js              spaced-repetition scheduler (FSRS-4.5)
js/speech.js            speech: TTS Studio recordings, else the phone's voice
js/voiceid.js           recording names (shared with tools/make-dub.mjs)
js/practice.js          Practice tab
js/i18n.js, i18n-es.js  the app in Spanish, for Spanish speakers
dub/                    batches for TTS Studio (made by tools/make-dub.mjs)
audio/                  recordings exported from TTS Studio
js/syllables.js         syllable + stress display
data/                   library, glossary, texts
sw.js                   offline cache
```

© 2026 Jacob Cooper. See LICENSE.md.
