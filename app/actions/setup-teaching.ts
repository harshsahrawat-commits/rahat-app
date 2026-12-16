"use server";

/**
 * School set-up: who teaches what (docs/school-architecture.md, parts 6 and
 * 7; step 4b). The admin makes a teaching group of their own for a chosen
 * subject, a practical batch or extra lessons, adds a Section to it, closes
 * it, and assigns a teacher to any group, Rahat's whole-Section ones
 * included, with a date; an assignment ends with a date. Nothing is deleted,
 * except what a closing takes off because it was due to begin after it
 * (teaching_groups_closed_ends_assignments(), #1065).
 *
 * Every action re-checks who is asking (gateAdmin) and writes through the
 * admin's own Supabase session, so row-level security and the migration's
 * triggers (20260930120000) still decide: a custom group has a name, a
 * closed group takes no teacher, an assignment keeps its teacher and group,
 * dates in order. A read that fails answers "couldn't reach", never "no
 * longer there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { teachingCopy } from "@/app/[school]/admin/teaching/copy";
import { recordEvent } from "@/lib/events";
import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { endsAfterFilter } from "@/lib/school/still-running";
import { checkDay, cleanName } from "@/lib/school/validate";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const copy = teachingCopy(DEFAULT_TERMS);

type Refusal = { ok: false; error: string; field?: SetupField };

export type NewGroupInput = {
  sessionId: string;
  subjectId: string;
  name: string;
  sectionIds: string[];
};

export type TeacherInput = {
  groupId: string;
  staffId: string;
  /** The day it starts, "2026-04-01". */
  from: string;
};

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-teaching] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

// ─── groups ──────────────────────────────────────────────────────────────────

function groupRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "group_needs_name":
      return { ok: false, error: copy.errors.nameRequired, field: "name" };
    case "group_moves":
      return { ok: false, error: copy.errors.groupGone };
    case "group_one_class":
      return { ok: false, error: copy.errors.oneClass, field: "sections" };
    case "duplicate":
      return { ok: false, error: copy.errors.sectionAlreadyIn, field: "sections" };
    case "in_use":
      // A key refused: the subject, the session or a Section has just gone.
      return /subject/i.test(error.message ?? "")
        ? { ok: false, error: copy.errors.subjectGone, field: "subject" }
        : /section/i.test(error.message ?? "")
          ? { ok: false, error: copy.errors.sectionGone, field: "sections" }
          : { ok: false, error: copy.errors.sessionGone };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

export async function createGroup(slug: string, input: NewGroupInput): Promise<SetupResult> {
  if (!isUuid(input?.sessionId ?? "")) return { ok: false, error: copy.errors.sessionGone };
  if (!isUuid(input?.subjectId ?? "")) return { ok: false, error: copy.errors.subjectRequired, field: "subject" };
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: copy.errors.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.groupName)) return { ok: false, error: copy.errors.nameTooLong, field: "name" };
  const sectionIds = [...new Set(Array.isArray(input?.sectionIds) ? input.sectionIds : [])];
  if (sectionIds.length === 0) return { ok: false, error: copy.errors.sectionsRequired, field: "sections" };
  if (!sectionIds.every(isUuid)) return { ok: false, error: copy.errors.sectionGone, field: "sections" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // The Sections must be this session's, and of one Class (#188): checked
  // first, so a group is not left without its Sections after a refused
  // second write.
  const sections = await actor.supabase
    .from("sections")
    .select("id, class_level_id")
    .eq("school_id", actor.schoolId)
    .eq("session_id", input.sessionId)
    .in("id", sectionIds);
  if (sections.error) return { ok: false, error: COULDNT_REACH };
  if ((sections.data?.length ?? 0) !== sectionIds.length) {
    return { ok: false, error: copy.errors.sectionGone, field: "sections" };
  }
  if (new Set((sections.data ?? []).map((s) => s.class_level_id)).size > 1) {
    return { ok: false, error: copy.errors.oneClass, field: "sections" };
  }

  const group = await actor.supabase
    .from("teaching_groups")
    .insert({ school_id: actor.schoolId, session_id: input.sessionId, subject_id: input.subjectId, kind: "custom", name })
    .select("id")
    .single();
  if (group.error) return groupRefusal(group.error, "group insert");

  const links = await actor.supabase.from("teaching_group_sections").insert(
    sectionIds.map((sectionId) => ({
      school_id: actor.schoolId,
      teaching_group_id: group.data.id,
      session_id: input.sessionId,
      section_id: sectionId,
    })),
  );
  if (links.error) {
    // Two writes, not one transaction: a group whose Sections were refused is
    // closed at once, so it never shows as an open group with nobody in it.
    const undone = await actor.supabase
      .from("teaching_groups")
      .update({ closed_on: todayInIndia() })
      .eq("id", group.data.id)
      .eq("school_id", actor.schoolId);
    if (undone.error) console.error("[setup-teaching] could not close the half-made group:", undone.error);
    return groupRefusal(links.error, "group sections insert");
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "teaching_group",
    entityId: group.data.id,
    action: "teaching_group.created",
    payload: { session_id: input.sessionId, subject_id: input.subjectId, name, section_ids: sectionIds },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: group.data.id };
}

