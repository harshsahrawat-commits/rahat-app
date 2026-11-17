/**
 * The person's own pay, for every member of staff (docs/pay.md, "From the
 * Rahat bar"; group 2's salary flow, pull request 6): "Has my October salary
 * come?" answered from what the accounts office recorded, a month at a time
 * or the most recent months, with a button to the month's payslip.
 *
 * Only ever the person asking. The reads are My pay's own
 * (lib/pay/reads.ts), which ask for the person's own staff row in this
 * school and never lean on the database's rule alone: that rule lets
 * whoever looks after salaries read the whole school's payslips, and this
 * tool must stay "my pay" for them too. Their view of everyone is the
 * Salaries page, which the bar does not read.
 *
 * Rahat does not see the bank: "paid" is the accounts office's record. If
 * the money has not come, paid on the record or not paid yet, the payslip's
 * own "I have not received it" tells whoever looks after salaries; the bar
 * points to it and sends nothing.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { formatRupees, monthFromSlug, monthSlug, monthWords, paidWords, payslipView, rupees, type PayLine, type PayslipRow } from "@/lib/pay/payslip";
import { readMyMonths, readMyPayslip, type MonthRow } from "@/lib/pay/reads";
import { PAY_WORDS } from "@/lib/pay/words";
import { readData } from "@/lib/supabase/read-guard";
import type { StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

/** The most recent months one read lists, newest first. */
export const PAY_MONTHS_SHOWN = 6;

export type PayReads = {
  /** The person's own staff id at the school, or null when they have none there. */
  me(ctx: StaffToolContext): Promise<string | null>;
  /** The person's months, each the version in force, newest first (My pay's read). */
  months(ctx: StaffToolContext, staffId: string): Promise<MonthRow[]>;
  /** The person's payslip in force for one month (its first day), or null (the payslip page's read). */
  month(ctx: StaffToolContext, staffId: string, month: string): Promise<PayslipRow | null>;
};

export const REAL_PAY_READS: PayReads = {
  async me(ctx) {
    const row = readData(await ctx.db.from("staff").select("id").eq("school_id", ctx.schoolId).eq("user_id", ctx.userId).maybeSingle());
    return row?.id ?? null;
  },
  months: (ctx, staffId) => readMyMonths({ supabase: ctx.db, schoolId: ctx.schoolId, staffId }),
  month: (ctx, staffId, month) => readMyPayslip({ supabase: ctx.db, schoolId: ctx.schoolId, staffId }, month),
};

/** Said with every answer that names a month: what "paid" means here, and what to do if the money has not come. */
const RECORD_NOTE =
  "As the school's accounts office recorded it on Rahat. Rahat does not see the bank, so \"paid\" is the office's record of the day it was paid, not proof the money reached the account.";
const NOT_RECEIVED = `If a month's salary has not reached this person, paid on the record or not paid yet, "${PAY_WORDS.notReceived.button}" on that month's payslip tells whoever looks after salaries at the school, and their answer comes in Messages. Rahat does not send it from here: point them to the button below.`;

const lineWords = (lines: PayLine[]) => lines.map((l) => ({ label: l.label, amount: formatRupees(l.amount) }));

export function payTools(ctx: StaffToolContext, reads: PayReads = REAL_PAY_READS): AnyRahatTool[] {
  const payslipLink = (month: string): PageLink => ({ href: `/${ctx.slug}/pay/${monthSlug(month)}`, title: `Open your payslip for ${monthWords(month)}` });
  const myPayLink: PageLink = { href: `/${ctx.slug}/pay`, title: `Open ${PAY_WORDS.title}` };

  const myPay: RahatTool<{ month: string | null }> = {
    name: "my_pay",
    does: "read",
    description:
      "This person's OWN salary, as the school's accounts office records it on Rahat (My pay): for one month, whether it is paid and on which day or not paid yet, the net pay, gross pay and deductions with the payslip's lines, and whether its figures add up; with no month, the most recent months, newest first. Only ever the person asking: it never reads another member of staff's pay, also for whoever looks after salaries, who sees everyone's on the Salaries page. A month with nothing recorded is said so: Rahat knows only what the accounts office records, and does not see the bank.",
    input: z.object({
      month: z
        .string()
        .regex(/^[2-9]\d{3}-(0[1-9]|1[0-2])$/)
        .nullable()
        .describe('A month as YYYY-MM, such as "2026-10" for October 2026 (the salary for October, usually paid at the start of November); null for the most recent months'),
    }),
    async run({ month }) {
      const staffId = await reads.me(ctx);
      if (!staffId) return { output: { notFound: "This person has no staff record at this school, so no pay of theirs is recorded here." }, line: "No staff record" };

      if (month !== null) {
        const first = monthFromSlug(month);
        // The input already holds the year to 2000 or later, as the payslip's address does (monthFromSlug).
        if (!first) return { output: { notRead: "Rahat holds no salary records before the year 2000." }, line: "Not a month" };
        const row = await reads.month(ctx, staffId, first);
        if (!row) {
          return {
            output: { month: monthWords(first), nothing: `Nothing is recorded for ${monthWords(first)} on Rahat yet. Rahat knows only what the school's accounts office records, and does not see the bank.` },
            line: "Nothing recorded",
            links: [myPayLink],
          };
        }
        const view = payslipView(row);
        const noLines = view.earnings.length === 0 && view.deductions.length === 0;
        return {
          output: {
            month: monthWords(view.month),
            paid: paidWords(view.paidOn, PAY_WORDS.notPaid),
            ...(view.net !== null ? { netPay: formatRupees(view.net) } : {}),
            ...(view.gross !== null ? { grossPay: formatRupees(view.gross) } : {}),
            ...(view.totalDeductions !== null ? { totalDeductions: formatRupees(view.totalDeductions) } : {}),
            ...(view.earnings.length > 0 ? { earnings: lineWords(view.earnings) } : {}),
            ...(view.deductions.length > 0 ? { deductions: lineWords(view.deductions) } : {}),
            ...(noLines ? { noLines: PAY_WORDS.noLines } : {}),
            ...(!view.addsUp ? { doesNotAddUp: PAY_WORDS.doesNotAddUp } : {}),
            note: RECORD_NOTE,
            ifNotReceived: NOT_RECEIVED,
          },
          line: view.paidOn ? "Paid" : "Not paid yet",
          links: [payslipLink(view.month)],
        };
      }

      const months = await reads.months(ctx, staffId);
      if (months.length === 0) return { output: { none: PAY_WORDS.empty }, line: "No months recorded", links: [myPayLink] };
      const shown = months.slice(0, PAY_MONTHS_SHOWN);
      return {
        output: {
          months: shown.map((m) => {
            const net = rupees(m.net);
            return {
              month: monthWords(m.month),
              paid: paidWords(m.paid_on, PAY_WORDS.notPaid),
              ...(net !== null ? { netPay: formatRupees(net) } : {}),
              ...(m.adds_up === false ? { doesNotAddUp: PAY_WORDS.doesNotAddUpShort } : {}),
            };
          }),
          ...(months.length > PAY_MONTHS_SHOWN ? { olderNotListed: months.length - PAY_MONTHS_SHOWN } : {}),
          note: RECORD_NOTE,
          ifNotReceived: NOT_RECEIVED,
        },
        line: `${months.length} ${months.length === 1 ? "month" : "months"} recorded`,
        links: [payslipLink(shown[0]!.month), myPayLink],
      };
    },
  };

  return [myPay];
}
