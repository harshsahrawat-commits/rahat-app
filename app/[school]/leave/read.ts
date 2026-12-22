/**
 * The Leave page's reads (docs/leave.md, "The Leave page"), and the list of
 * applications waiting for the person that "Waiting for you" and the bell
 * read too. Each read names the person's own staff row, or the people whose
 * leave the database says they approve today (staff_i_approve_leave()),
 * never the row rule alone: that rule also lets the principal and the admin
 * read everyone's leave, which is not what their own Leave page lists (the
 * salary flow's lesson, lib/pay/reads.ts; leave-pages.test.ts holds the page
 * to it).
 *
 * A failed read throws (readData): a list that silently came back empty
 * would tell a teacher she has no leave, or an approver that nothing waits.
 *
 * Server-only.
 */

import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import { addDays } from "@/lib/calendar/days";
import { isLongLeave } from "@/lib/leave/long-leave-plan";
import { readSchoolSettings } from "@/lib/settings/read";
import {
  balanceInWords,
  isLeaveHalf,
  isLeaveSource,
  isLeaveState,
  saidAhead,
  type LeaveBalance,
  type LeaveView,
  leaveTypeChoices,
  usesPaidDays,
} from "@/lib/leave/view";
import type { LeaveNewsRow } from "./info-items";
import { readEmergenciesToDecide, readMyEmergencyNews } from "./emergency-read";
import type { EmergencyNewsRow, EmergencyToDecide } from "./emergencies";

type Supabase = StaffActor["supabase"];

/**
 * A kind of leave the school offers, for Apply. `paidDays`: it uses her paid
 * days (paid, with an allowance), so a training she chose may be applied for
 * with it (apply_leave(), leave_training).
 */
export type LeaveTypeChoice = { id: string; name: string; paidDays?: boolean };
/** Someone whose leave the person approves today, for Record. */
export type LeavePerson = {
  id: string;
  name: string;
  /** Their last day at the school, only in a list read with `withLeavers` (readPeopleIApprove()). */
  leftOn?: string | null;
};

/** An application waiting for the person's decision. */
export type LeaveToDecide = LeaveView & {
  name: string;
  /** The school days (or every day, for weeks of maternity leave) it would count. */
  days: number;
  /** What is left of its kind for her in its leave year, in words. */
  daysLeft: string | null;
  /** Who else is away on those days (the first 63 of them), by name. */
  alsoAway: string[];
};

/** An approved leave, running or still to come, of someone whose leave the person approves: theirs to end. */
export type LeaveToEnd = LeaveView & { name: string };

export type LeavePageData = {
  /** The admin's account takes no leave of its own (apply_leave(), leave_not_staff). */
  takesLeave: boolean;
  /** Her leave year, from her days; null when the school has no kind of leave. */
  year: { startsOn: string; endsOn: string } | null;
  balances: LeaveBalance[];
  types: LeaveTypeChoice[];
  mine: LeaveView[];
  toDecide: LeaveToDecide[];
  /** Emergencies of today waiting for the person's one decision: paid leave or leave without pay. */
  emergencies: EmergencyToDecide[];
  toEnd: LeaveToEnd[];
  people: LeavePerson[];
  /** The person's own last day at the school, if one is set: her form lets no leave run past it (#1124). */
  myLeftOn: string | null;
};

type LeaveRow = {
  id: string;
  staff_id: string;
  leave_type_id: string;
  starts_on: string;
  ends_on: string;
  half: string | null;
  source: string;
  state: string;
  back_on: string | null;
  note: string | null;
  decline_reason: string | null;
  decided_by: string | null;
  applied_at: string;
  decided_at: string | null;
  /** "training": a training she chose (migration 20261209160000). */
  reason?: string | null;
};

export const LEAVE_COLUMNS =
  "id, staff_id, leave_type_id, starts_on, ends_on, half, source, state, back_on, note, decline_reason, decided_by, applied_at, decided_at, reason";

