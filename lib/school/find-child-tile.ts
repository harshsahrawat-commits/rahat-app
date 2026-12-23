/**
 * The "Find child" tile of "Your school at a glance" for the principal and
 * the admin (should-haves c45 and b32; Harsh's words for audit F-160, 5
 * December 2026: "be able to view any student, any class, and their
 * performances"). The tile is a search: the Students page's own "Find child"
 * box leads it, and a name or admission number opens the Students page's
 * answer, where each child opens their page with marks, attendance, remarks
 * and leave. Under the box, how many children the school has, as the
 * Students page counts them. It carries no link to the Students page, so it
 * never reads as a second Students row (the coordinator, 22 December 2026).
 *
 * Harsh chose this tile on 22 December 2026 (option (a)), with one limit:
 * nothing on the home page repeats a button or section of the side menu. So
 * there is no Staff tile (People is in the menu, and "On leave today" already
 * says who is away) and no Classes tile (Classes is in the menu); the Find
 * child box is not in the menu, and the Rahat bar answers where a child is
 * but opens no child's page.
 *
 * Who: the principal as the database knows them (schools_i_principal(), as
 * the other tiles read it), and the admin, who sees every tile the principal
 * sees (Harsh, 13 December 2026, D-0022). A failed count is said on the tile,
 * never shown as a number; the box is there all the same, since the search
 * reads on its own.
 */

import { isAdminRole } from "@/lib/roles";
import { readCount, readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

export type ChildrenTile = { children: number } | { failed: true };

/** The tile for the principal and the admin, or null for anyone else. */
export async function readChildrenTile(actor: Actor): Promise<ChildrenTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!isAdminRole(actor.role)) {
      const leads = readData(await actor.supabase.rpc("schools_i_principal")) ?? [];
      if (!leads.includes(actor.schoolId)) return null;
    }
    // The Students page's own count: every child of the school who is not archived (app/[school]/students/read.ts).
    const children = readCount(
      await actor.supabase.from("students").select("id", { count: "exact", head: true }).eq("school_id", actor.schoolId).is("archived_at", null),
    );
    return { children };
  } catch (error) {
    // Said on the tile, never shown as a count or left out (the home page still opens).
    console.error("[children tile] couldn't count the children:", error);
    return { failed: true };
  }
}

export const CHILDREN_TILE_WORDS = {
  /** Under the box, with Indian grouping: "1,240 children", "1,24,000 children". */
  count: (children: number) => (children === 1 ? "1 child" : `${children.toLocaleString("en-IN")} children`),
  none: "No children are in the school yet.",
  failed: "Couldn't count the children. Reload the page to try again.",
} as const;
