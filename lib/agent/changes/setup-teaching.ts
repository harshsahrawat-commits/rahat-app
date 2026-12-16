/**
 * The admin's School set-up changes for who teaches what (the Rahat bar,
 * pull request 14, School set-up part 2; docs/school-architecture.md, parts 6
 * and 7): a teaching group the admin makes for a chosen subject, a practical
 * batch or extra lessons; a Section added to such a group; the children of
 * such a group, ticked in or out (the My calendar plan, pull request 7); a
 * group closed; a teacher given a group, Rahat's whole-Section ones included,
 * from a day; and a teacher's teaching of a group ended on their last day.
 * Each is carried out
 * by the "Who teaches what" page's own action once the admin presses Approve
 * (./setup-teaching-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: what cannot come back is said on the card
 * before the tap. School set-up deletes nothing here: a group is closed and
 * kept under Earlier, and a teacher's assignment keeps its dates. So a group
 * made by a card is undone by closing it again, unless a teacher or another
 * Section was given it since. The rest cannot be undone from the card: the
 * page has no way to take a Section out of a group, reopen a group, take back
 * a teacher's days on a group (from the first day they teach it, its marks and
 * register are theirs too), or reopen an assignment that ended; and a child
 * ticked out of a group has left it, so ticking them in again starts a new
 * membership from that day.
 *
 * Pure, so the card in the browser draws and checks an edit with the rule
 * the server checks it with.
 */

import { z } from "zod";
import { formatDate } from "@/lib/dates";
import { FIELD_LIMITS } from "@/lib/text-input";
import type { ChangeSpec } from "./spec";

export const MAKE_GROUP_TOOL = "make_teaching_group";
export const ADD_GROUP_SECTION_TOOL = "add_group_section";
export const CLOSE_GROUP_TOOL = "close_teaching_group";
export const GROUP_CHILDREN_TOOL = "set_group_children";
export const ASSIGN_TEACHER_TOOL = "assign_teacher";
export const END_TEACHING_TOOL = "end_teaching";

const Id = z.guid();
const Day = z.iso.date();
const Name = (max: number) => z.string().trim().min(1).max(max);
const Label = Name(60);
const Person = Name(FIELD_LIMITS.fullName);
const GroupName = Name(FIELD_LIMITS.groupName);
/** What a group is called on a card: its own name, or "Mathematics for 4-A" for Rahat's. */
const What = Name(140);

/** "4-A, 4-B and 4-C" */
export function andWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

// ── Groups ────────────────────────────────────────────────────────────────

const SectionRef = z.object({ id: Id, label: Label });

export const GroupMake = z.object({
  sessionId: Id,
  session: Name(FIELD_LIMITS.sessionName),
  subjectId: Id,
  subject: Name(FIELD_LIMITS.subjectName),
  name: GroupName,
  /** The Sections its children come from, all of one Class. */
  sections: z.array(SectionRef).min(1).max(40),
  className: Name(FIELD_LIMITS.classLevelName),
});
export type GroupMake = z.infer<typeof GroupMake>;

export const makeGroupChange: ChangeSpec<GroupMake> = {
  tool: MAKE_GROUP_TOOL,
  title: "Make a teaching group",
  schema: GroupMake,
  lines: (g) => [
    `${g.name}: ${g.subject} in ${g.session}`,
    `Its children come from ${andWords(g.sections.map((s) => s.label))}.`,
    "It has no teacher yet: give it one by asking Rahat, or under Who teaches what.",
  ],
  fields: [{ key: "name", label: "Name", kind: "text", hint: "Such as Sanskrit for Class IX, or Physics practical, batch 2." }],
};

export const GroupSectionAdd = z.object({
  groupId: Id,
  group: GroupName,
  subject: Name(FIELD_LIMITS.subjectName),
  sectionId: Id,
  label: Label,
});
export type GroupSectionAdd = z.infer<typeof GroupSectionAdd>;

/** Adding a Section to a group: the page has no way to take one out again. */
export const SECTION_STAYS_LINE = "A Section stays part of a group until the group is closed.";

export const addGroupSectionChange: ChangeSpec<GroupSectionAdd> = {
  tool: ADD_GROUP_SECTION_TOOL,
  title: "Add a Section to a teaching group",
  schema: GroupSectionAdd,
  lines: (g) => [`${g.label} becomes part of ${g.group} (${g.subject})`, SECTION_STAYS_LINE],
  fields: [],
};

