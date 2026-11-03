import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cutLogo, LOGO_MIN_SIDE, logoPixels, logoRegion } from "./letterhead-cut";

/**
 * A logo cut out of the picture Rahat read a letterhead from ("Read it from
 * your paper", pull request 8, part 2): the region a little larger than the
 * model's box and inside the picture, boxes that cannot hold a logo, and the
 * cut trimmed of the paper around the emblem, keeping an edge the box clipped
 * and leaving out a rule line the emblem touches.
 */

const SIZE = { width: 1400, height: 2000 };
const box = (left: number, top: number, right: number, bottom: number, found = true) => ({ found, left, top, right, bottom });

/** A cut's pixels, read as red, green, blue and how see-through (0 see-through, 255 solid). */
async function pixelsOf(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4));
}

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
    // The off-white paper in the corners is see-through, so it prints as the letterhead's white.
    const at = await pixelsOf(cut!);
    expect(at(0, 0)[3]).toBe(0);
    expect(at(Math.floor(meta.width! / 2), Math.floor(meta.height! / 2))[3]).toBe(255);
  });

  it("leaves a coloured band out of the corners, and keeps what the logo encloses", async () => {
    // As on the second paid run's page: a green band across the top, a white disc with a yellow ring on it,
    // and the school's initials inside the disc in the band's own green.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE.width}" height="${SIZE.height}"><rect width="100%" height="100%" fill="#ffffff"/><rect x="0" y="20" width="${SIZE.width}" height="200" fill="#1e5c3a"/><circle cx="650" cy="110" r="46" fill="#ffffff" stroke="#e0b020" stroke-width="6"/><rect x="630" y="100" width="40" height="20" fill="#1e5c3a"/></svg>`;
    const cut = await cutLogo({ jpeg: await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer(), ...SIZE }, box(600, 60, 700, 160));
    const meta = await sharp(cut!).metadata();
    expect(meta.hasAlpha).toBe(true);
    expect(meta.width).toBeGreaterThanOrEqual(98);
    expect(meta.width).toBeLessThanOrEqual(104);
    const at = await pixelsOf(cut!);
    const mid = Math.floor(meta.width! / 2);
    // The band's green in each corner is see-through.
    for (const [x, y] of [[0, 0], [meta.width! - 1, 0], [0, meta.height! - 1], [meta.width! - 1, meta.height! - 1]] as const) expect(at(x, y)[3]).toBe(0);
    // The disc's white and the green initials inside it stay, as drawn.
    const white = at(mid, mid - 25);
    expect(white[3]).toBe(255);
    expect(white[0]).toBeGreaterThan(230);
    const initials = at(mid, mid);
    expect(initials[3]).toBe(255);
    expect(initials[1]).toBeGreaterThan(initials[0]! + 30);
  });

  // A page with a ring 100 pixels across (600 to 700 by 60 to 160) and lines drawn as asked, in SVG.
  async function ringPage(lines: string) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE.width}" height="${SIZE.height}"><rect width="100%" height="100%" fill="#ffffff"/><circle cx="650" cy="110" r="48" fill="none" stroke="#7a1f1f" stroke-width="4"/>${lines}</svg>`;
    const jpeg = await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
    return { jpeg, ...SIZE };
  }

  it("leaves out the rule under the letterhead when the emblem touches it", async () => {
    // The rule runs the page's width, 3 pixels thick, its top on the ring's foot (the board's emblem in the paid check).
    const cut = await cutLogo(await ringPage(`<rect x="0" y="158" width="${SIZE.width}" height="3" fill="#222222"/>`), box(600, 60, 700, 160));
    const meta = await sharp(cut!).metadata();
    expect(meta.width).toBeLessThanOrEqual(102);
    expect(meta.height).toBeLessThanOrEqual(102);
    expect(meta.height).toBeGreaterThanOrEqual(96);
  });

  it("leaves out a sliver of a rule that runs in from one side", async () => {
    // As in the paid check's photo: the rule passes just under the logo's left part, apart from it.
    const cut = await cutLogo(await ringPage(`<rect x="0" y="163" width="630" height="2" fill="#222222"/>`), box(600, 60, 700, 160));
    const meta = await sharp(cut!).metadata();
    expect(meta.height).toBeLessThanOrEqual(102);
  });

  it("keeps the emblem's own straight edges, which stay inside the box", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE.width}" height="${SIZE.height}"><rect width="100%" height="100%" fill="#ffffff"/><rect x="602" y="62" width="96" height="96" fill="none" stroke="#2a4d8f" stroke-width="4"/></svg>`;
    const cut = await cutLogo({ jpeg: await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer(), ...SIZE }, box(600, 60, 700, 160));
    const meta = await sharp(cut!).metadata();
    expect(meta.width).toBeGreaterThanOrEqual(98);
    expect(meta.height).toBeGreaterThanOrEqual(98);
  });

  it("is none for a box on nothing but a rule", async () => {
    expect(await cutLogo(await ringPage(`<rect x="0" y="400" width="${SIZE.width}" height="3" fill="#222222"/>`), box(600, 370, 700, 430))).toBeNull();
  });

  it("leaves out the name's first letter close beside the logo", async () => {
    const letter = `<rect x="706" y="80" width="6" height="60" fill="#222222"/>`;
    const meta = await sharp((await cutLogo(await ringPage(letter), box(600, 60, 700, 160)))!).metadata();
    expect(meta.width).toBeLessThanOrEqual(102);
  });

  it("is none for a box of plain paper or one that cannot hold a logo", async () => {
    const p = await page();
    expect(await cutLogo(p, box(100, 600, 300, 800))).toBeNull();
    expect(await cutLogo(p, box(0, 0, 0, 0, false))).toBeNull();
    expect(await cutLogo(p, box(0, 0, 1300, 300))).toBeNull();
  });
});

