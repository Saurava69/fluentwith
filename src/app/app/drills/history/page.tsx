"use client";

// /app/drills/history - review past drill attempts.
//
// Two things on this page:
//   1. A small accuracy chart (last 14 days). Each bar is one day; height
//      = drill count, color = accuracy. Cheap visual signal of consistency.
//   2. A list of completed drills, newest first. Each card shows the
//      original prompt, your answer, a correctness badge, the feedback,
//      and when you attempted it.
//
// The data is already saved by /api/exercises/[id]/attempt - this page
// just makes it visible. See `listCompletedExercisesWithAttempts` in
// src/lib/db/queries/exercises.ts.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, XCircle, MinusCircle, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { ExercisePayload } from "@/lib/db/schema/exercises";

type DrillType =
  | "fill_blank"
  | "rewrite"
  | "minimal_pair"
  | "scenario_prompt"
  | "shadowing"
  | "vocab_swap";

interface HistoryItem {
  id: string;
  type: DrillType;
  prompt: string;
  payload: ExercisePayload;
  difficulty: "beginner" | "intermediate" | "advanced";
  targetCategory: string | null;
  targetRuleKeys: string[];
  completedAt: string;
  attempt: {
    response: unknown;
    isCorrect: boolean | null;
    feedback: string | null;
    attemptedAt: string;
  } | null;
}

type Filter = "all" | "correct" | "incorrect";

export default function DrillsHistoryPage() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/me/exercises/history");
        if (!res.ok) throw new Error(`Couldn't load history (${res.status})`);
        const data = await res.json();
        if (!cancelled) setItems(data.history ?? []);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Couldn't load history.");
          setItems([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!items) return [];
    if (filter === "all") return items;
    if (filter === "correct") return items.filter((i) => i.attempt?.isCorrect === true);
    return items.filter((i) => i.attempt?.isCorrect === false);
  }, [items, filter]);

  const stats = useMemo(() => {
    if (!items) return { total: 0, correct: 0, incorrect: 0, ungraded: 0 };
    let correct = 0,
      incorrect = 0,
      ungraded = 0;
    for (const i of items) {
      if (i.attempt?.isCorrect === true) correct++;
      else if (i.attempt?.isCorrect === false) incorrect++;
      else ungraded++;
    }
    return { total: items.length, correct, incorrect, ungraded };
  }, [items]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <header className="flex items-center justify-between gap-3">
        <Link
          href="/app/drills"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Drills</span>
        </Link>
        <h1 className="text-base font-semibold tracking-tight">Drill history</h1>
        <span className="w-12" />
      </header>

      {/* ── Summary + 14-day chart ────────────────────────────────────── */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:p-5">
        <div className="grid grid-cols-3 gap-3 text-center">
          <Stat label="Completed" value={stats.total} />
          <Stat label="Correct" value={stats.correct} tone="good" />
          <Stat
            label="Accuracy"
            value={
              stats.correct + stats.incorrect > 0
                ? `${Math.round((stats.correct / (stats.correct + stats.incorrect)) * 100)}%`
                : "-"
            }
          />
        </div>
        <AccuracyChart items={items ?? []} />
      </section>

      {/* ── Filter ────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1.5">
        <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
          All ({stats.total})
        </FilterChip>
        <FilterChip active={filter === "correct"} onClick={() => setFilter("correct")}>
          Correct ({stats.correct})
        </FilterChip>
        <FilterChip active={filter === "incorrect"} onClick={() => setFilter("incorrect")}>
          Incorrect ({stats.incorrect})
        </FilterChip>
      </div>

      {/* ── List ──────────────────────────────────────────────────────── */}
      {items === null ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--color-mute)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : error ? (
        <div className="rounded-xl bg-[color-mix(in_oklab,var(--color-bad),white_88%)] px-4 py-3 text-sm text-[var(--color-bad)]">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-6 text-center text-sm text-[var(--color-mute)]">
          {items.length === 0
            ? "No completed drills yet. Open the drills page and try one."
            : "No drills match this filter."}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filtered.map((it) => (
            <HistoryCard key={it.id} item={it} />
          ))}
        </ul>
      )}
    </main>
  );
}