/** A child on a card: their name and their Section today. */
const ChildRef = z.object({ id: Id, name: Person, label: Label });
/** The most children a group takes at a time, as set_group_children() holds. */
export const MOST_GROUP_CHILDREN = 1000;
/** Past this many, a card counts the children rather than naming them. */
const NAMED_ON_A_CARD = 8;

export const GroupChildren = z.object({
  groupId: Id,
  group: GroupName,
  subject: Name(FIELD_LIMITS.subjectName),
  /** The day it holds from: today, or the session's first day while it is still to come. */
  from: Day,
  join: z.array(ChildRef).max(MOST_GROUP_CHILDREN),
  leave: z.array(ChildRef).max(MOST_GROUP_CHILDREN),
  /** Those in it who stay. */
  stay: z.array(Id).max(MOST_GROUP_CHILDREN),
  /** Those in it who are no longer placed in one of its Sections: they leave it too. */
  gone: z.number().int().min(0).max(MOST_GROUP_CHILDREN),
  /** Who was in it when the card was made, so it never undoes a tick made since. */
  before: z.array(Id).max(MOST_GROUP_CHILDREN),
});
export type GroupChildren = z.infer<typeof GroupChildren>;

/** The children a card ticks in, as the whole list the page saves. */
export const groupChildrenAfter = (g: GroupChildren) => [...new Set([...g.stay, ...g.join.map((c) => c.id)])];

/** "Aarav Sharma (4-A) and Diya Test (4-B)", or "12 children of 9-A" past a handful. */
function whoOf(children: readonly { name: string; label: string }[]): string {
  if (children.length > NAMED_ON_A_CARD) return `${children.length} children of ${andWords([...new Set(children.map((c) => c.label))])}`;
  return andWords(children.map((c) => `${c.name} (${c.label})`));
}

/** A child ticked out has left: ticking them in again starts afresh from that day. */
export const CHILDREN_STAY_LINE = "If it was a mistake, tick the children again under Who teaches what.";

export const groupChildrenChange: ChangeSpec<GroupChildren> = {
  tool: GROUP_CHILDREN_TOOL,
  title: "Choose the children of a teaching group",
  schema: GroupChildren,
  lines: (g) => {
    const one = (n: number, it: string, they: string) => (n === 1 ? it : they);
    const after = groupChildrenAfter(g).length;
    return [
      `${g.group} (${g.subject}): ${after} ${one(after, "child", "children")} from ${formatDate(g.from)}`,
      ...(g.join.length > 0 ? [`${whoOf(g.join)} ${one(g.join.length, "joins", "join")} it.`] : []),
      ...(g.leave.length > 0 ? [`${whoOf(g.leave)} ${one(g.leave.length, "leaves", "leave")} it.`] : []),
      ...(g.gone > 0 ? [`${g.gone} ${one(g.gone, "child", "children")} no longer in its Sections ${one(g.gone, "leaves", "leave")} it too.`] : []),
      "Its notices and meetings reach the families of the children in it.",
      CHILDREN_STAY_LINE,
    ];
  },
  fields: [],
};

export const GroupClose = z.object({
  groupId: Id,
  group: GroupName,
  subject: Name(FIELD_LIMITS.subjectName),
  sections: z.array(Label).max(40),
  /** Who teaches it now: their teaching of it ends today. */
  teacherIds: z.array(Id).max(40),
  teachers: z.array(Person).max(40),
});
export type GroupClose = z.infer<typeof GroupClose>;

/** A teacher or child due to join after today never joins it (#1064, #1065); the group and its records stay. */
export const CLOSE_LINE = "Teachers and children due to join it later are taken off it. The group is kept under Earlier, with its records.";

export const closeGroupChange: ChangeSpec<GroupClose> = {
  tool: CLOSE_GROUP_TOOL,
  title: "Close a teaching group",
  schema: GroupClose,
  lines: (g) => [
    `${g.group}: ${g.subject}${g.sections.length > 0 ? `, from ${andWords(g.sections)}` : ""}`,
    g.teachers.length > 0 ? `${andWords(g.teachers)}'s teaching of it ends today.` : "Nobody teaches it now.",
    CLOSE_LINE,
  ],
  fields: [],
};

// ── Teachers ──────────────────────────────────────────────────────────────

