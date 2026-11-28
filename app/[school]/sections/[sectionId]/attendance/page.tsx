/**
 * The attendance register of one Section (step 5b, its first page;
 * docs/school-architecture.md, part 9). A teacher calls each child's name in
 * the morning and taps Present, Absent, Approved leave or Medical leave; each
 * tap is saved at once. A note can go beside a mark.
 *
 * Who: any teacher, for any Section (the owner's decision, 1 October 2026),
 * and since the access rebuild (#64) whoever the admin gives a Section's
 * register to, less anyone it is taken from; the database answers which
 * Sections (codes_for_section). The Class teacher reaches her own Section
 * from "Your class" on the home page; any other teacher, such as the one who
 * has 8-B in the first period, chooses the class there. Rahat shows who took
 * the day, and the admin takes any Section's (#1051), as does the principal
 * since 20261128000000 (an in-charge, her own Classes'). The other staff (by
 * default the office and the counsellor) are told the page
 * is for the staff who take the class's attendance and who they are signed in
 * as (#228); an address that names no Section of the school says the page
 * doesn't exist. Whoever said "I'll do it" on a cover request for this
 * register today takes it too, today only, even if they don't normally take
 * it, such as the office (#718; registers_i_cover(), migration
 * 20261111020000), and so does whoever has a substitution in the Section's
 * first lesson today while its Class teacher is away (docs/timetable.md, "The
 * first period's register"): the page offers them today's day alone and says
 * why it is open to them, "You said you'd take…" or "You have a substitution
 * in…".
 *
 * When: today and the six days before it, inside the Section's session. A
 * day the school is closed for the Section's Class by its calendar (a holiday
 * or break, a Saturday off, a Sunday) says so on its button and above the
 * register, which stays open in case the class came in (the school calendar
 * flow, step 4).
 *
 * "Ask a colleague to take it" (requests, R8): today, while a child is not
 * marked yet, the person asks one colleague to take the register through
 * Rahat (lib/requests/cover.ts); Rahat closes the request once it is taken.
 *
 * A child's leave (docs/children-leave.md, "The register"): the children the
 * school was told are away on the day shown (section_children_on_leave(),
 * which says who and never why) have "Approved leave" ready on the register
 * for the person to save, and "Change today's mark to Approved leave" when
 * they were already marked absent. Rahat saves or changes no mark by itself.
 *
 * Below the register, the person's own conversations about this register on
 * the day shown, or about one of its children that day (requests, R6), when
 * there is one; each opens in Messages.
 *
 * The school comes from the address (#34). Every read that fails reaches the
 * "couldn't load" screen, never an empty register (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import RefusalView from "@/components/app/RefusalView";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { readData } from "@/lib/supabase/read-guard";
import { schoolDayIn } from "@/lib/calendar/days";
import { codesForSection, staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { speechIsOn } from "@/lib/speech/sarvam";
import {
  changeableDays,
  compareRoll,
  dayLabel,
  isAttendanceStatus,
  todayInIndia,
} from "@/lib/attendance/register";
import { dayWithWeekday } from "@/lib/school/dates";
import { COVER_WORDS, coverHref, coversToday, offersCover } from "@/lib/requests/cover";
import { ON_RECORD_WORDS, showsDayConversations } from "@/lib/requests/on-record";
import { readRequestsAbout } from "@/lib/requests/read";
import { schoolCalendars } from "../../../calendar-reads";
import { coversALessonIn } from "../../../cover/read";
import ConversationRow from "../../../messages/ConversationRow";
import { readNames } from "../../../messages/names";
import AttendanceRegister, { type RegisterRow } from "./AttendanceRegister";
import { ATTENDANCE_COPY as COPY } from "./copy";

/** Whether the person takes this Section's register (cached per request). */
const takesHere = cache(async (actor: StaffActor, sectionId: string) =>
  (await codesForSection(actor, sectionId)).includes("attendance.mark"),
);

/** Whether the person covers this Section's register today, having said "I'll do it" on a cover request (#718; cached per request). */
const coversHere = cache(async (actor: StaffActor, sectionId: string) =>
  coversToday(readData(await actor.supabase.rpc("registers_i_cover")) ?? [], sectionId, todayInIndia()),
);

/**
 * The Section in the address, for someone who takes its attendance, or null. Shared by the page and its browser tab's title (cached per
 * request), so the tab names the class ("Attendance, 4-A — Rahat") without a
 * second read, and never names one the person may not open (#202, gap 7).
 */
