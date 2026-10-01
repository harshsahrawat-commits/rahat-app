"use server";

/**
 * Taking attendance (step 5b; docs/school-architecture.md, part 9). One tap on
 * the register records one child's mark for one day; a note beside a mark is
 * saved on its own, so a tap never wipes a note (#99).
 *
 * The rules (lib/attendance/register.ts): any teacher marks any Section's
 * attendance, Rahat records who marked it, and only today and the six days
 * before it can be changed. The database holds the same rules and fills in
 * who marked each child (migration 20261001150000); the checks here come
 * first so a refusal arrives in plain words.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never "that child isn't here"
 * (#142).
 */

import { revalidatePath } from "next/cache";
import { ATTENDANCE_COPY } from "@/app/[school]/sections/[sectionId]/attendance/copy";
import { recordEvent } from "@/lib/events";
import { isValidISODate } from "@/lib/dates";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import {
  isAttendanceStatus,
  isChangeable,
  takesAttendance,
  todayInIndia,
  type AttendanceStatus,
} from "@/lib/attendance/register";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const words = ATTENDANCE_COPY.refusals;

export type AttendanceResult = { ok: true } | { ok: false; error: string };

type Where = { sectionId: string; studentId: string; day: string };

/** The checks every attendance action makes, in order, before writing. */
async function check(
  slug: string,
  where: Where,
): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  if (!isUuid(where.sectionId) || !isUuid(where.studentId)) return { ok: false, error: words.notInClass };
  if (!isValidISODate(where.day)) return { ok: false, error: words.badDay };
  const today = todayInIndia();
  if (where.day > today) return { ok: false, error: words.future };
  if (!isChangeable(where.day, today)) return { ok: false, error: words.locked };

  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? words.signIn : words.notTeacher };
  }
  if (!takesAttendance(gate.actor.role)) return { ok: false, error: words.notTeacher };
  return gate;
}

/** The database's refusals, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  switch (error.hint) {
    case "attendance_locked":
      return { ok: false, error: words.locked };
    case "attendance_future":
      return { ok: false, error: words.future };
    case "attendance_needs_place":
      return { ok: false, error: words.notInClass };
  }
  if (error.code === "42501") return { ok: false, error: words.notTeacher };
  console.error(`[attendance] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** Records one child's mark for one day, or changes it. */
export async function markAttendance(
  slug: string,
  input: Where & { status: string },
): Promise<AttendanceResult> {
  if (!isAttendanceStatus(input.status)) return { ok: false, error: words.badStatus };
  const status: AttendanceStatus = input.status;
  const checked = await check(slug, input);
  if (!checked.ok) return checked;
  const { actor } = checked;

  // The child holds a place in this Section of this school on that day. The
  // database checks it too (attendance_needs_place); asking first gives the
  // Section's session, which a new mark carries.
  const place = await actor.supabase
    .from("enrollments")
    .select("session_id")
    .eq("school_id", actor.schoolId)
    .eq("section_id", input.sectionId)
    .eq("student_id", input.studentId)
    .lte("valid_from", input.day)
    .or(`valid_to.is.null,valid_to.gte.${input.day}`)
    .limit(1)
    .maybeSingle();
  if (place.error) return { ok: false, error: words.tryAgain };
  if (!place.data) return { ok: false, error: words.notInClass };

  // Who marked it is filled in by the database from the signed-in person,
  // never sent from here. A note is not sent either, so it stays.
  const { data, error } = await actor.supabase
    .from("attendance")
    .upsert(
      {
        school_id: actor.schoolId,
        section_id: input.sectionId,
        session_id: place.data.session_id,
        student_id: input.studentId,
        day: input.day,
        status,
      },
      { onConflict: "student_id,day,slot" },
    )
    .select("id")
    .single();
  if (error) return refusal(error, "mark");

  // The ledger line carries no status: the mark itself is on the row, and
  // every earlier one is kept by the attendance_history trigger.
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "attendance",
    entityId: data?.id ?? null,
    action: "attendance.recorded",
    payload: { section_id: input.sectionId, student_id: input.studentId, day: input.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Saves, changes or removes the note beside a child's mark for one day. */
export async function saveAttendanceNote(
  slug: string,
  input: Where & { note: string },
): Promise<AttendanceResult> {
  const note = input.note.trim().replace(/\s+/g, " ");
  if (tooLong(note, FIELD_LIMITS.notes)) return { ok: false, error: words.noteTooLong };
  const checked = await check(slug, input);
  if (!checked.ok) return checked;
  const { actor } = checked;

  const { data, error } = await actor.supabase
    .from("attendance")
    .update({ notes: note === "" ? null : note })
    .eq("school_id", actor.schoolId)
    .eq("section_id", input.sectionId)
    .eq("student_id", input.studentId)
    .eq("day", input.day)
    .select("id");
  if (error) return refusal(error, "note");
  if (!data || data.length === 0) return { ok: false, error: words.markFirst };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "attendance",
    entityId: data[0]!.id,
    action: "attendance.note_saved",
    payload: { section_id: input.sectionId, student_id: input.studentId, day: input.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
