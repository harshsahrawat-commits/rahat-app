/**
 * What the Workspace shows of an uploaded file that the browser cannot show
 * by itself (the documents' core, pull request 6): a Word file as a Rahat
 * document would look, an Excel or CSV file as a table, a PowerPoint file as
 * its slides' words, a text file as its words. The download route's twin,
 * app/api/documents/[documentId]/preview/route.ts, reads the file and calls
 * this; a PDF and a picture are shown by the browser from a ten-minute link
 * (lib/documents/reading/kinds.ts). Server only.
 */

import { TEXT_CHARS, viewKindOf, type FilePreview, type PreviewProblem } from "./kinds";
import { readCsv, readExcel } from "./sheet";
import { readSlides } from "./slides";
import { readWord } from "./word";

export type PreviewReading = { ok: true; preview: FilePreview } | { ok: false; problem: PreviewProblem };

/**
 * A text file's words, all of them: UTF-8, or UTF-16 when it starts with that
 * mark, as Windows' Notepad may save it; null when it is not text.
 */
export function textOf(file: Uint8Array): string | null {
  let text: string;
  if (file[0] === 0xff && file[1] === 0xfe) text = new TextDecoder("utf-16le").decode(file.subarray(2));
  else if (file[0] === 0xfe && file[1] === 0xff) text = new TextDecoder("utf-16be").decode(file.subarray(2));
  else text = new TextDecoder("utf-8").decode(file);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  // A file full of nothing characters is not text, whatever its name says.
  return text.includes("\u0000") ? null : text;
}

/** A text file's words, as many as the Workspace shows. */
export function readText(file: Uint8Array): PreviewReading {
  const text = textOf(file);
  if (text === null) return { ok: false, problem: "unreadable" };
  const cut = text.length > TEXT_CHARS;
  return { ok: true, preview: { kind: "text", text: cut ? text.slice(0, TEXT_CHARS) : text, cut } };
}

export async function previewOf(file: Uint8Array, contentType: string): Promise<PreviewReading> {
  const kind = viewKindOf(contentType);
  if (kind === "word") {
    const read = await readWord(file);
    return read.ok ? { ok: true, preview: { kind: "word", body: read.body, picturesLeftOut: read.picturesLeftOut } } : read;
  }
  if (kind === "sheet") {
    const read = contentType === "text/csv" ? readCsv(file) : await readExcel(file);
    return read.ok ? { ok: true, preview: { kind: "sheet", sheets: read.sheets, moreSheets: read.moreSheets } } : read;
  }
  if (kind === "slides") {
    const read = readSlides(file);
    return read.ok ? { ok: true, preview: { kind: "slides", slides: read.slides, moreSlides: read.moreSlides } } : read;
  }
  if (kind === "text") return readText(file);
  // A PDF, a picture and the older formats are not read here.
  return { ok: false, problem: "unreadable" };
}
