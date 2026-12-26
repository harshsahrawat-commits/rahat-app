/**
 * Whether a child's parents sign in to Rahat, and what each has answered about
 * the child (docs/admissions.md, steps 9 and 9a), for the office's views: the
 * child's record and an accepted application's page.
 *
 * A parent's yes or no belongs to the sign-in that gave it: is_guardian_of(),
 * parent_pending_confirmations() and parent_confirm_child() (migration
 * 20260806120000) all ask who answered. When the office corrects a sign-in or
 * moves it to the other parent, the new person has answered nothing yet,
 * whatever the old one said. So the state is read the same way here, never
 * from the stamps alone.
 *
 * Reads go through the person's own client: the office (pupils.admit) and the
 * admin read every parent of the school; a failed read throws (readData), so
 * the page shows "couldn't load" rather than a parent who seems not to sign in.
 * The sign-in's account id stays on the server: callers get only whether one
 * is there, and the address it uses. That address is read from the sign-in
 * itself, with the secret key, because a parent may change the email they sign
 * in with (app/actions/my-details.ts) and the school's record of their email
 * does not follow.
 */

import { readTakenBackRecords } from "@/lib/admissions/entered-in-error";
import { sectionLabel } from "@/lib/school/labels";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type SignInState = "none" | "pending" | "confirmed" | "denied";

export type LinkAnswers = {
  confirmed_at: string | null;
  confirmed_by: string | null;
  denied_at: string | null;
  denied_by: string | null;
};

/** The state of one parent's sign-in for one child: whose answers count is the sign-in's own. */
export function signInState(userId: string | null, link: LinkAnswers | null): { state: SignInState; at: string | null } {
  if (!userId) return { state: "none", at: null };
  if (link?.denied_at && link.denied_by === userId) return { state: "denied", at: link.denied_at };
  if (link?.confirmed_at && link.confirmed_by === userId) return { state: "confirmed", at: link.confirmed_at };
  return { state: "pending", at: null };
}

export type ParentOnRecord = {
  guardianId: string;
  name: string;
  /** As recorded on the link: father, mother, guardian, or the guardian's own word. */
  relation: string | null;
  email: string | null;
  isPrimary: boolean;
  signsIn: boolean;
  /** The address the sign-in uses, when it could be read. */
  signInEmail: string | null;
  /** When the sign-in was made, and when it was last used, when they could be read. */
  signInMadeAt: string | null;
  signInUsedAt: string | null;
  state: SignInState;
  /** When the parent confirmed or denied the child. */
  at: string | null;
};

/** Every parent recorded for the child, the main contact first, with their sign-in's state and address. */
export async function readParentsOnRecord(supabase: ServerSupabase, schoolId: string, studentId: string): Promise<ParentOnRecord[]> {
  const links =
    readData(
      await supabase
        .from("student_guardians")
        .select("guardian_id, relation, is_primary_contact, confirmed_at, confirmed_by, denied_at, denied_by")
        .eq("school_id", schoolId)
        .eq("student_id", studentId),
    ) ?? [];
  if (links.length === 0) return [];
  const guardians =
    readData(
      await supabase
        .from("guardians")
        .select("id, full_name, email, user_id")
        .eq("school_id", schoolId)
        .in(
          "id",
          links.map((l) => l.guardian_id),
        ),
    ) ?? [];
  const byId = new Map(guardians.map((g) => [g.id, g]));
  const accounts = new Map(
    await Promise.all(guardians.filter((g) => g.user_id).map(async (g) => [g.id, await signInAccount(g.user_id!)] as const)),
  );
  return links
    .flatMap((link) => {
      const g = byId.get(link.guardian_id);
      if (!g) return [];
      const { state, at } = signInState(g.user_id, link);
      return [
        {
          guardianId: g.id,
          name: g.full_name,
          relation: link.relation,
          email: g.email,
          isPrimary: link.is_primary_contact,
          signsIn: Boolean(g.user_id),
          signInEmail: accounts.get(g.id)?.email ?? null,
          signInMadeAt: accounts.get(g.id)?.madeAt ?? null,
          signInUsedAt: accounts.get(g.id)?.usedAt ?? null,
          state,
          at,
        },
      ];
    })
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.name.localeCompare(b.name));
}

