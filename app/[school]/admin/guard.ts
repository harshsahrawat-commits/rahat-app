import { notFound } from "next/navigation";
import { isAdminRole } from "@/lib/roles";
import { schoolBySlug, staffRoleIn } from "@/lib/supabase/access";

/**
 * The admin's set-up area is for the school's admin only. Anyone else, and any
 * school the person does not belong to, gets the not-found view: the same
 * answer as a wrong address, so it reveals nothing.
 *
 * Called by the area's layout AND by every page in it, because Next builds a
 * page whether or not the layout above it renders (see app/[school]/layout.tsx).
 * notFound() is safe here: this is below the [school] layout, whose
 * not-found.tsx catches it and keeps the app header.
 */
export async function requireAdminSchool(slug: string): Promise<{ id: string; slug: string }> {
  const school = await schoolBySlug(slug);
  if (!school) notFound();
  // staffRoleIn() throws on a failed read, so a database hiccup reaches the
  // "couldn't load" screen rather than looking like a missing page.
  if (!isAdminRole(await staffRoleIn(school.id))) notFound();
  return school;
}

/** For tab titles: whether the signed-in person is this school's admin. The
 * page itself still gates with requireAdminSchool(). */
export async function isAdminOf(slug: string): Promise<boolean> {
  const school = await schoolBySlug(slug);
  if (!school) return false;
  return isAdminRole(await staffRoleIn(school.id));
}
