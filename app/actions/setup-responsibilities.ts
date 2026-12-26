"use server";

/**
 * School set-up: Class teachers and the school's other responsibilities
 * (docs/school-architecture.md, part 7; step 4b). The admin assigns a
 * responsibility to a member of staff with a date, ends one with a date
 * (nothing is ever deleted), and keeps the school's own list of
 * responsibilities beyond the ones Rahat builds in (Class teacher), as its
 * own rows of the vocab table. Every school starts that list with Rahat's
 * presets (#225, migration 20261003120000), which are stopped and used again,
 * never removed.
 *
 * Every action re-checks who is asking (gateAdmin) and writes through the
 * admin's own Supabase session, so row-level security and the migration's
 * triggers (20260930120000) still decide: a code Rahat or the school knows,
 * a Section for a Class teacher, dates in order. A read that fails answers
 * "couldn't reach", never "no longer there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { staffCopy } from "@/app/[school]/admin/staff/copy";
import { recordEvent } from "@/lib/events";
import { dayInWords } from "@/lib/school/dates";
import { presetResponsibility } from "@/lib/school/presets";
import { RESPONSIBILITY_CODE as CODE, isBuiltInResponsibility as isBuiltIn } from "@/lib/school/responsibilities";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { endsAfterFilter, runsOnOrAfterFilter } from "@/lib/school/still-running";
import { checkDay, cleanName, codeFor } from "@/lib/school/validate";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const copy = staffCopy(DEFAULT_TERMS);

type Refusal = { ok: false; error: string; field?: SetupField };

export type ResponsibilityInput = {
  staffId: string;
  code: string;
  sectionId?: string | null;
  classLevelId?: string | null;
  subjectId?: string | null;
  /**
   * For "In charge of a part of the school": the Classes it covers; empty or
   * missing means the whole school (#225).
   */
  classLevelIds?: readonly string[] | null;
  /**
   * For "Leave approver" only: the departments whose members' leave it
   * approves, beside its Classes; with no Classes and no departments it is
   * the whole school (audit F-059).
   */
  departmentIds?: readonly string[] | null;
  /** The house a House master or mistress is of, or the club or team a Club or activity in-charge has. */
  studentGroupId?: string | null;
  /** The day it starts, "2026-04-01". */
  from: string;
};

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-responsibilities] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

function optionalId(value: string | null | undefined): { ok: true; id: string | null } | { ok: false } {
  if (!value) return { ok: true, id: null };
  return isUuid(value) ? { ok: true, id: value } : { ok: false };
}

function assignmentRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "responsibility_unknown":
      return { ok: false, error: copy.errors.responsibilityUnknown, field: "responsibility" };
    case "class_teacher_needs_section":
      return { ok: false, error: copy.errors.sectionRequired, field: "section" };
    case "class_teacher_taken":
      // Someone became the Section's Class teacher since the page was read.
      return { ok: false, error: copy.errors.sectionHasClassTeacher(""), field: "section" };
    case "responsibility_retired":
      return { ok: false, error: copy.errors.responsibilityRetired, field: "responsibility" };
    case "responsibility_class_unknown":
      return { ok: false, error: copy.errors.classesUnknown, field: "classLevel" };
    case "responsibility_department_unknown":
      return { ok: false, error: copy.errors.departmentsUnknown, field: "departments" };
    case "responsibility_group_wrong":
    case "student_group_closed":
      return { ok: false, error: copy.errors.groupGone, field: "studentGroup" };
    case "duplicate":
      return { ok: false, error: copy.errors.alreadyHolds, field: "staff" };
    case "in_use":
      // A key refused: the person, Section, Class or subject has just gone.
      return { ok: false, error: copy.errors.gone };
    case "invalid":
      return { ok: false, error: copy.errors.endsBeforeStarts, field: "from" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

// ─── assignments ─────────────────────────────────────────────────────────────

type AdminActor = Extract<Awaited<ReturnType<typeof gateAdmin>>, { ok: true }>["actor"];

/**
 * The Section's Class teacher on a day or after it, with the person's name:
 * the first to start of the rows with no last day, or a last day on or after
 * that day (#647, lib/school/still-running.ts). A row a school's own files
 * end on the session's last day is still the Section's Class teacher until
 * then, so a hand-over before it ends it the day before.
 */
async function currentClassTeacher(
  actor: AdminActor,
  sectionId: string,
  on: string,
): Promise<{ ok: true; row: { id: string; staff_id: string; valid_from: string; valid_to: string | null } | null; name: string } | { ok: false }> {
  const res = await actor.supabase
    .from("responsibility_assignments")
    .select("id, staff_id, valid_from, valid_to")
    .eq("school_id", actor.schoolId)
    .eq("code", "class_teacher")
    .eq("section_id", sectionId)
    .or(runsOnOrAfterFilter(on))
    .order("valid_from", { ascending: true })
    .limit(1);
  if (res.error) return { ok: false };
  const row = res.data?.[0] ?? null;
  if (!row) return { ok: true, row: null, name: "" };
  const who = await actor.supabase.from("staff").select("full_name, email").eq("id", row.staff_id).maybeSingle();
  return { ok: true, row, name: who.data?.full_name ?? who.data?.email ?? "" };
}

export async function assignResponsibility(slug: string, input: ResponsibilityInput): Promise<SetupResult> {
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: copy.errors.staffRequired, field: "staff" };
  const code = String(input?.code ?? "").trim();
  if (!CODE.test(code)) return { ok: false, error: copy.errors.responsibilityRequired, field: "responsibility" };
  const section = optionalId(input?.sectionId);
  if (!section.ok) return { ok: false, error: copy.errors.gone, field: "section" };
  const classLevel = optionalId(input?.classLevelId);
  if (!classLevel.ok) return { ok: false, error: copy.errors.gone, field: "classLevel" };
  const subject = optionalId(input?.subjectId);
  if (!subject.ok) return { ok: false, error: copy.errors.gone, field: "subject" };
  const group = optionalId(input?.studentGroupId);
  if (!group.ok) return { ok: false, error: copy.errors.gone, field: "studentGroup" };
  if (isBuiltIn(code) && !section.id) return { ok: false, error: copy.errors.sectionRequired, field: "section" };
  const from = checkDay(input?.from);
  if (!from.ok) return { ok: false, error: copy.errors.fromRequired, field: "from" };
  // A job given for Classes is read from class_level_ids alone, where none
  // means the whole school: the one Class a form sends goes into that list, and
  // a Section or subject it can't be limited to is refused, never dropped (#1578).
  const forClasses = presetResponsibility(code)?.scope === "classes";
  if (forClasses && (section.id || subject.id)) return { ok: false, error: copy.errors.givenForClasses, field: section.id ? "section" : "subject" };
  const oneClass = forClasses ? null : classLevel.id;
  const classLevelIds = [...new Set([...(forClasses && classLevel.id ? [classLevel.id] : []), ...(input?.classLevelIds ?? [])])];
  if (classLevelIds.some((id) => !isUuid(id))) return { ok: false, error: copy.errors.classesUnknown, field: "classLevel" };
  // Only a Leave approver holds departments (20261222180000 refuses the rest too).
  const departmentIds = [...new Set(input?.departmentIds ?? [])];
  if (departmentIds.some((id) => !isUuid(id)) || (departmentIds.length > 0 && code !== "leave_approver")) {
    return { ok: false, error: copy.errors.departmentsUnknown, field: "departments" };
  }

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // One Class teacher per Section at a time (the owner, 3 October 2026): a
  // Section that has one on the day asked or after it is handed over with
  // replaceClassTeacher instead.
  if (code === "class_teacher") {
    const held = await currentClassTeacher(actor, section.id!, from.day);
    if (!held.ok) return { ok: false, error: COULDNT_REACH };
    if (held.row && held.row.staff_id !== input.staffId) {
      return { ok: false, error: copy.errors.sectionHasClassTeacher(held.name), field: "section" };
    }
  }

  // Nobody is put in charge of the same house, club or team twice. The
  // database refuses a second time with no last day; one whose last day is
  // still ahead is found here.
  if (group.id) {
    const held = await actor.supabase
      .from("responsibility_assignments")
      .select("id")
      .eq("school_id", actor.schoolId)
      .eq("staff_id", input.staffId)
      .eq("student_group_id", group.id)
      .or(runsOnOrAfterFilter(from.day))
      .limit(1);
    if (held.error) return { ok: false, error: COULDNT_REACH };
    if ((held.data ?? []).length > 0) return { ok: false, error: copy.errors.alreadyHolds, field: "staff" };
  }

  const { data, error } = await actor.supabase
    .from("responsibility_assignments")
    .insert({
      school_id: actor.schoolId,
      staff_id: input.staffId,
      code,
      section_id: section.id,
      class_level_id: oneClass,
      subject_id: subject.id,
      class_level_ids: classLevelIds.length > 0 ? classLevelIds : null,
      // A Leave approver's departments (audit F-059); none leaves the column empty.
      ...(departmentIds.length > 0 ? { department_ids: departmentIds } : {}),
      ...(group.id ? { student_group_id: group.id } : {}),
      valid_from: from.day,
    })
    .select("id")
    .single();
  if (error) return assignmentRefusal(error, "responsibility insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "responsibility_assignment",
    entityId: data.id,
    action: "responsibility.assigned",
    payload: {
      staff_id: input.staffId,
      code,
      section_id: section.id,
      class_level_id: oneClass,
      subject_id: subject.id,
      class_level_ids: classLevelIds.length > 0 ? classLevelIds : null,
      ...(departmentIds.length > 0 ? { department_ids: departmentIds } : {}),
      ...(group.id ? { student_group_id: group.id } : {}),
      valid_from: from.day,
    },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function endResponsibility(slug: string, assignmentId: string, on: string): Promise<SetupResult> {
  if (!isUuid(assignmentId)) return { ok: false, error: copy.errors.assignmentGone };
  const day = checkDay(on);
  if (!day.ok) return { ok: false, error: copy.errors.badDate, field: "endsOn" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // A row with no last day, or a later one, is still held: the end moves its
  // last day earlier, never later (#647, lib/school/still-running.ts).
  const { data, error } = await actor.supabase
    .from("responsibility_assignments")
    .update({ valid_to: day.day })
    .eq("id", assignmentId)
    .eq("school_id", actor.schoolId)
    .or(endsAfterFilter(day.day))
    .select("id");
  if (error) return assignmentRefusal(error, "responsibility end");
  if (!data || data.length === 0) {
    const now = await actor.supabase.from("responsibility_assignments").select("valid_to").eq("id", assignmentId).eq("school_id", actor.schoolId).maybeSingle();
    if (now.error) return { ok: false, error: COULDNT_REACH };
    const to = now.data?.valid_to ?? null;
    return to ? { ok: false, error: copy.errors.alreadyEnds(dayInWords(to) ?? to), field: "endsOn" } : { ok: false, error: copy.errors.assignmentGone };
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "responsibility_assignment",
    entityId: assignmentId,
    action: "responsibility.ended",
    payload: { valid_to: day.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: assignmentId };
}

// ─── the school's own responsibilities ───────────────────────────────────────

export async function addResponsibilityKind(slug: string, input: { label: string; code?: string }): Promise<SetupResult> {
  const label = cleanName(input?.label);
  if (!label) return { ok: false, error: copy.errors.responsibilityLabelRequired, field: "label" };
  if (tooLong(label, FIELD_LIMITS.responsibilityLabel)) {
    return { ok: false, error: copy.errors.responsibilityLabelTooLong, field: "label" };
  }
  const code = input?.code ? String(input.code).trim() : codeFor(label);
  if (!CODE.test(code)) return { ok: false, error: copy.errors.responsibilityLabelRequired, field: "label" };
  if (isBuiltIn(code)) return { ok: false, error: copy.errors.responsibilityReserved, field: "label" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const existing = await actor.supabase
    .from("vocab")
    .select("sort_order")
    .eq("school_id", actor.schoolId)
    .eq("domain", "responsibility");
  if (existing.error) return { ok: false, error: COULDNT_REACH };
  // After Rahat's presets (sorted 10 to 24), in the order the school adds them.
  const sortOrder = Math.max(99, ...(existing.data ?? []).map((r) => r.sort_order ?? 0)) + 1;

  const { data, error } = await actor.supabase
    .from("vocab")
    .insert({ school_id: actor.schoolId, domain: "responsibility", code, label, sort_order: sortOrder })
    .select("id")
    .single();
  if (error) {
    switch (setupErrorKind(error)) {
      case "duplicate":
        return { ok: false, error: copy.errors.responsibilityDuplicate, field: "label" };
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        return failed("responsibility kind insert", error);
    }
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "responsibility_kind",
    entityId: data.id,
    action: "responsibility_kind.created",
    payload: { code, label },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function removeResponsibilityKind(slug: string, code: string): Promise<SetupResult> {
  const clean = String(code ?? "").trim();
  if (!CODE.test(clean)) return { ok: false, error: copy.errors.gone };
  if (isBuiltIn(clean)) return { ok: false, error: copy.errors.responsibilityReserved };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // Held or ever held: the list keeps it, so the history keeps its words.
  const held = await actor.supabase
    .from("responsibility_assignments")
    .select("id")
    .eq("school_id", actor.schoolId)
    .eq("code", clean)
    .limit(1);
  if (held.error) return { ok: false, error: COULDNT_REACH };
  if (held.data && held.data.length > 0) return { ok: false, error: copy.errors.responsibilityInUse };

  const { data, error } = await actor.supabase
    .from("vocab")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("domain", "responsibility")
    .eq("code", clean)
    .select("id");
  if (error) {
    switch (setupErrorKind(error)) {
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      case "responsibility_preset_kept":
        return { ok: false, error: copy.errors.responsibilityPresetKept };
      default:
        return failed("responsibility kind delete", error);
    }
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "responsibility_kind",
    entityId: data[0]!.id,
    action: "responsibility_kind.removed",
    payload: { code: clean },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data[0]!.id };
}

/**
 * Stops using a responsibility on the school's list, or uses it again. A
 * stopped one is no longer given (the database refuses a new assignment,
 * responsibility_retired) and keeps its name on every assignment made before.
 * Rahat's presets are stopped this way instead of removed (#225).
 */
export async function setResponsibilityKindInUse(slug: string, code: string, inUse: boolean): Promise<SetupResult> {
  const clean = String(code ?? "").trim();
  if (!CODE.test(clean)) return { ok: false, error: copy.errors.gone };
  if (isBuiltIn(clean)) return { ok: false, error: copy.errors.responsibilityReserved };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("vocab")
    .update({ archived_at: inUse ? null : new Date().toISOString() })
    .eq("school_id", actor.schoolId)
    .eq("domain", "responsibility")
    .eq("code", clean)
    .select("id");
  if (error) {
    return setupErrorKind(error) === "not_admin"
      ? { ok: false, error: ADMIN_COPY.refusals.notAdmin }
      : failed("responsibility kind in-use", error);
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "responsibility_kind",
    entityId: data[0]!.id,
    action: inUse ? "responsibility_kind.used_again" : "responsibility_kind.stopped",
    payload: { code: clean },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data[0]!.id };
}

/**
 * Hands a Section over to a new Class teacher from a date: the one it has on
 * that day or after it ends the day before, then the new one starts (a
 * Section has one Class teacher at a time, the owner, 3 October 2026). The
 * one it has may already have a last day still ahead (#647): the hand-over
 * moves it earlier. One whose last day is before the date is left as it is,
 * and the new one simply starts. Two writes; if the second is refused the
 * first is undone, putting back the last day it had, so the Section is never
 * left without one by accident.
 */
export async function replaceClassTeacher(
  slug: string,
  input: { sectionId: string; staffId: string; from: string },
): Promise<SetupResult> {
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: copy.errors.staffRequired, field: "staff" };
  if (!isUuid(input?.sectionId ?? "")) return { ok: false, error: copy.errors.gone, field: "section" };
  const from = checkDay(input?.from);
  if (!from.ok) return { ok: false, error: copy.errors.fromRequired, field: "from" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const held = await currentClassTeacher(actor, input.sectionId, from.day);
  if (!held.ok) return { ok: false, error: COULDNT_REACH };
  if (held.row && held.row.staff_id === input.staffId) return { ok: false, error: copy.errors.alreadyHolds, field: "staff" };
  if (held.row) {
    if (from.day <= held.row.valid_from) {
      return { ok: false, error: copy.errors.replaceAfter(held.name, dayInWords(held.row.valid_from) ?? held.row.valid_from), field: "from" };
    }
    const dayBefore = new Date(`${from.day}T00:00:00Z`);
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
    const ended = await endResponsibility(slug, held.row.id, dayBefore.toISOString().slice(0, 10));
    if (!ended.ok) return ended;
  }
  const made = await assignResponsibility(slug, {
    staffId: input.staffId,
    code: "class_teacher",
    sectionId: input.sectionId,
    from: from.day,
  });
  if (!made.ok && held.row) {
    // Put the Section's Class teacher back as they were, with the last day they had.
    const undo = await actor.supabase
      .from("responsibility_assignments")
      .update({ valid_to: held.row.valid_to })
      .eq("id", held.row.id)
      .eq("school_id", actor.schoolId);
    if (undo.error) console.error("[setup-responsibilities] could not undo the hand-over:", undo.error);
  }
  return made;
}
