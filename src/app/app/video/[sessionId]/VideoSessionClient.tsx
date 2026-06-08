"use client";

// VideoSessionClient - the interactive watch surface.
//
// State shape:
//   - currentSec: ticking from the YouTube player (4 Hz). Drives
//     activeCueIndex.
//   - showAllCaptions: mobile toggle for "active-only" vs
//     "all-with-highlight" caption layout. Desktop ignores this and
//     always shows all.
//   - popover: discriminated union - "word" or "sentence" or null. The
//     popover body components fetch their own definitions; we just
//     hold the trigger context here.
//   - savedItems: in-memory list, seeded from the server. We update it
//     on every save / remove without refetching, and recompute the
//     savedKeys Set for caption highlighting.
//
// End-of-session: triggered by the visible "Done" button or by the
// browser's pagehide event (closes tab / back-navigates). We use the
// `keepalive` fetch option so the request survives navigation.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bookmark, ChevronDown, ChevronUp } from "lucide-react";
import { YouTubePlayer, type YouTubePlayerHandle } from "@/components/video/YouTubePlayer";
import { InteractiveCaptions } from "@/components/video/InteractiveCaptions";
import { TapPopover } from "@/components/video/TapPopover";
import { WordPopoverBody, type WordLookupResult } from "@/components/video/WordPopoverBody";
import { SentencePopoverBody, type SentenceLookupResult } from "@/components/video/SentencePopoverBody";
import { SavedItemsSheet } from "@/components/video/SavedItemsSheet";
import { Button } from "@/components/ui/Button";
import type { CaptionsUnavailableSubtype } from "@/lib/video/youtube";
import type { SavedItemRow, VideoCue, VideoWord } from "@/lib/db/schema/video";

type PopoverState =
  | { kind: "word"; cueIndex: number; cue: VideoCue; word: VideoWord }
  | { kind: "sentence"; cueIndex: number; cue: VideoCue }
  | null;

interface Props {
  sessionId: string;
  clipId: string;
  youtubeId: string;
  title: string;
  cues: VideoCue[];
  /** Initial captions lifecycle from the SSR read. The client may
   *  promote this from 'pending' → 'ready' / 'failed' / 'unsupported'
   *  via polling. */
  captionsStatus: "ready" | "pending" | "failed" | "unsupported";
  errorSubtype: CaptionsUnavailableSubtype | null;
  initialSavedItems: SavedItemRow[];
  /** Optional auto-seek target (seconds). Set when the user opened
   *  this page from /app/saved with `?t=<sec>` - we mount the player
   *  immediately and seek to that timestamp. */
  startAtSec?: number | null;
}

