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
 * bold or not, and a Hindi letter at its widest in Noto Sans Devanagari
 * with the wider shapes that font draws for some letter groups, so the words
 * always fit on screen, at worst a point smaller than they would need to be.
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
/**
 * Accented Latin letters and symbols, U+00A0 (a space that does not break) to
 * U+024F (½, ©, é, Æ, ā and the rest), measured the same way on 14 November
 * 2026 (issue #808): some are much wider than any plain letter.
 */
const LATIN_WIDTHS = [
  278, 389, 556, 619, 587, 657, 498, 556, 415, 851, 441, 556, 675, 340, 851, 552, 400, 592, 437, 437, 333, 605, 598, 333, 333, 437, 436, 556, 949, 934,
  972, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 389, 389, 389, 389, 722, 722, 778, 778, 778, 778, 778, 675, 778, 722, 722, 722,
  722, 722, 667, 677, 564, 564, 564, 564, 564, 564, 889, 556, 556, 556, 556, 556, 308, 308, 308, 311, 611, 611, 611, 611, 611, 611, 611, 592, 611, 611,
  611, 611, 611, 556, 611, 556, 722, 564, 722, 564, 722, 564, 722, 556, 722, 556, 722, 556, 722, 556, 722, 749, 722, 611, 667, 556, 667, 556, 667, 556,
  667, 556, 667, 556, 778, 611, 778, 611, 778, 611, 778, 611, 778, 611, 778, 611, 389, 308, 389, 308, 389, 308, 389, 314, 389, 308, 823, 617, 556, 333,
  778, 589, 598, 667, 311, 667, 311, 667, 521, 667, 479, 667, 342, 722, 611, 722, 611, 722, 611, 729, 784, 611, 778, 611, 778, 611, 778, 611, 1000, 944,
  722, 454, 722, 454, 722, 454, 667, 556, 667, 556, 667, 556, 667, 556, 667, 347, 667, 531, 667, 365, 722, 611, 722, 611, 722, 611, 722, 611, 722, 611,
  722, 611, 1000, 779, 722, 556, 722, 667, 500, 667, 500, 667, 500, 333, 611, 836, 719, 611, 719, 611, 722, 722, 556, 722, 837, 719, 611, 610, 667, 778,
  643, 667, 597, 778, 722, 934, 307, 389, 778, 556, 313, 556, 992, 722, 611, 778, 857, 711, 1056, 771, 782, 611, 667, 667, 556, 654, 513, 366, 667, 347,
  667, 854, 724, 802, 722, 791, 556, 667, 500, 611, 611, 545, 545, 556, 556, 497, 579, 617, 280, 498, 587, 389, 1389, 1222, 1111, 1167, 1000, 611, 1278, 1055,
  889, 722, 556, 389, 278, 778, 611, 722, 611, 722, 611, 722, 611, 722, 611, 722, 611, 556, 722, 556, 722, 556, 1000, 889, 778, 611, 778, 611, 778, 556,
  778, 611, 778, 611, 611, 545, 333, 1389, 1222, 1111, 778, 611, 1035, 690, 722, 611, 722, 564, 1000, 889, 778, 611, 722, 556, 722, 556, 667, 556, 667, 556,
  389, 278, 389, 278, 778, 611, 778, 611, 722, 444, 722, 444, 722, 611, 722, 611, 667, 556, 667, 365, 618, 520, 778, 611, 743, 837, 676, 631, 667, 500,
  722, 556, 667, 556, 778, 611, 778, 611, 778, 611, 778, 611, 722, 556, 499, 833, 509, 333, 954, 954, 722, 722, 556, 667, 667, 556, 500, 645, 484, 722,
  722, 725, 667, 556, 556, 333, 825, 611, 722, 444, 722, 556,
];
/**
 * Hindi, U+0900 to U+097F: the widest each is in Noto Sans Devanagari,
 * regular and bold (Rahat's Hindi font in every theme, fonts/documents/),
 * measured the same way on 14 November 2026 (issue #808). A vowel sign drawn
 * above or below its letter takes no room (0); the widest letters are more
 * than the size itself (आ 1146).
 */
