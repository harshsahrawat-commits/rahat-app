/**
 * What Rahat read in a document or a photo of a school's case file, as the
 * Rahat team sees it (docs/adapting-plan.md, section 5.2, step 1; pull
 * request A3): the words of the page that shows it, and each kept proposal
 * worked out from its row into a line for the case's list and into sections
 * a person can check against the file. Pure, so it is tested without
 * rendering the page (vitest here cannot load a .tsx file).
 *
 * A proposal is proposed set-up: nothing here is saved to the school. The
 * case file is the Rahat team's alone (the owner's decisions 8 and 18):
 * these words are never shown to anyone at a school.
 */

import { findingsMisfit } from "@/lib/adapting/case-findings";
import { CASE_READERS, keptProposal, readerMisfit, type CaseReader } from "@/lib/adapting/case-reading";
import type { ClassAnswer, StaffListProposal, StudentListProposal } from "@/lib/adapting/list-proposals";
import type { ColumnRole as StaffColumnRole, Placement, RowNote as StaffRowNote, RowProblem as StaffRowProblem } from "@/lib/adapting/staff-list";
import { classKey, type ClassChoice, type ColumnRole as StudentColumnRole, type RowNote as StudentRowNote, type RowProblem as StudentRowProblem } from "@/lib/adapting/student-list";
import type { ClassWord } from "@/lib/settings/registry";
import type {
  CalendarProposal,
  DocumentProposal,
  LetterheadProposal,
  Proposal,
  ProposedDay,
  ReportCardProposal,
  SalaryProposal,
  TimetableProblem,
  TimetableProposal,
} from "@/lib/adapting/proposals";
import { KIND_LABEL, SATURDAYS_SHORT } from "@/lib/calendar/words";
import { documentText } from "@/lib/documents/editor/schema";
import { DOCUMENT_FONTS } from "@/lib/documents/fonts";
import { SCHOOL_DOCUMENT_KIND_NAMES, SCHOOL_DOCUMENT_KINDS } from "@/lib/documents/school-documents";
import { SHEET_WORDS } from "@/lib/pay/sheet-words";
import { ROLES, type Role } from "@/lib/pay/sheet";
import { rangeInWords, dayInWords } from "@/lib/school/dates";
import { dayInIndia } from "../team-view";
import { caseFileHref, type FileRead, type SourceRead } from "./case-view";
import { READ_COPY } from "./reading-copy";

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

const w = READ_COPY;

/** The rows a table shows; a week of 3,000 lessons is not drawn whole. */
export const ROWS_SHOWN = 400;

// ─── the shapes a page draws ─────────────────────────────────────────────────

export type ReadTable = { label: string; columns: string[]; rows: string[][]; cut: string | null };
/** One part of a reading: a heading, plain lines, a table, and the words of a rebuilt page. */
export type ReadSection = { title: string; lines: string[]; table: ReadTable | null; words: string | null };

export type ProposalPicture = { id: string; label: string; href: string };

export type ProposalView = {
  id: string;
  kind: string;
  /** "Year planner, 2026-27". */
  title: string;
  /** One line for the case's list: "Year planner: 42 days, 5 to look at". */
  line: string;
  /** "Read on 24 Nov 2026". */
  readOn: string;
  checked: boolean;
  /** "Checked against the file on 24 Nov 2026", or "Not checked against the file yet". */
  checkedWords: string;
  /** "Set aside on 24 Nov 2026" for an earlier reading; null for the one in use. */
  removedWords: string | null;
  sections: ReadSection[];
  pictures: ProposalPicture[];
  /** A salary sheet's columns as read, for reading it again with the member's own choices; null for every other kind. */
  salaryColumns: { letter: string; heading: string; role: Role }[] | null;
  /** A staff list's or a student list's answers as read, for reading it again with the member's own; null for every other kind. */
  listAnswers: ListAnswersView | null;
  /** Where a list's records are downloaded in the import format; null for every other kind. */
  download: { href: string; lead: string } | null;
  /** The body could not be read back as a proposal of its kind. */
  cannotShow: boolean;
};

function table(label: string, columns: string[], rows: string[][]): ReadTable {
  return { label, columns, rows: rows.slice(0, ROWS_SHOWN), cut: rows.length > ROWS_SHOWN ? w.read.cutRows(ROWS_SHOWN, rows.length) : null };
}

const section = (title: string, lines: string[], tableOrNull: ReadTable | null = null, words: string | null = null): ReadSection => ({ title, lines, table: tableOrNull, words });

const list = (items: readonly string[], none: string) => (items.length === 0 ? none : items.join(", "));

// ─── the year planner ────────────────────────────────────────────────────────

function dayLooks(d: ProposedDay): string[] {
  const looks: string[] = [];
  if (d.flags.includes("unsure")) looks.push(d.note ? `Rahat wasn't sure: ${d.note}` : "Rahat wasn't sure of this one.");
  if (d.flags.includes("classes") || d.noClasses) looks.push("It names a Class Rahat couldn't place.");
  if (d.flags.includes("oneDay")) looks.push("Rahat could read only one day.");
  if (d.flags.includes("cut")) looks.push("Cut to the session's dates.");
  return looks;
}

