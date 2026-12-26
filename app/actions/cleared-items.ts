"use server";

/**
 * Clearing an item from "For your information" (lib/waiting/information.ts;
 * Q4, the owner, 27 October 2026), or all of them at once (Clear all, 22
 * December 2026): the person says they have seen it, and it
 * leaves their home page and their bell for good. Only their own list
 * changes: cleared_items is read and written by each person alone, at a
 * school they belong to (migration 20261027120000), and a clear is never
 * undone. Clearing the same item twice is no error. The school comes from the
 * address (#34).
 */

import { revalidatePath } from "next/cache";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { staffForAction, type StaffRefusal } from "@/lib/school/staff-actor";
import type { SetupResult } from "@/lib/school/setup-result";
import { CLEAR_ALL_MAX } from "@/lib/waiting/clear-all";

const CLEAR_COPY = {
  signIn: "Your sign-in has ended. Sign in again, then clear it.",
  notAllowed: "This isn't a school you work at.",
  invalid: "Couldn't clear that item. Reload the page and try again.",
  invalidAll: "Couldn't clear them. Reload the page and try again.",
} as const;

/** The shape cleared_items accepts (cleared_items_key_check): 1 to 200 characters, no spaces. */
function validKey(key: unknown): key is string {
  return typeof key === "string" && key.length >= 1 && key.length <= 200 && !/\s/.test(key);
}

/** Why this person cannot clear here, in words. */
function refusal(why: StaffRefusal): string {
  if (why === "sign_in") return CLEAR_COPY.signIn;
  return why === "not_staff" ? CLEAR_COPY.notAllowed : COULDNT_REACH;
}

/** Clears one item for the signed-in person at the school in the address. */
export async function clearItem(slug: string, key: string): Promise<SetupResult> {
  if (!validKey(key)) return { ok: false, error: CLEAR_COPY.invalid };
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: refusal(g.refusal) };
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

/**
 * Clear all: clears each of these for the signed-in person, or none of them.
 * One already cleared, perhaps in another tab, is passed over, so it never
 * stops the rest.
 */
export async function clearItems(slug: string, keys: string[]): Promise<SetupResult> {
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > CLEAR_ALL_MAX || !keys.every(validKey)) return { ok: false, error: CLEAR_COPY.invalidAll };
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: refusal(g.refusal) };
  const { supabase, schoolId } = g.actor;

  const { error } = await supabase
    .from("cleared_items")
    .upsert(keys.map((key) => ({ school_id: schoolId, item_key: key })), { onConflict: "user_id,school_id,item_key", ignoreDuplicates: true });
  if (error) {
    if (error.code === "42501") return { ok: false, error: CLEAR_COPY.notAllowed };
    console.error("[cleared-items] clear all failed:", error);
    return { ok: false, error: COULDNT_REACH };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
