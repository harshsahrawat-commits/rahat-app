"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { COULDNT_REACH, actorForAction, currentSchool } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { divisionForGrade } from "@/lib/division";
import { validateAcademicYear } from "@/lib/dates";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";


// createClass only ever RETURNS on failure. The success path ends in
// redirect(), which throws NEXT_REDIRECT and unwinds the call — it never
// returns the new id. So this type has no success member: callers observe only
// the failure case (otherwise the redirect takes over). The .select("id") in
// the insert still runs — its id feeds the redirect URL, not a return value.
export type CreateClassResult = { ok: false; error: string };

export async function createClass(formData: FormData): Promise<CreateClassResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const name = String(formData.get("name") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const section = String(formData.get("section") ?? "").trim();
  const gradeRaw = String(formData.get("grade") ?? "").trim();
  const academicYear = String(formData.get("academic_year") ?? "").trim();

  if (!name) return { ok: false, error: "A class name is required." };
  if (!subject) return { ok: false, error: "A subject is required." };

  // Length caps on every free-text field. Schema is plain text, so this is
  // the primary defense.
  if (tooLong(name, FIELD_LIMITS.className)) {
    return { ok: false, error: "That class name is too long." };
  }
  if (tooLong(subject, FIELD_LIMITS.classSubject)) {
    return { ok: false, error: "That subject is too long." };
  }
  if (tooLong(section, FIELD_LIMITS.classSection)) {
    return { ok: false, error: "That section is too long." };
  }

  const yearError = validateAcademicYear(academicYear);
  if (yearError) return { ok: false, error: yearError };

  const grade = gradeRaw ? Number(gradeRaw) : null;
  // Number.isInteger(NaN) is false, so this also rejects non-numeric input.
  // The column is smallint, so a decimal like 4.5 would be silently rounded
  // by Postgres — reject it here instead of storing something the teacher
  // didn't type.
  if (grade !== null && (!Number.isInteger(grade) || grade < 1 || grade > 12)) {
    return {
      ok: false,
      error: "Grade should be a whole number between 1 and 12.",
    };
  }

  // currentSchool() throws when it can't read the school (issue #33); an
  // action answers in words instead.
  let school: Awaited<ReturnType<typeof currentSchool>>;
  try {
    school = await currentSchool();
  } catch (e) {
    console.error("[classes] could not read the school:", e);
    return { ok: false, error: COULDNT_REACH };
  }
  if (!school) return { ok: false, error: "Sign in again." };

  const { data, error } = await supabase
    .from("classes")
    .insert({
      school_id: school.id,
      name,
      subject,
      section: section || null,
      grade,
      division: divisionForGrade(grade),
      academic_year: academicYear,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[classes] insert failed:", error);
    return { ok: false, error: "Couldn't save the class. Try again in a moment." };
  }

  // The class is saved; a failed read here only leaves the event unattributed.
  const actor = await actorForAction();
  await recordEvent(supabase, {
    schoolId: school.id,
    actorId: actor.ok ? actor.staffId : undefined,
    entityType: "class",
    entityId: data.id,
    action: "class.created",
    payload: { name, subject, section: section || null, grade, academic_year: academicYear },
  });

  revalidatePath("/[school]", "layout");
  redirect(`/${school.slug}/classes/${data.id}`);
}

export async function archiveClass(
  classId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();

  // Belt-and-suspenders auth — RLS would catch an unauthenticated call too,
  // but the convention here is to re-fetch the user inside every action.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await actorForAction();
  if (!actor.ok) return actor;

  const { data, error } = await supabase
    .from("classes")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", classId)
    .eq("school_id", actor.schoolId)
    .select("id");

  if (error) {
    console.error("[classes] archive failed:", error);
    return { ok: false, error: "Couldn't archive the class." };
  }
  // A filter that matches zero rows is NOT an error in PostgREST — without
  // this check a stale tab / already-removed / forged classId would report
  // success for an archive that never happened.
  if (!data || data.length === 0) {
    return { ok: false, error: "That class no longer exists." };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "class",
    entityId: classId,
    action: "class.archived",
  });

  // NOTE: V1 leaves the class's students/assessments/marks/attendance rows
  // with `archived_at = null` — they're orphaned but invisible (the dashboard
  // only lists active classes). Cascade archival is V1.1 territory. Acceptable
  // for V1 alpha because archive-mid-year is rare; a teacher who restores will
  // see her data again.
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