function calendarView(p: CalendarProposal): { title: string; line: string; sections: ReadSection[] } {
  const toLook = p.days.filter((d) => dayLooks(d).length > 0).length;
  const days = count(p.days.length, "day", "days");
  const rows = p.days.map((d) => [
    d.startsOn === d.endsOn ? (dayInWords(d.startsOn) ?? d.startsOn) : rangeInWords(d.startsOn, d.endsOn),
    d.name,
    KIND_LABEL[d.kind] ?? d.kind,
    d.wholeSchool ? "Whole school" : d.classes.length > 0 ? count(d.classes.length, "Class", "Classes") : "Some Classes",
    dayLooks(d).join(" "),
  ]);
  return {
    title: `${w.kinds.calendar}, ${p.session.name}`,
    line: `${w.kinds.calendar} for ${p.session.name}: ${days}${toLook > 0 ? `, ${toLook} to look at` : ""}`,
    sections: [
      section("The session", [
        `${p.session.name}: ${rangeInWords(p.session.startsOn, p.session.endsOn)}.`,
        p.saturdays ? `The planner says: ${SATURDAYS_SHORT[p.saturdays] ?? p.saturdays}.` : "The planner doesn't say clearly which Saturdays the school opens.",
      ]),
      section(
        "Holidays, exam weeks and other days",
        [
          p.days.length === 0 ? "Rahat found no day in this planner that breaks the ordinary week." : `${days} read${toLook > 0 ? `, ${toLook} to look at` : ""}.`,
          ...(p.left > 0 ? [`${count(p.left, "line was", "lines were")} left out: outside the session, with no real date or no name, or repeated.`] : []),
        ],
        p.days.length > 0 ? table("The days Rahat read", ["When", "What", "Kind", "For", "To look at"], rows) : null,
      ),
    ],
  };
}

// ─── the timetable sheet ─────────────────────────────────────────────────────

const WEEKDAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const TIMETABLE_COLUMN = { day: "day", period: "period", section: "Section", subject: "subject", teacher: "teacher", room: "room" } as const;

function timetableProblem(p: TimetableProblem): string {
  if (p.kind === "missing") return `No ${TIMETABLE_COLUMN[p.column] ?? p.column} is written.`;
  if (p.kind === "day") return `"${p.words}" is not a weekday Rahat knows.`;
  return `The same lesson as row ${p.other}.`;
}

function timetableView(p: TimetableProposal): { title: string; line: string; sections: ReadSection[] } {
  const lessons = count(p.lessons.length, "lesson", "lessons");
  const left = p.problems.length;
  const sections: ReadSection[] = [
    section("What the week needs", [
      `Periods: ${list(p.periods, "none")}.`,
      `Sections: ${list(p.sections, "none")}.`,
      `Subjects: ${list(p.subjects, "none")}.`,
      `Rooms: ${list(p.rooms, "none named")}.`,
    ]),
    section(
      "Teachers",
      [count(p.teachers.length, "teacher is named.", "teachers are named.")],
      table(
        "The teachers the sheet names",
        ["Name", "Email address", "Lessons a week", "To look at"],
        p.teachers.map((t) => [t.name, t.email ?? "", String(t.lessons), t.sameName ? "More than one person on the staff list has this name: the sheet should name this teacher by email." : ""]),
      ),
    ),
    section(
      "Who teaches what",
      [],
      table(
        "Each Section's subjects and their teachers",
        ["Section", "Subject", "Teachers"],
        p.teaching.map((t) => [t.section, t.subject, t.teachers.join(", ")]),
      ),
    ),
  ];
  if (left > 0) {
    sections.push(
      section(
        "Rows left out",
        [`${count(left, "row is", "rows are")} not in the reading. Fix them in the sheet, upload it and read it again.`],
        table(
          "Rows of the sheet that were left out, and why",
          ["Row", "Why"],
          p.problems.map((x) => [String(x.row), timetableProblem(x)]),
        ),
      ),
    );
  }
  if (p.notes.length > 0) {
    sections.push(
      section(
        "Rows to look at",
        p.notes.map((n) => `Row ${n.row}: the same teacher as row ${n.other}, in the same period of the same day, with another subject.`),
      ),
    );
  }
  sections.push(
    section(
      "The week as written",
      [],
      table(
        "Every lesson of the week",
        ["Row", "Day", "Period", "Section", "Subject", "Teacher", "Room"],
        p.lessons.map((l) => [String(l.row), WEEKDAY_NAMES[l.day] ?? String(l.day), l.period, l.section, l.subject, l.teacher, l.room ?? ""]),
      ),
    ),
  );
  return {
    title: w.kinds.timetable,
    line: `${w.kinds.timetable}: ${lessons} for ${count(p.sections.length, "Section", "Sections")}, ${count(p.teachers.length, "teacher", "teachers")}${left > 0 ? `, ${count(left, "row", "rows")} left out` : ""}`,
    sections,
  };
}

// ─── a report card, or another of the school's documents ─────────────────────

function layoutView(p: ReportCardProposal | DocumentProposal): { title: string; line: string; sections: ReadSection[] } {
  const what = p.kind === "report_card" ? w.kinds.report_card : (SCHOOL_DOCUMENT_KIND_NAMES[p.documentKind] ?? w.kinds.document);
  const open = p.unplaced.length;
  const places = `${count(p.placed, "place", "places")} given a record${open > 0 ? `, ${open} for a person to settle` : ""}`;
  const sections: ReadSection[] = [section("The page as Rahat rebuilt it", [`${places}.`], null, documentText(p.body).trim() || null)];
  if (open > 0) {
    sections.push(
      section(
        "Places Rahat could not fill",
        [],
        table(
          "Places on the page with no record yet",
          ["On the page", "Why", "Rahat's note"],
          p.unplaced.map((u) => [u.label, u.reason === "unsure" ? (u.maybe ? `Rahat is unsure: it might be ${u.maybe}.` : "Rahat is unsure which record this is.") : "Rahat has no record for this.", u.note]),
        ),
      ),
    );
  }
  return { title: what, line: `${what}: ${places}`, sections };
}

// ─── the letterhead ──────────────────────────────────────────────────────────

const PRESET_WORDS: Record<string, string> = {
  centred: "The logo above the name, all centred",
  two_logos: "Two logos, one each side of the name",
  logo_left: "The logo on the left of the name",
};

