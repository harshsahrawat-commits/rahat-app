/**
 * What Rahat proposes for a school's set-up from one of the school's own
 * files, for the onboarding case file (capability 6; docs/adapting-plan.md,
 * section 5.2, step 1: part N6 of pull request A3). Rahat already has five
 * readers, each made for one School set-up page: the year planner, the
 * timetable sheet, the report card (and the school's other documents, which
 * the same reader rebuilds), the letterhead and the salary sheet. On those
 * pages the admin checks what was read and saves it to the school. In
 * onboarding the school is not in Rahat yet, so what they read is kept in the
 * case as a proposed piece of set-up instead; nothing here saves anything,
 * and the week-two plan's apply step (A12) is what turns an approved proposal
 * into the school's set-up.
 *
 * This file is the pure half: the proposals' shapes, and the code that makes
 * each one from a reading. lib/adapting/propose.ts runs the readers on a file
 * and calls these. Every proposal is plain JSON, so A3 keeps it in the case as
 * it is; the logos cut from a letterhead are pictures, and travel beside it.
 *
 * Two readers need the school's own lists on their School set-up page, which
 * an onboarding school does not have yet:
 * - the year planner is read for the session the Rahat team names, with the
 *   Classes of the proposed import when there are any, or none, in which case
 *   every day is read for the whole school;
 * - the timetable sheet is read by names alone (readTimetableNames): the
 *   periods, Sections, subjects, rooms and teachers it names, who teaches
 *   what, and the week as written, each teacher matched by email or name to
 *   the staff list's reading when one is given.
 * The salary sheet gives only its layout, from the headings Rahat knows, and
 * the names of its pay lines: no row below the headings is read, and any
 * other cell of the headings row is left out and only its column named, so
 * a person's name or amount is not copied even from a payslip that writes
 * them beside their labels. In onboarding Rahat learns how the accounts
 * office writes its sheet, not what anyone is paid; the Rahat team checks
 * the proposal against the file before anything is kept.
 *
 * Pure: no Supabase, no React, no model.
 */

import type { DayKind, Saturdays } from "@/lib/calendar/days";
import { checkReading, type PlannerFlag, type RawReading } from "@/lib/calendar/planner";
import { checkDocumentBody } from "@/lib/documents/editor/schema";
import { layoutFromReading, type PageReading, type Unplaced } from "@/lib/documents/example-layout";
import { unknownFields } from "@/lib/documents/fields";
import type { DocumentFont } from "@/lib/documents/fonts";
import type { LetterheadPreset } from "@/lib/documents/look";
import type { SchoolDocumentKind } from "@/lib/documents/school-documents";
import { EMAIL_REGEX } from "@/lib/contact";
import type { StaffListProposal, StudentListProposal } from "./list-proposals";
import {
  columnProblems,
  cut,
  findHeadings as findPayHeadings,
  guessRole,
  HEADING_ROWS,
  LABEL_CHARS,
  layoutOf,
  readAmount,
  readColumns,
  readDay,
  SHEET_MAX_COLUMNS,
  type Column,
  type ColumnProblem,
  type Layout,
  type Role,
} from "@/lib/pay/sheet";
import { dayFrom, findHeadings, nameKey, sectionKey, UPLOAD_MAX_ROWS, type UploadColumn } from "@/lib/timetable/upload";
import type { Weekday } from "@/lib/timetable/week";

/** The session the Rahat team names for a planner: its dates place a date the planner writes without a year. */
export type ProposalSession = { name: string; startsOn: string; endsOn: string };

/** A Class a planner may name, by the id the caller gives it (the proposed import's record id, say). */
export type ProposalClass = { id: string; name: string };

/** A day of the year that breaks the ordinary week, as Rahat read it from the planner and checked it. */
export type ProposedDay = {
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  /** The Classes it is for, by the ids the caller gave; empty for the whole school. */
  classes: string[];
  /** Why it wants a second look, as School set-up's Calendar page puts it (lib/calendar/planner.ts). */
  flags: PlannerFlag[];
  /** Rahat's own words on what it was unsure of, or null. */
  note: string | null;
  /** It names no Class Rahat could find among those given, and is not for the whole school. */
  noClasses: boolean;
};

