/**
 * Each kind of working file made ready for Rahat's sort (./file-sort.ts;
 * docs/leaving-plan.md, Part 11). A Rahat document, sheet or presentation is
 * read as its words, an uploaded Word, Excel, CSV, PowerPoint or text file as
 * its words, and a PDF or a picture is sent as it is for Claude to read. The
 * words sent are the words a passage is checked against, so a sheet's row or
 * a slide's point reads the same in both places.
 *
 * The whole file is read, never the Workspace's on-screen preview or Rahat's
 * chat reads, which stop at a number of rows, slides or characters: a note
 * for another part can sit at the bottom of a long sheet, at the end of a long
 * cell, on a hidden tab or in a slide's speaker notes. A file whose words pass
 * what one sort takes (SORT_TEXT_MAX) is read only until they pass it, and the
 * sort then calls it too large, so it is not sure and goes as today, rather
 * than sorted on its first part only.
 *
 * null means Rahat cannot read the file (an older .doc, .xls or .ppt, a damaged
 * file, a file with no words): the sort is not asked, and the file is not sure,
 * so it goes as today. Server only.
 */

import type { CellValue } from "exceljs";
import { documentText } from "@/lib/documents/editor/schema";
import { CSV_TYPE, viewKindOf } from "@/lib/documents/reading/kinds";
import { textOf } from "@/lib/documents/reading/preview";
import { cellWords, eachCsvRow, openWorkbook } from "@/lib/documents/reading/sheet";
import { readSlideWords } from "@/lib/documents/reading/slides";
import { readWord } from "@/lib/documents/reading/word";
import { parseCellName } from "@/lib/sheets/address";
import { calculate } from "@/lib/sheets/calc";
import { formatValue } from "@/lib/sheets/format";
import { checkSheet, holdsContent } from "@/lib/sheets/model";
import { checkDeck } from "@/lib/slides/model";
import { readSlide, type ReadSlide } from "@/lib/slides/rahat";
import { SORT_TEXT_MAX, type SortInput } from "./file-sort";

/**
 * A file's words, line by line, gathered only until they pass what one sort
 * takes: past that the sort calls the file too large, so more is not needed.
 * A heading (a tab's name, a slide's number) is not a word of the file: a file
 * with headings and nothing else has no words.
 */
class Words {
  private lines: string[] = [];
  private chars = -1;
  private any = false;

  /** Whether the words already pass what one sort takes. */
  get full(): boolean {
    return this.chars > SORT_TEXT_MAX;
  }

  add(line: string, heading = false): void {
    if (this.full) return;
    this.lines.push(line);
    this.chars += line.length + 1;
    if (!heading && line.trim() !== "") this.any = true;
  }

  input(title: string): SortInput | null {
    return this.any ? { kind: "text", title, text: this.lines.join("\n") } : null;
  }
}

/** A file's words as a sort input, or null when it has none. */
function words(title: string, text: string): SortInput | null {
  return text.trim() === "" ? null : { kind: "text", title, text };
}

/** A row's cells in one line, split by " | ", the empty ones left out. */
const rowLine = (cells: readonly string[]) =>
  cells
    .map((c) => c.trim())
    .filter((c) => c !== "")
    .join(" | ");

function sheetWords(title: string, body: unknown): SortInput | null {
  const checked = checkSheet(body);
  if (!checked.ok) return null;
  const sheet = checked.sheet;
  const values = calculate(sheet);
  const out = new Words();
  for (const tab of sheet.tabs) {
    // Cells back into rows, left to right, as a person reads the sheet, each
    // as it shows on the page and never cut short.
    const rows = new Map<number, { col: number; shows: string }[]>();
    for (const [address, cell] of Object.entries(tab.cells)) {
      const at = parseCellName(address);
      if (!at || !holdsContent(cell)) continue;
      const row = rows.get(at.row) ?? [];
      row.push({ col: at.col, shows: formatValue(values.get(tab.id)?.get(address) ?? null, cell.s?.nf) });
      rows.set(at.row, row);
    }
    out.add(`Tab "${tab.name}"`, true);
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      out.add(rowLine(rows.get(r)!.sort((a, b) => a.col - b.col).map((c) => c.shows)));
    }
    for (const chart of tab.charts ?? []) out.add(`Chart: ${chart.title ?? chart.type}`, true);
    out.add("", true);
  }
  return out.input(title);
}