export function VideoSessionClient({
  sessionId,
  clipId,
  youtubeId,
  title,
  cues: initialCues,
  captionsStatus: initialCaptionsStatus,
  errorSubtype: initialErrorSubtype,
  initialSavedItems,
  startAtSec = null,
}: Props) {
  const router = useRouter();
  const playerRef = useRef<YouTubePlayerHandle | null>(null);
  // Captions lifecycle as live state. The SSR page seeds this from the
  // current row in video_attempts; while it's 'pending' (Inngest still
  // working) the client polls captions-status until it transitions.
  const [cues, setCues] = useState<VideoCue[]>(initialCues);
  const [captionsStatus, setCaptionsStatus] = useState(initialCaptionsStatus);
  const [errorSubtype, setErrorSubtype] = useState<CaptionsUnavailableSubtype | null>(initialErrorSubtype);

  useEffect(() => {
    if (captionsStatus !== "pending") return;
    let cancelled = false;
    // Poll every 1.5s. The Inngest job typically completes in 5-30s for
    // user URLs; faster polling wastes round trips, slower feels laggy.
    // Hard ceiling at 90s of polling - beyond that something's broken
    // and the user should see a 'failed' state via the next /save click.
    const start = Date.now();
    const interval = setInterval(async () => {
      if (cancelled) return;
      if (Date.now() - start > 90_000) {
        clearInterval(interval);
        setCaptionsStatus("failed");
        return;
      }
      try {
        const res = await fetch(`/api/sessions/${sessionId}/captions-status`);
        if (!res.ok) return; // transient - keep polling
        type Resp =
          | { status: "ready"; cues: VideoCue[] }
          | { status: "pending" }
          | { status: "failed" }
          | { status: "unsupported"; subtype: CaptionsUnavailableSubtype };
        const j = (await res.json()) as Resp;
        if (j.status === "ready") {
          setCues(j.cues);
          setCaptionsStatus("ready");
          clearInterval(interval);
        } else if (j.status === "failed") {
          setCaptionsStatus("failed");
          clearInterval(interval);
        } else if (j.status === "unsupported") {
          setErrorSubtype(j.subtype);
          setCaptionsStatus("unsupported");
          clearInterval(interval);
        }
        // pending → keep polling
      } catch {
        // Network blip; keep polling.
      }
    }, 1500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [captionsStatus, sessionId]);
  const [currentSec, setCurrentSec] = useState(0);
  const [showAllCaptions, setShowAllCaptions] = useState(false);
  const [popover, setPopover] = useState<PopoverState>(null);
  const [savedItems, setSavedItems] = useState<SavedItemRow[]>(initialSavedItems);
  const [savedSheetOpen, setSavedSheetOpen] = useState(false);
  // Measured video wrapper height - used on desktop to cap the captions
  // aside at the same height as the player, so the two columns visually
  // match. Pure-CSS alternatives (aspect-video on the aside, absolute
  // positioning, items-stretch) all fail because the captions column is
  // narrower than the video column or because flex/grid stretch doesn't
  // constrain children that overflow.
  //
  // Callback ref + ResizeObserver: the previous version used `useRef` +
  // `useEffect([])`, which ran once on mount. But the component's first
  // render returns the "Preparing your video…" pending UI before this
  // ref-bearing div exists, so the effect saw `ref.current === null`
  // and never observed anything. When captions later arrived, the
  // captions aside rendered with `videoHeightPx` still null, leading to
  // the wrong height until the user refreshed (which mounted the page
  // straight into the ready state). A callback ref observes the element
  // exactly when it lands in the DOM, regardless of when that happens.
  const roRef = useRef<ResizeObserver | null>(null);
  const [videoHeightPx, setVideoHeightPx] = useState<number | null>(null);
  const setVideoWrapRef = useCallback((node: HTMLDivElement | null) => {
    // Tear down any previous observation when the ref's element changes
    // or unmounts (e.g. moving from `pending` UI to ready UI replaces
    // the rendered subtree).
    roRef.current?.disconnect();
    roRef.current = null;
    if (!node || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height ?? 0;
      if (h > 0) setVideoHeightPx(Math.round(h));
    });
    ro.observe(node);
    roRef.current = ro;
    // Seed an immediate measurement so the desktop aside isn't briefly
    // unstyled while we wait for the first ResizeObserver tick.
    const initial = node.getBoundingClientRect().height;
    if (initial > 0) setVideoHeightPx(Math.round(initial));
  }, []);
  useEffect(() => () => roRef.current?.disconnect(), []);

  // Note: deep-link auto-seek is handled by passing startAtSec → the
  // YouTubePlayer's `playerVars.start` (loads the video at that
  // timestamp natively). We previously had a useEffect calling
  // playerRef.current?.seekTo() here, but that path was unreliable -
  // the YouTube IFrame API can ignore seekTo calls issued during
  // player initialization, leaving the video at 0:00.
  // Caption-sync slider. Auto-generated YouTube captions sometimes lead
  // or lag the audio by a few hundred ms; this lets the user nudge them.
  // Range: -2.0s to +2.0s in 0.1s steps. Persisted per-clip in
  // localStorage so a user who calibrates once doesn't redo it.
  const [captionOffsetMs, setCaptionOffsetMs] = useState(0);
  const startedAtRef = useRef<number>(Date.now());
  const endedRef = useRef(false);

  // Hydrate saved offset on mount.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(`caption-offset:${clipId}`);
    if (raw === null) return;
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n >= -5000 && n <= 5000) setCaptionOffsetMs(n);
  }, [clipId]);

  // Persist on change. Skip the initial 0 to avoid clobbering a saved
  // value during the brief window between mount and the hydrate effect.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (captionOffsetMs === 0) {
      window.localStorage.removeItem(`caption-offset:${clipId}`);
    } else {
      window.localStorage.setItem(`caption-offset:${clipId}`, String(captionOffsetMs));
    }
  }, [captionOffsetMs, clipId]);

  // Active cue derivation. We APPLY the user's sync offset here:
  // positive offset = "captions are early, shift them later" (= subtract
  // from the time we're matching against). Linear scan - fine up to
  // thousands of cues; binary search if we ever ship really long videos.
  const effectiveTimeMs = currentSec * 1000 - captionOffsetMs;
  const activeCueIndex = useMemo(() => {
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i]!;
      if (effectiveTimeMs >= c.startMs && effectiveTimeMs <= c.endMs) return i;
    }
    return -1;
  }, [cues, effectiveTimeMs]);

  // Pause the video when a popover opens; resume when it closes ONLY
  // if we were the ones who paused it (don't override a user pause).
  // The user's actual intent on tap is "I want to read this without the
  // video moving on", so auto-pause is the right default.
  const pausedByPopoverRef = useRef(false);
  useEffect(() => {
    if (popover && !pausedByPopoverRef.current) {
      // Best-effort. If the player isn't ready yet pause() is a no-op.
      playerRef.current?.pause();
      pausedByPopoverRef.current = true;
    } else if (!popover && pausedByPopoverRef.current) {
      playerRef.current?.play();
      pausedByPopoverRef.current = false;
    }
  }, [popover]);

  // Caption-sync nudge handler. Each click of − or + on the sync row
  // adjusts the offset AND seeks the audio by the same delta, so the
  // user immediately hears the audio re-align with the now-shifted
  // captions. Without this, ±2s offsets often don't cross a 5-8s
  // cue boundary, and the on-screen caption looks unchanged.
  //
  // keepPaused: true so a deliberate user-pause isn't overridden by
  // the sync nudge resuming playback.
  const handleSyncNudge = useCallback((deltaMs: number) => {
    const handle = playerRef.current;
    if (!handle) return;
    const now = handle.getCurrentTime();
    // Clamp to >=0 (YouTube's seekTo tolerates negatives but it can
    // confuse the iframe player into a stuck state).
    const target = Math.max(0, now + deltaMs / 1000);
    handle.seekTo(target, { keepPaused: true });
  }, []);

  // Set of keys "<cueIndex>:<headword>" or "<cueIndex>:__sentence" for
  // captions to render saved-state highlighting. Recomputed when
  // savedItems changes.
  const savedKeys = useMemo(() => {
    const s = new Set<string>();
    for (const item of savedItems) {
      if (item.kind === "sentence") {
        s.add(`${item.cueIndex}:__sentence`);
      } else {
        s.add(`${item.cueIndex}:${item.headword}`);
      }
    }
    return s;
  }, [savedItems]);

  // Look up an existing saved row for a given (kind, headword, cueIndex)
  // so the popover can show "Saved · tap to remove".
  const findSavedId = useCallback(
    (kind: "word" | "sentence", headword: string, cueIndex: number): string | null => {
      const match = savedItems.find(
        (it) => it.kind === kind && it.headword === headword && it.cueIndex === cueIndex,
      );
      return match?.id ?? null;
    },
    [savedItems],
  );

  // ─── End-of-session ─────────────────────────────────────────────────
  const sendEndVideo = useCallback(
    (useKeepalive: boolean) => {
      if (endedRef.current) return;
      endedRef.current = true;
      const payload = JSON.stringify({
        captionsSnapshot: { cues, fetchedAt: Date.now() },
        durationWatchedSec: Math.round((Date.now() - startedAtRef.current) / 1000),
      });
      try {
        void fetch(`/api/sessions/${sessionId}/end-video`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          // keepalive: true lets the request continue past page-unload.
          // Capped at 64KB by the spec, which our snapshot fits within
          // for any reasonable cue count.
          keepalive: useKeepalive,
        });
      } catch {
        // Best-effort. The session still has the stub video_attempts row
        // from the start route, so History won't be empty.
      }
    },
    [cues, sessionId],
  );

  useEffect(() => {
    function onPageHide() {
      sendEndVideo(true);
    }
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [sendEndVideo]);

  function handleDone() {
    sendEndVideo(false);
    router.push("/app/saved");
  }

  // ─── Save / remove handlers ─────────────────────────────────────────
  const handleSaveWord = useCallback(
    async (def: WordLookupResult) => {
      if (popover?.kind !== "word") return;
      const { cueIndex, cue, word } = popover;
      const res = await fetch("/api/saved-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "word",
          headword: word.headword,
          surface: word.surface,
          clipId,
          videoExternalId: youtubeId,
          cueIndex,
          cueText: cue.text,
          cueStartMs: cue.startMs,
          cueEndMs: cue.endMs,
          definitionSnapshot: def,
        }),
      });
      if (!res.ok) {
        console.error("save word failed", res.status);
        return;
      }
      const j = (await res.json()) as { item: SavedItemRow };
      setSavedItems((prev) => {
        // Idempotent - if the same id is already in the list, replace.
        const filtered = prev.filter((p) => p.id !== j.item.id);
        return [...filtered, j.item];
      });
      setPopover(null);
    },
    [popover, clipId, youtubeId],
  );

  const handleSaveSentence = useCallback(
    async (def: SentenceLookupResult) => {
      if (popover?.kind !== "sentence") return;
      const { cueIndex, cue } = popover;
      // Sentence "headword" = sha256 of the normalized text. We compute
      // it server-side too via vocab/sentenceExplain; using the same
      // normalization would be ideal but the client doesn't have node:crypto.
      // Use a stable, conflict-resistant client-side derivation: the
      // first 32 chars of normalized text. The (userId, kind, headword,
      // clipId) unique index is per-clip, so collisions across different
      // clips are fine, and within one clip the chance of two different
      // cues sharing the same first 32 chars is negligible.
      const headword = cue.text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
      const res = await fetch("/api/saved-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "sentence",
          headword,
          surface: cue.text,
          clipId,
          videoExternalId: youtubeId,
          cueIndex,
          cueText: cue.text,
          cueStartMs: cue.startMs,
          cueEndMs: cue.endMs,
          definitionSnapshot: def,
        }),
      });
      if (!res.ok) {
        console.error("save sentence failed", res.status);
        return;
      }
      const j = (await res.json()) as { item: SavedItemRow };
      setSavedItems((prev) => {
        const filtered = prev.filter((p) => p.id !== j.item.id);
        return [...filtered, j.item];
      });
      setPopover(null);
    },
    [popover, clipId, youtubeId],
  );

  const handleRemoveSaved = useCallback(async (savedId: string) => {
    const res = await fetch(`/api/saved-items/${savedId}`, { method: "DELETE" });
    if (!res.ok) {
      console.error("remove failed", res.status);
      return;
    }
    setSavedItems((prev) => prev.filter((p) => p.id !== savedId));
    setPopover(null);
  }, []);

  // ─── Render ─────────────────────────────────────────────────────────
  if (errorSubtype) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 py-6">
        <Link
          href="/app/video"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to picker
        </Link>
        <div className="rounded-2xl border border-[var(--color-bad)]/20 bg-[var(--color-bad)]/5 p-6 text-sm text-[var(--color-bad)]">
          <p className="font-semibold">Captions unavailable</p>
          <p className="mt-1">{subtypeToCopy(errorSubtype)}</p>
        </div>
      </main>
    );
  }

  // Captions still being fetched by Inngest. Show a loading state so
  // the user knows what's happening; we won't mount the player until
  // cues are ready (without cues, taps would do nothing).
  if (captionsStatus === "pending") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 py-6">
        <Link
          href="/app/video"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to picker
        </Link>
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-6 py-12 text-center">
          {/* Simple animated dot - keeps a heartbeat feel without a
              dependency on a spinner component. */}
          <div className="flex gap-1">
            <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--color-ink-2)] [animation-delay:-0.3s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--color-ink-2)] [animation-delay:-0.15s]" />
            <span className="h-2 w-2 animate-bounce rounded-full bg-[var(--color-ink-2)]" />
          </div>
          <p className="text-sm font-medium text-[var(--color-ink)]">Preparing your video…</p>
          <p className="max-w-md text-xs text-[var(--color-mute)]">
            We&apos;re fetching the captions for this video. This usually takes 5-15 seconds.
          </p>
        </div>
      </main>
    );
  }

  if (captionsStatus === "failed") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-4 px-4 py-6">
        <Link
          href="/app/video"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to picker
        </Link>
        <div className="rounded-2xl border border-[var(--color-bad)]/20 bg-[var(--color-bad)]/5 p-6 text-sm text-[var(--color-bad)]">
          <p className="font-semibold">Couldn&apos;t fetch captions</p>
          <p className="mt-1">YouTube didn&apos;t respond in time. Try a different video, or come back in a few minutes.</p>
        </div>
      </main>
    );
  }

  const wordExistingId =
    popover?.kind === "word"
      ? findSavedId("word", popover.word.headword, popover.cueIndex)
      : null;
  const sentenceHeadword =
    popover?.kind === "sentence"
      ? popover.cue.text.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80)
      : "";
  const sentenceExistingId =
    popover?.kind === "sentence"
      ? findSavedId("sentence", sentenceHeadword, popover.cueIndex)
      : null;

  return (
    // `pb-24 sm:pb-5` reserves vertical clearance under the content so
    // the floating "Saved (N)" pill (fixed bottom-right) doesn't
    // overlap the caption-sync row at the bottom of the scroll. The
    // pill is ~44px tall + 16px gutter = ~60px; pb-24 (96px) covers
    // that with margin to spare on phones with home-indicator areas.
    // Desktop has no overlap risk because the captions panel is
    // height-capped beside the player, so the smaller py-5 stays.
    <main className="mx-auto flex min-h-dvh w-full max-w-7xl flex-col gap-4 px-4 pt-14 pb-24 sm:gap-5 sm:px-6 sm:py-5 sm:pt-16">
      {/* Header: focus mode hides the global nav. FocusExitButton
          provides "Back to videos" fixed top-left; we keep title +
          Done button here for the session-critical actions. */}
      <header className="flex items-center justify-between gap-3">
        <h1 className="line-clamp-1 flex-1 text-sm font-semibold tracking-tight sm:text-base">{title}</h1>
        <Button variant="secondary" size="sm" onClick={handleDone}>
          Done
        </Button>
      </header>

      {/* Mobile-first single-column. Desktop (lg) gets a two-column
          layout with captions on the right of the player.
          `lg:items-stretch` makes the captions column grow to match
          the video's height, so the two columns are visually balanced.
          7fr/4fr ratio gives the player ~64% of the row - wide enough
          to feel like the primary content. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[7fr_4fr] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-3">
          {/* Wrapped in a div so we can measure the rendered height with
              a ResizeObserver and pin the captions aside to it on desktop. */}
          <div ref={setVideoWrapRef}>
            <YouTubePlayer
              ref={playerRef}
              youtubeId={youtubeId}
              startAtSec={startAtSec}
              autoMount={startAtSec !== null && startAtSec !== undefined && startAtSec > 0}
              onTime={(s) => setCurrentSec(s)}
            />
          </div>
          {/* Mobile: active-only by default; toggle expands to all cues.
              Desktop: this row is hidden because the side panel always
              shows everything. */}
          <div className="lg:hidden">
            <InteractiveCaptions
              cues={cues}
              activeCueIndex={activeCueIndex}
              effectiveTimeMs={effectiveTimeMs}
              layout={showAllCaptions ? "all-with-highlight" : "active-only"}
              savedKeys={savedKeys}
              onWordTap={(cueIndex, word) => {
                if (word.isPunctuation) return;
                const cue = cues[cueIndex];
                if (!cue) return;
                setPopover({ kind: "word", cueIndex, cue, word });
              }}
              onSentenceTap={(cueIndex, cue) => {
                setPopover({ kind: "sentence", cueIndex, cue });
              }}
              onCueSeek={(_, cue) => {
                playerRef.current?.seekTo(cue.startMs / 1000);
              }}
            />
            <button
              type="button"
              onClick={() => setShowAllCaptions((v) => !v)}
              className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] py-2 text-xs font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
            >
              {showAllCaptions ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> Hide all captions
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> Show all captions
                </>
              )}
            </button>
            <CaptionSyncRow offsetMs={captionOffsetMs} setOffsetMs={setCaptionOffsetMs} onNudge={handleSyncNudge} />
          </div>
        </div>

        {/* Desktop side panel - always-visible all-captions list.
            Inline `height` set from videoHeightPx so the aside matches
            the player's measured height exactly. The captions panel
            inside scrolls; the sync row sits below at fixed height. */}
        <aside
          className="hidden lg:flex lg:min-h-0 lg:flex-col lg:gap-2"
          style={videoHeightPx ? { height: `${videoHeightPx}px` } : undefined}
        >
          <InteractiveCaptions
            cues={cues}
            activeCueIndex={activeCueIndex}
            effectiveTimeMs={effectiveTimeMs}
            layout="all-with-highlight"
            savedKeys={savedKeys}
            onWordTap={(cueIndex, word) => {
              if (word.isPunctuation) return;
              const cue = cues[cueIndex];
              if (!cue) return;
              setPopover({ kind: "word", cueIndex, cue, word });
            }}
            onSentenceTap={(cueIndex, cue) => {
              setPopover({ kind: "sentence", cueIndex, cue });
            }}
            onCueSeek={(_, cue) => {
              playerRef.current?.seekTo(cue.startMs / 1000);
            }}
          />
          <CaptionSyncRow offsetMs={captionOffsetMs} setOffsetMs={setCaptionOffsetMs} onNudge={handleSyncNudge} />
        </aside>
      </div>

      {/* Floating "Saved (N)" pill - bottom-right, above safe-area. */}
      <button
        type="button"
        onClick={() => setSavedSheetOpen(true)}
        className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-[var(--color-ink)] px-4 py-2.5 text-sm font-medium text-[var(--color-paper)] shadow-lg hover:opacity-90"
        style={{ marginBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <Bookmark className="h-4 w-4" />
        Saved ({savedItems.length})
      </button>

      {/* Word popover. */}
      <TapPopover
        open={popover?.kind === "word"}
        onClose={() => setPopover(null)}
        title="Word"
      >
        {popover?.kind === "word" && (
          <WordPopoverBody
            surface={popover.word.surface}
            headword={popover.word.headword}
            existingSavedId={wordExistingId}
            onSave={handleSaveWord}
            onRemove={handleRemoveSaved}
          />
        )}
      </TapPopover>

      {/* Sentence popover. */}
      <TapPopover
        open={popover?.kind === "sentence"}
        onClose={() => setPopover(null)}
        title="Explain this line"
      >
        {popover?.kind === "sentence" && (
          <SentencePopoverBody
            text={popover.cue.text}
            existingSavedId={sentenceExistingId}
            onSave={handleSaveSentence}
            onRemove={handleRemoveSaved}
          />
        )}
      </TapPopover>

      {/* Saved-items sheet. */}
      <SavedItemsSheet
        open={savedSheetOpen}
        onClose={() => setSavedSheetOpen(false)}
        items={[...savedItems].sort((a, b) => a.cueIndex - b.cueIndex)}
        onSeek={(item) => {
          playerRef.current?.seekTo(item.cueStartMs / 1000);
        }}
        onRemove={async (item) => {
          await handleRemoveSaved(item.id);
        }}
      />
    </main>
  );
}

