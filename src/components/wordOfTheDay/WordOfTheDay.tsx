"use client";

// WordOfTheDay - homepage section showing today's 3 vocabulary words.
//
// Used by:
//   - Marketing /         → variant="marketing" (CTA: sign up to practice)
//   - App /app            → variant="app"        (CTA: save / drill)
//
// Word selection is deterministic by UTC date (everyone sees the same
// words on the same day) - see lib/wordOfTheDay/words.ts. The list is
// committed to source so the marketing page renders instantly without
// any DB or LLM round trip.
//
// Per-card affordances:
//   - Tap the speaker icon → browser TTS via useSpeech() reads the word.
//     If TTS isn't supported on the device, the icon is hidden.
//   - "Save" button on the app variant - POSTs to /api/saved-items
//     with synthetic clipId "wotd:<YYYY-MM-DD>" so the entry shows up
//     in /app/saved alongside video saves. Marketing variant shows
//     "Sign up to save" instead.
//   - "Practice these" / "Try these in a session" CTA at the section
//     footer. App variant starts a chat session pre-loaded with the
//     day's words; marketing variant routes to /login (the auth entry
//     route - Auth.js redirects to /app on success by default).
//   - Share - copy a public link to today's words.

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Volume2, BookmarkPlus, BookmarkCheck, Share2, Loader2 } from "lucide-react";
import { useSpeech } from "@/hooks/useSpeech";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";
import type { Word } from "@/lib/wordOfTheDay/words";

interface Props {
  /** Pre-picked words from the server. Server picks via pickWordsForDate
   *  so the choice is consistent across surfaces and matches what an
   *  email or push notification would reference. */
  words: Word[];
  /** UTC date string the picks correspond to (YYYY-MM-DD). Used as
   *  part of the synthetic clipId on save and shown in the section
   *  header for clarity. */
  dateKey: string;
  /** Marketing variant for unauthenticated visitors; app variant for
   *  signed-in users. Differ in CTAs and which buttons render. */
  variant: "marketing" | "app";
}

interface SaveState {
  /** Per-word client-side flag for "saved this in this session". We
   *  don't fetch the user's saved set on render - too much work for a
   *  homepage section - so this only reflects what the user clicked
   *  during this page load. The server idempotency check handles
   *  the case where they already saved it on a prior visit. */
  [headword: string]: "idle" | "saving" | "saved" | "error";
}

