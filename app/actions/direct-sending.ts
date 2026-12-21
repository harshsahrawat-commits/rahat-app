"use server";

/**
 * The principal's switch for Rahat's messages to families (audit F-044,
 * Harsh's answer (a) of 5 December 2026), pressed from the "Rahat to
 * families" tile on her Home and the admin's: Turn off stops everything Rahat
 * tells a family on its own, so every note waits for its writer's tap and
 * every attendance line for the Class teacher's; Turn on starts it again.
 *
 * The person is fetched again from Supabase Auth (staffForAction), and the
 * database decides who may press it and refuses Turn on while a "Shouldn't
 * have gone" stop holds (switch_direct_sending(), migration 20261222080000,
 * with a line in the ledger); this puts its refusals into words.
 */

import { revalidatePath } from "next/cache";
import { staffForAction } from "@/lib/school/staff-actor";
import { DIRECT_SENDING_WORDS as W, switchDirectSending } from "@/lib/memory/direct-sending";

const SIGN_IN = "Sign in again to change this.";

export async function setDirectSending(slug: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (typeof on !== "boolean") return { ok: false, error: W.refused.try_again };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? SIGN_IN : gate.refusal === "not_staff" ? W.refused.not_yours : W.refused.try_again };
  const result = await switchDirectSending(gate.actor.supabase, gate.actor.schoolId, on);
  if (!result.ok) return { ok: false, error: W.refused[result.refusal] };
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
