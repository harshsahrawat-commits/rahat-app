import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayWords, formatRupees, indianDay, monthFromSlug, monthWords, paidWords, payslipView, type PayLine } from "@/lib/pay/payslip";
import { readMyPayslip } from "@/lib/pay/reads";
import { PAY_WORDS as words } from "@/lib/pay/words";
import { staffForPage } from "@/lib/school/staff-actor";
import DownloadPayslip from "./DownloadPayslip";

// One month's payslip for the member of staff it belongs to (docs/pay.md;
// group 2's salary flow, pull request 2; the owner's decision 1b of 15
// November 2026), from a month on My pay: paid on (or not yet), the
// earnings and the deductions as the accounts office's sheet gave them, the
// totals, the net pay, "Does not add up" where the database found the
// lines, the totals and the net disagree, and Download as PDF.
//
// The address names the month (/pay/2026-10), and the page shows the
// version in force (the highest). Only the person's OWN payslip, read by
// lib/pay/reads.ts by their own staff row in this school, never by the
// database's rule alone, which lets whoever looks after salaries read
// everyone's: a month of theirs with no record, or any other address, is not
// found. The [school] layout above has already turned away anyone not of the
// school.

export async function generateMetadata({ params }: { params: Promise<{ month: string }> }): Promise<Metadata> {
  const { month } = await params;
  const first = monthFromSlug(month);
  return { title: `${first ? words.payslipTitle(monthWords(first)) : words.title} — Rahat` };
}

const H2 = "text-[22px] font-semibold leading-[1.25] text-text";

function Lines({ heading, lines, totalLabel, total }: { heading: string; lines: PayLine[]; totalLabel: string; total: number | null }) {
  if (lines.length === 0 && total === null) return null;
  return (
    <section aria-label={heading} className="min-w-0 rounded-xl border border-border bg-surface p-5">
      <h2 className={H2}>{heading}</h2>
      <table className="mt-3 w-full border-collapse text-[18px] leading-[1.45]">
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="border-t border-border">
              <td className="py-2 pr-4 text-text">{l.label}</td>
              <td className="py-2 text-right text-text tabular-nums whitespace-nowrap">{formatRupees(l.amount)}</td>
            </tr>
          ))}
          {total !== null ? (
            <tr className="border-t-2 border-edge">
              <td className="py-2 pr-4 font-semibold text-text">{totalLabel}</td>
              <td className="py-2 text-right font-semibold text-text tabular-nums whitespace-nowrap">{formatRupees(total)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}

export default async function PayslipPage({ params }: { params: Promise<{ school: string; month: string }> }) {
  const { school, month } = await params;
  const first = monthFromSlug(month);
  if (!first) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const row = await readMyPayslip(actor, first);
  if (!row) notFound();
  const v = payslipView(row);
  const label = monthWords(v.month);
  const hasLines = v.earnings.length + v.deductions.length > 0;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/pay`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToPay}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.payslipTitle(label)}</h1>
      <p className={`mt-2 text-[18px] leading-[1.5] ${v.paidOn ? "text-text" : "text-muted"}`}>{paidWords(v.paidOn, words.notPaid)}</p>
      {v.code ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-muted">
          {words.employeeCode}: {v.code}
        </p>
      ) : null}
      {v.net !== null ? (
        <p className="mt-5">
          <span className="block text-[15px] font-medium leading-[1.5] text-muted">{words.net}</span>
          <span className="block font-heading text-[36px] font-semibold leading-tight text-text tabular-nums">{formatRupees(v.net)}</span>
        </p>
      ) : null}
      {!v.addsUp ? (
        <p className={`mt-5 rounded-xl border-2 border-error bg-sheet p-4 text-[16px] leading-[1.5] text-text ${PROSE}`}>
          <strong className="font-semibold text-error">{words.doesNotAddUpShort}.</strong> {words.doesNotAddUp}
        </p>
      ) : null}
      {hasLines || v.gross !== null || v.totalDeductions !== null ? (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <Lines heading={words.earnings} lines={v.earnings} totalLabel={words.gross} total={v.gross} />
          <Lines heading={words.deductions} lines={v.deductions} totalLabel={words.totalDeductions} total={v.totalDeductions} />
        </div>
      ) : null}
      {!hasLines ? <p className={`mt-6 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.noLines}</p> : null}
      <div className="mt-8">
        <DownloadPayslip payslipId={v.id} />
      </div>
      <p className="mt-4 text-[15px] leading-[1.5] text-muted">{words.recordedOn(dayWords(indianDay(v.createdAt)))}</p>
    </div>
  );
}
