/**
 * A staff list's or a student list's reading, as the Rahat team sees it on
 * a school's case file (docs/adapting-plan.md, section 5.2, step 2; pull
 * request A4): a line for the case's list, the sections a person checks
 * against the file (how it was read, who fits, every row that does not with
 * why, what Rahat noticed), the import files it makes, and what the form
 * for reading it again is filled with. Pure, so it is tested without
 * rendering the page.
 *
 * A reading is proposed set-up: nothing here is saved to the school. The
 * case file is the Rahat team's alone (the owner's decisions 8 and 18).
 */

import type { ListProposal, StaffListProposal, StudentListProposal } from "@/lib/adapting/list-proposals";
import { COLUMN_ROLES as STAFF_ROLES, STAFF_KINDS, STAFF_LIST_MAX_ROWS, type ColumnRole as StaffRole, type Placement, type RowNote as StaffNote, type RowProblem as StaffProblem } from "@/lib/adapting/staff-list";
import {
  classKey,
  COLUMN_ROLES as STUDENT_ROLES,
  STUDENT_LIST_MAX_ROWS,
  type ClassChoice,
  type ColumnRole as StudentRole,
  type RowNote as StudentNote,
  type RowProblem as StudentProblem,
} from "@/lib/adapting/student-list";
import { defaultKind } from "@/lib/permissions/catalogue";
import { dayInWords } from "@/lib/school/dates";
import { classNumeral } from "@/lib/school/usual-classes";
import { CLASS_WORDS, type ClassWord } from "@/lib/settings/registry";
import { LIST_COPY } from "./list-copy";
import { columnLetter, section, table, type ReadSection } from "./reading-shapes";

const w = LIST_COPY;

/** The name of a kind of account, as School set-up names it; the admin is no kind of the list's own. */
export function placementName(kind: Placement | string): string {
  if (kind === "admin") return "The school's admin";
  return defaultKind(kind)?.name ?? kind;
}

/** Where a reading's import file is made and downloaded. */
export function listFileHref(caseId: string, proposalId: string, name: string): string {
  return `/api/team/readings/${proposalId}/${name}?case=${caseId}`;
}

export type ListDownload = { name: string; label: string; aria: string; href: string };

type Choice<V extends string> = { value: V; label: string };
type ColumnPick<R extends string> = { letter: string; heading: string; role: R };

/** What "Read it again your way" is filled with, for each kind of list. */
export type ListForm =
  | {
      reader: "staff_list";
      /** Whether the member chose the columns of this reading; then reading again sends them again. */
      columnsYours: boolean;
      columns: ColumnPick<StaffRole>[];
      roles: Choice<StaffRole>[];
      /** Every post title of the list: Rahat's placing, and the member's answer when there is one. */
      posts: { key: string; label: string; placed: string; answer: Placement | "" }[];
      placements: Choice<Placement>[];
    }
  | {
      reader: "student_list";
      columnsYours: boolean;
      columns: ColumnPick<StudentRole>[];
      roles: Choice<StudentRole>[];
      sessionName: string;
      sessionStartsOn: string;
      admittedOn: string;
      under: string;
      classWord: ClassWord | "";
      classWords: readonly ClassWord[];
      /** The words Rahat cannot read as a Class, and the ones the member answered before. */
      classes: { key: string; label: string; choice: ClassChoice | null }[];
    };

export type ListView = { title: string; line: string; sections: ReadSection[]; downloads: ListDownload[]; form: ListForm };

const day = (iso: string) => dayInWords(iso) ?? iso;
const distinctRows = (problems: readonly { row: number }[]) => new Set(problems.map((p) => p.row)).size;
const fileCount = (p: ListProposal, name: string) => p.files.find((f) => f.name === name)?.count ?? 0;

