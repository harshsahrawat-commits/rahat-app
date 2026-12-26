/**
 * House points as the admin types and reads them (docs/school-architecture.md,
 * "A house has points, and only the admin and the principal see every house's";
 * migration 20261224020000). The database decides again what it keeps, and
 * supabase/rls.integration.test.ts holds the two to the same answer.
 */

/** The most one entry may give a house, or take off it. */
export const HOUSE_POINTS_MAX = 1000;
/** The longest "What for". */
export const HOUSE_POINTS_REASON_MAX = 120;

/**
 * What was typed beside a house: a whole number, below 0 to take points off;
 * null for an empty box or a 0, which gives that house nothing; "wrong" for
 * anything else. A space counts only round the number and after its sign:
 * "20 5" is no 205.
 */
export function typedPoints(typed: string): number | null | "wrong" {
  const text = typed.trim().replace(/^[−–]/, "-").replace(/^([+-])\s+/, "$1");
  if (text === "") return null;
  if (!/^[+-]?\d+$/.test(text)) return "wrong";
  const points = Number(text);
  if (Math.abs(points) > HOUSE_POINTS_MAX) return "wrong";
  return points === 0 ? null : points;
}

/** A house's total: "35", or "−5" with a true minus sign. */
export const totalInWords = (points: number) => (points < 0 ? `−${-points}` : String(points));

/** One entry: "+20" or "−5". */
export const pointsInWords = (points: number) => (points < 0 ? totalInWords(points) : `+${points}`);
