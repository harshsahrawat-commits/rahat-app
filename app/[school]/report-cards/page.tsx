/**
 * Report cards, for whoever issues them (the documents' core, pull request
 * 11, part b, second half; the owner's answer 2a of 3 November 2026): every
 * class whose cards the person issues, with how many of the term's cards are
 * waiting for them, were sent back or are issued. Each opens the Section's
 * own page (./[sectionId]), where the cards are issued child by child or
 * sent back with a note. The principal and the admin open any Section's
 * cards, sent or not (the brief's default).
 *
 * Every issuer reaches it from Waiting for you while cards wait. The
 * principal (whoever holds reports.issue for the children) and the school's
 * admin also open each Section's own cards (./[sectionId]) from its page
 * under Classes; someone else given reports.issue keeps a way back here from
 * Your responsibilities on the home page (#533), and sees only the Sections
 * in their reach. Anyone else is told who issues report cards. ?term= picks a term of the current session. Plain
 * links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardTerms } from "@/lib/documents/card-records";
import { issuesCards, readCardCounts, readIssuerSections } from "@/lib/documents/issuer-cards";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { ISSUER_CARDS_COPY as COPY } from "./copy";

export const metadata: Metadata = { title: COPY.tabTitle };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3] tracking-tight";
const LINK = "text-primary underline-offset-4 hover:underline";

export default async function IssuerReportCardsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ term?: string | string[] }>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!issuesCards(actor)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notIssuer}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notIssuerHint}</p>
        </div>
      </section>
    );
  }

  const { terms, first } = await readCardTerms(actor.supabase, actor.schoolId, todayInIndia());
  const termId = terms.find((t) => t.id === (typeof asked.term === "string" ? asked.term : undefined))?.id ?? first;
  if (!termId) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noTerms}</p>
      </section>
    );
  }
  const [sections, counts] = await Promise.all([readIssuerSections(actor), readCardCounts(actor, termId)]);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className={H1}>{COPY.heading}</h1>
      <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>

      {terms.length > 1 ? (
        <nav aria-label={COPY.term} className="mt-5 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[15px] font-medium text-muted">{COPY.term}</span>
          {terms.map((t) => (
            <a
              key={t.id}
              href={`/${school}/report-cards?term=${t.id}`}
              aria-current={t.id === termId ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-[15px] font-medium ${
                t.id === termId ? "border-primary bg-current-page shadow-current-page text-text" : "border-border bg-bg text-text hover:border-muted"
              }`}
            >
              {t.name}
            </a>
          ))}
        </nav>
      ) : null}

      <section aria-labelledby="classes" className="mt-8 max-w-[64rem]">
        <h2 id="classes" className={H2}>
          {COPY.classes}
        </h2>
        {sections.length === 0 ? (
          <p className="mt-3 text-text text-[18px]">{COPY.noClasses}</p>
        ) : (
          <table className="mt-3 w-full border-collapse text-left text-[16px]">
            <thead>
              <tr className="border-b border-border text-[15px] text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">
                  {COPY.cls}
                </th>
                <th scope="col" className="py-2 pr-4 font-medium tabular-nums">
                  {COPY.waitingCol}
                </th>
                <th scope="col" className="py-2 pr-4 font-medium tabular-nums">
                  {COPY.sentBackCol}
                </th>
                <th scope="col" className="py-2 pr-4 font-medium tabular-nums">
                  {COPY.issuedCol}
                </th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">{COPY.open}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sections.map((s) => {
                const c = counts.get(s.id);
                return (
                  <tr key={s.id} className="border-b border-border">
                    <td className="py-3 pr-4 font-medium text-text">{s.label}</td>
                    <td className={`py-3 pr-4 tabular-nums ${c?.waiting ? "font-semibold text-text" : "text-muted"}`}>{COPY.counts(c?.waiting ?? 0)}</td>
                    <td className="py-3 pr-4 tabular-nums text-muted">{COPY.counts(c?.sent_back ?? 0)}</td>
                    <td className="py-3 pr-4 tabular-nums text-muted">{COPY.counts(c?.issued ?? 0)}</td>
                    <td className="py-3">
                      <a href={`/${school}/report-cards/${s.id}?term=${termId}`} className={`${LINK} font-medium`}>
                        {COPY.open}
                        <span className="sr-only"> {s.label}</span>
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </section>
  );
}
