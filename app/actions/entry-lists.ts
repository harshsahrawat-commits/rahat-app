"use server";

/**
 * The entry-level lists (docs/admissions.md, step 16): build an entry Class's
 * first list, publish it, and confirm or separate twins. Whoever holds "admit
 * children" (pupils.admit) does each; the admin only sees, as for
 * applications and claims (the owner, 5 October 2026). The database holds the
 * rules (build_entry_list, publish_entry_list, confirm_entry_twins and
 * separate_entry_twins, migration 20261007120000) and says why it refuses; a
 * refusal arrives here in plain words. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { listsCopy } from "@/app/[school]/admissions/entry-level/lists/copy";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = listsCopy(DEFAULT_TERMS).errors;

export type ListResult = { ok: true } | { ok: false; error: string };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** Whoever holds "admit children" in the school from the address; not the admin, who only sees. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

const HINTS: Record<string, string> = {
  entry_lists_not_allowed: words.notAllowed,
  entry_list_class_unknown: words.gone,
  entry_list_unchecked: words.unchecked,
  entry_list_published: words.published,
  entry_list_changed: words.changed,
  entry_list_forms_open: words.formsOpen,
  entry_list_draw_pending: words.drawPending,
  entry_list_stale: words.stale,
  entry_list_twins_apart: words.twinsApart,
  entry_twins_invalid: words.twinsInvalid,
  entry_twins_drawn: words.twinsDrawn,
};

function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  if (error.hint && HINTS[error.hint]) return { ok: false, error: HINTS[error.hint]! };
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error(`[entry-lists] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** Builds (or builds again) a Class's draft first list from the checked points and groups. */
export async function buildList(slug: string, schemeId: string, classLevelId: string): Promise<ListResult> {
  if (!isUuid(schemeId) || !isUuid(classLevelId)) return { ok: false, error: words.gone };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("build_entry_list", { p_scheme_id: schemeId, p_class_level_id: classLevelId });
  if (error) return refusal(error, "build");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Publishes the draft the page showed (`seen` is its built time), and fixes it. */
export async function publishList(slug: string, listId: string, seen: string): Promise<ListResult> {
  if (!isUuid(listId) || !seen) return { ok: false, error: words.changed };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("publish_entry_list", { p_list_id: listId, p_seen: seen });
  if (error) return refusal(error, "publish");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Confirms two to four applications as twins (or triplets). */
export async function confirmTwins(slug: string, applicationIds: string[]): Promise<ListResult> {
  if (applicationIds.length < 2 || applicationIds.length > 4 || !applicationIds.every(isUuid)) return { ok: false, error: words.twinsInvalid };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("confirm_entry_twins", { p_application_ids: applicationIds });
  if (error) return refusal(error, "confirm twins");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Undoes a set of twins, while their Class's list is not published. */
export async function separateTwins(slug: string, twinSet: string): Promise<ListResult> {
  if (!isUuid(twinSet)) return { ok: false, error: words.twinsInvalid };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("separate_entry_twins", { p_twin_set: twinSet });
  if (error) return refusal(error, "separate twins");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
