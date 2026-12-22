/**
 * Last year's unpaid fees after the school makes the new year current
 * (#1606, docs/fees.md, part 10). Kabir's family left February and March
 * 2026 unpaid; on 1 April the school makes 2026-27 current, and every fees
 * screen asked only for the current session, so those months vanished.
 *
 * Which earlier years count is the database's answer alone: the sessions
 * before the current one that have a fee plan, and for a child those in
 * which they held a place (fees_child_earlier_sessions(), for whoever may see
 * the child's fees today; fees_earlier_sessions(), the whole school's, for
 * Accounts and the principal). This only reads them, picks the year a page
 * shows, and adds up what is still owed, due less paid, in paise.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { FeeLine } from "./reads";
import type { SchoolMonth } from "./not-paid";

type Actor = Pick<StaffActor, "supabase" | "schoolId">;

export type EarlierYear = { id: string; name: string; startsOn: string };

const asYears = (rows: { session_id: string; name: string; starts_on: string }[] | null): EarlierYear[] =>
  (rows ?? []).map((r) => ({ id: r.session_id, name: r.name, startsOn: r.starts_on }));

/** The earlier years in which this child held a place and the school charged fees, oldest first. */
export async function readChildEarlierYears(actor: Actor, studentId: string): Promise<EarlierYear[]> {
  return asYears(readData(await actor.supabase.rpc("fees_child_earlier_sessions", { s: actor.schoolId, stu: studentId })));
}

/** The school's earlier years with a fee plan, oldest first; for Accounts, the admin and the principal. */
export async function readEarlierYears(actor: Actor): Promise<EarlierYear[]> {
  return asYears(readData(await actor.supabase.rpc("fees_earlier_sessions", { s: actor.schoolId })));
}

export type ShownYear = { id: string; name: string; earlier: boolean };

/**
 * The year a child's fees page shows: this year unless another is asked
 * for, and then only one of the child's earlier years; null for any other,
 * and the page is not found.
 */
export function pickYear(current: { id: string; name: string }, earlier: readonly EarlierYear[], asked: string | undefined): ShownYear | null {
  if (!asked || asked === current.id) return { id: current.id, name: current.name, earlier: false };
  const year = earlier.find((y) => y.id === asked);
  return year ? { id: year.id, name: year.name, earlier: true } : null;
}

const paise = (rupees: number) => Math.round(Number(rupees) * 100);

/** What is still owed of a child's lines: each line's due less what stands paid of it, never below nothing. */
export function owedOf(lines: readonly Pick<FeeLine, "due" | "paid">[]): number {
  return lines.reduce((sum, l) => sum + Math.max(paise(l.due) - paise(l.paid), 0), 0) / 100;
}

/** Each child's still owed across the school's months, for those who owe anything. */
export function owedByChild(rows: readonly Pick<SchoolMonth, "student_id" | "due" | "paid">[]): Map<string, number> {
  const byChild = new Map<string, number>();
  for (const row of rows) {
    const owed = Math.max(paise(row.due) - paise(row.paid), 0);
    if (owed > 0) byChild.set(row.student_id, (byChild.get(row.student_id) ?? 0) + owed);
  }
  return new Map([...byChild].map(([id, p]) => [id, p / 100]));
}
