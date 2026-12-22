/**
 * Finishing a hand-over of a school's admin account (audit F-039; reviews of
 * #1571). hand_on_admin_account() does the whole database side in one
 * transaction (migration 20261223150000): the records, the erasing, and the
 * sign-in itself, which moves to the next person's address with every session
 * ended. What is left needs what only Rahat's server holds, the email and
 * Supermemory keys, and each step done is written in the ledger
 * (admin_hand_on_finished()):
 *
 * - the notes (tellAddresses): the next person's address is told where to sign
 *   in (step 'told_next'), and the address before why it no longer opens the
 *   account (step 'told_before'). A step is written only once its email has
 *   gone, so a note that did not go is tried again by Rahat's clock. Each note
 *   carries a key of its own (Resend's idempotency key), so one sent whose step
 *   was never written is not sent a second time within a day;
 * - the copies (removeCopies): the person before's diary copies are removed
 *   from Supermemory by their ids. Never the whole space: the account keeps its
 *   sign-in, so the next person's own diary is written to the same space.
 *
 * The action (app/actions/admin-hand-on.ts) sends the notes before answering
 * and removes the copies after; Rahat's clock (./hand-on-clock.ts) runs, after
 * fifteen minutes, every step not yet written. Each step may run twice: a note
 * by its key, a copy already gone counts as removed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendHandedOnFrom, sendHandedOnTo } from "@/lib/email/admin-hand-on";
import type { SendEmailResult } from "@/lib/email/resend";
import { diaryNamespace, type MemoryCopy } from "@/lib/memory/copy.mjs";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

export type HandOverNotes = {
  handOver: number;
  schoolId: string;
  /** The school's name, as the notes say it. */
  school: string;
  /** Who handed it on, as the notes name them. */
  by: string;
  previousName: string;
  previousEmail: string | null;
  nextName: string;
  nextEmail: string;
};

/** told: the email went and its step is written (or the step failed to write and the clock sends it again under its key); failed: it did not go, try again; skipped: this copy of Rahat sends no email; none: nobody to tell. */
export type Told = "told" | "failed" | "skipped" | "none";

export type Senders = { to: typeof sendHandedOnTo; from: typeof sendHandedOnFrom };
const SENDERS: Senders = { to: sendHandedOnTo, from: sendHandedOnFrom };

/** The key of one note of one hand-over: the same note tried again is the same email. */
export function noteKey(h: Pick<HandOverNotes, "schoolId" | "handOver">, which: "next" | "before"): string {
  return `rahat-admin-hand-on-${h.schoolId}-${h.handOver}-${which}`;
}

async function record(admin: Db, handOver: number, step: "told_next" | "told_before" | "copies"): Promise<void> {
  const recorded = await admin.rpc("admin_hand_on_finished", { p_hand_over: handOver, p_step: step });
  // Not written: the clock does the step again, a note under the same key.
  if (recorded.error) console.error(`[admin-hand-on] recording ${step} failed:`, recorded.error.code, recorded.error.message);
}

function toldBy(sent: SendEmailResult): Told {
  if (sent.ok) return "told";
  return sent.skipped ? "skipped" : "failed";
}

/** Sends the notes asked for and writes each step once its email has gone. */
export async function tellAddresses(
  admin: Db,
  h: HandOverNotes,
  which: { next: boolean; before: boolean },
  send: Senders = SENDERS,
): Promise<{ next: Told; before: Told }> {
  const note = { school: h.school, by: h.by, previousName: h.previousName, nextName: h.nextName, nextEmail: h.nextEmail };
  let next: Told = "none";
  if (which.next) {
    next = toldBy(await send.to(note, noteKey(h, "next")));
    if (next === "told") await record(admin, h.handOver, "told_next");
  }
  let before: Told = "none";
  if (which.before && h.previousEmail) {
    before = toldBy(await send.from({ ...note, previousEmail: h.previousEmail }, noteKey(h, "before")));
    if (before === "told") await record(admin, h.handOver, "told_before");
  }
  return { next, before };
}

export type CopiesToRemove = { handOver: number; schoolId: string; userId: string; copies: readonly string[] };

/**
 * Removes the person before's diary copies from Supermemory: "removed", "none"
 * when there were none, or "left" when they stay for the clock's next run (no
 * Supermemory key here, or it refused). With `record`, a removal is written as
 * the step done; the action removes without writing it, because a copy whose
 * sending was under way when the account was handed on may still land in the
 * space, and the clock removes them again fifteen minutes later and writes it.
 */
export async function removeCopies(
  admin: Db,
  copy: MemoryCopy | null,
  h: CopiesToRemove,
  options: { record: boolean },
): Promise<"removed" | "none" | "left"> {
  if (h.copies.length === 0) return "none";
  if (!copy) return "left";
  if (!(await copy.remove(diaryNamespace(h.schoolId, "staff", h.userId), [...h.copies]))) return "left";
  if (options.record) await record(admin, h.handOver, "copies");
  return "removed";
}
