/**
 * "After Mrs Gupta leaves" in School set-up (L12 of docs/leaving-plan.md,
 * Part 3; the owner's answers 2 and A (a) of 29 November 2026; check 2): the
 * words the admin reads from Rahat's plan for a leaving teacher's notice
 * period (./notice-plan.ts), with the swaps the admin has ticked so far.
 *
 *   - Share classes: each class, who can take it in their free
 *     periods, or who could if the admin approves a one- or two-lesson swap,
 *     each move in words; or that nobody can.
 *   - The next Class teacher of each Section she is Class teacher of.
 *   - What each colleague's week would become.
 *   - Hire: what is left, in a line to copy into an advertisement.
 *   - What Apply hands over (noticeItems()), so the page sends exactly what
 *     the admin saw, and nothing of a colleague's moves unless approved.
 *   - "Give remaining": what a new teacher would be given.
 *
 * Pure: no Supabase, no React. The screen is
 * app/[school]/admin/staff/[staffId]/NoticePlan.tsx.
 */

import { hireWords, noticeItems, whatIsLeft, type NoticeItems, type NoticePlan } from "./notice-plan";

const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const NOTICE_VIEW_WORDS = {
  heading: (name: string) => `After ${name} leaves`,
  intro: (name: string, day: string, dayAfter: boolean) =>
    `Rahat's plan for ${name}'s classes from ${day}${dayAfter ? ", the day after the last day" : ""}. Rahat only proposes: nothing changes until you press Apply.`,
  share: "Share classes",
  shareHint: "Each class goes to a colleague who teaches the subject and is free in all its periods.",
  takes: (name: string) => `${name} can take it in free periods`,
  withSwap: (name: string) => `${name} can take it if you approve a swap`,
  // "Free" alone misled: a colleague may be free but not teach the subject, or
  // teach it and be free but past the school's periods a day (#1385).
  nobody: "Nobody who teaches it can take it: left for a new teacher",
  approve: "Approve swap",
  periodsAWeek: (n: number) => (n === 1 ? "1 period a week" : `${n} periods a week`),
  move: (who: string, lesson: string, day: string, from: string, to: string, toDay: string, theirs: string) =>
    `Move ${who}'s ${lesson} on ${day} from ${from} to ${toDay === day ? "" : `${toDay}, `}${to}, so ${who} can take ${theirs}`,
  classTeacher: "Class teacher",
  postTakes: (name: string) => `${name} becomes Class teacher`,
  postNobody: "Nobody suggested: left for a new teacher",
  postLabel: (section: string) => `Class teacher of ${section}`,
  weeks: "Their weeks",
  week: (name: string, now: number, then: number) => `${name}: ${now} periods a week now, ${then} with the plan`,
  hire: "Hire",
  hireHint: "What is left, ready to copy into an advertisement.",
  nothingLeft: "Nothing is left for a new teacher.",
  copy: "Copy",
  copied: "Copied",
  apply: "Apply",
  applyAsk: (classes: number, posts: number, day: string) =>
    `Hand over ${[classes > 0 ? (classes === 1 ? "1 class" : `${classes} classes`) : "", posts > 0 ? (posts === 1 ? "1 Class teacher post" : `${posts} Class teacher posts`) : ""].filter(Boolean).join(" and ")} from ${day}?`,
  applyYes: "Hand over",
  applyNo: "Not yet",
  applyNothing: "Nothing here can be handed over to a colleague yet.",
  applied: (n: number) => (n === 1 ? "Handed over 1 class or post." : `Handed over ${n} classes and posts.`),
  handedOver: "Handed over",
  handed: (label: string, name: string, day: string) => `${label}: ${name} from ${day}`,
  kept: "The last day moved, but this could not follow it: change it in the timetable.",
  rest: "Give remaining",
  restHint: "When a new teacher joins, give everything nobody has taken yet in one go.",
  restWho: "New teacher",
  restChoose: "Choose a person",
  restNobody: "Nobody on the staff can take it yet. Add the new teacher on the Staff page first.",
  restTooLate: (name: string) => `${name} joins after this session's timetable ends, so nothing would be left to give by then.`,
  restAsk: (name: string, classes: number, posts: number, day: string) =>
    `Give ${name} ${[classes > 0 ? (classes === 1 ? "1 class" : `${classes} classes`) : "", posts > 0 ? (posts === 1 ? "1 Class teacher post" : `${posts} Class teacher posts`) : ""].filter(Boolean).join(" and ")} from ${day}, or from the day ${name} joins if later?`,
  restYes: "Give",
  restDone: (name: string) => `Given to ${name}.`,
} as const;

