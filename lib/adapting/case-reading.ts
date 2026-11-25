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
 * columns, and for a staff list or a student list (A4) their answers:
 * lib/adapting/list-proposals.ts), and what a kept proposal is when it is
 * read back from the case.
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
import {
  cleanAdmittedOn,
  cleanClassAnswers,
  cleanClassWord,
  cleanColumnRoles,
  cleanHeadingsRow,
  cleanPostKinds,
  cleanUnder,
  LIST_MAX_BYTES,
  type StaffListAnswers,
  type StudentListAnswers,
} from "./list-proposals";
import type { Proposal, ProposalClass, ProposalSession, StaffName } from "./proposals";
import type { CaseFile, ProposeRequest } from "./propose";
import { COLUMN_ROLES as STAFF_COLUMN_ROLES } from "./staff-list";
import { COLUMN_ROLES as STUDENT_COLUMN_ROLES } from "./student-list";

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
} as const satisfies Record<CaseReader, Proposal["kind"]>;

/** The readers of a school's lists (A4), whose answers the Rahat team gives. */
export const LIST_READERS = ["staff_list", "student_list"] as const;
export type ListReader = (typeof LIST_READERS)[number];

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
  const most = reader === "timetable" ? TIMETABLE_MAX_BYTES : reader === "salary_sheet" ? SHEET_MAX_BYTES : LIST_MAX_BYTES;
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
  /** For a staff list or a student list: the row its headings are on, counted from 1, where Rahat did not find it. */
  headingsRow?: unknown;
  /** For a list read again: what each of its columns holds, in order. */
  listColumns?: unknown;
  /** For a staff list: the kind of account chosen for a post title, as { key, kind }. */
  postKinds?: unknown;
  /** For a student list (with the session above): the admission day of children whose row gives none. */
  admittedOn?: unknown;
  /** For a student list: which Class words Rahat could not read are, as { key, words, choice }. */
  classAnswers?: unknown;
  /** For a student list: the Class and Section the whole sheet is for ("VIII-B"). */
  under?: unknown;
  /** For a student list: the school's word for Class, where the list uses none. */
  classWord?: unknown;
};

/** What a reading needs beyond its files, checked. */
export type ReadingAsk =
  | { reader: "planner"; session: ProposalSession }
  | { reader: "document"; kind: SchoolDocumentKind }
  | { reader: "salary_sheet"; roles: Role[] | null }
  | { reader: "staff_list"; answers: StaffListAnswers }
  | { reader: "student_list"; session: ProposalSession; answers: StudentListAnswers }
  | { reader: "timetable" | "report_card" | "letterhead" };

export type ReadingProblem =
  | "reader"
  | "sessionName"
  | "sessionNameLong"
  | "sessionStart"
  | "sessionEnd"
  | "sessionOrder"
  | "documentKind"
  | "roles"
  | "headingsRow"
  | "listColumns"
  | "postKinds"
  | "admittedOn"
  | "classAnswers"
  | "under"
  | "classWord";

type Cleaned<T> = { ok: true; value: T } | { ok: false; problem: ReadingProblem };

/** The session a planner or a student list is for: a name and its first and last day, in order. */
function cleanSession(input: ReadingInput): Cleaned<ProposalSession> {
  const name = typeof input.sessionName === "string" ? input.sessionName.replace(/\s+/g, " ").trim() : "";
  if (name === "") return { ok: false, problem: "sessionName" };
  if (name.length > SESSION_NAME_MAX) return { ok: false, problem: "sessionNameLong" };
  const startsOn = typeof input.sessionStartsOn === "string" ? input.sessionStartsOn : "";
  const endsOn = typeof input.sessionEndsOn === "string" ? input.sessionEndsOn : "";
  if (!isValidISODate(startsOn)) return { ok: false, problem: "sessionStart" };
  if (!isValidISODate(endsOn)) return { ok: false, problem: "sessionEnd" };
  if (endsOn < startsOn) return { ok: false, problem: "sessionOrder" };
  return { ok: true, value: { name, startsOn, endsOn } };
}

/** A staff list's answers, checked. */
function cleanStaffAnswers(input: ReadingInput): Cleaned<StaffListAnswers> {
  const headingsRow = cleanHeadingsRow(input.headingsRow);
  if (headingsRow === "bad") return { ok: false, problem: "headingsRow" };
  const columns = cleanColumnRoles(input.listColumns, STAFF_COLUMN_ROLES);
  if (columns === "bad") return { ok: false, problem: "listColumns" };
  const kinds = cleanPostKinds(input.postKinds);
  if (kinds === "bad") return { ok: false, problem: "postKinds" };
  return { ok: true, value: { headingsRow, columns, kinds } };
}

/** A student list's answers, checked. */
function cleanStudentAnswers(input: ReadingInput): Cleaned<StudentListAnswers> {
  const headingsRow = cleanHeadingsRow(input.headingsRow);
  if (headingsRow === "bad") return { ok: false, problem: "headingsRow" };
  const columns = cleanColumnRoles(input.listColumns, STUDENT_COLUMN_ROLES);
  if (columns === "bad") return { ok: false, problem: "listColumns" };
  const admittedOn = cleanAdmittedOn(input.admittedOn);
  if (admittedOn === "bad") return { ok: false, problem: "admittedOn" };
  const classes = cleanClassAnswers(input.classAnswers);
  if (classes === "bad") return { ok: false, problem: "classAnswers" };
  const under = cleanUnder(input.under);
  if (under === "bad") return { ok: false, problem: "under" };
  const classWord = cleanClassWord(input.classWord);
  if (classWord === "bad") return { ok: false, problem: "classWord" };
  return { ok: true, value: { headingsRow, columns, admittedOn, classes, under, classWord } };
}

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
  if (reader === "planner" || reader === "student_list") {
    const session = cleanSession(input);
    if (!session.ok) return session;
    if (reader === "planner") return { ok: true, ask: { reader, session: session.value } };
    const answers = cleanStudentAnswers(input);
    if (!answers.ok) return answers;
    return { ok: true, ask: { reader, session: session.value, answers: answers.value } };
  }
  if (reader === "staff_list") {
    const answers = cleanStaffAnswers(input);
    if (!answers.ok) return answers;
    return { ok: true, ask: { reader, answers: answers.value } };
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
  return { ok: true, ask: { reader } };
}

