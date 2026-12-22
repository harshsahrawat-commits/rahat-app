import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { formatRupees, monthWords } from "@/lib/pay/payslip";
import { feesForPage, readCurrentSession, readSectionFees, schoolMonths } from "@/lib/fees/reads";
import { owedByChild, readEarlierYears } from "@/lib/fees/earlier-years";
import { firstOfMonth } from "@/lib/fees/totals";
import { FEES_EARLIER_WORDS, FEES_WORDS as words } from "@/lib/fees/words";
import { isUuid } from "@/lib/school/sessions";

// A Section's fees (docs/fees.md, part 2): its children today, in roll order,
// each with what they owe this month and so far, as the database works it
// out (fee_school_months()), each opening that child's fees. For whoever
// keeps fees and the admin only (feesForPage()); a Section of another
// session or school is not found.
//
// Once the school has an earlier year with fees, a column of its own shows
// what each child still owes from earlier years (#1606, docs/fees.md, part
// 10), apart from this year's figures, each opening the child's page, where
// Earlier years names the year.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function SectionFeesPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId } = await params;
  if (!isUuid(sectionId)) notFound();
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const session = await readCurrentSession(actor);
  if (!session) notFound();
  const today = todayInIndia();
  const section = await readSectionFees(actor, session.id, sectionId, today);
  if (!section) notFound();
  const month = monthWords(firstOfMonth(today));
  const years = await readEarlierYears(actor);
  const earlier = new Map<string, number>();
  for (const rows of await Promise.all(years.map((y) => schoolMonths(actor, y.id)))) {
    for (const [id, owed] of owedByChild(rows)) earlier.set(id, Math.round(((earlier.get(id) ?? 0) + owed) * 100) / 100);
  }

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/fees`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToFees}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.sectionTitle(section.label)}</h1>
      {section.children.length === 0 ? (
        <p className="mt-6 text-[18px] text-text">{words.noChildren}</p>
      ) : (
        <div className="mt-8 overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[720px] border-collapse text-left text-[16px]">
            <thead className="bg-surface text-[15px] text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  {words.child}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {words.thisMonth(month)}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {words.soFar}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {words.paidSoFar}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {words.session}
                </th>
                {years.length > 0 ? (
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    {FEES_EARLIER_WORDS.column}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {section.children.map((c) => (
                <tr key={c.id} className="border-t border-border">
                  <th scope="row" className="px-4 py-3 font-normal">
                    <a href={`/${school}/fees/children/${c.id}`} className="text-primary underline-offset-4 hover:text-primary-hover hover:underline">
                      {c.name}
                    </a>
                    {c.admissionNo ? <span className="ml-2 text-[14px] text-muted">{words.admissionNo(c.admissionNo)}</span> : null}
                  </th>
                  <td className="px-4 py-3 text-right tabular-nums text-text">{formatRupees(c.totals.thisMonth)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-text">{formatRupees(c.totals.soFar)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-text">{formatRupees(c.totals.paidSoFar)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-text">{formatRupees(c.totals.session)}</td>
                  {years.length > 0 ? (
                    <td className="px-4 py-3 text-right tabular-nums text-text">{earlier.has(c.id) ? formatRupees(earlier.get(c.id)!) : ""}</td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
