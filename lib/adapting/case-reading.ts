/**
 * Asking one of Rahat's readers to read a document or a photo that is in a
 * school's case file, and keeping what it read there (capability 6;
 * docs/adapting-plan.md, section 5.2, step 1; pull request A3). The readers
 * themselves are lib/adapting/propose.ts (N6): the year planner, the
 * timetable sheet, the report card, another of the school's documents, the
 * letterhead and the salary sheet, each read as on its School set-up page.
 * This is the plain half between them and the case: which reader fits which
 * files, what the Rahat team types for a reading (the session a planner is
 * for, the kind of a document, their own choice of a salary sheet's
 * columns), and what a kept proposal is when it is read back from the case.
 * Since A4 the staff list and the student list are read the same way, by
 * code (lib/adapting/list-proposals.ts).
 *
 * A reading saves nothing to the school: what it proposes is kept in the
 * case (case_proposals) until the week-two plan is applied (A12). A proposal
 * never changes; read again, the new one takes its place and the old one is
 * marked removed.
 *
 * Plain enough for the page in the browser and for the server alike: no
 * Supabase, no model, no file is opened here.
 */

import { isValidISODate } from "@/lib/dates";
import { EXAMPLE_MAX_BYTES, exampleProblem, isLetterheadPictureType } from "@/lib/documents/example";
import { isSchoolDocumentKind, type SchoolDocumentKind } from "@/lib/documents/school-documents";
import { UPLOAD_TYPES, isUploadType } from "@/lib/documents/rules";
import { ROLES, SHEET_MAX_BYTES, SHEET_MAX_COLUMNS, type Role } from "@/lib/pay/sheet";
import { pagesProblem } from "@/lib/school/welcome-guide-rules";
import { UPLOAD_MAX_BYTES as TIMETABLE_MAX_BYTES } from "@/lib/timetable/upload";
import { cleanStaffAsk, cleanStudentAsk, isListKind, keptListProposal, LIST_MAX_BYTES, type ListKind, type ListProposal, type StaffListAsk, type StudentListAsk } from "./list-proposals";
import type { Proposal, ProposalSession } from "./proposals";
import type { CaseFile, ProposeRequest } from "./propose";
import type { ListRequest } from "./propose-lists";

/** The readers a member of the Rahat team may ask for, in the order the screen offers them. */
export const CASE_READERS = ["planner", "timetable", "report_card", "document", "letterhead", "salary_sheet", "staff_list", "student_list"] as const;
export type CaseReader = (typeof CASE_READERS)[number];

export function isCaseReader(value: unknown): value is CaseReader {
  return typeof value === "string" && (CASE_READERS as readonly string[]).includes(value);
}

/** The kind of proposal each reader makes, as case_proposals and case_readings name it. */
export const READER_KIND = {
  planner: "calendar",
  timetable: "timetable",
  report_card: "report_card",
  document: "document",
  letterhead: "letterhead",
  salary_sheet: "salary_sheet",
  staff_list: "staff_list",
  student_list: "student_list",
} as const satisfies Record<CaseReader, KeptProposal["kind"]>;

/** What a reading kept in the case can be: one of the five set-up readers' proposals, or a list's. */
export type KeptProposal = Proposal | ListProposal;

/** A file of a source as the case records it, as far as choosing a reader needs. */
export type ReadableFile = { contentType: string; sizeBytes: number };

/** Why a reader cannot be asked to read a source's files; null when it can. */
export type ReaderMisfit =
  /** The source has no file. */
  | "none"
  /** A kind of file this reader does not take. */
  | "type"
  /** Larger than this reader takes. */
  | "size"
  /** A planner of more than three photos, or of a PDF with other pages. */
  | "pages"
  /** A reader that reads one file, asked to read a source of several. */
  | "several"
  /** A letterhead that came as a PDF: the reader takes a picture, because the logo is cut from the very picture it reads. */
  | "letterheadPdf";

