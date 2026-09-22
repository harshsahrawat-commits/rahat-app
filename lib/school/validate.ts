/**
 * Checks the School set-up forms and actions share, before anything is sent
 * to the database (which checks the same things again: migration
 * 20260922180000). Pure, so both the page and the action can use them and
 * they are tested directly.
 */

import { isValidISODate } from "@/lib/dates";

/**
 * A name as the database stores it: trimmed, with runs of spaces inside it
 * folded to one, so "Class  IV " and "Class IV" are the same name.
 */
export function cleanName(raw: unknown): string {
  return String(raw ?? "").trim().replace(/\s+/g, " ");
}

/** An optional name: empty means none (null). */
export function cleanOptionalName(raw: unknown): string | null {
  const name = cleanName(raw);
  return name === "" ? null : name;
}

export type RangeCheck = { ok: true } | { ok: false; reason: "missing" | "not_a_date" | "ends_before_starts" };

/**
 * Two calendar days as a range. A session must end after it starts; a term
 * may be a single day (`allowSameDay`), as the database allows.
 */
export function checkRange(startsOn: string, endsOn: string, { allowSameDay }: { allowSameDay: boolean }): RangeCheck {
  if (!startsOn || !endsOn) return { ok: false, reason: "missing" };
  if (!isValidISODate(startsOn) || !isValidISODate(endsOn)) return { ok: false, reason: "not_a_date" };
  if (allowSameDay ? endsOn < startsOn : endsOn <= startsOn) return { ok: false, reason: "ends_before_starts" };
  return { ok: true };
}

/** Whether two names are the same name to the database (case-insensitive). */
export function sameName(a: string | null, b: string | null): boolean {
  return (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
}