export type OtherChild = { name: string; place: string | null };

/**
 * For each of these parents, their other children at the school (not archived),
 * with the Section each is in now: a parent's sign-in covers all of them, so
 * changing it for one child changes it for the rest too.
 */
export async function readOtherChildren(
  supabase: ServerSupabase,
  schoolId: string,
  guardianIds: readonly string[],
  studentId: string,
): Promise<Record<string, OtherChild[]>> {
  const result: Record<string, OtherChild[]> = Object.fromEntries(guardianIds.map((id) => [id, []]));
  if (guardianIds.length === 0) return result;
  const links = (
    readData(
      await supabase
        .from("student_guardians")
        .select("guardian_id, student_id, students(full_name, archived_at)")
        .eq("school_id", schoolId)
        .in("guardian_id", [...guardianIds])
        .neq("student_id", studentId),
    ) ?? []
  ).flatMap((l) => {
    const child = l.students as unknown as { full_name: string; archived_at: string | null } | null;
    return child && !child.archived_at ? [{ guardianId: l.guardian_id, studentId: l.student_id, name: child.full_name }] : [];
  });
  const childIds = [...new Set(links.map((l) => l.studentId))];
  const places =
    childIds.length === 0
      ? []
      : (readData(
          await supabase
            .from("enrollments")
            .select("student_id, sections(name, class_levels(name, short_name))")
            .eq("school_id", schoolId)
            .in("student_id", childIds)
            .is("valid_to", null),
        ) ?? []);
  const placeOf = new Map<string, string>();
  for (const p of places) {
    const section = p.sections as unknown as { name: string | null; class_levels: { name: string; short_name: string } | null } | null;
    if (section?.class_levels) {
      placeOf.set(p.student_id, sectionLabel({ name: section.class_levels.name, shortName: section.class_levels.short_name }, section.name));
    }
  }
  for (const l of links) result[l.guardianId]?.push({ name: l.name, place: placeOf.get(l.studentId) ?? null });
  for (const list of Object.values(result)) list.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}

/** A sign-in as the account service knows it: its address, and when it was made and last used. */
export type SignInAccount = { email: string | null; madeAt: string | null; usedAt: string | null };

/**
 * A sign-in's address, when it was made and when it was last used, read with
 * the secret key because only the account service knows them; null when it
 * can't be read. "Never used" is what the office needs when a family says the
 * sign-in never arrived (requests, R9).
 */
export async function signInAccount(userId: string): Promise<SignInAccount | null> {
  try {
    const found = await createAdminClient().auth.admin.getUserById(userId);
    if (found.error) throw found.error;
    const user = found.data.user;
    if (!user) return null;
    return { email: user.email ?? null, madeAt: user.created_at ?? null, usedAt: user.last_sign_in_at ?? null };
  } catch (e) {
    console.error("[parent-sign-in] couldn't read the sign-in:", e);
    return null;
  }
}

/** The email address a sign-in uses; null when it can't be read. */
export async function signInAddress(userId: string): Promise<string | null> {
  return (await signInAccount(userId))?.email ?? null;
}

/**
 * The record an application's admission was taken back from, while a parent
 * with no other child at the school still signs in there: nothing else leads
 * to it, and that is where the sign-in is taken away (#906). A sign-in covers
 * all of a parent's children, so one who has another is never pointed at it.
 */
export async function readTakenBackSignIn(supabase: ServerSupabase, r: Parameters<typeof readTakenBackRecords>[1]): Promise<string | null> {
  for (const childId of await readTakenBackRecords(supabase, r)) {
    const signIns = (await readParentsOnRecord(supabase, r.schoolId, childId)).filter((p) => p.signsIn).map((p) => p.guardianId);
    const others = await readOtherChildren(supabase, r.schoolId, signIns, childId);
    if (signIns.some((g) => (others[g] ?? []).length === 0)) return childId;
  }
  return null;
}
