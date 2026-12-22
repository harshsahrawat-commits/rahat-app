// The children of one family on "Fees not paid" (docs/fees.md, part 8): each name opens the child's fees, with the
// Section and admission number, and a leaving child carries their last day beside the name (fee_leavers(), audit
// d55), so Mr Arun (Accounts) follows up before the family goes; never why or who told it. Its own part so that
// what it says is tested by drawing it (late-children.test.ts; #1603's first review).

import type { NotPaidFamily } from "@/lib/fees/not-paid-read";
import { FEES_NOT_PAID_WORDS as words } from "@/lib/fees/words";
import { dayWords } from "@/lib/pay/payslip";

/** `year`: an earlier session's id, so each name opens that year's fees (#1606); none opens this year's. */
export default function LateChildren({ family, school, year }: { family: NotPaidFamily; school: string; year?: string }) {
  return (
    <ul className="flex flex-col gap-1">
      {family.names.map((c) => (
        <li key={c.id}>
          <a
            href={`/${school}/fees/children/${c.id}${year ? `?year=${year}` : ""}`}
            aria-label={words.openChild(c.name || words.unnamed)}
            className="text-primary underline-offset-4 hover:text-primary-hover hover:underline"
          >
            {c.name || words.unnamed}
          </a>
          {c.section ? <span className="ml-2 text-[14px] text-muted">{c.section}</span> : null}
          {c.admissionNo ? <span className="ml-2 text-[14px] text-muted">{c.admissionNo}</span> : null}
          {c.lastDay ? <span className="ml-2 text-[14px] font-medium text-text">{words.lastDay(dayWords(c.lastDay))}</span> : null}
        </li>
      ))}
    </ul>
  );
}
