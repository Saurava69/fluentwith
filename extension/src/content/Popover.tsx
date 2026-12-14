// The popover that opens when the user clicks the chip.
//
// Owns:
//   - Tab state (Meaning / Translate — Explain removed Dec 2026 when
//     the richer-lookup refactor made word-kind meanings rich enough
//     on their own and dropped all LLM dependencies from the extension
//     surface, per plan .claude/plans/refactored-noodling-mitten.md.)
//   - Per-tab data fetches (lazily on first view)
//   - Save flow (only enabled once we have a definitionSnapshot)
//
// Stateless about positioning - the parent feeds us a rect and we anchor
// to it. We clamp to the viewport so a selection near the bottom-right
// corner doesn't overflow off-screen.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { SelectionEvent } from "./Selection";
import type {
  ContentSettings,
  DefinitionSnapshot,
  WordSnapshot,
  SentenceSnapshot,
  ExtensionSavePayload,
} from "@/lib/types";
import type { ExtMessage, ExtResponse, WordLookupResponse, TranslateResponse, SaveResponse, ReviewNextResponse, ReviewNextResult } from "@/lib/messages";
import { sha256Hex, normalizeSentence } from "@/lib/hash";
import { isSupported as isTtsSupported, speak } from "@/lib/tts";
import { playPronunciation } from "@/lib/audio";
import { resolveSafeApiBase } from "@/lib/api";
import { LANGS, labelForCode } from "@/lib/languages";
import { setSettings, ExtensionContextInvalidatedError, hasSeenTutorial } from "@/lib/storage";
import { Tutorial } from "./Tutorial";
import { ReviewTab } from "./ReviewTab";

type Tab = "meaning" | "translate" | "review";

/** Source-context override.
 *
 *  When the popover is opened from the generic selection-chip flow, it
 *  reads `location.href` / `document.title` / `selection.contextSentence`
 *  at save time. That's wrong for YouTube-caption clicks: the URL we want
 *  to save is the watch URL with `&t=<seconds>`, the title is the video
 *  title (not the YT-doc-title which YouTube mutates wildly), and the
 *  context sentence is the caption cue we captured at click-time —
 *  reading the live DOM later would race YouTube's cue-replacement.
 *
 *  When this override is present we use it verbatim and merge
 *  `videoMetadata` into the save payload so the server can persist it
 *  for "jump back" links in the SRS UI.
 */
export interface PopoverSourceOverride {
  /** Replaces `location.href` in the save payload. Should already
   *  include `&t=<seconds>` for YouTube saves. */
  url: string;
  /** Replaces `document.title`. */
  title: string;
  /** Replaces `selection.contextSentence` at save time. The captions
   *  script captures the cue text at click-time and keeps it frozen in
   *  this prop, so cue-replacement after the click can't desync the
   *  save payload. */
  contextSentence: string;
  /** Forwarded to the save payload. Server stores this in the existing
   *  `note` JSON blob so the saved-item card can later render a "Jump
   *  back to 0:42" link. */
  videoMetadata?: NonNullable<ExtensionSavePayload["videoMetadata"]>;
}

interface Props {
  selection: SelectionEvent;
  /** Content-side settings projection (no raw token; only `hasToken`).
   *  The actual SAVE flow reads the real token from chrome.storage.local
   *  inside the background SW. */
  settings: ContentSettings;
  onClose: () => void;
  onToast: (msg: string) => void;
  /** Optional context override. See PopoverSourceOverride above. When
   *  unset, the popover behaves exactly as the generic selection-chip
   *  flow always has. */
  sourceOverride?: PopoverSourceOverride;
  /** Force a specific initial tab instead of the kind-based default
   *  (`word` → meaning, `sentence` → translate). */
  defaultTab?: Tab;
}

const POPOVER_W = 360;
const POPOVER_MAX_H = 480;

