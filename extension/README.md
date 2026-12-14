# FluentWith — Browser Extension

Understand any English you read or watch on the web. Translate any
word or sentence, look up definitions with US/UK pronunciation audio,
translate YouTube captions, and (optionally) save selections to your
[FluentWith](https://fluentwith.com) account for spaced-repetition
practice — reviewed inside the popover itself via FSRS-7 flashcards.

Source: https://github.com/Saurava69/FluentWithExtension · MIT licence ·
Reproducible builds — the bundle on the Chrome Web Store is built from
this repository.

## What it does

- **Translate** any word *or full sentence* into your native language
  using MyMemory (free, no API key, 50+ languages).
- **Look up** any English word, phrase, or idiom using the Free
  Dictionary API, with WordNet and (for multi-word phrases) Wiktionary
  as fallbacks — meaning, IPA, part of speech, examples, synonyms,
  antonyms, plus a plainer-worded "simple definition" when one exists.
- **Hear it** — US and UK pronunciation audio with click-to-play.
  The MP3 is proxied through the extension's service worker and
  served as a `data:` URL so it works on strict-CSP pages like
  Wikipedia (pure content-script `<audio>` playback is blocked there).
- **Save** (optional, requires a FluentWith account) so the words you
  encounter while browsing flow into spaced-repetition flashcards and
  AI speaking drills at fluentwith.com.
- **Review** your saved words directly inside the popover. The Review
  tab shows cards that are due today with a 4-option multiple-choice
  drill (WordNet-derived distractors) and Again / Hard / Good / Easy
  grading. The server applies the FSRS-7 scheduler and returns the
  next due date.
- **Click any word in a YouTube caption** to look it up. The video
  pauses on click and the lookup popover opens immediately. Close it
  (Esc / outside-click / X) and the video resumes from where it
  paused, unless you had paused it yourself before clicking. Saved
  words link back to the exact timestamp so the flashcard can replay
  the moment you learned the word.
- **Translate the whole caption** at any time. A small AI icon (the
  FluentWith mark) sits at the top-right of the caption box; one
  click pauses the video and opens the Translate tab on the whole
  cue. Clicking on the whitespace between words inside the caption
  does the same thing, so you can always reach a translation in one
  tap.

## Supported video sites

Caption click-to-lookup + the AI icon work on **YouTube** today
(`youtube.com`, `m.youtube.com`).

The architecture (`src/lib/playerAdapters.ts`) is adapter-shaped:
adding a new site is one new entry plus one manifest match-pattern.
Earlier branches shipped Netflix / Disney+ / Hulu / Prime Video /
Vimeo / Hotstar adapters, but each had its own quirks
(non-functional deeplinks, captions inside user-agent shadow roots,
anti-bot DOM mangling) that made the experience unreliable. Those
adapters will come back after a per-site reliability pass; for now
the extension keeps a tight scope of "YouTube, well done" rather
than "many sites, flaky".

**Sites that won't work — and why.** Some streaming services
(notably **Disney+ Hotstar**, plus a long tail of LMS / course
players like Coursera and Udemy) ship captions as native HTML5
`TextTrack` cues rendered through Shaka Player or another adapter
into the `<video>` element's user-agent shadow root. Cue text in
that mode is invisible to scripts running on the page — we can't
query it, click it, or compute a bounding rect for the AI icon.
The extension is silent on those pages.

## Install (development)

```sh
cd extension
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions`.
2. Toggle **Developer mode** (top-right).
3. Click **Load unpacked** and select `extension/dist`.

Open the extension's Options page (puzzle icon → FluentWith → Details →
Extension options) and paste a personal access token from your account
page at `/account/extension`.

## Connecting to FluentWith

The save flow uses a **personal access token**, not your account
cookies, so the extension never sees your login.

1. Sign into [FluentWith](https://fluentwith.com).
2. Visit `/account/extension` and click **Generate token**.
3. Copy the `flw_…` value (shown once).
4. Paste it into the extension's Options.
5. Click **Verify**. You should see your email confirmed.

Tokens are revocable from the same `/account/extension` page.

If you self-host FluentWith locally, the extension defaults to
`http://localhost:3000`. Override that in Options → API base override.
On the server side, set `EXTENSION_ALLOWED_ORIGINS` in `.env.local` to
`chrome-extension://<your-extension-id>` (find the ID at
`chrome://extensions` after loading unpacked).

## Privacy

What stays on your device:

- **Translations** (MyMemory) and public **lookups** (Free Dictionary)
  go from the extension's service worker directly to those services.
  No FluentWith server involvement.
- Your access token lives only in `chrome.storage.local` (not synced).

What goes to fluentwith.com (and only when you're signed in):

- **Server-enhanced look-up.** When you look up a word while signed in,
  the extension additionally queries `/api/ext/lookup` for a richer
  snapshot (POS-aware ranking, Wiktionary fallback for multi-word
  phrases, cached definitions for frequently-looked-up words). Only
  the selected text and your access token are sent. If you're signed
  out, this call is skipped and the extension uses only the direct
  Free Dictionary API path.
- **Save.** When you click Save, the selected text, the surrounding
  sentence, the page URL, and the page title go to fluentwith.com so
  the saved word appears in your vocabulary library.
- **Review.** When you open the Review tab, the extension fetches the
  next due word from `/api/ext/review/next` and sends your grade back
  to `/api/ext/review/<id>/grade`. The server applies the FSRS-7
  scheduler.

Saved items and review history are scoped to your user account.

## Known limitations

- **Google Docs** renders text in a `<canvas>`, so the browser's
  selection API doesn't give us real text. The extension can't see
  what you've selected there.
- **iframes** are off in v1 (`all_frames: false`) — Gmail's compose
  window, embedded readers, etc. don't get the chip.
- **Native HTML5 `<track>` captions** aren't supported (see "Supported
  video sites" above). If a page uses a custom caption renderer that
  isn't in our adapter list, the AI icon won't appear; please open an
  issue with the URL and we'll add it.
- **Picture-in-picture** captions render in a separate browser
  window we can't reach; click-to-look-up only works on the main
  watch page. Theatre mode and full-screen are fine.

## Architecture

- `src/content/` — selection observer, Shadow-DOM mount, the floating
  chip and popover (used on every page).
- `src/content/youtube.ts` — small icon-only "Practice" button on YT
  watch pages that opens the video in FluentWith's video practice
  mode. Hidden in fullscreen.
- `src/content/captions.tsx` — site-agnostic caption interaction:
  click-any-word-to-look-up, AI icon for whole-cue Translate. Reads
  the per-site selectors and metadata scrapers from the adapter
  registry below.
- `src/lib/playerAdapters.ts` — registry of `PlayerAdapter` entries.
  Ships with YouTube only today; the interface is shaped so adding
  a site is one new entry plus one manifest match-pattern.
- `src/background/` — service worker that proxies network calls (Free
  Dictionary, MyMemory, FluentWith `/api/ext/*`). One place for retries
  and caching.
- `src/popup/` — toolbar action UI: recently saved, links to Options
  and the FluentWith app.
- `src/options/` — token paste/verify, behavior toggles, privacy info.
- `src/lib/` — shared types, message envelope, storage wrappers, API
  clients, the SW-routed audio helper (`audio.ts`).

The popover lives in a Shadow DOM mounted on `documentElement` so page
CSS can't bleed into it and SPA route changes don't unmount it.

## Building a release zip

```sh
npm run build
npm run zip
# → fluentwith-ext-1.1.0.zip
```

Upload as a GitHub release asset.
