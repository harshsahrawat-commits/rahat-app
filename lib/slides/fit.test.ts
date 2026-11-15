import { describe, expect, it } from "vitest";
import {
  CELL_PAD_X_PT,
  CELL_PAD_Y_PT,
  charWidth,
  fitSize,
  fitTableSize,
  INSET_X_PT,
  lineCount,
  MIN_FIT_SIZE,
  SLIDE_H_PT,
  SLIDE_W_PT,
  tableHeight,
  textHeight,
  textWidth,
} from "./fit";
import { textFromLines, textParagraphs } from "./text";

/** Text that shrinks to fit its box, worked out by rule so every screen and download agrees. */

const box = (wShare: number, hShare: number) => ({ w: (wShare * SLIDE_W_PT) / 100, h: (hShare * SLIDE_H_PT) / 100 });

describe("measuring words", () => {
  it("counts each character at its widest in the four fonts", () => {
    expect(charWidth("W")).toBe(1000);
    expect(charWidth("i")).toBe(308);
    expect(charWidth("₹")).toBe(556);
    expect(charWidth("́")).toBe(0);
    expect(charWidth("😀")).toBe(1000);
    expect(textWidth("WW", 10)).toBe(20);
  });

  it("counts Hindi letters, accented letters and symbols such as ½ at their widest in the fonts, a vowel sign above or below its letter at none", () => {
    // Noto Sans Devanagari Bold: क 0.830, आ 1.146 of the size; े sits above its letter and takes no room.
    expect(charWidth("क")).toBe(830);
    expect(charWidth("आ")).toBe(1146);
    expect(charWidth("े")).toBe(0);
    expect(charWidth("ा")).toBe(294);
    expect(charWidth("।")).toBe(403);
    // The widest of the four fonts: ½ and Æ are wider than any plain letter but W.
    expect(charWidth("½")).toBe(934);
    expect(charWidth("Æ")).toBe(1000);
    expect(charWidth("é")).toBe(556);
    expect(charWidth("\u00a0")).toBe(charWidth(" "));
    // The joiners a Hindi keyboard types between letters take no room.
    expect(textWidth("क्\u200dष", 10)).toBeCloseTo(textWidth("क्ष", 10));
  });

  it("counts the wider shapes the Hindi font draws: र with a vowel sign below it, and a vowel sign with no letter on a dotted circle", () => {
    // Noto Sans Devanagari draws रू as one shape 0.841 of the size wide, against र 0.441: counted 0.868, the wider of रू and ऱू.
    expect(textWidth("रू", 1000)).toBe(868);
    expect(textWidth("गुरु", 1000)).toBe(617 + 441 + 205);
    expect(textWidth("रुपये", 10)).toBeCloseTo(textWidth("रपये", 10) + 2.05);
    // रूप is drawn 14.56 points wide at 10 points, so it takes two lines in 14 points, never one.
    expect(lineCount("रूप", 14, 10)).toBe(2);
    // A vowel sign on its own, as on a slide listing the matras, or after a vowel letter (अा typed for आ), sits on a dotted circle.
    expect(textWidth("ु", 1000)).toBe(charWidth("\u25cc"));
    expect(textWidth("ा ि", 1000)).toBe(294 + 278 + 294 + 2 * charWidth("\u25cc"));
    expect(textWidth("अा", 1000)).toBe(852 + 294 + charWidth("\u25cc"));
    // A sign typed after its letter takes only its own width.
    expect(textWidth("किं", 1000)).toBe(830 + 294);
    expect(textWidth("क़ि", 1000)).toBe(830 + 294);
    expect(textWidth("क्षि", 1000)).toBe(830 + 629 + 294);
  });

  it("counts each dotted circle the browser draws where HarfBuzz finds a Hindi sign with no letter to sit on (#812)", () => {
    const circle = charWidth("\u25cc");
    // र and the virama before इ (some Marathi spellings): HarfBuzz marks the spelling with a dotted circle.
    expect(textWidth("र्इ", 1000)).toBe(441 + 521 + circle);
    // ॑ or ॒ before ॓ or ॔ has no letter to sit on. ॓ typed before ॒ is shaped after it, in Unicode's order, so it has none either;
    // ॑ after ॓ stays where it was typed and sits on the letter.
    expect(textWidth("क॑॓", 1000)).toBe(830 + circle);
    expect(textWidth("क॒॓", 1000)).toBe(830 + circle);
    expect(textWidth("क॓॑", 1000)).toBe(830);
    // A letter carries two of ँ ं ः at most; a third sits on a dotted circle.
    expect(textWidth("कँँ", 1000)).toBe(830);
    expect(textWidth("कँँँ", 1000)).toBe(830 + circle);
    // क़ is क with the nukta, so it takes one more nukta, not two.
    expect(textWidth("क़\u093c", 1000)).toBe(830);
    expect(textWidth("क़\u093c\u093c", 1000)).toBe(830 + circle);
    // Marks of another alphabet join Unicode's ordering too: ̖ (U+0316) typed after ॑ is shaped before it, so ॑ has no letter.
    expect(textWidth("क॑\u0316", 1000)).toBe(830 + circle);
    // HarfBuzz puts no more than 32 marks in order: ॓ ॑… ॒ breaks when they are put in order, and stays whole past 32.
    expect(textWidth("क॓" + "॑".repeat(30) + "॒", 1000)).toBe(830 + circle);
    expect(textWidth("क॓" + "॑".repeat(31) + "॒", 1000)).toBe(830);
    // A square or cube may follow a word or a bracket, (क+ख)², with no dotted circle; a second figure after it has no letter to sit on.
    expect(textWidth("(क+ख)²", 1000)).toBe(textWidth("(क+ख)", 1000) + charWidth("²"));
    expect(textWidth("(क)²³", 1000)).toBe(textWidth("(क)", 1000) + charWidth("²") + charWidth("³") + circle);
    expect(textWidth("क²³", 1000)).toBe(830 + charWidth("²") + charWidth("³"));
    // Figures after a letter of another alphabet are drawn by its shaper, with no circle; with no letter before them, the word before may be Hindi.
    expect(textWidth("a₂₃", 1000)).toBe(charWidth("a") + charWidth("₂") + charWidth("₃"));
    expect(textWidth("(x)²³", 1000)).toBe(textWidth("(x)", 1000) + charWidth("²") + charWidth("³"));
    expect(textWidth("²³", 1000)).toBe(charWidth("²") + charWidth("³") + circle);
    // A word too long for its line keeps ²³ together, so the circle is counted on the line they take.
    const word = "(क+ख)²³";
    const wide = textWidth(word, 1000);
    expect(lineCount(word, wide, 1000)).toBe(1);
    expect(lineCount(word, wide - 1, 1000)).toBe(2);
    // The Vedic accents sit on a letter like ॑, and a Vedic sign alone sits on a dotted circle.
    expect(textWidth("क\u1cd0", 1000)).toBe(830 + charWidth("\u1cd0"));
    expect(textWidth("\u1cd0", 1000)).toBe(charWidth("\u1cd0") + circle);
  });

  it("keeps a dotted circle on the careful side where HarfBuzz draws none but Safari's own shaper might", () => {
    const circle = charWidth("\u25cc");
    // A vowel sign typed straight after a vowel letter, and a Hindi sign after a digit, as Rahat counted them before #812.
    expect(textWidth("इि", 1000)).toBe(521 + 294 + circle);
    expect(textWidth("ऑॅ", 1000)).toBe(1146 + circle);
    expect(textWidth("०ा", 1000)).toBe(560 + 294 + circle);
    expect(textWidth("5ा", 1000)).toBe(556 + 294 + circle);
    // The space that does not break carries a vowel sign alone, as Unicode means it to, and a figure after a digit is no Hindi sign.
    expect(textWidth("\u00a0ा", 1000)).toBe(278 + 294);
    expect(textWidth("10²³", 1000)).toBe(556 + 556 + charWidth("²") + charWidth("³"));
  });

  it("never counts a rare Hindi sequence narrower than HarfBuzz draws it in Noto Sans Devanagari", () => {
    // Widths HarfBuzz 15.0.0 shaped on 14 November 2026, the wider of regular and bold, in thousandths of the size. Each was counted
    // narrower before #812; about 150,000 random strings of Hindi letters and signs, checked the same way, now all count at least as wide,
    // and about 520,000 more with Vedic signs, raised figures and other alphabets' marks count every dotted circle HarfBuzz draws.
    const drawn: [string, number][] = [
      ["र्इ", 1031],
      ["क॑॓", 1340],
      ["क॒॓", 1340],
      ["क॒॔", 1340],
      ["कँँँ", 1340],
      ["कंःँ", 1557],
      ["ऀऀं", 1020],
      ["क़\u093c\u093c", 1340],
      ["ज़\u093c\u093c\u093c", 1296],
    ];
    for (const [text, width] of drawn) expect(textWidth(text, 1000), text).toBeGreaterThanOrEqual(width);
  });

  it("never breaks a long Hindi word between a letter and its vowel sign, or inside a conjunct", () => {
    // At 10 points क is 8.30 points wide and ि 2.94. In 17 points "ककिककि" takes four lines, as a browser lays it: क | कि क | कि | ...
    // Broken between a letter and its vowel sign it would wrongly count three.
    expect(lineCount("ककिककि", 17, 10)).toBe(4);
    // क्ष (क, the virama and ष, 14.59 points) moves to the next line whole: क | क्ष | क, never कक् | षक.
    expect(lineCount("कक्षक", 17, 10)).toBe(3);
    expect(lineCount("क्षत्रिय", 1000, 10)).toBe(1);
  });

  it("breaks lines at spaces, breaks a long word before the letter that would cross the edge, and keeps line breaks", () => {
    expect(lineCount("", 100, 10)).toBe(1);
    expect(lineCount("aaa aaa", 1000, 10)).toBe(1);
    // "aaa" is 16.92 points wide at 10 points, a space 2.78.
    expect(lineCount("aaa aaa", 20, 10)).toBe(2);
    // An "a" is 5.64 points wide: three fit in 20 points, never three and a half.
    expect(lineCount("aaaaaaaaaa", 20, 10)).toBe(4);
    // A "W" is as wide as the size: at 24 points, one fits in 36.
    expect(lineCount("WWW", 36, 24)).toBe(3);
    expect(lineCount("ab WWW", 36, 24)).toBe(4);
    // A letter wider than the whole line can't be laid out at that size.
    expect(lineCount("W", 14.4, 24)).toBe(Number.POSITIVE_INFINITY);
    expect(lineCount("a\nb", 1000, 10)).toBe(2);
    expect(lineCount("a", 0, 10)).toBe(Number.POSITIVE_INFINITY);
    // Three lines of "W" don't fit in a box whose height holds two at 24 points, so the words shrink.
    const www = [{ runs: [{ text: "WWW" }], align: "left" as const, list: null, level: 0 }];
    expect(fitSize(www, { w: 50.4, h: 64.8 }, 24)).toBeLessThan(24);
    // A box at its narrowest leaves 14.4 points for a "W": the words shrink to 14 points.
    expect(fitSize([{ ...www[0]!, runs: [{ text: "W" }] }], { w: 28.8, h: 108 }, 24)).toBe(14);
  });

  it("adds a gap between paragraphs, and sets points in", () => {
    const two = textParagraphs(textFromLines(["a", "b"]));
    expect(textHeight(two, 500, 10, true)).toBeCloseTo(2 * 12 + 3);
    expect(textHeight(two, 500, 10, false)).toBeCloseTo(24);
    // A point is set in by 12 points at 10 points, so a word that just fits a paragraph's width wraps as a point.
    const word = "a".repeat(10);
    const width = textWidth(word, 10) + 1;
    expect(textHeight(textParagraphs(textFromLines([word])), width, 10, false)).toBeCloseTo(12);
    expect(textHeight(textParagraphs(textFromLines([word], { points: "bullet" })), width, 10, false)).toBeCloseTo(24);
  });
});

