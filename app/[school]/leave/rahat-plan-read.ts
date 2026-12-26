/**
 * The reads behind Rahat's own plan for a long leave (docs/leave.md, "The
 * plan for a long leave"; lib/leave/rahat-plan.ts): what the plan is made
 * from besides the timetable, the plan as it is kept, and whether it still
 * holds. Used by ./plan-read.ts unless LONG_LEAVE_PLAN is off.
 *
 * All of it as the signed-in person: the calendar, responsibilities and
 * departments are read by all staff; the kept plan and her classes' tests
 * answer only those who see the plan (long_leaves_i_plan(), migration
 * 20261224150000). The kind of leave and her note are read nowhere here, so
 * they can reach neither the page nor Rahat's model.
 *
 * Server-only. A failed read throws (readData).
 */

import type { DatedCalendar } from "@/lib/calendar/days";
import { reaches } from "@/lib/calendar/days";
import { isBuiltInResponsibility } from "@/lib/school/responsibilities";
import { headDays } from "@/lib/school/departments";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { slotKey, type HerGroup, type HerSection, type LongLeavePlan, type PlanColleague, type PlanRules, type PlanSlot } from "@/lib/leave/long-leave-plan";
import {
  groupsWithPapers,
  keptPlan,
  madeFrom,
  planChanges,
  planFromKept,
  type HandedGroup,
  type HerDuty,
  type MadeFrom,
  type PlanChange,
  type PlanEvent,
  type PlanFacts,
  type PlanTest,
} from "@/lib/leave/rahat-plan";
import { readResponsibilityKinds } from "../admin/staff/read";
import { readStaffWork } from "../admin/staff/work-read";
import { allPages } from "../cover/read";
import type { LongLeave } from "./read";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** The most calendar days one plan weighs, the soonest first. */
const MOST_EVENTS = 40;
/** The most tests one plan weighs, the soonest first. */
const MOST_TESTS = 60;
/** As long_leave_plan_begin() counts: how long one writing holds off the next, and how many begin in a day. */
const WRITING_MS = 5 * 60_000;
const TRIES_A_DAY = 6;

/** What ./plan-read.ts has already worked out from the timetable. */
export type PlanBase = {
  leave: LongLeave;
  /** The first day the plan is for. */
  from: string;
  sessionEndsOn: string;
  leavesOn: string | null;
  rules: PlanRules;
  /** What is still to plan, and who is at work all through it. */
  left: { groups: HerGroup[]; sections: HerSection[]; colleagues: PlanColleague[] };
  /** Over all of her leave, past days included, with nothing handed over yet and nobody else away (madeFrom()). */
  whole: { groups: HerGroup[]; sections: HerSection[]; colleagues: PlanColleague[] };
  /** Whoever is on leave on any day of hers, past days included, so that no day passing changes it (madeFrom()). */
  awayEver: ReadonlySet<string>;
  /** Whoever is on leave on a day still to plan. */
  away: ReadonlySet<string>;
  /** The periods of the week each colleague is booked in as a substitute on a day still to be handed over (bookedFor()). */
  booked: readonly (PlanSlot & { staffId: string })[];
  handed: HandedGroup[];
  /** Who stands in already as Class teacher, by Section. */
  handedPosts: ReadonlyMap<string, string>;
  /** Each Section's Class, and each Section in words. */
  classOf: ReadonlyMap<string, string>;
  sectionLabels: Readonly<Record<string, string>>;
  periodNames: ReadonlyMap<string, string>;
};

/** Her exam weeks, parents' meetings and events during the leave: the whole school's, and those of a Class she teaches or is Class teacher in. */
export function eventsDuring(base: Pick<PlanBase, "leave" | "sessionEndsOn" | "whole" | "classOf">, calendars: readonly DatedCalendar[]): PlanEvent[] {
  const last = base.leave.endsOn < base.sessionEndsOn ? base.leave.endsOn : base.sessionEndsOn;
  const classOfSection = (id: string) => base.classOf.get(id) ?? null;
  const out = new Map<string, PlanEvent>();
  for (const day of calendars.flatMap((c) => c.calendar.days)) {
    if (day.kind !== "exam" && day.kind !== "ptm" && day.kind !== "event") continue;
    if (day.startsOn > last || (day.marksDueOn ?? day.endsOn) < base.leave.startsOn) continue;
    const groups = base.whole.groups.filter((g) => g.sectionIds.some((s) => reaches(day, classOfSection(s))));
    const sections = base.whole.sections.filter((s) => reaches(day, classOfSection(s.sectionId)));
    if (!day.wholeSchool && groups.length === 0 && sections.length === 0) continue;
    out.set(day.id, {
      id: day.id,
      kind: day.kind,
      name: day.name,
      startsOn: day.startsOn,
      endsOn: day.endsOn,
      marksDueOn: day.marksDueOn,
      forLabels: day.wholeSchool ? [] : [...groups.map((g) => g.label), ...sections.map((s) => `Class teacher of ${s.label}`)],
      groupIds: day.kind === "exam" ? groups.map((g) => g.groupId) : [],
    });
  }
  return [...out.values()].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id));
}

