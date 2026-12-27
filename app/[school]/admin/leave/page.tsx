import type { Metadata } from "next";
import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import { readSchoolSettings } from "@/lib/settings/read";
import { DEFAULT_SETTINGS } from "@/lib/settings/registry";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { todayInIndia } from "../subjects/logic";
import { leaveSetupCopy } from "./copy";
import { leaveYearLines } from "./year-lines";
import LeaveTypesManager from "./LeaveTypesManager";
import LeaveYearSettings from "./LeaveYearSettings";
import PersonDays from "./PersonDays";
import ShortNoticeCorrections from "./ShortNoticeCorrections";
import {
  readDecidedEmergencies,
  readLeaveApprovers,
  readLeaveStaff,
  readLeaveTypes,
  readLeaveHolidays,
  readLeaveYear,
  readPeopleWithOwnDays,
  readPersonDays,
  type PersonDays as PersonDaysRow,
} from "./read";
import SickDayOrder from "./SickDayOrder";

// School set-up › Leave (docs/leave.md): who approves leave (given on the
// Staff page), the leave year, the school's kinds of leave, the order a sick
// day is taken from, and one person's days (?person=). Changes are made by
// the client components through app/actions/setup-leave.ts; this server page
// only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(leaveSetupCopy(DEFAULT_TERMS).title) : ADMIN_COPY.titles.refused,
  };
}

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK = "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

export default async function LeaveSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ person?: string | string[] }>;
}) {
  const { school } = await params;
  const { person: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = leaveSetupCopy(terms);
  const supabase = await createClient();
  const today = todayInIndia();

  const [types, approvers, year, holidays, staff, settings] = await Promise.all([
    readLeaveTypes(supabase, found.id),
    readLeaveApprovers(supabase, found.id, today),
    readLeaveYear(supabase, found.id, today),
    readLeaveHolidays(supabase, found.id, today),
    readLeaveStaff(supabase, found.id, today),
    readSchoolSettings(supabase, found.id),
  ]);
  const personId = typeof asked === "string" && isUuid(asked) ? asked : null;
  const person = staff.find((s) => s.id === personId) ?? null;
  const [rows, withOwn, decided]: [PersonDaysRow[], typeof staff, Awaited<ReturnType<typeof readDecidedEmergencies>>] = await Promise.all([
    person ? readPersonDays(supabase, found.id, person.id, today, year.startsOn) : Promise.resolve([]),
    readPeopleWithOwnDays(supabase, found.id, year.startsOn, staff),
    person ? readDecidedEmergencies(supabase, found.id, person.id, types) : Promise.resolve([]),
  ]);
  const usual = Object.fromEntries(
    types.filter((t) => t.allowance === "year" && t.days !== null).map((t) => [t.id, t.days as number] as const),
  );
  const { yearLine, waitingLines, formMonth } = leaveYearLines(year, copy, (d) => dayInWords(d) ?? d);
  // Today's Leave approvers, then anyone who holds it from a first day still to come (#1580).
  const approversNow = approvers.filter((a) => a.from === undefined);
  const approversLater = approvers.filter((a) => a.from !== undefined);
  const placesOf = (a: (typeof approvers)[number]) => (a.places === null ? copy.approvers.wholeSchool : a.places.join(", "));
  const holidayLines = [
    holidays.counts ? copy.year.holidaysOn : copy.year.holidaysOff,
    ...holidays.waiting.map((w) => copy.year.nextHolidays(dayInWords(w.fromDay) ?? w.fromDay, w.counts)),
  ];

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      <div className="mt-10 grid gap-x-16 gap-y-10 @min-[60rem]:grid-cols-2">
        <section aria-labelledby="leave-approvers" className="min-w-0">
          <h2 id="leave-approvers" className={H2}>
            {copy.approvers.heading}
          </h2>
          <p className="mt-3 text-[15px] leading-[1.55] text-muted">{copy.approvers.intro}</p>
          {approversNow.length === 0 ? (
            <p className="mt-4 text-[15px] leading-[1.55] text-text">{copy.approvers.none}</p>
          ) : (
            <ul aria-label={copy.approvers.listLabel} className="mt-4 divide-y divide-border rounded-md border border-border bg-bg">
              {approversNow.map((a) => (
                <li key={a.id} className="px-4 py-2 text-[15px]">
                  <span className="text-text">{a.name}</span>
                  <span className="text-muted">
                    {" · "}
                    {placesOf(a)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {approversLater.map((a) => (
            <p key={a.id} className="mt-3 text-[15px] leading-[1.55] text-muted">
              {copy.approvers.fromFirstDay(a.name, placesOf(a), dayInWords(a.from ?? "") ?? a.from ?? "")}
            </p>
          ))}
          <p className="mt-3 text-[15px]">
            <Link href={`/${found.slug}/admin/staff`} className={LINK}>
              {copy.approvers.give}
            </Link>
          </p>
        </section>

        <section aria-labelledby="leave-year" className="min-w-0">
          <h2 id="leave-year" className={H2}>
            {copy.year.heading}
          </h2>
          <p className="mt-3 text-[15px] leading-[1.55] text-muted">{yearLine}</p>
          {waitingLines.map((line) => (
            <p key={line} className="mt-2 text-[15px] leading-[1.55] text-text">
              {line}
            </p>
          ))}
          {holidayLines.map((line) => (
            <p key={line} className="mt-2 text-[15px] leading-[1.55] text-text">
              {line}
            </p>
          ))}
          <LeaveYearSettings
            school={found.slug}
            terms={terms}
            month={formMonth}
            planDays={settings.longLeavePlanDays === DEFAULT_SETTINGS.longLeavePlanDays ? null : settings.longLeavePlanDays}
            holidays={holidays.waiting.at(-1)?.counts ?? holidays.counts}
          />
        </section>
      </div>

      <LeaveTypesManager school={found.slug} terms={terms} types={types} />
      <SickDayOrder school={found.slug} terms={terms} types={types} />
      <PersonDays
        school={found.slug}
        terms={terms}
        staff={staff}
        person={person}
        rows={rows}
        usual={usual}
        short={year.short}
        yearStartsOn={year.startsOn}
        withOwn={withOwn}
      />
      <ShortNoticeCorrections school={found.slug} terms={terms} person={person} items={decided} />
    </div>
  );
}
