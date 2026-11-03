/**
 * A logo cut out of the picture Rahat read a letterhead from (the documents'
 * core, pull request 8, part 2): the model answers a box around each logo in
 * the picture's pixels (letterhead-reader.ts), and the logo is cut from the
 * very picture it saw.
 *
 * A model's box is close, not exact, so the cut is made a little larger than
 * the box and then trimmed to what is drawn: the paper's white around the
 * emblem goes, and an edge the box clipped is kept. Only what is drawn
 * inside the box, and joined to it, is the logo: a line passing under it or
 * the name's first letter close beside it is left out, and so is a rule line
 * the logo touches (logoPixels). The paid comparison of 3 November 2026 cut
 * a board's emblem with a strip of the rule under the letterhead across its
 * foot, and a photo's logo with a sliver of it (letterhead-reader.live.test.ts).
 * The paper around the logo is made see-through, so a logo read from a
 * coloured band (the second paid run's green band) prints without the band's
 * corners on Rahat's white letterhead. A box that cannot hold a
 * logo (outside the picture, a sliver, most of the page) gives no logo, and
 * the admin uploads one as before. What is cut is made ready like an
 * uploaded logo (logo.ts) and kept only when the admin presses Save.
 *
 * Server only: it runs sharp.
 */

import sharp from "sharp";
import type { LetterheadPicture, LogoBoxReading } from "./letterhead-reader";

/** The smallest a logo's box may be, in pixels on each side: smaller is a speck, not a logo. */
export const LOGO_MIN_SIDE = 24;
/** The most of the picture's width, and of its height, a logo's box may take. */
const LOGO_MAX_SHARE = { width: 0.6, height: 0.4 };
/** How much larger than the model's box the cut is made, on each side, as a share of the box. */
const MARGIN = 0.08;
/** How far from the paper's shade a pixel must be to count as drawn: room for a photo's speckle. */
const TRIM_THRESHOLD = 40;
/** The thickest a rule line may be, in pixels, to be left out of the logo; a thicker band is part of it. */
const MAX_RULE = 6;
/** The fewest pixels a drawn speck inside the box needs to count: fewer is a photo's speckle. */
const MIN_SPECK = 4;

export type CutRegion = { left: number; top: number; width: number; height: number };

/** The region to cut for a box, a little larger than it and inside the picture; null when the box cannot hold a logo. */
export function logoRegion(box: LogoBoxReading, size: { width: number; height: number }): CutRegion | null {
  if (!box.found) return null;
  const left = Math.max(0, Math.min(box.left, box.right));
  const right = Math.min(size.width, Math.max(box.left, box.right));
  const top = Math.max(0, Math.min(box.top, box.bottom));
  const bottom = Math.min(size.height, Math.max(box.top, box.bottom));
  const w = right - left;
  const h = bottom - top;
  if (w < LOGO_MIN_SIDE || h < LOGO_MIN_SIDE) return null;
  if (w > size.width * LOGO_MAX_SHARE.width || h > size.height * LOGO_MAX_SHARE.height) return null;
  const mx = Math.max(4, Math.round(w * MARGIN));
  const my = Math.max(4, Math.round(h * MARGIN));
  const l = Math.max(0, left - mx);
  const t = Math.max(0, top - my);
  return { left: l, top: t, width: Math.min(size.width, right + mx) - l, height: Math.min(size.height, bottom + my) - t };
}

/**
 * The logo in a box, as a PNG, trimmed of the paper around it; null when the
 * box cannot hold a logo or nothing is drawn inside it.
 */
export async function cutLogo(picture: LetterheadPicture, box: LogoBoxReading): Promise<Buffer | null> {
  const region = logoRegion(box, picture);
  if (!region) return null;
  try {
    const { data, info } = await sharp(picture.jpeg).extract(region).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height } = info;
    // The paper's own shade, at the cut's corner (the cut is larger than the box, so its corner is paper),
    // which a photo's off-white paper needs.
    const paper = [data[0]!, data[1]!, data[2]!] as const;
    const drawn = new Uint8Array(width * height);
    for (let i = 0; i < drawn.length; i++) {
      const j = i * 3;
      drawn[i] = Math.max(Math.abs(data[j]! - paper[0]), Math.abs(data[j + 1]! - paper[1]), Math.abs(data[j + 2]! - paper[2])) > TRIM_THRESHOLD ? 1 : 0;
    }
    const inner = {
      left: Math.max(0, Math.min(box.left, box.right) - region.left),
      top: Math.max(0, Math.min(box.top, box.bottom) - region.top),
      right: Math.min(width, Math.max(box.left, box.right) - region.left),
      bottom: Math.min(height, Math.max(box.top, box.bottom) - region.top),
    };
    const logo = logoPixels(drawn, width, height, inner);
    if (!logo) return null;
    const w = logo.right - logo.left;
    const h = logo.bottom - logo.top;
    if (w < LOGO_MIN_SIDE / 2 || h < LOGO_MIN_SIDE / 2) return null;
    // What is drawn but not the logo, and a rule's soft edge beside it, is painted over in the paper's shade.
    for (let y = logo.top; y < logo.bottom; y++) {
      for (let x = logo.left; x < logo.right; x++) {
        const i = y * width + x;
        if (logo.keep[i] || (!drawn[i] && !logo.ruleEdge[i])) continue;
        data[i * 3] = paper[0];
        data[i * 3 + 1] = paper[1];
        data[i * 3 + 2] = paper[2];
      }
    }
    // The paper around the logo is made see-through, so the logo prints clean on the letterhead's white
    // page: a coloured band's corners or a photo's off-white square would otherwise print around it.
    // What the logo encloses (a ring's inside, letters within it) is kept as it is.
    const clear = paperAround(logo, width);
    const rgba = Buffer.alloc(w * h * 4, 255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = y * w + x;
        if (clear[k]) {
          rgba[k * 4 + 3] = 0;
          continue;
        }
        const i = ((logo.top + y) * width + logo.left + x) * 3;
        rgba[k * 4] = data[i]!;
        rgba[k * 4 + 1] = data[i + 1]!;
        rgba[k * 4 + 2] = data[i + 2]!;
      }
    }
    return await sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * Which pixels of the logo's rectangle (row by row, its own width) are paper
 * around the logo: those reached from the rectangle's edge without crossing
 * the logo. Spreading only up, down and sideways keeps it from slipping
 * through the corner where two of the logo's pixels touch.
 */