function letterheadView(p: LetterheadProposal): { title: string; line: string; sections: ReadSection[] } {
  const font = DOCUMENT_FONTS[p.font];
  const logos = [p.logo ? "the school's logo" : null, p.boardLogo ? "the board's logo" : null].filter((x): x is string => x !== null);
  return {
    title: w.kinds.letterhead,
    line: `${w.kinds.letterhead}: ${p.name || "no name read"}${logos.length > 0 ? `, with ${logos.join(" and ")}` : ", no logo cut out"}`,
    sections: [
      section("What the paper carries", [
        `Layout: ${PRESET_WORDS[p.preset] ?? p.preset}.`,
        p.name ? `Name: ${p.name}` : "No name was read.",
        ...p.lines.map((l, i) => `Line ${i + 1}: ${l}`),
        font ? `Font: ${font.name}, which looks like ${font.looksLike}.` : `Font: ${p.font}.`,
        logos.length > 0 ? `Cut out of the picture: ${logos.join(" and ")}.` : "No logo was cut out of the picture.",
      ]),
    ],
  };
}

// ─── the salary sheet ────────────────────────────────────────────────────────

/** A column's place as Excel names it: 0 is A, 26 is AA. */
export function columnLetter(index: number): string {
  let n = Math.max(0, Math.floor(index));
  let letters = "";
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letters;
}

function salaryView(p: SalaryProposal): { title: string; line: string; sections: ReadSection[] } {
  const e = SHEET_WORDS.errors;
  const problems = p.problems.map((x) => (x.kind === "twoColumns" ? e.twoColumns(SHEET_WORDS.roles[x.role] ?? x.role) : x.kind === "noOne" ? e.noOne : e.tooManyLines));
  const lines = p.earnings.length + p.deductions.length;
  const sections: ReadSection[] = [
    section(
      "How Rahat read the columns",
      [`The headings are on row ${p.layout.header_row}. Only headings are read: no person's name or pay is copied.`, ...problems],
      table(
        "Each column Rahat knows, and what it holds",
        ["Column", "Heading in the sheet", "Holds"],
        p.columns.map((c) => [columnLetter(c.index), c.heading, SHEET_WORDS.roles[c.role] ?? c.role]),
      ),
    ),
    section("What a payslip would show", [`Earnings: ${list(p.earnings, "none")}.`, `Deductions: ${list(p.deductions, "none")}.`]),
  ];
  if (p.unknown.length > 0) {
    sections.push(
      section("Columns left out", [
        `${count(p.unknown.length, "column has", "columns have")} a heading Rahat does not know, so ${p.unknown.length === 1 ? "it is" : "they are"} left out, words and all: ${p.unknown.map(columnLetter).join(", ")}. Look at ${p.unknown.length === 1 ? "it" : "them"} in the file.`,
      ]),
    );
  }
  return {
    title: w.kinds.salary_sheet,
    line: `${w.kinds.salary_sheet}: ${count(p.columns.length, "column", "columns")} read, ${count(lines, "pay line", "pay lines")}${p.unknown.length > 0 ? `, ${p.unknown.length} left out` : ""}${problems.length > 0 ? `, ${problems.length} to fix` : ""}`,
    sections,
  };
}

// ─── the staff list and the student list ─────────────────────────────────────

/** Rows as words: "row 4", "rows 4, 7 and 9", the first 30 of a long list and how many more. */
export function rowsInWords(rows: readonly number[]): string {
  const shown = rows.slice(0, 30).map(String);
  if (rows.length === 1) return `row ${shown[0]}`;
  if (rows.length > 30) return `rows ${shown.join(", ")} and ${rows.length - 30} more`;
  return `rows ${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

const q = (words: string) => `"${words}"`;
const PARENT_WORDS: Record<string, string> = { father: "father", mother: "mother", guardian: "guardian" };
const placementName = (kind: string | null | undefined) => (kind ? ((w.placements as Record<string, string>)[kind] ?? kind) : "");
const staffColumnName = (role: string) => (w.staffColumns as Record<string, string>)[role] ?? role;
const studentColumnName = (role: string) => (w.studentColumns as Record<string, string>)[role] ?? role;

/** Why a staff list's row is not a record, in words. */
export function staffProblemWords(p: StaffRowProblem): string {
  switch (p.kind) {
    case "noName":
      return "No name.";
    case "longName":
      return `The name is longer than 120 characters: ${q(p.words)}.`;
    case "post":
      if (p.words === "") return "No post is written, and nothing else in the row says what kind of staff this is.";
      return p.couldBe && p.couldBe.length > 0
        ? `Rahat reads the post ${q(p.words)} two ways (${p.couldBe.map(placementName).join(" or ")}): choose its kind below.`
        : `Rahat can't place the post ${q(p.words)}: choose its kind below.`;
    case "longPost":
      return `The post title ${q(p.words)} is longer than 40 characters.`;
    case "admin":
      return "This is the admin, whose account school:create makes, so the row is not a staff record.";
    case "day":
      return `${q(p.words)} under ${q(p.heading)} is not a day Rahat can read.`;
    case "leftBeforeJoined":
      return "The day they left is before the day they joined.";
    case "phone":
      return `${q(p.words)} is not a phone number of 10 to 15 digits.`;
    case "email":
      return `${q(p.words)} is not an email address.`;
    case "longCode":
      return `The employee code ${q(p.words)} is longer than 200 characters.`;
    case "sameCode":
      return `The employee code ${p.code} is on more than one row.`;
  }
}

/** What Rahat noticed in a staff list, in words. */
export function staffNoteWords(n: StaffRowNote): string {
  switch (n.kind) {
    case "sameName":
      return `${n.name} is on ${rowsInWords(n.rows)}: two people, never joined. Check they are not one person entered twice.`;
    case "vacant":
      return `Row ${n.row} is a vacant post: left out.`;
    case "group":
      return `Row ${n.row}, ${q(n.words)}, names a group of the staff, not a person.`;
    case "guessed":
      return `Row ${n.row}'s post was placed by ${n.placedBy === "department" ? "its department" : n.placedBy === "group" ? "the group heading above it" : 'its "Teaching" category'}: check it.`;
    case "partOfSchool":
      // A head the list ties to one part of the school would see the whole school on the principal's side.
      return `Row ${n.row}'s ${n.from === "post" ? "post" : n.from === "department" ? "department" : "group heading"} names one part of the school, ${q(n.words)}: give them "In charge of a part of the school" and its Classes, or they would see the whole school.`;
    case "placeholderPhone":
      return `A phone that is nobody's (one digit repeated, or the digits in order) is left off on ${rowsInWords(n.rows)}.`;
  }
}

