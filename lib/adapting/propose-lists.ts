/**
 * Running the staff list's or the student list's reader on a file from a
 * school's case (capability 6; docs/adapting-plan.md, section 5.2, step 2;
 * pull request A4): the file opened as a sheet's rows of words, read by code
 * with no model (lib/adapting/list-proposals.ts), and the import files the
 * reading makes, each with its fingerprint.
 *
 * Saves nothing, and never throws: a file that cannot be read is answered
 * with why. The same function makes a kept reading's import files again
 * from the same file with the same answers, for a download or for applying
 * the plan (A12); the fingerprints kept with the reading say whether they
 * are what a member checked.
 */

import { createHash } from "node:crypto";
import { LIST_FILES, LIST_MAX_BYTES, listFileText, readStaffSheet, readStudentSheet, type ListFile, type ListProposal, type ListRecords, type StaffListAsk, type StudentListAsk } from "./list-proposals";
import { sheetRows, type CaseFile, type ProposeFailure, type SheetWay } from "./propose";
import { STAFF_LIST_MAX_COLUMNS, STAFF_LIST_MAX_ROWS } from "./staff-list";
import { STUDENT_LIST_MAX_COLUMNS, STUDENT_LIST_MAX_ROWS } from "./student-list";

export type ListRequest = { reader: "staff_list"; file: CaseFile; ask: StaffListAsk } | { reader: "student_list"; file: CaseFile; ask: StudentListAsk };

/** An import file a reading makes: its kind and its bytes as text, JSON Lines. */
export type ListFileText = { name: string; text: string };

export type ListResult = { ok: true; proposal: ListProposal; files: ListFileText[] } | { ok: false; reason: ProposeFailure };

/** A title, a school's name and a blank line may sit above the headings; a few more rows than the reader takes are read, so a list too long is known as one. */
const ABOVE = 20;

/**
 * How a list's sheet is read: a block merged down a column names every row
 * it spans, one merged across a row is one cell of words, and a long run of
 * empty rows ends the sheet (propose.ts, SheetWay).
 */
const SHEETS = {
  staff_list: { bytes: LIST_MAX_BYTES.staff_list, filled: STAFF_LIST_MAX_ROWS + ABOVE, columns: STAFF_LIST_MAX_COLUMNS, merged: "down", blankRun: true },
  student_list: { bytes: LIST_MAX_BYTES.student_list, filled: STUDENT_LIST_MAX_ROWS + ABOVE, columns: STUDENT_LIST_MAX_COLUMNS, merged: "down", blankRun: true },
} as const satisfies Record<ListRequest["reader"], SheetWay>;

/** The import files of a reading, in the loader's order, with the fingerprint of each one's bytes. */
function filesOf(reader: ListRequest["reader"], records: ListRecords): { texts: ListFileText[]; noted: ListFile[] } {
  const texts: ListFileText[] = [];
  const noted: ListFile[] = [];
  for (const name of LIST_FILES[reader]) {
    const rows = records[name] ?? [];
    const text = listFileText(rows);
    texts.push({ name, text });
    noted.push({ name, count: rows.length, sha256: createHash("sha256").update(text, "utf8").digest("hex") });
  }
  return { texts, noted };
}

/**
 * Reads a staff list or a student list from its file with the Rahat team's
 * answers, and returns the reading to keep and the import files it makes.
 */
export async function proposeList(request: ListRequest): Promise<ListResult> {
  try {
    const reader = request?.reader;
    if (reader !== "staff_list" && reader !== "student_list") return { ok: false, reason: "type" };
    const sheet = await sheetRows(request.file, SHEETS[reader]);
    if (!sheet.ok) return { ok: false, reason: sheet.reason };
    const reading = request.reader === "staff_list" ? readStaffSheet(sheet.rows, sheet.from, request.ask) : readStudentSheet(sheet.rows, sheet.from, request.ask);
    if (!reading.ok) return { ok: false, reason: "no_headings" };
    const { texts, noted } = filesOf(reader, reading.records);
    return { ok: true, proposal: { ...reading.read, files: noted } as ListProposal, files: texts };
  } catch (error) {
    console.error("[adapting-propose-lists] reading a list failed:", error);
    return { ok: false, reason: "failed" };
  }
}
