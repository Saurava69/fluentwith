// Brand lockup - the small circular glyph + wordmark used in headers,
// footers, and the login page.
//
// The visual mark is the same circular glyph the Chrome extension uses
// in its toolbar — we render it from /icon-512.png (regenerated from
// the source logo by `npm run build:icons`, see scripts/build-site-icons.mjs).
// next/image downscales the 512px master per slot, so a single source
// works from favicon-tier 16px through retina hero 64px+.
//
// Why not the historic /fluentwithlogo.svg: that file is the full
// logo-on-gray-padded-square with the "fluentwith" wordmark baked into
// the image, which doubled the wordmark when we showed the text label
// next to it AND clashed with the page background. The new circular
// glyph has transparent corners and no embedded text, so it sits
// cleanly on any surface and matches the extension's identity.
//
// Two display modes:
//   <BrandLockup />               glyph + "fluentwith" text wordmark
//   <BrandLockup iconOnly />      glyph only (compact mobile slots)

import Image from "next/image";

interface Props {
  /** Hide the text wordmark - show just the circular glyph. */
  iconOnly?: boolean;
  /** Pixel size of the glyph. Wordmark text scales with it. */
  size?: number;
  className?: string;
}

export function BrandLockup({ iconOnly = false, size = 32, className = "" }: Props) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Image
        src="/icon-512.png"
        alt="fluentwith"
        width={size}
        height={size}
        priority
        // No border-radius wrapper — the PNG already has transparent
        // corners outside the circular glyph, so the asset is its own
        // mask. Adding a rounded-lg clip here would clip the circle
        // into a square-with-rounded-corners, which is the opposite
        // of what we want.
      />
      {!iconOnly && (
        <span className="text-sm font-semibold tracking-tight">fluentwith</span>
      )}
    </span>
  );
}
