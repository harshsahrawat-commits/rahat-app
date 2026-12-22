"use server";

/**
 * School set-up › Leave (docs/leave.md): the admin's kinds of leave, the
 * order a sick day is taken from, and one person's days for a leave year.
 * A kind of leave is never deleted: one the school stops using keeps the
 * leave already taken.
 *
 * Every action re-checks who is asking (gateAdmin, which re-reads the user)
 * and writes through the admin's own Supabase session, so row-level security
 * and the migration's checks (20261117060000, leave_types) still decide:
 * only the admin writes; Rahat's own key and the school are never set; Leave
 * without pay stays unpaid and in use; a sick day is taken only from paid
 * kinds with days a year. One person's days go through
 * set_leave_staff_days(), which checks the same again. A read that fails
 * answers "couldn't reach", never "no longer there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { leaveSetupCopy } from "@/app/[school]/admin/leave/copy";
import { recordEvent } from "@/lib/events";
import {
  checkLeaveType,
  isWithoutPay,
  leaveTypeFromRow,
  parseDays,
  sickDayOrder,
  takesSickDays,
  type CheckedLeaveType,
  type LeaveType,
  type LeaveTypeInput,
} from "@/lib/leave/types";
import { MOST_SICK_DAY_PLACES } from "@/lib/leave/words";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { COULDNT_REACH } from "@/lib/supabase/access";

const copy = leaveSetupCopy();
const E = copy.types.errors;

type Refusal = { ok: false; error: string; field?: "name" | "value" };

const COLUMNS = "id, built_in_key, name, paid, allowance, days, counts, emergency_order, sort_order, retired_at";

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-leave] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

function checkedRefusal(checked: Extract<CheckedLeaveType, { ok: false }>): Refusal {
  switch (checked.reason) {
    case "name_missing":
      return { ok: false, error: E.nameMissing, field: "name" };
    case "name_too_long":
      return { ok: false, error: E.nameTooLong, field: "name" };
    case "days_missing":
      return { ok: false, error: E.daysMissing, field: "value" };
    case "days_wrong":
      return { ok: false, error: E.daysWrong, field: "value" };
    case "not_an_option":
      return { ok: false, error: E.notAnOption };
  }
}

function writeRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: E.duplicate, field: "name" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    case "invalid":
      return { ok: false, error: E.notAnOption };
    default:
      return failed(where, error);
  }
}

/** One of the school's kinds of leave, or a refusal saying why not. */
async function readType(actor: AdminActor, typeId: string): Promise<{ ok: true; type: LeaveType } | Refusal> {
  if (!isUuid(typeId ?? "")) return { ok: false, error: E.gone };
  const res = await actor.supabase
    .from("leave_types")
    .select(COLUMNS)
    .eq("school_id", actor.schoolId)
    .eq("id", typeId)
    .maybeSingle();
  if (res.error) return { ok: false, error: COULDNT_REACH };
  const type = res.data ? leaveTypeFromRow(res.data) : null;
  if (!type) return { ok: false, error: E.gone };
  return { ok: true, type };
}