type DatedDuty = HerDuty & { from: string; to: string | null };

/** Everyone's responsibilities on some day of these besides teaching and Class teacher, or one person's: "Leave approver (Class 3)", "Head of Finance". */
async function readDuties({ supabase, schoolId }: Reader, from: string, to: string, onlyStaffId?: string): Promise<Map<string, DatedDuty[]>> {
  const [kinds, places] = await Promise.all([
    readResponsibilityKinds(supabase, schoolId),
    allPages((a, b) => {
      const query = supabase
        .from("department_members")
        .select("id, staff_id, valid_from, valid_to, is_head, head_from, head_to, departments(name, is_on), department_member_jobs(department_jobs(id, name, retired_at))")
        .eq("school_id", schoolId)
        .lte("valid_from", to)
        .or(`valid_to.is.null,valid_to.gte.${from}`);
      return (onlyStaffId ? query.eq("staff_id", onlyStaffId) : query).order("id").range(a, b);
    }),
  ]);
  const work = await readStaffWork(supabase, schoolId, new Map(kinds.map((k) => [k.code, k.label] as const)), onlyStaffId);
  const out = new Map<string, DatedDuty[]>();
  const add = (staffId: string, duty: DatedDuty) => {
    if (runsIn(duty, from, to)) out.set(staffId, [...(out.get(staffId) ?? []), duty]);
  };
  for (const [staffId, w] of work) {
    for (const d of w.duties) {
      if (isBuiltInResponsibility(d.code)) continue;
      add(staffId, { id: d.id, label: d.where ? `${d.label} (${d.where})` : d.label, from: d.from, to: d.to });
    }
  }
  for (const m of places) {
    if (!m.departments?.is_on) continue;
    const department = m.departments.name;
    const head = headDays({ to: m.valid_to, isHead: m.is_head, headFrom: m.head_from, headTo: m.head_to });
    if (head) add(m.staff_id, { id: `${m.id}:head`, label: `Head of ${department}`, ...head });
    for (const h of m.department_member_jobs) {
      if (h.department_jobs && h.department_jobs.retired_at === null) add(m.staff_id, { id: `${m.id}:${h.department_jobs.id}`, label: `${h.department_jobs.name} (${department})`, from: m.valid_from, to: m.valid_to });
    }
  }
  for (const duties of out.values()) duties.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }) || a.id.localeCompare(b.id));
  return out;
}

const runsIn = (d: { from: string; to: string | null }, from: string, to: string) => d.from <= to && (d.to === null || d.to >= from);

async function readTests({ supabase, schoolId }: Reader, leave: LongLeave): Promise<PlanTest[]> {
  void schoolId; // The database reads her school from the leave itself.
  const rows = readData(await supabase.rpc("long_leave_tests", { p_staff: leave.staffId, p_starts_on: leave.startsOn })) ?? [];
  return rows.map((t) => ({ groupId: t.teaching_group_id, name: t.name, heldOn: t.held_on, marksDueOn: t.marks_due_on }));
}

/**
 * What the plan is made from besides the timetable, and the parts of it that
 * say when a plan is out of date: every event and test of the leave, the past
 * ones too, so that no day passing makes a plan out of date.
 */
async function readRest(actor: Reader, base: PlanBase, calendars: readonly DatedCalendar[], everyone: boolean) {
  const { startsOn, endsOn } = base.leave;
  const [ever, tests] = await Promise.all([readDuties(actor, startsOn, endsOn, everyone ? undefined : base.leave.staffId), readTests(actor, base.leave)]);
  const events = eventsDuring(base, calendars);
  // Those of the days still to plan; one that ran out since the leave began needs nobody.
  const dutiesOf = new Map([...ever].map(([staffId, all]) => [staffId, all.filter((d) => runsIn(d, base.from, endsOn)).map(({ id, label }): HerDuty => ({ id, label }))] as const));
  const duties = dutiesOf.get(base.leave.staffId) ?? [];
  const now = madeFrom(base.whole, { rules: base.rules, duties: ever.get(base.leave.staffId) ?? [], events, tests, endsOn: base.leave.endsOn, leavesOn: base.leavesOn, away: base.awayEver });
  // What is over by the plan's first day needs no plan and no line on the page, unless its marks are still due.
  const eventsLeft = events.filter((e) => (e.marksDueOn ?? e.endsOn) >= base.from || e.endsOn >= base.from);
  const testsLeft = tests.filter((t) => (t.heldOn ?? "") >= base.from || (t.marksDueOn ?? "") >= base.from);
  return { dutiesOf, duties, eventsLeft, testsLeft, now };
}