export async function addGroupSection(slug: string, groupId: string, sectionId: string): Promise<SetupResult> {
  if (!isUuid(groupId)) return { ok: false, error: copy.errors.groupGone };
  if (!isUuid(sectionId)) return { ok: false, error: copy.errors.sectionGone, field: "sections" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const group = await actor.supabase
    .from("teaching_groups")
    .select("id, session_id, closed_on")
    .eq("id", groupId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (group.error) return { ok: false, error: COULDNT_REACH };
  if (!group.data) return { ok: false, error: copy.errors.groupGone };
  if (group.data.closed_on) return { ok: false, error: copy.errors.groupClosed };

  // One Class per group (#188): the new Section's Class is the Class of the
  // Sections the group already draws from. The database refuses it too.
  const classes = await actor.supabase
    .from("teaching_group_sections")
    .select("sections(class_level_id)")
    .eq("school_id", actor.schoolId)
    .eq("teaching_group_id", groupId);
  const added = await actor.supabase
    .from("sections")
    .select("class_level_id")
    .eq("id", sectionId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (classes.error || added.error) return { ok: false, error: COULDNT_REACH };
  if (!added.data) return { ok: false, error: copy.errors.sectionGone, field: "sections" };
  if ((classes.data ?? []).some((gs) => gs.sections && gs.sections.class_level_id !== added.data!.class_level_id)) {
    return { ok: false, error: copy.errors.oneClass, field: "sections" };
  }

  const { error } = await actor.supabase.from("teaching_group_sections").insert({
    school_id: actor.schoolId,
    teaching_group_id: groupId,
    session_id: group.data.session_id,
    section_id: sectionId,
  });
  if (error) return groupRefusal(error, "group section insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "teaching_group",
    entityId: groupId,
    action: "teaching_group.section_added",
    payload: { section_id: sectionId },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: groupId };
}

/** Closes a group today. The database ends its open assignments on that day. */
export async function closeGroup(slug: string, groupId: string): Promise<SetupResult> {
  if (!isUuid(groupId)) return { ok: false, error: copy.errors.groupGone };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const today = todayInIndia();
  const { data, error } = await actor.supabase
    .from("teaching_groups")
    .update({ closed_on: today })
    .eq("id", groupId)
    .eq("school_id", actor.schoolId)
    .is("closed_on", null)
    .select("id");
  // Closing the group would leave a child's mark in a test dated after today
  // on a day they are no longer in it (#1020). Said here, not in
  // groupRefusal(), whose other callers make or widen a group.
  if (error && setupErrorKind(error) === "membership_would_strand_marks") return { ok: false, error: copy.errors.closeHasMarks };
  if (error) return groupRefusal(error, "group close");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.groupGone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "teaching_group",
    entityId: groupId,
    action: "teaching_group.closed",
    payload: { closed_on: today },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: groupId };
}

// ─── a group's children ──────────────────────────────────────────────────────

export type ChildrenResult = { ok: true; added: number; left: number } | Refusal;

/**
 * The children the admin ticked for a group they made (the My calendar plan,
 * pull request 7), as the whole list: set_group_children() makes the group's
 * memberships match it from today, so a second press changes nothing more.
 * Its refusals come back in words.
 */
export async function setGroupChildren(slug: string, groupId: string, childIds: string[]): Promise<ChildrenResult> {
  if (!isUuid(groupId)) return { ok: false, error: copy.errors.groupGone };
  const children = [...new Set(Array.isArray(childIds) ? childIds : [])];
  if (!children.every(isUuid)) return { ok: false, error: copy.errors.childNotPlaced };
  if (children.length > 1000) return { ok: false, error: copy.errors.childrenTooMany };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase.rpc("set_group_children", { p_group_id: groupId, p_children: children });
  if (error) {
    switch (setupErrorKind(error)) {
      case "group_moves":
        return { ok: false, error: copy.errors.groupGone };
      case "group_closed":
        return { ok: false, error: copy.errors.childrenClosed };
      case "group_fills_itself":
        return { ok: false, error: copy.errors.fillsItself };
      case "group_session_over":
        return { ok: false, error: copy.errors.sessionOver };
      case "group_children_too_many":
        return { ok: false, error: copy.errors.childrenTooMany };
      case "group_child_not_placed":
        return { ok: false, error: copy.errors.childNotPlaced };
      case "group_child_exempt":
        return { ok: false, error: copy.errors.childExempt };
      case "group_child_has_marks":
        return { ok: false, error: copy.errors.childHasMarks };
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        return failed("set group children", error);
    }
  }
  const said = (data ?? {}) as { added?: number; ended?: number; from?: string };
  const added = Number(said.added ?? 0);
  const left = Number(said.ended ?? 0);
  if (added > 0 || left > 0) {
    await recordEvent(actor.supabase, {
      schoolId: actor.schoolId,
      actorId: actor.staffId,
      entityType: "teaching_group",
      entityId: groupId,
      action: "teaching_group.children_set",
      payload: { children: children.length, added, left, from: said.from ?? null },
    });
  }
  revalidatePath("/[school]", "layout");
  return { ok: true, added, left };
}

// ─── teachers ────────────────────────────────────────────────────────────────

function teacherRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "group_closed":
      return { ok: false, error: copy.errors.groupClosed };
    case "assignment_moves":
      return { ok: false, error: copy.errors.assignmentGone };
    case "duplicate":
      return { ok: false, error: copy.errors.alreadyTeaches, field: "staff" };
    case "in_use":
      return /staff/i.test(error.message ?? "")
        ? { ok: false, error: copy.errors.staffGone, field: "staff" }
        : { ok: false, error: copy.errors.groupGone };
    case "invalid":
      return { ok: false, error: copy.errors.endsBeforeStarts, field: "endsOn" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

export async function assignTeacher(slug: string, input: TeacherInput): Promise<SetupResult> {
  if (!isUuid(input?.groupId ?? "")) return { ok: false, error: copy.errors.groupGone };
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: copy.errors.staffRequired, field: "staff" };
  const from = checkDay(input?.from);
  if (!from.ok) return { ok: false, error: copy.errors.fromRequired, field: "from" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("teaching_assignments")
    .insert({
      school_id: actor.schoolId,
      staff_id: input.staffId,
      teaching_group_id: input.groupId,
      valid_from: from.day,
    })
    .select("id")
    .single();
  if (error) return teacherRefusal(error, "assignment insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "teaching_assignment",
    entityId: data.id,
    action: "teaching_assignment.created",
    payload: { staff_id: input.staffId, teaching_group_id: input.groupId, valid_from: from.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function endAssignment(slug: string, assignmentId: string, on: string): Promise<SetupResult> {
  if (!isUuid(assignmentId)) return { ok: false, error: copy.errors.assignmentGone };
  const day = checkDay(on);
  if (!day.ok) return { ok: false, error: copy.errors.badDate, field: "endsOn" };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // A row with no last day, or a later one, is still running: the end moves
  // its last day earlier, never later (#647, lib/school/still-running.ts).
  const { data, error } = await actor.supabase
    .from("teaching_assignments")
    .update({ valid_to: day.day })
    .eq("id", assignmentId)
    .eq("school_id", actor.schoolId)
    .or(endsAfterFilter(day.day))
    .select("id");
  if (error) return teacherRefusal(error, "assignment end");
  if (!data || data.length === 0) {
    const now = await actor.supabase.from("teaching_assignments").select("valid_to").eq("id", assignmentId).eq("school_id", actor.schoolId).maybeSingle();
    if (now.error) return { ok: false, error: COULDNT_REACH };
    const to = now.data?.valid_to ?? null;
    return to ? { ok: false, error: copy.errors.alreadyEnds(dayInWords(to) ?? to), field: "endsOn" } : { ok: false, error: copy.errors.assignmentGone };
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "teaching_assignment",
    entityId: assignmentId,
    action: "teaching_assignment.ended",
    payload: { valid_to: day.day },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: assignmentId };
}
