"use server";

/**
 * "Hand on" on an admin account's page on People: the principal in force, or
 * another admin, hands the school's admin account to the next person who looks
 * after it (audit F-029 and F-039; Harsh, 16 December 2026: "leave it up to the
 * principal to assign the next person who takes the responsibility of an
 * admin"). The account stays the same account with the same work; only the
 * person and their address change.
 *
 * The database decides first, as the signed-in person
 * (hand_on_admin_account(), migration 20261223150000): who may, which account,
 * that its sign-in opens nothing else and that the address signs in nowhere;
 * in one transaction it puts the next person's name and address on the
 * account, erases the person before's diary, chats with Rahat and the rest of
 * what is erased when someone leaves, and writes the ledger line. Only then
 * does Rahat's server move the sign-in, which the admin API alone can do:
 * it ends the account's sessions, changes the sign-in address to the next
 * person's (applied at once, with no confirmation email), and ends any session
 * again, so nobody who was signed in, or who signed in with a code to the old
 * address in between, stays in. Both addresses are then told, and the old
 * diary's Supermemory copies are removed, as the memory clock does for a
 * leaver.
 *
 * NOT ONE TRANSACTION. If ending the sessions or moving the sign-in fails
 * after the database has changed, the person is told to press Hand on again:
 * the address still differs from the sign-in's, so the database lets the same
 * hand-over through a second time, and it finishes. The admin client is made
 * before anything changes, so a copy of Rahat without it refuses at once.
 */

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { sendAdminHandOn } from "@/lib/email/admin-hand-on";
import { diaryNamespace } from "@/lib/memory/copy.mjs";
import { memoryCopy } from "@/lib/memory/operations";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { checkHandOn, handedOn, handOnRefusal, type HandOnRefusal } from "@/lib/staff-page/hand-on";
import { HAND_ON_WORDS as W } from "@/lib/staff-page/hand-on-words";
import { createAdminClient } from "@/lib/supabase/admin";
import { COULDNT_REACH } from "@/lib/supabase/access";

export type HandOnResult =
  | { ok: true; name: string; email: string; told: { before: boolean; next: boolean } }
  | HandOnRefusal;

function failed(where: string, error: unknown): HandOnRefusal {
  console.error(`[admin-hand-on] ${where} failed:`, error);
  return { ok: false, error: W.refusals.tryAgain };
}

export async function handOnAdminAccount(
  slug: string,
  staffId: string,
  input: { name: string; email: string },
): Promise<HandOnResult> {
  if (!isUuid(staffId)) return { ok: false, error: W.refusals.account };
  const checked = checkHandOn(input);
  if (!checked.ok) return checked;
  const { name, email } = checked;

  // Who is asking, re-read from Supabase Auth (CLAUDE.md).
  const who = await staffForAction(slug);
  if (!who.ok) return { ok: false, error: who.refusal === "try_again" ? COULDNT_REACH : W.refusals.who };
  const { actor } = who;

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[admin-hand-on] admin client unavailable:", e);
    return { ok: false, error: W.refusals.signInsUnavailable };
  }

  const school = await actor.supabase.from("schools").select("name").eq("id", actor.schoolId).maybeSingle();
  if (school.error || !school.data) return failed("school read", school.error ?? "no school");

  const handed = await actor.supabase.rpc("hand_on_admin_account", {
    p_school: actor.schoolId,
    p_staff: staffId.toLowerCase(),
    p_name: name,
    p_email: email,
  });
  if (handed.error) return handOnRefusal(handed.error) ?? failed("hand_on_admin_account", handed.error);
  const account = handedOn(handed.data);
  if (!account) return failed("hand_on_admin_account answer", handed.data);

  // The sign-in moves: sessions end, the address changes, and sessions end again.
  const ended = await admin.rpc("auth_end_sessions", { target: account.userId });
  if (ended.error) {
    console.error("[admin-hand-on] auth_end_sessions failed:", ended.error);
    return { ok: false, error: W.refusals.notMoved(name) };
  }
  const moved = await admin.auth.admin.updateUserById(account.userId, { email, email_confirm: true });
  if (moved.error) {
    // Another sign-in took the address since the database checked it. The records already carry the next
    // person's name, so another address, pressed again, finishes the hand-over and still names the person before.
    if (moved.error.code === "email_exists") return { ok: false, error: W.refusals.takenAfter(name), field: "email" };
    console.error("[admin-hand-on] moving the sign-in failed:", moved.error);
    return { ok: false, error: W.refusals.notMoved(name) };
  }
  const endedAgain = await admin.rpc("auth_end_sessions", { target: account.userId });
  // Every session ended a moment ago, and the old address no longer signs in,
  // so a failure here is only logged.
  if (endedAgain.error) console.error("[admin-hand-on] ending sessions after the move failed:", endedAgain.error);

  // The person before's diary copies go, as for a leaver (lib/memory/clock.ts).
  const namespace = diaryNamespace(actor.schoolId, "staff", account.userId);
  after(async () => {
    const copy = memoryCopy();
    if (copy && !(await copy.removeNamespace(namespace))) {
      console.error("[admin-hand-on] the diary's Supermemory copies were not removed; the re-index command removes them");
    }
  });

  const sent = await sendAdminHandOn({
    school: school.data.name,
    by: actor.fullName ?? "Your school",
    previousName: account.previousName,
    previousEmail: account.previousEmail,
    nextName: name,
    nextEmail: email,
  });
  revalidatePath("/[school]", "layout");
  // An account with no address before had nobody to tell.
  return { ok: true, name, email, told: { before: sent.before === null || sent.before.ok, next: sent.next.ok } };
}
