/**
 * How Rahat shows an uploaded file inside the Workspace (the documents' core,
 * pull request 6; docs/documents-plan.md, "Reading files"), in words plain
 * enough for the page in the browser and the server alike: which reader each
 * kind of upload goes to, how much of a large file is shown, and the shape of
 * what the server's readers answer (lib/documents/reading/preview.ts).
 *
 * A PDF and a picture are shown by the browser from a ten-minute link: the
 * PDF through PDF.js (react-pdf), the picture as it is. A Word file is read
 * into Rahat's own blocks and shown as a Rahat document would be; an Excel
 * or CSV file as a table; a PowerPoint file as its slides with their words;
 * a text file as its words. The older Word, Excel and PowerPoint formats
 * (.doc, .xls, .ppt) are opened as they are. Viewing makes no model call,
 * and nothing inside a file is ever followed as an instruction.
 */

import type { UploadType } from "../rules";

export type ViewKind = "pdf" | "picture" | "word" | "sheet" | "slides" | "text" | "old";

const VIEW_KINDS: Record<UploadType, ViewKind> = {
  "application/pdf": "pdf",
  "image/jpeg": "picture",
  "image/png": "picture",
  "image/webp": "picture",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word",
  "application/msword": "old",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "sheet",
  "application/vnd.ms-excel": "old",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "slides",
  "application/vnd.ms-powerpoint": "old",
  "text/plain": "text",
  "text/csv": "sheet",
};

/** The reader an upload goes to; "old" for a kind Rahat does not read. */
export function viewKindOf(contentType: string): ViewKind {
  return Object.prototype.hasOwnProperty.call(VIEW_KINDS, contentType) ? VIEW_KINDS[contentType as UploadType] : "old";
}

/**
 * The kinds a browser shows in a tab of its own: a PDF, a picture and a text
 * file. Any other file (Word, Excel, CSV, PowerPoint and the older formats)
 * would only download from a new tab under its storage name and leave the tab
 * empty, so it is saved under its own name instead (#813).
 */
export function browserShows(kind: ViewKind): boolean {
  return kind === "pdf" || kind === "picture" || kind === "text";
}

/** The kinds the server reads; a PDF and a picture the browser shows itself. */
export function readOnServer(kind: ViewKind): kind is "word" | "sheet" | "slides" | "text" {
  return kind === "word" || kind === "sheet" || kind === "slides" || kind === "text";
}

/** A PDF becomes a Rahat document too, read in the person's own browser (lib/documents/reading/pdf.ts). */
export const PDF_TYPE = "application/pdf";

/** A Word file (.docx) becomes a Rahat document, read by the server. */
export const WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** An Excel (.xlsx) or CSV file becomes a Rahat sheet (lib/sheets/import.ts); the older .xls does not. */
export const EXCEL_UPLOAD_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const CSV_TYPE = "text/csv";
/** A PowerPoint file (.pptx) becomes a Rahat presentation (lib/slides/import.ts); the older .ppt does not. */
export const POWERPOINT_UPLOAD_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
export function isSheetUpload(contentType: string): boolean {
  return contentType === EXCEL_UPLOAD_TYPE || contentType === CSV_TYPE;
}

// How much of a large file is shown. The whole file is always one click away ("Open the file").
export const SHEETS_SHOWN = 10;
export const ROWS_SHOWN = 500;
export const COLUMNS_SHOWN = 40;
export const CELL_CHARS = 500;
export const SLIDES_SHOWN = 200;
export const LINES_PER_SLIDE = 80;
export const TEXT_CHARS = 200_000;
export const PDF_PAGES_SHOWN = 100;

export type SheetView = {
  name: string;
  /** The first rows, each as the words of its first cells. */
  rows: string[][];
  totalRows: number;
  totalColumns: number;
};

export type SlideView = { number: number; title: string | null; lines: string[] };

/** What Rahat's server reads from an upload, for the page to show. */
export type FilePreview =
  | {
      kind: "word";
      /** Rahat's own JSON, as the editor's schema writes it. */
      body: Record<string, unknown>;
      /** Pictures Rahat could not keep inside the document (too large, or a kind it does not keep). */
      picturesLeftOut: number;
    }
  | { kind: "sheet"; sheets: SheetView[]; moreSheets: number }
  | { kind: "slides"; slides: SlideView[]; moreSlides: number }
  | { kind: "text"; text: string; cut: boolean };

/** Why a file could not be shown: damaged or not what its name says, or too large to read here. */
export type PreviewProblem = "unreadable" | "too_large";
