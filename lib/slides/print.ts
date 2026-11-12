/**
 * A Rahat presentation as a printable page, for its PDF (the slides plan,
 * pull request 5): one slide a page, each page the slide's own size (13.333
 * by 7.5 inches, 960 by 540 points), as PowerPoint's and Google Slides' own
 * PDFs are made. The documents' printer prints it (lib/documents/print/
 * pdf.ts: headless Chromium, scripts off, nothing fetched), with Rahat's
 * font cuts inside the page, so every PDF embeds the same fonts.
 *
 * A slide is drawn here by the same rules the slide on screen is drawn by
 * (components/documents/slides/SlideView.tsx and slides.css), as HTML in
 * points rather than in the screen's pixels: each box at its place, a text
 * box's words at the size lib/slides/fit.ts fits them to with their points,
 * numbers, bold, italic, underline and alignment, a table as a grid of
 * equal columns with its lines on the cells' edges, the theme's colours,
 * and in the school's own theme the school's logo and name where
 * brandPlaces puts them. print.test.ts holds the two style sheets together.
 *
 * What differs from the screen is only what paper needs: hidden slides are
 * left out, as PowerPoint's own PDF leaves them out, and an empty place
 * (a text box with no words, a picture or chart still to come) prints as
 * nothing, as it shows in a show. Speaker notes go in the PowerPoint file,
 * not the PDF. A picture is drawn whole from its own bytes, put inside the
 * page (./pictures-read.ts reads them); one the person may not see is left
 * out. A chart is drawn from the numbers the deck keeps, by the sheet's own
 * drawing's rules (./chart-print.ts). Pure but for reading the font files.
 */

import { printStack } from "@/lib/documents/fonts";
import { printFontFaces } from "@/lib/documents/print/print-fonts";
import { CHART_CSS, chartHtml } from "./chart-print";
import { CELL_PAD_X_PT, CELL_PAD_Y_PT, INSET_X_PT, INSET_Y_PT, LINE_HEIGHT, SLIDE_H_PT, SLIDE_W_PT } from "./fit";
import { anchorOf, BRAND_NAME_SIZE, brandPlaces, isBoldRole, isHeading, themeLook, type SchoolBrand, type ThemeLook } from "./look";
import type { Box, Deck, Slide, TableBox, TextBox } from "./model";
import { deckFont, pictureSize, tableBoxPoints, textBoxPoints, type DeckFileLook, type DeckPicture } from "./pptx";
import { isTextEmpty } from "./text";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/**
 * The page's style: the slide's size with no margin, and a slide's words laid
 * out as slides.css lays them (lines 1.2 times the size apart, 0.3 of the size
 * between paragraphs and points, each level of points set in by 1.2 times the
 * size). The screen's lists start from the app's reset (Tailwind's preflight:
 * no margin, no indent), which weighs less than slides.css's own rules, so a
 * list after a paragraph keeps its 0.3 of the size; the bare `ul, ol` rule
 * here is that reset, as light.
 */
export function slidesCss(font: Parameters<typeof printStack>[0]): string {
  return `
@page { size: ${SLIDE_W_PT}pt ${SLIDE_H_PT}pt; margin: 0; }
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: ${printStack(font)};
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.slide { position: relative; width: ${SLIDE_W_PT}pt; height: ${SLIDE_H_PT}pt; overflow: hidden; break-after: page; }
.slide:last-child { break-after: auto; }
.box { position: absolute; }
.words { display: flex; flex-direction: column; width: 100%; height: 100%; padding: ${INSET_Y_PT}pt ${INSET_X_PT}pt; }
.rahat-slide-doc { line-height: ${LINE_HEIGHT}; white-space: pre-wrap; overflow-wrap: anywhere; }
.rahat-slide-doc p { margin: 0; }
.rahat-slide-doc > * + *, .rahat-slide-doc li + li, .rahat-slide-doc li > ul, .rahat-slide-doc li > ol { margin-top: 0.3em; }
ul, ol { margin: 0; padding: 0; }
.rahat-slide-doc ul, .rahat-slide-doc ol { margin-bottom: 0; padding-left: 1.2em; }
.rahat-slide-doc ul { list-style: disc; }
.rahat-slide-doc ul ul { list-style: circle; }
.rahat-slide-doc ol { list-style: decimal; }
.rahat-slide-doc li > p { margin: 0; }
.grid { display: grid; width: 100%; height: 100%; line-height: ${LINE_HEIGHT}; }
.cell { padding: ${CELL_PAD_Y_PT}pt ${CELL_PAD_X_PT}pt; outline-width: 1pt; outline-style: solid; outline-offset: -0.5pt; white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
.brand-name { display: flex; align-items: center; justify-content: center; font-size: ${BRAND_NAME_SIZE}pt; line-height: ${LINE_HEIGHT}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.brand-logo { object-fit: contain; }
.picture { display: block; width: 100%; height: 100%; object-fit: contain; }
${CHART_CSS}`;
}

const place = (b: { x: number; y: number; w: number; h: number }) => `left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%;`;

type Json = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; marks?: { type?: unknown }[]; content?: unknown[] };
const asJson = (v: unknown): Json | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : null);
const kids = (n: Json): Json[] => (Array.isArray(n.content) ? n.content.map(asJson).filter((c): c is Json => c !== null) : []);

function leafHtml(n: Json): string {
  if (n.type === "hardBreak") return "<br>";
  if (n.type !== "text" || typeof n.text !== "string") return "";
  let out = escape(n.text);
  const marks = new Set((n.marks ?? []).map((m) => m?.type));
  if (marks.has("underline")) out = `<u>${out}</u>`;
  if (marks.has("italic")) out = `<em>${out}</em>`;
  if (marks.has("bold")) out = `<strong>${out}</strong>`;
  return out;
}