/**
 * A source's file with its bytes, as the server fetched it from the case's
 * folder, and the name it was uploaded under (case_files.original_name). The
 * name never picks a reader's parser (readerFile); only a student list's
 * layout reader is told it, since a list for one Section may carry its Class
 * and Section in its name alone ("VIII-B students.xlsx").
 */
export type FetchedFile = { contentType: string; bytes: Uint8Array; name?: string };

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

/**
 * What the case already holds that a reader is told: the staff the timetable
 * matches its teachers to, and the Classes the year planner places its days
 * in, from the staff list and the student list in use (A4). Without them a
 * timetable is read by names alone and a planner for the whole school.
 */
export type CaseLists = { staff?: readonly StaffName[]; classes?: readonly ProposalClass[] };

/** A kept proposal as case_proposals is read, as far as finding the lists in use needs. */
type CaseRow = { id: string; source_id: string; kind: string; body: unknown; added_at: string; removed_at: string | null };

/**
 * The staff and the Classes the case's lists in use give a reader: the
 * newest staff list and student list that are not set aside, from sources
 * that are not removed. A timetable matches its teachers to that staff, and
 * a planner places its days in those Classes, by the ids their records have.
 */
export function caseListsFrom(proposals: readonly CaseRow[], sources: readonly { id: string; removed_at: string | null }[]): CaseLists {
  const live = new Set(sources.filter((s) => s.removed_at === null).map((s) => s.id));
  const newest = (kind: string) =>
    proposals
      .filter((p) => p.kind === kind && p.removed_at === null && live.has(p.source_id))
      .sort((a, b) => Date.parse(b.added_at) - Date.parse(a.added_at) || b.id.localeCompare(a.id))
      .map((p) => keptProposal(p.kind, p.body))
      .find((p) => p !== null);
  const staff = newest("staff_list");
  const students = newest("student_list");
  const lists: CaseLists = {};
  // The bodies are JSON the database holds: a record a reader would not have made is left out, never thrown at the reading.
  if (staff?.kind === "staff_list") {
    lists.staff = staff.records
      .filter((r) => isObject(r) && typeof r.id === "string" && typeof r.full_name === "string")
      .map((r) => ({ id: r.id, name: r.full_name, email: typeof r.email === "string" ? r.email : null }));
  }
  if (students?.kind === "student_list") {
    lists.classes = students.classes.filter((c) => isObject(c) && typeof c.id === "string" && typeof c.name === "string").map((c) => ({ id: c.id, name: c.name }));
  }
  return lists;
}

/**
 * The request a reader is run with: what was asked, on the source's files in
 * page order. `layout` lets a model read a student list's layout where the
 * code leaves something unread: the Rahat team's reading sets it, and the
 * download, which must make the same records again from the answers kept,
 * never does.
 */
export function proposeRequest(ask: ReadingAsk, files: readonly FetchedFile[], lists: CaseLists = {}, options: { layout?: boolean } = {}): ProposeRequest {
  const given = files.map(readerFile);
  const first = given[0]!;
  switch (ask.reader) {
    case "planner":
      return lists.classes && lists.classes.length > 0 ? { reader: "planner", files: given, session: ask.session, classes: lists.classes } : { reader: "planner", files: given, session: ask.session };
    case "timetable":
      return lists.staff && lists.staff.length > 0 ? { reader: "timetable", file: first, staff: lists.staff } : { reader: "timetable", file: first };
    case "staff_list":
      return { reader: "staff_list", file: first, answers: ask.answers };
    case "student_list": {
      if (!options.layout) return { reader: "student_list", file: first, session: ask.session, answers: ask.answers };
      const fileName = files[0]!.name;
      return fileName ? { reader: "student_list", file: first, session: ask.session, answers: ask.answers, layout: true, fileName } : { reader: "student_list", file: first, session: ask.session, answers: ask.answers, layout: true };
    }
    case "document":
      return { reader: "document", file: first, kind: ask.kind };
    case "salary_sheet":
      return ask.roles ? { reader: "salary_sheet", file: first, roles: ask.roles } : { reader: "salary_sheet", file: first };
    default:
      return { reader: ask.reader, file: first };
  }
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
export function proposalFits(proposal: Proposal): boolean {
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
export function keptProposal(kind: string, body: unknown): Proposal | null {
  if (!isObject(body) || body.kind !== kind) return null;
  switch (kind) {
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
    case "staff_list":
      return isObject(body.answers) && typeof body.headingsRow === "number" && typeof body.rows === "number" && ["columns", "columnProblems", "records", "problems", "notes", "posts"].every((k) => isList(body[k]))
        ? (body as unknown as Proposal)
        : null;
    case "student_list":
      return isObject(body.session) &&
        isObject(body.answers) &&
        isObject(body.counts) &&
        typeof body.fingerprint === "string" &&
        typeof body.headingsRow === "number" &&
        typeof body.rows === "number" &&
        (body.layout === undefined || isObject(body.layout)) &&
        ["columns", "columnProblems", "problems", "notes", "classes", "unread"].every((k) => isList(body[k]))
        ? (body as unknown as Proposal)
        : null;
    default:
      return null;
  }
}
