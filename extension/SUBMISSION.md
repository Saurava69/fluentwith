# FluentWith — Chrome Web Store Submission Walkthrough

Last updated: 2026-12-14
Extension version: 1.1.0 (1.0.0 is live since 2026-06; 1.1.0 ships as an
update to the existing listing)

This is the end-to-end checklist to publish FluentWith on the Chrome
Web Store. For the **initial** publish, roughly **45 minutes of your
time** + **1–7 days of Google's review time**. For a 1.0 → 1.1 update,
~15 minutes of your time + **under 24 hours** of review time (updates
to published extensions review much faster).

See `STORE_LISTING.md` for the current (1.1.0) listing copy and
permission justifications, including the "What's new in 1.1" delta
section at the bottom.

---

## Phase 0 — One-time prerequisites

These only happen once per Google account.

### 1. Pay the $5 developer fee
- Go to https://chrome.google.com/webstore/devconsole
- Sign in with the Google account that should own the listing.
  (Tip: use the same account that owns `support@fluentwith.com` so
  reviewers can reach you.)
- Pay the **one-time $5 USD** developer registration fee. No
  recurring charges.

### 2. Enable two-step verification on that Google account
- https://myaccount.google.com/security
- 2SV is mandatory for all Web Store publishers since 2024.

### 3. Verify your identity
- The dashboard will prompt you to verify identity (name, address,
  sometimes a govt ID). Some regions auto-verify; some take 1–3 days.
- You can keep working on the listing while verification is pending,
  but you can't *submit for review* until it's done.

### 4. (Optional) Choose your publisher name
- Default is your Google name. You can set a brand publisher name in
  the dashboard's Account → Group memberships.
- Recommended: **"FluentWith"** — matches the listing title.

---

## Phase 1 — Local prep (already done by this checklist)

```sh
cd extension
npm run typecheck   # must pass
npm run build       # produces dist/
npm run zip         # produces fluentwith-ext-1.0.0.zip
```

✅ The artifact you upload to the Web Store is
   `extension/fluentwith-ext-1.0.0.zip` (~79 KB).

✅ It contains:
   - `manifest.json` (production: no localhost host_permission, no
     `activeTab` / `scripting` permissions, version 1.0.0)
   - `icons/16,32,48,128.png`
   - hashed-name JS/CSS bundles in `assets/`
   - `service-worker-loader.js`, popup + options HTML

✅ It does NOT contain:
   - source maps (`.map` files)
   - `console.log` / `console.warn` (esbuild stripped them)
   - `localhost` references (the dev API base only loads in `dev`
     mode via `.env.development.local`, which Vite ignores in
     production builds)
   - `.vite/` build metadata (the zip script skips it)

### Test the prod build locally before uploading

1. Open `chrome://extensions`.
2. Toggle **Developer mode** (top-right).
3. Click **Load unpacked** → select `extension/dist/`.
4. Smoke-test:
   - Open any webpage. Select a word. The chip should appear.
   - Click "Look up" → see definition.
   - Click "Translate" → see translation.
   - Open the popup (puzzle icon → FluentWith). It should say
     "Not connected" because the prod build has no localhost
     fallback.
   - Open Options. Set **API base override** to
     `http://localhost:3000` if you're testing against a local
     server, OR paste a real `flw_…` token from
     `https://fluentwith.com/account/extension`. Click **Verify**
     — should show your email.
   - Save a word from a page. It should appear in
     `https://fluentwith.com/app/saved`.
5. **Note the unpacked-load extension ID** that Chrome assigns to
   your local install (shown on the extensions page under the
   FluentWith card, e.g. `da2a0f4a...`). This is DIFFERENT from the
   ID Chrome Web Store assigns to the published listing — see below.

### About extension IDs (read once)

Chrome assigns extension IDs at TWO different points and they don't
match:

  - **Unpacked-load ID** (`chrome://extensions` → Load unpacked):
    derived from the path on disk + your local profile. Different on
    every dev machine and changes if you move the dist folder.
  - **Published ID** (Chrome Web Store): assigned the moment you
    create the draft item in the dev dashboard. **It does not change
    at any point** — same ID through draft → review → published →
    every future update. End users install at this ID forever.

The published ID for FluentWith is **`fokdfojbjkangaddjbjjlmmiaanljbcn`**
(visible in the dashboard URL when you have the item open). Keep it
written down somewhere — it's the canonical extension URL forever:
`chrome-extension://fokdfojbjkangaddjbjjlmmiaanljbcn/`.

You'll need this value below for CORS configuration on the server.

---

## Phase 2 — Capture store assets

You need at least **1 screenshot at 1280×800 or 640×400**. Aim for 4–5.

