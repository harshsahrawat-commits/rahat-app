/**
 * A Rahat presentation as a PowerPoint file (the slides plan, pull request 5;
 * docs/documents-plan.md, section 9). The owner chose on 11 November 2026
 * that Rahat writes the file itself, as it writes a sheet's Excel file
 * (lib/sheets/excel.ts): free, at once, and the deck never leaves Rahat.
 *
 * The file is PresentationML, the XML PowerPoint itself writes, zipped with
 * fflate (ECMA-376, part 1, section 19): one slide master with three layouts
 * (Title Slide, Title Only and Blank), a theme in the deck's colours, a notes
 * master, and a part for each slide and each slide's speaker notes. Every
 * slide is PowerPoint's widescreen slide, 13.333 by 7.5 inches, the size
 * Rahat measures its slides in (./fit.ts), so a box's place, size and words
 * carry across exactly:
 *
 * - A slide's title is PowerPoint's own title placeholder (on a title slide,
 *   its title and subtitle), so PowerPoint's outline, its slide list and a
 *   screen reader find it; every other text box is a plain text box, so no
 *   layout restyles its points.
 * - Words go in at the size Rahat's own rule fitted them to (fitSize), with
 *   the same insets, gaps and indents, bold, italic, underline, alignment,
 *   bullets and numbers, and PowerPoint's "shrink text on overflow" switched
 *   on for edits made there. Fonts are named, not embedded (Harsh's answer to
 *   Q4): the real font of the school's document font (Calibri for Carlito,
 *   as a Word download names it) and Nirmala UI for Hindi.
 * - A table is PowerPoint's own table: equal columns, rows as tall as Rahat
 *   draws them, lines in the theme's accent colour, the heading row bold.
 * - Speaker notes are each slide's notes page; a hidden slide stays hidden.
 * - A deck in the school's own theme carries the school's logo and name where
 *   the slide shows them (brandPlaces in ./look.ts), drawn on the layouts
 *   rather than the slides, as a PowerPoint template carries a logo: under
 *   every slide's boxes, and nobody moves or deletes it on one slide.
 * - A text box or a picture's or chart's place still empty is left out, as
 *   PowerPoint leaves an empty placeholder out of a show.
 *
 * - A picture is the picture's own bytes, drawn whole in its place and never
 *   stretched, with what it shows as its alternative text; a picture the
 *   person may not read is left out, as the editor shows only its place.
 *
 * - A chart is PowerPoint's own chart, its numbers in a workbook inside the
 *   file, so Edit Data opens them, in the slide's theme (./pptx-chart.ts).
 *
 * Made from the deck and the pictures handed in (./pictures-read.ts reads
 * them); server only, as a chart's workbook is written with exceljs.
 */

import { strToU8, zipSync, type Zippable } from "fflate";
import { DOCUMENT_FONTS, type DocumentFont } from "@/lib/documents/fonts";
import { CHART_COLOURS } from "@/lib/sheets/chart";
import { xmlSafe } from "@/lib/sheets/excel";
import { CELL_PAD_X_PT, CELL_PAD_Y_PT, fitSize, fitTableSize, INDENT, INSET_X_PT, INSET_Y_PT, LINE_HEIGHT, lineCount, PARAGRAPH_GAP, SLIDE_H_PT, SLIDE_W_PT } from "./fit";
import { LAYOUTS } from "./layouts";
import { anchorOf, BRAND_NAME_SIZE, brandPlaces, isBoldRole, isHeading, themeLook, type SchoolBrand, type ThemeLook } from "./look";
import type { ChartBox, Deck, PictureBox, Slide, TableBox, TextBox, Theme } from "./model";
import { chartParts } from "./pptx-chart";
import { isTextEmpty, paragraphText, textParagraphs, type TextParagraph, type TextRun } from "./text";

export const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** The font PowerPoint is told to use for Hindi: the one every Windows computer since 8 carries. */
export const PPTX_DEVANAGARI = "Nirmala UI";

/** English Metric Units: PowerPoint's measure, 12,700 to a point. */
const EMU_PER_PT = 12700;
const SLIDE_W = SLIDE_W_PT * EMU_PER_PT;
const SLIDE_H = SLIDE_H_PT * EMU_PER_PT;
/** The notes page: portrait, 7.5 by 10 inches, as PowerPoint's own. */
const NOTES_W = 6858000;
const NOTES_H = 9144000;
/** A table's lines: one point, as the slide draws them at full size. */
const TABLE_LINE = EMU_PER_PT;

