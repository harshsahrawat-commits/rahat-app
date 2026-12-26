/**
 * Giving a Section its houses on the screen (School set-up › Clubs, houses
 * and teams › Give houses): what the admin has chosen and not saved yet, how
 * many of the Section's children each house then has, and "Share evenly".
 * Nothing here saves; change_student_group_children() does, and it decides
 * who may (migration 20261223080000).
 *
 * Pure, so every rule is tested in the file beside this one.
 */

/** One child of the Section, with the house they are in today; null while they have none. */
export type HouseChild = { id: string; house: string | null };

/** One place a child has or had in a house: its first day and its last, null while it runs on. */
export type HousePlace = { student: string; house: string; from: string; to: string | null };

/**
 * Each child's house on a day: of the place that has begun by then and has
 * not ended before it, first and last days included. The same rule as
 * houses_by_section(), whose counts stand on the same page; one test in
 * supabase/rls.integration.test.ts holds the two together.
 */
export function housesOn(places: readonly HousePlace[], day: string): Map<string, string> {
  return new Map(places.filter((p) => p.from <= day && (p.to === null || p.to >= day)).map((p) => [p.student, p.house]));
}

/** The admin's choices on the page, by child: a house, or null for none. A child not here keeps what is saved. */
export type HouseChoices = Readonly<Record<string, string | null>>;

/** The choices that still can be saved: a house closed since it was chosen is no choice. */
export function runningChoices(choices: HouseChoices, houses: readonly string[]): HouseChoices {
  return Object.fromEntries(Object.entries(choices).filter(([, house]) => house === null || houses.includes(house)));
}

/** The house the page shows for a child: the admin's choice, or else the one saved. */
export function houseOf(child: HouseChild, choices: HouseChoices): string | null {
  return Object.hasOwn(choices, child.id) ? choices[child.id]! : child.house;
}

/** The choices that differ from what is saved, in the children's order. */
export function unsavedHouses(children: readonly HouseChild[], choices: HouseChoices): { student: string; house: string | null }[] {
  return children.flatMap((c) => (houseOf(c, choices) === c.house ? [] : [{ student: c.id, house: houseOf(c, choices) }]));
}

/** How many of the Section's children each house has, the admin's choices included, and how many have none. */
export function houseCounts(
  children: readonly HouseChild[],
  choices: HouseChoices,
  houses: readonly string[],
): { houses: Record<string, number>; none: number } {
  const counts: Record<string, number> = Object.fromEntries(houses.map((h) => [h, 0]));
  let none = 0;
  for (const c of children) {
    const house = houseOf(c, choices);
    if (house !== null && Object.hasOwn(counts, house)) counts[house]!++;
    else none++;
  }
  return { houses: counts, none };
}

/**
 * A house for each child who has none: the one with the fewest of this
 * Section's children, then the fewest in the whole school, then the first in
 * the houses' own order. A child who has a house, saved or just chosen, is
 * never moved. `inSchool` is each house's children today, as saved.
 */
export function shareEvenly(
  children: readonly HouseChild[],
  choices: HouseChoices,
  houses: readonly string[],
  inSchool: Readonly<Record<string, number>>,
): Record<string, string> {
  if (houses.length === 0) return {};
  const here = houseCounts(children, choices, houses).houses;
  const saved = houseCounts(children, {}, houses).houses;
  // The school's own count, with what is chosen on this page in place of what is saved.
  const all = Object.fromEntries(houses.map((h) => [h, (inSchool[h] ?? 0) - saved[h]! + here[h]!]));
  const given: Record<string, string> = {};
  for (const c of children) {
    if (houseOf(c, choices) !== null) continue;
    const house = houses.reduce((best, h) => (here[h]! < here[best]! || (here[h] === here[best] && all[h]! < all[best]!) ? h : best));
    given[c.id] = house;
    here[house]!++;
    all[house]!++;
  }
  return given;
}