export function Popover({ selection, settings, onClose, onToast, sourceOverride, defaultTab }: Props) {
  // Default tab depends on selection kind:
  //   word     → Meaning (rich dictionary entry — no LLM cost)
  //   sentence → Translate (also cheap, no LLM cost)
  // Both tabs are free of any LLM path. The old Explain tab was
  // removed when the richer-lookup refactor made Meaning self-sufficient
  // and we dropped all AI dependencies from the extension surface.
  const kindDefaultTab: Tab = selection.kind === "word" ? "meaning" : "translate";
  const [tab, setTab] = useState<Tab>(defaultTab ?? kindDefaultTab);

  // Tab data - all start undefined (not yet fetched).
  const [wordSnap, setWordSnap] = useState<WordSnapshot | null | undefined>(undefined);
  const [translation, setTranslation] = useState<{ text: string; lang: string } | null | undefined>(undefined);
  const [translationErr, setTranslationErr] = useState<string | null>(null);

  // First-use tutorial. Null = still checking storage; true = show
  // overlay; false = already seen (or no need). We delay rendering the
  // overlay until the FIRST successful word lookup lands so the user
  // sees the actual UI they're learning to use, not a lone overlay on
  // top of a spinner.
  const [showTutorial, setShowTutorial] = useState(false);
  const tutorialReadyRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    hasSeenTutorial().then((seen) => {
      if (cancelled) return;
      // Mark that we've FINISHED reading the flag. The actual
      // show-overlay decision waits until wordSnap lands.
      tutorialReadyRef.current = !seen;
    });
    return () => { cancelled = true; };
  }, []);

  const [saving, setSaving] = useState(false);
  // Brief "Saved ✓" / "Already saved" success badge in the sticky footer
  // button. Distinct from the parent's toast - the button-local feedback
  // is what users actually look at while clicking. Cleared after 2.5s so
  // a second save attempt isn't gated on stale state.
  const [savedFlash, setSavedFlash] = useState<"saved" | "existed" | null>(null);
  useEffect(() => {
    if (!savedFlash) return;
    const id = window.setTimeout(() => setSavedFlash(null), 2500);
    return () => window.clearTimeout(id);
  }, [savedFlash]);

  // First-load: word lookup for word-kind. Sentence-kind leaves wordSnap
  // null; the sentence path now only renders Translate (Explain was
  // removed when the LLM paths left the extension).
  useEffect(() => {
    if (selection.kind === "word") {
      void chrome.runtime
        .sendMessage<ExtMessage, ExtResponse>({ type: "WORD_LOOKUP", headword: selection.text })
        .then((res) => {
          if ("snapshot" in res && res.ok) {
            setWordSnap(res.snapshot as WordSnapshot);
            // Fire the first-use tutorial here — the FIRST successful
            // word lookup is a better trigger than install-time. The
            // user sees the Meaning tab's actual content behind the
            // overlay, so the tutorial lands into live context.
            if (tutorialReadyRef.current) {
              tutorialReadyRef.current = false; // only once per Popover mount
              setShowTutorial(true);
            }
          } else {
            setWordSnap(null);
          }
        })
        .catch(() => setWordSnap(null));
    } else {
      setWordSnap(null);
    }
  }, [selection.kind, selection.text]);

  // Dedup pre-check: fire COUNT_SAVES in parallel with WORD_LOOKUP so
  // the Meaning footer can switch to "Already saved N times" when the
  // user has saved this word before (on any page). Unsigned-in users
  // or any transient failure resolves to null → the Save button
  // renders normally.
  //
  // The headword normalization mirrors what the save path writes
  // (lowercase for words; sha256 of normalized cue for sentences).
  // Without that symmetry a word saved as "reluctant" but queried as
  // "Reluctant" would miss.
  const [priorSaveCount, setPriorSaveCount] = useState<number | null>(null);
  useEffect(() => {
    if (!settings.hasToken) { setPriorSaveCount(null); return; }
    let cancelled = false;
    (async () => {
      const key = selection.kind === "word"
        ? selection.text.trim().toLowerCase()
        : await sha256Hex(normalizeSentence(selection.text));
      if (!key) return;
      try {
        const res = await chrome.runtime.sendMessage<ExtMessage, ExtResponse>({
          type: "COUNT_SAVES",
          kind: selection.kind,
          headword: key,
        });
        if (cancelled) return;
        if (res && "count" in res && res.ok) {
          setPriorSaveCount(res.count);
        } else {
          setPriorSaveCount(null);
        }
      } catch {
        if (!cancelled) setPriorSaveCount(null);
      }
    })();
    return () => { cancelled = true; };
  }, [selection.kind, selection.text, settings.hasToken]);

  // In-popover daily review: probe the server for the next due item
  // once per Popover mount. The Review tab renders only when
  // `reviewNext` is non-null (i.e. there's at least one due item);
  // signed-out users and users with nothing due see no Review tab.
  //
  // We DON'T re-probe on every tab switch — the user might grade a
  // handful of cards, pop back to Meaning for the current word, then
  // switch back. The ReviewTab component keeps its own queue state
  // and advances it via the REVIEW_GRADE round-trip, so a mount-time
  // probe is sufficient. If we ever want the Review tab to stay in
  // sync across popover re-opens (e.g. if the user grades on the
  // webapp between selections), add a storage.onChanged listener on
  // a "lastReviewAt" key — not worth it in v1.
  const [reviewNext, setReviewNext] = useState<ReviewNextResult["next"]>(null);
  const [reviewDueCount, setReviewDueCount] = useState<number>(0);
  useEffect(() => {
    if (!settings.hasToken) { setReviewNext(null); setReviewDueCount(0); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = (await chrome.runtime.sendMessage<ExtMessage, ExtResponse>({
          type: "REVIEW_NEXT",
        })) as ReviewNextResponse;
        if (cancelled) return;
        if (res.ok) {
          setReviewNext(res.result.next);
          setReviewDueCount(res.result.dueCount);
        }
      } catch {
        // Silent: no Review tab on failure. Dedup/auto-save/meaning
        // all still work; the user just doesn't see the Review tab
        // this session.
      }
    })();
    return () => { cancelled = true; };
    // Intentionally probe once per mount (settings.hasToken only).
    // selection.text/kind change doesn't invalidate the queue.
  }, [settings.hasToken]);

  // Lazy-load translation when its tab is first opened.
  //
  // Direction rule: settings.translateSourceIsEnglish flips which side
  // is English. The dropdown always controls the non-English code; the
  // swap button toggles the boolean. We derive (sourceLang, targetLang)
  // here and forward both to the TRANSLATE message so the background
  // SW can pass them through to MyMemory's `langpair` parameter as-is.
  const sourceLang = settings.translateSourceIsEnglish ? "en" : settings.targetLanguage;
  const targetLang = settings.translateSourceIsEnglish ? settings.targetLanguage : "en";
  // Translate fetcher. Runs whenever the tab is the translate tab and
  // the (text, sourceLang, targetLang) tuple changes. The effect is
  // self-cancelling: if the user picks a different language while a
  // request is in flight, the cleanup sets `cancelled` and the prior
  // run's response handlers become no-ops.
  useEffect(() => {
    if (tab !== "translate") return;
    let cancelled = false;
    setTranslation(null);
    setTranslationErr(null);
    chrome.runtime
      .sendMessage<ExtMessage, ExtResponse>({
        type: "TRANSLATE",
        text: selection.text,
        targetLang,
        sourceLang,
      })
      .then((res) => {
        if (cancelled) return;
        const r = res as TranslateResponse;
        if (r.ok) {
          setTranslation({ text: r.translated, lang: targetLang });
        } else {
          setTranslationErr(r.error);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setTranslationErr(humaniseChromeError(e));
      });
    return () => {
      cancelled = true;
    };
  }, [tab, selection.text, sourceLang, targetLang]);

  const popoverStyle: CSSProperties = useMemo(
    () => placePopover(selection),
    [selection],
  );

  // Build the definitionSnapshot we'd send if Save is clicked.
  //
  // Words: require the Free-Dictionary lookup to land first - without it
  // we'd save a kind:"word" row with no definition, which makes the
  // saved-list useless for that entry.
  //
  // Sentences: save the surface text as both `explanation` and
  // `paraphrase`. No LLM runs in the extension anymore (Explain tab
  // removed), so there's no richer source available at save time. The
  // saved-list still has something to render; a future server-side
  // "generate explanation on demand" pass can fill in richer fields.
  const snapshotForSave: DefinitionSnapshot | null = useMemo(() => {
    if (selection.kind === "word") {
      if (!wordSnap) return null;
      return wordSnap;
    }
    const surface = selection.text.slice(0, 600);
    const sentenceSnap: SentenceSnapshot = {
      kind: "sentence",
      // Surface text as the placeholder explanation. The /api/ext
      // route's Zod schema requires both fields to be non-empty
      // (min 1 char) so we always send something.
      explanation: surface,
      paraphrase: surface,
    };
    return sentenceSnap;
  }, [selection.kind, selection.text, wordSnap]);

  const canSave = !!snapshotForSave && !saving && settings.hasToken;

  // Auto-save (opt-in). When the user has toggled this on in Options,
  // every lookup fires a SAVE automatically ~1 second after the snapshot
  // is ready. The server is idempotent on (userId, kind, headword,
  // clipId) — clipId being a hash of the page URL — so auto-saving the
  // same word from the same page any number of times still writes one
  // row. A 1s debounce makes "I selected the wrong text" recoverable:
  // close the popover before the second expires and nothing saves.
  //
  // Gated on:
  //   - settings.autoSaveOnLookup           user turned it on
  //   - settings.hasToken                   signed-in only
  //   - snapshotForSave                     we actually have data
  //   - !savedFlash && !saving              manual save hasn't already fired
  //   - priorSaveCount === 0                skip if already saved somewhere
  //                                         — new page via idempotent clipId
  //                                         still works; this just avoids
  //                                         re-firing when the server will
  //                                         no-op anyway.
  // The save result's `existed` flag suppresses the toast noise — see onSave.
  const autoSaveFiredRef = useRef(false);
  useEffect(() => {
    if (!settings.autoSaveOnLookup) return;
    if (!settings.hasToken) return;
    if (!snapshotForSave) return;
    if (saving || savedFlash) return;
    if (autoSaveFiredRef.current) return;
    // priorSaveCount === null means "still checking" — don't fire yet.
    // The dedup effect usually resolves within ~200ms so the 1s debounce
    // below gives it plenty of head start.
    if (priorSaveCount === null) return;
    if (priorSaveCount > 0) return;
    const id = window.setTimeout(() => {
      autoSaveFiredRef.current = true;
      void onSave({ auto: true });
    }, 1000);
    return () => window.clearTimeout(id);
  }, [
    settings.autoSaveOnLookup,
    settings.hasToken,
    !!snapshotForSave,
    saving,
    savedFlash,
    priorSaveCount,
  ]);

  async function onSave(opts?: { auto?: boolean }) {
    if (!snapshotForSave) return;
    const isAuto = opts?.auto === true;
    setSaving(true);
    try {
      const headword = selection.kind === "word"
        ? selection.text.toLowerCase()
        : await sha256Hex(normalizeSentence(selection.text));
      // Resolve the per-save context: the override wins when present
      // (YouTube-caption flow). The override is computed once at
      // click-time so cue replacement after the click can't mutate it.
      //
      // sourceUrl scheme defense: location.href can be a `javascript:`,
      // `data:`, or `blob:` URL when the user invokes the chip on such a
      // page. We persist sourceUrl to the server, where the web app may
      // later render it as <a href={sourceUrl}>. Whitelist http/https
      // (the only schemes a saved-source-page link is meaningful for) and
      // store an empty string otherwise — the web app already treats
      // empty sourceUrl as "no link".
      const sourceUrl = sanitizeSourceUrl(sourceOverride?.url ?? location.href).slice(0, 2000);
      const sourcePageTitle = (sourceOverride?.title ?? document.title ?? "").slice(0, 300);
      const contextSentence = (sourceOverride?.contextSentence ?? selection.contextSentence).slice(0, 1000);
      const payload: ExtensionSavePayload = {
        kind: selection.kind,
        headword,
        surface: selection.text.slice(0, 120),
        sourceUrl,
        sourcePageTitle,
        contextSentence,
        definitionSnapshot: snapshotForSave,
        ...(sourceOverride?.videoMetadata ? { videoMetadata: sourceOverride.videoMetadata } : {}),
      };
      const res = (await chrome.runtime.sendMessage<ExtMessage, ExtResponse>({
        type: "SAVE",
        payload,
      })) as SaveResponse;
      if (res.ok) {
        // Manual save: show in-button confirmation, then auto-close so
        // the user sees the feedback before the popover disappears.
        // Auto save: show the flash so the user knows what happened,
        // but DO NOT auto-close — they didn't ask the popover to go
        // away. The flash clears itself after 2.5s via the existing
        // savedFlash useEffect.
        setSavedFlash(res.existed ? "existed" : "saved");
        if (!isAuto) {
          window.setTimeout(() => onClose(), 1100);
        }
      } else if (res.status === 0 || res.error === "no token") {
        if (!isAuto) onToast("No token — open Options");
      } else if (res.status === 401 || res.status === 410) {
        if (!isAuto) onToast("Token invalid — reverify in Options");
      } else {
        // Auto-save failures stay silent — a background best-effort
        // save shouldn't yell at the user mid-reading.
        if (!isAuto) onToast(`Save failed: ${res.error}`);
      }
    } catch (err) {
      if (!isAuto) onToast(`Save failed: ${humaniseChromeError(err)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fw-popover" style={popoverStyle} role="dialog" aria-label="FluentWith lookup">
      <div className="fw-popover-header">
        <div className="fw-popover-title">
          {/* Lead with the user's own selected text — it's what they
              just acted on and gives the clearest confirmation. A small
              FluentWith wordmark sits above to establish origin
              without eating the primary line. */}
          <span className="fw-popover-eyebrow">FluentWith</span>
          <span className="fw-popover-selection">{truncate(selection.text, 30)}</span>
        </div>
        <button className="fw-popover-close" onClick={onClose} aria-label="Close">×</button>
      </div>

      <div className="fw-tabs" role="tablist">
        {selection.kind === "word" ? (
          <>
            <Tab value="meaning" current={tab} setTab={setTab}>Meaning</Tab>
            <Tab value="translate" current={tab} setTab={setTab}>Translate</Tab>
          </>
        ) : (
          // Sentence: only Translate remains. The old Explain tab (LLM
          // paraphrase) was removed Dec 2026 when the extension became
          // AI-free; the Meaning tab is also skipped since sentences
          // don't have dictionary entries.
          <Tab value="translate" current={tab} setTab={setTab}>Translate</Tab>
        )}
        {reviewNext && (
          <Tab value="review" current={tab} setTab={setTab}>
            Review
            {reviewDueCount > 0 && (
              <span className="fw-tab-badge">{reviewDueCount > 99 ? "99+" : reviewDueCount}</span>
            )}
          </Tab>
        )}
      </div>

      <div className="fw-body">
        {tab === "meaning" && selection.kind === "word" && (
          <MeaningTab
            kind={selection.kind}
            text={selection.text}
            snap={wordSnap}
            pronunciationAccent={settings.pronunciationAccent}
            showSimpleDefinition={settings.showSimpleDefinition}
          />
        )}
        {tab === "translate" && (
          <TranslateTab
            text={selection.text}
            otherLang={settings.targetLanguage}
            sourceIsEnglish={settings.translateSourceIsEnglish}
            translation={translation}
            error={translationErr}
            // Picking a language here writes through to chrome.storage.local
            // via setSettings, which fires storage.onChanged in the content
            // script, which re-projects ExtSettings → ContentSettings, which
            // updates `settings.targetLanguage`, which re-runs the translate
            // effect (it already depends on the derived source/target). The
            // popover stays open and the new translation streams in. The
            // change persists, so the next selection on any page also
            // defaults to the chosen language and the Options dropdown
            // stays in sync.
            onChangeOtherLang={(code) => {
              // Reset the in-flight translation so the spinner shows while
              // the new one fetches; otherwise the stale translation hangs
              // around for a tick before the effect re-runs.
              setTranslation(undefined);
              setTranslationErr(null);
              persistSettingsChange({ targetLanguage: code }, onToast);
            }}
            onSwap={() => {
              setTranslation(undefined);
              setTranslationErr(null);
              persistSettingsChange(
                { translateSourceIsEnglish: !settings.translateSourceIsEnglish },
                onToast,
              );
            }}
          />
        )}
        {tab === "review" && reviewNext && (
          <ReviewTab
            initial={reviewNext}
            initialDueCount={reviewDueCount}
            onQueueEmpty={() => {
              // Keep the tab mounted so the user sees the "all caught
              // up" state; just drive the badge to 0. If the user
              // switches back to Meaning and re-opens the popover on
              // a new selection, the mount-time probe will refresh
              // naturally.
              setReviewDueCount(0);
            }}
            onDueCountChange={(count) => setReviewDueCount(count)}
          />
        )}
      </div>

      {/* Sticky footer with the primary Save action. Lives outside .fw-body
          so it doesn't scroll away when long content (e.g. a streamed
          Explain) overflows. The button surfaces its own state ("Saving…"
          / "Saved ✓" / "Already saved") inline; on success the popover
          auto-closes after a brief beat so users see the confirmation. */}
      <SaveFooter
        kind={selection.kind}
        hasToken={settings.hasToken}
        canSave={canSave}
        saving={saving}
        savedFlash={savedFlash}
        snapReady={!!snapshotForSave}
        onSave={onSave}
        priorSaveCount={priorSaveCount}
        apiBase={settings.apiBaseOverride}
      />

      {showTutorial && (
        <Tutorial onClose={() => setShowTutorial(false)} />
      )}
    </div>
  );
}

function Tab({
  value, current, setTab, children,
}: { value: Tab; current: Tab; setTab: (t: Tab) => void; children: React.ReactNode }) {
  return (
    <button
      role="tab"
      aria-selected={current === value}
      className="fw-tab"
      onClick={() => setTab(value)}
      onMouseDown={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** Small speaker icon button. Hidden when speechSynthesis isn't
 *  supported in the current context (older browser, sandboxed iframe).
 *  Inline SVG instead of importing an icon library - the content
 *  script's bundle stays tiny and we avoid pulling in lucide-react. */
function SpeakButton({ text, ariaLabel }: { text: string; ariaLabel: string }) {
  if (!isTtsSupported()) return null;
  return (
    <button
      type="button"
      className="fw-speak-btn"
      onClick={(e) => { e.stopPropagation(); speak(text); }}
      onMouseDown={(e) => e.preventDefault()}
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
    </button>
  );
}

function MeaningTab({
  kind, text, snap, pronunciationAccent, showSimpleDefinition,
}: {
  kind: "word" | "sentence";
  text: string;
  snap: WordSnapshot | null | undefined;
  /** User's preferred accent(s) for the pronunciation row. */
  pronunciationAccent: ContentSettings["pronunciationAccent"];
  /** User's toggle for the "Show simple" definition flip. */
  showSimpleDefinition: ContentSettings["showSimpleDefinition"];
}) {
  // Locally-held state for the "Show simple" flip. Resets whenever the
  // underlying snapshot changes (new word looked up).
  const [showSimple, setShowSimple] = useState(false);
  useEffect(() => { setShowSimple(false); }, [snap?.headword]);

  if (kind === "sentence") {
    return (
      <div>
        <div className="fw-paraphrase">{text}</div>
      </div>
    );
  }
  if (snap === undefined) {
    return <p className="fw-muted"><span className="fw-spinner" /> Looking up…</p>;
  }
  if (!snap) {
    return (
      <p className="fw-muted">
        No definition found for &ldquo;{text}&rdquo;. Try the Translate tab.
      </p>
    );
  }

  // Which accent badges to render. The response may carry only one; we
  // respect pronunciationAccent as a FILTER, not a requirement — if the
  // user asked for "UK only" but the response only has US, show US
  // (something > nothing).
  const hasUs = !!(snap.ipaUs || snap.audioUs);
  const hasUk = !!(snap.ipaUk || snap.audioUk);
  const showUs = hasUs && pronunciationAccent !== "uk";
  const showUk = hasUk && pronunciationAccent !== "us";
  // Fallback: when neither accent is identifiable (e.g. "privacy" has
  // only legacy `ipa`, no US/UK split), render the legacy row with the
  // scalar `ipa` field and a TTS-only speak button.
  const showLegacyIpa = !hasUs && !hasUk && !!snap.ipa;

  // Primary definition — the "Show simple" toggle swaps in the simpler
  // picked definition when the user clicks it.
  const primaryDef =
    showSimple && snap.definitionSimple ? snap.definitionSimple : snap.definition;

  // Extra definitions beyond the primary. definitionsAll[0] is always
  // the same text as `snap.definition`, so skip it.
  const extraDefs = snap.definitionsAll?.slice(1) ?? [];

  // Attribution: when examples came from Tatoeba, we show a one-line
  // credit per the license. Other provider mixes don't require UI
  // attribution.
  const examplesFromTatoeba = snap.sources?.examples === "tatoeba";

  return (
    <>
      <div className="fw-row">
        <span className="fw-headword">{snap.headword}</span>
        {!hasUs && !hasUk && (
          <SpeakButton text={snap.headword} ariaLabel={`Pronounce "${snap.headword}"`} />
        )}
        {snap.partOfSpeech && <span className="fw-pos">{snap.partOfSpeech}</span>}
        {showLegacyIpa && <span className="fw-ipa">{snap.ipa}</span>}
      </div>

      {(showUs || showUk) && (
        <div className="fw-accent-row">
          {showUs && (
            <AccentBadge
              accent="us"
              ipa={snap.ipaUs}
              audioUrl={snap.audioUs}
              fallbackText={snap.headword}
            />
          )}
          {showUk && (
            <AccentBadge
              accent="uk"
              ipa={snap.ipaUk}
              audioUrl={snap.audioUk}
              fallbackText={snap.headword}
            />
          )}
        </div>
      )}

      <div className="fw-def">{primaryDef}</div>
      {snap.definitionSimple && showSimpleDefinition && (
        <button
          type="button"
          className="fw-toggle-pill"
          onClick={() => setShowSimple((v) => !v)}
          onMouseDown={(e) => e.preventDefault()}
          aria-pressed={showSimple}
        >
          {showSimple ? "Show full" : "Show simple"}
        </button>
      )}

      {snap.examples.slice(0, 2).map((ex, i) => (
        <div key={i} className="fw-example">{ex}</div>
      ))}
      {examplesFromTatoeba && (
        <div className="fw-muted" style={{ fontSize: 11, marginTop: 2 }}>
          Examples via{" "}
          <a href="https://tatoeba.org/" target="_blank" rel="noreferrer noopener" className="fw-attr-link">
            Tatoeba
          </a>
          {" "}(CC BY 2.0 FR)
        </div>
      )}

      {snap.synonyms && snap.synonyms.length > 0 && (
        <section className="fw-chip-section">
          <div className="fw-section-h">Similar</div>
          <div className="fw-chip-row">
            {snap.synonyms.map((s) => (
              <span key={s} className="fw-chip">{s}</span>
            ))}
          </div>
        </section>
      )}

      {snap.antonyms && snap.antonyms.length > 0 && (
        <section className="fw-chip-section">
          <div className="fw-section-h">Opposite</div>
          <div className="fw-chip-row">
            {snap.antonyms.map((s) => (
              <span key={s} className="fw-chip">{s}</span>
            ))}
          </div>
        </section>
      )}

      {extraDefs.length > 0 && (
        <details className="fw-more-defs">
          <summary>{extraDefs.length} more {extraDefs.length === 1 ? "definition" : "definitions"}</summary>
          {extraDefs.map((d, i) => (
            <div key={i} className="fw-more-def-row">
              {d.partOfSpeech && <span className="fw-pos">{d.partOfSpeech}</span>}
              <span>{d.definition}</span>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

/** Pronunciation badge: label + play button (mp3 with TTS fallback) + IPA.
 *  One per accent. Clicking plays `audioUrl` via playPronunciation(),
 *  which falls through to SpeechSynthesis when the mp3 is unavailable. */
function AccentBadge({
  accent, ipa, audioUrl, fallbackText,
}: {
  accent: "us" | "uk";
  ipa?: string;
  audioUrl?: string;
  fallbackText: string;
}) {
  const [busy, setBusy] = useState(false);
  const label = accent === "us" ? "US" : "UK";
  const lang: "en-US" | "en-GB" = accent === "us" ? "en-US" : "en-GB";
  const canPlay = !!audioUrl || isTtsSupported();

  async function onClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (!canPlay || busy) return;
    setBusy(true);
    try {
      await playPronunciation(audioUrl, fallbackText, lang);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="fw-accent-badge"
      data-accent={accent}
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      disabled={!canPlay}
      aria-label={`Play ${label} pronunciation of "${fallbackText}"`}
      title={audioUrl ? `${label} — audio` : `${label} — voice fallback`}
    >
      <span className="fw-accent-label">{label}</span>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ opacity: busy ? 0.5 : 1 }}>
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      </svg>
      {ipa && <span className="fw-ipa">{ipa}</span>}
    </button>
  );
}

function TranslateTab({
  text, otherLang, sourceIsEnglish, translation, error, onChangeOtherLang, onSwap,
}: {
  text: string;
  /** The non-English language. The dropdown always controls this code;
   *  whether it's the source or the target is determined by
   *  `sourceIsEnglish`. */
  otherLang: string;
  /** Direction. true → English is source ("English → otherLang");
   *  false → English is target ("otherLang → English"). */
  sourceIsEnglish: boolean;
  translation: { text: string; lang: string } | null | undefined;
  error: string | null;
  onChangeOtherLang: (code: string) => void;
  onSwap: () => void;
}) {
  // The direction label is always rendered in the SAME JSX order:
  //   [English label, swap button, language picker]
  //
  // When the user reverses (sourceIsEnglish=false) we don't reorder
  // the JSX — we set `data-reversed` on the row container and let CSS
  // (`fw-lang-row[data-reversed] { flex-direction: row-reverse }`)
  // flip the visual order. This is critical: if we reordered the
  // JSX, React would unmount the <select> from one position and
  // remount it at another, which produces an off-by-one selection
  // bug on the first dropdown interaction after the swap (the native
  // <select>'s internal selectedIndex desyncs from React's value
  // prop across the remount). With CSS-only reversal, the <select>
  // element keeps the same DOM identity across renders and native
  // state stays consistent.
  //
  // We also render the picker and swap unconditionally across the
  // loading/error/success states for the same reason: stable DOM
  // identity means the user can swap or change language at any
  // moment without waiting for a translation to finish.
  const langRow = (
    <div className="fw-muted fw-lang-row" data-reversed={sourceIsEnglish ? undefined : "true"}>
      <span>English</span>
      <button
        type="button"
        className="fw-lang-swap"
        onClick={onSwap}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label={sourceIsEnglish
          ? `Swap direction (currently English to ${labelForCode(otherLang)})`
          : `Swap direction (currently ${labelForCode(otherLang)} to English)`}
        title="Swap source and target"
      >
        ⇄
      </button>
      <LanguagePicker code={otherLang} onChange={onChangeOtherLang} />
    </div>
  );

  if (translation === undefined || translation === null) {
    return (
      <>
        {langRow}
        {error
          ? <p className="fw-error">Translate failed: {error}</p>
          : <p className="fw-muted"><span className="fw-spinner" /> Translating…</p>}
      </>
    );
  }
  return (
    <>
      {langRow}
      <div className="fw-translate-block">{translation.text}</div>
      <div className="fw-muted" style={{ fontSize: 11 }}>
        From: &ldquo;{truncate(text, 80)}&rdquo;
      </div>
    </>
  );
}

/**
 * Inline language picker that lives next to the "English →" label in
 * the Translate tab. Native <select> on purpose — pairs with the
 * Options page (same widget), inherits OS-level dropdown rendering
 * (large hit-target, search-by-typing on macOS/Windows), and needs no
 * extra ARIA wiring or focus management.
 *
 * Styled to read as inline text rather than a form control: borderless,
 * inherits the surrounding `fw-muted` color, but underlined on hover so
 * the user still spots it as interactive. Falls back to a plain text
 * label if `code` is not in the LANGS list (e.g. user set it via the
 * apiBaseOverride path or a future build added a code we don't render).
 */
function LanguagePicker({ code, onChange }: { code: string; onChange: (code: string) => void }) {
  const known = LANGS.some((l) => l.code === code);
  return (
    <select
      className="fw-lang-picker"
      value={known ? code : ""}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Translate language"
      // Stop the popover's outside-click handler from closing us when
      // the user opens the native dropdown. Native <select> dispatches
      // a pointerdown on the <select> itself, which would otherwise be
      // treated as outside-the-shadow by index.tsx's handler.
      onPointerDown={(e) => e.stopPropagation()}
    >
      {!known && <option value="" disabled>{labelForCode(code)}</option>}
      {LANGS.map((l) => (
        <option key={l.code} value={l.code}>{l.label}</option>
      ))}
    </select>
  );
}

// Sticky footer button. Always visible regardless of which tab is open.
// State machine:
//   - no token        → "Sign in to save" → opens Options
//   - word, no snap   → "Looking up…"     → disabled
//   - saving          → "Saving…"          → disabled
//   - savedFlash=ok   → "Saved ✓"          → disabled (auto-clears 2.5s)
//   - savedFlash=dup  → "Already saved"    → disabled
//   - default         → "Save word/sentence" → enabled
function SaveFooter({
  kind, hasToken, canSave, saving, savedFlash, snapReady, onSave, priorSaveCount, apiBase,
}: {
  kind: "word" | "sentence";
  hasToken: boolean;
  canSave: boolean;
  saving: boolean;
  savedFlash: "saved" | "existed" | null;
  snapReady: boolean;
  onSave: () => void;
  /** Count of existing saves of the same (kind, headword) across all
   *  pages for this user. null = unknown (unsigned-in or request failed).
   *  0+ = the real count. The footer renders a muted dedup line when > 0. */
  priorSaveCount: number | null;
  /** Current apiBaseOverride from settings — forwarded so we can build
   *  the "/app/saved" link to the user's saved-items page without
   *  reaching for the live storage again. Validated via
   *  resolveSafeApiBase so a malicious override can't produce a
   *  `javascript:` href. */
  apiBase: string;
}) {
  const openOptions = () => chrome.runtime.openOptionsPage();
  const safeBase = resolveSafeApiBase(apiBase);
  const savedListUrl = `${safeBase}/app/saved`;

  if (!hasToken) {
    return (
      <div className="fw-save-footer">
        <button className="fw-save-btn fw-save-btn--ghost" onClick={openOptions}>
          Sign in to save
        </button>
      </div>
    );
  }

  // Word save needs the dictionary lookup. Sentences can save anytime.
  const blockedForWord = kind === "word" && !snapReady;
  const disabled = saving || !!savedFlash || blockedForWord || !canSave;

  let label: React.ReactNode;
  if (savedFlash === "saved") label = <>Saved ✓</>;
  else if (savedFlash === "existed") label = <>Already saved</>;
  else if (saving) label = "Saving…";
  else if (blockedForWord) label = "Looking up…";
  else if (priorSaveCount && priorSaveCount > 0) {
    // User has saved this before. Keep the button functional (saving
    // again from a different page creates a separate row — that's the
    // multi-context feature) but make it clear what's about to happen.
    label = `Save again`;
  } else label = `Save ${kind}`;

  // Dedup hint — one short line above the button when the user has
  // saved this (kind, headword) before. Click opens the webapp's saved
  // list in a new tab; a future revision could jump straight to the
  // specific row via query param.
  const showDedupHint = !savedFlash && !saving && priorSaveCount != null && priorSaveCount > 0;

  return (
    <div className="fw-save-footer">
      {showDedupHint && (
        <a
          className="fw-dedup-hint"
          href={savedListUrl}
          target="_blank"
          rel="noreferrer noopener"
        >
          {priorSaveCount === 1
            ? "You've saved this before"
            : `You've saved this ${priorSaveCount} times`}
          <span className="fw-dedup-arrow" aria-hidden="true"> →</span>
        </a>
      )}
      <button
        className={
          "fw-save-btn fw-save-btn--coral" +
          (savedFlash ? " fw-save-btn--success" : "")
        }
        onClick={onSave}
        disabled={disabled}
      >
        {label}
      </button>
    </div>
  );
}

