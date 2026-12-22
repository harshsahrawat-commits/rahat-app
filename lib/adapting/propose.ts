/**
 * Runs one of Rahat's five existing readers on a file from a school's
 * onboarding case and returns what it read as a proposed piece of set-up
 * (capability 6; docs/adapting-plan.md, section 5.2, step 1: part N6 of pull
 * request A3, with no screen and no database). A3 keeps the file and the
 * proposal in the case file; this saves nothing and changes nothing in any
 * school.
 *
 * Each reader runs as it does on its School set-up page, with the same file
 * checks: the year planner (one PDF or up to three photos, one model call),
 * the report card and the school's other documents (a PDF, a picture or a
 * Word file, one model call each), the letterhead (a picture, one model call;
 * a PDF's first page is drawn into a picture by the browser first, as School
 * set-up does), the timetable sheet and the salary sheet (Excel or CSV, read
 * by code with no model). A school's staff list and student list (A4) are
 * read here too, by code, with the readers of lib/adapting/staff-list.ts and
 * student-list.ts; readList also gives back their records in the import
 * format's files, for the case file's download. What each read is made a proposal by
 * lib/adapting/proposals.ts, the pure half; the logos cut from a letterhead
 * come back beside the proposal as pictures, made ready as an uploaded logo
 * is.
 *
 * Never throws: a file of the wrong kind, a reading that failed or a file
 * that is not what the Rahat team said it is comes back as a reason. The
 * tokens a model call used come back with every reading the model gave,
 * kept or not, for the case file's cost line; a refusal or a call that
 * failed comes back without them, as the readers report none then, and the
 * year planner's reader never reports its tokens, so those costs are unknown
 * here.
 *
 * For the server only (the readers read ANTHROPIC_API_KEY and run sharp).
 */

import { readPlannerPages, type PlannerPage } from "@/lib/calendar/planner-reader";
import { documentHtml } from "@/lib/documents/editor/print-html";
import { documentText } from "@/lib/documents/editor/schema";
import {
  bytesAreType,
  EXAMPLE_MAX_BYTES,
  exampleProblem,
  isLetterheadPictureType,
  WORD_TYPE,
  type ExampleType,
} from "@/lib/documents/example";
import { readExampleCard, readExampleDocument, type ExampleInput, type ExampleUsage } from "@/lib/documents/example-reader";
import { cutLogo } from "@/lib/documents/letterhead-cut";
import { letterheadPicture, letterheadWords, readLetterhead, type LetterheadPicture, type LogoBoxReading } from "@/lib/documents/letterhead-reader";
import { prepareLogo } from "@/lib/documents/logo";
import { createHash } from "node:crypto";
import { cellWords, eachCsvRow, openWorkbook } from "@/lib/documents/reading/sheet";
import { readWord } from "@/lib/documents/reading/word";
import { isSchoolDocumentKind, type SchoolDocumentKind } from "@/lib/documents/school-documents";
import { isValidISODate } from "@/lib/dates";
import { SHEET_MAX_BYTES, SHEET_MAX_COLUMNS, SHEET_MAX_ROWS, type Role } from "@/lib/pay/sheet";
import { pagesProblem } from "@/lib/school/welcome-guide-rules";
import { UPLOAD_MAX_BYTES, UPLOAD_MAX_ROWS } from "@/lib/timetable/upload";
import {
  LIST_MAX_BYTES,
  listFingerprintText,
  sessionRecordId,
  staffListFiles,
  staffListProposal,
  studentListFiles,
  studentListProposal,
  type StaffListAnswers,
  type StaffListProposal,
  type StudentListAnswers,
  type StudentListProposal,
} from "./list-proposals";
import {
  calendarProposal,
  layoutProposal,
  readTimetableNames,
  salaryLayoutProposal,
  type Proposal,
  type ProposalClass,
  type ProposalSession,
  type StaffName,
} from "./proposals";
import {
  columnProblems as staffColumnProblems,
  findHeadings as findStaffHeadings,
  readColumns as readStaffColumns,
  readStaffList,
  STAFF_LIST_MAX_COLUMNS,
  STAFF_LIST_MAX_ROWS,
} from "./staff-list";
import {
  columnProblems as studentColumnProblems,
  findHeadings as findStudentHeadings,
  readColumns as readStudentColumns,
  readStudentList,
  STUDENT_LIST_MAX_COLUMNS,
  STUDENT_LIST_MAX_ROWS,
} from "./student-list";
import { adoptLayout, layoutAskText, layoutAsks, type LayoutNote, type ListRead } from "./student-layout";
import { readStudentLayout } from "./student-layout-reader";

