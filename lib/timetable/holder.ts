/**
 * The Timetable in Charge's reach over a teaching group (docs/timetable.md,
 * "Who enters the week"; audit F-250): the group's lessons are theirs to
 * write when every Section it draws from is one of theirs, as
 * writes_timetable_for_group() (migration 20261213100000) decides. A group
 * with no Section is nobody's but the admin's. The tenant suite compares the
 * two on a real database.
 */
export function groupIsMine(sectionIds: readonly string[], mine: ReadonlySet<string>): boolean {
  return sectionIds.length > 0 && sectionIds.every((id) => mine.has(id));
}

/**
 * Of the groups a Section's week shows, those the person may offer and change:
 * all of them for the admin (`mine` null), and for the Timetable in Charge only
 * the groups every Section of which is theirs. A group drawn from their Section
 * and another Class is shown, locked, as the admin's. `drawn` holds one row for
 * each Section each of those groups draws from.
 */
export function groupsTheirs(
  groupIds: readonly string[],
  drawn: readonly { teaching_group_id: string; section_id: string }[],
  mine: ReadonlySet<string> | null,
): Set<string> {
  if (!mine) return new Set(groupIds);
  const sections = new Map<string, string[]>();
  for (const row of drawn) sections.set(row.teaching_group_id, [...(sections.get(row.teaching_group_id) ?? []), row.section_id]);
  return new Set(groupIds.filter((id) => groupIsMine(sections.get(id) ?? [], mine)));
}
