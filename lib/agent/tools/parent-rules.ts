/**
 * A child's attendance rules, in a parent's own Rahat (the owner's answer 1a
 * of 22 November 2026; docs/attendance-rules.md, "The Rahat bar"): "Can
 * Aarav miss next week?" is answered with Aarav's figure under each rule of
 * his Class, the school days he can still miss, what that week would do to
 * it, and any test that falls inside it, in the same words the child's page
 * and the leave form use (app/parent/attendance-rule-view.ts), so the bar
 * never says what the page does not.
 *
 * The reads are the parent's own, the ones the page's endpoints make
 * (app/api/parent/children/[studentId]/attendance-rules and …/tests), each
 * gated by is_guardian_of(), and the count is lib/attendance-rules/parent.ts.
 *
 * What the school does about a missed test, a retest or not, is its own
 * rule, written in its rulebook in the onboarding week and on no screen (the
 * owner's answer 5a). Rahat is not given that rulebook yet (capability 6,
 * A12), so the answer says so and points to the Class teacher.
 *
 * Read only: telling the school of a leave stays the parent's own press on
 * the child's page. The reads are handed in, so the tests run without a
 * database.
 */

import { z } from "zod";
import { leaveLines, ruleLines, type ChildTest } from "@/app/parent/attendance-rule-view";
import { childPath } from "@/app/parent/parent-view";
import { EARLY_DAYS } from "@/lib/attendance-rules/count";
import { childRules, type ChildRules, type ParentRuleRow } from "@/lib/attendance-rules/parent";
import { addDays, daysBetween } from "@/lib/calendar/days";
import { childDay, childPlaces } from "@/lib/calendar/parent";
import { collapseToDays } from "@/lib/parent/attendance";
import { dayInWords } from "@/lib/school/dates";
import { readData } from "@/lib/supabase/read-guard";
import type { ParentChild } from "../briefing";
import { findChild } from "./parent-child";
import type { ParentToolContext } from "./parents";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

export const CHILD_RULES_TOOL = "child_attendance_rules";

/** The longest leave one read weighs, as the staff's read. */
export const PARENT_LEAVE_SPAN = 60;

export type ParentRuleReads = {
  /** The child's rules this school year with where the child stands today, as the child's page reads them. */
  rules(ctx: ParentToolContext, studentId: string): Promise<ChildRules>;
  /** The child's tests from today on: the day, the test and its subject, never a mark. */
  tests(ctx: ParentToolContext, studentId: string): Promise<ChildTest[]>;
  /** The days from the first to the last that are school days for the child, by the calendar of their Class, whether or not a rule counts them. */
  schoolDays(ctx: ParentToolContext, studentId: string, from: string, to: string): Promise<string[]>;
};

export const REAL_PARENT_RULE_READS: ParentRuleReads = {
  async rules(ctx, studentId) {
    const [rules, attendance, calendar, leaves] = await Promise.all([
      ctx.db.rpc("parent_child_attendance_rules", { stu: studentId }),
      ctx.db.rpc("parent_child_attendance", { stu: studentId }),
      ctx.db.rpc("parent_child_calendar", { stu: studentId }),
      ctx.db.rpc("parent_child_leaves", { stu: studentId }),
    ]);
    return childRules(
      (readData(rules) ?? []) as ParentRuleRow[],
      collapseToDays(readData(attendance) ?? []),
      childPlaces(readData(calendar) ?? []),
      ctx.today,
      (readData(leaves) ?? []).map((l) => ({ startsOn: l.starts_on, endsOn: l.ends_on, withdrawnAt: l.withdrawn_at })),
    );
  },
  async tests(ctx, studentId) {
    return (readData(await ctx.db.rpc("parent_child_tests", { stu: studentId, p_from: ctx.today })) ?? []).map((t) => ({
      day: t.conducted_on,
      name: t.test_name,
      subject: t.subject_name,
    }));
  },
  async schoolDays(ctx, studentId, from, to) {
    const places = childPlaces(readData(await ctx.db.rpc("parent_child_calendar", { stu: studentId })) ?? []);
    const days: string[] = [];
    for (let day = from; day <= to; day = addDays(day, 1)) if (childDay(places, day)?.open === true) days.push(day);
    return days;
  },
};

