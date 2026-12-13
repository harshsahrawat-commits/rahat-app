/**
 * The numbers on the Staff page's tiles (Harsh, 13 December 2026, answer a:
 * the Staff page opens with a tile for each part, each opening its own page).
 * Numbers only, from what the Staff pages already read (./setup-read.ts).
 * Pure; dates are India dates, "YYYY-MM-DD".
 */

type Dated = { from: string; to: string | null };

export type StaffTileInput = {
  staff: readonly { joinedOn: string | null; leftOn: string | null }[];
  kinds: readonly { active: boolean }[];
  designations: readonly { archived: boolean }[];
  shown: { name: string } | null;
  sections: readonly { id: string }[];
  classTeacherRows: readonly (Dated & { sectionId: string | null })[];
  otherRows: readonly Dated[];
};

export type StaffTileCounts = {
  /** Everyone the list shows as on the staff (someone added ahead of their first day too), and of them those with a last day ahead. */
  staff: { onStaff: number; leaving: number };
  kinds: number;
  titles: number;
  /** For the session shown: how many of its Sections have a Class teacher whose last day has not passed. Null with no session. */
  classTeachers: { session: string; have: number; all: number } | null;
  responsibilities: number;
};

// Counted as their pages list them: held until their last day has passed,
// so one given ahead of its first day counts too (ClassTeachersManager,
// ResponsibilitiesManager: "open" is to === null || to >= today).
const notEnded = (r: Dated, day: string) => r.to === null || r.to >= day;

export function staffTiles(d: StaffTileInput, today: string): StaffTileCounts {
  const onStaff = d.staff.filter((s) => s.leftOn === null || s.leftOn >= today);
  const sectionIds = new Set(d.sections.map((s) => s.id));
  const withOne = new Set(d.classTeacherRows.filter((r) => r.sectionId !== null && sectionIds.has(r.sectionId) && notEnded(r, today)).map((r) => r.sectionId));
  return {
    staff: { onStaff: onStaff.length, leaving: onStaff.filter((s) => s.leftOn !== null).length },
    kinds: d.kinds.filter((k) => k.active).length,
    titles: d.designations.filter((t) => !t.archived).length,
    classTeachers: d.shown ? { session: d.shown.name, have: withOne.size, all: sectionIds.size } : null,
    responsibilities: d.otherRows.filter((r) => notEnded(r, today)).length,
  };
}