/** One file from the case as it was kept: its name, its type as the browser gave it, and its bytes. */
export type CaseFile = { name: string; type: string; bytes: Uint8Array };

/** Which reader to run, on what, with what the reader needs to know. */
export type ProposeRequest =
  | { reader: "planner"; files: readonly CaseFile[]; session: ProposalSession; classes?: readonly ProposalClass[] }
  | { reader: "timetable"; file: CaseFile; staff?: readonly StaffName[] }
  | { reader: "report_card"; file: CaseFile }
  | { reader: "document"; file: CaseFile; kind: SchoolDocumentKind }
  | { reader: "letterhead"; file: CaseFile }
  | { reader: "salary_sheet"; file: CaseFile; roles?: readonly Role[] }
  | { reader: "staff_list"; file: CaseFile; answers: StaffListAnswers }
  /**
   * `layout`: where the code leaves something unread, a model reads the sheet's layout and proposes answers (student-layout.ts). Only a reading the Rahat team asks for sets it; the download never does.
   * `fileName`: the name the file was uploaded under, which the layout reader may read the sheet's Class and Section from, where `file` carries a name made up to pick the parser (the case file's readings); the file's own name where none is given.
   */
  | { reader: "student_list"; file: CaseFile; session: ProposalSession; answers: StudentListAnswers; layout?: boolean; fileName?: string };

export type ProposeFailure =
  /** A file of a kind this reader does not take, or a document kind Rahat does not know. */
  | "type"
  /** A file larger than this reader takes. */
  | "size"
  /** No file, an empty one, or a sheet with nothing under its headings. */
  | "empty"
  /** More than three photos of a planner, or a PDF with photos. */
  | "pages"
  /** The bytes are not the kind the file says, or the file cannot be opened. */
  | "unreadable"
  /** The session named for a planner has no name, or its dates are not real days in order. */
  | "session"
  /** A sheet with no headings row Rahat knows. */
  | "no_headings"
  /** A timetable with more rows than any school's week. */
  | "too_many"
  /** The model read the file and found it is not a report card, a school's document or a letterhead. */
  | "not_this_kind"
  | "no_key"
  | "refused"
  | "failed";

/** A logo cut from a letterhead, made ready as an uploaded logo is, for A3 to keep beside the proposal. */
export type ProposalPicture = { role: "logo" | "board_logo"; bytes: Buffer; contentType: "image/png" | "image/jpeg" };

export type ProposeResult =
  | { ok: true; proposal: Proposal; pictures: ProposalPicture[]; model: string | null; usage: ExampleUsage | null }
  | { ok: false; reason: ProposeFailure; model?: string; usage?: ExampleUsage };

type Failed = Extract<ProposeResult, { ok: false }>;

/** A long run of empty rows ends a salary sheet: one formatted far down is not read to its last row (as the salary upload reads it). */
const BLANK_RUN = 1000;
/** Columns of a timetable sheet read, as the timetable upload reads them. */
const TIMETABLE_COLUMNS = 20;

/**
 * How each reader's upload reads its sheet, kept so the case reads a file as
 * School set-up would: the timetable upload (app/actions/upload-timetable.ts)
 * gives every cell of a merged block its words (a Day merged down a day's
 * rows names each row's day) and reads to the sheet's last row; the salary
 * upload (app/actions/pay-sheet.ts) gives a merged block's words to its first
 * cell only and stops after a long run of empty rows.
 */
type SheetWay = { bytes: number; filled: number; columns: number; merged: "every" | "first"; blankRun: boolean };

const TIMETABLE_SHEET: SheetWay = { bytes: UPLOAD_MAX_BYTES, filled: UPLOAD_MAX_ROWS, columns: TIMETABLE_COLUMNS, merged: "every", blankRun: false };
const SALARY_SHEET: SheetWay = { bytes: SHEET_MAX_BYTES, filled: SHEET_MAX_ROWS, columns: SHEET_MAX_COLUMNS, merged: "first", blankRun: true };
/**
 * A staff list and a student list are read as the salary sheet is: a merged
 * block's words in its first cell only, so a Section's heading merged across
 * the row ("Class VIII-B") is the one cell its reader looks for. Past the
 * rows the reader reads, a few more are kept for it to know the list is cut
 * short.
 */
