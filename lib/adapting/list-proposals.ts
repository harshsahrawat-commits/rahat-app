/**
 * A school's staff list and student list, read into the case file as
 * proposed set-up (capability 6; docs/adapting-plan.md, section 5.2, step 2;
 * pull request A4). The readers are lib/adapting/staff-list.ts (N2) and
 * lib/adapting/student-list.ts (N3): plain code, no model, every row that
 * does not fit named with why. This is the pure half between them and the
 * case: the proposal each list's reading is kept as, the Rahat team's
 * answers it was read with (their choice for a column, a post title's kind,
 * which Class a word is), and the import format's files (docs/
 * school-import-format.md) that the records come out in.
 *
 * WHAT IS KEPT. A staff list is a few hundred people, so its proposal keeps
 * its records whole, and the page shows every one. A student list can be ten
 * thousand children, each with a place, parents and links: more than the
 * 4 MB a proposal may be. So its proposal keeps how the list was read (the
 * columns, the answers, the Classes and Sections, every row that does not
 * fit and why, every note) and a fingerprint of the records, not a second
 * copy of every child; the records are made again from the file, which the
 * case keeps whole, when they are downloaded or applied, and the
 * fingerprint says they are the same records the Rahat team checked.
 *
 * Nothing here saves anything to the school: the week-two plan is applied
 * after the heads' go-ahead (A12).
 *
 * Pure: no Supabase, no React, no file is opened here.
 */

import { isValidISODate } from "@/lib/dates";
import { CLASS_WORDS, type ClassWord } from "@/lib/settings/registry";
import { LEVEL_RANGE } from "@/lib/school/usual-classes";
import type { ProposalSession } from "./proposals";
import type { LayoutNote } from "./student-layout";
import {
  STAFF_KINDS,
  tidy,
  type Column as StaffColumn,
  type ColumnProblem as StaffColumnProblem,
  type ColumnRole as StaffColumnRole,
  type Placement,
  type PostReading,
  type RowNote as StaffRowNote,
  type RowProblem as StaffRowProblem,
  type StaffListReading,
  type StaffRecord,
} from "./staff-list";
import {
  type ClassChoice,
  type ClassReading,
  type Column as StudentColumn,
  type ColumnProblem as StudentColumnProblem,
  type ColumnRole as StudentColumnRole,
  type RowNote as StudentRowNote,
  type RowProblem as StudentRowProblem,
  type StudentListReading,
  type UnreadClass,
} from "./student-list";

/** The largest list file read: an Excel file or a CSV of ten thousand children is a few megabytes. */
export const LIST_MAX_BYTES = 10 * 1024 * 1024;

// ─── the Rahat team's answers ────────────────────────────────────────────────

/** The highest row a list's headings may be named on: a title, a school's address and a blank row or two sit above them, never pages. */
export const HEADINGS_ROW_MAX = 100;
/** At most this many answers for a list's post titles or Class words: a school has a few dozen of each. */
export const LIST_ANSWERS_MAX = 500;
/** An answer's key is at most this long; a Class's words or a post title are far shorter. */
export const ANSWER_KEY_CHARS = 200;
/** A Class's words in an answer that names its Section, at most. */
export const CLASS_WORDS_CHARS = 80;
/** A Section's name in an answer, at most, as the reader takes one. */
export const SECTION_CHARS = 40;
/** A named Class's short name, at most: what starts its Sections' labels ("8" of "8-B"). */
export const SHORT_NAME_CHARS = 12;
/** The Class and Section a whole sheet is for ("VIII-B"), at most. */
export const UNDER_CHARS = 40;

/** A staff list's answers: the headings row where the Rahat team named it, their choice for each column, and the kind they chose for a post title (by postKey). */
export type StaffListAnswers = {
  headingsRow: number | null;
  columns: StaffColumnRole[] | null;
  kinds: { key: string; kind: Placement }[];
};

/** One answer for words Rahat could not read as a Class: the words as the list writes them, for the screen, and the answer. */
export type ClassAnswer = { key: string; words: string; choice: ClassChoice };

/**
 * A student list's answers: the headings row and each column's role, the
 * admission day for children whose row gives none, which Class a word is,
 * the Class and Section the whole sheet is for, and the school's word for
 * Class where the list uses none.
 */
export type StudentListAnswers = {
  headingsRow: number | null;
  columns: StudentColumnRole[] | null;
  admittedOn: string | null;
  classes: ClassAnswer[];
  under: string | null;
  classWord: ClassWord | null;
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A headings row the Rahat team named, counted from 1; null where they named none, "bad" where it is not a row. */
export function cleanHeadingsRow(value: unknown): number | null | "bad" {
  if (value === undefined || value === null || value === "") return null;
  const n = typeof value === "number" ? value : typeof value === "string" && /^\s*\d{1,3}\s*$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= HEADINGS_ROW_MAX ? n : "bad";
}

/** Each column's role, in order, from a list's own roles; null where none was chosen, "bad" where a role is not one. */
export function cleanColumnRoles<R extends string>(value: unknown, roles: readonly R[]): R[] | null | "bad" {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length === 0 || value.length > 60) return "bad";
  return value.every((r) => typeof r === "string" && (roles as readonly string[]).includes(r)) ? (value as R[]) : "bad";
}