### Recommended screenshots
1. **The popover, "Translate" tab on a full sentence** — open a
   Wikipedia or NYT article, select a long sentence, show the
   English → Hindi (or Spanish, etc.) translation. Leads with the
   highest-volume use case.
2. **YouTube caption click-to-look-up** — pause a YouTube video on
   a caption frame, click a word inside the caption, show the
   look-up popover with the video paused behind it.
3. **YouTube caption AI icon → Translate / Explain whole cue** —
   show the AI icon at the top-right of the caption box, popover
   open on the Translate or Explain tab for the whole caption line.
4. **The popover, "Look up" tab** — show definition + IPA + part of
   speech for a single word on an article.
5. **The popover, "Explain" tab** — Chrome's on-device-AI plain-
   English paraphrase of a complex sentence (note: requires Chrome
   138+ to capture).
6. **The popup with recently saved** — open the toolbar popup, show
   3–5 recent saves linking back to their source pages.

### How to capture at 1280×800
- Use Chrome's DevTools Device Toolbar (Cmd/Ctrl-Shift-M):
  - Set custom dimensions: **1280 × 800**.
  - Reload, position the chip / popover, take a screenshot via
    DevTools → ⋮ menu → "Capture screenshot" or use the system
    screenshot tool.
- Or use a system screenshot tool and crop to exactly 1280×800.

### Optional but high-impact: small promo tile (440×280)
- Simple: brand mark on the left, tagline on the right
  (*"Translate any sentence. Understand any caption. Practice what matters."*).
- Use Figma / Photopea / any design tool. Export PNG.

Save assets to `extension/store-assets/` (gitignored or not — your
call):
```
extension/store-assets/
  screenshot-1-chip.png
  screenshot-2-lookup.png
  screenshot-3-translate.png
  screenshot-4-save.png
  screenshot-5-popup.png
  promo-tile-440x280.png   (optional)
```

---

## Phase 3 — Fill out the dashboard

Open https://chrome.google.com/webstore/devconsole and click
**+ New item**, then **Upload** your zip.

Fill out each tab. Copy the text from `STORE_LISTING.md` in this
folder.

### P3.1 — Package
- Upload `fluentwith-ext-1.0.0.zip`. Wait for the dashboard to parse
  the manifest. If it errors, see "Common rejections" below.

### P3.2 — Store listing
- **Title**: paste from `STORE_LISTING.md → Title`.
- **Summary**: paste from `STORE_LISTING.md → Summary`.
- **Detailed description**: paste from
  `STORE_LISTING.md → Detailed description`.
- **Category**: Education (primary), Workflow & Planning (secondary). The
  legacy "Productivity" category was retired mid-2023; Education is
  the correct primary for a language-learning extension.
- **Language**: English.
- **Store icon**: upload `extension/icons/128.png`.
- **Screenshots**: upload your 1–5 PNGs.
- **Promo tiles**: upload the small 440×280 if you made one. Skip
  the marquee.

### P3.3 — Privacy practices
- **Single purpose**: paste from
  `STORE_LISTING.md → Single purpose statement`.
- **Permission justifications**: for EACH permission and host
  permission listed by the dashboard, paste the matching paragraph
  from `STORE_LISTING.md → Permission justifications`.
