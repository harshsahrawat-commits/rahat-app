/**
 * Choosing a new child's Section by its free seats (docs/admissions.md, the
 * journey, step 5): Rahat suggests the Section with the most free seats, says
 * how full each one is, and says plainly when one is full. It never refuses:
 * a Section's capacity is advisory ("Rahat never turns a child away because a
 * Section is full"), and a school that keeps strictly to its seats would not
 * have taken the child.
 *
 * Pure, so the admit page and the tests share it.
 */

/** A Section as the admit page offers it: its label, its seats and the children in it now. */
export type SectionSeats = {
  id: string;
  label: string;
  /** The seats the admin recorded for it (School set-up), or none. */
  capacity: number | null;
  /** Children holding an open place in it. */
  children: number;
};

/** Whether the Section has no free seat left. A Section with no seats recorded is never full. */
export function isFull(section: SectionSeats): boolean {
  return section.capacity !== null && section.children >= section.capacity;
}

/**
 * The Section to suggest: the one with the most free seats; when no seats
 * are recorded, the one with the fewest children; a full Section only when
 * every Section is full (then the least over). Ties keep the order given,
 * which is the Sections' own order (A before B). Null when there are none.
 */
export function suggestSection(sections: readonly SectionSeats[]): string | null {
  const withRoom = sections.filter((s) => s.capacity !== null && !isFull(s));
  if (withRoom.length > 0) return pick(withRoom, (s) => s.capacity! - s.children);
  const unrecorded = sections.filter((s) => s.capacity === null);
  if (unrecorded.length > 0) return pick(unrecorded, (s) => -s.children);
  if (sections.length > 0) return pick(sections, (s) => s.capacity! - s.children);
  return null;
}

function pick(sections: readonly SectionSeats[], score: (s: SectionSeats) => number): string {
  let best = sections[0]!;
  for (const s of sections) if (score(s) > score(best)) best = s;
  return best.id;
}

/**
 * The next roll number in a Section: one more than the highest number
 * already given there ("1" when none is). A roll written with letters
 * ("12A") does not count. The office can change it or leave it empty.
 */
export function nextRollNo(rolls: readonly (string | null)[]): string {
  let highest = 0;
  for (const r of rolls) {
    const n = /^\s*(\d{1,9})\s*$/.exec(r ?? "");
    if (n) highest = Math.max(highest, Number(n[1]));
  }
  return String(highest + 1);
}