function downloads(p: ListProposal, proposalId: string, caseId: string): ListDownload[] {
  return p.files.filter((f) => f.count > 0).map((f) => ({ name: f.name, label: w.files.name(f.name, f.count), aria: w.files.aria(f.name), href: listFileHref(caseId, proposalId, f.name) }));
}

/** How the list was read: where its headings are, and what each column holds. */
function howSection(p: ListProposal, roleNames: Record<string, string>, most: number): ReadSection {
  const lines = [w.how.headings(p.headingsRow, p.from)];
  if (p.asked.columns) lines.push(w.how.yours);
  for (const problem of p.columnProblems) lines.push(problem.kind === "noName" ? w.how.noName : w.how.twoColumns(roleNames[problem.role] ?? problem.role));
  if (p.cutShort) lines.push(w.how.cutShort(most));
  return section(
    w.how.title,
    lines,
    table(
      w.how.columnsLabel,
      [...w.how.columns],
      p.columns.map((c) => [columnLetter(c.index), c.heading, roleNames[c.role] ?? c.role]),
    ),
  );
}

function problemsSection(rows: string[][]): ReadSection {
  return rows.length === 0 ? section(w.problems.title, [w.problems.none]) : section(w.problems.title, [], table(w.problems.label, [...w.problems.columns], rows));
}

// ─── the staff list ──────────────────────────────────────────────────────────

function staffProblem(p: StaffProblem): string {
  const s = w.staff.problems;
  switch (p.kind) {
    case "noName":
      return s.noName;
    case "longName":
      return s.longName(p.words);
    case "post":
      return p.couldBe && p.couldBe.length > 0 ? s.postCouldBe(p.words, p.couldBe.map(placementName)) : s.post(p.words);
    case "longPost":
      return s.longPost(p.words);
    case "admin":
      return s.admin;
    case "day":
      return s.day(p.heading, p.words);
    case "leftBeforeJoined":
      return s.leftBeforeJoined;
    case "phone":
      return s.phone(p.words);
    case "email":
      return s.email(p.words);
    case "longCode":
      return s.longCode(p.words);
    case "sameCode":
      return s.sameCode(p.code);
  }
}

function staffNote(n: StaffNote): string {
  const s = w.staff.notes;
  switch (n.kind) {
    case "sameName":
      return s.sameName(n.name, n.rows);
    case "vacant":
      return s.vacant(n.row);
    case "group":
      return s.group(n.row, n.words);
    case "guessed":
      return s.guessed(n.row, n.placedBy);
  }
}

function staffView(p: StaffListProposal, proposalId: string, caseId: string): ListView {
  const s = w.staff;
  const fit = fileCount(p, "staff");
  const people = [s.people.counts(p.people, fit), ...p.byKind.map((k) => s.people.byKind(placementName(k.kind), k.count))];
  if (p.adminName) people.push(s.people.admin(p.adminName));
  const placed = (post: StaffListProposal["posts"][number]) =>
    post.kind !== null ? `${placementName(post.kind)}${post.chosen ? s.posts.yours : ""}` : post.couldBe && post.couldBe.length > 0 ? s.posts.couldBe(post.couldBe.map(placementName)) : s.posts.notPlaced;
  const sections: ReadSection[] = [
    howSection(p, w.staffRoles, STAFF_LIST_MAX_ROWS),
    section(s.people.title, people),
    section(
      s.posts.title,
      [],
      table(
        s.posts.label,
        [...s.posts.columns],
        p.posts.map((post) => [post.post, placed(post), post.title ?? "", String(post.rows.length)]),
      ),
    ),
    problemsSection(p.problems.map((x) => [String(x.row), staffProblem(x)])),
  ];
  if (p.notes.length > 0) sections.push(section(w.notes.title, p.notes.map(staffNote)));

  const answers = new Map(p.asked.kinds.map((k) => [k.key, k.kind]));
  // Posts Rahat could not place come first: they are the ones waiting for an answer.
  const posts = [...p.posts].sort((a, b) => Number(a.kind !== null) - Number(b.kind !== null));
  return {
    title: s.title,
    line: s.line(p.people, fit, distinctRows(p.problems)),
    sections,
    downloads: downloads(p, proposalId, caseId),
    form: {
      reader: "staff_list",
      columnsYours: p.asked.columns,
      columns: p.columns.map((c) => ({ letter: columnLetter(c.index), heading: c.heading, role: c.role })),
      roles: STAFF_ROLES.map((role) => ({ value: role, label: w.staffRoles[role] })),
      posts: posts.map((post) => ({
        key: post.key,
        label: w.again.post(post.post, post.rows.length),
        // What stands when the member gives no answer: Rahat's own placing, or none.
        placed: post.kind !== null && !post.chosen ? w.again.asPlaced(placementName(post.kind)) : w.again.notPlaced,
        answer: answers.get(post.key) ?? "",
      })),
      placements: [...STAFF_KINDS, "admin" as const].map((kind) => ({ value: kind, label: placementName(kind) })),
    },
  };
}