/** Why a student list's row makes no records, in words. */
export function studentProblemWords(p: StudentRowProblem): string {
  switch (p.kind) {
    case "noName":
      return "No name.";
    case "longName":
      return `The name is longer than Rahat keeps: ${q(p.words)}.`;
    case "name":
      return `${q(p.words)} in the name column has a number or a sign in it: not a child's name as Rahat can write it.`;
    case "notAChild":
      return `${q(p.words)} is not a child's row. The rows under it are not placed by the heading above it.`;
    case "noClass":
      return "No Class: the row names none, and no heading above it does.";
    case "class":
      return `${q(p.words)} under ${q(p.heading)} is not a Class Rahat can read: say which Class it is below.`;
    case "longClass":
      return `The Class's name ${q(p.words)} is longer than 40 characters.`;
    case "classShortName":
      return `${q(p.words)} is longer than 12 characters: give it a short name below, for its Sections' labels.`;
    case "sameClassName":
      return `${q(p.words)} would get the same name or short name as another Class of the list: give one of them another below.`;
    case "twoSections":
      return `The Class cell ${q(p.words)} names one Section and the Section column names ${q(p.section)}.`;
    case "noSection":
      return "No Section, in a Class whose other rows name theirs.";
    case "longSection":
      return `The Section ${q(p.words)} is longer than Rahat keeps.`;
    case "day":
      return `${q(p.words)} under ${q(p.heading)} is not a day Rahat can read.`;
    case "noAdmissionDay":
      return "No admission day: name one below for children whose row gives none.";
    case "bornAfterAdmission":
      return "The date of birth is after the admission day.";
    case "longAdmissionNo":
      return `The admission number ${q(p.words)} is longer than Rahat keeps.`;
    case "sameAdmissionNo":
      return `The admission number ${p.admissionNo} is on more than one row.`;
    case "longRollNo":
      return `The roll number ${q(p.words)} is longer than Rahat keeps.`;
    case "longParentName":
      return `The ${PARENT_WORDS[p.who] ?? p.who}'s name ${q(p.words)} is longer than Rahat keeps.`;
    case "longRelation":
      return `The relation ${q(p.words)} is longer than 40 characters.`;
    case "phone":
      return `${q(p.words)} under ${q(p.heading)} is not a phone number of 10 to 15 digits.`;
    case "email":
      return `${q(p.words)} under ${q(p.heading)} is not an email address.`;
  }
}

/** What Rahat noticed in a student list, in words. */
export function studentNoteWords(n: StudentRowNote): string {
  const what = (x: "phone" | "email") => (x === "phone" ? "A phone" : "An email");
  switch (n.kind) {
    case "group":
      return `Row ${n.row}, ${q(n.words)}, names the Class and Section of the rows under it.`;
    case "classColumn":
      return `The column ${q(n.heading)} holds the Class or the Section in ${rowsInWords(n.rows)}, so none of them is placed. Choose "Class" or "Section" for it below and read the list again.`;
    case "total":
      return `Row ${n.row}, ${q(n.words)}, counts children: left out.`;
    case "admittedOnChosen":
      return `The admission day you named is used for ${rowsInWords(n.rows)}.`;
    case "classOnAdmission":
      return `Admitted before this session, and the list does not say into which Class: the Class they are in now is written for ${rowsInWords(n.rows)}. The school should correct any child who joined in another Class.`;
    case "contactOfWhom":
      return `${what(n.what)} the list does not say whose it is, in a row that names two parents or none: left off on ${rowsInWords(n.rows)}.`;
    case "secondContact":
      return `${what(n.what)} for a parent the guardian column names again: the parent's own is kept and this one left off, on ${rowsInWords(n.rows)}.`;
    case "contactNoName":
      return `A phone or an email for the ${PARENT_WORDS[n.who] ?? n.who}, whom the row does not name: left off on ${rowsInWords(n.rows)}.`;
    case "placeholderPhone":
      return `A phone that is nobody's (one digit repeated, or the digits in order) is left off on ${rowsInWords(n.rows)}.`;
    case "lateParent":
      return `A parent the list marks as having died gets no record of their own, and their phone or email is left off, on ${rowsInWords(n.rows)}. Their name stays on the child's record.`;
    case "noParent":
      return `No living parent or guardian is named on ${rowsInWords(n.rows)}.`;
    case "sameParent":
      return `${n.name} is one parent's record for the children on ${rowsInWords(n.rows)}: the same name, and the same phone or email.`;
    case "sameEmail":
      return `One email is on two people's records, on ${rowsInWords(n.rows)}: only one of them can sign in with it.`;
    case "maybeSiblings":
      return `The same father's and mother's names with nothing else to join them by, on ${rowsInWords(n.rows)}: they may be one family, and are not joined.`;
    case "sameName":
      return `${n.name} twice, on ${rowsInWords(n.rows)}, in one Section or with the same date of birth: perhaps one child entered twice.`;
  }
}

/** One answer for a Class's words, in words. */
export function classChoiceWords(c: ClassChoice): string {
  switch (c.kind) {
    case "numbered":
      return `Class ${ROMAN_NUMERALS[c.level] ?? c.level}`;
    case "named":
      return `A Class of the school's own${c.level !== null ? `, at the level of ${w.lists.levels[String(c.level)] ?? c.level}` : ""}${c.shortName ? `, short name ${c.shortName}` : ""}`;
    case "withSection":
      return `Class ${c.classWords}${c.section ? `, Section ${c.section}` : ", no Section"}`;
    case "none":
      return "Not a Class";
  }
}