const DEVANAGARI_WIDTHS = [
  0, 0, 0, 217, 852, 852, 1146, 521, 521, 585, 828, 929, 759, 607, 607, 607, 607, 1146, 1146, 1146, 1146, 830, 876, 617, 648, 682, 693, 758, 786, 812,
  835, 538, 611, 570, 603, 804, 620, 711, 562, 689, 615, 615, 615, 831, 619, 781, 652, 635, 441, 441, 738, 810, 810, 604, 759, 629, 738, 566, 0, 294,
  0, 529, 294, 294, 294, 0, 0, 0, 0, 0, 0, 0, 0, 294, 294, 294, 294, 0, 311, 294, 1025, 0, 0, 0, 0, 0, 0, 0, 830, 876,
  617, 786, 570, 603, 831, 635, 929, 759, 0, 0, 403, 644, 560, 560, 560, 560, 560, 560, 560, 560, 560, 560, 447, 333, 852, 852, 1146, 1146, 852, 852,
  604, 786, 635, 618, 786, 503, 571, 619,
];
/**
 * A few characters teachers type often, measured the same way, and the
 * joiners a Hindi keyboard puts between letters, which take no room; the
 * dotted circle stands where a vowel sign has no letter to sit on.
 */
const OTHER_WIDTHS: Record<string, number> = {
  "₹": 556,
  "–": 556,
  "—": 1001,
  "‘": 333,
  "’": 333,
  "“": 556,
  "”": 556,
  "•": 498,
  "…": 1000,
  "\u200b": 0,
  "\u200c": 0,
  "\u200d": 0,
  "\u25cc": 594,
};

/** A character's width in thousandths of the size, counted on the careful side. */
export function charWidth(ch: string): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 32 && code <= 126) return ASCII_WIDTHS[code - 32]!;
  const known = OTHER_WIDTHS[ch];
  if (known !== undefined) return known;
  // Accents that sit on the letter before them take no room of their own.
  if (code >= 0x300 && code <= 0x36f) return 0;
  if (code >= 0x900 && code <= 0x97f) return DEVANAGARI_WIDTHS[code - 0x900]!;
  if (code >= 0xa0 && code <= 0x24f) return LATIN_WIDTHS[code - 0xa0]!;
  return 1000;
}

/**
 * The part a Hindi character plays in a letter group: a consonant (C), a
 * vowel letter (V), the nukta (N), the virama (H), a vowel sign (M), ँ ं or ः
 * (T), a Vedic accent (A), a joiner (J), or a stand-in that a sign may sit on,
 * the space that does not break and the dotted circle (P). Anything else ends
 * the group (X).
 */
type Part = "C" | "V" | "N" | "H" | "M" | "T" | "A" | "J" | "P" | "X";

function partOf(code: number): Part {
  if ((code >= 0x915 && code <= 0x939) || (code >= 0x958 && code <= 0x95f) || (code >= 0x978 && code <= 0x97f)) return "C";
  if ((code >= 0x904 && code <= 0x914) || code === 0x960 || code === 0x961 || (code >= 0x972 && code <= 0x977)) return "V";
  if (code === 0x93c) return "N";
  if (code === 0x94d) return "H";
  if (code === 0x93a || code === 0x93b || (code >= 0x93e && code <= 0x94f) || (code >= 0x955 && code <= 0x957) || code === 0x962 || code === 0x963) return "M";
  if (code >= 0x900 && code <= 0x903) return "T";
  if (code >= 0x951 && code <= 0x954) return "A";
  if (code === 0x200c || code === 0x200d) return "J";
  if (code === 0xa0 || code === 0x25cc) return "P";
  return "X";
}

/**
 * Where a letter group stands after each character: nothing to sit on yet,
 * a consonant (or a stand-in), a consonant with its nukta (क़), a consonant
 * and the virama, a vowel letter, a vowel sign, ँ ं or ः, or an accent.
 */
type Stage = "none" | "cons" | "nukta" | "half" | "vowel" | "sign" | "tail" | "accent";

/** The consonants that carry their nukta already: ऩ ऱ ऴ and क़ to य़. */
const WITH_NUKTA = (code: number) => code === 0x929 || code === 0x931 || code === 0x934 || (code >= 0x958 && code <= 0x95f);

