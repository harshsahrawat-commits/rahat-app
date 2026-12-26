/**
 * The "House points" tile of "Your school at a glance": every running house's
 * points this year, by name and never by rank, each opening its house's page
 * (docs/school-architecture.md, "A house has points, and only the admin and
 * the principal see every house's"). It is the principal's one way to all the
 * totals side by side (the owner, 22 December 2026: "Yes, the principal should
 * see every house's total."); what each was for stays the admin's, on School
 * set-up › Clubs, houses and teams › House points.
 *
 * Who: the principal as the database knows them (schools_i_principal(), as
 * the other tiles read it), and the admin, who sees every tile the principal
 * sees (Harsh, 13 December 2026, D-0022). house_points_totals() decides again.
 * There is no tile while no house has points this year, so a school that keeps
 * none never sees it. A failed read is said on the tile, never shown as a
 * house at 0.
 */

import { isAdminRole } from "@/lib/roles";
import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import { isHouseColour, type HouseColour } from "@/lib/school/student-groups";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

export type HousePointsTile = { houses: { id: string; name: string; colour: HouseColour | null; points: number }[] } | { failed: true };

/** The tile for the principal and the admin, or null for anyone else and while no house has points. */
export async function readHousePointsTile(actor: Actor): Promise<HousePointsTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!isAdminRole(actor.role)) {
      const leads = readData(await actor.supabase.rpc("schools_i_principal")) ?? [];
      if (!leads.includes(actor.schoolId)) return null;
    }
    const totals = readData(await actor.supabase.rpc("house_points_totals", { p_school: actor.schoolId })) ?? [];
    if (totals.every((t) => t.points === 0)) return null;
    const named = readData(await actor.supabase.from("student_groups").select("id, name, colour").eq("school_id", actor.schoolId).eq("kind", "house")) ?? [];
    const byId = new Map(named.map((h) => [h.id, h] as const));
    // house_points_totals() gives them by name already.
    const houses = totals.flatMap((t) => {
      const house = byId.get(t.group_id);
      return house ? [{ id: house.id, name: house.name, colour: isHouseColour(house.colour) ? house.colour : null, points: t.points }] : [];
    });
    return { houses };
  } catch (error) {
    // Said on the tile, never left out or shown as 0 (the home page still opens).
    console.error("[house points tile] couldn't read the houses' points:", error);
    return { failed: true };
  }
}

export const HOUSE_POINTS_TILE_WORDS = {
  label: "House points",
  /** Over the houses, which stand by name. */
  line: "This year so far",
  failed: "Couldn't read the houses' points. Reload the page to try again.",
} as const;