const inWords = (iso: string) => dayInWords(iso) ?? iso;
/** "Aarav" from "Aarav Mehta": the page's words name the child by their first name. */
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

export const PARENT_RULE_WORDS = {
  noRule: (name: string) => `${name}'s Class has no attendance rule this school year.`,
  onPage: (name: string) => `${name}'s page, under Attendance, above the register; and on the leave form under Leave, where the family tells the school of a leave`,
  missedTest:
    "What the school does about a missed test, a retest or not, is the school's own rule, and Rahat has not been given it: the Class teacher can say.",
  noDays: (name: string) => `None of these days is a school day still to come for ${name}, or a leave already told covers them, so the leave changes nothing under the rules.`,
  after: (until: string) => `This leave falls after ${until}, the last day any of the rules is counted up to, so it doesn't count under them.`,
  noVerdict: `Too few days are marked for a verdict yet: Rahat gives one once ${EARLY_DAYS} days are marked.`,
  only: "A rule only informs: nothing stops the family telling the school of a leave.",
};
const W = PARENT_RULE_WORDS;

const button = {
  register: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#register`, title: `Open ${first(c.name)}'s attendance` }),
  leave: (c: ParentChild): PageLink => ({ href: `${childPath(c.id)}#leave`, title: `Open ${first(c.name)}'s leave` }),
};

const CHILD = z.string().max(120).nullable().describe("The child's name as the parent said it; null when they have one child here");