const registerSection = cache(async (school: string, sectionId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(sectionId)) return null;
  const section = readData(
    await actor.supabase
      .from("sections")
      .select("id, name, class_level_id, class_levels(name, short_name), academic_sessions(name, starts_on, ends_on)")
      .eq("id", sectionId)
      .eq("school_id", actor.schoolId)
      .maybeSingle(),
  );
  if (!section?.class_levels || !section.academic_sessions) return null;
  // Someone who takes it, or else someone covering it today alone.
  const covering = !(await takesHere(actor, sectionId));
  if (covering && !(await coversHere(actor, sectionId))) return null;
  const label = sectionLabel(
    { name: section.class_levels.name, shortName: section.class_levels.short_name },
    section.name,
  );
  return { actor, label, session: section.academic_sessions, classLevelId: section.class_level_id, covering };
});

/**
 * For staff of this school who do not take this Section's attendance, when
 * the address names one of its Sections: the register is not for them, and
 * the page says so (#228). Null for everyone else (someone who takes it, or
 * an address that names no Section, which stays "doesn't exist").
 */
const notTheirs = cache(async (school: string, sectionId: string) => {
  const actor = await staffForPage(school);
  if (!actor || !isUuid(sectionId)) return null;
  const section = readData(
    await actor.supabase.from("sections").select("id").eq("id", sectionId).eq("school_id", actor.schoolId).maybeSingle(),
  );
  if (!section) return null;
  if ((await takesHere(actor, sectionId)) || (await coversHere(actor, sectionId))) return null;
  const {
    data: { user },
  } = await actor.supabase.auth.getUser();
  const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
  return refusalWords({ why: "register_takers_only" }, who);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; sectionId: string }>;
}): Promise<Metadata> {
  const { school, sectionId } = await params;
  const found = await registerSection(school, sectionId);
  if (found) return { title: COPY.tabTitle(found.label) };
  return { title: (await notTheirs(school, sectionId)) ? "Not for you — Rahat" : "Page not found — Rahat" };
}