- **Data collection**:
  - Check **Authentication information** — paste justification.
  - Check **Website content** — paste justification.
  - Leave the others unchecked (we don't collect them).
- **Certifications**: tick all three (no selling, no unrelated use,
  no creditworthiness).
- **Privacy policy URL**: `https://fluentwith.com/privacy`. Confirm
  the URL is publicly accessible before submitting (the page exists
  at `src/app/privacy/page.tsx` and now contains the
  "Browser extension" section).

### P3.4 — Distribution
- **Visibility**: choose **Public** (or **Unlisted** if you want a
  soft launch — same review process; only the discoverability
  changes).
- **Geographic distribution**: All regions.
- **Pricing**: Free.

### P3.5 — Submit for review
- Hit **Submit for review** at the top right.
- You'll see status **In review**.

### P3.6 — Allow CORS for the published extension ID

The published extension ID is **`fokdfojbjkangaddjbjjlmmiaanljbcn`**.
This ID was assigned by Chrome Web Store the moment the draft item
was created and does not change through review, approval, or any
future update.

The unpacked-load ID (the one that appears at `chrome://extensions`
when you Load unpacked your `dist/` folder) is DIFFERENT — derived
from the path on disk plus your local profile. The dev ID and the
published ID are unrelated and both need to be allow-listed for save
requests to work from both surfaces.

**Do this NOW** (don't wait for approval — once approved, save
requests start failing immediately if the server isn't ready):

1. On the FluentWith production server, set
   `EXTENSION_ALLOWED_ORIGINS` in your production env to include the
   published ID:
   ```
   EXTENSION_ALLOWED_ORIGINS=chrome-extension://fokdfojbjkangaddjbjjlmmiaanljbcn
   ```

2. If you also want your local dev unpacked-load to keep working
   against production (e.g. for QA against prod), comma-separate
   both IDs:
   ```
   EXTENSION_ALLOWED_ORIGINS=chrome-extension://fokdfojbjkangaddjbjjlmmiaanljbcn,chrome-extension://<your-local-dev-id>
   ```

3. Redeploy. Verify the env var is live by curling
   `https://fluentwith.com/api/ext/whoami` from a published-extension
   context after install.

4. Local dev (`npm run dev`) ignores `EXTENSION_ALLOWED_ORIGINS` and
   accepts any `chrome-extension://` origin — see `src/lib/cors.ts`.
   So local iteration doesn't need the env var; only production does.

---

## Phase 4 — Common rejections + how to handle

### "Permission XYZ is not justified."
- The justifications you paste in **Privacy practices → Permission
  justifications** must explain the *user-visible feature* the
  permission enables, not just describe the API. The text in
  `STORE_LISTING.md` follows that pattern.

### "Single purpose violation."
- Reviewers want one product, not a Swiss-army knife. FluentWith's
  single purpose is *"help users understand the English they're
  reading or watching on the web."* Translate, Look up, Explain, and
  Save are all triggered by the same user gesture (selecting text or
  clicking a caption word) and resolve the same question — *what
  does this mean?* — for the user. They share one surface (the
  popover) and one input (the selection). Frame any defense around
  that shared input and shared surface. Don't add unrelated features
  in v1 (e.g. grammar checking, page summarisation, rewriting) —
  those would broaden the surface beyond "interpret the user's
  current selection."

### "Content script runs on `<all_urls>` without justification."
- Already covered in the host permission justification. If
  reviewers push back, the answer is: *"the extension surfaces a
  selection-driven chip on any page the user happens to be on; we
  cannot know in advance which sites our learners use."*

### "Privacy policy doesn't mention the extension."
- Already fixed — the privacy page has a dedicated **Browser
  extension** section.

### "Description references functionality not in the build."
- Don't add IELTS/TOEFL coaching, grammar checking, or page-level
  summarisation in the description; the extension doesn't do those.
  The description here only mentions things the extension actually
  does — selection-driven Translate, Look up, Explain, Save, and the
  YouTube caption interactions.

### "Bundle contains code from a CDN / remote URL."
- Verify with: `grep -rn 'fetch(' extension/dist/` — every URL
  should be one of dictionaryapi.dev, mymemory.translated.net, or
  fluentwith.com. No CDN script tags.

### "Inappropriate use of 'Chrome' / 'Google' in name or description."
- Already cleared.

---

## Phase 5 — Post-publish

### Monitor
- Add yourself as a tester via the dashboard so you get an email
  when any 1-star review lands (rare but worth catching early).
- Check the **Item analytics** tab weekly: install / uninstall
  rate, weekly users.

### Update flow
For every subsequent release:
1. Bump `extension/manifest.json` and `extension/manifest.dev.json`
   `version` (and `extension/package.json` `version`).
2. `npm run build && npm run zip` → new zip.
3. Dashboard → your item → **Package** → upload new zip.
4. **Store listing** changes? Update text/screenshots, then
   **Submit for review**. Update reviews are usually <24h.

### Feature flags / staged rollouts
The Web Store doesn't natively support staged rollouts for free
extensions. If you want one, ship the new version with a feature
behind a flag the extension reads from `chrome.storage.sync` or a
remote toggle in your API.

---

## Files in this folder
- `manifest.json` — production manifest (uploaded to the store).
- `manifest.dev.json` — dev manifest (loads localhost host
  permission + adds "(Dev)" name suffix; never uploaded).
- `STORE_LISTING.md` — copy-paste text for the dashboard.
- `SUBMISSION.md` — this file.
- `scripts/zip.mjs` — pure-Node zip script (no system `zip`
  required).
- `dist/` — build output. `npm run build` regenerates.
- `fluentwith-ext-<version>.zip` — the upload artifact.
- `store-assets/` — your screenshots + promo tile (you create
  these).

---

## Quick reference

| Question | Answer |
|---|---|
| One-time fee? | $5 USD |
| Subscription? | None |
| First review SLA? | 1–7 days |
| Update review SLA? | Often <24h |
| Max zip size? | 10 MB (we ship 79 KB) |
| Min screenshots? | 1 (we recommend 4–5) |
| Privacy policy required? | Yes — `https://fluentwith.com/privacy` |
| Sourcemap allowed? | Yes, but we strip them anyway |
| Remote code allowed? | No. We don't load any. |
| Manifest version? | V3 (V2 is deprecated) |
