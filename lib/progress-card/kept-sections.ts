/**
 * The Sections whose progress cards a person keeps, as the screens list them
 * (audit F-162; #1798 review). The database decides which Sections those are
 * (progress_card_sections(): this year's where the person is Class teacher
 * today, and the year just before's for whoever was its Class teacher on that
 * year's last day, or the admin). This only names each one and marks last
 * year's, "UKG-A, 2025-26", from its session's last day, so the pages can say
 * that year is over and Your Class and Classes can link back to it. Kept free
 * of the database client so a database test can compare it with
 * progress_card_sections() on a real Postgres (CLAUDE.md, "A rule the
 * database decides").
 */

import { sectionLabel } from "@/lib/school/labels";

/** One Section of the database's list, with its Class and session as the page reads them. */
export type KeptSectionRow = {
  id: string;
  name: string | null;
  class_levels: { name: string; short_name: string; sort_order: number } | null;
  academic_sessions: { name: string; ends_on: string } | null;
};

/** closedYear: the session's name once its last day has passed (last year's), else null. */
export type KeptSection = { id: string; label: string; closedYear: string | null };

/** The Sections named, this year's first, then by Class and Section name; a row missing its Class or session is left out. */
export function keptSections(rows: readonly KeptSectionRow[], today: string): KeptSection[] {
  return rows
    .flatMap((s) => {
      if (!s.class_levels || !s.academic_sessions) return [];
      const closed = s.academic_sessions.ends_on < today;
      return [
        {
          id: s.id,
          label: sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name),
          closedYear: closed ? s.academic_sessions.name : null,
          order: s.class_levels.sort_order,
          name: s.name ?? "",
        },
      ];
    })
    .sort((a, b) => Number(a.closedYear !== null) - Number(b.closedYear !== null) || a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }))
    .map(({ id, label, closedYear }) => ({ id, label, closedYear }));
}
