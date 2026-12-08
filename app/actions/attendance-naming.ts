"use server";

/**
 * Naming a teacher for a day on a Section's class attendance page (audit
 * F-046; lib/attendance/naming.ts). One call to the database's
 * name_register_teacher(), which decides who may name, which days (today
 * and the next fourteen, inside the Section's session) and whom, keeps the
 * name, and writes the ledger line itself (register.named, register.unnamed),
 * so nothing is written from here. With no teacher sent, the name for that
 * day is taken away. The checks here come first so a plain mistake arrives in
 * plain words; the database's own refusals are turned into words too
 * (namingRefusal).
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { NAMING_WORDS, namingRefusal } from "@/lib/attendance/naming";
import { todayInIndia } from "@/lib/attendance/register";
import { coverDayOk } from "@/lib/requests/cover";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = NAMING_WORDS.refusals;

export type NamingResult = { ok: true } | { ok: false; error: string };

/** Names the teacher for the day, replacing an earlier name, or takes the name away when staffId is null. */
export async function nameRegisterTeacher(
  slug: string,
  input: { sectionId: string; day: string; staffId: string | null },
): Promise<NamingResult> {
  if (!isUuid(input.sectionId) || (input.staffId !== null && !isUuid(input.staffId))) return { ok: false, error: words.badChoice };
  // The same two weeks the database allows; it decides, this only spares it a call that cannot work.
  if (!coverDayOk(input.day, todayInIndia())) return { ok: false, error: words.day };

  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? words.signIn : words.notYours };
  }
  const { actor } = gate;

  const { error } = await actor.supabase.rpc("name_register_teacher", {
    p_section: input.sectionId,
    p_day: input.day,
    p_staff: input.staffId,
  });
  if (error) {
    const said = namingRefusal(error.hint);
    if (said) return { ok: false, error: said };
    if (error.code === "42501") return { ok: false, error: words.notYours };
    console.error("[attendance] naming a teacher failed:", error);
    return { ok: false, error: words.couldntSave };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
