// FlashcardsBatchCard — confirmation card for save_flashcards
// (plural). Renders a compact list of newly-saved words plus a tally
// of any skipped duplicates. The saves already fired server-side.
//
// Visual style matches FlashcardCard so a single-save and a 5-save
// both feel like the same family of cards.

"use client";

import Link from "next/link";
import { ArrowRight, BookmarkCheck } from "lucide-react";
import { CardShell } from "./CardShell";

interface SavedCard {
  word: string;
  definition: string;
  example?: string;
  partOfSpeech?: string;
  ipa?: string;
}

interface Props {
  saved: SavedCard[];
  /** Words skipped because they were already saved for this user, or
   *  because a per-card save failed. The card lists them inline so
   *  the user can see the dedupe explicitly. */
  skipped: { word: string; reason: "already-saved" | "error" }[];
}

export function FlashcardsBatchCard({ saved, skipped }: Props) {
  // Empty state — every word the model proposed was already saved.
  // Don't render an action card pretending we saved something; show
  // a one-line note instead so the user understands.
  if (saved.length === 0 && skipped.length > 0) {
    return (
      <CardShell
        icon={BookmarkCheck}
        title="Already saved"
      >
        <p className="text-sm text-[var(--color-ink-2)]">
          You already had {skipped.length === 1 ? "this word" : `all ${skipped.length} of these`} saved:{" "}
          <span className="text-[var(--color-ink)]">
            {skipped.map((s) => s.word).join(", ")}
          </span>
        </p>
      </CardShell>
    );
  }

  return (
    <CardShell
      icon={BookmarkCheck}
      title={`${saved.length} flashcard${saved.length === 1 ? "" : "s"} saved`}
      meta={
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--color-good,#2d8f5d)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--color-good,#2d8f5d)]">
          Saved
        </span>
      }
      footer={
        <Link
          href="/app/saved"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-mute)] hover:text-[var(--color-ink-2)]"
        >
          Open saved <ArrowRight className="h-3 w-3" />
        </Link>
      }
    >
      <ul className="flex flex-col divide-y divide-[var(--color-line)]">
        {saved.map((card) => (
          <li key={card.word} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-base font-semibold tracking-tight text-[var(--color-ink)]">
                {card.word}
              </span>
              {card.partOfSpeech && (
                <span className="rounded-full bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-2)]">
                  {card.partOfSpeech}
                </span>
              )}
              {card.ipa && (
                <span className="font-mono text-[11px] text-[var(--color-mute)]">{card.ipa}</span>
              )}
            </div>
            <p className="text-sm leading-snug text-[var(--color-ink-2)]">
              {card.definition}
            </p>
            {card.example && (
              <p className="border-l-2 border-[var(--color-line)] pl-2.5 text-xs italic text-[var(--color-mute)]">
                “{card.example}”
              </p>
            )}
          </li>
        ))}
      </ul>
      {skipped.length > 0 && (
        <p className="mt-3 text-xs text-[var(--color-mute)]">
          Skipped {skipped.length} already-saved word{skipped.length === 1 ? "" : "s"}:{" "}
          {skipped.map((s) => s.word).join(", ")}
        </p>
      )}
    </CardShell>
  );
}
