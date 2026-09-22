/**
 * The first thing every School set-up action does: find out who is asking, and
 * refuse anyone who is not the admin of the school in the address.
 *
 * The database refuses a non-admin anyway (every structure table is written
 * only through is_admin()), so this is not the security boundary. It exists so
 * a refusal comes back in plain words instead of as a failed write, and so an
 * action knows the admin's staff row for the events ledger.
 *
 * The school comes from the ADDRESS (/<school>/admin/...), never from the
 * signed-in person's first membership (issue #34). Both reads report a failure
 * as "try again" rather than as "you are not the admin": a database hiccup is
 * not a refusal (issue #33 is that trap elsewhere).
 */

import { createClient } from "@/lib/supabase/server";
import { isAdminRole } from "@/lib/roles";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type AdminActor = {
  supabase: ServerSupabase;
  schoolId: string;
  slug: string;
  /** The admin's staff row, for the events ledger. */
  staffId: string;
};

export type AdminRefusal = "sign_in" | "not_admin" | "try_again";

export async function adminForAction(
  slug: string,
): Promise<{ ok: true; actor: AdminActor } | { ok: false; refusal: AdminRefusal }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, refusal: "sign_in" };

  // schools is readable only by its members (is_member), so another school's
  // slug finds nothing here and is refused like any non-admin.
  const school = await supabase.from("schools").select("id, slug").eq("slug", slug).maybeSingle();
  if (school.error) return { ok: false, refusal: "try_again" };
  if (!school.data) return { ok: false, refusal: "not_admin" };

  const me = await supabase
    .from("staff")
    .select("id, role")
    .eq("school_id", school.data.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (me.error) return { ok: false, refusal: "try_again" };
  if (!me.data || !isAdminRole(me.data.role)) return { ok: false, refusal: "not_admin" };

  return {
    ok: true,
    actor: { supabase, schoolId: school.data.id, slug: school.data.slug, staffId: me.data.id },
  };
}
