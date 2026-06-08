// Floating chip rendered just below the user's selection.
//
// Uses page-relative coords (selection.pageRect) so it scrolls with the
// selected word naturally - no scroll listener / re-measure needed.
// The mark is the actual extension icon (loaded via chrome.runtime.getURL)
// so the chip matches the toolbar icon, the popup, and the store listing
// — one visual identity across every surface.

import type { CSSProperties } from "react";
import type { SelectionEvent } from "./Selection";

interface Props {
  pageRect: SelectionEvent["pageRect"];
  label: string;
  onClick: () => void;
}

// Resolve the icon URL once. chrome.runtime.getURL returns
// chrome-extension://<id>/icons/32.png; the file is whitelisted under
// web_accessible_resources so pages can load it without CORS errors.
// 32px is the right SVG-icon density for our 14-16px chip mark — the
// browser scales it down with high-quality interpolation.
const ICON_URL = chrome.runtime.getURL("icons/32.png");

export function Chip({ pageRect, label, onClick }: Props) {
  const style: CSSProperties = {
    left: pageRect.left + pageRect.width / 2,
    top: pageRect.bottom + 8,
    transform: "translate(-50%, 0)",
  };
  return (
    <button
      type="button"
      className="fw-chip"
      style={style}
      onMouseDown={(e) => e.preventDefault() /* keep selection alive */}
      onClick={onClick}
      aria-label={`Look up "${label}" with FluentWith`}
    >
      <img className="fw-chip-mark fw-chip-mark--img" src={ICON_URL} alt="" aria-hidden="true" />
      <span>Look up</span>
    </button>
  );
}
