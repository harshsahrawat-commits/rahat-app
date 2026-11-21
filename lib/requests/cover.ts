/**
 * Cover: asking a colleague to take a Section's attendance (requests,
 * capability 3, R8; docs/communication.md, section 3, "Cover": "Can you
 * take 8-B's attendance today?" between a teacher and a colleague, opening
 * the register on "I'll do it" and closing the request when the register is
 * marked).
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
 * 2026), and the admin can give or take it away (#64). The picker offers
 * every colleague: whoever says "I'll do it" can take that register on that
 * day only, even if they don't normally take it, such as the principal or
 * the office (#718, the owner's decision of 10 November 2026; the database's
 * registers_i_cover(), migration 20261111020000). For a cover on a later
 * day, the register opens to them on that day.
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
    toHint: "Whoever you ask can take this register on that day once they say I'll do it.",
  },
  conversation: {
    openRegister: (section: string) => `Open ${section}'s register`,
    closesByRegister: (section: string, day: string, today: string) =>
      `Rahat closes this by itself once ${section}'s register for ${registerDay(day, today)} is taken.`,
    /** To whoever said "I'll do it" on a cover for a later day, who doesn't normally take that register. */
    opensOnTheDay: (section: string, day: string, today: string) =>
      `${section}'s register opens to you ${coverWhen(day, today)}.`,
  },
  /** On the register, for someone covering it today who doesn't normally take it. */
  covering: (section: string) =>
    `You said you'd take ${section}'s attendance today, so this register is open to you until the end of the day.`,
  /**
   * The same, for someone who covers a lesson in the Section today
   * (docs/timetable.md, "The first period's register"). It names no cause:
   * a cover request they took on may be what opened it.
   */
  coveringLesson: (section: string) => `You take a lesson in ${section} today as a substitute. Its register is open to you until the end of the day.`,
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

/**
 * Whether a cover request's recipient is offered its register: someone who
 * takes that register anyway, or, on the day itself, whoever said "I'll do
 * it" (they cover that register on that day only, #718).
 */
export function opensRegister(o: { takesIt: boolean; accepted: boolean; day: string; today: string }): boolean {
  return o.takesIt || (o.accepted && o.day === o.today);
}

/**
 * Whether "I'll do it" goes on to the register: when the person can open it
 * at once (they take it anyway, or the cover is for today). A cover for a
 * later day, taken on by someone who doesn't normally take that register,
 * stays on the conversation until the day.
 */
export function goesToRegisterOnAccept(o: { takesIt: boolean; day: string; today: string }): boolean {
  return o.takesIt || o.day === o.today;
}

/** Whether the person covers this Section's register today, from registers_i_cover()'s rows. */
export function coversToday(rows: readonly { section_id: string; day: string }[], sectionId: string, today: string): boolean {
  return rows.some((r) => r.section_id === sectionId && r.day === today);
}
