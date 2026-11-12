import { describe, expect, it } from "vitest";
import { checkSlideText } from "@/lib/documents/editor/slide-text";
import type { Slide } from "./model";
import { isTextEmpty, slideTitle, textFromLines, textParagraphs, textPlain } from "./text";

/** A text box's words as plain paragraphs, and words made from plain lines. */

describe("a text box's words", () => {
  it("come out as paragraphs with their runs, alignment and points", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { textAlign: "center" }, content: [{ type: "text", text: "Welcome", marks: [{ type: "bold" }] }] },
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Results" }] }] },
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Attendance" }] },
                { type: "paragraph", content: [{ type: "text", text: "more about it" }] },
                { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "November", marks: [{ type: "italic" }] }] }] }] },
              ],
            },
          ],
        },
      ],
    };
    expect(textParagraphs(doc)).toEqual([
      { runs: [{ text: "Welcome", b: true }], align: "center", list: null, level: 0 },
      { runs: [{ text: "Results" }], align: "left", list: "number", level: 1, number: 3 },
      { runs: [{ text: "Attendance" }], align: "left", list: "number", level: 1, number: 4 },
      { runs: [{ text: "more about it" }], align: "left", list: null, level: 1 },
      { runs: [{ text: "November", i: true }], align: "left", list: "bullet", level: 2 },
    ]);
    expect(textPlain(doc)).toBe("Welcome\nResults\nAttendance\nmore about it\nNovember");
  });

  it("keep a line break inside a paragraph", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] }] };
    expect(textPlain(doc)).toBe("a\nb");
  });

  it("are empty when nothing but spaces is typed", () => {
    expect(isTextEmpty(textFromLines([]))).toBe(true);
    expect(isTextEmpty(textFromLines([], { points: "bullet" }))).toBe(true);
    expect(isTextEmpty(textFromLines(["  "]))).toBe(true);
    expect(isTextEmpty(textFromLines(["Hi"]))).toBe(false);
    expect(textParagraphs(null)).toEqual([]);
  });

  it("made from plain lines pass the slide editor's check, as paragraphs or points with sub-points", () => {
    const paragraphs = textFromLines(["PTM", "Saturday"], { align: "center" });
    expect(checkSlideText(paragraphs).ok).toBe(true);
    expect(textParagraphs(paragraphs).map((p) => [p.align, p.list])).toEqual([
      ["center", null],
      ["center", null],
    ]);
    const points = textFromLines(["Results", "  Maths", "\tEnglish", "", "Annual Day"], { points: "bullet" });
    expect(checkSlideText(points).ok).toBe(true);
    expect(textParagraphs(points).map((p) => [p.runs[0]?.text, p.level])).toEqual([
      ["Results", 1],
      ["Maths", 2],
      ["English", 2],
      ["Annual Day", 1],
    ]);
    expect(checkSlideText(textFromLines([], { points: "number" })).ok).toBe(true);
  });
});

describe("a slide's title", () => {
  const box = (role: "title" | "body", lines: string[]) => ({ id: role, kind: "text" as const, role, x: 0, y: 0, w: 50, h: 20, size: 40, text: textFromLines(lines) });
  const slide = (boxes: Slide["boxes"]): Slide => ({ id: "s", layout: "title-points", boxes });

  it("is its title box's words on one line", () => {
    expect(slideTitle(slide([box("body", ["Points first"]), box("title", ["Annual", "  Day "])]))).toBe("Annual Day");
  });

  it("is null when the slide has no title box, or an empty one", () => {
    expect(slideTitle(slide([box("body", ["Only words"])]))).toBeNull();
    expect(slideTitle(slide([box("title", [])]))).toBeNull();
  });

  it("is cut at 80 characters", () => {
    expect(slideTitle(slide([box("title", ["x".repeat(120)])]))).toBe("x".repeat(80));
  });
});
