/**
 * The admin's School set-up changes for Class teachers and the school's other
 * responsibilities (the Rahat bar, pull request 14, School set-up part 2;
 * docs/school-architecture.md, part 7): a Section's Class teacher given, or
 * handed over to someone new from a day; one of the school's responsibilities
 * (in charge of a part of the school, head of department, examination duty)
 * given to a member of staff; any of these ended on its last day; and the
 * school's own list of responsibilities: one added, removed, stopped or used
 * again. Each is carried out by the Staff page's own action once the admin
 * presses Approve (./setup-responsibilities-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. Who holds what is kept with dates and never deleted, and
 * holding it counts from its first day (a Class teacher sees their Section's
 * records from then), so giving, handing over and ending have no Undo; the
 * Staff page ends a mistaken one instead. A responsibility added to the list
 * is removed again by Undo unless someone was given it since; one stopped or
 * used again is put back unless it changed since. A removal cannot be undone
 * from the card, as everywhere in School set-up.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { STUDENT_GROUP_CALLED_MAX } from "@/lib/school/student-groups";
import { FIELD_LIMITS } from "@/lib/text-input";
import { REMOVAL_LINE } from "./setup";
import { andWords, wasDue } from "./setup-teaching";
import type { ChangeSpec } from "./spec";

export const GIVE_CLASS_TEACHER_TOOL = "give_class_teacher";
export const HAND_OVER_CLASS_TEACHER_TOOL = "hand_over_class_teacher";
export const GIVE_RESPONSIBILITY_TOOL = "give_responsibility";
export const END_RESPONSIBILITY_TOOL = "end_responsibility";
export const ADD_RESPONSIBILITY_TOOL = "add_responsibility_kind";
export const REMOVE_RESPONSIBILITY_TOOL = "remove_responsibility_kind";
export const RESPONSIBILITY_IN_USE_TOOL = "responsibility_in_use";

const Id = z.guid();
const Day = z.iso.date();
const Name = (max: number) => z.string().trim().min(1).max(max);
const Label = Name(60);
const Person = Name(FIELD_LIMITS.fullName);
const Responsibility = Name(FIELD_LIMITS.responsibilityLabel);
const Code = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
/** What is held, in words: "Class teacher of 4-A", "Head of department (Mathematics)". */
const What = Name(200);

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** The day before a day, "2026-11-08" for "2026-11-09": a Class teacher handed over ends then. */
export function dayBefore(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Giving, handing over or ending: who held what stays on the record with its dates. */
export const HELD_STAYS_LINE = "If it was a mistake, end it on the Staff page.";
export const ENDED_STAYS_LINE = "If it was a mistake, give it to them again from a later day.";

// ── Class teachers ────────────────────────────────────────────────────────

export const ClassTeacherGive = z.object({
  sectionId: Id,
  label: Label,
  session: Name(FIELD_LIMITS.sessionName),
  staffId: Id,
  person: Person,
  from: Day,
});
export type ClassTeacherGive = z.infer<typeof ClassTeacherGive>;

export const giveClassTeacherChange: ChangeSpec<ClassTeacherGive> = {
  tool: GIVE_CLASS_TEACHER_TOOL,
  title: "Give a Section its Class teacher",
  schema: ClassTeacherGive,
  lines: (c) => [`${c.person} is Class teacher of ${c.label} in ${c.session} from ${formatDate(c.from)}`, HELD_STAYS_LINE],
  fields: [{ key: "from", label: "From", kind: "date" }],
};

export const ClassTeacherHandOver = z
  .object({
    sectionId: Id,
    label: Label,
    session: Name(FIELD_LIMITS.sessionName),
    /** The Class teacher it has now: their time ends the day before. */
    fromAssignmentId: Id,
    fromPerson: Person,
    fromStarted: Day,
    staffId: Id,
    person: Person,
    from: Day,
  })
  .refine((c) => c.from > c.fromStarted, { message: "a hand-over comes after the Class teacher it has started" });
export type ClassTeacherHandOver = z.infer<typeof ClassTeacherHandOver>;

export const handOverClassTeacherChange: ChangeSpec<ClassTeacherHandOver> = {
  tool: HAND_OVER_CLASS_TEACHER_TOOL,
  title: "Hand a Section over to a new Class teacher",
  schema: ClassTeacherHandOver,
  lines: (c) => [
    `${c.person} takes over as Class teacher of ${c.label} from ${formatDate(c.from)}`,
    `${c.fromPerson}'s last day as its Class teacher is ${formatDate(dayBefore(c.from))}.`,
    HELD_STAYS_LINE,
  ],
  fields: [{ key: "from", label: "From", kind: "date", hint: "The day before, the Class teacher it has now stops." }],
};

// ── The school's other responsibilities ─────────────────────────────────────

const Where = {
  sectionId: Id.nullable(),
  section: Label.nullable(),
  classId: Id.nullable(),
  className: Name(FIELD_LIMITS.classLevelName).nullable(),
  subjectId: Id.nullable(),
  subject: Name(FIELD_LIMITS.subjectName).nullable(),
  /** For in charge of a part of the school: its Classes; none for the whole school. */
  classIds: z.array(Id).max(30),
  classNames: z.array(Name(FIELD_LIMITS.classLevelName)).max(30),
  /** Whether it is for Classes (in charge of a part of the school). */
  forClasses: z.boolean(),
  /**
   * For a Leave approver: its departments beside its Classes (audit F-059);
   * none of either is the whole school. A card drawn before departments has none.
   */
  departmentIds: z.array(Id).max(20).optional(),
  departmentNames: z.array(Name(40)).max(20).optional(),
  /** The house a House master or mistress is of, or the club or team a Club or activity in-charge has; null or missing for any other. */
  studentGroupId: Id.nullable().optional(),
  studentGroup: Name(STUDENT_GROUP_CALLED_MAX).nullable().optional(),
};

/** Where a responsibility applies, in words: "Mathematics", "4-A", "Class I and Class II", "Class III and Finance", "Chess Club", "the whole school". */
export function whereWords(w: {
  section: string | null;
  className: string | null;
  subject: string | null;
  classNames: readonly string[];
  forClasses: boolean;
  departmentNames?: readonly string[];
  studentGroup?: string | null;
}): string[] {
  const places = [...w.classNames, ...(w.departmentNames ?? [])];
  return [
    ...(w.forClasses ? [places.length > 0 ? andWords(places) : "the whole school"] : []),
    ...(w.section ? [w.section] : []),
    ...(w.className ? [w.className] : []),
    ...(w.subject ? [w.subject] : []),
    ...(w.studentGroup ? [w.studentGroup] : []),
  ];
}

export const ResponsibilityGive = z
  .object({
    code: Code,
    responsibility: Responsibility,
    staffId: Id,
    person: Person,
    ...Where,
    from: Day,
  })
  // A job given for Classes is read from classIds alone, where none means the
  // whole school: a Class, Section, subject or club kept beside it would be lost,
  // and the card would reach the whole school (#1557).
  .refine((r) => !r.forClasses || (r.classId === null && r.sectionId === null && r.subjectId === null && !r.studentGroupId), { message: "a job given for Classes takes only its Classes" });
export type ResponsibilityGive = z.infer<typeof ResponsibilityGive>;

const heldWords = (r: Pick<ResponsibilityGive, "responsibility" | "section" | "className" | "subject" | "classNames" | "forClasses"> & { departmentNames?: readonly string[]; studentGroup?: string | null }) => {
  const where = whereWords(r);
  return `${r.responsibility}${where.length > 0 ? ` (${where.join(", ")})` : ""}`;
};

export const giveResponsibilityChange: ChangeSpec<ResponsibilityGive> = {
  tool: GIVE_RESPONSIBILITY_TOOL,
  title: "Give someone a responsibility",
  schema: ResponsibilityGive,
  lines: (r) => [`${r.person} holds ${heldWords(r)} from ${formatDate(r.from)}`, HELD_STAYS_LINE],
  fields: [{ key: "from", label: "From", kind: "date" }],
};

export const ResponsibilityEnd = z
  .object({
    assignmentId: Id,
    what: What,
    person: Person,
    from: Day,
    on: Day,
    /** The last day it had before, still ahead; null or missing when it had none (#647). */
    until: Day.nullable().optional(),
    /** The person's other rows of the same job that go on after it, in words; missing when none (#1611's review). */
    keeps: z.array(What).min(1).max(20).optional(),
  })
  .refine((r) => r.on >= r.from, { message: "it cannot end before it started" });
export type ResponsibilityEnd = z.infer<typeof ResponsibilityEnd>;

export const endResponsibilityChange: ChangeSpec<ResponsibilityEnd> = {
  tool: END_RESPONSIBILITY_TOOL,
  title: "End a responsibility",
  schema: ResponsibilityEnd,
  lines: (r) => [
    `${r.person} stops as ${r.what}`,
    `Their last day is ${formatDate(r.on)}; they have held it since ${formatDate(r.from)}.`,
    ...(r.until ? [wasDue(r.until)] : []),
    ...(r.keeps ? [`They keep ${andWords(r.keeps)}.`] : []),
    ENDED_STAYS_LINE,
  ],
  fields: [{ key: "on", label: "Last day", kind: "date" }],
};

// ── The school's list ───────────────────────────────────────────────────────

export const ResponsibilityKindAdd = z.object({ schoolId: Id, label: Responsibility });
export type ResponsibilityKindAdd = z.infer<typeof ResponsibilityKindAdd>;

export const addResponsibilityKindChange: ChangeSpec<ResponsibilityKindAdd> = {
  tool: ADD_RESPONSIBILITY_TOOL,
  title: "Add a responsibility to the school's list",
  schema: ResponsibilityKindAdd,
  lines: (k) => [`${k.label} joins the school's list of responsibilities`, "It can then be given to anyone on the staff, with dates."],
  fields: [{ key: "label", label: "Name", kind: "text", hint: "Such as Head of department." }],
};

export const ResponsibilityKindRef = z.object({ schoolId: Id, code: Code, label: Responsibility });
export type ResponsibilityKindRef = z.infer<typeof ResponsibilityKindRef>;

export const removeResponsibilityKindChange: ChangeSpec<ResponsibilityKindRef> = {
  tool: REMOVE_RESPONSIBILITY_TOOL,
  title: "Remove a responsibility from the school's list",
  schema: ResponsibilityKindRef,
  lines: (k) => [`${k.label} leaves the school's list of responsibilities`, "Nobody holds it or has held it.", REMOVAL_LINE],
  fields: [],
  deletes: (k) => ({ what: k.label }),
};

export const ResponsibilityInUse = ResponsibilityKindRef.extend({ inUse: z.boolean() });
export type ResponsibilityInUse = z.infer<typeof ResponsibilityInUse>;

export const responsibilityInUseChange: ChangeSpec<ResponsibilityInUse> = {
  tool: RESPONSIBILITY_IN_USE_TOOL,
  title: "Stop using a responsibility, or use it again",
  schema: ResponsibilityInUse,
  lines: (k) =>
    k.inUse
      ? [`${k.label} is in use again`, "It can be given to someone again."]
      : [`Stop using ${k.label}`, "It is no longer given. Everyone who held it keeps it on their record, and anyone who holds it now keeps it until it is ended."],
  fields: [],
};

// ── Titles and summaries ───────────────────────────────────────────────────

export const SETUP_DUTY_TITLES = {
  giveClassTeacher: (person: string, label: string) => `${person} is Class teacher of ${label}`,
  handOver: (person: string, label: string) => `${person} takes over ${label} as Class teacher`,
  give: (person: string, what: string) => `${person} holds ${what}`,
  end: (person: string, what: string) => `End ${person}'s time as ${what}`,
  addKind: (label: string) => `Add ${label} to the school's responsibilities`,
  removeKind: (label: string) => `Remove ${label} from the school's responsibilities`,
  inUse: (label: string, inUse: boolean) => (inUse ? `Use ${label} again` : `Stop using ${label}`),
} as const;

export const SETUP_DUTY_SUMMARIES = {
  giveClassTeacher: (c: ClassTeacherGive) => cap(`${c.person} is Class teacher of ${c.label} from ${formatDate(c.from)}`),
  handOver: (c: ClassTeacherHandOver) => cap(`${c.person} took over ${c.label} as Class teacher from ${formatDate(c.from)}, after ${c.fromPerson}`),
  give: (r: ResponsibilityGive) => cap(`${r.person} holds ${heldWords(r)} from ${formatDate(r.from)}`),
  end: (r: ResponsibilityEnd) => cap(`Ended ${r.person}'s time as ${r.what} on ${formatDate(r.on)}`),
  addKind: (k: ResponsibilityKindAdd) => cap(`Added ${k.label} to the school's responsibilities`),
  removeKind: (k: ResponsibilityKindRef) => cap(`Removed ${k.label} from the school's responsibilities`),
  inUse: (k: ResponsibilityInUse) => cap(k.inUse ? `${k.label} is in use again` : `Stopped using ${k.label}`),
} as const;

export { heldWords };

export const SETUP_DUTY_CHANGES = [
  giveClassTeacherChange,
  handOverClassTeacherChange,
  giveResponsibilityChange,
  endResponsibilityChange,
  addResponsibilityKindChange,
  removeResponsibilityKindChange,
  responsibilityInUseChange,
] as const;
