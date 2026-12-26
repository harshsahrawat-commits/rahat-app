/**
 * Who is in a house, a club or a team, and who its captains are, as changes
 * Rahat can propose (the Rahat bar; docs/school-architecture.md, "Houses,
 * clubs and teams"). Not only the admin's: whoever is in charge of a club or
 * a team chooses its children, and whoever is in charge of any of the three
 * names its captains, as on its own page. A house's children are the admin's
 * alone. Each is carried out by the page's own action once the person
 * presses Approve (./club-children-run.ts).
 *
 * Decision 2 of docs/rahat-bar.md: both can be undone, while nobody changed
 * them since. The card says what goes with the change: a child who joins a
 * house leaves the one they were in, a captain who leaves is captain no
 * longer, and a child who starts at the school later is in it from that day.
 * Taking a post away is asked once more, as the page asks it.
 *
 * The words are the page's own (app/[school]/clubs/copy.ts).
 *
 * Pure, so the card in the browser reads it with the rule the server checks
 * it with.
 */

import { z } from "zod";
import { groupCopy } from "@/app/[school]/clubs/copy";
import { dayInWords } from "@/lib/school/dates";
import { STUDENT_GROUP_CALLED_MAX, STUDENT_GROUP_KINDS, STUDENT_GROUP_NAME_MAX, STUDENT_GROUP_POSTS } from "@/lib/school/student-groups";
import { FIELD_LIMITS } from "@/lib/text-input";
import { andWords } from "./setup-teaching";
import type { ChangeSpec } from "./spec";

export const GROUP_CHILDREN_TOOL = "change_student_group_children";
export const GROUP_CAPTAIN_TOOL = "set_student_group_captain";

const COPY = groupCopy();
const POSTS = COPY.captains.inWords;

const Id = z.guid();
const Kind = z.enum(STUDENT_GROUP_KINDS);
const GroupName = z.string().trim().min(1).max(STUDENT_GROUP_NAME_MAX);
/** "Football team", when a club shares its name (studentGroupCalled()); missing when its name alone says which it is. */
const Called = z.string().trim().min(1).max(STUDENT_GROUP_CALLED_MAX).optional();
const calledOf = (c: { group: string; called?: string }) => c.called ?? c.group;
const Child = z.string().trim().min(1).max(FIELD_LIMITS.fullName);
/** "8-A"; null for a child in no Section today. */
const Label = z.string().trim().min(1).max(40).nullable();
const Post = z.enum(STUDENT_GROUP_POSTS).nullable();

const cap = (line: string) => (line.length <= 300 ? line : `${line.slice(0, 299)}…`);

/** Past this many the card counts the children by Section: forty names hide the one that is wrong no better than a count. */
const NAMED_ON_A_CARD = 8;
/** More than any Section holds, and few enough for the page's own save to look up in one read. */
export const MOST_CHILDREN = 100;

const inWords = (day: string) => dayInWords(day) ?? day;

type Named = { name: string; label: string | null };
const called = (c: Named) => (c.label ? `${c.name} (${c.label})` : c.name);

/** "Rohan Test (8-A) and Diya Test (8-B)", or "38 children of 8-A" past a handful. */
function whoOf(children: readonly Named[]): string {
  if (children.length <= NAMED_ON_A_CARD) return andWords(children.map(called));
  const sections = [...new Set(children.flatMap((c) => c.label ?? []))];
  return `${children.length} children${sections.length > 0 ? ` of ${andWords(sections)}` : ""}`;
}
const verb = (children: readonly unknown[], one: string, many: string) => (children.length === 1 ? one : many);

// ── The children ────────────────────────────────────────────────────────────

/**
 * The day a child is in it from, while that is still to come; missing for one
 * in it from today. `latest`: the person may not read the child's admission,
 * so it is the day their Section begins, which is never before it.
 */
const Starts = z.object({ on: z.iso.date(), latest: z.boolean() });
export type Starts = z.infer<typeof Starts>;

export const GroupChildrenChange = z
  .object({
    schoolId: Id,
    groupId: Id,
    kind: Kind,
    group: GroupName,
    called: Called,
    /** `from`: the house a child leaves by joining this one, and the post they hold there. */
    join: z.array(z.object({ id: Id, name: Child, label: Label, from: z.object({ id: Id, name: GroupName, post: Post }).nullable(), starts: Starts.optional() })),
    leave: z.array(z.object({ id: Id, name: Child, label: Label, post: Post })),
  })
  .refine((c) => c.join.length + c.leave.length >= 1 && c.join.length + c.leave.length <= MOST_CHILDREN, `from 1 to ${MOST_CHILDREN} children`)
  .refine((c) => new Set([...c.join, ...c.leave].map((x) => x.id)).size === c.join.length + c.leave.length, "each child joins or leaves, once")
  .refine((c) => c.kind === "house" || c.join.every((x) => x.from === null), "only joining a house is leaving another");
export type GroupChildrenChange = z.infer<typeof GroupChildrenChange>;