/**
 * The signs that may follow each stage. Any other, as the font shapes it
 * (HarfBuzz, the shaper browsers use), has no letter to sit on and is drawn
 * on a dotted circle of its own: a vowel sign alone on a slide listing the
 * matras, a vowel sign after a vowel letter (अा for आ), or after ं.
 */
const FOLLOWS: Record<Stage, string> = {
  none: "",
  cons: "NHMTA",
  nukta: "HMTA",
  half: "NTA",
  vowel: "NHTA",
  sign: "NHMTA",
  tail: "TA",
  accent: "NHA",
};

/**
 * Noto Sans Devanagari draws र and ऱ with a vowel sign below them as one
 * shape wider than its parts (रु, रू, रृ), and ह and श with ृ a little wider:
 * the extra width, in thousandths of the size, the widest HarfBuzz measured
 * in regular and bold on 14 November 2026 (रू 841 against र 441).
 */
const JOINED_BELOW_RA: Record<number, number> = { 0x941: 205, 0x942: 427, 0x943: 488, 0x944: 488, 0x962: 318, 0x963: 318 };
const JOINED_BELOW: Record<number, Record<number, number>> = {
  0x930: JOINED_BELOW_RA,
  0x931: JOINED_BELOW_RA,
  0x936: { 0x943: 20, 0x944: 20 },
  0x939: { 0x943: 20, 0x944: 20 },
};

/**
 * How wide a run of characters is, in points, at a size: each character at
 * its own width, plus what Hindi shaping adds, a dotted circle under a sign
 * with no letter to sit on and the wider shapes in JOINED_BELOW.
 */
export function textWidth(text: string, size: number): number {
  let units = 0;
  let stage: Stage = "none";
  let base = 0;
  let joined = false;
  let joiner = false;
  for (const ch of text) {
    units += charWidth(ch);
    const code = ch.codePointAt(0) ?? 0;
    const part = partOf(code);
    if (part === "J") {
      joiner = true;
      continue;
    }
    const after = joiner;
    joiner = false;
    if (part === "C" || part === "P" || part === "V" || part === "X") {
      stage = part === "V" ? "vowel" : part === "X" ? "none" : WITH_NUKTA(code) ? "nukta" : "cons";
      base = part === "C" ? code : 0;
      joined = false;
      continue;
    }
    // A sign with nothing it may follow is drawn on a dotted circle, which then carries it.
    if (!FOLLOWS[stage].includes(part) || (after && (part === "N" || part === "A"))) {
      units += charWidth("\u25cc");
      stage = "cons";
      base = 0;
      joined = false;
    }
    if (part === "M" && (stage === "cons" || stage === "nukta" || stage === "sign") && !joined) {
      const extra = JOINED_BELOW[base]?.[code];
      if (extra !== undefined) {
        units += extra;
        joined = true;
      }
    }
    if (part === "N" && stage === "cons") stage = "nukta";
    else if (part === "H") stage = "half";
    else if (part === "M") stage = "sign";
    else if (part === "T") stage = "tail";
    else if (part === "A") stage = "accent";
  }
  return (units * size) / 1000;
}

/**
 * A word's letters as a browser keeps them together when it breaks a long
 * word: a letter with the marks and vowel signs on it, and a Hindi conjunct
 * (letters joined by the virama, ्) as one. Rahat keeps a conjunct whole even
 * where a browser might break it, which can only count a line more, never one
 * fewer.
 */
const CLUSTER = /(?:[^\p{M}\u200C\u200D]\p{M}*?\u094D[\u200C\u200D]?)*[^\p{M}\u200C\u200D][\p{M}\u200C\u200D]*|[\p{M}\u200C\u200D]+/gu;

/**
 * How many lines a paragraph's words take in a width, at a size: broken at
 * spaces, a word longer than the line broken before the letter that would
 * cross the edge (never inside a letter with its vowel signs, or inside a
 * Hindi conjunct), and a line break kept. An empty paragraph takes one line.
 * A letter wider than the whole line can't be laid out at all: that is
 * endless lines, so the words shrink until it fits.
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
        for (const [letter] of word.matchAll(CLUSTER)) {
          const c = textWidth(letter, size);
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