export function WordOfTheDay({ words, dateKey, variant }: Props) {
  const router = useRouter();
  const { supported, speak, isSpeaking } = useSpeech();
  const [saveState, setSaveState] = useState<SaveState>({});
  const [practiceStarting, setPracticeStarting] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const speakWord = useCallback(
    (word: string) => {
      if (!supported.tts || isSpeaking) return;
      // Slightly slower than chat-mode default - words benefit from
      // emphasis on each syllable.
      void speak(word, { rate: 0.85 });
    },
    [supported.tts, isSpeaking, speak],
  );

  const saveWord = useCallback(
    async (w: Word) => {
      const key = w.word.toLowerCase();
      if (saveState[key] === "saving" || saveState[key] === "saved") return;
      setSaveState((s) => ({ ...s, [key]: "saving" }));
      try {
        const res = await fetch("/api/saved-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "word",
            headword: key,
            surface: w.word,
            // Synthetic source identifiers so WOTD saves coexist with
            // video saves under the unique (userId, kind, headword,
            // clipId) constraint. clipId encodes the date so the same
            // word from different days creates separate rows
            // (intentional - re-saving "serendipity" three months
            // apart preserves both contexts).
            clipId: `wotd:${dateKey}`,
            videoExternalId: "wotd",
            cueIndex: 0,
            cueText: w.example,
            cueStartMs: 0,
            cueEndMs: 0,
            definitionSnapshot: {
              kind: "word",
              headword: key,
              partOfSpeech: w.partOfSpeech,
              ipa: w.ipa,
              definition: w.definition,
              examples: [w.example],
            },
          }),
        });
        if (!res.ok) throw new Error(String(res.status));
        setSaveState((s) => ({ ...s, [key]: "saved" }));
      } catch {
        setSaveState((s) => ({ ...s, [key]: "error" }));
      }
    },
    [saveState, dateKey],
  );

  const startPractice = useCallback(async () => {
    if (practiceStarting) return;
    if (variant === "marketing") {
      router.push("/login");
      return;
    }
    setPracticeStarting(true);
    // App variant: start a casual-mode chat session, then deep-link to
    // it. The chat surface seeds the system prompt from the mode; we
    // pass the day's words as a hint via querystring so the AI knows
    // to weave them in. The chat page is responsible for picking that
    // up; if it doesn't, the worst case is a normal casual session,
    // which is still useful.
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "casual", difficulty: "intermediate" }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { id } = (await res.json()) as { id: string };
      const wordsParam = words.map((w) => w.word).join(",");
      router.push(`/app/practice/casual/${id}?wotd=${encodeURIComponent(wordsParam)}`);
    } catch (e) {
      console.error("[WordOfTheDay] couldn't start session:", e);
      setPracticeStarting(false);
    }
  }, [practiceStarting, variant, router, words]);

  const share = useCallback(async () => {
    const url = `https://fluentwith.com/?wotd=${dateKey}`;
    const text = `Today's English words on fluentwith: ${words.map((w) => w.word).join(", ")}`;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title: "Word of the day · fluentwith", text, url });
        return;
      } catch {
        // user cancelled or share failed - fall through to copy
      }
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      } catch {
        /* ignore */
      }
    }
  }, [dateKey, words]);

  return (
    <section className="flex flex-col gap-4">
      <header className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Word of the day
          </span>
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Today&apos;s vocabulary
          </h2>
        </div>
        <button
          type="button"
          onClick={share}
          aria-label="Share today's words"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-2)] transition hover:bg-[var(--color-line)]"
        >
          <Share2 className="h-3.5 w-3.5" />
          {shareCopied ? "Copied" : "Share"}
        </button>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {words.map((w) => {
          const key = w.word.toLowerCase();
          const state = saveState[key] ?? "idle";
          return (
            <article
              key={key}
              className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 transition hover:shadow-md sm:p-5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <h3 className="text-lg font-semibold tracking-tight text-[var(--color-ink)] sm:text-xl">
                    {w.word}
                  </h3>
                  <span className="font-mono text-xs text-[var(--color-mute)]">{w.ipa}</span>
                </div>
                {supported.tts && (
                  <button
                    type="button"
                    onClick={() => speakWord(w.word)}
                    disabled={isSpeaking}
                    aria-label={`Pronounce ${w.word}`}
                    className={cn(
                      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-paper-2)] text-[var(--color-ink-2)] transition hover:bg-[var(--color-line)]",
                      isSpeaking && "opacity-50",
                    )}
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <span className="inline-flex w-fit items-center rounded-full bg-[var(--color-paper-2)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-2)]">
                {w.partOfSpeech}
              </span>

              <p className="text-sm leading-relaxed text-[var(--color-ink)]">{w.definition}</p>

              <p className="rounded-lg bg-[var(--color-paper-2)] px-3 py-2 text-sm italic leading-snug text-[var(--color-ink-2)]">
                &ldquo;{w.example}&rdquo;
              </p>

              <div className="mt-1 flex items-center justify-end">
                {variant === "app" ? (
                  <Button
                    variant={state === "saved" ? "secondary" : "primary"}
                    size="sm"
                    onClick={() => void saveWord(w)}
                    disabled={state === "saving" || state === "saved"}
                    className="w-full sm:w-auto"
                  >
                    {state === "saving" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : state === "saved" ? (
                      <BookmarkCheck className="h-3.5 w-3.5" />
                    ) : (
                      <BookmarkPlus className="h-3.5 w-3.5" />
                    )}
                    {state === "saving"
                      ? "Saving…"
                      : state === "saved"
                        ? "Saved"
                        : state === "error"
                          ? "Try again"
                          : "Save"}
                  </Button>
                ) : (
                  <a
                    href="/login"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-paper-2)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-2)] transition hover:bg-[var(--color-line)]"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Sign up to save
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <div className="flex justify-center pt-1">
        <Button
          variant="primary"
          size="md"
          onClick={() => void startPractice()}
          disabled={practiceStarting}
        >
          {practiceStarting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {variant === "app" ? "Practice these in a session" : "Sign up to practice these"}
        </Button>
      </div>
    </section>
  );
}
