/**
 * One test: its details, its mark sheet, Publish and Share, and what happened
 * to it (step 1's marks flow; docs/school-architecture.md, part 9).
 *
 * The group's teachers who enter marks change it while it is not published
 * (groups_i_mark; #64); the admin does not (audit F-073). Once published, those who see published tests, the admin included, read it
 * here too, with the marks of the children within their reach, and change
 * nothing; the class average is the whole group's (test_average). Anyone the
 * database does not let read the test is told the page doesn't exist.
 *
 * The school comes from the address (#34); every read that fails reaches the
 * "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { isReleaseStep, dueOn, formatMarks, marksCalendar, sharedBefore, testState } from "@/lib/marks/sheet";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { heardNamesEnabled } from "@/lib/feature-flags";
import { speechIsOn } from "@/lib/speech/sarvam";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { schoolCalendars } from "../../../calendar-reads";
import { MARKS_COPY as COPY } from "../../copy";
import { readTestPage } from "../../read";
import ChangeDetails from "./ChangeDetails";
import TestSheet from "./TestSheet";

const testPage = cache(async (school: string, testId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(testId)) return null;
  const page = await readTestPage(actor, testId);
  return page ? { actor, page } : null;
});

export async function generateMetadata({ params }: { params: Promise<{ school: string; testId: string }> }): Promise<Metadata> {
  const { school, testId } = await params;
  const found = await testPage(school, testId);
  return { title: found ? COPY.test.tabTitle(found.page.test.name, found.page.group.label) : "Page not found — Rahat" };
}

/** When a step was taken, in India's time: "12 Nov 2026, 4:10 pm". */
function when(at: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(at));
}

export default async function TestPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; testId: string }>;
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { school, testId } = await params;
  const found = await testPage(school, testId);
  if (!found) notFound();
  const { group, test, mine, rows, steps, average, terms, parts } = found.page;
  // The Section whose results the person came from, when it is one of the group's: kept for the
  // group's own back link, and the way back for someone who reads the test without keeping it, such
  // as the admin, whose side menu has no Marks (audit F-073).
  const asked = (await searchParams).section;
  const from = typeof asked === "string" ? (group.sections.find((s) => s.id === asked) ?? null) : null;
  const keep = from ? `?section=${from.id}` : "";
  const back = mine
    ? { href: `/${school}/marks/groups/${group.id}${keep}`, label: group.label }
    : from
      ? { href: `/${school}/marks/sections/${from.id}`, label: `${COPY.results.heading}, ${from.label}` }
      : { href: `/${school}/marks`, label: COPY.back };
  const state = testState(test);
  const calendar = marksCalendar(await schoolCalendars(found.actor.schoolId), group.classLevelIds);
  const outOf = formatMarks(test.maxMarks);
  // Parents saw it before, and it is being corrected now.
  const correcting = state === "working" && sharedBefore(steps.map((s) => s.step).filter(isReleaseStep));

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link
        href={back.href}
        className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        <span aria-hidden="true">←&nbsp;</span>
        {back.label}
      </Link>
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{test.name}</h1>
      <p className="mt-2 text-muted text-[18px]">
        {COPY.test.facts({ label: group.label, heldOn: test.conductedOn, outOf, dueBy: state === "working" ? dueOn(test, calendar) : null })}
      </p>
      <p className="mt-1 text-text text-[18px]">
        {average.value !== null
          ? COPY.test.average(formatMarks(average.value), outOf)
          : // Five marks in and no average: it would give away a mark closed to this person (#1713).
            average.entered >= 5
            ? COPY.test.averageClosed
            : COPY.test.averageLater}
      </p>
      {mine && state === "working" ? (
        <ChangeDetails
          slug={school}
          testId={test.id}
          terms={terms}
          parts={parts}
          initial={{
            name: test.name,
            outOf,
            conductedOn: test.conductedOn ?? "",
            marksDueOn: test.marksDueOn ?? "",
            termId: test.termId ?? "",
            component: test.component ?? "",
          }}
        />
      ) : null}

      <TestSheet
        slug={school}
        schoolId={found.actor.schoolId}
        voiceOn={speechIsOn()}
        asksNames={heardNamesEnabled()}
        testId={test.id}
        maxMarks={test.maxMarks}
        state={state}
        mine={mine}
        sharedBefore={correcting}
        everPublished={state !== "working" || steps.some((s) => s.step === "published")}
        testName={test.name}
        afterDelete={`/${school}/marks/groups/${group.id}`}
        rows={rows}
      />

      {steps.length > 0 ? (
        <div className="mt-10">
          <h2 className="font-heading font-semibold text-text text-[20px]">{COPY.release.history}</h2>
          <ol className="mt-2 space-y-1 text-[15px] text-muted">
            {steps.map((s, i) => (
              <li key={`${s.at}-${i}`}>{COPY.release.step[s.step](s.by, when(s.at))}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
