# Chrome Web Store — Listing copy + permission justifications

Paste these into the matching fields on the Chrome Web Store dashboard
(https://chrome.google.com/webstore/devconsole). Order matches the
form's tabs.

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
Translate any word or sentence, explain YouTube captions, look up definitions, and save what's worth practicing.
```
> 111 chars. Each clause is a separate, common Chrome Web Store search:
> *translate any sentence*, *YouTube captions*, *English dictionary*,
> *practice vocabulary*. The trailing comma-separated rhythm reads as
> a feature list rather than marketing.

### Detailed description (max 16,000 chars)
```
FluentWith helps you understand any English you meet on the web — and turn the words you actually encounter into vocabulary you can speak.

Highlight a word, a phrase, or a whole sentence on any page. A small icon appears next to your selection. Click it.

  • Translate — full word or full sentence into your native language (50+ languages, via MyMemory).
  • Look up — meaning, IPA pronunciation, part of speech, examples (via the public Free Dictionary API).
  • Explain — a plain-English paraphrase. Primary path uses Chrome's built-in on-device AI (Chrome 138+) — nothing leaves your computer when on-device runs. If your browser doesn't support on-device AI and you're signed into FluentWith, Explain falls back to a server-side model. If neither path is available (no on-device AI and not signed in), the Explain tab is hidden silently.
  • Save (optional) — keep the selection in your FluentWith vocabulary library for spaced-repetition review and AI speaking drills.

WORKS ON YOUTUBE
FluentWith reads alongside you on YouTube. Click any word in a caption to look it up — the video pauses, the popover opens, and pressing Esc resumes from the same frame. A small AI icon at the top-right of the caption box translates or explains the entire line in one click. Saved captions link back to the exact timestamp, so you can replay the moment you learned the word.

WHO THIS IS FOR
  • English learners (CEFR A2–C1) reading English articles, blogs, documentation, or LinkedIn every day.
  • Anyone watching English-language YouTube — interviews, lectures, news, tutorials — who wants to translate or explain a tricky line without leaving the video.
  • IELTS, TOEFL, and Cambridge candidates banking academic vocabulary as they encounter it in real material.
  • Job-interview candidates capturing professional phrases from articles and posts.
  • Bilingual readers who just want a fast, no-account translator that works on the page they're already on.

WHAT MAKES IT DIFFERENT
Most translation extensions stop at the translation. Most dictionary extensions stop at the definition. FluentWith does both, and goes further:

  • Sentence-level translation — full sentence support, not just single words.
  • On-device explanation — the Explain action runs locally via Chrome's Prompt API. No server roundtrip, no rate limits.
  • YouTube-native — caption click-to-look-up is purpose-built for video, not a generic webpage scraper.
  • Optional practice loop — when you save a word, FluentWith schedules spaced-repetition reviews (SM-2) and weaves your saved vocabulary into AI conversation drills at fluentwith.com. The words you actually encountered show up in tomorrow's practice.

You can use the extension purely as a translator and dictionary; the FluentWith account is only required if you want the practice loop.

HOW IT WORKS
  1. Install the extension and open any English webpage or YouTube video.
  2. Select a word or sentence — or click a word inside a YouTube caption.
  3. Choose Translate, Look up, or Explain.
  4. (Optional) Sign into FluentWith and click Save to send the word to your practice library.
  5. Open fluentwith.com to review your saved vocabulary in flashcards and AI speaking drills.

PRIVACY-FORWARD
  • The extension only does anything when you select text or click a caption word. It does not read page content otherwise.
  • Translation requests go directly from your browser to MyMemory. We never see them.
  • Dictionary look-ups go directly to the Free Dictionary API. We never see them.
  • Explain — on-device path: when your browser supports Chrome's built-in Prompt API (Chrome 138+), the explanation is generated entirely on your computer. Nothing leaves your device for this path.
  • Explain — server fallback: when your browser doesn't support on-device AI AND you are signed into FluentWith, Explain falls back to a server-side model. The selected text (capped at 600 chars) is sent to fluentwith.com along with your access token. The fallback is only attempted when the on-device path is unavailable. If you are not signed in and on-device is unavailable, the Explain tab is hidden silently — we never silently exfiltrate text to the server.
  • Only the Save action and the Explain server-fallback talk to fluentwith.com. Save is opt-in (you click Save) and sends the selection, the surrounding sentence, the page URL, and the page title (plus the timestamped video URL when saved from a YouTube caption).
  • Authentication uses a personal access token you generate at fluentwith.com/account/extension. Stored locally in chrome.storage.local; never synced. Revocable any time.
  • No analytics. No tracking. No remote code. The bundle on the Chrome Web Store is built reproducibly from the public source repository at https://github.com/Saurava69/FluentWithExtension (MIT licence).

REQUIREMENTS
  • Chrome 120+. Translate, Look up, and Save work everywhere.
  • Explain prefers Chrome 138+ with on-device AI enabled (entirely on-device, no server). If your browser doesn't support on-device AI but you're signed into FluentWith, Explain falls back to a server-side model. If neither is available, the Explain tab is hidden silently.
  • A FluentWith account is optional. It's required for Save + practice, and for the Explain server-fallback when your browser can't do on-device AI.

KNOWN LIMITATIONS
  • Google Docs renders text in a <canvas>, so the browser's selection API can't read it. The icon won't appear there.
  • Embedded iframes (e.g., the Gmail compose window) aren't covered in v1.
  • Streaming services that render captions inside a `<video>` shadow root (Disney+ Hotstar, Coursera, Udemy, and similar) are silent for now — the cue text is not visible to extensions in that mode. YouTube is fully supported.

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
- youtube caption translator
- youtube subtitle translator
- learn english from youtube
- on-device ai translator
- vocabulary builder
- english flashcards
- spaced repetition english

---

## Tab: Privacy practices

### Single purpose statement
```
This extension helps users understand English text on any webpage — by translating words and sentences, looking up dictionary definitions, explaining lines from YouTube captions on-device, and (optionally) saving selections to the user's FluentWith account for spaced-repetition practice.
```

> Note for review: every action of the extension is anchored in the
> single user intent of *understanding the English the user is
> currently reading or watching*. Translate, Look up, Explain, and
> Save are all triggered by the same gesture (selecting text or
> clicking a caption word) and present in the same surface (the
> popover that opens from the selection icon). They are not separate
> products — they are the same product offering different ways to
> resolve the same question: "what does this mean?"

### Permission justifications

For each permission and host_permission in `manifest.json`, paste the
matching paragraph below.

#### Permission: `storage`
```
The extension stores: (1) the user's optional personal access token, used to authenticate Save requests to fluentwith.com; (2) the user's preferred translation language; (3) a small cache of recent saves shown in the popup; (4) an optional API base override for self-hosted deployments. All of this lives in chrome.storage.local on the user's device and is never synced to Chrome Sync. Without `storage`, the extension cannot remember the user's chosen translation language between page loads or whether they have connected a FluentWith account.
```

#### Host permission: `https://api.dictionaryapi.dev/*`
```
The "Look up" action calls the Free Dictionary API (a public, no-account dictionary service) to fetch definitions, IPA pronunciations, parts of speech, and example sentences for the word the user has selected. This call is initiated only when the user clicks Look up on their selection.
```

#### Host permission: `https://api.mymemory.translated.net/*`
```
The "Translate" action calls MyMemory (a free translation service) to translate the user's selected word or full sentence into their preferred native language. This call is initiated only when the user clicks Translate, and only the selected text plus a target-language code is transmitted — no surrounding page content.
```

#### Host permission: `https://fluentwith.com/*`
```
Two distinct flows touch this host:

(1) The optional "Save" action sends the user's selection (plus the surrounding sentence, page URL, and page title) to the user's authenticated account on fluentwith.com so the saved word appears in their vocabulary library for later spaced-repetition practice. The popup also reads the user's recent saves and the email associated with the access token. All requests carry the personal access token from chrome.storage.local. This call is initiated only when the user clicks Save (or when the popup is opened).

(2) The Explain server-fallback. Explain primarily uses Chrome's built-in on-device Prompt API (Chrome 138+), which generates the paraphrase entirely on the user's device with no network call. When the on-device API is unavailable AND the user is signed into FluentWith, the extension falls back to a server-side model: the selected text (capped at 600 characters) is sent to fluentwith.com/api/ext/lookup with the access token, and the server returns a short paraphrase. The fallback is never used when the on-device path is working, and is never used when the user is not signed in (in that case the Explain tab is hidden silently). This is the only path where Explain text leaves the user's device.

Translate and Look up never touch fluentwith.com — they go directly from the browser to MyMemory and the Free Dictionary API respectively.
```

#### Host permission / content script match pattern: `<all_urls>`
```
The content script runs on all URLs so the floating selection icon can appear on any webpage when the user selects text. We cannot know in advance which sites our learners read English on — articles, documentation, blogs, language-learning sites, social platforms — so the script needs broad match coverage. The script does NOT read page content unless the user has actively selected text or clicked a caption word, and it does NOT send any data anywhere until the user explicitly clicks Translate, Look up, Explain, or Save. The icon and popover are rendered inside a closed Shadow DOM mounted on documentElement so page CSS cannot leak into our UI and the host page cannot reach into our popover via element.shadowRoot.

The web_accessible_resources block declares the JS chunks the MV3 content-script loader (a small page-world stub) imports via chrome.runtime.getURL — React, our Popover, the theme bundle, and so on. These are the same chunks the content script itself runs; declaring them in WAR is required by CRXJS's MV3 architecture (the page-world loader cannot import chrome-extension:// URLs that aren't web-accessible). The chunks contain no secrets, no credentials, no network endpoints — they're the same minified bundle anyone can build from the public source. They are not data-collection surfaces.
```

#### Content script match pattern: `https://*.youtube.com/*`
```
Two YouTube-specific content scripts run only on youtube.com and m.youtube.com. The first surfaces a "Practice" affordance on watch pages so the user can open the current video in FluentWith's video-practice mode. The second enables the caption-aware features described in the listing: clicking a word inside a YouTube caption pauses the video and opens the look-up popover; an AI icon at the top-right of the caption translates or explains the whole line. These scripts read only caption-element text and the current playback time when the user interacts with a caption — they do not read video metadata, watch history, or any other YouTube account data.
```

### Are you collecting or using user data?
**Yes.**

#### Categories of data the extension collects (check all that apply)
- ✅ **Authentication information** — the optional personal access token (`flw_…`) the user pastes into Options; stored in chrome.storage.local. Used to authenticate Save, whoami, and the Explain server-fallback requests to fluentwith.com.
- ✅ **Website content** — the user's selected text, the surrounding sentence, the page URL, and the page title — sent to fluentwith.com when the user clicks Save. The selected text alone (capped at 600 chars, no surrounding context) is also sent to fluentwith.com when the Explain server-fallback fires (when on-device AI is unavailable AND the user is signed in). Translation requests carry only the selected text (no URL, no page context) and go to MyMemory directly.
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
**Public** (or **Unlisted** for a soft launch — same review process).

### Geographic distribution
**All regions** (or whichever you want).

### Pricing
**Free**.

---

## Required upload assets — quick reference

| Asset | Size | Required? | Status |
|---|---|---|---|
| Extension ZIP | ≤10 MB | ✅ Yes | `npm run build && npm run zip` produces `fluentwith-ext-1.0.0.zip` |
| Store icon (square PNG) | 128×128 | ✅ Yes | Reuse `extension/icons/128.png` |
| Screenshot 1 | 1280×800 or 640×400 | ✅ Yes (1+) | Need to capture — see SUBMISSION.md |
| Screenshots 2–5 | 1280×800 or 640×400 | Recommended | Need to capture |
| Small promo tile | 440×280 | Recommended | Need to design |
| Marquee promo tile | 1400×560 | Optional | Skip for v1 |

---

## After publishing

The store keeps a public URL of your listing (you can share it before
review completes). First reviews typically take 1–7 days. If rejected,
you'll get a specific reason; address it and resubmit (the version stays
the same; just upload a new zip).

Updates after the first publish are usually faster (often <24h).
