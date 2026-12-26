/**
 * The children who start in a Class teacher's Section soon (capability 3,
 * R12; the owner's answer 18 of 9 November 2026, docs/communication.md):
 * the day before a new child's first day, Rahat puts a short note in the
 * Class teacher's "For your information" (lib/waiting/coming-child-item.ts),
 * so they can get a desk and a welcome ready. It needs no request and no
 * model: everything in it is already in the records the teacher reads.
 *
 * WHO. A child whose place in a Section the person is Class teacher of today
 * begins later: their first place at the school (joined), or a move from
 * another Section (the place before ended as a Section change). A move
 * planned from a record has no place until its day, so it gets no note here:
 * both Class teachers hear of it that day. A child
 * promoted at the start of a session is neither, as for "New in your
 * classes" (./new-in-my-classes.ts).
 *
 * WHEN. From the school day before the first day, by the school's calendar
 * for the Section's Class, until the first day, when the child's own "joined"
 * item takes over. Places are read up to the next school day of each Class,
 * by its calendar, so a first day after a long break (a summer vacation of
 * six weeks) is found on the last school day before the break.
 *
 * WHAT. Only what any member of staff reads before the first day: the
 * child's name and admission number, the Section and the first day
 * (`students` without its private columns, `enrollments`). The child's
 * record, with their parents, opens to the teacher on the first day (the
 * access rule reaches a child from their place's first day,
 * children_in_scope), so the note says so rather than guess.
 *
 * A failed read throws (readData), so the home page says "couldn't load"
 * rather than leave a new child out.
 */

import { addDays } from "@/lib/attendance/register";
import { nextSchoolDay, schoolDaysBefore, type DatedCalendar } from "@/lib/calendar/days";
import { sectionLabel } from "@/lib/school/labels";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { arrivalOf, inSlices, readMyClasses } from "./new-in-my-classes";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type ComingChild = {
  studentId: string;
  name: string;
  admissionNo: string | null;
  sectionId: string;
  sectionLabel: string;
  /** Joins the school, or moves here from another Section. */
  kind: "joins" | "moves";
  /** The first day in the Section. */
  firstDay: string;
  /** Joins after the first day of the session. */
  midSession: boolean;
  /** The Section a moving child comes from. */
  movedFrom: string | null;
  /** When the note reached the person, an ISO time: the start of the school day before, or when the place was recorded, if later. */
  arrivedAt: string;
};

type Place = { student_id: string; admission_id: string; section_id: string; valid_from: string; created_at: string };
type AdmissionPlace = { admission_id: string; section_id: string; session_id: string; valid_from: string; status: string };
export type ComingPlace = Place & { noteFrom: string } & ({ kind: "joins"; sessionId: string } | { kind: "moves"; fromSection: string });

/** The school day before a first day, by the calendar for the Section's Class: the day the note starts. */
export function noteStartsOn(calendars: readonly DatedCalendar[], firstDay: string, classLevelId: string | null): string {
  return schoolDaysBefore(calendars, firstDay, 1, classLevelId);
}

/**
 * The last first day a note can be due for today: the next school day after
 * today, for whichever of these Classes reaches furthest. A child starting
 * on or before it has no school day left between today and their first day;
 * one starting later still has one, and is noted then.
 */
export function comingHorizon(calendars: readonly DatedCalendar[], today: string, classLevelIds: readonly (string | null)[]): string {
  const tomorrow = addDays(today, 1);
  let far = tomorrow;
  for (const level of classLevelIds) {
    const next = nextSchoolDay(calendars, tomorrow, level);
    if (next > far) far = next;
  }
  return far;
}

/**
 * Which of the places ahead are of children new to the Section and due a
 * note today: the first place of their admission, or a move from another
 * Section, from the school day before the first day.
 */
