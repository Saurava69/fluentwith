// Generate the website's favicon + PWA icon set from the FluentWith logo.
//
// Source: ./public/fluentwithlogo.jpg — a 1024×1024 image where the
// abstract glyph mark sits in the UPPER half and the "fluentwith"
// wordmark sits in the lower half, both centered on a light-gray
// (#ECECEC) padded canvas.
//
// We want the website's favicon, apple-touch-icon, and PWA icons to
// match the extension's toolbar icon — i.e. JUST THE CIRCULAR GLYPH,
// no wordmark, no padding. This is the same pipeline as
// extension/scripts/build-icons.mjs, just emitting the website's
// filename set:
//
//   public/favicon-16x16.png
//   public/favicon-32x32.png
//   public/favicon-48x48.png
//   public/favicon.ico                 (multi-size: 16, 32, 48)
//   public/apple-touch-icon.png        (180×180)
//   public/apple-touch-icon-180x180.png
//   public/android-chrome-192x192.png
//   public/android-chrome-512x512.png
//   public/icon-512.png                (single source for BrandLockup
//                                       to render the in-page mark)
//
// The pipeline (identical to the extension):
//   1. Load the JPG and crop to the top ~55% to drop the wordmark.
//   2. Trim the gray padding via sharp.trim().
//   3. Resize the glyph to fit inside a circle's interior square,
//      centred on a transparent canvas.
//   4. Composite onto a soft circular plate, then mask everything
//      outside the circle to fully transparent.
//   5. Resize to each target size with the lanczos3 kernel.
//
// Run via: `node ./scripts/build-site-icons.mjs`
// Wired into package.json as `npm run build:icons` (added alongside
// this file so a fresh checkout can regenerate the set).

import sharp from "sharp";
import pngToIcoModule from "png-to-ico";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

// png-to-ico exports its function as the CommonJS module.exports, which
// becomes the `default` property under ESM interop. Pick whichever shape
// is present so this works regardless of how the package resolves.
const pngToIco = pngToIcoModule.default ?? pngToIcoModule;

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const SRC = join(repoRoot, "public", "fluentwithlogo.jpg");
const OUT_DIR = join(repoRoot, "public");

// Inner working canvas. Larger than any output target so the circle
// edge stays smooth at 512 and gets antialiased cleanly down to 16.
const WORK = 1024;

// Inset the glyph inside the circle so it doesn't touch the rim.
// Same 12% as the extension — empirically reads well at every size.
const GLYPH_INSET = Math.round(WORK * 0.12);

async function main() {
  // 1. Crop to the upper portion to exclude the wordmark.
  //    Empirically (probing this exact source via sharp.trim across a
  //    range of crop heights):
  //      top..560 → trimmed 288×286   (cuts off the bottom of the f)
  //      top..600 → trimmed 288×326   (full glyph)
  //      top..640 → trimmed 288×325   (still glyph-only, with margin)
  //      top..660 → trimmed 530×386   (wordmark joins; breaks)
  //    So the glyph's true bottom is at y≈620 and the wordmark starts
  //    around y≈660. We crop at 0..640 to give the glyph some safety
  //    margin while staying well below the wordmark zone.
  const upper = await sharp(SRC)
    .extract({ left: 0, top: 0, width: 1024, height: 640 })
    .toBuffer();

  // 2. Trim the gray background. sharp.trim compares against the
  //    top-left pixel; threshold 10 catches gentle JPEG noise.
  const trimmed = await sharp(upper).trim({ threshold: 10 }).toBuffer();
  const tMeta = await sharp(trimmed).metadata();
  console.log(`trimmed glyph: ${tMeta.width}×${tMeta.height}px`);

  // 3. Resize the glyph to fit inside the circle's interior square,
  //    on a fully transparent canvas. fit:"inside" preserves the
  //    glyph's aspect ratio.
  const interior = WORK - GLYPH_INSET * 2;
  const glyphResized = await sharp(trimmed)
    .resize(interior, interior, {
      fit: "inside",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .toBuffer();
  const gMeta = await sharp(glyphResized).metadata();

  // 4. Composite: a soft white-radial-gradient circle plate plus
  //    the glyph centred on it, then mask everything outside the
  //    circle to alpha 0.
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

  // 5. Apply the circular alpha mask via dest-in compositing.
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WORK}" height="${WORK}">
      <circle cx="${WORK / 2}" cy="${WORK / 2}" r="${WORK / 2}" fill="white"/>
     </svg>`,
  );
  const masked = await sharp(composed)
    .composite([{ input: maskSvg, blend: "dest-in" }])
    .png()
    .toBuffer();

  // 6. Resize to each output size and write to disk.
  //
  // The website refers to all of these from layout.tsx and
  // public/manifest.json, so we keep the exact filenames in place.
  const targets = [
    { size: 16, name: "favicon-16x16.png" },
    { size: 32, name: "favicon-32x32.png" },
    { size: 48, name: "favicon-48x48.png" },
    { size: 180, name: "apple-touch-icon.png" },
    { size: 180, name: "apple-touch-icon-180x180.png" },
    { size: 192, name: "android-chrome-192x192.png" },
    { size: 512, name: "android-chrome-512x512.png" },
    // Source for the in-page <BrandLockup>. We render via next/image
    // and let it downscale per slot, so a single 512 master is fine.
    { size: 512, name: "icon-512.png" },
  ];

  const pngBuffers = {};
  for (const { size, name } of targets) {
    const buf = await sharp(masked)
      .resize(size, size, {
        kernel: "lanczos3",
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png({ compressionLevel: 9, palette: false })
      .toBuffer();
    await writeFile(join(OUT_DIR, name), buf);
    pngBuffers[size] = pngBuffers[size] ?? buf;
    console.log(`wrote public/${name}`);
  }

  // 7. Build favicon.ico as a multi-size container (16+32+48). Many
  //    browsers still preferentially read the .ico for the title-bar
  //    favicon even when png variants are declared in the head.
  const icoBuf = await pngToIco([
    pngBuffers[16],
    pngBuffers[32],
    pngBuffers[48],
  ]);
  await writeFile(join(OUT_DIR, "favicon.ico"), icoBuf);
  console.log(`wrote public/favicon.ico (16+32+48 multi-size)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