function done(): SetupResult {
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Adds one of the school's own kinds of leave, last in its list. */
export async function addLeaveType(slug: string, input: LeaveTypeInput): Promise<SetupResult> {
  const checked = checkLeaveType(input);
  if (!checked.ok) return checkedRefusal(checked);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const last = await actor.supabase
    .from("leave_types")
    .select("sort_order")
    .eq("school_id", actor.schoolId)
    .order("sort_order", { ascending: false })
    .limit(1);
  if (last.error) return { ok: false, error: COULDNT_REACH };
  const sortOrder = Math.min(32000, (last.data?.[0]?.sort_order ?? 0) + 10);

  const row = await actor.supabase
    .from("leave_types")
    .insert({
      school_id: actor.schoolId,
      name: checked.name,
      paid: checked.paid,
      allowance: checked.allowance,
      days: checked.days,
      counts: checked.counts,
      sort_order: sortOrder,
    })
    .select("id")
    .single();
  if (row.error) return writeRefusal(row.error, "leave type insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "leave_type",
    entityId: row.data.id,
    action: "leave_type.added",
    payload: { name: checked.name, paid: checked.paid, allowance: checked.allowance, days: checked.days, counts: checked.counts },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

/**
 * Changes a kind of leave. Leave without pay keeps unpaid and counting
 * against nothing; a kind that no longer takes a sick day (unpaid now, or no
 * longer so many days a year) leaves the sick day's order.
 */
export async function updateLeaveType(slug: string, typeId: string, input: LeaveTypeInput): Promise<SetupResult> {
  const checked = checkLeaveType(input);
  if (!checked.ok) return checkedRefusal(checked);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const found = await readType(actor, typeId);
  if (!found.ok) return found;
  const before = found.type;
  if (isWithoutPay(before) && (checked.paid || checked.allowance !== "none")) return { ok: false, error: E.withoutPay };

  const keepsPlace = before.emergencyOrder !== null && takesSickDays({ ...checked, retired: before.retired });
  const row = await actor.supabase
    .from("leave_types")
    .update({
      name: checked.name,
      paid: checked.paid,
      allowance: checked.allowance,
      days: checked.days,
      counts: checked.counts,
      emergency_order: keepsPlace ? before.emergencyOrder : null,
    })
    .eq("school_id", actor.schoolId)
    .eq("id", before.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "leave type update");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "leave_type",
    entityId: before.id,
    action: "leave_type.changed",
    payload: {
      from: { name: before.name, paid: before.paid, allowance: before.allowance, days: before.days, counts: before.counts },
      to: { name: checked.name, paid: checked.paid, allowance: checked.allowance, days: checked.days, counts: checked.counts },
    },
  });
  return done();
}

/** Stops using a kind of leave: nobody applies for it any more; leave on record keeps it. */
export async function retireLeaveType(slug: string, typeId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readType(actor, typeId);
  if (!found.ok) return found;
  if (isWithoutPay(found.type)) return { ok: false, error: E.withoutPay };
  if (found.type.retired) return done();

  const row = await actor.supabase
    .from("leave_types")
    .update({ retired_at: new Date().toISOString(), emergency_order: null })
    .eq("school_id", actor.schoolId)
    .eq("id", found.type.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "leave type retire");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "leave_type",
    entityId: found.type.id,
    action: "leave_type.retired",
    payload: { name: found.type.name },
  });
  return done();
}

/** Uses a kind of leave again. Its name must not be one already in use. */
export async function restoreLeaveType(slug: string, typeId: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readType(actor, typeId);
  if (!found.ok) return found;
  if (!found.type.retired) return done();

  const row = await actor.supabase
    .from("leave_types")
    .update({ retired_at: null })
    .eq("school_id", actor.schoolId)
    .eq("id", found.type.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, "leave type restore");
  if (!row.data) return { ok: false, error: E.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "leave_type",
    entityId: found.type.id,
    action: "leave_type.restored",
    payload: { name: found.type.name },
  });
  return done();
}

/**
 * The order a sick day is taken from: each kind's place (1 first), or null
 * for none. Only the kinds whose place changes are written: their places are
 * cleared first and then set one by one, because no two kinds may hold the
 * same place even for a moment. If a write fails part way, the kinds are put
 * back as they were, so a sick day is never left taking from fewer kinds than
 * the admin had chosen (with none, every sick day would be leave without pay).
 */
export async function saveSickDayOrder(slug: string, chosen: Record<string, number | null>): Promise<SetupResult> {
  const S = copy.sick.errors;
  if (!chosen || typeof chosen !== "object") return { ok: false, error: S.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const res = await actor.supabase.from("leave_types").select(COLUMNS).eq("school_id", actor.schoolId);
  if (res.error) return { ok: false, error: COULDNT_REACH };
  const types = (res.data ?? []).map(leaveTypeFromRow).filter((t): t is LeaveType => t !== null);
  const order = sickDayOrder(types, chosen);
  if (order === null) return { ok: false, error: S.gone };
  if (order.length > MOST_SICK_DAY_PLACES) return { ok: false, error: S.tooMany };
  const was = new Map(types.filter((t) => t.emergencyOrder !== null).map((t) => [t.id, t.emergencyOrder!] as const));
  const before = [...was.keys()].sort((a, b) => was.get(a)! - was.get(b)!);
  if (before.length === order.length && before.every((id, i) => id === order[i])) return done();

  const now = new Map(order.map((id, i) => [id, i + 1] as const));
  const moved = [...new Set([...was.keys(), ...now.keys()])].filter((id) => was.get(id) !== now.get(id));
  const wrote = await placeKinds(actor, moved, now);
  if (!wrote.ok) {
    const back = await placeKinds(actor, moved, was);
    if (!back.ok) console.error("[setup-leave] sick day order: putting the order back failed too");
    return wrote;
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "leave_type",
    entityId: null,
    action: "leave_type.sick_day_order",
    payload: { from: before, to: order },
  });
  return done();
}

/**
 * Gives each of `ids` its place in `places` (none when it has no place
 * there): clears them all, then sets them in place order. Two saves at the
 * same moment meet at the unique place (leave_types_emergency_uq), which is
 * said as that, not as a name in use.
 */