export function comingPlaces(
  places: readonly Place[],
  admissionPlaces: readonly AdmissionPlace[],
  levelOf: ReadonlyMap<string, string | null>,
  calendars: readonly DatedCalendar[],
  today: string,
): ComingPlace[] {
  const byAdmission = new Map<string, AdmissionPlace[]>();
  for (const p of admissionPlaces) byAdmission.set(p.admission_id, [...(byAdmission.get(p.admission_id) ?? []), p]);
  const out: ComingPlace[] = [];
  for (const place of places) {
    if (place.valid_from <= today) continue;
    const noteFrom = noteStartsOn(calendars, place.valid_from, levelOf.get(place.section_id) ?? null);
    if (noteFrom > today) continue;
    const all = [...(byAdmission.get(place.admission_id) ?? [])].sort((a, b) => a.valid_from.localeCompare(b.valid_from));
    const first = all[0];
    if (!first) continue;
    const before = all.filter((p) => p.valid_from < place.valid_from).at(-1);
    if (first.valid_from === place.valid_from && first.section_id === place.section_id) out.push({ ...place, noteFrom, kind: "joins", sessionId: first.session_id });
    else if (before?.status === "section_changed") out.push({ ...place, noteFrom, kind: "moves", fromSection: before.section_id });
  }
  return out;
}

export async function readComingToMyClass(
  supabase: ServerSupabase,
  { schoolId, staffId, today, calendars }: { schoolId: string; staffId: string; today: string; calendars: readonly DatedCalendar[] },
): Promise<ComingChild[]> {
  const { classSections } = await readMyClasses(supabase, { schoolId, staffId, today });
  if (classSections.size === 0) return [];

  // The Sections' Classes first: each Class's calendar says how far ahead a note can be due.
  const sectionRows =
    readData(
      await supabase.from("sections").select("id, name, class_level_id, class_levels(name, short_name)").eq("school_id", schoolId).in("id", [...classSections]),
    ) ?? [];

  // The places ahead in the person's Sections, still open on their first day.
  const places: Place[] =
    readData(
      await supabase
        .from("enrollments")
        .select("student_id, admission_id, section_id, valid_from, created_at")
        .eq("school_id", schoolId)
        .in("section_id", [...classSections])
        .gt("valid_from", today)
        .lte("valid_from", comingHorizon(calendars, today, sectionRows.map((s) => s.class_level_id)))
        .is("valid_to", null),
    ) ?? [];
  if (places.length === 0) return [];

  const admissionIds = [...new Set(places.map((p) => p.admission_id))];
  const admissionPlaces = await inSlices(admissionIds, async (slice) =>
    readData(
      await supabase
        .from("enrollments")
        .select("admission_id, section_id, session_id, valid_from, status")
        .eq("school_id", schoolId)
        .in("admission_id", slice),
    ) ?? [],
  );
  const coming = comingPlaces(places, admissionPlaces, new Map(sectionRows.map((s) => [s.id, s.class_level_id])), calendars, today);
  if (coming.length === 0) return [];

  const fromIds = coming.flatMap((p) => (p.kind === "moves" ? [p.fromSection] : []));
  const [students, fromSections, sessions] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name, admission_no")
      .eq("school_id", schoolId)
      .in("id", coming.map((p) => p.student_id))
      .is("archived_at", null),
    fromIds.length > 0 ? supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", [...new Set(fromIds)]) : Promise.resolve({ data: [], error: null }),
    supabase
      .from("academic_sessions")
      .select("id, starts_on")
      .eq("school_id", schoolId)
      .in("id", [...new Set(coming.flatMap((p) => (p.kind === "joins" ? [p.sessionId] : [])))]),
  ]);
  const children = new Map((readData(students) ?? []).map((s) => [s.id, s]));
  const label = (s: { name: string | null; class_levels: { name: string; short_name: string } | null }) =>
    s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : "";
  const labels = new Map([...sectionRows, ...(readData(fromSections) ?? [])].map((s) => [s.id, label(s)]));
  const starts = new Map((readData(sessions) ?? []).map((s) => [s.id, s.starts_on]));

  return coming.flatMap((p): ComingChild[] => {
    const child = children.get(p.student_id);
    if (!child) return [];
    const startsOn = p.kind === "joins" ? starts.get(p.sessionId) : undefined;
    return [
      {
        studentId: p.student_id,
        name: child.full_name,
        admissionNo: child.admission_no,
        sectionId: p.section_id,
        sectionLabel: labels.get(p.section_id) ?? "",
        kind: p.kind,
        firstDay: p.valid_from,
        midSession: startsOn !== undefined && p.valid_from > startsOn,
        movedFrom: p.kind === "moves" ? (labels.get(p.fromSection) ?? "") : null,
        arrivedAt: arrivalOf(p.noteFrom, p.created_at),
      },
    ];
  });
}