// ─── Stat tile ───────────────────────────────────────────────────────────
function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "good" | "bad" }) {
  const color =
    tone === "good"
      ? "text-[var(--color-good)]"
      : tone === "bad"
        ? "text-[var(--color-bad)]"
        : "text-[var(--color-ink)]";
  return (
    <div>
      <div className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
      <div className="text-[11px] uppercase tracking-wider text-[var(--color-mute)]">{label}</div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-medium transition ${active
          ? "bg-[var(--color-ink)] text-[var(--color-paper)]"
          : "border border-[var(--color-line)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
        }`}
    >
      {children}
    </button>
  );
}

// ─── 14-day accuracy chart ──────────────────────────────────────────────
// Each column = one calendar day (local time), oldest on the left. Bar
// height = total drills that day. Bar color = correct/total ratio. A
// missed day is a single faint dot at the baseline so the rhythm is
// visible without dominating the chart.
function AccuracyChart({ items }: { items: HistoryItem[] }) {
  const days = 14;
  const dayBuckets = useMemo(() => {
    const out: { date: Date; total: number; correct: number }[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      out.push({ date: d, total: 0, correct: 0 });
    }
    for (const it of items) {
      if (!it.attempt) continue;
      const t = new Date(it.attempt.attemptedAt);
      t.setHours(0, 0, 0, 0);
      const idx = Math.floor((t.getTime() - out[0].date.getTime()) / 86400_000);
      if (idx < 0 || idx >= days) continue;
      out[idx].total++;
      if (it.attempt.isCorrect === true) out[idx].correct++;
    }
    return out;
  }, [items]);

  const max = Math.max(1, ...dayBuckets.map((b) => b.total));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[11px] uppercase tracking-wider text-[var(--color-mute)]">Last 14 days</div>
      <div className="flex h-20 items-end gap-1">
        {dayBuckets.map((b, i) => {
          const heightPct = (b.total / max) * 100;
          const accuracy = b.total > 0 ? b.correct / b.total : 0;
          const color =
            b.total === 0
              ? "bg-[var(--color-paper-2)]"
              : accuracy >= 0.75
                ? "bg-[var(--color-good)]"
                : accuracy >= 0.5
                  ? "bg-[var(--color-coral)]"
                  : "bg-[var(--color-bad)]";
          return (
            <div
              key={i}
              className="group relative flex flex-1 items-end"
              title={`${b.date.toLocaleDateString()} - ${b.correct}/${b.total} correct`}
            >
              <div
                className={`w-full rounded-sm transition-all ${color}`}
                style={{
                  height: b.total === 0 ? "4px" : `${Math.max(8, heightPct)}%`,
                  opacity: b.total === 0 ? 0.4 : 1,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-[var(--color-mute)]">
        <span>{dayBuckets[0].date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

// ─── Per-drill card ──────────────────────────────────────────────────────
function HistoryCard({ item }: { item: HistoryItem }) {
  const { attempt } = item;
  const verdict =
    attempt?.isCorrect === true ? "correct" : attempt?.isCorrect === false ? "incorrect" : "ungraded";
  const VerdictIcon = verdict === "correct" ? CheckCircle2 : verdict === "incorrect" ? XCircle : MinusCircle;
  const verdictColor =
    verdict === "correct"
      ? "text-[var(--color-good)]"
      : verdict === "incorrect"
        ? "text-[var(--color-bad)]"
        : "text-[var(--color-mute)]";
  const verdictLabel =
    verdict === "correct" ? "Correct" : verdict === "incorrect" ? "Needs work" : "Not graded";

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="indigo">{prettyType(item.type)}</Badge>
            <Badge>{item.difficulty}</Badge>
            {item.targetCategory && (
              <span className="text-[11px] uppercase tracking-wider text-[var(--color-mute)]">
                {item.targetCategory}
              </span>
            )}
          </div>
          <p className="text-sm leading-relaxed text-[var(--color-ink)]">{item.prompt}</p>
        </div>
        <div className={`flex flex-shrink-0 items-center gap-1.5 text-xs font-medium ${verdictColor}`}>
          <VerdictIcon className="h-4 w-4" />
          <span className="hidden sm:inline">{verdictLabel}</span>
        </div>
      </div>

      {/* Your answer (type-specific renderer). */}
      {attempt && (
        <div className="rounded-xl bg-[var(--color-paper-2)] p-3">
          <div className="mb-1 text-[10px] uppercase tracking-wider text-[var(--color-mute)]">Your answer</div>
          <ResponseView type={item.type} response={attempt.response} payload={item.payload} />
        </div>
      )}

      {/* AI feedback. */}
      {attempt?.feedback && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-3">
          <div className="mb-1 text-[10px] uppercase tracking-wider text-[var(--color-mute)]">Feedback</div>
          <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">{attempt.feedback}</p>
        </div>
      )}

      <div className="flex items-center justify-between text-[11px] text-[var(--color-mute)]">
        <span>
          {attempt
            ? new Date(attempt.attemptedAt).toLocaleString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })
            : new Date(item.completedAt).toLocaleDateString()}
        </span>
        {item.targetRuleKeys.length > 0 && (
          <span title={item.targetRuleKeys.join(", ")} className="truncate text-right">
            Targets: {item.targetRuleKeys.slice(0, 2).join(", ")}
            {item.targetRuleKeys.length > 2 ? ` +${item.targetRuleKeys.length - 2}` : ""}
          </span>
        )}
      </div>
    </li>
  );
}

function prettyType(t: DrillType): string {
  switch (t) {
    case "fill_blank":
      return "Fill blank";
    case "rewrite":
      return "Rewrite";
    case "minimal_pair":
      return "Minimal pair";
    case "scenario_prompt":
      return "Scenario";
    case "shadowing":
      return "Shadowing";
    case "vocab_swap":
      return "Vocab swap";
  }
}

// ─── Type-specific response rendering ────────────────────────────────────
// We saved the raw `response` JSON. Rendering depends on drill type. For
// each type we show the QUESTION (from payload) alongside the user's
// ANSWER (from response), so the history card is self-contained - the
// user shouldn't have to remember what was being asked.
//
// Defensive: every `as` cast falls back gracefully if the shape is wrong
// (e.g., a future schema change), and JSON-stringify is the catch-all.
function ResponseView({
  type,
  response,
  payload,
}: {
  type: DrillType;
  response: unknown;
  payload: ExercisePayload;
}) {
  if (type === "fill_blank" || type === "vocab_swap") {
    const r = response as { answers?: unknown };
    const items = (payload as {
      items?: { sentence?: string; source?: string; awkwardSpan?: string; correct?: string }[];
    }).items ?? [];
    const answers = Array.isArray(r?.answers) ? (r.answers as string[]) : [];
    return (
      <ol className="ml-5 list-decimal space-y-3 text-sm">
        {items.map((item, i) => {
          const userAnswer = answers[i] ?? "";
          const correct = item.correct ?? "";
          const ok = correct ? userAnswer === correct : null;

          // The "question" looks different per type:
          //   fill_blank:  the sentence with a "___" placeholder
          //   vocab_swap:  the source sentence + the awkward span
          // For both, we show the QUESTION first, then the user's answer
          // beneath it.
          const questionText =
            type === "fill_blank"
              ? item.sentence ?? "(missing sentence)"
              : item.source ?? "(missing sentence)";

          return (
            <li key={i} className="flex flex-col gap-1.5">
              <p className="leading-snug text-[var(--color-ink)]">
                {type === "fill_blank"
                  ? renderSentenceWithBlank(questionText, userAnswer, correct, ok)
                  : questionText}
              </p>
              {type === "vocab_swap" && item.awkwardSpan && (
                <p className="text-[11px] text-[var(--color-mute)]">
                  Awkward phrase:{" "}
                  <span className="italic">&ldquo;{item.awkwardSpan}&rdquo;</span>
                </p>
              )}
              <div className="flex flex-wrap items-baseline gap-2 text-[var(--color-ink-2)]">
                <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
                  Your answer
                </span>
                <span
                  className={
                    ok === false
                      ? "text-[var(--color-bad)] line-through"
                      : ok === true
                        ? "font-medium text-[var(--color-good)]"
                        : ""
                  }
                >
                  {userAnswer || <em className="text-[var(--color-mute)]">(blank)</em>}
                </span>
                {ok === false && correct && (
                  <span className="text-[var(--color-good)]">→ {correct}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  if (type === "rewrite") {
    const r = response as { rewrite?: unknown };
    const text = typeof r?.rewrite === "string" ? r.rewrite : "";
    const p = payload as { source?: string; hint?: string };
    return (
      <div className="flex flex-col gap-3 text-sm">
        {p.source && (
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
              Original
            </span>
            <p className="leading-relaxed italic text-[var(--color-ink-2)]">
              &ldquo;{p.source}&rdquo;
            </p>
          </div>
        )}
        {p.hint && (
          <p className="text-[11px] text-[var(--color-mute)]">Hint: {p.hint}</p>
        )}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
            Your rewrite
          </span>
          <p className="leading-relaxed text-[var(--color-ink)]">
            {text || <em className="text-[var(--color-mute)]">(empty)</em>}
          </p>
        </div>
      </div>
    );
  }

  if (type === "minimal_pair") {
    const r = response as { picks?: unknown };
    const picks = Array.isArray(r?.picks) ? (r.picks as ("a" | "b")[]) : [];
    const pairs = (payload as { pairs?: { a?: string; b?: string; correct?: "a" | "b" }[] }).pairs ?? [];
    return (
      <ol className="ml-5 list-decimal space-y-2 text-sm">
        {pairs.map((pair, i) => {
          const pick = picks[i];
          const ok = pair.correct && pick ? pick === pair.correct : null;
          const correctText = pair.correct === "a" ? pair.a : pair.b;
          const userText = pick === "a" ? pair.a : pair.b;
          return (
            <li key={i} className="flex flex-col gap-0.5">
              <p className="text-[var(--color-ink)]">
                <span className="font-mono text-xs text-[var(--color-mute)]">A.</span> {pair.a}{" "}
                <span className="text-[var(--color-mute)]">/</span>{" "}
                <span className="font-mono text-xs text-[var(--color-mute)]">B.</span> {pair.b}
              </p>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
                  Your pick
                </span>
                <span
                  className={
                    ok === false
                      ? "text-[var(--color-bad)] line-through"
                      : ok === true
                        ? "font-medium text-[var(--color-good)]"
                        : ""
                  }
                >
                  {userText ?? <em className="text-[var(--color-mute)]">(none)</em>}
                </span>
                {ok === false && correctText && (
                  <span className="text-[var(--color-good)]">→ {correctText}</span>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    );
  }

  if (type === "scenario_prompt" || type === "shadowing") {
    const r = response as { transcript?: unknown };
    const text = typeof r?.transcript === "string" ? r.transcript : "";
    const p = payload as { prompt?: string; text?: string };
    // Scenario prompts have a `prompt`; shadowing has a `text` to imitate.
    const cue = type === "scenario_prompt" ? p.prompt : p.text;
    return (
      <div className="flex flex-col gap-3 text-sm">
        {cue && (
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
              {type === "shadowing" ? "Reference" : "Prompt"}
            </span>
            <p className="leading-relaxed italic text-[var(--color-ink-2)]">
              &ldquo;{cue}&rdquo;
            </p>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
            Your transcript
          </span>
          <p className="leading-relaxed text-[var(--color-ink)]">
            {text || <em className="text-[var(--color-mute)]">(no transcript)</em>}
          </p>
        </div>
      </div>
    );
  }

  // Defensive fallback for any future drill type.
  return (
    <pre className="overflow-x-auto text-xs leading-relaxed text-[var(--color-ink-2)]">
      {JSON.stringify(response, null, 2)}
    </pre>
  );
}

/**
 * Render a fill-in sentence with the user's answer (or the correct answer
 * if they were wrong) substituted in place of the "___" blank. Highlights
 * the substituted span so the user can see at a glance where their answer
 * went and whether it was right.
 *
 * If the sentence has no "___" placeholder (older drills, format drift),
 * we render the raw sentence to avoid losing the question entirely.
 */
function renderSentenceWithBlank(
  sentence: string,
  userAnswer: string,
  correct: string,
  ok: boolean | null,
): React.ReactNode {
  // Match common blank patterns: "___", "____", "_____" - three or more
  // underscores in a row. Case-insensitive case where the LLM produced
  // "_______" of varying length.
  const match = sentence.match(/_{3,}/);
  if (!match) return sentence;

  const before = sentence.slice(0, match.index ?? 0);
  const after = sentence.slice((match.index ?? 0) + match[0].length);
  const display = userAnswer || "(blank)";
  const colorClass =
    ok === true
      ? "bg-[color-mix(in_oklab,var(--color-good),white_85%)] text-[var(--color-good)]"
      : ok === false
        ? "bg-[color-mix(in_oklab,var(--color-bad),white_85%)] text-[var(--color-bad)] line-through"
        : "bg-[var(--color-paper-2)] text-[var(--color-mute)]";
  return (
    <>
      {before}
      <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${colorClass}`}>
        {display}
      </span>
      {ok === false && correct && (
        <span className="ml-1 inline-block rounded bg-[color-mix(in_oklab,var(--color-good),white_85%)] px-1.5 py-0.5 text-xs font-medium text-[var(--color-good)]">
          {correct}
        </span>
      )}
      {after}
    </>
  );
}
