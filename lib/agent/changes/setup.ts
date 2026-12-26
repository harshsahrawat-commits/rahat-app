/**
 * The admin's School set-up changes, part 1 (the Rahat bar, pull request 13,
 * its first half; docs/school-architecture.md): the school's sessions and
 * their terms, its Classes and their Sections. Each is carried out by the
 * School set-up page's own action once the admin presses Approve
 * (./setup-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. Something added is undone by removing it again, unless
 * something was put on it since; something changed is undone by changing it
 * back, unless it was changed again since; the current session is undone by
 * making the one before current again. A removal cannot be undone from the
 * card, since what pointed to it lets go (a removed session takes its terms
 * and its Classes' subjects with it): it is added again in School set-up.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { levelOptions, LEVEL_RANGE } from "@/lib/school/usual-classes";
import { FIELD_LIMITS } from "@/lib/text-input";
import type { ChangeField, ChangeSpec } from "./spec";

export const ADD_SESSION_TOOL = "add_session";
export const EDIT_SESSION_TOOL = "edit_session";
export const CURRENT_SESSION_TOOL = "make_session_current";
export const REMOVE_SESSION_TOOL = "remove_session";
export const ADD_TERM_TOOL = "add_term";
export const EDIT_TERM_TOOL = "edit_term";
export const REMOVE_TERM_TOOL = "remove_term";
export const ADD_CLASS_TOOL = "add_class";
export const EDIT_CLASS_TOOL = "edit_class";
export const MOVE_CLASS_TOOL = "move_class";
export const REMOVE_CLASS_TOOL = "remove_class";
export const ADD_SECTION_TOOL = "add_section";
export const EDIT_SECTION_TOOL = "edit_section";
export const REMOVE_SECTION_TOOL = "remove_section";

const Id = z.guid();
const Day = z.iso.date();
const Name = (max: number) => z.string().trim().min(1).max(max);

/**
 * A removal's last line: what to do if it was a mistake. The card's own last
 * words already say it cannot be undone (CARD_WORDS.cannotUndo), so the line
 * does not say it again.
 */
export const REMOVAL_LINE = "If it was a mistake, add it again in School set-up.";
/** Undo's answer for a removal, which no card offers Undo for (card-decide.ts refuses first). */
export const REMOVAL_NO_UNDO = "A removal can't be undone from here: add it again in School set-up if it was a mistake.";

const dates = (startsOn: string, endsOn: string) => `${formatDate(startsOn)} to ${formatDate(endsOn)}`;

const DATE_FIELDS: readonly ChangeField[] = [
  { key: "startsOn", label: "Starts on", kind: "date" },
  { key: "endsOn", label: "Ends on", kind: "date" },
];

const inOrder = (p: { startsOn: string; endsOn: string }) => p.startsOn <= p.endsOn;

// ── Sessions ───────────────────────────────────────────────────────────────

const SessionFields = { name: Name(FIELD_LIMITS.sessionName), startsOn: Day, endsOn: Day };

export const SessionAdd = z.object(SessionFields).refine((s) => s.startsOn < s.endsOn, { message: "a session ends after it starts" });
export type SessionAdd = z.infer<typeof SessionAdd>;

export const addSessionChange: ChangeSpec<SessionAdd> = {
  tool: ADD_SESSION_TOOL,
  title: "Add a session",
  schema: SessionAdd,
  lines: (s) => [`${s.name}: ${dates(s.startsOn, s.endsOn)}`, "It is added beside the current session, which stays current until you make this one current."],
  fields: [{ key: "name", label: "Name", kind: "text" }, ...DATE_FIELDS],
};

export const SessionEdit = z
  .object({ sessionId: Id, before: z.object(SessionFields), ...SessionFields })
  .refine((s) => s.startsOn < s.endsOn, { message: "a session ends after it starts" })
  .refine((s) => s.name !== s.before.name || s.startsOn !== s.before.startsOn || s.endsOn !== s.before.endsOn, { message: "a change" });
export type SessionEdit = z.infer<typeof SessionEdit>;

