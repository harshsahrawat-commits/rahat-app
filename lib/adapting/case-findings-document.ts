/**
 * A case's file made into the document the general reader is given
 * (lib/adapting/document-reader.ts), for reading it into findings
 * (docs/adapting-plan.md, section 5.2, step 3; pull request A5): a PDF as it
 * is, with its pages counted; photos as the pages of one document, in the
 * order the case keeps them; a Word file as its words and tables in HTML,
 * each picture inside it named and left out, as the report card's reader
 * gives one (lib/adapting/propose.ts); a plain text file as its paragraphs.
 *
 * Everything here is worked out before the model is asked, so a file Rahat
 * cannot send (a PDF of more pages than one reading takes, one locked with a
 * password, a Word file with no words) is refused for free, with no reading
 * recorded.
 *
 * For the server only (pdf-lib, Mammoth and sharp).
 */

import { PDFDocument } from "@cantoo/pdf-lib";
import { documentHtml } from "@/lib/documents/editor/print-html";
import { documentText } from "@/lib/documents/editor/schema";
import { WORD_TYPE } from "@/lib/documents/reading/kinds";
import { readWord } from "@/lib/documents/reading/word";
import { FINDINGS_PDF_MAX_PAGES, FINDINGS_TEXT_MAX_CHARS, findingsMisfit } from "./case-findings";
import type { FetchedFile } from "./case-reading";
import type { CaseDocument } from "./document-reader";

/** Why a source's files cannot be given to the reader, found before anything is sent. */
export type FindingsDocumentProblem =
  /** Not files the reader takes (checked again here, as the screen offered it). */
  | "type"
  /** A Word file or a PDF that cannot be opened. */
  | "unreadable"
  /** A PDF locked with a password, which Anthropic's PDF support does not read. */
  | "locked"
  /** A Word or text file with no words in it. */
  | "empty"
  /** A PDF of more pages than one reading takes. */
  | "pages"
  /** A Word or text file longer than one reading takes. */
  | "long";

export type FindingsDocument = { ok: true; doc: CaseDocument } | { ok: false; problem: FindingsDocumentProblem; pages?: number };

/** A PDF's pages and whether it is locked; pages null when pdf-lib cannot open it, which leaves the model to try. */
export async function pdfPages(bytes: Uint8Array): Promise<{ pages: number | null; locked: boolean }> {
  try {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false });
    return { pages: pdf.getPageCount(), locked: pdf.isEncrypted };
  } catch {
    return { pages: null, locked: false };
  }
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

/** A plain text file's words as HTML paragraphs, a blank line parting two; a line break inside one is kept. */
export function textAsHtml(text: string): string {
  return text
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "")
    .map((p) => `<p>${p.replace(/[&<>]/g, (c) => ESCAPES[c]!).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

/**
 * The source's files as the reader's document, in the order the case keeps
 * them; or why not. The files are the case's own, checked against the
 * fingerprint the case recorded before they come here.
 */
export async function findingsDocument(files: readonly FetchedFile[]): Promise<FindingsDocument> {
  if (findingsMisfit(files.map((f) => ({ contentType: f.contentType, sizeBytes: f.bytes.byteLength }))) !== null) return { ok: false, problem: "type" };
  const first = files[0]!;
  if (first.contentType.startsWith("image/")) return { ok: true, doc: { kind: "photos", pages: files.map((f) => Buffer.from(f.bytes)) } };

  if (first.contentType === "application/pdf") {
    const { pages, locked } = await pdfPages(first.bytes);
    if (locked) return { ok: false, problem: "locked" };
    if (pages !== null && pages > FINDINGS_PDF_MAX_PAGES) return { ok: false, problem: "pages", pages };
    const data = Buffer.from(first.bytes);
    return { ok: true, doc: pages !== null && pages > 0 ? { kind: "pdf", data, pages } : { kind: "pdf", data } };
  }

  let html: string;
  if (first.contentType === WORD_TYPE) {
    const word = await readWord(first.bytes);
    if (!word.ok) return { ok: false, problem: word.problem === "too_large" ? "long" : "unreadable" };
    if (!documentText(word.body).trim()) return { ok: false, problem: "empty" };
    // The words and tables only: a picture inside the file would be thousands of letters of no use here.
    html = documentHtml(word.body).replace(/<img\b[^>]*>/g, "[picture]");
  } else {
    html = textAsHtml(new TextDecoder("utf-8").decode(first.bytes));
  }
  if (!html.trim()) return { ok: false, problem: "empty" };
  if (html.length > FINDINGS_TEXT_MAX_CHARS) return { ok: false, problem: "long" };
  return { ok: true, doc: { kind: "html", html } };
}
