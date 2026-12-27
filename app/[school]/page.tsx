/**
 * The staff home page: one page for every member of staff (the owner, 26
 * October 2026), which Rahat fills from what the person holds, the same in
 * every school. It says, in plain words:
 *   - "Waiting for you": everything that needs the person, in its order
 *     (Urgent, Due soon, then the rest), the list the bell in the side menu
 *     counts (./waiting.ts, lib/waiting/items.ts). Today it holds the day's
 *     register of each class they are Class teacher of ("Your class: 8-B",
 *     the owner's heading of 1 October 2026), until every child is marked,
 *     the admissions work, and for the admin the gaps in the school's
 *     set-up; notices and requests join it later;
 *   - "Another {Section}", a small action under it: the
 *     registers the person takes today, as the database answers
 *     (lib/attendance/takers.ts), such as 8-B for the teacher its Class
 *     teacher named for the day, or for the teacher who has it first while
 *     nobody has taken it (audit F-046, F-266);
 *   - "For your information" (./information.ts, lib/waiting/information.ts):
 *     anything new related to the person, the newest first, for 30 days or
 *     until they clear it, with a "New" tag on what arrived since their
 *     previous visit (the owner, 26 and 27 October 2026). Today it holds the
 *     children who joined the school, or moved into the class, in the last
 *     30 days, in their classes or their groups (docs/admissions.md, step
 *     12), in place of the old "New in your classes";
 *   - "What's happening in school" (Q2, the owner, 29 October 2026): what
 *     the school told the parents of the whole school, and who joins and who
 *     leaves the staff, for 30 days (lib/notices/staff-items.ts), the
 *     school calendar's days from a week before each (./calendar-news.ts),
 *     and colleagues on leave this week, names and dates only
 *     (./leave-news.ts; docs/leave.md), on by
 *     default with a Hide switch for the person alone; a notice that reached
 *     them is in their own two lists instead, which nobody can hide;
 *   - "Your responsibilities" (./my-responsibilities.ts): everything they
 *     hold today, the subjects they teach with their Sections among them, so
 *     they can ask the admin to put right anything missing; the admin is
 *     sent to School set-up instead (#404);
 *   - for the principal and the admin (Harsh, 13 December 2026), "Your
 *     school at a glance" above the rest, the same tiles for both: the
 *     whole school as tiles, never a crowded page (the owner's product rule).
 *     First "Find child", a search box with how many children the school has
 *     under it, opening the Students page's answer (lib/school/find-child-tile.ts;
 *     audit F-160, Harsh's choice (a) of 22 December 2026, with no tile that
 *     repeats a row of the side menu). Then up to nine tiles, numbers only: "58 of 60 staff paid for October 2026"
 *     (lib/pay/tile.ts; docs/pay.md; the owner's decision 3a of 15 November
 *     2026), and "Substitutions this month", "14 covers in November 2026, by 6
 *     teachers", with the way to each teacher's count (./cover/month-read.ts;
 *     docs/timetable.md; the owner's decision 8a of 15 November 2026), and
 *     "On leave today" (./leave-news.ts; docs/leave.md), and "Departments",
 *     each department's open messages and how long the oldest has waited
 *     (lib/school/departments-tile.ts; docs/departments.md), and "Attendance
 *     rules", "4 below, 9 close to the line", opening the list Class by
 *     Class (./classes/attendance-rules-read.ts; docs/attendance-rules.md),
 *     and at a CBSE school "CBSE circulars", the
 *     new ones this week and how many ask the school to act and by when,
 *     opening the Board circulars page (lib/board-circulars/tile.ts), and
 *     "Fees", "₹38.2 lakh of ₹41 lakh paid of what has fallen due, 46
 *     families late", once the school keeps fees in Rahat
 *     (lib/fees/not-paid-read.ts; docs/fees.md, part 8; the fees plan's
 *     check 9), and "House points", every house's points this year by name,
 *     once a house has any (lib/school/house-points-tile.ts).
 * For whoever is in the Office department, "The office today" under that:
 *   each family's open message to the office and who is handling it,
 *   applications to decide, children joining in the next week, each opening
 *   its list (lib/school/office-today.ts; the office and Accounts plan, A1).
 * When Rahat changed something for the person today or yesterday, at a
 * card they approved, one line under the greeting says how many ("Rahat's
 * changes (2)") and opens "What Rahat did for you" on Your chats (docs/rahat-bar.md,
 * decision 17; the Rahat bar, pull request 8c); Rahat's cards
 * still waiting are in "Waiting for you", tagged "From Rahat".
 * The first time Rahat changes anything for the person from how they use it
 * (habits, capability 4), one line under the greeting says so, once, with a
 * link to "How Rahat arranges your screens" (components/app/HabitsNotice.tsx).
 * There is no co-class teacher (the owner, 1 October 2026), and no tour
 * (#81). The school comes from the address (#34).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { readData } from "@/lib/supabase/read-guard";
import { staffForPage } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import { screensAdapt } from "@/lib/habits/adapts";
import { issuesCards } from "@/lib/documents/issuer-cards";
import { seesClasses } from "./classes/read";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { sectionLabel } from "@/lib/school/labels";
import { headshipOn } from "@/lib/school/departments";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor, type Terms } from "@/lib/terms";
import { todayInIndia } from "@/lib/attendance/register";
import { registersITakeToday } from "@/lib/attendance/takers";
import { CONTROLS, oneOf, readChoice } from "@/lib/habits/choices";
import { GUESS_COPY, isoWeekday, NO_GUESSES, prefillSection, REGISTER_SCREEN } from "@/lib/habits/guesses";
import { inRecentOrder, readRecent } from "@/lib/habits/recent";
import { busTurnsSoon } from "@/lib/transport/your-bus-read";
import { newsClearedByAll } from "@/lib/waiting/clear-all";
import { BELL_COPY } from "@/lib/waiting/items";
import { INFO_COPY, isNewTo } from "@/lib/waiting/information";
import { noticesCopy } from "@/lib/notices/compose";
import { schoolNewsItems, type NewsItem } from "@/lib/notices/staff-items";
import WaitingCard from "@/components/app/WaitingCard";
import InformationCard from "@/components/app/InformationCard";
import ClearAllButton from "@/components/app/ClearAllButton";
import ClearButton from "@/components/app/ClearButton";
import PromiseDoneButton from "@/components/app/PromiseDoneButton";
import ReminderButtons from "@/components/app/ReminderButtons";
import RecheckButtons from "@/components/app/RecheckButtons";
import DatedRecheckButtons from "@/components/app/DatedRecheckButtons";
import QuietLine from "@/components/app/QuietLine";
import PutItBack from "@/components/app/PutItBack";
import HabitsNotice from "@/components/app/HabitsNotice";
import { DONE_WORDS, thingsSinceYesterday } from "@/lib/agent/cards";
import { readDoneChanges } from "@/lib/agent/chat-read";
import { readResponsibilityKinds } from "./admin/staff/read";
import { readStaffWork } from "./admin/staff/work-read";
import AnotherClass, { type ClassChoice, type ClassGuess } from "./AnotherClass";
import { homeCopy } from "./home-copy";
import { staffInformation } from "./information";
import { busLines, responsibilityLines, roleInSchool, type DepartmentPlace } from "./my-responsibilities";
import { nextYearCopy } from "./next-year/copy";
import { nextYearToArrange } from "./next-year/read";
import { ASK_ADMIN_WORDS, askAdminHref } from "@/lib/requests/ask-admin";
import { readHidesSchoolNews, readStaffChanges, staffNotices } from "./notices/received";
import { readCalendarNews } from "./calendar-news";
import { leaveNewsItems, leaveTileWords, readLeaveAhead, readLeaveTile, type LeaveTile } from "./leave-news";
import { schoolCalendars } from "./calendar-reads";
import SchoolNewsSwitch from "./SchoolNewsSwitch";
import DirectSendingSwitch from "./DirectSendingSwitch";
import { staffWaiting } from "./waiting";
import { readBeforeLastDay } from "./before-last-day-read";
import { staffGuesses } from "./guesses";
import { readShowsHabitsNotice } from "./me/habits/read";
import { coverCopy } from "./cover/copy";
import { arrangesCoverAt, readMyAbsences } from "./cover/read";
import AbsenceForm from "./cover/AbsenceForm";
import MyAbsences from "./cover/MyAbsences";
import { CoverVoice, VoiceLine } from "./cover/voice";
import { payTileWords, readPayTile, type PayTile } from "@/lib/pay/tile";
import { readFeesTile, type FeesTile } from "@/lib/fees/not-paid-read";
import { tileRupees } from "@/lib/fees/not-paid";
import { FEES_TILE_WORDS } from "@/lib/fees/words";
import { readCoversTile, type CoversTile } from "./cover/month-read";
import { readAttendanceTodayTile, type AttendanceTodayTile } from "./attendance-today-read";
import { schoolAttendanceTileWords } from "@/lib/attendance/school-today";
import { readRulesTile } from "./classes/attendance-rules-read";
import { rulesTileWords, SCHOOL_RULE_WORDS, type RulesTile } from "@/lib/attendance-rules/school";
import { departmentsTileWords, readDepartmentsTile, type DepartmentsTile } from "@/lib/school/departments-tile";
import { CHILDREN_TILE_WORDS, readChildrenTile, type ChildrenTile } from "@/lib/school/find-child-tile";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { studentsCopy } from "./students/copy";
import { COVER_MONTH_WORDS, coverTileWords } from "./cover/month-copy";
import { readCircularsTile } from "./circulars-tile-read";
import { CIRCULARS_TILE_WORDS, circularsTileWords, type CircularsTile } from "@/lib/board-circulars/tile";
import { DIRECT_SENDING_WORDS, directSendingTileWords, readDirectSendingTile, type DirectSendingTile } from "@/lib/memory/direct-sending";
import { readHousePointsTile } from "@/lib/school/house-points-tile";
import HousePointsTileCard from "./HousePointsTileCard";
import { OFFICE_TODAY_WORDS, officeTodayLines } from "@/lib/school/office-today";
import { readOfficeToday, type OfficeTodayTile } from "./office-today-read";
import { HANDOVER_WORDS } from "@/lib/leaving/handover-package";
import { readMyHandovers } from "./handover/[staffId]/read";
import HandoverNote from "./handover/[staffId]/HandoverNote";
import WorkingFiles from "./admin/staff/[staffId]/WorkingFiles";
import { WORKING_FILES_WORDS } from "@/lib/leaving/working-files";

type ClassNames = { name: string; short_name: string } | null;

/** How many registers the chooser's Recent holds: a short group above the long list. */
const CHOOSER_RECENT = 5;