export type CalendarProposal = {
  kind: "calendar";
  session: ProposalSession;
  /** The school's Saturdays as the planner gives them, or null when it does not say clearly. */
  saturdays: Saturdays | null;
  days: ProposedDay[];
  /** Lines of the reading left out: outside the session, with no real date or no name, or repeated. */
  left: number;
};

/** A page rebuilt as a Rahat layout, checked as School set-up checks a draft before it saves one. */
export type ProposedLayout = {
  body: Record<string, unknown>;
  /** The places to fill that Rahat could not give a record, for a person to settle. */
  unplaced: Unplaced[];
  /** How many places Rahat gave a record. */
  placed: number;
};

export type ReportCardProposal = { kind: "report_card" } & ProposedLayout;

/** One of the school's other documents (a certificate, a letter, a circular, a form), of the kind the Rahat team said it is. */
export type DocumentProposal = { kind: "document"; documentKind: SchoolDocumentKind } & ProposedLayout;

export type LetterheadProposal = {
  kind: "letterhead";
  preset: LetterheadPreset;
  name: string;
  lines: string[];
  font: DocumentFont;
  /** Whether the school's logo was cut from the paper; the picture travels beside the proposal. */
  logo: boolean;
  /** Whether the board's logo was cut from the paper (only for two logos). */
  boardLogo: boolean;
};

/**
 * A teacher the timetable names: one per email the sheet gives, and one per
 * name written without an email, so two people who share a name and are told
 * apart by email, as the template asks, stay two. Matched to the staff list
 * by email, else by name, when one was given.
 */
export type ProposedTeacher = {
  /** The cell as the sheet first writes this teacher, which the week's lessons and who teaches what name them by. */
  words: string;
  /** Their name, without an email in brackets; the email itself when the sheet gives no name. */
  name: string;
  /** The email the sheet gives ("Sara Khan (sara@school.test)", or an email alone), or null. */
  email: string | null;
  /** The staff list's record this teacher is, when exactly one matches. */
  staffId: string | null;
  /** More than one person on the staff list matches: the sheet should name this teacher by an email only one of them has. */
  sameName: boolean;
  /** How many lessons of the week they teach. */
  lessons: number;
};

/** One lesson of the week, by the names the proposal lists. */
export type ProposedLesson = {
  /** The row of the sheet it came from, counted from 1 as Excel does. */
  row: number;
  day: Weekday;
  period: string;
  section: string;
  subject: string;
  /** The teacher, by their words in the proposal's list of teachers. */
  teacher: string;
  room: string | null;
};

/** A row of the sheet that is not taken into the proposal, and why. */
export type TimetableProblem =
  /** A cell that must be filled in is empty. */
  | { row: number; kind: "missing"; column: UploadColumn }
  /** No weekday by these words (Sunday included). */
  | { row: number; kind: "day"; words: string }
  /** The same lesson as an earlier row. */
  | { row: number; kind: "twice"; other: number };

/**
 * What a row left out for an empty cell, or for its day, does say; null where
 * it does not. A subject whose teacher is still to come is on the timetable
 * all the same, and counts where a Class's subjects are decided
 * (./apply-timetable.ts).
 */
export type LeftOutRow = { row: number; day: Weekday | null; period: string | null; section: string | null; subject: string | null; teacher: string | null };

/**
 * A row taken into the proposal that a person should look at: the same
 * teacher as an earlier row in the same period of the same day, with another
 * subject. One subject in several Sections at once is one lesson taught to
 * them together, and is not noted.
 */
export type TimetableNote = { row: number; kind: "teacherTwice"; other: number };

