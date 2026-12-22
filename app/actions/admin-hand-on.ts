"use server";

/**
 * "Hand on" on an admin account's page on People: the principal in force, or
 * another admin, hands the school's admin account to the next person who looks
 * after it (audit F-029 and F-039; Harsh, 16 December 2026: "leave it up to the
 * principal to assign the next person who takes the responsibility of an
 * admin"). The account stays the same account with the same work; only the
 * person and their address change.
 *
 * The database does it all, as the signed-in person, in one transaction
 * (hand_on_admin_account(), migration 20261223150000): it checks who may,
 * which account, that its sign-in opens nothing else and that the address
 * signs in nowhere; then it puts the next person's name and address on the
 * account, moves its sign-in to that address and ends every session, erases
 * the person before's diary, chats with Rahat and the rest of what is erased
 * when someone leaves, and writes the ledger line. A stop before it commits
 * changes nothing; once it commits, nobody signed in before is still in,
 * once the server has settled a sign-in Supabase finished in that same second
 * (admin_hand_on_settle()), straight after the database answers.
 *
 * What is left is Rahat's server's (lib/staff-page/hand-on-finish.ts): it
 * tells both addresses before answering, and removes the old diary's
 * Supermemory copies after. Each step is written in the ledger once done, and
 * Rahat's clock does, fifteen minutes later, any step not written
 * (lib/staff-page/hand-on-clock.ts), so a stop after the database leaves a
 * note late. The clock tries a note every hour for 12 hours after the
 * hand-over and then stops (admin_hand_ons_to_finish()), so a note that can
 * never go does not leave every hour unfinished; the screen says so, and asks
 * whoever handed it on to tell that person themselves. The admin client,
 * which writes those steps, is made before anything changes, so a copy of
 * Rahat without it refuses at once.
 */

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { memoryCopy } from "@/lib/memory/operations";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { checkHandOn, handedOn, handOnRefusal, type HandOnRefusal } from "@/lib/staff-page/hand-on";
import { removeCopies, tellAddresses } from "@/lib/staff-page/hand-on-finish";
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

  // A sign-in the person before finished in the same second as the hand-over is written by Supabase just
  // after it (admin_hand_on_settle(), migration 20261223150000): settled before any note says the address
  // no longer opens the account. A settle that fails is logged; the hand-over itself is done.
  const settled = await admin.rpc("admin_hand_on_settle", { p_hand_over: account.handOver });
  if (settled.error) console.error("[admin-hand-on] admin_hand_on_settle failed:", settled.error);
  else if (settled.data === true) console.error(`[admin-hand-on] hand-over ${account.handOver}: a sign-in finished in the same second was ended`);

  // The person before's diary copies go after answering, as for a leaver: what they held is already erased.
  // Not written as done here: the clock removes them again after fifteen minutes, in case a copy was on its way.
  after(async () => {
    const copies = await removeCopies(
      admin,
      memoryCopy(),
      { handOver: account.handOver, schoolId: actor.schoolId, userId: account.userId, copies: account.copies },
      { record: false },
    );
    if (copies === "left") console.error("[admin-hand-on] the diary's Supermemory copies were not removed yet; Rahat's clock removes them");
  });

  // Both addresses are told; a note that did not go is said on the screen, and Rahat's clock tries it again.
  const told = await tellAddresses(
    admin,
    {
      handOver: account.handOver,
      schoolId: actor.schoolId,
      school: school.data.name,
      by: actor.fullName ?? "Your school",
      previousName: account.previousName,
      previousEmail: account.previousEmail,
      nextName: account.nextName,
      nextEmail: email,
    },
    { next: true, before: true },
  );

  revalidatePath("/[school]", "layout");
  return {
    ok: true,
    name: account.nextName,
    email,
    // An account with no address before had nobody to tell.
    told: { next: told.next === "told", before: told.before === "told" || told.before === "none" },
  };
}
