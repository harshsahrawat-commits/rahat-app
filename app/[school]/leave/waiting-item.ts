/**
 * The item in "Waiting for you" for whoever approves leave: one for each
 * application waiting for their decision ("Mrs Sharma asks for leave",
 * "Casual leave, 20 to 21 November"), due on its first day, so it shows
 * "Due tomorrow" when the decision is late, and in the bell from the day it
 * arrived however far ahead the leave is. It opens "To decide" on the Leave
 * page, and goes once anyone decides or she takes it back, so it is never
 * cleared by hand. Read by readLeaveToDecide() in ./read.ts.
 *
 * Pure: no Supabase, no React.
 */

import { datesInWords } from "@/lib/leave/view";
import type { WaitingItem } from "@/lib/waiting/items";
import { LEAVE_COPY } from "./copy";
import type { LeaveToDecide } from "./read";

/** India's day of a moment: "2026-11-17". */
const indianDay = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

/** More than the longest an application can wait ahead (a year), so the bell shows it from the day it arrived. */
const ALWAYS_IN_THE_BELL = 400;

export function leaveWaitingItems(slug: string, items: readonly Pick<LeaveToDecide, "id" | "name" | "typeName" | "startsOn" | "endsOn" | "half" | "appliedAt">[]): WaitingItem[] {
  const w = LEAVE_COPY.waiting;
  return items.map((l) => ({
    key: `leave:${l.id}`,
    what: w.what(l.name),
    detail: w.detail(l.typeName, datesInWords(l.startsOn, l.endsOn, l.half)),
    dueOn: l.startsOn,
    arrivedOn: indianDay(l.appliedAt),
    arrived: "Applied",
    urgent: false,
    startsBefore: ALWAYS_IN_THE_BELL,
    href: `/${slug}/leave#decide`,
    action: w.action,
  }));
}