export type TimetableProposal = {
  kind: "timetable";
  /** In the order they ring: by number when every period is numbered, else as the sheet first names them. */
  periods: string[];
  sections: string[];
  subjects: string[];
  rooms: string[];
  teachers: ProposedTeacher[];
  /** Who teaches what: each Section's subject with its teachers (by their words), as the sheet first names them. */
  teaching: { section: string; subject: string; teachers: string[] }[];
  lessons: ProposedLesson[];
  problems: TimetableProblem[];
  /** Absent from a reading kept before 22 December 2026. */
  leftOut?: LeftOutRow[];
  notes: TimetableNote[];
};

export type SalaryProposal = {
  kind: "salary_sheet";
  /** How the sheet is read, as the salary flow remembers it for the next month (pay_batches' layout), with "CSV" or "Excel" for the sheet's name. */
  layout: Layout;
  /** Each column of the headings row whose heading Rahat knows, as written, with what it holds. */
  columns: Column[];
  /** The columns (counted from 0) whose heading Rahat does not know: left out, words and all, for the Rahat team to look at in the file. */
  unknown: number[];
  /** The pay lines a payslip would show, by name, as the sheet's headings write them. */
  earnings: string[];
  deductions: string[];
  /** What is wrong with the columns as a whole, as the salary flow would say before reading a row. */
  problems: ColumnProblem[];
};

/** What one file proposes for the school's set-up, by kind; a staff list and a student list (A4) are lib/adapting/list-proposals.ts. */
export type Proposal = CalendarProposal | TimetableProposal | ReportCardProposal | DocumentProposal | LetterheadProposal | SalaryProposal | StaffListProposal | StudentListProposal;

/** A planner's reading, checked against the session the Rahat team named and the Classes given (none: the whole school). */
export function calendarProposal(raw: RawReading, session: ProposalSession, classes: readonly ProposalClass[]): CalendarProposal {
  // Nothing is in the calendar yet, so no day is "already there".
  const read = checkReading(raw, { session: { startsOn: session.startsOn, endsOn: session.endsOn }, classes, existing: [] });
  return {
    kind: "calendar",
    session,
    saturdays: read.saturdays,
    days: read.days.map((d) => ({
      kind: d.kind,
      name: d.name,
      startsOn: d.startsOn,
      endsOn: d.endsOn,
      wholeSchool: d.wholeSchool,
      classes: d.classLevelIds,
      flags: d.flags,
      note: d.note,
      noClasses: d.noClasses,
    })),
    left: read.left,
  };
}

/**
 * A card's or a document's reading as a Rahat layout, checked as School
 * set-up checks the draft it saves (app/actions/setup-examples.ts): a body
 * the editor's schema takes, naming only records Rahat has. Null when it
 * fails the check.
 */
export function layoutProposal(reading: PageReading): ProposedLayout | null {
  const made = layoutFromReading(reading);
  const checked = checkDocumentBody(made.body);
  if (!checked.ok || unknownFields(checked.body).length > 0) return null;
  return { body: checked.body, unplaced: made.unplaced, placed: made.placed };
}

/** A person on the staff list's reading, as the timetable's teachers are matched to it. */
export type StaffName = { id: string; name: string; email?: string | null };

export type TimetableReading = { ok: true; proposal: TimetableProposal } | { ok: false; problem: "noHeader" | "empty" | "tooMany" };

/** Every column but the room must be filled in, as for the timetable upload. */
const NEEDED: readonly UploadColumn[] = ["day", "period", "section", "subject", "teacher"];

/** Text as a proposal keeps it: one line, no control characters, no spaces at the ends. */
function tidy(words: string): string {
  return words.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
}

/** "3", "P3" and "Period 3" are one period, as the timetable upload reads them; any other name is itself. */
export function periodKey(words: string): string {
  const numbered = nameKey(words).match(/^(?:p|pd|period)?(\d+)$/);
  return numbered ? `#${Number(numbered[1])}` : nameKey(words);
}

