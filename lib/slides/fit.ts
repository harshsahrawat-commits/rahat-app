/**
 * Text that shrinks to fit its box (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 1), as PowerPoint's and Google
 * Slides' "shrink text on overflow" does: a box's words are drawn at its
 * size, and smaller, a point at a time down to MIN_FIT_SIZE, until every line
 * fits inside the box. Below that the words run over the box, as they do in
 * PowerPoint.
 *
 * Rahat works the size out by rule from the words, not by measuring a screen,
 * so the slide editor, a show, the PDF and the PowerPoint download all draw a
 * box's words at the same size and break them in the same places. The rule
 * is careful rather than exact: each character is counted at the widest it is
 * in any of the four fonts a deck may use (Carlito, Arimo, Tinos and Caladea,
 * Rahat's twins of Calibri, Arial, Times New Roman and Cambria: decision 12),
 * bold or not, so the words always fit on screen, at worst a point smaller
 * than they would need to be.
 *
 * Sizes are in points on a 16:9 slide 960 points wide and 540 high, which is
 * PowerPoint's own widescreen slide (13.333 by 7.5 inches), so a size here is
 * the size PowerPoint shows. Pure.
 */

import { paragraphText, type TextParagraph } from "./text";

/** A slide's size in points: PowerPoint's widescreen slide. */
export const SLIDE_W_PT = 960;
export const SLIDE_H_PT = 540;

/** The space between a box's edge and its words, as PowerPoint's own text boxes keep: 0.1 inch at the sides, 0.05 at the top and bottom. */
export const INSET_X_PT = 7.2;
export const INSET_Y_PT = 3.6;
/** A line's height, as a share of the text's size. */
export const LINE_HEIGHT = 1.2;
/** The space above a paragraph after the first, as a share of its size, in a box of points or paragraphs (none in a title). */
export const PARAGRAPH_GAP = 0.3;
/** How far a point is set in from the box's edge, a level at a time, as a share of the size: room for the bullet and a gap. */
export const INDENT = 1.2;
/** Words never shrink below this size to fit; past it they run over the box. */
export const MIN_FIT_SIZE = 10;

/**
 * Each printable ASCII character's width, space (32) to tilde (126), in
 * thousandths of the text's size: the widest it is in Carlito, Arimo, Tinos
 * and Caladea, regular, bold and italic, read from Rahat's own font files in
 * fonts/documents/ with fontTools on 12 November 2026.
 */
const ASCII_WIDTHS = [
  278, 389, 555, 619, 556, 1000, 833, 278, 408, 408, 500, 675, 278, 333, 278, 505, 556, 556, 556, 556, 558, 556, 556, 556, 556, 556, 333, 333, 675, 675,
  675, 611, 1015, 722, 722, 722, 722, 667, 667, 778, 778, 389, 556, 778, 667, 944, 722, 778, 667, 778, 722, 667, 667, 722, 722, 1000, 722, 722, 667, 389,
  505, 389, 592, 556, 333, 564, 611, 556, 611, 556, 335, 611, 611, 308, 333, 589, 311, 891, 611, 611, 611, 611, 454, 556, 365, 611, 556, 779, 556, 556, 500,
  480, 475, 480, 712,
];
/** A few characters teachers type often, measured the same way. */
const OTHER_WIDTHS: Record<string, number> = { "₹": 556, "–": 556, "—": 1001, "‘": 333, "’": 333, "“": 556, "”": 556, "•": 498, "…": 1000 };

/** A character's width in thousandths of the size, counted on the careful side. */
export function charWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 32 && code <= 126) return ASCII_WIDTHS[code - 32]!;
  const known = OTHER_WIDTHS[ch];
  if (known !== undefined) return known;
  // Accents that sit on the letter before them take no room of their own.
  if (code >= 0x300 && code <= 0x36f) return 0;
  // Hindi: Noto Sans Devanagari's letters are at most about 0.68 of the size wide, and many vowel signs take none.
  if (code >= 0x900 && code <= 0x97f) return 600;
  // Accented Latin letters.
  if (code >= 0xa0 && code <= 0x24f) return 722;
  return 1000;
}

/** How wide a run of characters is, in points, at a size. */
export function textWidth(text: string, size: number): number {
  let units = 0;
  for (const ch of text) units += charWidth(ch);
  return (units * size) / 1000;
}