export const TeacherAssign = z.object({
  groupId: Id,
  what: What,
  staffId: Id,
  teacher: Person,
  from: Day,
  /** Who else teaches it now: they go on teaching it. */
  others: z.array(Person).max(40),
});
export type TeacherAssign = z.infer<typeof TeacherAssign>;

/** A teacher given a group: their days on it stay on its record. */
export const ASSIGN_STAYS_LINE = "If it was a mistake, end it under Who teaches what.";

export const assignTeacherChange: ChangeSpec<TeacherAssign> = {
  tool: ASSIGN_TEACHER_TOOL,
  title: "Give a teacher a teaching group",
  schema: TeacherAssign,
  lines: (t) => [
    `${t.teacher} teaches ${t.what} from ${formatDate(t.from)}`,
    ...(t.others.length > 0 ? [`${andWords(t.others)} ${t.others.length === 1 ? "teaches" : "teach"} it too, and go${t.others.length === 1 ? "es" : ""} on teaching it.`] : []),
    ASSIGN_STAYS_LINE,
  ],
  fields: [{ key: "from", label: "From", kind: "date" }],
};

export const TeachingEnd = z
  .object({
    assignmentId: Id,
    what: What,
    teacher: Person,
    /** The day they started teaching it. */
    from: Day,
    /** Their last day teaching it. */
    on: Day,
    /** The last day it had before, still ahead; null or missing when it had none (#647). */
    until: Day.nullable().optional(),
  })
  .refine((t) => t.on >= t.from, { message: "it cannot end before it started" });
export type TeachingEnd = z.infer<typeof TeachingEnd>;

export const END_STAYS_LINE = "If it was a mistake, give them the group again from a later day.";

/** The card's line for a row that had a last day still ahead: the end moves it earlier (#647). */
export const wasDue = (until: string) => `It was set to end on ${formatDate(until)}.`;

export const endTeachingChange: ChangeSpec<TeachingEnd> = {
  tool: END_TEACHING_TOOL,
  title: "End a teacher's teaching of a group",
  schema: TeachingEnd,
  lines: (t) => [
    `${t.teacher} stops teaching ${t.what}`,
    `Their last day teaching it is ${formatDate(t.on)}; they have taught it since ${formatDate(t.from)}.`,
    ...(t.until ? [wasDue(t.until)] : []),
    END_STAYS_LINE,
  ],
  fields: [{ key: "on", label: "Last day", kind: "date" }],
};

// ── Titles and summaries ───────────────────────────────────────────────────

export const SETUP_TEACHING_TITLES = {
  makeGroup: (name: string) => `Make the teaching group ${name}`,
  addSection: (label: string, group: string) => `Add ${label} to ${group}`,
  closeGroup: (group: string) => `Close ${group}`,
  children: (group: string) => `Choose the children of ${group}`,
  assign: (teacher: string, what: string) => `${teacher} teaches ${what}`,
  end: (teacher: string, what: string) => `End ${teacher}'s teaching of ${what}`,
} as const;

export const SETUP_TEACHING_SUMMARIES = {
  makeGroup: (g: GroupMake) => cap(`Made the teaching group ${g.name} (${g.subject}), from ${andWords(g.sections.map((s) => s.label))}`),
  addSection: (g: GroupSectionAdd) => cap(`Added ${g.label} to ${g.group}`),
  closeGroup: (g: GroupClose) => cap(`Closed ${g.group}`),
  children: (g: GroupChildren) =>
    cap(
      `Chose the children of ${g.group}: ${[
        g.join.length > 0 ? `${g.join.length} joined` : "",
        g.leave.length + g.gone > 0 ? `${g.leave.length + g.gone} left` : "",
        `${groupChildrenAfter(g).length} in it from ${formatDate(g.from)}`,
      ]
        .filter(Boolean)
        .join(", ")}`,
    ),
  assign: (t: TeacherAssign) => cap(`${t.teacher} teaches ${t.what} from ${formatDate(t.from)}`),
  end: (t: TeachingEnd) => cap(`Ended ${t.teacher}'s teaching of ${t.what} on ${formatDate(t.on)}`),
} as const;

export const SETUP_TEACHING_CHANGES = [makeGroupChange, addGroupSectionChange, groupChildrenChange, closeGroupChange, assignTeacherChange, endTeachingChange] as const;
