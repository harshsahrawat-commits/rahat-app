/**
 * The Leave page (docs/leave.md, "The Leave page"), every member of staff's:
 * her days left of each kind of leave, Apply, and her leave of the last year
 * and still to come with Take back, Cancel and "I'm back today". For whoever
 * approves leave, "To decide" comes first, with Approve and Decline, then
 * the approved leave of the people they approve, to cancel or end early, and
 * "Record leave for someone" for a person who told them instead. The
 * admin's account takes no leave of its own, so the admin sees only what
 * waits for them and the way to School set-up › Leave.
 *
 * "Plans for long leave" lists the leave longer than two weeks of the people
 * whose leave they approve and of the teachers whose cover they arrange,
 * each opening Rahat's plan for it (./plan/page.tsx).
 *
 * Reached from "Leave" in the side menu, from "Decide" in "Waiting for you"
 * and the bell, and from leave news in "For your information". Every read
 * names the person's own staff row or the people whose leave they approve
 * today (./read.ts); the long leaves of the teachers they arrange cover for
 * come from those teachers' absences (./plan-read.ts).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { balanceInWords, datesInWords, dayInWords, inPageOrder, waitingInWords } from "@/lib/leave/view";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { CoverVoice, VoiceLine } from "../cover/voice";
import ApplyForm from "./ApplyForm";
import ApprovedLeave from "./ApprovedLeave";
import EmergencyToDecide from "./EmergencyToDecide";
import MyLeave from "./MyLeave";
import ToDecide from "./ToDecide";
import { LEAVE_COPY } from "./copy";
import { readLongLeavesIPlan } from "./plan-read";
import { readLeavePage } from "./read";

export const metadata: Metadata = { title: `${LEAVE_COPY.title} — Rahat` };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading text-[26px] font-semibold text-text";
const LINK =
  "inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary";

export default async function LeavePage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  // One reading of the server's clock: today, and the moment the forms work today out from again (#919).
  const drawnAt = Date.now();
  const today = todayInIndia(new Date(drawnAt));
  const [page, plans] = await Promise.all([readLeavePage(actor, today), readLongLeavesIPlan(actor, today)]);
  const approves = page.people.length > 0;

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className={H1}>{LEAVE_COPY.title}</h1>
      <p className={`mt-3 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{page.takesLeave ? LEAVE_COPY.intro : LEAVE_COPY.adminIntro}</p>
      {!page.takesLeave ? (
        <a href={`/${school}/admin/leave`} className={LINK}>
          {LEAVE_COPY.setUpLink}
        </a>
      ) : null}

      <CoverVoice>
        {/* Where Take back, Cancel, "I'm back today", Approve, Decline and an approver's Cancel and "Back today" speak, since the row or card they were in goes. */}
        <VoiceLine className="mt-4" />

        {approves || page.toDecide.length > 0 || page.emergencies.length > 0 ? (
          <section id="decide" aria-labelledby="decide-heading" className="mt-10 scroll-mt-6">
            <h2 id="decide-heading" className={H2}>
              {LEAVE_COPY.decide.heading}
            </h2>
            <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{LEAVE_COPY.decide.intro}</p>
            {page.toDecide.length > 0 || page.emergencies.length === 0 ? <ToDecide slug={school} today={today} items={page.toDecide} /> : null}
            <EmergencyToDecide slug={school} items={page.emergencies} />
            {page.toEnd.length > 0 ? (
              <div className="mt-8">
                <h3 className="text-[20px] font-semibold leading-[1.3] text-text">{LEAVE_COPY.approved.heading}</h3>
                <p className={`mt-1 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{LEAVE_COPY.approved.intro}</p>
                <ApprovedLeave slug={school} today={today} items={page.toEnd} />
              </div>
            ) : null}
            {approves && page.types.length > 0 ? (
              <details className="mt-6">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
                  {LEAVE_COPY.record.heading}
                </summary>
                <div className="mt-1 max-w-[48rem]">
                  <p className={`text-[15px] leading-[1.55] text-muted ${PROSE}`}>{LEAVE_COPY.record.hint}</p>
                  <ApplyForm id="record" mode="record" slug={school} today={today} drawnAt={drawnAt} types={page.types} people={page.people} />
                </div>
              </details>
            ) : null}
          </section>
        ) : null}

        {plans.length > 0 ? (
          <section id="plans" aria-labelledby="plans-heading" className="mt-10 scroll-mt-6">
            <h2 id="plans-heading" className={H2}>
              {LEAVE_COPY.plans.heading}
            </h2>
            <p className={`mt-2 text-[16px] leading-[1.55] text-muted ${PROSE}`}>{LEAVE_COPY.plans.intro}</p>
            <ul className="mt-4 grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
              {plans.map((l) => {
                const when = datesInWords(l.startsOn, l.endsOn);
                return (
                  <li key={`${l.staffId}:${l.startsOn}`} className="rounded-md border border-border bg-surface px-4 py-3">
                    <p className="text-[17px] font-semibold leading-[1.35] text-text">{l.name}</p>
                    <p className="mt-1 text-[15px] leading-[1.45] text-text">{when}</p>
                    {l.waiting ? <p className="text-[14px] leading-[1.45] text-muted">{LEAVE_COPY.plans.waiting}</p> : null}
                    <a href={`/${school}/leave/plan?who=${l.staffId}&from=${l.startsOn}`} aria-label={LEAVE_COPY.plans.openAria(l.name, when)} className={LINK}>
                      {LEAVE_COPY.plans.open}
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {page.takesLeave ? (
          <>
            <section aria-labelledby="days-heading" className="mt-10">
              <h2 id="days-heading" className={H2}>
                {LEAVE_COPY.days.heading}
              </h2>
              {page.year ? (
                <p className="mt-1 text-[15px] text-muted">{LEAVE_COPY.days.yearFrom(dayInWords(page.year.startsOn), dayInWords(page.year.endsOn))}</p>
              ) : null}
              {page.balances.length === 0 ? (
                <p className="mt-3 text-[18px] text-text">{LEAVE_COPY.days.none}</p>
              ) : (
                <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
                  {page.balances.map((b) => {
                    const waiting = waitingInWords(b);
                    return (
                      <li key={b.typeId} className="rounded-md border border-border bg-surface px-4 py-3">
                        <p className="text-[16px] font-semibold leading-[1.35] text-text">{b.name}</p>
                        <p className="mt-1 text-[15px] leading-[1.45] text-text">{balanceInWords(b)}</p>
                        {waiting ? <p className="text-[14px] leading-[1.45] text-muted">{waiting}</p> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <div className="mt-10 grid gap-x-12 gap-y-10 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              {page.types.length > 0 ? (
                <section aria-labelledby="apply-heading">
                  <h2 id="apply-heading" className={H2}>
                    {LEAVE_COPY.apply.heading}
                  </h2>
                  <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{LEAVE_COPY.apply.hint}</p>
                  <ApplyForm id="apply" mode="self" slug={school} today={today} drawnAt={drawnAt} types={page.types} leftOn={page.myLeftOn} />
                </section>
              ) : null}
              <section aria-labelledby="mine-heading">
                <h2 id="mine-heading" className={H2}>
                  {LEAVE_COPY.mine.heading}
                </h2>
                <MyLeave slug={school} today={today} leaves={inPageOrder(page.mine, today)} />
              </section>
            </div>
          </>
        ) : null}
      </CoverVoice>
    </div>
  );
}
