import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { roleSatisfies } from "@/lib/roles";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type StaffMembership = {
  id: string;
  school_id: string;
  role: string;
};

/**
 * The signed-in user's staff memberships — one row per school they belong to.
 * Returns [] when not signed in, or signed in with no school (a parent).
 *
 * A FAILED READ THROWS (issue #33). It used to come back as [], "this person
 * has no school", so a teacher caught by a database hiccup was sent to the
 * parent page or shown "Page not found" on her own school's address. On a page
 * the throw reaches the "couldn't load, try again" screen (app/error.tsx and
 * app/[school]/error.tsx); a server action uses actorForAction() below, which
 * turns it into a calm "try again" answer instead.
 *
 * Not wrapped in `cache()` because it runs in the server-action path
 * (unit-tested), where React's request-scoped cache can leak across tests; the
 * duplicate query cost in a render is negligible.
 */
export async function currentStaff(): Promise<StaffMembership[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const rows = readData(
    await supabase.from("staff").select("id, school_id, role").eq("user_id", user.id),
  );
  return rows ?? [];
}

/** What a server action answers when it could not read who is asking (#33). */
export const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";

export type ActionActor =
  | { ok: true; schoolId: string; staffId: string; role: string }
  | { ok: false; error: string };

/**
 * The signed-in person's school and staff row, for a server action, with its
 * refusals already in words: every action returns { ok: false, error } rather
 * than throwing (issue #33).
 *   - the read failed → COULDNT_REACH ("try again"), never "sign in again";
 *   - `roles` given and the person holds none of them → `notAllowed`;
 *   - no school at all → `signInAgain`.
 * The role check comes first, as the requireRole() calls it replaces did.
 */
export async function actorForAction(
  options: { roles?: string[]; notAllowed?: string; signInAgain?: string } = {},
): Promise<ActionActor> {
  let staff: StaffMembership[];
  try {
    staff = await currentStaff();
  } catch (e) {
    console.error("[access] could not read the staff membership:", e);
    return { ok: false, error: COULDNT_REACH };
  }
  const { roles } = options;
  if (roles && !staff.some((s) => roleSatisfies(s.role, roles))) {
    return { ok: false, error: options.notAllowed ?? "You can't do this." };
  }
  const active = staff[0];
  if (!active) return { ok: false, error: options.signInAgain ?? "Sign in again." };
  return { ok: true, schoolId: active.school_id, staffId: active.id, role: active.role };
}

/**
 * The active school for this request: the school of the person's first staff
 * row, not the school in the page's address. For someone in one school the two
 * are the same. Only the [school] layout and the admin's School set-up read the
 * address (schoolBySlug below); step 5 makes every staff page and action take
 * the school from the address, tested with one person in two schools (#34,
 * docs/school-architecture.md). For pages: a failed read throws to the
 * "couldn't load" screen. A server action uses actorForAction() instead.
 */
export async function currentSchoolId(): Promise<string | null> {
  const staff = await currentStaff();
  return staff[0]?.school_id ?? null;
}

/**
 * Whether the signed-in user holds one of the given roles in their active
 * school. Used by role-gated pages as a clean-error layer in front of RLS; a
 * failed read throws to the "couldn't load" screen. A server action passes
 * `roles` to actorForAction() instead, which answers in words. An admin passes every list, exactly as has_role() does in the database
 * (lib/roles.ts). Health is the database's one exception and has no screen
 * yet: a health screen must check the role exactly, not through this.
 */
export async function requireRole(roles: string[]): Promise<boolean> {
  const staff = await currentStaff();
  return staff.some((s) => roleSatisfies(s.role, roles));
}

/**
 * The signed-in user's account kind (staff.role) in one school, or null when
 * they have no staff row there. Scoped to the school in the address, unlike
 * requireRole(), which looks at every membership. A failed read THROWS (to the
 * "couldn't load" boundary) instead of passing for "no role": the admin's
 * set-up area is gated on this, and a database hiccup must not look like
 * "this page doesn't exist" (issue #33 is the same trap in currentStaff()).
 */
export async function staffRoleIn(schoolId: string): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const row = readData(
    await supabase
      .from("staff")
      .select("role")
      .eq("school_id", schoolId)
      .eq("user_id", user.id)
      .maybeSingle(),
  );
  return row?.role ?? null;
}

/**
 * Resolve a /[school] route slug to its id, scoped to the signed-in user's
 * membership. `schools` RLS is `is_member(id)`, so a slug the user does not
 * belong to (or a forged/typo slug) returns null — a wrong school in the address
 * yields nothing rather than another school's data, and never reveals whether
 * that school exists. A failed read throws instead of returning null, so it
 * shows "couldn't load, try again", not "Page not found" on the person's own
 * school (issue #33). Cached per request so the layout's guard and a page's
 * read share one query (RSC-only; not used in the action path, so the
 * cross-test cache concern doesn't apply).
 */
export const schoolBySlug = cache(
  async (slug: string): Promise<{ id: string; slug: string } | null> => {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const row = readData(
      await supabase.from("schools").select("id, slug").eq("slug", slug).maybeSingle(),
    );
    return row ?? null;
  },
);

/**
 * The signed-in user's active school as { id, slug, role } — used where an
 * action or the /app entry point needs to BUILD a /[school] URL
 * (redirect/revalidate), not just scope a query. `role` is the person's account
 * kind there, so /app can send an admin to the school's set-up area. In M1
 * every user has exactly one school. A failed read throws (issue #33): /app
 * must not send a teacher to the parent page because the database hiccupped.
 */
export async function currentSchool(): Promise<{ id: string; slug: string; role: string } | null> {
  const staff = await currentStaff();
  const active = staff[0];
  if (!active) return null;
  const supabase = await createClient();
  const row = readData(
    await supabase.from("schools").select("slug").eq("id", active.school_id).maybeSingle(),
  );
  return row ? { id: active.school_id, slug: row.slug, role: active.role } : null;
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
 * A failed read throws rather than returning false (issue #33): "not found"
 * would tell a teacher her class is gone.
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

  const row = readData(
    await supabase
      .from("classes")
      .select("id, archived_at")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  );

  return !!row && !row.archived_at;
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
  // division to stamp on the child row (e.g. attendance). Unlike the school
  // check above, no database rule backs this one: the composite FKs keep an
  // attendance or mark row inside its school, not inside the class, so this
  // lookup is the only guard until step 5 of docs/school-architecture.md.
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
