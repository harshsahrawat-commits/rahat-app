// The plain-text download (text.ts): the words, paragraphs and list items,
// tables as tab-separated rows, field chips in brackets, nothing else.

import { describe, expect, it } from "vitest";
import { circular, reportCard } from "./fixtures";
import { documentPlainText } from "./text";

describe("documentPlainText", () => {
  it("writes the circular's headings, paragraphs and lists, numbered and nested", () => {
    const text = documentPlainText(circular());
    expect(text.startsWith("Annual Sports Day 2026\n\nCircular number: NGPS/CIR/2026-27/041\nDate: 3 November 2026\n\nDear parents,\n\n")).toBe(true);
    expect(text).toContain(
      [
        "The day's order",
        "",
        "1. March past and the oath at 8:00 am",
        "2. Races by Class",
        "  1. Classes 1 to 3: 50 m and the sack race",
        "  2. Classes 4 to 8: 100 m and the relay",
        "3. Prize distribution at 11:30 am",
      ].join("\n"),
    );
    expect(text).toContain("• A water bottle with their name on it\n• A cap and sunscreen");
    expect(text).toContain("₹ 150");
    expect(text).toContain("प्रिय अभिभावक");
    expect(text.endsWith("Regards,\nThe Principal\n")).toBe(true);
  });

  it("writes a table one row a line, its cells apart by tabs, and a field chip as its label in brackets", () => {
    const text = documentPlainText(reportCard());
    expect(text).toContain("Name: [Child's name]\nClass and Section: [Section]");
    expect(text).toContain("Subject\tTerm 1\tGrade\nPeriodic test (20)\tHalf-yearly (80)\tTotal (100)\nEnglish\t18\t62\t80\tA2");
    expect(text).not.toContain("School crest");
  });

  it("numbers a list from its own start, and indents an item's second paragraph under its words", () => {
    const text = documentPlainText({
      type: "doc",
      content: [
        {
          type: "orderedList",
          attrs: { start: 4 },
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Fourth" }] }, { type: "paragraph", content: [{ type: "text", text: "More on it" }] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Fifth" }] }] },
          ],
        },
      ],
    });
    expect(text).toBe("4. Fourth\n   More on it\n5. Fifth\n");
  });

  it("writes the school's letterhead as its name and lines, and nothing for its place when there is none", () => {
    const body = { type: "doc", content: [{ type: "letterhead" }, { type: "paragraph", content: [{ type: "text", text: "Dear parents," }] }] };
    const letterhead = { preset: "centred" as const, name: "Dev Public School", lines: ["Sector 4, Rohini"], logo: null, boardLogo: null };
    expect(documentPlainText(body, letterhead)).toBe("Dev Public School\nSector 4, Rohini\n\nDear parents,\n");
    expect(documentPlainText(body)).toBe("Dear parents,\n");
  });

  it("is empty for a body that is not a document, or holds no words", () => {
    expect(documentPlainText(null)).toBe("");
    expect(documentPlainText({ type: "paragraph" })).toBe("");
    expect(documentPlainText({ type: "doc", content: [{ type: "pageBreak" }, { type: "horizontalRule" }] })).toBe("");
  });
});
