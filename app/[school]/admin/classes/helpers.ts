/**
 * The rules of the Classes and Sections pages that are worked out, not
 * stored: which session a page shows, where a new Class goes in the school's
 * order and how the order is renumbered after a move, a short name read from
 * a full name, and the names typed for several Sections at once.
 *
 * Shared by the pages (so a form can refuse something before sending it, in
 * the school's own words) and by app/actions/setup-classes.ts (which checks
 * the same things again before writing). Pure, so helpers.test.ts tests them
 * directly.
 */

import { CLASS_WORDS } from "@/lib/settings/registry";
import { LEVEL_RANGE } from "@/lib/school/usual-classes";
import { cleanName, cleanOptionalName, sameName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

// ─── a Class's place in the school's order ───────────────────────────────────

/** Where a new Class goes: first, last, or after the Class with this id. */
export type Placement = "start" | "end" | { after: string };

/** A placement as a form's select value, and back. */
export function placementValue(p: Placement): string {
  return typeof p === "string" ? p : p.after;
}
export function placementFrom(value: string): Placement {
  return value === "start" || value === "end" ? value : { after: value };
}

/**
 * Where a new Class of this year of school most likely goes, so "Put it" is
 * already right for most: after the last Class of the same or an earlier
 * year; first, when every Class with a year is later (Pre-Nursery added to
 * Nursery to XII); else last. A Class that is none of the usual years goes
 * last, and Classes without a year are not counted.
 */
export function suggestedPlacement(
  classes: readonly { id: string; level: number | null }[],
  level: number | null,
): Placement {
  if (level === null || classes.length === 0) return "end";
  let after: string | null = null;
  let later = false;
  for (const c of classes) {
    if (c.level === null) continue;
    if (c.level <= level) after = c.id;
    else later = true;
  }
  if (after) return after === classes[classes.length - 1]!.id ? "end" : { after };
  return later ? "start" : "end";
}

/** The school's order with a new Class put in; null if the Class to put it after is gone. */
export function orderWithNew(ids: readonly string[], newId: string, placement: Placement): string[] | null {
  if (placement === "start") return [newId, ...ids];
  if (placement === "end") return [...ids, newId];
  const at = ids.indexOf(placement.after);
  if (at < 0) return null;
  return [...ids.slice(0, at + 1), newId, ...ids.slice(at + 1)];
}

export type Move =
  | { kind: "moved"; order: string[]; position: number }
  | { kind: "at_end" }
  | { kind: "gone" };

/** The order after moving one Class a place up or down; `position` counts from 1. */
export function orderAfterMove(ids: readonly string[], id: string, direction: "up" | "down"): Move {
  const from = ids.indexOf(id);
  if (from < 0) return { kind: "gone" };
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= ids.length) return { kind: "at_end" };
  const order = [...ids];
  order[from] = ids[to]!;
  order[to] = id;
  return { kind: "moved", order, position: to + 1 };
}

/** The order after taking the Class at `from` and putting it at `to`, both counted from 0. */
export function orderAfterDrop(ids: readonly string[], from: number, to: number): string[] {
  const order = [...ids];
  if (from < 0 || from >= ids.length || to < 0 || to >= ids.length || from === to) return order;
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved!);
  return order;
}

/**
 * Where a dragged row lands: the number of other rows whose middle is above
 * the dragged row's middle. `middles` are the rows' middles, in the list's
 * order, measured when the drag began, so the rows sliding aside to make room
 * do not move the target while the pointer is still.
 */
export function dropIndex(middles: readonly number[], from: number, middle: number): number {
  let to = 0;
  middles.forEach((m, i) => {
    if (i !== from && m < middle) to += 1;
  });
  return to;
}

/**
 * The usual order: pre-primary first, then Class I to Class XII, by the year
 * of school each Class was given (Nursery -2, LKG -1, UKG 0, Class I 1 …).
 * Classes of the same year keep the order they are in, and the ones that are
 * none of the usual years ("None of these") go last, in the order they are in.
 */
export function usualOrder<T extends { level: number | null }>(classes: readonly T[]): T[] {
  return classes
    .map((klass, place) => ({ klass, place }))
    .sort((x, y) => {
      if (x.klass.level === y.klass.level) return x.place - y.place;
      if (x.klass.level === null) return 1;
      if (y.klass.level === null) return -1;
      return x.klass.level - y.klass.level;
    })
    .map(({ klass }) => klass);
}

export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** How many Classes stand somewhere else in `next` than in `saved`. */
export function movedCount(saved: readonly string[], next: readonly string[]): number {
  return next.filter((id, i) => saved[i] !== id).length;
}

/**
 * Whether `order` holds exactly the school's Classes, each once: what a new
 * order must be before it is saved, so a Class added or removed in another tab
 * a moment ago is never lost or doubled.
 */
