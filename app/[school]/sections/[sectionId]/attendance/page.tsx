/**
 * The attendance register of one Section (step 5b, its first page;
 * docs/school-architecture.md, part 9). A teacher calls each child's name in
 * the morning and taps Present, Absent, Approved leave or Medical leave; each
 * tap is saved at once. A note can go beside a mark.
 *
 * Who (audit F-046, F-261, F-266; the database decides, lib/attendance/
 * takers.ts): the Section's Class teacher, who reaches it from "Your class"
 * on the home page, and the admin (#1051), on every day it can still change;
 * and, today only, a teacher named for the day, a teacher who took on a cover
 * request the Class teacher or the admin sent (#718), and, while nobody else
 * has marked a child there today, the first teacher to teach the Section
 * today, from the start of her lesson (a substitute in it too). The page
 * offers those today's day alone and says why it is open to them. Rahat
 * shows who took the day. Anyone else on the school's staff (a principal
 * included, unless one of these ways opens it) is told the page is for the
 * staff who take the class's attendance and who they are signed in as
 * (#228); an address that names no Section of the school says the page
 * doesn't exist.
 *
 * When: today and the six days before it, inside the Section's session. A
 * day the school is closed for the Section's Class by its calendar (a holiday
 * or break, a Saturday off, a Sunday) says so on its button and above the
 * register, which stays open in case the class came in (the school calendar
 * flow, step 4).
 *
 * "Name a teacher for a day" (audit F-046): below the register, for the
 * Section's Class teacher and for the admin, who name a colleague to take it
 * on one day, today or one of the next fourteen; the names still to come are
 * listed with "Remove" (NameATeacher.tsx, lib/attendance/naming.ts;
 * the database decides who and which days).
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
 * A child collected early (docs/early-collection.md): "Left early at 11:42
 * am" under the child's name, once the office recorded it at reception
 * (section_children_collected_early(), which says when and never who took
 * him). The mark stays as the person saved it.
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
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { speakAttendanceEnabled } from "@/lib/feature-flags";
import {
  changeableDays,
  compareRoll,
  dayLabel,
  isAttendanceStatus,
  todayInIndia,
} from "@/lib/attendance/register";
import { dayWithWeekday } from "@/lib/school/dates";
import { COVER_WORDS, coverHref, offersCover } from "@/lib/requests/cover";
import { NAMED_ROLES, colleaguesToName, namesToList, namingDays, offeredDays, type ClassTeacherSpan, type Naming } from "@/lib/attendance/naming";
import { openTodayWhy, registersIKeep, registersOpenToday } from "@/lib/attendance/takers";
import { ON_RECORD_WORDS, showsDayConversations } from "@/lib/requests/on-record";
import { readRequestPeople, readRequestsAbout, staffMe } from "@/lib/requests/read";
import { schoolCalendars } from "../../../calendar-reads";
import ConversationRow from "../../../messages/ConversationRow";
import { readNames } from "../../../messages/names";
import RegisterDownload from "../../../classes/RegisterDownload";
import AttendanceRegister, { type RegisterRow } from "./AttendanceRegister";
import NameATeacher from "./NameATeacher";
import { ATTENDANCE_COPY as COPY } from "./copy";

/** The Sections whose register the person takes on every day it can change (cached per request). */
const keeps = cache(async (actor: StaffActor) => registersIKeep(actor.supabase));

/** Whether the person takes this Section's register on every day it can change: its Class teacher, or the admin. */
const takesHere = async (actor: StaffActor, sectionId: string) => (await keeps(actor)).has(sectionId);

/** The registers open to the person today only, and why (cached per request). */
const openToday = cache(async (actor: StaffActor) => registersOpenToday(actor.supabase));

/** Why this Section's register is open to the person today only, or null. */
const coversHere = async (actor: StaffActor, sectionId: string) => openTodayWhy(await openToday(actor), sectionId, todayInIndia());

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
  // Someone who takes it, or else someone it is open to today alone, and why.
  const covering = (await takesHere(actor, sectionId)) ? null : await coversHere(actor, sectionId);
  if (covering === null && !(await takesHere(actor, sectionId))) return null;
  const label = sectionLabel(
    { name: section.class_levels.name, shortName: section.class_levels.short_name },
    section.name,
  );
  return { actor, label, session: section.academic_sessions, classLevelId: section.class_level_id, covering };
});

