/**
 * The reads behind Salaries, the accounts office's view of every employee's
 * pay (docs/pay.md; group 2's salary flow, pull request 3; the owner's 3a of
 * 15 November 2026): who may open it, the months with their counts, a
 * month's list of everyone on the staff with their payslip in force, and one
 * person's records of a month.
 *
 * Every page asks salariesForPage() first: the signed-in person's staff row
 * in the school of the address (staffForPage), and the database's own answer
 * that they see salaries there today (schools_i_see_pay(), the rule payslips'
 * and pay_batches' read rules keep): whoever looks after salaries, whoever
 * the admin gave "See salaries" (audit F-017, should-have b22), and the
 * school's admin (#1051). Whether they also record is schools_i_pay()'s
 * answer, the rule record_pay_sheet() and mark_pay() keep: someone who only
 * sees gets no Upload sheet and no Tick paid. Everyone else, a principal
 * without the tick included, finds the page not there: her view is one
 * count, with no amounts, on the home page (pull request 5).
 *
 * Every read is through the person's own client, so the database's read
 * rules hold as well, and asks for this school by name. A failed read throws,
 * through readData(), so a page shows "couldn't load" rather than an empty
 * month.
 */

import { cache } from "react";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { PayslipRow } from "./payslip";
import { salaryMonths, type MonthCounts, type MonthSlipRow, type StaffRow } from "./salaries";

/** One page of rows; PostgREST answers at most 1,000 rows a request. */
const PAGE = 1000;

type Actor = Pick<StaffActor, "supabase" | "schoolId">;

/** Someone who sees salaries at this school today, and whether they record them too. */
export type SalariesActor = StaffActor & { records: boolean };

/**
 * The person and the school, when they see salaries there today, with whether
 * they record them; null otherwise, and the page answers not found.
 */
export const salariesForPage = cache(async (slug: string): Promise<SalariesActor | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const [seeing, recording] = await Promise.all([actor.supabase.rpc("schools_i_see_pay"), actor.supabase.rpc("schools_i_pay")]);
  const schools = readData(seeing) ?? [];
  if (!schools.includes(actor.schoolId)) return null;
  return { ...actor, records: (readData(recording) ?? []).includes(actor.schoolId) };
});

/** Every row a query gives, a page at a time; a failed page throws (readData). */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const got = readData(await page(from, from + PAGE - 1)) ?? [];
    rows.push(...got);
    if (got.length < PAGE) break;
  }
  return rows;
}

export type ListedMonth = { month: string; counts: MonthCounts | null };

/**
 * The months Salaries lists (lib/pay/salaries.ts, salaryMonths), newest
 * first, each with pay_month_counts()'s numbers, or null where that one count
 * could not be read: the card then says so, and the rest still show.
 */
export async function readSalaryMonths(actor: Actor, thisMonth: string): Promise<ListedMonth[]> {
  const saves = await allRows<{ month: string }>((from, to) =>
    actor.supabase.from("pay_batches").select("month").eq("school_id", actor.schoolId).order("month", { ascending: false }).order("id").range(from, to),
  );
  const months = salaryMonths([...new Set(saves.map((s) => s.month))], thisMonth);
  return Promise.all(
    months.map(async (month) => {
      const { data, error } = await actor.supabase.rpc("pay_month_counts", { p_school: actor.schoolId, p_month: month });
      const row = !error && Array.isArray(data) ? data[0] : null;
      return { month, counts: row ? { onStaff: row.on_staff, recorded: row.recorded, paid: row.paid } : null };
    }),
  );
}

/** Everyone on the school's staff list, leavers too (the month decides who counts), and every payslip of the month. */
export async function readSalaryMonth(actor: Actor, month: string): Promise<{ staff: StaffRow[]; slips: MonthSlipRow[] }> {
  const [staff, slips] = await Promise.all([
    allRows<StaffRow>((from, to) =>
      actor.supabase.from("staff").select("id, full_name, joined_on, left_on").eq("school_id", actor.schoolId).order("id").range(from, to),
    ),
    allRows<MonthSlipRow>((from, to) =>
      actor.supabase
        .from("payslips")
        .select("id, staff_id, version, paid_on, net, adds_up, sheet_code")
        .eq("school_id", actor.schoolId)
        .eq("month", month)
        .order("staff_id")
        .order("version", { ascending: false })
        .range(from, to),
    ),
  ]);
  return { staff, slips };
}

/**
 * One member of staff of this school, and every record of theirs for a month,
 * the one in force (the highest version) first; null when the school has no
 * such member of staff.
 */
export async function readStaffMonth(
  actor: Actor,
  staffId: string,
  month: string,
): Promise<{ person: StaffRow; versions: (PayslipRow & { version: number })[] } | null> {
  const [person, versions] = await Promise.all([
    actor.supabase.from("staff").select("id, full_name, joined_on, left_on").eq("school_id", actor.schoolId).eq("id", staffId).maybeSingle(),
    allRows<PayslipRow>((from, to) =>
      actor.supabase
        .from("payslips")
        .select("id, month, version, paid_on, net, gross, deductions, lines, adds_up, sheet_code, created_at")
        .eq("school_id", actor.schoolId)
        .eq("staff_id", staffId)
        .eq("month", month)
        .order("version", { ascending: false })
        .range(from, to),
    ),
  ]);
  const found = readData(person);
  return found ? { person: found, versions } : null;
}