export const ROMAN_NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** A list's answers as the form to read it again starts from. */
export type ListAnswersView =
  | {
      reader: "staff_list";
      /** The row the Rahat team named for the headings; null where Rahat found it, on `readRow`. */
      headingsRow: number | null;
      readRow: number;
      columns: { letter: string; heading: string; role: StaffColumnRole }[];
      posts: { key: string; post: string; rows: number; chosen: Placement | null; reads: string }[];
    }
  | {
      reader: "student_list";
      session: { name: string; startsOn: string; endsOn: string };
      headingsRow: number | null;
      readRow: number;
      columns: { letter: string; heading: string; role: StudentColumnRole }[];
      admittedOn: string | null;
      under: string | null;
      classWord: ClassWord | null;
      /** Words Rahat could not read, and words already answered: each with its answer, if any. */
      classes: { key: string; words: string; rows: number; choice: ClassChoice | null }[];
    };

const isText = (v: unknown): v is string => typeof v === "string";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function staffListView(p: StaffListProposal): { title: string; line: string; sections: ReadSection[] } {
  // The admin's row is not a mistake to fix: school:create makes that
  // account. It is said once, under "To look at", never among the rows to fix.
  const adminRows = [...new Set(p.problems.filter((x) => x.kind === "admin").map((x) => x.row))];
  const toFix = p.problems.filter((x) => x.kind !== "admin");
  const blocked = new Set(toFix.map((x) => x.row)).size;
  const sections: ReadSection[] = [
    section(
      "How Rahat read the columns",
      [
        `The headings are on row ${p.headingsRow}${p.answers.headingsRow !== null ? ", as you said" : ""}.`,
        ...p.columnProblems.map((x) => (x.kind === "noName" ? "No column holds the name: choose the one that does below." : `Two columns hold the ${staffColumnName(x.role).toLowerCase()}: choose one below.`)),
      ],
      table(
        "Each column and what it holds",
        ["Column", "Heading in the list", "Holds"],
        p.columns.map((c) => [columnLetter(c.index), c.heading, staffColumnName(c.role)]),
      ),
    ),
  ];
  if (p.posts.length > 0) {
    sections.push(
      section(
        "Posts",
        [],
        table(
          "Each post title and the kind of account it is placed under",
          ["Post as written", "Rahat writes", "Kind of account", "Rows", "To look at"],
          p.posts.map((x) => [
            x.post,
            x.title ?? "",
            placementName(x.kind),
            String(x.rows.length),
            x.chosen ? "Placed by you." : x.kind === null ? (x.couldBe && x.couldBe.length > 0 ? `Read two ways: ${x.couldBe.map(placementName).join(" or ")}. Choose one below.` : "Rahat can't place it. Choose one below.") : "",
          ]),
        ),
      ),
    );
  }
  if (toFix.length > 0) {
    sections.push(
      section(
        "Rows that don't fit",
        [`${count(blocked, "row is", "rows are")} not a record yet. Fix ${blocked === 1 ? "it" : "them"} in the list and upload it again, or answer below and read it again.`],
        table(
          "Rows of the list that are not records, and why",
          ["Row", "Why"],
          toFix.map((x) => [String(x.row), staffProblemWords(x)]),
        ),
      ),
    );
  }
  const adminLine =
    adminRows.length === 0
      ? []
      : [`The list gives ${p.adminName ?? "someone"} as the admin, on ${rowsInWords(adminRows)}: school:create makes the admin's account, so ${adminRows.length === 1 ? "that row is" : "those rows are"} not a staff record.`];
  const looks = [...adminLine, ...p.notes.map(staffNoteWords)];
  if (looks.length > 0) sections.push(section("To look at", looks));
  sections.push(
    section(
      "Ready to load",
      [
        `${count(p.records.length, "person", "people")} ready to load, of ${count(p.rows, "person's row", "people's rows")} read.`,
        ...(p.cutShort ? ["The list has more rows than Rahat reads: only the first 2,000 people are read."] : []),
      ],
      p.records.length > 0
        ? table(
            "The staff records, as they would be loaded",
            ["Name", "Kind of account", "Post title", "Joined", "Left", "Email address", "Phone"],
            p.records.map((r) => [r.full_name, placementName(r.kind), r.designation ?? "", r.joined_on ? (dayInWords(r.joined_on) ?? r.joined_on) : "", r.left_on ? (dayInWords(r.left_on) ?? r.left_on) : "", r.email ?? "", r.phone ?? ""]),
          )
        : null,
    ),
  );
  return {
    title: w.kinds.staff_list,
    line: `${w.kinds.staff_list}: ${count(p.records.length, "person", "people")} ready to load${blocked > 0 ? `, ${count(blocked, "row", "rows")} to fix` : ""}`,
    sections,
  };
}

/** What a model proposed for a student list's layout, as the reading kept it: which answers are Rahat's, not the team's. */
function layoutProposals(p: StudentListProposal): { headingsRow: boolean; under: boolean; classes: Set<string> } {
  const proposed = isObject(p.layout) && p.layout.read === true && Array.isArray(p.layout.proposed) ? p.layout.proposed.filter(isObject) : [];
  return {
    headingsRow: proposed.some((x) => x.what === "headingsRow"),
    under: proposed.some((x) => x.what === "under"),
    classes: new Set(proposed.flatMap((x) => (x.what === "class" && isText(x.key) ? [x.key] : []))),
  };
}

