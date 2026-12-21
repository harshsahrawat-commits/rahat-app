/**
 * A Board rule's shortage list for the principal and the admin
 * (docs/attendance-rules.md, "The shortage list"; the owner's answer 4a of
 * 22 November 2026): from the day after the rule's day, the children of the
 * Class who were under the line on that day, each with their days in school,
 * the days away of each kind with medical leave apart, the leaves the family
 * told and the warnings the school kept, and the same list to download. It
 * is the evidence a shortage case to the Board needs; Rahat does not send it.
 *
 * Only the principal and the admin reach it (seesClasses), and only the
 * Sections whose register the person reads are counted
 * (../../attendance-rules-read.ts). A rule of the school's own, or one not in
 * this school, is not found. Every read goes through the person's own
 * sign-in, and one that fails reaches the "couldn't load" screen (#75).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { todayInIndia } from "@/lib/attendance/register";
import { SCHOOL_RULE_WORDS } from "@/lib/attendance-rules/school";
import { SHORTAGE_WORDS as W, shortageCsv } from "@/lib/attendance-rules/shortage";
import { STAFF_RULE_WORDS as RULES } from "@/lib/attendance-rules/staff";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolWords } from "../../../admin/school-words";
import { classesWords } from "../../copy";
import Crumbs from "../../Crumbs";
import { seesClasses } from "../../read";
import { readShortageList } from "../../attendance-rules-read";
import DownloadList from "./DownloadList";

type Params = Promise<{ school: string; ruleId: string }>;

/** The list once per request, for the tab's title and the page. */
const listFor = cache(async (school: string, ruleId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !seesClasses(actor.role)) return null;
  return readShortageList(actor, ruleId, todayInIndia());
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { school, ruleId } = await params;
  const list = await listFor(school, ruleId);
  return list ? { title: W.tabTitle(list.className) } : {};
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const CELL = "whitespace-nowrap px-4 py-2.5 align-top";
const inWords = (iso: string) => dayInWords(iso) ?? iso;

export default async function ShortageListPage({ params }: { params: Params }) {
  const { school, ruleId } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);

  if (!seesClasses(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{SCHOOL_RULE_WORDS.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }

  const list = await listFor(school, ruleId);
  if (!list) notFound();
  const { rule } = list;
  const until = inWords(rule.countedUntil);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: SCHOOL_RULE_WORDS.heading, href: `/${school}/classes/attendance-rules` },
          { label: W.crumb(list.className) },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{W.heading(list.className, rule.minPercent, until)}</h1>
      <p className="mt-2 text-[17px] text-text">{RULES.rule(RULES.kinds[rule.setBy], rule.minPercent, until)}</p>
      {rule.source ? <p className="text-[15px] text-muted">{SCHOOL_RULE_WORDS.source(rule.source)}</p> : null}

      {!list.final ? (
        <p className={`mt-6 text-text text-[18px] leading-[1.55] ${PROSE}`}>{W.notYet(inWords(list.readyOn))}</p>
      ) : (
        <>
          {list.correctableUntil ? (
            <p className={`mt-6 rounded-md border border-border bg-primary-tint px-4 py-3 text-[16px] text-text ${PROSE}`}>{W.correctable(until, inWords(list.correctableUntil))}</p>
          ) : null}
          <p className="mt-6 text-[18px] text-text tabular-nums">{W.summary(list.below.length, list.counted, rule.minPercent, until)}</p>
          {list.below.length > 0 ? (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <DownloadList csv={shortageCsv(list)} fileName={W.fileName(list.className, until)} label={W.download} />
                <p className="text-[15px] text-muted">{W.downloadHint}</p>
              </div>
              {/* Said once: Classes › Attendance rules also shows a warning kept after the rule's day, which this list leaves out. */}
              <p className="mt-6 text-[16px] text-text">{W.evidenceUpTo(until)}</p>
              {/* Each child's days on one row and, under it, the leaves and warnings behind them, so the page fits a laptop's width. */}
              <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-surface">
                <table className="w-full border-collapse text-left text-[16px]">
                  <thead>
                    <tr className="text-[15px] text-muted">
                      <th scope="col" className={`${CELL} font-medium`}>
                        {W.cols.name}
                      </th>
                      <th scope="col" className={`${CELL} font-medium`}>
                        {W.cols.admission}
                      </th>
                      <th scope="col" className={`${CELL} font-medium`}>
                        {W.cols.section}
                      </th>
                      <th scope="col" className={`${CELL} text-right font-medium`}>
                        {W.cols.inSchool}
                      </th>
                      <th scope="col" className={`${CELL} text-right font-medium`}>
                        {W.cols.percent}
                      </th>
                      <th scope="col" className={`${CELL} text-right font-medium`}>
                        {W.cols.absent}
                      </th>
                      <th scope="col" className={`${CELL} text-right font-medium`}>
                        {W.cols.leave}
                      </th>
                      <th scope="col" className={`${CELL} text-right font-medium`}>
                        {W.cols.medical}
                      </th>
                    </tr>
                  </thead>
                  {list.below.map((c) => (
                    <tbody key={c.studentId} className="border-t border-border tabular-nums">
                      <tr>
                        <th scope="row" className={`${CELL} font-normal`}>
                          <Link href={childPageFrom(school, c.studentId, `/${school}/classes/attendance-rules/${ruleId}`, SCHOOL_RULE_WORDS.heading)} className="font-medium text-primary underline-offset-4 hover:underline">
                            {c.name}
                          </Link>
                        </th>
                        <td className={`${CELL} text-muted`}>{c.admissionNo ?? W.none}</td>
                        <td className={CELL}>{c.section}</td>
                        <td className={`${CELL} text-right`}>{W.inSchool(c.standing.present, c.standing.marked)}</td>
                        <td className={`${CELL} text-right font-semibold text-error`}>{RULES.figure(c.standing.percent)}</td>
                        <td className={`${CELL} text-right`}>{c.standing.absent}</td>
                        <td className={`${CELL} text-right`}>{c.standing.approvedLeave}</td>
                        <td className={`${CELL} text-right`}>{c.standing.medicalLeave}</td>
                      </tr>
                      <tr>
                        <td colSpan={8} className="px-4 pb-4 pt-0">
                          <div className="grid grid-cols-1 gap-x-10 gap-y-3 text-[15px] lg:grid-cols-2">
                            <Evidence label={W.cols.told} items={c.leaves.map(W.leave)} none={c.leavesHidden ? W.hidden : W.none} />
                            <Evidence label={W.cols.warned} items={c.warnings.map(W.warning)} none={c.warningsHidden ? W.hidden : W.none} />
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  ))}
                </table>
              </div>
            </>
          ) : null}
          {list.noDays.length > 0 ? (
            <p className={`mt-4 text-[16px] text-muted ${PROSE}`}>{W.noDays(list.noDays.map((c) => `${c.name} (${c.section})`).join(", "))}</p>
          ) : null}
          <p className={`mt-6 text-[15px] text-muted ${PROSE}`}>{W.note}</p>
        </>
      )}
    </section>
  );
}

/** The leaves told or the warnings kept under a child's row, each on its own line. */
function Evidence({ label, items, none }: { label: string; items: string[]; none: string }) {
  return (
    <div>
      <p className="text-muted">{label}</p>
      {items.length === 0 ? (
        <p className="text-muted">{none}</p>
      ) : (
        <ul className="flex flex-col gap-1 text-text">
          {items.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
