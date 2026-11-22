/**
 * A child's leave on the register (docs/children-leave.md, "The register"):
 * what the register offers for a child whose family told the school they are
 * away on the day. Rahat never changes or saves a mark by itself: an unmarked
 * child gets "Approved leave" ready for the teacher to save, and a child
 * already marked absent gets "Change today's mark to Approved leave". A child
 * marked present or on leave is left as the teacher marked them.
 *
 * A leave is a run of dates, so it can hold a Sunday or a holiday. On a day
 * the school is closed nothing is offered for a child not marked yet: saving
 * a leave mark there would count a day nobody took the register. An absence
 * marked on such a day (the class came in) can still be changed.
 *
 * Pure: no Supabase, no React.
 */

import type { AttendanceStatus } from "@/lib/attendance/register";
import { firstNameOf } from "@/lib/requests/absence";

/** What the register offers for one child on a day: saving Approved leave, changing an absence to it, or nothing. */
export type LeaveOffer = "save" | "change" | null;

export function leaveOffer(onLeave: boolean, status: AttendanceStatus | null, schoolOpen = true): LeaveOffer {
  if (!onLeave) return null;
  if (status === null) return schoolOpen ? "save" : null;
  return status === "absent" ? "change" : null;
}

/** The children the register can save Approved leave for in one press: on leave and not marked yet, in the register's order; none on a closed day. */
export function leaveToSave<T extends { onLeave: boolean; status: AttendanceStatus | null }>(rows: readonly T[], schoolOpen = true): T[] {
  return rows.filter((r) => leaveOffer(r.onLeave, r.status, schoolOpen) === "save");
}

/**
 * How the register names children in its sentences ("Aarav and Riya are on
 * leave today", "say 'Aarav on leave'"): by first name, unless another child
 * of the roster shares it, then by the whole name, so the words never leave
 * the teacher guessing which Aarav is meant.
 */
export function namesOnRegister(children: readonly { name: string }[], roster: readonly { name: string }[]): string[] {
  const first = (name: string) => firstNameOf(name) || name;
  const count = new Map<string, number>();
  for (const r of roster) count.set(first(r.name).toLowerCase(), (count.get(first(r.name).toLowerCase()) ?? 0) + 1);
  return children.map((c) => ((count.get(first(c.name).toLowerCase()) ?? 0) > 1 ? c.name.trim() : first(c.name)));
}
