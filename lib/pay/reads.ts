/**
 * The reads behind My pay and a month's payslip (docs/pay.md; group 2's
 * salary flow, pull request 2): the signed-in person's OWN payslips in one
 * school, always asked for by their own staff row and that school.
 *
 * The database's row rule lets whoever looks after salaries read the whole
 * school's payslips (payslips_own_or_accounts_read), so a reader that leaned
 * on it alone would show an accountant everyone's months as "My pay". Both
 * pages read only through these two functions, and
 * app/[school]/pay/pay-pages.test.ts holds them to it. Accounts' view of
 * everyone is the Salaries page's, with reads of its own.
 *
 * A failed read throws, through readData(), so a page shows "couldn't load"
 * rather than an empty My pay.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { monthsInForce, type PayslipRow } from "./payslip";

/** One page of rows; PostgREST answers at most 1,000 rows a request. */
const PAGE = 1000;

export type MonthRow = Pick<PayslipRow, "id" | "month" | "version" | "paid_on" | "net" | "adds_up">;

/**
 * The person's months, each the version in force, newest first. Every
 * version is read, a page at a time, so no month is left off however many
 * corrections it had (at most 1,000 a month, payslips_version_check).
 */
export async function readMyMonths(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">): Promise<MonthRow[]> {
  const rows: MonthRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page =
      readData(
        await actor.supabase
          .from("payslips")
          .select("id, month, version, paid_on, net, adds_up")
          .eq("school_id", actor.schoolId)
          .eq("staff_id", actor.staffId)
          .order("month", { ascending: false })
          .order("version", { ascending: false })
          .range(from, from + PAGE - 1),
      ) ?? [];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return monthsInForce(rows);
}

/** The person's payslip in force for one month (its first day), or null when that month has no record of theirs. */
export async function readMyPayslip(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, month: string): Promise<PayslipRow | null> {
  return readData(
    await actor.supabase
      .from("payslips")
      .select("id, month, version, paid_on, net, gross, deductions, lines, adds_up, sheet_code, created_at")
      .eq("school_id", actor.schoolId)
      .eq("staff_id", actor.staffId)
      .eq("month", month)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
}