/** The section on a model's reading of a student list's layout; null where no model was asked. */
function layoutSection(p: StudentListProposal): ReadSection | null {
  const note = p.layout;
  if (!isObject(note)) return null;
  if (note.read !== true) return section(w.layout.title, [w.layout.failed[String((note as { reason?: unknown }).reason)] ?? w.layout.failed.failed!]);
  const answers = new Map(p.answers.classes.filter((a) => isText(a?.key)).map((a) => [a.key, a.choice]));
  const proposed = (Array.isArray(note.proposed) ? note.proposed : []).filter(isObject).flatMap((x): string[] => {
    switch (x.what) {
      case "headingsRow":
        return typeof x.row === "number" ? [w.layout.headingsRow(x.row)] : [];
      case "columns":
        return Array.isArray(x.letters) && x.letters.every(isText) ? [w.layout.columns(x.letters)] : [];
      case "class": {
        const choice = isText(x.key) ? answers.get(x.key) : undefined;
        return isText(x.words) && choice ? [w.layout.classAnswer(x.words, classChoiceWords(choice).replace(/^A /, "a "))] : [];
      }
      case "under":
        return isText(x.words) ? [w.layout.under(x.words)] : [];
      default:
        return [];
    }
  });
  const unsure = (Array.isArray(note.unsure) ? note.unsure : []).filter(isObject).map((u) => w.layout.unsure(isText(u.about) ? u.about : "", isText(u.why) ? u.why : "")).filter((line) => line !== "Unsure: ");
  const dropped = (Array.isArray(note.dropped) ? note.dropped : [])
    .filter(isObject)
    .flatMap((d) => (isText(d.what) && w.layout.what[d.what] && isText(d.why) && w.layout.why[d.why] ? [w.layout.dropped(w.layout.what[d.what]!(isText(d.words) ? d.words : ""), w.layout.why[d.why]!)] : []));
  return section(w.layout.title, [proposed.length > 0 ? w.layout.proposed : w.layout.nothing, ...proposed, ...unsure, ...dropped]);
}

function studentListView(p: StudentListProposal): { title: string; line: string; sections: ReadSection[] } {
  const blocked = new Set(p.problems.map((x) => x.row)).size;
  const c = p.counts;
  const byLayout = layoutProposals(p);
  const answered = p.answers.classes.filter((a) => !byLayout.classes.has(a?.key)).length;
  const layout = layoutSection(p);
  const sections: ReadSection[] = [
    ...(layout ? [layout] : []),
    section("The session and your answers", [
      `The children's places are in ${p.session.name}, from ${dayInWords(p.session.startsOn) ?? p.session.startsOn}.`,
      p.answers.admittedOn ? `Children whose row gives no admission day: ${dayInWords(p.answers.admittedOn) ?? p.answers.admittedOn}, as you named it.` : "No admission day is named for children whose row gives none, so those rows wait.",
      ...(p.answers.under ? [`The whole sheet is for ${p.answers.under}${byLayout.under ? w.layout.asProposed : ", as you said"}.`] : []),
      ...(p.answers.classWord ? [`The school's word for Class: ${p.answers.classWord}.`] : []),
      ...(answered > 0 ? [`${count(answered, "answer", "answers")} for words Rahat could not read as a Class.`] : []),
    ]),
    section(
      "How Rahat read the columns",
      [
        `The headings are on row ${p.headingsRow}${p.answers.headingsRow !== null ? (byLayout.headingsRow ? w.layout.asProposed : ", as you said") : ""}.`,
        ...p.columnProblems.map((x) => (x.kind === "noName" ? "No column holds the child's name: choose the one that does below." : `Two columns hold the ${studentColumnName(x.role).toLowerCase()}: choose one below.`)),
      ],
      table(
        "Each column and what it holds",
        ["Column", "Heading in the list", "Holds"],
        p.columns.map((col) => [columnLetter(col.index), col.heading, studentColumnName(col.role)]),
      ),
    ),
  ];
  if (p.classes.length > 0) {
    sections.push(
      section(
        "Classes and Sections",
        [],
        table(
          "Each Class of the list and its Sections",
          ["Class", "As the list writes it", "Sections", "Children's rows", "Read from"],
          p.classes.map((k) => [
            k.name,
            k.spellings.filter(isText).join(", "),
            k.sections.map((s2) => s2 ?? "One, unnamed").join(", "),
            String(k.rows.length),
            k.placedBy === "numeral" ? "Its numeral" : k.placedBy === "name" ? "A name Rahat knows" : k.spellings.some((x) => isText(x) && byLayout.classes.has(classKey(x))) ? w.layout.readFrom : "Your answer",
          ]),
        ),
      ),
    );
  }
  // A reading made before the reader listed words with nothing of a Class in them ("Std.", "?") as rows with no Class (#1024) may still hold them with an empty key, which no answer can name: they are fixed in the list.
  const unanswerable = p.unread.filter((u) => u.key === "");
  const answerable = p.unread.filter((u) => u.key !== "");
  const fixInList = new Set(unanswerable.flatMap((u) => u.rows));
  if (p.unread.length > 0) {
    sections.push(
      section(
        "Words Rahat could not read as a Class",
        [
          ...(answerable.length > 0 ? ["Say below what each is, and read the list again."] : []),
          ...(unanswerable.length > 0 ? [`Rahat can take no answer for words with nothing of a Class in them, on ${rowsInWords(unanswerable.flatMap((u) => u.rows).sort((a, b) => a - b))}: correct them in the list and upload it again.`] : []),
        ],
        answerable.length > 0
          ? table(
              "Words in the list that wait for your answer",
              ["Words", "Rows"],
              answerable.map((u) => [u.words, rowsInWords(u.rows)]),
            )
          : null,
      ),
    );
  }
  if (p.problems.length > 0) {
    sections.push(
      section(
        "Rows that don't fit",
        [`${count(blocked, "row makes", "rows make")} no records yet. Fix ${blocked === 1 ? "it" : "them"} in the list and upload it again, or answer below and read it again.`],
        table(
          "Rows of the list that make no records, and why",
          ["Row", "Why"],
          p.problems.map((x) => [String(x.row), x.kind === "class" && fixInList.has(x.row) ? `${q(x.words)} under ${q(x.heading)} names no Class: correct it in the list and upload it again.` : studentProblemWords(x)]),
        ),
      ),
    );
  }
  if (p.notes.length > 0) sections.push(section("To look at", p.notes.map(studentNoteWords)));
  sections.push(
    section("Ready to load", [
      `${count(c.children, "child", "children")} ready to load, of ${count(p.rows, "child's row", "children's rows")} read: ${count(c.classes, "Class", "Classes")}, ${count(c.sections, "Section", "Sections")}, ${count(c.places, "place", "places")} in a Section, ${count(c.guardians, "parent's record", "parents' records")} and ${count(c.guardian_links, "link", "links")} between a child and a parent.`,
      "The records are not kept a second time in the case: they are made again from the file when you download them.",
      ...(p.cutShort ? ["The list has more rows than Rahat reads: only the first 10,000 are read."] : []),
    ]),
  );
  return {
    title: `${w.kinds.student_list}, ${p.session.name}`,
    line: `${w.kinds.student_list} for ${p.session.name}: ${count(c.children, "child", "children")} ready to load${blocked > 0 ? `, ${count(blocked, "row", "rows")} to fix` : ""}${answerable.length > 0 ? `, ${count(answerable.length, "Class's words", "Classes' words")} to answer` : ""}`,
    sections,
  };
}

