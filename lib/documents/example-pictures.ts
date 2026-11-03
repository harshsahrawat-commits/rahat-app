/**
 * Pictures of the made-up pages (example-fixtures.ts) for the by-hand paid
 * checks only: `npm run cards:read` (example-reader.live.test.ts) and `npm
 * run letterheads:read` (letterhead-reader.live.test.ts). Nothing in the app
 * imports this file.
 *
 * firstPagePicture() draws a page's first page as a screenshot, in the same
 * Chrome the PDFs print with; asPhoto() makes it look like a phone's photo of
 * the printed page, and asScan() like a poor office scan of it.
 * withFontFaces() puts one of Rahat's document fonts in a page, so it draws
 * the same on the owner's Mac and here. paintedBoxes() finds where a page's logos really are, for the
 * letterhead check to measure each model's box against: the page is drawn a
 * second time with its logos painted one bright colour, put through the same
 * steps, and the colour's extent is the logo's place.
 */

import { existsSync } from "node:fs";
import sharp from "sharp";
import type { DocumentFont } from "./fonts";
import { printFontFaces } from "./print/print-fonts";

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** The colour a logo is painted to find its place: nothing on the pages is this colour. */
const MARK = "#ff00ff";

/** Paints every element with this class in MARK, border and words too, and a drawn (SVG) emblem's every shape. */
export const markLogos = (html: string, className: string) =>
  html.replace(
    "</style>",
    `.${className}, .${className} * { background: ${MARK} !important; color: ${MARK} !important; border-color: ${MARK} !important; box-shadow: none !important; fill: ${MARK} !important; stroke: ${MARK} !important; }</style>`,
  );

/** A page with one of Rahat's document fonts in it, as a printed document carries it, where the page asks (FONT_FACES). */
export async function withFontFaces(html: string, font: DocumentFont | undefined): Promise<string> {
  return html.replace("/*FONT-FACES*/", font ? await printFontFaces(font) : "");
}

/** The first page of a page's HTML as a picture, drawn by the same Chrome the PDFs print with, about 150 dots to the inch. */
export async function firstPagePicture(html: string): Promise<Buffer> {
  const { default: puppeteer } = await import("puppeteer-core");
  const own = process.env.RAHAT_CHROME_PATH || (process.platform === "darwin" && existsSync(MAC_CHROME) ? MAC_CHROME : "");
  const browser = own
    ? await puppeteer.launch({ executablePath: own, headless: true })
    : await (async () => {
        const { default: chromium } = await import("@sparticuz/chromium");
        return puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: "shell" });
      })();
  try {
    const page = await browser.newPage();
    // An A4 page at about 150 dots to the inch.
    await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 1 });
    // The pages set no background of their own. On the owner's Mac, Chrome drew the page dark (17 out of 255 in
    // the middle of the paper, 3 November 2026), and every model was handed a photo it could not read, so the
    // page says it is white paper, in light colours.
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    await page.setContent(
      html.replace("@page { size: A4; margin: 14mm; }", "html { background: #ffffff; color-scheme: light; } body { margin: 70px; }"),
      { waitUntil: "load" },
    );
    return Buffer.from(await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1240, height: 1754 } }));
  } finally {
    await browser.close();
  }
}

/**
 * A picture made to look like a phone's photo of the printed page: turned a
 * little, on off-white paper, softened. Anything see-through in the
 * screenshot is laid on white first, because JPEG has no see-through and
 * would make it black.
 */
export async function asPhoto(picture: Buffer): Promise<Buffer> {
  return sharp(picture)
    .flatten({ background: "#ffffff" })
    .rotate(1.8, { background: "#efeadf" })
    .modulate({ brightness: 0.96 })
    .blur(0.6)
    .jpeg({ quality: 82 })
    .toBuffer();
}

/**
 * A picture made to look like a poor office scan of the printed page: about
 * 110 dots to the inch, a little skewed, its colours faded on grey paper,
 * softened and saved as a rough JPEG.
 */
export async function asScan(picture: Buffer): Promise<Buffer> {
  const small = await sharp(picture).flatten({ background: "#ffffff" }).resize({ width: 900 }).toBuffer();
  return sharp(small)
    .rotate(-1.2, { background: "#d6d6d1" })
    .modulate({ saturation: 0.6, brightness: 0.93 })
    .blur(0.5)
    .jpeg({ quality: 40 })
    .toBuffer();
}

/** A place in a picture, in its pixels. */
export type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Where the painted logos are in a picture made from a page drawn with
 * markLogos(), scaled to a picture of another width; one box for each run of
 * painted columns, left to right (two logos side by side give two boxes).
 */
export async function paintedBoxes(marked: Buffer, toWidth: number): Promise<Box[]> {
  const { data, info } = await sharp(marked).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const painted = (x: number, y: number) => {
    const i = (y * width + x) * 3;
    return data[i]! > 170 && data[i + 1]! < 120 && data[i + 2]! > 170;
  };
  const columns: { top: number; bottom: number }[] = [];
  for (let x = 0; x < width; x++) {
    let top = -1;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
      if (painted(x, y)) {
        if (top < 0) top = y;
        bottom = y;
      }
    }
    columns.push({ top, bottom });
  }
  const boxes: Box[] = [];
  for (let x = 0; x < width; x++) {
    if (columns[x]!.top < 0) continue;
    const box = { left: x, top: columns[x]!.top, right: x, bottom: columns[x]!.bottom };
    while (x + 1 < width && columns[x + 1]!.top >= 0) {
      x++;
      box.right = x;
      box.top = Math.min(box.top, columns[x]!.top);
      box.bottom = Math.max(box.bottom, columns[x]!.bottom);
    }
    // A speck of colour from the photo's softening is not a logo.
    if (box.right - box.left >= 8 && box.bottom - box.top >= 8) boxes.push(box);
  }
  const k = toWidth / width;
  return boxes.map((b) => ({ left: Math.round(b.left * k), top: Math.round(b.top * k), right: Math.round((b.right + 1) * k), bottom: Math.round((b.bottom + 1) * k) }));
}

/** How much two boxes overlap, from 0 (not at all) to 1 (the same box): the shared area over the area of either. */
export function overlap(a: Box, b: Box): number {
  const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const shared = w * h;
  const area = (x: Box) => Math.max(0, x.right - x.left) * Math.max(0, x.bottom - x.top);
  const either = area(a) + area(b) - shared;
  return either > 0 ? Math.round((shared / either) * 100) / 100 : 0;
}
