/**
 * The Timetable in Charge's reach over a teaching group (docs/timetable.md,
 * "Who enters the week"; audit F-250): the group's lessons are theirs to
 * write when every Section it draws from is one of theirs, as
 * writes_timetable_for_group() (migration 20261209050000) decides. A group
 * with no Section is nobody's but the admin's. The tenant suite compares the
 * two on a real database.
 */
export function groupIsMine(sectionIds: readonly string[], mine: ReadonlySet<string>): boolean {
  return sectionIds.length > 0 && sectionIds.every((id) => mine.has(id));
}
