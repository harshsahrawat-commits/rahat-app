/**
 * The children moving out of a Class teacher's Section to another Section of
 * the Class (docs/build-plan.md, 4.1; the office release's A4 scene: "Mr Singh
 * of 6-B, Mrs Rao of 6-A and Rohan's mother are told"), shown in "For your
 * information" on her home page (lib/waiting/moved-out-item.ts). The new
 * Class teacher hears from "New in your classes" and the note the day before
 * (./new-in-my-classes.ts, ./coming-to-my-class.ts), and the family from
 * their own list (lib/waiting/child-changes.ts); this is the old Class
 * teacher's side, from the moment the move is recorded.
 *
 * WHO. A child whose place in a Section the person is Class teacher of today
 * ended, or ends, as a Section change, with their next place beginning the
 * next day in a Section she is not Class teacher of. A child who leaves the
 * school or is promoted is neither: those places end as withdrawn or
 * promoted.
 *
 * WHEN. From the moment the move was recorded until 30 days after its first
 * day, as every item stays (lib/waiting/information.ts), unless she clears it.
 *
 * Nothing new is stored, and every read is the person's own: every member of
 * staff reads places, Sections, responsibilities and children's names. A
 * failed read throws (readData), so the home page says "couldn't load".
 */

import { addDays } from "@/lib/calendar/days";
import { sectionLabel } from "@/lib/school/labels";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { inSlices, newSince, readMyClasses } from "./new-in-my-classes";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type MovedOutChild = {
  studentId: string;
  name: string;
  /** The Section the child leaves, one the person is Class teacher of. */
  fromLabel: string;
  /** The Section the child moves to. */
  toLabel: string;
  /** The first day in the new Section. */
  firstDay: string;
  /** When the move was recorded, an ISO time: for the order and the "New" tag. */
  arrivedAt: string;
};

type EndedPlace = { student_id: string; admission_id: string; section_id: string; valid_to: string };
type NextPlace = { admission_id: string; section_id: string; valid_from: string; created_at: string };
export type MovedOutPlace = { studentId: string; fromSection: string; toSection: string; firstDay: string; recordedAt: string };

/**
 * Which ended places are moves out of the person's classes: the next place
 * of the same admission begins the day after, in a Section she is not Class
 * teacher of. One answer per child and day.
 */
export function movedOutPlaces(ended: readonly EndedPlace[], next: readonly NextPlace[], classSections: ReadonlySet<string>): MovedOutPlace[] {
  const out = new Map<string, MovedOutPlace>();
  for (const e of ended) {
    const firstDay = addDays(e.valid_to, 1);
    const after = next.find((n) => n.admission_id === e.admission_id && n.valid_from === firstDay);
    if (!after || classSections.has(after.section_id)) continue;
    out.set(`${e.student_id}:${firstDay}`, { studentId: e.student_id, fromSection: e.section_id, toSection: after.section_id, firstDay, recordedAt: after.created_at });
  }
  return [...out.values()];
}

export async function readMovedOutOfMyClass(
  supabase: ServerSupabase,
  { schoolId, staffId, today }: { schoolId: string; staffId: string; today: string },
): Promise<MovedOutChild[]> {
  const { classSections } = await readMyClasses(supabase, { schoolId, staffId, today });
  if (classSections.size === 0) return [];

  // Places in her Sections that ended as a Section change whose next place began within the 30 days, or begins later.
  const ended: EndedPlace[] =
    readData(
      await supabase
        .from("enrollments")
        .select("student_id, admission_id, section_id, valid_to")
        .eq("school_id", schoolId)
        .in("section_id", [...classSections])
        .eq("status", "section_changed")
        .gte("valid_to", addDays(newSince(today), -1)),
    )?.flatMap((p) => (p.valid_to === null ? [] : [{ ...p, valid_to: p.valid_to }])) ?? [];
  if (ended.length === 0) return [];

  const next = await inSlices([...new Set(ended.map((p) => p.admission_id))], async (slice) =>
    readData(
      await supabase
        .from("enrollments")
        .select("admission_id, section_id, valid_from, created_at")
        .eq("school_id", schoolId)
        .in("admission_id", slice)
        .gt("valid_from", addDays(newSince(today), -1)),
    ) ?? [],
  );
  const moves = movedOutPlaces(ended, next, classSections);
  if (moves.length === 0) return [];

  const [students, sections] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .in("id", [...new Set(moves.map((m) => m.studentId))])
      .is("archived_at", null),
    supabase
      .from("sections")
      .select("id, name, class_levels(name, short_name)")
      .eq("school_id", schoolId)
      .in("id", [...new Set(moves.flatMap((m) => [m.fromSection, m.toSection]))]),
  ]);
  const names = new Map((readData(students) ?? []).map((s) => [s.id, s.full_name]));
  const labels = new Map(
    (readData(sections) ?? []).map((s) => [
      s.id,
      s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : "",
    ]),
  );
  return moves
    .filter((m) => names.has(m.studentId))
    .map((m) => ({
      studentId: m.studentId,
      name: names.get(m.studentId)!,
      fromLabel: labels.get(m.fromSection) ?? "",
      toLabel: labels.get(m.toSection) ?? "",
      firstDay: m.firstDay,
      arrivedAt: new Date(Date.parse(m.recordedAt)).toISOString(),
    }));
}
