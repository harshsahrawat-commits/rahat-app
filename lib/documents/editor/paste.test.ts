import { describe, expect, it } from "vitest";
import { cleanWordHtml, isWordHtml } from "./paste";

/**
 * Paste from Word: its typed bullets and numbers become real lists, nested
 * by level, and Word's own tags and comments go. Google Docs' HTML, and any
 * other, passes as it is.
 */

// As Word 365 puts a list on the clipboard (trimmed to what matters).
const word = (items: [level: number, marker: string, text: string][]) =>
  `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p.MsoNormal{margin:0}</style></head><body>` +
  `<!--StartFragment--><p class=MsoNormal>Before the list<o:p></o:p></p>` +
  items
    .map(
      ([level, marker, text]) =>
        `<p class=MsoListParagraphCxSpMiddle style='text-indent:-18.0pt;mso-list:l0 level${level} lfo1'>` +
        `<![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>` +
        `${text}<o:p></o:p></p>`,
    )
    .join("\n") +
  `<p class=MsoNormal>After the list<o:p></o:p></p><!--EndFragment--></body></html>`;

describe("cleanWordHtml", () => {
  it("knows Word's HTML from anything else", () => {
    expect(isWordHtml(word([[1, "·", "x"]]))).toBe(true);
    expect(isWordHtml(`<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><ul><li>x</li></ul></b>`)).toBe(false);
  });

  it("turns typed bullets into a real bulleted list, keeping the paragraphs around it", () => {
    const html = cleanWordHtml(word([[1, "·", "Bring the report card"], [1, "·", "Come by 9:30"]]));
    expect(html).toContain("<ul><li><p>Bring the report card</p></li><li><p>Come by 9:30</p></li></ul>");
    expect(html).toContain("Before the list");
    expect(html).toContain("After the list");
    expect(html).not.toMatch(/o:p|mso-list:Ignore|<style|StartFragment|supportLists/);
  });

  it("turns typed numbers into a numbered list, and nests by level", () => {
    const html = cleanWordHtml(
      word([
        [1, "1.", "Term 1"],
        [2, "a)", "Unit test"],
        [2, "b)", "Half-yearly"],
        [1, "2.", "Term 2"],
        [2, "o", "Annual"],
      ]),
    );
    expect(html).toContain(
      "<ol><li><p>Term 1</p><ol><li><p>Unit test</p></li><li><p>Half-yearly</p></li></ol></li><li><p>Term 2</p><ul><li><p>Annual</p></li></ul></li></ol>",
    );
  });

  it("starts a new list when a numbered list follows a bulleted one at the same level", () => {
    const html = cleanWordHtml(word([[1, "·", "A"], [1, "1.", "B"]]));
    expect(html).toContain("<ul><li><p>A</p></li></ul><ol><li><p>B</p></li></ol>");
  });

  it("passes other HTML as it is", () => {
    const google = `<b style="font-weight:normal;" id="docs-internal-guid-1"><ul><li><p>x</p></li></ul></b>`;
    expect(cleanWordHtml(google)).toBe(google);
  });
});
