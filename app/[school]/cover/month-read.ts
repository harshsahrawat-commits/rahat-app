/**
 * The reads behind the principal's "Substitutions this month" (docs/timetable.md,
 * "Substitutions this month"; the owner's decision 8a of 15 November 2026): the
 * tile on the home page and its page of each teacher's count. For the
 * principal as the database knows them (schools_i_principal(): the
 * Principal kind, not an in-charge of only some Classes), as the salaries
 * tile asks it, and the admin (Harsh, 13 December 2026), and no one else. Covers, lessons and names are read by
 * every member of staff, under the person's own sign-in.
 *
 * The covers counted are readCountedCovers()'s: those that stand and whose
 * lesson the school teaches on the cover's day (#868).
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import type { DatedCalendar } from "@/lib/calendar/days";
import { readData } from "@/lib/supabase/read-guard";
import { monthEnd, monthOf } from "@/lib/pay/salaries";
import { coverMonth, type CoverMonth } from "@/lib/timetable/cover-month";
import { isAdminRole } from "@/lib/roles";
import { inPieces, readCountedCovers } from "./read";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

/** Whether the person is the school's principal, as the database counts them. Throws when the read fails (readData). */
export async function isThePrincipal(actor: Actor): Promise<boolean> {
  // Only a principal's account can be the principal; nobody else is asked.
  if (actor.role !== "principal") return false;
  const leads = readData(await actor.supabase.rpc("schools_i_principal")) ?? [];
  return leads.includes(actor.schoolId);
}

/**
 * Whether the person sees "Your school at a glance" on the home page and the
 * pages its tiles open: the admin, who sees every tile the principal sees
 * (Harsh, 13 December 2026), and the principal as the database counts them.
 * The admin is not asked about, since her account kind is the admin's in this
 * school. Throws when the read fails (readData).
 */
export async function seesTheSchoolAtAGlance(actor: Actor): Promise<boolean> {
  if (isAdminRole(actor.role)) return true;
  return isThePrincipal(actor);
}

/**
 * One month's covers, counted per teacher. `month` is its first day. With
 * `names: false` (the tile, which shows only numbers) no name is read.
 * Throws when a read fails.
 */
export async function readCoverMonth(
  actor: Actor,
  month: string,
  today: string,
  calendars: readonly DatedCalendar[],
  { names = true }: { names?: boolean } = {},
): Promise<CoverMonth> {
  const { supabase, schoolId } = actor;
  const covers = await readCountedCovers(supabase, schoolId, month, monthEnd(month), calendars);
  const ids = names ? [...new Set(covers.map((c) => c.staffId))] : [];
  // Past staff included: someone who covered and has since left still covered.
  const people = (
    await Promise.all(inPieces(ids).map(async (piece) => readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", piece)) ?? []))
  ).flat();
  return coverMonth(
    month,
    covers,
    today,
    new Map(people.map((p) => [p.id, p.full_name ?? p.email ?? ""] as const)),
  );
}

export type CoversTile = CoverMonth | { failed: true };

/**
 * The tile for the principal and the admin: this month's covers, or null for anyone else.
 * A failed read is said on the tile, never shown as a count or left out as if
 * there were nothing to say, and the home page still opens.
 */
export async function readCoversTile(actor: Actor, today: string, calendars: () => Promise<readonly DatedCalendar[]>): Promise<CoversTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!(await seesTheSchoolAtAGlance(actor))) return null;
    return await readCoverMonth(actor, monthOf(today), today, await calendars(), { names: false });
  } catch (error) {
    console.error("[covers tile] couldn't count this month's covers:", error);
    return { failed: true };
  }
}
