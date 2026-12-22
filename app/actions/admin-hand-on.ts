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
 * does Rahat's server finish it (lib/staff-page/hand-on-finish.ts): it moves
 * the sign-in, which the admin API alone can do, ending every session before
 * and after so nobody who was signed in, or who signed in with a code to the
 * old address in between, stays in; it tells both addresses; and, after
 * answering, it removes the old diary's Supermemory copies.
 *
 * NOT ONE TRANSACTION. Each finished step is a line in the ledger. If the
 * sign-in could not move, the person is told to press Hand on again: the
 * address still differs from the sign-in's, so the database lets the same
 * hand-over through a second time. If it moved but the server stopped before
 * the rest, a press again with the same address answers the unfinished
 * hand-over once more and the rest runs; Rahat's clock finishes one nobody
 * presses again (lib/staff-page/hand-on-clock.ts). The admin client is made
 * before anything changes, so a copy of Rahat without it refuses at once.
 */

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { memoryCopy } from "@/lib/memory/operations";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { checkHandOn, handedOn, handOnRefusal, type HandOnRefusal } from "@/lib/staff-page/hand-on";
import { finishSignIn, removeCopies } from "@/lib/staff-page/hand-on-finish";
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

  // On a press again, the records keep the name typed the first time.
  const nextName = account.nextName;

  // The person before's diary copies go after answering, as for a leaver,
  // whether or not the sign-in moves now: what they held is already erased.
  after(async () => {
    const copies = await removeCopies(admin, memoryCopy(), {
      handOver: account.handOver,
      schoolId: actor.schoolId,
      userId: account.userId,
      copies: account.copies,
    });
    if (copies === "left") console.error("[admin-hand-on] the diary's Supermemory copies were not removed yet; Rahat's clock removes them");
  });

  // The sign-in moves: sessions end, the address changes, sessions end again, and both addresses are told.
  const signIn = await finishSignIn(admin, {
    handOver: account.handOver,
    userId: account.userId,
    school: school.data.name,
    by: actor.fullName ?? "Your school",
    previousName: account.previousName,
    previousEmail: account.previousEmail,
    nextName,
    nextEmail: email,
  });
  if (!signIn.ok) {
    // Another sign-in took the address since the database checked it. The records already carry the next
    // person's name, so another address, pressed again, finishes the hand-over and still names the person before.
    if (signIn.reason === "taken") return { ok: false, error: W.refusals.takenAfter(nextName), field: "email" };
    return { ok: false, error: W.refusals.notMoved(nextName) };
  }

  revalidatePath("/[school]", "layout");
  return { ok: true, name: nextName, email, told: signIn.told };
}