/** Everything Rahat's model is given about one leave, and what it was made from. */
export async function readPlanFacts(actor: Reader, base: PlanBase, calendars: readonly DatedCalendar[]): Promise<{ facts: PlanFacts; from: MadeFrom }> {
  const rest = await readRest(actor, base, calendars, true);
  const facts: PlanFacts = {
    leave: { name: base.leave.name, startsOn: base.leave.startsOn, endsOn: base.leave.endsOn, from: base.from, sessionEndsOn: base.sessionEndsOn, leavesOn: base.leavesOn },
    rules: base.rules,
    ...base.left,
    handed: base.handed,
    colleagueDuties: new Map(
      base.left.colleagues.map((c) => [
        c.staffId,
        [...[...c.classTeacherOf].flatMap((s) => (base.sectionLabels[s] ? [`Class teacher of ${base.sectionLabels[s]}`] : [])), ...(rest.dutiesOf.get(c.staffId) ?? []).map((d) => d.label)],
      ]),
    ),
    duties: rest.duties,
    events: rest.eventsLeft.slice(0, MOST_EVENTS),
    tests: rest.testsLeft.slice(0, MOST_TESTS),
    periodNames: base.periodNames,
  };
  return { facts, from: rest.now };
}

/** Rahat's plan as the page shows it. */
export type RahatPlanView = {
  /**
   * "written": the plan shown is Rahat's. Otherwise the plan shown is the one
   * by the school's rules: nothing written yet, one being written now, the
   * last writing failed, or what it was made from has changed.
   */
  state: "written" | "none" | "writing" | "failed" | "outdated";
  /** What changed so that the plan no longer holds, and what changed that leaves its classes as they are. */
  stops: PlanChange[];
  since: PlanChange[];
  /** Whether one more may be written today. */
  canWrite: boolean;
  /** Whether one is being written now, the plan shown staying until it is. */
  writing: boolean;
  /** When the kept plan was written, shown or not: a new one tells the page that the writing is over (RahatPart). */
  writtenAt: string | null;
  summary: string;
  /** Who sets and marks each class's papers; `who` null is nobody, an empty `reason` that they have the class already. */
  papers: { groupId: string; label: string; what: { name: string; startsOn: string | null; endsOn: string | null; marksDueOn: string | null }[]; who: string | null; reason: string }[];
  /** Her other responsibilities; `who` null is nobody. */
  duties: { id: string; label: string; who: string | null; reason: string }[];
  events: { id: string; name: string; startsOn: string; endsOn: string; who: string | null; what: string }[];
};

/** A colleague with whatever they taught on any day of the leave: a lesson of theirs that ran out by its own date takes no class from them. */
const asKnownAllLeave = ({ whole }: Pick<PlanBase, "whole">) => {
  const ever = new Map(whole.colleagues.map((c) => [c.staffId, c] as const));
  return (c: PlanColleague): PlanColleague => {
    const all = ever.get(c.staffId);
    if (!all) return c;
    return {
      ...c,
      subjects: new Set([...all.subjects, ...c.subjects]),
      sections: new Set([...all.sections, ...c.sections]),
      periodsInSection: new Map([...all.periodsInSection, ...c.periodsInSection]),
    };
  };
};

/** The kept plan's row, by the leave the database names for her and her first day (a sickness may begin the same day). */
async function readKeptRow({ supabase, schoolId }: Reader, leave: LongLeave) {
  const id = readData(await supabase.rpc("long_leave_i_plan_from", { p_staff: leave.staffId, p_starts_on: leave.startsOn }));
  if (!id) return null;
  return readData(await supabase.from("long_leave_plans").select("plan, made_from, made_at, writing_since, tries_on, tries").eq("school_id", schoolId).eq("leave_id", id).maybeSingle());
}

