/**
 * Today's register as an item in "Waiting for you": one for each Section the
 * person is Class teacher of, until every child placed in it is marked (the
 * owner, 26 October 2026: routine work belongs in the list, the day's
 * register among it). It is due today, so it counts in the bell.
 *
 * A day outside the Section's session has no register, and neither does a
 * day the school is closed for the Section's Class: a holiday or break, a
 * Saturday off or a Sunday, by the school's calendar (lib/calendar/days.ts).
 * Until the session has a calendar, only Sundays are off and Saturdays count,
 * because many schools work them (the owner, 28 October 2026). The register
 * page itself stays open on any day (lib/attendance/register.ts).
 *
 * Pure: no Supabase, no React.
 */

import type { WaitingItem } from "./items";

export type RegisterToday = {
  sectionId: string;
  /** "8-B". */
  label: string;
  /** Children placed in the Section today. */
  children: number;
  /** How many of them are marked today. */
  marked: number;
  /** The Section's session, whose days have a register. */
  session: { startsOn: string; endsOn: string } | null;
  /** Whether the school is open today for the Section's Class (lib/calendar/days.ts). */
  openToday: boolean;
};

/** Whether a YYYY-MM-DD day is a Sunday: the parent's line keeps the old rule on a day the child has no place. */
export function isSunday(iso: string): boolean {
  return new Date(`${iso}T00:00:00Z`).getUTCDay() === 0;
}

/**
 * The words of a register item: "Your class: 8-B" is the owner's heading for
 * a Class teacher's own Section (1 October 2026), kept as the item's name.
 */
export const REGISTER_ITEM_COPY = {
  what: (section: string) => `Your class: ${section}`,
  notTaken: "Today's attendance: not taken yet",
  marked: (marked: number, children: number) => `Today's attendance: ${marked} of ${children} marked`,
  action: "Take attendance",
} as const;

/** Today's register of one Section as a waiting item, or null when nothing waits. */
export function registerItem(slug: string, r: RegisterToday, today: string): WaitingItem | null {
  if (r.children === 0 || r.marked >= r.children) return null;
  if (!r.session || today < r.session.startsOn || today > r.session.endsOn) return null;
  if (!r.openToday) return null;
  return {
    key: `register:${r.sectionId}:${today}`,
    what: REGISTER_ITEM_COPY.what(r.label),
    detail: r.marked === 0 ? REGISTER_ITEM_COPY.notTaken : REGISTER_ITEM_COPY.marked(r.marked, r.children),
    dueOn: today,
    arrivedOn: today,
    arrived: null,
    urgent: false,
    href: `/${slug}/sections/${r.sectionId}/attendance`,
    action: REGISTER_ITEM_COPY.action,
  };
}
