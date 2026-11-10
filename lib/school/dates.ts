/**
 * Dates as School set-up writes them: in words, day first, as an Indian school
 * writes a date ("1 April 2026"), never as 01/04/2026, which a laptop set to
 * American English would read as 4 January.
 *
 * Dates are stored as plain calendar days (Postgres `date`, "2026-04-01"), so
 * they are read and written in UTC here: no time zone can move a day.
 */

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const DAY_NO_YEAR = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function parse(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : d;
}

/** "1 April 2026", or null for anything that is not a real calendar day. */
export function dayInWords(iso: string): string | null {
  const d = parse(iso);
  return d ? DAY.format(d) : null;
}

/** "1 April", for a day close enough that its year goes without saying; null for anything that is not a real calendar day. */
export function dayNoYearInWords(iso: string): string | null {
  const d = parse(iso);
  return d ? DAY_NO_YEAR.format(d) : null;
}

/** "Wednesday, 1 April 2026": shown under a date box as the admin types. */
export function dayWithWeekday(iso: string): string | null {
  const d = parse(iso);
  return d ? WEEKDAY.format(d).replace(/^(\w+) /, "$1, ") : null;
}

/**
 * "1 April 2026 to 31 March 2027"; within one year, "1 April to 30 September
 * 2026". Falls back to the stored text if either day is not a real one.
 */
export function rangeInWords(startIso: string, endIso: string): string {
  const s = parse(startIso);
  const e = parse(endIso);
  if (!s || !e) return `${startIso} to ${endIso}`;
  if (s.getUTCFullYear() === e.getUTCFullYear()) return `${DAY_NO_YEAR.format(s)} to ${DAY.format(e)}`;
  return `${DAY.format(s)} to ${DAY.format(e)}`;
}

/** Whether two inclusive day ranges share at least one day. */
export function rangesOverlap(a: { startsOn: string; endsOn: string }, b: { startsOn: string; endsOn: string }): boolean {
  return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
}
