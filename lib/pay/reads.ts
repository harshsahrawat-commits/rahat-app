/**
 * The reads behind My pay and a month's payslip (docs/pay.md; group 2's
 * salary flow, pull request 2): the signed-in person's OWN payslips in one
 * school, always asked for by their own staff row and that school.
 *
 * The database's row rule lets whoever looks after salaries read the whole
 * school's payslips (payslips_own_or_accounts_read), so a reader that leaned
 * on it alone would show an accountant everyone's months as "My pay". Both
 * pages, "Not received" and the Rahat bar's my_pay
 * (lib/agent/tools/pay.ts) read only through these two functions, and
 * app/[school]/pay/pay-pages.test.ts holds them to it. Accounts' view of
 * everyone is the Salaries page's, with reads of its own.
 *
 * A third read, readMyPaidNews, gives the home page's "For your
 * information" line once a month of the person's own pay is paid. A fourth,
 * readLeaveCorrectionsAfterPay, gives whoever looks after salaries the
 * admin's corrections of a short-notice absence made after its month was
 * ticked paid (audit F-058).
 *
 * After the admin account is handed on (audit F-039), its payslips from the
 * months before stay the school's record of the person before, on the
 * Salaries page, and never show as the next holder's own: every read here
 * starts at the first month that is wholly theirs (myOwnPayFrom(),
 * my_own_pay_from()).
 *
 * A failed read throws, through readData(), so a page shows "couldn't load"
 * rather than an empty My pay.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { monthsInForce, type PayslipRow } from "./payslip";

/** One page of rows; PostgREST answers at most 1,000 rows a request. */
const PAGE = 1000;

/** Before every month a payslip can name: the start for an account nobody handed on. */
const EVERY_MONTH = "1900-01-01";

/**
 * The first month whose payslip is the signed-in person's own on this
 * account: the first that begins on or after the day the admin account was
 * handed on to them, or every month for an account nobody handed on
 * (my_own_pay_from(), migration 20261223150000). A hand-over on 22 December
 * starts the next holder's own pay at January: December's payslip names the
 * days of the person before too, so it stays the school's record on Salaries.
 */
async function myOwnPayFrom(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<string> {
  const from = readData(await actor.supabase.rpc("my_own_pay_from", { s: actor.schoolId }));
  return from ?? EVERY_MONTH;
}

export type MonthRow = Pick<PayslipRow, "id" | "month" | "version" | "paid_on" | "net" | "adds_up">;

/**
 * The person's months, each the version in force, newest first. Every
 * version is read, a page at a time, so no month is left off however many
 * corrections it had (at most 1,000 a month, payslips_version_check).
 */
export async function readMyMonths(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">): Promise<MonthRow[]> {
  const ownFrom = await myOwnPayFrom(actor);
  const rows: MonthRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page =
      readData(
        await actor.supabase
          .from("payslips")
          .select("id, month, version, paid_on, net, adds_up")
          .eq("school_id", actor.schoolId)
          .eq("staff_id", actor.staffId)
          .gte("month", ownFrom)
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
  // A month before the person's own is the school's record of the person before, so it is not theirs.
  if (month < (await myOwnPayFrom(actor))) return null;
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

export type PaidNewsRow = Pick<PayslipRow, "month" | "version" | "paid_on" | "created_at">;

/**
 * For "For your information": every version of each of the person's months
 * that had a version recorded since a time, newest month first and each
 * month's highest version (the one in force) first. Every version of those
 * months, not only the recent ones, so the line can tell when the day paid
 * in force was first recorded: a correction of an old month that keeps its
 * day is not news again. A person records a few versions a month at most;
 * the limits only bound reads the home page makes on every visit.
 */
export async function readMyPaidNews(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, since: string): Promise<PaidNewsRow[]> {
  const ownFrom = await myOwnPayFrom(actor);
  const recent =
    readData(
      await actor.supabase
        .from("payslips")
        .select("month")
        .eq("school_id", actor.schoolId)
        .eq("staff_id", actor.staffId)
        .gte("month", ownFrom)
        .gte("created_at", since)
        .limit(PAGE),
    ) ?? [];
  const months = [...new Set(recent.map((r) => r.month))];
  if (months.length === 0) return [];
  return (
    readData(
      await actor.supabase
        .from("payslips")
        .select("month, version, paid_on, created_at")
        .eq("school_id", actor.schoolId)
        .eq("staff_id", actor.staffId)
        .in("month", months)
        .order("month", { ascending: false })
        .order("version", { ascending: false })
        .limit(PAGE),
    ) ?? []
  );
}

export type LeaveCorrectionRow = {
  absence_id: string;
  staff_id: string;
  staff_name: string;
  month: string;
  starts_on: string;
  ends_on: string;
  pay: string;
  corrected_at: string;
  corrector_name: string | null;
};

/**
 * The admin's corrections of a short-notice absence made since a moment,
 * one row for each month already ticked paid when it was made, from
 * leave_corrections_after_pay() (migration 20261209150000), which answers
 * only whoever looks after salaries here and nobody else, so it is asked
 * for everyone. A failed read throws (readData).
 */
export async function readLeaveCorrectionsAfterPay(actor: Pick<StaffActor, "supabase" | "schoolId">, since: string): Promise<LeaveCorrectionRow[]> {
  return readData(await actor.supabase.rpc("leave_corrections_after_pay", { p_school: actor.schoolId, p_since: since })) ?? [];
}
