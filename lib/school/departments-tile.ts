/**
 * The principal's "Departments" tile on the home page (docs/departments.md,
 * "A notice to a department, and the principal's tile"): one line for each switched-on department, with
 * how many messages to it are open and how long the oldest has waited.
 * Counts only, never a name or a word of a message, from
 * department_work_counts(), which answers the admin and the Principal kind
 * and nobody else (migration 20261121180000). Nothing from a department
 * reaches the principal item by item.
 *
 * Who: the principal as the database knows them (schools_i_principal(), as
 * the other tiles read it), and the admin, who sees every tile the principal
 * sees (Harsh, 13 December 2026). A failed read is said on the tile ("Couldn't
 * count..."), never shown as a count or left out as if there were nothing.
 */

import { isAdminRole } from "@/lib/roles";
import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";

type Actor = Pick<StaffActor, "supabase" | "schoolId" | "role">;

/** One department's line: its name, how many are open, and when the oldest open one reached it. */
export type DepartmentLine = { name: string; open: number; oldestSince: string | null };

export type DepartmentsTile = { lines: DepartmentLine[] } | { failed: true };

/** The tile for the principal and the admin, or null for anyone else. */
export async function readDepartmentsTile(actor: Actor): Promise<DepartmentsTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    if (!isAdminRole(actor.role)) {
      const leads = readData(await actor.supabase.rpc("schools_i_principal")) ?? [];
      if (!leads.includes(actor.schoolId)) return null;
    }
    const [counts, names] = await Promise.all([
      actor.supabase.rpc("department_work_counts", { s: actor.schoolId }),
      actor.supabase.from("departments").select("id, name").eq("school_id", actor.schoolId),
    ]);
    const nameOf = new Map((readData(names) ?? []).map((d) => [d.id, d.name]));
    // department_work_counts() gives the school's order already.
    const lines = (readData(counts) ?? []).map((c) => ({
      name: nameOf.get(c.department_id) ?? DEPARTMENTS_TILE_WORDS.aDepartment,
      open: c.open_count,
      oldestSince: c.oldest_since,
    }));
    return { lines };
  } catch (error) {
    // Said on the tile, never shown as a count or left out (the home page still opens).
    console.error("[departments tile] couldn't count the departments' work:", error);
    return { failed: true };
  }
}

export const DEPARTMENTS_TILE_WORDS = {
  label: "Departments",
  /** The total, large. */
  count: (n: number) => `${n} open`,
  /** Under the total. */
  line: "messages to the school's departments",
  none: "Nothing is open in any department.",
  failed: "Couldn't count the departments' work. Reload the page to try again.",
  aDepartment: "A department",
  /** One department's line: "Finance: 2 open, the oldest for 3 days". */
  department: (name: string, open: number, waited: string | null) =>
    open === 0 ? `${name}: nothing open` : waited === null ? `${name}: ${open} open` : `${name}: ${open} open, ${waited}`,
  /** How long the oldest has waited, by whole days in India's time. */
  waited: (open: number, days: number) => {
    const span = days === 1 ? "1 day" : `${days} days`;
    if (days <= 0) return open === 1 ? "since today" : "the oldest since today";
    return open === 1 ? `for ${span}` : `the oldest for ${span}`;
  },
};

/** India's calendar day of an instant, as YYYY-MM-DD. */
function indianDay(at: number): string {
  return new Date(at + 330 * 60_000).toISOString().slice(0, 10);
}

/** Whole calendar days from one day to another, in India's time. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type DepartmentsTileWords = { label: string; count: string | null; line: string; lines: string[]; failed: boolean };

/** What the tile says: its label, the total large, the line under it, and one line per department. */
export function departmentsTileWords(tile: DepartmentsTile, now: number): DepartmentsTileWords {
  const w = DEPARTMENTS_TILE_WORDS;
  if ("failed" in tile) return { label: w.label, count: null, line: w.failed, lines: [], failed: true };
  const total = tile.lines.reduce((sum, l) => sum + l.open, 0);
  const today = indianDay(now);
  const lines = tile.lines.map((l) => {
    const since = l.oldestSince ? Date.parse(l.oldestSince) : NaN;
    const waited = l.open > 0 && Number.isFinite(since) ? w.waited(l.open, daysBetween(indianDay(since), today)) : null;
    return w.department(l.name, l.open, waited);
  });
  if (total === 0) return { label: w.label, count: null, line: w.none, lines, failed: false };
  return { label: w.label, count: w.count(total), line: w.line, lines, failed: false };
}
