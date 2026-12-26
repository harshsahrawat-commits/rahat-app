/**
 * The last day of an ability given to one person (staff_abilities), as the
 * admin's screens and the Rahat bar say it.
 *
 * One given for a single Section ends with that Section's year once the school
 * has started a later session, and is back when the year is reopened (#1741).
 * The database works that out each time it asks what a person may do
 * (my_abilities(), migration 20261226190000) and never writes it on the row,
 * so a screen that read the row alone would show a last year's ability as
 * still held, or name a later day than the one it stops on.
 * supabase/rls.integration.test.ts compares the two.
 */

type Year = { startsOn: string; endsOn: string };

export function abilityLastDay(
  ability: { code: string; given: boolean; to: string | null },
  /** The year of the ability's Section; null for the whole school or some Classes, which run on. */
  sectionYear: Year | null,
  /** The first day of the session the school works in; null before its first. */
  currentStartsOn: string | null,
): string | null {
  // One taken away stays taken away: ending it would open the children again. "Admit children" holds on, for the
  // leavings of the old year still to be recorded.
  if (!ability.given || ability.code === "pupils.admit") return ability.to;
  if (!sectionYear || currentStartsOn === null || sectionYear.startsOn >= currentStartsOn) return ability.to;
  return ability.to !== null && ability.to <= sectionYear.endsOn ? ability.to : sectionYear.endsOn;
}
