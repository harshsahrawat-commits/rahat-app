// The earlier years on a child's fees page (#1606, docs/fees.md, part 10). On this year's page, a box names each
// earlier year Kabir held a place in with fees, with what it still owes ("2025-26 · ₹4,000 still owed", or "Paid in
// full") and "Open" to that year's page. On an earlier year's page, a marking at the top names the year, says that
// payments recorded there are for its months, and leads back to "This year". Its own part so that what it shows is
// tested by drawing it (earlier-years.test.ts; the first review of #2010). What each year owes is worked out from
// that year's own lines (owedByYear() in lib/fees/earlier-years.ts).

import { earlierYearHref, type EarlierYear, type ShownYear } from "@/lib/fees/earlier-years";
import { FEES_EARLIER_WORDS as words } from "@/lib/fees/words";
import { PROSE } from "@/lib/page-frame";
import { formatRupees } from "@/lib/pay/payslip";

const BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted";

export default function EarlierYears({
  school,
  studentId,
  year,
  owed,
}: {
  school: string;
  studentId: string;
  /** The year the page shows. */
  year: ShownYear;
  /** On this year's page, each earlier year with what it still owes; unused on an earlier year's page. */
  owed: readonly (EarlierYear & { owed: number })[];
}) {
  if (year.earlier) {
    return (
      <div role="note" className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary bg-surface px-5 py-4">
        <div>
          <p className="text-[18px] font-semibold text-text">{words.banner(year.name)}</p>
          <p className={`mt-1 text-[14px] text-muted ${PROSE}`}>{words.bannerHint(year.name)}</p>
        </div>
        <a href={earlierYearHref(school, studentId, null)} className={BUTTON}>
          {words.thisYear}
        </a>
      </div>
    );
  }
  if (owed.length === 0) return null;
  return (
    <section aria-labelledby="earlier-years" className="mt-6 rounded-xl border border-border bg-surface p-5">
      <h2 id="earlier-years" className="text-[22px] font-semibold text-text">
        {words.title}
      </h2>
      <p className={`mt-1 text-[14px] text-muted ${PROSE}`}>{words.hint}</p>
      <ul className="mt-3 divide-y divide-border">
        {owed.map((y) => (
          <li key={y.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="text-[16px] text-text">
              <span className="font-semibold">{y.name}</span>
              <span className={y.owed > 0 ? "ml-3 text-text" : "ml-3 text-muted"}>{y.owed > 0 ? words.owed(formatRupees(y.owed)) : words.paid}</span>
            </span>
            <a href={earlierYearHref(school, studentId, y.id)} aria-label={words.openYear(y.name)} className={BUTTON}>
              {words.open}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
