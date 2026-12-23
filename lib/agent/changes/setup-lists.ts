/**
 * The admin's School set-up changes, part 1's second half (the Rahat bar,
 * pull request 13; docs/school-architecture.md, parts 5 and 6): the usual
 * Classes added in one go, the same Sections given to several Classes at
 * once, the school's list of subjects, and how each Class is taught them.
 * Each is carried out by the School set-up page's own action once the admin
 * presses Approve (./setup-lists-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap.
 * - Classes, Sections or subjects added are taken away again by Undo, unless
 *   something was put on them since.
 * - A subject renamed is renamed back; one no longer offered is offered
 *   again; one offered again stops being offered.
 * - How a Class is taught its subjects is put back, unless the card took a
 *   subject away from a Class or stopped teaching it to the whole Section:
 *   that ends its teachers' teaching of it there, which Undo could not bring
 *   back, so such a card cannot be undone (docs/school-architecture.md,
 *   part 6, "How whole-Section subjects fill themselves").
 * - A subject removed cannot come back from the card: it is added again.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { sameName } from "@/lib/school/validate";
import { CLASS_WORDS, type ClassWord } from "@/lib/settings/registry";
import { NUMBER_STYLES, usualClasses, type NumberStyle } from "@/lib/school/usual-classes";
import { FIELD_LIMITS } from "@/lib/text-input";
import { REMOVAL_LINE } from "./setup";
import type { ChangeSpec } from "./spec";

export const ADD_USUAL_CLASSES_TOOL = "add_usual_classes";
export const ADD_SECTIONS_TOOL = "add_sections_to_classes";
export const ADD_SUBJECTS_TOOL = "add_subjects";
export const EDIT_SUBJECT_TOOL = "edit_subject";
export const REMOVE_SUBJECT_TOOL = "remove_subject";
export const STOP_SUBJECT_TOOL = "stop_subject";
export const RESTORE_SUBJECT_TOOL = "restore_subject";
export const SET_CLASS_SUBJECTS_TOOL = "set_class_subjects";
export const COPY_CLASS_SUBJECTS_TOOL = "copy_class_subjects";

const Id = z.guid();
const Name = (max: number) => z.string().trim().min(1).max(max);
const SessionName = Name(FIELD_LIMITS.sessionName);
const ClassName = Name(FIELD_LIMITS.classLevelName);
const SubjectName = Name(FIELD_LIMITS.subjectName);

/** A list on a card, short enough to read: the first few, then how many more. */
export function listed(names: readonly string[], most = 8): string {
  if (names.length <= most) return names.join(", ");
  return `${names.slice(0, most).join(", ")} and ${names.length - most} more`;
}

// ── The usual Classes ──────────────────────────────────────────────────────

const USUAL_COUNT = usualClasses("Class", "roman").length;
const Word = z.enum(CLASS_WORDS);
const Style = z.enum(NUMBER_STYLES as unknown as [NumberStyle, ...NumberStyle[]]);

/** How a style writes Class VIII and its Section A, as the Classes page shows the choice. */
export function styleWords(word: string, style: NumberStyle): string {
  switch (style) {
    case "roman_names_number_labels":
      return `${word} VIII, with Sections written 8-A`;
    case "roman":
      return `${word} VIII, with Sections written VIII-A`;
    case "numbers":
      return `${word} 8, with Sections written 8-A`;
  }
}

/** The usual Classes a card would add now, in order: those the school has no Class of, by name or short name. */
export function usualToAdd(word: ClassWord, style: NumberStyle, fromIndex: number, toIndex: number, have: readonly { name: string; shortName: string }[]): string[] {
  const taken = (v: string) => have.some((c) => sameName(c.name, v) || sameName(c.shortName, v));
  return usualClasses(word, style)
    .slice(fromIndex, toIndex + 1)
    .filter((c) => !taken(c.name) && !taken(c.shortName))
    .map((c) => c.name);
}

export const UsualClasses = z
  .object({
    schoolId: Id,
    word: Word,
    style: Style,
    /** The part of the usual list, Nursery (0) to Class XII (14). */
    fromIndex: z.number().int().min(0).max(USUAL_COUNT - 1),
    toIndex: z.number().int().min(0).max(USUAL_COUNT - 1),
    /** The Classes it adds, in order, and those the school already has, left as they are. */
    names: z.array(ClassName).min(1).max(USUAL_COUNT),
    skipped: z.array(ClassName).max(USUAL_COUNT),
    /** The school's word for Class before, when this card changes it. */
    wordFrom: Word.nullable(),
  })
  .refine((u) => u.fromIndex <= u.toIndex, { message: "from before to" });
