import { describe, expect, it } from "vitest";
import { claudePictureSize, HIGH_RES_VISION, visualTokens } from "./ai-vision";

const STANDARD = { maxEdge: 1568, maxTokens: 1568 };

describe("the size Claude reads a picture at", () => {
  it("counts a part square as a whole one", () => {
    expect(visualTokens(28, 28)).toBe(1);
    expect(visualTokens(29, 28)).toBe(2);
    expect(visualTokens(1075, 1520)).toBe(39 * 55);
  });

  it("matches the examples in Anthropic's vision guides", () => {
    // The A4 scan at 130 DPI: shrunk on the standard tier, left alone on the high-resolution one.
    expect(claudePictureSize(1075, 1520, STANDARD)).toEqual({ width: 924, height: 1307 });
    expect(claudePictureSize(1075, 1520)).toEqual({ width: 1075, height: 1520 });
    // A 1920 by 1080 screenshot: 1456 by 819 on the standard tier, not 1568 by 882.
    expect(claudePictureSize(1920, 1080, STANDARD)).toEqual({ width: 1456, height: 819 });
    expect(claudePictureSize(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    // A 4K picture on the high-resolution tier.
    expect(claudePictureSize(3840, 2160)).toEqual({ width: 2576, height: 1449 });
  });

  it("shrinks an A4 page 2,576 pixels tall, which is over the token limit though its edge fits", () => {
    expect(visualTokens(1821, 2576)).toBeGreaterThan(HIGH_RES_VISION.maxTokens);
    const size = claudePictureSize(1821, 2576);
    expect(size.height).toBeLessThan(2576);
    expect(visualTokens(size.width, size.height)).toBeLessThanOrEqual(HIGH_RES_VISION.maxTokens);
    expect(Math.abs(size.width / size.height - 1821 / 2576)).toBeLessThan(0.002);
  });

  it("gives every size it answers back unchanged, so a resized picture is never resized again", () => {
    for (const [w, h] of [[4032, 3024], [3024, 4032], [1414, 2000], [8000, 600], [600, 8000], [2481, 3508]] as const) {
      const size = claudePictureSize(w, h);
      expect(claudePictureSize(size.width, size.height), `${w}x${h}`).toEqual(size);
    }
  });
});
