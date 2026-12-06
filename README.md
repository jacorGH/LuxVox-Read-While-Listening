# Lucerna: Read While Listening

A mobile-first web app for learning languages by reading while listening, 10 minutes a day. Spanish first; Italian and Portuguese planned.
It's plain HTML, CSS and JavaScript with no build step, made to run on GitHub Pages and install as a home-screen app.

> *Lucerna pedibus meis verbum tuum.* — *Lámpara es a mis pies tu palabra.* — Thy word is a lamp unto my feet. (Psalm 119:105)
>
> **Lucerna** is Latin for "lamp", and the word is recognizable in Spanish, Italian and Portuguese.

## What it does

- **Tap any word** to hear it and see its meaning, syllables and stress (ex·TRA·ño), base form, part of speech, and a short grammar note.
- **I know it / Learn** sorts each word. Learn adds it to your review deck along with the sentence you found it in.
- **Listen** reads the text aloud with your phone's Spanish voice, highlighting each sentence and word. Tap a sentence while it's playing to jump there.
- **English**: long-press any sentence (on a word or between words) to show its English line. The EN button at the top switches between off, tap, and always on.
- **Free recordings** 🎧: texts can list public-domain LibriVox audiobooks in Spanish and English, streamed from archive.org.
- **Review** uses FSRS spaced repetition (Again / Hard / Good / Easy).
- **Daily goal**: a minutes ring, a streak, and counts of known words.
- **Finish** a text to mark any words you didn't tap as known.
- Works offline once loaded. Progress is stored on the device; you can export and import a backup in Settings.

## Deploy

1. Push this folder to a GitHub repo, with `index.html` at the root.
2. Go to Settings → Pages → Deploy from branch → `main` / root.
3. Open the site in Safari, then Share → Add to Home Screen.

When you push an update, bump `VERSION` in `sw.js` (and in `js/app.js`).

## Adding content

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

### Recorded audio (TTS Studio)

iPhone web apps can only use the standard system voices; Enhanced and Premium voices aren't available to them.
For natural narration, give any sentence or verse its own audio file. The reader plays it instead of the phone voice:

```json
{ "es": "…", "en": "…", "audio": "audio/marcos-1/v01.mp3" }
```

Word highlighting works without any extra data. The app estimates when each word is spoken from the clip's length and the word lengths.
For exact timing, add `"times"`: the start time in seconds of each Spanish word, e.g. `[0.0, 0.42, 0.9]`.
Whisper transcription with word timestamps can produce these times.

Tapping a single word still uses the phone voice.

## Files

```
index.html              app shell + tab bar
css/app.css             styles (light + dark)
js/app.js               views: library, reader, review, words, settings
js/data.js              loading texts, tokenizing, glossary lookup
js/store.js             progress in localStorage, backup/restore
js/fsrs.js              spaced-repetition scheduler (FSRS-4.5)
js/speech.js            Spanish text-to-speech
js/syllables.js         syllable + stress display
data/                   library, glossary, texts
sw.js                   offline cache
```

© 2026 Jacob Cooper. See LICENSE.md.