const isPlacement = (value: unknown): value is Placement => value === "admin" || (typeof value === "string" && (STAFF_KINDS as readonly string[]).includes(value));

/** A key as the readers make them: short, one line. */
const cleanKey = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const key = tidy(value);
  return key !== "" && key.length <= ANSWER_KEY_CHARS ? key : null;
};

/** The kind chosen for each post title; the last answer for a key wins. "bad" where one is not an answer. */
export function cleanPostKinds(value: unknown): { key: string; kind: Placement }[] | "bad" {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > LIST_ANSWERS_MAX) return "bad";
  const kinds = new Map<string, Placement>();
  for (const answer of value) {
    if (!isObject(answer)) return "bad";
    const key = cleanKey(answer.key);
    if (key === null || !isPlacement(answer.kind)) return "bad";
    kinds.set(key, answer.kind);
  }
  return [...kinds].map(([key, kind]) => ({ key, kind }));
}

/** One answer for a Class's words, checked as the reader takes it; null where it is not one. */
export function cleanClassChoice(value: unknown): ClassChoice | null {
  if (!isObject(value)) return null;
  switch (value.kind) {
    case "numbered":
      return Number.isInteger(value.level) && (value.level as number) >= 1 && (value.level as number) <= 12 ? { kind: "numbered", level: value.level as number } : null;
    case "named": {
      const level = value.level;
      if (level !== null && !(Number.isInteger(level) && (level as number) >= LEVEL_RANGE.min && (level as number) <= LEVEL_RANGE.max)) return null;
      if (value.shortName === undefined || value.shortName === null || value.shortName === "") return { kind: "named", level: level as number | null };
      const shortName = typeof value.shortName === "string" ? tidy(value.shortName) : "";
      if (shortName === "" || Array.from(shortName).length > SHORT_NAME_CHARS) return null;
      return { kind: "named", level: level as number | null, shortName };
    }
    case "withSection": {
      const classWords = typeof value.classWords === "string" ? tidy(value.classWords) : "";
      if (classWords === "" || Array.from(classWords).length > CLASS_WORDS_CHARS) return null;
      if (value.section === null || value.section === undefined || value.section === "") return { kind: "withSection", classWords, section: null };
      const section = typeof value.section === "string" ? tidy(value.section) : "";
      if (section === "" || Array.from(section).length > SECTION_CHARS) return null;
      return { kind: "withSection", classWords, section };
    }
    case "none":
      return { kind: "none" };
    default:
      return null;
  }
}

/** The answers for a list's Class words; the last answer for a key wins. "bad" where one is not an answer. */
export function cleanClassAnswers(value: unknown): ClassAnswer[] | "bad" {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > LIST_ANSWERS_MAX) return "bad";
  const answers = new Map<string, ClassAnswer>();
  for (const answer of value) {
    if (!isObject(answer)) return "bad";
    const key = cleanKey(answer.key);
    const choice = cleanClassChoice(answer.choice);
    if (key === null || choice === null) return "bad";
    const words = typeof answer.words === "string" ? tidy(answer.words).slice(0, ANSWER_KEY_CHARS) : "";
    answers.set(key, { key, words: words || key, choice });
  }
  return [...answers.values()];
}

/** The day children whose row gives none were admitted on; null where none was named, "bad" where it is not a day. */
export function cleanAdmittedOn(value: unknown): string | null | "bad" {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && isValidISODate(value) ? value : "bad";
}

/** The Class and Section the whole sheet is for; null where none was named, "bad" where it is too long. */
export function cleanUnder(value: unknown): string | null | "bad" {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return "bad";
  const under = tidy(value);
  if (under === "") return null;
  return Array.from(under).length <= UNDER_CHARS ? under : "bad";
}

/** The school's word for Class; null where none was chosen, "bad" where it is not one of Rahat's. */
export function cleanClassWord(value: unknown): ClassWord | null | "bad" {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && (CLASS_WORDS as readonly string[]).includes(value) ? (value as ClassWord) : "bad";
}

// ─── the proposals ───────────────────────────────────────────────────────────

/** A staff list's reading as the case keeps it: how it was read, every record, and every row that does not fit. */
export type StaffListProposal = {
  kind: "staff_list";
  /** The headings row as Excel numbers it, counted from 1. */
  headingsRow: number;
  columns: StaffColumn[];
  columnProblems: StaffColumnProblem[];
  answers: StaffListAnswers;
  /** People's rows read: the records and the rows that do not fit. */
  rows: number;
  /** The rows that fit, as the import format's staff records. */
  records: StaffRecord[];
  problems: StaffRowProblem[];
  notes: StaffRowNote[];
  posts: PostReading[];
  /** The person the list gives as the admin, whom school:create makes, not a staff record. */
  adminName: string | null;
  /** The list has more people's rows than are read. */
  cutShort: boolean;
};

