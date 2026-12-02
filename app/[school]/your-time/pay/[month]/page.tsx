import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { YOUR_TIME_WORDS as words } from "@/lib/leaving/your-time-words";
import { monthFromSlug, monthWords, payslipView } from "@/lib/pay/payslip";
import { readMyPayslip } from "@/lib/pay/reads";
import { PAY_WORDS } from "@/lib/pay/words";
import { leaverForPage } from "@/lib/school/leaver-actor";
import PayslipBody from "../../../pay/PayslipBody";

// One month's payslip on "Your time at the school" (the leaving plan, Part 9,
// check 8): the leaver's own, read by their own staff row through
// lib/pay/reads.ts, which the payslips rule allows in their days
// (20261202230000). The body and Download as PDF are My pay's
// (../../../pay/PayslipBody.tsx). "I have not received it" is left out: it
// reaches whoever looks after salaries, and a leaver writes only to the
// office, from Your time at the school.

export const metadata: Metadata = { title: "Your payslip — Rahat" };

export default async function YourTimePayslipPage({ params }: { params: Promise<{ school: string; month: string }> }) {
  const { school, month } = await params;
  const first = monthFromSlug(month);
  if (!first) notFound();
  const actor = await leaverForPage(school);
  if (!actor) notFound();

  const row = await readMyPayslip(actor, first);
  if (!row) notFound();
  const v = payslipView(row);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/your-time`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToYourTime}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{PAY_WORDS.payslipTitle(monthWords(v.month))}</h1>
      <PayslipBody view={v} />
    </div>
  );
}