function subtypeToCopy(subtype: CaptionsUnavailableSubtype): string {
  switch (subtype) {
    case "no-captions":
      return "This video has no captions. Try another one.";
    case "age-restricted":
      return "Age-restricted videos can't be used here.";
    case "video-removed":
      return "Video unavailable. The link might be wrong or the video might be private.";
    case "parse-failed":
      return "We couldn't read the captions on this video. Try a different one.";
  }
}

// CaptionSyncRow - small inline control to nudge caption timing.
//
// Why this exists: auto-generated YouTube captions sometimes lead or
// lag the audio by a few hundred ms. The user can click −/+ to shift
// captions later/earlier in 100ms steps. Bounded ±2.0s - beyond that
// it's almost always a wrong-track issue, not a sync issue.
//
// Why we ALSO seek the player on each nudge:
//   YouTube cues are 5-8 seconds long. Without a seek, a ±100ms or
//   even ±2000ms offset rarely crosses a cue boundary, so the active
//   line on screen looks unchanged - the user sees the offset number
//   tick up but the caption highlight stays put. Seeking the audio
//   by the same delta makes the change immediate and visceral: the
//   audio moves to where the (shifted) captions are pointing.
//
//   Direction: clicking + shifts captions LATER on the timeline (so
//   the cue that *was* at t=10s is now matched at t=10.1s). To make
//   the audio re-align with the now-shifted caption, we seek the
//   audio FORWARD by 100ms. Symmetric for −.
//
// Reset is a separate button rather than a "click to set 0" because
// users overshoot and want to bail to default; making reset prominent
// is friendlier than telling them "click − five times".
const SYNC_STEP_MS = 100;
const SYNC_MAX_MS = 2000;

