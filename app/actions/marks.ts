"use server";

/**
 * Tests and marks (step 1's marks flow; docs/school-architecture.md, part 9).
 * A teacher adds a test to a group she teaches, enters each child's mark (a
 * number, or absent) and a note beside it, publishes the test (asking first
 * while a child has none), shares it with parents, unpublishes it to correct a
 * mark, and deletes a test that was never published.
 *
 * The database holds every rule (migrations 20261003180000 and
 * 20261030120000): only the group's teachers who enter marks add and change
 * its tests; a published test and its marks are frozen; sharing needs
 * publishing; who published and shared, and when, is taken from the signed-in
 * person and written to the release history. Publish goes ahead with children
 * unmarked, after the screen asks (Harsh, 22 December 2026, audit F-268, pick
 * b), and a test never published can be deleted (delete_test(), pick c).
 * The checks here come first only so a refusal arrives in plain words.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { MARKS_COPY } from "@/app/[school]/marks/copy";
import { recordEvent } from "@/lib/events";
import { isValidISODate } from "@/lib/dates";
import { formatMarks, parseMark } from "@/lib/marks/sheet";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const words = MARKS_COPY.refusals;

export type MarksResult = { ok: true } | { ok: false; error: string };

/** The person, in the school of the address, or why not. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "try_again" ? words.tryAgain : result.refusal === "sign_in" ? words.signIn : words.notYours };
}

/**
 * Of some groups, those whose tests the person may keep (the groups they
 * teach with "enter marks"; the admin none, audit F-073), or null when the
 * read failed. Asked of those groups only (groups_i_may_mark_among()).
 */
async function myGroups(actor: StaffActor, ids: readonly string[]): Promise<string[] | null> {
  const { data, error } = await actor.supabase.rpc("groups_i_may_mark_among", { p_groups: [...new Set(ids)] });
  return error ? null : (data ?? []);
}

/** The database's refusals, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string, outOf?: string): { ok: false; error: string } {
  switch (error.hint) {
    case "test_published":
    case "mark_published":
      return { ok: false, error: words.published };
    case "share_needs_publish":
      return { ok: false, error: words.notPublished };
    case "mark_over_max":
      return { ok: false, error: words.overMax(outOf ?? "") };
    case "mark_needs_membership":
      return { ok: false, error: words.notInClass };
    case "test_outside_session":
      return { ok: false, error: words.outsideSession };
    case "test_max_below_mark":
      return { ok: false, error: words.maxBelowMark };
    case "test_date_strands_marks":
      return { ok: false, error: words.dateStrandsMarks };
    case "test_was_published":
      return { ok: false, error: words.wasPublished };
    case "test_component_unknown":
      return { ok: false, error: words.badPart };
  }
  if (error.code === "42501") return { ok: false, error: words.notYours };
  if (error.code === "23514" && /marks_due_after_test/.test(error.message ?? "")) return { ok: false, error: words.dueBeforeTest };
  if (error.code === "23503" && /term/.test(error.message ?? "")) return { ok: false, error: words.badTerm };
  console.error(`[marks] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

export type TestDetails = {
  name: string;
  /** As typed: "25". */
  outOf: string;
  conductedOn: string;
  /** Empty: a week after the test, which the screen shows. */
  marksDueOn: string;
  termId: string;
  component: string;
};

type CheckedDetails = {
  name: string;
  maxMarks: number;
  conductedOn: string;
  marksDueOn: string | null;
  termId: string | null;
  component: string | null;
};

/** A test's details as typed, checked, or the first thing wrong with them. */
function checkDetails(input: TestDetails): { ok: true; value: CheckedDetails } | { ok: false; error: string } {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name === "") return { ok: false, error: words.noName };
  if (tooLong(name, FIELD_LIMITS.assessmentName)) return { ok: false, error: words.nameTooLong };
  const outOf = parseMark(input.outOf, 9999.99);
  if (!outOf.ok || outOf.value === null || outOf.value <= 0) return { ok: false, error: words.badOutOf };
  if (input.conductedOn.trim() === "") return { ok: false, error: words.noDate };
  if (!isValidISODate(input.conductedOn)) return { ok: false, error: words.badDate };
  const due = input.marksDueOn.trim();
  if (due !== "" && !isValidISODate(due)) return { ok: false, error: words.badDate };
  if (due !== "" && due < input.conductedOn) return { ok: false, error: words.dueBeforeTest };
  if (input.termId !== "" && !isUuid(input.termId)) return { ok: false, error: words.badTerm };
  if (input.component !== "" && !/^[a-z0-9_]{1,60}$/.test(input.component)) return { ok: false, error: words.badPart };
  return {
    ok: true,
    value: {
      name,
      maxMarks: outOf.value,
      conductedOn: input.conductedOn,
      marksDueOn: due === "" ? null : due,
      termId: input.termId === "" ? null : input.termId,
      component: input.component === "" ? null : input.component,
    },
  };
}

/**
 * Adds a test to a group the person teaches, and the same test to each other
 * group they ticked under "Also add it for", each its own test. Answers the
 * first group's new test, which the screen opens.
 */
