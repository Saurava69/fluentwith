# FluentWith — Browser Extension

Select any word or sentence on a webpage. Look it up. Save it to your
[FluentWith](https://fluentwith.com) account for English speaking
practice.

## What it does

- **Look up** any English word using the Free Dictionary API — meaning,
  IPA, part of speech, examples.
- **Translate** any selection to your preferred language using MyMemory
  (free, no API key).
- **Explain simply** using Chrome's built-in on-device AI (Prompt API).
  Nothing leaves your computer for this.
- **Save** to your FluentWith account so the words you encounter while
  browsing show up alongside the words you save during video practice.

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

- **Lookups** (Free Dictionary fetch) and **translations** (MyMemory)
  happen from the extension's background service worker, which sends
  only the word/sentence to those services. No FluentWith server
  involvement.
- **Explain** runs entirely on-device via Chrome's built-in AI.
- Your access token lives only in `chrome.storage.local` (not synced).

What leaves your device, and only when you click **Save**:

- The selected text.
- The surrounding sentence.
- The page URL.
- The page title.

Saved items appear in your FluentWith account, scoped to your user.

## Known limitations

- **Google Docs** renders text in a `<canvas>`, so the browser's
  selection API doesn't give us real text. The extension can't see
  what you've selected there.
- **iframes** are off in v1 (`all_frames: false`) — Gmail's compose
  window, embedded readers, etc. don't get the chip.
- **Prompt API** requires Chrome 138+ with on-device AI enabled. If
  unavailable, the Explain tab is hidden silently and the rest of the
  extension still works.

## Architecture

- `src/content/` — selection observer, Shadow-DOM mount, the floating
  chip and popover.
- `src/background/` — service worker that proxies network calls (Free
  Dictionary, MyMemory, FluentWith `/api/ext/*`). One place for retries
  and caching.
- `src/popup/` — toolbar action UI: recently saved, links to Options
  and the FluentWith app.
- `src/options/` — token paste/verify, behavior toggles, privacy info.
- `src/lib/` — shared types, message envelope, storage wrappers, API
  clients, the Prompt API integration.

The popover lives in a Shadow DOM mounted on `documentElement` so page
CSS can't bleed into it and SPA route changes don't unmount it.

## Building a release zip

```sh
npm run build
npm run zip
# → fluentwith-ext-0.1.0.zip
```

Upload as a GitHub release asset.
