import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { daysLate, lateMonthsWords } from "@/lib/fees/not-paid";
import { readNotPaid, type NotPaidFamily } from "@/lib/fees/not-paid-read";
import { feesForPage, readCurrentSession } from "@/lib/fees/reads";
import { FEES_NOT_PAID_WORDS as words, FEES_WORDS } from "@/lib/fees/words";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayWords, formatRupees } from "@/lib/pay/payslip";

// Fees not paid (docs/fees.md, part 8; the office and Accounts plan's B5;
// the fees plan's check 9): on 11 December Mr Arun sees every family that
// still owes for a month whose due day has passed, the longest late first,
// brothers and sisters as one family, each child opening their own fees.
// Families whose late months all wait for him to confirm an "I've paid" are
// shown apart, under their own heading, and never as late. A leaving child
// carries their last day beside their name (fee_leavers(), audit d55), so Mr
// Arun follows up before the family goes; never why or who told it. Reminders
// to families come later (audit F-024).
//
// Only for whoever keeps fees at this school today with the fees module on,
// and the admin (feesForPage(), schools_i_keep_fees()); the rest find it not
// there. The principal sees only the numbers, on the home page's tile.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

function Children({ family, school }: { family: NotPaidFamily; school: string }) {
  return (
    <ul className="flex flex-col gap-1">
      {family.names.map((c) => (
        <li key={c.id}>
          <a
            href={`/${school}/fees/children/${c.id}`}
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

export default async function FeesNotPaidPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();
  const session = await readCurrentSession(actor);
  const { late, waiting } = session ? await readNotPaid(actor, session.id, today) : { late: [], waiting: [] };

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/fees`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      {!session ? (
        <p className={`mt-6 text-[18px] text-text ${PROSE}`}>{FEES_WORDS.noSession}</p>
      ) : (
        <>
          <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro(dayWords(today))}</p>
          {late.length === 0 ? (
            <p className="mt-8 text-[18px] text-text">{words.none}</p>
          ) : (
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
                        <Children family={f} school={school} />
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
          )}

          {waiting.length > 0 ? (
            <section aria-labelledby="waiting" className="mt-12">
              <div className="flex flex-wrap items-baseline justify-between gap-4">
                <h2 id="waiting" className="font-heading font-semibold text-text text-[26px]">
                  {words.waitingTitle}
                </h2>
                <a
                  href={`/${school}/fees/to-confirm`}
                  className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted"
                >
                  {words.toConfirm}
                </a>
              </div>
              <p className={`mt-2 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{words.waitingIntro}</p>
              <div className="mt-5 overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[620px] border-collapse text-left text-[16px]">
                  <thead className="bg-surface text-[15px] text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">
                        {words.family}
                      </th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">
                        {words.waiting}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {waiting.map((f) => (
                      <tr key={f.children.join(" ")} className="border-t border-border align-top">
                        <th scope="row" className="px-4 py-3 font-normal">
                          <Children family={f} school={school} />
                        </th>
                        <td className="px-4 py-3 text-right tabular-nums text-text">{formatRupees(f.waiting)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
