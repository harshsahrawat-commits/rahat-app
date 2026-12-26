/**
 * Rahat's own plan for a long leave (docs/leave.md, "The plan for a long
 * leave"; the owner's answer F-279 of 5 December 2026: rules alone cannot
 * weigh her classes, her other responsibilities and the exams, tests and
 * events coming up, so a model writes the plan). Mrs Sharma teaches English
 * and is away from 4 January to 31 March: who takes each of her classes, or
 * that nobody is free for it; who stands in as Class teacher
 * of 3-A; who sets and marks 3-B's paper in the exam week of 15 February;
 * who could hold her Leave approver duty; and what each event needs.
 *
 * This file is everything but the call itself (./rahat-plan-writer.ts): the
 * facts the plan is made from, the checks its answer must pass, and what has
 * changed since it was written. The model chooses only among people the code
 * found free, and the code checks the whole answer again, so no plan gives a
 * class to someone who is teaching then or more extra periods a day than the
 * school allows. Who sets a paper, who holds a duty and what an event needs
 * are suggestions in words: nothing here gives anybody access to anything.
 *
 * A class goes only to someone who teaches its subject: with no English
 * teacher free for 3-B, the plan says nobody is free for its English and the
 * school decides: Rahat suggests no temporary teacher and shares no class
 * between two people (the owner, 22 December 2026; check 5). The school's rules, which the page falls back on,
 * also take someone who teaches the Section another subject.
 *
 * The facts hold no kind of leave, no note and no child: nothing that reads
 * them is asked for any.
 *
 * For the server (it uses node:crypto); otherwise pure.
 */

import { createHash } from "node:crypto";
import { z } from "zod";
import {
  groupCandidates,
  knows,
  periodsPerDay,
  slotKey,
  standInCandidates,
  type HerGroup,
  type HerSection,
  type LongLeavePlan,
  type PlanColleague,
  type PlanRules,
  type PlanSlot,
} from "./long-leave-plan";

/** One of her responsibilities besides teaching and Class teacher: "Leave approver (Class 3)", "Head of Finance". */
export type HerDuty = { id: string; label: string };

/** An exam week, parents' meeting or event on the school's calendar during her leave, for one of her Classes or the whole school. */
export type PlanEvent = {
  id: string;
  kind: "exam" | "ptm" | "event";
  name: string;
  startsOn: string;
  endsOn: string;
  marksDueOn: string | null;
  /** Her teaching groups and Sections it is for, in words; empty for the whole school. */
  forLabels: readonly string[];
  /** Her groups with a paper then: an exam week's only. */
  groupIds: readonly string[];
};

/** A test of one of her groups held, or with marks due, during her leave. */
export type PlanTest = { groupId: string; name: string; heldOn: string | null; marksDueOn: string | null };

/** A group of hers Apply has handed over already, to whom, and its periods; PlanColleague.handed is what counts them in their extra periods a day. */
export type HandedGroup = { groupId: string; label: string; subjectId: string; staffId: string; name: string; slots: readonly PlanSlot[] };

export type PlanFacts = {
  leave: { name: string; startsOn: string; endsOn: string; from: string; sessionEndsOn: string; leavesOn: string | null };
  rules: PlanRules;
  /** Her groups and Sections still to plan. */
  groups: readonly HerGroup[];
  sections: readonly HerSection[];
  handed: readonly HandedGroup[];
  /** The colleagues at work all through her leave. */
  colleagues: readonly PlanColleague[];
  /** What each colleague is responsible for already, in words, by staff id. */
  colleagueDuties: ReadonlyMap<string, readonly string[]>;
  duties: readonly HerDuty[];
  events: readonly PlanEvent[];
  tests: readonly PlanTest[];
  /** A period's name by its id: "Period 2". */
  periodNames: ReadonlyMap<string, string>;
};

/** Rahat's plan as it is kept (long_leave_plans.plan): ids and its own words, never a name looked up. */
export type KeptPlan = z.infer<typeof KEPT>;

const LINE = z.string().max(400);
/** Null is nobody. A class or paper nobody is free for is the school's to decide. */
const WHO = z.string().nullable();
const KEPT = z.object({
  summary: z.string().max(1200),
  groups: z.array(z.object({ group: z.string(), staff: WHO, reason: LINE })),
  posts: z.array(z.object({ section: z.string(), staff: WHO, reason: LINE })),
  papers: z.array(z.object({ group: z.string(), staff: WHO, reason: LINE })),
  duties: z.array(z.object({ duty: z.string(), staff: WHO, reason: LINE })),
  events: z.array(z.object({ event: z.string(), staff: WHO, what: LINE })),
});

