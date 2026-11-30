/**
 * One place per child in a Section today. A child can hold two places in one
 * Section on the same day: a place that ends today and one that begins today
 * (#1076). Every list of a Section's children keeps the newer place, so the
 * Section's page, its results and its report cards show the same roll number.
 *
 * Pure: no Supabase, no React.
 */

type Place = { student_id: string; valid_from: string | null; valid_to: string | null };

/** The newer place first: the later start, then the open place, then the later end. */
function newerFirst(a: Place, b: Place): number {
  const from = (b.valid_from ?? "").localeCompare(a.valid_from ?? "");
  if (from !== 0) return from;
  if (a.valid_to === b.valid_to) return 0;
  if (a.valid_to === null) return -1;
  if (b.valid_to === null) return 1;
  return b.valid_to.localeCompare(a.valid_to);
}

/** Each child's one place today: the newer of two in the same Section. */
export function onePlacePerChild<T extends Place>(places: readonly T[]): T[] {
  const seen = new Set<string>();
  return [...places].sort(newerFirst).filter((p) => (seen.has(p.student_id) ? false : (seen.add(p.student_id), true)));
}
