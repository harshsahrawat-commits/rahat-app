/**
 * Parents the school already has (docs/admissions.md, step 8): before an
 * application is accepted, Rahat looks for each of its people among the
 * school's guardians, by the same email (ignoring case) or the same phone, so
 * the office can link the new child to the parent the school already records
 * (a brother's or sister's parent) instead of recording them twice.
 *
 * Read through the person's own client: whoever holds "admit children" reads
 * the school's guardians, their links and the children's places (row-level
 * security). A failed read throws (readData), so the page shows "couldn't
 * load" rather than quietly offering no link.
 */

import { sectionLabel } from "@/lib/school/labels";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type ApplicationPerson = { id: string; phone: string | null; email: string | null };
export type GuardianRow = { id: string; full_name: string; phone: string | null; email: string | null; created_at: string; user_id?: string | null };
export type Matched = "email" | "phone" | "both";

export type KnownParent = {
  personId: string;
  guardianId: string;
  /** The name the school has for them, which may differ from the form's. */
  name: string;
  by: Matched;
  /** They already sign in to Rahat, so a child linked to them joins that sign-in (step 9). */
  signsIn: boolean;
  children: { name: string; relation: string | null; place: string | null }[];
};

/**
 * For each of the application's people, in order, the guardian to offer: one
 * with the same email and phone first, then the same email, then the same
 * phone, the earliest recorded first. A guardian is offered for one person
 * only, since a child is linked to each guardian once.
 */
export function pickKnownParents(
  people: readonly ApplicationPerson[],
  guardians: readonly GuardianRow[],
): { personId: string; guardianId: string; by: Matched }[] {
  const taken = new Set<string>();
  const picks: { personId: string; guardianId: string; by: Matched }[] = [];
  for (const person of people) {
    const email = person.email?.trim().toLowerCase() || null;
    let best: { guardian: GuardianRow; by: Matched; rank: number } | null = null;
    for (const guardian of guardians) {
      if (taken.has(guardian.id)) continue;
      const sameEmail = Boolean(email && guardian.email && guardian.email.trim().toLowerCase() === email);
      const samePhone = Boolean(person.phone && guardian.phone && guardian.phone === person.phone);
      if (!sameEmail && !samePhone) continue;
      const by: Matched = sameEmail && samePhone ? "both" : sameEmail ? "email" : "phone";
      const rank = by === "both" ? 0 : by === "email" ? 1 : 2;
      if (!best || rank < best.rank || (rank === best.rank && guardian.created_at < best.guardian.created_at)) {
        best = { guardian, by, rank };
      }
    }
    if (best) {
      taken.add(best.guardian.id);
      picks.push({ personId: person.id, guardianId: best.guardian.id, by: best.by });
    }
  }
  return picks;
}

/** A text matched literally by ilike: its wildcards and backslash escaped. */
const literally = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function readKnownParents(
  supabase: ServerSupabase,
  schoolId: string,
  people: readonly ApplicationPerson[],
): Promise<KnownParent[]> {
  const emails = [...new Set(people.map((p) => p.email?.trim().toLowerCase()).filter((e): e is string => Boolean(e)))];
  const phones = [...new Set(people.map((p) => p.phone).filter((p): p is string => Boolean(p)))];
  if (emails.length === 0 && phones.length === 0) return [];

  const columns = "id, full_name, phone, email, created_at, user_id";
  const [byEmail, byPhone] = await Promise.all([
    Promise.all(
      emails.map((email) => supabase.from("guardians").select(columns).eq("school_id", schoolId).ilike("email", literally(email))),
    ),
    phones.length === 0 ? null : supabase.from("guardians").select(columns).eq("school_id", schoolId).in("phone", phones),
  ]);
  const found = new Map<string, GuardianRow>();
  for (const result of [...byEmail, ...(byPhone ? [byPhone] : [])]) {
    for (const g of readData(result) ?? []) found.set(g.id, g);
  }
  const picks = pickKnownParents(people, [...found.values()]);
  if (picks.length === 0) return [];

  // Their children, and the Section each is in now, so the office knows who they are.
  // A hidden record, such as an admission entered in error (#575), is not one of them.
  const links = (
    readData(
      await supabase
        .from("student_guardians")
        .select("guardian_id, relation, student_id, students(full_name, archived_at)")
        .eq("school_id", schoolId)
        .in(
          "guardian_id",
          picks.map((p) => p.guardianId),
        ),
    ) ?? []
  ).filter((l) => !(l.students as unknown as { archived_at: string | null } | null)?.archived_at);
  const childIds = [...new Set(links.map((l) => l.student_id))];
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

  return picks.map((pick) => ({
    ...pick,
    name: found.get(pick.guardianId)!.full_name,
    signsIn: Boolean(found.get(pick.guardianId)!.user_id),
    children: links
      .filter((l) => l.guardian_id === pick.guardianId)
      .map((l) => ({
        name: (l.students as unknown as { full_name: string } | null)?.full_name ?? "",
        relation: l.relation,
        place: placeOf.get(l.student_id) ?? null,
      }))
      .filter((c) => c.name)
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}
