/**
 * The printable A4 page of a Rahat document (the documents' core, pull
 * request 5): the document's blocks (lib/documents/editor/print-html.ts) in
 * the school's document font, styled as the editor's page is
 * (components/documents/editor/editor.css), so the PDF shows what the person
 * saw: 20 mm margins, 12 pt text with the same headings, lists and thin black
 * table rules. page.test.ts holds the two style sheets together.
 *
 * What differs from the screen is only what paper needs: the page break
 * starts a new page, a field chip prints as plain words, the text is black,
 * a table row never splits across two pages, a heading never ends a page
 * with its text on the next, and a signature place is an empty place with a
 * dotted line, never split across two pages.
 */

import { documentHtml } from "../editor/print-html";
import { printStack, type DocumentFont } from "../fonts";
import { LETTERHEAD_CSS, type LetterheadView } from "../look";
import { SIGNATURES_PAGE } from "../signing/sizes";
import { printFontFaces } from "./print-fonts";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** The page's measurements and type, shared with the editor's page (page.test.ts). */
export const PAGE = {
  margin: "20mm",
  fontSize: "12pt",
  lineHeight: "1.4",
  h1: "20pt",
  h2: "16pt",
  h3: "13pt",
  headerCell: "#F2F2F2",
} as const;

export function pageCss(font: DocumentFont): string {
  return `
@page { size: A4; margin: ${PAGE.margin}; }
html, body { margin: 0; padding: 0; background: #fff; }
body {
  font-family: ${printStack(font)};
  font-size: ${PAGE.fontSize};
  line-height: ${PAGE.lineHeight};
  color: #000;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.rahat-page-content { white-space: pre-wrap; word-wrap: break-word; }
p { margin: 0 0 0.6em; }
h1, h2, h3 { font-family: inherit; font-weight: 700; line-height: 1.25; margin: 0.9em 0 0.4em; break-after: avoid; }
h1 { font-size: ${PAGE.h1}; }
h2 { font-size: ${PAGE.h2}; }
h3 { font-size: ${PAGE.h3}; }
ul, ol { margin: 0 0 0.6em; padding-left: 1.6em; }
ul { list-style: disc; }
ol { list-style: decimal; }
li > p { margin: 0 0 0.2em; }
hr { border: none; border-top: 1px solid currentColor; margin: 1em 0; }
strong { font-weight: 700; }
table { border-collapse: collapse; table-layout: fixed; width: 100%; margin: 0 0 0.8em; }
td, th { border: 1px solid currentColor; padding: 4px 6px; vertical-align: top; min-width: 2em; }
th { font-weight: 700; text-align: left; background: ${PAGE.headerCell}; }
td > p, th > p { margin: 0; }
/* An empty line keeps one line's height, as on the editor's page, where
   ProseMirror puts a line break inside every empty block. Without it a blank
   line left for spacing, or an empty table row, shrinks to nothing on paper. */
p:empty, h1:empty, h2:empty, h3:empty { min-height: 1lh; }
tr { break-inside: avoid; }
img.rahat-picture { display: block; max-width: 100%; height: auto; margin: 0.4em 0; }
.rahat-page-break { break-after: page; height: 0; margin: 0; }
.rahat-signature-place { margin: 0.6em 0; break-inside: avoid; line-height: 0; }
.rahat-signature-box { display: inline-block; box-sizing: border-box; width: ${SIGNATURES_PAGE.stampWidth}pt; height: ${SIGNATURES_PAGE.stampHeight}pt; max-width: 100%; vertical-align: top; }
.rahat-signature-box::before { content: ""; display: block; box-sizing: border-box; height: ${SIGNATURES_PAGE.stampRule}pt; border-bottom: 0.6pt dotted #999; }
`;
}

/**
 * The whole printable page, ready for the PDF printer, with the school's
 * letterhead where the document places it. An issued document leaves `strip`
 * (a length) free at the bottom of every page for the strip Chromium prints
 * there (lib/documents/issue-print.ts).
 */
export async function printablePage(d: {
  title: string;
  body: unknown;
  font: DocumentFont;
  letterhead?: LetterheadView | null;
  strip?: string;
  /** Printed for signing: each signature place is its numbered link (lib/documents/signing/places.ts). */
  signing?: boolean;
}): Promise<string> {
  const faces = await printFontFaces(d.font);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(d.title)}</title>
<style>
${faces}
${pageCss(d.font)}
${d.strip ? `@page { margin-bottom: ${d.strip}; }` : ""}
${LETTERHEAD_CSS}
</style>
</head>
<body><div class="rahat-page-content">${documentHtml(d.body, { letterhead: d.letterhead, signing: d.signing === true })}</div></body>
</html>`;
}
