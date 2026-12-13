/**
 * A leaver's handover package as a printable A4 page (L16d of
 * docs/leaving-plan.md, Part 10; check 9 of the plan Harsh approved on 3
 * December 2026), which GET /api/handover/<staff id>/pdf prints with headless
 * Chromium (lib/documents/print/pdf.ts). It holds exactly what the package
 * page shows the person who downloads it: Mr Verma's PDF holds his two parts,
 * the admin's all six, each with who took it, her note, and what it holds
 * (./handover-contents.ts), then the working files passed to them.
 *
 * Every word on it comes from the database (names, notes, titles), so all of
 * it is escaped. A book list's page links last ten minutes, so the PDF says
 * how many pages the list has and leaves the links to the page.
 */

import { printStack } from "@/lib/documents/fonts";
import { printFontFaces } from "@/lib/documents/print/print-fonts";
import type { HoldItem } from "./handover-contents";
import { HANDOVER_WORDS as W } from "./handover-package";

const FONT = "arimo" as const;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export type PrintedPart = { title: string; takers: string[]; note: string | null; contents: HoldItem[] };

export type PrintedHandover = {
  school: string;
  leaverName: string;
  intro: string;
  parts: PrintedPart[];
  /** The working files passed to the person, by title; null when the files section is not theirs to see. */
  files: string[] | null;
  /** The line the page shows under the list (handoverFilesLine()): whom her files are with, for the admin, or that none were passed. */
  filesLine: string | null;
  /** The day the PDF was made, in words. */
  madeOn: string;
};

/** The PDF's title, also its file's name: "Sunita Gupta's handover". */
export function handoverTitle(d: Pick<PrintedHandover, "leaverName">): string {
  return W.heading(d.leaverName.trim());
}

/** A line that only opens a page elsewhere (a book list's page) means nothing on paper. */
function printable(item: HoldItem) {
  return item.lines.filter((l) => !l.href || l.href.startsWith("/"));
}

function itemHtml(item: HoldItem): string {
  const lines = printable(item);
  const body = lines.length === 0 ? `<p class="empty">${escape(item.empty)}</p>` : `<ul>${lines.map((l) => `<li>${escape(l.text)}</li>`).join("")}</ul>`;
  return `<section class="item"><h3>${escape(item.heading)}</h3>${body}</section>`;
}

function partHtml(p: PrintedPart): string {
  return `<section class="part">
<h2>${escape(p.title)}</h2>
${p.takers.map((t) => `<p class="taker">${escape(t)}</p>`).join("")}
<p class="note-label">${escape(W.printNote)}</p>
<p class="note">${escape(p.note ?? W.noNote)}</p>
${p.contents.map(itemHtml).join("\n")}
</section>`;
}

/** The whole page, given the @font-face rules it carries. */
export function handoverHtml(d: PrintedHandover, faces: string): string {
  const files =
    d.files === null
      ? ""
      : `<section class="part"><h2>${escape(W.files)}</h2>${
          (d.files.length > 0 ? `<ul>${d.files.map((f) => `<li>${escape(f)}</li>`).join("")}</ul>` : "") +
          (d.filesLine ? `<p class="empty">${escape(d.filesLine)}</p>` : "")
        }</section>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(handoverTitle(d))}</title>
<style>
${faces}
@page { size: A4; margin: 18mm; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: ${printStack(FONT)}; font-size: 10.5pt; line-height: 1.4; color: #000; }
.school { font-size: 13pt; font-weight: 700; margin: 0; }
h1 { font-size: 20pt; font-weight: 700; margin: 4pt 0 6pt; }
.intro { margin: 0 0 14pt; }
.part { border-top: 1.5pt solid #000; padding-top: 8pt; margin: 0 0 14pt; }
h2 { font-size: 14pt; font-weight: 700; margin: 0 0 2pt; break-after: avoid; }
h3 { font-size: 11pt; font-weight: 700; margin: 8pt 0 2pt; break-after: avoid; }
.taker { margin: 0; color: #333; }
.note-label { margin: 8pt 0 0; font-weight: 700; }
.note { margin: 0; white-space: pre-line; }
ul { margin: 0; padding-left: 14pt; }
li { margin: 0 0 1pt; break-inside: avoid; }
.empty { margin: 0; color: #444; }
.foot { margin-top: 18pt; font-size: 9pt; color: #444; }
</style>
</head>
<body>
<p class="school">${escape(d.school)}</p>
<h1>${escape(handoverTitle(d))}</h1>
<p class="intro">${escape(d.intro)}</p>
${d.parts.map(partHtml).join("\n")}
${files}
<p class="foot">${escape(W.printMade(d.madeOn))}</p>
</body>
</html>`;
}

/** The page ready for printPdf(), with its fonts inside it. */
export async function printableHandover(d: PrintedHandover): Promise<string> {
  return handoverHtml(d, await printFontFaces(FONT));
}
