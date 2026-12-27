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
import { hasJoined } from "@/lib/school/joined";
import { readAllStaff, readResponsibilities, type ResponsibilityRow, type StaffRow } from "../staff/read";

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
  /** The Classes' names it is held for, then its departments' (audit F-059); null for the whole school. */
  places: string[] | null;
  /** The holder's first day while it is still to come: they approve from that day, not today (#1580). */
  from?: string;
};

/**
 * The "Leave approver" holdings in force on a day, each with its holder's
 * first day while that is still to come (null once they have started): a
 * holding counts on its days for someone who has not left, from their joining
 * day, the admin account from the day it is set up (#1580). Until then the
 * leave it would approve goes where it would if they held nothing, most often
 * to the principal. leave_approvers() decides the same (migration
 * 20261225020000), and supabase/rls.integration.test.ts compares the two.
 */
export function approverHoldings<R extends Pick<ResponsibilityRow, "code" | "staff_id" | "valid_from" | "valid_to">>(
  held: readonly R[],
  staff: readonly Pick<StaffRow, "id" | "role" | "joined_on" | "left_on">[],
  day: string,
): { holding: R; from: string | null }[] {
  const person = new Map(staff.map((s) => [s.id, s] as const));
  return held.flatMap((r): { holding: R; from: string | null }[] => {
    const who = person.get(r.staff_id);
    if (r.code !== "leave_approver" || r.valid_from > day || (r.valid_to !== null && r.valid_to < day)) return [];
    if (!who || (who.left_on !== null && who.left_on < day)) return [];
    if (hasJoined(who, day)) return [{ holding: r, from: null }];
    // Not started yet: named only when the holding, and the person, still stand on their first day,
    // since leave_approvers() never counts a holding that has ended, or a leaver, on any later day.
    const first = who.joined_on as string;
    if ((r.valid_to !== null && r.valid_to < first) || (who.left_on !== null && who.left_on < first)) return [];
    return [{ holding: r, from: first }];
  });
}

/**
 * How many people hold "Leave approver" today as leave_approvers() counts
 * them: the School set-up home's card, which says "the principal approves all
 * leave" at none. It asks approverHoldings(), the rule School set-up › Leave
 * lists by, so the two never give one school two answers on one day (#1580),
 * and counts each person once, as leave_approvers() returns them: Sunita
 * given it for Class I and again for Class IV is one Leave approver.
 */
export async function countLeaveApproversToday(supabase: ServerSupabase, schoolId: string, today: string): Promise<number> {
  const [held, staff] = await Promise.all([readResponsibilities(supabase, schoolId), readAllStaff(supabase, schoolId)]);
  return new Set(approverHoldings(held, staff, today).filter((h) => h.from === null).map((h) => h.holding.staff_id)).size;
}

/**
 * Whoever holds "Leave approver" today, and for which Classes and
 * departments; a holder whose first day is still to come carries it in
 * `from`, so the page says they approve from then.
 */
