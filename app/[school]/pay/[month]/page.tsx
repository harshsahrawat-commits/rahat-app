import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { monthFromSlug, monthWords, payslipView } from "@/lib/pay/payslip";
import { readMyPayslip } from "@/lib/pay/reads";
import { PAY_WORDS as words } from "@/lib/pay/words";
import { staffForPage } from "@/lib/school/staff-actor";
import PayslipBody from "../PayslipBody";
import NotReceived from "./NotReceived";

// One month's payslip for the member of staff it belongs to (docs/pay.md;
// group 2's salary flow, pull request 2; the owner's decision 1b of 15
// November 2026), from a month on My pay: paid on (or not yet), the
// earnings and the deductions as the accounts office's sheet gave them, the
// totals, the net pay, "Does not add up" where the database found the
// lines, the totals and the net disagree, and Download as PDF: the body is
// ../PayslipBody.tsx, which the accounts office's view of anyone's month
// draws too. Under it, "I have not received it" (./NotReceived.tsx; the
// owner's 4a), which reaches whoever looks after salaries in Messages.
//
// The address names the month (/pay/2026-10), and the page shows the
// version in force (the highest). Only the person's OWN payslip, read by
// lib/pay/reads.ts by their own staff row in this school, never by the
// database's rule alone, which lets whoever looks after salaries read
// everyone's: a month of theirs with no record, or any other address, is not
// found. The [school] layout above has already turned away anyone not of the
// school.

export async function generateMetadata({ params }: { params: Promise<{ school: string; month: string }> }): Promise<Metadata> {
  const { school, month } = await params;
  const first = monthFromSlug(month);
  // The tab names the page only for staff of this school, as the page itself decides (#880).
  if (!first || !(await staffForPage(school))) return { title: "Page not found — Rahat" };
  return { title: `${words.payslipTitle(monthWords(first))} — Rahat` };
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

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/pay`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToPay}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.payslipTitle(label)}</h1>
      <PayslipBody view={v} />
      <NotReceived school={school} month={month} />
    </div>
  );
}
