/**
 * The last day of an ability given to one person (staff_abilities), as the
 * admin's screens and the Rahat bar say it.
 *
 * One given for a single Section ends with that Section's year once the school
 * has started a later session, and is back when the year is reopened (#1741).
 * The database works that out each time it asks what a person may do
 * (my_abilities(), migration 20261226190000) and never writes it on the row,
 * so a screen that read the row alone would show a last year's ability as
 * still held. supabase/rls.integration.test.ts compares the two.
 *
 * The year's day is said only once it has passed. Where a session is started
 * early, the ability still holds to that day, and until then the admin can end
 * it sooner, as any with no last day.
 */

type Year = { startsOn: string; endsOn: string };

export function abilityLastDay(
  ability: { given: boolean; to: string | null },
  /** The year of the ability's Section; null for the whole school or some Classes, which run on. */
  sectionYear: Year | null,
  /** The first day of the session the school works in; null before its first. */
  currentStartsOn: string | null,
  today: string,
): string | null {
  // One taken away stays taken away: ending it would open the children again.
  if (!ability.given || !sectionYear || currentStartsOn === null || sectionYear.startsOn >= currentStartsOn) return ability.to;
  if (sectionYear.endsOn >= today || (ability.to !== null && ability.to <= sectionYear.endsOn)) return ability.to;
  return sectionYear.endsOn;
}
