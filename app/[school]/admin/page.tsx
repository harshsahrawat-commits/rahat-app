import Link from "next/link";
import { notFound } from "next/navigation";
import { isSaturdays } from "@/lib/calendar/days";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { GUIDE_PARTS, isWritten } from "@/lib/school/welcome-guide-rules";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { BELL_COPY } from "@/lib/waiting/items";
import QuietLine from "@/components/app/QuietLine";
import WaitingCard from "@/components/app/WaitingCard";
import PromiseDoneButton from "@/components/app/PromiseDoneButton";
import ReminderButtons from "@/components/app/ReminderButtons";
import RecheckButtons from "@/components/app/RecheckButtons";
import DatedRecheckButtons from "@/components/app/DatedRecheckButtons";
import ClearButton from "@/components/app/ClearButton";
import { staffWaiting } from "../waiting";
import { calendarCopy } from "./calendar/copy";
import { DEFAULT_DOCUMENT_FONT, DOCUMENT_FONTS, isDocumentFont } from "@/lib/documents/fonts";
import { readLetterheadSettings } from "@/lib/documents/look";
import { ADMIN_COPY, setUpGroups } from "./copy";
import { documentsCopy } from "./documents/copy";
import { requireAdminSchool } from "./guard";
import { schoolWords } from "./school-words";
import { readSetupGaps } from "./setup-gaps";
import { CLOCK_WORDS, clockLine, clockState, clockTimes } from "@/lib/school/clock-heartbeat";

