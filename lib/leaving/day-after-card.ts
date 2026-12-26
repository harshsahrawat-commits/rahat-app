/**
 * The day-after card (the leaving plan, L14; Part 6, decision 4 (a) and
 * check 5; the answer key approved by Harsh on 3 December 2026): the day after
 * a member of staff's last day, anything still pointing at them becomes one
 * card in the admin's "Waiting for you"; ignored, it reaches the principal
 * too, as late work moves up the line. The database decides who has a card,
 * from when, and how many things it counts (leaver_cards(), migration
 * 20261203120000); this file only puts a card and the leaver's page into
 * words. The same holds for anyone on the staff, a Finance accountant as much
 * as a teacher (Harsh, 3 December 2026).
 *
 * Never monitoring: one card for each leaver, with a count, and no list of
 * who left or what for the principal, who gets "Ask admin" in place of the
 * admin's page.
 *
 * Pure: no Supabase, no React.
 */

import { dayInWords } from "@/lib/school/dates";
import type { StudentGroupKind } from "@/lib/school/student-groups";
import type { WaitingItem } from "@/lib/waiting/items";

/** One row of leaver_cards(). */
export type LeaverCardRow = {
  staff_id: string;
  name: string | null;
  left_on: string;
  things: number;
  reached_as: string;
  reached_on: string;
};

const SOMEONE = "A member of staff";
/** The same, in the middle of a sentence ("Ask the admin about a member of staff"). */
export const SOMEONE_INSIDE = "a member of staff";
const day = (iso: string) => dayInWords(iso) ?? iso;
const things = (n: number) => (n === 1 ? "1 thing still points" : `${n} things still point`);
/** A name that opens a sentence ("the Office" → "The Office"). */
const opening = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const DAY_AFTER_WORDS = {
  /** "Sunita Gupta left on 31 December 2026: 2 things still point at them". */
  what: (name: string, leftOn: string, count: number) => `${name} left on ${day(leftOn)}: ${things(count)} at them`,
  detail: {
    admin: "Nobody has taken them on yet. Give each to someone on their page.",
    principal: "Nobody has taken them on yet, and the admin has had it since the day after their last day.",
  },
  open: "Their page",
  ask: "Ask admin",
  /** On the leaver's page in School set-up. */
  heading: (name: string, count: number) => `${count === 1 ? "1 thing still points" : `${count} things still point`} at ${name}`,
  intro:
    "Their last day has passed and nobody has taken these on. Until someone does, they stay here and on the admin's Waiting for you, and the principal is told too after a while, as with late work.",
  /** "Ask admin" from the principal's card (app/[school]/messages/new, ?leaver=). */
  compose: {
    back: "← Waiting for you",
    heading: (name: string) => `Ask the admin about ${name}`,
    intro: (name: string, leftOn: string, count: number) =>
      `${opening(name)} left on ${day(leftOn)}, and ${things(count)} at them that nobody has taken on. The admin gives each to someone in School set-up.`,
    title: (name: string) => `After ${name} left`,
    toLegend: "Which admin?",
    toHint: "Whoever keeps your school's set-up in Rahat.",
    none: "Your school has no admin on Rahat yet, and only an admin can give these to someone in School set-up.",
    other: "New message",
  },
} as const;

/** The leaver's page in School set-up, at what still points at them. */
export function leaverPageHref(slug: string, staffId: string): string {
  return `/${slug}/admin/staff/${staffId}#still-pointing`;
}

/** "Ask admin" about one leaver, from the principal's card. */
export function askAboutLeaverHref(slug: string, staffId: string): string {
  return `/${slug}/messages/new?leaver=${encodeURIComponent(staffId)}`;
}

/** One card for "Waiting for you": the admin's opens the leaver's page; the principal's asks the admin. */
export function leaverCardItem(slug: string, row: LeaverCardRow): WaitingItem {
  const w = DAY_AFTER_WORDS;
  const admin = row.reached_as === "admin";
  return {
    key: `leaver:${row.staff_id}`,
    what: w.what(row.name?.trim() || SOMEONE, row.left_on, row.things),
    detail: admin ? w.detail.admin : w.detail.principal,
    dueOn: null,
    arrivedOn: row.reached_on,
    arrived: "Reached you",
    urgent: false,
    href: admin ? leaverPageHref(slug, row.staff_id) : askAboutLeaverHref(slug, row.staff_id),
    action: admin ? w.open : w.ask,
  };
}

/** One thing still pointing at a leaver, with names already read (leaver_loose_ends()). */
export type LooseEnd =
  | { kind: "lesson"; lesson: string }
  | { kind: "classTeacher"; section: string }
  /** A house, a club or a team nobody else has been in charge of since (migration 20261223190000). */
  | { kind: "studentGroup"; name: string; of: StudentGroupKind }
  | { kind: "head"; dept: string }
  | { kind: "job"; title: string; dept: string }
  | { kind: "substitution"; lesson: string; on: string }
  | { kind: "signature"; title: string }
  | { kind: "files" };

/** The order the page lists them in: what they taught and held, then what is dated, then the rest. */
export const LOOSE_ORDER: readonly LooseEnd["kind"][] = ["lesson", "classTeacher", "studentGroup", "head", "job", "substitution", "signature", "files"];

/** One line of the page's list: what it is, and what the admin can do. */
export function looseLine(item: LooseEnd): { what: string; then: string } {
  switch (item.kind) {
    case "lesson":
      return {
        what: `${item.lesson}, which they taught`,
        then: "Nobody teaches it after them, so it runs only with a substitute each time: give it a teacher on the timetable.",
      };
    case "classTeacher":
      return { what: `Class teacher of ${item.section}`, then: `${opening(item.section)} has no Class teacher after them: choose one.` };
    case "studentGroup":
      return {
        what: `${item.name}, a ${item.of} they were in charge of`,
        then: "Nobody is in charge of it after them: add someone in Clubs, houses and teams, in School set-up.",
      };
    case "head":
      return { what: `Head of ${item.dept}`, then: `${opening(item.dept)} has no head after them: name one on the Departments page.` };
    case "job":
      return {
        what: `${item.title} in ${item.dept}`,
        then: `Nobody holds it after them, so its work reaches ${item.dept} as a whole: give it to someone on the Departments page.`,
      };
    case "substitution":
      return {
        what: `Substitution: ${item.lesson}, ${day(item.on)}`,
        then: "It still names them, and nobody is set to arrange another substitute for that class: give someone Substitution in Charge.",
      };
    case "signature":
      return {
        what: `“${item.title}”, waiting for their signature`,
        then: "Nobody signs it in their place: whoever sent it can withdraw it and send it to another signer.",
      };
    case "files":
      return { what: "Their working files", then: "Nobody is there to receive them: the school has no admin." };
  }
}
