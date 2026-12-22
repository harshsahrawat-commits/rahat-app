"use server";

/**
 * Clearing an item from "For your information" (lib/waiting/information.ts;
 * Q4, the owner, 27 October 2026): the person says they have seen it, and it
 * leaves their home page and their bell for good. Only their own list
 * changes: cleared_items is read and written by each person alone, at a
 * school they belong to (migration 20261027120000), and a clear is never
 * undone. Clearing the same item twice is no error. The school comes from the
 * address (#34).
 */

import { revalidatePath } from "next/cache";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { staffForAction } from "@/lib/school/staff-actor";
import type { SetupResult } from "@/lib/school/setup-result";

const CLEAR_COPY = {
  signIn: "Your sign-in has ended. Sign in again, then clear it.",
  notAllowed: "This isn't a school you work at.",
  invalid: "Couldn't clear that item. Reload the page and try again.",
} as const;

/** The shape cleared_items accepts (cleared_items_key_check): 1 to 200 characters, no spaces. */
function validKey(key: unknown): key is string {
  return typeof key === "string" && key.length >= 1 && key.length <= 200 && !/\s/.test(key);
}

/** Clears one item for the signed-in person at the school in the address. */
export async function clearItem(slug: string, key: string): Promise<SetupResult> {
  if (!validKey(key)) return { ok: false, error: CLEAR_COPY.invalid };
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "sign_in" ? CLEAR_COPY.signIn : g.refusal === "not_staff" ? CLEAR_COPY.notAllowed : COULDNT_REACH };
  const { supabase, schoolId } = g.actor;

  // The person is the row's owner by default (user_id = auth.uid()).
  const { error } = await supabase.from("cleared_items").insert({ school_id: schoolId, item_key: key });
  // 23505: already cleared, perhaps in another tab.
  if (error && error.code !== "23505") {
    if (error.code === "42501") return { ok: false, error: CLEAR_COPY.notAllowed };
    console.error("[cleared-items] clear failed:", error);
    return { ok: false, error: COULDNT_REACH };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
