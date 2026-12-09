"use server";

/**
 * Answering a card Rahat raised because the calendar changed under a substitution
 * (docs/recheck.md): Call off or Keep while the day is closed, Put back or
 * Leave it off once the closure is taken back.
 *
 * The action re-reads who is asking (staffForAction, which asks Supabase
 * Auth again) and writes through the person's own session to
 * answer_recheck() (migration 20261121150000), which checks again that they
 * arrange cover for the lesson, that the card is still open and that what it
 * asks still holds, calls the cover off with its own reason or puts it back
 * through confirm_cover(), and records the answer in the events ledger.
 * Its refusals are put into words in app/[school]/cover/refusals.ts.
 */

import { revalidatePath } from "next/cache";
import { coverCopy } from "@/app/[school]/cover/copy";
import { recheckRefusalWords } from "@/app/[school]/cover/refusals";
import { staffForAction } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { DEFAULT_TERMS } from "@/lib/terms";

const COPY = coverCopy(DEFAULT_TERMS);
const E = COPY.errors;

export type RecheckChoice = "call_off" | "put_back" | "keep";
export type RecheckResult = { ok: true } | { ok: false; error: string };

const CHOICES: readonly RecheckChoice[] = ["call_off", "put_back", "keep"];

export async function answerRecheck(slug: string, cardId: string, choice: RecheckChoice): Promise<RecheckResult> {
  if (!isUuid(cardId) || !CHOICES.includes(choice)) return { ok: false, error: E.stale };
  const actor = await staffForAction(slug);
  if (!actor.ok) return { ok: false, error: actor.refusal === "sign_in" ? E.signIn : actor.refusal === "not_staff" ? E.notStaff : E.tryAgain };
  const { error } = await actor.actor.supabase.rpc("answer_recheck", { p_card: cardId, p_choice: choice });
  if (error) {
    if (!error.hint) console.error("[recheck] answer_recheck failed:", error.code, error.message);
    return { ok: false, error: recheckRefusalWords(error, E, COPY.recheck.closed) };
  }
  // The card leaves "Waiting for you" and the bell; a cover called off or put back changes the Cover page, the calendars and the cover news.
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