// ─── the student list ────────────────────────────────────────────────────────

function studentProblem(p: StudentProblem): string {
  const s = w.students.problems;
  switch (p.kind) {
    case "noName":
      return s.noName;
    case "longName":
      return s.longName(p.words);
    case "name":
      return s.name(p.words);
    case "notAChild":
      return s.notAChild(p.words);
    case "noClass":
      return s.noClass;
    case "class":
      return s.class(p.heading, p.words);
    case "longClass":
      return s.longClass(p.words);
    case "classShortName":
      return s.classShortName(p.words);
    case "sameClassName":
      return s.sameClassName(p.words);
    case "twoSections":
      return s.twoSections(p.words, p.section);
    case "noSection":
      return s.noSection;
    case "longSection":
      return s.longSection(p.words);
    case "day":
      return s.day(p.heading, p.words);
    case "noAdmissionDay":
      return s.noAdmissionDay;
    case "bornAfterAdmission":
      return s.bornAfterAdmission;
    case "longAdmissionNo":
      return s.longAdmissionNo(p.words);
    case "sameAdmissionNo":
      return s.sameAdmissionNo(p.admissionNo);
    case "longRollNo":
      return s.longRollNo(p.words);
    case "longParentName":
      return s.longParentName(p.who, p.words);
    case "longRelation":
      return s.longRelation(p.words);
    case "phone":
      return s.phone(p.heading, p.words);
    case "email":
      return s.email(p.heading, p.words);
  }
}

function studentNote(n: StudentNote): string {
  const s = w.students.notes;
  switch (n.kind) {
    case "group":
      return s.group(n.row, n.words);
    case "total":
      return s.total(n.row, n.words);
    case "admittedOnChosen":
      return s.admittedOnChosen(n.rows);
    case "classOnAdmission":
      return s.classOnAdmission(n.rows);
    case "contactOfWhom":
      return s.contactOfWhom(n.what, n.rows);
    case "secondContact":
      return s.secondContact(n.what, n.rows);
    case "contactNoName":
      return s.contactNoName(n.who, n.rows);
    case "placeholderPhone":
      return s.placeholderPhone(n.rows);
    case "lateParent":
      return s.lateParent(n.rows);
    case "noParent":
      return s.noParent(n.rows);
    case "sameParent":
      return s.sameParent(n.name, n.rows);
    case "sameEmail":
      return s.sameEmail(n.rows);
    case "maybeSiblings":
      return s.maybeSiblings(n.rows);
    case "sameName":
      return s.sameName(n.name, n.rows);
  }
}

