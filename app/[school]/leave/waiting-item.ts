/**
 * The item in "Waiting for you" for whoever approves leave: one for each
 * application waiting for their decision ("Mrs Sharma asks for leave",
 * "Casual leave, 20 to 21 November"), due on its first day, so it shows
 * "Due tomorrow" when the decision is late. It is in the list from the day it
 * arrived and enters the bell about two days before the leave starts, like
 * every other dated item (the owner, 5 December 2026, audit F-134); until then
 * the application waits on the Leave page's "To decide". It opens that page,
 * and goes once anyone decides or she takes it back, so it is never cleared by
 * hand. Read by readLeaveToDecide() in ./read.ts.
 *
 * Pure: no Supabase, no React.
 */

import { datesInWords } from "@/lib/leave/view";
import type { WaitingItem } from "@/lib/waiting/items";
import { LEAVE_COPY } from "./copy";
import type { LeaveToDecide } from "./read";

/** India's day of a moment: "2026-11-17". */
const indianDay = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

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
    href: `/${slug}/leave#decide`,
    action: w.action,
  }));
}
