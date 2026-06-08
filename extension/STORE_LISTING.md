# Chrome Web Store — Listing copy + permission justifications

Paste these into the matching fields on the Chrome Web Store dashboard
(https://chrome.google.com/webstore/devconsole). Order matches the
form's tabs.

---

## Tab: Store listing

### Title (max 45 chars)
```
FluentWith — Save Words for English Practice
```
> 44 chars. Includes the brand + the function. Avoids the words
> "Chrome" / "Google" / "extension" which the store discourages in the
> title.

### Summary / short description (max 132 chars)
```
Look up, translate, and save words from any webpage. Practice them later in your FluentWith English speaking sessions.
```
> 124 chars. One sentence, action-first.

### Detailed description (max 16,000 chars)
```
FluentWith helps you turn the English you read every day into the English you can actually speak.

Highlight any word or sentence on any webpage. The extension shows you:

  • Definition — meaning, IPA pronunciation, part of speech, examples (via the public Free Dictionary API).
  • Translation — the meaning in your native language (via MyMemory).
  • Plain-language explanation — generated on your device using Chrome's built-in on-device AI (Chrome 138+).

Then click Save. The word is added to your FluentWith library, where it joins everything else you save from videos, articles, and conversations. You practice them on fluentwith.com using flashcards, conversation drills, and AI speaking sessions that adapt to the words you actually encountered — not a generic word list.

WHO THIS IS FOR
  • English learners (CEFR B1–C1) who read English on the web every day.
  • IELTS / TOEFL / interview candidates who want to bank phrases as they encounter them.
  • Anyone who has tried "save words for later" tools and forgotten to ever review them — FluentWith automatically schedules reviews and works the words into speaking practice.

HOW IT WORKS
  1. Install the extension and open any webpage.
  2. Select a word or sentence. A small chip appears.
  3. Click for definition, translation, or explain.
  4. Click Save to send the word to your FluentWith account.
  5. Open fluentwith.com to practice — speaking, flashcards, drills.

PRIVACY-FORWARD
  • The extension only does anything when you select text. It does not read page content otherwise.
  • Look-ups go directly from your browser to the dictionary / translation service. We never see them.
  • Explain runs entirely on your device.
  • Only the Save action sends the word + surrounding sentence + page URL + page title to fluentwith.com, and only when you click Save.
  • Authentication uses a personal access token you generate at fluentwith.com/account/extension. Stored locally in chrome.storage.local; never synced. Revocable any time.
  • No analytics. No tracking. No remote code. The bundle on the Chrome Web Store is built from the public source repository.

REQUIREMENTS
  • A free FluentWith account (required only for the Save feature; look-up and translate work without one).
  • Chrome 120+. The "Explain" tab requires Chrome 138+ with on-device AI; if your version doesn't support it, the rest of the extension still works.

KNOWN LIMITATIONS
  • Google Docs renders text in a <canvas>, so the browser's selection API can't read it. The chip won't appear there.
  • Embedded iframes (e.g., the Gmail compose window) aren't covered in v1.

LICENCE & SOURCE
The extension's source code is publicly readable. We commit reproducible builds.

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

---

## Tab: Privacy practices

### Single purpose statement
```
This extension lets users look up, translate, and save words or sentences from any webpage for English speaking practice on fluentwith.com.
```

### Permission justifications

For each permission and host_permission in `manifest.json`, paste the
matching paragraph below.

#### Permission: `storage`
```
The extension stores a personal access token (used to authenticate save requests to fluentwith.com), the user's recent saves cache for the popup, and a small settings object (API base override, language preference). All of this is stored in chrome.storage.local on the user's device and is never synced to Chrome Sync. Without `storage`, the extension cannot remember whether the user has connected their FluentWith account.
```

#### Host permission: `https://api.dictionaryapi.dev/*`
```
The "Look up" action calls the Free Dictionary API (a public, no-account dictionary service) to fetch definitions, IPA pronunciations, parts of speech, and example sentences for the word the user has selected. This call is initiated only when the user clicks Look up.
```

#### Host permission: `https://api.mymemory.translated.net/*`
```
The "Translate" action calls MyMemory (a free translation service) to translate the user's selection into their preferred native language. This call is initiated only when the user clicks Translate.
```

#### Host permission: `https://fluentwith.com/*`
```
The "Save" action sends the user's selection (plus the surrounding sentence, page URL, and page title) to the user's authenticated account on fluentwith.com so the saved word appears in their practice library. The popup also reads the user's recent saves and the email associated with the access token. All requests carry the personal access token from chrome.storage.local. This call is initiated only when the user clicks Save (or when the popup is opened).
```

#### Host permission: `<all_urls>` (content script match pattern)
```
The content script runs on all URLs so the floating "look up / translate / save" chip can appear on any webpage when the user selects text. The script does NOT read page content unless the user has actively selected text, and it does NOT send any data anywhere until the user explicitly clicks Look up, Translate, or Save. The chip itself is rendered inside a Shadow DOM mounted on documentElement so page CSS cannot leak into our UI and our UI cannot leak into the page.
```

### Are you collecting or using user data?
**Yes.**

#### Categories of data the extension collects (check all that apply)
- ✅ **Authentication information** — the personal access token (`flw_…`) the user pastes into Options; stored in chrome.storage.local. Used only to authenticate Save and whoami requests to fluentwith.com.
- ✅ **Website content** — the user's selected text, the surrounding sentence, the page URL, and the page title — but ONLY when the user clicks Save. Sent to fluentwith.com so the user can practice the word later.
- ❌ Personally identifiable information (no name / address / phone)
- ❌ Health information
- ❌ Financial / payment information
- ❌ Personal communications
- ❌ Location
- ❌ Web history (we never see which pages the user visits)
- ❌ User activity (we never log clicks / scrolls / typing)

#### Disclosure certifications
- ✅ I do not sell or transfer user data to third parties, apart from the approved use cases.
- ✅ I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- ✅ I do not use or transfer user data to determine creditworthiness or for lending purposes.

### Privacy policy URL
```
https://fluentwith.com/privacy
```
> The privacy page now contains a dedicated "Browser extension" section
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
