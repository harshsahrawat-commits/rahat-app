"use server";

/**
 * A member of staff's notice of leaving, from My details
 * (docs/leaving-plan.md, Part 1; docs/leaving.md, "The notice period"): they
 * give notice of their last day, with a note if they like, and take it back
 * until the admin saves the day. Both run as the person, so the database
 * decides who may (give_leaving_notice() and take_back_leaving_notice(),
 * migration 20261130120000). A notice is never refused for coming at short
 * notice or for a far-off day: the only checks here are the ones the
 * database makes too, so the person hears them before anything is sent.
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { checkStaffNotice } from "@/lib/leaving/notice";
import { GIVE_NOTICE_WORDS } from "@/lib/leaving/notice-words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = GIVE_NOTICE_WORDS.errors;

type DbError = { code?: string; hint?: string | null; message?: string };
type Done = { ok: true } | { ok: false; error: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(error: DbError, where: string): string {
  switch (error.hint) {
    case "leaving_notice_day":
      return words.day;
    case "leaving_notice_note":
      return words.note;
    case "leaving_notice_day_saved":
      return words.daySaved;
    case "leaving_notice_open":
      return words.open;
    case "leaving_notice_settled":
      return words.settled;
    case "leaving_notice_not_staff":
    case "leaving_notice_not_yours":
      return words.notStaff;
  }
  console.error(`[leaving-notice] ${where} failed:`, error);
  return words.tryAgain;
}

function gateRefusal(refusal: string): string {
  return refusal === "sign_in" ? words.signIn : refusal === "try_again" ? words.tryAgain : words.notStaff;
}

export async function giveLeavingNotice(slug: string, input: { lastDay: string; note: string; key: string }): Promise<Done> {
  const checked = checkStaffNotice({ lastDay: input?.lastDay, note: input?.note }, todayInIndia());
  if (!checked.ok) return { ok: false, error: checked.problem === "day" ? words.day : words.note };
  const { lastDay, note } = checked;
  if (!isUuid(input.key)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateRefusal(gate.refusal) };
  const { error } = await gate.actor.supabase.rpc("give_leaving_notice", {
    p_school: gate.actor.schoolId,
    p_last_day: lastDay,
    p_note: note,
    p_key: input.key.toLowerCase(),
  });
  if (error) return { ok: false, error: refusal(error, "give_leaving_notice") };
  revalidatePath(`/${slug}/me`);
  return { ok: true };
}

export async function takeBackLeavingNotice(slug: string, noticeId: string): Promise<Done> {
  if (!isUuid(noticeId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateRefusal(gate.refusal) };
  const { error } = await gate.actor.supabase.rpc("take_back_leaving_notice", { p_notice: noticeId.toLowerCase() });
  if (error) return { ok: false, error: refusal(error, "take_back_leaving_notice") };
  revalidatePath(`/${slug}/me`);
  return { ok: true };
}
