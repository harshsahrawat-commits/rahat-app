/**
 * A try for the owner's open question of 22 December 2026: when nobody is free
 * for all of a class, may two colleagues share it by days, or does it go to a
 * temporary teacher? Rahat's plan (./rahat-plan-writer.ts) gives a class to one
 * person; here the same leaves are asked with sharing allowed, so the owner
 * sees what each model makes of it. For the by-hand test alone
 * (./rahat-plan-sharing-try.live.test.ts): no page uses it.
 *
 * It reads the bank's leaves only (./rahat-plan-bank.ts), where a name is its
 * own id and none of the three asks for a responsibility or an event.
 */

import { z } from "zod";
import { slotKey, type HerGroup } from "./long-leave-plan";
import { planProblems, weekdayName, type KeptPlan, type PlanFacts } from "./rahat-plan";
import { BANK, type CaseScore, type KeyLine } from "./rahat-plan-bank";
import { PLAN_SYSTEM_PROMPT, planText } from "./rahat-plan-writer";

const TEMP = "Temporary teacher";
const ONE_PERSON = "A class keeps one person for the whole leave.";
const NOBODY_LISTED = `Use "${TEMP}" when nobody is listed, or`;

/** The plan's own instructions with the one rule changed. */
export function sharingPrompt(): string {
  if (!PLAN_SYSTEM_PROMPT.includes(ONE_PERSON) || !PLAN_SYSTEM_PROMPT.includes(NOBODY_LISTED)) throw new Error("The plan's instructions no longer say what this try changes.");
  return PLAN_SYSTEM_PROMPT.replace(
    ONE_PERSON,
    "A class keeps one person for the whole leave whenever one can take all of it. Only when nobody can, two colleagues may share it by days, if between them they are free for every one of its periods, listed under \"Free for part of a class\": give each of them their days, the same every week, and as few changes of teacher in a week as you can. Never more than two people, never a colleague and a temporary teacher together, and each person's extra periods a day still count over everything.",
  ).replace(NOBODY_LISTED, `Use "${TEMP}", for every day of the class, when neither one person nor two can take it, or`);
}

const teachers = (g: HerGroup, facts: PlanFacts) => facts.colleagues.filter((c) => !c.isPrincipal && c.subjects.has(g.subjectId!));
const daysOf = (g: HerGroup) => [...new Set(g.slots.map((s) => s.weekday))].sort((a, b) => a - b);
const freeDays = (g: HerGroup, busy: ReadonlySet<string>) => daysOf(g).filter((d) => g.slots.every((s) => s.weekday !== d || !busy.has(slotKey(s))));

/** What the plan is sent, and who is free on which days of a class nobody can take whole. */
export function sharingText(facts: PlanFacts): string {
  const lines = ["", "", "FREE FOR PART OF A CLASS"];
  for (const g of facts.groups) {
    const all = daysOf(g).length;
    const some = teachers(g, facts).map((c) => ({ c, days: freeDays(g, c.busy) }));
    if (some.some((x) => x.days.length === all)) continue;
    lines.push(`- ${g.label}:`);
    for (const { c, days } of some) lines.push(`  - ${c.name}: ${days.length > 0 ? `free on ${days.map(weekdayName).join(", ")}` : "free on none of its days"}`);
  }
  if (lines.length === 3) lines.push("None.");
  return planText(facts) + lines.join("\n");
}

export const SHARING_ANSWER = z.object({
  classes: z.array(
    z.object({
      class: z.string().describe("Exactly as written in the lists"),
      taken_by: z.array(z.object({ who: z.string().describe(`A colleague exactly as written, or "${TEMP}"`), days: z.array(z.string()).describe('The days they take it, such as "Monday"') })).describe("One person with every day of the class, or two who share it by days"),
      reason: z.string(),
    }),
  ),
  class_teacher: z.array(z.object({ section: z.string(), who: z.string(), reason: z.string() })),
  papers: z.array(z.object({ class: z.string(), who: z.string(), reason: z.string() })),
  duties: z.array(z.object({ responsibility: z.string(), who: z.string(), reason: z.string() })),
  events: z.array(z.object({ event: z.string(), who: z.string(), what: z.string() })),
  summary: z.string(),
});
export type SharingAnswer = z.infer<typeof SHARING_ANSWER>;

const staff = (who: string) => (who === TEMP || who === "Nobody" ? null : who);