// Position the popover in PAGE coordinates (so it scrolls with the
// selected text), but make the flip-above-vs-below decision against the
// CURRENT viewport: if the selection is near the bottom of what's
// visible, we'd rather render above it now than render below and let the
// user scroll to see it. Once placed, the popover stays anchored to that
// page point - re-scrolling doesn't reposition.
function placePopover(sel: import("./Selection").SelectionEvent): CSSProperties {
  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const sx = window.scrollX;
  const sy = window.scrollY;

  // Default: just below the selection.
  let pageLeft = sel.pageRect.left;
  let pageTop = sel.pageRect.bottom + 12;

  // Horizontal clamp: keep within the viewport at the moment of placement.
  // Translate to viewport coords for the math, then back.
  let viewLeft = pageLeft - sx;
  if (viewLeft + POPOVER_W + margin > vw) viewLeft = Math.max(margin, vw - POPOVER_W - margin);
  if (viewLeft < margin) viewLeft = margin;
  pageLeft = viewLeft + sx;

  // Vertical: if below would overflow, flip above the selection.
  const viewTopIfBelow = pageTop - sy;
  if (viewTopIfBelow + POPOVER_MAX_H + margin > vh) {
    const flippedView = sel.rect.top - POPOVER_MAX_H - 12;
    pageTop = Math.max(sy + margin, flippedView + sy);
  }

  return { left: pageLeft, top: pageTop };
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}

