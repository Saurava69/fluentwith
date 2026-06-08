// Generate the extension's icon set from the FluentWith logo.
//
// Source: ../public/fluentwithlogo.jpg — a 1024×1024 image where the
// abstract glyph mark sits in the UPPER half and the "Fluentwith"
// wordmark sits in the lower half, both centered on a light-gray
// (#ECECEC) padded canvas. The Chrome Web Store icons should show
// ONLY the glyph (no wordmark, no padding) at 16, 32, 48, and 128px.
// At 16px the wordmark would be unreadable mush; the abstract mark
// reads cleanly even at favicon size.
//
// Pipeline:
//   1. Load the JPG.
//   2. Crop to the top ~55% of the canvas — empirically the glyph
//      occupies about y=278..624 of a 1024-tall image, while the
//      wordmark sits below y=640. A top crop of 0..560 keeps the
//      glyph + a bit of breathing room and excludes the wordmark
//      entirely. We trim the gray padding next, so the exact crop
//      ratio doesn't have to be perfect — it just has to drop the
//      wordmark.
//   3. Trim the gray background (sharp.trim() crops the outer
//      rectangle of pixels matching the corner color).
//   4. Pad to a square + add an inner margin so the glyph doesn't
//      kiss the circle edge after masking.
//   5. Composite onto a soft circular plate (rounded brand backdrop)
//      with a circular alpha mask so the corners are transparent.
//      This makes the toolbar / store icon read as a coherent disc
//      no matter what background Chrome puts behind it.
//   6. Resize to each target size and write as PNG.
//
// We could rasterize the SVG directly but that needs librsvg/inkscape,
// which aren't installed. The JPG produces identical pixels at icon
// sizes so this path is sufficient.

import sharp from "sharp";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const SRC = join(repoRoot, "public", "fluentwithlogo.jpg");
const OUT_DIR = join(here, "..", "icons");

// Target sizes the manifest references. The store-listing icon is
// 128×128 (we reuse icons/128.png for that upload too).
const SIZES = [16, 32, 48, 128];

// Inner working canvas. We render at this size, then downscale to
// each target. Larger than 128 so the circle edge stays smooth at
// 128 and gets antialiased cleanly down to 16.
const WORK = 512;

// Inset the glyph inside the circle so it doesn't touch the rim.
// Empirically 12% of WORK on each side reads well — too tight feels
// crowded; too loose feels like a logo floating in white space.
const GLYPH_INSET = Math.round(WORK * 0.12);

// The circular plate behind the glyph. A soft off-white reads well on
// both Chrome's light and dark UI without competing with the blue
// glyph. RGBA so the corners outside the circle stay fully transparent.
const PLATE_BG = { r: 255, g: 255, b: 255, alpha: 1 };

mkdirSync(OUT_DIR, { recursive: true });

// 1. Crop to the upper portion to exclude the wordmark.
const upper = await sharp(SRC)
  .extract({ left: 0, top: 0, width: 1024, height: 560 })
  .toBuffer();

// 2. Trim gray padding via sharp.trim() (compares against the top-
//    left pixel; threshold 10 catches gentle JPEG noise).
const trimmed = await sharp(upper).trim({ threshold: 10 }).toBuffer();
const meta = await sharp(trimmed).metadata();
const tw = meta.width ?? 0;
const th = meta.height ?? 0;
console.log(`trimmed glyph: ${tw}×${th}px`);

// 3. Resize the glyph to fit inside the circle's interior square,
//    then center it on a transparent WORK×WORK canvas. fit:"inside"
//    preserves aspect ratio; the centering math accounts for the
//    glyph's actual proportions.
const interior = WORK - GLYPH_INSET * 2;
const glyphResized = await sharp(trimmed)
  .resize(interior, interior, {
    fit: "inside",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .toBuffer();
const gMeta = await sharp(glyphResized).metadata();

// 4. Compose: solid white circle plate + glyph centered on top + a
//    circular alpha mask that punches out everything outside the
//    disc. We do this in two SVG composite layers because sharp's
//    primitives don't have a native circle clip.
const circleSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WORK}" height="${WORK}">
    <defs>
      <radialGradient id="bg" cx="50%" cy="40%" r="65%">
        <stop offset="0%" stop-color="#ffffff" />
        <stop offset="100%" stop-color="#f3f5f8" />
      </radialGradient>
    </defs>
    <circle cx="${WORK / 2}" cy="${WORK / 2}" r="${WORK / 2}" fill="url(#bg)"/>
   </svg>`,
);

const plate = await sharp(circleSvg).png().toBuffer();

const composed = await sharp(plate)
  .composite([
    {
      input: glyphResized,
      left: Math.round((WORK - (gMeta.width ?? interior)) / 2),
      top: Math.round((WORK - (gMeta.height ?? interior)) / 2),
    },
  ])
  .png()
  .toBuffer();

// 5. Apply the circular alpha mask. We render a white circle on a
//    fully-transparent background and use it as the "destination-in"
//    mask: only pixels under the white survive; everything outside
//    becomes transparent. sharp.composite with blend:"dest-in"
//    + a white-on-transparent mask gives the circular cut.
const maskSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WORK}" height="${WORK}">
    <circle cx="${WORK / 2}" cy="${WORK / 2}" r="${WORK / 2}" fill="white"/>
   </svg>`,
);
const masked = await sharp(composed)
  .composite([{ input: maskSvg, blend: "dest-in" }])
  .png()
  .toBuffer();

// 6. Resize to each target size with high-quality kernel; PNG
//    compression at max so the file size stays tight even with
//    gradient + antialiased edges.
for (const size of SIZES) {
  const out = join(OUT_DIR, `${size}.png`);
  await sharp(masked)
    .resize(size, size, {
      kernel: "lanczos3",
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9, palette: false })
    .toFile(out);
  console.log(`wrote ${out}`);
}

void PLATE_BG; // referenced only via the SVG; silence unused warning
