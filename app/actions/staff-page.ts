"use server";

/**
 * Part B of a staff member's page (the memory page plan, task P5; Harsh's
 * decision 4 of 14 December 2026): she deletes one of her own "What Rahat has
 * learned" lines, and it never comes back. The database holds the rule
 * (staff_pattern_delete(), migration 20261214040000): only she deletes one of
 * her lines, not the admin, the principal or a colleague, and a line already
 * gone is refused. The school comes from the address.
 */

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { LEARNED_WORDS } from "@/lib/staff-page/learned-words";

export type DeleteLineResult = { ok: true } | { ok: false; error: string };

/** Deletes one of her own Part B lines for good. */
export async function deleteLearnedLine(slug: string, lineId: string): Promise<DeleteLineResult> {
  const gate = await staffForAction(slug);
  if (!gate.ok || !isUuid(lineId)) return { ok: false, error: LEARNED_WORDS.deleteFailed };
  const { error } = await gate.actor.supabase.rpc("staff_pattern_delete", { p_pattern: lineId });
  if (error) {
    console.error("[staff page] staff_pattern_delete failed:", error.code, error.hint ?? "");
    return { ok: false, error: LEARNED_WORDS.deleteFailed };
  }
  revalidatePath("/[school]/staff/[staffId]", "page");
  return { ok: true };
}
