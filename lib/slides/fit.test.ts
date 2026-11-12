import { describe, expect, it } from "vitest";
import { charWidth, fitSize, INSET_X_PT, lineCount, MIN_FIT_SIZE, SLIDE_H_PT, SLIDE_W_PT, textHeight, textWidth } from "./fit";
import { textFromLines, textParagraphs } from "./text";

/** Text that shrinks to fit its box, worked out by rule so every screen and download agrees. */

const box = (wShare: number, hShare: number) => ({ w: (wShare * SLIDE_W_PT) / 100, h: (hShare * SLIDE_H_PT) / 100 });

describe("measuring words", () => {
  it("counts each character at its widest in the four fonts", () => {
    expect(charWidth("W")).toBe(1000);
    expect(charWidth("i")).toBe(308);
    expect(charWidth("₹")).toBe(556);
    expect(charWidth("क")).toBe(600);
    expect(charWidth("́")).toBe(0);
    expect(charWidth("😀")).toBe(1000);
    expect(textWidth("WW", 10)).toBe(20);
  });

  it("breaks lines at spaces, breaks a long word at the edge and keeps line breaks", () => {
    expect(lineCount("", 100, 10)).toBe(1);
    expect(lineCount("aaa aaa", 1000, 10)).toBe(1);
    // "aaa" is 16.92 points wide at 10 points, a space 2.78.
    expect(lineCount("aaa aaa", 20, 10)).toBe(2);
    expect(lineCount("aaaaaaaaaa", 20, 10)).toBe(3);
    expect(lineCount("a\nb", 1000, 10)).toBe(2);
    expect(lineCount("a", 0, 10)).toBe(Number.POSITIVE_INFINITY);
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

  it("stops at the smallest size and lets the rest run over, as PowerPoint does", () => {
    const flood = textParagraphs(textFromLines(Array.from({ length: 80 }, () => "words words words words words words")));
    expect(fitSize(flood, box(30, 20), 24)).toBe(MIN_FIT_SIZE);
    expect(fitSize(flood, box(30, 20), 8)).toBe(8);
  });
});
