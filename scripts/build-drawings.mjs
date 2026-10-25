// Makes the website's four page drawings in public/marketing/, at the two widths SceneDrawing.tsx offers (#362):
// home.webp, meet.webp, journey.webp and trust.webp at 2880 pixels for sharp screens, and a -1920 copy of each for
// screens up to 1920 pixels at normal density. Both come from the 3840-pixel originals, which are kept in Git history
// (docs/marketing-website.md, "Artwork provenance"), with the settings the 2880-pixel files were first made with on
// 22 October 2026 (#341): WebP quality 82, transparency quality 60, effort 6, sharp YUV subsampling. With those
// settings sharp remakes the 2880-pixel files byte for byte, which the script checks before writing anything.
//
// Run by hand, from the repository root: node scripts/build-drawings.mjs. No install, development, test or build
// command runs it.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

// The last commit with the 3840-pixel originals: the one before #342 replaced them.
const ORIGINALS = "12f5583^";
const DRAWINGS = ["home", "meet", "journey", "trust"];
const WEBP = { quality: 82, alphaQuality: 60, effort: 6, smartSubsample: true };

const made = [];
for (const name of DRAWINGS) {
  const original = execFileSync("git", ["show", `${ORIGINALS}:public/marketing/${name}.webp`], { maxBuffer: 1 << 26 });
  const sharpCopy = await sharp(original).resize({ width: 2880 }).webp(WEBP).toBuffer();
  const committed = readFileSync(`public/marketing/${name}.webp`);
  if (!sharpCopy.equals(committed)) throw new Error(`${name}.webp: remade from the original it differs from the committed file, so the settings above are not the ones it was made with`);
  made.push([name, await sharp(original).resize({ width: 1920 }).webp(WEBP).toBuffer(), committed.length]);
}
for (const [name, normal, sharpSize] of made) {
  writeFileSync(`public/marketing/${name}-1920.webp`, normal);
  console.log(`${name}: 2880 px ${Math.round(sharpSize / 1024)} KB (unchanged), 1920 px ${Math.round(normal.length / 1024)} KB`);
}