const STAFF_LIST_SHEET: SheetWay = { bytes: LIST_MAX_BYTES, filled: STAFF_LIST_MAX_ROWS + 15, columns: STAFF_LIST_MAX_COLUMNS, merged: "first", blankRun: true };
const STUDENT_LIST_SHEET: SheetWay = { bytes: LIST_MAX_BYTES, filled: STUDENT_LIST_MAX_ROWS + 15, columns: STUDENT_LIST_MAX_COLUMNS, merged: "first", blankRun: true };

/**
 * A sheet's rows of words: an Excel file's first visible sheet, or a CSV,
 * each row keeping its number (empty rows under a filled one are kept), read
 * the way its reader's upload reads it (SheetWay). Reading stops a little
 * past `filled` filled rows, so a sheet too long for its reader is still
 * known as one.
 */
async function sheetRows(file: CaseFile, limits: SheetWay): Promise<{ ok: true; rows: string[][]; from: "csv" | "excel" } | Failed> {
  const name = String(file?.name ?? "").toLowerCase();
  const csv = name.endsWith(".csv");
  if (!csv && !name.endsWith(".xlsx")) return { ok: false, reason: "type" };
  if (!file.bytes || file.bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (file.bytes.byteLength > limits.bytes) return { ok: false, reason: "size" };
  const rows: string[][] = [];
  let filled = 0;
  let blanks = 0;
  let done = false;
  const keep = (cells: string[]) => {
    if (done) return false;
    if (cells.every((c) => c.trim() === "")) {
      blanks += 1;
      done = limits.blankRun && blanks > BLANK_RUN;
      return !done;
    }
    filled += 1;
    done = filled > limits.filled + 20;
    for (; blanks > 0; blanks--) rows.push([]);
    rows.push(cells.slice(0, limits.columns));
    return !done;
  };
  if (csv) {
    const read = eachCsvRow(file.bytes, (row) => {
      keep(row);
    });
    return read ? { ok: true, rows, from: "csv" } : { ok: false, reason: "unreadable" };
  }
  const workbook = await openWorkbook(file.bytes);
  const sheet = workbook?.worksheets.find((ws) => ws.state === "visible");
  if (!sheet) return { ok: false, reason: "unreadable" };
  const width = Math.min(sheet.columnCount, limits.columns);
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells: string[] = [];
    for (let c = 1; c <= width; c++) {
      const cell = row.getCell(c);
      // exceljs gives every cell of a merged block the block's words; the salary upload keeps them in its first cell only.
      const later = cell.isMerged && cell.master.address !== cell.address;
      cells.push(later && limits.merged === "first" ? "" : cellWords(cell.value));
    }
    if (!keep(cells)) break;
  }
  // The sheet's own name is not kept: a workbook of payslips may name each sheet after its person.
  return { ok: true, rows, from: "excel" };
}

/** A file checked as an example (a report card or another document): its kind, size and first bytes. */
function exampleFile(file: CaseFile): { ok: true; type: ExampleType; bytes: Buffer } | Failed {
  if (!file?.bytes) return { ok: false, reason: "empty" };
  const problem = exampleProblem({ type: file.type, size: file.bytes.byteLength });
  if (problem) return { ok: false, reason: problem };
  const type = file.type as ExampleType;
  const bytes = Buffer.from(file.bytes);
  if (!bytesAreType(bytes, type)) return { ok: false, reason: "unreadable" };
  return { ok: true, type, bytes };
}

/** What the model is given for each kind of example, as School set-up gives it (app/actions/setup-examples.ts); null when a Word file cannot be read. */
async function exampleInput(type: ExampleType, bytes: Buffer): Promise<ExampleInput | null> {
  if (type === "application/pdf") return { kind: "pdf", data: bytes };
  if (type === WORD_TYPE) {
    const word = await readWord(new Uint8Array(bytes));
    if (!word.ok) return null;
    // The words and tables only: a picture inside the file would be thousands of letters of no use here.
    const html = documentHtml(word.body).replace(/<img\b[^>]*>/g, "[picture]");
    return html.trim() && documentText(word.body).trim() ? { kind: "html", html } : null;
  }
  return { kind: "image", data: bytes };
}

