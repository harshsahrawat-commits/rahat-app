/**
 * A school's kinds of leave (docs/leave.md, "Leave types"), as School set-up ›
 * Leave and the Leave page read and change them: what a form sent, checked
 * before the database is asked, and the order a sick day is taken from.
 * Pure, so it is tested without a database; the database checks every rule
 * again (migration 20261117060000, leave_types' checks).
 */

import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

/** So many days a leave year, so many each time (maternity), or none (duty leave, leave without pay). */
export type LeaveAllowance = "year" | "each_time" | "none";
/** Only the days the school is open count, or every day (weeks of maternity leave). */
export type LeaveCounts = "school_days" | "all_days";

export const LEAVE_ALLOWANCES: readonly LeaveAllowance[] = ["year", "each_time", "none"];
export const LEAVE_COUNTS: readonly LeaveCounts[] = ["school_days", "all_days"];

/** One kind of leave as the screens read it. */
export type LeaveType = {
  id: string;
  /** Rahat's own keep a key ("casual", "without_pay"), so a renamed one is still known. */
  builtInKey: string | null;
  name: string;
  paid: boolean;
  allowance: LeaveAllowance;
  /** Null for a kind that counts against nothing. */
  days: number | null;
  counts: LeaveCounts;
  /** 1 is taken first for a sick day; null when a sick day never takes it. */
  emergencyOrder: number | null;
  sortOrder: number;
  retired: boolean;
};

export function isAllowance(v: unknown): v is LeaveAllowance {
  return typeof v === "string" && (LEAVE_ALLOWANCES as readonly string[]).includes(v);
}

export function isCounts(v: unknown): v is LeaveCounts {
  return typeof v === "string" && (LEAVE_COUNTS as readonly string[]).includes(v);
}

/** A row of leave_types, as Supabase returns it, in the screens' shape; null for a row that is not one. */
export function leaveTypeFromRow(r: {
  id: string;
  built_in_key: string | null;
  name: string;
  paid: boolean;
  allowance: string;
  days: number | null;
  counts: string;
  emergency_order: number | null;
  sort_order: number;
  retired_at: string | null;
}): LeaveType | null {
  if (!isAllowance(r.allowance) || !isCounts(r.counts)) return null;
  return {
    id: r.id,
    builtInKey: r.built_in_key,
    name: r.name,
    paid: r.paid,
    allowance: r.allowance,
    days: r.days === null ? null : Number(r.days),
    counts: r.counts,
    emergencyOrder: r.emergency_order,
    sortOrder: r.sort_order,
    retired: r.retired_at !== null,
  };
}

/** Leave without pay is always there: never retired, never paid, counting against nothing. */
export function isWithoutPay(t: Pick<LeaveType, "builtInKey">): boolean {
  return t.builtInKey === "without_pay";
}

/** Whether a sick day may be taken from a kind: paid, so many days a year, in use. */
export function takesSickDays(t: Pick<LeaveType, "paid" | "allowance" | "retired">): boolean {
  return t.paid && t.allowance === "year" && !t.retired;
}

/**
 * A number of days typed into a box: whole or half, 0 to 366 ("12", "7.5").
 * Empty is null; anything else is "wrong".
 */
export function parseDays(raw: unknown): number | null | "wrong" {
  const text = String(raw ?? "").trim();
  if (text === "") return null;
  if (!/^\d{1,3}(\.\d)?$/.test(text)) return "wrong";
  const n = Number(text);
  if (n < 0 || n > 366 || n * 2 !== Math.trunc(n * 2)) return "wrong";
  return n;
}

export type LeaveTypeInput = {
  name: string;
  paid: boolean;
  allowance: string;
  /** As typed: "12". */
  days: string;
  counts: string;
};

export type CheckedLeaveType =
  | { ok: true; name: string; paid: boolean; allowance: LeaveAllowance; days: number | null; counts: LeaveCounts }
  | { ok: false; reason: "name_missing" | "name_too_long" | "days_missing" | "days_wrong" | "not_an_option" };

/** What the form sent for a kind of leave, checked before anything is asked of the database. */
export function checkLeaveType(input: LeaveTypeInput | undefined): CheckedLeaveType {
  const name = String(input?.name ?? "").trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, reason: "name_missing" };
  if (tooLong(name, FIELD_LIMITS.leaveTypeName)) return { ok: false, reason: "name_too_long" };
  if (typeof input?.paid !== "boolean" || !isAllowance(input.allowance) || !isCounts(input.counts)) {
    return { ok: false, reason: "not_an_option" };
  }
  if (input.allowance === "none") {
    return { ok: true, name, paid: input.paid, allowance: "none", days: null, counts: input.counts };
  }
  const days = parseDays(input.days);
  if (days === null) return { ok: false, reason: "days_missing" };
  if (days === "wrong") return { ok: false, reason: "days_wrong" };
  return { ok: true, name, paid: input.paid, allowance: input.allowance, days, counts: input.counts };
}

/**
 * Each kind's place for a sick day as the screens say it: 1, 2, 3 in the
 * order the database takes them (staff_absences_make_leave orders by the
 * stored number), whatever numbers are stored. A kind keeps its stored
 * number when another leaves the order, so "3" can be the second; the
 * screens show "Second". A kind that no longer takes a sick day is left out.
 */
export function sickDayPlaces(
  types: readonly Pick<LeaveType, "id" | "emergencyOrder" | "paid" | "allowance" | "retired" | "sortOrder">[],
): Map<string, number> {
  const ranked = types
    .filter((t) => t.emergencyOrder !== null && takesSickDays(t))
    .sort((a, b) => a.emergencyOrder! - b.emergencyOrder! || a.sortOrder - b.sortOrder);
  return new Map(ranked.map((t, i) => [t.id, i + 1] as const));
}

/**
 * The order a sick day is taken from, as the admin chose it: each kind's
 * place (1 first), or null for a kind a sick day never takes. Kinds that may
 * not take a sick day are left out, and the places are made 1, 2, 3 in the
 * order chosen (two at the same place keep the school's order). Returns the
 * kinds' ids in order, or null when an id is not one of `types`.
 */
export function sickDayOrder(
  types: readonly Pick<LeaveType, "id" | "paid" | "allowance" | "retired" | "sortOrder">[],
  chosen: Record<string, number | null>,
): string[] | null {
  const known = new Map(types.map((t) => [t.id, t] as const));
  for (const id of Object.keys(chosen)) if (!known.has(id)) return null;
  return Object.entries(chosen)
    .filter(([id, place]) => place !== null && Number.isInteger(place) && place > 0 && takesSickDays(known.get(id)!))
    .sort(([a, pa], [b, pb]) => pa! - pb! || known.get(a)!.sortOrder - known.get(b)!.sortOrder)
    .map(([id]) => id);
}
