/**
 * A child's visit to the medical room, in words: why he came, how it ended,
 * and the lines the Medical room page, the child's page, the Class teacher's
 * "For your information" and the family's page show (Harsh, 22 December 2026:
 * "Let's build medical room and library"). One home, so every reader is told
 * the same thing in the same words.
 *
 * The rows are medical_visits (migration 20261223200000), whose checks hold
 * the same reasons and endings as the lists here; a test on a real Postgres
 * compares the two (supabase/rls.integration.test.ts).
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { isValidISODate } from "@/lib/dates";
import { markTime } from "@/lib/waiting/child-attendance";

/** Why a child came, in the order the buttons stand: the commonest first. */
export const VISIT_REASONS = ["fever", "headache", "stomach_ache", "injury", "breathing", "regular_medicine", "unwell", "other"] as const;
export type VisitReason = (typeof VISIT_REASONS)[number];

export const REASON_WORDS: Record<VisitReason, string> = {
  fever: "Fever",
  headache: "Headache",
  stomach_ache: "Stomach ache",
  injury: "Injury",
  breathing: "Breathing trouble",
  regular_medicine: "Regular medicine",
  unwell: "Feeling unwell",
  other: "Other",
};

/** How a visit ends. */
export const VISIT_OUTCOMES = ["back_to_class", "sent_home"] as const;
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];

export const isVisitReason = (v: unknown): v is VisitReason => (VISIT_REASONS as readonly unknown[]).includes(v);
export const isVisitOutcome = (v: unknown): v is VisitOutcome => (VISIT_OUTCOMES as readonly unknown[]).includes(v);

const OUTCOME_WORDS: Record<VisitOutcome, string> = { back_to_class: "Back to class", sent_home: "Sent home" };

export const VISIT_COPY = {
  stillHere: "Still in the medical room",
  /** A visit of an earlier day that nobody finished. */
  neverFinished: "Not finished",
  endedAt: (how: string, time: string) => `${how}, ${time}`,
  wrongEntry: "Wrong entry",
  wrongEntryBy: (name: string, when: string) => `Wrong entry, marked by ${name}, ${when}`,
  finishedBy: (name: string) => `Finished by ${name}`,
  notTold: "Not told to the family",
  /** A private visit whose child went home: the family knows that much. */
  toldWithoutReason: "The family is told without the reason",
  /** The same visit once it is a wrong entry: they were told he went home, then that it was a mistake. */
  knowsMistakeOnly: "The family knows it was a mistake, not the reason",
} as const;

/** "Headache", "Injury: fell in the corridor", and for "Other" only what was written. */
export function reasonLine(reason: string | null, details: string | null): string {
  const words = isVisitReason(reason) ? REASON_WORDS[reason] : null;
  const more = details?.trim() || null;
  if (reason === "other") return more ?? REASON_WORDS.other;
  return [words, more].filter(Boolean).join(": ");
}

/** "Back to class, 10:55 am", "Sent home" with no time known, or that he is still there. */
export function endingLine(visit: { outcome: string | null; left_at: string | null; came_at: string }, today: string): string {
  if (!isVisitOutcome(visit.outcome)) return dayInIndia(visit.came_at) === today ? VISIT_COPY.stillHere : VISIT_COPY.neverFinished;
  const time = markTime(visit.left_at);
  return time ? VISIT_COPY.endedAt(OUTCOME_WORDS[visit.outcome], time) : OUTCOME_WORDS[visit.outcome];
}

/**
 * What everyone but the medical room reads while nobody has written how
 * today's visit ended. Never "Still in the medical room", which the medical
 * room's own page says: when the nurse forgets to finish a visit, a mother
 * would read that in the evening with the child at home beside her, and a
 * Class teacher with him back at his desk.
 */
export const NOT_ENDED = "Not yet marked as back in class or sent home";

/** endingLine() for those readers, on a home page or the child's page. */
export function endingElsewhere(visit: Parameters<typeof endingLine>[0], today: string): string {
  return !isVisitOutcome(visit.outcome) && dayInIndia(visit.came_at) === today ? NOT_ENDED : endingLine(visit, today);
}

/**
 * What the family hears of a visit, when that is less than this reader sees;
 * null when it is all of it. Of a wrong entry they read that it was a mistake,
 * unless they never heard of the visit: then nobody should mention it to them,
 * nor the reason of a private one whose child went home. The Class teacher's
 * line sends her to the child's page for this (lib/waiting/medical-visit-item.ts).
 */
export function familyLine(visit: { told_family: boolean; outcome: string | null; in_error_at: string | null }): string | null {
  if (visit.told_family) return null;
  if (visit.outcome !== "sent_home") return VISIT_COPY.notTold;
  return visit.in_error_at ? VISIT_COPY.knowsMistakeOnly : VISIT_COPY.toldWithoutReason;
}

/** "Finished by Ms Thomas", when it was not the one who wrote the visit: what was given may be hers. */
export function finishedByLine(visit: { written_by_name: string; finished_by_name: string | null }): string | null {
  return visit.finished_by_name && visit.finished_by_name !== visit.written_by_name ? VISIT_COPY.finishedBy(visit.finished_by_name) : null;
}

/** The day in India a moment falls on, YYYY-MM-DD. */
export function dayInIndia(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

/** The moment "10:40" stands for on a day in India, or null for no time at all; undefined when it is not a time. */
export function momentOn(day: string, clock: unknown): string | null | undefined {
  if (clock === null || clock === undefined || clock === "") return null;
  if (typeof clock !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return undefined;
  return `${day}T${clock}:00+05:30`;
}

/** The day a page shows: the one asked for, when it is a real day that has come; else today. */
export function dayShown(asked: unknown, today: string): string {
  return typeof asked === "string" && isValidISODate(asked) && asked <= today ? asked : today;
}

/** The days either side; no later day than today. */
export function daysAround(day: string, today: string): { before: string; after: string | null } {
  return { before: addDays(day, -1), after: day < today ? addDays(day, 1) : null };
}

/** How many came and how they stand, wrong entries left out: "6 visits, 1 not finished, 2 sent home". */
export function dayCount(visits: readonly { outcome: string | null; in_error_at: string | null }[]): string {
  const real = visits.filter((v) => !v.in_error_at);
  if (real.length === 0) return "No visits";
  const open = real.filter((v) => !v.outcome).length;
  const home = real.filter((v) => v.outcome === "sent_home").length;
  return [
    `${real.length} ${real.length === 1 ? "visit" : "visits"}`,
    open > 0 ? `${open} not finished` : null,
    home > 0 ? `${home} sent home` : null,
  ]
    .filter(Boolean)
    .join(", ");
}
