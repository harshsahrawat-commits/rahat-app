/**
 * Reads "The office today" for the home page (lib/school/office-today.ts;
 * the office and Accounts plan, A1): for whoever is in the school's Office
 * department today while it is on, and null for everyone else. Everything is
 * read under the person's own sign-in, so the box counts only what their
 * Messages, Admissions and children's lists already show them:
 *   - the open messages, as Messages reads them (readRequests), of which the
 *     families' to the Office that nobody is handling yet are counted;
 *   - for whoever admits children by their own place in the school, the new
 *     applications, as "Waiting for you" counts them (./waiting.ts);
 *   - the places that begin in the next seven days, school-wide, of which a
 *     child's first place at the school is a child joining.
 * A failed read is said in the box, never shown as nothing waiting.
 */

import { addDays } from "@/lib/attendance/register";
import { can } from "@/lib/permissions/check";
import { readRequests } from "@/lib/requests/read";
import { sectionLabel } from "@/lib/school/labels";
import { familiesWaitingForOffice, JOINING_DAYS, joiningPlaces, type OfficeToday } from "@/lib/school/office-today";
import { ownCodes, type StaffActor } from "@/lib/school/staff-actor";
import { OFFICE_KEY } from "@/lib/school/departments";
import { readCount, readData } from "@/lib/supabase/read-guard";

export type OfficeTodayTile = OfficeToday | { failed: true };

/** The box for someone in the Office today, or null for anyone else. */
export async function readOfficeToday(actor: StaffActor, today: string): Promise<OfficeTodayTile | null> {
  const { supabase, schoolId } = actor;
  let officeId: string | null;
  try {
    // The person's place in the Office department today, while it is on and they work at the school.
    const rows =
      readData(
        await supabase
          .from("department_members")
          .select("department_id, departments!inner(built_in_key, is_on), staff(joined_on, left_on)")
          .eq("school_id", schoolId)
          .eq("staff_id", actor.staffId)
          .eq("departments.built_in_key", OFFICE_KEY)
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`),
      ) ?? [];
    const place = rows.find(
      (r) =>
        r.departments?.is_on === true &&
        (r.staff?.joined_on == null || r.staff.joined_on <= today) &&
        (r.staff?.left_on == null || r.staff.left_on >= today),
    );
    officeId = place?.department_id ?? null;
  } catch (error) {
    console.error("[office today] couldn't read the person's place in the office:", error);
    return null;
  }
  if (!officeId) return null;

  try {
    const admits = can({ codes: await ownCodes(actor) }, "pupils.admit");
    const [requests, applications, joining] = await Promise.all([
      readRequests(supabase, [schoolId], { staffId: actor.staffId, childIds: new Set() }),
      admits
        ? supabase
            .from("admission_applications")
            .select("id", { count: "exact", head: true })
            .eq("school_id", schoolId)
            .eq("status", "submitted")
            .is("entry_scheme_id", null)
            .then(readCount)
        : Promise.resolve(null),
      readJoining(actor, today),
    ]);
    return { familiesNotTaken: familiesWaitingForOffice(requests, officeId).length, officeDepartmentId: officeId, applications, joining };
  } catch (error) {
    // Said in the box, never shown as nothing waiting (the home page still opens).
    console.error("[office today] couldn't read what is waiting for the office:", error);
    return { failed: true };
  }
}

/** The children whose first place at the school begins in the next seven days, school-wide. */
async function readJoining({ supabase, schoolId }: StaffActor, today: string): Promise<OfficeToday["joining"]> {
  const places =
    readData(
      await supabase
        .from("enrollments")
        .select("student_id, admission_id, section_id, valid_from")
        .eq("school_id", schoolId)
        .gt("valid_from", today)
        .lte("valid_from", addDays(today, JOINING_DAYS))
        .is("valid_to", null),
    ) ?? [];
  if (places.length === 0) return [];
  const admissionPlaces =
    readData(
      await supabase
        .from("enrollments")
        .select("admission_id, section_id, valid_from, status")
        .eq("school_id", schoolId)
        .in("admission_id", [...new Set(places.map((p) => p.admission_id))]),
    ) ?? [];
  const joining = joiningPlaces(places, admissionPlaces, today);
  if (joining.length === 0) return [];
  const [students, sections] = await Promise.all([
    supabase
      .from("students")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .in("id", [...new Set(joining.map((p) => p.student_id))])
      .is("archived_at", null),
    supabase
      .from("sections")
      .select("id, name, class_levels(name, short_name)")
      .eq("school_id", schoolId)
      .in("id", [...new Set(joining.map((p) => p.section_id))]),
  ]);
  const names = new Map((readData(students) ?? []).map((s) => [s.id, s.full_name]));
  const labels = new Map(
    (readData(sections) ?? []).map((s) => [s.id, s.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : ""]),
  );
  return joining.flatMap((p) => {
    const name = names.get(p.student_id);
    // A record taken back as an error is archived: that child is not joining.
    return name ? [{ studentId: p.student_id, name, sectionLabel: labels.get(p.section_id) ?? "", firstDay: p.valid_from }] : [];
  });
}
