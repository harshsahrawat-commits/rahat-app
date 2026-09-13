import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { OcrBox } from "./ocr";
import { detectPageRotation } from "./page-rotation";

// Text-like "boxes" clustered in the TOP of an upright portrait canvas. Placing
// them asymmetrically is the whole trick: at the correct rotation they overlap
// the high-contrast texture (high stddev); at a wrong rotation the same
// normalized coordinates fall on blank margin (flat, ~0 stddev).
const BOXES: OcrBox[] = [
  { x: 0.1, y: 0.05, w: 0.3, h: 0.04 },
  { x: 0.1, y: 0.12, w: 0.4, h: 0.04 },
  { x: 0.1, y: 0.19, w: 0.35, h: 0.04 },
  { x: 0.1, y: 0.26, w: 0.3, h: 0.04 },
  { x: 0.1, y: 0.33, w: 0.4, h: 0.04 },
  { x: 0.1, y: 0.4, w: 0.25, h: 0.04 },
];

const W = 120;
const H = 200; // upright portrait

/** A white upright portrait canvas with a checkerboard (max local contrast, like
 * ink on paper) filling each box; everything else blank. Returned as PNG so the
 * quarter-turn rotations in the test stay lossless. */
async function synthUpright(boxes: OcrBox[], textured = true): Promise<Buffer> {
  const data = Buffer.alloc(W * H, 255); // white
  if (textured) {
    for (const b of boxes) {
      const x0 = Math.floor(b.x * W);
      const y0 = Math.floor(b.y * H);
      const x1 = Math.ceil((b.x + b.w) * W);
      const y1 = Math.ceil((b.y + b.h) * H);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          data[y * W + x] = (x + y) % 2 === 0 ? 0 : 255;
        }
      }
    }
  }
  return sharp(data, { raw: { width: W, height: H, channels: 1 } }).png().toBuffer();
}

const rotate = (buf: Buffer, deg: number) => sharp(buf).rotate(deg).png().toBuffer();

describe("detectPageRotation — measures the post-EXIF rotation to Google's box space", () => {
  it("recovers 270 for a sideways raster made by rotating the upright 90° clockwise", async () => {
    const upright = await synthUpright(BOXES);
    const sideways = await rotate(upright, 90); // U rotated 90 CW → recover with 270
    expect(await detectPageRotation(sideways, BOXES, { width: W, height: H })).toBe(270);
  });

  it("recovers 90 for a sideways raster made by rotating the upright 270° clockwise", async () => {
    const upright = await synthUpright(BOXES);
    const sideways = await rotate(upright, 270); // recover with 90
    expect(await detectPageRotation(sideways, BOXES, { width: W, height: H })).toBe(90);
  });

  it("returns 0 for the common portrait-upright page (raster and page share aspect)", async () => {
    const upright = await synthUpright(BOXES);
    expect(await detectPageRotation(upright, BOXES, { width: W, height: H })).toBe(0);
  });

  it("recovers 180 for an upside-down page (same aspect — the [0,180] positive path)", async () => {
    const upright = await synthUpright(BOXES);
    const upsideDown = await rotate(upright, 180); // still portrait, content flipped
    expect(await detectPageRotation(upsideDown, BOXES, { width: W, height: H })).toBe(180);
  });
});

describe("detectPageRotation — degenerate inputs fall back, never throw", () => {
  it("falls back to the aspect-implied default (0, same aspect) when too few boxes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const upright = await synthUpright(BOXES);
    // Only 3 boxes (< the 5 minimum) → no measurement, aspect-implied default.
    expect(await detectPageRotation(upright, BOXES.slice(0, 3), { width: W, height: H })).toBe(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("falls back on a flat (blank) page where the candidates are indistinguishable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const blank = await synthUpright(BOXES, /* textured */ false);
    expect(await detectPageRotation(blank, BOXES, { width: W, height: H })).toBe(0);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("returns 0 (never throws) on an unreadable buffer", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await detectPageRotation(Buffer.from("not an image"), BOXES, { width: W, height: H }),
    ).toBe(0);
    err.mockRestore();
  });
});
