/**
 * Each kind of working file made ready for Rahat's sort (./file-sort.ts;
 * docs/leaving-plan.md, Part 11). A Rahat document, sheet or presentation is
 * read as its words, an uploaded Word, Excel, CSV, PowerPoint or text file as
 * the words the Workspace's own readers give (lib/documents/reading/preview.ts),
 * and a PDF or a picture is sent as it is for Claude to read. The words sent
 * are the words a passage is checked against, so a sheet's row or a slide's
 * point reads the same in both places.
 *
 * null means Rahat cannot read the file (an older .doc, .xls or .ppt, a damaged
 * file, a file with no words): the sort is not asked, and the file is not sure,
 * so it goes as today. Server only.
 */

import { documentText } from "@/lib/documents/editor/schema";
import { previewOf } from "@/lib/documents/reading/preview";
import { viewKindOf } from "@/lib/documents/reading/kinds";
import { parseCellName } from "@/lib/sheets/address";
import { checkSheet } from "@/lib/sheets/model";
import { readSheet } from "@/lib/sheets/rahat";
import { checkDeck } from "@/lib/slides/model";
import { readDeck, type ReadSlide } from "@/lib/slides/rahat";
import { SORT_TEXT_MAX, type SortInput } from "./file-sort";

/** A file's words as a sort input, or null when it has none. */
function words(title: string, text: string): SortInput | null {
  return text.trim() === "" ? null : { kind: "text", title, text };
}

/** A table's rows, one line each, its cells split by " | ". */
const rowLines = (rows: readonly (readonly string[])[]) => rows.map((r) => r.join(" | ").trim()).filter((l) => l !== "");

function sheetWords(sheet: unknown): string | null {
  const checked = checkSheet(sheet);
  if (!checked.ok) return null;
  const read = readSheet(checked.sheet, null, SORT_TEXT_MAX);
  if (!read) return null;
  const lines: string[] = [];
  for (const tab of read.tabs) {
    // Cells back into rows, left to right, as a person reads the sheet.
    const rows = new Map<number, { col: number; shows: string }[]>();
    for (const [address, cell] of Object.entries(tab.cells)) {
      const at = parseCellName(address);
      if (!at) continue;
      const row = rows.get(at.row) ?? [];
      row.push({ col: at.col, shows: typeof cell === "string" ? cell : cell.shows });
      rows.set(at.row, row);
    }
    lines.push(`Tab "${tab.name}"`);
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      lines.push(rows.get(r)!.sort((a, b) => a.col - b.col).map((c) => c.shows).join(" | "));
    }
    for (const chart of tab.charts ?? []) lines.push(`Chart: ${chart.title ?? chart.type}`);
    lines.push("");
  }
  return lines.join("\n");
}

function slideWords(s: ReadSlide): string[] {
  const lines = [`Slide ${s.slide}`];
  for (const box of s.boxes) {
    if (box.kind === "title" || box.kind === "subtitle" || box.kind === "words") lines.push(...box.lines);
    else if (box.kind === "table") lines.push(...rowLines(box.rows));
    else if (box.kind === "picture" && box.shows) lines.push(`Picture: ${box.shows}`);
    else if (box.kind === "chart" && !("empty" in box)) lines.push(`Chart: ${box.title ?? box.type}`);
  }
  if (s.notes) lines.push(`Speaker notes: ${s.notes}`);
  return lines;
}

function deckWords(deck: unknown): string | null {
  const checked = checkDeck(deck);
  if (!checked.ok) return null;
  const read = readDeck(checked.deck, null, SORT_TEXT_MAX);
  if (!read) return null;
  return read.slides.flatMap((s) => [...slideWords(s), ""]).join("\n");
}

/** A document, sheet or presentation made in Rahat, from its saved body. */
export function rahatFileInput(title: string, kind: "document" | "sheet" | "slides", body: unknown): SortInput | null {
  const text = kind === "document" ? documentText(body) : kind === "sheet" ? sheetWords(body) : deckWords(body);
  return text === null ? null : words(title, text);
}

/** An uploaded file, from its bytes and the type it was saved with. */
export async function uploadInput(title: string, file: Uint8Array, contentType: string): Promise<SortInput | null> {
  const kind = viewKindOf(contentType);
  if (kind === "pdf") return { kind: "pdf", title, data: Buffer.from(file) };
  if (kind === "picture") return { kind: "picture", title, data: Buffer.from(file) };
  if (kind === "old") return null;
  const read = await previewOf(file, contentType);
  if (!read.ok) return null;
  const p = read.preview;
  if (p.kind === "word") return words(title, documentText(p.body));
  if (p.kind === "text") return words(title, p.text);
  if (p.kind === "sheet") return words(title, p.sheets.flatMap((s) => [`Tab "${s.name}"`, ...rowLines(s.rows), ""]).join("\n"));
  return words(title, p.slides.flatMap((s) => [`Slide ${s.number}`, ...(s.title ? [s.title] : []), ...s.lines, ""]).join("\n"));
}