/**
 * How many lines a paragraph's words take in a width, at a size: broken at
 * spaces, a word longer than the line broken before the letter that would
 * cross the edge (never through a letter), and a line break kept. An empty
 * paragraph takes one line. A letter wider than the whole line can't be laid
 * out at all: that is endless lines, so the words shrink until it fits.
 */
export function lineCount(text: string, width: number, size: number): number {
  if (width <= 0) return Number.POSITIVE_INFINITY;
  let lines = 0;
  for (const part of text.split("\n")) {
    lines += 1;
    let used = 0;
    const space = textWidth(" ", size);
    for (const word of part.split(" ")) {
      let w = textWidth(word, size);
      const needed = used === 0 ? w : used + space + w;
      if (needed <= width) {
        used = needed;
        continue;
      }
      if (used > 0) {
        lines += 1;
        used = 0;
      }
      // A word wider than a whole line breaks before the letter that would cross the edge.
      if (w > width) {
        w = 0;
        for (const ch of word) {
          const c = charWidth(ch) * (size / 1000);
          if (c > width) return Number.POSITIVE_INFINITY;
          if (w > 0 && w + c > width) {
            lines += 1;
            w = 0;
          }
          w += c;
        }
      }
      used = w;
    }
  }
  return lines;
}

/** How tall a box's words are, in points, at a size, laid in a width: lines and the gaps between paragraphs. */
export function textHeight(paragraphs: TextParagraph[], width: number, size: number, gaps: boolean): number {
  let height = 0;
  paragraphs.forEach((p, k) => {
    const inset = p.level * INDENT * size;
    height += lineCount(paragraphText(p), width - inset, size) * LINE_HEIGHT * size;
    if (gaps && k > 0) height += PARAGRAPH_GAP * size;
  });
  return height;
}

/**
 * The size a box's words are drawn at: its own size if they fit inside the
 * box (its width and height in points, less the insets), else the largest
 * smaller whole size that fits, down to MIN_FIT_SIZE (or the box's own size,
 * if that is smaller still).
 */
export function fitSize(paragraphs: TextParagraph[], box: { w: number; h: number }, size: number, o: { gaps?: boolean } = {}): number {
  const width = box.w - 2 * INSET_X_PT;
  const height = box.h - 2 * INSET_Y_PT;
  const gaps = o.gaps ?? true;
  const floor = Math.min(MIN_FIT_SIZE, size);
  for (let s = size; s > floor; s -= 1) {
    if (textHeight(paragraphs, width, s, gaps) <= height) return s;
  }
  return floor;
}

/** The space between a table cell's lines and its words, as PowerPoint's own table cells keep: 0.1 inch at the sides, 0.05 at the top and bottom. */
export const CELL_PAD_X_PT = 7.2;
export const CELL_PAD_Y_PT = 3.6;

/**
 * How tall a table's words are, in points, at a size, laid in a width: each
 * row as tall as its tallest cell, the columns sharing the width equally, as
 * a new PowerPoint table's do. A table's lines are drawn on the cells' edges
 * and take no room, as in PowerPoint.
 */
export function tableHeight(cells: string[][], width: number, size: number): number {
  const cols = cells[0]?.length ?? 1;
  const inner = width / cols - 2 * CELL_PAD_X_PT;
  let height = 0;
  for (const row of cells) {
    let lines = 1;
    for (const cell of row) lines = Math.max(lines, lineCount(cell, inner, size));
    height += lines * LINE_HEIGHT * size + 2 * CELL_PAD_Y_PT;
  }
  return height;
}

/**
 * The size a table's words are drawn at, by the same rule as a text box's:
 * its own size if every row fits inside the box (its width and height in
 * points), else the largest smaller whole size that fits, down to
 * MIN_FIT_SIZE (or the table's own size, if that is smaller still). Rows the
 * words do not fill share the room left over equally.
 */
export function fitTableSize(cells: string[][], box: { w: number; h: number }, size: number): number {
  const floor = Math.min(MIN_FIT_SIZE, size);
  for (let s = size; s > floor; s -= 1) {
    if (tableHeight(cells, box.w, s) <= box.h) return s;
  }
  return floor;
}
