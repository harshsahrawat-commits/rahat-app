"use server";

/**
 * The admin's Change and Drop on a leaver's "Working files" (F-068; L17c of
 * docs/leaving-plan.md, Part 11): send one of her working files with another
 * part of her work, or with no part so it goes as before
 * (change_file_part()), and keep a passage Rahat found from going to another
 * part's holder, or let it go again (drop_file_piece()). Both work up to the
 * end of her last day, for the admin alone; the database decides that, and
 * whether the part is one of hers (migration 20261213110000).
 *
 * Every action re-checks who is asking and calls through the person's own
 * session, so the database's own gates still decide. The school comes from
 * the address (#34).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { WORKING_FILES_WORDS as words } from "@/lib/leaving/working-files";
import { isUuid } from "@/lib/school/sessions";

type Result = { ok: true } | { ok: false; error: string };
type DbError = { code?: string; hint?: string | null };

/** The database's refusal in words. */
function refusal(error: DbError, what: string): string {
  if (error.hint === "files_not_admin" || error.code === "42501") return words.notAdmin;
  if (error.hint === "files_not_leaving") return words.notLeaving;
  if (error.hint === "files_not_her_part") return words.notHerPart;
  console.error(`[working-files] ${what} failed:`, error);
  return words.tryAgain;
}

/** For the admin: the part one of a leaver's files goes with, or none (part and ref both null: as before). */
export async function changeFilePart(
  slug: string,
  input: { staffId: string; documentId: string; part: string | null; ref: string | null },
): Promise<Result> {
  const partOk = input?.part === null ? input.ref === null : typeof input?.part === "string" && /^[a-z_]+$/.test(input.part) && isUuid(input.ref);
  if (!isUuid(input?.staffId) || !isUuid(input?.documentId) || !partOk) return { ok: false, error: words.tryAgain };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { error } = await gate.actor.supabase.rpc("change_file_part", {
    p_school: gate.actor.schoolId,
    p_document: input.documentId.toLowerCase(),
    p_part: input.part,
    p_ref: input.ref ? input.ref.toLowerCase() : null,
  });
  if (error) return { ok: false, error: refusal(error, "change_file_part") };
  revalidatePath(`/${slug}/admin/staff/${input.staffId.toLowerCase()}`);
  return { ok: true };
}

/** For the admin: keep a passage Rahat found from going (drop), or let it go again. */
export async function dropFilePiece(slug: string, input: { staffId: string; pieceId: string; drop: boolean }): Promise<Result> {
  if (!isUuid(input?.staffId) || !isUuid(input?.pieceId) || typeof input.drop !== "boolean") return { ok: false, error: words.tryAgain };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { error } = await gate.actor.supabase.rpc("drop_file_piece", {
    p_school: gate.actor.schoolId,
    p_piece: input.pieceId.toLowerCase(),
    p_drop: input.drop,
  });
  if (error) return { ok: false, error: refusal(error, "drop_file_piece") };
  revalidatePath(`/${slug}/admin/staff/${input.staffId.toLowerCase()}`);
  return { ok: true };
}