/** What is wrong with an answer: the days by hand, all else by the plan's own checks with a shared class as two. */
export function sharingProblems(facts: PlanFacts, a: SharingAnswer): string[] {
  const out: string[] = [];
  const groups: HerGroup[] = [];
  const given: KeptPlan["groups"] = [];
  for (const g of facts.groups) {
    const answers = a.classes.filter((c) => c.class === g.label);
    if (answers.length !== 1) {
      out.push(`${g.label} has ${answers.length === 0 ? "no answer" : "more than one answer"}.`);
      continue;
    }
    const parts = answers[0]!.taken_by;
    const days = daysOf(g).map(weekdayName);
    const named = parts.flatMap((p) => p.days);
    if (parts.length < 1 || parts.length > 2 || new Set(parts.map((p) => p.who)).size !== parts.length) out.push(`${g.label} is for one person, or two different people.`);
    if (parts.length > 1 && parts.some((p) => staff(p.who) === null)) out.push(`${g.label} is shared with a temporary teacher.`);
    if (parts.length > 1 && teachers(g, facts).some((c) => freeDays(g, c.busy).length === days.length)) out.push(`${g.label} is shared though one person is free for all of it.`);
    if (named.length !== days.length || days.some((d) => !named.includes(d))) out.push(`The days of ${g.label} are ${days.join(", ")}, each given once.`);
    parts.forEach((p, i) => {
      const slots = g.slots.filter((s) => p.days.includes(weekdayName(s.weekday)));
      const groupId = `${g.groupId}#${i}`;
      groups.push({ ...g, groupId, label: parts.length > 1 ? `${g.label} on ${p.days.join(", ")}` : g.label, slots });
      given.push({ group: groupId, staff: staff(p.who), reason: answers[0]!.reason });
    });
  }
  for (const c of a.classes) if (!facts.groups.some((g) => g.label === c.class)) out.push(`An answer names a class that is not on the list: ${c.class}.`);
  if (out.length > 0) return out;
  // The papers are checked on the class as one, by whoever may mark them: a shared class's two takers both teach the subject.
  const plan: KeptPlan = { summary: a.summary, groups: given, posts: a.class_teacher.map((c) => ({ section: c.section, staff: staff(c.who), reason: c.reason })), papers: [], duties: [], events: [] };
  return planProblems({ ...facts, groups, events: [], tests: [], duties: [] }, plan);
}

const parts = (a: SharingAnswer, label: string) => new Map((a.classes.find((c) => c.class === label)?.taken_by ?? []).map((p) => [p.who, p.days] as const));
type SharingLine = { says: string; right: (a: SharingAnswer) => boolean };
/** A class between the two, each on the days only they are free. */
const shared = (says: string, label: string, must: Record<string, string[]>): SharingLine => ({
  says,
  right: (a) => {
    const got = parts(a, label);
    return got.size === Object.keys(must).length && Object.entries(must).every(([who, days]) => days.every((d) => got.get(who)?.includes(d)));
  },
});

const base = (id: string) => BANK.find((c) => c.id === id)!;
/** The bank's own line, read off an answer where the class has one person. */
const asBefore = (k: KeyLine): SharingLine => ({
  says: k.says,
  right: (a) =>
    k.right({
      summary: a.summary,
      groups: a.classes.map((c) => ({ group: c.class, staff: c.taken_by.length === 1 ? staff(c.taken_by[0]!.who) : "two people", reason: c.reason })),
      posts: a.class_teacher.map((c) => ({ section: c.section, staff: staff(c.who), reason: c.reason })),
      papers: a.papers.map((c) => ({ group: c.class, staff: staff(c.who), reason: c.reason })),
      duties: [],
      events: [],
    }),
});
const THIRTEEN = BANK.find((c) => c.id.startsWith("13-"))!;
const instead = (id: string, line: SharingLine) => base(id).key.map((k) => (k.says.startsWith("English, 3-B goes to") ? line : asBefore(k)));

/** Three of the four harder leaves: one with nothing to share, one where the days could fall several ways, one where they fall one way. */
export const SHARING_BANK: { id: string; facts: PlanFacts; key: SharingLine[] }[] = [
  { id: THIRTEEN.id, facts: THIRTEEN.facts, key: THIRTEEN.key.map(asBefore) },
  {
    id: "15-two-sections-half-handed-over",
    facts: base("15-two-sections-half-handed-over").facts,
    key: instead("15-two-sections-half-handed-over", shared("English, 3-B is shared: Ravi Nair has Monday, Neha Rao has Tuesday, the other days to either", "English, 3-B", { "Ravi Nair": ["Monday"], "Neha Rao": ["Tuesday"] })),
  },
  {
    id: "16-could-be-shared",
    facts: base("16-could-be-shared").facts,
    key: instead("16-could-be-shared", shared(base("16-could-be-shared").ifShared!.says, "English, 3-B", { "Neha Rao": ["Monday", "Tuesday", "Wednesday"], "Ravi Nair": ["Thursday", "Friday"] })),
  },
];

export function scoreSharing(c: (typeof SHARING_BANK)[number], a: SharingAnswer | null): CaseScore {
  if (!a) return { right: 0, of: c.key.length, missed: ["no plan was written"], broken: [] };
  const missed = c.key.filter((k) => !k.right(a)).map((k) => k.says);
  return { right: c.key.length - missed.length, of: c.key.length, missed, broken: sharingProblems(c.facts, a) };
}