export type UsualClasses = z.infer<typeof UsualClasses>;

export const addUsualClassesChange: ChangeSpec<UsualClasses> = {
  tool: ADD_USUAL_CLASSES_TOOL,
  title: "Add the usual Classes",
  schema: UsualClasses,
  lines: (u) => [
    `Adds ${u.names.length === 1 ? "1 Class" : `${u.names.length} Classes`}, in this order: ${listed(u.names, 15)}`,
    `Written like ${styleWords(u.word, u.style)}`,
    ...(u.skipped.length > 0 ? [`Already there, and left as they are: ${listed(u.skipped)}`] : []),
    ...(u.wordFrom ? [`The school's word for Class becomes ${u.word}, in place of ${u.wordFrom}, on every page. Undo leaves the word as it is.`] : []),
    "Each Class's year of school is set; its Sections are added each session.",
  ],
  fields: [],
};

// ── The same Sections for several Classes ──────────────────────────────────

const ClassRef = z.object({ id: Id, name: ClassName, shortName: Name(FIELD_LIMITS.classShortName) });

export const SectionsForClasses = z.object({
  sessionId: Id,
  session: SessionName,
  classes: z.array(ClassRef).min(1).max(40),
  /** The Sections each Class gets, such as A, B and C; none: one Section with no name each. */
  names: z.array(Name(FIELD_LIMITS.sectionName)).max(26),
});
export type SectionsForClasses = z.infer<typeof SectionsForClasses>;

export const addSectionsChange: ChangeSpec<SectionsForClasses> = {
  tool: ADD_SECTIONS_TOOL,
  title: "Add Sections to several Classes",
  schema: SectionsForClasses,
  lines: (s) => {
    const first = s.classes[0]!;
    const each = s.names.length === 0 ? "one Section with no name, such as " + first.name : `${s.names.length === 1 ? "the Section" : "the Sections"} ${s.names.join(", ")}, such as ${s.names.map((n) => `${first.shortName}-${n}`).join(", ")}`;
    const count = s.classes.length * Math.max(1, s.names.length);
    return [
      `In ${s.session}, ${s.classes.length === 1 ? "this Class gets" : "each of these Classes gets"} ${each}`,
      `The Classes: ${listed(s.classes.map((c) => c.name), 15)}`,
      `${count === 1 ? "1 Section" : `${count} Sections`} in all, with no seats recorded yet`,
    ];
  },
  fields: [],
};

// ── The school's list of subjects ──────────────────────────────────────────

export const SubjectsAdd = z.object({
  schoolId: Id,
  names: z.array(SubjectName).min(1).max(100),
  /** On the list already, offered or not: left as they are. */
  alreadyListed: z.array(SubjectName).max(100),
  noLongerOffered: z.array(SubjectName).max(100),
});
export type SubjectsAdd = z.infer<typeof SubjectsAdd>;

export const addSubjectsChange: ChangeSpec<SubjectsAdd> = {
  tool: ADD_SUBJECTS_TOOL,
  title: "Add subjects",
  schema: SubjectsAdd,
  lines: (s) => [
    `Adds to the school's list: ${listed(s.names, 20)}`,
    ...(s.alreadyListed.length > 0 ? [`Already on the list: ${listed(s.alreadyListed)}`] : []),
    ...(s.noLongerOffered.length > 0 ? [`On the list but no longer offered, so offer ${s.noLongerOffered.length === 1 ? "it" : "them"} again instead: ${listed(s.noLongerOffered)}`] : []),
    // One subject reads as one (#650).
    `Then set which Classes are taught ${s.names.length === 1 ? "it" : "them"}.`,
  ],
  fields: [],
};

const SubjectFields = { name: SubjectName, shortName: Name(FIELD_LIMITS.subjectShortName).nullable() };

export const SubjectEdit = z
  .object({ subjectId: Id, before: z.object(SubjectFields), ...SubjectFields })
  .refine((s) => s.name !== s.before.name || s.shortName !== s.before.shortName, { message: "a change" });
export type SubjectEdit = z.infer<typeof SubjectEdit>;

const subjectWords = (s: { name: string; shortName: string | null }) => (s.shortName ? `${s.name} (short name ${s.shortName})` : s.name);

