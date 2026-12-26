// Each earlier year's list on "Fees not paid" (#1606, docs/fees.md, part 10): after the school makes a new year
// current, Kabir's family, still owing February and March of 2025-26, stays listed under "Still owed from 2025-26",
// below this year's lists and apart from them, each name opening his fees for that year so Mr Arun (Accounts) records
// the payment there. A year whose families all wait for Mr Arun to confirm an "I've paid" is listed too, under the
// same heading. A year with nobody left is not shown. Its own part so that what it shows is tested by drawing it
// (earlier-year-lists.test.ts; the first review of #2010).

import type { NotPaidFamily } from "@/lib/fees/not-paid-read";
import { earlierYearAnchor } from "@/lib/fees/earlier-years";
import { FEES_EARLIER_WORDS, FEES_NOT_PAID_WORDS as words } from "@/lib/fees/words";
import { PROSE } from "@/lib/page-frame";
import { formatRupees } from "@/lib/pay/payslip";
import LateChildren from "./LateChildren";
import LateTable from "./LateTable";

export type EarlierYearList = { id: string; name: string; late: NotPaidFamily[]; waiting: NotPaidFamily[] };

/** The earlier years that still have a family listed, late or waiting, in the order given (oldest first). */
export function yearsWithFamilies<T extends EarlierYearList>(years: readonly T[]): T[] {
  return years.filter((y) => y.late.length > 0 || y.waiting.length > 0);
}

export default function EarlierYearLists({ years, school, today }: { years: readonly EarlierYearList[]; school: string; today: string }) {
  return (
    <>
      {yearsWithFamilies(years).map((y) => (
        <section key={y.id} id={earlierYearAnchor(y.id)} aria-labelledby={`${earlierYearAnchor(y.id)}-title`} className="mt-12">
          <h2 id={`${earlierYearAnchor(y.id)}-title`} className="font-heading font-semibold text-text text-[26px]">
            {FEES_EARLIER_WORDS.notPaidTitle(y.name)}
          </h2>
          <p className={`mt-2 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{FEES_EARLIER_WORDS.notPaidIntro(y.name)}</p>
          {y.late.length > 0 ? <LateTable late={y.late} school={school} today={today} year={y.id} /> : null}
          {y.waiting.length > 0 ? (
            <ul className="mt-5 flex flex-col gap-3">
              {y.waiting.map((f) => (
                <li key={f.children.join(" ")} className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <LateChildren family={f} school={school} year={y.id} />
                  <span className="text-[16px] tabular-nums text-text">
                    {words.waiting}: {formatRupees(f.waiting)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </>
  );
}
