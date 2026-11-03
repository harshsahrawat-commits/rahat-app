import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cutLogo, LOGO_MIN_SIDE, logoRegion } from "./letterhead-cut";

/**
 * A logo cut out of the picture Rahat read a letterhead from ("Read it from
 * your paper", pull request 8, part 2): the region a little larger than the
 * model's box and inside the picture, boxes that cannot hold a logo, and the
 * cut trimmed of the paper around the emblem, keeping an edge the box clipped.
 */

const SIZE = { width: 1400, height: 2000 };
const box = (left: number, top: number, right: number, bottom: number, found = true) => ({ found, left, top, right, bottom });

describe("the region cut for a box", () => {
  it("is a little larger than the box on every side", () => {
    expect(logoRegion(box(600, 50, 800, 250), SIZE)).toEqual({ left: 584, top: 34, width: 232, height: 232 });
  });

  it("stays inside the picture, and reads a box given back to front", () => {
    expect(logoRegion(box(1300, 0, 1400, 100), SIZE)).toEqual({ left: 1292, top: 0, width: 108, height: 108 });
    expect(logoRegion(box(800, 250, 600, 50), SIZE)).toEqual(logoRegion(box(600, 50, 800, 250), SIZE));
    expect(logoRegion(box(-50, -50, 100, 100), SIZE)).toEqual({ left: 0, top: 0, width: 108, height: 108 });
  });

  it("is none when there is no logo, or the box cannot hold one", () => {
    expect(logoRegion(box(0, 0, 0, 0, false), SIZE)).toBeNull();
    expect(logoRegion(box(100, 100, 100 + LOGO_MIN_SIDE - 1, 200), SIZE)).toBeNull();
    expect(logoRegion(box(100, 100, 200, 100 + LOGO_MIN_SIDE - 1), SIZE)).toBeNull();
    expect(logoRegion(box(0, 0, 1000, 300), SIZE)).toBeNull();
    expect(logoRegion(box(100, 0, 400, 900), SIZE)).toBeNull();
    expect(logoRegion(box(1500, 2100, 1600, 2200), SIZE)).toBeNull();
  });
});

describe("the logo cut out", () => {
  // A page of white paper with a blue disc, 120 pixels across, at 600 to 720 by 60 to 180.
  async function page() {
    const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><circle cx="60" cy="60" r="60" fill="#2a4d8f"/></svg>`);
    const jpeg = await sharp({ create: { width: SIZE.width, height: SIZE.height, channels: 3, background: "#ffffff" } })
      .composite([{ input: disc, left: 600, top: 60 }])
      .jpeg({ quality: 92 })
      .toBuffer();
    return { jpeg, ...SIZE };
  }

  it("is the emblem alone, trimmed of the paper around a loose box", async () => {
    const cut = await cutLogo(await page(), box(560, 20, 760, 220));
    expect(cut).not.toBeNull();
    const meta = await sharp(cut!).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBeGreaterThanOrEqual(116);
    expect(meta.width).toBeLessThanOrEqual(124);
    expect(meta.height).toBeGreaterThanOrEqual(116);
    expect(meta.height).toBeLessThanOrEqual(124);
  });

  it("keeps an edge a tight box clipped", async () => {
    const cut = await cutLogo(await page(), box(608, 68, 712, 172));
    const meta = await sharp(cut!).metadata();
    expect(meta.width).toBeGreaterThanOrEqual(116);
    expect(meta.height).toBeGreaterThanOrEqual(116);
  });

  it("is trimmed against a photo's off-white paper too", async () => {
    const disc = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><circle cx="60" cy="60" r="60" fill="#2a4d8f"/></svg>`);
    const jpeg = await sharp({ create: { width: SIZE.width, height: SIZE.height, channels: 3, background: "#e4dfd4" } })
      .composite([{ input: disc, left: 600, top: 60 }])
      .blur(0.6)
      .jpeg({ quality: 82 })
      .toBuffer();
    const cut = await cutLogo({ jpeg, ...SIZE }, box(560, 20, 760, 220));
    const meta = await sharp(cut!).metadata();
    expect(meta.width).toBeLessThanOrEqual(128);
    expect(meta.height).toBeLessThanOrEqual(128);
  });

  it("is none for a box of plain paper or one that cannot hold a logo", async () => {
    const p = await page();
    expect(await cutLogo(p, box(100, 600, 300, 800))).toBeNull();
    expect(await cutLogo(p, box(0, 0, 0, 0, false))).toBeNull();
    expect(await cutLogo(p, box(0, 0, 1300, 300))).toBeNull();
  });
});
