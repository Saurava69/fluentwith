# Chrome Web Store — Listing copy + permission justifications

Paste these into the matching fields on the Chrome Web Store dashboard
(https://chrome.google.com/webstore/devconsole). Order matches the
form's tabs.

**Version 1.1.0** — updated Dec 2026. See the "What's new in 1.1" section
at the bottom if you're reviewing the delta from 1.0.0.

---

## Tab: Store listing

### Title (max 45 chars)
```
FluentWith: Translate & Learn English
```
> 37 chars. Front-loads the highest-volume search term ("Translate")
> while keeping the brand and the learning angle. Avoids the words
> "Chrome" / "Google" / "extension" which the store discourages in the
> title.

### Summary / short description (max 132 chars)
```
Translate any word or sentence, look up definitions with US/UK audio, translate YouTube captions, and review saved words.
```
> 122 chars. Each clause is a separate, common Chrome Web Store search:
> *translate any sentence*, *English dictionary with audio*, *YouTube
> caption translator*, *flashcard review*. The trailing comma-separated
> rhythm reads as a feature list rather than marketing. YouTube kept in
> the summary because the YouTube caption flow is one of the extension's
> strongest differentiators and a high-volume search term.

### Detailed description (max 16,000 chars)
```
FluentWith helps you understand any English you meet on the web — and turn the words you actually encounter into vocabulary you can speak.

Highlight a word, a phrase, or a whole sentence on any page. A small icon appears next to your selection. Click it.

  • Translate — full word or full sentence into your native language (50+ languages, via MyMemory).
  • Look up — meaning, IPA pronunciation (US + UK with click-to-play audio), part of speech, examples, synonyms, antonyms, and a simpler-worded definition when one exists. Multi-word phrases and idioms are supported too.
  • Save — keep the selection in your FluentWith vocabulary library for spaced-repetition review and AI speaking drills. Signed-in users only; optional.
  • Review — daily flashcard drill right inside the popover. Shows words that are due today with four-option multiple-choice; grade Again / Hard / Good / Easy and the next review is scheduled by the FSRS-7 algorithm (the scheduler Anki Desktop added in 2024).

WORKS ON YOUTUBE
FluentWith reads alongside you on YouTube. Click any word in a caption to look it up — the video pauses, the popover opens, and pressing Esc resumes from the same frame. A small AI icon at the top-right of the caption box translates the entire caption line in one click. Saved captions link back to the exact timestamp, so you can replay the moment you learned the word.

WHO THIS IS FOR
  • English learners (CEFR A2–C1) reading English articles, blogs, documentation, or LinkedIn every day.
  • Anyone watching English-language YouTube — interviews, lectures, news, tutorials — who wants to translate a tricky line without leaving the video.
  • IELTS, TOEFL, and Cambridge candidates banking academic vocabulary as they encounter it in real material.
  • Job-interview candidates capturing professional phrases from articles and posts.
  • Bilingual readers who just want a fast, no-account translator that works on the page they're already on.

WHAT MAKES IT DIFFERENT
Most translation extensions stop at the translation. Most dictionary extensions stop at the definition. FluentWith does both, and goes further:

  • Sentence-level translation — full sentence support, not just single words.
  • Richer look-up — US and UK IPA with audio playback, synonyms, antonyms, a plain-English simple definition when available, part-of-speech-aware disambiguation so "premiered" opens on the verb sense rather than the noun "premier". Multi-word phrases and idioms fall back to Wiktionary when the main dictionary doesn't have them.
  • Click-to-play audio that works everywhere — including on strict-CSP sites like Wikipedia. Audio is fetched by the extension's service worker and played via a data: URL so page-level content policies can't block it.
  • YouTube-native — caption click-to-look-up is purpose-built for video, not a generic webpage scraper.
  • Built-in daily review — spaced-repetition flashcards live inside the popover itself. No separate app required for the drill, though the full review tools stay at fluentwith.com. Uses FSRS-7 scheduling so the intervals adapt to your actual retention.
  • Optional practice loop — when you save a word, FluentWith weaves your saved vocabulary into AI conversation drills at fluentwith.com. The words you actually encountered show up in tomorrow's practice.

You can use the extension purely as a translator and dictionary; the FluentWith account is only required if you want Save and Review.

HOW IT WORKS
  1. Install the extension and open any English webpage or YouTube video.
  2. Select a word, phrase, or sentence — or click a word inside a YouTube caption.
  3. Choose Translate or Look up. Click Save to add it to your library.
  4. Open the Review tab in the popover any time to grade words that are due today.
  5. Visit fluentwith.com for AI conversation drills that reuse your saved vocabulary.

PRIVACY-FORWARD
  • The extension only does anything when you select text or click a caption word. It does not read page content otherwise.
  • Translation requests go directly from your browser to MyMemory. We never see them.
  • Dictionary look-ups go directly to the Free Dictionary API. For phrases and idioms that the main dictionary doesn't cover, a secondary lookup goes to Wiktionary's public REST API. We never see either call.
  • Audio pronunciation files are proxied through the extension's own service worker — the extension fetches the MP3 from the Free Dictionary's media host and plays it locally. This is a technical workaround for strict-CSP pages that would otherwise block the audio; the request still goes only to the dictionary host, no third party is involved.
  • Only the Save, Review, and Look-up-for-signed-in-users actions talk to fluentwith.com. Save and Review require the user's personal access token. Signed-in users additionally get server-enhanced look-ups (richer synonyms, cached definitions); signed-out users get the public-API path only.
  • Authentication uses a personal access token you generate at fluentwith.com/account/extension. Stored locally in chrome.storage.local; never synced. Revocable any time.
  • No analytics. No tracking. No remote code. The bundle on the Chrome Web Store is built reproducibly from the public source repository at https://github.com/Saurava69/FluentWithExtension (MIT licence).

REQUIREMENTS
  • Chrome 120+. All features work on this version or later.
  • A FluentWith account is optional. It's required for Save, Review, and the server-enhanced look-up path.

KNOWN LIMITATIONS
  • Google Docs renders text in a <canvas>, so the browser's selection API can't read it. The icon won't appear there.
  • Embedded iframes (e.g., the Gmail compose window) aren't covered in v1.
  • Streaming services that render captions inside a <video> shadow root (Disney+ Hotstar, Coursera, Udemy, and similar) are silent for now — the cue text is not visible to extensions in that mode. YouTube is fully supported.

LICENCE & SOURCE
The extension's source code is publicly readable on GitHub at https://github.com/Saurava69/FluentWithExtension under the MIT licence. Reproducible builds — the Chrome Web Store bundle is built from this exact source.

SUPPORT
support@fluentwith.com
```

### Category
- Primary: **Education**
- (Secondary, optional): **Workflow & Planning**

> Per Chrome Web Store category descriptions, **Education** explicitly
> covers "language learning, note-taking, teaching aids" — that's us.
> The legacy "Productivity" category was retired mid-2023 and split
> across Education / Functionality & UI / Tools / Workflow & Planning;
> Education is the correct primary for a language-learning extension.

### Language
- English (en)

### Search keywords (for our own SEO reference — the store doesn't have a tags field, but these are the queries the title + summary + description should cover)
- translate webpage
- translate any sentence
- english dictionary extension
- dictionary with pronunciation
- us uk pronunciation
- youtube caption translator
- youtube subtitle translator
- learn english from youtube
- vocabulary builder
- english flashcards
- daily flashcards
- spaced repetition english
- fsrs flashcards

---

## Tab: Privacy practices

### Single purpose statement
```
This extension helps users understand the English they encounter on the web — by translating words and sentences, looking up dictionary definitions with pronunciation audio, and (optionally) saving selections to the user's FluentWith account for spaced-repetition flashcard review inside the extension.
```

> Note for review: every action of the extension is anchored in the
> single user intent of *understanding and remembering the English the
> user is currently reading or watching*. Translate, Look up, Save, and
> Review are all triggered from the same surface (the popover that
> opens from the selection icon). They are not separate products — they
> are the same product offering different ways to resolve the same
> question: "what does this mean, and will I remember it tomorrow?"

### Permission justifications

For each permission and host_permission in `manifest.json`, paste the
matching paragraph below.

#### Permission: `storage`
```
The extension stores: (1) the user's optional personal access token, used to authenticate Save, Review, and server-enhanced Look-up requests to fluentwith.com; (2) the user's preferred translation language; (3) the user's pronunciation accent preference (US / UK / both); (4) a small cache of recent dictionary look-ups and audio files; (5) feature-toggle preferences (auto-save on look-up, show simpler definition, YouTube caption translate icon, YouTube Practice button). All of this lives in chrome.storage.local on the user's device and is never synced to Chrome Sync. Without `storage`, the extension cannot remember the user's chosen translation language, accent preference, or whether they have connected a FluentWith account.
```

#### Host permission: `https://api.dictionaryapi.dev/*`
```
Two flows touch this host:

(1) The "Look up" action calls the Free Dictionary API (a public, no-account dictionary service) to fetch definitions, IPA pronunciations, parts of speech, example sentences, synonyms, and antonyms for the word the user has selected. This call is initiated only when the user clicks Look up on their selection or clicks a word in a YouTube caption.

(2) The audio playback path. When the user clicks a US or UK pronunciation button in the look-up panel, the extension's service worker fetches the MP3 file from the Free Dictionary's own media subpath (api.dictionaryapi.dev/media/pronunciations/en/<word>-{us,uk}.mp3) and plays it as a data: URL in the content script. This is a technical workaround for pages like Wikipedia whose Content-Security-Policy blocks the content script from fetching cross-origin media directly. The audio host is the same host as the dictionary API; no third party is involved. The fetched file is cached per-URL for the session and capped at 500 KB with a 5-second timeout.
```

#### Host permission: `https://api.mymemory.translated.net/*`
```
The "Translate" action calls MyMemory (a free translation service) to translate the user's selected word or full sentence into their preferred native language. This call is initiated only when the user clicks Translate, and only the selected text plus a target-language code is transmitted — no surrounding page content.
```

#### Host permission: `https://fluentwith.com/*`
```
Three distinct flows touch this host, all gated on the user being signed in:

(1) Server-enhanced Look-up. When the user looks up a word while signed in, the extension additionally queries fluentwith.com/api/ext/lookup, which returns a richer definition snapshot (POS-aware ranking, Wiktionary fallback for multi-word phrases and idioms, cached results for frequently-looked-up words). The selected text (capped at ~250 chars) and the user's access token are sent. When the user is signed out, this call is skipped and the extension uses only the direct Free Dictionary API path.

(2) The optional "Save" action sends the user's selection (plus the surrounding sentence, page URL, and page title) to the user's authenticated account on fluentwith.com so the saved word appears in their vocabulary library for later spaced-repetition review. The popup also reads the user's recent saves and the email associated with the access token. All requests carry the personal access token from chrome.storage.local. This call is initiated only when the user clicks Save (or when the popup is opened).

(3) The Review tab. When the user opens the Review tab inside the popover, the extension fetches the next word due for review from fluentwith.com/api/ext/review/next, displays a 4-option multiple-choice drill, and submits the user's grade back to fluentwith.com/api/ext/review/<id>/grade. The server applies the FSRS-7 spaced-repetition scheduler and returns the next due date. The Review tab shows an empty state when the user is signed out — no data is transmitted in that case.

Translate and the public Look-up path never touch fluentwith.com — they go directly from the browser to MyMemory and the Free Dictionary API respectively.
```

#### Host permission: `https://en.wiktionary.org/*` (via server, not direct from the extension)
```
The extension itself does NOT request Wiktionary directly — this host does not appear in manifest.json. The Wiktionary fallback for multi-word phrases and idioms runs server-side on fluentwith.com when the user is signed in and looking up a phrase the main dictionary doesn't cover. This is noted here only for transparency about the data path; no browser-origin request to wiktionary.org is made.
```

#### Host permission / content script match pattern: `<all_urls>`
```
The content script runs on all URLs so the floating selection icon can appear on any webpage when the user selects text. We cannot know in advance which sites our learners read English on — articles, documentation, blogs, language-learning sites, social platforms — so the script needs broad match coverage. The script does NOT read page content unless the user has actively selected text or clicked a caption word, and it does NOT send any data anywhere until the user explicitly clicks Translate, Look up, or Save. The icon and popover are rendered inside a closed Shadow DOM mounted on documentElement so page CSS cannot leak into our UI and the host page cannot reach into our popover via element.shadowRoot.

The web_accessible_resources block declares the JS chunks the MV3 content-script loader (a small page-world stub) imports via chrome.runtime.getURL — React, our Popover, the theme bundle, and so on. These are the same chunks the content script itself runs; declaring them in WAR is required by CRXJS's MV3 architecture (the page-world loader cannot import chrome-extension:// URLs that aren't web-accessible). The chunks contain no secrets, no credentials, no network endpoints — they're the same minified bundle anyone can build from the public source. They are not data-collection surfaces.
```

#### Content script match pattern: `https://*.youtube.com/*`
```
Two YouTube-specific content scripts run only on youtube.com and m.youtube.com. The first surfaces a "Practice" affordance on watch pages so the user can open the current video in FluentWith's video-practice mode (opt-in; off by default in v1.1 — the user turns it on in Options). The second enables the caption-aware features described in the listing: clicking a word inside a YouTube caption pauses the video and opens the look-up popover; an AI icon at the top-right of the caption translates the whole line via MyMemory. These scripts read only caption-element text and the current playback time when the user interacts with a caption — they do not read video metadata, watch history, or any other YouTube account data.
```

### Are you collecting or using user data?
**Yes.**

#### Categories of data the extension collects (check all that apply)
- ✅ **Authentication information** — the optional personal access token (`flw_…`) the user pastes into Options; stored in chrome.storage.local. Used to authenticate Save, Review, and server-enhanced Look-up requests to fluentwith.com.
- ✅ **Website content** — the user's selected text, the surrounding sentence, the page URL, and the page title — sent to fluentwith.com when the user clicks Save. The selected text alone (no surrounding context, no URL) is also sent to fluentwith.com/api/ext/lookup when the user looks up a word while signed in. Translation requests carry only the selected text (no URL, no page context) and go to MyMemory directly.
- ❌ Personally identifiable information (no name / address / phone)
- ❌ Health information
- ❌ Financial / payment information
- ❌ Personal communications
- ❌ Location
- ❌ Web history (we never see which pages the user visits — only the URL of the page the user is actively saving from, and only at save time)
- ❌ User activity (we never log clicks / scrolls / typing)

#### Disclosure certifications
- ✅ I do not sell or transfer user data to third parties, apart from the approved use cases.
- ✅ I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- ✅ I do not use or transfer user data to determine creditworthiness or for lending purposes.

### Privacy policy URL
```
https://fluentwith.com/privacy
```
> The privacy page contains a dedicated "Browser extension" section
> covering exactly what the extension does and doesn't transmit.

---

## Tab: Distribution

### Visibility
**Public** (already published as Public in 1.0.0; keep as-is for 1.1.0).

### Geographic distribution
**All regions** (keep whatever 1.0.0 is set to).

### Pricing
**Free**.

---

## Required upload assets — quick reference

| Asset | Size | Required? | Status |
|---|---|---|---|
| Extension ZIP | ≤10 MB | ✅ Yes | `npm run build && npm run zip` produces `fluentwith-ext-1.1.0.zip` |
| Store icon (square PNG) | 128×128 | ✅ Yes | Reuse `extension/icons/128.png` — unchanged from 1.0.0 |
| Screenshot 1 | 1280×800 or 640×400 | ✅ Yes (1+) | **Re-capture** — the popover UI changed significantly in 1.1 (dual-accent audio row, Review tab, synonyms/antonyms chips). Old 1.0.0 screenshots are misleading. |
| Screenshots 2–5 | 1280×800 or 640×400 | Recommended | Re-capture. See SCREENSHOT_BRIEF.md for shot list. |
| Small promo tile | 440×280 | Recommended | Keep 1.0.0 tile if the brand hasn't changed. |
| Marquee promo tile | 1400×560 | Optional | Skip. |

---

## After publishing

Updates to an already-published extension typically review in **under
24 hours** (first submissions take 1–7 days). The store keeps the old
1.0.0 version live while 1.1.0 is in review — users aren't interrupted.

If 1.1.0 is rejected, the public listing stays on 1.0.0 and you fix
and resubmit. The version number stays 1.1.0 on resubmit; just upload
a new zip to the same draft.

---

## What's new in 1.1 — delta from the published 1.0.0

This section exists so a reviewer comparing versions can see what
genuinely changed (and why some 1.0.0 features were deliberately
removed). Not part of the user-facing listing.

### Removed
- **Explain tab.** The on-device Chrome Prompt API tab was removed in
  late 2026. The Prompt API's availability signal proved unreliable in
  production (silently absent on many Chrome 138+ installs), the UX
  felt redundant with Translate for sentence-level use, and the
  server-fallback path added an "is-the-user-signed-in" decision tree
  that confused new users. Net: the tab is gone. The look-up panel's
  "simple definition" toggle now covers the "give me plainer English"
  use case for words, without needing a second tab.
- **Direct MP3 fetch from content scripts.** Replaced with service-worker
  proxy (see new behaviour below).

### Added
- **Review tab in the popover.** Daily flashcard drill — multiple-choice
  with 4 WordNet-derived distractors, FSRS-7 grading (Again / Hard /
  Good / Easy), done state. Previously required opening fluentwith.com;
  now works entirely inside the popover. Requires sign-in.
- **US + UK pronunciation row.** Look-up now shows up to two accent
  badges with IPA and click-to-play audio. User can set a default
  accent in Options (US, UK, or both).
- **Phrase and idiom look-ups.** Selections up to 6 words long now
  classify as "word" kind and route through the server's multi-provider
  lookup fan-out (Free Dictionary → WordNet → Wiktionary). Previously
  limited to single-word selections.
- **Synonyms and antonyms.** Rendered as chip rows below the primary
  definition when the dictionary provides them.
- **Service-worker audio proxy.** MP3 files are fetched by the SW and
  served to the content script as data: URLs. Fixes audio on sites
  with strict `default-src` CSPs (Wikipedia, Reader Mode, many news
  outlets). SW host whitelist limits the fetch to api.dictionaryapi.dev.
- **Auto-save on look-up (opt-in).** Users can toggle "automatically
  save every word I look up" in Options. Off by default.
- **Dedup + dedup-aware footer.** The popover checks whether the user
  already saved this word and shows a Saved pill + Remove link rather
  than a Save button.
- **First-use tutorial overlay.** Shown once on first popover open.
- **POS-aware disambiguation on look-up.** compromise lemmatizes the
  selection with a POS tag ("premiered" → verb "premiere"); the hint
  is threaded through the dictionary parsers so the right sense ranks
  first.
- **FSRS-7 scheduler** (server side; replaces SM-2). The extension's
  Review tab talks to FSRS endpoints; users with existing SM-2 review
  history were migrated in-place on the server (stability ≈
  interval_days, difficulty from ease; see server migrations 0015/0016).

### Changed
- **YouTube Practice button is now off by default.** Previous default
  injected a "Practice this video" button on every YouTube watch page,
  which was intrusive. Users who want it turn it on in Options.
- **Translate tab** stayed but is now lazy — the translation request
  fires only when the user actually opens the Translate tab, not on
  every look-up.
- **manifest.json version**: 1.0.0 → 1.1.0.
- **manifest.json description** updated to match new feature set.

### Unchanged
- Permissions (`storage` only) — same as 1.0.0.
- Host permissions (`api.dictionaryapi.dev`, `api.mymemory.translated.net`,
  `fluentwith.com`) — same as 1.0.0. No new hosts.
- Content-Security-Policy — same as 1.0.0.
- Icons — same files.
- MV3 architecture, Shadow DOM isolation, bearer-token auth — all unchanged.