export function isWholeOrder(current: readonly string[], order: readonly unknown[]): order is string[] {
  if (order.length !== current.length) return false;
  const known = new Set(current);
  const seen = new Set<string>();
  for (const id of order) {
    if (typeof id !== "string" || !known.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

/**
 * The writes that number a school's Classes 1, 2, 3 … in `order`: only the
 * rows whose number changes. Renumbering the whole list each time also heals
 * two Classes that ever came to share a number.
 */
export function renumber(
  current: readonly { id: string; sort_order: number }[],
  order: readonly string[],
): { id: string; sort_order: number }[] {
  const now = new Map(current.map((c) => [c.id, c.sort_order]));
  const changes: { id: string; sort_order: number }[] = [];
  order.forEach((id, i) => {
    if (now.get(id) !== i + 1) changes.push({ id, sort_order: i + 1 });
  });
  return changes;
}

// ─── a Class's names and year ────────────────────────────────────────────────

/**
 * The short name a full name suggests: the name without a leading word for
 * Class ("Class IV" → "IV", "Grade 4" → "4"), or the whole name ("Nursery").
 * Only a suggestion; the admin can change it.
 */
export function shortNameFrom(name: string): string {
  const clean = cleanName(name);
  for (const word of CLASS_WORDS) {
    const prefix = `${word.toLowerCase()} `;
    if (clean.length > prefix.length && clean.toLowerCase().startsWith(prefix)) {
      const rest = clean.slice(prefix.length);
      return tooLong(rest, FIELD_LIMITS.classShortName) ? "" : rest;
    }
  }
  // A name with no Class word in front of it ("Nursery") is its own short
  // name, unless it is too long for one ("Bridge course"): then the admin
  // writes the short form, rather than being shown a value that is refused.
  return tooLong(clean, FIELD_LIMITS.classShortName) ? "" : clean;
}

export type ClassFields = { name: string; shortName: string; level: number | null | undefined };

export type ClassFieldsCheck =
  | { ok: true; name: string; shortName: string; level: number | null }
  | {
      ok: false;
      field: "name" | "shortName" | "level";
      reason: "name_missing" | "name_too_long" | "short_missing" | "short_too_long" | "level_missing" | "level_invalid";
    };

/**
 * A Class's name, short name and year, as the database will take them. The
 * year is undefined until the admin chooses one; null is the real answer
 * "None of these".
 */
export function checkClassFields(input: ClassFields): ClassFieldsCheck {
  const name = cleanName(input.name);
  if (!name) return { ok: false, field: "name", reason: "name_missing" };
  if (tooLong(name, FIELD_LIMITS.classLevelName)) return { ok: false, field: "name", reason: "name_too_long" };
  const shortName = cleanName(input.shortName);
  if (!shortName) return { ok: false, field: "shortName", reason: "short_missing" };
  if (tooLong(shortName, FIELD_LIMITS.classShortName)) return { ok: false, field: "shortName", reason: "short_too_long" };
  const level = input.level;
  if (level === undefined) return { ok: false, field: "level", reason: "level_missing" };
  if (level !== null && !(Number.isInteger(level) && level >= LEVEL_RANGE.min && level <= LEVEL_RANGE.max)) {
    return { ok: false, field: "level", reason: "level_invalid" };
  }
  return { ok: true, name, shortName, level };
}

// ─── Sections ────────────────────────────────────────────────────────────────

/** At most this many Section names in one go: a guard, not a school rule. */
export const MAX_NAMES_AT_ONCE = 30;

export type SectionNames =
  | { ok: true; names: string[] }
  | { ok: false; reason: "too_long" | "duplicate"; name: string }
  | { ok: false; reason: "too_many" };

/**
 * The names typed for several Sections at once, "A, B, C": split at commas,
 * cleaned, empty ones dropped. None at all means one Section with no name.
 * A name given twice (in any case) is refused, since the database would
 * refuse the second.
 */
export function parseSectionNames(text: string): SectionNames {
  return checkSectionNameList(String(text ?? "").split(","));
}

/** The same checks for names already split (the action receives a list). */
export function checkSectionNameList(raw: readonly unknown[]): SectionNames {
  const names: string[] = [];
  for (const part of raw) {
    const name = cleanName(part);
    if (!name) continue;
    if (tooLong(name, FIELD_LIMITS.sectionName)) return { ok: false, reason: "too_long", name };
    if (names.some((n) => sameName(n, name))) return { ok: false, reason: "duplicate", name };
    names.push(name);
  }
  if (names.length > MAX_NAMES_AT_ONCE) return { ok: false, reason: "too_many" };
  return { ok: true, names };
}

export const CAPACITY_RANGE = { min: 1, max: 999 } as const;

/** Whether a capacity is one the database takes: none, or a whole number from 1 to 999. */
export function isCapacity(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= CAPACITY_RANGE.min &&
      value <= CAPACITY_RANGE.max)
  );
}

/** A capacity typed in a box: empty is none; anything but a whole number in range is refused. */
export function parseCapacity(raw: string): { ok: true; value: number | null } | { ok: false } {
  const text = raw.trim();
  if (text === "") return { ok: true, value: null };
  if (!/^\d+$/.test(text)) return { ok: false };
  const n = Number(text);
  return isCapacity(n) ? { ok: true, value: n } : { ok: false };
}

export type SectionFieldsCheck =
  | { ok: true; name: string | null }
  | { ok: false; field: "name" | "capacity"; reason: "name_too_long" | "capacity_invalid" };

/** One Section's name (empty is none) and capacity, as the database will take them. */
export function checkSectionFields(input: { name: string | null; capacity: number | null }): SectionFieldsCheck {
  const name = cleanOptionalName(input.name);
  if (name !== null && tooLong(name, FIELD_LIMITS.sectionName)) {
    return { ok: false, field: "name", reason: "name_too_long" };
  }
  if (!isCapacity(input.capacity)) return { ok: false, field: "capacity", reason: "capacity_invalid" };
  return { ok: true, name };
}

/** Sections in a sensible order: the unnamed one first, then A, B, C or 1, 2, 10 as people count. */
export function bySectionName<T extends { name: string | null }>(a: T, b: T): number {
  if (a.name === null) return b.name === null ? 0 : -1;
  if (b.name === null) return 1;
  return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
}

// ─── small words ─────────────────────────────────────────────────────────────

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** "1 Section", "4 Sections". */
export function counted(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