export default async function AttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; sectionId: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  const { school, sectionId } = await params;
  const { day: asked } = await searchParams;

  const found = await registerSection(school, sectionId);
  if (!found) {
    const refused = await notTheirs(school, sectionId);
    if (refused) return <RefusalView words={refused} />;
    notFound();
  }
  const { actor, label, session, classLevelId, covering } = found;
  const { supabase, schoolId } = actor;

  const today = todayInIndia();
  // Someone covering the register takes today's alone.
  const days = changeableDays(today, { startsOn: session.starts_on, endsOn: session.ends_on }).filter((d) => !covering || d === today);
  const day = typeof asked === "string" && days.includes(asked) ? asked : (days[0] ?? null);
  const activeToday = `valid_to.is.null,valid_to.gte.${today}`;

  const [calendars, classTeachers, places, marks, coversALesson, away] = await Promise.all([
    schoolCalendars(schoolId),
    supabase
      .from("responsibility_assignments")
      .select("id, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .eq("code", "class_teacher")
      .lte("valid_from", today)
      .or(activeToday)
      .order("valid_from", { ascending: true }),
    day
      ? supabase
          .from("enrollments")
          .select("student_id, roll_no, students(full_name)")
          .eq("school_id", schoolId)
          .eq("section_id", sectionId)
          .lte("valid_from", day)
          .or(`valid_to.is.null,valid_to.gte.${day}`)
      : null,
    day
      ? supabase
          .from("attendance")
          .select("student_id, status, notes, marked_at, marker:staff!attendance_marked_by_fkey(full_name)")
          .eq("school_id", schoolId)
          .eq("section_id", sectionId)
          .eq("day", day)
      : null,
    // Which words say why it is open: a lesson they cover in it today, or else their "I'll do it" on a cover request.
    covering ? coversALessonIn(actor, sectionId, today) : false,
    // The children the school was told are on leave that day: who, never why.
    day ? supabase.rpc("section_children_on_leave", { p_section: sectionId, p_day: day }) : null,
  ]);
  const onLeave = new Set((away ? (readData(away) ?? []) : []).map((r) => r.student_id));

  const teacherNames = (readData(classTeachers) ?? [])
    .map((r) => r.staff?.full_name)
    .filter((n): n is string => !!n);

  const markByChild = new Map(
    (marks ? (readData(marks) ?? []) : []).map((m) => [m.student_id, m] as const),
  );
  const rows: RegisterRow[] = (places ? (readData(places) ?? []) : [])
    .map((p) => {
      const mark = markByChild.get(p.student_id);
      return {
        studentId: p.student_id,
        name: p.students?.full_name ?? "",
        rollNo: p.roll_no,
        status: mark && isAttendanceStatus(mark.status) ? mark.status : null,
        note: mark?.notes ?? null,
        markedBy: mark?.marker?.full_name ?? null,
        markedAt: mark?.marked_at ?? null,
        onLeave: onLeave.has(p.student_id),
      };
    })
    .sort(compareRoll);

  // The person's own conversations about this register on this day, or about
  // one of its children that day (requests, R6): a cover request, a parent's
  // "he was present on the 3rd". Shown only when there is one.
  const conversations = day
    ? await readRequestsAbout(
        supabase,
        schoolId,
        { staffId: actor.staffId, childIds: new Set() },
        { sectionId, on: day, studentIds: rows.map((r) => r.studentId) },
      )
    : [];
  const conversationNames = showsDayConversations(conversations.length) ? await readNames(actor, conversations) : null;

  const oldest = days[days.length - 1];
  // Why the school is closed on each day for this Section's Class, if it is.
  const closedOn = new Map(days.map((d) => [d, COPY.closedWhy(schoolDayIn(calendars, d, classLevelId))] as const));
  const closedToday = day ? closedOn.get(day) : null;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link
        href={`/${school}`}
        className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        <span aria-hidden="true">←&nbsp;</span>
        {COPY.back}
      </Link>

      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {COPY.title(label)}
      </h1>
      <p className="mt-2 text-muted text-[18px]">
        {teacherNames.length > 0 ? COPY.classTeacher(teacherNames.join(", ")) : COPY.noClassTeacher}
        <span aria-hidden="true"> · </span>
        {session.name}
      </p>

      {day === null || oldest === undefined ? (
        <p className={`mt-8 text-text text-[18px] ${PROSE}`}>{COPY.noDays}</p>
      ) : (
        <>
          <nav aria-label={COPY.dayHeading} className="mt-8">
            <ul className="flex flex-wrap gap-2">
              {days.map((d) => {
                const current = d === day;
                return (
                  <li key={d}>
                    <Link
                      href={d === days[0] ? `/${school}/sections/${sectionId}/attendance` : `/${school}/sections/${sectionId}/attendance?day=${d}`}
                      aria-current={current ? "date" : undefined}
                      className={`inline-flex items-center min-h-[44px] px-4 rounded-md border text-[15px] font-medium focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                        current
                          ? "bg-text text-bg border-text"
                          : "bg-bg text-text border-edge hover:border-muted"
                      }`}
                    >
                      {closedOn.get(d) ? COPY.closedDay(dayLabel(d, today), closedOn.get(d)!) : dayLabel(d, today)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <p className={`mt-3 text-muted text-[15px] ${PROSE}`}>
            {covering ? (coversALesson ? COVER_WORDS.coveringLesson(label) : COVER_WORDS.covering(label)) : COPY.window(dayLabel(oldest, today))}
          </p>
          {!covering && offersCover(day, today, rows.map((r) => r.status)) ? (
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <a
                href={coverHref(school, sectionId, day)}
                className="inline-flex min-h-[44px] items-center rounded-md border border-edge bg-bg px-4 py-2 text-[15px] font-medium text-text hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
              >
                {COVER_WORDS.ask}
              </a>
              <p className={`text-muted text-[15px] ${PROSE}`}>{COVER_WORDS.askHint}</p>
            </div>
          ) : null}
          {closedToday ? <p className={`mt-6 text-text text-[18px] ${PROSE}`}>{COPY.closed(closedToday)}</p> : null}

          <AttendanceRegister
            key={day}
            slug={school}
            sectionId={sectionId}
            sectionLabel={label}
            day={day}
            today={today}
            schoolOpen={!closedToday}
            myName={actor.fullName ?? ""}
            rows={rows}
            voiceSchoolId={speechIsOn() ? actor.schoolId : null}
          />

          {conversationNames ? (
            <section aria-labelledby="day-conversations-heading" className="mt-12">
              <h2 id="day-conversations-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
                {ON_RECORD_WORDS.day.heading}
              </h2>
              <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>
                {ON_RECORD_WORDS.day.intro(label, dayWithWeekday(day) ?? day)}
              </p>
              <ul className="mt-4 divide-y divide-border rounded-md border border-border bg-surface">
                {conversations.map((r) => (
                  <ConversationRow key={r.id} r={r} school={school} staffId={actor.staffId} today={today} names={conversationNames} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}