type TypeRow = { id: string; name: string; counts: string; sort_order: number; retired_at: string | null; paid: boolean; allowance: string };

/** A row of staff_leaves in the screens' shape, with its kind's name and its decider's; null for a row that is not one. */
export function leaveView(r: LeaveRow, typeName: (id: string) => string, personName: (id: string) => string | null): LeaveView | null {
  if (!isLeaveState(r.state) || !isLeaveSource(r.source)) return null;
  const half = r.half === null ? null : isLeaveHalf(r.half) ? r.half : null;
  return {
    id: r.id,
    staffId: r.staff_id,
    typeName: typeName(r.leave_type_id),
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    half,
    source: r.source,
    state: r.state,
    backOn: r.back_on,
    note: r.note,
    declineReason: r.decline_reason,
    decidedBy: r.decided_by && r.decided_by !== r.staff_id ? personName(r.decided_by) : null,
    appliedAt: r.applied_at,
    decidedAt: r.decided_at,
    training: r.reason === "training",
  };
}

export function balanceFrom(b: {
  leave_type_id: string;
  name: string;
  allowance: string;
  days_allowed: number | null;
  days_taken: number;
  days_waiting: number;
  days_left: number | null;
}): LeaveBalance | null {
  if (b.allowance !== "year" && b.allowance !== "each_time" && b.allowance !== "none") return null;
  return {
    typeId: b.leave_type_id,
    name: b.name,
    allowance: b.allowance,
    allowed: b.days_allowed === null ? null : Number(b.days_allowed),
    taken: Number(b.days_taken),
    waiting: Number(b.days_waiting),
    left: b.days_left === null ? null : Number(b.days_left),
  };
}

async function schoolTypes(supabase: Supabase, schoolId: string): Promise<TypeRow[]> {
  return (
    readData(
      await supabase
        .from("leave_types")
        .select("id, name, counts, sort_order, retired_at, paid, allowance")
        .eq("school_id", schoolId)
        .order("sort_order")
        .order("name"),
    ) ?? []
  );
}

/**
 * The kinds of leave the school offers today, in its order, for an Apply
 * form: the Leave page's, and "Can't come" for a day ahead on the
 * home page (../cover/AbsenceForm.tsx).
 */
export async function readLeaveTypeChoices(supabase: Supabase, schoolId: string): Promise<LeaveTypeChoice[]> {
  return leaveTypeChoices(await schoolTypes(supabase, schoolId));
}

/** A kind of leave the school offers today, with the days it counts, for the Rahat bar's Apply card (lib/agent/tools/leave.ts). */
export type LeaveKind = LeaveTypeChoice & { counts: "school_days" | "all_days" };

export async function readLeaveKinds(supabase: Supabase, schoolId: string): Promise<LeaveKind[]> {
  return (await schoolTypes(supabase, schoolId))
    .filter((t) => t.retired_at === null)
    .map((t) => ({ id: t.id, name: t.name, counts: t.counts === "all_days" ? "all_days" : "school_days", paidDays: usesPaidDays(t) }));
}

/** Her days left this leave year, and her leave not yet over, waiting or approved, for the Rahat bar. */
export type MyLeaveNow = {
  year: { startsOn: string; endsOn: string } | null;
  balances: LeaveBalance[];
  /** Waiting for a decision or approved, and not over by today, first day first. */
  soon: LeaveView[];
};

/**
 * The Rahat bar's read of the person's own leave ("How many casual leaves
 * do I have left?"): the Leave page's days left and her leave still to come,
 * by her own staff row, never the row rule alone.
 */