export async function addTest(
  slug: string,
  input: TestDetails & { groupId: string; alsoGroupIds: string[] },
): Promise<{ ok: true; testId: string } | { ok: false; error: string }> {
  const checked = checkDetails(input);
  if (!checked.ok) return checked;
  const ids = [input.groupId, ...input.alsoGroupIds.filter((g) => g !== input.groupId)];
  if (!ids.every(isUuid) || ids.length > 30) return { ok: false, error: words.notYours };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const mine = await myGroups(actor, ids);
  if (mine === null) return { ok: false, error: words.tryAgain };
  if (!ids.every((id) => mine.includes(id))) return { ok: false, error: words.notYours };

  const groups = await actor.supabase
    .from("teaching_groups")
    .select("id, session_id, subject_id")
    .eq("school_id", actor.schoolId)
    .in("id", ids);
  if (groups.error) return { ok: false, error: words.tryAgain };
  const byId = new Map((groups.data ?? []).map((row) => [row.id, row] as const));
  const first = byId.get(input.groupId);
  if (!first || ids.some((id) => byId.get(id)?.subject_id !== first.subject_id)) return { ok: false, error: words.notYours };

  const d = checked.value;
  const rows = ids.map((id) => {
    const group = byId.get(id)!;
    return {
      school_id: actor.schoolId,
      teaching_group_id: id,
      session_id: group.session_id,
      name: d.name,
      max_marks: d.maxMarks,
      conducted_on: d.conductedOn,
      marks_due_on: d.marksDueOn,
      // A term belongs to one session: it goes only on the groups of that session.
      term_id: group.session_id === first.session_id ? d.termId : null,
      component: d.component,
    };
  });
  const { data, error } = await actor.supabase.from("assessments").insert(rows).select("id, teaching_group_id");
  if (error) return refusal(error, "add");
  const created = data ?? [];
  for (const row of created) {
    await recordEvent(actor.supabase, {
      schoolId: actor.schoolId,
      actorId: actor.staffId,
      entityType: "assessment",
      entityId: row.id,
      action: "assessment.added",
      payload: { teaching_group_id: row.teaching_group_id },
    });
  }
  revalidatePath("/[school]", "layout");
  const testId = created.find((row) => row.teaching_group_id === input.groupId)?.id;
  return testId ? { ok: true, testId } : { ok: false, error: words.couldntSave };
}