function studentView(p: StudentListProposal, proposalId: string, caseId: string): ListView {
  const s = w.students;
  const fit = fileCount(p, "children");
  const { session, admittedOn, under, classWord } = p.asked;
  const children = [s.children.counts(p.children, fit), s.children.session(session.id, day(session.startsOn)), admittedOn ? s.children.admittedOn(day(admittedOn)) : s.children.noAdmittedOn];
  if (under) children.push(s.children.under(under));
  if (classWord) children.push(s.children.classWord(classWord));
  if (fit > 0) children.push(s.children.parents(fileCount(p, "guardians"), fileCount(p, "guardian_links")));

  const sectionsOf = (classId: string) => {
    const own = p.sections.filter((x) => x.classId === classId);
    if (own.length === 0) return s.classes.none;
    return own.map((x) => `${x.section ?? s.classes.oneSection}: ${x.children}`).join(", ");
  };
  const sections: ReadSection[] = [
    howSection(p, w.studentRoles, STUDENT_LIST_MAX_ROWS),
    section(s.children.title, children),
    section(
      s.classes.title,
      [],
      table(
        s.classes.label,
        [...s.classes.columns],
        p.classes.map((c) => [c.name, c.spellings.join(", "), s.classes.placedBy[c.placedBy] ?? c.placedBy, sectionsOf(c.id)]),
      ),
    ),
  ];
  if (p.unread.length > 0) {
    sections.push(
      section(
        s.unread.title,
        p.unread.map((u) => s.unread.line(u.words, u.rows)),
      ),
    );
  }
  sections.push(problemsSection(p.problems.map((x) => [String(x.row), studentProblem(x)])));
  if (p.notes.length > 0) sections.push(section(w.notes.title, p.notes.map(studentNote)));

  // The words still waiting for an answer, then the ones answered before, so reading again keeps those answers.
  const answered = new Map(p.asked.classes.map((c) => [c.key, c.choice]));
  const waiting = p.unread.map((u) => ({ key: u.key, label: w.again.classIs(u.words, u.rows.length), choice: answered.get(u.key) ?? null }));
  const asked = new Set(waiting.map((c) => c.key));
  // An answer is kept under the words without case or dots; the form shows them as the list writes them.
  const written = new Map(p.classes.flatMap((c) => c.spellings.map((spelling) => [classKey(spelling), spelling] as const)));
  const before = p.asked.classes.filter((c) => !asked.has(c.key)).map((c) => ({ key: c.key, label: w.again.answered(written.get(c.key) ?? c.key), choice: c.choice }));
  return {
    title: s.title,
    line: s.line(p.children, fit, p.sections.filter((x) => x.children > 0).length, distinctRows(p.problems)),
    sections,
    downloads: downloads(p, proposalId, caseId),
    form: {
      reader: "student_list",
      columnsYours: p.asked.columns,
      columns: p.columns.map((c) => ({ letter: columnLetter(c.index), heading: c.heading, role: c.role })),
      roles: STUDENT_ROLES.map((role) => ({ value: role, label: w.studentRoles[role] })),
      sessionName: session.id,
      sessionStartsOn: session.startsOn,
      admittedOn: admittedOn ?? "",
      under: under ?? "",
      classWord: classWord ?? "",
      classWords: CLASS_WORDS,
      classes: [...waiting, ...before],
    },
  };
}

/** A list's reading worked out for the page. */
export function listView(p: ListProposal, proposalId: string, caseId: string): ListView {
  return p.kind === "staff_list" ? staffView(p, proposalId, caseId) : studentView(p, proposalId, caseId);
}

/** The levels a Class of its own can sit at, for the form: none, the years before Class I, and beside each of Class I to XII. */
export const NAMED_LEVELS: { value: string; label: string }[] = [
  { value: "", label: w.again.levels.none! },
  ...[-3, -2, -1, 0].map((level) => ({ value: String(level), label: w.again.levels[String(level)]! })),
  ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: w.again.levelOf(classNumeral(i + 1, "roman")) })),
];

/** Class I to XII, for the form. */
export const NUMBERED_CLASSES: { value: string; label: string }[] = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: w.again.classNumbered(classNumeral(i + 1, "roman")) }));