const isStaffRole = (r: unknown): r is StaffColumnRole => typeof r === "string" && r in w.staffColumns;
const isStudentRole = (r: unknown): r is StudentColumnRole => typeof r === "string" && r in w.studentColumns;

/** A list's answers for the form to read it again, from the proposal as kept; null where its parts are not what a reader makes. */
export function listAnswersView(p: Proposal): ListAnswersView | null {
  if (p.kind === "staff_list") {
    if (!p.columns.every((col) => isText(col?.heading) && isStaffRole(col?.role))) return null;
    const chosen = new Map(p.answers.kinds.map((k) => [k.key, k.kind]));
    return {
      reader: "staff_list",
      headingsRow: p.answers.headingsRow ?? null,
      readRow: p.headingsRow,
      columns: p.columns.map((col) => ({ letter: columnLetter(col.index), heading: col.heading, role: col.role })),
      posts: p.posts
        .filter((x) => isText(x?.key) && isText(x?.post))
        .map((x) => ({ key: x.key, post: x.post, rows: Array.isArray(x.rows) ? x.rows.length : 0, chosen: chosen.get(x.key) ?? null, reads: x.kind && !x.chosen ? placementName(x.kind) : "" })),
    };
  }
  if (p.kind === "student_list") {
    if (!p.columns.every((col) => isText(col?.heading) && isStudentRole(col?.role))) return null;
    const answers: ClassAnswer[] = p.answers.classes.filter((a) => isText(a?.key));
    const answeredKeys = new Set(answers.map((a) => a.key));
    return {
      reader: "student_list",
      session: { name: p.session.name, startsOn: p.session.startsOn, endsOn: p.session.endsOn },
      headingsRow: p.answers.headingsRow ?? null,
      readRow: p.headingsRow,
      columns: p.columns.map((col) => ({ letter: columnLetter(col.index), heading: col.heading, role: col.role })),
      admittedOn: p.answers.admittedOn ?? null,
      under: p.answers.under ?? null,
      classWord: p.answers.classWord ?? null,
      classes: [
        // Words with nothing of a Class in them ("Std.", "?") have no key an answer can name: they are fixed in the list, never answered here.
        ...p.unread.filter((u) => isText(u?.key) && u.key !== "" && isText(u?.words) && !answeredKeys.has(u.key)).map((u) => ({ key: u.key, words: u.words, rows: Array.isArray(u.rows) ? u.rows.length : 0, choice: null })),
        ...answers.map((a) => ({ key: a.key, words: isText(a.words) ? a.words : a.key, rows: 0, choice: a.choice ?? null })),
      ],
    };
  }
  return null;
}

/** Whether a list's reading has any record ready to load. */
function hasRecords(p: Proposal | null): boolean {
  if (p?.kind === "staff_list") return p.records.length > 0;
  if (p?.kind === "student_list") return p.counts.children > 0;
  return false;
}

/** Where a list's records are downloaded: the reading's own link, for the member of the case. */
export function recordsHref(caseId: string, proposalId: string): string {
  return `/api/team/readings/${proposalId}?case=${caseId}`;
}

// ─── a kept proposal as the page shows it ────────────────────────────────────

function byKind(p: Proposal): { title: string; line: string; sections: ReadSection[] } {
  switch (p.kind) {
    case "calendar":
      return calendarView(p);
    case "timetable":
      return timetableView(p);
    case "report_card":
    case "document":
      return layoutView(p);
    case "letterhead":
      return letterheadView(p);
    case "salary_sheet":
      return salaryView(p);
    case "staff_list":
      return staffListView(p);
    case "student_list":
      return studentListView(p);
  }
}

/** One proposal, as case_proposals is read. */
export type ProposalRead = {
  id: string;
  source_id: string;
  kind: string;
  body: unknown;
  checked_at: string | null;
  added_at: string;
  removed_at: string | null;
};

/** A proposal's picture, as case_files is read: a logo a reader cut out. */
export type PictureRead = FileRead & { proposal_id?: string | null; role?: string | null };

const PICTURE_LABELS: Record<string, string> = { logo: "The school's logo", board_logo: "The board's logo" };

const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

