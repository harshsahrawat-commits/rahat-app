#!/usr/bin/env node
/**
 * Builds the website's link preview, public/marketing/social.jpg: the picture
 * WhatsApp, iMessage, Slack or LinkedIn show when someone shares a Rahat link.
 *
 * It is the Rahat wordmark as the website's header shows it (Newsreader 600,
 * ink #2A1518) on the website's paper, 1200 by 630 (the owner, 24 October
 * 2026, #370). The square spots (the tab icon and the home-screen icons) keep
 * the Hindi रा, built by scripts/build-favicons.js. The wordmark sits in the
 * middle with room around it, because WhatsApp sometimes shows only a square
 * from the centre of a preview.
 *
 * The page is drawn by the Google Chrome installed on this computer, from the
 * repository's own font and paper, and saved as a JPEG with sharp. Run by hand
 * only, like build-favicons.js: no install, test or build command runs it.
 *
 *   node scripts/build-social-image.mjs
 *
 * CHROME names another Chrome or Chromium if it is not in the usual place.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public/marketing/social.jpg");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WIDTH = 1200;
const HEIGHT = 630;

const font = pathToFileURL(path.join(ROOT, "fonts/newsreader.woff2")).href;
const paper = pathToFileURL(path.join(ROOT, "public/marketing/paper.webp")).href;

// The paper is tiled at 820 px, as components/marketing/marketing.css tiles it.
// At 190 px the wordmark is about 570 px wide, so the centre square of 630
// keeps all of it.
const page = `<!doctype html>
<meta charset="utf-8">
<style>
  @font-face { font-family: "Newsreader"; src: url("${font}") format("woff2"); font-weight: 400 800; }
  html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
  body { background: #FBF1F1 url("${paper}"); background-size: 820px 820px; display: flex; align-items: center; justify-content: center; }
  div { font: 600 190px/1 "Newsreader", serif; color: #2A1518; transform: translateY(-6px); }
</style>
<div>Rahat</div>
`;

const work = mkdtempSync(path.join(tmpdir(), "rahat-social-"));
try {
  const html = path.join(work, "social.html");
  const png = path.join(work, "social.png");
  writeFileSync(html, page);
  execFileSync(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--allow-file-access-from-files",
    "--force-device-scale-factor=1",
    `--window-size=${WIDTH},${HEIGHT}`,
    // Time for the font and the paper to load before the picture is taken.
    "--virtual-time-budget=3000",
    `--screenshot=${png}`,
    pathToFileURL(html).href,
  ], { stdio: "ignore" });
  const { width, height } = await sharp(png).metadata();
  if (width !== WIDTH || height !== HEIGHT) throw new Error(`Chrome drew ${width}x${height}, not ${WIDTH}x${HEIGHT}`);
  await sharp(png).jpeg({ quality: 85, mozjpeg: true }).toFile(OUT);
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
