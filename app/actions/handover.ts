"use server";

/**
 * A leaver writes the note for one part of her handover package (L16b of
 * docs/leaving-plan.md, Part 10). The database decides whether she may:
 * only a member of staff whose last day is saved, up to the end of that day,
 * and only for a part of her own work (write_handover_note(), migration
 * 20261211230000). Its refusal is put in words.
 */

import { revalidatePath } from "next/cache";
import { noteRefusal, type PartKind } from "@/lib/leaving/handover-package";
import { HANDOVER_WORDS as W } from "@/lib/leaving/handover-package";
import { staffForAction } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";

const PARTS: readonly PartKind[] = ["group", "class_teacher", "head", "job"];

export async function writeHandoverNote(slug: string, input: { part: PartKind; ref: string; body: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input || !PARTS.includes(input.part) || !isUuid(input.ref) || typeof input.body !== "string") return { ok: false, error: W.errors.tryAgain };
  // Sent trimmed: the database's btrim() takes off spaces only, so a note of blank lines would count as a note.
  if (input.body.trim().length > 2000) return { ok: false, error: W.errors.tooLong };
  const at = await staffForAction(slug);
  if (!at.ok) return { ok: false, error: W.errors.tryAgain };
  const { supabase, schoolId, staffId } = at.actor;
  const { error } = await supabase.rpc("write_handover_note", { p_school: schoolId, p_part: input.part, p_ref: input.ref.toLowerCase(), p_body: input.body.trim() });
  if (error) {
    if (!error.hint?.startsWith("handover_")) console.error("[handover] write_handover_note failed:", error);
    return { ok: false, error: noteRefusal(error.hint) };
  }
  revalidatePath(`/${slug}/handover/${staffId}`);
  revalidatePath(`/${slug}`);
  return { ok: true };
}
