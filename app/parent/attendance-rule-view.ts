/**
 * The attendance rules of a child's Class as the family reads them (the
 * owner's answer 1a of 22 November 2026; docs/attendance-rules.md): above the
 * register, each rule and where the child stands against it, "can miss N more
 * school days"; and on the leave form, what the leave would do to that and any
 * test that falls inside it.
 *
 * The words live here, not in copy.ts, because each is a sentence built from
 * the child's name and numbers, and copy.ts holds plain strings only. Never a
 * pronoun for the child: the child's first name, every time.
 *
 * Pure: no React, no fetching. Tested in attendance-rule-view.test.ts.
 */
import { EARLY_DAYS, leaveEffect, shownPercent } from "@/lib/attendance-rules/count";
import type { ChildRule, ChildRules } from "@/lib/attendance-rules/parent";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";

/** A test of the child's from today on, as /api/parent/children/[id]/tests gives it. */
export type ChildTest = { day: string; name: string; subject: string };

/** "1 school day", "3 school days". */
const days = (n: number) => (n === 1 ? "1 school day" : `${n} school days`);
/** "1 more school day", "3 more school days". */
const more = (n: number) => (n === 1 ? "1 more school day" : `${n} more school days`);

export const RULE_WORDS = {
  heading: "Attendance rule",
  kinds: { board: "The Board's rule", school: "The school's own rule" },
  kindsInline: { board: "the Board's rule", school: "the school's own rule" },
  rule: (kind: string, className: string, percent: number, until: string) =>
    `${kind} for ${className}: at least ${percent}% attendance, counted up to ${until}.`,
  nothingMarked: (child: string) => `Nothing is marked for ${child} this school year yet.`,
  early: (child: string, percent: number) =>
    `${child} is at ${shownPercent(percent)} so far. Rahat says where ${child} stands once ${EARLY_DAYS} days are marked.`,
  met: (child: string, percent: number, canMiss: number, until: string) =>
    `${child} is at ${shownPercent(percent)} and can miss ${more(canMiss)} up to ${until} and still meet it.`,
  /** Meets it with no school day left up to the rule's day ("other" when a leave told covers the rest). */
  metNoneLeft: (child: string, percent: number, until: string, other: boolean) =>
    `${child} is at ${shownPercent(percent)} and meets it, with no ${other ? "other " : ""}school days left up to ${until}.`,
  close: (child: string, percent: number, canMiss: number, until: string) =>
    canMiss === 0
      ? `${child} is at ${shownPercent(percent)} and can miss no more school days up to ${until} and still meet it.`
      : `${child} is at ${shownPercent(percent)} and can miss only ${more(canMiss)} up to ${until} and still meet it.`,
  /** `left` is the school days still to come that no leave already told covers ("other" when one does). */
  belowCanReach: (child: string, percent: number, canMiss: number, left: number, until: string, other: boolean) => {
    const kind = other ? "other school" : "school";
    return left === 1
      ? `${child} is at ${shownPercent(percent)}, under the line. Being in school on the one ${kind} day left up to ${until} brings ${child} back to it.`
      : canMiss === 0
        ? `${child} is at ${shownPercent(percent)}, under the line. Being in school on every one of the ${left} ${kind} days left up to ${until} brings ${child} back to it.`
        : `${child} is at ${shownPercent(percent)}, under the line. Being in school on all but ${canMiss} of the ${left} ${kind} days left up to ${until} brings ${child} back to it.`;
  },
  belowCannot: (child: string, percent: number, until: string) =>
    `${child} is at ${shownPercent(percent)}, under the line, and can no longer reach it by ${until}. Speak to the Class teacher about it.`,
  /** Meeting the line today, but a leave already told takes away more school days than are left to spare. */
  toldCannot: (child: string, percent: number, until: string) =>
    `${child} is at ${shownPercent(percent)} today, but can no longer meet the line by ${until}, even in school on every other day left. Speak to the Class teacher about it.`,
  finalMet: (child: string, percent: number, until: string) => `Counted up to ${until}, ${child} was at ${shownPercent(percent)}, meeting it.`,
  finalBelow: (child: string, percent: number, until: string) => `Counted up to ${until}, ${child} was at ${shownPercent(percent)}, under the line.`,
  /**
   * After the final figure, while the register for the last days up to the rule's day can still be corrected: each
   * day stays open for a week (lib/attendance/register.ts), so only those last few, not the whole year.
   */
  correctable: (day: string, until: string) =>
    `The register for the last few days up to ${day} can still be corrected until ${until}, and the figure is final after that.`,
  /** Every day away counts against the rule, leave included (the owner's answer 3a). */
  away: (parts: readonly string[]) => `Every day away counts, leave included: ${parts.join(", ")}.`,
  absent: (n: number) => `${n} absent`,
  approvedLeave: (n: number) => `${n} on leave`,
  medicalLeave: (n: number) => `${n} on medical leave`,
  source: (words: string) => `From: ${words}`,
  /** After "can miss", when a leave already told takes the child away on days still to come. */
  told: (n: number) => `That counts the ${days(n)} of leave already told.`,
  leave: {
    fits: (n: number, kind: string, child: string, canMiss: number, until: string) =>
      canMiss === 0
        ? `This leave is ${days(n)} counted under ${kind}: ${child} could then miss no more school days up to ${until} and still meet it.`
        : `This leave is ${days(n)} counted under ${kind}: ${child} could then miss ${more(canMiss)} up to ${until} and still meet it.`,
    /** The leave takes every school day left up to the rule's day that a leave already told does not, and the child still meets it. */
    fitsNoneLeft: (n: number, kind: string, child: string, until: string) =>
      `This leave is ${days(n)} counted under ${kind}: ${child} would still meet it, with no other school days left up to ${until}.`,
    breaks: (n: number, kind: string, child: string, percent: number, until: string) =>
      `This leave is ${days(n)} counted under ${kind}: it would leave ${child} unable to reach ${percent}% by ${until}.`,
    alreadyShort: (n: number, kind: string, child: string, percent: number, until: string) =>
      `This leave adds ${days(n)} away under ${kind}; ${child} already cannot reach ${percent}% by ${until}.`,
    test: (item: string) => `A test falls inside this leave: ${item}.`,
    tests: (items: readonly string[]) => `Tests fall inside this leave: ${items.join("; ")}.`,
    testItem: (subject: string, name: string, day: string) => `${subject}, ${name}, on ${day}`,
  },
} as const;

