// The popover that opens when the user clicks the chip.
//
// Owns:
//   - Tab state (Meaning / Translate / Explain / Save)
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
import type { ExtMessage, ExtResponse, WordLookupResponse, TranslateResponse, SaveResponse } from "@/lib/messages";
import { explainSimplyAvailable, explainSimplyStream } from "@/lib/promptApi";
import { sha256Hex, normalizeSentence } from "@/lib/hash";
import { isSupported as isTtsSupported, speak } from "@/lib/tts";
import { playPronunciation } from "@/lib/audio";
import { LANGS, labelForCode } from "@/lib/languages";
import { setSettings, ExtensionContextInvalidatedError } from "@/lib/storage";

type Tab = "meaning" | "translate" | "explain";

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
  /** Replaces `selection.contextSentence` for save AND for the Explain
   *  prompt. The captions script captures the cue text at click-time
   *  and keeps it frozen in this prop, so cue-replacement after the
   *  click can't desync the popover. */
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
   *  (`word` → meaning, `sentence` → translate). Used by the YouTube
   *  "Explain this caption" pill which synthesises a sentence-kind
   *  selection but wants Explain open immediately. */
  defaultTab?: Tab;
}

const POPOVER_W = 360;
const POPOVER_MAX_H = 480;

export function Popover({ selection, settings, onClose, onToast, sourceOverride, defaultTab }: Props) {
  // Default tab depends on selection kind:
  //   word     → Meaning (dictionary entry is the headline action; Free
  //              Dictionary is a cheap HTTP GET, not an LLM call)
  //   sentence → Translate (also cheap, no LLM cost). Explain is the
  //              second tab and only runs the LLM when the user
  //              explicitly opens it. Avoids burning tokens on every
  //              popover open while still making Explain one tap away.
  // The `defaultTab` prop (when set) wins; that's how the captions-pill
  // flow forces Explain open without changing the kind-based default
  // for everyone else.
  const kindDefaultTab: Tab = selection.kind === "word" ? "meaning" : "translate";
  const [tab, setTab] = useState<Tab>(defaultTab ?? kindDefaultTab);
  const [explainAvail, setExplainAvail] = useState<boolean | null>(null);

  // Tab data - all start undefined (not yet fetched).
  const [wordSnap, setWordSnap] = useState<WordSnapshot | null | undefined>(undefined);
  const [translation, setTranslation] = useState<{ text: string; lang: string } | null | undefined>(undefined);
  const [translationErr, setTranslationErr] = useState<string | null>(null);
  const [explainText, setExplainText] = useState<string>("");
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainErr, setExplainErr] = useState<string | null>(null);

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

  // Detect Prompt API availability ONCE; the result feeds the tab list.
  useEffect(() => {
    let cancel = false;
    explainSimplyAvailable().then((ok) => {
      if (!cancel) setExplainAvail(ok);
    });
    return () => { cancel = true; };
  }, []);

  // First-load: word lookup for word-kind, OR auto-trigger Explain stream
  // for sentence-kind (no dictionary path for sentences).
  useEffect(() => {
    if (selection.kind === "word") {
      void chrome.runtime
        .sendMessage<ExtMessage, ExtResponse>({ type: "WORD_LOOKUP", headword: selection.text })
        .then((res) => {
          if ("snapshot" in res && res.ok) {
            setWordSnap(res.snapshot as WordSnapshot);
          } else {
            setWordSnap(null);
          }
        })
        .catch(() => setWordSnap(null));
    } else {
      // Sentence kind: prep an Explain stream lazily when the tab is shown.
      setWordSnap(null);
    }
  }, [selection.kind, selection.text]);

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
  // run's response handlers become no-ops. Without that, a previous-
  // language response could arrive AFTER the new-language one and
  // clobber it on screen.
  //
  // We do NOT gate on the `translation` value — gating on translation
  // (e.g. "skip if already loaded") creates a stuck-loading bug after
  // any user action that resets translation to undefined, because the
  // effect would either no-op or fight the picker handler. Letting the
  // effect always run on dep changes is safer; the cancellation is
  // what prevents stale writes.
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

  // Lazy-load Explain when its tab is first opened.
  //
  // Strategy: prefer the on-device Chrome Prompt API (free, fast, private).
  // If unavailable (most browsers today), fall back to the server's
  // /api/ext/lookup which uses the cheapest deployed model with an
  // 80-token cap. The fallback requires a token; the tab is hidden when
  // BOTH paths are unavailable (see `explainTabVisible` below).
  //
  // Idempotency note: `explainText` and `explainLoading` are written by
  // this effect, so they MUST NOT be in its deps - including them caused
  // a re-fire→cancel loop where setExplainLoading(true) re-evaluated the
  // deps, the cleanup ran, `cancelled` flipped true, and when the slow
  // server response (11s) finally arrived every "if (cancelled) return"
  // skipped the state update, leaving the popover in a permanent
  // loading state. Use a ref to track "have I already kicked off a
  // fetch for this tab session" instead.
  const explainStartedRef = useRef(false);
  useEffect(() => {
    if (tab !== "explain") return;
    if (explainAvail === null) return; // still detecting browser AI
    if (explainStartedRef.current) return;
    explainStartedRef.current = true;

    setExplainLoading(true);
    setExplainErr(null);
    let cancelled = false;

    (async () => {
      // Resolve the context sentence used as Explain input. For
      // caption-sourced popovers we want the frozen cue text, NOT the
      // selection's own contextSentence (which on YouTube was extracted
      // from a now-stale text node).
      const explainContext = sourceOverride?.contextSentence ?? selection.contextSentence;

      // Path A: on-device streaming.
      if (explainAvail === true) {
        try {
          for await (const chunk of explainSimplyStream({
            text: selection.text,
            contextSentence: explainContext,
            kind: selection.kind,
          })) {
            if (cancelled) return;
            setExplainText((prev) => prev + chunk);
          }
          return; // success
        } catch (err) {
          // On-device path failed mid-stream. If the user has a token,
          // fall through to the server path; otherwise surface the error.
          if (!settings.hasToken) {
            if (!cancelled) setExplainErr(err instanceof Error ? err.message : String(err));
            return;
          }
          // Reset partial text before falling through.
          if (!cancelled) setExplainText("");
        }
      }

      // Path B: server fallback. Token is required (the tab visibility
      // check upstream guarantees we have one in this branch).
      if (!settings.hasToken) {
        if (!cancelled) {
          setExplainErr("Add an access token in Options to enable Explain.");
        }
        return;
      }
      try {
        const res = (await chrome.runtime.sendMessage<ExtMessage, ExtResponse>({
          type: "EXPLAIN_FALLBACK",
          text: selection.kind === "word" ? explainContext : selection.text,
          kind: selection.kind,
        })) as { ok: true; explanation: string } | { ok: false; error: string; status?: number };
        if (cancelled) return;
        if (res.ok) {
          setExplainText(res.explanation);
        } else if (res.status === 401 || res.status === 410) {
          setExplainErr("Token invalid — reverify in Options.");
        } else {
          setExplainErr(res.error || "Explain failed.");
        }
      } catch (err) {
        if (!cancelled) setExplainErr(humaniseChromeError(err));
      }
    })().finally(() => {
      if (!cancelled) setExplainLoading(false);
    });

    return () => {
      cancelled = true;
      // If the user closes the popover before the fetch finishes, allow
      // the next open to retry rather than seeing stale empty state.
      // The Popover component itself unmounts on close, so this only
      // matters for tab-switch round-trips within the same session.
      explainStartedRef.current = false;
    };
  }, [
    tab,
    explainAvail,
    selection.text,
    selection.contextSentence,
    selection.kind,
    settings.hasToken,
    sourceOverride?.contextSentence,
  ]);

  // Explain tab is visible when EITHER the on-device API is available OR
  // the user has a token (which means we can hit the server fallback).
  // Hidden silently when neither path is reachable - the user still has
  // Meaning, Translate, and Save.
  const explainTabVisible =
    explainAvail === true || (explainAvail === false && settings.hasToken);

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
  // Sentences: an Explain run is NOT required. The user should be able
  // to save a sentence the moment they select it, without paying for an
  // LLM call they didn't ask for. If Explain happened to run (because
  // they opened that tab), use its output. Otherwise fall back to the
  // surface text itself as both `explanation` and `paraphrase` - the
  // saved-list still has something to render and a future "generate
  // explanation" pass can fill in richer fields.
  const snapshotForSave: DefinitionSnapshot | null = useMemo(() => {
    if (selection.kind === "word") {
      if (!wordSnap) return null;
      return wordSnap;
    }
    const explanation = explainText.trim();
    const surface = selection.text.slice(0, 600);
    const sentenceSnap: SentenceSnapshot = explanation
      ? {
          kind: "sentence",
          explanation: explanation.slice(0, 800),
          paraphrase: explanation.slice(0, 600),
        }
      : {
          kind: "sentence",
          // Surface text as the placeholder explanation. The /api/ext
          // route's Zod schema requires both fields to be non-empty
          // (min 1 char) so we always send something - the user can
          // generate a proper explanation later from the saved page.
          explanation: surface,
          paraphrase: surface,
        };
    return sentenceSnap;
  }, [selection.kind, selection.text, wordSnap, explainText]);

  const canSave = !!snapshotForSave && !saving && settings.hasToken;

  async function onSave() {
    if (!snapshotForSave) return;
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
        // Show in-button confirmation, then auto-close so the user sees
        // the feedback before the popover disappears. The window-level
        // toast is suppressed for the success path to avoid double UI.
        setSavedFlash(res.existed ? "existed" : "saved");
        window.setTimeout(() => onClose(), 1100);
      } else if (res.status === 0 || res.error === "no token") {
        onToast("No token — open Options");
      } else if (res.status === 401 || res.status === 410) {
        onToast("Token invalid — reverify in Options");
      } else {
        onToast(`Save failed: ${res.error}`);
      }
    } catch (err) {
      onToast(`Save failed: ${humaniseChromeError(err)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fw-popover" style={popoverStyle} role="dialog" aria-label="FluentWith lookup">
      <div className="fw-popover-header">
        <div className="fw-popover-title">
          {/* Brand-first header. The earlier "Word · foo" / "Sentence ·
              foo" prefix told the user what they had selected, but
              they could already see that on the page — leading with
              the brand instead reinforces who's doing the lookup. The
              selected text follows in normal weight so the user still
              has confirmation of what's being looked up. */}
          FluentWith ·{" "}
          <span style={{ fontWeight: 500 }}>{truncate(selection.text, 30)}</span>
        </div>
        <button className="fw-popover-close" onClick={onClose} aria-label="Close">×</button>
      </div>

      <div className="fw-tabs" role="tablist">
        {selection.kind === "word" ? (
          <>
            <Tab value="meaning" current={tab} setTab={setTab}>Meaning</Tab>
            <Tab value="translate" current={tab} setTab={setTab}>Translate</Tab>
            {explainTabVisible && (
              <Tab value="explain" current={tab} setTab={setTab}>Explain</Tab>
            )}
          </>
        ) : (
          // Sentence: Translate first (cheap, no LLM), Explain second
          // (LLM-backed, only runs when the user opens the tab). The
          // old Meaning tab on sentences was a dead state.
          <>
            <Tab value="translate" current={tab} setTab={setTab}>Translate</Tab>
            {explainTabVisible && (
              <Tab value="explain" current={tab} setTab={setTab}>Explain</Tab>
            )}
          </>
        )}
      </div>

      <div className="fw-body">
        {tab === "meaning" && selection.kind === "word" && (
          <MeaningTab
            kind={selection.kind}
            text={selection.text}
            snap={wordSnap}
            explainAvail={explainTabVisible}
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
        {tab === "explain" && explainTabVisible && (
          <ExplainTab text={explainText} loading={explainLoading} error={explainErr} />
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
      />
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
  kind, text, snap, explainAvail, pronunciationAccent, showSimpleDefinition,
}: {
  kind: "word" | "sentence";
  text: string;
  snap: WordSnapshot | null | undefined;
  /** True when an Explain path (browser AI or server fallback) is
   *  reachable. Drives small UI hints in this tab. */
  explainAvail: boolean;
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
        {explainAvail && (
          <p className="fw-muted" style={{ marginTop: 8 }}>
            Open the Explain tab for a plain-English paraphrase.
          </p>
        )}
      </div>
    );
  }
  if (snap === undefined) {
    return <p className="fw-muted"><span className="fw-spinner" /> Looking up…</p>;
  }
  if (!snap) {
    return (
      <p className="fw-muted">
        No definition found for &ldquo;{text}&rdquo;.{" "}
        {explainAvail ? "Try the Explain tab." : "Try the Translate tab."}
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

function ExplainTab({ text, loading, error }: { text: string; loading: boolean; error: string | null }) {
  if (error) return <p className="fw-error">Explain failed: {error}</p>;
  if (!text && loading) return <p className="fw-muted"><span className="fw-spinner" /> Thinking…</p>;
  return (
    <div className="fw-paraphrase" style={{ whiteSpace: "pre-wrap" }}>
      {text}
      {loading && <span className="fw-spinner" style={{ marginLeft: 6 }} />}
    </div>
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
  kind, hasToken, canSave, saving, savedFlash, snapReady, onSave,
}: {
  kind: "word" | "sentence";
  hasToken: boolean;
  canSave: boolean;
  saving: boolean;
  savedFlash: "saved" | "existed" | null;
  snapReady: boolean;
  onSave: () => void;
}) {
  const openOptions = () => chrome.runtime.openOptionsPage();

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
  else label = `Save ${kind}`;

  return (
    <div className="fw-save-footer">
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