describe("fitting words into a box", () => {
  it("keeps the box's size when the words fit", () => {
    const words = textParagraphs(textFromLines(["Parent-teacher meeting"]));
    expect(fitSize(words, box(84, 20), 48, { gaps: false })).toBe(48);
  });

  it("shrinks a point at a time until every line fits", () => {
    const points = textParagraphs(
      textFromLines(
        Array.from({ length: 12 }, (_, k) => `Point ${k + 1}: something every parent of Class 4-A should hear on Saturday`),
        { points: "bullet" },
      ),
    );
    const area = box(90, 67);
    const size = fitSize(points, area, 24);
    expect(size).toBeLessThan(24);
    expect(size).toBeGreaterThanOrEqual(MIN_FIT_SIZE);
    const height = area.h - 7.2;
    const width = area.w - 2 * INSET_X_PT;
    expect(textHeight(points, width, size, true)).toBeLessThanOrEqual(height);
    expect(textHeight(points, width, size + 1, true)).toBeGreaterThan(height);
  });

  it("shrinks a title of Hindi words until it fits on the lines it is drawn on", () => {
    // Words with no vowel signs, as a Class 1 Hindi slide has them, in Title and points' title (90 by 14, 36 points). At 34 points
    // Noto Sans Devanagari Bold draws them on two lines, which the title's box has no room for (issue #808).
    const title = "कमल नमक महल सरल कलम शहर नगर पवन मगर गगन चमक भवन";
    const words = textParagraphs(textFromLines([title]));
    const area = box(90, 14);
    const width = area.w - 2 * INSET_X_PT;
    expect(lineCount(title, width, 34)).toBe(2);
    const size = fitSize(words, area, 36, { gaps: false });
    expect(size).toBeLessThan(34);
    expect(lineCount(title, width, size)).toBe(1);
    // A maths line with fractions counts them at their width too.
    expect(textWidth("½ ¾", 10)).toBeCloseTo(9.34 + 2.78 + charWidth("¾") / 100);
  });

  it("stops at the smallest size and lets the rest run over, as PowerPoint does", () => {
    const flood = textParagraphs(textFromLines(Array.from({ length: 80 }, () => "words words words words words words")));
    expect(fitSize(flood, box(30, 20), 24)).toBe(MIN_FIT_SIZE);
    expect(fitSize(flood, box(30, 20), 8)).toBe(8);
  });
});

