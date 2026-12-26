"use server";

/**
 * Remarks (step 1's remarks flow; docs/school-architecture.md, "Remarks are
 * permanent once shared"). A teacher writes remarks about each child she
 * teaches or looks after, for the next parent-teacher meeting, in her own
 * words (the owner, 30 October 2026: no drafting by Rahat), as many in one
 * subject as she likes through the term, each with the day she wrote it
 * (Harsh, 5 December 2026, audit F-267), and changes or deletes each until the
 * child's Class teacher shares the meeting's remarks; from then they are kept
 * as they were.
 *
 * The database holds every rule (migrations 20261030130000 and
 * 20261223025000): who writes about which child, a subject only one the
 * writer teaches the child, the length, permanence once shared, and that only
 * the Section's Class teacher shares. The checks here come first
 * only so a refusal arrives in plain words; the place-in-class check (#96)
 * is the one rule of this file's own.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { REMARK_MAX, REMARKS_COPY } from "@/app/[school]/remarks/copy";
import { findRankPhrase } from "@/lib/remarks/place-in-class";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

const words = REMARKS_COPY.refusals;

export type RemarkResult = { ok: true } | { ok: false; error: string };

/**
 * savedAs: a Save sent again with the key of a remark already written, with
 * other words (#1638). Rahat kept the remark as it was written and saved
 * nothing; the box keeps the words for her to save as a new remark or copy
 * into that one (part 56's review of #1763).
 */
export type SaveRemarkResult = RemarkResult | { ok: false; error: string; savedAs: string };

/** The person, in the school of the address, or why not. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "try_again" ? words.tryAgain : result.refusal === "sign_in" ? words.signIn : words.notYours };
}

/** The database's refusals, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  switch (error.hint) {
    case "remark_not_staff":
    case "remark_out_of_reach":
      return { ok: false, error: words.notYours };
    case "remark_body":
      return { ok: false, error: words.tooLong };
    case "remark_subject":
      return { ok: false, error: words.subject };
    case "remark_not_yours":
      return { ok: false, error: words.notYourRemark };
    case "remark_shared":
      return { ok: false, error: words.shared };
    case "remark_not_class_teacher":
      return { ok: false, error: words.notClassTeacher };
    case "report_card_term":
      return { ok: false, error: words.cardTerm };
  }
  if (error.code === "42501") return { ok: false, error: words.notYours };
  console.error(`[remarks] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** The words as typed, checked, or the first thing wrong with them. */
function checkBody(body: string): { ok: true; value: string } | { ok: false; error: string } {
  const value = body.trim();
  if (value === "") return { ok: false, error: words.empty };
  if (value.length > REMARK_MAX) return { ok: false, error: words.tooLong };
  const rank = findRankPhrase(value);
  if (rank) return { ok: false, error: words.rank(rank) };
  return { ok: true, value };
}

export type RemarkInput = {
  /** The screen's own key for a new remark, so a repeated Save writes one. */
  key: string;
  studentId: string;
  /** The subject the writer teaches the child; null for a remark about the child as a whole. */
  subjectId: string | null;
  /** The writer's open remark being changed; null for a new one. */
  remarkId: string | null;
  body: string;
};

/**
 * Writes a new remark, or changes the writer's own open one. A new remark's
 * key may be one Rahat already knows: the box sends again the key of a Save
 * whose answer was lost on the way back (#1638), and write_remark() then
 * answers the remark it wrote that time without saving anything. So the
 * words it holds are read back: the same words are saved; others are not,
 * and the answer says so and names the remark (savedAs).
 */