/** A plan read back from the database; null when it is not one this version of Rahat wrote. */
export function keptPlan(value: unknown): KeptPlan | null {
  const read = KEPT.safeParse(value);
  return read.success ? read.data : null;
}

/** Her groups with a paper to set or mark during the leave: an exam week for them, or a test of theirs. Those handed over already too. */
export function groupsWithPapers(facts: Pick<PlanFacts, "groups" | "handed" | "events" | "tests">): { groupId: string; label: string; subjectId: string; handedTo: string | null }[] {
  const with_ = new Set([...facts.events.flatMap((e) => e.groupIds), ...facts.tests.map((t) => t.groupId)]);
  return [
    ...facts.groups.map((g) => ({ groupId: g.groupId, label: g.label, subjectId: g.subjectId, handedTo: null })),
    ...facts.handed.map((g) => ({ groupId: g.groupId, label: g.label, subjectId: g.subjectId, handedTo: g.staffId })),
  ].filter((g) => with_.has(g.groupId));
}

/** Who Rahat's plan may give one of her classes: free in all its periods, and teaching its subject. The principal comes last (planProblems()). */
export const classCandidates = (g: HerGroup, facts: Pick<PlanFacts, "colleagues" | "rules">) =>
  groupCandidates(g, facts.colleagues, facts.rules, { subjectOnly: true });

/** Who may be suggested to set and mark a group's papers: whoever teaches its subject. Whoever is given the class may too (planProblems()). */
export function paperCandidates(subjectId: string, colleagues: readonly PlanColleague[]): PlanColleague[] {
  return colleagues.filter((c) => c.subjects.has(subjectId));
}

const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const weekdayName = (n: number) => WEEKDAYS[n] ?? `Day ${n}`;

/** Words that guess at why she is away. Rahat is never told, so a plan that says one is refused (guessesWhy()). */
const GUESSES_WHY = /\b(matern\w*|patern\w*|pregnan\w*|bab(?:y|ies)|child ?birth|deliver(?:y|ing) (?:of )?(?:her|a|the) (?:baby|child)|sick(?:ness)?|ill(?:ness)?|medical|surgery|hospital(?:s|i[sz]ed|i[sz]ation)?|unwell|bereave\w*|sabbatical|childcare)\b/i;
/** Words that make no name of the one beside them: "sick leave" and "the medical" are said of anyone. */
const NO_NAME = /^(?:leaves?|reasons?|grounds|the|an?|and|or|of|on|for|to|in|at|with|from|by|her|his|their|is|was)$/i;

/**
 * The ways a name may be written: two or more of its words side by side
 * ("medical check-up" of "Medical check-up day"), in any case; and, exactly as
 * the school writes it, the whole of it or one word of a person's name
 * ("Baby"). Longest first. Only names holding a word of GUESSES_WHY matter.
 */
