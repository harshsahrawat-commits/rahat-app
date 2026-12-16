/**
 * What "Leaving the school" on a child's page shows his parents (#1131).
 *
 * The leaving the office recorded wins over anything the family told: once a
 * last day is on record (the office recorded it from his page, after a phone
 * call, or from the family's own notice), the part says so with that day and
 * offers no form and no Take back. Before that, a notice still standing shows
 * with Take back, and with none, the form to tell the school.
 *
 * `recordedLastDay` is the last day the database records for the child
 * (child_recorded_last_day(), through parent_children_display()), empty
 * while the office has recorded none.
 */

import type { FamilyLeavingNotice } from "./parent-api";

export type LeavingShows =
  | { kind: "recorded"; day: string }
  | { kind: "open"; notice: FamilyLeavingNotice }
  | { kind: "form" };

export function leavingShows(notices: FamilyLeavingNotice[], recordedLastDay: string | null): LeavingShows {
  // The newest notice still standing: open, or recorded by the office.
  const standing = notices.find((n) => n.takenBackAt === null) ?? null;
  if (recordedLastDay) return { kind: "recorded", day: recordedLastDay };
  if (standing?.settledAt) return { kind: "recorded", day: standing.settledLastDay ?? standing.lastDay };
  if (standing) return { kind: "open", notice: standing };
  return { kind: "form" };
}
