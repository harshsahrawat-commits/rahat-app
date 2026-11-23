/**
 * When a dated row still counts as running: a teacher on a teaching group, a
 * Class teacher or another responsibility, or one person's ability. One rule,
 * shared by the School set-up and Staff pages, their actions and Rahat (#647).
 *
 * A row holds through its last day. One with no last day set, or a last day
 * on or after the day asked, is still running on that day. A school's own
 * files can end every row on the session's last day (NextGen's import gives
 * each 31 March 2027), and the admin must still be able to end one early or
 * hand a Section over mid-year.
 *
 * Ending a row on a day moves its last day earlier, never later: a row that
 * already ends on or before that day is left as it is, and the admin is told
 * the day it ends. Pure, so the pages, the actions and the bar's tools use the
 * same words for the same rule, and it is tested directly.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Still running on `day` or after it: no last day, or a last day on or after it. */
export function runsOnOrAfter(to: string | null, day: string): boolean {
  return to === null || to >= day;
}

/** A row an end on `day` would change: no last day, or a later one. */
export function endsAfter(to: string | null, day: string): boolean {
  return to === null || to > day;
}

function checked(day: string): string {
  // The day goes into a PostgREST filter, so only a plain date may.
  if (!DAY.test(day)) throw new Error(`not a day: ${day}`);
  return day;
}

/** runsOnOrAfter, as a PostgREST `.or()` filter on `valid_to`. */
export function runsOnOrAfterFilter(day: string): string {
  return `valid_to.is.null,valid_to.gte.${checked(day)}`;
}

/** endsAfter, as a PostgREST `.or()` filter on `valid_to`. */
export function endsAfterFilter(day: string): string {
  return `valid_to.is.null,valid_to.gt.${checked(day)}`;
}

/** The first of some rows to start: the one an end or a hand-over on a day is about. */
export function firstToStart<T extends { from: string }>(rows: readonly T[]): T | null {
  return rows.reduce<T | null>((first, r) => (first === null || r.from < first.from ? r : first), null);
}

/**
 * Whether saving a person's last day at the school ends what they hold: a day
 * set where there was none, or moved earlier. The database then ends every
 * Class teacher post, other responsibility, teaching and department place of
 * theirs that runs past it (staff_left_ends_assignments, #323), and records
 * what it ended. The Staff page and the bar's card say so.
 */
export function leavingEnds(was: string | null, now: string | null): boolean {
  return now !== null && (was === null || now < was);
}

/**
 * Whether saving it gives back what an earlier last day ended: the day moved
 * later, or cleared. The database stretches each one back to where it ran
 * before, never past the new day, unless it was changed since or someone
 * else holds it now (staff_left_back, migration 20261123120000; #921).
 */
export function leavingGivesBack(was: string | null, now: string | null): boolean {
  return was !== null && (now === null || now > was);
}