function waysToWrite(name: string, person: boolean): RegExp[] {
  const exactly = (words: string[], flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")}(?![\\p{L}\\p{N}])`, flags);
  return name.split(/[,()]/).flatMap((part) => {
    const words = part.trim().split(/\s+/).filter(Boolean);
    const out: RegExp[] = [];
    for (let size = words.length; size > 0; size--) {
      for (let i = 0; i + size <= words.length; i++) {
        const run = words.slice(i, i + size);
        if (!GUESSES_WHY.test(run.join(" "))) continue;
        if (run.filter((w) => !GUESSES_WHY.test(w) && !NO_NAME.test(w)).length > 0) out.push(exactly(run, "giu"));
        else if (size === words.length || (person && size === 1)) out.push(exactly(run, "gu"));
      }
    }
    return out;
  });
}

/**
 * Whether words say or guess why she is away. The school's own names are
 * taken out first (a colleague called Baby Thomas, "Medical check-up day"),
 * so a name lends its words to nothing said beside it: with that day on the
 * calendar, "away for medical treatment" is still refused.
 */
function guessesWhy(words: readonly string[], facts: PlanFacts): boolean {
  const people = [facts.leave.name, ...facts.colleagues.map((c) => c.name), ...facts.handed.map((g) => g.name)];
  const things = [
    ...facts.groups.map((g) => g.label),
    ...facts.handed.map((g) => g.label),
    ...facts.sections.map((s) => s.label),
    ...facts.events.map((e) => e.name),
    ...facts.tests.map((t) => t.name),
    ...facts.duties.map((d) => d.label),
    ...[...facts.colleagueDuties.values()].flat(),
  ];
  const names = [...people.flatMap((n) => waysToWrite(n, true)), ...things.flatMap((n) => waysToWrite(n, false))];
  return words.some((w) => GUESSES_WHY.test(names.reduce((left, name) => left.replace(name, "·"), w)));
}

/** What makes a word of GUESSES_WHY one about her, whatever is on the calendar: "medical leave", "away for medical treatment". */
const SAID_OF_HER = new RegExp(
  `${GUESSES_WHY.source}\\s+(?:leaves?|reasons?|grounds?|treatment|absence|condition|problems?|emergency|procedure)\\b|\\b(?:away|leave|absen(?:t|ce)|off)\\s+(?:for|due|because|on|with|as)\\b[^.;]{0,40}?${GUESSES_WHY.source}`,
  "i",
);

/**
 * What is said of one event, paper or responsibility, without the words its
 * own name holds: "collects the medical forms" describes "Medical check-up
 * day". Left whole when it speaks of her being away ("medical leave").
 */
function withoutOwnWords(said: string, ownNames: readonly string[]): string {
  if (SAID_OF_HER.test(said)) return said;
  const own = new Set(ownNames.flatMap((n) => n.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []));
  return said.replace(/[\p{L}\p{N}]+/gu, (w) => (own.has(w.toLowerCase()) && GUESSES_WHY.test(w) ? "·" : w));
}

/** Ways to fill a class nobody is free for: someone from outside, or one class between two people. Those are the school's to think of (the owner, 22 December 2026). */
const WAY_OUT = /\b(?:temporary|temp|guest|outside|external|contract|ad[- ]hoc) (?:(?!class )\w+ )?(?:teachers?|staff|faculty)\b|\b(?:hire[sd]?|hiring|recruit\w*)\b/i;

/** Between the verb and the class, or the class and its news, words like these begin another thing: "shares the results with the class". */
const JOINS = "(?:with|for|of|about|in|to|into|from|by|and|or|but|so|as|while|when|between|among|amongst|across|at|on|after|before|during|is|are|was|were|can|could|may|might|should|will|would|must|how|what)";
const OWN_WORDS = (upTo: number) => `(?:(?!${JOINS} )[\\p{L}\\p{N}·'’-]+ ){0,${upTo}}`;

/** What shows that something else is meant: the class's results or its teacher, telling parents, groups for a fair. */
const NOT_THE_CLASS = [
  `(?:['’]s?)? ${OWN_WORDS(2)}(?:teacher|results?|marks?|scores?|grades?|news|progress|updates?|notes?|work|homework|photos?|pictures?|projects?|lists?|timetable|records?|reports?|register|attendance|performance|achievements?|plans?|materials?|worksheets?|concerns?|needs)\\b`,
  "(?: \\w+ly)? (?:with|among|between|to) (?:[\\p{L}\\p{N}'’-]+ ){0,2}(?:parents|families|guardians|children|pupils|students)\\b",
  "(?: \\w+ly)? into (?:[\\p{L}\\p{N}-]+ ){0,3}(?:groups|teams|houses|pairs)\\b(?![^.;]*\\b(?:between|among|amongst|across|(?:one|each) (?:is |goes |taken )?(?:with|to|for|by|under))\\b)",
].join("|");

/**
 * One class between two people: "share the class", "the periods can be split
 * between them". Refused however it goes on, unless NOT_THE_CLASS follows: a
 * wrong refusal only has the model word its sentence again, while one let
 * through is a suggestion the school was promised not to read.
 */
const SHARES_A_CLASS = new RegExp(
  [
    `\\b(?:shar(?:e[sd]?|ing)|split(?:s|ting)?|divid(?:e[sd]?|ing)) ${OWN_WORDS(4)}(?:class|periods|lessons)\\b(?!${NOT_THE_CLASS})`,
    // "The class will be split", though not "the news of the class is shared", unless between people.
    ...[
      [`(?<!\\b(?:of|about|from) ${OWN_WORDS(2)})`, ""],
      ["", "(?=(?: \\w+ly)? (?:between|among|amongst|across)\\b)"],
    ].map(
      ([before, after]) =>
        `${before}\\b(?:class|periods|lessons) (?:[\\p{L}\\p{N}]+-[\\p{L}\\p{N}]+ )?(?:of ${OWN_WORDS(2)}[\\p{L}\\p{N}-]+ )?(?:(?:is|are|was|were|be|been|being|has|have|gets?|can|could|may|might|should|shall|will|would|must|to|also|then|best|\\w+ly) ){1,5}(?:shared|split|divided)\\b(?!${NOT_THE_CLASS})${after}`,
    ),
  ].join("|"),
  "iu",
);

/** Whether words suggest one of those. The school's own names are taken out first (an event called "Guest teachers' day"). */
function suggestsAWayOut(words: readonly string[], facts: PlanFacts): boolean {
  const plain = (n: string) => n.replace(/\s+/g, " ").trim().toLowerCase();
  const names = [...facts.events.map((e) => e.name), ...facts.tests.map((t) => t.name), ...facts.duties.map((d) => d.label), ...[...facts.colleagueDuties.values()].flat()]
    .map(plain)
    .filter((n) => n !== "")
    .sort((a, b) => b.length - a.length);
  return words.map((w) => names.reduce((left, name) => left.replaceAll(name, "·"), plain(w))).some((w) => WAY_OUT.test(w) || SHARES_A_CLASS.test(w));
}

/** A value of the model's that is on no list, as it is told back to it. */
const quoted = (value: string) => `"${value.slice(0, 80)}"`;

/**
 * Why a plan cannot stand, in sentences the model can act on; empty when it
 * can. The rules the timetable's own guards and the school's settings make:
 * every class once, to someone who is free and knows it, nobody in two places,
 * nobody past the school's extra periods a day across the whole plan, and no
 * class left to nobody while someone is still free for it, since the page
 * then says "Nobody free".
 *
 * `kept` is a plan written earlier, read again (planFromKept()): the principal
 * keeps a class given when nobody else was free, and a class nobody was free
 * for stays with nobody, though a colleague is back from leave since, so no
 * day passing makes a plan out of date.
 */
export function planProblems(facts: PlanFacts, plan: KeptPlan, { kept = false }: { kept?: boolean } = {}): string[] {
  const out: string[] = [];
  const colleague = new Map(facts.colleagues.map((c) => [c.staffId, c] as const));
  const called = (staff: string) => colleague.get(staff)?.name ?? quoted(staff);
  const once = <T>(what: string, wanted: readonly { id: string; label: string }[], given: readonly T[], idOf: (x: T) => string): Map<string, T> => {
    const found = new Map<string, T>();
    for (const x of given) {
      if (!wanted.some((w) => w.id === idOf(x))) out.push(`An answer names ${what} that is not on the list: ${quoted(idOf(x))}.`);
      else if (found.has(idOf(x))) out.push(`${wanted.find((w) => w.id === idOf(x))!.label} is answered twice.`);
      else found.set(idOf(x), x);
    }
    for (const w of wanted) if (!found.has(w.id)) out.push(`${w.label} has no answer.`);
    return found;
  };

  const groups = once("a class", facts.groups.map((g) => ({ id: g.groupId, label: g.label })), plan.groups, (g) => g.group);
  const taken = new Map<string, Map<string, string>>();
  /** The extra periods a day each has already, from the plan for this or another long leave. */
  const before = new Map(facts.colleagues.map((c) => [c.staffId, periodsPerDay(c.handed ?? [])] as const));
  const perDay = new Map<string, Map<number, number>>();
  /** The days this plan itself gives each of them a period: the others may be past the limit already, by what was handed over under older rules. */
  const adds = new Map<string, Set<number>>();
  const principals: HerGroup[] = [];
  for (const g of facts.groups) {
    const staff = groups.get(g.groupId)?.staff ?? null;
    if (staff === null) continue;
    const who = classCandidates(g, facts).find((c) => c.colleague.staffId === staff);
    if (!who) {
      out.push(`${called(staff)} cannot take ${g.label}: only the people listed under it can.`);
      continue;
    }
    if (who.colleague.isPrincipal) principals.push(g);
    const theirs = taken.get(staff) ?? new Map<string, string>();
    for (const s of g.slots) {
      const other = theirs.get(slotKey(s));
      if (other) out.push(`${who.colleague.name} is given ${other} and ${g.label} in the same period (${weekdayName(s.weekday)}, ${facts.periodNames.get(s.periodId) ?? "one period"}).`);
      else theirs.set(slotKey(s), g.label);
    }
    taken.set(staff, theirs);
    const days = perDay.get(staff) ?? new Map(before.get(staff));
    for (const [day, n] of periodsPerDay(g.slots)) days.set(day, (days.get(day) ?? 0) + n);
    perDay.set(staff, days);
    adds.set(staff, new Set([...(adds.get(staff) ?? []), ...periodsPerDay(g.slots).keys()]));
  }
  for (const [staff, days] of perDay) {
    for (const [day, n] of days) {
      if (n > facts.rules.maxADay && adds.get(staff)!.has(day)) out.push(`${colleague.get(staff)!.name} is given ${n} extra periods on ${weekdayName(day)}${before.get(staff)?.has(day) ? ", with those handed over already" : ""}; the most the school allows is ${facts.rules.maxADay}.`);
    }
  }

  // Nobody, or the principal, only when nobody else is left for the class, with everything else as this plan gives it.
  // Someone this plan gives nothing is a candidate already within the day's limit (groupCandidates()).
  const stillFree = (g: HerGroup, orPrincipal: boolean) =>
    classCandidates(g, facts).find(
      ({ colleague: c }) =>
        (orPrincipal || !c.isPrincipal) &&
        !g.slots.some((s) => taken.get(c.staffId)?.has(slotKey(s))) &&
        [...periodsPerDay(g.slots)].every(([day, n]) => (perDay.get(c.staffId)?.get(day) ?? 0) + n <= facts.rules.maxADay),
    );
  for (const g of kept ? [] : facts.groups) {
    if (groups.get(g.groupId)?.staff !== null) continue;
    const left = stillFree(g, true);
    if (left) out.push(`${g.label} goes to nobody, but ${left.colleague.name} is still free for it.`);
  }
  for (const g of kept ? [] : principals) {
    const left = stillFree(g, false);
    if (left) out.push(`${g.label} goes to the principal, but ${left.colleague.name} is still free for it.`);
  }

  const posts = once("a Section", facts.sections.map((x) => ({ id: x.sectionId, label: `Class teacher of ${x.label}` })), plan.posts, (p) => p.section);
  const standing = new Set<string>();
  for (const sec of facts.sections) {
    const staff = posts.get(sec.sectionId)?.staff ?? null;
    if (staff === null) continue;
    if (!standInCandidates(sec.sectionId, facts.colleagues).some((c) => c.staffId === staff)) {
      out.push(`${called(staff)} cannot stand in as Class teacher of ${sec.label}: only the people listed under it can.`);
    } else if (standing.has(staff)) out.push(`${colleague.get(staff)!.name} stands in as Class teacher of two Sections.`);
    standing.add(staff);
  }

  const withPapers = groupsWithPapers(facts);
  const papers = once("a class with papers", withPapers.map((g) => ({ id: g.groupId, label: `The papers of ${g.label}` })), plan.papers, (p) => p.group);
  for (const g of withPapers) {
    const answer = papers.get(g.groupId);
    if (!answer) continue;
    // Whoever has it already may have gone on leave since: then its papers may be nobody's.
    const takes = g.handedTo !== null ? (colleague.has(g.handedTo) ? g.handedTo : null) : (groups.get(g.groupId)?.staff ?? null);
    if (answer.staff === null) {
      if (takes !== null) out.push(`The papers of ${g.label} go to nobody, but the class goes to ${colleague.get(takes)?.name ?? "a colleague"}.`);
    } else if (answer.staff !== takes && !paperCandidates(g.subjectId, facts.colleagues).some((c) => c.staffId === answer.staff)) {
      out.push(`${called(answer.staff)} does not teach the subject of ${g.label}, so cannot set and mark its papers.`);
    }
  }

  const duties = once("a responsibility", facts.duties.map((d) => ({ id: d.id, label: d.label })), plan.duties, (d) => d.duty);
  const events = once("an event", eventsToAnswer(facts).map((e) => ({ id: e.id, label: e.name })), plan.events, (e) => e.event);
  for (const staff of [...[...duties.values()].map((d) => d.staff), ...[...events.values()].map((e) => e.staff)]) {
    if (staff !== null && !colleague.has(staff)) out.push(`${quoted(staff)} is not on the list of colleagues, yet is named for a responsibility or an event.`);
  }

  const ofClasses = [plan.summary, ...plan.groups.map((g) => g.reason), ...plan.posts.map((p) => p.reason)];
  const words = [...ofClasses, ...plan.papers.map((p) => p.reason), ...plan.duties.map((d) => d.reason), ...plan.events.map((e) => e.what)];
  const ofTheirOwn = [
    ...plan.papers.map((p) => withoutOwnWords(p.reason, [...facts.events.filter((e) => e.groupIds.includes(p.group)), ...facts.tests.filter((t) => t.groupId === p.group)].map((x) => x.name))),
    ...plan.duties.map((d) => withoutOwnWords(d.reason, facts.duties.filter((x) => x.id === d.duty).map((x) => x.label))),
    ...plan.events.map((e) => withoutOwnWords(e.what, facts.events.filter((x) => x.id === e.event).map((x) => x.name))),
  ];
  if (suggestsAWayOut(words, facts)) out.push("The plan suggests a temporary or outside teacher, or sharing one class between people. When nobody is free for a class, say only that; the school decides.");
  if (guessesWhy([...ofClasses, ...ofTheirOwn], facts)) out.push("The plan says or guesses why the teacher is away. Leave that out.");
  return [...new Set(out)];
}

/** The events the plan answers one by one: an exam week's work is its papers, answered by class. */
export const eventsToAnswer = (facts: Pick<PlanFacts, "events">) => facts.events.filter((e) => e.kind !== "exam");

/**
 * The part of a kept plan for what is left to plan, in the shape the page and
 * Apply use for the rules' plan too; null when it no longer fits: a class it
 * has no answer for, or someone who can no longer take what it gives them.
 */
export function planFromKept(kept: KeptPlan, left: Pick<PlanFacts, "groups" | "sections" | "colleagues" | "rules" | "handed">): LongLeavePlan | null {
  const groupIds = new Set(left.groups.map((g) => g.groupId));
  const sectionIds = new Set(left.sections.map((s) => s.sectionId));
  const plan: KeptPlan = { ...kept, groups: kept.groups.filter((g) => groupIds.has(g.group)), posts: kept.posts.filter((p) => sectionIds.has(p.section)), papers: [], duties: [], events: [] };
  const facts: PlanFacts = {
    ...left,
    leave: { name: "", startsOn: "", endsOn: "", from: "", sessionEndsOn: "", leavesOn: null },
    colleagueDuties: new Map(),
    duties: [],
    events: [],
    tests: [],
    periodNames: new Map(),
  };
  // Its words were checked when it was written; here only who takes what counts.
  if (planProblems(facts, { ...plan, summary: "", groups: plan.groups.map((g) => ({ ...g, reason: "" })), posts: plan.posts.map((p) => ({ ...p, reason: "" })) }, { kept: true }).length > 0) return null;
  const colleague = new Map(left.colleagues.map((c) => [c.staffId, c] as const));
  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "en", { numeric: true });
  const groups = [...left.groups].sort(byLabel).map((g) => {
    const answer = plan.groups.find((x) => x.group === g.groupId)!;
    const who = answer.staff === null ? null : colleague.get(answer.staff)!;
    return { groupId: g.groupId, label: g.label, periodsAWeek: g.slots.length, takenBy: who ? { staffId: who.staffId, name: who.name, knows: knows(who, g)! } : null, reason: answer.reason };
  });
  const classTeacher = [...left.sections].sort(byLabel).map((s) => {
    const answer = plan.posts.find((x) => x.section === s.sectionId)!;
    const who = answer.staff === null ? null : colleague.get(answer.staff)!;
    return { sectionId: s.sectionId, label: s.label, standIn: who ? { staffId: who.staffId, name: who.name, periodsAWeek: who.periodsInSection.get(s.sectionId) ?? 0 } : null, reason: answer.reason };
  });
  return { groups, classTeacher, periodsLeft: groups.filter((g) => g.takenBy === null).reduce((n, g) => n + g.periodsAWeek, 0) };
}

