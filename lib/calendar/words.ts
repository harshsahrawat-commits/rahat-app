/**
 * The school calendar's words that more than one surface says: the five kinds
 * of day, the Saturdays a school opens, and why the school is closed on a day
 * ("Diwali break", "Second Saturday", "Sunday"). School set-up's Calendar
 * page, the register, the staff and parent School calendar pages and the
 * parent's line on a closed day read them here, so each says the same.
 *
 * Pure: no Supabase, no React.
 */

import type { DayAnswer, DayKind, Saturdays } from "./days";

/** A kind of day, as a label: "Holiday or break". */
export const KIND_LABEL = {
  closed: "Holiday or break",
  open: "Working day",
  exam: "Exam week",
  ptm: "PTM",
  event: "Event",
} as const satisfies Record<DayKind, string>;

/** A school's Saturdays inside a sentence: "Saturdays: second and fourth Saturdays off". */
export const SATURDAYS_SHORT = {
  all: "every Saturday",
  none: "no Saturdays",
  second_fourth_off: "second and fourth Saturdays off",
  first_third_off: "first and third Saturdays off",
} as const satisfies Record<Saturdays, string>;

const ORDINAL = ["First", "Second", "Third", "Fourth", "Fifth"] as const;

/** Why the school is closed on a day, by its calendar (lib/calendar/days.ts); null on a school day. */
export function closedWhy(answer: DayAnswer): string | null {
  if (answer.open) return null;
  if (answer.why === "day") return answer.day.name;
  if (answer.why === "saturday_off") return `${ORDINAL[answer.saturday - 1] ?? "A"} Saturday`;
  return "Sunday";
}
