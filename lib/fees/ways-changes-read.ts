/**
 * The reads behind the changes to a school's ways to pay (./ways-changes.ts;
 * migration 20261223020000): whether the person is the school's admin, who
 * alone sets the ways (schools_i_admin(), the rule fees_set_pay_ways()
 * keeps), and the kept changes, which the database shows the admin and the
 * principal only. Each change carries the name of whoever made it, as the
 * school knows them.
 *
 * Server-only. A failed read throws (readData).
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { PayWaysFields, WaysChange } from "./ways-changes";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** Whether the person is the school's admin today, as the database answers it. */
export async function isAdminAt(reader: Reader): Promise<boolean> {
  const schools = readData(await reader.supabase.rpc("schools_i_admin")) ?? [];
  return schools.includes(reader.schoolId);
}

/**
 * The school's kept changes, the newest first: since `since` (an ISO time)
 * when given, leaving out the ones `notBy` (a sign-in) made, at most `limit`
 * when given, and every one otherwise (the page lists them all: a school
 * changes its details rarely, and its first UPI ID must stay findable).
 */
export async function readWaysChanges(
  reader: Reader,
  { since, notBy, limit }: { since?: string; notBy?: string; limit?: number } = {},
): Promise<WaysChange[]> {
  let query = reader.supabase
    .from("fee_pay_ways_changes")
    .select("id, changed_at, changed_by, changed_by_staff, before, after")
    .eq("school_id", reader.schoolId);
  if (since) query = query.gte("changed_at", since);
  // A change whose maker's sign-in is gone is still told: "not equal" alone would drop it.
  if (notBy) query = query.or(`changed_by.is.null,changed_by.neq.${notBy}`);
  const ordered = query.order("changed_at", { ascending: false });
  const rows = readData(await (limit === undefined ? ordered : ordered.limit(limit))) ?? [];
  const staffIds = [...new Set(rows.map((r) => r.changed_by_staff).filter((id): id is string => id !== null))];
  const names = new Map<string, string>();
  if (staffIds.length > 0) {
    const staff = readData(await reader.supabase.from("staff").select("id, full_name, email").eq("school_id", reader.schoolId).in("id", staffIds)) ?? [];
    for (const s of staff) names.set(s.id, s.full_name ?? s.email ?? "");
  }
  return rows.map((r) => ({
    id: r.id,
    changedAt: r.changed_at,
    byName: (r.changed_by_staff && names.get(r.changed_by_staff)) || null,
    before: (r.before ?? null) as Partial<PayWaysFields> | null,
    after: (r.after ?? {}) as Partial<PayWaysFields>,
  }));
}