/** What a plan was made from, each part by itself, so the page can say which changed (long_leave_plans.made_from). */
export type MadeFrom = { v: 1; dates: string; classes: string; free: string; away: string; rules: string; duties: string; events: string };
/** What changed since a plan was written, in the page's words; "handed": a class or post handed over to someone else than the plan said; "booked": a substitution arranged in a period of a class the plan gives. */
export type PlanChange = "handed" | "dates" | "timetable" | "booked" | "leave" | "rules" | "duties" | "events";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/**
 * The parts, from the timetable as it was before Apply (a class handed over
 * still counts as hers), so handing over one class never makes the plan for
 * the rest out of date. Nothing that moves by itself from day to day is in
 * it: not today's date, nor the substitutions each took this month or is
 * booked in, which the page checks by themselves (readRahatPlan()). `away`
 * is whoever is on leave on any day of hers, past days included, never only
 * of the days still to come.
 */
export function madeFrom(
  /** Her classes and Sections, and every colleague, those on leave themselves included. */
  whole: { groups: readonly HerGroup[]; sections: readonly HerSection[]; colleagues: readonly PlanColleague[] },
  rest: Pick<PlanFacts, "rules" | "duties" | "events" | "tests"> & { endsOn: string; leavesOn: string | null; away: ReadonlySet<string> },
): MadeFrom {
  const sorted = (xs: Iterable<string>) => [...xs].sort();
  const forGroups = whole.groups.map((g) => ({ id: g.groupId, who: classCandidates(g, { colleagues: whole.colleagues, rules: rest.rules }).map((c) => ({ id: c.colleague.staffId, knows: c.knows })) }));
  const forSections = whole.sections.map((s) => ({ id: s.sectionId, who: standInCandidates(s.sectionId, whole.colleagues).map((c) => c.staffId) }));
  // Only the leave of someone who could otherwise take something of hers bears on the plan.
  const could = new Set([...forGroups.flatMap((g) => g.who.map((c) => c.id)), ...forSections.flatMap((s) => s.who)]);
  return {
    v: 1,
    dates: hash([rest.endsOn, rest.leavesOn]),
    classes: hash([sorted(whole.groups.map((g) => `${g.groupId}:${g.subjectId}:${sorted(g.sectionIds).join(",")}:${sorted(g.slots.map(slotKey)).join(",")}`)), sorted(whole.sections.map((s) => s.sectionId))]),
    free: hash([
      sorted(forGroups.map((g) => `${g.id}:${sorted(g.who.map((c) => `${c.id}=${c.knows}`)).join(",")}`)),
      sorted(forSections.map((s) => `${s.id}:${sorted(s.who).join(",")}`)),
    ]),
    away: hash(sorted([...rest.away].filter((id) => could.has(id)))),
    rules: hash([rest.rules.maxADay, rest.rules.principal, rest.rules.order]),
    duties: hash(sorted(rest.duties.map((d) => `${d.id}:${d.label}`))),
    events: hash([
      sorted(rest.events.map((e) => [e.id, e.kind, e.name, e.startsOn, e.endsOn, e.marksDueOn, sorted(e.groupIds).join(",")].join("|"))),
      sorted(rest.tests.map((t) => [t.groupId, t.name, t.heldOn, t.marksDueOn].join("|"))),
    ]),
  };
}

