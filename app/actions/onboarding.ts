"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { currentSchoolId } from "@/lib/supabase/access";

/**
 * Mark the current staff member as onboarded. Called when she clicks "Go to
 * dashboard" on the tour's done card or "Skip tour" from any step. Once set,
 * `staff.onboarded_at` keeps the tour from re-appearing on later sign-ins
 * (even on a new device — it's server-side).
 *
 * Idempotent: calling it twice is harmless (the second update is a no-op
 * because the row already has a non-null timestamp; we don't overwrite).
 */
export async function completeOnboarding(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const schoolId = await currentSchoolId();
  if (!schoolId) return { ok: false, error: "Sign in again." };

  const { error } = await supabase
    .from("staff")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("school_id", schoolId)
    .is("onboarded_at", null);

  if (error) {
    console.error("[onboarding] completeOnboarding failed:", error);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }

  revalidatePath("/[school]", "layout");
  return { ok: true };
}
