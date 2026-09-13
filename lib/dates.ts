const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates a YYYY-MM-DD string. Returns true only if both the format is
 * correct AND the date itself is real (e.g., "2026-02-30" returns false).
 */
export function isValidISODate(day: string): boolean {
  if (!ISO_DATE_REGEX.test(day)) return false;
  const d = new Date(day);
  if (Number.isNaN(d.getTime())) return false;
  // `new Date("2026-02-30")` silently rolls over to "2026-03-02" in some
  // engines. Re-format the date and compare back to the input to catch this.
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}` === day;
}

/**
 * Indian academic year runs April → March.
 * "2026-27" = April 2026 through March 2027.
 *
 * Reads the date through Asia/Kolkata. Without the timezone hint, the
 * server-rendered default (Vercel runs in UTC) would roll to the new year
 * 5h30 late: between 00:00–05:30 IST on April 1, UTC is still March 31, so
 * a teacher creating a class right after midnight IST would see the prior
 * academic year prefilled.
 */
export function currentAcademicYear(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  if (month >= 4) {
    return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
  }
  return `${year - 1}-${String(year % 100).padStart(2, "0")}`;
}

/**
 * Today's date in IST as { year, month (1-12), day }. Use for "today" / age
 * comparisons so they don't shift by a day during the 5h30 window where UTC
 * and IST disagree — Rahat's users are in India, and a UTC "now" can read a
 * day behind the teacher's actual date (e.g. just after midnight IST).
 */
export function istToday(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

const ACADEMIC_YEAR_REGEX = /^(\d{4})-(\d{2})$/;

/**
 * Validates the "2026-27" format and that the second part is the next year's
 * last two digits. Returns null on success or a microcopy error string.
 */
export function validateAcademicYear(value: string): string | null {
  const trimmed = value.trim();
  const match = trimmed.match(ACADEMIC_YEAR_REGEX);
  if (!match) {
    return "Use the format 2026-27.";
  }
  const startYear = Number(match[1]);
  const endTwoDigits = Number(match[2]);
  const expectedEnd = (startYear + 1) % 100;
  if (endTwoDigits !== expectedEnd) {
    return `Did you mean ${startYear}-${String(expectedEnd).padStart(2, "0")}?`;
  }
  return null;
}

/**
 * Format a YYYY-MM-DD date string for display, e.g. "5 Jan 2026".
 *
 * Timezone-safe: the date is built and formatted entirely in UTC, so the
 * output never shifts by a day depending on where the server — or a
 * developer's laptop — runs. A formatter that leaned on the runtime's
 * timezone would render the prior day on a machine west of UTC.
 *
 * Returns "—" for null/empty input, and the raw string back when the input
 * is not a parseable YYYY-MM-DD value.
 */
export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return iso;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return iso;
  // Date.UTC silently rolls impossible-but-format-valid dates over ("2026-02-30"
  // → 2 Mar, "2026-13-01" → Jan 2027). Verify the constructed date round-trips
  // to the input components before formatting; otherwise honor the documented
  // contract and return the raw string rather than a different date.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}
