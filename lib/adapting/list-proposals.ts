/**
 * A school's staff list and its student list, read from the case file as
 * proposed set-up (capability 6; docs/adapting-plan.md, section 5.2, step 2;
 * pull request A4). The readers are lib/adapting/staff-list.ts (N2) and
 * lib/adapting/student-list.ts (N3), which read a sheet's rows by code, with
 * no model. This is the plain half between them and the case: what the Rahat
 * team may answer for a reading (what each column holds, where a post
 * belongs, which Class a word names, the session and the admission day),
 * what a reading keeps, and the import files it makes.
 *
 * WHAT A READING KEEPS. How the list was read (the headings row, what each
 * column holds, the Rahat team's own answers), how many people or children
 * it made, every row that does not fit with why, everything Rahat noticed,
 * and the fingerprint of each import file. It does NOT keep the import
 * records themselves: a list of a few thousand children with their parents
 * is larger than a reading may be (case_proposals takes 4 MB), and the case
 * already holds the file with its own fingerprint. The records are made
 * again from that file, with the same answers, whenever they are wanted
 * (downloaded in the import format here, applied with the plan in A12), and
 * the fingerprints kept with the reading prove that what is made then is
 * what a member checked.
 *
 * Plain enough for the page in the browser and for the server alike: no
 * Supabase, no file is opened here.
 */

import { isValidISODate } from "@/lib/dates";
import { CLASS_WORDS, type ClassWord } from "@/lib/settings/registry";
import { LEVEL_RANGE } from "@/lib/school/usual-classes";
import * as staff from "./staff-list";
import * as students from "./student-list";

export const LIST_KINDS = ["staff_list", "student_list"] as const;
export type ListKind = (typeof LIST_KINDS)[number];

export function isListKind(value: unknown): value is ListKind {
  return typeof value === "string" && (LIST_KINDS as readonly string[]).includes(value);
}

/** The most a list's file may weigh: a staff list as the other sheets, a student list of ten thousand rows a little more. */
export const LIST_MAX_BYTES = { staff_list: 2 * 1024 * 1024, student_list: 5 * 1024 * 1024 } as const satisfies Record<ListKind, number>;

/** The import format's files a list makes, in the order the loader reads them (docs/school-import-format.md). */
export const LIST_FILES = {
  staff_list: ["staff"],
  student_list: ["classes", "sections", "children", "places", "guardians", "guardian_links"],
} as const satisfies Record<ListKind, readonly string[]>;

/** One import file of a reading: its kind (`<kind>.jsonl`), how many records it holds, and the fingerprint of its bytes. */
export type ListFile = { name: string; count: number; sha256: string };

/** The most answers a reading takes for post titles or for Classes' words. */
export const ANSWERS_MAX = 300;
/** The longest "the whole sheet is for" a member types ("VIII-B"). */
export const UNDER_MAX = 60;
/** The longest session id, as School set-up names a session ("2026-27"). */
const SESSION_MAX = 40;
/** The longest key an answer is kept under: a post title or a Class's words, without case or dots. */
const KEY_MAX = 200;

// ─── what the Rahat team answers ─────────────────────────────────────────────

export type StaffListAsk = {
  /** What each column of the headings row holds, in order; null for Rahat's own reading. */
  columns: staff.ColumnRole[] | null;
  /** Where a post title belongs, by its key (staff-list.ts, postKey). */
  kinds: { key: string; kind: staff.Placement }[];
};

export type StudentListAsk = {
  columns: students.ColumnRole[] | null;
  /** The session the children's places are in: the id its record has in the package, and its first day. */
  session: { id: string; startsOn: string };
  /** The admission day of every child whose row gives none; null when the member named none. */
  admittedOn: string | null;
  /** The Class and Section the whole sheet is for ("VIII-B"), when its rows do not say. */
  under: string | null;
  /** The school's word for Class, when the list does not use one. */
  classWord: ClassWord | null;
  /** Which Class a word names, by its key (student-list.ts, classKey). */
  classes: { key: string; choice: students.ClassChoice }[];
};

export type ListAskProblem = "columns" | "kinds" | "classes" | "sessionName" | "sessionNameLong" | "sessionStart" | "admittedOn" | "under" | "classWord";

const isPlacement = (value: unknown): value is staff.Placement => value === "admin" || (typeof value === "string" && (staff.STAFF_KINDS as readonly string[]).includes(value));
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isKey = (value: unknown): value is string => typeof value === "string" && value !== "" && value.length <= KEY_MAX;

