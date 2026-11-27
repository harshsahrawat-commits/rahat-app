/**
 * A school's own document or photo read into findings for its case file
 * (capability 6; docs/adapting-plan.md, section 5.2, step 3; pull request A5):
 * the plain half between the general reader (lib/adapting/document-reader.ts,
 * N5) and the case's findings (case_findings). Which files the reader takes,
 * the rows a reading adds, which earlier findings a new reading strikes, and a
 * correction the Rahat team types, checked.
 *
 * A finding is kept in the case the moment Rahat reads it, with the sentence
 * and the kind as Rahat read them, and the team corrects or strikes it by
 * hand beside the original (the database keeps Rahat's own words beside each
 * correction, read_sentence and read_kind, and stamps who corrected it).
 * Nothing at the school changes: the findings become the week-two plan (A11)
 * and are applied only after the heads' go-ahead.
 *
 * Plain enough for the page in the browser and for the server alike: no
 * Supabase, no model, no file is opened here.
 */

import { UPLOAD_MAX_BYTES } from "@/lib/documents/rules";
import { WORD_TYPE } from "@/lib/documents/reading/kinds";
import type { ReadableFile } from "./case-reading";

/** The case file's four kinds of statement (section 5.1). */
export const FINDING_KINDS = ["written_policy", "practice", "preference", "wish"] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

export function isFindingKind(value: unknown): value is FindingKind {
  return typeof value === "string" && (FINDING_KINDS as readonly string[]).includes(value);
}

/** Photos of one paper read as one document; more is several documents. */
export const MAX_PHOTOS = 20;

/**
 * The most pages of a PDF one reading takes. Anthropic's PDF support takes up
 * to 100 pages in a request whose context window is under a million tokens
 * (platform.claude.com, "PDF support", read 24 November 2026); a longer
 * handbook is uploaded in parts until a reading in parts is built (issue #1028).
 */
export const FINDINGS_PDF_MAX_PAGES = 100;

/**
 * The most characters of a Word or text file's words one reading takes:
 * about a hundred thousand tokens, well inside the model's window with room
 * for the instructions and the answer.
 */
export const FINDINGS_TEXT_MAX_CHARS = 400_000;

/** The pictures the reader takes, as every picture upload of the case takes them. HEIC is its own later pull request. */
export const FINDINGS_PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const isPicture = (type: string) => (FINDINGS_PICTURE_TYPES as readonly string[]).includes(type);

/** The one-file kinds the reader takes: a PDF, a Word file and a plain text file. */
const ONE_FILE_TYPES: readonly string[] = ["application/pdf", WORD_TYPE, "text/plain"];

/** Why the reader cannot read a source's files; null when it can. */
export type FindingsMisfit =
  /** The source has no file. */
  | "none"
  /** A kind of file it does not take: a sheet, a slide deck, an old Word file. */
  | "type"
  /** Larger than the case's upload takes. */
  | "size"
  /** More photos than one reading reads as one document. */
  | "pages"
  /** A PDF, a Word file or a text file with other files beside it. */
  | "several";

/**
 * Whether the general reader can read these files, by their kind, size and
 * number alone: one PDF, one Word (.docx) or text file, or one to twenty
 * photos read in their order as the pages of one document. The server looks
 * at the bytes again before anything is sent.
 */
export function findingsMisfit(files: readonly ReadableFile[]): FindingsMisfit | null {
  if (files.length === 0) return "none";
  if (files.every((f) => isPicture(f.contentType))) {
    if (files.length > MAX_PHOTOS) return "pages";
    return files.some((f) => f.sizeBytes > UPLOAD_MAX_BYTES) ? "size" : null;
  }
  if (files.length > 1) return "several";
  const file = files[0]!;
  if (!ONE_FILE_TYPES.includes(file.contentType)) return "type";
  return file.sizeBytes > UPLOAD_MAX_BYTES ? "size" : null;
}