function blockHtml(n: Json): string {
  switch (n.type) {
    case "paragraph": {
      const align = n.attrs?.textAlign;
      const inner = kids(n).map(leafHtml).join("");
      return `<p${align === "center" || align === "right" ? ` style="text-align:${align}"` : ""}>${inner || "<br>"}</p>`;
    }
    case "bulletList":
      return `<ul>${kids(n).map(blockHtml).join("")}</ul>`;
    case "orderedList": {
      const start = typeof n.attrs?.start === "number" ? n.attrs.start : 1;
      return `<ol start="${Math.trunc(start)}">${kids(n).map(blockHtml).join("")}</ol>`;
    }
    case "listItem":
      return `<li>${kids(n).map(blockHtml).join("")}</li>`;
    default:
      return "";
  }
}

/** A text box's words as the slide draws them (SlideWords in SlideView.tsx). */
export function slideWordsHtml(text: unknown): string {
  const doc = asJson(text);
  return `<div class="rahat-slide-doc">${doc ? kids(doc).map(blockHtml).join("") : ""}</div>`;
}

function textHtml(box: TextBox, look: ThemeLook): string {
  const style = [
    `font-size:${textBoxPoints(box)}pt`,
    `color:${isHeading(box.role) ? look.heading : look.text}`,
    `font-weight:${isBoldRole(box.role) ? 700 : 400}`,
    `justify-content:${anchorOf(box.role) === "middle" ? "center" : "flex-start"}`,
  ].join(";");
  return `<div class="words" style="${style}">${slideWordsHtml(box.text)}</div>`;
}

function tableHtml(box: TableBox, look: ThemeLook): string {
  const cols = box.cells[0]?.length ?? 1;
  const grid = `grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${box.cells.length},auto);font-size:${tableBoxPoints(box)}pt;color:${look.text}`;
  const cells = box.cells
    .map((row, r) => {
      const heading = box.header && r === 0;
      const style = `outline-color:${look.accent};font-weight:${heading ? 700 : 400}${heading ? `;color:${look.heading}` : ""}`;
      return row.map((cell) => `<div class="cell" style="${style}">${escape(cell)}</div>`).join("");
    })
    .join("");
  return `<div class="grid" style="${grid}">${cells}</div>`;
}

/** A picture's data address, so the printer fetches nothing; null for bytes that are not a PNG or a JPEG. */
export function pictureAddress(picture: DeckPicture): string | null {
  return pictureSize(picture.bytes) ? `data:${picture.type};base64,${Buffer.from(picture.bytes).toString("base64")}` : null;
}

/** A box's drawing, or nothing for an empty place. */
function boxHtml(box: Box, look: ThemeLook, pictures: ReadonlyMap<string, string>): string {
  if (box.kind === "text") return isTextEmpty(box.text) ? "" : `<div class="box" style="${place(box)}">${textHtml(box, look)}</div>`;
  if (box.kind === "table") return `<div class="box" style="${place(box)}">${tableHtml(box, look)}</div>`;
  if (box.kind === "picture") {
    const src = box.file ? pictures.get(box.file) : undefined;
    return src ? `<div class="box" style="${place(box)}"><img class="picture" alt="${escape(box.alt ?? "")}" src="${src}"></div>` : "";
  }
  return box.chart ? `<div class="box" style="${place(box)}">${chartHtml(box.chart, (box.w / 100) * SLIDE_W_PT, (box.h / 100) * SLIDE_H_PT, look)}</div>` : "";
}

/** The school's logo and name where the school's own theme puts them, under the slide's boxes (BrandMarks in SlideView.tsx). */
function brandHtml(slide: Slide, brand: SchoolBrand, look: ThemeLook): string {
  const places = brandPlaces(slide.layout, brand);
  let out = "";
  if (places.logo && brand.logo && /^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(brand.logo)) {
    out += `<img class="box brand-logo" alt="" src="${brand.logo}" style="${place(places.logo)}object-position:${places.logo.corner ? "right bottom" : "center"};">`;
  }
  if (places.name) out += `<div class="box brand-name" style="${place(places.name)}color:${look.heading};">${escape(brand.name)}</div>`;
  return out;
}

/** The slides a PDF prints: those not hidden from a show. */
export function printedSlides(deck: Deck): Slide[] {
  return deck.slides.filter((s) => !s.hidden);
}

/** One slide as a page; `pictures` holds the data address of each picture the person may see, by file id. */
export function slideHtml(slide: Slide, look: ThemeLook, brand: SchoolBrand | null, pictures: ReadonlyMap<string, string> = new Map()): string {
  return `<section class="slide" style="background:${look.background}">${brand ? brandHtml(slide, brand, look) : ""}${slide.boxes.map((b) => boxHtml(b, look, pictures)).join("")}</section>`;
}

/** The whole printable page of a deck's shown slides, ready for the PDF printer. */
export async function printableDeck(deck: Deck, o: DeckFileLook & { title: string }): Promise<string> {
  const look = themeLook(deck.theme, o.headingColour);
  const font = deckFont(deck.theme, o.font);
  const brand = deck.theme === "school" ? (o.brand ?? null) : null;
  const faces = await printFontFaces(font);
  const pictures = new Map<string, string>();
  for (const [id, picture] of o.pictures ?? []) {
    const address = pictureAddress(picture);
    if (address) pictures.set(id, address);
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(o.title)}</title>
<style>
${faces}
${slidesCss(font)}
</style>
</head>
<body>${printedSlides(deck)
    .map((s) => slideHtml(s, look, brand, pictures))
    .join("")}</body>
</html>`;
}
