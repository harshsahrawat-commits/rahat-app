/**
 * Finishing a hand-over of a school's admin account (audit F-039; review of
 * #1571, finding 5). hand_on_admin_account() changes the records in one
 * transaction (migration 20261223150000); what follows is Rahat's server's,
 * because only the admin API can move a sign-in and only the server holds the
 * Supermemory key. It comes in two steps, each written in the ledger once done
 * (admin_hand_on_finished()):
 *
 * - the sign-in (finishSignIn): the account's sessions end, its address moves
 *   to the next person's unless it already has, sessions end again, and both
 *   addresses are told;
 * - the copies (removeCopies): the person before's diary copies are removed
 *   from Supermemory by their ids. Never the whole space: the account keeps
 *   its sign-in, so the next person's own diary is written to the same space.
 *
 * The action (app/actions/admin-hand-on.ts) runs both straight after the
 * database; a press of Hand on again with the same address runs what is left;
 * Rahat's clock (./hand-on-clock.ts) runs what nobody finished. Each step may
 * run twice: the address moves only when it differs, and a copy already gone
 * counts as removed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendAdminHandOn } from "@/lib/email/admin-hand-on";
import { diaryNamespace, type MemoryCopy } from "@/lib/memory/copy.mjs";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

export type SignInToFinish = {
  handOver: number;
  /** The account's sign-in, which stays the same account. */
  userId: string;
  school: string;
  /** Who handed it on, as the notes name them. */
  by: string;
  previousName: string;
  previousEmail: string | null;
  nextName: string;
  nextEmail: string;
};

export type SignInFinished =
  | { ok: true; told: { before: boolean; next: boolean } }
  /** taken: another sign-in holds the next person's address; not_moved: try again later. */
  | { ok: false; reason: "taken" | "not_moved" };

/** Moves the sign-in to the next person, ends every session before and after, tells both addresses, and writes the step as done. */
export async function finishSignIn(admin: Db, h: SignInToFinish, send = sendAdminHandOn): Promise<SignInFinished> {
  const ended = await admin.rpc("auth_end_sessions", { target: h.userId });
  if (ended.error) {
    console.error("[admin-hand-on] auth_end_sessions failed:", ended.error.code, ended.error.message);
    return { ok: false, reason: "not_moved" };
  }
  // A press again, or the clock, after the address already moved: it is not
  // moved a second time, and the rest still runs. The admin API answers its
  // own refusals and throws on anything else (a lost connection).
  try {
    const held = await admin.auth.admin.getUserById(h.userId);
    if (held.error || !held.data.user) {
      console.error("[admin-hand-on] reading the sign-in failed:", held.error?.code ?? "no user");
      return { ok: false, reason: "not_moved" };
    }
    if ((held.data.user.email ?? "").toLowerCase() !== h.nextEmail) {
      // Applied at once, with no confirmation email.
      const moved = await admin.auth.admin.updateUserById(h.userId, { email: h.nextEmail, email_confirm: true });
      if (moved.error) {
        // Another sign-in took the address since the database checked it.
        if (moved.error.code === "email_exists") return { ok: false, reason: "taken" };
        console.error("[admin-hand-on] moving the sign-in failed:", moved.error.code, moved.error.message);
        return { ok: false, reason: "not_moved" };
      }
    }
  } catch (e) {
    console.error("[admin-hand-on] the admin API failed:", e instanceof Error ? e.message : "unknown");
    return { ok: false, reason: "not_moved" };
  }
  // Every session ended a moment ago, and the old address no longer signs in,
  // so a failure here is only logged.
  const endedAgain = await admin.rpc("auth_end_sessions", { target: h.userId });
  if (endedAgain.error) console.error("[admin-hand-on] ending sessions after the move failed:", endedAgain.error.code, endedAgain.error.message);

  const sent = await send({
    school: h.school,
    by: h.by,
    previousName: h.previousName,
    previousEmail: h.previousEmail,
    nextName: h.nextName,
    nextEmail: h.nextEmail,
  });
  // Written after the notes were tried, so a stop before it sends them again
  // rather than never; a note that did not go is reported, not retried.
  const recorded = await admin.rpc("admin_hand_on_finished", { p_hand_over: h.handOver, p_step: "signed_in" });
  if (recorded.error) console.error("[admin-hand-on] recording the sign-in as finished failed:", recorded.error.code, recorded.error.message);
  // An account with no address before had nobody to tell.
  return { ok: true, told: { before: sent.before === null || sent.before.ok, next: sent.next.ok } };
}

export type CopiesToRemove = { handOver: number; schoolId: string; userId: string; copies: readonly string[] };

/**
 * Removes the person before's diary copies from Supermemory and writes the
 * step as done: "removed", "none" when there were none, or "left" when they
 * stay for the clock's next run (no Supermemory key here, or it refused).
 */
export async function removeCopies(admin: Db, copy: MemoryCopy | null, h: CopiesToRemove): Promise<"removed" | "none" | "left"> {
  if (h.copies.length === 0) return "none";
  if (!copy) return "left";
  if (!(await copy.remove(diaryNamespace(h.schoolId, "staff", h.userId), [...h.copies]))) return "left";
  const recorded = await admin.rpc("admin_hand_on_finished", { p_hand_over: h.handOver, p_step: "copies" });
  // Not written: the clock removes them again, and copies already gone count as removed.
  if (recorded.error) console.error("[admin-hand-on] recording the copies as removed failed:", recorded.error.code, recorded.error.message);
  return "removed";
}
