/**
 * The reads of same-day emergency leave (docs/leave.md, "Same-day emergency
 * leave"; migration 20261121090000), in the shapes of ./emergencies.ts:
 * the emergencies waiting for the person's decision, for the Leave page and
 * "Waiting for you", and the decisions on her own, for "For your
 * information". Each read names the people whose leave the database says the
 * person approves today (staff_i_approve_leave(), read once by the caller
 * through readPeopleIApprove()) or her own staff row, never the row rule
 * alone, which would also hand the principal and the admin everyone's.
 *
 * A failed read throws (readData): a list that silently came back empty
 * would tell an approver that nothing waits.
 *
 * Server-only.
 */

import { addDays } from "@/lib/calendar/days";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { EMERGENCY_DECIDE_DAYS, emergencyDecideBy, type EmergencyNewsRow, type EmergencyReport, type EmergencyToDecide } from "./emergencies";
import type { LeavePerson } from "./read";

type Actor = Pick<StaffActor, "supabase" | "schoolId">;

type EmergencyLeaveRow = { absence_id: string | null; leave_type_id: string; starts_on: string; ends_on: string; back_on: string | null };

/**
 * The leave an emergency still counts, each piece to the day before she came
 * back: a day she came back on, and those after it, no longer count. The
 * approver's card and her own news both word these days, never the days she
 * first reported, which coming back early shortens.
 */
export function countedLeave<T extends EmergencyLeaveRow>(leaves: readonly T[], absenceId: string): (T & { endsOn: string })[] {
  return leaves
    .filter((l) => l.absence_id === absenceId)
    .map((l) => ({ ...l, endsOn: l.back_on !== null && addDays(l.back_on, -1) < l.ends_on ? addDays(l.back_on, -1) : l.ends_on }))
    .filter((l) => l.endsOn >= l.starts_on);
}

/** The first and last day the counted leave covers, or null when none is left. */
export function countedSpan(counted: readonly { starts_on: string; endsOn: string }[]): { startsOn: string; endsOn: string } | null {
  if (counted.length === 0) return null;
  return {
    startsOn: counted.reduce((d, l) => (l.starts_on < d ? l.starts_on : d), counted[0]!.starts_on),
    endsOn: counted.reduce((d, l) => (l.endsOn > d ? l.endsOn : d), counted[0]!.endsOn),
  };
}

type ReportRow = { absence_id: string; staff_id: string; starts_on: string; ends_on: string; reason: string | null; note: string | null; created_at: string };

/** The reports of some periods of one day by one person: `${staff}:${day}`, or null for a report of more than one day. */
const dayKey = (r: Pick<ReportRow, "staff_id" | "starts_on" | "ends_on">) => (r.starts_on === r.ends_on ? `${r.staff_id}:${r.starts_on}` : null);

/**
 * Every report that still stands of the days these emergencies are for, by
 * the emergency's absence: only for a day she reported more than once, since
 * a day's only report is read on its own row. Reports of some periods of one
 * day count one half day (or one day) between them, on whichever report the
 * leave was made for, so whoever decides it reads each report of that day
 * (#919). Whether a report still stands and which periods it was for comes
 * from leave_emergency_reports() (migration 20261121210000), since her
 * approver does not read staff_absences; a report taken back before any of
 * its periods began is left out, also when the leave is on it.
 */
async function readDayReports(actor: Actor, people: readonly LeavePerson[], cards: readonly ReportRow[]): Promise<Map<string, EmergencyReport[]>> {
  const { supabase, schoolId } = actor;
  const days = [...new Set(cards.flatMap((r) => (dayKey(r) ? [r.starts_on] : [])))];
  if (days.length === 0) return new Map();
  const all =
    readData(
      await supabase
        .from("leave_emergencies")
        .select("absence_id, staff_id, starts_on, ends_on, reason, note, created_at")
        .eq("school_id", schoolId)
        .in(
          "staff_id",
          people.map((p) => p.id),
        )
        .in("starts_on", days)
        .order("created_at")
        .order("absence_id")
        .limit(500),
    ) ?? [];
  const ofDay = new Map<string, ReportRow[]>();
  for (const r of all) {
    const key = dayKey(r);
    if (key) ofDay.set(key, [...(ofDay.get(key) ?? []), r]);
  }
  const several = cards.flatMap((c) => {
    const key = dayKey(c);
    const reports = key ? (ofDay.get(key) ?? []) : [];
    return reports.length > 1 ? [{ card: c, reports }] : [];
  });
  if (several.length === 0) return new Map();
  const facts = readData(await supabase.rpc("leave_emergency_reports", { p_absences: [...new Set(several.flatMap((s) => s.reports.map((r) => r.absence_id)))] })) ?? [];
  const factOf = new Map(facts.map((f) => [f.absence_id, f] as const));
  const periodIds = [...new Set(facts.flatMap((f) => f.period_ids ?? []))];
  const periods =
    periodIds.length === 0 ? [] : (readData(await supabase.from("timetable_periods").select("id, name, starts_at").eq("school_id", schoolId).in("id", periodIds).order("starts_at")) ?? []);
  const out = new Map<string, EmergencyReport[]>();
  for (const { card, reports } of several) {
    const standing = reports.flatMap((r): EmergencyReport[] => {
      const fact = factOf.get(r.absence_id);
      if (!fact || !fact.stands) return [];
      const ids = fact.period_ids;
      return [{ reason: r.reason, words: r.note, periods: ids ? periods.filter((p) => ids.includes(p.id)).map((p) => p.name) : null }];
    });
    if (standing.length > 0) out.set(card.absence_id, standing);
  }
  return out;
}

