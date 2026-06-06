"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface BrowserSupportNoticeProps {
  onSubmit: (text: string) => void;
  disabled?: boolean;
}

export function BrowserSupportNotice({ onSubmit, disabled }: BrowserSupportNoticeProps) {
  const [text, setText] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSubmit(trimmed);
    setText("");
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2 rounded-xl border border-[var(--color-warn)]/30 bg-[color-mix(in_oklab,var(--color-warn),white_88%)] px-4 py-3 text-sm text-[var(--color-ink-2)]">
        <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-[var(--color-warn)]" />
        <div>
          <strong>Voice input isn&apos;t supported in this browser.</strong> Type your replies below - speech still
          plays from the AI partner if your browser supports it. For voice-to-voice, try Chrome or Edge.
        </div>
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled}
          placeholder="Type your reply…"
          className="flex-1 rounded-full border border-[var(--color-line)] bg-[var(--color-paper-2)] px-4 py-2.5 text-sm focus:border-[var(--color-ink)] focus:outline-none disabled:opacity-50"
        />
        <Button type="submit" disabled={disabled || !text.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
