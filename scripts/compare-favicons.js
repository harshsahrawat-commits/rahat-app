#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */

/**
 * Renders the Devanagari character `रा` (the first syllable of राहत/Rahat)
 * in three candidate fonts at three sizes, side-by-side, for visual
 * comparison. Output: scripts/og-source/favicon-comparison.png
 *
 * The V1 favicon is `रा` set in one of Mukta 600, Hind 600, or Anek Devanagari
 * 600 (the shortlist came from research notes that are not in this
 * repository). The pick is the one whose
 * 16px raster still reads as रा to a Hindi-fluent teacher who isn't looking
 * carefully — likely Mukta (most-open `र` counter, boldest shirorekha).
 *
 * After Harsh picks, run scripts/build-favicons.js with the chosen font.
 */

const fs = require("fs");
const path = require("path");
const { GlobalFonts, createCanvas } = require("@napi-rs/canvas");

const REPO_ROOT = path.resolve(__dirname, "..");
const OUTPUT = path.join(REPO_ROOT, "scripts/og-source/favicon-comparison.png");

const TEXT = "#2A1518";
const BG = "#FBF1F1";
const MUTED = "#7A5C5F";
const ACCENT = "#F8B500";

const CHAR = "रा";

const FONTS = [
  {
    label: "Mukta",
    family: "Mukta-Dev-600",
    file: "node_modules/@fontsource/mukta/files/mukta-devanagari-600-normal.woff2",
  },
  {
    label: "Hind",
    family: "Hind-Dev-600",
    file: "node_modules/@fontsource/hind/files/hind-devanagari-600-normal.woff2",
  },
  {
    label: "Anek Devanagari",
    family: "Anek-Dev-600",
    file: "node_modules/@fontsource/anek-devanagari/files/anek-devanagari-devanagari-600-normal.woff2",
  },
];

// Sizes to compare. The 16px is the critical one — favicons render at 16px
// in browser tabs. 32px is the next favicon resolution. 192px is reference.
const SIZES = [16, 32, 192];

const COL_W = 360;
const ROW_LABEL_H = 60;
const SIZE_LABEL_H = 28;
const PAD = 40;

function main() {
  // Register all three Devanagari fonts (for the `रा` glyph itself)...
  for (const f of FONTS) {
    GlobalFonts.registerFromPath(path.join(REPO_ROOT, f.file), f.family);
  }

  // ...plus Newsreader for the Latin labels. The Devanagari subsets above
  // don't contain Latin glyphs, so without this every label would render as
  // missing-glyph boxes. (We already use Newsreader for the OG image.)
  GlobalFonts.registerFromPath(
    path.join(
      REPO_ROOT,
      "node_modules/@fontsource/newsreader/files/newsreader-latin-600-normal.woff2",
    ),
    "Newsreader-SemiBold",
  );
  GlobalFonts.registerFromPath(
    path.join(
      REPO_ROOT,
      "node_modules/@fontsource/newsreader/files/newsreader-latin-400-normal.woff2",
    ),
    "Newsreader",
  );

  // Canvas: header + three columns of preview cells
  const canvasW = PAD * 2 + COL_W * FONTS.length;
  const canvasH =
    PAD * 2 +
    ROW_LABEL_H +
    SIZE_LABEL_H +
    220 + // 192px row
    PAD +
    SIZE_LABEL_H +
    50 + // 32px row
    PAD +
    SIZE_LABEL_H +
    32 + // 16px row + tiny render
    PAD * 2;

  const canvas = createCanvas(canvasW, canvasH);
  const ctx = canvas.getContext("2d");

  // Cream background
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Title — Latin text uses Newsreader; only the `रा` uses Mukta-Dev.
  ctx.fillStyle = TEXT;
  ctx.font = "28px Newsreader-SemiBold";
  ctx.textBaseline = "top";
  // Render the `रा` glyph and the Latin caption side-by-side.
  ctx.font = "32px Mukta-Dev-600";
  ctx.fillText(CHAR, PAD, PAD);
  const charW = ctx.measureText(CHAR).width;
  ctx.font = "28px Newsreader-SemiBold";
  ctx.fillText(" — favicon font comparison", PAD + charW, PAD + 4);
  ctx.font = "15px Newsreader";
  ctx.fillStyle = MUTED;
  ctx.fillText(
    "All three at weight 600. The 16px row is what browsers actually show in tabs.",
    PAD,
    PAD + 44,
  );

  // Column headers (font names)
  let y = PAD + ROW_LABEL_H + 30;
  ctx.font = "20px Newsreader-SemiBold";
  ctx.fillStyle = TEXT;
  for (let i = 0; i < FONTS.length; i++) {
    const x = PAD + COL_W * i + COL_W / 2;
    ctx.textAlign = "center";
    ctx.fillText(FONTS[i].label, x, y);
  }
  ctx.textAlign = "start";

  // Render each font at each size
  y += 60;
  for (const size of SIZES) {
    // Size label on each column
    ctx.fillStyle = MUTED;
    ctx.font = "14px Newsreader";
    ctx.textAlign = "center";
    for (let i = 0; i < FONTS.length; i++) {
      const x = PAD + COL_W * i + COL_W / 2;
      ctx.fillText(`${size}px`, x, y);
    }
    y += SIZE_LABEL_H;

    // Render the glyph in each font, centered in its column
    ctx.fillStyle = TEXT;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const rowHeight = Math.max(size + 12, 30);
    for (let i = 0; i < FONTS.length; i++) {
      const x = PAD + COL_W * i + COL_W / 2;
      ctx.font = `${size}px ${FONTS[i].family}`;
      // Place baseline a bit above the bottom of the row to keep some
      // breathing room. The shirorekha (top bar) sits near the top.
      ctx.fillText(CHAR, x, y + rowHeight - 4);
    }
    y += rowHeight + PAD - 8;
  }

  // Final note
  ctx.textAlign = "start";
  ctx.fillStyle = ACCENT;
  ctx.fillRect(PAD, y, 64, 3);
  y += 18;
  ctx.fillStyle = MUTED;
  ctx.font = "13px Newsreader";
  ctx.fillText(
    "Pick by 16px legibility: open counter, clear shirorekha, distinct silhouette.",
    PAD,
    y,
  );

  fs.writeFileSync(OUTPUT, canvas.toBuffer("image/png"));
  console.log(
    `Wrote ${path.relative(REPO_ROOT, OUTPUT)} (${canvasW}x${canvasH})`,
  );
}

main();