export const editSessionChange: ChangeSpec<SessionEdit> = {
  tool: EDIT_SESSION_TOOL,
  title: "Change a session",
  schema: SessionEdit,
  lines: (s) => [`${s.name}: ${dates(s.startsOn, s.endsOn)}`, `It was ${s.before.name}: ${dates(s.before.startsOn, s.before.endsOn)}`],
  fields: [{ key: "name", label: "Name", kind: "text" }, ...DATE_FIELDS],
};

export const SessionCurrent = z.object({ sessionId: Id, name: Name(FIELD_LIMITS.sessionName), fromId: Id.nullable(), fromName: Name(FIELD_LIMITS.sessionName).nullable() });
export type SessionCurrent = z.infer<typeof SessionCurrent>;

export const currentSessionChange: ChangeSpec<SessionCurrent> = {
  tool: CURRENT_SESSION_TOOL,
  title: "Make a session current",
  schema: SessionCurrent,
  lines: (s) => [
    `${s.name} becomes the current session${s.fromName ? `, in place of ${s.fromName}` : ""}`,
    `Every page then shows ${s.name}: its Sections, registers, marks and calendar.`,
  ],
  fields: [],
};

export const SessionRemoval = z.object({
  sessionId: Id,
  name: Name(FIELD_LIMITS.sessionName),
  startsOn: Day,
  endsOn: Day,
  /** Its terms, which go with it. */
  terms: z.array(Name(FIELD_LIMITS.termName)).max(12),
  /** Subjects set for its Classes, which go with it. */
  hasSubjects: z.boolean(),
});
export type SessionRemoval = z.infer<typeof SessionRemoval>;

export const removeSessionChange: ChangeSpec<SessionRemoval> = {
  tool: REMOVE_SESSION_TOOL,
  title: "Remove a session",
  schema: SessionRemoval,
  lines: (s) => [
    `${s.name}: ${dates(s.startsOn, s.endsOn)}`,
    ...(s.terms.length > 0 ? [`Its terms go with it: ${s.terms.join(", ")}.`] : []),
    ...(s.hasSubjects ? ["The subjects set for its Classes go with it."] : []),
    REMOVAL_LINE,
  ],
  fields: [],
  deletes: (s) => ({ what: `the session ${s.name}` }),
};

// ── Terms ──────────────────────────────────────────────────────────────────

const TermFields = { name: Name(FIELD_LIMITS.termName), startsOn: Day, endsOn: Day };

export const TermAdd = z.object({ sessionId: Id, session: Name(FIELD_LIMITS.sessionName), ...TermFields }).refine(inOrder, { message: "a term ends on or after it starts" });
export type TermAdd = z.infer<typeof TermAdd>;

export const addTermChange: ChangeSpec<TermAdd> = {
  tool: ADD_TERM_TOOL,
  title: "Add a term",
  schema: TermAdd,
  lines: (t) => [`${t.name} of ${t.session}: ${dates(t.startsOn, t.endsOn)}`],
  fields: [{ key: "name", label: "Name", kind: "text" }, ...DATE_FIELDS],
};

export const TermEdit = z
  .object({ termId: Id, session: Name(FIELD_LIMITS.sessionName), before: z.object(TermFields), ...TermFields })
  .refine(inOrder, { message: "a term ends on or after it starts" })
  .refine((t) => t.name !== t.before.name || t.startsOn !== t.before.startsOn || t.endsOn !== t.before.endsOn, { message: "a change" });
export type TermEdit = z.infer<typeof TermEdit>;

export const editTermChange: ChangeSpec<TermEdit> = {
  tool: EDIT_TERM_TOOL,
  title: "Change a term",
  schema: TermEdit,
  lines: (t) => [`${t.name} of ${t.session}: ${dates(t.startsOn, t.endsOn)}`, `It was ${t.before.name}: ${dates(t.before.startsOn, t.before.endsOn)}`],
  fields: [{ key: "name", label: "Name", kind: "text" }, ...DATE_FIELDS],
};

export const TermRemoval = z.object({ termId: Id, session: Name(FIELD_LIMITS.sessionName), ...TermFields });
export type TermRemoval = z.infer<typeof TermRemoval>;

