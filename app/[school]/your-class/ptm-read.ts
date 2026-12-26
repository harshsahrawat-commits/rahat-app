/**
 * What Your Class reads for the next parent-teacher meeting (audit F-286;
 * ./ptm.ts): the Section's own school year, whose calendar alone gives the
 * meeting, and the Section's places from today on, so the meeting lists the
 * children in the Section on its day. A failed read throws (readData; #75),
 * so the page never says nobody comes when it could not look.
 *
 * Server-only.
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { SchoolYear, SectionPlace } from "./ptm";

export type MeetingPlaces = { year: SchoolYear | null; places: SectionPlace[] };

export async function readMeetingPlaces(actor: Pick<StaffActor, "supabase" | "schoolId">, sectionId: string, today: string): Promise<MeetingPlaces> {
  const { supabase, schoolId } = actor;
  const [sectionRes, placesRes] = await Promise.all([
    supabase.from("sections").select("academic_sessions(starts_on, ends_on)").eq("school_id", schoolId).eq("id", sectionId).maybeSingle(),
    supabase
      .from("enrollments")
      .select("student_id, roll_no, valid_from, valid_to, students(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const session = readData(sectionRes)?.academic_sessions ?? null;
  const places = (readData(placesRes) ?? []).map((p) => ({
    studentId: p.student_id,
    name: p.students?.full_name ?? "",
    rollNo: p.roll_no,
    from: p.valid_from,
    to: p.valid_to,
  }));
  return { year: session ? { startsOn: session.starts_on, endsOn: session.ends_on } : null, places };
}