const W = NOTICE_VIEW_WORDS;

/** The names the plan's ids need on the page: the session's periods. */
export type PlanNames = { periods: Readonly<Record<string, string>> };

export type ClassView = {
  groupId: string;
  label: string;
  periods: string;
  who: string;
  /** A swap's moves in words, when one would let a colleague take it. */
  moves: string[];
  approved: boolean;
};

export type NoticePlanView = {
  classes: ClassView[];
  posts: { sectionId: string; label: string; who: string }[];
  weeks: string[];
  /** The hire line, or null when nothing is left. */
  hire: string | null;
  /** What Apply hands over, with the swaps approved. */
  items: NoticeItems;
};

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "en", { numeric: true });

/** The plan as the admin reads it, with the swaps ticked so far. */
export function noticePlanView(plan: NoticePlan, approved: ReadonlySet<string>, names: PlanNames): NoticePlanView {
  const classes: ClassView[] = [...plan.groups].sort(byLabel).map((g) => {
    const swap = g.takenBy ? null : g.swap;
    return {
      groupId: g.groupId,
      label: g.label,
      periods: W.periodsAWeek(g.periodsAWeek),
      who: g.takenBy ? W.takes(g.takenBy.name) : swap ? W.withSwap(swap.name) : W.nobody,
      moves: swap
        ? swap.moves.map((m) =>
            W.move(swap.name, m.label, DAYS[m.weekday] ?? "", names.periods[m.fromPeriodId] ?? "", names.periods[m.toPeriodId] ?? "", DAYS[m.toWeekday] ?? "", g.label),
          )
        : [],
      approved: Boolean(swap && approved.has(g.groupId)),
    };
  });

  // A colleague's week counts a swap's class only once the admin approved it.
  const swapPeriods = new Map<string, number>();
  for (const g of plan.groups) {
    if (!g.takenBy && g.swap && approved.has(g.groupId)) swapPeriods.set(g.swap.staffId, (swapPeriods.get(g.swap.staffId) ?? 0) + g.periodsAWeek);
  }
  const weeks = plan.weeks
    .filter((w) => w.periodsWithPlan > w.periodsNow || swapPeriods.has(w.staffId))
    .map((w) => W.week(w.name, w.periodsNow, w.periodsWithPlan + (swapPeriods.get(w.staffId) ?? 0)));

  return {
    classes,
    posts: [...plan.nextClassTeacher].sort(byLabel).map((c) => ({ sectionId: c.sectionId, label: c.label, who: c.standIn ? W.postTakes(c.standIn.name) : W.postNobody })),
    weeks,
    hire: hireWords(plan, whatIsLeft(plan, approved)),
    items: noticeItems(plan, approved),
  };
}

/**
 * "Give remaining": what is left for a new teacher (check 11), the same
 * as the Hire line counts it: each class nobody can take in free periods and
 * whose swap the admin has not approved, and each Class teacher post with no
 * next holder. Once Apply has handed the rest over, the plan holds only these.
 */
export function theRest(plan: Pick<NoticePlan, "groups" | "nextClassTeacher">, approved: ReadonlySet<string> = new Set()): { groups: string[]; sections: string[] } {
  const left = whatIsLeft(plan, approved);
  return { groups: [...left.groupIds].sort(), sections: [...left.sectionIds].sort() };
}

/** Whether what the admin saw is still the rest, in any order. */
export function sameRest(a: { groups: readonly string[]; sections: readonly string[] }, b: { groups: readonly string[]; sections: readonly string[] }): boolean {
  const key = (x: { groups: readonly string[]; sections: readonly string[] }) => `${[...x.groups].sort().join(",")}|${[...x.sections].sort().join(",")}`;
  return key(a) === key(b);
}
