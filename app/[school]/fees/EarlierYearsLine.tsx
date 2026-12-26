// The Fees page's line for each earlier year still owed (#1606, docs/fees.md, part 10): after the school makes
// 2026-27 current, Mr Arun (Accounts) reads "Still owed from 2025-26: ₹14,000, 1 family." under the buttons, apart
// from this year's table, and it opens that year's list on Fees not paid. Its own part so that what it shows and where
// it leads are tested by drawing it (earlier-years-line.test.ts; the first review of #2010).

import { earlierYearAnchor } from "@/lib/fees/earlier-years";
import type { EarlierYearOwed } from "@/lib/fees/not-paid-read";
import { FEES_EARLIER_WORDS } from "@/lib/fees/words";
import { formatRupees } from "@/lib/pay/payslip";

export default function EarlierYearsLine({ school, years }: { school: string; years: readonly EarlierYearOwed[] }) {
  if (years.length === 0) return null;
  return (
    <ul className="mt-6 flex flex-col gap-2">
      {years.map((y) => (
        <li key={y.id}>
          <a
            href={`/${school}/fees/not-paid#${earlierYearAnchor(y.id)}`}
            className="inline-flex min-h-[44px] items-center rounded-md border border-primary bg-surface px-5 py-3 text-[16px] text-text hover:border-primary-hover"
          >
            {FEES_EARLIER_WORDS.stillOwed(y.name, formatRupees(y.owed), y.families)}
          </a>
        </li>
      ))}
    </ul>
  );
}