describe("the logo among what is drawn in the cut", () => {
  // A cut given as rows of text, "#" drawn and "." paper.
  const grid = (rows: string[]) => {
    const width = rows[0]!.length;
    return { drawn: Uint8Array.from(rows.join(""), (c) => (c === "#" ? 1 : 0)), width, height: rows.length };
  };
  const kept = (g: ReturnType<typeof grid>, p: ReturnType<typeof logoPixels>, x: number, y: number) => p!.keep[y * g.width + x] === 1;

  it("leaves out a rule the logo touches, keeping the bit where the logo crosses it", () => {
    const g = grid([
      "........................",
      "..........####..........",
      ".........#....#.........",
      "........#......#........",
      ".........#....#.........",
      "..........#..#..........",
      "...........##...........",
      "...........##...........",
      "...#####################",
      "...#####################",
      "...........##...........",
      "........................",
    ]);
    const p = logoPixels(g.drawn, g.width, g.height, { left: 4, top: 1, right: 20, bottom: 11 });
    expect(p).toMatchObject({ left: 8, top: 1, right: 16, bottom: 11 });
    expect(kept(g, p, 3, 8)).toBe(false);
    expect(kept(g, p, 20, 9)).toBe(false);
    expect(kept(g, p, 11, 8)).toBe(true);
    expect(kept(g, p, 12, 10)).toBe(true);
  });

  it("leaves out what is drawn outside the box and not joined to the logo", () => {
    const g = grid([
      "........................",
      ".........######.........",
      ".........#....#.........",
      ".........######.........",
      "........................",
      "........................",
      "#######.................",
      "........................",
    ]);
    const p = logoPixels(g.drawn, g.width, g.height, { left: 6, top: 1, right: 18, bottom: 5 });
    expect(p).toMatchObject({ left: 9, top: 1, right: 15, bottom: 4 });
    expect(kept(g, p, 2, 6)).toBe(false);
  });

  it("keeps an edge the box clipped, joined to what is inside it", () => {
    const g = grid([
      "........................",
      "........##########......",
      "........##########......",
      "........................",
    ]);
    expect(logoPixels(g.drawn, g.width, g.height, { left: 6, top: 0, right: 14, bottom: 4 })).toMatchObject({ left: 8, right: 18 });
  });

  it("keeps a band thicker than a rule, which is a filled emblem the box clipped", () => {
    const rows = ["........................", ...Array.from({ length: 7 }, () => "###############........."), "........................"];
    const g = grid(rows);
    expect(logoPixels(g.drawn, g.width, g.height, { left: 2, top: 1, right: 14, bottom: 8 })).toMatchObject({ left: 0, top: 1, right: 15, bottom: 8 });
  });

  it("is none when nothing inside the box is drawn, or only a speck", () => {
    const g = grid(["........................", "#####...................", "..........#.............", "........................"]);
    expect(logoPixels(g.drawn, g.width, g.height, { left: 8, top: 0, right: 16, bottom: 4 })).toBeNull();
  });
});