export const removeTermChange: ChangeSpec<TermRemoval> = {
  tool: REMOVE_TERM_TOOL,
  title: "Remove a term",
  schema: TermRemoval,
  lines: (t) => [`${t.name} of ${t.session}: ${dates(t.startsOn, t.endsOn)}`, REMOVAL_LINE],
  fields: [],
  deletes: (t) => ({ what: `${t.name} of ${t.session}` }),
};

// ── Classes ────────────────────────────────────────────────────────────────

/** A Class's year of school, counted from Class I; null for none of the usual years. */
const Level = z.number().int().min(LEVEL_RANGE.min).max(LEVEL_RANGE.max).nullable();

const LEVELS = levelOptions("Class", "roman");
/** A year of school as the Classes page's choice words it. */
export const levelWords = (level: number | null) => LEVELS.find((o) => o.level === level)?.label ?? "None of these";

const LEVEL_FIELD: ChangeField = {
  key: "level",
  label: "Year",
  kind: "choice",
  options: LEVELS.filter((o) => o.level !== null).map((o) => ({ value: String(o.level), label: o.label })),
  optional: true,
  hint: "Leave it empty for none of the usual years.",
};

const ClassFields = { name: Name(FIELD_LIMITS.classLevelName), shortName: Name(FIELD_LIMITS.classShortName), level: Level };

/** A choice field writes its value as text: a year of school is read back as its number. */
const levelFromChoice = (v: unknown) => (typeof v === "string" && /^-?\d+$/.test(v) ? Number(v) : v);

export const ClassAdd = z.object({
  name: ClassFields.name,
  shortName: ClassFields.shortName,
  level: z.preprocess(levelFromChoice, Level),
  /** "start", "end", or the id of the Class it goes after, with that Class's name. */
  after: z.union([z.literal("start"), z.literal("end"), Id]),
  afterName: Name(FIELD_LIMITS.classLevelName).nullable(),
});
export type ClassAdd = z.infer<typeof ClassAdd>;

const CLASS_FIELDS: readonly ChangeField[] = [
  { key: "name", label: "Name", kind: "text" },
  { key: "shortName", label: "Short name", kind: "text", hint: "Starts each Section's label, such as IV in IV-A." },
  LEVEL_FIELD,
];

export const addClassChange: ChangeSpec<ClassAdd> = {
  tool: ADD_CLASS_TOOL,
  title: "Add a Class",
  schema: ClassAdd,
  lines: (c) => [
    `${c.name} (short name ${c.shortName})`,
    `Year of school: ${levelWords(c.level)}`,
    c.after === "start" ? "At the start of the list" : c.after === "end" ? "At the end of the list" : `After ${c.afterName}`,
    "Its Sections are added each session.",
  ],
  fields: CLASS_FIELDS,
};

export const ClassEdit = z
  .object({ classId: Id, before: z.object(ClassFields), name: ClassFields.name, shortName: ClassFields.shortName, level: z.preprocess(levelFromChoice, Level) })
  .refine((c) => c.name !== c.before.name || c.shortName !== c.before.shortName || c.level !== c.before.level, { message: "a change" });
export type ClassEdit = z.infer<typeof ClassEdit>;

export const editClassChange: ChangeSpec<ClassEdit> = {
  tool: EDIT_CLASS_TOOL,
  title: "Change a Class",
  schema: ClassEdit,
  lines: (c) => [
    `${c.name} (short name ${c.shortName}), year of school: ${levelWords(c.level)}`,
    `It was ${c.before.name} (short name ${c.before.shortName}), year of school: ${levelWords(c.before.level)}`,
    ...(c.shortName !== c.before.shortName ? [`Its Sections' labels change with the short name, such as ${c.shortName}-A.`] : []),
  ],
  fields: CLASS_FIELDS,
};

export const ClassMove = z
  .object({
    classId: Id,
    name: ClassFields.name,
    /** The school's Classes in order, before and after. */
    before: z.array(Id).min(2).max(40),
    order: z.array(Id).min(2).max(40),
    /** Where it goes: first, or after this Class. */
    afterName: ClassFields.name.nullable(),
  })
  .refine((m) => m.before.join() !== m.order.join() && [...m.before].sort().join() === [...m.order].sort().join(), { message: "the same Classes in a new order" });
