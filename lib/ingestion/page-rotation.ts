import type { OcrBox } from "@/lib/ingestion/ocr";

/** The rotation (degrees, clockwise) applied to reach Google's box space. */
export type Rotation = 0 | 90 | 180 | 270;

// The caller passes the highest-confidence boxes; scoring more than this adds
// cost without changing the winner.
const MAX_BOXES = 60;
// Fewer than this many boxes can't measure orientation reliably → fall back.
const MIN_BOXES = 5;
// A winner must beat the runner-up by at least this fraction of the runner-up's
// score. Below it the two candidates are indistinguishable (a near-blank page),
// so trust the aspect-implied default rather than a coin-flip. The real
// separations are large (portrait control 51%, the sideways docs 19–189%).
const MARGIN_EPSILON = 0.02;

/**
 * Measure the rotation Google applied when it uprighted a page, from the pixels
 * — the fix for the sideways-photo crop bug (Phase D). Google Document AI
 * internally uprights a rotated photograph and reports word boxes in that
 * UPRIGHT space, but never tells us the rotation; every consumer that maps a box
 * back onto the ORIGINAL photo is wrong whenever the photo was taken sideways.
 *
 * `rotate` is defined as the rotation to apply AFTER sharp's EXIF auto-orient to
 * reach Google's box space, so detection and cropping share one base. We
 * EXIF-orient once, narrow the candidates by aspect (a transposed raster/page
 * means a quarter-turn: [90, 270]; else an upright-or-flipped page: [0, 180]),
 * then pick the candidate whose rotated image has the highest mean per-box pixel
 * stddev — text is high local contrast, a blank margin is flat, so the correct
 * rotation lands the boxes on the handwriting. Validated against all three of
 * prod's landscape docs (→ 270) plus a portrait control (→ 0);
 * `docs-scratch/ocr-clash/detect-rot2.mjs` is the prototype this mirrors.
 *
 * NEVER throws: a degenerate image (too few boxes, a flat margin, or an
 * unreadable buffer) falls back to the aspect-implied default (0 for a same-
 * aspect page, 90 for a transposed one) and logs. OCR must not fail over this.
 */
export async function detectPageRotation(
  imageBytes: Buffer,
  boxes: OcrBox[],
  page: { width: number; height: number },
): Promise<Rotation> {
  try {
    const sharp = (await import("sharp")).default;
    // EXIF auto-orient first — the shared base with orientImage/cropRegion.
    const exifOriented = await sharp(imageBytes, { failOn: "none" }).rotate().toBuffer();
    const meta = await sharp(exifOriented).metadata();
    const rasterW = meta.width ?? 0;
    const rasterH = meta.height ?? 0;

    const transposed =
      rasterW > 0 && rasterH > 0 && page.width > 0 && page.height > 0
        ? rasterW > rasterH !== page.width > page.height
        : false;
    const candidates: Rotation[] = transposed ? [90, 270] : [0, 180];
    const fallback: Rotation = transposed ? 90 : 0;

    const sample = boxes.slice(0, MAX_BOXES);
    if (sample.length < MIN_BOXES) {
      console.warn(
        `[page-rotation] too few boxes (${sample.length}) to measure; falling back to ${fallback}`,
      );
      return fallback;
    }

    const scored: { rot: Rotation; score: number }[] = [];
    for (const rot of candidates) {
      scored.push({ rot, score: await scoreRotation(exifOriented, sample, rot) });
    }
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0]!;
    const runnerUp = scored[1]!;
    const margin =
      runnerUp.score > 0
        ? (best.score - runnerUp.score) / runnerUp.score
        : best.score > 0
          ? Infinity
          : 0;
    if (margin < MARGIN_EPSILON) {
      console.warn(
        `[page-rotation] flat margin (${margin.toFixed(3)}) between candidates; falling back to ${fallback}`,
      );
      return fallback;
    }
    return best.rot;
  } catch (e) {
    console.error("[page-rotation] detection failed (soft):", e);
    return 0;
  }
}

/**
 * The mean per-box pixel stddev after rotating the (already EXIF-oriented) image
 * by `rot`. Boxes are normalized against the rotated image's own dimensions.
 * Mirrors the validated prototype's scoring exactly.
 */
async function scoreRotation(
  exifOriented: Buffer,
  boxes: OcrBox[],
  rot: Rotation,
): Promise<number> {
  const sharp = (await import("sharp")).default;
  const { data, info } = await sharp(exifOriented)
    .rotate(rot)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  let total = 0;
  let n = 0;
  for (const b of boxes) {
    const x0 = Math.floor(b.x * W);
    const y0 = Math.floor(b.y * H);
    const x1 = Math.ceil((b.x + b.w) * W);
    const y1 = Math.ceil((b.y + b.h) * H);
    const vals: number[] = [];
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
        vals.push(data[y * W + x]!);
      }
    }
    if (vals.length > 4) {
      const mean = vals.reduce((a, c) => a + c, 0) / vals.length;
      const variance = vals.reduce((a, c) => a + (c - mean) ** 2, 0) / vals.length;
      total += Math.sqrt(variance);
      n++;
    }
  }
  return n ? total / n : 0;
}
