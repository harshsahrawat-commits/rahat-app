/**
 * Reading the Fee plan page's boxes (docs/fees.md, part 2): what Mr Arun
 * types for a head, an amount or a concession, checked here only so a mistake
 * comes back in plain words before the database refuses it. The database
 * holds every rule itself (migration 20261222010000): a name of 1 to 60
 * letters, months 1 to 12, a due day 1 to 28, an amount under one crore with
 * paise at most, a concession above 0% and at most 100%.
 *
 * Pure, so it is tested without a database.
 */

/**
 * The calendar months (1 = January) in the order a school's year runs, from the
 * month its session starts. No month is assumed: schools differ (the owner, 22
 * December 2026).
 */
export function yearMonths(firstMonth: number): number[] {
  return Array.from({ length: 12 }, (_, at) => ((firstMonth - 1 + at) % 12) + 1);
}

/** The month of a stored day: 6 for "2026-06-15". */
export function firstMonthOf(day: string): number {
  return Number(day.slice(5, 7));
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Apr", for calendar month 4. */
export function monthShort(month: number): string {
  return MONTH_SHORT[month - 1] ?? String(month);
}

/**
 * The months a head is charged, in words: "Every month", "Every month but
 * Jun", or the months listed in the school's year order ("Apr, Oct").
 */
export function monthsWords(months: readonly number[], firstMonth: number): string {
  const held = new Set(months);
  const year = yearMonths(firstMonth);
  const off = year.filter((m) => !held.has(m));
  if (off.length === 0) return "Every month";
  if (off.length <= 3) return `Every month but ${off.map(monthShort).join(", ")}`;
  return year.filter((m) => held.has(m)).map(monthShort).join(", ");
}

/** A name as the database keeps it: trimmed, 1 to 60 letters; null otherwise. */
export function nameFrom(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  return name.length >= 1 && name.length <= 60 ? name : null;
}

/**
 * An amount typed in rupees ("5000", "5,000", "₹1,500.50"); null when it is
 * not one, is negative, has more than two decimals or reaches one crore.
 * An empty box is "no amount" (undefined), which removes a Class's rate.
 */
export function amountFrom(raw: unknown): number | null | undefined {
  if (typeof raw !== "string") return undefined;
  const typed = raw.trim().replace(/^₹\s*/, "").replace(/,/g, "");
  if (typed === "") return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(typed)) return null;
  const amount = Number(typed);
  return amount < 10_000_000 ? amount : null;
}

/** A concession's percentage, above 0 and at most 100, two decimals at most; null otherwise. */
export function percentFrom(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const typed = raw.trim().replace(/%$/, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(typed)) return null;
  const percent = Number(typed);
  return percent > 0 && percent <= 100 ? percent : null;
}

/** A due day, 1 to 28 (every month has one); null otherwise. */
export function dueDayFrom(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^\d{1,2}$/.test(raw.trim())) return null;
  const day = Number(raw.trim());
  return day >= 1 && day <= 28 ? day : null;
}

/** The months ticked ("4", "5", ...), each 1 to 12, at least one, in the order the page lists them; null otherwise. */
export function monthsFrom(raw: readonly unknown[]): number[] | null {
  const months = new Set<number>();
  for (const value of raw) {
    if (typeof value !== "string" || !/^\d{1,2}$/.test(value)) return null;
    const month = Number(value);
    if (month < 1 || month > 12) return null;
    months.add(month);
  }
  return months.size > 0 ? [...months] : null;
}

/**
 * A short value new on every save, for the address a save sends the browser
 * back to: the same address twice in a row leaves the old page on screen
 * until a reload. Time in milliseconds, in base 36, plus two random letters
 * for two saves in one millisecond.
 */
export function saveMark(now: number = Date.now(), random: () => number = Math.random): string {
  return `${now.toString(36)}${Math.floor(random() * 1296).toString(36).padStart(2, "0")}`;
}
