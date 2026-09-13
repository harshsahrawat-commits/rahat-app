"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentActor, ownsClass } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { isValidISODate } from "@/lib/dates";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type CreateAssessmentInput = {
  classId: string;
  name: string;
  maxMarks: number;
  conductedOn: string | null; // YYYY-MM-DD or null
};

export async function createAssessment(
  input: CreateAssessmentInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const name = input.name.trim();
  if (!name) return { ok: false, error: "An assessment name is required." };
  if (tooLong(name, FIELD_LIMITS.assessmentName)) {
    return { ok: false, error: "That name is too long." };
  }

  if (
    !Number.isFinite(input.maxMarks) ||
    input.maxMarks <= 0 ||
    input.maxMarks > 999
  ) {
    return { ok: false, error: "Max marks should be between 1 and 999." };
  }

  // The column is nullable, so null stays valid — but a malformed string would
  // otherwise reach Postgres and come back as "Try again in a moment.", which
  // wrongly implies a transient failure the teacher should wait out. Same gate
  // and same microcopy as every other date input in the action layer.
  if (input.conductedOn !== null && !isValidISODate(input.conductedOn)) {
    return { ok: false, error: "That date doesn't look right." };
  }

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };
  const schoolId = actor.schoolId;

  // Verify the class belongs to this school before insert (shared helper —
  // same DB-FK-backed ownership guard used by addStudent / markAttendance).
  if (!(await ownsClass(supabase, schoolId, input.classId))) {
    return { ok: false, error: "That class doesn't exist." };
  }

  const { data, error } = await supabase
    .from("assessments")
    .insert({
      class_id: input.classId,
      school_id: schoolId,
      name,
      max_marks: input.maxMarks,
      conducted_on: input.conductedOn,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[assessments] insert failed:", error);
    return {
      ok: false,
      error: "Couldn't save the assessment. Try again in a moment.",
    };
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "assessment",
    entityId: data.id,
    action: "assessment.created",
    payload: {
      class_id: input.classId,
      name,
      max_marks: input.maxMarks,
      conducted_on: input.conductedOn,
    },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function archiveAssessment(
  assessmentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await currentActor();
  if (!actor) return { ok: false, error: "Sign in again." };

  const { data, error } = await supabase
    .from("assessments")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", assessmentId)
    .eq("school_id", actor.schoolId)
    .select("id");

  if (error) {
    console.error("[assessments] archive failed:", error);
    return { ok: false, error: "Couldn't archive the assessment." };
  }
  // Zero rows matched isn't an error in PostgREST — don't report a phantom
  // success for a stale / already-archived / forged assessmentId.
  if (!data || data.length === 0) {
    return { ok: false, error: "That assessment no longer exists." };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "assessment",
    entityId: assessmentId,
    action: "assessment.archived",
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}