const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const NS = `xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const XML_HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;

const esc = (text: string) => xmlSafe(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hex = (colour: string) => colour.replace("#", "").toUpperCase();
const fill = (colour: string) => `<a:solidFill><a:srgbClr val="${hex(colour)}"/></a:solidFill>`;
const emu = (pt: number) => Math.round(pt * EMU_PER_PT);
/** Hundredths of a point, as PowerPoint keeps a size or a gap. */
const centi = (pt: number) => Math.round(pt * 100);

/** What the deck is drawn in: its theme's colours and the school's document font. */
export type DeckFileLook = {
  /** The school's document font, which the school's own theme draws in. */
  font: DocumentFont;
  /** The school's own theme's heading colour, or null for Rahat's navy (./look.ts). */
  headingColour: string | null;
  /** The school's name and logo (a picture's data address), for the school's own theme. */
  brand?: SchoolBrand | null;
  /** The deck's pictures the person may see, by file id (./pictures-read.ts). */
  pictures?: ReadonlyMap<string, DeckPicture>;
};

/** A picture on a slide, as the school's store keeps it: its bytes and kind. */
export type DeckPicture = { bytes: Uint8Array; type: "image/png" | "image/jpeg" };

/** The font the four plain themes draw in, whatever the school's: Carlito, so Calibri in the file, as the slide editor draws them. */
export const PLAIN_THEME_FONT: DocumentFont = "carlito";

/** The font a deck draws in: the school's own in the school's theme, Calibri's twin in a plain one. */
export function deckFont(theme: Theme, schoolFont: DocumentFont): DocumentFont {
  return theme === "school" ? schoolFont : PLAIN_THEME_FONT;
}

/** A picture's bytes from its data address (data:image/png;base64,...), as the school's logo comes; null for anything else. */
export function pictureFromAddress(address: string): { bytes: Uint8Array; ext: "png" | "jpeg" } | null {
  const m = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/.exec(address);
  if (!m) return null;
  const bytes = new Uint8Array(Buffer.from(m[2]!, "base64"));
  return pictureSize(bytes) ? { bytes, ext: m[1] === "png" ? "png" : "jpeg" } : null;
}

/** A PNG's or a JPEG's width and height in pixels, read from its header; null when it is neither. */
export function pictureSize(b: Uint8Array): { w: number; h: number } | null {
  const u16 = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const u32 = (i: number) => ((b[i]! << 24) >>> 0) + ((b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const w = u32(16);
    const h = u32(20);
    return w > 0 && h > 0 ? { w, h } : null;
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      // A frame's start (SOF0 to SOF15, but not the tables that share the range) holds the size.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const h = u16(i + 5);
        const w = u16(i + 7);
        return w > 0 && h > 0 ? { w, h } : null;
      }
      i += 2 + u16(i + 2);
    }
  }
  return null;
}

/**
 * Where a picture is drawn inside its place, whole and never stretched, as
 * the slide draws it (object-fit: contain): in the middle, or against the
 * bottom right corner for the logo in a slide's corner.
 */
export function containedIn(place: { x: number; y: number; w: number; h: number }, size: { w: number; h: number }, corner = false): { x: number; y: number; w: number; h: number } {
  // In points, where the slide's width and height are measured alike.
  const pw = (place.w / 100) * SLIDE_W_PT;
  const ph = (place.h / 100) * SLIDE_H_PT;
  const scale = Math.min(pw / size.w, ph / size.h);
  const w = size.w * scale;
  const h = size.h * scale;
  const dx = corner ? pw - w : (pw - w) / 2;
  const dy = corner ? ph - h : (ph - h) / 2;
  return { x: place.x + (dx / SLIDE_W_PT) * 100, y: place.y + (dy / SLIDE_H_PT) * 100, w: (w / SLIDE_W_PT) * 100, h: (h / SLIDE_H_PT) * 100 };
}

/** A box's place on the slide, in EMU. */
export function boxFrame(box: { x: number; y: number; w: number; h: number }): { x: number; y: number; cx: number; cy: number } {
  const x = Math.round((box.x / 100) * SLIDE_W);
  const y = Math.round((box.y / 100) * SLIDE_H);
  return { x, y, cx: Math.round(((box.x + box.w) / 100) * SLIDE_W) - x, cy: Math.round(((box.y + box.h) / 100) * SLIDE_H) - y };
}

/** A box's size in points, as Rahat fits its words. */
const boxPoints = (box: { w: number; h: number }) => ({ w: (box.w / 100) * SLIDE_W_PT, h: (box.h / 100) * SLIDE_H_PT });

/** The size a text box's words are drawn at, in points: Rahat's own rule, as the slide on screen draws them. */
export function textBoxPoints(box: TextBox): number {
  return fitSize(textParagraphs(box.text), boxPoints(box), box.size);
}

/** The size a table's words are drawn at, in points. */
export function tableBoxPoints(box: TableBox): number {
  return fitTableSize(box.cells, boxPoints(box), box.size);
}

/** Whether words hold Hindi, so PowerPoint is told their language for spelling. */
const DEVANAGARI = /[ऀ-ॿ]/;

/** A run's look: its size, weight, slant, underline, colour and fonts. */
function runProps(tag: "rPr" | "endParaRPr", o: { size: number; colour: string; font: DocumentFont; b?: boolean; i?: boolean; u?: boolean; hindi?: boolean }): string {
  const attrs = [`lang="${o.hindi ? "hi-IN" : "en-IN"}"`, `sz="${centi(o.size)}"`, o.b ? `b="1"` : `b="0"`, o.i ? `i="1"` : "", o.u ? `u="sng"` : "", `dirty="0"`].filter(Boolean).join(" ");
  const latin = DOCUMENT_FONTS[o.font].looksLike;
  return `<a:${tag} ${attrs}>${fill(o.colour)}<a:latin typeface="${esc(latin)}"/><a:cs typeface="${PPTX_DEVANAGARI}"/></a:${tag}>`;
}

/** A run's words, its line breaks as PowerPoint's own breaks. */
function runsXml(runs: TextRun[], base: { size: number; colour: string; font: DocumentFont; bold: boolean }): string {
  let out = "";
  for (const run of runs) {
    const props = (text: string) =>
      runProps("rPr", { size: base.size, colour: base.colour, font: base.font, b: base.bold || run.b === true, i: run.i === true, u: run.u === true, hindi: DEVANAGARI.test(text) });
    run.text.split("\n").forEach((part, k) => {
      if (k > 0) out += `<a:br>${props("")}</a:br>`;
      if (part) out += `<a:r>${props(part)}<a:t>${esc(part)}</a:t></a:r>`;
    });
  }
  return out;
}

/**
 * A paragraph's place and marks: alignment, the gap above it (none for the
 * first), its indent by level, and a point's bullet or number, as the slide
 * draws them (components/documents/slides/slides.css).
 */
function paragraphProps(p: TextParagraph, k: number, size: number, numberStart: number | undefined): string {
  const algn = p.align === "center" ? "ctr" : p.align === "right" ? "r" : "l";
  const step = INDENT * size;
  const marL = emu(p.level * step);
  const point = p.list !== null && p.level > 0;
  const attrs = [`marL="${marL}"`, `indent="${point ? -emu(step) : 0}"`, `algn="${algn}"`, p.level > 1 ? `lvl="${p.level - 1}"` : ""].filter(Boolean).join(" ");
  const gap = k > 0 ? `<a:spcBef><a:spcPts val="${centi(PARAGRAPH_GAP * size)}"/></a:spcBef>` : `<a:spcBef><a:spcPts val="0"/></a:spcBef>`;
  let mark = "<a:buNone/>";
  if (point && p.list === "bullet") {
    mark = p.level === 1 ? `<a:buFont typeface="Arial"/><a:buChar char="•"/>` : `<a:buFont typeface="Courier New"/><a:buChar char="o"/>`;
  } else if (point && p.list === "number") {
    mark = `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"${numberStart !== undefined && numberStart !== 1 ? ` startAt="${numberStart}"` : ""}/>`;
  }
  return `<a:pPr ${attrs}><a:lnSpc><a:spcPct val="100000"/></a:lnSpc>${gap}<a:spcAft><a:spcPts val="0"/></a:spcAft>${mark}</a:pPr>`;
}

