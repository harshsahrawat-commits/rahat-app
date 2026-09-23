"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MARKER_COOKIE } from "@/lib/supabase/session-cookies";

export async function signOut() {
  // Sign-out should never feel broken to a teacher who clicked "Sign out".
  // If Supabase is unreachable, swallow the error: the redirect to /sign-in
  // will trigger the middleware, which calls getUser() and surfaces the
  // user back into a coherent state. Worst case the session cookie is
  // already invalid client-side and the next protected request 401s — same
  // outcome the user wanted.
  try {
    const supabase = await createClient();
    // scope: "local" signs out only this device. Rahat sessions are
    // persistent by design — a teacher on her own phone stays logged in —
    // so a routine "Sign out", typically on a shared school computer,
    // must not also kill her phone session and force her to ask for a
    // new emailed code there (heavier than a password, and limited to
    // one email a minute). Signing out every OTHER device is its own,
    // explicit choice: signOutOtherDevices below.
    await supabase.auth.signOut({ scope: "local" });
  } catch (err) {
    console.error("[auth] sign-out failed (continuing to redirect):", err);
  }
  // Signing out forgets the device: the next sign-in here makes its own choice
  // about being remembered. On its own try, so it happens even when Supabase
  // could not be reached above.
  try {
    (await cookies()).delete(MARKER_COOKIE);
  } catch (err) {
    console.error("[auth] could not forget the device (continuing to redirect):", err);
  }
  redirect("/sign-in");
}

export type SignOutOthersResult = { ok: true } | { ok: false };

/**
 * "Sign out of all my other devices" (issue #61): for a lost phone, or a
 * computer the person cannot get back to. A remembered device stays signed in
 * for up to 90 days, so without this a lost phone stays in for that long.
 *
 * scope: "others" ends every session of this person except the one making the
 * request, so they stay signed in here, and it leaves this device's
 * remember-me marker alone. The person is re-read first (CLAUDE.md: a server
 * action re-fetches the user before acting); with no one signed in there is
 * nothing to do but go to the sign-in page.
 */
export async function signOutOtherDevices(): Promise<SignOutOthersResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) {
    console.error("[auth] signing out other devices failed:", error);
    return { ok: false };
  }
  return { ok: true };
}
