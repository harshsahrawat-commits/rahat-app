/**
 * The Staff list, in every employee's side menu (Harsh's answer (a), 14
 * December 2026): the school's staff by name, each opening that person's
 * page (app/[school]/staff/[staffId]), which every employee may read
 * (Harsh's decision 4 of 14 December 2026). The list shows only a name and
 * a post title, both of which that page already shows every employee.
 *
 * Pure: no Supabase, no React. The read is lib/staff-page/read.ts.
 */

/** One person as the read selects them. */
export type StaffListSource = {
  id: string;
  full_name: string | null;
  joined_on: string | null;
  left_on: string | null;
  staff_designations: { name: string | null } | null;
};

/** One row of the list. */
export type StaffListRow = { id: string; name: string; post: string | null };

export const STAFF_LIST_WORDS = {
  title: "Staff — Rahat",
  heading: "Staff",
  lead: "Everyone working at the school today. Open a name to see that person's page.",
  count: (n: number) => (n === 1 ? "1 person" : `${n} people`),
  none: "No one is on the school's staff yet.",
  /** Beside her own name. */
  you: "You",
} as const;

/**
 * Who is on the list today: whoever has joined by today (or has no joining
 * day) and whose last day is today or later (or not set), the same last-day
 * rule as her page's Part B (showsPartB). Sorted by name, as people look for
 * one another; a person with no name is left out rather than shown blank.
 */
export function staffListRows(rows: readonly StaffListSource[], today: string): StaffListRow[] {
  return rows
    .filter((r) => (r.joined_on === null || r.joined_on <= today) && (r.left_on === null || r.left_on >= today))
    .map((r) => ({ id: r.id, name: (r.full_name ?? "").trim(), post: r.staff_designations?.name?.trim() || null }))
    .filter((r) => r.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}