/**
 * Where each numbered point's list starts: the first number of a run of
 * numbered points at one level, numbered one after another, which PowerPoint
 * counts on from. Points below it do not break the run; a point or a
 * paragraph at its level or above does.
 */
export function numberStarts(paragraphs: TextParagraph[]): (number | undefined)[] {
  const runs = new Map<number, { start: number; last: number }>();
  const dropBelow = (level: number) => {
    for (const l of [...runs.keys()]) if (l > level) runs.delete(l);
  };
  return paragraphs.map((p) => {
    if (p.list === "number" && p.number !== undefined) {
      dropBelow(p.level);
      const run = runs.get(p.level);
      if (run && p.number === run.last + 1) {
        run.last = p.number;
        return run.start;
      }
      runs.set(p.level, { start: p.number, last: p.number });
      return p.number;
    }
    if (p.list === "bullet") {
      dropBelow(p.level - 1);
    } else if (p.level === 0) {
      runs.clear();
    }
    // A point's second paragraph (no bullet, set in at its level) continues its list.
    return undefined;
  });
}

/** A text box's words as PowerPoint's paragraphs. */
export function paragraphsXml(box: TextBox, look: ThemeLook, font: DocumentFont): string {
  const size = textBoxPoints(box);
  const colour = isHeading(box.role) ? look.heading : look.text;
  const bold = isBoldRole(box.role);
  const paragraphs = textParagraphs(box.text);
  const starts = numberStarts(paragraphs);
  return paragraphs
    .map((p, k) => {
      const end = runProps("endParaRPr", { size, colour, font, b: bold, hindi: DEVANAGARI.test(paragraphText(p)) });
      return `<a:p>${paragraphProps(p, k, size, starts[k])}${runsXml(p.runs, { size, colour, font, bold })}${end}</a:p>`;
    })
    .join("");
}

const frameXml = (tag: "a" | "p", f: ReturnType<typeof boxFrame>) =>
  tag === "a" ? `<a:xfrm><a:off x="${f.x}" y="${f.y}"/><a:ext cx="${f.cx}" cy="${f.cy}"/></a:xfrm>` : `<p:xfrm><a:off x="${f.x}" y="${f.y}"/><a:ext cx="${f.cx}" cy="${f.cy}"/></p:xfrm>`;

const bodyProps = (anchor: "t" | "ctr") =>
  `<a:bodyPr wrap="square" lIns="${emu(INSET_X_PT)}" tIns="${emu(INSET_Y_PT)}" rIns="${emu(INSET_X_PT)}" bIns="${emu(INSET_Y_PT)}" anchor="${anchor}" rtlCol="0"><a:normAutofit/></a:bodyPr>`;

type Placeholder = { type: "title" | "ctrTitle" | "subTitle"; idx?: number } | null;

/** A text box as a shape: a placeholder for a slide's title, a plain text box otherwise. */
function textShape(box: TextBox, id: number, ph: Placeholder, look: ThemeLook, font: DocumentFont): string {
  const name = ph ? (ph.type === "subTitle" ? `Subtitle ${id}` : `Title ${id}`) : `Text ${id}`;
  const nv = ph
    ? `<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${ph.type}"${ph.idx !== undefined ? ` idx="${ph.idx}"` : ""}/></p:nvPr>`
    : `<p:cNvSpPr txBox="1"/><p:nvPr/>`;
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/>${nv}</p:nvSpPr>` +
    `<p:spPr>${frameXml("a", boxFrame(box))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
    `<p:txBody>${bodyProps(anchorOf(box.role) === "middle" ? "ctr" : "t")}<a:lstStyle/>${paragraphsXml(box, look, font)}</p:txBody></p:sp>`
  );
}

