#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */

/**
 * Builds the full favicon family from a single high-res square source PNG.
 *
 * Pipeline:
 *   1. Center-crop the source to square (handles 16:9 sources from OpenArt)
 *   2. Resize to each required favicon target size
 *   3. Bundle the small sizes (16/32/48) into a single multi-resolution
 *      favicon.ico for legacy + modern browser tab support
 *   4. Emit standalone PNGs for apple-touch-icon, Android Chrome, and PWA
 *
 * Outputs in public/:
 *   favicon.ico          16+32+48 multi-resolution (browser tabs)
 *   apple-touch-icon.png 180x180  (iOS home screen)
 *   icon-192.png         192x192  (Android Chrome / PWA)
 *   icon-512.png         512x512  (high-density Android, Splash screens)
 *
 * Run with: node scripts/build-favicons.js
 *
 * Re-run any time the source mark changes.
 */

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const pngToIco = require("png-to-ico").default;

const REPO_ROOT = path.resolve(__dirname, "..");
const SOURCE = path.join(REPO_ROOT, "scripts/og-source/favicon-source.png");
const PUBLIC = path.join(REPO_ROOT, "public");

// Brand cream background — used as the resize fill if any padding is needed.
const BG = "#FBF1F1";

async function main() {
  if (!fs.existsSync(SOURCE)) {
    console.error(`Source not found: ${SOURCE}`);
    process.exit(1);
  }

  const meta = await sharp(SOURCE).metadata();
  const sourceW = meta.width ?? 0;
  const sourceH = meta.height ?? 0;
  console.log(`Source: ${sourceW}x${sourceH}`);

  // Center-crop to square. The OpenArt output is 1536x864 (16:9) but the
  // `रा` glyph sits in the middle, so a centered square crop keeps the
  // character on-axis with even padding.
  const squareSize = Math.min(sourceW, sourceH);
  const left = Math.floor((sourceW - squareSize) / 2);
  const top = Math.floor((sourceH - squareSize) / 2);

  // Build a reusable cropped square buffer that every output derives from.
  const squareBuffer = await sharp(SOURCE)
    .extract({ left, top, width: squareSize, height: squareSize })
    .png()
    .toBuffer();

  console.log(`Center-cropped to ${squareSize}x${squareSize}`);

  // ---- Standalone PNG outputs
  const pngTargets = [
    { file: "icon-512.png", size: 512 },
    { file: "icon-192.png", size: 192 },
    { file: "apple-touch-icon.png", size: 180 },
  ];
  for (const t of pngTargets) {
    const out = path.join(PUBLIC, t.file);
    await sharp(squareBuffer)
      .resize(t.size, t.size, {
        kernel: sharp.kernel.lanczos3,
        fit: "contain",
        background: BG,
      })
      .png({ compressionLevel: 9, palette: false })
      .toFile(out);
    const stat = fs.statSync(out);
    console.log(`Wrote ${path.relative(REPO_ROOT, out)} (${t.size}x${t.size}, ${Math.round(stat.size / 1024)} KB)`);
  }

  // ---- favicon.ico — multi-resolution. Browsers pick the appropriate
  // size from the bundle (32 for HiDPI tabs, 16 for Win taskbar, 48 for legacy).
  //
  // We previously used `to-ico` (old repository PR #4), but it produced a
  // corrupted DIB encoding (visible as horizontal striations when rendered)
  // — likely a mismatch between sharp's PNG output and to-ico's expected
  // input format. The `png-to-ico` package handles sharp's PNG buffers
  // correctly. Verified by extracting the .ico back to PNG with `sips`
  // and seeing the proper `रा` glyph instead of striped garbage.
  const icoSizes = [16, 32, 48];
  const icoBuffers = await Promise.all(
    icoSizes.map(async (size) =>
      sharp(squareBuffer)
        .resize(size, size, { kernel: sharp.kernel.lanczos3 })
        .png({ compressionLevel: 9 })
        .toBuffer(),
    ),
  );
  const icoBuffer = await pngToIco(icoBuffers);
  const icoOut = path.join(PUBLIC, "favicon.ico");
  fs.writeFileSync(icoOut, icoBuffer);
  console.log(
    `Wrote ${path.relative(REPO_ROOT, icoOut)} (${icoSizes.join(" + ")}, ${Math.round(icoBuffer.length / 1024)} KB)`,
  );

  // ---- Sanity-check: also emit a 16x16 standalone PNG so we can eyeball
  // what browsers will actually render in the tab. Lives in og-source/, not
  // public/, since it's just for verification (browsers use favicon.ico).
  const previewOut = path.join(REPO_ROOT, "scripts/og-source/favicon-16-preview.png");
  await sharp(squareBuffer)
    .resize(16, 16, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toFile(previewOut);
  console.log(`Wrote ${path.relative(REPO_ROOT, previewOut)} (16x16 preview)`);

  // Also a 4x scaled preview at 64x64 of the 16x16 render — useful for
  // visually inspecting whether the shirorekha survives downsampling.
  const upscaledPreview = path.join(REPO_ROOT, "scripts/og-source/favicon-16-upscaled.png");
  await sharp(squareBuffer)
    .resize(16, 16, { kernel: sharp.kernel.lanczos3 })
    .resize(64, 64, { kernel: sharp.kernel.nearest })
    .png()
    .toFile(upscaledPreview);
  console.log(`Wrote ${path.relative(REPO_ROOT, upscaledPreview)} (16x16 upscaled to 64x64)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
