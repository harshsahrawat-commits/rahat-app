import { describe, expect, it } from "vitest";
import { documentHtml } from "./print-html";
import { CREST, reportCard } from "../print/fixtures";

/** A Rahat document's blocks as HTML for printing (print-html.ts). */

const doc = (...content: unknown[]) => ({ type: "doc", content });
const p = (...content: unknown[]) => ({ type: "paragraph", content });

describe("documentHtml", () => {
  it("prints the blocks as the editor draws them: headings, marks, alignment, merged cells, column widths, pictures", () => {
    const html = documentHtml(reportCard());
    expect(html).toContain('<p data-id="');
    expect(html).toContain('style="text-align: center"><strong>Holistic Progress Card, Term 1, 2026-27</strong>');
    expect(html).toMatch(/<h2[^>]*>Scholastic areas<\/h2>/);
    expect(html).toContain('<th rowspan="2"');
    expect(html).toContain('<th colspan="3">');
    expect(html).toContain('<col style="width: 180px"/>');
    expect(html).toContain(`src="${CREST}"`);
    expect(html).toContain('width="64"');
  });

  it("starts a new page at a page break, prints a field chip's label in brackets, and leaves the letterhead's and footer's places empty", () => {
    const html = documentHtml(
      doc(
        { type: "letterhead" },
        p({ type: "text", text: "Name: " }, { type: "field", attrs: { key: "child.name", label: "Child's name" } }),
        { type: "pageBreak" },
        { type: "issueFooter" },
      ),
    );
    expect(html).toContain('<span class="rahat-field">[Child&#39;s name]</span>');
    expect(html).toContain('<div class="rahat-page-break"></div>');
    expect(html).not.toContain("Page break");
    expect(html).not.toContain("letterhead");
    expect(html).not.toContain("Number, date and verification code");
  });

  it("prints the school's letterhead in its place when one is given", () => {
    const letterhead = { preset: "logo_left" as const, name: "Dev Public School", lines: ["Sector 4, Rohini"], logo: CREST, boardLogo: null };
    const html = documentHtml(doc({ type: "letterhead" }, p({ type: "text", text: "Dear parents," })), { letterhead });
    expect(html.startsWith('<div class="rahat-lh rahat-lh-left"><img class="rahat-lh-logo"')).toBe(true);
    expect(html.indexOf("Dev Public School")).toBeLessThan(html.indexOf("Dear parents,"));
  });

  it("escapes the words, so typed markup prints as words", () => {
    const html = documentHtml(doc(p({ type: "text", text: '<script>alert("x")</script> & <img src=x>' })));
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("prints nothing for a body that is not a Rahat document, or holds what the schema does not know", () => {
    expect(documentHtml(null)).toBe("");
    expect(documentHtml({ type: "paragraph" })).toBe("");
    expect(documentHtml(doc({ type: "iframe", attrs: { src: "https://example.com" } }))).toBe("");
    // A picture from a web address is never fetched.
    expect(documentHtml(doc({ type: "image", attrs: { src: "https://example.com/x.png" } }))).toBe("");
  });
});
