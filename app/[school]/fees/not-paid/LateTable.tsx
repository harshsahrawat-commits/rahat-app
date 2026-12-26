// The late families' table on "Fees not paid" (docs/fees.md, part 8): the longest late first, each family's children
// (LateChildren), the late months, since when and what is owed. Its own part so that this year's list and each earlier
// year's (#1606, part 10) are drawn by the same code and tested by drawing them (earlier-year-lists.test.ts).

import { daysLate, lateMonthsWords } from "@/lib/fees/not-paid";
import type { NotPaidFamily } from "@/lib/fees/not-paid-read";
import { FEES_NOT_PAID_WORDS as words } from "@/lib/fees/words";
import { dayWords, formatRupees } from "@/lib/pay/payslip";
import LateChildren from "./LateChildren";

/** The late families, the longest late first, each child opening their fees for `year` (this year when none). */
export default function LateTable({ late, school, today, year }: { late: NotPaidFamily[]; school: string; today: string; year?: string }) {
  return (
    <div className="mt-8 overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-[820px] border-collapse text-left text-[16px]">
        <thead className="bg-surface text-[15px] text-muted">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              {words.family}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {words.months}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {words.lateSince}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              {words.owed}
            </th>
          </tr>
        </thead>
        <tbody>
          {late.map((f) => (
            <tr key={f.children.join(" ")} className="border-t border-border align-top">
              <th scope="row" className="px-4 py-3 font-normal">
                <LateChildren family={f} school={school} year={year} />
              </th>
              <td className="px-4 py-3 text-text">{lateMonthsWords(f.months)}</td>
              <td className="px-4 py-3 text-text">
                {dayWords(f.since)}
                <span className="ml-2 text-[14px] text-muted">{words.days(daysLate(f.since, today))}</span>
              </td>
              <td className="px-4 py-3 text-right tabular-nums text-text">
                <span className="font-semibold">{formatRupees(f.owed)}</span>
                {f.waiting > 0 ? <p className="mt-1 text-[14px] text-muted">{words.alsoWaiting(formatRupees(f.waiting))}</p> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
