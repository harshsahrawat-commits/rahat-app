/**
 * The admin check every School set-up action starts with, and its refusals in
 * plain words. A thin layer over lib/school/admin-action.ts, which finds the
 * school from the address and the signed-in person's staff row there.
 */

import { adminForAction, type AdminActor } from "@/lib/school/admin-action";
import { ADMIN_COPY } from "./copy";

export async function gateAdmin(
  slug: string,
): Promise<{ ok: true; actor: AdminActor } | { ok: false; error: string }> {
  const result = await adminForAction(slug);
  if (result.ok) return result;
  const refusals = ADMIN_COPY.refusals;
  const error =
    result.refusal === "sign_in"
      ? refusals.signIn
      : result.refusal === "not_admin"
        ? refusals.notAdmin
        : refusals.tryAgain;
  return { ok: false, error };
}