async function proposeCalendar(request: Extract<ProposeRequest, { reader: "planner" }>): Promise<ProposeResult> {
  const session = request.session;
  const name = String(session?.name ?? "").trim();
  const { startsOn, endsOn } = session ?? { startsOn: "", endsOn: "" };
  if (!name || !isValidISODate(String(startsOn)) || !isValidISODate(String(endsOn)) || endsOn < startsOn) {
    return { ok: false, reason: "session" };
  }
  const files = Array.isArray(request.files) ? request.files : [];
  const problem = pagesProblem(files.map((f) => ({ type: String(f?.type ?? ""), size: f?.bytes?.byteLength ?? 0 })));
  if (problem) return { ok: false, reason: problem === "none" ? "empty" : problem === "many" || problem === "pdf" ? "pages" : problem };
  const pages: PlannerPage[] = [];
  for (const f of files) {
    const type = f.type as PlannerPage["contentType"];
    const data = Buffer.from(f.bytes);
    if (!bytesAreType(data, type)) return { ok: false, reason: "unreadable" };
    pages.push({ contentType: type, data });
  }
  const classes = (request.classes ?? [])
    .map((c) => ({ id: String(c?.id ?? ""), name: String(c?.name ?? "").trim() }))
    .filter((c) => c.id && c.name);
  const read = await readPlannerPages(pages, { sessionName: name, startsOn, endsOn, classes: classes.map((c) => c.name) });
  if (!read.ok) return { ok: false, reason: read.reason };
  return {
    ok: true,
    proposal: calendarProposal(read.reading, { name, startsOn, endsOn }, classes),
    pictures: [],
    model: read.model,
    usage: null,
  };
}

async function proposeLayout(request: Extract<ProposeRequest, { reader: "report_card" | "document" }>): Promise<ProposeResult> {
  if (request.reader === "document" && !isSchoolDocumentKind(request.kind)) return { ok: false, reason: "type" };
  const file = exampleFile(request.file);
  if (!file.ok) return file;
  const input = await exampleInput(file.type, file.bytes).catch(() => null);
  if (!input) return { ok: false, reason: "unreadable" };
  const read = request.reader === "report_card" ? await readExampleCard(input) : await readExampleDocument(input, request.kind);
  if (!read.ok) return { ok: false, reason: read.reason };
  const spent = { model: read.model, usage: read.usage };
  const isIt = "is_card" in read.reading ? read.reading.is_card : read.reading.is_document;
  if (!isIt) return { ok: false, reason: "not_this_kind", ...spent };
  const layout = layoutProposal(read.reading);
  if (!layout) {
    console.error(`[adapting-propose] the rebuilt ${request.reader} failed the layout check`);
    return { ok: false, reason: "failed", ...spent };
  }
  const proposal: Proposal = request.reader === "report_card" ? { kind: "report_card", ...layout } : { kind: "document", documentKind: request.kind, ...layout };
  return { ok: true, proposal, pictures: [], ...spent };
}

