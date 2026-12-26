import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayWords, formatRupees, indianDay, monthFromSlug, monthSlug, monthWords, paidWords, payslipView, rupees } from "@/lib/pay/payslip";
import { monthOf } from "@/lib/pay/salaries";
import { readStaffMonth, salariesForPage } from "@/lib/pay/salaries-reads";
import { SALARIES_WORDS as words } from "@/lib/pay/salaries-words";
import { PAY_WORDS } from "@/lib/pay/words";
import { isUuid } from "@/lib/school/sessions";
import PayslipBody from "../../../pay/PayslipBody";
import DownloadPayslip from "../../../pay/[month]/DownloadPayslip";

// One person's month for the accounts office (docs/pay.md; group 2's salary
// flow, pull request 3; the owner's 3a of 15 November 2026: "Accounts sees
// everyone's"), from their row on the month's list: the payslip in force,
// drawn as the person sees it on My pay (../../../pay/PayslipBody.tsx), and
// under it every earlier record of the month, each with its PDF, which says
// on the page that it was replaced. The person sees only the newest; the
// earlier ones stay on record for the accounts office (the build order's
// reading 5).
//
// Only for whoever sees salaries at this school today (salariesForPage()):
// whoever looks after them, and whoever the admin gave "See salaries" (audit
// F-017, b22), who is not told to tick anyone paid. The person is read as one
// of this school's staff, so an id from another school is not found. A month
// up to this one only.

async function person(school: string, month: string, staffId: string) {
  const first = monthFromSlug(month);
  if (!first || first > monthOf(todayInIndia()) || !isUuid(staffId)) return null;
  const actor = await salariesForPage(school);
  if (!actor) return null;
  const found = await readStaffMonth(actor, staffId, first);
  return found ? { first, records: actor.records, ...found } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ school: string; month: string; staffId: string }> }): Promise<Metadata> {
  const { school, month, staffId } = await params;
  const first = monthFromSlug(month);
  // The tab names the page only for who may open it, as the page itself decides (#880).
  if (!first || first > monthOf(todayInIndia()) || !isUuid(staffId) || !(await salariesForPage(school))) return { title: "Page not found — Rahat" };
  return { title: `${words.monthTitle(monthWords(first))} — Rahat` };
}

export default async function SalaryPersonPage({ params }: { params: Promise<{ school: string; month: string; staffId: string }> }) {
  const { school, month, staffId } = await params;
  const found = await person(school, month, staffId);
  if (!found) notFound();
  const { first, records, person: p, versions } = found;
  const label = monthWords(first);
  const name = p.full_name?.trim() || words.noName;
  const [inForce, ...earlier] = versions;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a
          href={`/${school}/salaries/${monthSlug(first)}`}
          className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text"
        >
          ← {words.backToMonth(label)}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.personTitle(name, label)}</h1>
      {inForce ? (
        <PayslipBody view={payslipView(inForce)} />
      ) : (
        <p className={`mt-6 rounded-xl border border-border bg-surface p-5 text-[18px] leading-[1.5] text-text ${PROSE}`}>{records ? words.nothingForPerson : words.nothingForPersonSeeOnly}</p>
      )}
      {earlier.length > 0 ? (
        <section aria-labelledby="earlier-records" className="mt-10">
          <h2 id="earlier-records" className="text-[22px] font-semibold leading-[1.25] text-text">
            {words.earlier}
          </h2>
          <p className={`mt-2 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.earlierHint}</p>
          <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {earlier.map((v) => {
              const net = rupees(v.net);
              return (
                <li key={v.id} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5">
                  <p className="text-[18px] font-semibold leading-[1.4] text-text">{words.recorded(dayWords(indianDay(v.created_at)))}</p>
                  <p className={`mt-1 text-[16px] leading-[1.5] ${v.paid_on ? "text-text" : "text-muted"}`}>{paidWords(v.paid_on, PAY_WORDS.notPaid)}</p>
                  {net !== null ? <p className="mt-1 text-[16px] leading-[1.5] text-text tabular-nums">{`${PAY_WORDS.net}: ${formatRupees(net)}`}</p> : null}
                  <div className="mt-auto pt-3">
                    <DownloadPayslip payslipId={v.id} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