/** One role per column, each a role this reader knows; null when the member chose none. */
function cleanColumns<R extends string>(input: unknown, roles: readonly R[], max: number): R[] | null | "bad" {
  if (input === undefined || input === null) return null;
  if (!Array.isArray(input) || input.length === 0 || input.length > max) return "bad";
  return input.every((r): r is R => typeof r === "string" && (roles as readonly string[]).includes(r)) ? [...input] : "bad";
}

/** A list of answers, each kept under a key; a key given twice keeps its last answer. */
function cleanAnswers<T>(input: unknown, read: (entry: Record<string, unknown>) => T | null): { key: string; answer: T }[] | "bad" {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input) || input.length > ANSWERS_MAX) return "bad";
  const kept = new Map<string, T>();
  for (const entry of input) {
    if (!isObject(entry) || !isKey(entry.key)) return "bad";
    const answer = read(entry);
    if (answer === null) return "bad";
    kept.set(entry.key, answer);
  }
  return [...kept].map(([key, answer]) => ({ key, answer }));
}

export function cleanStaffAsk(input: { columns?: unknown; kinds?: unknown }): { ok: true; ask: StaffListAsk } | { ok: false; problem: ListAskProblem } {
  const columns = cleanColumns(input.columns, staff.COLUMN_ROLES, staff.STAFF_LIST_MAX_COLUMNS);
  if (columns === "bad") return { ok: false, problem: "columns" };
  const kinds = cleanAnswers(input.kinds, (e) => (isPlacement(e.kind) ? e.kind : null));
  if (kinds === "bad") return { ok: false, problem: "kinds" };
  return { ok: true, ask: { columns, kinds: kinds.map((k) => ({ key: k.key, kind: k.answer })) } };
}

/** A Class's answer as the screen sends it: one of Class I to XII, or a Class of its own at a level or none, with a short name where it needs one. */
function cleanChoice(entry: Record<string, unknown>): students.ClassChoice | null {
  const choice = entry.choice;
  if (!isObject(choice)) return null;
  if (choice.kind === "numbered") {
    return typeof choice.level === "number" && Number.isInteger(choice.level) && choice.level >= 1 && choice.level <= 12 ? { kind: "numbered", level: choice.level } : null;
  }
  if (choice.kind !== "named") return null;
  const level = choice.level ?? null;
  if (level !== null && !(typeof level === "number" && Number.isInteger(level) && level >= LEVEL_RANGE.min && level <= LEVEL_RANGE.max)) return null;
  const short = choice.shortName === undefined || choice.shortName === null ? "" : choice.shortName;
  if (typeof short !== "string" || short.length > 40) return null;
  const shortName = short.replace(/\s+/g, " ").trim();
  return { kind: "named", level, ...(shortName ? { shortName } : {}) };
}

export function cleanStudentAsk(input: {
  columns?: unknown;
  sessionName?: unknown;
  sessionStartsOn?: unknown;
  admittedOn?: unknown;
  under?: unknown;
  classWord?: unknown;
  classes?: unknown;
}): { ok: true; ask: StudentListAsk } | { ok: false; problem: ListAskProblem } {
  const id = typeof input.sessionName === "string" ? input.sessionName.replace(/\s+/g, " ").trim() : "";
  if (id === "") return { ok: false, problem: "sessionName" };
  if (id.length > SESSION_MAX) return { ok: false, problem: "sessionNameLong" };
  const startsOn = typeof input.sessionStartsOn === "string" ? input.sessionStartsOn : "";
  if (!isValidISODate(startsOn)) return { ok: false, problem: "sessionStart" };
  const admitted = input.admittedOn === undefined || input.admittedOn === null ? "" : input.admittedOn;
  if (typeof admitted !== "string" || (admitted !== "" && !isValidISODate(admitted))) return { ok: false, problem: "admittedOn" };
  const underWords = input.under === undefined || input.under === null ? "" : input.under;
  if (typeof underWords !== "string" || underWords.length > UNDER_MAX) return { ok: false, problem: "under" };
  const under = underWords.replace(/\s+/g, " ").trim();
  const word = input.classWord === undefined || input.classWord === null || input.classWord === "" ? null : input.classWord;
  if (word !== null && !(CLASS_WORDS as readonly unknown[]).includes(word)) return { ok: false, problem: "classWord" };
  const columns = cleanColumns(input.columns, students.COLUMN_ROLES, students.STUDENT_LIST_MAX_COLUMNS);
  if (columns === "bad") return { ok: false, problem: "columns" };
  const classes = cleanAnswers(input.classes, cleanChoice);
  if (classes === "bad") return { ok: false, problem: "classes" };
  return {
    ok: true,
    ask: {
      columns,
      session: { id, startsOn },
      admittedOn: admitted === "" ? null : admitted,
      under: under === "" ? null : under,
      classWord: word as ClassWord | null,
      classes: classes.map((c) => ({ key: c.key, choice: c.answer })),
    },
  };
}

