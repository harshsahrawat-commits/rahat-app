/**
 * Reads School set-up › Leave shares (docs/leave.md): the school's kinds of
 * leave, who holds "Leave approver" today, the leave year a day falls in,
 * one person's days, and that person's short-notice absences whose
 * paid-or-unpaid answer was given, for the admin to correct (audit F-058). Server-only (the request's Supabase client); a
 * failed read throws (readData) to the area's "couldn't load" screen, never
 * a half list.
 */

import { leaveTypeFromRow, type LeaveType } from "@/lib/leave/types";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { readAllStaff, readResponsibilities } from "../staff/read";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** Every kind of leave the school has, in use or not, in the school's order. */
export async function readLeaveTypes(supabase: ServerSupabase, schoolId: string): Promise<LeaveType[]> {
  const rows =
    readData(
      await supabase
        .from("leave_types")
        .select("id, built_in_key, name, paid, allowance, days, counts, emergency_order, sort_order, retired_at")
        .eq("school_id", schoolId)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true }),
    ) ?? [];
  return rows.map(leaveTypeFromRow).filter((t): t is LeaveType => t !== null);
}

export type StaffChoice = { id: string; name: string };

/** Everyone whose leave the school keeps today: its staff, not the admin's account, not past their last day. */
export async function readLeaveStaff(supabase: ServerSupabase, schoolId: string, today: string): Promise<StaffChoice[]> {
  return (await readAllStaff(supabase, schoolId))
    .filter((s) => s.role !== "admin" && (s.left_on === null || s.left_on >= today))
    .map((s) => ({ id: s.id, name: s.full_name ?? s.email ?? "" }))
    .filter((s) => s.name !== "")
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type ApproverView = {
  id: string;
  name: string;
  /** The Classes' names it is held for; null for the whole school. */
  classes: string[] | null;
};

/** Whoever holds "Leave approver" today, and for which Classes. */
export async function readLeaveApprovers(supabase: ServerSupabase, schoolId: string, today: string): Promise<ApproverView[]> {
  const [held, staff, levelsRes] = await Promise.all([
    readResponsibilities(supabase, schoolId),
    readAllStaff(supabase, schoolId),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId),
  ]);
  const levels = readData(levelsRes) ?? [];
  const levelOf = new Map(levels.map((l) => [l.id, l] as const));
  const nameOf = new Map(staff.map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
  const leftOf = new Map(staff.map((s) => [s.id, s.left_on] as const));
  return held
    .filter(
      (r) =>
        r.code === "leave_approver" &&
        r.valid_from <= today &&
        (r.valid_to === null || r.valid_to >= today) &&
        ((leftOf.get(r.staff_id) ?? null) === null || leftOf.get(r.staff_id)! >= today),
    )
    .map((r) => ({
      id: r.id,
      name: nameOf.get(r.staff_id) ?? "",
      classes:
        r.class_level_ids === null
          ? null
          : r.class_level_ids
              .map((id) => levelOf.get(id))
              .filter((l): l is NonNullable<typeof l> => l !== undefined)
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((l) => l.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type LeaveYear = {
  startsOn: string;
  endsOn: string;
  /** The academic session it is; null when the day falls in none (April to March). */
  session: string | null;
};

/**
 * The leave year a day falls in: the academic session holding it, or April
 * to March when none does, as leave_year_start() and leave_year_end() count
 * it in the database.
 */
export async function readLeaveYear(supabase: ServerSupabase, schoolId: string, day: string): Promise<LeaveYear> {
  const sessions =
    readData(
      await supabase
        .from("academic_sessions")
        .select("name, starts_on, ends_on")
        .eq("school_id", schoolId)
        .lte("starts_on", day)
        .gte("ends_on", day)
        .order("starts_on", { ascending: false })
        .limit(1),
    ) ?? [];
  const s = sessions[0];
  if (s) return { startsOn: s.starts_on, endsOn: s.ends_on, session: s.name };
  return aprilToMarch(day);
}

/** April to March around a day: 2026-11-17 is in 1 April 2026 to 31 March 2027. */
export function aprilToMarch(day: string): LeaveYear {
  const year = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 4 ? year : year - 1;
  return { startsOn: `${start}-04-01`, endsOn: `${start + 1}-03-31`, session: null };
}

export type PersonDays = {
  typeId: string;
  name: string;
  /** Their days this leave year: their own or the kind's. */
  allowed: number | null;
  /** Their own days, when the admin set them; null keeps the kind's. */
  own: number | null;
  /** Days taken before the school used Rahat. */
  before: number;
  taken: number;
  left: number | null;
};

/**
 * One person's days of each kind with so many days a year, in the leave year
 * of a day (leave_balances()), with the admin's own numbers for them.
 */
export async function readPersonDays(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
  day: string,
  yearStartsOn: string,
): Promise<PersonDays[]> {
  const [balancesRes, ownRes] = await Promise.all([
    supabase.rpc("leave_balances", { p_school: schoolId, p_staff: staffId, p_day: day }),
    supabase
      .from("leave_staff_days")
      .select("leave_type_id, days, taken_before")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .eq("year_starts_on", yearStartsOn),
  ]);
  const own = new Map((readData(ownRes) ?? []).map((r) => [r.leave_type_id, r] as const));
  return (readData(balancesRes) ?? [])
    .filter((b) => b.allowance === "year" && !b.retired)
    .map((b) => {
      const mine = own.get(b.leave_type_id);
      return {
        typeId: b.leave_type_id,
        name: b.name,
        allowed: b.days_allowed === null ? null : Number(b.days_allowed),
        own: mine?.days === null || mine?.days === undefined ? null : Number(mine.days),
        before: mine ? Number(mine.taken_before) : 0,
        taken: Number(b.days_taken),
        left: b.days_left === null ? null : Number(b.days_left),
      };
    });
}

/**
 * The people with their own days or days before Rahat this leave year, by
 * name. Emptying both boxes keeps the person's row (set_leave_staff_days
 * never deletes), so a row with neither is not counted.
 */
export async function readPeopleWithOwnDays(
  supabase: ServerSupabase,
  schoolId: string,
  yearStartsOn: string,
  staff: StaffChoice[],
): Promise<StaffChoice[]> {
  const rows =
    readData(
      await supabase
        .from("leave_staff_days")
        .select("staff_id")
        .eq("school_id", schoolId)
        .eq("year_starts_on", yearStartsOn)
        .or("days.not.is.null,taken_before.gt.0"),
    ) ?? [];
  const ids = new Set(rows.map((r) => r.staff_id));
  return staff.filter((s) => ids.has(s.id));
}

/** One short-notice absence whose paid-or-unpaid answer is given, for "Correct" (audit F-058). */
export type DecidedEmergency = {
  absenceId: string;
  startsOn: string;
  endsOn: string;
  paid: boolean;
  deciderName: string | null;
  correctorName: string | null;
  correctedAt: string | null;
  /** The kinds of leave it counts as now, in the school's order: "Casual leave", "Leave without pay". */
  countsAs: string[];
};

/** Absences per read of their leave, so an address never grows too long. */
const CHUNK = 100;

/**
 * Every short-notice absence of one person whose answer was given, at any
 * time (a correction has no time limit), the latest first: the admin reads
 * every row of leave_emergencies (its row rule), the staff's names, and the
 * person's leave rows of those absences, so the list shows what each counts
 * as now. A person's short-notice absences are a few a year, and every one
 * is read: a page at a time, and their leave in chunks. A failed read
 * throws (readData), never a half list.
 */
export async function readDecidedEmergencies(supabase: ServerSupabase, schoolId: string, staffId: string, types: readonly LeaveType[]): Promise<DecidedEmergency[]> {
  type Row = { absence_id: string; starts_on: string; ends_on: string; pay: string | null; decided_by: string | null; corrected_by: string | null; corrected_at: string | null };
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const page =
      readData(
        await supabase
          .from("leave_emergencies")
          .select("absence_id, starts_on, ends_on, pay, decided_by, corrected_by, corrected_at")
          .eq("school_id", schoolId)
          .eq("staff_id", staffId)
          .not("pay", "is", null)
          .order("starts_on", { ascending: false })
          .order("absence_id", { ascending: true })
          .range(from, from + 999),
      ) ?? [];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  if (rows.length === 0) return [];
  const people = [...new Set(rows.flatMap((r) => [r.decided_by, r.corrected_by].filter((id): id is string => Boolean(id))))];
  const names = people.length === 0 ? [] : (readData(await supabase.from("staff").select("id, full_name, email").eq("school_id", schoolId).in("id", people)) ?? []);
  const nameOf = new Map(names.map((n) => [n.id, n.full_name ?? n.email ?? ""] as const));
  const kindsOf = new Map<string, Set<string>>();
  for (let i = 0; i < rows.length; i += CHUNK) {
    const leaves =
      readData(
        await supabase
          .from("staff_leaves")
          .select("absence_id, leave_type_id")
          .eq("school_id", schoolId)
          .eq("staff_id", staffId)
          .eq("source", "emergency")
          .eq("state", "approved")
          .in(
            "absence_id",
            rows.slice(i, i + CHUNK).map((r) => r.absence_id),
          ),
      ) ?? [];
    for (const l of leaves) {
      if (!l.absence_id) continue;
      const kinds = kindsOf.get(l.absence_id) ?? new Set<string>();
      kinds.add(l.leave_type_id);
      kindsOf.set(l.absence_id, kinds);
    }
  }
  return rows.map((r) => ({
    absenceId: r.absence_id,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    paid: r.pay === "paid",
    deciderName: r.decided_by ? nameOf.get(r.decided_by) || null : null,
    correctorName: r.corrected_by ? nameOf.get(r.corrected_by) || null : null,
    correctedAt: r.corrected_at,
    countsAs: types.filter((t) => kindsOf.get(r.absence_id)?.has(t.id)).map((t) => t.name),
  }));
}
