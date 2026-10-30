/**
 * Remarks as items of "For your information" (step 1's remarks flow): a
 * parent's note that the remarks their child's teachers wrote for a
 * parent-teacher meeting were shared, one item a meeting, kept 30 days or
 * until the parent clears it. Never urgent and never waiting for them: the
 * parents review remarks at the meeting itself, and the Class teacher shares
 * them after it (the owner, 30 October 2026).
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import type { RemarkMeeting } from "@/lib/parent/remarks";
import { INFO_DAYS, type InfoItem } from "./information";

export const REMARKS_ITEM_COPY = {
  shared: (child: string) => `${child}'s remarks from the parent-teacher meeting`,
  detail: (count: number, day: string) => `${count === 1 ? "1 remark" : `${count} remarks`} · Shared ${day}`,
  read: "Read the remarks",
} as const;

const COPY = REMARKS_ITEM_COPY;

/** A parent's notes about one child's remarks: one for each meeting's, shared in the last 30 days. */
export function remarkItems(
  child: { id: string; fullName: string },
  meetings: readonly RemarkMeeting[],
  today: string,
): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return meetings.flatMap((m) => {
    if (istDayOf(m.sharedAt) < first) return [];
    return [
      {
        // The child as well as the share: twins in one Section are shared in the same moment.
        key: `remarks:${child.id}:${m.sharedAt}`,
        what: COPY.shared(child.fullName),
        detail: COPY.detail(m.remarks.length, formatDate(istDayOf(m.sharedAt))),
        arrivedAt: m.sharedAt,
        href: `/parent/children/${encodeURIComponent(child.id)}#remarks`,
        action: COPY.read,
      },
    ];
  });
}
