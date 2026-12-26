/**
 * The plan for a long leave (docs/leave.md, "The plan for a long leave"):
 * for one long leave (the school's length), Rahat's suggestion by the school's
 * rules of who takes each of her classes, who stands in as Class teacher of
 * her Section, and how many periods a week nobody is free for
 * (lib/leave/long-leave-plan.ts). Unless LONG_LEAVE_PLAN is off, the plan is the
 * one Rahat's model wrote, with who sets each paper, what each event needs and
 * who could hold their other duties (./RahatPart.tsx); the rules' plan shows
 * until it is written, when it failed and when it is out of date, and the page
 * says which. For whoever approves her leave, from her
 * application on, and whoever arranges cover for one of her Sections once it
 * is approved. Whoever arranges cover for her classes may apply it once it is
 * approved (the owner's answer "1. a" of 20 November 2026): Apply hands each
 * group and Class teacher post of the Sections they arrange to its colleague
 * for her leave's days (./ApplyPlan.tsx, app/actions/leave-plan.ts). Her
 * approver sees the plan and what was applied, and applies nothing. What was
 * applied shows under "Applied"; the rest stays a suggestion.
 *
 * Reached from "Plans for long leave" on the Leave page, as
 * /leave/plan?who=<her staff id>&from=<her first day>. The leave is looked
 * up among the person's own (./plan-read.ts), so an address for anyone else
 * shows only that it isn't theirs.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { addDays } from "@/lib/calendar/days";
import { itemsToApply } from "@/lib/leave/long-leave-plan";
import { datesInWords, dayInWords } from "@/lib/leave/view";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isIsoDay } from "@/lib/timetable/cover-day";
import { schoolCalendars } from "../../calendar-reads";
import { CoverVoice, VoiceLine } from "../../cover/voice";
import { sectionsIArrange } from "../../cover/read";
import { LEAVE_COPY } from "../copy";
import { readLongLeavePlan, readLongLeavesIPlan } from "../plan-read";
import ApplyPlan from "./ApplyPlan";
import RahatPart, { RahatNotice } from "./RahatPart";

export const metadata: Metadata = { title: `${LEAVE_COPY.plan.title} — Rahat` };

const P = LEAVE_COPY.plan;
const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading text-[26px] font-semibold text-text";
const CELL = "px-4 py-3 text-left align-top";

function Back({ school }: { school: string }) {
  return (
    <a
      href={`/${school}/leave`}
      className="inline-flex min-h-[44px] items-center text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text"
    >
      <span aria-hidden="true">←&nbsp;</span>
      {P.back}
    </a>
  );
}

export default async function LongLeavePlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ who?: string | string[]; from?: string | string[] }>;
}) {
  const { school } = await params;
  const { who, from } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();
  const leaves = typeof who === "string" && isIsoDay(from) ? await readLongLeavesIPlan(actor, today) : [];
  const leave = leaves.find((l) => l.staffId === who && l.startsOn === from);

  if (!leave) {
    return (
      <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
        <Back school={school} />
        <h1 className={`mt-2 ${H1}`}>{P.title}</h1>
        <h2 className="mt-8 text-[20px] font-semibold text-text">{P.notYours.heading}</h2>
        <p className={`mt-2 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{P.notYours.body}</p>
      </div>
    );
  }

  const [page, mine] = await Promise.all([
    readLongLeavePlan(actor, leave, today, await schoolCalendars(actor.schoolId)),
    // Apply is for whoever arranges cover for her classes, once her leave is approved.
    leave.arranges && !leave.waiting ? sectionsIArrange(actor.supabase, actor.schoolId) : Promise.resolve(new Set<string>()),
  ]);
  const toApply = page.kind === "plan" && mine.size > 0 ? itemsToApply(page.plan, page.groupSections, mine) : null;
  const rahat = page.kind === "plan" ? page.rahat : undefined;
  const byRahat = rahat?.state === "written";
  const remaining = page.kind === "plan" && (page.plan.groups.length > 0 || page.plan.classTeacher.length > 0);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <Back school={school} />
      <h1 className={`mt-2 ${H1}`}>{P.heading(leave.name)}</h1>
      <p className="mt-2 text-[18px] text-text">{datesInWords(leave.startsOn, leave.endsOn)}</p>
      {leave.waiting ? <p className="mt-1 text-[16px] text-muted">{P.waiting}</p> : null}
      <p className={`mt-4 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{byRahat ? P.rahat.intro : P.intro}</p>

      {page.kind === "nothing" ? (
        <p className="mt-8 text-[18px] text-text">{P.nothing}</p>
      ) : (
        <CoverVoice>
          {rahat ? <RahatNotice slug={school} staffId={leave.staffId} startsOn={leave.startsOn} rahat={rahat} partlyFree={page.plan.groups.filter((g) => page.partlyFree.includes(g.groupId)).map((g) => g.label)} /> : null}
          {byRahat ? null : (
            <p className={`mt-3 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{P.rules(page.rules.maxADay, page.rules.principal, page.rules.order)}</p>
          )}
          {leave.startsOn < today && !leave.waiting ? <p className={`mt-3 text-[16px] leading-[1.55] text-text ${PROSE}`}>{P.underway(dayInWords(page.from))}</p> : null}
          {leave.endsOn > page.session.endsOn ? (
            <p className={`mt-3 text-[16px] leading-[1.55] text-text ${PROSE}`}>{P.pastSession(page.session.name, dayInWords(page.session.endsOn))}</p>
          ) : null}

          {/* Where Apply speaks: its card goes once nothing is left to apply, and its words with it. */}
          <VoiceLine className="mt-6" />

          {page.applied.length > 0 ? (
            <section aria-labelledby="applied-heading" className="mt-10">
              <h2 id="applied-heading" className={H2}>
                {P.applied.heading}
              </h2>
              <ul className="mt-3 grid gap-3">
                {page.applied.map((c) => (
                  <li key={c.id} className="rounded-md border border-border bg-surface px-4 py-3">
                    <p className="text-[17px] font-semibold leading-[1.35] text-text">
                      {c.kind === "group" ? P.applied.group(c.label, c.name) : P.applied.post(c.label, c.name)}
                    </p>
                    <p className="mt-1 text-[15px] leading-[1.45] text-muted">
                      {P.applied.when(dayInWords(c.fromOn), dayInWords(c.toOn), c.byName, dayInWords(todayInIndia(new Date(c.at))))}
                    </p>
                  </li>
                ))}
              </ul>
              {!remaining ? <p className="mt-4 text-[18px] text-text">{P.applied.allDone}</p> : null}
            </section>
          ) : null}

          {remaining || page.applied.length === 0 ? (
            <>
              <section aria-labelledby="classes-heading" className="mt-10">
                <h2 id="classes-heading" className={H2}>
                  {P.classes.heading}
                </h2>
                {page.plan.groups.length === 0 ? (
                  <p className="mt-3 text-[18px] text-text">{P.classes.none}</p>
                ) : (
                  <div className="mt-4 overflow-x-auto rounded-md border border-border bg-bg">
                    <table className="w-full min-w-[720px] border-collapse text-[17px]">
                      <thead>
                        <tr className="border-b border-border text-[15px] text-muted">
                          <th scope="col" className={`${CELL} font-medium`}>
                            {P.classes.class}
                          </th>
                          <th scope="col" className={`${CELL} font-medium`}>
                            {P.classes.periods}
                          </th>
                          <th scope="col" className={`${CELL} font-medium`}>
                            {P.classes.who}
                          </th>
                          <th scope="col" className={`${CELL} font-medium`}>
                            {P.classes.why}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {page.plan.groups.map((g) => {
                          const words = page.groupWords[g.groupId] ?? { subject: "", sections: "" };
                          // Rahat's own words for a class nobody takes may say that nobody is free, which is untrue of some of its periods.
                          const why = page.partlyFree.includes(g.groupId)
                            ? P.classes.partlyFreeWhy(g.periodsAWeek)
                            : g.reason
                            ? g.reason
                            : !g.takenBy
                            ? P.classes.nobodyWhy
                            : g.takenBy.knows === "subject_and_section"
                              ? P.classes.knows.subject_and_section(words.subject, words.sections)
                              : g.takenBy.knows === "subject"
                                ? P.classes.knows.subject(words.subject)
                                : P.classes.knows.section(words.sections);
                          return (
                            <tr key={g.groupId}>
                              <th scope="row" className={`${CELL} font-medium text-text`}>
                                {g.label}
                              </th>
                              <td className={`${CELL} text-text`}>{g.periodsAWeek}</td>
                              <td className={`${CELL} ${g.takenBy ? "text-text" : "text-muted"}`}>{g.takenBy ? g.takenBy.name : P.classes.nobody}</td>
                              <td className={`${CELL} text-[16px] leading-[1.45] text-muted`}>{why}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <div className="mt-10 grid gap-x-12 gap-y-10 lg:grid-cols-2">
                {page.plan.classTeacher.length > 0 ? (
                  <section aria-labelledby="class-teacher-heading">
                    <h2 id="class-teacher-heading" className={H2}>
                      {P.classTeacher.heading}
                    </h2>
                    <ul className="mt-3 grid gap-3">
                      {page.plan.classTeacher.map((c) => (
                        <li key={c.sectionId} className="rounded-md border border-border bg-surface px-4 py-3">
                          {c.standIn ? (
                            <>
                              <p className="text-[17px] font-semibold leading-[1.35] text-text">{P.classTeacher.standIn(c.label, c.standIn.name)}</p>
                              <p className="mt-1 text-[15px] leading-[1.45] text-muted">{c.reason || P.classTeacher.why(c.standIn.periodsAWeek)}</p>
                            </>
                          ) : (
                            <>
                              <p className="text-[17px] leading-[1.35] text-text">{c.reason ? P.classTeacher.nobodyStands(c.label) : P.classTeacher.nobody(c.label)}</p>
                              {c.reason ? <p className="mt-1 text-[15px] leading-[1.45] text-muted">{c.reason}</p> : null}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                <section aria-labelledby="left-heading">
                  <h2 id="left-heading" className={H2}>
                    {P.left.heading}
                  </h2>
                  <p className="mt-3 text-[18px] text-text">{page.plan.periodsLeft > 0 ? P.left.periods(page.plan.periodsLeft) : P.left.none}</p>
                  {page.partlyFree.length > 0 ? <p className="mt-2 text-[16px] leading-[1.45] text-muted">{P.left.partly}</p> : null}
                </section>
              </div>
            </>
          ) : null}

          {rahat && byRahat ? <RahatPart rahat={rahat} /> : null}

          {toApply && toApply.groups.length + toApply.posts.length > 0 ? (
            <section aria-labelledby="apply-heading" className="mt-12 border-t border-border pt-8">
              <h2 id="apply-heading" className={H2}>
                {P.apply.heading}
              </h2>
              <p className={`mt-3 text-[17px] leading-[1.55] text-text ${PROSE}`}>
                {page.leavesOn
                  ? P.apply.introLeaving(dayInWords(page.applyFrom), dayInWords(leave.endsOn), dayInWords(page.leavesOn), dayInWords(addDays(leave.endsOn, 1)))
                  : P.apply.intro(dayInWords(page.applyFrom), dayInWords(leave.endsOn), dayInWords(addDays(leave.endsOn, 1)))}
              </p>
              <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{P.apply.covers}</p>
              {toApply.othersLeft ? <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{P.apply.othersLeft}</p> : null}
              <ApplyPlan
                slug={school}
                staffId={leave.staffId}
                startsOn={leave.startsOn}
                items={{ groups: toApply.groups, posts: toApply.posts }}
                lines={[
                  ...page.plan.groups.flatMap((g) =>
                    g.takenBy && toApply.groups.some((x) => x.group === g.groupId) ? [P.apply.group(g.label, g.takenBy.name)] : [],
                  ),
                  ...page.plan.classTeacher.flatMap((c) =>
                    c.standIn && toApply.posts.some((x) => x.section === c.sectionId) ? [P.apply.post(c.label, c.standIn.name)] : [],
                  ),
                ]}
              />
            </section>
          ) : toApply && remaining ? (
            <p className={`mt-10 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{toApply.othersLeft ? P.apply.othersLeft : P.apply.nothing}</p>
          ) : null}
        </CoverVoice>
      )}
    </div>
  );
}
