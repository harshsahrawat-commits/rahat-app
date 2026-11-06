/**
 * The signed-in member of staff's due reminders at the school in the
 * address, and when the next one is due (lib/reminders/read.ts), for the bar
 * across the top of every page (components/app/ReminderBar.tsx) and for
 * "Waiting for you" and the bell (./waiting.ts). Cached per request, so the
 * layout and the list share one read, made at one moment: `readAt`, which
 * the bar counts from to the next one's time, so the browser's own clock
 * never decides when a reminder shows.
 */

import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { readDueReminders, type DueReminders } from "@/lib/reminders/read";
import { staffForPage } from "@/lib/school/staff-actor";

export type StaffReminders = DueReminders & {
  /** The moment they were read, as the server's clock had it. */
  readAt: string;
  /** Today in India at that moment. */
  today: string;
};

/** The person's due reminders at the school in the address, or null when they are not its staff. */
export const staffReminders = cache(async (slug: string): Promise<StaffReminders | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const now = new Date();
  const read = await readDueReminders(actor.supabase, actor.schoolId, now);
  return { ...read, readAt: now.toISOString(), today: todayInIndia(now) };
});
