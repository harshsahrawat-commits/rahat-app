import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { formatRupees, monthSlug, monthWords, paidWords, rupees } from "@/lib/pay/payslip";
import { readMyMonths } from "@/lib/pay/reads";
import { PAY_WORDS as words } from "@/lib/pay/words";
import { staffForPage } from "@/lib/school/staff-actor";

// My pay for every member of staff (docs/pay.md; group 2's salary flow,
// pull request 2; the owner's decision 1b of 15 November 2026), from "See my
// pay" on My details (its side-menu row comes with the Salaries page's): a
// card per month the accounts office recorded, newest first, each with
// whether it was paid and on which day, the net pay, and the way to the full
// payslip.
//
// Only the person's OWN payslips, read by lib/pay/reads.ts by their own staff
// row in this school: the database's rule would let whoever looks after
// salaries read the whole school's (payslips_own_or_accounts_read), and
// Accounts' view of everyone is the Salaries page. A month with no record is
// not shown: Rahat knows only what the accounts office recorded. The
// [school] layout above has already turned away anyone not of the school.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function MyPayPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  const months = await readMyMonths(actor);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      {months.length === 0 ? (
        <p className={`mt-8 rounded-xl border border-border bg-surface p-5 text-[18px] leading-[1.5] text-text ${PROSE}`}>{words.empty}</p>
      ) : (
        <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {months.map((m) => {
            const net = rupees(m.net);
            const label = monthWords(m.month);
            return (
              <li key={m.month} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5">
                <h2 className="text-[22px] font-semibold leading-[1.25] text-text">{label}</h2>
                <p className={`mt-1 text-[18px] leading-[1.45] ${m.paid_on ? "text-text" : "text-muted"}`}>{paidWords(m.paid_on, words.notPaid)}</p>
                {net !== null ? <p className="mt-3 font-heading text-[28px] font-semibold leading-tight text-text tabular-nums">{formatRupees(net)}</p> : null}
                {m.adds_up === false ? <p className="mt-2 text-[15px] font-medium leading-[1.5] text-error">{words.doesNotAddUpShort}</p> : null}
                <div className="mt-auto pt-3">
                  <a
                    href={`/${school}/pay/${monthSlug(m.month)}`}
                    aria-label={`${words.seePayslip}, ${label}`}
                    className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                  >
                    {words.seePayslip}
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
