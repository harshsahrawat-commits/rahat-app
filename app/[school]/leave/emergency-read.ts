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

import { addDays, schoolDayIn } from "@/lib/calendar/days";
import { readSchoolCalendars } from "@/lib/calendar/read";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { EMERGENCY_DECIDE_DAYS, emergencyDecideBy, type EmergencyNewsRow, type EmergencyReport, type EmergencyToDecide } from "./emergencies";
import type { LeavePerson } from "./read";

type Actor = Pick<StaffActor, "supabase" | "schoolId">;

type EmergencyLeaveRow = { absence_id: string | null; leave_type_id: string; starts_on: string; ends_on: string; back_on: string | null };

/** Whether a day counts as leave: for an emergency, a day the school as a whole is open. */
export type CountsDay = (day: string) => boolean;

/**
 * The last calendar day a piece reaches: the day before she came back when
 * she came back before its own last day, or else its own last day.
 */
function reachesTo(l: EmergencyLeaveRow): string {
  return l.back_on !== null && addDays(l.back_on, -1) < l.ends_on ? addDays(l.back_on, -1) : l.ends_on;
}

/**
 * The last day up to `through` that counts, from the piece's first day: an
 * emergency she came back from on Monday morning ran to Saturday (Friday
 * with Saturday off), never to the Sunday between (#1041), and one whose own
 * last day the school has since made a holiday runs to the open day before
 * it (#1056). None, and the day before its first, so the piece counts
 * nothing: a piece begins on a day the school is open, so only a calendar
 * changed since leaves none, or her coming back on its first day, and
 * leave_emergency_reports() then says the report no longer stands (#1040).
 */
function lastCountedThrough(through: string, startsOn: string, counts: CountsDay): string {
  for (let d = through; d >= startsOn; d = addDays(d, -1)) if (counts(d)) return d;
  return addDays(startsOn, -1);
}

/**
 * The leave an emergency still counts, each piece to the last day that
 * counts up to the day before she came back, or up to its own last day: a
 * day she came back on, and those after it, no longer count, and a closed
 * day was never leave (an emergency takes school days only; docs/leave.md,
 * "Same-day emergency leave"), so neither a Sunday just before she came back
 * nor a last day made a holiday since is named. The approver's card and her
 * own news both word these days, never the days she first reported, as
 * leave_emergency_reports() does for each report (#1040).
 */
export function countedLeave<T extends EmergencyLeaveRow>(
  leaves: readonly T[],
  absenceId: string,
  counts: CountsDay = () => true,
): (T & { endsOn: string })[] {
  return leaves
    .filter((l) => l.absence_id === absenceId)
    .map((l) => ({ ...l, endsOn: lastCountedThrough(reachesTo(l), l.starts_on, counts) }))
    .filter((l) => l.endsOn >= l.starts_on);
}

/**
 * The days the school as a whole is open, by its calendar
 * (schoolDayIn(calendars, day, null), the twin of school_open_on()), read
 * whenever there is leave to count, since any day of it may have been made a
 * holiday since; with none, nothing is read. A failed read throws
 * (readData), never counting a holiday as leave because the read went wrong.
 */
async function countingDays(actor: Actor, leaves: readonly EmergencyLeaveRow[]): Promise<CountsDay> {
  if (leaves.length === 0) return () => true;
  const calendars = await readSchoolCalendars(actor.supabase, actor.schoolId);
  return (day) => schoolDayIn(calendars, day, null).open;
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

/** An emergency to decide, with the first and last day its leave counts now. */
type Card = ReportRow & { span: { startsOn: string; endsOn: string } };

/**
 * Every report that still stands for a day these emergencies count, by the
 * emergency's absence: only where the days an emergency counts have more
 * than one report of that person, since an only report is read on its own
 * row. Reports of one day count that day between them, on whichever report
 * the leave was made for: some periods and then others, or a report of
 * several days she came back from and another the same day. So whoever
 * decides it reads each report of those days (#919). How far a report still
 * stands and which periods it was for comes from leave_emergency_reports()
 * (migration 20261121210000), since her approver does not read
 * staff_absences; a report taken back before any of its periods began, or
 * that she came back from before the days this emergency counts, is left
 * out, also when the leave is on it.
 */
async function readDayReports(actor: Actor, people: readonly LeavePerson[], cards: readonly Card[]): Promise<Map<string, EmergencyReport[]>> {
  const { supabase, schoolId } = actor;
  if (cards.length === 0) return new Map();
  const from = cards.reduce((d, c) => (c.span.startsOn < d ? c.span.startsOn : d), cards[0]!.span.startsOn);
  const to = cards.reduce((d, c) => (c.span.endsOn > d ? c.span.endsOn : d), cards[0]!.span.endsOn);
  // Of the people named, those with an emergency to decide: never the row rule alone.
  const theirs = new Set(cards.map((c) => c.staff_id));
  const all: ReportRow[] =
    readData(
      await supabase
        .from("leave_emergencies")
        .select("absence_id, staff_id, starts_on, ends_on, reason, note, created_at")
        .eq("school_id", schoolId)
        .in(
          "staff_id",
          people.map((p) => p.id).filter((id) => theirs.has(id)),
        )
        .lte("starts_on", to)
        .gte("ends_on", from)
        .order("created_at")
        .order("absence_id")
        .limit(500),
    ) ?? [];
  // By the days each was reported for first; how far each still stands is asked only for these.
  const several = cards.flatMap((card) => {
    const reports = all.filter((r) => r.staff_id === card.staff_id && r.starts_on <= card.span.endsOn && r.ends_on >= card.span.startsOn);
    return reports.length > 1 ? [{ card, reports }] : [];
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
      if (!fact || !fact.stands || !fact.last_on || fact.last_on < card.span.startsOn) return [];
      const ids = fact.period_ids;
      return [
        {
          reason: r.reason,
          words: r.note,
          part: { periods: ids ? periods.filter((p) => ids.includes(p.id)).map((p) => p.name) : null, startsOn: r.starts_on, endsOn: fact.last_on, cameBack: fact.came_back },
        },
      ];
    });
    if (standing.length > 0) out.set(card.absence_id, standing);
  }
  return out;
}

