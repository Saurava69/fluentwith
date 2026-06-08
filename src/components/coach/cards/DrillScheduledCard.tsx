// DrillScheduledCard — confirmation that a personalized drill was
// generated and queued. Three render states:
//
//   1. Regular: drill is generated, queued, and ready. Shows the
//      drill type + a human description of what it targets +
//      "Open drills" link.
//   2. Empty: the user has no logged mistakes yet, so we couldn't
//      pick a rule to drill. Shows a "do a session first" hint.
//   3. Failed: rare, surfaces a soft error.

"use client";

import Link from "next/link";
import { ArrowRight, Info, Sparkles } from "lucide-react";
import { CardShell } from "./CardShell";

interface Props {
  type: string | null;
  /** The actual drill type the generator chose (may differ from the
   *  type the user/coach asked for). Used as the displayed label. */
  generatedType?: string | null;
  ruleKey: string | null;
  /** Human-readable description of the rule, pulled from the
   *  RULE_KEY_INDEX taxonomy. Used in the body text instead of the
   *  raw ruleKey (which reads like a code identifier). */
  ruleDescription?: string | null;
  /** True when the user has no logged mistakes yet (no recent
   *  practice sessions analyzed). Renders the empty-state variant. */
  empty?: boolean;
  /** Reason text for the empty-state variant. */
  emptyReason?: string | null;
}

const TYPE_LABELS: Record<string, string> = {
  fill_blank: "Fill the blank",
  rewrite: "Rewrite",
  minimal_pair: "Minimal pair",
  scenario_prompt: "Scenario prompt",
  shadowing: "Shadowing",
  vocab_swap: "Vocab swap",
};

export function DrillScheduledCard({
  type, generatedType, ruleKey, ruleDescription, empty, emptyReason,
}: Props) {
  // Empty-state variant: no drill was queued because the user has no
  // mistakes to target. Don't pretend a drill exists.
  if (empty) {
    return (
      <CardShell
        icon={Info}
        title="No drill yet"
        footer={
          <Link
            href="/app/practice"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-mute)] hover:text-[var(--color-ink-2)]"
          >
            Open practice <ArrowRight className="h-3 w-3" />
          </Link>
        }
      >
        <p className="text-sm text-[var(--color-ink-2)]">
          {emptyReason ?? "I need a few practice sessions first to spot patterns worth drilling. Try a casual or workplace session, then come back."}
        </p>
      </CardShell>
    );
  }

  // Regular variant.
  const effectiveType = generatedType ?? type;
  const label = effectiveType ? (TYPE_LABELS[effectiveType] ?? effectiveType) : "Drill";
  return (
    <CardShell
      icon={Sparkles}
      title="Drill queued"
      meta={label}
      footer={
        <Link
          href="/app/drills"
          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-mute)] hover:text-[var(--color-ink-2)]"
        >
          Open drills <ArrowRight className="h-3 w-3" />
        </Link>
      }
    >
      <p className="text-sm text-[var(--color-ink-2)]">
        I queued a {label.toLowerCase()} drill
        {ruleDescription
          ? <> for <strong className="text-[var(--color-ink)]">{ruleDescription.toLowerCase().replace(/\.$/, "")}</strong></>
          : ruleKey
            ? <> targeting <strong className="text-[var(--color-ink)]">{humanizeRuleKey(ruleKey)}</strong></>
            : null}
        . Open drills to attempt it.
      </p>
    </CardShell>
  );
}

/** Format a ruleKey like "tense.simple_past_for_present_perfect" as
 *  "simple past for present perfect" so it reads as English. Used as
 *  fallback when the RULE_KEY_INDEX description isn't available. */
function humanizeRuleKey(ruleKey: string): string {
  // Strip leading category prefix if present, then snake_case →
  // spaces. The taxonomy stores keys without category prefixes, but
  // the model occasionally emits "category.ruleKey" combined.
  const tail = ruleKey.includes(".") ? ruleKey.split(".").pop() ?? ruleKey : ruleKey;
  return tail.replace(/_/g, " ").trim();
}