/**
 * Whitelist sourceUrl to http/https before persistence.
 *
 * The chip can fire on pages whose location.href is `javascript:`,
 * `data:`, `blob:`, or `file:` (a user could open a local HTML file
 * and select a word). Persisting any of those to the server is at
 * best meaningless and at worst a stored-XSS vector against the web
 * app's saved-items view, which renders sourceUrl as `<a href={…}>`.
 *
 * Returns the original string when http(s), or "" otherwise (the web
 * app already treats empty sourceUrl as "no link, just plain title").
 */
function sanitizeSourceUrl(href: string): string {
  if (!href) return "";
  try {
    const u = new URL(href);
    if (u.protocol === "http:" || u.protocol === "https:") return href;
  } catch {
    // not a parseable URL — fall through
  }
  return "";
}

/**
 * Fire-and-forget settings write that survives extension reloads.
 *
 * The two callers (language picker, swap button) want the same shape:
 * a setSettings call whose Promise can fail with
 * ExtensionContextInvalidatedError on long-lived tabs after the user
 * has reloaded the extension. We catch that specific error and toast a
 * "reload this tab" prompt; any other error is genuinely unexpected
 * and gets toasted as-is. Either way the rejection is consumed so it
 * doesn't surface as an unhandled-promise console error on the page.
 *
 * Pulled out into a shared helper because both call sites would
 * otherwise be ~10 lines of duplicated try/catch boilerplate.
 */
function persistSettingsChange(
  patch: Parameters<typeof setSettings>[0],
  onToast: (msg: string) => void,
): void {
  setSettings(patch).catch((err) => {
    if (err instanceof ExtensionContextInvalidatedError) {
      onToast("Reload this tab — the extension was updated.");
      return;
    }
    onToast(`Couldn't save: ${err instanceof Error ? err.message : String(err)}`);
  });
}

/**
 * Translate a thrown chrome.runtime.* error into something a human can
 * read in an inline error slot.
 *
 * Chrome surfaces "Extension context invalidated" as a literal string
 * in `Error.message` (and on some versions, as a chrome.runtime.lastError
 * property). When that happens, the user's content script is
 * disconnected from the extension and the only fix is to reload the
 * tab. We rewrite the message so the user sees actionable text instead
 * of a stack-trace-y string.
 */
function humaniseChromeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("Extension context invalidated")) {
    return "Reload this tab — the extension was updated.";
  }
  return raw;
}