export function parentRuleTools(ctx: ParentToolContext, reads: ParentRuleReads = REAL_PARENT_RULE_READS): AnyRahatTool[] {
  const tool: RahatTool<{ child: string | null; from: string | null; to: string | null }> = {
    name: CHILD_RULES_TOOL,
    does: "read",
    description:
      "One of the parent's children's attendance rules this school year (the Board's, such as at least 75% for Class 10 counted up to 1 January, or the school's own) and where the child stands against each, as the child's page shows it: the child's figure, how many more school days they can miss and still meet it, and the days away of each kind, since every day away counts, leave included. Give the first and last day of a leave the family is thinking of (\"Can Aarav miss next week?\") to also say what it would do to each rule and name any test that falls inside it. When the parent gives a number of days rather than the days themselves (\"Can Aarav take three days off next week?\"), don't ask which days: take that many first school days of the week they name, Monday on, or from today when they name this week, as the leave (when the answer's schoolDays is fewer than they named, the days under notSchoolDays fell inside: ask once more with the last day moved later by the difference), say which days you took, as the answer's days give them (they start at the first day still to come), and how many school days they are, and offer to look at other days. What the school does about a missed test is its own rule, which Rahat has not been given: then say the Class teacher can say. A rule only informs; telling the school of a leave is the family's own press on the child's page, under Leave.",
    input: z.object({
      child: CHILD,
      from: z.iso.date().nullable().describe("The first day of a leave being thought of, YYYY-MM-DD; null for none"),
      to: z.iso.date().nullable().describe("The last day of that leave, YYYY-MM-DD; null for none"),
    }),
    async run({ child: asked, from, to }) {
      const found = findChild(await ctx.children(), asked);
      if (!("child" in found)) return found;
      const c = found.child;
      const leave = from !== null || to !== null;
      if (leave) {
        if (from === null || to === null) return { output: { notRead: "Give both the leave's first and last day." }, line: "Half a leave" };
        if (to < from) return { output: { notRead: "The leave's last day comes before its first." }, line: "Days the wrong way round" };
        if (daysBetween(from, to) + 1 > PARENT_LEAVE_SPAN) return { output: { notRead: `Ask about a leave of at most ${PARENT_LEAVE_SPAN} days.` }, line: "Too long a leave" };
        if (to < ctx.today) return { output: { notRead: `That leave is over (today is ${ctx.today}): a leave is weighed against the days still to come.` }, line: "A leave already over" };
      }
      const [rules, tests, schoolDays] = await Promise.all([
        reads.rules(ctx, c.id),
        leave ? reads.tests(ctx, c.id) : Promise.resolve([] as ChildTest[]),
        leave ? reads.schoolDays(ctx, c.id, from!, to!) : Promise.resolve([] as string[]),
      ]);
      const name = first(c.name);
      const links = leave ? [button.register(c), button.leave(c)] : [button.register(c)];

      let thisLeave: Record<string, unknown> | null = null;
      if (leave) {
        const lines = leaveLines(name, rules, tests, from!, to!);
        const inside = tests.filter((t) => t.day >= from! && t.day <= to!);
        // Today is still to come only while it has no mark, as the count has it (schoolDaysToCome).
        const firstToCome = rules.markedToday ? addDays(ctx.today, 1) : ctx.today;
        const told = new Set(rules.toldDays);
        const newDays = rules.openDays.filter((d) => d >= from! && d <= to! && d >= firstToCome && !told.has(d));
        // The rule lines leaveLines gave, before the test lines it puts last.
        const ruleWords = lines.slice(0, lines.length - (inside.length > 0 ? 1 : 0));
        // The school days the count knows end on the last day any rule counts up to: a leave after it is counted under none.
        const last = rules.rules.reduce((m, r) => (r.countedUntil > m ? r.countedUntil : m), "");
        const why = newDays.length > 0 ? W.noVerdict : to! > last ? W.after(inWords(last)) : W.noDays(name);
        // The leave's school days still to come by the child's calendar, and its days still to come that are not
        // school days, so the bar can say how many school days a leave of "three days" holds and see a holiday inside
        // it (#998). A day already gone by is neither: a leave is weighed against the days still to come. The rules'
        // count above is narrower still: it also leaves out days told and days after the last day a rule counts up to.
        const ahead = schoolDays.filter((d) => d >= firstToCome);
        // The days named start there too, so they and the count cover the same days; a leave whose days are all gone
        // by (its last day today, once today is marked) keeps its own first day.
        const start = from! > firstToCome ? from! : firstToCome;
        const shown = start > to! ? from! : start;
        const closed: string[] = [];
        for (let day = start; day <= to!; day = addDays(day, 1)) if (!schoolDays.includes(day)) closed.push(inWords(day));
        thisLeave = {
          days: shown === to ? inWords(shown) : `${inWords(shown)} to ${inWords(to!)}`,
          schoolDays: ahead.length,
          ...(closed.length > 0 ? { notSchoolDays: closed } : {}),
          whatItDoes: rules.rules.length === 0 ? [] : ruleWords.length > 0 ? ruleWords : [why],
          ...(inside.length > 0 ? { testsInside: lines[lines.length - 1], missedTest: W.missedTest } : {}),
          note: W.only,
        };
      }

      if (rules.rules.length === 0) {
        return {
          output: { child: c.name, noRule: W.noRule(name), ...(thisLeave ? { thisLeave } : {}), onTheirPage: W.onPage(name) },
          line: `No rule for ${c.name}`,
          links,
        };
      }
      return {
        output: {
          child: c.name,
          rules: rules.rules.map((r) => {
            const l = ruleLines(name, r);
            return { rule: l.rule, whereTheyStand: l.standing, ...(l.away ? { daysAway: l.away } : {}), ...(l.source ? { source: l.source } : {}) };
          }),
          ...(thisLeave ? { thisLeave } : {}),
          onTheirPage: W.onPage(name),
        },
        line: `${c.name} against ${rules.rules.length} ${rules.rules.length === 1 ? "rule" : "rules"}${leave ? ", with a leave" : ""}`,
        links,
      };
    },
  };
  return [tool];
}
