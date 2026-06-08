// Shared layout for inset action cards. Used by all five action card
// types so they look like a family and the enter animation stays
// consistent.
//
// Cards sit INSIDE the assistant message's accent-stripe container —
// rendered as a child of <AssistantMessage> in CoachClient. They do
// NOT break out of the chat column.

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface Props {
  icon: LucideIcon;
  title: string;
  /** Optional right-side metadata (e.g. "5 questions", "Saved ✓"). */
  meta?: ReactNode;
  /** Card body. */
  children: ReactNode;
  /** Optional footer for primary/secondary action buttons. */
  footer?: ReactNode;
}

export function CardShell({ icon: Icon, title, meta, children, footer }: Props) {
  return (
    <div className="coach-card-enter mt-3 overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)]">
      {/* Header row: icon + title + meta. */}
      <div className="flex items-center gap-2 border-b border-[var(--color-line)] px-4 py-2.5">
        <Icon
          className="h-4 w-4 shrink-0"
          style={{ color: "var(--coach-accent)" }}
          aria-hidden
        />
        <span className="flex-1 truncate text-sm font-semibold tracking-tight text-[var(--color-ink)]">
          {title}
        </span>
        {meta && (
          <span className="shrink-0 text-xs text-[var(--color-mute)]">{meta}</span>
        )}
      </div>
      {/* Body. */}
      <div className="px-4 py-3.5">
        {children}
      </div>
      {footer && (
        <div className="flex items-center justify-end gap-2 border-t border-[var(--color-line)] bg-[var(--color-paper)] px-4 py-2.5">
          {footer}
        </div>
      )}
    </div>
  );
}
