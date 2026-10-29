/**
 * The reads behind the notices a member of staff receives (docs/build-plan.md,
 * decision 6; the owner's answers of 29 October 2026): their notices, read
 * once per request for "Waiting for you", "For your information", the bell
 * and "What's happening in school" (staff_notices(), migration
 * 20261029180000); who joins and who leaves the staff, for "What's
 * happening"; and whether the person hid that section. Each read goes through
 * the person's own client, and a failed read throws to the "couldn't load"
 * screen rather than showing nothing (lib/supabase/read-guard.ts).
 */

import { cache } from "react";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import type { StaffChange, StaffNoticeRow } from "@/lib/notices/staff-items";
import { isAdminRole } from "@/lib/roles";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { INFO_DAYS } from "@/lib/waiting/information";

/** The person's notices at the school in the address, from the last year, or null when they are not its staff. */
export const staffNotices = cache(async (slug: string): Promise<StaffNoticeRow[] | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return readData(await actor.supabase.rpc("staff_notices", { s: actor.schoolId })) ?? [];
});

/**
 * The staff whose first or last day is within the last 30 days or still to
 * come, with their designation. The admin's account is the school's, not a
 * person who joins or leaves.
 */
export async function readStaffChanges(actor: StaffActor): Promise<StaffChange[]> {
  const since = addDays(todayInIndia(), -INFO_DAYS);
  const [people, designations] = await Promise.all([
    actor.supabase
      .from("staff")
      .select("id, full_name, role, designation_id, joined_on, left_on, created_at, updated_at")
      .eq("school_id", actor.schoolId)
      .or(`joined_on.gt.${since},left_on.gt.${since}`),
    actor.supabase.from("staff_designations").select("id, name").eq("school_id", actor.schoolId),
  ]);
  const names = new Map((readData(designations) ?? []).map((d) => [d.id, d.name] as const));
  return (readData(people) ?? [])
    .filter((p) => !isAdminRole(p.role) && p.full_name)
    .map((p) => ({
      staffId: p.id,
      name: p.full_name!,
      designation: p.designation_id ? (names.get(p.designation_id) ?? null) : null,
      joinedOn: p.joined_on,
      leftOn: p.left_on,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    }));
}

/** Whether the person hid "What's happening in school" here (person_state.hides_school_news; shown until they do). */
export async function readHidesSchoolNews(actor: StaffActor): Promise<boolean> {
  const row = readData(
    await actor.supabase.from("person_state").select("hides_school_news").eq("school_id", actor.schoolId).maybeSingle(),
  );
  return row?.hides_school_news ?? false;
}