export async function readMyLeaveNow(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, today: string): Promise<MyLeaveNow> {
  const { supabase, schoolId, staffId } = actor;
  const [types, balancesRes, soonRes] = await Promise.all([
    schoolTypes(supabase, schoolId),
    supabase.rpc("leave_balances", { p_school: schoolId, p_staff: staffId, p_day: today }),
    supabase
      .from("staff_leaves")
      .select(LEAVE_COLUMNS)
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .gte("ends_on", today)
      .in("state", ["applied", "approved"])
      .order("starts_on")
      .limit(50),
  ]);
  const balanceRows = readData(balancesRes) ?? [];
  const typeName = new Map(types.map((t) => [t.id, t.name] as const));
  const soon = (readData(soonRes) ?? [])
    .flatMap((r) => leaveView(r, (id) => typeName.get(id) ?? "Leave", () => null) ?? [])
    // Back before today: what is left of it is over.
    .filter((v) => v.backOn === null || v.backOn > today);
  const first = balanceRows[0];
  return {
    year: first ? { startsOn: first.year_starts_on, endsOn: first.year_ends_on } : null,
    balances: balanceRows.filter((b) => !b.retired).flatMap((b) => balanceFrom(b) ?? []),
    soon,
  };
}

/** One approved leave of the person's own, for My calendar (lib/my-calendar/build.ts): its kind is theirs to see. */
export type MyLeaveSpan = Pick<LeaveView, "id" | "typeName" | "startsOn" | "endsOn" | "half" | "backOn">;

/**
 * The person's own approved leave touching the days from `from` to `to`,
 * for My calendar: by their own staff row, never the row rule alone, which
 * would hand the principal and the admin everyone's.
 */
export async function readMyLeaveSpans(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, from: string, to: string): Promise<MyLeaveSpan[]> {
  const { supabase, schoolId, staffId } = actor;
  const rows =
    readData(
      await supabase
        .from("staff_leaves")
        .select(LEAVE_COLUMNS)
        .eq("school_id", schoolId)
        .eq("staff_id", staffId)
        .eq("state", "approved")
        .lte("starts_on", to)
        .gte("ends_on", from)
        .order("starts_on"),
    ) ?? [];
  if (rows.length === 0) return [];
  const types = await schoolTypes(supabase, schoolId);
  const typeName = new Map(types.map((t) => [t.id, t.name] as const));
  return rows.flatMap((r) => {
    const v = leaveView(r, (id) => typeName.get(id) ?? "Leave", () => null);
    return v ? [{ id: v.id, typeName: v.typeName, startsOn: v.startsOn, endsOn: v.endsOn, half: v.half, backOn: v.backOn }] : [];
  });
}

