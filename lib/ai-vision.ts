/**
 * The size Claude reads a picture at, so that a picture Rahat sends is
 * exactly the picture Claude sees, and any place Claude points to in it (a
 * box around a logo, letterhead-reader.ts) is in that picture's own pixels.
 *
 * Claude shrinks a picture until it fits two limits at once: its long edge,
 * and its "visual tokens", one for each 28 by 28 pixel square. On the
 * high-resolution tier the limits are 2,576 pixels and 4,784 tokens; Claude
 * Haiku 5.5, Sonnet 5.5, Opus 5.5 and Fable 5.1 are all on it (Anthropic's
 * vision guide, "Resolution and token cost", and the Haiku 5.5 migration
 * guide, read through Context7 on 3 November 2026). For most photos and pages
 * the token limit is the one that bites: an A4 page 2,576 pixels tall is
 * 6,072 tokens, so Claude would shrink it again and every box it answered
 * would be off by about a tenth. claudePictureSize() is Anthropic's own
 * reference rule ("Resize your image before uploading", vision coordinates
 * guide), so a picture resized to it is never resized by Claude.
 */

/** The high-resolution tier's limits. */
export const HIGH_RES_VISION = { maxEdge: 2576, maxTokens: 4784 } as const;

/** The square Claude reads a picture in, in pixels. */
const PATCH = 28;

/** The visual tokens a picture costs: one for each 28 by 28 pixel square, counting a part square as whole. */
export function visualTokens(width: number, height: number): number {
  return Math.ceil(width / PATCH) * Math.ceil(height / PATCH);
}

/** Half to even, as the API rounds; Math.round would answer a different size for some pictures. */
function roundTiesToEven(value: number): number {
  const floor = Math.floor(value);
  if (value - floor !== 0.5) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}

/**
 * The width and height Claude reads a picture of this size at: the picture's
 * own size when it already fits, otherwise the largest size of the same shape
 * that does.
 */
export function claudePictureSize(
  width: number,
  height: number,
  limits: { maxEdge: number; maxTokens: number } = HIGH_RES_VISION,
): { width: number; height: number } {
  const fits = (w: number, h: number) =>
    Math.ceil(w / PATCH) * PATCH <= limits.maxEdge && Math.ceil(h / PATCH) * PATCH <= limits.maxEdge && visualTokens(w, h) <= limits.maxTokens;
  if (fits(width, height)) return { width, height };
  if (height > width) {
    const turned = claudePictureSize(height, width, limits);
    return { width: turned.height, height: turned.width };
  }
  // The largest long edge that fits, found by halving: lo always fits, hi never does.
  const aspect = width / height;
  let lo = 1;
  let hi = width;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid, Math.max(roundTiesToEven(mid / aspect), 1))) lo = mid;
    else hi = mid;
  }
  return { width: lo, height: Math.max(roundTiesToEven(lo / aspect), 1) };
}
