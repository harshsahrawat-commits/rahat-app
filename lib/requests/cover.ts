/**
 * Cover: asking a colleague to take a Section's attendance (requests,
 * capability 3, R8; docs/communication-plan.md, section 1: "Can you take
 * 8-B's attendance today?" between a teacher and a colleague, "opens the
 * register on 'I'll do it'; closes the request when the register is
 * marked").
 *
 * A cover request is something to do, sent to one colleague, about one
 * Section's register on one day, needed by that day, and it closes by the
 * register (closes_by = 'register', migration 20261110150000): Rahat's clock
 * marks it done within the hour once every child placed in the Section that
 * day has a mark (requests_upkeep(), lib/requests/clock.ts), and either side
 * may still press Done. The register's "Ask a colleague to take it" opens
 * New message as a cover request; on the conversation, the recipient's "I'll
 * do it" opens the register.
 *
 * Any teacher takes any Section's register by default (the owner, 1 October
 * 2026), and the admin can give or take it away (#64); the database can't
 * say what another person may open, so the picker offers every colleague
 * and the register itself answers the one who opens it.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { isValidISODate } from "@/lib/dates";
import { dayWithWeekday } from "@/lib/school/dates";

/** How far ahead a cover request may be for: the next two weeks. */
export const COVER_DAYS_AHEAD = 14;

/** "today", or "on Thursday, 12 November 2026": the day as a sentence says it. */
export function coverWhen(day: string, today: string): string {
  return day === today ? "today" : `on ${dayWithWeekday(day) ?? day}`;
}

/** "today", or "Thursday, 12 November 2026": the day after "the register for". */
export function registerDay(day: string, today: string): string {
  return day === today ? "today" : (dayWithWeekday(day) ?? day);
}

export const COVER_WORDS = {
  ask: "Ask a colleague to take it",
  askHint: "If you can't take it today, ask a colleague. Rahat closes the request once the register is taken.",
  title: (section: string, day: string, today: string) => `Take ${section}'s attendance ${coverWhen(day, today)}`,
  body: (section: string, day: string, today: string) => `Could you take ${section}'s attendance ${coverWhen(day, today)}?`,
  compose: {
    title: (section: string) => `Ask a colleague to take ${section}'s attendance`,
    intro: (section: string, day: string, today: string) =>
      `They see it in Messages and in their Waiting for you, and I'll do it opens the register. Rahat closes it once ${section}'s register for ${registerDay(day, today)} is taken.`,
    back: (section: string) => `Attendance, ${section}`,
    toLegend: "Who takes it?",
    toHint: "Any teacher can take a register unless the admin has changed who does.",
  },
  conversation: {
    openRegister: (section: string) => `Open ${section}'s register`,
    closesByRegister: (section: string, day: string, today: string) =>
      `Rahat closes this by itself once ${section}'s register for ${registerDay(day, today)} is taken.`,
  },
} as const;

/** Whether a day can be asked for: today, or a day in the next two weeks (needed by it, so never before today). */
export function coverDayOk(day: unknown, today: string): day is string {
  return typeof day === "string" && isValidISODate(day) && day >= today && day <= addDays(today, COVER_DAYS_AHEAD);
}

/** New message as a cover request for a Section's register on a day. */
export function coverHref(school: string, sectionId: string, day: string): string {
  return `/${school}/messages/new?register=${encodeURIComponent(sectionId)}&day=${encodeURIComponent(day)}`;
}

/** The register for a day: today's has no ?day (the register's own day buttons do the same); a day still to come opens on today's. */
export function registerHref(school: string, sectionId: string, day: string, today: string): string {
  const base = `/${school}/sections/${encodeURIComponent(sectionId)}/attendance`;
  return day < today ? `${base}?day=${encodeURIComponent(day)}` : base;
}

/** Whether the register offers "Ask a colleague to take it": today's register, with children on it and someone not marked yet. */
export function offersCover(day: string | null, today: string, marks: readonly (string | null)[]): boolean {
  return day === today && marks.length > 0 && marks.some((m) => m === null);
}
