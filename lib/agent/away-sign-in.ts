/**
 * Recording a remembered device for "Let Rahat work while I'm gone" (the
 * Rahat bar, step 17b). Signing in happens in the browser, where Rahat's
 * server does not see it, so the device is recorded on the person's next
 * visit instead: the step 16 ping (POST /api/rahat/due) calls this once per
 * visit. When the device's marker says "remembered" and its 90 days have not
 * run out (lib/supabase/session-cookies.ts), the database records the
 * session the person's own token names, with its start from Supabase Auth
 * (rahat_note_remembered_sign_in, migration 20261105200000). The marker is
 * the person's own choice and is not trusted for anything else: what makes
 * a recorded sign-in live is its Supabase Auth session.
 *
 * A failure is logged and never stops the visit's runs: the next visit tries
 * again.
 */

import { sessionPolicy } from "@/lib/supabase/session-cookies";
import type { ServerSupabase } from "./tools/context";

export type RememberedNote = "recorded" | "not_remembered" | "refused" | "failed";

/** Whether this device's marker says the person ticked "Remember this device" and its 90 days have not run out. */
export function markerRemembered(marker: string | undefined, now: Date): boolean {
  const policy = sessionPolicy({ marker, now: Math.floor(now.getTime() / 1000) });
  return policy.known && policy.remembered && !policy.expired;
}

export async function noteRememberedDevice(db: ServerSupabase, marker: string | undefined, now: Date): Promise<RememberedNote> {
  if (!markerRemembered(marker, now)) return "not_remembered";
  const noted = await db.rpc("rahat_note_remembered_sign_in");
  if (noted.error) {
    console.error("[rahat] recording a remembered device failed:", noted.error.code, noted.error.message);
    return "failed";
  }
  return noted.data === true ? "recorded" : "refused";
}
