/**
 * A child on leave on the day of a test, in the "For your information" of
 * the test's teacher (./information.ts; docs/children-leave.md): "Aarav will
 * be away for your Maths unit test on 21 November", with the reason and the
 * teller's words, or "Reason not given yet" (the owner, 22 November 2026: the
 * test's teacher reads the parent's words and a summary, the reason's kind).
 *
 * The rows come from my_tests_children_on_leave() (migration
 * 20261122060000), which holds only the tests from today on of the groups
 * the person teaches, so an item leaves on its own once its test is past.
 * When the reason comes later the item comes back with it, under a key of its
 * own, so a teacher who cleared the first still hears why. Whether a retest
 * is offered is each school's own rule, set in its onboarding week, and not
 * Rahat's to say here.
 *
 * Pure: no Supabase, no React.
 */

import { REASON_WORDS, isLeaveReason, leaveDays } from "@/lib/children-leave/leave";
import { firstNameOf } from "@/lib/requests/absence";
import { dayNoYearInWords } from "@/lib/school/dates";
import type { InfoItem } from "./information";

/** A child on leave on a test's day, as the news reads it. */
export type TestLeave = {
  assessmentId: string;
  testName: string;
  conductedOn: string;
  leaveId: string;
  childName: string;
  startsOn: string;
  endsOn: string;
  reason: string | null;
  /** The words told with the leave. */
  note: string | null;
  /** The words given with a reason that came later. */
  reasonNote: string | null;
  toldAt: string;
  reasonGivenAt: string | null;
};

export const TEST_LEAVE_NEWS = {
  away: (child: string, test: string, day: string) => `${child} will be away for your ${test} on ${day}`,
  reasonLater: "Reason not given yet",
  awayDays: (days: string) => `Away ${days}`,
  action: "See the test",
} as const;

const N = TEST_LEAVE_NEWS;

/**
 * The reason and the words in one line: "Unwell: fever since last night", or
 * "Reason not given yet: fever since last night, will confirm later" while
 * the reason is still to come, so the teller's words are never dropped.
 */
function reasonLine(t: TestLeave): string {
  const reason = t.reason === null ? N.reasonLater : isLeaveReason(t.reason) ? REASON_WORDS[t.reason] : REASON_WORDS.other;
  const words = [t.note, t.reasonNote].filter((w): w is string => !!w && w.trim() !== "").join("; ");
  return words ? `${reason}: ${words}` : reason;
}

/** The items for the children on leave on the days of the person's tests. */
export function testLeaveItems(slug: string, rows: readonly TestLeave[]): InfoItem[] {
  return rows.map((t) => {
    const later = t.reasonGivenAt !== null;
    const day = dayNoYearInWords(t.conductedOn) ?? t.conductedOn;
    const days = leaveDays(t.startsOn, t.endsOn);
    return {
      key: `test-leave:${t.assessmentId}:${t.leaveId}${later ? ":reason" : ""}`,
      what: N.away(firstNameOf(t.childName) || "A child", t.testName, day),
      detail: `${reasonLine(t)} · ${N.awayDays(days)}`,
      arrivedAt: later ? t.reasonGivenAt! : t.toldAt,
      href: `/${slug}/marks/tests/${t.assessmentId}`,
      action: N.action,
    };
  });
}
