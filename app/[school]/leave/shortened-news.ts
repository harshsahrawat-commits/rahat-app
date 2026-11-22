/**
 * "For your information" for whoever arranges her substitutions, when her
 * leave's last day was brought forward (docs/leave.md, "Coming back early";
 * change_leave_last_day(), migration 20261122020000): "Mrs Sharma's leave
 * now ends early, on Friday 12 February", with the day it was to run until,
 * that the substitutions after its new last day are called off, and who
 * changed it when it was not she. It names her last day of leave, never the
 * day after, which may be one the school is closed. An in-charge reads absences, never her
 * leave, so this is read from the absence's own record of being shortened
 * (./plan-read.ts, readShortenedIArrange). Her approver and she herself read
 * it from the leave (./info-items.ts), and the colleagues holding her
 * classes from the plan (./plan-news.ts). Someone who also approves her
 * leave already reads that she changed it, there, so is not told twice.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/calendar/days";
import { dayInWords } from "@/lib/leave/view";
import type { InfoItem } from "@/lib/waiting/information";
import { LEAVE_COPY } from "./copy";
import type { LeaveNewsRow } from "./info-items";

/** One absence of a leave whose last day was brought forward. */
export type ShortenedRow = {
  absenceId: string;
  staffId: string;
  /** Her name. */
  name: string;
  /** Its last day now, and the last day it had before it was first brought forward. */
  endsOn: string;
  endsOnWas: string;
  shortenedAt: string;
  /** Whoever changed it when it was not she herself, by name. */
  byName: string | null;
};

const I = LEAVE_COPY.info;

/**
 * One line for each, keyed by its new last day, so a second change is news
 * again. `approved` is the leave news of the people whose leave the person
 * approves (./info-items.ts, approverLeaveNews): a change she made herself
 * is told there already.
 */
export function shortenedNews(
  slug: string,
  rows: readonly ShortenedRow[],
  approved: readonly Pick<LeaveNewsRow, "staffId" | "backOn" | "endedBy">[] = [],
): InfoItem[] {
  const told = new Set(approved.filter((l) => l.backOn !== null && l.endedBy === l.staffId).map((l) => `${l.staffId}:${l.backOn}`));
  return rows
    .filter((r) => !told.has(`${r.staffId}:${addDays(r.endsOn, 1)}`))
    .map(toItem(slug));
}

const toItem =
  (slug: string) =>
  (r: ShortenedRow): InfoItem => ({
    key: `leave-shortened:${r.absenceId}:${r.endsOn}`,
    what: I.shortened(r.name, dayInWords(r.endsOn)),
    detail: I.shortenedDetail(dayInWords(r.endsOnWas), r.byName),
    arrivedAt: r.shortenedAt,
    href: `/${slug}/cover`,
    action: I.openSubstitution,
  });