async function names(supabase: Supabase, schoolId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = readData(await supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", [...new Set(ids)])) ?? [];
  return new Map(rows.flatMap((r) => (r.full_name ? [[r.id, r.full_name] as const] : [])));
}

/**
 * The people of this school whose leave the person approves today: the
 * database's own answer (staff_i_approve_leave(), every school of theirs),
 * kept to this school's staff who have not left. With `withLeavers`, those
 * who have left too, whenever their last day was, each with `leftOn`: an
 * emergency of someone who has since left is still decided within 14 days
 * of the emergency's own last day (decide_emergency_pay() asks the same
 * leave_approvers()), and recording a last day does not shorten an absence,
 * so her last day can fall long before then; she must not drop off her
 * approver's list and stay paid without anyone choosing (#919). The
 * emergencies read is bounded by its own last day, not by hers.
 */
export async function readPeopleIApprove(
  supabase: Supabase,
  schoolId: string,
  today: string,
  { withLeavers = false }: { withLeavers?: boolean } = {},
): Promise<LeavePerson[]> {
  const ids = readData(await supabase.rpc("staff_i_approve_leave")) ?? [];
  if (ids.length === 0) return [];
  const staff = supabase.from("staff").select("id, full_name, left_on").eq("school_id", schoolId).in("id", ids);
  const rows = readData(await (withLeavers ? staff : staff.or(`left_on.is.null,left_on.gte.${today}`)).order("full_name")) ?? [];
  return rows.map((r) => ({ id: r.id, name: r.full_name ?? "A member of staff", ...(withLeavers ? { leftOn: r.left_on } : {}) }));
}

/** The people still on the staff today, of a list read with `withLeavers`. */
export function stillHere(people: readonly LeavePerson[], today: string): LeavePerson[] {
  return people.filter((p) => p.leftOn === undefined || p.leftOn === null || p.leftOn >= today);
}

/**
 * The applications waiting for the person's decision: those of the people
 * whose leave they approve today, the soonest first. With `detail`, each
 * also carries its days, what is left of its kind for her, and who else is
 * away then, for the Leave page; "Waiting for you" needs only the first.
 */
export async function readLeaveToDecide(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  today: string,
  { detail, people }: { detail: boolean; people?: LeavePerson[] },
): Promise<LeaveToDecide[]> {
  const { supabase, schoolId } = actor;
  const approve = people ?? (await readPeopleIApprove(supabase, schoolId, today));
  if (approve.length === 0) return [];
  const rows =
    readData(
      await supabase
        .from("staff_leaves")
        .select(LEAVE_COLUMNS)
        .eq("school_id", schoolId)
        .eq("state", "applied")
        .in(
          "staff_id",
          approve.map((p) => p.id),
        )
        .order("starts_on")
        .order("applied_at"),
    ) ?? [];
  if (rows.length === 0) return [];
  const types = await schoolTypes(supabase, schoolId);
  const typeOf = new Map(types.map((t) => [t.id, t] as const));
  const nameOf = new Map(approve.map((p) => [p.id, p.name] as const));
  const views = rows.flatMap((r) => {
    const v = leaveView(r, (id) => typeOf.get(id)?.name ?? "Leave", () => null);
    return v ? [{ ...v, name: nameOf.get(r.staff_id) ?? "A member of staff" }] : [];
  });
  if (!detail) return views.map((v) => ({ ...v, days: 0, daysLeft: null, alsoAway: [] }));
  return Promise.all(
    views.map(async (v) => {
      const type = typeOf.get(rows.find((r) => r.id === v.id)!.leave_type_id);
      const [days, balances, away] = await Promise.all([
        supabase.rpc("leave_days", {
          p_school: schoolId,
          p_counts: type?.counts ?? "school_days",
          p_from: v.startsOn,
          p_to: v.endsOn,
          p_half: v.half,
        }),
        supabase.rpc("leave_balances", { p_school: schoolId, p_staff: v.staffId, p_day: v.startsOn }),
        supabase.rpc("staff_on_leave", { p_school: schoolId, p_from: v.startsOn, p_to: v.endsOn < addDays(v.startsOn, 62) ? v.endsOn : addDays(v.startsOn, 62) }),
      ]);
      const mine = (readData(balances) ?? []).find((b) => b.leave_type_id === type?.id);
      const balance = mine ? balanceFrom(mine) : null;
      // One name for each person away, by their staff row: two people may share a name.
      const others = [
        ...new Map((readData(away) ?? []).filter((a) => a.staff_id !== v.staffId).map((a) => [a.staff_id, a.full_name] as const)).values(),
      ];
      return { ...v, days: Number(readData(days) ?? 0), daysLeft: balance ? balanceInWords(balance) : null, alsoAway: others };
    }),
  );
}

/**
 * The approved leave, running or still to come, of the people whose leave
 * the person approves today, the soonest first: theirs to cancel or to end
 * early (cancel_leave() and leave_back_today() let her approver through at
 * any time), for someone who tells them instead of pressing it herself, as
 * she may at any time (audit F-177). Never the person's own leave, which
 * "Your leave" holds, nor a sick day's, which ends with its absence.
 */
export async function readLeaveToEnd(
  actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">,
  today: string,
  people: readonly LeavePerson[],
): Promise<LeaveToEnd[]> {
  const { supabase, schoolId, staffId } = actor;
  const approve = people.filter((p) => p.id !== staffId);
  if (approve.length === 0) return [];
  const rows =
    readData(
      await supabase
        .from("staff_leaves")
        .select(`${LEAVE_COLUMNS}, ended_at`)
        .eq("school_id", schoolId)
        .eq("state", "approved")
        .neq("source", "emergency")
        // Not back yet: a day back still to come (change_leave_last_day()) leaves it running, and theirs to end sooner.
        .or(`back_on.is.null,back_on.gt.${today}`)
        .gte("ends_on", today)
        .in(
          "staff_id",
          approve.map((p) => p.id),
        )
        .order("starts_on")
        .order("applied_at")
        .limit(200),
    ) ?? [];
  if (rows.length === 0) return [];
  const types = await schoolTypes(supabase, schoolId);
  const typeName = new Map(types.map((t) => [t.id, t.name] as const));
  const nameOf = new Map(approve.map((p) => [p.id, p.name] as const));
  return rows.flatMap((r) => {
    // "Back today" said once the school day had begun names tomorrow as her day back: she is back, and nothing is left to end.
    // An approver may not read her absence, so the leave's own row tells it apart from a last day named ahead.
    if (r.back_on !== null && !saidAhead(r.back_on, r.ended_at)) return [];
    const v = leaveView(r, (id) => typeName.get(id) ?? "Leave", () => null);
    return v ? [{ ...v, name: nameOf.get(r.staff_id) ?? "A member of staff" }] : [];
  });
}

/**
 * A long leave (the school's long_leave_plan_days or more), not yet over, that the person sees Rahat's
 * plan for (docs/leave.md, "The plan for a long leave"): her name and dates
 * only, never the kind or her note, since the in-charge who arranges her
 * cover sees the same plan.
 */
export type LongLeave = { staffId: string; name: string; startsOn: string; endsOn: string; waiting: boolean };

/**
 * The long leaves of the people whose leave the person approves today,
 * waiting for a decision or approved, that have not ended: a leave she came
 * back from early ends the day before she came back.
 */
export async function readLongLeavesIApprove(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  today: string,
  people?: LeavePerson[],
): Promise<LongLeave[]> {
  const { supabase, schoolId } = actor;
  const approve = people ?? (await readPeopleIApprove(supabase, schoolId, today));
  if (approve.length === 0) return [];
  const [leavesRes, settings] = await Promise.all([
    supabase
      .from("staff_leaves")
      .select("staff_id, starts_on, ends_on, back_on, state, source")
      .eq("school_id", schoolId)
      .in(
        "staff_id",
        approve.map((p) => p.id),
      )
      .gte("ends_on", today)
      .order("starts_on")
      .order("applied_at")
      .order("id"),
    readSchoolSettings(supabase, schoolId),
  ]);
  const read = readData(leavesRes) ?? [];
  // A sickness comes after the leaves applied for: of two from one day the first is planned, as long_leave_i_plan_from() has it.
  const rows = [...read.filter((r) => r.source !== "emergency"), ...read.filter((r) => r.source === "emergency")];
  const nameOf = new Map(approve.map((p) => [p.id, p.name] as const));
  return rows.flatMap((r) => {
    if (r.state !== "applied" && r.state !== "approved") return [];
    const endsOn = r.back_on !== null && addDays(r.back_on, -1) < r.ends_on ? addDays(r.back_on, -1) : r.ends_on;
    if (endsOn < today || !isLongLeave(r.starts_on, endsOn, settings.longLeavePlanDays)) return [];
    return [{ staffId: r.staff_id, name: nameOf.get(r.staff_id) ?? "A member of staff", startsOn: r.starts_on, endsOn, waiting: r.state === "applied" }];
  });
}

const MINE_COLUMNS = `${LEAVE_COLUMNS}, absence_id`;

/**
 * Her leave running today whose absence has ended although the leave did
 * not: "Back today" once the school day had begun keeps the day counted
 * and ends the absence (leave_back_today()), on its last day leaving the
 * leave as it was and otherwise naming tomorrow as her day back, which reads
 * like a last day named ahead (change_leave_last_day()) but for the absence.
 * By her own staff row, as staff_absences' row rule lets her read her own.
 */
async function saidBackToday(
  actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">,
  rows: readonly (LeaveRow & { absence_id: string | null })[],
  today: string,
): Promise<Set<string>> {
  // Still running by its own row: no day back, or one still to come (said after the school day began, she is back tomorrow).
  const running = rows.filter(
    (r) =>
      r.state === "approved" && (r.back_on === null || r.back_on > today) && r.absence_id !== null && r.starts_on <= today && today <= r.ends_on,
  );
  if (running.length === 0) return new Set();
  const ended = new Set(
    (
      readData(
        await actor.supabase
          .from("staff_absences")
          .select("id")
          .eq("school_id", actor.schoolId)
          .eq("staff_id", actor.staffId)
          .in(
            "id",
            running.map((r) => r.absence_id!),
          )
          .not("withdrawn_at", "is", null),
      ) ?? []
    ).map((a) => a.id),
  );
  return new Set(running.filter((r) => ended.has(r.absence_id!)).map((r) => r.id));
}

/** Everything the Leave page shows the person. */
export async function readLeavePage(actor: StaffActor, today: string): Promise<LeavePageData> {
  const { supabase, schoolId, staffId } = actor;
  const takesLeave = !isAdminRole(actor.role);
  const [types, balancesRes, mineRes, everyone, me] = await Promise.all([
    schoolTypes(supabase, schoolId),
    takesLeave ? supabase.rpc("leave_balances", { p_school: schoolId, p_staff: staffId, p_day: today }) : null,
    takesLeave
      ? supabase
          .from("staff_leaves")
          .select(MINE_COLUMNS)
          .eq("school_id", schoolId)
          .eq("staff_id", staffId)
          .gte("ends_on", addDays(today, -366))
          .order("starts_on", { ascending: false })
          .limit(200)
      : null,
    readPeopleIApprove(supabase, schoolId, today, { withLeavers: true }),
    supabase.from("staff").select("left_on").eq("id", staffId).eq("school_id", schoolId).maybeSingle(),
  ]);
  // Former colleagues only for their emergencies still to decide; everything else is of the staff still here.
  const people = stillHere(everyone, today);
  const balanceRows = balancesRes ? (readData(balancesRes) ?? []) : [];
  const mineRows = mineRes ? (readData(mineRes) ?? []) : [];
  const typeName = new Map(types.map((t) => [t.id, t.name] as const));
  const deciders = await names(
    supabase,
    schoolId,
    mineRows.flatMap((r) => (r.decided_by ? [r.decided_by] : [])),
  );
  const backToday = await saidBackToday(actor, mineRows, today);
  const mine = mineRows.flatMap((r) => {
    const v = leaveView(r, (id) => typeName.get(id) ?? "Leave", (id) => deciders.get(id) ?? null);
    return v ? [backToday.has(r.id) ? { ...v, saidBackToday: true } : v] : [];
  });
  const balances = balanceRows.filter((b) => !b.retired).flatMap((b) => balanceFrom(b) ?? []);
  const first = balanceRows[0];
  return {
    takesLeave,
    year: first ? { startsOn: first.year_starts_on, endsOn: first.year_ends_on } : null,
    balances,
    types: leaveTypeChoices(types),
    mine,
    toDecide: await readLeaveToDecide(actor, today, { detail: true, people }),
    emergencies: await readEmergenciesToDecide(actor, today, everyone),
    toEnd: await readLeaveToEnd(actor, today, people),
    people,
    myLeftOn: readData(me)?.left_on ?? null,
  };
}

type NewsRow = LeaveRow & { ended_by: string | null; ended_at: string | null };
const NEWS_COLUMNS = `${LEAVE_COLUMNS}, ended_by, ended_at`;

/**
 * Leave news since a moment, for "For your information" (./info-items.ts):
 * her own leave decided or ended since then, the decisions on her own
 * emergencies (./emergencies.ts), and the leave of the people whose leave
 * she approves today applied for or ended since then. Reads by
 * the person's own staff row and staff_i_approve_leave(), never the row rule
 * alone, which would tell the principal and the admin of everyone's.
 */
export async function readLeaveNews(
  actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">,
  since: string,
  today: string,
): Promise<{ mine: LeaveNewsRow[]; theirs: LeaveNewsRow[]; emergencies: EmergencyNewsRow[] }> {
  const { supabase, schoolId, staffId } = actor;
  const [mineDecided, mineEnded, people, emergencies] = await Promise.all([
    supabase.from("staff_leaves").select(NEWS_COLUMNS).eq("school_id", schoolId).eq("staff_id", staffId).gte("decided_at", since),
    // Her approver cancelling her leave, or saying she is back, is news to her too.
    supabase.from("staff_leaves").select(NEWS_COLUMNS).eq("school_id", schoolId).eq("staff_id", staffId).gte("ended_at", since),
    readPeopleIApprove(supabase, schoolId, today),
    readMyEmergencyNews(actor, since),
  ]);
  const mineById = new Map<string, NewsRow>();
  for (const r of [...(readData(mineDecided) ?? []), ...(readData(mineEnded) ?? [])]) mineById.set(r.id, r);
  const mineRows = [...mineById.values()];
  let theirRows: NewsRow[] = [];
  if (people.length > 0) {
    const ids = people.map((p) => p.id);
    const [applied, ended] = await Promise.all([
      supabase.from("staff_leaves").select(NEWS_COLUMNS).eq("school_id", schoolId).in("staff_id", ids).gte("applied_at", since),
      supabase.from("staff_leaves").select(NEWS_COLUMNS).eq("school_id", schoolId).in("staff_id", ids).gte("ended_at", since),
    ]);
    const byId = new Map<string, NewsRow>();
    for (const r of [...(readData(applied) ?? []), ...(readData(ended) ?? [])]) byId.set(r.id, r);
    theirRows = [...byId.values()];
  }
  if (mineRows.length === 0 && theirRows.length === 0) return { mine: [], theirs: [], emergencies };
  const [types, deciders] = await Promise.all([
    schoolTypes(supabase, schoolId),
    // Whoever decided her leave, and whoever else ended it.
    names(
      supabase,
      schoolId,
      mineRows.flatMap((r) => [r.decided_by, r.ended_by].filter((id): id is string => id !== null && id !== staffId)),
    ),
  ]);
  const typeName = new Map(types.map((t) => [t.id, t.name] as const));
  const personName = new Map(people.map((p) => [p.id, p.name] as const));
  const news = (r: NewsRow, name: string): LeaveNewsRow | null => {
    const v = leaveView(r, (id) => typeName.get(id) ?? "Leave", (id) => deciders.get(id) ?? null);
    if (!v) return null;
    return {
      id: v.id,
      staffId: v.staffId,
      name,
      typeName: v.typeName,
      startsOn: v.startsOn,
      endsOn: v.endsOn,
      half: v.half,
      source: v.source,
      state: v.state,
      backOn: v.backOn,
      declineReason: v.declineReason,
      decidedBy: r.decided_by,
      deciderName: v.decidedBy,
      appliedAt: v.appliedAt,
      decidedAt: v.decidedAt,
      endedBy: r.ended_by,
      enderName: r.ended_by && r.ended_by !== r.staff_id ? (deciders.get(r.ended_by) ?? null) : null,
      endedAt: r.ended_at,
    };
  };
  return {
    mine: mineRows.flatMap((r) => news(r, "") ?? []),
    theirs: theirRows.flatMap((r) => news(r, personName.get(r.staff_id) ?? "A member of staff") ?? []),
    emergencies,
  };
}