function slideLines(s: ReadSlide, out: Words): void {
  out.add(`Slide ${s.slide}`, true);
  for (const box of s.boxes) {
    if (box.kind === "title" || box.kind === "subtitle" || box.kind === "words") box.lines.forEach((l) => out.add(l));
    else if (box.kind === "table") box.rows.forEach((r) => out.add(rowLine(r)));
    else if (box.kind === "picture" && box.shows) out.add(`Picture: ${box.shows}`);
    else if (box.kind === "chart" && !("empty" in box) && box.title) out.add(`Chart: ${box.title}`);
  }
  if (s.notes) out.add(`Speaker notes: ${s.notes}`);
  out.add("", true);
}

function deckWords(title: string, body: unknown): SortInput | null {
  const checked = checkDeck(body);
  if (!checked.ok) return null;
  const out = new Words();
  checked.deck.slides.forEach((slide, i) => slideLines(readSlide(slide, i + 1), out));
  return out.input(title);
}

/** A document, sheet or presentation made in Rahat, from its saved body. */
export function rahatFileInput(title: string, kind: "document" | "sheet" | "slides", body: unknown): SortInput | null {
  if (kind === "sheet") return sheetWords(title, body);
  if (kind === "slides") return deckWords(title, body);
  return words(title, documentText(body));
}

/** An uploaded Excel file: every tab, hidden ones too, every row and column, each cell in full. */
async function excelWords(title: string, file: Uint8Array): Promise<SortInput | null> {
  const book = await openWorkbook(file);
  if (!book) return null;
  const out = new Words();
  for (const ws of book.worksheets) {
    out.add(`Tab "${ws.name}"`, true);
    ws.eachRow({ includeEmpty: false }, (row) => {
      if (out.full) return;
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        // A merged cell's words belong to its first cell only.
        if (!(cell.isMerged && cell.master.address !== cell.address)) cells.push(cellWords(cell.value as CellValue));
      });
      out.add(rowLine(cells));
    });
    out.add("", true);
  }
  return out.input(title);
}

function csvWords(title: string, file: Uint8Array): SortInput | null {
  const out = new Words();
  return eachCsvRow(file, (row) => out.add(rowLine(row))) ? out.input(title) : null;
}

/** An uploaded PowerPoint file: every slide and line, with its speaker notes. */
function powerPointWords(title: string, file: Uint8Array): SortInput | null {
  const slides = readSlideWords(file);
  if (!slides) return null;
  const out = new Words();
  for (const s of slides) {
    out.add(`Slide ${s.number}`, true);
    if (s.title) out.add(s.title);
    s.lines.forEach((l) => out.add(l));
    if (s.notes.length > 0) out.add(`Speaker notes: ${s.notes.join("\n")}`);
    out.add("", true);
  }
  return out.input(title);
}

/** An uploaded file, from its bytes and the type it was saved with. */
export async function uploadInput(title: string, file: Uint8Array, contentType: string): Promise<SortInput | null> {
  const kind = viewKindOf(contentType);
  if (kind === "pdf") return { kind: "pdf", title, data: Buffer.from(file) };
  if (kind === "picture") return { kind: "picture", title, data: Buffer.from(file) };
  if (kind === "word") {
    const read = await readWord(file);
    return read.ok ? words(title, documentText(read.body)) : null;
  }
  if (kind === "sheet") return contentType === CSV_TYPE ? csvWords(title, file) : excelWords(title, file);
  if (kind === "slides") return powerPointWords(title, file);
  if (kind === "text") {
    const text = textOf(file);
    return text === null ? null : words(title, text);
  }
  // An older .doc, .xls or .ppt.
  return null;
}
