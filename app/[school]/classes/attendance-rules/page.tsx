/**
 * "Attendance rules" for the principal and the admin, opened from the home
 * page's tile (docs/attendance-rules.md, "What the principal and the admin
 * see"; the plan agreed with the owner's answers of 22 November 2026): each
 * Class with a rule this school year, then each of its rules, then each
 * Section with how many of its children are below the line, close to it or
 * meet it, and the children below or close by name, each with their figure,
 * whether the family was warned, and the letter to write. The same count as
 * the Class teacher's Your Class (lib/attendance-rules/school.ts). A Board
 * rule whose day has passed links to its shortage list (./[ruleId]).
 *
 * Only the principal and the admin reach it (seesClasses), and only the
 * Sections whose register the person reads are counted
 * (./attendance-rules-read.ts). Every read goes through the person's own
 * sign-in, and one that fails reaches the "couldn't load" screen (#75).
 * Plain links (#252).
 */

import { childPageFrom } from "@/lib/school/child-back";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { SCHOOL_RULE_WORDS as W, type RuleAcrossClass } from "@/lib/attendance-rules/school";
import { SHORTAGE_WORDS as SHORTAGE, shortageHref } from "@/lib/attendance-rules/shortage";
import { familyWarnedLine, letterHref, STAFF_RULE_WORDS as RULES } from "@/lib/attendance-rules/staff";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { schoolWords } from "../../admin/school-words";
import { schoolCalendars } from "../../calendar-reads";
import { classesWords } from "../copy";
import Crumbs from "../Crumbs";
import { seesClasses } from "../read";
import { readSchoolRules } from "../attendance-rules-read";

export async function generateMetadata({ params }: { params: Promise<{ school: string }> }): Promise<Metadata> {
  const actor = await staffForPage((await params).school);
  if (!actor) return {};
  return { title: W.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[26px]";
const inWords = (iso: string) => dayInWords(iso) ?? iso;

export default async function AttendanceRulesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);

  if (!seesClasses(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{W.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }

  const today = todayInIndia();
  const rules = await readSchoolRules(actor, today, await schoolCalendars(actor.schoolId));

  return (
    // The page is the container, so the Sections sit two abreast once it is wide enough, the side menu or Rahat's panel open or not.
    <section className={`@container ${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs trail={[{ label: COPY.heading, href: `/${school}/classes` }, { label: W.heading }]} />
      <h1 className={`mt-3 ${H1}`}>{W.heading}</h1>
      {rules === null ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{W.noSession}</p>
      ) : rules.classes.length === 0 ? (
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>
          {W.none}{" "}
          {isAdminRole(actor.role) ? (
            <>
              {W.noneAdminBefore}{" "}
              <Link href={`/${school}/admin/attendance`} className="text-primary underline-offset-4 hover:underline">
                {W.noneAdmin}
              </Link>
              {W.noneAdminAfter}
            </>
          ) : null}
        </p>
      ) : (
        <>
          <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{W.intro}</p>
          <div className="mt-10 flex flex-col gap-12">
            {rules.classes.map((k) => (
              <section key={k.classLevelId} aria-labelledby={`class-${k.classLevelId}`}>
                <h2 id={`class-${k.classLevelId}`} className={H2}>
                  {k.className}
                </h2>
                {k.boardExam ? <p className="mt-1 text-[15px] text-muted">{W.boardExam}</p> : null}
                <ul className="mt-4 flex flex-col gap-6">
                  {k.rules.map((rule) => (
                    <RuleCard key={rule.id} school={school} rule={rule} today={today} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** One rule of a Class: the line and its counts, the Board's shortage list once its day has passed, then each Section's children below or close. */
function RuleCard({ school, rule, today }: { school: string; rule: RuleAcrossClass; today: string }) {
  const counted = rule.counts.below + rule.counts.close + rule.counts.met + rule.counts.early;
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4 sm:px-6">
      <p className="text-[18px] font-semibold text-text">{RULES.rule(RULES.kinds[rule.setBy], rule.minPercent, inWords(rule.countedUntil))}</p>
      {rule.source ? <p className="text-[15px] text-muted">{W.source(rule.source)}</p> : null}
      <p className="mt-1 text-[16px] text-text tabular-nums">
        {counted === 0 ? W.noSection : rule.counts.below + rule.counts.close + rule.counts.early === 0 ? RULES.everyoneMeets : RULES.summary(rule.counts)}
      </p>
      {rule.setBy === "board" && today > rule.countedUntil ? (
        <a
          href={shortageHref(school, rule.id)}
          aria-label={SHORTAGE.linkLabel(rule.className)}
          className="mt-1 inline-block text-[16px] font-medium text-primary underline-offset-4 hover:underline"
        >
          {SHORTAGE.link}
        </a>
      ) : null}
      {rule.sections.length > 0 ? (
        <ul className="mt-4 grid grid-cols-1 gap-4 @min-[72rem]:grid-cols-2">
          {rule.sections.map((s) => {
            const care = s.children.filter((c) => c.standing.band === "below" || c.standing.band === "close");
            return (
              <li key={s.sectionId} className="rounded-md border border-border bg-bg px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <h3 className="text-[18px] font-semibold text-text">{s.label}</h3>
                  <a
                    href={`/${school}/classes/sections/${s.sectionId}/term-attendance`}
                    aria-label={W.termLabel(s.label)}
                    className="text-[15px] font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {W.term}
                  </a>
                </div>
                <p className="mt-1 text-[16px] text-text tabular-nums">
                  {s.counts.below + s.counts.close + s.counts.early === 0 ? RULES.everyoneMeets : RULES.summary(s.counts)}
                </p>
                {care.length > 0 ? (
                  <ul className="mt-2 divide-y divide-border border-t border-border">
                    {care.map((c) => (
                      <li key={c.studentId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-[17px] text-text">
                            <Link href={childPageFrom(school, c.studentId, `/${school}/classes/attendance-rules`, W.heading)} className="font-medium hover:underline underline-offset-4 decoration-muted">
                              {c.name}
                            </Link>{" "}
                            <span className={c.standing.band === "below" ? "text-error" : "text-primary-hover"}>{RULES.band[c.standing.band]}</span>
                          </p>
                          <p className="text-[15px] text-muted tabular-nums">{RULES.child(c.standing, c.toldAhead)}</p>
                          {familyWarnedLine(c) ? <p className="text-[15px] text-muted">{familyWarnedLine(c)}</p> : null}
                          {c.hereToday ? null : <p className="text-[15px] text-muted">{W.movedSince(s.label, inWords(rule.countedUntil))}</p>}
                        </div>
                        {/* The letter counts the child where they are today, so it is offered only while they are here. */}
                        {c.hereToday ? (
                          <Link
                            href={letterHref(school, c.studentId, rule.id)}
                            aria-label={RULES.writeLabel(c.name, rule.setBy)}
                            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-surface px-4 py-2 text-[16px] font-medium text-text hover:border-muted"
                          >
                            {RULES.write}
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}
