/**
 * Leave without pay on a month of Salaries, for whoever looks after salaries
 * (docs/leave.md, "What leave changes"; the owner's answer A(a) of 17
 * November 2026: Accounts sees each person's days without pay for the month).
 * One number per person, never the kind of leave or the note, from
 * leave_without_pay_days() (migration 20261117060000), which answers only
 * whoever looks after salaries here. Rahat calculates no pay (the owner's
 * salary decisions of 15 November 2026), so the page only counts the days.
 *
 * A failed read says so in place of the list, never "nobody".
 *
 * unpaidLeaveLines is pure and tested (unpaid-leave.test.ts).
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { daysInWords } from "@/lib/leave/words";

export type UnpaidLeave = { rows: { staffId: string; days: number }[] } | { failed: true };

export const UNPAID_LEAVE_WORDS = {
  heading: (month: string) => `Leave without pay in ${month}`,
  about: "Days of unpaid leave, and of paid leave beyond the days each person has. Rahat only counts the days: any change to pay is made outside Rahat.",
  nobody: (month: string) => `No leave without pay recorded on Rahat for ${month}.`,
  stillToCome: "This month is not over: approved days still to come are counted too, and may change if leave is cancelled or someone comes back early.",
  failed: "Couldn't read leave without pay for this month. Try again in a moment.",
  line: (name: string, days: number) => `${name}: ${daysInWords(days)}`,
} as const;

/** Each person's days without pay in the month whose first day is `month`. Never throws. */
export async function readUnpaidLeave(actor: Pick<StaffActor, "supabase" | "schoolId">, month: string): Promise<UnpaidLeave> {
  try {
    const rows = readData(await actor.supabase.rpc("leave_without_pay_days", { p_school: actor.schoolId, p_month: month })) ?? [];
    return { rows: rows.map((r) => ({ staffId: r.staff_id, days: Number(r.days) })) };
  } catch (error) {
    console.error("[salaries] leave without pay could not be read:", error);
    return { failed: true };
  }
}

/** One line a person with days without pay, by name, in the order of the names. */
export function unpaidLeaveLines(leave: UnpaidLeave, names: ReadonlyMap<string, string>, noName: string): string[] | null {
  if ("failed" in leave) return null;
  return leave.rows
    .filter((r) => r.days > 0)
    .map((r) => ({ name: names.get(r.staffId) ?? noName, days: r.days }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((r) => UNPAID_LEAVE_WORDS.line(r.name, r.days));
}
