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
import { remarkTidyEnabled } from "@/lib/feature-flags";
import { createRateLimiter } from "@/lib/rate-limit";
import { findRankPhrase } from "@/lib/remarks/place-in-class";
import { tidyRemarkWith } from "@/lib/remarks/tidy";
import { isUuid } from "@/lib/school/sessions";
import { codesForChild, staffForAction, type StaffActor } from "@/lib/school/staff-actor";

const words = REMARKS_COPY.refusals;

export type RemarkResult = { ok: true } | { ok: false; error: string };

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

/** Writes a new remark, or changes the writer's own open one. */
export async function saveRemark(slug: string, input: RemarkInput): Promise<RemarkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase, schoolId } = g.actor;
  if (!isUuid(input.studentId) || (input.subjectId !== null && !isUuid(input.subjectId))) return { ok: false, error: words.notYours };
  if (input.remarkId !== null ? !isUuid(input.remarkId) : !isUuid(input.key)) return { ok: false, error: words.couldntSave };
  const body = checkBody(input.body);
  if (!body.ok) return body;

  const { error } =
    input.remarkId !== null
      ? await supabase.rpc("change_remark", { p_remark: input.remarkId, p_body: body.value })
      : await supabase.rpc("write_remark", {
          s: schoolId,
          p_key: input.key,
          p_student: input.studentId,
          // The generated types call every argument a string; the function
          // takes null for a remark about the child as a whole.
          p_subject: input.subjectId as string,
          p_body: body.value,
        });
  if (error) return refusal(error, input.remarkId !== null ? "change_remark" : "write_remark");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Each call costs money: a teacher tidying by hand stays far below this. */
const tidies = createRateLimiter({ windowMs: 10 * 60_000, max: 30 });

/**
 * The teacher's words with their grammar and language tidied (the owner, 5
 * December 2026, audit F-074), for them to compare and choose. Saves nothing:
 * their words change only if they take the answer and then press Save.
 */
export async function tidyRemark(
  slug: string,
  input: { studentId: string; body: string },
): Promise<{ ok: true; tidied: string | null } | { ok: false; error: string }> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const { supabase, schoolId, staffId } = g.actor;
  if (!remarkTidyEnabled()) return { ok: false, error: words.couldntTidy };
  if (!isUuid(input.studentId)) return { ok: false, error: words.notYours };
  const own = input.body.trim();
  if (own === "") return { ok: false, error: words.empty };
  if (own.length > REMARK_MAX) return { ok: false, error: words.tooLong };
  try {
    if (!(await codesForChild(g.actor, input.studentId)).includes("remarks.write")) return { ok: false, error: words.notYours };
    const { data: child, error } = await supabase.from("students").select("full_name").eq("school_id", schoolId).eq("id", input.studentId).maybeSingle();
    if (error || !child) return { ok: false, error: words.couldntTidy };
    if (!tidies.check(staffId).ok) return { ok: false, error: words.tidyOften };
    const result = await tidyRemarkWith(own, [child.full_name]);
    if (result.kind === "unchanged") return { ok: true, tidied: null };
    if (result.kind === "refused" || result.text.length > REMARK_MAX) return { ok: false, error: words.tidyChanged };
    return { ok: true, tidied: result.text };
  } catch (e) {
    // The kind of failure only: the error could repeat the remark.
    console.error("[remarks] tidy failed:", e instanceof Error ? e.name : "unknown");
    return { ok: false, error: words.couldntTidy };
  }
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