export type ClassMove = z.infer<typeof ClassMove>;

export const moveClassChange: ChangeSpec<ClassMove> = {
  tool: MOVE_CLASS_TOOL,
  title: "Move a Class in the list",
  schema: ClassMove,
  lines: (m) => [`${m.name} moves ${m.afterName ? `to just after ${m.afterName}` : "to the start"}`, "The order is the one every list of Classes shows."],
  fields: [],
};

export const ClassRemoval = z.object({ classId: Id, name: ClassFields.name });
export type ClassRemoval = z.infer<typeof ClassRemoval>;

export const removeClassChange: ChangeSpec<ClassRemoval> = {
  tool: REMOVE_CLASS_TOOL,
  title: "Remove a Class",
  schema: ClassRemoval,
  lines: (c) => [c.name, REMOVAL_LINE],
  fields: [],
  deletes: (c) => ({ what: c.name }),
};

// ── Sections ───────────────────────────────────────────────────────────────

const Capacity = z.preprocess((v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v), z.number().int().min(1).max(500).nullable());
const SectionName = Name(FIELD_LIMITS.sectionName).nullable();

export const SectionAdd = z
  .object({
    sessionId: Id,
    session: Name(FIELD_LIMITS.sessionName),
    classId: Id,
    className: ClassFields.name,
    shortName: ClassFields.shortName,
    /** null: the Class's one Section, with no name ("Class IV"). */
    name: SectionName,
    capacity: Capacity,
    /** The Class's one Section with no name, which is named first: a named Section never stands beside an unnamed one. */
    unnamed: z.object({ id: Id, capacity: z.number().int().nullable() }).nullable(),
    nameForUnnamed: SectionName,
  })
  .refine((s) => (s.unnamed !== null) === (s.nameForUnnamed !== null), { message: "the unnamed Section is named first" })
  .refine((s) => s.unnamed === null || (s.name !== null && s.name.toUpperCase() !== s.nameForUnnamed?.toUpperCase()), { message: "two names" });
export type SectionAdd = z.infer<typeof SectionAdd>;

/** "8-A", or the Class's name for its one unnamed Section. */
export const labelFor = (s: { className: string; shortName: string }, name: string | null) => (name === null ? s.className : `${s.shortName}-${name}`);

export const addSectionChange: ChangeSpec<SectionAdd> = {
  tool: ADD_SECTION_TOOL,
  title: "Add a Section",
  schema: SectionAdd,
  lines: (s) => [
    `${labelFor(s, s.name)} in ${s.session}${s.capacity !== null ? `, for ${s.capacity} children` : ""}`,
    ...(s.unnamed ? [`${s.className}'s one Section is named ${labelFor(s, s.nameForUnnamed)} first, so the two can be told apart.`] : []),
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", optional: true, hint: "Such as A. Leave it empty only for a Class with one Section." },
    { key: "capacity", label: "Seats", kind: "number", optional: true, hint: "Leave it empty for none recorded." },
  ],
};

const SectionFields = { name: SectionName, capacity: Capacity };

export const SectionEdit = z
  .object({ sectionId: Id, session: Name(FIELD_LIMITS.sessionName), className: ClassFields.name, shortName: ClassFields.shortName, before: z.object({ name: SectionName, capacity: z.number().int().nullable() }), ...SectionFields })
  .refine((s) => s.name !== s.before.name || s.capacity !== s.before.capacity, { message: "a change" });
export type SectionEdit = z.infer<typeof SectionEdit>;

export const editSectionChange: ChangeSpec<SectionEdit> = {
  tool: EDIT_SECTION_TOOL,
  title: "Change a Section",
  schema: SectionEdit,
  lines: (s) => [
    `${labelFor(s, s.name)} in ${s.session}${s.capacity !== null ? `, for ${s.capacity} children` : ", no seats recorded"}`,
    `It was ${labelFor(s, s.before.name)}${s.before.capacity !== null ? `, for ${s.before.capacity} children` : ", no seats recorded"}`,
  ],
  fields: [
    { key: "name", label: "Name", kind: "text", optional: true, hint: "Leave it empty only for a Class with one Section." },
    { key: "capacity", label: "Seats", kind: "number", optional: true, hint: "Leave it empty for none recorded." },
  ],
};