/** Words compared as a reader compares them: one kind of space, quotes and dashes alike, any case. */
export function comparable(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// ─── the rows a reading adds ─────────────────────────────────────────────────

/** A finding as case_findings is read, as far as this page and the reading need. */
export type FindingRead = {
  id: string;
  source_id: string;
  page: number | null;
  kind: string;
  sentence: string;
  words: string;
  unsure: string | null;
  read_sentence: string;
  read_kind: string;
  corrected_at: string | null;
  struck_at: string | null;
  added_at: string;
};

/** A finding of a reading, as the reader gives it after its code checked it (lib/adapting/document-reader.ts, Finding). */
export type ReadFinding = { page: number | null; kind: FindingKind; sentence: string; words: string; unsure: string | null };

/** The case's limits on a finding's words, as case_findings checks them. */
export const SENTENCE_MAX = 2000;
export const WORDS_MAX = 8000;
export const UNSURE_MAX = 2000;

const CUT = "…";
/** Said beside a quote the case had to shorten: the document's words as written are in the original. */
export const WORDS_CUT = "The document's words were too long to keep whole here; read them in the original.";

/** Text cut to the case's limit, with a mark where it was cut; unchanged when it fits. */
function within(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - CUT.length).trimEnd()}${CUT}`;
}

/**
 * The rows a new reading adds to the case's findings, in the document's
 * order: each as the reader gave it, within the case's limits (a quote too
 * long to keep is cut and marked for a person's eye). A finding that says
 * again what the team already corrected (the same page and the same
 * sentence as Rahat first read it) is left out, so reading a document again
 * never brings back beside a correction the words it corrected; `repeated`
 * counts them.
 */
export function findingRows(findings: readonly ReadFinding[], standing: readonly FindingRead[]): { rows: ReadFinding[]; repeated: number } {
  const corrected = new Set(standing.filter((f) => f.struck_at === null && f.corrected_at !== null).map((f) => `${f.page ?? 0}|${comparable(f.read_sentence)}`));
  const rows: ReadFinding[] = [];
  let repeated = 0;
  for (const f of findings) {
    if (corrected.has(`${f.page ?? 0}|${comparable(f.sentence)}`)) {
      repeated += 1;
      continue;
    }
    const wordsCut = f.words.length > WORDS_MAX;
    const notes = [f.unsure, wordsCut ? WORDS_CUT : null].filter((n): n is string => n !== null && n.trim() !== "");
    rows.push({
      page: f.page,
      kind: f.kind,
      sentence: within(f.sentence, SENTENCE_MAX),
      words: within(f.words, WORDS_MAX),
      unsure: notes.length > 0 ? within(notes.join(" "), UNSURE_MAX) : null,
    });
  }
  return { rows, repeated };
}

/**
 * The findings a new reading strikes once its own are kept: the source's
 * standing findings from before it that the team has not corrected. A
 * finding the team corrected stays, since it holds their work; the team
 * strikes it by hand if the new reading says it better.
 */
export function findingsToStrike(earlier: readonly FindingRead[]): string[] {
  return earlier.filter((f) => f.struck_at === null && f.corrected_at === null).map((f) => f.id);
}

/**
 * What the case's record of readings says of a findings reading: "read", or
 * why it could not be (the reader's own reason, or that the file is no
 * school's document at all).
 */
export const NOT_A_SCHOOL_DOCUMENT = "not_school_document";

// ─── a correction the team types ─────────────────────────────────────────────

export type CorrectionProblem = "sentence" | "sentenceLong" | "kind";

/** A finding's corrected sentence and kind, checked: one sentence of up to 2,000 characters, and one of the four kinds. */
export function cleanCorrection(input: { sentence?: unknown; kind?: unknown }): { ok: true; sentence: string; kind: FindingKind } | { ok: false; problem: CorrectionProblem } {
  const sentence = typeof input?.sentence === "string" ? input.sentence.replace(/\s+/g, " ").trim() : "";
  if (sentence === "") return { ok: false, problem: "sentence" };
  if (sentence.length > SENTENCE_MAX) return { ok: false, problem: "sentenceLong" };
  if (!isFindingKind(input.kind)) return { ok: false, problem: "kind" };
  return { ok: true, sentence, kind: input.kind };
}