/**
 * The emergencies of these people not yet decided, within 14 days of their
 * last day, that still count some paid leave (all of it without pay already
 * leaves nothing to decide: decide_emergency_pay(), emergency_nothing), the
 * soonest first. Each with every report of its day that still stands
 * (readDayReports()).
 */
export async function readEmergenciesToDecide(actor: Actor, today: string, people: readonly LeavePerson[]): Promise<EmergencyToDecide[]> {
  const { supabase, schoolId } = actor;
  if (people.length === 0) return [];
  const rows =
    readData(
      await supabase
        .from("leave_emergencies")
        .select("absence_id, staff_id, starts_on, ends_on, reason, note, created_at")
        .eq("school_id", schoolId)
        .is("pay", null)
        .gte("ends_on", addDays(today, -EMERGENCY_DECIDE_DAYS))
        .in(
          "staff_id",
          people.map((p) => p.id),
        )
        .order("starts_on")
        .order("created_at")
        .limit(200),
    ) ?? [];
  if (rows.length === 0) return [];
  const [leavesRes, typesRes] = await Promise.all([
    supabase
      .from("staff_leaves")
      .select("absence_id, leave_type_id, starts_on, ends_on, back_on")
      .eq("school_id", schoolId)
      .eq("source", "emergency")
      .eq("state", "approved")
      .in(
        "absence_id",
        rows.map((r) => r.absence_id),
      ),
    supabase.from("leave_types").select("id, name, paid").eq("school_id", schoolId).order("sort_order").order("name"),
  ]);
  const leaves = readData(leavesRes) ?? [];
  const types = readData(typesRes) ?? [];
  const typeOf = new Map(types.map((t) => [t.id, t] as const));
  const order = new Map(types.map((t, i) => [t.id, i] as const));
  const nameOf = new Map(people.map((p) => [p.id, p.name] as const));
  const toDecide = rows.flatMap((r) => {
    const mine = countedLeave(leaves, r.absence_id);
    const span = countedSpan(mine);
    return span && mine.some((l) => typeOf.get(l.leave_type_id)?.paid) ? [{ r, mine, span }] : [];
  });
  const dayReports = await readDayReports(
    actor,
    people,
    toDecide.map((d) => d.r),
  );
  return toDecide.map(({ r, mine, span }): EmergencyToDecide => {
    const kinds = [...new Set(mine.map((l) => l.leave_type_id))].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    return {
      absenceId: r.absence_id,
      staffId: r.staff_id,
      name: nameOf.get(r.staff_id) ?? "A member of staff",
      startsOn: span.startsOn,
      endsOn: span.endsOn,
      reports: dayReports.get(r.absence_id) ?? [{ reason: r.reason, words: r.note, periods: null }],
      countsAs: kinds.map((id) => typeOf.get(id)?.name ?? "Leave"),
      decideBy: emergencyDecideBy(r.ends_on),
      arrivedAt: r.created_at,
    };
  });
}

/**
 * The decisions on her own emergencies made since a moment, by her own staff
 * row, each worded with the days its leave still counts (her own leave rows,
 * which she reads), so coming back early shows in the news as on the
 * approver's card. "Stays paid leave" names only the paid days, never those
 * that were leave without pay from the start because her paid days ran out;
 * and a decision on an emergency that no longer counts any leave (taken back
 * before school began, or back on its first day) is not news at all (#919).
 */
export async function readMyEmergencyNews(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, since: string): Promise<EmergencyNewsRow[]> {
  const { supabase, schoolId, staffId } = actor;
  const rows =
    readData(
      await supabase
        .from("leave_emergencies")
        .select("absence_id, starts_on, ends_on, reason, pay, decided_by, decided_at")
        .eq("school_id", schoolId)
        .eq("staff_id", staffId)
        .gte("decided_at", since),
    ) ?? [];
  if (rows.length === 0) return [];
  const deciders = [...new Set(rows.flatMap((r) => (r.decided_by ? [r.decided_by] : [])))];
  const [namesRes, leavesRes, typesRes] = await Promise.all([
    deciders.length === 0 ? null : supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", deciders),
    supabase
      .from("staff_leaves")
      .select("absence_id, leave_type_id, starts_on, ends_on, back_on")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .eq("source", "emergency")
      .eq("state", "approved")
      .in(
        "absence_id",
        rows.map((r) => r.absence_id),
      ),
    supabase.from("leave_types").select("id, paid").eq("school_id", schoolId),
  ]);
  const names = namesRes ? (readData(namesRes) ?? []) : [];
  const leaves = readData(leavesRes) ?? [];
  const paidKind = new Set((readData(typesRes) ?? []).flatMap((t) => (t.paid ? [t.id] : [])));
  const nameOf = new Map(names.flatMap((n) => (n.full_name ? [[n.id, n.full_name] as const] : [])));
  return rows.flatMap((r): EmergencyNewsRow[] => {
    if ((r.pay !== "paid" && r.pay !== "unpaid") || !r.decided_at) return [];
    const counted = countedLeave(leaves, r.absence_id);
    const span = countedSpan(r.pay === "paid" ? counted.filter((l) => paidKind.has(l.leave_type_id)) : counted);
    if (!span) return [];
    return [
      {
        absenceId: r.absence_id,
        startsOn: span.startsOn,
        endsOn: span.endsOn,
        reason: r.reason,
        pay: r.pay,
        deciderName: r.decided_by ? (nameOf.get(r.decided_by) ?? null) : null,
        decidedAt: r.decided_at,
      },
    ];
  });
}
