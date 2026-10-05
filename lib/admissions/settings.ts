/**
 * Admissions settings, the pure part (docs/admissions.md, step 2): the states
 * a Class can be in for applications, ages kept in months and said in years,
 * the date a child's age is counted on, and Delhi's ages for entry level.
 *
 * Shared by the settings page, its actions and the tests; the database works
 * the states out itself (admission_class_states, migration 20261005140000).
 */

/** A Class's state for applications, as the database works it out. */
export type ClassState = "closed" | "not_offered" | "waiting_list" | "open" | "full" | "needs_seats";

export const CLASS_STATES: readonly ClassState[] = ["closed", "not_offered", "waiting_list", "open", "full", "needs_seats"];

/** Whether a parent who picks this Class gets the admission form (otherwise the waiting list, or nothing). */
export function opensAdmissionForm(state: ClassState): boolean {
  return state === "open";
}

/** "3 years", "3 years 6 months", "6 months". */
export function monthsInWords(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years === 1 ? "1 year" : `${years} years`;
  const m = rest === 1 ? "1 month" : `${rest} months`;
  if (years === 0) return m;
  return rest === 0 ? y : `${y} ${m}`;
}

/** An age rule in words: "3 years to under 4 years", or "3 years or older". */
export function ageRuleInWords(minMonths: number, maxMonths: number | null): string {
  return maxMonths === null ? `${monthsInWords(minMonths)} or older` : `${monthsInWords(minMonths)} to under ${monthsInWords(maxMonths)}`;
}

/** Years and months typed by a person, as months; null for anything that is not a sensible age. */
export function toMonths(years: string, months: string): number | null {
  const y = years.trim() === "" ? 0 : Number(years);
  const m = months.trim() === "" ? 0 : Number(months);
  if (!Number.isInteger(y) || !Number.isInteger(m) || y < 0 || y > 30 || m < 0 || m > 11) return null;
  if (years.trim() === "" && months.trim() === "") return null;
  return y * 12 + m;
}

/**
 * The day a child's age is counted on for a session: 31 March of the year the
 * session starts in (Delhi's rule, "age as on 31 March"; 2026-27 counts on
 * 31 March 2026). A school can change it for a Class.
 */
export function referenceDateFor(sessionStartsOn: string): string {
  return `${sessionStartsOn.slice(0, 4)}-03-31`;
}

/**
 * The child's age in whole months on a day, from their date of birth (both
 * "YYYY-MM-DD"): a month is complete on the same day of the month.
 */
export function ageInMonths(dateOfBirth: string, onDay: string): number {
  const [by, bm, bd] = dateOfBirth.split("-").map(Number) as [number, number, number];
  const [y, m, d] = onDay.split("-").map(Number) as [number, number, number];
  return (y - by) * 12 + (m - bm) - (d < bd ? 1 : 0);
}

/**
 * Delhi's ages for entry-level admissions in 2026-27 (Directorate of
 * Education, circular of 22 November 2025): Nursery 3+ to under 4, KG 4+ to
 * under 5, Class I 5+ to under 6, as on 31 March 2026; the head may relax an
 * age by up to a month. Later years change (Class I at 6+ from 2028-29), so
 * the settings page fills these in only when asked, and says which year they
 * are for.
 */
export const DELHI_ENTRY_AGES_2026 = {
  nursery: { minMonths: 36, maxMonths: 48 },
  kg: { minMonths: 48, maxMonths: 60 },
  classOne: { minMonths: 60, maxMonths: 72 },
  relaxationDays: 30,
} as const;
