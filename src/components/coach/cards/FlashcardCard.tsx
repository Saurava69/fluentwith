// FlashcardCard — confirmation that a word was saved. The save
// already fired server-side; the card is read-only with a link to
// /app/saved.

"use client";

import Link from "next/link";
import { ArrowRight, BookmarkCheck } from "lucide-react";
import { CardShell } from "./CardShell";

interface Props {
  word: string;
  definition: string;
  example?: string;
  partOfSpeech?: string;
  ipa?: string;
}

export function FlashcardCard({ word, definition, example, partOfSpeech, ipa }: Props) {
  return (
    <CardShell
      icon={BookmarkCheck}
      title="Flashcard saved"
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
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="text-lg font-semibold tracking-tight text-[var(--color-ink)]">
            {word}
          </span>
          {partOfSpeech && (
            <span className="rounded-full bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-ink-2)]">
              {partOfSpeech}
            </span>
          )}
          {ipa && (
            <span className="font-mono text-xs text-[var(--color-mute)]">{ipa}</span>
          )}
        </div>
        <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
          {definition}
        </p>
        {example && (
          <p className="border-l-2 border-[var(--color-line)] pl-3 text-xs italic text-[var(--color-mute)]">
            “{example}”
          </p>
        )}
      </div>
    </CardShell>
  );
}
