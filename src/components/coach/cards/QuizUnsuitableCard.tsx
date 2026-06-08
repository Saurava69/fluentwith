// QuizUnsuitableCard — rendered when the coach's create_quiz action
// determined the topic doesn't work as a multiple-choice quiz (e.g.
// "interview questions" or other open-ended prompts). Surfaces a
// helpful redirect to interview practice mode rather than rendering
// a broken/empty quiz card.

"use client";

import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";
import { CardShell } from "./CardShell";

interface Props {
  topic: string;
  reason: string;
}

/** Pull a likely link target from the reason string if the model
 *  included one (we instructed it to). Falls back to interview
 *  practice for open-ended topics. */
function inferRedirect(reason: string): { href: string; label: string } {
  const m = reason.match(/\/app\/practice\/(\w+)/);
  if (m) {
    const mode = m[1]!;
    return {
      href: `/app/practice/${mode}`,
      label: `Open ${mode} practice`,
    };
  }
  // Default: interview mode is the most common destination for
  // "interview-question quiz" requests, which is the most common
  // way users hit this branch.
  return { href: "/app/practice/interview", label: "Open interview practice" };
}

export function QuizUnsuitableCard({ topic, reason }: Props) {
  const redirect = inferRedirect(reason);
  return (
    <CardShell
      icon={GraduationCap}
      title={`Not a quiz topic`}
      meta={
        <span className="rounded-full bg-[var(--color-paper)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-mute)]">
          {topic}
        </span>
      }
      footer={
        <Link
          href={redirect.href}
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-coral)] hover:opacity-80"
        >
          {redirect.label} <ArrowRight className="h-3 w-3" />
        </Link>
      }
    >
      <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
        {reason}
      </p>
    </CardShell>
  );
}
