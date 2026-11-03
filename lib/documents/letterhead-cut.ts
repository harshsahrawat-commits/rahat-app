/**
 * A logo cut out of the picture Rahat read a letterhead from (the documents'
 * core, pull request 8, part 2): the model answers a box around each logo in
 * the picture's pixels (letterhead-reader.ts), and the logo is cut from the
 * very picture it saw.
 *
 * A model's box is close, not exact, so the cut is made a little larger than
 * the box and then trimmed to what is drawn: the paper's white around the
 * emblem goes, and an edge the box clipped is kept. A box that cannot hold a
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
    const cut = await sharp(picture.jpeg).extract(region).png().toBuffer();
    // Plain paper, all one shade but for its speckle: no logo.
    const { channels } = await sharp(cut).stats();
    if (channels.every((c) => c.max - c.min < TRIM_THRESHOLD)) return null;
    // Trimmed to what is drawn, against the paper's own shade at the cut's
    // corner (sharp's default), which a photo's off-white paper needs: the
    // cut is larger than the box, so its corner is paper.
    const trimmed = await sharp(cut)
      .trim({ threshold: TRIM_THRESHOLD })
      .png()
      .toBuffer({ resolveWithObject: true })
      .catch(() => null);
    if (!trimmed) return null;
    if (trimmed.info.width < LOGO_MIN_SIDE / 2 || trimmed.info.height < LOGO_MIN_SIDE / 2) return null;
    return trimmed.data;
  } catch {
    return null;
  }
}