/** The kept plan of one leave, checked against today's facts; with `plan`, its classes and stand-ins when it still holds. */
export async function readRahatPlan(
  actor: Reader,
  base: PlanBase,
  calendars: readonly DatedCalendar[],
  today: string,
  now: Date = new Date(),
): Promise<{ view: RahatPlanView; plan: LongLeavePlan | null }> {
  const [rest, row] = await Promise.all([
    readRest(actor, base, calendars, false),
    readKeptRow(actor, base.leave),
  ]);
  const view: RahatPlanView = { state: "none", stops: [], since: [], canWrite: true, writing: false, writtenAt: null, summary: "", papers: [], duties: [], events: [] };
  if (!row) return { view, plan: null };
  const writing = row.writing_since !== null && now.getTime() - new Date(row.writing_since).getTime() < WRITING_MS;
  view.writing = writing;
  view.canWrite = !writing && !(row.tries_on === today && row.tries >= TRIES_A_DAY);
  view.writtenAt = row.made_at;
  const kept = keptPlan(row.plan);
  if (!kept || !row.made_from) {
    view.state = writing ? "writing" : row.tries_on === today ? "failed" : "none";
    return { view, plan: null };
  }

  const changed = planChanges(row.made_from, rest.now);
  const plan = changed.stops.length === 0 ? planFromKept(kept, { ...base.left, colleagues: base.left.colleagues.map(asKnownAllLeave(base)), rules: base.rules, handed: base.handed }) : null;
  // The same timetable, yet someone can no longer take what the plan still gives them: they are on leave themselves,
  // or booked as a substitute in one of its periods, else the timetable moved under it.
  const given = [
    ...base.left.groups.map((g) => kept.groups.find((x) => x.group === g.groupId)?.staff),
    ...base.left.sections.map((x) => kept.posts.find((p) => p.section === x.sectionId)?.staff),
  ];
  const bookedThen = base.left.groups.some((g) => {
    const staff = kept.groups.find((x) => x.group === g.groupId)?.staff;
    return g.slots.some((s) => base.booked.some((b) => b.staffId === staff && slotKey(b) === slotKey(s)));
  });
  view.stops = plan !== null || changed.stops.length > 0 ? changed.stops : given.some((staff) => staff && base.away.has(staff)) ? ["leave"] : bookedThen ? ["booked"] : ["timetable"];
  view.since = [...changed.since];
  if (plan === null) {
    view.state = writing ? "writing" : "outdated";
    return { view, plan: null };
  }

  view.state = "written";
  view.summary = kept.summary;
  // Handed over otherwise than this plan says: by the rules' plan, applied while this one was being written.
  const saidFor = new Map(kept.groups.map((g) => [g.group, g.staff] as const));
  const otherwise = (said: string | null | undefined, staff: string) => said !== undefined && said !== staff;
  if (base.handed.some((g) => otherwise(saidFor.get(g.groupId), g.staffId)) || kept.posts.some((p) => base.handedPosts.has(p.section) && otherwise(p.staff, base.handedPosts.get(p.section)!))) view.since.unshift("handed");
  const atWork = new Map(base.left.colleagues.map((c) => [c.staffId, c.name] as const));
  // Someone suggested for a paper, a duty or an event who has since gone away: the line is left out, and the page says why.
  const stillHere = (staff: string | null) => {
    if (staff === null || atWork.has(staff)) return true;
    if (!view.since.includes("leave")) view.since.push("leave");
    return false;
  };
  const who = (staff: string | null) => (staff === null ? null : atWork.get(staff)!);
  view.papers = groupsWithPapers({ groups: base.left.groups, handed: base.handed, events: rest.eventsLeft, tests: rest.testsLeft }).flatMap((g) => {
    const said = kept.papers.find((p) => p.group === g.groupId);
    if (!said) return [];
    // Papers left with the class go to whoever has it now; someone suggested for the papers alone stays.
    const withClass = said.staff === null || said.staff === saidFor.get(g.groupId);
    const answer = g.handedTo !== null && g.handedTo !== said.staff && atWork.has(g.handedTo) && withClass ? { staff: g.handedTo, reason: "" } : said;
    if (!stillHere(answer.staff)) return [];
    const what = [
      ...rest.eventsLeft.filter((e) => e.groupIds.includes(g.groupId)).map((e) => ({ name: e.name, startsOn: e.startsOn, endsOn: e.endsOn, marksDueOn: e.marksDueOn })),
      ...rest.testsLeft.filter((t) => t.groupId === g.groupId).map((t) => ({ name: t.name, startsOn: t.heldOn, endsOn: t.heldOn, marksDueOn: t.marksDueOn })),
    ];
    return [{ groupId: g.groupId, label: g.label, what, who: who(answer.staff), reason: answer.reason }];
  });
  view.papers.sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  view.duties = rest.duties.flatMap((d) => {
    const answer = kept.duties.find((x) => x.duty === d.id);
    return answer && stillHere(answer.staff) ? [{ id: d.id, label: d.label, who: who(answer.staff), reason: answer.reason }] : [];
  });
  view.events = rest.eventsLeft.flatMap((e) => {
    const answer = kept.events.find((x) => x.event === e.id);
    return answer && stillHere(answer.staff) ? [{ id: e.id, name: e.name, startsOn: e.startsOn, endsOn: e.endsOn, who: who(answer.staff), what: answer.what }] : [];
  });
  return { view, plan };
}