// Overview: what a school sets up in Rahat, in the order it is done, in five
// groups with headings (copy.ts, setUpGroups; audit F-254: the admin's screens
// do not adapt, so Rahat arranges them to be easy to find), with each
// built area's state in one line (step 3 built Session and terms, Classes and
// Sections, Subjects and Settings; step 4a built Staff; step 4b built Who
// teaches what; the school calendar flow built Calendar; timetable and
// substitution built Timetable). The lines say where each area stands, with no ticks: the owner
// removed them on 2 October 2026 to keep the page simple (#202).
//
// Above them, "Waiting for you": the gaps in the set-up that will cause
// trouble, the same list the bell counts (../waiting.ts,
// lib/waiting/setup-items.ts), so the admin sees them on landing (the owner,
// 29 October 2026: a safeguard). The Who teaches what line reads its counts
// from the same reads (./setup-gaps.ts), so the line and the list agree.
// Nothing here changes by itself from what the admin did: "Waiting for you"
// keeps its own order, never the admin's usual one, and there is no notice
// that Rahat arranged something, since it never does for the admin (audit
// F-254, lib/habits/adapts.ts).
//
// Under the intro, one line on Rahat's clock (should-have a13;
// lib/school/clock-heartbeat.ts): running, behind, stopped or not started,
// read through clock_last_run(), which answers the admin alone. When it is not
// running well the line says what waits and leads to "Tell Rahat", since the
// admin cannot restart it herself; it is never an item in "Waiting for you".
export default async function AdminOverview({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { settings, terms } = await schoolWords(found.id);
  const copy = ADMIN_COPY.overview;
  const status = copy.status;
  const supabase = await createClient();
  const waiting = await staffWaiting(school);
  if (!waiting) notFound();

  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, so an embed between them would be ambiguous.
  const [schoolRes, sessionsRes, classCountRes, subjectCountRes, staffCountRes, noSignInRes, guideRes, bookListsRes, lookRes, roomCountRes, leaveKindsRes, leaveApproversRes, departmentsRes, clockRes, groupsRes] = await Promise.all([
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    supabase.from("academic_sessions").select("id, name").eq("school_id", found.id),
    supabase.from("class_levels").select("id", { count: "exact", head: true }).eq("school_id", found.id),
    supabase
      .from("subjects")
      .select("id", { count: "exact", head: true })
      .eq("school_id", found.id)
      .is("archived_at", null),
    supabase.from("staff").select("id", { count: "exact", head: true }).eq("school_id", found.id),
    // People on a kind with no sign-in: on the record, never in the app. A driver or a marshal may sign in to their own bus.
    supabase
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("school_id", found.id)
      .is("user_id", null)
      .is("bus_user_id", null),
    // The welcome guide (docs/admissions.md, step 10): its parts written, and the Classes with a book list.
    supabase.from("school_welcome_guides").select("timings, first_day, uniform, contacts").eq("school_id", found.id).maybeSingle(),
    supabase.from("class_book_lists").select("class_level_id").eq("school_id", found.id),
    // Documents (the documents' core, pull request 7): the letterhead's layout, the font and the prefix.
    supabase.from("document_settings").select("font, number_prefix, letterhead").eq("school_id", found.id).maybeSingle(),
    // Timetable (docs/timetable.md): the school's rooms, which every session shares.
    supabase.from("rooms").select("id", { count: "exact", head: true }).eq("school_id", found.id),
    // Leave (docs/leave.md): the kinds in use, and who holds "Leave approver" today.
    supabase
      .from("leave_types")
      .select("id", { count: "exact", head: true })
      .eq("school_id", found.id)
      .is("retired_at", null),
    supabase
      .from("responsibility_assignments")
      .select("id", { count: "exact", head: true })
      .eq("school_id", found.id)
      .eq("code", "leave_approver")
      .lte("valid_from", waiting.today)
      .or(`valid_to.is.null,valid_to.gte.${waiting.today}`),
    // Departments (docs/departments.md): how many there are, and how many are switched on.
    supabase.from("departments").select("is_on").eq("school_id", found.id),
    // Rahat's clock: when a run last started and when one last finished all its work.
    supabase.rpc("clock_last_run", { s: found.id }),
    // Clubs, houses and teams (docs/school-architecture.md): how many of each run.
    supabase.from("student_groups").select("kind").eq("school_id", found.id).is("closed_on", null),
  ]);
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const sessions = readData(sessionsRes) ?? [];
  const classCount = readCount(classCountRes);
  const subjectCount = readCount(subjectCountRes);
  const staffCount = readCount(staffCountRes);
  const withoutSignIn = readCount(noSignInRes);
  const roomCount = readCount(roomCountRes);
  const leaveKinds = readCount(leaveKindsRes);
  const leaveApprovers = readCount(leaveApproversRes);
  const departments = readData(departmentsRes) ?? [];
  const departmentsOn = departments.filter((d) => d.is_on).length;
  const now = new Date();
  const clock = clockState(clockTimes(readData(clockRes)), now);
  const clockWell = clock.kind === "running";
  const groups = readData(groupsRes) ?? [];
  const running = (kind: string) => groups.filter((g) => g.kind === kind).length;
  const guide = readData(guideRes);
  const partsWritten = guide ? GUIDE_PARTS.filter((p) => isWritten(guide[p])).length : 0;
  const classesWithLists = new Set((readData(bookListsRes) ?? []).map((r) => r.class_level_id)).size;
  const current = sessions.find((s) => s.id === currentId) ?? null;
  const look = readData(lookRes);
  const lookFont = look && isDocumentFont(look.font) ? look.font : DEFAULT_DOCUMENT_FONT;
  const lookLayout = documentsCopy().letterhead.presets[readLetterheadSettings(look?.letterhead).preset].label;

  let termCount = 0;
  let sectionCount = 0;
  let classesWithSubjects = 0;
  // Who teaches what: Sections with a Class teacher today, and Rahat's
  // whole-Section groups nobody teaches today, both in the current session.
  let sectionsWithClassTeacher = 0;
  let subjectsWithoutTeacher = 0;
  // The current session's calendar: its Saturdays once started, and its days.
  let calendarSaturdays: string | null = null;
  let calendarDays = 0;
  // The current session's bell times.
  let periodCount = 0;
  // The Classes with an attendance rule in the current session.
  let classesWithRules = 0;
  if (current) {
    const [termsRes, sectionsRes, classSubjectsRes, gaps, weekRes, daysRes, periodsRes, rulesRes] = await Promise.all([
      supabase
        .from("session_terms")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", current.id),
      supabase
        .from("sections")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", current.id),
      supabase.from("class_subjects").select("class_level_id").eq("school_id", found.id).eq("session_id", current.id),
      readSetupGaps(found.id, waiting.today),
      supabase
        .from("calendar_weeks")
        .select("saturdays")
        .eq("school_id", found.id)
        .eq("session_id", current.id)
        .is("class_level_id", null)
        .is("removed_at", null)
        .maybeSingle(),
      supabase
        .from("calendar_days")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", current.id)
        .is("removed_at", null),
      supabase
        .from("timetable_periods")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", current.id),
      // Attendance rules (docs/attendance-rules.md): the live ones this session.
      supabase
        .from("attendance_rules")
        .select("class_level_id")
        .eq("school_id", found.id)
        .eq("session_id", current.id)
        .is("removed_at", null),
    ]);
    classesWithRules = new Set((readData(rulesRes) ?? []).map((r) => r.class_level_id)).size;
    termCount = readCount(termsRes);
    calendarSaturdays = readData(weekRes)?.saturdays ?? null;
    calendarDays = readCount(daysRes);
    periodCount = readCount(periodsRes);
    sectionCount = readCount(sectionsRes);
    classesWithSubjects = new Set((readData(classSubjectsRes) ?? []).map((r) => r.class_level_id)).size;
    sectionsWithClassTeacher = gaps.sectionsWithClassTeacher;
    subjectsWithoutTeacher = gaps.facts.untaught.length;
  }

  const statusFor: Record<string, { parts: string[] }> = {
    session: current
      ? { parts: [status.currentSession(current.name), status.termCount(termCount)] }
      : { parts: [sessions.length === 0 ? status.noSession : status.noCurrentSession] },
    calendar: !current
      ? { parts: [status.noCurrentSession] }
      : !isSaturdays(calendarSaturdays)
        ? { parts: [status.calendarNotStarted(current.name)] }
        : {
            parts: [
              status.calendarSaturdays(calendarCopy(terms).saturdays.options[calendarSaturdays].short),
              status.calendarDays(calendarDays),
            ],
          },
    classes:
      classCount === 0
        ? { parts: [status.noClasses(terms)] }
        : {
            parts: [
              status.classCount(terms, classCount),
              ...(current ? [status.sectionCount(terms, sectionCount, current.name)] : []),
            ],
          },
    subjects:
      subjectCount === 0
        ? { parts: [status.noSubjects] }
        : {
            parts: [
              status.subjectCount(subjectCount),
              ...(current && classCount > 0
                ? [status.classesWithSubjects(terms, classesWithSubjects, classCount, current.name)]
                : []),
            ],
          },
    staff: {
      parts: [status.staffCount(staffCount), ...(withoutSignIn > 0 ? [status.withoutSignIn(withoutSignIn)] : [])],
    },
    departments: { parts: [status.departmentsOn(departmentsOn, departments.length)] },
    clubs: { parts: status.studentGroups(running("house"), running("club"), running("team")) },
    teaching: !current
      ? { parts: [status.noCurrentSession] }
      : sectionCount === 0
        ? { parts: [status.sectionCount(terms, 0, current.name)] }
        : {
            parts: [
              status.sectionsWithClassTeacher(terms, sectionsWithClassTeacher, sectionCount),
              status.subjectsWithoutTeacher(subjectsWithoutTeacher),
            ],
          },
    timetable: {
      parts: [current ? status.periodCount(periodCount, current.name) : status.noCurrentSession, status.roomCount(roomCount)],
    },
    leave: { parts: [status.leaveKinds(leaveKinds), status.leaveApprovers(leaveApprovers)] },
    attendance: !current
      ? { parts: [status.noCurrentSession] }
      : classCount === 0
        ? { parts: [status.noClasses(terms)] }
        : { parts: [status.attendanceRules(terms, classesWithRules, classCount, current.name)] },
    settings: { parts: [status.words(terms), status.passMark(settings.passMarkPercent)] },
    documents: { parts: [status.letterhead(lookLayout), status.font(DOCUMENT_FONTS[lookFont].name), status.prefix(look?.number_prefix ?? null)] },
    guide: {
      parts: [
        status.guideParts(partsWritten, GUIDE_PARTS.length),
        ...(classCount > 0 ? [status.bookLists(terms, classesWithLists, classCount)] : []),
      ],
    },
  };

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro(terms)}</p>

      <section aria-labelledby="rahat-clock" className={`mt-5 ${PROSE}`}>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[16px] leading-[1.5]">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${clockWell ? "bg-muted" : "bg-error"}`}
          />
          <span className="font-semibold text-text">
            <span id="rahat-clock">{CLOCK_WORDS.label}</span>:{" "}
          </span>
          <span className={clockWell ? "text-muted" : "font-semibold text-error"}>{clockLine(clock, now)}</span>
        </p>
        {clockWell ? null : (
          <p className="mt-1 text-muted text-[15px] leading-[1.5]">
            {CLOCK_WORDS.does}{" "}
            <Link
              href={`/${found.slug}/feedback`}
              className="font-medium text-primary underline underline-offset-4 hover:text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {CLOCK_WORDS.tell}
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="waiting" className="mt-12">
        <h2 id="waiting" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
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
      </section>

      <h2 className="mt-12 font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {copy.listTitle}
      </h2>
      {setUpGroups(terms).map((group, g, groups) => {
        // The step numbers run on across the groups: 1 to 13 in the order a
        // school is set up.
        const firstStep = groups.slice(0, g).reduce((n, earlier) => n + earlier.areas.length, 1);
        return (
          <section key={group.title} aria-labelledby={`set-up-group-${g}`}>
            <h3
              id={`set-up-group-${g}`}
              className="mt-8 font-heading font-semibold text-text text-[20px] leading-[1.25]"
            >
              {group.title}
            </h3>
            <ol
              start={firstStep}
              className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3"
            >
              {group.areas.map((area, i) => {
                const state = area.ready ? statusFor[area.slug] : null;
                return (
                  <li key={area.slug}>
                    <Link
                      href={`/${found.slug}/admin/${area.slug}`}
                      className="group flex h-full flex-col bg-surface border border-border rounded-md px-5 py-4 hover:border-edge transition-colors"
                    >
                      <span className="text-[15px] text-muted uppercase tracking-[0.08em]">
                        {copy.stepLabel(firstStep + i)}
                      </span>
                      <span className="mt-1 font-heading font-semibold text-text text-[22px] leading-[1.25] group-hover:underline underline-offset-4 decoration-muted">
                        {area.title}
                      </span>
                      <span className="mt-2 text-muted text-[15px] leading-[1.5]">{area.summary}</span>
                      <span className="mt-4 text-[15px] text-text">
                        {state ? (
                          <>
                            {state.parts.map((part, j) => (
                              <span key={part}>
                                {j > 0 ? (
                                  <>
                                    <span aria-hidden="true" className="text-muted">
                                      {" · "}
                                    </span>
                                    <span className="sr-only">, </span>
                                  </>
                                ) : null}
                                {part}
                              </span>
                            ))}
                          </>
                        ) : (
                          <span className="text-muted">{copy.notReady}</span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      <p className={`mt-10 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.note}</p>
    </div>
  );
}
