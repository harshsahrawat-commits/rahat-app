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

import { CASE_READERS, keptProposal, READER_KIND, readerMisfit, type CaseReader, type KeptProposal } from "@/lib/adapting/case-reading";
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
import { listView, type ListDownload, type ListForm } from "./list-view";
import { READ_COPY } from "./reading-copy";
import { columnLetter, count, section, table, type ReadSection } from "./reading-shapes";

export { columnLetter, ROWS_SHOWN, type ReadSection, type ReadTable } from "./reading-shapes";

const w = READ_COPY;

// ─── the shapes a page draws ─────────────────────────────────────────────────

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
  /** A list's import files, each a link that makes it again from the file; empty for every other kind. */
  downloads: ListDownload[];
  /** A staff or a student list's reading, as its form for reading it again is filled; null for every other kind. */
  listForm: ListForm | null;
  /** The body could not be read back as a proposal of its kind. */
  cannotShow: boolean;
};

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

// ─── a kept proposal as the page shows it ────────────────────────────────────

type Made = { title: string; line: string; sections: ReadSection[]; downloads: ListDownload[]; listForm: ListForm | null };
const setUp = (made: { title: string; line: string; sections: ReadSection[] }): Made => ({ ...made, downloads: [], listForm: null });

function byKind(p: KeptProposal, proposalId: string, caseId: string): Made {
  if (p.kind === "staff_list" || p.kind === "student_list") {
    const list = listView(p, proposalId, caseId);
    return { title: list.title, line: list.line, sections: list.sections, downloads: list.downloads, listForm: list.form };
  }
  return setUp(setUpView(p));
}

function setUpView(p: Proposal): { title: string; line: string; sections: ReadSection[] } {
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
  const cannot = setUp({ title: kind, line: `${kind}: ${w.read.cannotShow}`, sections: [] });
  // keptProposal looks at a body's outline, not at every item in its lists:
  // one a view cannot walk after all is said so, never thrown at the page.
  let made = cannot;
  let shown = proposal !== null;
  if (proposal) {
    try {
      made = byKind(proposal, row.id, caseId);
    } catch {
      shown = false;
    }
  }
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
    downloads: made.downloads,
    listForm: made.listForm,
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

/** A reader the form offers; `blocked` says why it cannot read this file after all, in words the member can act on. */
export type ReaderChoice = { reader: CaseReader; /** The kind of proposed set-up this reader keeps, so the form can say a reading of that kind is replaced. */ kind: string; label: string; blocked: string | null };

/**
 * The readers the form offers for a source's files, and, when none fits,
 * why not in words. A letterhead that came as a PDF is offered and then
 * explained, because the way round it (a picture of the page) is the
 * member's to take.
 */
export function readerChoices(files: readonly { content_type: string; size_bytes: number }[]): { choices: ReaderChoice[]; hint: string | null } {
  const sized = files.map((f) => ({ contentType: f.content_type, sizeBytes: f.size_bytes }));
  if (sized.length === 0) return { choices: [], hint: w.misfit.none };
  const misfits = CASE_READERS.map((reader) => ({ reader, misfit: readerMisfit(reader, sized) }));
  // With no reader that fits, the reason is said once and nothing is offered:
  // a file too large for the readers of its kind, several files where one is read, or a kind none of them takes.
  if (misfits.every((m) => m.misfit !== null)) {
    const hint = misfits.some((m) => m.misfit === "size") ? w.ask.tooLarge : sized.length > 1 ? w.ask.several : w.ask.noneFit;
    return { choices: [], hint };
  }
  const choices: ReaderChoice[] = [];
  for (const { reader, misfit } of misfits) {
    if (misfit === null) choices.push({ reader, kind: READER_KIND[reader], label: w.ask.readers[reader], blocked: null });
    else if (misfit === "letterheadPdf") choices.push({ reader, kind: READER_KIND[reader], label: w.ask.readers[reader], blocked: w.misfit.letterheadPdf });
  }
  return { choices, hint: null };
}

export const DOCUMENT_KIND_CHOICES = SCHOOL_DOCUMENT_KINDS.map((kind) => ({ kind, label: SCHOOL_DOCUMENT_KIND_NAMES[kind] }));
export const SALARY_ROLE_CHOICES = ROLES.map((role) => ({ role, label: SHEET_WORDS.roles[role] }));
