// The printable page (page.ts) against the editor's page
// (components/documents/editor/editor.css): the same margins, type sizes and
// header-cell grey, so the PDF shows what the person saw; and the page
// carries its fonts inside it and asks nothing of the network.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FACE_CUTS } from "./print-fonts";
import { PAGE, pageCss, printablePage } from "./page";
import { SIGNATURES_PAGE } from "../signing/sizes";
import { DEVANAGARI_FACE, DOCUMENT_FONTS, printFaces } from "../fonts";

const editorCss = readFileSync("components/documents/editor/editor.css", "utf8");

/** The value of one property in the editor's rules for one selector. */
function editorValue(selector: string, property: string): string | undefined {
  const rules = editorCss.matchAll(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "g"));
  for (const rule of rules) {
    const value = rule[2]?.match(new RegExp(`(^|[;\\s])${property}:\\s*([^;]+);`))?.[2]?.trim();
    if (value) return value;
  }
  return undefined;
}

describe("the printed page", () => {
  it("has the editor page's margins, text size, line height, headings and header-cell grey", () => {
    expect(editorValue(".rahat-page", "padding")).toBe(PAGE.margin);
    expect(editorValue(".rahat-page", "font-size")).toBe(PAGE.fontSize);
    expect(editorValue(".rahat-page", "line-height")).toBe(PAGE.lineHeight);
    expect(editorValue(".rahat-page h1", "font-size")).toBe(PAGE.h1);
    expect(editorValue(".rahat-page h2", "font-size")).toBe(PAGE.h2);
    expect(editorValue(".rahat-page h3", "font-size")).toBe(PAGE.h3);
    expect(editorValue(".rahat-page th", "background")).toBe(PAGE.headerCell);
    const css = pageCss("tinos");
    expect(css).toContain(`@page { size: A4; margin: ${PAGE.margin}; }`);
    expect(css).toContain(`font-size: ${PAGE.fontSize};`);
    expect(css).toContain(`line-height: ${PAGE.lineHeight};`);
    expect(css).toContain(`background: ${PAGE.headerCell};`);
  });

  it("draws a signature place the size of a stamp on screen and on paper, with its dotted line where a stamp's rule sits", () => {
    const css = pageCss("tinos");
    expect(editorValue(".rahat-page .rahat-signature-box", "width")).toBe(`${SIGNATURES_PAGE.stampWidth}pt`);
    expect(editorValue(".rahat-page .rahat-signature-box", "height")).toBe(`${SIGNATURES_PAGE.stampHeight}pt`);
    expect(editorValue(".rahat-page .rahat-signature-box::before", "height")).toBe(`${SIGNATURES_PAGE.stampRule}pt`);
    expect(css).toContain(`width: ${SIGNATURES_PAGE.stampWidth}pt; height: ${SIGNATURES_PAGE.stampHeight}pt; max-width: 100%;`);
    expect(css).toContain(`height: ${SIGNATURES_PAGE.stampRule}pt; border-bottom: 0.6pt dotted #999;`);
  });

  it("is set in Rahat's twins only, never the real fonts, which stay off the server", () => {
    expect(pageCss("tinos")).toContain('font-family: "Rahat Doc Tinos", "Rahat Doc Devanagari", serif;');
    expect(pageCss("caladea")).toContain('font-family: "Rahat Doc Caladea", "Rahat Doc Tinos", "Rahat Doc Devanagari", serif;');
    for (const font of Object.keys(DOCUMENT_FONTS) as (keyof typeof DOCUMENT_FONTS)[]) {
      expect(pageCss(font)).not.toContain(DOCUMENT_FONTS[font].looksLike);
    }
  });

  it("carries every cut its font needs inside it, and nothing from the network", async () => {
    const html = await printablePage({ title: 'Fees <for> "8-B"', body: { type: "doc", content: [] }, font: "carlito" });
    expect(html).toContain("<title>Fees &lt;for&gt; &quot;8-B&quot;</title>");
    const faces = [...html.matchAll(/@font-face\{font-family:"([^"]+)";src:url\(data:font\/woff2;base64,[A-Za-z0-9+/=]+\)/g)].map((m) => m[1]);
    expect(faces).toEqual(printFaces("carlito").flatMap((face) => FACE_CUTS[face]!.map(() => face)));
    expect(faces.filter((f) => f === DEVANAGARI_FACE)).toHaveLength(2);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("names a file for every cut of every face, all of them built", () => {
    const built = new Set(
      readFileSync("scripts/fonts/build-document-fonts.py", "utf8")
        .match(/\("([a-z]+)", "Rahat Doc [^"]+"/g)!
        .map((m) => m.slice(2, m.indexOf('"', 2))),
    );
    for (const cuts of Object.values(FACE_CUTS)) {
      for (const cut of cuts) {
        expect(built.has(cut.file.split("-")[0]!)).toBe(true);
        expect(() => readFileSync(`fonts/documents/${cut.file}`)).not.toThrow();
        expect(editorCss).toContain(`fonts/documents/${cut.file}`);
      }
    }
  });
});
