"use client";

// /app/progress - rebuilt to actually motivate.
//
// Sections, top to bottom:
//   1. Hero strip: CEFR level + current streak + cadence dots (last 30d)
//   2. Personalization brief (unchanged shape - driven by profile snapshot)
//   3. Score trend sparkline (last 14 ENDED sessions, mixed conv + reading)
//   4. Practice mix bar (sessions per mode, last 30d)
//   5. Top recurring patterns (with friendly labels)
//   6. Fixed patterns celebration (drill-closeouts, recent)
//   7. Trends-by-category chips (existing data, repositioned)
//
// Everything renders from two endpoints:
//   - /api/me/profile  (estimated level, brief, top mistakes, trends)
//   - /api/me/progress (streak, cadence, byMode, scoreTrend, fixedRules)

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Flame, CheckCircle2, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { PageTitle } from "@/components/nav/PageTitle";
import { Badge } from "@/components/ui/Badge";
import { RULE_KEY_INDEX } from "@/lib/personalization/ruleKeys";

// ─── Types from the two endpoints ────────────────────────────────────────
interface ProfileSnapshot {
  estimatedLevel: string | null;
  topMistakes: { ruleKey: string; category: string; count: number; example: string }[];
  trends: Record<string, "improving" | "stable" | "regressing">;
  brief: string;
  computedAt: string;
}

interface ProgressData {
  streak: { current: number; longest: number };
  cadence: { date: string; active: boolean }[];
  daysActiveLast30: number;
  byMode: { mode: string; count: number }[];
  scoreTrend: { sessionId: string; mode: string; endedAt: string; overall: number }[];
  fixedRules: { ruleKey: string; category: string; example: string; fixedAt: string }[];
}

const TREND_LABEL = {
  improving: { tone: "good" as const, Icon: TrendingDown, copy: "Improving" },
  stable: { tone: "neutral" as const, Icon: Minus, copy: "Stable" },
  regressing: { tone: "bad" as const, Icon: TrendingUp, copy: "Regressing" },
};

const MODE_LABEL: Record<string, string> = {
  casual: "Casual",
  interview: "Interview",
  workplace: "Workplace",
  travel: "Travel",
  networking: "Networking",
  debate: "Debate",
  storytelling: "Storytelling",
  reading: "Reading",
};

