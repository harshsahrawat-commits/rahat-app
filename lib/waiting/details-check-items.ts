/**
 * A parent's "Waiting for you" while a child's details wait for the family:
 * "Check Aarav's details", when they are Unconfirmed since the session began
 * or the school last asked, or when the school asked the family to check one
 * detail (the families plan, P5, reading 4; check 6 and 7). It opens Details on
 * the child's page, where "Confirm" sits. Not Urgent, and nothing to clear:
 * confirming takes it away. Unconfirmed blocks nothing.
 *
 * Pure: no Supabase, no React.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { firstNameOf } from "@/lib/requests/absence";
import { checkLabel, isDue, type Confirmation, type DetailCheck } from "@/lib/parent/confirmation";
import type { WaitingItem } from "./items";

export const DETAILS_CHECK_WORDS = {
  what: (first: string) => `Check ${first}'s details`,
  askedFor: (reason: string) => `The school asked for: ${reason}`,
  toCheck: (labels: string[]) => `To check: ${labels.join(", ")}`,
  action: "Check",
};

/** Where a child's details are on the parent's side: "Details" on the child's page. */
export function detailsHref(studentId: string): string {
  return `/parent/children/${encodeURIComponent(studentId)}#details`;
}

/** One item while the child's details wait for the family, or none. */
export function detailsCheckWaiting(
  child: { id: string; fullName: string },
  confirmation: Confirmation | null,
  checks: readonly DetailCheck[],
  today: string,
): WaitingItem[] {
  if (!confirmation) return [];
  const unconfirmed = isDue(confirmation);
  if (!unconfirmed && checks.length === 0) return [];
  const first = firstNameOf(child.fullName) || child.fullName;
  // The newest reason it waits: the latest ask to check, or the time a confirmation fell due.
  const times = [...checks.map((c) => c.askedAt), ...(unconfirmed && confirmation.neededSince ? [confirmation.neededSince] : [])];
  const newest = times.filter((t) => !Number.isNaN(new Date(t).getTime())).sort().at(-1);
  const detail =
    checks.length > 0
      ? DETAILS_CHECK_WORDS.toCheck([...new Set(checks.map((c) => checkLabel(c.field)))])
      : confirmation.reason
        ? DETAILS_CHECK_WORDS.askedFor(confirmation.reason)
        : null;
  return [
    {
      key: `child-details-check:${child.id}`,
      what: DETAILS_CHECK_WORDS.what(first),
      detail,
      dueOn: null,
      arrivedOn: newest ? todayInIndia(new Date(newest)) : today,
      // Rahat's own reminder, as the school's ask: it does not count in the bell as something a person sent.
      arrived: null,
      urgent: false,
      href: detailsHref(child.id),
      action: DETAILS_CHECK_WORDS.action,
    },
  ];
}