/**
 * A Section cell names its own Class when it starts with the Class's words
 * and the Class's words end there: at a space or a mark ("4-A", "4(A)",
 * "Class 10 B"), where its digits meet a letter ("4A"), or with one letter
 * left to end the cell ("XA", "IXB", "KGA"). "Violet" beside Class "V" or
 * "VI", or "Iris" beside "I", does not: the letters only happen to match, and
 * each is that Class's own Section ("V Violet", "VI Violet").
 */
function namesItsClass(section: string, klass: string): boolean {
  const bare = (words: string) => words.replace(/^\s*(class|grade|std\.?|standard)\s+/i, "").trim();
  const k = bare(klass);
  const s = bare(section);
  if (!k || s.length <= k.length || s.slice(0, k.length).toLowerCase() !== k.toLowerCase()) return false;
  const rest = Array.from(s.slice(k.length));
  const next = rest[0]!;
  if (/[\s.\-\u2013\u2014_/(]/.test(next)) return true;
  return /\p{L}/u.test(next) && (/\d$/.test(k) || rest.length === 1);
}

/** Names by key, each kept as the sheet first writes it, in the order first met. */
function nameList() {
  const byKey = new Map<string, string>();
  return {
    /** The name this key is kept as: the words given, if the key is new. */
    add(key: string, words: string): string {
      const kept = byKey.get(key);
      if (kept !== undefined) return kept;
      byKey.set(key, words);
      return words;
    },
    keys: () => [...byKey.keys()],
    names: () => [...byKey.values()],
    get: (key: string) => byKey.get(key)!,
  };
}

/** Keys that name more than one thing map to every one of them. */
function index<T>(items: readonly T[], key: (item: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

/**
 * A timetable sheet read by names alone, for a school that has no lists in
 * Rahat yet: the same headings, days and periods the timetable upload reads
 * (lib/timetable/upload.ts), but every name is taken as the sheet writes it
 * rather than matched to the school's, so the proposal lists the periods,
 * Sections, subjects, rooms and teachers the week needs. Rows before the
 * headings and empty rows are passed over.
 */
export function readTimetableNames(rows: readonly (readonly string[])[], staff: readonly StaffName[] = []): TimetableReading {
  const headings = findHeadings(rows);
  if (!headings) return { ok: false, problem: "noHeader" };
  const body = rows.slice(headings.at + 1);
  const filled = body.filter((r) => r.some((c) => c.trim() !== "")).length;
  if (filled === 0) return { ok: false, problem: "empty" };
  if (filled > UPLOAD_MAX_ROWS) return { ok: false, problem: "tooMany" };

  const cellAt = (row: readonly string[], at: number | null) => (at === null ? "" : tidy(row[at] ?? ""));
  const periods = nameList();
  const sections = nameList();
  const subjects = nameList();
  const rooms = nameList();
  const teachers = new Map<string, { words: string; name: string; email: string | null; lessons: number }>();
  const teaching = new Map<string, { section: string; subject: string; teachers: string[] }>();
  const lessons: ProposedLesson[] = [];
  const problems: TimetableProblem[] = [];
  const leftOut: LeftOutRow[] = [];
  const notes: TimetableNote[] = [];
  const seenLesson = new Map<string, number>();
  const seenTeacher = new Map<string, { row: number; subject: string }>();

  body.forEach((row, i) => {
    if (row.every((c) => c.trim() === "")) return;
    const at = headings.at + 2 + i; // Excel counts rows from 1, after the headings' row.
    const words = Object.fromEntries(NEEDED.map((c) => [c, cellAt(row, headings.columns[c])])) as Record<UploadColumn, string>;
    const room = cellAt(row, headings.columns.room);
    // A Class column beside the Section column: "4" and "A" are "4 A"; a
    // Section cell that already names its Class ("4" and "4-A") is taken as
    // it is (namesItsClass).
    const klass = cellAt(row, headings.classColumn);
    if (klass && words.section) {
      if (!namesItsClass(words.section, klass)) words.section = `${klass} ${words.section}`;
    } else if (klass) {
      words.section = klass;
    }
    const missing = NEEDED.find((c) => words[c] === "");
    const day = dayFrom(words.day);
    if (missing || day === null) {
      problems.push(missing ? { row: at, kind: "missing", column: missing } : { row: at, kind: "day", words: words.day });
      leftOut.push({ row: at, day, period: words.period || null, section: words.section || null, subject: words.subject || null, teacher: words.teacher || null });
      return;
    }

    const pKey = periodKey(words.period);
    const sKey = sectionKey(words.section);
    // "Mathematics (4-A)", as Rahat's timetable template writes it, is
    // Mathematics for 4-A; any other bracket is part of the subject's name.
    const bracketed = words.subject.match(/^(.+?)\s*\(([^()]*)\)$/);
    const subjectWords = bracketed && sectionKey(bracketed[2]!) === sKey ? bracketed[1]! : words.subject;
    const subjectKey = nameKey(subjectWords);
    // "Sara Khan (sara@school.test)", as the template writes it, is Sara
    // Khan, known by her email; a cell that is only an email is that person.
    // A teacher is one person per email, else per name.
    const withEmail = words.teacher.match(/^(.+?)\s*\(([^()\s]+@[^()\s]+)\)$/);
    const onlyEmail = !withEmail && /^[^\s@()]+@[^\s@()]+$/.test(words.teacher);
    const teacherName = withEmail ? withEmail[1]! : words.teacher;
    const email = withEmail ? withEmail[2]!.toLowerCase() : onlyEmail ? words.teacher.toLowerCase() : null;
    const teacherKey = email ? `@${email}` : nameKey(teacherName);

    const lessonKey = `${day}|${pKey}|${sKey}|${subjectKey}|${teacherKey}`;
    const before = seenLesson.get(lessonKey);
    if (before !== undefined) {
      problems.push({ row: at, kind: "twice", other: before });
      return;
    }
    seenLesson.set(lessonKey, at);
    const busy = seenTeacher.get(`${teacherKey}|${day}|${pKey}`);
    if (busy && busy.subject !== subjectKey) notes.push({ row: at, kind: "teacherTwice", other: busy.row });
    if (!busy) seenTeacher.set(`${teacherKey}|${day}|${pKey}`, { row: at, subject: subjectKey });

    const lesson: ProposedLesson = {
      row: at,
      day,
      period: periods.add(pKey, words.period),
      section: sections.add(sKey, words.section),
      subject: subjects.add(subjectKey, subjectWords),
      teacher: "",
      room: room ? rooms.add(nameKey(room), room) : null,
    };
    const teacher = teachers.get(teacherKey) ?? { words: words.teacher, name: teacherName, email, lessons: 0 };
    // Known first by an email alone, then by a name: the name is theirs.
    if (withEmail && teacher.email !== null && teacher.name.toLowerCase() === teacher.email) teacher.name = teacherName;
    teacher.lessons += 1;
    teachers.set(teacherKey, teacher);
    lesson.teacher = teacher.words;
    lessons.push(lesson);

    const taughtKey = `${sKey}|${subjectKey}`;
    const taught = teaching.get(taughtKey) ?? { section: lesson.section, subject: lesson.subject, teachers: [] };
    if (!taught.teachers.includes(teacher.words)) taught.teachers.push(teacher.words);
    teaching.set(taughtKey, taught);
  });

  const periodKeys = periods.keys();
  const ordered = periodKeys.every((k) => k.startsWith("#"))
    ? [...periodKeys].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
    : periodKeys;

  const byEmail = index(staff, (s) => (s.email ? s.email.trim().toLowerCase() : null));
  const byName = index(staff, (s) => nameKey(tidy(s.name)) || null);
  const proposed: ProposedTeacher[] = [...teachers.values()].map((t) => {
    // By email first; by name when the email is not on the staff list or there is none, and there is a name.
    const found = (t.email ? byEmail.get(t.email) : undefined) ?? (t.name.toLowerCase() !== t.email ? byName.get(nameKey(t.name)) : undefined);
    return {
      words: t.words,
      name: t.name,
      email: t.email,
      staffId: found?.length === 1 ? found[0]!.id : null,
      sameName: (found?.length ?? 0) > 1,
      lessons: t.lessons,
    };
  });

  return {
    ok: true,
    proposal: {
      kind: "timetable",
      periods: ordered.map(periods.get),
      sections: sections.names(),
      subjects: subjects.names(),
      rooms: rooms.names(),
      teachers: proposed,
      teaching: [...teaching.values()],
      lessons,
      problems,
      leftOut,
      notes,
    },
  };
}

export type SalaryReading = { ok: true; proposal: SalaryProposal } | { ok: false; problem: "noHeader" };

/** A cell that holds a value, not a heading: an amount, a day or an email ("38,200", "01/11/2026"). */
function holdsAValue(words: string): boolean {
  const day = readDay(words);
  return typeof readAmount(words) === "number" || (day !== null && day !== "bad") || EMAIL_REGEX.test(words.trim());
}

/**
 * The salary sheet's headings row (counted from 0), as the salary flow finds
 * it (lib/pay/sheet.ts, findHeadings), but never a row with a cell that holds
 * a value: a payslip's "Name: | Ramesh Kumar | Net Pay | 38,200", or a
 * person's row under headings Rahat does not know ("4 | Ramesh Kumar |
 * Employee | IT | 42000"), is not taken as the headings.
 */
function salaryHeadings(rows: readonly (readonly string[])[]): number | null {
  for (let r = 0; r < Math.min(rows.length, HEADING_ROWS); r++) {
    const row = rows[r]!;
    if (findPayHeadings([row as string[]]) === 0 && !row.some(holdsAValue)) return r;
  }
  return null;
}

/**
 * A salary sheet's layout, as the salary flow reads it (lib/pay/sheet.ts):
 * the headings row under any title, what each column holds (Rahat's guess,
 * or the Rahat team's own choice, one role per column of the proposal in
 * order), the layout the salary flow would remember for next month, and the
 * pay lines' names. `from` is the file's kind, which the layout names in
 * place of the sheet's own name (a workbook of payslips may name each sheet
 * after its person).
 *
 * No row below the headings is read, and of the headings row only the
 * headings Rahat knows are copied: any other cell (a heading Rahat does not
 * know, or a person's name or code written beside its label, as on a
 * payslip) is left out and only its column is named, for the Rahat team to
 * look at in the file before anything is kept. A row with a cell that holds
 * an amount, a day or an email is never taken as the headings.
 */
export function salaryLayoutProposal(rows: readonly (readonly string[])[], from: "csv" | "excel", chosen: readonly Role[] | null = null): SalaryReading {
  const at = salaryHeadings(rows);
  if (at === null) return { ok: false, problem: "noHeader" };
  const unknown: number[] = [];
  const known = rows[at]!.slice(0, SHEET_MAX_COLUMNS).map((words, index) => {
    if (guessRole(words) !== "skip") return words;
    if (words.trim() !== "") unknown.push(index);
    return "";
  });
  // readColumns() leaves out an empty heading, so the columns are the known ones, each at its own place.
  const columns = readColumns(known, null, chosen ? [...chosen] : null);
  // A pay line is named by its column's heading, as readRows() labels it.
  const lineName = (c: Column) => cut(c.heading, LABEL_CHARS).trim();
  return {
    ok: true,
    proposal: {
      kind: "salary_sheet",
      layout: layoutOf(from === "csv" ? "CSV" : "Excel", at + 1, columns),
      columns,
      unknown,
      earnings: columns.filter((c) => c.role === "earning").map(lineName),
      deductions: columns.filter((c) => c.role === "deduction").map(lineName),
      problems: columnProblems(columns),
    },
  };
}
