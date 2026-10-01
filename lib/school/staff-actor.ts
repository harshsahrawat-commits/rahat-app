/**
 * Who is asking, in the school named in the address: the signed-in person's
 * staff row there, for the staff pages and actions rebuilt in step 5b.
 *
 * The school comes from the ADDRESS (/<school>/...), never from the person's
 * first staff row (issue #34): one person can work at two schools, and a page
 * of one must never read or write the other. `schools` is readable only by
 * its members (is_member), so another school's address, a mistyped one, or a
 * school the person does not belong to all find nothing, and nothing says
 * whether that school exists.
 *
 * A failed read is never an answer: a page throws to the "couldn't load"
 * screen, and an action says "try again" (issues #33 and #142).
 */

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { schoolBySlug } from "@/lib/supabase/access";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type StaffActor = {
  supabase: ServerSupabase;
  schoolId: string;
  slug: string;
  /** The person's staff row in this school, for the events ledger. */
  staffId: string;
  /** staff.role, the role word the person's kind of account carries. */
  role: string;
  fullName: string | null;
};

export type StaffRefusal = "sign_in" | "not_staff" | "try_again";

/**
 * For a server action: the person and the school, or why not. The action
 * puts the refusal into its own words.
 */
export async function staffForAction(
  slug: string,
): Promise<{ ok: true; actor: StaffActor } | { ok: false; refusal: StaffRefusal }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, refusal: "sign_in" };

  const school = await supabase.from("schools").select("id, slug").eq("slug", slug).maybeSingle();
  if (school.error) return { ok: false, refusal: "try_again" };
  if (!school.data) return { ok: false, refusal: "not_staff" };

  const me = await supabase
    .from("staff")
    .select("id, role, full_name")
    .eq("school_id", school.data.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (me.error) return { ok: false, refusal: "try_again" };
  if (!me.data) return { ok: false, refusal: "not_staff" };

  return {
    ok: true,
    actor: {
      supabase,
      schoolId: school.data.id,
      slug: school.data.slug,
      staffId: me.data.id,
      role: me.data.role,
      fullName: me.data.full_name,
    },
  };
}

/**
 * For a page: the person and the school, or null when the address is not a
 * school this person works at (the page answers with notFound()). A failed
 * read throws. Cached per request, so a page and its title share the reads.
 */
export const staffForPage = cache(async (slug: string): Promise<StaffActor | null> => {
  const school = await schoolBySlug(slug);
  if (!school) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const me = readData(
    await supabase
      .from("staff")
      .select("id, role, full_name")
      .eq("school_id", school.id)
      .eq("user_id", user.id)
      .maybeSingle(),
  );
  if (!me) return null;
  return {
    supabase,
    schoolId: school.id,
    slug: school.slug,
    staffId: me.id,
    role: me.role,
    fullName: me.full_name,
  };
});