// Format the last segment of a dotted ruleKey into something humans read.
// e.g. "pronunciation.final-cluster.ks-cluster" → "Final 'ks' cluster".
// Falls back to the raw key when the structure doesn't fit.
function friendlyRuleLabel(ruleKey: string): string {
  const k = RULE_KEY_INDEX[ruleKey];
  if (k?.description) {
    // The description is one sentence; trim to a clause for the chip.
    return k.description.split(/[.,-]/, 1)[0].slice(0, 60);
  }
  // Best-effort prettify the key itself.
  const last = ruleKey.split(".").pop() ?? ruleKey;
  return last.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ProgressPage() {
  const [profile, setProfile] = useState<ProfileSnapshot | null>(null);
  const [data, setData] = useState<ProgressData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [pRes, dRes] = await Promise.all([
          fetch("/api/me/profile"),
          fetch("/api/me/progress"),
        ]);
        const pJson = await pRes.json().catch(() => ({}));
        const dJson = await dRes.json().catch(() => ({}));
        if (cancelled) return;
        setProfile(pJson.snapshot ?? null);
        setData(dJson ?? null);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Couldn't load progress.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6">
      <PageTitle title="Your progress" />

      {/* ── 1. Hero strip ──────────────────────────────────────────────── */}
      <HeroStrip profile={profile} data={data} />

      {/* ── 2. Personalization brief ───────────────────────────────────── */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Personalization brief
          </div>
          {profile && (
            <span className="text-[11px] text-[var(--color-mute)]">
              Updated {new Date(profile.computedAt).toLocaleDateString()}
            </span>
          )}
        </div>
        <p className="text-sm leading-relaxed text-[var(--color-ink-2)]">
          {profile?.brief || (
            <span className="italic text-[var(--color-mute)]">
              Run a few sessions and your brief will appear here.
            </span>
          )}
        </p>
      </section>

      {/* ── 3. Score trend ─────────────────────────────────────────────── */}
      <ScoreTrend points={data?.scoreTrend ?? []} />

      {/* ── 4. Practice mix ────────────────────────────────────────────── */}
      <PracticeMix byMode={data?.byMode ?? []} />

      {/* ── 5. Top recurring patterns ──────────────────────────────────── */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
            Top recurring patterns (last 30 days)
          </div>
          <Link
            href="/app/drills"
            className="text-xs text-[var(--color-coral)] hover:text-[var(--color-ink)]"
          >
            See drills →
          </Link>
        </div>
        {!profile ? (
          <p className="text-sm text-[var(--color-mute)]">Loading…</p>
        ) : profile.topMistakes.length === 0 ? (
          <p className="text-sm text-[var(--color-mute)]">No recurring patterns yet - keep practicing.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {profile.topMistakes.map((m) => (
              <li
                key={m.ruleKey}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] px-3 py-2 text-sm"
              >
                <Badge>{m.category}</Badge>
                <span className="flex-1 truncate text-[var(--color-ink)]">
                  {friendlyRuleLabel(m.ruleKey)}
                </span>
                {m.example && (
                  <span className="text-[11px] italic text-[var(--color-mute)]">
                    e.g. &ldquo;{m.example}&rdquo;
                  </span>
                )}
                <span className="ml-auto font-mono tabular-nums text-[var(--color-ink)]">
                  {m.count}×
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── 6. Fixed patterns ──────────────────────────────────────────── */}
      <FixedPatterns fixedRules={data?.fixedRules ?? []} />

      {/* ── 7. Category trends ─────────────────────────────────────────── */}
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Category trends (last 14 days vs prior 14)
        </div>
        {profile && Object.keys(profile.trends).length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(profile.trends).map(([cat, tr]) => {
              const def = TREND_LABEL[tr];
              const Icon = def.Icon;
              return (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-2.5 py-1 text-xs"
                >
                  <Icon className="h-3 w-3" />
                  <span className="font-medium capitalize">{cat}</span>
                  <span className="text-[var(--color-mute)]">· {def.copy}</span>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-[var(--color-mute)]">Not enough data yet.</p>
        )}
      </section>

      {error && (
        <div className="rounded-xl bg-[color-mix(in_oklab,var(--color-bad),white_88%)] px-4 py-3 text-sm text-[var(--color-bad)]">
          {error}
        </div>
      )}
    </main>
  );
}

// ─── Hero strip ─────────────────────────────────────────────────────────
function HeroStrip({
  profile,
  data,
}: {
  profile: ProfileSnapshot | null;
  data: ProgressData | null;
}) {
  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4">
        <div className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
          Estimated level
        </div>
        <div className="mt-1 text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
          {profile?.estimatedLevel ?? "-"}
        </div>
        <div className="text-[11px] text-[var(--color-mute)]">CEFR estimate, updated daily</div>
      </div>

      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4">
        <div className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">Streak</div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-3xl font-semibold tabular-nums text-[var(--color-coral)]">
            {data?.streak.current ?? 0}
          </span>
          <Flame className="h-5 w-5 text-[var(--color-coral)]" />
        </div>
        <div className="text-[11px] text-[var(--color-mute)]">
          Longest: {data?.streak.longest ?? 0} day{data?.streak.longest === 1 ? "" : "s"}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-4">
        <div className="text-[10px] uppercase tracking-wider text-[var(--color-mute)]">
          Cadence (last 30d)
        </div>
        <div className="mt-2 flex h-7 items-end gap-[2px]">
          {(data?.cadence ?? []).map((c) => (
            <div
              key={c.date}
              title={`${c.date} - ${c.active ? "practiced" : "off"}`}
              className={`h-full flex-1 rounded-sm ${c.active ? "bg-[var(--color-good)]" : "bg-[var(--color-paper-2)]"
                }`}
            />
          ))}
        </div>
        <div className="mt-1 text-[11px] text-[var(--color-mute)]">
          {data ? `${data.daysActiveLast30}/30 days active` : "-"}
        </div>
      </div>
    </section>
  );
}

// ─── Score trend (SVG sparkline, 14 sessions) ───────────────────────────
function ScoreTrend({ points }: { points: ProgressData["scoreTrend"] }) {
  // Build a smooth-enough polyline. Hand-rolled rather than pulling in
  // recharts for one chart; keeps bundle small and rendering deterministic.
  const W = 600;
  const H = 80;
  const PAD = 6;

  const path = useMemo(() => {
    if (points.length < 2) return null;
    const xs = points.map((_, i) => PAD + (i * (W - 2 * PAD)) / (points.length - 1));
    const ys = points.map((p) => {
      // Map 0..100 → H..PAD (inverted; higher score = higher on chart).
      return PAD + (1 - p.overall / 100) * (H - 2 * PAD);
    });
    return xs.map((x, i) => `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(" ");
  }, [points]);

  const latest = points[points.length - 1];
  const oldest = points[0];
  const delta = latest && oldest ? latest.overall - oldest.overall : 0;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Score trend (last {points.length || "-"} session{points.length === 1 ? "" : "s"})
        </div>
        {latest && (
          <div className="flex items-center gap-2 text-sm">
            <span className="font-mono tabular-nums text-[var(--color-ink)]">
              {latest.overall}
            </span>
            <span
              className={`text-xs ${delta > 0
                  ? "text-[var(--color-good)]"
                  : delta < 0
                    ? "text-[var(--color-bad)]"
                    : "text-[var(--color-mute)]"
                }`}
            >
              {delta > 0 ? "+" : ""}
              {delta}
            </span>
          </div>
        )}
      </div>
      {points.length === 0 ? (
        <p className="text-sm text-[var(--color-mute)]">
          Finish a couple of sessions to see your trend here.
        </p>
      ) : points.length === 1 ? (
        <p className="text-sm text-[var(--color-mute)]">
          One session in the books. Trend appears once you have two or more.
        </p>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label="Score trend over recent sessions"
        >
          {/* Faint gridlines at 50 and 75. */}
          <line
            x1={0}
            x2={W}
            y1={PAD + 0.5 * (H - 2 * PAD)}
            y2={PAD + 0.5 * (H - 2 * PAD)}
            stroke="currentColor"
            opacity={0.08}
          />
          <line
            x1={0}
            x2={W}
            y1={PAD + 0.25 * (H - 2 * PAD)}
            y2={PAD + 0.25 * (H - 2 * PAD)}
            stroke="currentColor"
            opacity={0.08}
          />
          {path && (
            <path
              d={path}
              fill="none"
              stroke="var(--color-coral)"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {points.map((p, i) => {
            const x = PAD + (i * (W - 2 * PAD)) / Math.max(1, points.length - 1);
            const y = PAD + (1 - p.overall / 100) * (H - 2 * PAD);
            return (
              <circle key={p.sessionId} cx={x} cy={y} r={2.5} fill="var(--color-coral)">
                <title>
                  {p.overall} · {MODE_LABEL[p.mode] ?? p.mode} ·{" "}
                  {new Date(p.endedAt).toLocaleDateString()}
                </title>
              </circle>
            );
          })}
        </svg>
      )}
    </section>
  );
}

// ─── Practice mix (per-mode bar, last 30d) ──────────────────────────────
function PracticeMix({ byMode }: { byMode: ProgressData["byMode"] }) {
  const total = byMode.reduce((s, m) => s + m.count, 0);
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-paper-2)] p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-mute)]">
          Practice mix (last 30 days)
        </div>
        <span className="text-xs text-[var(--color-mute)]">
          {total} session{total === 1 ? "" : "s"}
        </span>
      </div>
      {total === 0 ? (
        <p className="text-sm text-[var(--color-mute)]">No completed sessions in the last 30 days.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {byMode
            .slice()
            .sort((a, b) => b.count - a.count)
            .map((m) => {
              const pct = (m.count / total) * 100;
              return (
                <div key={m.mode} className="flex items-center gap-3 text-sm">
                  <span className="w-24 flex-shrink-0 text-[var(--color-ink)]">
                    {MODE_LABEL[m.mode] ?? m.mode}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--color-paper-2)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-coral)]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono tabular-nums text-[var(--color-mute)]">
                    {m.count}
                  </span>
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}

// ─── Fixed patterns (drill closeouts) ───────────────────────────────────
function FixedPatterns({ fixedRules }: { fixedRules: ProgressData["fixedRules"] }) {
  if (fixedRules.length === 0) return null;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--color-good)]/30 bg-[color-mix(in_oklab,var(--color-good),white_94%)] p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="h-4 w-4 text-[var(--color-good)]" />
        <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-good)]">
          Patterns you fixed
        </div>
      </div>
      <ul className="flex flex-wrap gap-2">
        {fixedRules.map((r, i) => (
          // (ruleKey, fixedAt) isn't unique — the same rule can be
          // closed out twice at the same ISO timestamp (drill batch
          // resolutions land in microseconds of each other and serialize
          // to the same string). Suffix with the array index so React
          // never sees two children with the same key. Order is stable
          // for a given server response, so this doesn't churn diffs.
          <li
            key={`${r.ruleKey}-${r.fixedAt}-${i}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-good)]/30 bg-[var(--color-paper-2)] px-3 py-1 text-xs"
          >
            <CheckCircle2 className="h-3 w-3 text-[var(--color-good)]" />
            <span className="font-medium text-[var(--color-ink)]">
              {friendlyRuleLabel(r.ruleKey)}
            </span>
            {r.example && (
              <span className="italic text-[var(--color-mute)]">
                · &ldquo;{r.example}&rdquo;
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