export const madeFromText = (m: MadeFrom) => JSON.stringify(m);

/**
 * What changed between the facts a plan was written from and today's.
 * `stops` are the changes that make its classes or stand-ins doubtful, so it
 * is no longer applied; `since` are the ones that leave them as they are (a
 * new test, a new duty, the leave of someone it gives nothing to), which the page only mentions. A plan whose facts
 * cannot be read counts as made from another timetable.
 */
export function planChanges(was: string, now: MadeFrom): { stops: PlanChange[]; since: PlanChange[] } {
  let old: Partial<MadeFrom> | null = null;
  try {
    const read: unknown = JSON.parse(was);
    old = read !== null && typeof read === "object" ? (read as Partial<MadeFrom>) : null;
  } catch {
    // Not one this version wrote.
  }
  if (old?.v !== 1) return { stops: ["timetable"], since: [] };
  const stops: PlanChange[] = [];
  if (old.dates !== now.dates) stops.push("dates");
  if (old.rules !== now.rules) stops.push("rules");
  // The school's rules decide who could take a class too, so new rules are named alone.
  if (old.classes !== now.classes || (old.free !== now.free && old.rules === now.rules)) stops.push("timetable");
  const since: PlanChange[] = [];
  // The page stops the plan itself when it gives something to the person now on leave (readRahatPlan()).
  if (old.away !== now.away) since.push("leave");
  if (old.duties !== now.duties) since.push("duties");
  if (old.events !== now.events) since.push("events");
  return { stops, since };
}
