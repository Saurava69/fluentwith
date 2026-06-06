"use client";

import { useState } from "react";
import type { SessionTurn } from "@/types/session";
import type { TranscriptAnnotation } from "@/lib/schemas/analysis";
import { Badge } from "@/components/ui/Badge";

interface AnnotatedTranscriptProps {
  turns: SessionTurn[];
  annotations: TranscriptAnnotation[];
}

export function AnnotatedTranscript({ turns, annotations }: AnnotatedTranscriptProps) {
  const [open, setOpen] = useState<string | null>(null);

  // Group annotations by turnIndex.
  const byTurn = new Map<number, TranscriptAnnotation[]>();
  for (const a of annotations) {
    const list = byTurn.get(a.turnIndex) ?? [];
    list.push(a);
    byTurn.set(a.turnIndex, list);
  }

  return (
    <div className="flex flex-col gap-3">
      {turns.map((turn, i) => {
        const isUser = turn.role === "user";
        const anns = byTurn.get(i) ?? [];
        return (
          <div key={i} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-[0.95rem] leading-relaxed ${
                isUser
                  ? "bg-[var(--color-ink)] text-[var(--color-paper)] rounded-br-sm"
                  : "bg-[var(--color-paper-2)] text-[var(--color-ink)] rounded-bl-sm"
              }`}
            >
              <div>{renderWithMarks(turn.content, anns, isUser, open, setOpen, i)}</div>
              {anns.length > 0 && open?.startsWith(`${i}:`) && (
                <Tooltip
                  ann={anns[Number(open.split(":")[1])]}
                  onClose={() => setOpen(null)}
                  isUser={isUser}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function renderWithMarks(
  text: string,
  anns: TranscriptAnnotation[],
  isUser: boolean,
  open: string | null,
  setOpen: (k: string | null) => void,
  turnIndex: number,
): React.ReactNode {
  if (anns.length === 0) return text;
  // Simple sequential replacement: find each annotation's span and wrap it.
  let cursor = 0;
  const parts: React.ReactNode[] = [];
  anns.forEach((a, idx) => {
    const at = text.indexOf(a.span, cursor);
    if (at < 0) return;
    if (at > cursor) parts.push(text.slice(cursor, at));
    const key = `${turnIndex}:${idx}`;
    const active = open === key;
    parts.push(
      <button
        key={key}
        type="button"
        onClick={() => setOpen(active ? null : key)}
        className={`mx-0.5 rounded px-0.5 underline decoration-2 decoration-dotted underline-offset-2 transition-colors ${
          isUser
            ? "decoration-[var(--color-coral)] hover:bg-[var(--color-line)]/10"
            : "decoration-[var(--color-coral)] hover:bg-[var(--color-line)]"
        } ${active ? (isUser ? "bg-[var(--color-paper-2)]/10" : "bg-[var(--color-paper-2)]") : ""}`}
      >
        {a.span}
      </button>,
    );
    cursor = at + a.span.length;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function Tooltip({
  ann,
  onClose,
  isUser,
}: {
  ann: TranscriptAnnotation;
  onClose: () => void;
  isUser: boolean;
}) {
  const tones: Record<TranscriptAnnotation["issue"], "warn" | "bad" | "neutral" | "indigo"> = {
    grammar: "bad",
    "word-choice": "warn",
    filler: "neutral",
    "awkward-phrasing": "warn",
    "pronunciation-likely": "indigo",
    tense: "bad",
    preposition: "warn",
    article: "warn",
  };
  return (
    <div
      className={`mt-3 flex flex-col gap-2 rounded-xl p-3 text-sm ${
        isUser ? "bg-[var(--color-paper-2)]/10" : "bg-[var(--color-paper-2)] border border-[var(--color-line)]"
      }`}
    >
      <div className="flex items-center justify-between">
        <Badge tone={tones[ann.issue]}>{ann.issue.replace("-", " ")}</Badge>
        <button onClick={onClose} className="text-xs opacity-70 hover:opacity-100">
          close
        </button>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider opacity-60">Try</div>
        <div className="font-medium">{ann.better}</div>
      </div>
      <div className="text-xs opacity-80">{ann.why}</div>
    </div>
  );
}