export async function readLeaveApprovers(supabase: ServerSupabase, schoolId: string, today: string): Promise<ApproverView[]> {
  const [held, staff, levelsRes, departmentsRes] = await Promise.all([
    readResponsibilities(supabase, schoolId),
    readAllStaff(supabase, schoolId),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId),
    supabase.from("departments").select("id, name, sort_order").eq("school_id", schoolId).order("sort_order").order("name"),
  ]);
  const levels = readData(levelsRes) ?? [];
  const levelOf = new Map(levels.map((l) => [l.id, l] as const));
  const departments = readData(departmentsRes) ?? [];
  const nameOf = new Map(staff.map((s) => [s.id, s.full_name ?? s.email ?? ""] as const));
  return approverHoldings(held, staff, today)
    .map(({ holding: r, from }) => ({
      id: r.id,
      name: nameOf.get(r.staff_id) ?? "",
      ...(from === null ? {} : { from }),
      places:
        r.class_level_ids === null && (r.department_ids ?? null) === null
          ? null
          : [
              ...(r.class_level_ids ?? [])
                .map((id) => levelOf.get(id))
                .filter((l): l is NonNullable<typeof l> => l !== undefined)
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((l) => l.name),
              ...departments.filter((d) => (r.department_ids ?? []).includes(d.id)).map((d) => d.name),
            ],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export type LeaveYear = {
  startsOn: string;
  endsOn: string;
  /** The academic session it is, when it is exactly one and the school keeps sessions; otherwise null. */
  session: string | null;
  /** Whether the school has any academic session, so a year with none of its own still follows their dates. */
  hasSessions: boolean;
  /** A short leave year, between the school's old leave years and its new ones: days in proportion. */
  short: boolean;
  /** The month leave years begin in today (1 to 12), or null for the academic sessions. */
  month: number | null;
  /**
   * The changes the admin made once leave was counted, each waiting for a
   * later leave year, soonest first. Two can wait: a change kept because
   * something is counted in its year, and the one she saved after it.
   */
  waiting: WaitingChange[];
};

/** One change waiting: the day it begins, its month (null: the academic sessions), and its first leave year. */
export type WaitingChange = { fromDay: string; month: number | null; endsOn: string; share: number };

// No school keeps this many changes waiting; the cap only stops a loop if the
// database ever named a day that pointed back to itself.
const MOST_WAITING = 24;

/**
 * The leave year a day falls in, as leave_year_of() counts it in the
 * database (the school's leave_year_rules, or its academic session dates;
 * April to March only for a school with no session), the month of the rule in force and every change waiting
 * for a later leave year. The page never works the year or the rule out
 * itself (audit F-278, 9 December 2026).
 */
export async function readLeaveYear(supabase: ServerSupabase, schoolId: string, day: string): Promise<LeaveYear> {
  const yearOf = async (on: string) => {
    const row = (readData(await supabase.rpc("leave_year_of", { p_school: schoolId, p_day: on })) ?? [])[0];
    if (!row) throw new Error("leave_year_of returned no row");
    return row;
  };
  const year = await yearOf(day);
  const month = year.starts_month ?? null;
  let session: string | null = null;
  let hasSessions = false;
  if (month === null) {
    const sessions = readData(await supabase.from("academic_sessions").select("name, starts_on").eq("school_id", schoolId)) ?? [];
    // A year may run past its session's last day, to the next one's first, so it is known by the day it starts.
    session = sessions.find((s) => s.starts_on === year.starts_on)?.name ?? null;
    hasSessions = sessions.length > 0;
  }
  // leave_year_of() names only the soonest change waiting; ask again from
  // each one's first day until none is left.
  const waiting: WaitingChange[] = [];
  let at = year;
  while (at.next_from && waiting.length < MOST_WAITING) {
    const then = await yearOf(at.next_from);
    waiting.push({ fromDay: at.next_from, month: at.next_month ?? null, endsOn: then.ends_on, share: Number(then.share) });
    at = then;
  }
  return {
    startsOn: year.starts_on,
    endsOn: year.ends_on,
    session,
    hasSessions,
    short: Number(year.share) < 1,
    month,
    waiting,
  };
}

export type LeaveHolidays = {
  /** Whether a holiday inside one leave counts as a day of it today. */
  counts: boolean;
  /** Changes the admin made once leave was counted, waiting for later leave years, the soonest first. */
  waiting: { fromDay: string; counts: boolean }[];
};

/**
 * Whether the school counts the holidays inside one leave on a day, and each
 * change waiting, as leave_holidays_of() answers it in the database (audit
 * F-278 part 2): one row per change, or one with none. The page never works
 * the rule out itself.
 */
export async function readLeaveHolidays(supabase: ServerSupabase, schoolId: string, day: string): Promise<LeaveHolidays> {
  const rows = readData(await supabase.rpc("leave_holidays_of", { p_school: schoolId, p_day: day })) ?? [];
  if (!rows[0]) throw new Error("leave_holidays_of returned no row");
  return {
    counts: rows[0].counts,
    waiting: rows.flatMap((r) => (r.next_from && r.next_counts !== null ? [{ fromDay: r.next_from, counts: r.next_counts }] : [])),
  };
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
