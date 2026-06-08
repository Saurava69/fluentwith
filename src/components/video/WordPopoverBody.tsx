"use client";

// WordPopoverBody - fetches /api/vocab/lookup, shows definition, lets the
// user save or unsave. The same `definitionSnapshot` payload returned by
// the lookup is sent verbatim to /api/saved-items on save - no second
// network call, no stale state.
//
// Already-saved detection: the parent passes in a function to query
// "have I saved this surface from this clip already?". If yes, the save
// button is replaced with a "Saved · tap to remove" affordance. The
// parent owns the saved-items list in memory so this component doesn't
// have to refetch on every popover open.

import { useEffect, useRef, useState } from "react";
import { Loader2, BookmarkPlus, BookmarkCheck, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { speak, useTtsSupported } from "@/lib/utils/tts";

export interface WordLookupResult {
  kind: "word";
  headword: string;
  partOfSpeech?: string;
  ipa?: string;
  definition: string;
  examples: string[];
}

interface WordPopoverBodyProps {
  /** Original surface form the user tapped (preserved casing/inflection). */
  surface: string;
  /** Lemma - what we send to /api/vocab/lookup. */
  headword: string;
  /** Existing saved-item id for this (surface, clipId), or null. */
  existingSavedId: string | null;
  onSave: (def: WordLookupResult) => Promise<void>;
  onRemove: (savedId: string) => Promise<void>;
}

type FetchState =
  | { status: "loading" }
  | { status: "ready"; def: WordLookupResult }
  | { status: "error"; message: string };

export function WordPopoverBody({
  surface,
  headword,
  existingSavedId,
  onSave,
  onRemove,
}: WordPopoverBodyProps) {
  const [state, setState] = useState<FetchState>({ status: "loading" });
  const [working, setWorking] = useState(false);
  // Hydration-safe TTS support check (see tts.ts comment).
  const ttsSupported = useTtsSupported();
  // Cache the abort controller so a fast popover-close doesn't fire the
  // saved row.
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState({ status: "loading" });
    void fetch("/api/vocab/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "word", headword }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`lookup failed (${res.status})`);
        }
        const def = (await res.json()) as WordLookupResult;
        setState({ status: "ready", def });
      })
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setState({ status: "error", message: err.message });
      });
    return () => ctrl.abort();
  }, [headword]);

  async function handleSave() {
    if (state.status !== "ready" || working) return;
    setWorking(true);
    try {
      await onSave(state.def);
    } finally {
      setWorking(false);
    }
  }

  async function handleRemove() {
    if (!existingSavedId || working) return;
    setWorking(true);
    try {
      await onRemove(existingSavedId);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 pt-2 sm:pt-3">
      {state.status === "loading" && (
        <div className="flex items-center gap-2 py-4 text-sm text-[var(--color-mute)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Looking up <span className="font-mono">{surface}</span>…
        </div>
      )}

      {state.status === "error" && (
        <div className="rounded-lg border border-[var(--color-bad)]/20 bg-[var(--color-bad)]/5 px-3 py-2 text-sm text-[var(--color-bad)]">
          Couldn&apos;t load definition for <span className="font-mono">{surface}</span>. Try again.
        </div>
      )}

      {state.status === "ready" && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-xl font-semibold tracking-tight text-[var(--color-ink)]">
              {state.def.headword}
            </span>
            {/* Pronounce the headword via the browser's speechSynthesis.
                Speaks state.def.headword (the resolved lemma) since
                that's what the user is "learning" - the surface form
                they tapped is shown as a hint and could be an
                inflection. */}
            {ttsSupported && (
              <button
                type="button"
                onClick={() => speak(state.def.headword)}
                aria-label={`Pronounce "${state.def.headword}"`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--color-mute)] transition hover:bg-[var(--color-paper-2)] hover:text-[var(--color-coral)]"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            )}
            {/* Tell the user what we resolved if it differs from what they tapped */}
            {state.def.headword.toLowerCase() !== surface.toLowerCase() && (
              <span className="text-xs text-[var(--color-mute)]">tapped: {surface}</span>
            )}
            {state.def.partOfSpeech && (
              <span className="rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-2)]">
                {state.def.partOfSpeech}
              </span>
            )}
            {state.def.ipa && (
              <span className="font-mono text-sm text-[var(--color-mute)]">{state.def.ipa}</span>
            )}
            {/* "Saved" badge: separate from the Save/Remove button at
                the bottom because users glance at the header first. A
                quick visual confirmation here means they don't have to
                read the bottom button to know the state. */}
            {existingSavedId && (
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[var(--color-good,#2d8f5d)]/15 px-2 py-0.5 text-xs font-medium text-[var(--color-good,#2d8f5d)]">
                <BookmarkCheck className="h-3 w-3" />
                Saved
              </span>
            )}
          </div>
          <p className="text-sm leading-relaxed text-[var(--color-ink)]">{state.def.definition}</p>
          {state.def.examples.length > 0 && (
            <ul className="flex flex-col gap-1.5 border-l-2 border-[var(--color-line)] pl-3">
              {state.def.examples.map((ex, i) => (
                <li key={i} className="text-sm italic text-[var(--color-ink-2)]">
                  &ldquo;{ex}&rdquo;
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 flex justify-end">
            {existingSavedId ? (
              <Button
                variant="secondary"
                size="md"
                onClick={handleRemove}
                disabled={working}
                className="w-full sm:w-auto"
              >
                <BookmarkCheck className="h-4 w-4" />
                {working ? "Removing…" : "Saved · tap to remove"}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                onClick={handleSave}
                disabled={working}
                className="w-full sm:w-auto"
              >
                <BookmarkPlus className="h-4 w-4" />
                {working ? "Saving…" : "Save"}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