export async function saveRemark(slug: string, input: RemarkInput): Promise<SaveRemarkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase, schoolId } = g.actor;
  if (!isUuid(input.studentId) || (input.subjectId !== null && !isUuid(input.subjectId))) return { ok: false, error: words.notYours };
  if (input.remarkId !== null ? !isUuid(input.remarkId) : !isUuid(input.key)) return { ok: false, error: words.couldntSave };
  const body = checkBody(input.body);
  if (!body.ok) return body;

  if (input.remarkId !== null) {
    const { error } = await supabase.rpc("change_remark", { p_remark: input.remarkId, p_body: body.value });
    if (error) return refusal(error, "change_remark");
    revalidatePath("/[school]", "layout");
    return { ok: true };
  }

  const { data: written, error } = await supabase.rpc("write_remark", {
    s: schoolId,
    p_key: input.key,
    p_student: input.studentId,
    // The generated types call every argument a string; the function
    // takes null for a remark about the child as a whole.
    p_subject: input.subjectId as string,
    p_body: body.value,
  });
  if (error) return refusal(error, "write_remark");
  revalidatePath("/[school]", "layout");
  if (typeof written !== "string") return { ok: true };
  const { data: kept, error: readError } = await supabase.from("remarks").select("body").eq("school_id", schoolId).eq("id", written).maybeSingle();
  if (readError) {
    // Saving again is safe: the same key finds the same remark, and its words are read again.
    console.error("[remarks] reading back a written remark failed:", readError);
    return { ok: false, error: words.couldntSave };
  }
  if (kept && kept.body !== body.value) return { ok: false, error: words.savedBefore, savedAs: written };
  return { ok: true };
}

/**
 * The writer's own remarks about the child not shared yet, in every subject,
 * with when they were read (the server's clock). The remark box asks after a
 * save or a delete, so unsaved words waiting for one shared from another
 * computer in the meantime are shown to her and Save never leads there
 * (#1647). Nothing to lean on (ok: false) when it can't be read; the box then
 * goes by what its page knew.
 */
export async function openRemarksAbout(slug: string, studentId: string): Promise<{ ok: true; open: string[]; at: number } | { ok: false }> {
  if (!isUuid(studentId)) return { ok: false };
  const g = await gate(slug);
  if (!g.ok) return { ok: false };
  const { supabase, schoolId, staffId } = g.actor;
  const at = Date.now();
  const { data, error } = await supabase
    .from("remarks")
    .select("id")
    .eq("school_id", schoolId)
    .eq("student_id", studentId)
    .eq("writer_staff_id", staffId)
    .is("shared_at", null);
  if (error) {
    console.error("[remarks] open remarks read failed:", error);
    return { ok: false };
  }
  return { ok: true, open: (data ?? []).map((r) => r.id), at };
}

/** Deletes the writer's own remark before it is shared. */
export async function deleteRemark(slug: string, remarkId: string): Promise<RemarkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(remarkId)) return { ok: false, error: words.notYourRemark };
  const { error } = await g.actor.supabase.rpc("delete_remark", { p_remark: remarkId });
  if (error) return refusal(error, "delete_remark");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * After the parent-teacher meeting, the Class teacher shares every open
 * remark about the children of her Section, by every writer, and, in the same
 * tap, shows the families the term's issued report cards (pull request 11,
 * part c; share_with_families()). Without a term only the remarks go. Answers
 * how many remarks and cards were shared.
 */
export async function shareWithFamilies(
  slug: string,
  sectionId: string,
  termId: string | null,
): Promise<{ ok: true; shared: number; shown: number } | { ok: false; error: string }> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(sectionId)) return { ok: false, error: words.notClassTeacher };
  if (termId !== null && !isUuid(termId)) return { ok: false, error: words.cardTerm };
  const { data, error } = await g.actor.supabase.rpc(
    "share_with_families",
    termId === null ? { p_section: sectionId } : { p_section: sectionId, p_term: termId },
  );
  if (error) return refusal(error, "share_with_families");
  const [counts] = data ?? [];
  revalidatePath("/[school]", "layout");
  return { ok: true, shared: counts?.shared_remarks ?? 0, shown: counts?.shown_cards ?? 0 };
}
