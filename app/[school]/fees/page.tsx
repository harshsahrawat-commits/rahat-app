import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { formatRupees, monthWords } from "@/lib/pay/payslip";
import { feesForPage, readCurrentSession, readFeePlan, readFeesByClass } from "@/lib/fees/reads";
import { firstOfMonth } from "@/lib/fees/totals";
import { FEES_EARLIER_WORDS, FEES_NOT_PAID_WORDS, FEES_WAYS_WORDS, FEES_WORDS as words } from "@/lib/fees/words";
import { readEarlierYearsOwed } from "@/lib/fees/not-paid-read";
import { readCount } from "@/lib/supabase/read-guard";

// Fees by Class (docs/fees.md, part 2; the office and Accounts plan's B2,
// approved 30 November 2026): Mr Arun, who keeps fees, sees each Class of the
// current session with what its children owe this month and so far, as the
// database works it out (fee_school_months()), each Section opening its
// children, with what stands paid so far (fees part 8).
//
// Only for whoever keeps fees at this school today with the fees module on,
// and the admin (feesForPage(), schools_i_keep_fees()); the rest find it not
// there. The side menu's Fees row opens it.
//
// After the school makes a new year current, what earlier years still owe
// shows as a line of its own under the table, never added into this year's
// figures (#1606, docs/fees.md, part 10), opening its list on Fees not paid.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function FeesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();
  const session = await readCurrentSession(actor);
  const plan = session ? await readFeePlan(actor, session.id) : null;
  const [classes, earlier] = await Promise.all([
    session && plan ? readFeesByClass(actor, session.id, today) : [],
    readEarlierYearsOwed(actor, today),
  ]);
  const month = monthWords(firstOfMonth(today));
  // The families' "I've paid" still waiting (docs/fees.md, part 7).
  const waiting = readCount(
    await actor.supabase.from("fee_pay_claims").select("id", { count: "exact", head: true }).eq("school_id", actor.schoolId).eq("status", "waiting"),
  );

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
        <div className="flex flex-wrap gap-3">
          <a
            href={`/${school}/fees/not-paid`}
            className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted"
          >
            {FEES_NOT_PAID_WORDS.link}
          </a>
          <a
            href={`/${school}/fees/to-confirm`}
            className={`inline-flex min-h-[44px] items-center rounded-md px-5 py-3 text-[15px] font-medium ${waiting > 0 ? "bg-primary text-on-primary hover:bg-primary-hover" : "border border-edge bg-bg text-text hover:border-muted"}`}
          >
            {FEES_WAYS_WORDS.toConfirm}
            {waiting > 0 ? <span className="ml-2 tabular-nums" aria-label={`, ${waiting} waiting`}>({waiting})</span> : null}
          </a>
          <a
            href={`/${school}/fees/ways`}
            className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted"
          >
            {FEES_WAYS_WORDS.link}
          </a>
          <a
            href={`/${school}/fees/plan`}
            className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted"
          >
            {words.plan}
          </a>
        </div>
      </div>

      {earlier.length > 0 ? (
        <ul className="mt-6 flex flex-col gap-2">
          {earlier.map((y) => (
            <li key={y.id}>
              <a
                href={`/${school}/fees/not-paid#year-${y.id}`}
                className="inline-flex min-h-[44px] items-center rounded-md border border-primary bg-surface px-5 py-3 text-[16px] text-text hover:border-primary-hover"
              >
                {FEES_EARLIER_WORDS.stillOwed(y.name, formatRupees(y.owed), y.families)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {!session ? (
        <p className={`mt-6 text-[18px] text-text ${PROSE}`}>{words.noSession}</p>
      ) : !plan ? (
        <p className={`mt-6 text-[18px] text-text ${PROSE}`}>{words.noPlan}</p>
      ) : (
        <>
          <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro(session.name)}</p>
          {classes.length === 0 ? (
            <p className="mt-6 text-[18px] text-text">{words.noSections}</p>
          ) : (
            <div className="mt-8 overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[720px] border-collapse text-left text-[16px]">
                <thead className="bg-surface text-[15px] text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {words.section}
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
                  </tr>
                </thead>
                {classes.map((c) => (
                  <tbody key={c.id} className="border-t border-border">
                    <tr className="bg-bg">
                      <th scope="rowgroup" className="px-4 py-3 text-[18px] font-semibold text-text">
                        {c.name}
                      </th>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text">{formatRupees(c.totals.thisMonth)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text">{formatRupees(c.totals.soFar)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text">{formatRupees(c.totals.paidSoFar)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-text">{formatRupees(c.totals.session)}</td>
                    </tr>
                    {c.sections.map((s) => (
                      <tr key={s.id} className="border-t border-border/60">
                        <th scope="row" className="px-4 py-2 pl-8 font-normal">
                          <a
                            href={`/${school}/fees/sections/${s.id}`}
                            aria-label={words.open(s.label)}
                            className="text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                          >
                            {s.label}
                          </a>
                          <span className="ml-2 text-[14px] text-muted">{words.children(s.children)}</span>
                        </th>
                        <td className="px-4 py-2 text-right tabular-nums text-text">{formatRupees(s.totals.thisMonth)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-text">{formatRupees(s.totals.soFar)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-text">{formatRupees(s.totals.paidSoFar)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-text">{formatRupees(s.totals.session)}</td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
