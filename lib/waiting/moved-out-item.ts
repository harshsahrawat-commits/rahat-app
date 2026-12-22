/**
 * A child moving out of the person's class to another Section of the Class,
 * as an item of "For your information" (./information.ts; docs/build-plan.md,
 * 4.1): who moves, to which Section, and from which day, for the Class
 * teacher of the Section they leave (lib/school/moved-out-of-my-class.ts).
 * It says "moves" until the first day and "moved" from it.
 *
 * Pure: no Supabase, no React.
 */

import { formatDate } from "@/lib/dates";
import type { MovedOutChild } from "@/lib/school/moved-out-of-my-class";
import type { InfoItem } from "./information";

export const MOVED_OUT_COPY = {
  moves: (name: string, to: string) => (to ? `${name} moves to ${to}` : `${name} moves to another Section`),
  moved: (name: string, to: string) => (to ? `${name} moved to ${to}` : `${name} moved to another Section`),
  yourClass: (from: string) => (from ? `Your class ${from}` : "Your class"),
  from: (date: string) => `From ${date}`,
  action: "Open record",
} as const;

/** The item for one child moving out, opening their record. */
export function movedOutItem(slug: string, child: MovedOutChild, today: string): InfoItem {
  return {
    // The first day as well as the child: a later move out of another of the person's classes is new news.
    key: `moved-out:${child.studentId}:${child.firstDay}`,
    what: (child.firstDay > today ? MOVED_OUT_COPY.moves : MOVED_OUT_COPY.moved)(child.name, child.toLabel),
    detail: [MOVED_OUT_COPY.yourClass(child.fromLabel), MOVED_OUT_COPY.from(formatDate(child.firstDay))].join(" · "),
    arrivedAt: child.arrivedAt,
    href: `/${slug}/students/${child.studentId}`,
    action: MOVED_OUT_COPY.action,
  };
}
