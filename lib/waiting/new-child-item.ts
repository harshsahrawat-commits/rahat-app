/**
 * A child new to the person's classes, as an item of "For your information"
 * (./information.ts): who joined, or moved into, which class and when, for
 * 30 days from the child's first day there, unless the person clears it
 * sooner (lib/school/new-in-my-classes.ts; docs/admissions.md, step 12). It
 * takes the place of the home page's "New in your classes" block (the owner,
 * 26 and 27 October 2026).
 *
 * Pure: no Supabase, no React.
 */

import { formatDate } from "@/lib/dates";
import type { NewChild } from "@/lib/school/new-in-my-classes";
import type { InfoItem } from "./information";

export const NEW_CHILD_COPY = {
  joined: (name: string, section: string) => (section ? `${name} joined ${section}` : `${name} joined the school`),
  moved: (name: string, section: string) => (section ? `${name} moved into ${section}` : `${name} moved into your class`),
  yourClass: "Your class",
  joinedOn: (date: string) => `Joined ${date}`,
  midSession: "mid-session",
  movedFrom: (from: string, date: string) => (from ? `From ${from} on ${date}` : `Moved on ${date}`),
  action: "Open the record",
} as const;

/** The item for one new child, opening their record. */
export function newChildItem(slug: string, child: NewChild): InfoItem {
  const when = formatDate(child.since);
  const how =
    child.kind === "moved"
      ? NEW_CHILD_COPY.movedFrom(child.movedFrom ?? "", when)
      : `${NEW_CHILD_COPY.joinedOn(when)}${child.midSession ? `, ${NEW_CHILD_COPY.midSession}` : ""}`;
  return {
    // The day as well as the child: a later move into another of the person's
    // classes is new news, not the one they cleared.
    key: `new-child:${child.studentId}:${child.kind}:${child.since}`,
    what: (child.kind === "moved" ? NEW_CHILD_COPY.moved : NEW_CHILD_COPY.joined)(child.name, child.sectionLabel),
    detail: [child.yourClass ? NEW_CHILD_COPY.yourClass : null, how].filter(Boolean).join(" · "),
    arrivedAt: child.arrivedAt,
    href: `/${slug}/students/${child.studentId}`,
    action: NEW_CHILD_COPY.action,
  };
}
