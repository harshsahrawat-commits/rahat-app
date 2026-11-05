"use server";

/**
 * Turning "Let Rahat work while I'm gone" on or off, from My details (the
 * Rahat bar, step 18a; lib/agent/away-switch.ts). Who is asking is re-read
 * from their sign-in (staffForAction, which calls getUser), and the switch
 * is written through their own session by rahat_set_away (migration
 * 20261105200000), which turns it on only from a device that is a live
 * remembered sign-in of a member of the school's staff, and off from
 * anywhere.
 *
 * Turning it on first records this device when its marker says it was
 * remembered (lib/agent/away-sign-in.ts), as every visit does, so a person
 * who opens My details straight after signing in is not refused because
 * the visit's own note has not landed yet.
 */

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { noteRememberedDevice } from "@/lib/agent/away-sign-in";
import { AWAY_SWITCH_COPY as COPY } from "@/lib/agent/away-switch";
import { staffForAction } from "@/lib/school/staff-actor";
import { MARKER_COOKIE } from "@/lib/supabase/session-cookies";

export type AwayResult = { ok: true; on: boolean } | { ok: false; error: string };

export async function setAwayMode(input: { school: string; on: boolean }): Promise<AwayResult> {
  if (typeof input?.school !== "string" || input.school.length === 0 || input.school.length > 100 || typeof input.on !== "boolean") {
    return { ok: false, error: COPY.failed };
  }
  const found = await staffForAction(input.school);
  if (!found.ok) return { ok: false, error: found.refusal === "not_staff" ? COPY.notStaff : COPY.failed };
  const { actor } = found;

  if (input.on) await noteRememberedDevice(actor.supabase, (await cookies()).get(MARKER_COOKIE)?.value, new Date());
  const set = await actor.supabase.rpc("rahat_set_away", { s: actor.schoolId, p_on: input.on });
  if (set.error) {
    if (set.error.hint === "rahat_away_device") return { ok: false, error: COPY.needsDevice };
    if (set.error.hint === "rahat_away_staff") return { ok: false, error: COPY.notStaff };
    console.error("[away] turning the switch failed:", set.error.code, set.error.message);
    return { ok: false, error: COPY.failed };
  }
  revalidatePath(`/${actor.slug}/me`);
  return { ok: true, on: set.data !== null };
}