/**
 * What "Name a teacher for a day" needs: the teachers who can be named, the
 * names still to come for this Section, the days a name may be given for
 * (lib/attendance/naming.ts; a Class teacher's last day offered is the end of
 * their own time as one) and what decides who may take a name away: the
 * person's own spans as this Section's Class teacher and whether they are
 * the admin. Whether a name is accepted is the database's to say.
 */
async function readNaming(actor: StaffActor, sectionId: string, today: string, session: { starts_on: string; ends_on: string }) {
  const { supabase, schoolId } = actor;
  const [rows, people, admins, teachers, mine] = await Promise.all([
    supabase
      .from("register_named_teachers")
      .select("day, staff_id, named_by")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .gte("day", today)
      .order("day", { ascending: true }),
    readRequestPeople(supabase, schoolId, "staff", null),
    supabase.from("staff").select("id").eq("school_id", schoolId).eq("role", "admin"),
    supabase.from("staff").select("id").eq("school_id", schoolId).in("role", [...NAMED_ROLES]),
    supabase
      .from("responsibility_assignments")
      .select("valid_from, valid_to")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .eq("code", "class_teacher")
      .eq("staff_id", actor.staffId)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const kept = readData(rows) ?? [];
  const adminIds = new Set((readData(admins) ?? []).map((a) => a.id));
  const ids = [...new Set(kept.flatMap((n) => [n.staff_id, n.named_by]))];
  const namedPeople = ids.length > 0
    ? (readData(await supabase.from("staff").select("id, full_name, role, joined_on, left_on").eq("school_id", schoolId).in("id", ids)) ?? [])
    : [];
  // Only names that still count are "named so far" (#1262).
  const namings: Naming[] = namesToList(kept, namedPeople, { adminStaffIds: adminIds, today });
  const colleagues = colleaguesToName(
    people.flatMap((p) => (p.kind === "staff" && p.staffId ? [{ staffId: p.staffId, name: p.name }] : [])),
    { meStaffId: actor.staffId, teacherStaffIds: new Set((readData(teachers) ?? []).map((t) => t.id)) },
  );
  const classTeacherSpans: ClassTeacherSpan[] = (readData(mine) ?? []).map((r) => ({ from: r.valid_from, to: r.valid_to }));
  const iAmAdmin = adminIds.has(actor.staffId);
  // The Class teacher is offered days only up to the end of their own time as one (#1252).
  const { first, last } = offeredDays(namingDays(today, { startsOn: session.starts_on, endsOn: session.ends_on }), { classTeacherSpans, iAmAdmin });
  return { namings, colleagues, firstDay: first, lastDay: last, classTeacherSpans, iAmAdmin };
}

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

  const [calendars, classTeachers, places, marks, away, collected] = await Promise.all([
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
    // The children the school was told are on leave that day: who, never why.
    day ? supabase.rpc("section_children_on_leave", { p_section: sectionId, p_day: day }) : null,
    // The children the office recorded collected early that day, at reception: when, never who took them.
    day ? supabase.rpc("section_children_collected_early", { p_section: sectionId, p_day: day }) : null,
  ]);
  const onLeave = new Set((away ? (readData(away) ?? []) : []).map((r) => r.student_id));
  const leftEarly = new Map((collected ? (readData(collected) ?? []) : []).map((r) => [r.student_id, r.collected_at] as const));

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
        leftEarlyAt: leftEarly.get(p.student_id) ?? null,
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
        await staffMe(supabase, actor.staffId),
        { sectionId, on: day, studentIds: rows.map((r) => r.studentId) },
      )
    : [];
  const conversationNames = showsDayConversations(conversations.length) ? await readNames(actor, conversations) : null;

  // "Name a teacher for a day": for whoever takes this register on any day (its
  // Class teacher, the admin), never for someone it is open to today only.
  const naming = (await takesHere(actor, sectionId)) ? await readNaming(actor, sectionId, today, session) : null;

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
            {covering ? COVER_WORDS.openToday[covering](label) : COPY.window(dayLabel(oldest, today))}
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
            voiceSchoolId={speakAttendanceEnabled() ? actor.schoolId : null}
          />

          {naming ? (
            <NameATeacher
              slug={school}
              sectionId={sectionId}
              label={label}
              today={today}
              firstDay={naming.firstDay}
              lastDay={naming.lastDay}
              colleagues={naming.colleagues}
              namings={naming.namings}
              classTeacherSpans={naming.classTeacherSpans}
              iAmAdmin={naming.iAmAdmin}
            />
          ) : null}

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

      {/* The month's register for download is for whoever keeps or reads it, never for someone covering one day. */}
      {!covering ? <RegisterDownload actor={actor} sectionId={sectionId} /> : null}
    </section>
  );
}
