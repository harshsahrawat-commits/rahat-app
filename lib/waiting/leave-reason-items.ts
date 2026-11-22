/**
 * A parent's "Waiting for you" while a leave they or the school told on its
 * first day still waits for its reason: "Tell the school why Aarav is away"
 * (docs/children-leave.md; the owner, 22 November 2026: "they can even take
 * the leave the same day and give the reason later"). It opens "Leave" on
 * the child's page, where "Give the reason" sits on the leave. Not Urgent,
 * and nothing to clear: giving the reason, or taking the leave back, takes it
 * away.
 *
 * Pure: no Supabase, no React.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { CHILD_LEAVE_WORDS, leaveDays, waitsForReason, type ChildLeave } from "@/lib/children-leave/leave";
import { firstNameOf } from "@/lib/requests/absence";
import type { WaitingItem } from "./items";

/** Where a child's leave is on the parent's side: "Leave" on the child's page. */
export function leaveHref(studentId: string): string {
  return `/parent/children/${encodeURIComponent(studentId)}#leave`;
}

/** One item for each of the child's leaves that still waits for its reason. */
export function leaveReasonWaiting(child: { id: string; fullName: string }, leaves: readonly ChildLeave[]): WaitingItem[] {
  const first = firstNameOf(child.fullName) || child.fullName;
  return leaves.filter(waitsForReason).map((l) => ({
    key: `child-leave-reason:${l.id}`,
    what: CHILD_LEAVE_WORDS.parent.whyWaiting(first),
    detail: CHILD_LEAVE_WORDS.away(leaveDays(l.startsOn, l.endsOn)),
    dueOn: null,
    arrivedOn: todayInIndia(new Date(l.toldAt)),
    // Rahat's own reminder: it does not count in the bell as something a person sent.
    arrived: null,
    urgent: false,
    href: leaveHref(child.id),
    action: CHILD_LEAVE_WORDS.giveReason,
  }));
}