async function proposeLetterhead(request: Extract<ProposeRequest, { reader: "letterhead" }>): Promise<ProposeResult> {
  const file = request.file;
  if (!file?.bytes || file.bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (!isLetterheadPictureType(file.type)) return { ok: false, reason: "type" };
  if (file.bytes.byteLength > EXAMPLE_MAX_BYTES) return { ok: false, reason: "size" };
  const bytes = Buffer.from(file.bytes);
  if (!bytesAreType(bytes, file.type)) return { ok: false, reason: "unreadable" };
  let picture: LetterheadPicture;
  try {
    picture = await letterheadPicture(bytes);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const read = await readLetterhead(picture);
  if (!read.ok) return { ok: false, reason: read.reason };
  const spent = { model: read.model, usage: read.usage };
  if (!read.reading.has_letterhead) return { ok: false, reason: "not_this_kind", ...spent };
  const words = letterheadWords(read.reading);

  // Each logo cut out of the same picture and made ready as an uploaded one;
  // a box that gives no logo gives no picture, as on School set-up.
  const pictures: ProposalPicture[] = [];
  const keep = async (box: LogoBoxReading, role: ProposalPicture["role"]) => {
    const cut = await cutLogo(picture, box);
    if (!cut) return;
    const prepared = await prepareLogo(cut, "image/png");
    if (prepared.ok) pictures.push({ role, bytes: prepared.bytes, contentType: prepared.contentType });
  };
  await keep(read.reading.school_logo, "logo");
  if (words.preset === "two_logos") await keep(read.reading.board_logo, "board_logo");
  return {
    ok: true,
    proposal: {
      kind: "letterhead",
      ...words,
      logo: pictures.some((p) => p.role === "logo"),
      boardLogo: pictures.some((p) => p.role === "board_logo"),
    },
    pictures,
    ...spent,
  };
}

async function proposeTimetable(request: Extract<ProposeRequest, { reader: "timetable" }>): Promise<ProposeResult> {
  const sheet = await sheetRows(request.file, TIMETABLE_SHEET);
  if (!sheet.ok) return sheet;
  const read = readTimetableNames(sheet.rows, request.staff ?? []);
  if (!read.ok) return { ok: false, reason: read.problem === "noHeader" ? "no_headings" : read.problem === "empty" ? "empty" : "too_many" };
  return { ok: true, proposal: read.proposal, pictures: [], model: null, usage: null };
}

async function proposeSalaryLayout(request: Extract<ProposeRequest, { reader: "salary_sheet" }>): Promise<ProposeResult> {
  const sheet = await sheetRows(request.file, SALARY_SHEET);
  if (!sheet.ok) return sheet;
  const read = salaryLayoutProposal(sheet.rows, sheet.from, request.roles ?? null);
  if (!read.ok) return { ok: false, reason: "no_headings" };
  return { ok: true, proposal: read.proposal, pictures: [], model: null, usage: null };
}

type ListRequest = Extract<ProposeRequest, { reader: "staff_list" | "student_list" }>;

/**
 * A list's reading, with its records as the import format's files (list-proposals.ts) for the case file's download, and the phones and
 * emails nobody is known by (`sharedContacts` in student-list.ts; none for a staff list). Those are for applying the plan alone: neither
 * the proposal nor its fingerprint holds them.
 */
export type ListResult =
  | { ok: true; proposal: StaffListProposal | StudentListProposal; files: Record<string, string>; sharedContacts: string[]; model: string | null; usage: ExampleUsage | null }
  | { ok: false; reason: ProposeFailure; model?: string; usage?: ExampleUsage };

/** The headings row: the one the Rahat team named (counted from 1), else the one the reader finds; null where there is none to read. */
function headingsOf(rows: readonly (readonly string[])[], named: number | null, find: (rows: readonly (readonly string[])[]) => number | null): number | null {
  const at = named !== null ? named - 1 : find(rows);
  if (at === null || at < 0 || at >= rows.length) return null;
  return rows[at]!.some((w) => w.trim() !== "") ? at : null;
}

/** The sha256 of a list's files, as the student list's proposal keeps it. */
export function listFingerprint(files: Readonly<Record<string, string>>): string {
  return createHash("sha256").update(listFingerprintText(files)).digest("hex");
}

/**
 * Reads a staff list or a student list with the Rahat team's answers and
 * returns its proposal and its records in the import format's files. The
 * same file read with the same answers gives the same files, which is how a
 * student list's records, not kept in the case, are made again for the
 * download and checked against the fingerprint the case kept. Never throws.
 */
export async function readList(request: ListRequest): Promise<ListResult> {
  try {
    if (request.reader === "student_list") {
      const session = request.session;
      const name = String(session?.name ?? "").trim();
      if (!name || !isValidISODate(String(session?.startsOn)) || !isValidISODate(String(session?.endsOn)) || session.endsOn < session.startsOn) return { ok: false, reason: "session" };
      const sheet = await sheetRows(request.file, STUDENT_LIST_SHEET);
      if (!sheet.ok) return { ok: false, reason: sheet.reason };
      if (sheet.rows.length === 0) return { ok: false, reason: "empty" };
      const rows = sheet.rows;
      const named = { name, startsOn: session.startsOn, endsOn: session.endsOn };
      const readWith = (answers: StudentListAnswers): ListRead => {
        const headings = headingsOf(rows, answers.headingsRow, findStudentHeadings);
        if (headings === null) return null;
        const columns = readStudentColumns(rows[headings]!, answers.columns);
        const reading = readStudentList(rows, headings, columns, {
          session: { id: sessionRecordId(name), startsOn: named.startsOn },
          ...(answers.admittedOn ? { admittedOn: answers.admittedOn } : {}),
          classes: new Map(answers.classes.map((a) => [a.key, a.choice])),
          ...(answers.under ? { under: answers.under } : {}),
          ...(answers.classWord ? { classWord: answers.classWord } : {}),
        });
        return { headings, columns, reading };
      };
      let answers = request.answers;
      let read = readWith(answers);
      let layout: LayoutNote | null = null;
      let model: string | undefined;
      let usage: ExampleUsage | undefined;
      const asks = request.layout ? layoutAsks(read, answers) : null;
      if (asks) {
        const fileName = request.fileName ?? request.file.name;
        const asked = await readStudentLayout(layoutAskText(rows, read, answers, asks, fileName));
        model = asked.model;
        usage = asked.usage;
        if (asked.ok) {
          const adopted = adoptLayout(asked.layout, { rows, answers, first: read, asks, fileName, read: readWith });
          answers = adopted.answers;
          read = adopted.read;
          layout = adopted.note;
        } else {
          layout = { read: false, reason: asked.reason };
        }
      }
      const spent = { ...(model ? { model } : {}), ...(usage ? { usage } : {}) };
      if (read === null) return { ok: false, reason: "no_headings", ...spent };
      const { headings, columns, reading } = read;
      if (reading.children.length === 0 && reading.problems.length === 0) return { ok: false, reason: "empty", ...spent };
      const files = studentListFiles(named, reading.records);
      return {
        ok: true,
        proposal: studentListProposal(reading, {
          session: named,
          headings,
          columns,
          columnProblems: studentColumnProblems(columns),
          answers,
          fingerprint: listFingerprint(files),
          ...(layout ? { layout } : {}),
        }),
        files,
        sharedContacts: reading.sharedContacts,
        model: model ?? null,
        usage: usage ?? null,
      };
    }
    const sheet = await sheetRows(request.file, STAFF_LIST_SHEET);
    if (!sheet.ok) return { ok: false, reason: sheet.reason };
    if (sheet.rows.length === 0) return { ok: false, reason: "empty" };
    const answers = request.answers;
    const headings = headingsOf(sheet.rows, answers.headingsRow, findStaffHeadings);
    if (headings === null) return { ok: false, reason: "no_headings" };
    const columns = readStaffColumns(sheet.rows[headings]!, answers.columns);
    const reading = readStaffList(sheet.rows, headings, columns, { kinds: new Map(answers.kinds.map((k) => [k.key, k.kind])) });
    if (reading.people.length === 0 && reading.problems.length === 0) return { ok: false, reason: "empty" };
    return {
      ok: true,
      proposal: staffListProposal(reading, { headings, columns, columnProblems: staffColumnProblems(columns), answers }),
      files: staffListFiles(reading.records),
      sharedContacts: [],
      model: null,
      usage: null,
    };
  } catch (error) {
    console.error("[adapting-propose] reading a list failed:", error);
    return { ok: false, reason: "failed" };
  }
}

/**
 * Runs the reader the request names on its file and returns the proposed
 * set-up. Saves nothing. Never throws.
 */
export async function proposeSetUp(request: ProposeRequest): Promise<ProposeResult> {
  try {
    switch (request?.reader) {
      case "planner":
        return await proposeCalendar(request);
      case "report_card":
      case "document":
        return await proposeLayout(request);
      case "letterhead":
        return await proposeLetterhead(request);
      case "timetable":
        return await proposeTimetable(request);
      case "salary_sheet":
        return await proposeSalaryLayout(request);
      case "staff_list":
      case "student_list": {
        const read = await readList(request);
        return read.ok ? { ok: true, proposal: read.proposal, pictures: [], model: read.model, usage: read.usage } : read;
      }
      default:
        return { ok: false, reason: "type" };
    }
  } catch (error) {
    console.error("[adapting-propose] reading for a proposal failed:", error);
    return { ok: false, reason: "failed" };
  }
}
