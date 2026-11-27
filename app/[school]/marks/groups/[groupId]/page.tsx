/**
 * One group's tests, for a teacher who keeps its marks: each test with the day
 * it was held, what it is out of, the day its marks are due and where it
 * stands, newest first; then "Add a test" (step 1's marks flow).
 *
 * Only the group's teachers who enter marks open it (groups_i_mark; #64), and
 * the admin, who keeps every open group's (groups_i_may_mark; #1051) and
 * comes from a Section's results in Classes: ?section= names that Section,
 * and the back link returns there (to its first Section's when none is named). For anyone else, and for an address that
 * names no such group, the page doesn't exist. The school comes from the address (#34); every read that fails
 * reaches the "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { formatDate } from "@/lib/dates";
import { dueOn, formatMarks, marksCalendar, testState } from "@/lib/marks/sheet";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { PAGE_GUTTER } from "@/lib/page-frame";
import TestDetailsForm from "../../TestDetailsForm";
import { schoolCalendars } from "../../../calendar-reads";
import { MARKS_COPY as COPY } from "../../copy";
import { readGroupTests, readMayMarkGroup, readTestChoices } from "../../read";

/** The group in the address, among those the person may keep, with their others in its subject (cached per request). */
const myGroup = cache(async (school: string, groupId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(groupId)) return null;
  const found = await readMayMarkGroup(actor, groupId);
  return found ? { actor, ...found } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ school: string; groupId: string }> }): Promise<Metadata> {
  const { school, groupId } = await params;
  const found = await myGroup(school, groupId);
  return { title: found ? COPY.group.tabTitle(found.group.label) : "Page not found — Rahat" };
}

export default async function GroupMarksPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; groupId: string }>;
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { school, groupId } = await params;
  const found = await myGroup(school, groupId);
  if (!found) notFound();
  const { actor, group, sameSubject, own, keepsOthers } = found;
  // The Section whose results the person came from, when it is one of the group's; for the
  // admin, who keeps the group without teaching it, its first Section's otherwise (#1051).
  const asked = (await searchParams).section;
  const from = (typeof asked === "string" ? group.sections.find((s) => s.id === asked) : undefined) ?? (own ? null : (group.sections[0] ?? null));
  const back = from
    ? { href: `/${school}/marks/sections/${from.id}`, label: `${COPY.results.heading}, ${from.label}` }
    : keepsOthers
      ? { href: `/${school}/marks`, label: COPY.back }
      : null;
  const keep = from ? `?section=${from.id}` : "";

  const [tests, choices, calendars] = await Promise.all([
    readGroupTests(actor, group.id),
    readTestChoices(actor, group.sessionId),
    schoolCalendars(actor.schoolId),
  ]);
  const calendar = marksCalendar(calendars, group.classLevelIds);
  // "Also add it for": the person's other groups in the same subject and Class.
  const others = sameSubject
    .filter((g) => g.id !== group.id && g.subjectId === group.subjectId && g.classLevelIds.some((c) => group.classLevelIds.includes(c)))
    .map((g) => ({ value: g.id, label: g.label }));
  const cell = "px-4 py-3 text-left align-top";

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {back ? (
        <Link
          href={back.href}
          className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
        >
          <span aria-hidden="true">←&nbsp;</span>
          {back.label}
        </Link>
      ) : null}
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{group.label}</h1>

      <h2 className="mt-10 font-heading font-semibold text-text text-[24px]">{COPY.group.tests}</h2>
      {tests.length === 0 ? (
        <p className="mt-3 text-text text-[18px]">{COPY.group.none}</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-md border border-border bg-bg">
          <table className="w-full min-w-[640px] border-collapse text-[18px]">
            <thead>
              <tr className="border-b border-border text-[15px] text-muted">
                <th scope="col" className={`${cell} font-medium`}>
                  {COPY.group.columns.test}
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  {COPY.group.columns.heldOn}
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  {COPY.group.columns.outOf}
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  {COPY.group.columns.dueBy}
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  {COPY.group.columns.stands}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tests.map((t) => {
                const state = testState(t);
                return (
                  <tr key={t.id}>
                    <th scope="row" className={`${cell} font-medium`}>
                      <Link
                        href={`/${school}/marks/tests/${t.id}${keep}`}
                        className="text-text underline underline-offset-4 decoration-muted/50 hover:decoration-text"
                      >
                        {t.name}
                      </Link>
                    </th>
                    <td className={`${cell} tabular-nums`}>{formatDate(t.conductedOn)}</td>
                    <td className={`${cell} tabular-nums`}>{formatMarks(t.maxMarks)}</td>
                    <td className={`${cell} tabular-nums`}>{state === "working" ? formatDate(dueOn(t, calendar)) : "—"}</td>
                    <td className={cell}>{state === "working" ? COPY.state.working(t.counts) : COPY.state[state]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="mt-12 font-heading font-semibold text-text text-[24px]">{COPY.group.addHeading}</h2>
      <TestDetailsForm mode="add" slug={school} groupId={group.id} others={others} terms={choices.terms} parts={choices.parts} keep={keep} />
    </section>
  );
}
