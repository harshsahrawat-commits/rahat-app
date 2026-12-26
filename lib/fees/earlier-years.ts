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
import { schoolMonths, type FeeLine } from "./reads";
import type { SchoolMonth } from "./not-paid";
import { FEES_EARLIER_WORDS, FEES_NOT_PAID_WORDS } from "./words";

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

/**
 * What each earlier year still owes on a child's page: each year's own lines, read for that year alone (readLines).
 * A year with no fee line for the child is left out: nothing was ever charged, so "Paid in full" would tell Accounts,
 * and through them the family, of money that was never asked for (a plan begun with no amount for his Class;
 * fee_months_of() leaves out a fee with no amount; the second review of #2010).
 */
export async function owedByYear(
  years: readonly EarlierYear[],
  readLines: (sessionId: string) => Promise<readonly Pick<FeeLine, "due" | "paid">[]>,
): Promise<(EarlierYear & { owed: number })[]> {
  const read = await Promise.all(years.map(async (y) => ({ year: y, lines: await readLines(y.id) })));
  return read.filter((r) => r.lines.length > 0).map((r) => ({ ...r.year, owed: owedOf(r.lines) }));
}

/** Each child's still owed across every earlier year together, added in paise: a Section's Earlier years column. */
export function owedAcrossYears(perYear: readonly (readonly Pick<SchoolMonth, "student_id" | "due" | "paid">[])[]): Map<string, number> {
  const total = new Map<string, number>();
  for (const rows of perYear) {
    for (const [id, owed] of owedByChild(rows)) total.set(id, (total.get(id) ?? 0) + Math.round(owed * 100));
  }
  return new Map([...total].map(([id, p]) => [id, p / 100]));
}

/** The Earlier years column of a Section's fees: what each child still owes across the school's earlier years. */
export async function readEarlierOwedByChild(actor: Actor, years: readonly EarlierYear[]): Promise<Map<string, number>> {
  return owedAcrossYears(await Promise.all(years.map((y) => schoolMonths(actor, y.id))));
}

/** The place of an earlier year's list on Fees not paid, which the Fees page's line opens. */
export const earlierYearAnchor = (id: string) => `year-${id}`;

/** The line Fees not paid shows when no family is late this year: of this year alone while earlier years list families below it. */
export function noneLateLine(thisYear: string, earlierListed: number): string {
  return earlierListed > 0 ? FEES_EARLIER_WORDS.noneThisYear(thisYear) : FEES_NOT_PAID_WORDS.none;
}

/** A child's fees page for one of their earlier years, or for this year when `year` is null. */
export function earlierYearHref(school: string, studentId: string, year: string | null): string {
  return `/${school}/fees/children/${studentId}${year ? `?year=${year}` : ""}`;
}