const SHEET_TYPES: readonly string[] = ["text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];

/**
 * Whether a reader can be asked to read these files, by their kind, size and
 * number alone, as each reader's own upload on School set-up checks them. The
 * reader checks again, and looks at the bytes; this lets the screen offer
 * only the readers that fit, and the server refuse before fetching a file.
 */
export function readerMisfit(reader: CaseReader, files: readonly ReadableFile[]): ReaderMisfit | null {
  if (files.length === 0) return "none";
  const sized = files.map((f) => ({ type: f.contentType, size: f.sizeBytes }));
  if (reader === "planner") {
    const problem = pagesProblem(sized);
    if (problem === null) return null;
    if (problem === "many" || problem === "pdf") return "pages";
    return problem === "size" ? "size" : "type";
  }
  if (files.length > 1) return "several";
  const file = sized[0]!;
  if (reader === "report_card" || reader === "document") {
    const problem = exampleProblem(file);
    return problem === null ? null : problem === "size" ? "size" : "type";
  }
  if (reader === "letterhead") {
    if (file.type === "application/pdf") return "letterheadPdf";
    if (!isLetterheadPictureType(file.type)) return "type";
    return file.size > EXAMPLE_MAX_BYTES ? "size" : null;
  }
  if (!SHEET_TYPES.includes(file.type)) return "type";
  const most = reader === "timetable" ? TIMETABLE_MAX_BYTES : reader === "salary_sheet" ? SHEET_MAX_BYTES : LIST_MAX_BYTES[reader];
  return file.size > most ? "size" : null;
}

/** The readers that fit a source's files, in the order the screen offers them. */
export function readersFor(files: readonly ReadableFile[]): CaseReader[] {
  return CASE_READERS.filter((r) => readerMisfit(r, files) === null);
}

// ─── what the Rahat team types for a reading ─────────────────────────────────

/** The longest name a session is given here, as School set-up takes one ("2026-27"). */
export const SESSION_NAME_MAX = 40;

export type ReadingInput = {
  reader?: unknown;
  /** For a year planner: the session it is for. */
  sessionName?: unknown;
  sessionStartsOn?: unknown;
  sessionEndsOn?: unknown;
  /** For one of the school's other documents: which kind it is. */
  documentKind?: unknown;
  /** For a salary sheet read again: what each column of the last reading holds, in order. */
  roles?: unknown;
  /** For a staff list or a student list read again: what each column of its headings row holds, in order. */
  columns?: unknown;
  /** For a staff list: where a post title belongs, by its key. */
  kinds?: unknown;
  /** For a student list: the admission day of the children whose row gives none. */
  admittedOn?: unknown;
  /** For a student list: the Class and Section the whole sheet is for. */
  under?: unknown;
  /** For a student list: the school's word for Class. */
  classWord?: unknown;
  /** For a student list: which Class a word names, by its key. */
  classes?: unknown;
};

/** What a reading needs beyond its files, checked. */
export type ReadingAsk =
  | { reader: "planner"; session: ProposalSession }
  | { reader: "document"; kind: SchoolDocumentKind }
  | { reader: "salary_sheet"; roles: Role[] | null }
  | { reader: "timetable" | "report_card" | "letterhead" }
  | { reader: "staff_list"; ask: StaffListAsk }
  | { reader: "student_list"; ask: StudentListAsk };

/** A reading asked of one of the five set-up readers, or of a list's reader. */
export type SetUpAsk = Exclude<ReadingAsk, { reader: ListKind }>;
export type ListAsk = Extract<ReadingAsk, { reader: ListKind }>;

export type ReadingProblem =
  | "reader"
  | "sessionName"
  | "sessionNameLong"
  | "sessionStart"
  | "sessionEnd"
  | "sessionOrder"
  | "documentKind"
  | "roles"
  | "columns"
  | "kinds"
  | "classes"
  | "admittedOn"
  | "under"
  | "classWord";

const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

/**
 * A reading as the screen asks for it, checked before a file is fetched. A
 * planner writes most dates without a year, so its reader is told the
 * session they fall in: a name and its first and last day, in order. One of
 * the school's other documents is read as the kind the member says it is.
 * A salary sheet may come with the member's own choice for each column.
 */
export function cleanReading(input: ReadingInput): { ok: true; ask: ReadingAsk } | { ok: false; problem: ReadingProblem } {
  const reader = input?.reader;
  if (!isCaseReader(reader)) return { ok: false, problem: "reader" };
  if (reader === "planner") {
    const name = typeof input.sessionName === "string" ? input.sessionName.replace(/\s+/g, " ").trim() : "";
    if (name === "") return { ok: false, problem: "sessionName" };
    if (name.length > SESSION_NAME_MAX) return { ok: false, problem: "sessionNameLong" };
    const startsOn = typeof input.sessionStartsOn === "string" ? input.sessionStartsOn : "";
    const endsOn = typeof input.sessionEndsOn === "string" ? input.sessionEndsOn : "";
    if (!isValidISODate(startsOn)) return { ok: false, problem: "sessionStart" };
    if (!isValidISODate(endsOn)) return { ok: false, problem: "sessionEnd" };
    if (endsOn < startsOn) return { ok: false, problem: "sessionOrder" };
    return { ok: true, ask: { reader, session: { name, startsOn, endsOn } } };
  }
  if (reader === "document") {
    if (!isSchoolDocumentKind(input.documentKind)) return { ok: false, problem: "documentKind" };
    return { ok: true, ask: { reader, kind: input.documentKind } };
  }
  if (reader === "salary_sheet") {
    const roles = input.roles;
    if (roles === undefined || roles === null) return { ok: true, ask: { reader, roles: null } };
    if (!Array.isArray(roles) || roles.length === 0 || roles.length > SHEET_MAX_COLUMNS || !roles.every(isRole)) return { ok: false, problem: "roles" };
    return { ok: true, ask: { reader, roles: [...roles] } };
  }
  // A list's own answers are checked where its reader's shapes are (list-proposals.ts).
  if (reader === "staff_list") {
    const cleaned = cleanStaffAsk(input);
    return cleaned.ok ? { ok: true, ask: { reader, ask: cleaned.ask } } : cleaned;
  }
  if (reader === "student_list") {
    const cleaned = cleanStudentAsk(input);
    return cleaned.ok ? { ok: true, ask: { reader, ask: cleaned.ask } } : cleaned;
  }
  return { ok: true, ask: { reader } };
}

/** A source's file with its bytes, as the server fetched it from the case's folder. */
export type FetchedFile = { contentType: string; bytes: Uint8Array };

/**
 * The file as a reader is given it. The sheets' readers tell an Excel file
 * from a CSV by the ending of its name, so the name is made from the kind
 * the case recorded, which the server checked against the bytes when the
 * file arrived, never from the name it was uploaded under.
 */
function readerFile(file: FetchedFile): CaseFile {
  const ending = isUploadType(file.contentType) ? UPLOAD_TYPES[file.contentType] : "bin";
  return { name: `file.${ending}`, type: file.contentType, bytes: file.bytes };
}

/** The request a reader is run with: what was asked, on the source's files in page order. */
export function proposeRequest(ask: SetUpAsk, files: readonly FetchedFile[]): ProposeRequest {
  const given = files.map(readerFile);
  const first = given[0]!;
  switch (ask.reader) {
    case "planner":
      return { reader: "planner", files: given, session: ask.session };
    case "document":
      return { reader: "document", file: first, kind: ask.kind };
    case "salary_sheet":
      return ask.roles ? { reader: "salary_sheet", file: first, roles: ask.roles } : { reader: "salary_sheet", file: first };
    default:
      return { reader: ask.reader, file: first };
  }
}

/** Whether a reading is asked of a list's reader, which code reads with no model. */
export function isListAsk(ask: ReadingAsk): ask is ListAsk {
  return isListKind(ask.reader);
}

/** The request a list's reader is run with: the member's answers, on the source's one file. */
export function listRequest(ask: ListAsk, file: FetchedFile): ListRequest {
  const given = readerFile(file);
  return ask.reader === "staff_list" ? { reader: "staff_list", file: given, ask: ask.ask } : { reader: "student_list", file: given, ask: ask.ask };
}

/**
 * Whether a reader's refusal is a reading at all. A file of the wrong kind
 * or size, too many pages, or a session that is not one was refused before
 * the file was read, so the case's record of readings does not hold it.
 */
export function isAReading(reason: string): boolean {
  return !["type", "size", "pages", "session"].includes(reason);
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The most a proposal's body may be, as case_proposals takes it (4 MB as Postgres writes it). */
export const PROPOSAL_MAX_BYTES = 4_194_304;
/** Room left under that for a number Postgres writes longer than JavaScript does. */
const PROPOSAL_HEADROOM = 16_384;

/**
 * What a value weighs as Postgres writes it. case_proposals measures
 * body::text, and Postgres writes jsonb with a space after every colon and
 * every comma, so a body of many short values weighs a good deal more there
 * than as JSON.stringify writes it.
 */
export function jsonbBytes(value: unknown): number {
  const text = JSON.stringify(value);
  if (text === undefined) return 0;
  let spaces = 0;
  const walk = (v: unknown) => {
    if (Array.isArray(v)) {
      spaces += Math.max(0, v.length - 1);
      v.forEach(walk);
    } else if (v !== null && typeof v === "object") {
      const values = Object.values(v);
      spaces += values.length + Math.max(0, values.length - 1);
      values.forEach(walk);
    }
  };
  // Parsed back, so what is counted is what is sent: no undefined, no method.
  walk(JSON.parse(text));
  return new TextEncoder().encode(text).byteLength + spaces;
}

/** Whether a proposal is small enough to keep in the case. */
export function proposalFits(proposal: KeptProposal): boolean {
  return jsonbBytes(proposal) <= PROPOSAL_MAX_BYTES - PROPOSAL_HEADROOM;
}

/**
 * Whether a kept proposal says it has a picture the case does not hold: a
 * letterhead whose logo could not be stored when it was read. Such a
 * reading was set aside then, and must not come back as the reading in use.
 * `roles` are the roles of the files the case holds for this proposal.
 */
export function pictureMissing(kind: string, body: unknown, roles: readonly (string | null)[]): boolean {
  if (kind !== "letterhead" || !isObject(body)) return false;
  return (body.logo === true && !roles.includes("logo")) || (body.boardLogo === true && !roles.includes("board_logo"));
}

// ─── a kept proposal, read back ──────────────────────────────────────────────

const isList = Array.isArray;

/**
 * A proposal as the case kept it, read back: its body is what a reader
 * made, in that reader's own shape (lib/adapting/proposals.ts). The body is
 * JSON the database holds, so it is looked at before a screen trusts it:
 * the row's kind and the body's kind must agree, and every list the screen
 * walks must be a list. Null when it does not fit, for the screen to say it
 * cannot show this one rather than fail.
 */
export function keptProposal(kind: string, body: unknown): KeptProposal | null {
  if (!isObject(body) || body.kind !== kind) return null;
  switch (kind) {
    case "staff_list":
    case "student_list":
      return keptListProposal(kind, body);
    case "calendar":
      return isObject(body.session) && isList(body.days) && typeof body.left === "number" ? (body as unknown as Proposal) : null;
    case "timetable":
      return ["periods", "sections", "subjects", "rooms", "teachers", "teaching", "lessons", "problems", "notes"].every((k) => isList(body[k])) ? (body as unknown as Proposal) : null;
    case "report_card":
    case "document":
      return isObject(body.body) && isList(body.unplaced) && typeof body.placed === "number" && (kind === "report_card" || isSchoolDocumentKind(body.documentKind))
        ? (body as unknown as Proposal)
        : null;
    case "letterhead":
      return typeof body.name === "string" && isList(body.lines) && typeof body.preset === "string" && typeof body.font === "string" ? (body as unknown as Proposal) : null;
    case "salary_sheet":
      return isObject(body.layout) && ["columns", "unknown", "earnings", "deductions", "problems"].every((k) => isList(body[k])) ? (body as unknown as Proposal) : null;
    default:
      return null;
  }
}
