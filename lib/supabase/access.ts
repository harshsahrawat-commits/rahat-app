import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type StaffMembership = {
  id: string;
  school_id: string;
  role: string;
};

/**
 * The signed-in user's staff memberships — one row per school they belong to.
 * Returns [] when not signed in. Not wrapped in `cache()` because it runs in the
 * server-action path (unit-tested), where React's request-scoped cache can leak
 * across tests; the duplicate query cost in a render is negligible.
 */
export async function currentStaff(): Promise<StaffMembership[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data } = await supabase
    .from("staff")
    .select("id, school_id, role")
    .eq("user_id", user.id);

  return data ?? [];
}

/**
 * The active school for this request. In M1 every user belongs to exactly one
 * school (auto-provisioned at signup / backfilled at cutover), so this returns
 * that one. The /[school]/ route segment (ADR 0007) will pass an explicit slug
 * in the routing pass; it resolves membership the same way and returns null for
 * a school the user is not a member of.
 */
export async function currentSchoolId(): Promise<string | null> {
  const staff = await currentStaff();
  return staff[0]?.school_id ?? null;
}

/**
 * The active school AND the signed-in user's staff.id within it — the pair a
 * write action needs to both scope the row (school_id) and attribute the change
 * in the events ledger (actor_id). One staff query, same source as
 * currentSchoolId(), so swapping a `currentSchoolId()` call for this in an action
 * adds no round-trip. Returns null when signed out / not a member.
 */
export async function currentActor(): Promise<{
  schoolId: string;
  staffId: string;
} | null> {
  const staff = await currentStaff();
  const active = staff[0];
  if (!active) return null;
  return { schoolId: active.school_id, staffId: active.id };
}

/**
 * Whether the signed-in user holds one of the given roles in their active
 * school. Used by role-gated actions/pages as a clean-error layer in front of
 * RLS (e.g. only counselor/principal touch student_health).
 */
export async function requireRole(roles: string[]): Promise<boolean> {
  const staff = await currentStaff();
  return staff.some((s) => roles.includes(s.role));
}

/**
 * Resolve a /[school] route slug to its id, scoped to the signed-in user's
 * membership. `schools` RLS is `is_member(id)`, so a slug the user does not
 * belong to (or a forged/typo slug) returns null — a wrong school in the path
 * yields nothing rather than another tenant's data (ADR 0007). Cached per
 * request so the layout's guard and a page's read share one query (RSC-only;
 * not used in the action path, so the cross-test cache concern doesn't apply).
 */
export const schoolBySlug = cache(
  async (slug: string): Promise<{ id: string; slug: string } | null> => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data } = await supabase
      .from("schools")
      .select("id, slug")
      .eq("slug", slug)
      .maybeSingle();
    return data ?? null;
  },
);

/**
 * Page/layout helper: resolve a [school] slug to its id or render 404. Used by
 * the product layout to turn a non-member / forged slug into notFound(), and by
 * pages to scope reads to the school in the URL.
 */
export async function requireSchoolId(slug: string): Promise<string> {
  const school = await schoolBySlug(slug);
  if (!school) notFound();
  return school.id;
}

/**
 * The signed-in user's active school as { id, slug } — used where an action or
 * the /app entry point needs to BUILD a /[school] URL (redirect/revalidate),
 * not just scope a query. In M1 every user has exactly one school.
 */
export async function currentSchool(): Promise<{ id: string; slug: string } | null> {
  const schoolId = await currentSchoolId();
  if (!schoolId) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("schools")
    .select("slug")
    .eq("id", schoolId)
    .maybeSingle();
  return data ? { id: schoolId, slug: data.slug } : null;
}

/**
 * Whether the currently signed-in user can access a given class.
 *
 * Used by the class layout (which calls `notFound()` when this returns false)
 * and by each protected page's `generateMetadata()`. Wrapped in `cache()` so
 * multiple call sites in one request hit Supabase once.
 *
 * Returns false on: no user, no active school, the class doesn't exist in the
 * user's school (RLS catches this too — defense in depth), or it's archived.
 * Classes are school-wide visible (is_member), so any member of the school can
 * open any of its classes; the roster/marks bodies are then division-scoped by
 * RLS.
 */
export const canAccessClass = cache(async (classId: string): Promise<boolean> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const schoolId = await currentSchoolId();
  if (!schoolId) return false;

  const { data } = await supabase
    .from("classes")
    .select("id, archived_at")
    .eq("id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  return !!data && !data.archived_at;
});

/**
 * Ownership predicates used by write actions as a clean-error layer in front of
 * the database's composite-FK tenancy guard (now keyed on school_id). RLS scopes
 * a row to the caller's school/role/division; these verify the *parent* a child
 * row points at exists in the active school, so a child can't be attached to
 * another school's record. They return the parent's `division` (or null when the
 * parent doesn't exist in this school) so the caller can stamp the child's
 * denormalized `division` without a second query. The DB FK is the real
 * guarantee; these turn a would-be FK violation into friendly microcopy.
 */
export async function ownsClass(
  supabase: ServerSupabase,
  schoolId: string,
  classId: string,
): Promise<{ division: string } | null> {
  const { data } = await supabase
    .from("classes")
    .select("division")
    .eq("id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();
  return data ?? null;
}

export async function ownsStudentInClass(
  supabase: ServerSupabase,
  schoolId: string,
  studentId: string,
  classId: string,
): Promise<{ division: string } | null> {
  // Membership now lives in enrollments: the student must hold an ACTIVE
  // enrollment (valid_to is null) in this class. Returns the enrollment's
  // division to stamp on the child row (e.g. attendance).
  const { data } = await supabase
    .from("enrollments")
    .select("division")
    .eq("student_id", studentId)
    .eq("class_id", classId)
    .eq("school_id", schoolId)
    .is("valid_to", null)
    .maybeSingle();
  return data ?? null;
}

export async function ownsStudent(
  supabase: ServerSupabase,
  schoolId: string,
  studentId: string,
): Promise<{ division: string } | null> {
  const { data } = await supabase
    .from("students")
    .select("division")
    .eq("id", studentId)
    .eq("school_id", schoolId)
    .maybeSingle();
  return data ?? null;
}