type SectionNames = { name: string | null; class_levels: ClassNames } | null;

function labelOf(section: SectionNames): string | null {
  if (!section?.class_levels) return null;
  return sectionLabel(
    { name: section.class_levels.name, shortName: section.class_levels.short_name },
    section.name,
  );
}

export default async function DashboardPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;
  // One reading of the server's clock: today, and the moment the forms work today out from again (#919).
  const drawnAt = Date.now();
  const today = todayInIndia(new Date(drawnAt));

  // The same lists the bell shows, read once for the request (./waiting.ts,
  // ./information.ts).
  const admin = isAdminRole(actor.role);
  // Whether Rahat arranges this person's screens: never the admin's (audit F-254, lib/habits/adapts.ts).
  const adapts = screensAdapt(actor.role);
  // The registers the person takes today, as the database answers: the admin
  // takes every one, but is not asked (#1051).
  const takesToday = admin ? new Set<string>() : await registersITakeToday(supabase, today);
  const teacher = takesToday.size > 0;
  // Whoever issues report cards without Classes in their menu (someone given
  // "Issue report cards", #533) keeps a way back to Report cards from Your
  // responsibilities once nothing waits; the principal and the admin open
  // each Section's cards from its page under Classes.
  const issuesReportCards = !admin && !seesClasses(actor.role) && issuesCards(actor);
  const [settings, kinds, schoolRow, waiting, information, notices, changes, hidesNews, calendarNews, me, habitsNotice, rahatDid, myAbsences, arranged, payTile, coversTile, leave, myDepartments, departmentsTile, rulesTile, attendanceTile, circularsTile, directSendingTile, officeToday, beforeLastDay, handovers, feesTile, childrenTile, housePointsTile, busTurns, arrangesNextYear] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    readResponsibilityKinds(supabase, schoolId),
    teacher ? supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle() : null,
    staffWaiting(school),
    staffInformation(school),
    staffNotices(school),
    readStaffChanges(actor),
    readHidesSchoolNews(actor),
    readCalendarNews(actor, today),
    // The person's post title and kind of account, for the first line of
    // "Your responsibilities" (#447).
    supabase
      .from("staff")
      .select("staff_designations(name), staff_kinds(name)")
      .eq("id", actor.staffId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    // Habits' one-time notice, once Rahat has changed something for the
    // person; a failed read leaves it out, since nothing depends on it.
    readShowsHabitsNotice(supabase, schoolId, actor.role).catch((e: unknown) => {
      console.error("[home] habits notice read failed:", e);
      return false;
    }),
    // What Rahat did for the person, for the opening line; a failed read
    // leaves the line out, since everything it counts is on Your chats.
    readDoneChanges(supabase, { schoolId, side: "staff" }).catch((e: unknown) => {
      console.error("[home] what Rahat did could not be read:", e);
      return null;
    }),
    // "Can't come" for anyone who teaches, and "Arrange substitutions" for
    // whoever arranges it (docs/timetable.md, "The Substitution page"). The admin
    // teaches no lesson; whether they arrange substitutions is the database's answer,
    // as the Substitution page and the side menu ask it.
    admin ? null : schoolCalendars(schoolId).then((calendars) => readMyAbsences(actor, today, calendars)),
    arrangesCoverAt(supabase, schoolId),
    // The salaries tile of the principal and the admin; null for everyone else.
    readPayTile(actor, today),
    // "Substitutions this month" for the principal and the admin (docs/timetable.md); null for everyone else.
    readCoversTile(actor, today, () => schoolCalendars(schoolId)),
    // Who is on leave this week, for "What's happening in school", and the
    // "On leave today" tile of the principal and the admin (./leave-news.ts); null for everyone else.
    readLeaveAhead(actor, today).then(async (ahead) => ({ ahead, tile: await readLeaveTile(actor, ahead, today) })),
    // The person's places in departments that hold today, with the named jobs
    // they hold in each, for "Your responsibilities" (docs/departments.md).
    supabase
      .from("department_members")
      .select("id, valid_to, is_head, head_from, head_to, departments(name, is_on, sort_order), department_member_jobs(department_jobs(name, retired_at))")
      .eq("school_id", schoolId)
      .eq("staff_id", actor.staffId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    // The "Departments" tile of the principal and the admin: each department's open count and
    // its oldest's wait, numbers only (docs/departments.md); null for everyone else.
    readDepartmentsTile(actor),
    // The "Attendance rules" tile for the principal and the admin: the children below a
    // Class's line or close to it (docs/attendance-rules.md); null for everyone else.
    readRulesTile(actor, today, () => schoolCalendars(schoolId)),
    // "Attendance today" for the principal and the admin: children present across the school, and the
    // registers whose time has passed (lib/attendance/school-today.ts); null for everyone else.
    readAttendanceTodayTile(actor, today, new Date(drawnAt), () => schoolCalendars(schoolId)),
    // "CBSE circulars" for the principal and the admin at a CBSE school: new this week and what asks the school
    // to act (lib/board-circulars/tile.ts); null for everyone else.
    readCircularsTile(actor, school, today),
    // "Rahat to families" for the principal and the admin: the switch that stops what Rahat tells
    // families on its own (audit F-044; lib/memory/direct-sending.ts); null for everyone else.
    readDirectSendingTile(actor),
    // "The office today" for whoever is in the Office department (lib/school/office-today.ts); null for everyone else.
    readOfficeToday(actor, today),
    // "Before your last day" for a member of staff whose last day is saved and still to come,
    // from her own "Waiting for you" (read once for the request) and what only she can finish (L15).
    staffWaiting(school).then((w) => (w ? readBeforeLastDay(actor, school, today, w.items) : null)),
    // "Handed over to you": each leaver whose handover parts this person took, for their first 14 days (L16b;
    // Harsh's option (a), 3 December 2026). Which leavers, and when, is the database's answer (my_handovers()).
    readMyHandovers(actor, school),
    // "Fees" for the principal and the admin once the school keeps fees in Rahat: what stands paid of what has
    // fallen due, and how many families are late (lib/fees/not-paid-read.ts); null for everyone else.
    readFeesTile(actor, today),
    // "Find child" for the principal and the admin: a search box that opens any child, with how many
    // children the school has (lib/school/find-child-tile.ts; F-160); null for everyone else.
    readChildrenTile(actor),
    // Every house's points this year for the principal and the admin (lib/school/house-points-tile.ts);
    // null for everyone else, and while no house has any.
    readHousePointsTile(actor),
    // A bus the person is put on today or within a week, for "Your responsibilities": the way to Your bus.
    busTurnsSoon({ supabase, schoolId }, today),
    // "You arrange next year's Sections" for whoever holds Section allotment (./next-year), once next year has
    // Sections of a Class of theirs; null for everyone else, the principal and the admin among them (from Classes).
    nextYearToArrange(actor),
  ]);
  if (!waiting || !information || !notices) notFound();
  const rahatThings = rahatDid ? thingsSinceYesterday(rahatDid, new Date()) : 0;
  const news = hidesNews ? [] : schoolNewsItems(school, notices, changes, actor.staffId, today, [...calendarNews, ...leaveNewsItems(leave.ahead, actor.staffId, today)]);
  const newsWords = noticesCopy(termsFor(settings)).news;
  const work = await readStaffWork(supabase, schoolId, new Map(kinds.map((k) => [k.code, k.label] as const)), actor.staffId);
  const mine = work.get(actor.staffId) ?? { teaching: [], duties: [] };

  const words = homeCopy(termsFor(settings));
  const nextYear = nextYearCopy(termsFor(settings));
  const cover = coverCopy(termsFor(settings));
  const myRow = readData(me);
  const role = roleInSchool(
    myRow ? { designation: myRow.staff_designations?.name ?? null, kind: myRow.staff_kinds?.name ?? null } : null,
  );
  const places: DepartmentPlace[] = (readData(myDepartments) ?? []).flatMap((m) =>
    m.departments?.is_on
      ? [
          {
            id: m.id,
            department: m.departments.name,
            // Head today, by the headship's own days (20261121120000).
            isHead: headshipOn({ to: m.valid_to, isHead: m.is_head, headFrom: m.head_from, headTo: m.head_to }, today) === "now",
            order: m.departments.sort_order,
            jobs: m.department_member_jobs.flatMap((h) =>
              h.department_jobs && h.department_jobs.retired_at === null ? [h.department_jobs.name] : [],
            ),
          },
        ]
      : [],
  );
  const holds = responsibilityLines(mine, words.responsibilities, new Map(kinds.map((k, i) => [k.code, i] as const)), today, role, places);
  const held = [...holds, ...busLines(busTurns, words.responsibilities, school)];

  // Every Section of the current session, for "another class", in the
  // school's order of Classes; and, first, the registers the person opened
  // last (habits' Recent), of those Sections only. It opens on the Section
  // the person chose there last, if it is still one of them; or, once the
  // person's month has switched the pre-fill by habit on, on the Section they
  // usually take on this weekday (lib/habits/guesses.ts). A failed read of
  // the guesses leaves the last choice, which is still right.
  let choices: ClassChoice[] = [];
  let recentChoices: ClassChoice[] = [];
  let lastChoice: string | null = null;
  let classGuess: ClassGuess | null = null;
  const currentSession = schoolRow ? readData(schoolRow)?.current_session_id : null;
  if (teacher && currentSession) {
    // Only the Sections whose register the person takes today.
    const sections =
      readData(
        await supabase
          .from("sections")
          .select("id, name, class_levels(name, short_name, sort_order)")
          .eq("school_id", schoolId)
          .eq("session_id", currentSession),
      ) ?? [];
    choices = sections
      .filter((s) => s.class_levels && takesToday.has(s.id))
      .sort(
        (a, b) =>
          a.class_levels!.sort_order - b.class_levels!.sort_order ||
          (a.name ?? "").localeCompare(b.name ?? "", "en", { numeric: true }),
      )
      .map((s) => ({ id: s.id, label: labelOf(s)!, group: s.class_levels!.name }));
    const [recentIds, remembered, guesses] = adapts
      ? await Promise.all([
          readRecent(supabase, schoolId, "section", { screens: [REGISTER_SCREEN], limit: CHOOSER_RECENT }),
          readChoice(supabase, schoolId, CONTROLS.anotherClass),
          staffGuesses(school).catch(() => NO_GUESSES),
        ])
      : [[], null, NO_GUESSES];
    recentChoices = inRecentOrder(recentIds, new Map(choices.map((c) => [c.id, c] as const)));
    lastChoice = oneOf(
      remembered,
      choices.map((c) => c.id),
    );
    const byDay = guesses.prefill ? prefillSection(guesses.habits, today) : null;
    const chosen = byDay && byDay !== lastChoice ? choices.find((c) => c.id === byDay) : undefined;
    if (chosen && guesses.prefill) {
      classGuess = {
        sectionId: chosen.id,
        change: guesses.prefill,
        line: GUESS_COPY.prefill(chosen.label, isoWeekday(today)),
        label: GUESS_COPY.prefillPutBack(chosen.label),
      };
    }
  }

  return (
    <section className={`@container ${PAGE_GUTTER} py-12 md:py-16`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {words.title(actor.fullName)}
      </h1>
      {rahatThings > 0 ? (
        <p className="mt-6 text-[18px] leading-[1.55]">
          <a
            href={`/${school}/chats?view=done`}
            className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          >
            {DONE_WORDS.opener(rahatThings)}
          </a>
        </p>
      ) : null}
      {habitsNotice ? <HabitsNotice className="mt-6" slug={school} schoolId={schoolId} /> : null}

      {childrenTile || attendanceTile || payTile || feesTile || coversTile || leave.tile || departmentsTile || rulesTile || circularsTile || housePointsTile || directSendingTile ? (
        <section aria-labelledby="at-a-glance" className="mt-10">
          <h2 id="at-a-glance" className="font-heading font-semibold text-text text-[26px]">
            {words.glance.heading}
          </h2>
          {/* Three a row from 52rem of content, so a 1440 px laptop takes three with the side menu open or closed, and six tiles sit 3 + 3 (#911). */}
          <ul className="mt-5 grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-2 @min-[52rem]:grid-cols-3">
            {childrenTile ? <FindChildTileCard tile={childrenTile} school={school} terms={termsFor(settings)} /> : null}
            {attendanceTile ? <AttendanceTodayTileCard tile={attendanceTile} school={school} links={admin ? "all" : takesToday} /> : null}
            {payTile ? <PayTileCard tile={payTile} /> : null}
            {feesTile ? <FeesTileCard tile={feesTile} /> : null}
            {coversTile ? <CoversTileCard tile={coversTile} school={school} /> : null}
            {leave.tile ? <LeaveTileCard tile={leave.tile} /> : null}
            {departmentsTile ? <DepartmentsTileCard tile={departmentsTile} now={drawnAt} /> : null}
            {rulesTile ? <RulesTileCard tile={rulesTile} school={school} /> : null}
            {circularsTile ? <CircularsTileCard tile={circularsTile} school={school} /> : null}
            {housePointsTile ? <HousePointsTileCard tile={housePointsTile} school={school} /> : null}
            {directSendingTile ? <DirectSendingTileCard tile={directSendingTile} school={school} /> : null}
          </ul>
        </section>
      ) : null}

      {officeToday ? <OfficeTodayBox tile={officeToday} school={school} today={today} /> : null}

      {/* Two columns once the page itself is wide enough, not the screen
          (the section is the container): with Rahat's panel open on a
          1440px laptop the page is about 760px, and "Waiting for you" would
          shrink to a sliver beside the right column, so the columns stack
          instead (#555). 55rem of content is about what the screen's 1280px
          rule gave with the side menu open. */}
      <div className="mt-10 grid grid-cols-1 gap-x-16 gap-y-12 @min-[55rem]:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="min-w-0 space-y-12">
          {beforeLastDay ? (
            <section aria-labelledby="before-last-day">
              <h2 id="before-last-day" className="font-heading font-semibold text-text text-[26px]">
                {beforeLastDay.heading}
              </h2>
              <p className={`mt-2 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{beforeLastDay.intro}</p>
              {beforeLastDay.lines.length > 0 ? (
                <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                  {beforeLastDay.lines.map((line) => (
                    <li key={line.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
                      <div className="min-w-0">
                        <p className="text-[18px] font-medium leading-[1.4] text-text">{line.what}</p>
                        {line.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{line.detail}</p> : null}
                      </div>
                      <Link
                        href={line.href}
                        className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                      >
                        {line.action}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : beforeLastDay.none ? (
                <p className="mt-3 text-[18px] leading-[1.55] text-text">{beforeLastDay.none}</p>
              ) : null}
              {beforeLastDay.settleLine ? (
                // While her last day is more than a week away: what colleagues would take on after she goes, which
                // she can still settle herself (#988 item 1; Harsh, 18 December 2026).
                <div className="mt-8">
                  <p className="text-[18px] font-medium leading-[1.55] text-text">{beforeLastDay.settleLine}</p>
                  <ul className="mt-4 divide-y divide-border rounded-md border border-border bg-surface">
                    {beforeLastDay.settle.map((line) => (
                      <li key={line.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
                        <div className="min-w-0">
                          <p className="text-[18px] font-medium leading-[1.4] text-text">{line.what}</p>
                          {line.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{line.detail}</p> : null}
                        </div>
                        <Link
                          href={line.href}
                          className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                        >
                          {line.action}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {beforeLastDay.notes.length > 0 ? (
                <div className="mt-8">
                  <h3 className="font-heading font-semibold text-text text-[22px]">{HANDOVER_WORDS.before.heading}</h3>
                  <p className={`mt-2 text-muted text-[16px] leading-[1.55] ${PROSE}`}>
                    {HANDOVER_WORDS.before.intro(beforeLastDay.notes.filter((n) => n.note !== null).length, beforeLastDay.notes.length)}
                  </p>
                  <ul className="mt-4 space-y-4">
                    {beforeLastDay.notes.map((n) => (
                      <li key={n.key} className="rounded-md border border-border bg-surface px-5 py-4">
                        <HandoverNote school={school} part={n.part} refId={n.ref} note={n.note} title={n.title} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {beforeLastDay.files.files.length > 0 ? (
                // Where each of her working files goes, hers to read only (F-068, L17c; check 8; leaverView() in
                // readBeforeLastDay): Change and Drop are the admin's, on her page in School set-up.
                <div className="mt-8">
                  <WorkingFiles
                    school={school}
                    staffId={actor.staffId}
                    view={beforeLastDay.files}
                    intro={WORKING_FILES_WORDS.introLeaver}
                    headingId="before-working-files"
                    nested
                  />
                </div>
              ) : null}
            </section>
          ) : null}
          {handovers.length > 0 ? (
            <section aria-labelledby="handed-over">
              <h2 id="handed-over" className="font-heading font-semibold text-text text-[26px]">
                {HANDOVER_WORDS.home.heading}
              </h2>
              <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                {handovers.map((line) => (
                  <li key={line.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
                    <div className="min-w-0">
                      <p className="text-[18px] font-medium leading-[1.4] text-text">{line.what}</p>
                      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{line.detail}</p>
                    </div>
                    <Link
                      href={line.href}
                      className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                    >
                      {line.action}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section aria-labelledby="waiting">
            <h2 id="waiting" className="font-heading font-semibold text-text text-[26px]">
              {BELL_COPY.heading}
            </h2>
            {waiting.items.length > 0 ? (
              <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                {waiting.items.map((item) => (
                  <WaitingCard
                    key={item.key}
                    item={item}
                    today={waiting.today}
                    clear={
                      item.promise ? (
                        <PromiseDoneButton school={school} entryId={item.promise} what={item.what} byRahat={item.promiseByRahat} />
                      ) : item.reminder ? (
                        <ReminderButtons school={school} reminderId={item.reminder} what={item.what} />
                      ) : item.recheck ? (
                        <RecheckButtons school={school} card={item.recheck.card} step={item.recheck.step} what={item.what} />
                      ) : item.datedRecheck ? (
                        <DatedRecheckButtons school={school} card={item.datedRecheck} what={item.what} href={item.href} />
                      ) : item.clears ? (
                        <ClearButton school={school} itemKey={item.key} what={item.what} label={item.action} />
                      ) : undefined
                    }
                  />
                ))}
              </ul>
            ) : (
              <QuietLine short={BELL_COPY.quiet} sentence={BELL_COPY.none} className="mt-3 text-[18px] leading-[1.55]" />
            )}
            {waiting.order ? (
              <PutItBack className="mt-2" change={waiting.order} line={GUESS_COPY.order} label={GUESS_COPY.orderPutBack} />
            ) : null}

            {/* A small action under the list, not a list item: the registers
                the person takes today besides the ones waiting for them. */}
            {teacher ? (
              <details className="mt-4">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
                  {words.another.heading}
                </summary>
                <div className="mt-1">
                  <p className={`text-muted text-[15px] leading-[1.55] ${PROSE}`}>{words.another.hint}</p>
                  {choices.length > 0 ? (
                    <AnotherClass
                      slug={school}
                      choices={choices}
                      recent={recentChoices}
                      last={lastChoice}
                      guess={classGuess}
                      remember={adapts ? { schoolId, control: CONTROLS.anotherClass } : undefined}
                      words={words.another}
                    />
                  ) : (
                    <p className="mt-4 text-text text-[18px]">{words.another.none}</p>
                  )}
                </div>
              </details>
            ) : null}

            {arranged ? (
              <p className="mt-2">
                <a
                  href={`/${school}/cover`}
                  className="inline-flex min-h-[44px] items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                >
                  {cover.arrange}
                </a>
              </p>
            ) : null}

            {/* "Can't come": a small action under the list too, so a
                teacher tells whoever arranges her cover in a few presses. It
                and her absences speak with one voice (#856). */}
            <CoverVoice>
              {myAbsences && myAbsences.teaches ? (
                <details className="mt-2">
                  <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[16px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
                    {cover.cantCome.heading}
                  </summary>
                  <div className="mt-1 max-w-[48rem]">
                    <p className={`text-muted text-[15px] leading-[1.55] ${PROSE}`}>{myAbsences.leaveTypes.length > 0 ? cover.cantCome.hint : cover.cantCome.hintNoLeave}</p>
                    <AbsenceForm
                      id="cant-come"
                      mode="self"
                      staffId={actor.staffId}
                      slug={school}
                      terms={termsFor(settings)}
                      today={today}
                      drawnAt={drawnAt}
                      firstDay={today}
                      periods={myAbsences.periods}
                      lessonsByDay={myAbsences.lessonsByDay}
                      leaveTypes={myAbsences.leaveTypes}
                      leftOn={myAbsences.leftOn}
                    />
                  </div>
                </details>
              ) : null}
              {/* Above the absences, so the keyboard handed to it after "Cancel absence" reaches those left with the next Tab (#861). */}
              {myAbsences ? <VoiceLine className="mt-3" /> : null}
              {myAbsences && myAbsences.absences.length > 0 ? (
                <MyAbsences
                  slug={school}
                  terms={termsFor(settings)}
                  today={today}
                  absences={myAbsences.absences}
                  periodNames={Object.fromEntries(myAbsences.periods.map((p) => [p.id, p.name]))}
                />
              ) : null}
            </CoverVoice>
          </section>

          <section aria-labelledby="for-your-information">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 id="for-your-information" className="font-heading font-semibold text-text text-[26px]">
                {INFO_COPY.heading}
              </h2>
              <ClearAllButton school={school} keys={newsClearedByAll(information.items).map((item) => item.key)} heading={INFO_COPY.heading} />
            </div>
            {information.items.length > 0 ? (
              <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                {information.items.map((item) => (
                  <InformationCard
                    key={item.key}
                    item={item}
                    isNew={isNewTo(item, information.newSince)}
                    clear={<ClearButton school={school} itemKey={item.key} what={item.what} />}
                  />
                ))}
              </ul>
            ) : (
              <QuietLine short={INFO_COPY.quiet} sentence={INFO_COPY.none} className="mt-3 text-[18px] leading-[1.55]" />
            )}
          </section>

          {hidesNews ? (
            <SchoolNewsSwitch school={school} hidden copy={newsWords} />
          ) : (
            <section aria-labelledby="whats-happening">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <h2 id="whats-happening" className="font-heading font-semibold text-text text-[26px]">
                  {newsWords.heading}
                </h2>
                <SchoolNewsSwitch school={school} hidden={false} copy={newsWords} />
              </div>
              {news.length > 0 ? (
                <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
                  {news.map((item) => (
                    <NewsCard key={item.key} item={item} isNew={isNewTo(item, information.newSince)} read={newsWords.read} />
                  ))}
                </ul>
              ) : (
                <QuietLine short={newsWords.quiet} sentence={newsWords.none} className="mt-3 text-[18px] leading-[1.55]" />
              )}
            </section>
          )}
        </div>

        <section aria-labelledby="your-responsibilities" className="min-w-0">
          <h2 id="your-responsibilities" className="font-heading font-semibold text-text text-[26px]">
            {words.responsibilities.heading}
          </h2>
          {held.length > 0 ? (
            <ul className="mt-5 divide-y divide-border rounded-md border border-border bg-surface">
              {held.map((r) => (
                <li key={r.key} className="px-5 py-4">
                  <p className="font-medium text-text text-[18px] leading-[1.4]">
                    {r.href ? (
                      <a href={r.href} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                        {r.what}
                      </a>
                    ) : (
                      r.what
                    )}
                  </p>
                  {r.where ? (
                    <p className="mt-1 text-muted text-[15px] leading-[1.5]">
                      {r.group ? (
                        <a href={`/${school}/clubs/${r.group}`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                          {r.where}
                        </a>
                      ) : (
                        r.where
                      )}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : issuesReportCards ? null : (
            <p className="mt-3 text-text text-[18px] leading-[1.55]">{words.responsibilities.none}</p>
          )}
          {issuesReportCards ? (
            <p className="mt-4 text-text text-[18px] leading-[1.55]">
              {words.responsibilities.reportCards.before}
              <Link
                href={`/${school}/report-cards`}
                className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted"
              >
                {words.responsibilities.reportCards.link}
              </Link>
              {words.responsibilities.reportCards.after}
            </p>
          ) : null}
          {arrangesNextYear ? (
            <p className="mt-4 text-text text-[18px] leading-[1.55]">
              {nextYear.home.before}
              <Link
                href={`/${school}/next-year?session=${arrangesNextYear.id}`}
                className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted"
              >
                {nextYear.home.link}
              </Link>
              {nextYear.home.after(arrangesNextYear.name)}
            </p>
          ) : null}
          {admin ? (
            <p className="mt-4 text-muted text-[15px] leading-[1.55]">
              {words.responsibilities.checkAdmin.before}
              <Link
                href={`/${school}/admin/staff`}
                className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted"
              >
                {words.responsibilities.checkAdmin.link}
              </Link>
              {words.responsibilities.checkAdmin.after}
            </p>
          ) : (
            <p className="mt-4 text-muted text-[15px] leading-[1.55]">
              {ASK_ADMIN_WORDS.home.before}
              <a
                href={askAdminHref(school)}
                className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted"
              >
                {ASK_ADMIN_WORDS.home.link}
              </a>
              {ASK_ADMIN_WORDS.home.after}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}

/**
 * The "Find child" tile (F-160; Harsh's choice of 22 December 2026): a search,
 * so the Students page's own "Find child" box leads it and no link to the
 * Students page sits on it, never a second Students row. A name or admission
 * number opens the Students page's answer, where each child opens their page
 * (marks, attendance, remarks, leave). Under the box, how many children the
 * school has; a failed count says so, and the box is there all the same,
 * since the search reads on its own.
 */
function FindChildTileCard({ tile, school, terms }: { tile: ChildrenTile; school: string; terms: Terms }) {
  const w = CHILDREN_TILE_WORDS;
  const find = studentsCopy(terms).search;
  return (
    <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
      <form method="get" action={`/${school}/students`} role="search">
        <label htmlFor="home-find-child" className="block text-[15px] font-medium text-muted">
          {find.label}
        </label>
        <div className="mt-2 flex gap-2">
          <Input id="home-find-child" name="q" type="search" placeholder={find.placeholder} autoComplete="off" className="min-w-0 flex-1" />
          <Button type="submit">{find.button}</Button>
        </div>
      </form>
      {"failed" in tile ? (
        <p className="mt-2 text-[15px] leading-[1.5] text-error">{w.failed}</p>
      ) : (
        <p className="mt-2 text-[15px] leading-[1.5] text-muted tabular-nums">{tile.children === 0 ? w.none : w.count(tile.children)}</p>
      )}
    </li>
  );
}

/**
 * The salaries tile: the count large, what it counts under it,
 * and how many are recorded but not paid yet, when any; numbers only. A
 * failed count says so in place of a number.
 */
/**
 * The "Fees" tile: what stands paid of what has fallen due large, and how
 * many families are late under it; numbers only, never a family
 * (lib/fees/not-paid-read.ts). A failed read says so in place of a number.
 */
function FeesTileCard({ tile }: { tile: FeesTile }) {
  const w = FEES_TILE_WORDS;
  const failed = "failed" in tile;
  const amounts = "failed" in tile ? null : tileRupees(tile.paid, tile.due);
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{w.label}</p>
      {failed ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-error">{w.failed}</p>
      ) : tile.due === 0 ? (
        <p className="mt-1 text-[18px] leading-[1.4] text-text">{w.nothingDue}</p>
      ) : (
        <>
          <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{amounts && w.count(amounts.paid, amounts.due)}</p>
          <p className="text-[18px] leading-[1.4] text-text">{w.line}</p>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{w.late(tile.late)}</p>
        </>
      )}
    </li>
  );
}

function PayTileCard({ tile }: { tile: PayTile }) {
  const t = payTileWords(tile);
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{t.label}</p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
    </li>
  );
}

/**
 * The "Rahat to families" tile (audit F-044, Harsh's answer (a) of 5 December
 * 2026): On or Off large, what that means for families and teachers, who
 * pressed it last, and Turn off or Turn on (./DirectSendingSwitch.tsx). After a
 * "Shouldn't have gone" mark it says when, and offers no button: it stays
 * off. A failed read says so.
 */
function DirectSendingTileCard({ tile, school }: { tile: DirectSendingTile; school: string }) {
  if (tile.failed) {
    return (
      <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
        <p className="text-[15px] font-medium text-muted">{DIRECT_SENDING_WORDS.label}</p>
        <p className="mt-1 text-[15px] leading-[1.5] text-error">{DIRECT_SENDING_WORDS.failed}</p>
      </li>
    );
  }
  const t = directSendingTileWords(tile.state);
  return (
    <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{DIRECT_SENDING_WORDS.label}</p>
      <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text">{t.value}</p>
      <p className="text-[18px] leading-[1.4] text-text">{t.line}</p>
      {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
      {t.button ? (
        <div className="mt-2">
          <DirectSendingSwitch key={t.button} school={school} turnOn={t.button === "turn_on"} />
        </div>
      ) : null}
    </li>
  );
}

/**
 * The "On leave today" tile: how many are away today large, and
 * how many of them for half a day and how many more in the next seven days
 * under it; numbers only (./leave-news.ts). A failed read says so in place of
 * a number.
 */
function LeaveTileCard({ tile }: { tile: LeaveTile }) {
  const t = leaveTileWords(tile);
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{t.label}</p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
    </li>
  );
}

/**
 * The "Departments" tile: how many messages are open in all the
 * departments large, and one line for each department with its open count and
 * how long the oldest has waited; numbers only (lib/school/departments-tile.ts).
 * A failed read says so in place of a number.
 */
function DepartmentsTileCard({ tile, now }: { tile: DepartmentsTile; now: number }) {
  const t = departmentsTileWords(tile, now);
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{t.label}</p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.lines.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {/* By position: two departments whose names could not be read say the same words. */}
          {t.lines.map((line, i) => (
            <li key={`${i}:${line}`} className="text-[15px] leading-[1.5] text-muted">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * The "Attendance rules" tile of the principal and the admin: how many
 * children are below a Class's line, large, how many are close to one, each
 * Class that has either, and the way to the list (docs/attendance-rules.md).
 * A failed count says so in place of a number.
 */
function RulesTileCard({ tile, school }: { tile: RulesTile; school: string }) {
  const t = rulesTileWords(tile);
  return (
    <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{t.label}</p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.details.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {t.details.map((line) => (
            <li key={line} className="text-[15px] leading-[1.5] text-muted tabular-nums">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {t.failed ? null : (
        <a
          href={`/${school}/classes/attendance-rules`}
          className="mt-2 inline-flex min-h-[44px] items-center self-start text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
        >
          {SCHOOL_RULE_WORDS.tile.see}
        </a>
      )}
    </li>
  );
}

/**
 * The "Attendance today" tile: the children present across the
 * school large, how many are marked so far, and each register whose time
 * has passed with a way to it. A failed count says so in place of a number.
 */
function AttendanceTodayTileCard({ tile, school, links }: { tile: AttendanceTodayTile; school: string; links: ReadonlySet<string> | "all" }) {
  const t = schoolAttendanceTileWords(tile);
  return (
    <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{t.label}</p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
      {t.late.length > 0 ? (
        <ul className="mt-1 flex flex-col">
          {t.late.map((r) => (
            <li key={r.sectionId}>
              {/* A link only to a register the person takes today, and every one for the admin, who takes them all (#1051): the register refuses anyone else. */}
              {links === "all" || links.has(r.sectionId) ? (
                <a
                  href={`/${school}/sections/${r.sectionId}/attendance`}
                  className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                >
                  {r.words}
                </a>
              ) : (
                <span className="text-[15px] leading-[1.5] text-text">{r.words}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {t.more ? <p className="text-[15px] leading-[1.5] text-muted">{t.more}</p> : null}
    </li>
  );
}

/**
 * The "CBSE circulars" tile: the new circulars this week large,
 * how many still ask the school to act and by when, a line when this
 * morning's check of CBSE's site failed, and the way to the Board circulars
 * page, which the side menu does not list. Tagged "From Rahat", since the
 * readings are Rahat's. A failed read says so in place of a number.
 */
function CircularsTileCard({ tile, school }: { tile: CircularsTile; school: string }) {
  const t = circularsTileWords(tile);
  return (
    <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-[15px] font-medium text-muted">{t.label}</span>
        {t.fromRahat ? (
          <span className="inline-flex items-center rounded-[6px] border border-border px-2 text-[13px] font-medium leading-[1.5] text-muted">{t.fromRahat}</span>
        ) : null}
      </p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
      {t.note ? (
        <p role="status" className="mt-1 text-[15px] leading-[1.5] text-primary-hover">
          {t.note}
        </p>
      ) : null}
      {t.why ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.why}</p> : null}
      {t.failed ? null : (
        <a
          href={`/${school}/circulars`}
          className="mt-2 inline-flex min-h-[44px] items-center self-start text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
        >
          {CIRCULARS_TILE_WORDS.see}
        </a>
      )}
    </li>
  );
}

/**
 * The "Substitutions this month" tile: the month's covers large, how
 * many teachers took them under it, how many are still to come, and the
 * way to each teacher's count; numbers only. A failed count says so in place
 * of a number.
 */
function CoversTileCard({ tile, school }: { tile: CoversTile; school: string }) {
  const t = coverTileWords(tile);
  return (
    <li className="flex flex-col rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[15px] font-medium text-muted">{t.label}</p>
      {t.count ? <p className="mt-1 font-heading text-[32px] font-semibold leading-[1.15] text-text tabular-nums">{t.count}</p> : null}
      <p className={t.failed ? "mt-1 text-[15px] leading-[1.5] text-error" : t.count ? "text-[18px] leading-[1.4] text-text" : "mt-1 text-[18px] leading-[1.4] text-text"}>
        {t.line}
      </p>
      {t.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{t.detail}</p> : null}
      {t.failed ? null : (
        <a
          href={`/${school}/cover/month`}
          className="mt-2 inline-flex min-h-[44px] items-center self-start text-[15px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
        >
          {COVER_MONTH_WORDS.tile.see}
        </a>
      )}
    </li>
  );
}

/**
 * One item of "What's happening in school": quieter than "For your
 * information", with a "New" tag on what arrived since the person's previous
 * visit, and a way to read a notice; who joins or leaves is said in full on
 * its line.
 */
function NewsCard({ item, isNew, read }: { item: NewsItem; isNew: boolean; read: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {isNew ? (
            <span className="inline-flex items-center rounded-[6px] border border-primary px-2 text-[15px] font-semibold leading-[1.5] text-primary">
              {INFO_COPY.newTag}
            </span>
          ) : null}
          <span className="font-medium text-text text-[18px] leading-[1.4]">{item.what}</span>
        </p>
        {item.detail ? <p className="mt-1 text-muted text-[15px] leading-[1.5]">{item.detail}</p> : null}
      </div>
      {item.href ? (
        <Link
          href={item.href}
          aria-label={`${read}: ${item.what}`}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-md border border-edge bg-bg px-5 text-[15px] font-medium text-text transition-colors duration-150 hover:bg-text/[0.06] active:bg-text/[0.12] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {read}
        </Link>
      ) : null}
    </li>
  );
}

/**
 * "The office today" (lib/school/office-today.ts): for someone in the Office
 * department, one box of lines, each opening its list; a quiet line when
 * nothing waits, and a failed read said, never shown as nothing waiting.
 */
function OfficeTodayBox({ tile, school, today }: { tile: OfficeTodayTile; school: string; today: string }) {
  const w = OFFICE_TODAY_WORDS;
  const lines = "failed" in tile ? [] : officeTodayLines(tile, school, today);
  return (
    <section aria-labelledby="office-today" className="mt-10">
      <h2 id="office-today" className="font-heading font-semibold text-text text-[26px]">
        {w.heading}
      </h2>
      {"failed" in tile ? (
        <p className="mt-3 text-text text-[18px] leading-[1.55]">{w.failed}</p>
      ) : lines.length === 0 ? (
        <p className="mt-3 text-muted text-[18px] leading-[1.55]">{w.none}</p>
      ) : (
        <ul className="mt-5 grid grid-cols-1 gap-x-8 rounded-md border border-border bg-surface px-5 py-2 @min-[52rem]:grid-cols-2">
          {lines.map((l) => (
            <li key={l.href + l.text} className="flex flex-wrap items-center gap-x-3 py-2">
              <a
                href={l.href}
                className="inline-flex min-h-[44px] items-center text-[18px] font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
              >
                {l.text}
              </a>
              {l.note ? <span className="text-[15px] leading-[1.5] text-muted">{l.note}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