async function placeKinds(
  actor: AdminActor,
  ids: readonly string[],
  places: ReadonlyMap<string, number>,
): Promise<{ ok: true } | Refusal> {
  const S = copy.sick.errors;
  const refused = (error: { code?: string; message?: string; hint?: string }, where: string): Refusal =>
    setupErrorKind(error) === "duplicate" ? { ok: false, error: S.atTheSameMoment } : writeRefusal(error, where);
  if (ids.length === 0) return { ok: true };
  const cleared = await actor.supabase
    .from("leave_types")
    .update({ emergency_order: null })
    .eq("school_id", actor.schoolId)
    .in("id", [...ids]);
  if (cleared.error) return refused(cleared.error, "sick day order clear");
  const placed = ids.filter((id) => places.has(id)).sort((a, b) => places.get(a)! - places.get(b)!);
  for (const id of placed) {
    const set = await actor.supabase
      .from("leave_types")
      .update({ emergency_order: places.get(id)! })
      .eq("school_id", actor.schoolId)
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (set.error) return refused(set.error, "sick day order set");
    if (!set.data) return { ok: false, error: S.gone };
  }
  return { ok: true };
}

export type PersonDaysInput = {
  /** As typed: "8"; empty keeps the kind's days. */
  days: string;
  /** As typed: "3"; empty is none. */
  before: string;
};

/** One person's own days of one kind for a leave year, and the days they took before Rahat. */
export async function setPersonLeaveDays(
  slug: string,
  staffId: string,
  typeId: string,
  yearStartsOn: string,
  input: PersonDaysInput,
): Promise<SetupResult> {
  const P = copy.person.errors;
  if (!isUuid(staffId ?? "") || !isUuid(typeId ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(yearStartsOn ?? "")) {
    return { ok: false, error: P.gone };
  }
  const days = parseDays(input?.days);
  const before = parseDays(input?.before);
  if (days === "wrong" || before === "wrong") return { ok: false, error: P.daysWrong, field: "value" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const res = await actor.supabase.rpc("set_leave_staff_days", {
    p_school: actor.schoolId,
    p_staff: staffId,
    p_type: typeId,
    p_year_starts_on: yearStartsOn,
    // Null keeps the kind's days.
    p_days: days,
    p_taken_before: before ?? 0,
  });
  if (res.error) {
    switch (res.error.hint) {
      case "leave_not_yours":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      case "leave_days":
        return { ok: false, error: P.daysWrong, field: "value" };
      case "leave_not_staff":
      case "leave_type":
        return { ok: false, error: P.gone };
      // Not "no longer here": the person and the kind are both there, and it
      // is the leave year the database refused (#875).
      case "leave_year":
        return { ok: false, error: P.year };
      default:
        return failed("set_leave_staff_days", res.error);
    }
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff",
    entityId: staffId,
    action: "leave_staff_days.set",
    payload: { leave_type_id: typeId, year_starts_on: yearStartsOn, days, taken_before: before ?? 0 },
  });
  return done();
}

/**
 * The month each leave year begins ("1" to "12"), or "session" for the
 * academic sessions (audit F-278). set_leave_year() decides when it holds:
 * at once when no leave is counted, otherwise from the next leave year, with
 * a short leave year in between when needed. It records the change itself.
 */
export async function setLeaveYear(slug: string, choice: string): Promise<SetupResult> {
  const Y = copy.year.errors;
  const month = choice === "session" ? null : /^(1[0-2]|[1-9])$/.test(choice ?? "") ? Number(choice) : undefined;
  if (month === undefined) return { ok: false, error: Y.month, field: "value" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const res = await actor.supabase.rpc("set_leave_year", { p_school: actor.schoolId, p_month: month });
  if (res.error) {
    switch (res.error.hint) {
      case "leave_not_yours":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      case "leave_year_month":
        return { ok: false, error: Y.month, field: "value" };
      default:
        return failed("set_leave_year", res.error);
    }
  }
  return done();
}

/**
 * Whether a holiday inside one leave counts as a day of it ("on" or "off";
 * audit F-278 part 2, Harsh 9 December 2026). set_leave_holidays() decides
 * when it holds, as set_leave_year() does: at once when no leave is counted,
 * otherwise from the next leave year. It records the change itself.
 */
export async function setLeaveHolidays(slug: string, choice: string): Promise<SetupResult> {
  const H = copy.year.errors;
  const counts = choice === "on" ? true : choice === "off" ? false : undefined;
  if (counts === undefined) return { ok: false, error: H.holidays, field: "value" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const res = await actor.supabase.rpc("set_leave_holidays", { p_school: actor.schoolId, p_counts: counts });
  if (res.error) {
    switch (res.error.hint) {
      case "leave_not_yours":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      case "leave_holidays_choice":
        return { ok: false, error: H.holidays, field: "value" };
      default:
        return failed("set_leave_holidays", res.error);
    }
  }
  return done();
}
