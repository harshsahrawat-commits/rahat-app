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
 * the day. The school's other staff (by default the principal, the office,
 * the counsellor and the admin, who do not mark attendance) are told the page
 * is for the staff who take the class's attendance and who they are signed in
 * as (#228); an address that names no Section of the school says the page
 * doesn't exist.
 *
 * When: today and the six days before it, inside the Section's session.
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
import { codesForSection, staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import {
  changeableDays,
  compareRoll,
  dayLabel,
  isAttendanceStatus,
  todayInIndia,
} from "@/lib/attendance/register";
import AttendanceRegister, { type RegisterRow } from "./AttendanceRegister";
import { ATTENDANCE_COPY as COPY } from "./copy";

/** Whether the person takes this Section's register (cached per request). */
const takesHere = cache(async (actor: StaffActor, sectionId: string) =>
  (await codesForSection(actor, sectionId)).includes("attendance.mark"),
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
      .select("id, name, class_levels(name, short_name), academic_sessions(name, starts_on, ends_on)")
      .eq("id", sectionId)
      .eq("school_id", actor.schoolId)
      .maybeSingle(),
  );
  if (!section?.class_levels || !section.academic_sessions) return null;
  if (!(await takesHere(actor, sectionId))) return null;
  const label = sectionLabel(
    { name: section.class_levels.name, shortName: section.class_levels.short_name },
    section.name,
  );
  return { actor, label, session: section.academic_sessions };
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
  if (await takesHere(actor, sectionId)) return null;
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
  const { actor, label, session } = found;
  const { supabase, schoolId } = actor;

  const today = todayInIndia();
  const days = changeableDays(today, { startsOn: session.starts_on, endsOn: session.ends_on });
  const day = typeof asked === "string" && days.includes(asked) ? asked : (days[0] ?? null);
  const activeToday = `valid_to.is.null,valid_to.gte.${today}`;

  const [classTeachers, places, marks] = await Promise.all([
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
  ]);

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
      };
    })
    .sort(compareRoll);

  const oldest = days[days.length - 1];

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link
        href={`/${school}`}
        className="inline-flex items-center min-h-[44px] text-muted text-[15px] hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        <span aria-hidden="true">←&nbsp;</span>
        {COPY.back}
      </Link>

      <h1 className="mt-2 font-heading font-semibold text-text text-[30px] md:text-[38px] leading-[1.15] tracking-tight">
        {COPY.title(label)}
      </h1>
      <p className="mt-2 text-muted text-[16px]">
        {teacherNames.length > 0 ? COPY.classTeacher(teacherNames.join(", ")) : COPY.noClassTeacher}
        <span aria-hidden="true"> · </span>
        {session.name}
      </p>

      {day === null || oldest === undefined ? (
        <p className={`mt-8 text-text text-[17px] ${PROSE}`}>{COPY.noDays}</p>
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
                          : "bg-bg text-text border-muted/60 hover:border-muted"
                      }`}
                    >
                      {dayLabel(d, today)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <p className={`mt-3 text-muted text-[14px] ${PROSE}`}>{COPY.window(dayLabel(oldest, today))}</p>

          <AttendanceRegister
            key={day}
            slug={school}
            sectionId={sectionId}
            sectionLabel={label}
            day={day}
            myName={actor.fullName ?? ""}
            rows={rows}
          />
        </>
      )}
    </section>
  );
}