// ─── what a reading keeps ────────────────────────────────────────────────────

/** What a staff list's reading keeps in the case. */
export type StaffListProposal = {
  kind: "staff_list";
  /** The kind of file it was read from. */
  from: "csv" | "excel";
  /** The headings row, as Excel numbers it. */
  headingsRow: number;
  /** Each column of the headings row, with what it holds. */
  columns: staff.Column[];
  /** What is wrong with the columns as a whole. */
  columnProblems: staff.ColumnProblem[];
  /** The Rahat team's own answers this reading was made with, to read the list again the same way. */
  asked: { columns: boolean; kinds: { key: string; kind: staff.Placement }[] };
  /** How many rows are people. */
  people: number;
  /** How many of them fit, by the kind of account each gets. */
  byKind: { kind: staff.StaffKind; count: number }[];
  /** Every post title of the list, with where it is placed and the rows that hold it. */
  posts: staff.PostReading[];
  /** Every row that does not fit, with why. */
  problems: staff.RowProblem[];
  notes: staff.RowNote[];
  /** The person the list gives as the admin, whom school:create makes. */
  adminName: string | null;
  cutShort: boolean;
  /** The import files this reading makes, each with its fingerprint. */
  files: ListFile[];
};

/** What a student list's reading keeps in the case. */
export type StudentListProposal = {
  kind: "student_list";
  from: "csv" | "excel";
  headingsRow: number;
  columns: students.Column[];
  columnProblems: students.ColumnProblem[];
  /** The Rahat team's own answers this reading was made with. */
  asked: {
    columns: boolean;
    session: { id: string; startsOn: string };
    admittedOn: string | null;
    under: string | null;
    classWord: ClassWord | null;
    classes: { key: string; choice: students.ClassChoice }[];
  };
  /** How many rows are children. */
  children: number;
  /** Each Class of the list as Rahat read it. */
  classes: students.ClassReading[];
  /** How many children fit, Section by Section, in the list's order. */
  sections: { classId: string; class: string; section: string | null; children: number }[];
  /** Words in a Class column Rahat cannot read, for the Rahat team to place. */
  unread: students.UnreadClass[];
  problems: students.RowProblem[];
  notes: students.RowNote[];
  cutShort: boolean;
  files: ListFile[];
};

export type ListProposal = StaffListProposal | StudentListProposal;

/** A reading before its import files are weighed: everything a proposal keeps but their fingerprints. */
export type ListRead<P extends ListProposal = ListProposal> = Omit<P, "files">;

/** The records of each import file a list makes, by the file's kind. */
export type ListRecords = Record<string, readonly object[]>;

export type ListReading<P extends ListProposal> = { ok: true; read: ListRead<P>; records: ListRecords } | { ok: false; problem: "noHeader" };

/**
 * A staff list's rows, read: the headings row under any title, what each
 * column holds (Rahat's reading, or the Rahat team's own choice), and every
 * person under it placed or named (staff-list.ts).
 */
export function readStaffSheet(rows: readonly (readonly string[])[], from: "csv" | "excel", ask: StaffListAsk): ListReading<StaffListProposal> {
  const at = staff.findHeadings(rows);
  if (at === null) return { ok: false, problem: "noHeader" };
  const columns = staff.readColumns(rows[at]!, ask.columns);
  const reading = staff.readStaffList(rows, at, columns, { kinds: new Map(ask.kinds.map((k) => [k.key, k.kind])) });
  const byKind = staff.STAFF_KINDS.map((kind) => ({ kind, count: reading.records.filter((r) => r.kind === kind).length })).filter((k) => k.count > 0);
  return {
    ok: true,
    read: {
      kind: "staff_list",
      from,
      headingsRow: at + 1,
      columns,
      columnProblems: staff.columnProblems(columns),
      // The member's columns count only when the reader took them: one role for each column of this sheet.
      asked: { columns: ask.columns !== null && ask.columns.length === columns.length, kinds: ask.kinds },
      people: reading.people.length,
      byKind,
      posts: reading.posts,
      problems: reading.problems,
      notes: reading.notes,
      adminName: reading.adminName,
      cutShort: reading.cutShort,
    },
    records: { staff: reading.records },
  };
}

/**
 * A student list's rows, read: the headings row, what each column holds,
 * and every child under it with their Class, Section and parents, or named
 * with why not (student-list.ts). Nothing about a child or a family is made
 * up: what the list does not say is asked of the Rahat team.
 */
