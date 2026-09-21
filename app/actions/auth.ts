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
    // one email a minute). "Sign out everywhere" would be a separate,
    // explicit action if ever needed.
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