export const editSubjectChange: ChangeSpec<SubjectEdit> = {
  tool: EDIT_SUBJECT_TOOL,
  title: "Change a subject",
  schema: SubjectEdit,
  lines: (s) => [subjectWords(s), `It was ${subjectWords(s.before)}`, "Every page that names it shows the new name, past sessions too."],
  fields: [
    { key: "name", label: "Name", kind: "text" },
    { key: "shortName", label: "Short name", kind: "text", optional: true, hint: "Such as Maths. Leave it empty for none." },
  ],
};

export const SubjectRef = z.object({ subjectId: Id, name: SubjectName });
export type SubjectRef = z.infer<typeof SubjectRef>;

export const removeSubjectChange: ChangeSpec<SubjectRef> = {
  tool: REMOVE_SUBJECT_TOOL,
  title: "Remove a subject",
  schema: SubjectRef,
  lines: (s) => [s.name, "It is taught in no Class, in any session, so it leaves the list.", REMOVAL_LINE],
  fields: [],
  deletes: (s) => ({ what: s.name }),
};

export const stopSubjectChange: ChangeSpec<SubjectRef> = {
  tool: STOP_SUBJECT_TOOL,
  title: "Stop offering a subject",
  schema: SubjectRef,
  lines: (s) => [s.name, "It stays where it was taught in past sessions, and is no longer listed for choosing in a Class."],
  fields: [],
};

export const restoreSubjectChange: ChangeSpec<SubjectRef> = {
  tool: RESTORE_SUBJECT_TOOL,
  title: "Offer a subject again",
  schema: SubjectRef,
  lines: (s) => [s.name, "It is listed for choosing in a Class once more."],
  fields: [],
};

// ── How a Class is taught its subjects ─────────────────────────────────────

/** How a Class is taught a subject: to the whole Section, chosen by each child, or not taught. */
export const Taught = z.enum(["whole_section", "by_choice", "not_taught"]);
export type Taught = z.infer<typeof Taught>;

const ChoiceName = Name(FIELD_LIMITS.choiceName).nullable();

/** How a subject is taught, with the choice it is an option of. */
const Way = z.object({ taught: Taught, choice: ChoiceName }).refine((w) => (w.taught === "by_choice") === (w.choice !== null), { message: "a choice names its options" });
export type Way = z.infer<typeof Way>;

export function wayWords(w: Way): string {
  if (w.taught === "whole_section") return "taught to the whole Section";
  if (w.taught === "by_choice") return `chosen by each child, in the choice ${w.choice}`;
  return "not taught";
}

/** Whether going from one way to another ends teachers' teaching of the subject in the Class: its teaching groups close. */
export function endsTeaching(before: Way, after: Way): boolean {
  return before.taught !== "not_taught" && (after.taught === "not_taught" || (before.taught === "whole_section" && after.taught === "by_choice"));
}

/** The words a card says when it ends teaching that Undo could not bring back. */
export const ENDS_TEACHING_LINE =
  "Taking a subject away from a Class, or no longer teaching it to the whole Section, ends its teachers' teaching of it there.";

const Entry = z.object({ subjectId: Id, subject: SubjectName, before: Way, after: Way });

export const ClassSubjectsSet = z.object({
  sessionId: Id,
  session: SessionName,
  classId: Id,
  className: ClassName,
  entries: z
    .array(Entry)
    .min(1)
    .max(60)
    .refine((es) => es.every((e) => e.before.taught !== e.after.taught || e.before.choice !== e.after.choice), { message: "each entry a change" })
    .refine((es) => new Set(es.map((e) => e.subjectId)).size === es.length, { message: "each subject once" }),
});
export type ClassSubjectsSet = z.infer<typeof ClassSubjectsSet>;

export const setClassSubjectsChange: ChangeSpec<ClassSubjectsSet> = {
  tool: SET_CLASS_SUBJECTS_TOOL,
  title: "Set a Class's subjects",
  schema: ClassSubjectsSet,
  lines: (s) => [
    `${s.className} in ${s.session}:`,
    ...s.entries.map((e) => `${e.subject}: ${wayWords(e.after)} (it was ${wayWords(e.before)})`),
    ...(s.entries.some((e) => endsTeaching(e.before, e.after)) ? [ENDS_TEACHING_LINE] : []),
  ],
  fields: [],
};

const TaughtRowRef = z.object({ subjectId: Id, subject: SubjectName, way: Way });

