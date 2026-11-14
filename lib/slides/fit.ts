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
 * Hindi letter groups as the browser's shaper, HarfBuzz, finds them, so that
 * Rahat counts every dotted circle it draws (#812). A sign with no letter to
 * sit on, such as a vowel sign alone on a slide listing the matras, a third
 * ँ ं or ः, or ॓ after ॑, is drawn on a dotted circle of its own, which takes
 * room. The rules below are HarfBuzz's own, from
 * src/hb-ot-shaper-indic-machine.rl, hb-ot-shaper-indic-table.cc,
 * hb-ot-shaper-vowel-constraints.cc and hb-ot-shape-normalize.cc of HarfBuzz
 * 15.0.0, kept to the characters that share a run with Hindi: they were
 * checked on 14 November 2026 against HarfBuzz shaping Noto Sans Devanagari
 * over about 676,000 random strings (Vedic signs, raised figures and other
 * alphabets' marks among them), none counted narrower than drawn.
 *
 * Each character's category, as HarfBuzz's table gives it: a consonant (C),
 * र (R, which may become a reph), a vowel letter (V), the nukta (N), the
 * virama (H), a vowel sign (M), ँ ं ः and the tone marks ॓ ॔ (S), a raised
 * or lowered figure that may follow them (T: ² ³ ⁴ ₂ ₃ ₄), an accent (A: ॑ ॒
 * and the Vedic ones), a stand-in a sign may sit on (P: the space that does
 * not break, the digits, the hyphen and dashes, ×, • and a few squares), the
 * dotted circle (D), the avagraha ऽ and the Vedic symbols like it (Y), the two
 * joiners (Z for the non-joiner, J for the joiner), and anything else (X),
 * which is no part of a letter group. The Vedic signs HarfBuzz puts before a
 * consonant (U+1CF5, U+1CF6) count as X here: either way they add no circle.
 */
type Cat = "C" | "R" | "V" | "N" | "H" | "M" | "S" | "T" | "A" | "P" | "D" | "Y" | "Z" | "J" | "X";

function categoryOf(code: number): Cat {
  if (code >= 0x900 && code <= 0x97f) {
    if (code === 0x930) return "R";
    if ((code >= 0x915 && code <= 0x939) || (code >= 0x958 && code <= 0x95f) || code >= 0x978) return "C";
    if ((code >= 0x904 && code <= 0x914) || code === 0x960 || code === 0x961 || (code >= 0x972 && code <= 0x977)) return "V";
    if (code === 0x93c) return "N";
    if (code === 0x94d) return "H";
    if (code === 0x93a || code === 0x93b || (code >= 0x93e && code <= 0x94c) || code === 0x94e || code === 0x94f || (code >= 0x955 && code <= 0x957) || code === 0x962 || code === 0x963) {
      return "M";
    }
    if (code <= 0x903 || code === 0x953 || code === 0x954) return "S";
    if (code === 0x951 || code === 0x952) return "A";
    if (code >= 0x966 && code <= 0x96f) return "P";
    if (code === 0x93d) return "Y";
    return "X";
  }
  if (code >= 0x1cd0 && code <= 0x1cff) {
    if (code <= 0x1cd2 || (code >= 0x1cd4 && code <= 0x1ce8) || code === 0x1ced || code === 0x1cf4 || (code >= 0x1cf7 && code <= 0x1cf9)) return "A";
    if ((code >= 0x1ce9 && code <= 0x1cec) || (code >= 0x1cee && code <= 0x1cf1)) return "Y";
    if (code === 0x1cf2 || code === 0x1cf3) return "C";
    if (code === 0x1cfa) return "P";
    return "X";
  }
  if (code >= 0xa8e0 && code <= 0xa8ff) {
    if (code <= 0xa8f1) return "A";
    if (code <= 0xa8f7) return "Y";
    if (code === 0xa8fe) return "V";
    if (code === 0xa8ff) return "M";
    return "X";
  }
  if ((code >= 0x30 && code <= 0x39) || code === 0x2d || code === 0xa0 || code === 0xd7 || (code >= 0x2010 && code <= 0x2015) || code === 0x2022 || (code >= 0x25fb && code <= 0x25fe)) {
    return "P";
  }
  if (code === 0xb2 || code === 0xb3 || code === 0x2074 || (code >= 0x2082 && code <= 0x2084)) return "T";
  if (code === 0x25cc) return "D";
  if (code === 0x200c) return "Z";
  if (code === 0x200d) return "J";
  return "X";
}

/**
 * A letter group's pattern, built as HarfBuzz writes it, so each line below
 * reads as its line in hb-ot-shaper-indic-machine.rl: one of some categories,
 * a sequence, a choice, or any number of repeats.
 */
type Pattern =
  | { kind: "one"; cats: string }
  | { kind: "seq"; parts: readonly Pattern[] }
  | { kind: "alt"; parts: readonly Pattern[] }
  | { kind: "star"; part: Pattern };

const one = (cats: string): Pattern => ({ kind: "one", cats });
const seq = (...parts: Pattern[]): Pattern => ({ kind: "seq", parts });
const alt = (...parts: Pattern[]): Pattern => ({ kind: "alt", parts });
const star = (part: Pattern): Pattern => ({ kind: "star", part });
const opt = (part: Pattern) => alt(seq(), part);

// HarfBuzz's pieces. The categories Devanagari has none of (RS, Repha, CM, MPst) are left out.
const consonant = one("CR");
const modifier = opt(seq(one("N"), opt(one("N"))));
const joiner = one("ZJ");
const reph = seq(one("R"), one("H"));
const sm = one("ST");
const consonantWithModifier = seq(consonant, opt(one("J")), modifier);
const symbol = seq(one("Y"), opt(one("N")));
const matraGroup = seq(star(joiner), one("M"), opt(one("N")), opt(one("H")));
const syllableTail = seq(opt(seq(opt(joiner), sm, opt(sm), opt(one("Z")))), star(one("A")));
const halantGroup = seq(opt(joiner), one("H"), opt(seq(one("J"), opt(one("N")))));
const finalHalantGroup = alt(halantGroup, seq(one("H"), one("Z")));
const halantOrMatraGroup = alt(finalHalantGroup, star(matraGroup));
const complexSyllableTail = seq(star(seq(halantGroup, consonantWithModifier)), halantOrMatraGroup, syllableTail);

/** The kinds of letter group, in HarfBuzz's order, which decides between two of the same length; only the last is broken. */
const SYLLABLES: readonly Pattern[] = [
  seq(consonantWithModifier, complexSyllableTail),
  seq(opt(reph), one("V"), modifier, alt(one("J"), complexSyllableTail)),
  seq(alt(one("P"), seq(opt(reph), one("D"))), modifier, complexSyllableTail),
  seq(symbol, syllableTail),
  // A raised or lowered figure alone, after a word or a bracket, is no Hindi at all.
  one("T"),
  // Signs with no letter: HarfBuzz draws them on a dotted circle.
  seq(opt(reph), modifier, complexSyllableTail),
];
const BROKEN = SYLLABLES.length - 1;

const CATS = "CRVNHMSTAPDYZJX";
const CAT_INDEX = Object.fromEntries([...CATS].map((cat, i) => [cat, i])) as Record<Cat, number>;
/** The Hindi block's categories, looked up once: most characters a word holds are in it. */
const DEVANAGARI_CATS = Uint8Array.from({ length: 0x80 }, (_, k) => CAT_INDEX[categoryOf(0x900 + k)]);
const catIndexOf = (code: number) => (code >= 0x900 && code <= 0x97f ? DEVANAGARI_CATS[code - 0x900]! : CAT_INDEX[categoryOf(code)]);
/** Sets of categories, one bit each, for the checks below. */
const among = (cats: string) => [...cats].reduce((bits, cat) => bits | (1 << CATS.indexOf(cat)), 0);
const CONSONANTS = among("CR");
const VOWEL_SIGN = among("M");
const VOWEL_LETTER = among("V");
const STAND_IN = among("P");
const NUKTA_OR_JOINER = among("NZJ");
const HINDI_SIGNS = among("NHMSA");
const FIGURE = among("T");

/**
 * The patterns made once, when Rahat loads, into one table HarfBuzz's way (a
 * deterministic automaton): for each state and category the next state, and
 * the kind of letter group that ends in each state, the earliest kind when
 * more than one does. Finding a word's groups is then one step a character.
 */
function compile(kinds: readonly Pattern[]): { next: Int16Array; ends: Int8Array } {
  const empty: number[][] = [];
  const edges: number[][][] = [];
  const kindEnding: number[] = [];
  const newState = () => {
    empty.push([]);
    edges.push(CATS.split("").map(() => []));
    kindEnding.push(-1);
    return empty.length - 1;
  };
  // Thompson's construction: each piece goes from a state to a new one.
  const build = (p: Pattern, from: number): number => {
    if (p.kind === "one") {
      const to = newState();
      for (const cat of p.cats) edges[from]![CATS.indexOf(cat)]!.push(to);
      return to;
    }
    if (p.kind === "seq") return p.parts.reduce((at, part) => build(part, at), from);
    if (p.kind === "alt") {
      const to = newState();
      for (const part of p.parts) empty[build(part, from)]!.push(to);
      return to;
    }
    const loop = newState();
    empty[from]!.push(loop);
    empty[build(p.part, loop)]!.push(loop);
    return loop;
  };
  const starts = kinds.map((kind, k) => {
    const start = newState();
    kindEnding[build(kind, start)] = k;
    return start;
  });
  const closure = (states: Iterable<number>) => {
    const seen = new Set(states);
    const todo = [...seen];
    while (todo.length) {
      for (const to of empty[todo.pop()!]!) {
        if (seen.has(to)) continue;
        seen.add(to);
        todo.push(to);
      }
    }
    return [...seen].sort((a, b) => a - b);
  };
  // The subset construction: each state of the table is a set of the states above.
  const sets: number[][] = [closure(starts)];
  const named = new Map([[sets[0]!.join(), 0]]);
  const next: number[] = [];
  const ends: number[] = [];
  for (let s = 0; s < sets.length; s++) {
    const set = sets[s]!;
    ends[s] = Math.min(...set.map((state) => (kindEnding[state]! < 0 ? kinds.length : kindEnding[state]!)));
    if (ends[s] === kinds.length) ends[s] = -1;
    for (let c = 0; c < CATS.length; c++) {
      const reached = closure(set.flatMap((state) => edges[state]![c]!));
      if (!reached.length) {
        next[s * CATS.length + c] = -1;
        continue;
      }
      const name = reached.join();
      if (!named.has(name)) {
        named.set(name, sets.length);
        sets.push(reached);
      }
      next[s * CATS.length + c] = named.get(name)!;
    }
  }
  return { next: Int16Array.from(next), ends: Int8Array.from(ends) };
}

const MACHINE = compile(SYLLABLES);

/**
 * The letter group that starts at a place in a run, as HarfBuzz's scanner
 * takes it: the longest group that starts there, or one character that is
 * no part of any. Answers where it ends, and whether it is broken.
 */
function groupAt(cats: Uint8Array, start: number): { end: number; broken: boolean } {
  let end = start + 1;
  let broken = false;
  let state = 0;
  for (let j = start; j < cats.length; j++) {
    state = MACHINE.next[state * CATS.length + cats[j]!]!;
    if (state < 0) break;
    const kind = MACHINE.ends[state]!;
    if (kind >= 0) {
      end = j + 1;
      broken = kind === BROKEN;
    }
  }
  return { end, broken };
}

/**
 * Vowel spellings that would look like another letter, which HarfBuzz marks
 * by putting a dotted circle after the vowel letter: अ, आ, उ and ए with these
 * vowel signs (अा typed for आ). र and the virama before इ get one too, after
 * the virama.
 */
const SPOOFED_AFTER: Record<number, readonly number[]> = {
  0x905: [0x93a, 0x93b, 0x93e, 0x945, 0x946, 0x949, 0x94a, 0x94b, 0x94c, 0x94f, 0x956, 0x957],
  0x906: [0x93a, 0x945, 0x946, 0x947, 0x948],
  0x909: [0x941],
  0x90f: [0x945, 0x946, 0x947],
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
 * The letters with a nukta that HarfBuzz splits into the letter and the
 * nukta: क़ to य़ always, as Unicode does; ऩ ऱ ऴ only in a run with no mark at
 * all, since HarfBuzz joins letters back only where a run has marks.
 */
const WITHOUT_NUKTA: Record<number, number> = {
  0x958: 0x915,
  0x959: 0x916,
  0x95a: 0x917,
  0x95b: 0x91c,
  0x95c: 0x921,
  0x95d: 0x922,
  0x95e: 0x92b,
  0x95f: 0x92f,
};
const SPLIT_WHEN_UNMARKED: Record<number, number> = { 0x929: 0x928, 0x931: 0x930, 0x934: 0x933 };

/** HarfBuzz puts no longer run of marks in order than this (HB_OT_SHAPE_MAX_COMBINING_MARKS). */
const MOST_MARKS_ORDERED = 32;
const MARK = /\p{M}/u;

/**
 * Whether a mark is one Unicode puts in a fixed order when marks are typed
 * one after another (its canonical combining class is not 0), as HarfBuzz
 * does before it finds the letter groups: the nukta, the virama and ॑ ॒ ॓ ॔
 * among Hindi's, and most marks of other alphabets (an accent, U+0301), which
 * Rahat asks JavaScript's own Unicode ordering (NFD) about, keeping no table.
 */
function isOrdered(code: number): boolean {
  if (code < 0x300) return false;
  if (code >= 0x900 && code <= 0x97f) return code === 0x93c || code === 0x94d || (code >= 0x951 && code <= 0x954);
  const mark = String.fromCodePoint(code);
  if (!MARK.test(mark)) return false;
  // A mark of class 0 moves past nothing; any other moves past U+0301 (class 230) or U+0316 (220), or they past it.
  return (
    ("\u0301" + mark).normalize("NFD") !== "\u0301" + mark ||
    (mark + "\u0301").normalize("NFD") !== mark + "\u0301" ||
    (mark + "\u0316").normalize("NFD") !== mark + "\u0316"
  );
}

/**
 * The characters HarfBuzz finds letter groups in, from the typed ones: a
 * dotted circle after each spelling it marks (SPOOFED_AFTER, and after र and
 * the virama before इ), letters split from their nukta (WITHOUT_NUKTA), a mark of
 * another alphabet split as Unicode splits it, and each run of ordered marks
 * put in Unicode's order (the nukta, then the virama, then ॒ before ॑ ॓ ॔, so
 * ॓ typed before ॒ is shaped after it and then has no letter to sit on).
 * Answers them with how many dotted circles were put in.
 */
function shapedCodes(text: string): { codes: number[]; circles: number } {
  const typed = Array.from(text, (ch) => ch.codePointAt(0) ?? 0);
  const marked = MARK.test(text);
  const codes: number[] = [];
  let circles = 0;
  for (let i = 0; i < typed.length; i++) {
    const code = typed[i]!;
    const letter = code >= 0x929 && code <= 0x95f ? (WITHOUT_NUKTA[code] ?? (marked ? undefined : SPLIT_WHEN_UNMARKED[code])) : undefined;
    if (letter !== undefined) codes.push(letter, 0x93c);
    else if (code >= 0x300 && (code < 0x900 || code > 0x97f) && MARK.test(String.fromCodePoint(code))) {
      for (const part of String.fromCodePoint(code).normalize("NFD")) codes.push(part.codePointAt(0)!);
    } else codes.push(code);
    if (code === 0x930 && typed[i + 1] === 0x94d && typed[i + 2] === 0x907) {
      codes.push(0x94d, 0x25cc);
      circles++;
      i++;
    } else if (code >= 0x905 && code <= 0x90f && i + 1 < typed.length && SPOOFED_AFTER[code]?.includes(typed[i + 1]!)) {
      codes.push(0x25cc);
      circles++;
    }
  }
  for (let start = 0; start < codes.length; start++) {
    if (!isOrdered(codes[start]!)) continue;
    let end = start + 1;
    while (end < codes.length && isOrdered(codes[end]!)) end++;
    if (end - start > 1 && end - start <= MOST_MARKS_ORDERED) {
      // Unicode's ordering is a stable sort by class, which NFD does; none of these marks splits further.
      const run = Array.from(String.fromCodePoint(...codes.slice(start, end)).normalize("NFD"), (ch) => ch.codePointAt(0)!);
      codes.splice(start, end - start, ...run);
    }
    start = end;
  }
  return { codes, circles };
}

/**
 * How wide a run of characters is, in points, at a size: each character at
 * its own width, plus what Hindi shaping adds (hindiExtra).
 */
export function textWidth(text: string, size: number): number {
  return (unitsOf(text) * size) / 1000;
}

/** How wide a run of characters is in thousandths of the size, whatever the size. */
type Units = (text: string) => number;

const unitsOf: Units = (text) => {
  let units = 0;
  for (const ch of text) units += charWidth(ch);
  return units + hindiExtra(text);
};

/**
 * unitsOf, remembering each run it has measured. Shrinking a box to fit
 * measures the same words at every size, a point at a time, so fitSize and
 * fitTableSize work each word out once and forget them when they answer.
 */
function remembered(): Units {
  const known = new Map<string, number>();
  return (text) => {
    let units = known.get(text);
    if (units === undefined) known.set(text, (units = unitsOf(text)));
    return units;
  };
}

const LETTER = /\p{L}/u;

/**
 * Whether two raised or lowered figures with no letter before them (x²³, (क)²³)
 * are drawn by the Hindi shaper, which puts a dotted circle under the second.
 * A browser hands a figure to the shaper of the alphabet of the letter before
 * it: Hindi's after क, Latin's after x, which draws no circle. With no letter
 * before them in the run Rahat measures, the word before may be Hindi, so the
 * circle is counted on the careful side.
 */
function hindiBefore(codes: readonly number[], start: number): boolean {
  for (let k = start - 1; k >= 0; k--) {
    const code = codes[k]!;
    if ((code >= 0x900 && code <= 0x97f) || (code >= 0x1cd0 && code <= 0x1cff) || (code >= 0xa8e0 && code <= 0xa8ff)) return true;
    if (LETTER.test(String.fromCodePoint(code))) return false;
  }
  return true;
}

/** The characters that may start or join a Hindi letter group; a run with none of them is shaped as it is typed. */
const SHAPED = /[\u0900-\u097f\u1cd0-\u1cff\ua8e0-\ua8ff\u00b2\u00b3\u2074\u2082-\u2084]/;

/**
 * What Hindi shaping adds to a run's width, in thousandths of the size: a
 * dotted circle for each spelling HarfBuzz marks and each sign with no letter
 * to sit on, and the wider shapes in JOINED_BELOW, once for each consonant.
 *
 * Two dotted circles more are counted on the careful side, as Rahat's rule
 * did before it followed HarfBuzz: under a vowel sign typed straight after a
 * vowel letter (इि), and under a Hindi sign after a stand-in other than the
 * space that does not break (a digit, ०ा). HarfBuzz, which Chrome, Edge and
 * Firefox shape with, draws neither, but Safari shapes with Apple's own
 * engine, which Rahat cannot check, and neither spelling is one a teacher
 * means to type.
 */
function hindiExtra(text: string): number {
  if (!SHAPED.test(text)) return 0;
  const dotted = charWidth("\u25cc");
  const { codes, circles } = shapedCodes(text);
  const cats = Uint8Array.from(codes, catIndexOf);
  const is = (i: number, set: number) => ((1 << cats[i]!) & set) !== 0;
  const onlyFigures = (start: number, end: number) => {
    for (let i = start; i < end; i++) if (!is(i, FIGURE)) return false;
    return true;
  };
  let extra = circles * dotted;
  for (let start = 0; start < cats.length; ) {
    const { end, broken } = groupAt(cats, start);
    if (broken && (!onlyFigures(start, end) || hindiBefore(codes, start))) extra += dotted;
    let base = 0;
    let joined = false;
    for (let i = start; i < end; i++) {
      if (is(i, CONSONANTS)) {
        base = codes[i]!;
        joined = false;
      } else if (is(i, VOWEL_SIGN) && base && !joined) {
        const wider = JOINED_BELOW[base]?.[codes[i]!];
        if (wider !== undefined) {
          extra += wider;
          joined = true;
        }
      } else if (is(i, VOWEL_LETTER)) {
        let j = i + 1;
        while (j < end && is(j, NUKTA_OR_JOINER)) j++;
        if (j < end && is(j, VOWEL_SIGN)) extra += dotted;
      }
    }
    if (is(start, STAND_IN) && codes[start] !== 0xa0) {
      for (let i = start + 1; i < end; i++) {
        if (is(i, HINDI_SIGNS)) {
          extra += dotted;
          break;
        }
      }
    }
    start = end;
  }
  return extra;
}

/**
 * A word's letters as a browser keeps them together when it breaks a long
 * word: a letter with the marks and vowel signs on it, and a Hindi conjunct
 * (letters joined by the virama, ्) as one. Rahat keeps a conjunct whole even
 * where a browser might break it, which can only count a line more, never one
 * fewer, and two raised or lowered figures (²³) too, so the dotted circle
 * HarfBuzz may draw under the second is counted on whichever line they take.
 */
const CLUSTER = /[\u00b2\u00b3\u2074\u2082-\u2084]{2}[\p{M}\u200C\u200D]*|(?:[^\p{M}\u200C\u200D]\p{M}*?\u094D[\u200C\u200D]?)*[^\p{M}\u200C\u200D][\p{M}\u200C\u200D]*|[\p{M}\u200C\u200D]+/gu;

/**
 * How many lines a paragraph's words take in a width, at a size: broken at
 * spaces, a word longer than the line broken before the letter that would
 * cross the edge (never inside a letter with its vowel signs, or inside a
 * Hindi conjunct), and a line break kept. An empty paragraph takes one line.
 * A letter wider than the whole line can't be laid out at all: that is
 * endless lines, so the words shrink until it fits.
 */
export function lineCount(text: string, width: number, size: number, units: Units = unitsOf): number {
  if (width <= 0) return Number.POSITIVE_INFINITY;
  let lines = 0;
  for (const part of text.split("\n")) {
    lines += 1;
    let used = 0;
    const space = (units(" ") * size) / 1000;
    for (const word of part.split(" ")) {
      let w = (units(word) * size) / 1000;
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
          const c = (units(letter) * size) / 1000;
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
export function textHeight(paragraphs: TextParagraph[], width: number, size: number, gaps: boolean, units: Units = unitsOf): number {
  let height = 0;
  paragraphs.forEach((p, k) => {
    const inset = p.level * INDENT * size;
    height += lineCount(paragraphText(p), width - inset, size, units) * LINE_HEIGHT * size;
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
  const units = remembered();
  for (let s = size; s > floor; s -= 1) {
    if (textHeight(paragraphs, width, s, gaps, units) <= height) return s;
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
export function tableHeight(cells: string[][], width: number, size: number, units: Units = unitsOf): number {
  const cols = cells[0]?.length ?? 1;
  const inner = width / cols - 2 * CELL_PAD_X_PT;
  let height = 0;
  for (const row of cells) {
    let lines = 1;
    for (const cell of row) lines = Math.max(lines, lineCount(cell, inner, size, units));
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
  const units = remembered();
  for (let s = size; s > floor; s -= 1) {
    if (tableHeight(cells, box.w, s, units) <= box.h) return s;
  }
  return floor;
}