/**
 * A table's rows' heights, in points, as the slide draws them: each row as
 * tall as its tallest cell's words, and the room left in the box shared
 * equally among the rows (a grid's rows stretch to fill it).
 */
export function tableRowHeights(box: TableBox): number[] {
  const { w, h } = boxPoints(box);
  const size = tableBoxPoints(box);
  const cols = box.cells[0]?.length ?? 1;
  const inner = w / cols - 2 * CELL_PAD_X_PT;
  const rows = box.cells.map((row) => Math.max(1, ...row.map((cell) => lineCount(cell, inner, size))) * LINE_HEIGHT * size + 2 * CELL_PAD_Y_PT);
  const spare = h - rows.reduce((a, b) => a + b, 0);
  return spare > 0 ? rows.map((r) => r + spare / rows.length) : rows;
}

/** A table as PowerPoint's own table. */
function tableShape(box: TableBox, id: number, look: ThemeLook, font: DocumentFont): string {
  const frame = boxFrame(box);
  const size = tableBoxPoints(box);
  const cols = box.cells[0]?.length ?? 1;
  const widths = Array.from({ length: cols }, (_, c) => Math.round(((c + 1) * frame.cx) / cols) - Math.round((c * frame.cx) / cols));
  const heights = tableRowHeights(box).map(emu);
  const line = (tag: string) => `<a:${tag} w="${TABLE_LINE}" cap="flat" cmpd="sng" algn="ctr">${fill(look.accent)}<a:prstDash val="solid"/></a:${tag}>`;
  const cellProps =
    `<a:tcPr marL="${emu(CELL_PAD_X_PT)}" marR="${emu(CELL_PAD_X_PT)}" marT="${emu(CELL_PAD_Y_PT)}" marB="${emu(CELL_PAD_Y_PT)}" anchor="t">` +
    `${line("lnL")}${line("lnR")}${line("lnT")}${line("lnB")}<a:noFill/></a:tcPr>`;
  const rows = box.cells
    .map((row, r) => {
      const heading = box.header && r === 0;
      const colour = heading ? look.heading : look.text;
      const cells = row
        .map((cell) => {
          const p = `<a:pPr marL="0" indent="0" algn="l"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:buNone/></a:pPr>`;
          const end = runProps("endParaRPr", { size, colour, font, b: heading });
          return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p>${p}${runsXml([{ text: cell }], { size, colour, font, bold: heading })}${end}</a:p></a:txBody>${cellProps}</a:tc>`;
        })
        .join("");
      return `<a:tr h="${heights[r]}">${cells}</a:tr>`;
    })
    .join("");
  return (
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Table ${id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `${frameXml("p", frame)}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">` +
    `<a:tbl><a:tblPr firstRow="${box.header ? 1 : 0}" bandRow="0"/><a:tblGrid>${widths.map((w) => `<a:gridCol w="${w}"/>`).join("")}</a:tblGrid>${rows}</a:tbl>` +
    `</a:graphicData></a:graphic></p:graphicFrame>`
  );
}

/** A picture on a slide: drawn whole in its place, in the middle, never stretched, as the slide draws it. */
function pictureShape(box: PictureBox, size: { w: number; h: number }, id: number, rId: string): string {
  const at = containedIn(box, size);
  return (
    `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}" descr="${esc(box.alt ?? "")}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr>${frameXml("a", boxFrame(at))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
  );
}

/** A chart as PowerPoint holds one on a slide: a frame at the box's place showing the chart part, named by its title for a screen reader. */
function chartShape(box: ChartBox, id: number, rId: string): string {
  const name = box.chart?.title ?? box.chart?.series[0]?.name ?? "Chart";
  const f = boxFrame(box);
  return (
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="Chart ${id}" descr="${esc(name)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `<p:xfrm><a:off x="${f.x}" y="${f.y}"/><a:ext cx="${f.cx}" cy="${f.cy}"/></p:xfrm>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${rId}"/></a:graphicData></a:graphic></p:graphicFrame>`
  );
}

/** Which of the master's layouts a slide uses: Title Slide for a title slide, Title Only when it has a title, Blank otherwise. */
export function slideLayoutOf(slide: Slide): 1 | 2 | 3 {
  if (slide.layout === "title") return 1;
  return slide.boxes.some((b) => b.kind === "text" && b.role === "title" && !isTextEmpty(b.text)) ? 2 : 3;
}

const GROUP = `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>`;

/**
 * One slide's part: its boxes in order, the last on top, empty places left
 * out, and the pictures it shows, each as a relationship to the file's part
 * in ppt/media (`media` names that part for a file id with the picture's own
 * size, read from its bytes, or gives null for a picture the person may not
 * see). The size comes from the bytes rather than the box, so a picture is
 * drawn whole as the PDF and the screen draw it (object-fit: contain) even
 * for a box that never recorded it. Each chart it shows is a relationship to
 * its chart part (`charts` names it, or gives null for a place still empty).
 */
export function slideXml(
  slide: Slide,
  look: ThemeLook,
  font: DocumentFont,
  media: (fileId: string) => { target: string; w: number; h: number } | null = () => null,
  charts: (box: ChartBox) => string | null = () => null,
): { xml: string; rels: { id: string; type: "image" | "chart"; target: string }[] } {
  const layout = slideLayoutOf(slide);
  const shapes: string[] = [];
  const rels: { id: string; type: "image" | "chart"; target: string }[] = [];
  let id = 2;
  let title = false;
  let subtitle = false;
  for (const box of slide.boxes) {
    if (box.kind === "text") {
      if (isTextEmpty(box.text)) continue;
      let ph: Placeholder = null;
      if (box.role === "title" && !title && layout !== 3) {
        ph = { type: layout === 1 ? "ctrTitle" : "title" };
        title = true;
      } else if (box.role === "subtitle" && !subtitle && layout === 1) {
        ph = { type: "subTitle", idx: 1 };
        subtitle = true;
      }
      shapes.push(textShape(box, id++, ph, look, font));
    } else if (box.kind === "table") {
      shapes.push(tableShape(box, id++, look, font));
    } else if (box.kind === "picture" && box.file) {
      const picture = media(box.file);
      if (!picture) continue;
      // rId1 is the slide's layout and rId2 its notes page.
      const rId = `rIdPic${rels.filter((r) => r.type === "image").length + 1}`;
      rels.push({ id: rId, type: "image", target: picture.target });
      shapes.push(pictureShape(box, picture, id++, rId));
    } else if (box.kind === "chart") {
      const target = charts(box);
      if (!target) continue;
      const rId = `rIdChart${rels.filter((r) => r.type === "chart").length + 1}`;
      rels.push({ id: rId, type: "chart", target });
      shapes.push(chartShape(box, id++, rId));
    }
    // An empty place is left out.
  }
  return {
    xml:
      `${XML_HEAD}<p:sld ${NS}${slide.hidden ? ` show="0"` : ""}><p:cSld><p:spTree>${GROUP}${shapes.join("")}</p:spTree></p:cSld>` +
      `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
    rels,
  };
}

/** Where a notes page puts the picture of its slide and the notes, as PowerPoint's own notes page. */
const NOTES_IMAGE = `<a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm>`;
const NOTES_BODY = `<a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm>`;

/** A slide's speaker notes as its notes page, a line a paragraph. */
export function notesXml(notes: string, font: DocumentFont): string {
  const latin = esc(DOCUMENT_FONTS[font].looksLike);
  const paragraphs = notes
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      const props = `<a:rPr lang="${DEVANAGARI.test(line) ? "hi-IN" : "en-IN"}" dirty="0"><a:latin typeface="${latin}"/><a:cs typeface="${PPTX_DEVANAGARI}"/></a:rPr>`;
      return line ? `<a:p><a:r>${props}<a:t>${esc(line)}</a:t></a:r></a:p>` : `<a:p><a:endParaRPr lang="en-IN" dirty="0"/></a:p>`;
    })
    .join("");
  return (
    `${XML_HEAD}<p:notes ${NS}><p:cSld><p:spTree>${GROUP}` +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr>${NOTES_IMAGE}</p:spPr></p:sp>` +
    `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr>${NOTES_BODY}</p:spPr>` +
    `<p:txBody><a:bodyPr/><a:lstStyle/>${paragraphs}</p:txBody></p:sp>` +
    `</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`
  );
}

function relationships(rels: { id: string; type: string; target: string }[]): string {
  return `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels
    .map((r) => `<Relationship Id="${r.id}" Type="${REL}/${r.type}" Target="${r.target}"/>`)
    .join("")}</Relationships>`;
}

/** The deck's theme: its colours (the text, the background, the headings and the accent, then the charts' palette) and fonts. */
export function themeXml(look: ThemeLook, font: DocumentFont, name: string): string {
  const latin = esc(DOCUMENT_FONTS[font].looksLike);
  const colour = (tag: string, c: string) => `<a:${tag}><a:srgbClr val="${hex(c)}"/></a:${tag}>`;
  const accents = [look.accent, ...CHART_COLOURS.slice(0, 5)].map((c, i) => colour(`accent${i + 1}`, c)).join("");
  const fonts = (tag: string) => `<a:${tag}><a:latin typeface="${latin}"/><a:ea typeface=""/><a:cs typeface=""/><a:font script="Deva" typeface="${PPTX_DEVANAGARI}"/></a:${tag}>`;
  const solid = `<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`;
  const lineStyle = (w: number) => `<a:ln w="${w}" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/><a:miter lim="800000"/></a:ln>`;
  return (
    `${XML_HEAD}<a:theme xmlns:a="${NS_A}" name="${esc(name)}"><a:themeElements>` +
    `<a:clrScheme name="${esc(name)}">${colour("dk1", look.text)}${colour("lt1", look.background)}${colour("dk2", look.heading)}${colour("lt2", look.background)}${accents}` +
    `${colour("hlink", "#0563C1")}${colour("folHlink", "#954F72")}</a:clrScheme>` +
    `<a:fontScheme name="${esc(name)}">${fonts("majorFont")}${fonts("minorFont")}</a:fontScheme>` +
    `<a:fmtScheme name="${esc(name)}"><a:fillStyleLst>${solid}${solid}${solid}</a:fillStyleLst>` +
    `<a:lnStyleLst>${lineStyle(6350)}${lineStyle(12700)}${lineStyle(19050)}</a:lnStyleLst>` +
    `<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>` +
    `<a:bgFillStyleLst>${solid}${solid}${solid}</a:bgFillStyleLst></a:fmtScheme>` +
    `</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`
  );
}

const CLR_MAP = `bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"`;

/** A level's default look in the master's text styles. */
const level = (n: number, size: number, colour: string, font: "+mj" | "+mn", extra = "") =>
  `<a:lvl${n}pPr marL="0" indent="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcBef><a:spcPts val="0"/></a:spcBef>${extra}` +
  `<a:defRPr sz="${size}" kern="1200"><a:solidFill><a:schemeClr val="${colour}"/></a:solidFill><a:latin typeface="${font}-lt"/><a:ea typeface="${font}-ea"/><a:cs typeface="${font}-cs"/></a:defRPr></a:lvl${n}pPr>`;

/** A placeholder in the master or a layout, at a layout's place. */
function placeholder(id: number, name: string, type: string, idx: number | null, place: { x: number; y: number; w: number; h: number }, anchor: "t" | "ctr"): string {
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx !== null ? ` idx="${idx}"` : ""}/></p:nvPr></p:nvSpPr>` +
    `<p:spPr>${frameXml("a", boxFrame(place))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `<p:txBody><a:bodyPr vert="horz" lIns="${emu(INSET_X_PT)}" tIns="${emu(INSET_Y_PT)}" rIns="${emu(INSET_X_PT)}" bIns="${emu(INSET_Y_PT)}" rtlCol="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>` +
    `<a:p><a:endParaRPr lang="en-IN"/></a:p></p:txBody></p:sp>`
  );
}

const TITLE_PLACE = LAYOUTS["title-points"].slots[0]!;
const BODY_PLACE = LAYOUTS["title-points"].slots[1]!;
const COVER_TITLE = LAYOUTS.title.slots[0]!;
const COVER_SUBTITLE = LAYOUTS.title.slots[1]!;

/** The slide master: the theme's background, a title and a body placeholder at the "Title and points" places, and the text styles. */
export function masterXml(look: ThemeLook): string {
  const bullet = `<a:buFont typeface="Arial"/><a:buChar char="•"/>`;
  return (
    `${XML_HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr>${fill(look.background)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GROUP}` +
    placeholder(2, "Title Placeholder 1", "title", null, TITLE_PLACE, "ctr") +
    placeholder(3, "Text Placeholder 2", "body", 1, BODY_PLACE, "t") +
    `</p:spTree></p:cSld><p:clrMap ${CLR_MAP}/>` +
    `<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/><p:sldLayoutId id="2147483651" r:id="rId3"/></p:sldLayoutIdLst>` +
    `<p:txStyles><p:titleStyle>${level(1, 3600, "tx2", "+mj")}</p:titleStyle>` +
    `<p:bodyStyle>${level(1, 2400, "tx1", "+mn", bullet).replace('marL="0" indent="0"', `marL="${emu(INDENT * 24)}" indent="-${emu(INDENT * 24)}"`)}` +
    `${level(2, 2000, "tx1", "+mn", bullet).replace('marL="0" indent="0"', `marL="${emu(2 * INDENT * 20)}" indent="-${emu(INDENT * 20)}"`)}</p:bodyStyle>` +
    `<p:otherStyle>${level(1, 1800, "tx1", "+mn")}</p:otherStyle></p:txStyles></p:sldMaster>`
  );
}

/** The school's marks on a layout, as a picture and a line of words: what the school's own theme draws under the slide's boxes. */
export type LayoutMarks = { logo: { place: { x: number; y: number; w: number; h: number }; rId: string; name: string } | null; name: { place: { x: number; y: number; w: number; h: number }; text: string } | null };

/** The marks a layout carries: Title Slide's are a title slide's (the logo above the title, the name near the foot), the others' the logo in the corner. */
export function layoutMarks(n: 1 | 2 | 3, brand: SchoolBrand | null, logoSize: { w: number; h: number } | null): LayoutMarks {
  if (!brand) return { logo: null, name: null };
  const places = brandPlaces(n === 1 ? "title" : "blank", brand);
  return {
    logo: places.logo && logoSize ? { place: containedIn(places.logo, logoSize, places.logo.corner), rId: "rId2", name: brand.name.trim() || "School logo" } : null,
    name: places.name ? { place: places.name, text: brand.name.trim() } : null,
  };
}

function marksXml(marks: LayoutMarks, look: ThemeLook, font: DocumentFont): string {
  let out = "";
  if (marks.logo) {
    out +=
      `<p:pic><p:nvPicPr><p:cNvPr id="10" name="School logo" descr="${esc(marks.logo.name)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr userDrawn="1"/></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="${marks.logo.rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${frameXml("a", boxFrame(marks.logo.place))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  }
  if (marks.name) {
    const props = runProps("rPr", { size: BRAND_NAME_SIZE, colour: look.heading, font, hindi: DEVANAGARI.test(marks.name.text) });
    out +=
      `<p:sp><p:nvSpPr><p:cNvPr id="11" name="School name"/><p:cNvSpPr txBox="1"/><p:nvPr userDrawn="1"/></p:nvSpPr>` +
      `<p:spPr>${frameXml("a", boxFrame(marks.name.place))}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>` +
      `<p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>` +
      `<a:p><a:pPr algn="ctr"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:buNone/></a:pPr><a:r>${props}<a:t>${esc(marks.name.text)}</a:t></a:r></a:p></p:txBody></p:sp>`;
  }
  return out;
}

/** The master's three layouts: Title Slide, Title Only and Blank, each with the school's marks in the school's own theme. */
export function layoutXml(n: 1 | 2 | 3, marks: LayoutMarks = { logo: null, name: null }, look: ThemeLook = themeLook("white"), font: DocumentFont = PLAIN_THEME_FONT): string {
  const kinds = {
    1: { type: "title", name: "Title Slide", shapes: placeholder(2, "Title 1", "ctrTitle", null, COVER_TITLE, "ctr") + placeholder(3, "Subtitle 2", "subTitle", 1, COVER_SUBTITLE, "t") },
    2: { type: "titleOnly", name: "Title Only", shapes: placeholder(2, "Title 1", "title", null, TITLE_PLACE, "ctr") },
    3: { type: "blank", name: "Blank", shapes: "" },
  } as const;
  const k = kinds[n];
  return `${XML_HEAD}<p:sldLayout ${NS} type="${k.type}" preserve="1"><p:cSld name="${k.name}"><p:spTree>${GROUP}${marksXml(marks, look, font)}${k.shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}

/** The notes master: a picture of the slide above, the notes below, as PowerPoint's own notes page. */
function notesMasterXml(): string {
  return (
    `${XML_HEAD}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GROUP}` +
    `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr>` +
    `<p:spPr>${NOTES_IMAGE}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>` +
    `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr>` +
    `<p:spPr>${NOTES_BODY}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
    `<p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/><a:lstStyle/><a:p><a:endParaRPr lang="en-IN"/></a:p></p:txBody></p:sp>` +
    `</p:spTree></p:cSld><p:clrMap ${CLR_MAP}/><p:notesStyle>${level(1, 1200, "tx1", "+mn")}</p:notesStyle></p:notesMaster>`
  );
}

/** The whole deck as the bytes of a .pptx file. */
export async function deckPowerPoint(deck: Deck, o: DeckFileLook & { title: string; now?: Date }): Promise<Uint8Array> {
  const look = themeLook(deck.theme, o.headingColour);
  const font = deckFont(deck.theme, o.font);
  const brand = deck.theme === "school" ? (o.brand ?? null) : null;
  const logo = brand?.logo ? pictureFromAddress(brand.logo) : null;
  const files: Zippable = {};
  const put = (name: string, xml: string) => {
    files[name] = strToU8(xml);
  };
  const overrides: string[] = [];
  const override = (part: string, type: string) => overrides.push(`<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}"/>`);

  // Each picture the deck shows, once, as its own part in ppt/media.
  const media = new Map<string, { target: string; w: number; h: number }>();
  const mediaOf = (fileId: string) => {
    const known = media.get(fileId);
    if (known) return known;
    const picture = o.pictures?.get(fileId);
    const size = picture ? pictureSize(picture.bytes) : null;
    if (!picture || !size) return null;
    const name = `picture${media.size + 1}.${picture.type === "image/png" ? "png" : "jpeg"}`;
    files[`ppt/media/${name}`] = picture.bytes;
    const part = { target: `../media/${name}`, ...size };
    media.set(fileId, part);
    return part;
  };

  // Each chart the deck shows, as its own part with its own workbook, numbered in the deck's order.
  const chartTargets = new Map<ChartBox, string>();
  for (const slide of deck.slides) {
    for (const box of slide.boxes) {
      if (box.kind !== "chart" || !box.chart) continue;
      const n = chartTargets.size + 1;
      const part = await chartParts(box.chart, look);
      put(`ppt/charts/chart${n}.xml`, part.xml);
      override(`ppt/charts/chart${n}.xml`, "drawingml.chart+xml");
      files[`ppt/embeddings/Microsoft_Excel_Worksheet${n}.xlsx`] = part.workbook;
      put(`ppt/charts/_rels/chart${n}.xml.rels`, relationships([{ id: "rId1", type: "package", target: `../embeddings/Microsoft_Excel_Worksheet${n}.xlsx` }]));
      chartTargets.set(box, `../charts/chart${n}.xml`);
    }
  }

  const slideRels: { id: string; type: string; target: string }[] = [];
  const slideIds: string[] = [];
  let notesCount = 0;
  deck.slides.forEach((slide, i) => {
    const n = i + 1;
    const part = slideXml(slide, look, font, mediaOf, (box) => chartTargets.get(box) ?? null);
    put(`ppt/slides/slide${n}.xml`, part.xml);
    override(`ppt/slides/slide${n}.xml`, "presentationml.slide+xml");
    const rels = [
      { id: "rId1", type: "slideLayout", target: `../slideLayouts/slideLayout${slideLayoutOf(slide)}.xml` },
      ...part.rels,
    ];
    if (slide.notes) {
      notesCount += 1;
      rels.push({ id: "rId2", type: "notesSlide", target: `../notesSlides/notesSlide${n}.xml` });
      put(`ppt/notesSlides/notesSlide${n}.xml`, notesXml(slide.notes, font));
      put(
        `ppt/notesSlides/_rels/notesSlide${n}.xml.rels`,
        relationships([
          { id: "rId1", type: "notesMaster", target: "../notesMasters/notesMaster1.xml" },
          { id: "rId2", type: "slide", target: `../slides/slide${n}.xml` },
        ]),
      );
      override(`ppt/notesSlides/notesSlide${n}.xml`, "presentationml.notesSlide+xml");
    }
    put(`ppt/slides/_rels/slide${n}.xml.rels`, relationships(rels));
    slideRels.push({ id: `rId${n + 1}`, type: "slide", target: `slides/slide${n}.xml` });
    slideIds.push(`<p:sldId id="${255 + n}" r:id="rId${n + 1}"/>`);
  });

  const count = deck.slides.length;
  const rest = (k: number) => `rId${count + 1 + k}`;
  put(
    "ppt/_rels/presentation.xml.rels",
    relationships([
      { id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" },
      ...slideRels,
      { id: rest(1), type: "notesMaster", target: "notesMasters/notesMaster1.xml" },
      { id: rest(2), type: "theme", target: "theme/theme1.xml" },
      { id: rest(3), type: "presProps", target: "presProps.xml" },
      { id: rest(4), type: "viewProps", target: "viewProps.xml" },
      { id: rest(5), type: "tableStyles", target: "tableStyles.xml" },
    ]),
  );
  put(
    "ppt/presentation.xml",
    `${XML_HEAD}<p:presentation ${NS} saveSubsetFonts="1">` +
      `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
      `<p:notesMasterIdLst><p:notesMasterId r:id="${rest(1)}"/></p:notesMasterIdLst>` +
      `<p:sldIdLst>${slideIds.join("")}</p:sldIdLst><p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/><p:notesSz cx="${NOTES_W}" cy="${NOTES_H}"/>` +
      `<p:defaultTextStyle>${level(1, 1800, "tx1", "+mn")}</p:defaultTextStyle></p:presentation>`,
  );
  override("ppt/presentation.xml", "presentationml.presentation.main+xml");

  put("ppt/slideMasters/slideMaster1.xml", masterXml(look));
  put(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    relationships([
      { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
      { id: "rId2", type: "slideLayout", target: "../slideLayouts/slideLayout2.xml" },
      { id: "rId3", type: "slideLayout", target: "../slideLayouts/slideLayout3.xml" },
      { id: "rId4", type: "theme", target: "../theme/theme1.xml" },
    ]),
  );
  override("ppt/slideMasters/slideMaster1.xml", "presentationml.slideMaster+xml");
  if (logo) files[`ppt/media/logo.${logo.ext}`] = logo.bytes;
  for (const n of [1, 2, 3] as const) {
    const marks = layoutMarks(n, brand, logo ? pictureSize(logo.bytes) : null);
    put(`ppt/slideLayouts/slideLayout${n}.xml`, layoutXml(n, marks, look, font));
    put(
      `ppt/slideLayouts/_rels/slideLayout${n}.xml.rels`,
      relationships([
        { id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" },
        ...(marks.logo && logo ? [{ id: marks.logo.rId, type: "image", target: `../media/logo.${logo.ext}` }] : []),
      ]),
    );
    override(`ppt/slideLayouts/slideLayout${n}.xml`, "presentationml.slideLayout+xml");
  }
  put("ppt/notesMasters/notesMaster1.xml", notesMasterXml());
  put("ppt/notesMasters/_rels/notesMaster1.xml.rels", relationships([{ id: "rId1", type: "theme", target: "../theme/theme2.xml" }]));
  override("ppt/notesMasters/notesMaster1.xml", "presentationml.notesMaster+xml");
  put("ppt/theme/theme1.xml", themeXml(look, font, "Rahat"));
  put("ppt/theme/theme2.xml", themeXml(themeLook("white"), font, "Rahat notes"));
  override("ppt/theme/theme1.xml", "theme+xml");
  override("ppt/theme/theme2.xml", "theme+xml");
  put("ppt/presProps.xml", `${XML_HEAD}<p:presentationPr ${NS}/>`);
  put("ppt/viewProps.xml", `${XML_HEAD}<p:viewPr ${NS}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`);
  // No table styles: each table carries its own lines, so PowerPoint draws it as Rahat did.
  put("ppt/tableStyles.xml", `${XML_HEAD}<a:tblStyleLst xmlns:a="${NS_A}" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`);
  override("ppt/presProps.xml", "presentationml.presProps+xml");
  override("ppt/viewProps.xml", "presentationml.viewProps+xml");
  override("ppt/tableStyles.xml", "presentationml.tableStyles+xml");

  const when = (o.now ?? new Date()).toISOString().replace(/\.\d{3}Z$/, "Z");
  put(
    "docProps/core.xml",
    `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:title>${esc(o.title)}</dc:title><dc:creator>Rahat</dc:creator><cp:lastModifiedBy>Rahat</cp:lastModifiedBy>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${when}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${when}</dcterms:modified></cp:coreProperties>`,
  );
  put(
    "docProps/app.xml",
    `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
      `<Application>Rahat</Application><PresentationFormat>Widescreen</PresentationFormat><Slides>${count}</Slides><Notes>${notesCount}</Notes>` +
      `<HiddenSlides>${deck.slides.filter((s) => s.hidden).length}</HiddenSlides></Properties>`,
  );
  put(
    "_rels/.rels",
    `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
      `<Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  override("docProps/app.xml", "extended-properties+xml");
  overrides.push(`<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`);

  const types =
    `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    `<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>` +
    `${chartTargets.size ? `<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>` : ""}${overrides.join("")}</Types>`;
  // [Content_Types].xml first, as Office writes it.
  return zipSync({ "[Content_Types].xml": strToU8(types), ...files }, { level: 6 });
}
