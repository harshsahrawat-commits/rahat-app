/**
 * Checks the School set-up forms and actions share, before anything is sent
 * to the database (which checks the same things again: migration
 * 20260922180000). Pure, so both the page and the action can use them and
 * they are tested directly.
 */

import { isValidISODate } from "@/lib/dates";

/**
 * Typed or pasted words without the characters nobody can see. The database
 * takes no zero character (U+0000) in any text, and text copied out of a
 * scanned PDF or an old export can carry one, so a save would fail with only
 * its general "try again" (#1013). Tab, line break, vertical tab, form feed and
 * carriage return are kept: they count as spaces, which the callers fold.
 */
export function dropControlCharacters(raw: string): string {
  return raw.replace(/[\u0000-\u0008\u000e-\u001f\u007f]/g, "");
}

/**
 * A name as the database stores it: trimmed, with runs of spaces inside it
 * folded to one, so "Class  IV " and "Class IV" are the same name.
 */
export function cleanName(raw: unknown): string {
  return dropControlCharacters(String(raw ?? "")).trim().replace(/\s+/g, " ");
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

export type DayCheck = { ok: true; day: string } | { ok: false };

/** A calendar day a form sent ("2026-04-01"), refused unless it is a real one. */
export function checkDay(value: unknown): DayCheck {
  const day = String(value ?? "").trim();
  return isValidISODate(day) ? { ok: true, day } : { ok: false };
}

/**
 * A responsibility's code from its label: "Head of department" becomes
 * head_of_department, the shape vocab codes take. Letters and digits only,
 * runs of anything else folded to one underscore.
 */
export function codeFor(label: string): string {
  return cleanName(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/g, "");
}

/** Whether two names are the same name to the database (case-insensitive). */
export function sameName(a: string | null, b: string | null): boolean {
  return (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
}