export const ClassSubjectsCopy = z
  .object({
    sessionId: Id,
    session: SessionName,
    fromId: Id,
    fromName: ClassName,
    /** The source Class's subjects, as the card read them. */
    source: z.array(TaughtRowRef).max(60),
    /** Each Class it copies onto, with its subjects before. */
    targets: z.array(z.object({ id: Id, name: ClassName, before: z.array(TaughtRowRef).max(60) })).min(1).max(40),
  })
  .refine((c) => c.targets.every((t) => t.id !== c.fromId), { message: "not onto itself" });
export type ClassSubjectsCopy = z.infer<typeof ClassSubjectsCopy>;

/** What a target loses or stops teaching to the whole Section by the copy, by subject name. */
export function copyEndsTeaching(c: Pick<ClassSubjectsCopy, "source" | "targets">): boolean {
  return c.targets.some((t) =>
    t.before.some((b) => {
      const to = c.source.find((s) => s.subjectId === b.subjectId);
      return endsTeaching(b.way, to ? to.way : { taught: "not_taught", choice: null });
    }),
  );
}

export const copyClassSubjectsChange: ChangeSpec<ClassSubjectsCopy> = {
  tool: COPY_CLASS_SUBJECTS_TOOL,
  title: "Copy a Class's subjects",
  schema: ClassSubjectsCopy,
  lines: (c) => [
    `${listed(c.targets.map((t) => t.name), 15)} ${c.targets.length === 1 ? "gets" : "each get"} exactly ${c.fromName}'s subjects in ${c.session}, taught the same way:`,
    c.source.length > 0 ? listed(c.source.map((s) => `${s.subject} (${wayWords(s.way)})`), 20) : `none: ${c.fromName} has no subjects set`,
    ...(c.targets.some((t) => t.before.some((b) => !c.source.some((s) => s.subjectId === b.subjectId)))
      ? [`Subjects ${c.fromName} isn't taught are taken away from ${c.targets.length === 1 ? "it" : "them"}.`]
      : []),
    ...(copyEndsTeaching(c) ? [ENDS_TEACHING_LINE] : []),
  ],
  fields: [],
};

// ── Titles and summaries ───────────────────────────────────────────────────

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

export const SETUP_LIST_TITLES = {
  addUsualClasses: (count: number) => `Add ${count === 1 ? "1 of the usual Classes" : `${count} of the usual Classes`}`,
  addSections: (session: string) => `Add Sections to several Classes in ${session}`,
  addSubjects: (count: number) => `Add ${count === 1 ? "1 subject" : `${count} subjects`}`,
  editSubject: (name: string) => `Change the subject ${name}`,
  removeSubject: (name: string) => `Remove the subject ${name}`,
  stopSubject: (name: string) => `Stop offering ${name}`,
  restoreSubject: (name: string) => `Offer ${name} again`,
  setClassSubjects: (className: string, session: string) => `Set ${className}'s subjects in ${session}`,
  copyClassSubjects: (fromName: string) => `Copy ${fromName}'s subjects`,
} as const;

export const SETUP_LIST_SUMMARIES = {
  addUsualClasses: (u: UsualClasses) => cap(`Added ${u.names.length === 1 ? "1 Class" : `${u.names.length} Classes`}: ${listed(u.names)}`),
  addSections: (s: SectionsForClasses) => cap(`Added Sections to ${listed(s.classes.map((c) => c.name))} in ${s.session}`),
  addSubjects: (s: SubjectsAdd) => cap(`Added the ${s.names.length === 1 ? "subject" : "subjects"} ${listed(s.names)}`),
  editSubject: (s: SubjectEdit) => cap(`Changed the subject ${s.before.name}${s.name !== s.before.name ? ` to ${s.name}` : ""}`),
  removeSubject: (s: SubjectRef) => cap(`Removed the subject ${s.name}`),
  stopSubject: (s: SubjectRef) => cap(`Stopped offering ${s.name}`),
  restoreSubject: (s: SubjectRef) => cap(`Offered ${s.name} again`),
  setClassSubjects: (s: ClassSubjectsSet) => cap(`Set ${s.className}'s subjects in ${s.session}: ${listed(s.entries.map((e) => e.subject))}`),
  copyClassSubjects: (c: ClassSubjectsCopy) => cap(`Copied ${c.fromName}'s subjects to ${listed(c.targets.map((t) => t.name))} in ${c.session}`),
} as const;

export const SETUP_LIST_CHANGES = [
  addUsualClassesChange,
  addSectionsChange,
  addSubjectsChange,
  editSubjectChange,
  removeSubjectChange,
  stopSubjectChange,
  restoreSubjectChange,
  setClassSubjectsChange,
  copyClassSubjectsChange,
] as const;
