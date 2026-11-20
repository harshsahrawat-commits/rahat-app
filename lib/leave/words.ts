/**
 * Words for days of leave that School set-up › Leave and the Leave page
 * share: "half a day", "1 day", "7.5 days", and the place a kind of leave
 * takes for a sick day ("First"). Plain apostrophes, sentence case.
 */

/** "half a day", "1 day", "7.5 days", "12 days". */
export function daysInWords(n: number): string {
  if (n === 0.5) return "half a day";
  if (n === 1) return "1 day";
  return `${n} days`;
}

const PLACES = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth"] as const;

/** "First" for 1, up to "Ninth"; the database keeps at most nine places. */
export function placeInWords(n: number): string {
  return PLACES[n - 1] ?? `Number ${n}`;
}

/** The most places a sick day may be taken from (leave_types_emergency_check). */
export const MOST_SICK_DAY_PLACES = PLACES.length;
