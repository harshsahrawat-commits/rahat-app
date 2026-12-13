/**
 * The reads behind the principal's "Attendance today" tile on the home page
 * (lib/attendance/school-today.ts): every Section of today's session with
 * how many children are placed in it, marked and present today, whether the
 * school is open for its Class, and when its first lesson of the day ends.
 * For the principal as the database knows them (schools_i_principal(), as
 * the salaries and substitutions tiles ask it) and the admin (Harsh, 13
 * December 2026), and no one else; Sections, places, attendance and the
 * timetable are what each of them reads under their own sign-in.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import type { DatedCalendar } from "@/lib/calendar/days";
import { schoolAttendanceToday, type SchoolAttendanceToday, type SectionToday } from "@/lib/attendance/school-today";
import { closedSectionsOn, lessonsOn } from "@/lib/timetable/cover-day";
import { clockInIndia } from "@/lib/timetable/times";
import { allPages, inPieces, readSession, sessionFor, sessionsBetween } from "./cover/read";
import { isAdminRole } from "@/lib/roles";
import { seesTheSchoolAtAGlance } from "./cover/month-read";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

export type AttendanceTodayTile = SchoolAttendanceToday | { failed: true };

/** The whole school's attendance today, at `now`. Throws when a read fails. */
export async function readSchoolAttendanceToday(actor: Actor, today: string, now: Date, calendars: readonly DatedCalendar[]): Promise<SchoolAttendanceToday> {
  const { supabase, schoolId } = actor;
  const session = sessionFor(await sessionsBetween(supabase, schoolId, today, today), today);
  if (!session) return schoolAttendanceToday([], clockInIndia(now));
  const data = await readSession(supabase, schoolId, session, today, true);
  const sectionIds = [...data.classOf.keys()];
  const [places, marks] = await Promise.all([
    Promise.all(
      inPieces(sectionIds).map((ids) =>
        allPages((a, b) =>
          supabase
            .from("enrollments")
            .select("id, section_id, student_id")
            .eq("school_id", schoolId)
            .in("section_id", ids)
            .lte("valid_from", today)
            .or(`valid_to.is.null,valid_to.gte.${today}`)
            .order("id")
            .range(a, b),
        ),
      ),
    ).then((pieces) => pieces.flat()),
    Promise.all(
      inPieces(sectionIds).map((ids) =>
        allPages((a, b) =>
          supabase.from("attendance").select("id, section_id, student_id, status").eq("school_id", schoolId).eq("day", today).in("section_id", ids).order("id").range(a, b),
        ),
      ),
    ).then((pieces) => pieces.flat()),
  ]);

  const tally = (rows: readonly { section_id: string }[]) => {
    const n = new Map<string, number>();
    for (const r of rows) n.set(r.section_id, (n.get(r.section_id) ?? 0) + 1);
    return n;
  };
  // Only the marks of children placed in the Section today count: a child
  // marked in 8-A this morning and moved to 8-B from today is no longer 8-A's.
  // A child placed twice in one Section today (a place ended and begun again
  // the same day, #1076) is one child, and their one mark completes them.
  const placed = new Set(places.map((p) => `${p.section_id}:${p.student_id}`));
  const theirs = marks.filter((m) => placed.has(`${m.section_id}:${m.student_id}`));
  const children = tally([...placed].map((key) => ({ section_id: key.slice(0, key.indexOf(":")) })));
  const marked = tally(theirs);
  const present = tally(theirs.filter((m) => m.status === "present"));

  // Each Section's first lesson today: the earliest bell time among the
  // lessons its whole-Section groups have that day, so an optional early
  // period for a few of its children does not make the register due.
  const whole = new Set(data.groups.filter((g) => g.kind === "whole_section").map((g) => g.id));
  const closed = closedSectionsOn(calendars, today, data.classOf);
  const groups = new Map(data.groups.map((g) => [g.id, g] as const));
  const periods = new Map(data.periods.map((p) => [p.id, p] as const));
  const first = new Map<string, { startsAt: string; endsAt: string }>();
  for (const lesson of lessonsOn(today, data.lessons, groups, closed)) {
    const period = periods.get(lesson.periodId);
    if (!period) continue;
    if (!whole.has(lesson.groupId)) continue;
    for (const sectionId of groups.get(lesson.groupId)?.sectionIds ?? []) {
      const known = first.get(sectionId);
      if (!known || period.startsAt < known.startsAt) first.set(sectionId, period);
    }
  }

  const sections: SectionToday[] = sectionIds.map((id) => ({
    sectionId: id,
    label: data.labels.sections[id] ?? "",
    children: children.get(id) ?? 0,
    marked: marked.get(id) ?? 0,
    present: present.get(id) ?? 0,
    open: !closed.has(id),
    firstLessonEnds: first.get(id)?.endsAt ?? null,
  }));
  return schoolAttendanceToday(sections, clockInIndia(now));
}

/**
 * The tile for the principal and the admin, or null for anyone else. A failed read is said
 * on the tile, never shown as a count, and the home page still opens.
 */
export async function readAttendanceTodayTile(
  actor: Actor,
  today: string,
  now: Date,
  calendars: () => Promise<readonly DatedCalendar[]>,
): Promise<AttendanceTodayTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!(await seesTheSchoolAtAGlance(actor))) return null;
    return await readSchoolAttendanceToday(actor, today, now, await calendars());
  } catch (error) {
    console.error("[attendance tile] couldn't count today's attendance:", error);
    return { failed: true };
  }
}
