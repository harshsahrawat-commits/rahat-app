import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { formatRupees, monthFromSlug, monthSlug, monthWords, paidWords } from "@/lib/pay/payslip";
import { monthCounts, monthOf, payDays, salaryRows } from "@/lib/pay/salaries";
import { readSalaryMonth, salariesForPage } from "@/lib/pay/salaries-reads";
import { SALARIES_WORDS as words } from "@/lib/pay/salaries-words";
import TickPaid, { type TickRow } from "./TickPaid";
import { readUnpaidLeave, UNPAID_LEAVE_WORDS, unpaidLeaveLines } from "./unpaid-leave";
import UploadSheet from "./UploadSheet";

// One month on Salaries, for whoever looks after salaries (docs/pay.md;
// group 2's salary flow, pull request 3; the owner's decisions 2a and 3a of
// 15 November 2026): "52 of 60 recorded, 50 paid", then everyone on the
// staff that month (Rahat's own rule, lib/pay/salaries.ts, as the counts and
// the ticks ask it) with their status, net pay and payslip, Tick paid for
// several at once (./TickPaid.tsx), and the month's sheet to upload
// (./UploadSheet.tsx, pull request 4), and under them each person's days
// of leave without pay that month (./unpaid-leave.ts; docs/leave.md).
//
// The address names the month (/salaries/2026-10), up to this month: a
// month is recorded once it has come (mark_pay()). Only for whoever sees
// salaries at this school today (salariesForPage()); anyone else, and any
// other address, is not found. Someone the admin gave "See salaries" (audit
// F-017, b22) reads the same list with no boxes, no Upload sheet, no Tick
// paid and no leave without pay, which are the recorder's
// (leave_without_pay_days() answers only them). The [school] layout above has
// already turned away anyone not of the school.

// Saving the sheet and Tick paid run as requests to this page, and each
// prints the payslip of a leaver whose days in Rahat are over with headless
// Chromium to email it (lib/leaving/after-days.ts), so it keeps Vercel's
// default of five minutes, as the Calendar page states it.
export const maxDuration = 300;

export async function generateMetadata({ params }: { params: Promise<{ school: string; month: string }> }): Promise<Metadata> {
  const { school, month } = await params;
  const first = monthFromSlug(month);
  // The tab names the page only for who may open it, as the page itself decides (#880).
  if (!first || first > monthOf(todayInIndia()) || !(await salariesForPage(school))) return { title: "Page not found — Rahat" };
  return { title: `${words.monthTitle(monthWords(first))} — Rahat` };
}

export default async function SalaryMonthPage({ params }: { params: Promise<{ school: string; month: string }> }) {
  const { school, month } = await params;
  const first = monthFromSlug(month);
  const today = todayInIndia();
  if (!first || first > monthOf(today)) notFound();
  const actor = await salariesForPage(school);
  if (!actor) notFound();

  // Leave without pay is read beside the month, not after it, and only for whoever records the month.
  const unpaidRead = actor.records ? readUnpaidLeave(actor, first) : null;
  const { staff, slips } = await readSalaryMonth(actor, first);
  const unpaid = await unpaidRead;
  const unpaidLines = unpaid ? unpaidLeaveLines(unpaid, new Map(staff.map((p) => [p.id, p.full_name?.trim() || words.noName] as const)), words.noName) : null;
  const list = salaryRows(staff, slips, first);
  const counts = monthCounts(list);
  const label = monthWords(first);
  const days = payDays(first, today);
  const rows: TickRow[] = list.map((r) => ({
    staffId: r.staffId,
    name: r.name ?? words.noName,
    code: r.code ? words.employeeCode(r.code) : null,
    status: r.slipId === null ? words.nothing : paidWords(r.paidOn, words.notPaid),
    paid: r.paidOn !== null,
    net: r.net === null ? null : formatRupees(r.net),
    addsUp: r.addsUp,
    href: r.slipId === null ? null : `/${school}/salaries/${monthSlug(first)}/${r.staffId}`,
  }));

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/salaries`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToSalaries}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.monthTitle(label)}</h1>
      <p className="mt-2 text-[18px] leading-[1.5] text-text tabular-nums">{words.counts(counts.recorded, counts.onStaff, counts.paid)}</p>
      {actor.records ? null : <p className={`mt-2 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.seeOnly}</p>}
      {rows.length === 0 ? (
        <p className={`mt-8 rounded-xl border border-border bg-surface p-5 text-[18px] leading-[1.5] text-text ${PROSE}`}>{words.nobody}</p>
      ) : actor.records ? (
        <>
          <UploadSheet slug={school} month={monthSlug(first)} days={days} />
          <TickPaid slug={school} month={monthSlug(first)} rows={rows} days={days} />
        </>
      ) : (
        <TickPaid slug={school} month={monthSlug(first)} rows={rows} days={days} seeOnly />
      )}
      {actor.records ? (
        <section aria-labelledby="unpaid-leave" className={`mt-12 ${PROSE}`}>
          <h2 id="unpaid-leave" className="font-heading font-semibold text-text text-[22px] leading-[1.25]">
            {UNPAID_LEAVE_WORDS.heading(label)}
          </h2>
          <p className="mt-2 text-[15px] leading-[1.5] text-muted">{UNPAID_LEAVE_WORDS.about}</p>
          {/* The month's count takes in approved days not yet reached (leave_without_pay_days()). */}
          {first === monthOf(today) ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{UNPAID_LEAVE_WORDS.stillToCome}</p> : null}
          {unpaidLines === null ? (
            <p className="mt-3 text-[18px] leading-[1.5] text-error">{UNPAID_LEAVE_WORDS.failed}</p>
          ) : unpaidLines.length === 0 ? (
            <p className="mt-3 text-[18px] leading-[1.5] text-text">{UNPAID_LEAVE_WORDS.nobody(label)}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
              {unpaidLines.map((line, i) => (
                <li key={`${i}:${line}`} className="px-5 py-3 text-[18px] leading-[1.4] text-text tabular-nums">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
