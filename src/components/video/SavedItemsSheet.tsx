"use client";

// SavedItemsSheet - bottom sheet (mobile) / inline panel (desktop) listing
// items saved from THIS clip during the current session. Shown when the
// user taps the floating "Saved (N)" pill.
//
// Tap an item to seek the player to its cueStartMs.

import { Bookmark, Play, Trash2, Type, Quote } from "lucide-react";
import { TapPopover } from "./TapPopover";
import { Button } from "@/components/ui/Button";
import type { SavedItemRow } from "@/lib/db/schema/video";

interface SavedItemsSheetProps {
  open: boolean;
  onClose: () => void;
  items: SavedItemRow[];
  onSeek: (item: SavedItemRow) => void;
  onRemove: (item: SavedItemRow) => Promise<void>;
}

export function SavedItemsSheet({ open, onClose, items, onSeek, onRemove }: SavedItemsSheetProps) {
  return (
    <TapPopover
      open={open}
      onClose={onClose}
      title={`Saved from this video (${items.length})`}
    >
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-[var(--color-mute)]">
          <Bookmark className="h-6 w-6" />
          Tap a word or “Explain” on a line to save it.
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => (
            <li
              key={item.id}
              className="group flex items-start gap-3 rounded-xl px-2 py-2 hover:bg-[var(--color-line)]"
            >
              <button
                type="button"
                onClick={() => {
                  onSeek(item);
                  onClose();
                }}
                aria-label="Jump to this moment"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]"
              >
                <Play className="h-3.5 w-3.5" />
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {item.kind === "word" ? (
                    <Type className="h-3 w-3 shrink-0 text-[var(--color-mute)]" />
                  ) : (
                    <Quote className="h-3 w-3 shrink-0 text-[var(--color-mute)]" />
                  )}
                  <span className="truncate text-sm font-medium text-[var(--color-ink)]">
                    {item.kind === "word" ? item.surface : truncate(item.cueText, 60)}
                  </span>
                </div>
                {item.kind === "word" && (
                  <p className="mt-0.5 truncate text-xs text-[var(--color-mute)]">
                    “{truncate(item.cueText, 90)}”
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void onRemove(item)}
                aria-label="Remove"
                className="shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </TapPopover>
  );
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}