function CaptionSyncRow({
  offsetMs,
  setOffsetMs,
  onNudge,
}: {
  offsetMs: number;
  setOffsetMs: (n: number) => void;
  /** Called with the delta in ms each time the user clicks − or +.
   *  Parent uses this to seek the player so the user immediately
   *  hears the audio re-align with the newly-shifted captions. */
  onNudge?: (deltaMs: number) => void;
}) {
  const dec = () => {
    const next = Math.max(-SYNC_MAX_MS, offsetMs - SYNC_STEP_MS);
    if (next === offsetMs) return; // hit the cap, don't fire onNudge
    setOffsetMs(next);
    onNudge?.(-SYNC_STEP_MS);
  };
  const inc = () => {
    const next = Math.min(SYNC_MAX_MS, offsetMs + SYNC_STEP_MS);
    if (next === offsetMs) return;
    setOffsetMs(next);
    onNudge?.(SYNC_STEP_MS);
  };
  // Reset clears the offset AND seeks the audio back by the same delta
  // so the user lands where they would've been with offset=0 from the
  // start. (i.e., undoes the cumulative seeks fired during nudging.)
  const reset = () => {
    if (offsetMs === 0) return;
    onNudge?.(-offsetMs);
    setOffsetMs(0);
  };
  const label =
    offsetMs === 0
      ? "in sync"
      : `${offsetMs > 0 ? "+" : ""}${(offsetMs / 1000).toFixed(1)}s`;

  return (
    <div className="mt-2 flex items-center justify-between gap-2 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-2 py-1 text-xs text-[var(--color-ink-2)]">
      <span className="pl-2 text-[var(--color-mute)]">Caption sync</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={dec}
          aria-label="Shift captions earlier"
          disabled={offsetMs <= -SYNC_MAX_MS}
          className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--color-line)] disabled:opacity-40 disabled:hover:bg-transparent"
        >
          −
        </button>
        <span className="min-w-[3.5rem] text-center font-mono text-[var(--color-ink)]">
          {label}
        </span>
        <button
          type="button"
          onClick={inc}
          aria-label="Shift captions later"
          disabled={offsetMs >= SYNC_MAX_MS}
          className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--color-line)] disabled:opacity-40 disabled:hover:bg-transparent"
        >
          +
        </button>
        {offsetMs !== 0 && (
          <button
            type="button"
            onClick={reset}
            className="ml-1 rounded-full px-2 py-0.5 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