export function proposalView(row: ProposalRead, pictures: readonly PictureRead[], caseId: string): ProposalView {
  const proposal = keptProposal(row.kind, row.body);
  const kind = w.kinds[row.kind] ?? row.kind;
  const cannot = { title: kind, line: `${kind}: ${w.read.cannotShow}`, sections: [] as ReadSection[] };
  // keptProposal looks at a body's outline, not at every item in its lists:
  // one a view cannot walk after all is said so, never thrown at the page.
  let made = cannot;
  let shown = proposal !== null;
  let answers: ListAnswersView | null = null;
  if (proposal) {
    try {
      made = byKind(proposal);
      answers = listAnswersView(proposal);
    } catch {
      shown = false;
      made = cannot;
    }
  }
  const list = row.kind === "staff_list" || row.kind === "student_list";
  return {
    id: row.id,
    kind: row.kind,
    title: made.title,
    line: made.line,
    readOn: w.read.readOn(dayInIndia(row.added_at)),
    checked: row.checked_at !== null,
    checkedWords: row.checked_at !== null ? w.read.checked(dayInIndia(row.checked_at)) : w.read.notChecked,
    removedWords: row.removed_at !== null ? w.read.removedOn(dayInIndia(row.removed_at)) : null,
    sections: made.sections,
    pictures: pictures
      .filter((f) => f.proposal_id === row.id)
      .sort((a, b) => (a.role ?? "").localeCompare(b.role ?? ""))
      .reverse()
      .map((f) => ({ id: f.file_id, label: PICTURE_LABELS[f.role ?? ""] ?? "A picture cut from the file", href: caseFileHref(caseId, f.file_id) })),
    salaryColumns:
      proposal?.kind === "salary_sheet" && proposal.columns.every((c) => typeof c?.heading === "string" && isRole(c?.role))
        ? proposal.columns.map((c) => ({ letter: Number.isInteger(c.index) && c.index >= 0 ? columnLetter(c.index) : "?", heading: c.heading, role: c.role }))
        : null,
    listAnswers: shown ? answers : null,
    // Only a reading with records ready has anything to download.
    download:
      list && shown && hasRecords(proposal)
        ? { href: recordsHref(caseId, row.id), lead: row.kind === "student_list" ? w.download.studentLead : w.download.lead }
        : null,
    cannotShow: !shown,
  };
}

/** Newest first, by when it was read. */
const newestFirst = (a: ProposalRead, b: ProposalRead) => Date.parse(b.added_at) - Date.parse(a.added_at) || b.id.localeCompare(a.id);

/**
 * A source's readings: those in use, newest first, and the earlier ones
 * that were set aside (read again, or marked wrong), each kept.
 */
export function readingsOf(sourceId: string, proposals: readonly ProposalRead[], files: readonly PictureRead[], caseId: string): { inUse: ProposalView[]; earlier: ProposalView[] } {
  const own = proposals.filter((p) => p.source_id === sourceId).sort(newestFirst);
  const view = (p: ProposalRead) => proposalView(p, files, caseId);
  return { inUse: own.filter((p) => p.removed_at === null).map(view), earlier: own.filter((p) => p.removed_at !== null).map(view) };
}

/**
 * For the case's list: under each document or photo, one line for each
 * reading in use ("Year planner for 2026-27: 42 days, 5 to look at"), with
 * whether it has been checked. A note has none, and nor does a source that
 * was removed.
 */
export function readLines(sources: readonly Pick<SourceRead, "id" | "kind" | "removed_at">[], proposals: readonly ProposalRead[]): Map<string, { line: string; checked: boolean }[]> {
  const lines = new Map<string, { line: string; checked: boolean }[]>();
  for (const s of sources) {
    if (s.removed_at !== null || (s.kind !== "document" && s.kind !== "photo")) continue;
    const { inUse } = readingsOf(s.id, proposals, [], "");
    lines.set(
      s.id,
      inUse.map((p) => ({ line: p.line, checked: p.checked })),
    );
  }
  return lines;
}

// ─── what a file can be read as ──────────────────────────────────────────────

/** The reader that reads any other document or photo into findings (A5), offered last beside the set-up readers. */
export const FINDINGS_CHOICE = "findings";

/** A reader the form offers; `blocked` says why it cannot read this file after all, in words the member can act on. */
export type ReaderChoice = { reader: CaseReader | typeof FINDINGS_CHOICE; label: string; blocked: string | null };

/**
 * The readers the form offers for a source's files, and, when none fits,
 * why not in words. A letterhead that came as a PDF is offered and then
 * explained, because the way round it (a picture of the page) is the
 * member's to take. Last comes the reading into findings, for a handbook, a
 * circular, a rota or anything else no set-up reader is for.
 */
export function readerChoices(files: readonly { content_type: string; size_bytes: number }[]): { choices: ReaderChoice[]; hint: string | null } {
  const sized = files.map((f) => ({ contentType: f.content_type, sizeBytes: f.size_bytes }));
  if (sized.length === 0) return { choices: [], hint: w.misfit.none };
  const misfits = CASE_READERS.map((reader) => ({ reader, misfit: readerMisfit(reader, sized) }));
  const findings = findingsMisfit(sized) === null;
  // With no reader that fits, the reason is said once and nothing is offered:
  // a file too large for the readers of its kind, several files where one is read, or a kind none of them takes.
  if (misfits.every((m) => m.misfit !== null) && !findings) {
    const hint = misfits.some((m) => m.misfit === "size") ? w.ask.tooLarge : sized.length > 1 ? w.ask.several : w.ask.noneFit;
    return { choices: [], hint };
  }
  const choices: ReaderChoice[] = [];
  for (const { reader, misfit } of misfits) {
    if (misfit === null) choices.push({ reader, label: w.ask.readers[reader], blocked: null });
    else if (misfit === "letterheadPdf") choices.push({ reader, label: w.ask.readers[reader], blocked: w.misfit.letterheadPdf });
  }
  if (findings) choices.push({ reader: FINDINGS_CHOICE, label: w.ask.findings, blocked: null });
  return { choices, hint: null };
}

export const DOCUMENT_KIND_CHOICES = SCHOOL_DOCUMENT_KINDS.map((kind) => ({ kind, label: SCHOOL_DOCUMENT_KIND_NAMES[kind] }));
export const SALARY_ROLE_CHOICES = ROLES.map((role) => ({ role, label: SHEET_WORDS.roles[role] }));
