"use client";

// TapPopover - branches by viewport.
//
//   < 640px  → fixed bottom sheet, full-width minus 16px gutters,
//              respects safe-area-inset-bottom for iOS home indicator.
//              Drag-handle on top, close button, swipe-down to dismiss,
//              tap-outside to dismiss, Escape to dismiss.
//   ≥ 640px  → centered modal-style popover anchored near the trigger.
//              We don't do floating-ui-style "anchor next to element"
//              because (a) it's complex, (b) for a definition popover
//              users primarily focus on the popover content, not
//              comparing it to the original word at a glance.
//
// The same children render in either container - content components don't
// know whether they're a sheet or a popover.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface TapPopoverProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Optional title rendered above the body. */
  title?: string;
}

export function TapPopover({ open, onClose, children, title }: TapPopoverProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);
  // Touch-drag state for swipe-down dismiss on mobile.
  const dragState = useRef<{ startY: number; deltaY: number } | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Escape-to-close + body scroll lock while open.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!mounted || !open) return null;

  function handleTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t) return;
    dragState.current = { startY: t.clientY, deltaY: 0 };
  }
  function handleTouchMove(e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t || !dragState.current) return;
    const delta = t.clientY - dragState.current.startY;
    if (delta > 0) {
      // Only resist downward drags. Upward drags clamp at 0.
      dragState.current.deltaY = delta;
      setDragOffset(delta);
    }
  }
  function handleTouchEnd() {
    if (!dragState.current) return;
    if (dragState.current.deltaY > 80) {
      onClose();
    }
    dragState.current = null;
    setDragOffset(0);
  }

  const content = (
    // The outer fixed layer is the click-outside / backdrop. Z-index well
    // above any in-page UI.
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Backdrop. */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" aria-hidden="true" />
      {/* Panel. */}
      <div
        ref={sheetRef}
        // Mobile: bottom sheet, full-width, rounded only at top, padding
        // bottom respects safe-area-inset. Desktop (sm:): card, centered.
        className={cn(
          "relative z-10 w-full max-w-[640px] bg-[var(--color-paper-2)] shadow-xl",
          "rounded-t-2xl sm:rounded-2xl sm:max-w-md",
          "max-h-[85dvh] overflow-y-auto",
        )}
        style={{
          // Drag-down translation on mobile (no-op on desktop).
          transform: dragOffset ? `translateY(${dragOffset}px)` : undefined,
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
          transition: dragOffset ? undefined : "transform 0.18s ease-out",
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Drag handle - visible on mobile only (no user-meaningful
            interaction needed on desktop). */}
        <div className="flex justify-center pt-2 pb-1 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-[var(--color-line)]" aria-hidden="true" />
        </div>
        {/* Header row. */}
        <div className="flex items-start justify-between gap-3 px-4 pt-2 sm:pt-4">
          <h2 className="text-base font-semibold tracking-tight text-[var(--color-ink)]">
            {title ?? ""}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mt-1 rounded-full p-1.5 text-[var(--color-mute)] hover:bg-[var(--color-line)] hover:text-[var(--color-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-4 pb-4 sm:pb-6">{children}</div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
