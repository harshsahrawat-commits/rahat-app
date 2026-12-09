/**
 * What a Section's month attendance register is made of, read through the
 * person's own sign-in so the database decides what comes back (Harsh,
 * 5 December 2026, audit F-169; month-register.ts says how the table is
 * drawn): the Section and its Class, its school year, the children placed
 * in it at any time in the month with the days of each stretch, the marks
 * the register holds for the month, the school's calendar for the Class's
 * school days, the Class teachers of the month and the school's name.
 *
 * The marks are the Section's own register: a child who moved from another
 * Section keeps their earlier days in that Section's register, not this one.
 * Reads that can pass the API's thousand rows (a month of marks) go page by
 * page (forChildren). A failed read throws (readData; #75), so a route
 * answers "couldn't make it", never an empty register. Server-only.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { schoolDayIn } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import { forChildren } from "@/lib/documents/section-cards";
import { sectionLabel } from "@/lib/school/labels";
import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";
import { monthInSession, monthRegister, monthsOffered, monthWords, type MonthOfRegister, type RegisterChild } from "./month-register";
import type { PrintedRegister } from "./month-register-files";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type ReadRegister =
  | { ok: true; printed: PrintedRegister }
  /** "gone": the Section is not this school's. "month": the month is outside the Section's school year, or has not begun. */
  | { ok: false; why: "gone" | "month" };

export async function readMonthRegister(
  supabase: ServerSupabase,
  schoolId: string,
  sectionId: string,
  asked: MonthOfRegister,
  today: string = todayInIndia(),
): Promise<ReadRegister> {
  const section = readData(
    await supabase.from("sections").select("id, name, session_id, class_levels(id, name, short_name)").eq("school_id", schoolId).eq("id", sectionId).maybeSingle(),
  );
  const level = section?.class_levels as { id: string; name: string; short_name: string } | null | undefined;
  if (!section || !level) return { ok: false, why: "gone" };

  const session = readData(await supabase.from("academic_sessions").select("starts_on, ends_on").eq("school_id", schoolId).eq("id", section.session_id).maybeSingle());
  const month = session ? monthInSession(asked, { startsOn: session.starts_on, endsOn: session.ends_on }) : null;
  if (!month || month.from > today) return { ok: false, why: "month" };

  const [school, places, marks, teachers, calendars] = await Promise.all([
    supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
    forChildren([sectionId], (piece, from, to) =>
      supabase
        .from("enrollments")
        .select("id, student_id, roll_no, valid_from, valid_to, students(full_name)")
        .eq("school_id", schoolId)
        .in("section_id", piece)
        .lte("valid_from", month.to)
        .or(`valid_to.is.null,valid_to.gte.${month.from}`)
        .order("id")
        .range(from, to),
    ),
    forChildren([sectionId], (piece, from, to) =>
      supabase
        .from("attendance")
        .select("id, student_id, day, status")
        .eq("school_id", schoolId)
        .in("section_id", piece)
        .gte("day", month.from)
        .lte("day", month.to)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("responsibility_assignments")
      .select("valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .eq("code", "class_teacher")
      .lte("valid_from", month.to)
      .or(`valid_to.is.null,valid_to.gte.${month.from}`)
      .order("valid_from", { ascending: true }),
    readSchoolCalendars(supabase, schoolId),
  ]);

  // A child once, with a stretch for each place read for them; the newest place's roll number stands.
  const children = new Map<string, RegisterChild & { rollFrom: string }>();
  for (const p of places) {
    const held = children.get(p.student_id);
    const stretch = { from: p.valid_from, to: p.valid_to };
    if (!held) {
      children.set(p.student_id, {
        studentId: p.student_id,
        name: (p.students as { full_name: string } | null)?.full_name ?? "",
        rollNo: p.roll_no,
        stretches: [stretch],
        rollFrom: p.valid_from,
      });
    } else {
      held.stretches = [...held.stretches, stretch];
      if (p.valid_from > held.rollFrom) {
        held.rollNo = p.roll_no;
        held.rollFrom = p.valid_from;
      }
    }
  }

  const classTeachers = (readData(teachers) ?? [])
    .map((t) => (t.staff as { full_name: string | null } | null)?.full_name)
    .filter((name, i, all): name is string => Boolean(name) && all.indexOf(name) === i);

  return {
    ok: true,
    printed: {
      school: readData(school)?.name ?? "",
      label: sectionLabel({ name: level.name, shortName: level.short_name }, section.name),
      classTeachers,
      register: monthRegister({
        month,
        today,
        isSchoolDay: (day) => schoolDayIn(calendars, day, level.id).open,
        children: [...children.values()],
        marks: marks.map((m) => ({ studentId: m.student_id, day: m.day, status: m.status })),
      }),
    },
  };
}

/**
 * The months a page's form offers for one Section: those of the Section's own
 * school year that have begun, newest first, each in words ("November 2026").
 * None when the Section is not the school's or has no school year. A failed
 * read throws, so a page never shows the form as if there were nothing to offer.
 */
export async function readMonthsOffered(
  supabase: ServerSupabase,
  schoolId: string,
  sectionId: string,
  today: string = todayInIndia(),
): Promise<{ key: string; label: string }[]> {
  const section = readData(await supabase.from("sections").select("session_id").eq("school_id", schoolId).eq("id", sectionId).maybeSingle());
  if (!section) return [];
  const session = readData(await supabase.from("academic_sessions").select("starts_on, ends_on").eq("school_id", schoolId).eq("id", section.session_id).maybeSingle());
  if (!session) return [];
  return monthsOffered({ startsOn: session.starts_on, endsOn: session.ends_on }, today).map((m) => ({ key: m.key, label: monthWords(m.key) }));
}