export const SectionRemoval = z.object({ sectionId: Id, label: Name(60), session: Name(FIELD_LIMITS.sessionName) });
export type SectionRemoval = z.infer<typeof SectionRemoval>;

export const removeSectionChange: ChangeSpec<SectionRemoval> = {
  tool: REMOVE_SECTION_TOOL,
  title: "Remove a Section",
  schema: SectionRemoval,
  lines: (s) => [`${s.label} in ${s.session}`, "Only a Section with no children, teachers or records is removed; the school's records keep everything else.", REMOVAL_LINE],
  fields: [],
  deletes: (s) => ({ what: `${s.label} in ${s.session}` }),
};

// ── Titles and summaries ───────────────────────────────────────────────────

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

export const SETUP_TITLES = {
  addSession: (name: string) => `Add the session ${name}`,
  editSession: (name: string) => `Change the session ${name}`,
  currentSession: (name: string) => `Make ${name} the current session`,
  removeSession: (name: string) => `Remove the session ${name}`,
  addTerm: (name: string, session: string) => `Add ${name} to ${session}`,
  editTerm: (name: string, session: string) => `Change ${name} of ${session}`,
  removeTerm: (name: string, session: string) => `Remove ${name} of ${session}`,
  addClass: (name: string) => `Add ${name}`,
  editClass: (name: string) => `Change ${name}`,
  moveClass: (name: string) => `Move ${name} in the list of Classes`,
  removeClass: (name: string) => `Remove ${name}`,
  addSection: (label: string, session: string) => `Add ${label} to ${session}`,
  editSection: (label: string) => `Change ${label}`,
  removeSection: (label: string) => `Remove ${label}`,
} as const;

export const SETUP_SUMMARIES = {
  addSession: (s: SessionAdd) => cap(`Added the session ${s.name}, ${dates(s.startsOn, s.endsOn)}`),
  editSession: (s: SessionEdit) => cap(`Changed the session ${s.before.name} to ${s.name}, ${dates(s.startsOn, s.endsOn)}`),
  currentSession: (s: SessionCurrent) => cap(`Made ${s.name} the current session`),
  removeSession: (s: SessionRemoval) => cap(`Removed the session ${s.name}`),
  addTerm: (t: TermAdd) => cap(`Added ${t.name} to ${t.session}, ${dates(t.startsOn, t.endsOn)}`),
  editTerm: (t: TermEdit) => cap(`Changed ${t.before.name} of ${t.session} to ${t.name}, ${dates(t.startsOn, t.endsOn)}`),
  removeTerm: (t: TermRemoval) => cap(`Removed ${t.name} of ${t.session}`),
  addClass: (c: ClassAdd) => cap(`Added ${c.name}`),
  editClass: (c: ClassEdit) => cap(`Changed ${c.before.name}${c.name !== c.before.name ? ` to ${c.name}` : ""}`),
  moveClass: (m: ClassMove) => cap(`Moved ${m.name} ${m.afterName ? `to just after ${m.afterName}` : "to the start"}`),
  removeClass: (c: ClassRemoval) => cap(`Removed ${c.name}`),
  addSection: (s: SectionAdd) => cap(`Added ${labelFor(s, s.name)} to ${s.session}`),
  editSection: (s: SectionEdit) => cap(`Changed ${labelFor(s, s.before.name)}${s.name !== s.before.name ? ` to ${labelFor(s, s.name)}` : ""}`),
  removeSection: (s: SectionRemoval) => cap(`Removed ${s.label} from ${s.session}`),
} as const;

export const SETUP_CHANGES = [
  addSessionChange,
  editSessionChange,
  currentSessionChange,
  removeSessionChange,
  addTermChange,
  editTermChange,
  removeTermChange,
  addClassChange,
  editClassChange,
  moveClassChange,
  removeClassChange,
  addSectionChange,
  editSectionChange,
  removeSectionChange,
] as const;
