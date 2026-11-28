/**
 * Late work between staff (the owner, 27 November 2026, proposal 5a;
 * docs/communication.md, "Late work moves up the line"; migration
 * 20261128100000_late_work_moves_up.sql).
 *
 * Work one member of staff asked of another with a needed-by day does not
 * close itself after seven quiet days, as other conversations do: once late it
 * reminds whoever has it, then reaches the one above them, then the principal,
 * and it stays open until it is done, declined or taken back. The database
 * decides which requests these are (request_is_dated_work()); this is the same
 * rule for a screen, so a conversation's page never promises that Rahat will
 * close one.
 *
 * Pure: no Supabase, no React.
 */

import type { RequestSummary } from "./read";

/** The words late work's screens use. */
export const LATE_WORK_WORDS = {
  /** Under a dated piece of work's title, in place of the day Rahat would close it. */
  staysOpen: "Rahat keeps this open until it's done, declined or taken back.",
} as const;

/**
 * Whether a request is dated work between staff: a member of staff asked it,
 * with a needed-by day, of a member of staff, a department or the office, and
 * it is not a substitution request, which its register closes. The same rule
 * as request_is_dated_work() in the database.
 */
export function isDatedWork(r: Pick<RequestSummary, "askerKind" | "neededBy" | "closesBy" | "recipient">): boolean {
  return (
    r.askerKind === "staff" &&
    r.neededBy !== null &&
    r.closesBy === null &&
    r.recipient !== null &&
    (r.recipient.kind === "staff" || r.recipient.kind === "office" || r.recipient.kind === "department")
  );
}