const W = RULE_WORDS;
const inWords = (iso: string) => dayInWords(iso) ?? iso;

/** What the page says about one rule: the rule, where the child stands, the days away, its source. */
export type RuleLines = {
  rule: string;
  standing: string;
  /** Whether the child is close to the line or under it, for the eye. */
  needsCare: boolean;
  away: string | null;
  source: string | null;
};

export function ruleLines(child: string, rule: ChildRule): RuleLines {
  const until = inWords(rule.countedUntil);
  const s = rule.standing;
  const percent = s.percent ?? 0;
  let standing: string;
  if (s.marked === 0) standing = W.nothingMarked(child);
  else if (s.final) standing = s.band === "below" ? W.finalBelow(child, percent, until) : W.finalMet(child, percent, until);
  else if (s.band === "early") standing = W.early(child, percent);
  else if (s.band === "below")
    standing =
      (s.canMiss ?? -1) >= 0
        ? W.belowCanReach(child, percent, s.canMiss ?? 0, s.toCome - rule.toldAhead, until, rule.toldAhead > 0)
        : W.belowCannot(child, percent, until);
  // A leave already told can take away more days than the child has to spare
  // while the child still meets the line today: the leave form says the line
  // can no longer be reached, so the page says so too.
  else if ((s.canMiss ?? 0) < 0) standing = W.toldCannot(child, percent, until);
  else if (s.band === "close") standing = W.close(child, percent, s.canMiss ?? 0, until);
  // Meeting the line with "can miss" at 0 is no school day left before the rule's day (lib/attendance-rules/count.ts).
  else if (s.canMiss === 0) standing = W.metNoneLeft(child, percent, until, rule.toldAhead > 0);
  else standing = W.met(child, percent, s.canMiss ?? 0, until);
  if (!s.final && s.marked > 0 && s.band !== "early" && rule.toldAhead > 0) standing = `${standing} ${W.told(rule.toldAhead)}`;
  // For a week after the rule's day the register for those days can still be corrected, so the final figure can still move (#996).
  if (s.final && s.marked > 0 && rule.correctableUntil) standing = `${standing} ${W.correctable(until, inWords(rule.correctableUntil))}`;

  const parts = [
    s.absent > 0 ? W.absent(s.absent) : null,
    s.approvedLeave > 0 ? W.approvedLeave(s.approvedLeave) : null,
    s.medicalLeave > 0 ? W.medicalLeave(s.medicalLeave) : null,
  ].filter((p): p is string => p !== null);

  return {
    rule: W.rule(W.kinds[rule.setBy], rule.className, rule.minPercent, until),
    standing,
    needsCare: s.band === "below" || s.band === "close",
    away: parts.length > 0 ? W.away(parts) : null,
    source: rule.source ? W.source(rule.source) : null,
  };
}

/**
 * What the leave form says under the days a family has chosen: for each rule
 * the leave's school days count under, what they would leave the child able
 * to miss; then any test inside the leave. Nothing for days that are not a
 * leave yet (empty, or the last before the first), and no verdict on a rule
 * the page gives none for yet (fewer than 10 days marked). A day a leave
 * already told covers is away already, so it is not counted again.
 */
export function leaveLines(
  child: string,
  context: ChildRules | null,
  tests: readonly ChildTest[],
  startsOn: string,
  endsOn: string,
): string[] {
  if (!startsOn || !endsOn || endsOn < startsOn) return [];
  const lines: string[] = [];
  if (context) {
    const told = new Set(context.toldDays);
    const leaveDays = context.openDays.filter((d) => d >= startsOn && d <= endsOn && !told.has(d));
    for (const rule of context.rules) {
      if (rule.standing.band === "early") continue;
      const effect = leaveEffect(rule.standing, rule, leaveDays, context.today, context.markedToday);
      if (!effect) continue;
      const kind = W.kindsInline[rule.setBy];
      const until = inWords(rule.countedUntil);
      if ((rule.standing.canMiss ?? 0) < 0) lines.push(W.leave.alreadyShort(effect.days, kind, child, rule.minPercent, until));
      else if (effect.canMissAfter < 0) lines.push(W.leave.breaks(effect.days, kind, child, rule.minPercent, until));
      // "Can miss" is capped at the days left (lib/attendance-rules/count.ts): 0 after a leave that takes every
      // day left is no day left to miss, not a child on the edge.
      else if (effect.canMissAfter === 0 && rule.standing.meets && rule.standing.toCome - rule.toldAhead - effect.days <= 0)
        lines.push(W.leave.fitsNoneLeft(effect.days, kind, child, until));
      else lines.push(W.leave.fits(effect.days, kind, child, effect.canMissAfter, until));
    }
  }
  const inside = tests
    .filter((t) => t.day >= startsOn && t.day <= endsOn)
    .map((t) => W.leave.testItem(t.subject, t.name, dayWithWeekday(t.day) ?? t.day));
  if (inside.length === 1) lines.push(W.leave.test(inside[0]!));
  else if (inside.length > 1) lines.push(W.leave.tests(inside));
  return lines;
}
