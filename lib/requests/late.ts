/**
 * Late work (the owner, 27 November 2026, proposal 5a;
 * docs/communication.md, "Late work moves up the line"; migration
 * 20261128100000_late_work_moves_up.sql).
 *
 * Two kinds of conversation do not close themselves after seven quiet days, as
 * others do: work one member of staff asked of another with a needed-by day,
 * and a family's message to the office or a department that nobody has
 * answered yet. Once late, each reminds whoever has it, then reaches the one
 * above them, then the principal, and it stays open until it is answered,
 * done, declined or taken back. The database decides which requests these are
 * (request_late_from()); this is the same rule for a screen, so a
 * conversation's page never promises that Rahat will close one.
 *
 * Pure: no Supabase, no React.
 */

import type { RequestSummary } from "./read";

/** The words late work's screens use. */
export const LATE_WORK_WORDS = {
  /** Under a dated piece of work's title, in place of the day Rahat would close it. */
  staysOpen: "Rahat keeps this open until it's done, declined or taken back.",
  /** Under a family's unanswered message to the office or a department, in the same place. */
  staysOpenTillAnswered: "Rahat keeps this open until it's answered.",
} as const;

type LateFields = Pick<RequestSummary, "askerKind" | "neededBy" | "closesBy" | "recipient" | "lastMessageSide">;

/**
 * Whether a request is late work, or will be once late: work a member of
 * staff asked, with a needed-by day, of a member of staff, a department or the
 * office (never a substitution request, which its register closes); or a
 * family's message to the office or a department whose last message is still
 * the family's. The same rule as request_late_from() in the database.
 */
export function isLateWork(r: LateFields): boolean {
  if (r.closesBy !== null || r.recipient === null) return false;
  const to = r.recipient.kind;
  if (r.askerKind === "staff") return r.neededBy !== null && (to === "staff" || to === "office" || to === "department");
  return r.lastMessageSide === "asker" && (to === "office" || to === "department");
}

/** The line under an open conversation's title for late work, or null when Rahat's usual closing day applies. */
export function lateWorkLine(r: LateFields): string | null {
  if (!isLateWork(r)) return null;
  return r.askerKind === "staff" ? LATE_WORK_WORDS.staysOpen : LATE_WORK_WORDS.staysOpenTillAnswered;
}