export function readStudentSheet(rows: readonly (readonly string[])[], from: "csv" | "excel", ask: StudentListAsk): ListReading<StudentListProposal> {
  const at = students.findHeadings(rows);
  if (at === null) return { ok: false, problem: "noHeader" };
  const columns = students.readColumns(rows[at]!, ask.columns);
  const reading = students.readStudentList(rows, at, columns, {
    session: ask.session,
    ...(ask.admittedOn ? { admittedOn: ask.admittedOn } : {}),
    ...(ask.under ? { under: ask.under } : {}),
    ...(ask.classWord ? { classWord: ask.classWord } : {}),
    classes: new Map(ask.classes.map((c) => [c.key, c.choice])),
  });
  const { records } = reading;
  const className = new Map(records.classes.map((c) => [c.id, c.name]));
  const placed = new Map<string, number>();
  for (const p of records.places) placed.set(p.section, (placed.get(p.section) ?? 0) + 1);
  return {
    ok: true,
    read: {
      kind: "student_list",
      from,
      headingsRow: at + 1,
      columns,
      columnProblems: students.columnProblems(columns),
      asked: { columns: ask.columns !== null && ask.columns.length === columns.length, session: ask.session, admittedOn: ask.admittedOn, under: ask.under, classWord: ask.classWord, classes: ask.classes },
      children: reading.children.length,
      classes: reading.classes,
      sections: records.sections.map((s) => ({ classId: s.class, class: className.get(s.class) ?? s.class, section: s.name, children: placed.get(s.id) ?? 0 })),
      unread: reading.unread,
      problems: reading.problems,
      notes: reading.notes,
      cutShort: reading.cutShort,
    },
    records,
  };
}

/**
 * One import file as its bytes are written: JSON Lines, one record a line,
 * each as the reader made it (docs/school-import-format.md). The same list
 * read the same way gives the same text, which is what its fingerprint
 * proves.
 */
export function listFileText(records: readonly object[]): string {
  return records.map((r) => `${JSON.stringify(r)}\n`).join("");
}

/**
 * The answers a kept reading was made with, as the reading asked again, to
 * make its records once more from the file. They come back from the case's
 * own JSON, so they are checked as when they were first sent; null when
 * they no longer fit.
 */
export function keptAsk(proposal: ListProposal): { reader: "staff_list"; ask: StaffListAsk } | { reader: "student_list"; ask: StudentListAsk } | null {
  const columns = proposal.asked.columns ? proposal.columns.map((c) => c.role) : null;
  if (proposal.kind === "staff_list") {
    const cleaned = cleanStaffAsk({ columns, kinds: proposal.asked.kinds });
    return cleaned.ok ? { reader: "staff_list", ask: cleaned.ask } : null;
  }
  const { session, admittedOn, under, classWord, classes } = proposal.asked;
  const cleaned = cleanStudentAsk({ columns, sessionName: session?.id, sessionStartsOn: session?.startsOn, admittedOn, under, classWord, classes });
  return cleaned.ok ? { reader: "student_list", ask: cleaned.ask } : null;
}

// ─── a kept reading, read back ───────────────────────────────────────────────

const isList = Array.isArray;
const isFile = (f: unknown): f is ListFile => isObject(f) && typeof f.name === "string" && typeof f.count === "number" && typeof f.sha256 === "string";
const isColumn = (c: unknown, roles: readonly string[]) => isObject(c) && typeof c.index === "number" && typeof c.heading === "string" && typeof c.role === "string" && roles.includes(c.role);

/**
 * A list's reading as the case kept it, read back: the body is JSON the
 * database holds, so its outline is looked at before a screen or a download
 * trusts it. Null when it does not fit.
 */
export function keptListProposal(kind: string, body: unknown): ListProposal | null {
  if (!isListKind(kind) || !isObject(body) || body.kind !== kind) return null;
  const roles: readonly string[] = kind === "staff_list" ? staff.COLUMN_ROLES : students.COLUMN_ROLES;
  const common =
    (body.from === "csv" || body.from === "excel") &&
    typeof body.headingsRow === "number" &&
    isList(body.columns) &&
    body.columns.every((c) => isColumn(c, roles)) &&
    ["columnProblems", "problems", "notes", "files"].every((k) => isList(body[k])) &&
    (body.files as unknown[]).every(isFile) &&
    isObject(body.asked) &&
    typeof body.asked.columns === "boolean" &&
    typeof body.cutShort === "boolean";
  if (!common) return null;
  const asked = body.asked as Record<string, unknown>;
  if (kind === "staff_list") {
    return typeof body.people === "number" && isList(body.byKind) && isList(body.posts) && isList(asked.kinds) ? (body as unknown as StaffListProposal) : null;
  }
  return typeof body.children === "number" && ["classes", "sections", "unread"].every((k) => isList(body[k])) && isObject(asked.session) && isList(asked.classes) ? (body as unknown as StudentListProposal) : null;
}