/** How many records of each kind a student list's reading makes. */
export type StudentListCounts = {
  sessions: number;
  classes: number;
  sections: number;
  children: number;
  places: number;
  guardians: number;
  guardian_links: number;
};

/** A student list's reading as the case keeps it: how it was read, and every row that does not fit; the records are made again from the file (see the file's comment). */
export type StudentListProposal = {
  kind: "student_list";
  /** The session the children's places are in, as the Rahat team named it. */
  session: ProposalSession;
  headingsRow: number;
  columns: StudentColumn[];
  columnProblems: StudentColumnProblem[];
  answers: StudentListAnswers;
  /** Children's rows read: those that fit and those that do not. */
  rows: number;
  counts: StudentListCounts;
  /** The sha256 of the import format's files the reading makes (listFingerprintText), so records made again from the file are known to be the same. */
  fingerprint: string;
  problems: StudentRowProblem[];
  notes: StudentRowNote[];
  classes: ClassReading[];
  unread: UnreadClass[];
  cutShort: boolean;
  /** Where the code left something unread and the Rahat team's reading asked a model to read the layout: what it proposed (now in `answers`), was unsure of, and what was left out. Absent where no model was asked. */
  layout?: LayoutNote;
};

export type ListProposal = StaffListProposal | StudentListProposal;

/** A staff list's reading, kept with what it was read with. */
export function staffListProposal(reading: StaffListReading, read: { headings: number; columns: StaffColumn[]; columnProblems: StaffColumnProblem[]; answers: StaffListAnswers }): StaffListProposal {
  return {
    kind: "staff_list",
    headingsRow: read.headings + 1,
    columns: read.columns,
    columnProblems: read.columnProblems,
    answers: read.answers,
    rows: reading.people.length,
    records: reading.records,
    problems: reading.problems,
    notes: reading.notes,
    posts: reading.posts,
    adminName: reading.adminName,
    cutShort: reading.cutShort,
  };
}

/** A student list's reading, kept with what it was read with and its records' fingerprint; the records themselves are not kept. */
export function studentListProposal(
  reading: StudentListReading,
  read: { session: ProposalSession; headings: number; columns: StudentColumn[]; columnProblems: StudentColumnProblem[]; answers: StudentListAnswers; fingerprint: string; layout?: LayoutNote },
): StudentListProposal {
  const r = reading.records;
  return {
    kind: "student_list",
    session: read.session,
    headingsRow: read.headings + 1,
    columns: read.columns,
    columnProblems: read.columnProblems,
    answers: read.answers,
    rows: reading.children.length,
    counts: {
      sessions: 1,
      classes: r.classes.length,
      sections: r.sections.length,
      children: r.children.length,
      places: r.places.length,
      guardians: r.guardians.length,
      guardian_links: r.guardian_links.length,
    },
    fingerprint: read.fingerprint,
    problems: reading.problems,
    notes: reading.notes,
    classes: reading.classes,
    unread: reading.unread,
    cutShort: reading.cutShort,
    ...(read.layout ? { layout: read.layout } : {}),
  };
}

// ─── the import format's files ───────────────────────────────────────────────

/**
 * The id the session the Rahat team named has in the records: "session-"
 * and its name in lowercase letters, digits and hyphens ("2026-27" is
 * "session-2026-27"), the same every time it is read.
 */
export function sessionRecordId(name: string): string {
  const slug = tidy(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return `session-${slug || "named"}`;
}

/** One record per line, as the import format's .jsonl files hold them; empty for no records. */
function jsonLines(records: readonly unknown[]): string {
  return records.map((r) => JSON.stringify(r)).join("\n") + (records.length > 0 ? "\n" : "");
}

/** A staff list's records as the import format's file: staff.jsonl. */
export function staffListFiles(records: readonly StaffRecord[]): Record<string, string> {
  return { "staff.jsonl": jsonLines(records) };
}

/**
 * A student list's records as the import format's files, in the order the
 * loader writes them: the session the Rahat team named, then the Classes
 * and Sections the children are in, the children, their places, their
 * parents and the links. A package's package.json is not made here: the
 * records join the school's other files in one package (docs/
 * school-import-format.md, "The package").
 */
export function studentListFiles(session: ProposalSession, records: StudentListReading["records"]): Record<string, string> {
  return {
    "sessions.jsonl": jsonLines([{ id: sessionRecordId(session.name), name: session.name, starts_on: session.startsOn, ends_on: session.endsOn }]),
    "classes.jsonl": jsonLines(records.classes),
    "sections.jsonl": jsonLines(records.sections),
    "children.jsonl": jsonLines(records.children),
    "places.jsonl": jsonLines(records.places),
    "guardians.jsonl": jsonLines(records.guardians),
    "guardian_links.jsonl": jsonLines(records.guardian_links),
  };
}

/** What a list's fingerprint is taken of: every file's name and words, in order. */
export function listFingerprintText(files: Readonly<Record<string, string>>): string {
  return Object.entries(files)
    .map(([name, text]) => `${name}\n${text}`)
    .join("\u0000");
}