function paperAround(logo: LogoPixels, width: number): Uint8Array {
  const w = logo.right - logo.left;
  const h = logo.bottom - logo.top;
  const clear = new Uint8Array(w * h);
  const queue: number[] = [];
  const reach = (x: number, y: number) => {
    const k = y * w + x;
    if (clear[k] || logo.keep[(logo.top + y) * width + logo.left + x]) return;
    clear[k] = 1;
    queue.push(k);
  };
  for (let x = 0; x < w; x++) {
    reach(x, 0);
    reach(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    reach(0, y);
    reach(w - 1, y);
  }
  while (queue.length) {
    const k = queue.pop()!;
    const x = k % w;
    const y = (k - x) / w;
    if (x > 0) reach(x - 1, y);
    if (x + 1 < w) reach(x + 1, y);
    if (y > 0) reach(x, y - 1);
    if (y + 1 < h) reach(x, y + 1);
  }
  return clear;
}

/** Which of the cut's pixels are the logo, and the rectangle around them. */
export type LogoPixels = { keep: Uint8Array; ruleEdge: Uint8Array; left: number; top: number; right: number; bottom: number };

/**
 * The logo among what is drawn in the cut (1 in `drawn`, row by row): every
 * drawn speck with a pixel inside the model's box (`inner`, in the cut's
 * pixels), and what is joined to it, which keeps an edge the box clipped.
 * Specks wholly outside the box are left out: a line passing under the logo,
 * the name's first letter beside it. Null when nothing inside the box is drawn.
 *
 * A rule line crossing the box is left out first: a band of at most MAX_RULE
 * rows, each with one unbroken stroke that runs out of the cut on the left
 * or right and is at least a third of the box's width. A logo sits inside
 * the box and the cut is larger than the box, so its own strokes do not run
 * out of the cut; a thicker band is a filled emblem the box clipped, and
 * stays. Where the logo's own stroke crosses the rule (drawn just above and
 * just below the band), that bit stays, so the logo is not broken.
 */
export function logoPixels(
  drawn: Uint8Array,
  width: number,
  height: number,
  inner: { left: number; top: number; right: number; bottom: number },
): LogoPixels | null {
  const at = (x: number, y: number) => drawn[y * width + x] === 1;
  const mask = drawn.slice();
  const ruleEdge = new Uint8Array(width * height);

  // Each row's stroke that runs out of the cut, if it is long enough to be a rule.
  const minRun = Math.max(12, Math.round((inner.right - inner.left) / 3));
  const runOut = (y: number): [number, number] | null => {
    let x0 = 0;
    while (x0 < width && !at(x0, y)) x0++;
    if (x0 <= 1) {
      let x1 = x0;
      while (x1 + 1 < width && at(x1 + 1, y)) x1++;
      if (x1 - x0 + 1 >= minRun) return [x0, x1];
    }
    let x1 = width - 1;
    while (x1 >= 0 && !at(x1, y)) x1--;
    if (x1 >= width - 2) {
      let s = x1;
      while (s - 1 >= 0 && at(s - 1, y)) s--;
      if (x1 - s + 1 >= minRun) return [s, x1];
    }
    return null;
  };
  const runs = Array.from({ length: height }, (_, y) => runOut(y));
  for (let y = 0; y < height; ) {
    if (!runs[y]) {
      y++;
      continue;
    }
    let end = y;
    while (end + 1 < height && runs[end + 1]) end++;
    if (end - y + 1 <= MAX_RULE) {
      for (let r = y; r <= end; r++) {
        const [x0, x1] = runs[r]!;
        for (let x = x0; x <= x1; x++) {
          const crossing = y > 0 && end + 1 < height && at(x, y - 1) && at(x, end + 1);
          if (!crossing) mask[r * width + x] = 0;
          if (y > 0) ruleEdge[(y - 1) * width + x] = 1;
          if (end + 1 < height) ruleEdge[(end + 1) * width + x] = 1;
        }
      }
    }
    y = end + 1;
  }

  // The specks, joined through their eight neighbours; those with enough of themselves inside the box are the logo.
  const keep = new Uint8Array(width * height);
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const speck: number[] = [];
    let inside = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      speck.push(i);
      const x = i % width;
      const y = (i - x) / width;
      if (x >= inner.left && x < inner.right && y >= inner.top && y < inner.bottom) inside++;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = ny * width + nx;
          if (mask[n] && !seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    if (inside === 0 || speck.length < MIN_SPECK) continue;
    for (const i of speck) {
      keep[i] = 1;
      const x = i % width;
      const y = (i - x) / width;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  return { keep, ruleEdge, left, top, right: right + 1, bottom: bottom + 1 };
}
