import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MoveOn from "@/components/app/MoveOn";
import { todayInIndia } from "@/lib/attendance/register";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { monthFromSlug, monthSlug, monthWords } from "@/lib/pay/payslip";
import { monthOf } from "@/lib/pay/salaries";
import { readSalaryMonths, salariesForPage } from "@/lib/pay/salaries-reads";
import { SALARIES_WORDS as words } from "@/lib/pay/salaries-words";

// Salaries, the accounts office's view of every employee's pay (docs/pay.md;
// group 2's salary flow, pull request 3; the owner's decisions 2a and 3a of
// 15 November 2026), from its row in the side menu: a card for this month,
// the one before, and every month with a save, newest first, each with "52 of
// 60 recorded, 50 paid" and the way to the month's list; and a picker for an
// older month.
//
// Only for whoever looks after salaries at this school today, whoever the
// admin gave "See salaries" (audit F-017, b22), who reads it with its own
// intro and records nothing, and the school's admin (salariesForPage(), the
// database's schools_i_see_pay(); #1051); everyone else, a principal without
// the tick included, finds it not there. The [school] layout above has
// already turned away anyone not of the school.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function SalariesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const { school } = await params;
  const actor = await salariesForPage(school);
  if (!actor) notFound();

  const thisMonth = monthOf(todayInIndia());
  // "Other month" sends the month here, so the picker needs no script.
  // A browser that draws the picker as a plain box lets anything through, so a
  // month that is not one, or one still to come, says so under the picker.
  const asked = (await searchParams).month;
  let askedWrong = false;
  if (typeof asked === "string") {
    const first = monthFromSlug(asked);
    if (first && first <= thisMonth) return <MoveOn href={`/${school}/salaries/${monthSlug(first)}`} />;
    askedWrong = true;
  }

  const months = await readSalaryMonths(actor, thisMonth);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{actor.records ? words.intro : words.introSeeOnly}</p>
      <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {months.map(({ month, counts }) => {
          const label = monthWords(month);
          return (
            <li key={month} className="flex min-w-0 flex-col rounded-xl border border-border bg-surface p-5">
              <h2 className="text-[22px] font-semibold leading-[1.25] text-text">{label}</h2>
              {counts ? (
                <p className="mt-1 text-[18px] leading-[1.45] text-text tabular-nums">{words.counts(counts.recorded, counts.onStaff, counts.paid)}</p>
              ) : (
                <p className="mt-1 text-[16px] leading-[1.45] text-error">{words.countsFailed}</p>
              )}
              <div className="mt-auto pt-3">
                <a
                  href={`/${school}/salaries/${monthSlug(month)}`}
                  className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                >
                  {words.openMonth(label)}
                </a>
              </div>
            </li>
          );
        })}
      </ul>
      <form method="get" action={`/${school}/salaries`} className="mt-10 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[15px] font-medium text-text">{words.another}</span>
          <input
            type="month"
            name="month"
            required
            min="2000-01"
            max={monthSlug(thisMonth)}
            placeholder="2026-10"
            aria-describedby="another-month-hint"
            aria-invalid={askedWrong || undefined}
            className="min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
        </label>
        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted"
        >
          {words.open}
        </button>
        <p id="another-month-hint" role={askedWrong ? "alert" : undefined} className={`w-full text-[15px] ${askedWrong ? "text-error" : "text-muted"}`}>
          {askedWrong ? words.anotherWrong(monthWords(thisMonth)) : words.anotherHint}
        </p>
      </form>
    </div>
  );
}