const startsInWords = (s: Starts | undefined) => (!s ? "" : s.latest ? ` from their first day at the school, ${inWords(s.on)} at the latest` : ` from ${inWords(s.on)}`);
/** Those who join, by the day they are in it from: today's first, then day by day. */
function byFirstDay(join: GroupChildrenChange["join"]) {
  const days = new Map<string, GroupChildrenChange["join"]>();
  for (const x of join) {
    const key = x.starts ? `${x.starts.on} ${x.starts.latest}` : "";
    days.set(key, [...(days.get(key) ?? []), x]);
  }
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, children]) => ({ children, from: startsInWords(children[0]!.starts) }));
}
/** What the families get: at once, or from the day their child is in it. */
function familiesGet(c: GroupChildrenChange): string {
  const later = c.join.some((x) => x.starts);
  return c.join.length === 1
    ? `The family sees it in Rahat, and gets the ${c.kind}'s notices${later ? ", from that day" : ""}.`
    : `Their families see it in Rahat, and get the ${c.kind}'s notices${later ? ", each from the day their child is in it" : ""}.`;
}

export const groupChildrenChange: ChangeSpec<GroupChildrenChange> = {
  tool: GROUP_CHILDREN_TOOL,
  title: "Change who is in a house, club or team",
  schema: GroupChildrenChange,
  lines: (c) => {
    // Out of the houses they were in, house by house, then out of this one.
    const houses = [...new Map(c.join.flatMap((x) => (x.from ? [[x.from.id, x.from.name] as const] : [])))];
    const leaving = [
      ...houses.map(([id, name]) => ({ group: name, children: c.join.filter((x) => x.from?.id === id).map((x) => ({ ...x, post: x.from!.post })) })),
      ...(c.leave.length > 0 ? [{ group: calledOf(c), children: c.leave }] : []),
    ];
    return [
      ...byFirstDay(c.join).map(({ children, from }) => `${whoOf(children)} ${verb(children, "joins", "join")} ${calledOf(c)}${from}`),
      ...(c.join.length > 0 ? [familiesGet(c)] : []),
      ...leaving.flatMap(({ group, children }) => [
        `${whoOf(children)} ${verb(children, "leaves", "leave")} ${group}`,
        ...children.flatMap((x) => (x.post ? [COPY.captains.removed(x.name, POSTS[x.post], group)] : [])),
      ]),
      ...(c.kind === "house" && c.leave.length > 0 ? ["No house until given another."] : []),
    ];
  },
  fields: [],
};

// ── A captain ───────────────────────────────────────────────────────────────

export const GroupCaptain = z
  .object({
    schoolId: Id,
    groupId: Id,
    kind: Kind,
    group: GroupName,
    called: Called,
    childId: Id,
    child: Child,
    label: Label,
    /** Null takes the post away. */
    post: Post,
    before: Post,
    /** The day the child joins, while it is still to come: the post begins that day. */
    joins: z.iso.date().nullable(),
    /** Who else holds that post: a school may have several captains. */
    also: z.array(Child).max(20),
  })
  .refine((c) => c.post !== c.before, "the child holds that post already");
export type GroupCaptain = z.infer<typeof GroupCaptain>;

const fromDay = (c: GroupCaptain) => (c.joins ? ` from ${inWords(c.joins)}` : "");

export const groupCaptainChange: ChangeSpec<GroupCaptain> = {
  tool: GROUP_CAPTAIN_TOOL,
  title: "Name a captain",
  schema: GroupCaptain,
  lines: (c) => {
    if (c.post === null) return [COPY.captains.removed(c.child, POSTS[c.before!], calledOf(c)), COPY.captains.removeNote(c.child, calledOf(c))];
    return [
      `${called({ name: c.child, label: c.label })} becomes ${POSTS[c.post]} of ${calledOf(c)}${fromDay(c)}`,
      ...(c.before ? [COPY.captains.instead(c.child, POSTS[c.before], POSTS[c.post], c.joins && inWords(c.joins))] : []),
      ...(c.also.length > 0 ? [`${andWords(c.also)} ${verb(c.also, "stays", "stay")} ${POSTS[c.post]} too.`] : []),
    ];
  },
  fields: [],
  deletes: (c) => (c.post === null ? { what: COPY.captains.removeWhat(c.child, POSTS[c.before!], calledOf(c)), note: COPY.captains.removeNote(c.child, calledOf(c)), verb: "remove" } : null),
};

// ── The words on the cards and in the record of what was done ───────────────

export const CLUB_CHILDREN_TITLES = {
  children: (c: Pick<GroupChildrenChange, "group" | "called">) => COPY.choose.title(calledOf(c)),
  captain: (c: Pick<GroupCaptain, "child" | "group" | "called" | "post" | "before">) =>
    c.post ? `Make ${c.child} ${POSTS[c.post]} of ${calledOf(c)}` : `Remove ${COPY.captains.removeWhat(c.child, POSTS[c.before!], calledOf(c))}`,
} as const;

export const CLUB_CHILDREN_SUMMARIES = {
  children: ({ join, leave, ...c }: GroupChildrenChange) => {
    if (join.length === 0) return cap(`Took ${whoOf(leave)} out of ${calledOf(c)}`);
    const put = byFirstDay(join).map(({ children, from }, i) => `${whoOf(children)}${i === 0 ? ` in ${calledOf(c)}` : ""}${from}`);
    return cap(`Put ${put.join(", ")}${leave.length > 0 ? `, and took ${whoOf(leave)} out of it` : ""}`);
  },
  captain: (c: GroupCaptain) => {
    const who = called({ name: c.child, label: c.label });
    return cap(c.post ? `Made ${who} ${POSTS[c.post]} of ${calledOf(c)}${fromDay(c)}` : `Took the post of ${POSTS[c.before!]} of ${calledOf(c)} from ${who}`);
  },
} as const;

export const CLUB_CHILDREN_CHANGES = [groupChildrenChange, groupCaptainChange] as const;
