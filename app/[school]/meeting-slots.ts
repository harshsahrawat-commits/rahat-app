/**
 * The signed-in member of staff's meetings and classes still to end today at
 * the school in the address (lib/my-calendar/soon.ts), for the bar ten
 * minutes before (components/app/MeetingSoonBar.tsx, in ./layout.tsx) and
 * for "Waiting for you" (./waiting.ts). Cached per request, so both share
 * one read of staff_meetings() (./calendar/meeting-reads.ts), made at one
 * moment: `readAt`, which the bar counts from, so the browser's own clock
 * never decides when a meeting shows.
 */

import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { staffSlots, type MeetingSlot } from "@/lib/my-calendar/soon";
import { staffForPage } from "@/lib/school/staff-actor";
import { readStaffMeetings } from "./calendar/meeting-reads";

export type StaffMeetingSlots = {
  slots: MeetingSlot[];
  /** The moment they were read, as the server's clock had it. */
  readAt: string;
  /** Today in India at that moment. */
  today: string;
};

/** Today's meetings still to end, or null when the person is not staff of the school. */
export const staffMeetingSlots = cache(async (slug: string): Promise<StaffMeetingSlots | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const now = new Date();
  const today = todayInIndia(now);
  const meetings = await readStaffMeetings(actor);
  return { slots: staffSlots(meetings, today, now), readAt: now.toISOString(), today };
});
