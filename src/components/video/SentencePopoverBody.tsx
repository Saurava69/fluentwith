"use client";

// SentencePopoverBody - same pattern as WordPopoverBody but for sentence-
// level explanations. Fetches /api/vocab/lookup with kind:"sentence".

import { useEffect, useRef, useState } from "react";
import { Loader2, BookmarkPlus, BookmarkCheck, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { speak, useTtsSupported } from "@/lib/utils/tts";

export interface SentenceLookupResult {
  kind: "sentence";
  explanation: string;
  paraphrase: string;
  idioms?: string[];
}

interface SentencePopoverBodyProps {
  text: string;
  /** Existing saved-item id for this (sentence, clipId), or null. */
  existingSavedId: string | null;
  onSave: (def: SentenceLookupResult) => Promise<void>;
  onRemove: (savedId: string) => Promise<void>;
}

type FetchState =
  | { status: "loading" }
  | { status: "ready"; def: SentenceLookupResult }
  | { status: "error"; message: string };

export function SentencePopoverBody({
  text,
  existingSavedId,
  onSave,
  onRemove,
}: SentencePopoverBodyProps) {
  const [state, setState] = useState<FetchState>({ status: "loading" });
  const [working, setWorking] = useState(false);
  // Hydration-safe TTS support check (see tts.ts comment).
  const ttsSupported = useTtsSupported();
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState({ status: "loading" });
    void fetch("/api/vocab/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "sentence", text }),
      signal: ctrl.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`lookup failed (${res.status})`);
        const def = (await res.json()) as SentenceLookupResult;
        setState({ status: "ready", def });
      })
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setState({ status: "error", message: err.message });
      });
    return () => ctrl.abort();
  }, [text]);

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
      {/* The sentence text. Speaker icon hovers in the top-right when
          TTS is supported - speaks the full sentence. "Saved" badge
          appears here when the row already exists, mirroring the
          word-popover pattern. */}
      <div className="relative rounded-lg bg-[var(--color-paper-2)] px-3 py-2 pr-12">
        <p className="text-sm italic text-[var(--color-ink-2)]">
          &ldquo;{text}&rdquo;
        </p>
        {ttsSupported && (
          <button
            type="button"
            onClick={() => speak(text)}
            aria-label="Pronounce this sentence"
            className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--color-mute)] transition hover:bg-[var(--color-paper)] hover:text-[var(--color-coral)]"
          >
            <Volume2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {existingSavedId && (
        <span className="self-start inline-flex items-center gap-1 rounded-full bg-[var(--color-good,#2d8f5d)]/15 px-2 py-0.5 text-xs font-medium text-[var(--color-good,#2d8f5d)]">
          <BookmarkCheck className="h-3 w-3" />
          Saved
        </span>
      )}

      {state.status === "loading" && (
        <div className="flex items-center gap-2 py-2 text-sm text-[var(--color-mute)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Explaining…
        </div>
      )}

      {state.status === "error" && (
        <div className="rounded-lg border border-[var(--color-bad)]/20 bg-[var(--color-bad)]/5 px-3 py-2 text-sm text-[var(--color-bad)]">
          Couldn&apos;t load explanation. Try again.
        </div>
      )}

      {state.status === "ready" && (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-mute)]">
              Meaning
            </span>
            <p className="text-sm leading-relaxed text-[var(--color-ink)]">{state.def.explanation}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-mute)]">
              In simpler words
            </span>
            <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{state.def.paraphrase}</p>
          </div>
          {state.def.idioms && state.def.idioms.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-mute)]">
                Idioms / non-literal
              </span>
              <ul className="flex flex-wrap gap-1.5">
                {state.def.idioms.map((idiom, i) => (
                  <li
                    key={i}
                    className="rounded-full bg-[var(--color-paper-2)] px-2.5 py-0.5 text-xs text-[var(--color-ink-2)]"
                  >
                    {idiom}
                  </li>
                ))}
              </ul>
            </div>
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
