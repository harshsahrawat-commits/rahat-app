// The line on a leaving child's fees page (audit d55): the last day, and what the family still owes up to it, the
// same sum the Leaving part of the child's record shows the office (readLeaverOwed()). Never why the child leaves or
// who told it. Its own part so that what it says is tested by drawing it (leaving-line.test.ts; #1603's first review).

import { PROSE } from "@/lib/page-frame";
import { formatRupees } from "@/lib/pay/payslip";
import { FEES_WORDS as words } from "@/lib/fees/words";
import { lateMonthsWords } from "@/lib/fees/not-paid";
import { dayInWords } from "@/lib/school/dates";
import type { LeaverOwed } from "@/lib/fees/owed";

/**
 * "Last day at school: 15 January 2027." with "Still owed up to then: ₹7,000 for Dec 2026." or "Nothing is owed up
 * to then."; the day alone while what is owed is not known yet (`owed` null); nothing for a child who is not leaving.
 */
export default function LeavingLine({ lastDay, owed }: { lastDay: string | null; owed: LeaverOwed | null }) {
  if (!lastDay) return null;
  return (
    <p className={`mt-3 text-[16px] text-text ${PROSE}`}>
      <span className="font-medium">{words.lastDay(dayInWords(lastDay) ?? lastDay)}</span>
      {owed ? (
        <>
          {" "}
          {owed.amount > 0 ? words.owedByLastDay(formatRupees(owed.amount), lateMonthsWords(owed.months)) : words.nothingByLastDay}
        </>
      ) : null}
    </p>
  );
}