/** Changes a test's details while it is not published. */
export async function changeTest(slug: string, input: TestDetails & { testId: string }): Promise<MarksResult> {
  if (!isUuid(input.testId)) return { ok: false, error: words.notYours };
  const checked = checkDetails(input);
  if (!checked.ok) return checked;
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const d = checked.value;
  const { data, error } = await actor.supabase
    .from("assessments")
    .update({
      name: d.name,
      max_marks: d.maxMarks,
      conducted_on: d.conductedOn,
      marks_due_on: d.marksDueOn,
      term_id: d.termId,
      component: d.component,
    })
    .eq("school_id", actor.schoolId)
    .eq("id", input.testId)
    .select("id");
  if (error) return refusal(error, "change");
  if (!data || data.length === 0) return { ok: false, error: words.notYours };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "assessment",
    entityId: input.testId,
    action: "assessment.changed",
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

type MarkWhere = { testId: string; studentId: string };

/** The test, for an action on its marks: its maximum, in the person's reach. */
async function testFor(actor: StaffActor, testId: string): Promise<{ ok: true; maxMarks: number } | { ok: false; error: string }> {
  const { data, error } = await actor.supabase
    .from("assessments")
    .select("max_marks, published_at, teaching_group_id")
    .eq("school_id", actor.schoolId)
    .eq("id", testId)
    .maybeSingle();
  if (error) return { ok: false, error: words.tryAgain };
  if (!data) return { ok: false, error: words.notYours };
  const mine = await myGroups(actor, [data.teaching_group_id]);
  if (mine === null) return { ok: false, error: words.tryAgain };
  if (!mine.includes(data.teaching_group_id)) return { ok: false, error: words.notYours };
  if (data.published_at) return { ok: false, error: words.published };
  return { ok: true, maxMarks: Number(data.max_marks) };
}

/**
 * Records one child's mark on a test, or changes it: a number as typed, "" to
 * clear it, or absent. A note is never sent, so it stays (#99).
 */
export async function saveMark(slug: string, input: MarkWhere & { mark: string | "absent" }): Promise<MarksResult> {
  if (!isUuid(input.testId) || !isUuid(input.studentId)) return { ok: false, error: words.notInClass };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const test = await testFor(actor, input.testId);
  if (!test.ok) return test;
  const outOf = formatMarks(test.maxMarks);

  let row: { status: string; obtained_marks: number | null };
  if (input.mark === "absent") {
    row = { status: "absent", obtained_marks: null };
  } else {
    const parsed = parseMark(input.mark, test.maxMarks);
    if (!parsed.ok) {
      const why = parsed.why;
      return {
        ok: false,
        error: why === "over_max" ? words.overMax(outOf) : why === "negative" ? words.negative : why === "too_precise" ? words.tooPrecise : words.notANumber,
      };
    }
    row = { status: "submitted", obtained_marks: parsed.value };
  }

  const { data, error } = await actor.supabase
    .from("marks")
    .upsert(
      { school_id: actor.schoolId, assessment_id: input.testId, student_id: input.studentId, ...row },
      { onConflict: "assessment_id,student_id" },
    )
    .select("id")
    .single();
  if (error) return refusal(error, "mark", outOf);

  // The mark itself is on the row; every earlier one is kept by marks_history.
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "mark",
    entityId: data?.id ?? null,
    action: "mark.recorded",
    payload: { assessment_id: input.testId, student_id: input.studentId },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Saves, changes or removes the note beside a child's mark; only the teacher sees it. */
export async function saveMarkNote(slug: string, input: MarkWhere & { note: string }): Promise<MarksResult> {
  const note = input.note.trim().replace(/\s+/g, " ");
  if (tooLong(note, FIELD_LIMITS.notes)) return { ok: false, error: words.noteTooLong };
  if (!isUuid(input.testId) || !isUuid(input.studentId)) return { ok: false, error: words.notInClass };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const test = await testFor(actor, input.testId);
  if (!test.ok) return test;
  const { data, error } = await actor.supabase
    .from("marks")
    .update({ notes: note === "" ? null : note })
    .eq("school_id", actor.schoolId)
    .eq("assessment_id", input.testId)
    .eq("student_id", input.studentId)
    .select("id");
  if (error) return refusal(error, "note");
  if (!data || data.length === 0) return { ok: false, error: words.markFirst };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "mark",
    entityId: data[0]!.id,
    action: "mark.note_saved",
    payload: { assessment_id: input.testId, student_id: input.studentId },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** The four release steps, and "Publish and share again" after a correction. */
export type ReleaseAction = "publish" | "share" | "unpublish" | "unshare" | "publish_and_share";

/** A release, or why not; `blanks` when Publish found children with no mark that the teacher did not agree to. */
export type ReleaseResult = { ok: true } | { ok: false; error: string; blanks?: number };

/**
 * Publishes, shares, unpublishes or stops sharing a test. The times sent are
 * placeholders: the database stamps when and by whom from the signed-in
 * person (assessments_guard), and writes the step to the release history.
 *
 * A Publish goes ahead with children still unmarked only when the teacher
 * agreed to that many ("3 children have no mark. Publish anyway?"; Harsh,
 * 22 December 2026, audit F-268, pick b). The database counts them just
 * before publishing (test_blanks), so a blank the open page never knew of (a
 * save that failed, a colleague who cleared a mark, a child who joined)
 * comes back as `blanks`, and the page asks again with that number.
 */
export async function releaseTest(
  slug: string,
  input: { testId: string; action: ReleaseAction; confirmedBlanks?: number },
): Promise<ReleaseResult> {
  if (!isUuid(input.testId)) return { ok: false, error: words.notYours };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  if (input.action === "publish" || input.action === "publish_and_share") {
    const { data: blanks, error: countError } = await actor.supabase.rpc("test_blanks", { p_test: input.testId });
    if (countError) return refusal(countError, "count blanks");
    const missing = Number(blanks ?? 0);
    if (missing > 0 && missing !== input.confirmedBlanks) {
      return { ok: false, error: words.gapsChanged(missing), blanks: missing };
    }
  }
  const stamp = new Date().toISOString();
  const change: { published_at?: string | null; shared_with_parents_at?: string | null } =
    input.action === "publish"
      ? { published_at: stamp }
      : input.action === "share"
        ? { shared_with_parents_at: stamp }
        : input.action === "unpublish"
          ? { published_at: null }
          : input.action === "unshare"
            ? { shared_with_parents_at: null }
            : { published_at: stamp, shared_with_parents_at: stamp };
  const { data, error } = await actor.supabase
    .from("assessments")
    .update(change)
    .eq("school_id", actor.schoolId)
    .eq("id", input.testId)
    .select("id");
  if (error) return refusal(error, input.action);
  if (!data || data.length === 0) return { ok: false, error: words.notYours };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "assessment",
    entityId: input.testId,
    action: `assessment.${input.action}`,
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Deletes a test that was never published, its marks with it (Harsh, 22
 * December 2026, audit F-268, pick c). The database decides (delete_test()):
 * only the test's own teacher, and never a test that was published, even if
 * unpublished since. Answers how many marks (a number or absent) went.
 */
export async function deleteTest(slug: string, input: { testId: string }): Promise<{ ok: true; marks: number } | { ok: false; error: string }> {
  if (!isUuid(input.testId)) return { ok: false, error: words.notYours };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;
  const { data, error } = await actor.supabase.rpc("delete_test", { p_test: input.testId });
  if (error) return refusal(error, "delete");
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "assessment",
    entityId: input.testId,
    action: "assessment.delete",
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, marks: data ?? 0 };
}
