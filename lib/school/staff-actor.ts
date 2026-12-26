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
 * It also carries the permission codes the person holds anywhere in the
 * school, as the database answers them (my_codes: their kind's ticks, the
 * abilities the admin gave them, what their responsibilities bring, less
 * anything taken away school-wide; #64), so a page asks can() the same rule
 * the database enforces. Which children and Sections a code reaches is the
 * database's answer too: codesForChild and codesForSection below. The admin
 * also holds every code the database lists for the admin (admin_holds(): #1025,
 * #1051), so a page lets the admin do that work too;
 * what the person is asked to do is ownCodes() below.
 *
 * A failed read is never an answer: a page throws to the "couldn't load"
 * screen, and an action says "try again" (issues #33 and #142).
 */

import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { schoolBySlug } from "@/lib/supabase/access";
import { isAdminRole } from "@/lib/roles";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type StaffActor = {
  supabase: ServerSupabase;
  schoolId: string;
  slug: string;
  /** The person's staff row in this school, for the events ledger. */
  staffId: string;
  /** The person's sign-in, for records that name who did something by it (a child's leave taken back). */
  userId: string;
  /** staff.role, the role word the person's kind of account carries. */
  role: string;
  fullName: string | null;
  /** The permission codes the person holds anywhere in this school (my_codes). */
  codes: readonly string[];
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
  return staffActorAt(supabase, user.id, { slug });
}

/**
 * The same reads for a person already known, under a client that speaks as
 * them: a server action's sign-in above, or the one-minute pass Rahat's
 * clock makes for a person who is away (lib/agent/away.ts), whose client
 * cannot ask Supabase Auth who it is. The school is named by its address or
 * its id; what the database lets that person read decides the rest.
 */
export async function staffActorAt(
  supabase: ServerSupabase,
  userId: string,
  at: { slug: string } | { id: string },
): Promise<{ ok: true; actor: StaffActor } | { ok: false; refusal: StaffRefusal }> {
  const pick = supabase.from("schools").select("id, slug");
  const school = await ("slug" in at ? pick.eq("slug", at.slug) : pick.eq("id", at.id)).maybeSingle();
  if (school.error) return { ok: false, refusal: "try_again" };
  if (!school.data) return { ok: false, refusal: "not_staff" };

  const me = await supabase
    .from("staff")
    .select("id, role, full_name")
    .eq("school_id", school.data.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (me.error) return { ok: false, refusal: "try_again" };
  if (!me.data) return { ok: false, refusal: "not_staff" };

  const codes = await supabase.rpc("my_codes", { s: school.data.id });
  if (codes.error) return { ok: false, refusal: "try_again" };

  return {
    ok: true,
    actor: {
      supabase,
      schoolId: school.data.id,
      slug: school.data.slug,
      staffId: me.data.id,
      userId,
      role: me.data.role,
      fullName: me.data.full_name,
      codes: codes.data ?? [],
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
  const codes = readData(await supabase.rpc("my_codes", { s: school.id })) ?? [];
  return {
    supabase,
    schoolId: school.id,
    slug: school.slug,
    staffId: me.id,
    userId: user.id,
    role: me.role,
    fullName: me.full_name,
    codes,
  };
});

/**
 * The codes the person holds by their own place in the school, leaving out
 * those they hold only as the admin: what they are asked to do, for
 * "Waiting for you". The admin may do the office's work but is not asked to
 * (#1025, #1051), so the admin's are read (my_own_codes), which adds "admit
 * children" while nobody in the Office can act (#1826, migration
 * 20261226120000); anyone else's are their codes. A failed read throws.
 */
export async function ownCodes(actor: StaffActor): Promise<readonly string[]> {
  if (!isAdminRole(actor.role)) return actor.codes;
  return readData(await actor.supabase.rpc("my_own_codes", { s: actor.schoolId })) ?? [];
}

/**
 * Which of the child-record codes reach this child for the person: the
 * panels of a child's page they see: for the admin, every code the database
 * lists for the admin (#1051). The admin's reading of every record is not a
 * code: a page checks the admin for that itself. A failed read throws.
 */
export async function codesForChild(actor: StaffActor, studentId: string): Promise<readonly string[]> {
  return readData(await actor.supabase.rpc("codes_for_child", { s: actor.schoolId, p_student: studentId })) ?? [];
}

/** Which of the child-record codes reach this Section for the person. A failed read throws. */
export async function codesForSection(actor: StaffActor, sectionId: string): Promise<readonly string[]> {
  return readData(await actor.supabase.rpc("codes_for_section", { s: actor.schoolId, p_section: sectionId })) ?? [];
}