describe("fitting a table into its box", () => {
  it("makes each row as tall as its tallest cell, the columns sharing the width", () => {
    const row = 1.2 * 10 + 2 * CELL_PAD_Y_PT;
    expect(tableHeight([["", ""], ["", ""]], 400, 10)).toBeCloseTo(2 * row);
    // "aaa aaa" is 36.76 points wide at 10 points: one line in a 200-point column, two once each column's words have 30.
    expect(tableHeight([["aaa aaa", "b"]], 400, 10)).toBeCloseTo(row);
    expect(tableHeight([["aaa aaa", "b"]], 2 * (30 + 2 * CELL_PAD_X_PT), 10)).toBeCloseTo(row + 12);
    expect(tableHeight([["a\nb\nc", ""]], 400, 10)).toBeCloseTo(row + 24);
  });

  it("keeps the table's size when its words fit, and shrinks a point at a time when they don't", () => {
    const area = box(90, 67);
    expect(fitTableSize([["Class", "Day"], ["4-A", "Saturday"]], area, 18)).toBe(18);
    const full = Array.from({ length: 12 }, (_, r) => Array.from({ length: 4 }, (_, c) => `Row ${r + 1}, a longer cell ${c + 1} that wraps`));
    const size = fitTableSize(full, area, 18);
    expect(size).toBeLessThan(18);
    expect(size).toBeGreaterThanOrEqual(MIN_FIT_SIZE);
    expect(tableHeight(full, area.w, size)).toBeLessThanOrEqual(area.h);
    expect(tableHeight(full, area.w, size + 1)).toBeGreaterThan(area.h);
  });

  it("stops at the smallest size and lets the rest run over", () => {
    const flood = Array.from({ length: 20 }, () => ["words words words words words words words words words words"]);
    expect(fitTableSize(flood, box(20, 20), 18)).toBe(MIN_FIT_SIZE);
    expect(fitTableSize(flood, box(20, 20), 8)).toBe(8);
  });
});
