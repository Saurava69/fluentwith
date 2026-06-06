"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";

const LANGUAGES = [
  "Hindi", "Spanish", "Mandarin", "Arabic", "Portuguese", "Bengali", "Russian",
  "Japanese", "French", "German", "Korean", "Vietnamese", "Turkish", "Tamil",
  "Telugu", "Marathi", "Punjabi", "Gujarati", "Other",
];

type Step = 0 | 1 | 2 | 3;

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(0);
  const [submitting, setSubmitting] = useState(false);

  const [goal, setGoal] = useState("");
  const [language, setLanguage] = useState("");
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced">("intermediate");

  async function finish() {
    setSubmitting(true);
    try {
      await fetch("/api/me/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryGoal: goal.trim() || null,
          nativeLanguage: language || null,
          defaultDifficulty: level,
        }),
      });
      router.replace("/app");
    } catch {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 py-6 sm:gap-8 sm:px-6 sm:py-10">
      <header className="flex items-center justify-between">
        {step > 0 ? (
          <button
            type="button"
            onClick={() => setStep((step - 1) as Step)}
            className="inline-flex items-center gap-1 text-sm text-[var(--color-mute)] hover:text-[var(--color-ink)]"
          >
            <ChevronLeft className="h-4 w-4" /> Back
          </button>
        ) : (
          <span />
        )}
        <span className="font-mono text-xs text-[var(--color-mute)]">{step + 1} / 3</span>
        <button
          type="button"
          onClick={finish}
          disabled={submitting}
          className="text-xs text-[var(--color-mute)] hover:text-[var(--color-ink)]"
        >
          Skip
        </button>
      </header>

      {step === 0 && (
        <section className="flex flex-col gap-5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">What are you working toward?</h1>
          <p className="text-sm text-[var(--color-ink-2)]">
            One sentence. Be specific. We&apos;ll quietly tune drills toward this.
          </p>
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={3}
            placeholder="e.g. Pass my visa interview in 4 weeks. Or, sound natural in standups at work."
            className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-3 py-2 text-sm focus:border-[var(--color-ink)] focus:outline-none"
          />
          <Button onClick={() => setStep(1)} className="self-end">
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        </section>
      )}

      {step === 1 && (
        <section className="flex flex-col gap-5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">What&apos;s your first language?</h1>
          <p className="text-sm text-[var(--color-ink-2)]">
            Helps the AI flag interference patterns common to your L1 (e.g., article use, prepositions).
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {LANGUAGES.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLanguage(l)}
                className={`rounded-full border px-3 py-2 text-sm transition ${language === l
                    ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                    : "border-[var(--color-line)] bg-[var(--color-paper-2)] hover:bg-[var(--color-line)]"
                  }`}
              >
                {l}
              </button>
            ))}
          </div>
          <Button onClick={() => setStep(2)} className="self-end">
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        </section>
      )}

      {step === 2 && (
        <section className="flex flex-col gap-5">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Where are you starting?</h1>
          <p className="text-sm text-[var(--color-ink-2)]">
            Pick the difficulty that feels honest. You can change this per session.
          </p>
          <div className="flex flex-col gap-2">
            {(["beginner", "intermediate", "advanced"] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setLevel(opt)}
                className={`rounded-2xl border px-4 py-3 text-left transition ${level === opt
                    ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper)]"
                    : "border-[var(--color-line)] bg-[var(--color-paper-2)] hover:bg-[var(--color-line)]"
                  }`}
              >
                <div className="text-sm font-semibold capitalize">{opt}</div>
                <div className={`text-xs ${level === opt ? "opacity-90" : "text-[var(--color-mute)]"}`}>
                  {opt === "beginner" && "Simple words, slow pace, lots of help."}
                  {opt === "intermediate" && "Everyday English with idioms and follow-ups."}
                  {opt === "advanced" && "Idiomatic, fast, pushed harder."}
                </div>
              </button>
            ))}
          </div>
          {/* Mode discovery - quick nudge so the user knows what's available
              once they finish onboarding. Includes video as a first-class
              option alongside the speaking modes. We deliberately don't
              make this an interactive picker; the home dashboard has the
              proper mode-card grid. This is just orientation. */}
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--color-mute)]">
              What you&apos;ll have access to
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-ink-2)]">
              7 voice-conversation modes (casual, interview, workplace, travel, networking, debate,
              storytelling), reading-aloud with pronunciation feedback, and{" "}
              <strong className="text-[var(--color-ink)]">Video practice</strong> - tap any word
              in real YouTube captions to learn it. All free.
            </p>
          </div>
          <Button onClick={finish} disabled={submitting} className="self-end">
            {submitting ? "Saving…" : "Start practicing"} <ArrowRight className="h-4 w-4" />
          </Button>
        </section>
      )}
    </main>
  );
}