/**
 * The emergencies of these people not yet decided, within 14 days of their
 * last day, that still count some paid leave (all of it without pay already
 * leaves nothing to decide: decide_emergency_pay(), emergency_nothing), the
 * soonest first. Each with every report that still stands for a day it
 * counts (readDayReports()).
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
  const counts = await countingDays(actor, leaves);
  const typeOf = new Map(types.map((t) => [t.id, t] as const));
  const order = new Map(types.map((t, i) => [t.id, i] as const));
  const nameOf = new Map(people.map((p) => [p.id, p.name] as const));
  const toDecide = rows.flatMap((r) => {
    const mine = countedLeave(leaves, r.absence_id, counts);
    const span = countedSpan(mine);
    return span && mine.some((l) => typeOf.get(l.leave_type_id)?.paid) ? [{ r, mine, span }] : [];
  });
  const dayReports = await readDayReports(
    actor,
    people,
    toDecide.map((d) => ({ ...d.r, span: d.span })),
  );
  return toDecide.map(({ r, mine, span }): EmergencyToDecide => {
    const kinds = [...new Set(mine.map((l) => l.leave_type_id))].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    return {
      absenceId: r.absence_id,
      staffId: r.staff_id,
      name: nameOf.get(r.staff_id) ?? "A member of staff",
      startsOn: span.startsOn,
      endsOn: span.endsOn,
      reports: dayReports.get(r.absence_id) ?? [{ reason: r.reason, words: r.note, part: null }],
      countsAs: kinds.map((id) => typeOf.get(id)?.name ?? "Leave"),
      decideBy: emergencyDecideBy(r.ends_on),
      arrivedAt: r.created_at,
    };
  });
}

/**
 * The decisions on her own emergencies made or corrected since a moment, by her own staff
 * row, each worded with the days its leave still counts (her own leave rows,
 * which she reads), so coming back early shows in the news as on the
 * approver's card. "Stays paid leave" names only the paid days, never those
 * that were leave without pay from the start because her paid days ran out;
 * and a decision on an emergency that no longer counts any leave (taken back
 * before school began, back on its first day, or every day of it made a
 * holiday since, #1056) is not news at all (#919).
 */
export async function readMyEmergencyNews(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, since: string): Promise<EmergencyNewsRow[]> {
  const { supabase, schoolId, staffId } = actor;
  // Decided since then, or corrected by the admin since then (audit F-058), each once.
  const columns = "absence_id, starts_on, ends_on, reason, pay, decided_by, decided_at, corrected_by, corrected_at";
  const decided = supabase.from("leave_emergencies").select(columns).eq("school_id", schoolId).eq("staff_id", staffId).gte("decided_at", since);
  const corrected = supabase.from("leave_emergencies").select(columns).eq("school_id", schoolId).eq("staff_id", staffId).gte("corrected_at", since);
  const [decidedRes, correctedRes] = await Promise.all([decided, corrected]);
  const byAbsence = new Map((readData(decidedRes) ?? []).map((r) => [r.absence_id, r] as const));
  for (const r of readData(correctedRes) ?? []) byAbsence.set(r.absence_id, r);
  const rows = [...byAbsence.values()];
  if (rows.length === 0) return [];
  const deciders = [...new Set(rows.flatMap((r) => [r.decided_by, r.corrected_by].filter((id): id is string => Boolean(id))))];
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
  const counts = await countingDays(actor, leaves);
  const nameOf = new Map(names.flatMap((n) => (n.full_name ? [[n.id, n.full_name] as const] : [])));
  return rows.flatMap((r): EmergencyNewsRow[] => {
    if ((r.pay !== "paid" && r.pay !== "unpaid") || !r.decided_at) return [];
    const counted = countedLeave(leaves, r.absence_id, counts);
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
        correctedAt: r.corrected_at ?? null,
        correctorName: r.corrected_by ? (nameOf.get(r.corrected_by) ?? null) : null,
      },
    ];
  });
}
